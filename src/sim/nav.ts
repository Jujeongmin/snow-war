// Path finding for bots on maps with floors, stairs, roofs and ledges. The arena is cut into 0.5 m cells; every
// cell holds one node per surface a body can stand on there (the ground, a crate top, an upper floor...). Nodes in
// neighbouring cells connect when the height difference can be walked (a stair step), jumped (up to about a metre)
// or dropped; the ground follows the hills, and ground next to ground is always a walk. A* over that graph, then the
// path is pulled tight along stretches of ground or of one floor. Snow walls come and go, so they are not in the
// graph: a search is told which ones stand and keeps clear of them.
import { segment, floorAt, groundAt, groundClear, STEP } from './map.ts';
import type { MapDef, Obstacle } from './map.ts';
import { R } from './rules.ts';

/** a waypoint: x, z and the height of the surface there */
export type WP = [number, number, number];
const JUMP_UP = 0.95, DROP = 5, B = 4;
/** tops a path crosses but does not walk along, and the extra cost of a step onto one */
const NARROW = new Set(['parapet', 'rail', 'fence']), NARROW_COST = 1.5;
/** node visits between pauses of a search, and per frame for all the searches on a map */
const SLICE = 1024, FRAME_STEPS = 6 * SLICE;
export type Search = Generator<void, WP[], void>;
const SHIFT = [[0, 0], [0.17, 0], [-0.17, 0], [0, 0.17], [0, -0.17]];
const inside = (o: Obstacle, x: number, z: number, g: number) => {
  if (o.kind === 'cyl') return Math.hypot(x - o.x, z - o.z) < o.r + g;
  const dx = x - o.x, dz = z - o.z, lx = dx * o.c - dz * o.s, lz = dx * o.s + dz * o.c;
  return Math.abs(lx) < o.hw + g && Math.abs(lz) < o.hd + g;
};

export class Nav {
  readonly cell = 0.5; nx: number; nz: number; ox: number; oz: number;
  obs: Obstacle[]; map: MapDef; jump: boolean;
  /** how far each obstacle reaches from its middle, sideways */
  private ext: Float32Array;
  /** node heights, and for each cell the range of its nodes in `ny` (nodes of a cell are stored together) */
  ny: Float32Array; first: Int32Array; count: Uint8Array; cellOfNode: Int32Array;
  /** 1 for a node that is the ground itself (it may slope) */
  gnd: Uint8Array;
  /** where each node stands (the middle of its cell, or a little off it in a tight spot) */
  px: Float32Array; pz: Float32Array;
  /**
   * the walk, jump and drop links between nodes, worked out once: node k links to et[es[k]] .. et[es[k + 1] - 1] at
   * the costs in ec
   */
  es: Int32Array; et: Int32Array; ec: Float32Array;
  /** 1 for a node on top of something narrow (a parapet, a rail, a fence): crossed, but not walked along */
  narrow: Uint8Array;
  /** strongly connected parts of the links (from any node of one, every other can be walked to) */
  scc: Int32Array; nScc = 0; private sccNext: Int32Array[] = []; private reachMemo = new Map<number, boolean>();
  private buckets: Obstacle[][]; private bx: number;
  /** things standing in the way for the path being searched (snow walls): not in the grid, checked on the fly */
  private extra: Obstacle[] = [];
  constructor(map: MapDef, opts: { pad?: number; jump?: boolean } = {}) {
    const pad = opts.pad ?? 0.42;
    this.map = map; this.jump = opts.jump ?? true;
    this.obs = map.obstacles;
    this.ext = Float32Array.from(this.obs, (o) => o.kind === 'cyl' ? o.r : Math.hypot(o.hw, o.hd));
    this.nx = Math.round(map.hx * 2 / this.cell); this.nz = Math.round(map.hz * 2 / this.cell);
    this.ox = -map.hx; this.oz = -map.hz;
    const N = this.nx * this.nz;
    this.first = new Int32Array(N); this.count = new Uint8Array(N);
    const heights: number[] = [], cells: number[] = [], grounds: number[] = [], xs: number[] = [], zs: number[] = [];
    // obstacles near each cell, by a coarse 4 m bucket grid, so building stays fast on big maps
    const bx = Math.ceil(map.hx * 2 / B), bz = Math.ceil(map.hz * 2 / B), buckets: Obstacle[][] = Array.from({ length: bx * bz }, () => []);
    this.bx = bx; this.buckets = buckets;
    for (const o of this.obs) {
      const r = (o.kind === 'cyl' ? o.r : Math.hypot(o.hw, o.hd)) + pad + 0.5;
      for (let i = Math.max(0, Math.floor((o.x - r + map.hx) / B)); i <= Math.min(bx - 1, Math.floor((o.x + r + map.hx) / B)); i++)
        for (let j = Math.max(0, Math.floor((o.z - r + map.hz) / B)); j <= Math.min(bz - 1, Math.floor((o.z + r + map.hz) / B)); j++) buckets[i + j * bx].push(o);
    }
    for (let j = 0; j < this.nz; j++) for (let i = 0; i < this.nx; i++) {
      const c = i + j * this.nx;
      this.first[c] = heights.length;
      const [cx, cz] = this.center(i, j);
      if (Math.abs(cx) > map.hx - pad || Math.abs(cz) > map.hz - pad) continue;
      const near = this.near(cx, cz), n0 = heights.length;
      // the node stands at the middle of the cell; where the body has no room there (a doorway barely wider than
      // the body rarely has a cell middle in it) a spot a little to one side is tried
      let tight = false;
      for (const [sx, sz] of SHIFT) {
        if ((sx || sz) && !tight) break;
        const x = cx + sx, z = cz + sz;
        // surfaces at this point: the ground and every top above it that covers the point
        const g = groundAt(map, x, z), cand = [g];
        for (const o of near) if (o.h > g + 0.05 && o.tag !== 'peak' && inside(o, x, z, 0.1)) cand.push(o.h); // generous: stair treads are narrower than a cell
        cand.sort((a, b) => a - b);
        let last = -1;
        for (const y of cand) {
          if (y - last < 0.05) continue;
          // something whose top is a small step above: the surface here is that top, not this one
          if (near.some((o) => o.h > y + 0.02 && o.h <= y + STEP && o.y0 <= y + 0.02 && inside(o, x, z, -0.05))) continue;
          // room for the body: nothing (grown by the body radius) between a step above the feet and the head
          // (a ledge low enough to jump onto only needs a little room: you stand right at it before climbing;
          // not for a spot off the middle, which could end up either side of a thin sill)
          if (near.some((o) => o.h > y + STEP && o.y0 < y + R.height && inside(o, x, z, this.jump && !sx && !sz && o.h <= y + JUMP_UP + 0.05 ? 0.1 : pad))) { tight = true; continue; }
          last = y;
          if (heights.slice(n0).some((h) => Math.abs(h - y) < 0.2)) continue;
          heights.push(y); cells.push(c); grounds.push(y === g ? 1 : 0); xs.push(x); zs.push(z);
        }
      }
      this.count[c] = heights.length - n0;
    }
    this.ny = Float32Array.from(heights); this.cellOfNode = Int32Array.from(cells); this.gnd = Uint8Array.from(grounds);
    this.px = Float32Array.from(xs); this.pz = Float32Array.from(zs);
    // narrow tops: no top wider than a parapet or a rail under the node
    const M = this.ny.length;
    this.narrow = new Uint8Array(M);
    for (let k = 0; k < M; k++) {
      if (this.gnd[k]) continue;
      const y = this.ny[k], x = this.px[k], z = this.pz[k];
      const under = this.near(x, z).filter((o) => Math.abs(o.h - y) < 0.03 && inside(o, x, z, 0.1));
      if (under.length && under.every((o) => NARROW.has(o.tag) || (o.kind === 'cyl' ? o.r < 0.25 : Math.min(o.hw, o.hd) < 0.2))) this.narrow[k] = 1;
    }
    // the links
    const es = new Int32Array(M + 1), et: number[] = [], ec: number[] = [];
    for (let k = 0; k < M; k++) { es[k] = et.length; this.links(k, (n, c) => { et.push(n); ec.push(c); }); }
    es[M] = et.length;
    this.es = es; this.et = Int32Array.from(et); this.ec = Float32Array.from(ec);
    this.scc = this.components();
  }

  /** every link out of node `cur`: the node it leads to and what it costs */
  private links(cur: number, add: (k: number, cost: number) => void) {
    const nx = this.nx, c = this.cellOfNode[cur], ci = c % nx, cj = (c / nx) | 0, y1 = this.ny[cur];
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      if (!di && !dj) continue;
      const ni = ci + di, nj = cj + dj; if (ni < 0 || nj < 0 || ni >= nx || nj >= this.nz) continue;
      const nc = ni + nj * nx, n0 = this.first[nc], n1 = n0 + this.count[nc];
      if (n0 === n1) continue;
      // a node at about the same height next door means the floor goes on: no dropping through it
      let level = -1, below = -1, above = -1;
      for (let k = n0; k < n1; k++) {
        const dy = this.ny[k] - y1;
        if (Math.abs(dy) <= STEP + 0.02 || (this.gnd[k] && this.gnd[cur])) { if (level < 0 || Math.abs(dy) < Math.abs(this.ny[level] - y1)) level = k; }
        else if (dy < 0 && dy >= -DROP) { if (below < 0 || this.ny[k] > this.ny[below]) below = k; }
        else if (dy > 0 && dy <= JUMP_UP && this.jump) { if (above < 0 || this.ny[k] < this.ny[above]) above = k; }
      }
      const diag = di && dj;
      for (const k of [level, level < 0 ? below : -1, above]) {
        if (k < 0) continue;
        const y2 = this.ny[k];
        const gg = this.gnd[k] & this.gnd[cur];
        if (diag && (!this.hasNear(ci + di, cj, y1, y2, gg) || !this.hasNear(ci, cj + dj, y1, y2, gg))) continue; // no corner cutting
        const dy = y2 - y1;
        // stepping off needs the way out to be open at this height, hopping up needs headroom here
        // (and a step off walks out at the upper height first: no railing or sill between the two spots)
        if (k !== level && !(dy < 0 ? this.open(k, y1 + STEP, y1 + R.height) && this.offEdge(cur, k, y1) : this.open(cur, y1 + R.height, y2 + R.height))) continue;
        // (along the top of a parapet or a rail is a tightrope: a path crosses one but does not run along it)
        add(k, (diag ? 0.707 : 0.5) + (k === level ? 0 : dy > 0 ? 0.8 : -dy * 0.15) + (this.narrow[k] ? NARROW_COST : 0));
      }
    }
  }
  /** strongly connected parts of the links (Tarjan's, without recursion), and the links between them */
  private components(): Int32Array {
    const M = this.ny.length, es = this.es, et = this.et;
    const index = new Int32Array(M).fill(-1), low = new Int32Array(M), comp = new Int32Array(M).fill(-1), onStack = new Uint8Array(M);
    const stack: number[] = [], call: number[] = [], edge: number[] = [];
    let next = 0, n = 0;
    for (let root = 0; root < M; root++) {
      if (index[root] >= 0) continue;
      call.push(root); edge.push(es[root]); index[root] = low[root] = next++; stack.push(root); onStack[root] = 1;
      while (call.length) {
        const v = call[call.length - 1], e = edge[edge.length - 1];
        if (e < es[v + 1]) {
          edge[edge.length - 1] = e + 1;
          const w = et[e];
          if (index[w] < 0) { index[w] = low[w] = next++; stack.push(w); onStack[w] = 1; call.push(w); edge.push(es[w]); }
          else if (onStack[w] && index[w] < low[v]) low[v] = index[w];
          continue;
        }
        call.pop(); edge.pop();
        if (call.length) { const u = call[call.length - 1]; if (low[v] < low[u]) low[u] = low[v]; }
        if (low[v] === index[v]) { let w: number; do { w = stack.pop()!; onStack[w] = 0; comp[w] = n; } while (w !== v); n++; }
      }
    }
    this.nScc = n;
    const next2: Set<number>[] = Array.from({ length: n }, () => new Set<number>());
    for (let v = 0; v < M; v++) for (let e = es[v]; e < es[v + 1]; e++) if (comp[et[e]] !== comp[v]) next2[comp[v]].add(comp[et[e]]);
    this.sccNext = next2.map((x) => Int32Array.from(x));
    return comp;
  }
  /** can node b be walked to from node a at all (snow walls aside)? */
  reaches(a: number, b: number): boolean {
    const ca = this.scc[a], cb = this.scc[b];
    if (ca === cb) return true;
    const key = ca * 1048576 + cb, memo = this.reachMemo.get(key);
    if (memo !== undefined) return memo;
    const seen = new Uint8Array(this.nScc), todo = [ca]; seen[ca] = 1;
    let found = false;
    while (todo.length && !found) for (const d of this.sccNext[todo.pop()!]) { if (d === cb) { found = true; break; } if (!seen[d]) { seen[d] = 1; todo.push(d); } }
    this.reachMemo.set(key, found);
    return found;
  }
  private near(x: number, z: number): Obstacle[] {
    const i = Math.max(0, Math.min(this.bx - 1, Math.floor((x - this.ox) / B))), j = Math.max(0, Math.floor((z - this.oz) / B));
    return this.buckets[Math.min(this.buckets.length - 1, i + j * this.bx)];
  }
  /** nothing solid over a node between two heights (a wall over a doorway, a floor overhead) */
  private open(k: number, lo: number, hi: number): boolean {
    const x = this.px[k], z = this.pz[k];
    for (const o of this.near(x, z)) if (o.y0 < hi && o.h > lo && inside(o, x, z, 0.3)) return false;
    return true;
  }
  /** the line walked from a node at height y over the edge to the spot it drops to is open at that height */
  private offEdge(a: number, b: number, y: number): boolean {
    const ax = this.px[a], az = this.pz[a], bx = this.px[b], bz = this.pz[b], near = this.near((ax + bx) / 2, (az + bz) / 2);
    return segment(near, ax, y + STEP + 0.05, az, bx, y + STEP + 0.05, bz, 0.1) >= 1 && segment(near, ax, y + 1.0, az, bx, y + 1.0, bz, 0.1) >= 1;
  }
  center(i: number, j: number): [number, number] { return [this.ox + (i + 0.5) * this.cell, this.oz + (j + 0.5) * this.cell]; }
  cellOf(x: number, z: number): [number, number] {
    return [Math.max(0, Math.min(this.nx - 1, Math.floor((x - this.ox) / this.cell))), Math.max(0, Math.min(this.nz - 1, Math.floor((z - this.oz) / this.cell)))];
  }
  /** can a body walk straight from a to b on a floor at height y, or along the ground (y < 0)? */
  clear(ax: number, az: number, bx: number, bz: number, y = -1, pad = 0.42, obs = this.obs): boolean {
    if (y < 0) return groundClear(this.map, obs, ax, az, bx, bz, pad, 0.5, R.height - 0.2);
    return segment(obs, ax, y + 0.5, az, bx, y + 0.5, bz, pad) >= 1 && segment(obs, ax, y + R.height - 0.2, az, bx, y + R.height - 0.2, bz, pad) >= 1;
  }
  /** is a node inside one of the extra blockers (grown by the body)? */
  private walled(k: number): boolean {
    const y = this.ny[k];
    for (const o of this.extra) if (o.h > y + STEP && o.y0 < y + R.height && inside(o, this.px[k], this.pz[k], 0.42)) return true;
    return false;
  }
  /** the node at (x, z) whose height suits y (the highest at or below y + a step; the ground when y < 0) */
  private nodeAt(x: number, z: number, y: number): number {
    const [ci, cj] = this.cellOf(x, z), onGround = y < 0;
    if (onGround) y = groundAt(this.map, x, z);
    // nearest ring first, but a node at a height the body can be at beats one it cannot (a roof above, a pit below)
    let best = -1, bd = Infinity;
    for (let r = 0; r < 8; r++) {
      for (let a = -r; a <= r; a++) for (const [di, dj] of r ? [[a, -r], [a, r], [-r, a], [r, a]] : [[0, 0]]) {
        const i = ci + di, j = cj + dj; if (i < 0 || j < 0 || i >= this.nx || j >= this.nz) continue;
        const c = i + j * this.nx;
        for (let k = this.first[c]; k < this.first[c] + this.count[c]; k++) {
          const h = this.ny[k];
          const d = onGround && this.gnd[k] ? 0 : h > y + STEP + 0.1 ? 100 + h - y : h < y - STEP - 0.1 ? 10 + y - h : y - h;
          const score = Math.abs(d) + Math.hypot(di, dj) * 0.5;
          if (score < bd) { bd = score; best = k; }
        }
      }
      if (best >= 0 && bd < 5) return best;
    }
    return best;
  }

  /**
   * waypoints from a to b (b included), or [] when unreachable. ay / by are heights (by < 0: the ground there);
   * `walls` are things standing around that are not part of the map (snow walls): the path goes around them
   */
  path(ax: number, az: number, bx: number, bz: number, ay = 0, by = -1, walls: Obstacle[] = []): WP[] {
    const it = this.search(ax, az, bx, bz, ay, by, walls);
    for (;;) { const r = it.next(); if (r.done) return r.value; }
  }
  /**
   * the same search a little at a time: a long one is spread over a few frames. Each frame the bots on a map share
   * FRAME_STEPS node visits (every search gets at least one share of SLICE); null while it is not done yet
   */
  run(it: Search, t: number): WP[] | null {
    if (t !== this.frameT) { this.frameT = t; this.left = FRAME_STEPS; }
    do { const r = it.next(); if (r.done) return r.value; this.left -= SLICE; } while (this.left > 0);
    return null;
  }
  private frameT = -1; private left = 0;
  /** the search behind path(), pausing every SLICE node visits */
  *search(ax: number, az: number, bx: number, bz: number, ay = 0, by = -1, walls: Obstacle[] = []): Search {
    const start = this.nodeAt(ax, az, ay), goal = this.nodeAt(bx, bz, by);
    if (start < 0 || goal < 0) return [];
    this.extra = walls;
    const ys = this.ny[start], yg = this.gnd[goal] ? groundAt(this.map, bx, bz) : this.ny[goal];
    if (Math.abs(ay - ys) < 0.5 && this.straight(ax, az, bx, bz, ys, this.ny[goal], this.gnd[start] & this.gnd[goal])) return [[bx, bz, yg]];
    // (nothing leads there: no search)
    if (!this.reaches(start, goal)) return [];
    const M = this.ny.length, nx = this.nx;
    const g = new Float32Array(M).fill(Infinity), from = new Int32Array(M).fill(-1), closed = new Uint8Array(M);
    const gc = this.cellOfNode[goal], gi = gc % nx, gj = (gc / nx) | 0;
    const h = (k: number) => { const c = this.cellOfNode[k], dx = Math.abs(c % nx - gi), dz = Math.abs(((c / nx) | 0) - gj); return (Math.max(dx, dz) + 0.414 * Math.min(dx, dz)) * this.cell; };
    const heap = new Heap();
    g[start] = 0; heap.push(start, h(start));
    let found = false, steps = 0;
    const es = this.es, et = this.et, ec = this.ec;
    while (heap.size && steps++ < 60000) {
      // (another search may have run in between: its walls are not these)
      if (steps % SLICE === 0) { yield; this.extra = walls; }
      const cur = heap.pop();
      if (cur === goal) { found = true; break; }
      if (closed[cur]) continue; closed[cur] = 1;
      for (let e = es[cur]; e < es[cur + 1]; e++) {
        const k = et[e];
        if (closed[k] || (walls.length && k !== goal && this.walled(k))) continue;
        const cost = g[cur] + ec[e];
        if (cost < g[k]) { g[k] = cost; from[k] = cur; heap.push(k, cost + h(k)); }
      }
    }
    if (!found && start !== goal) return [];
    const nodes: number[] = [];
    for (let k = goal; k !== -1; k = from[k]) { nodes.push(k); if (k === start) break; }
    nodes.reverse();
    const pts: WP[] = nodes.map((k) => [this.px[k], this.pz[k], this.ny[k]]);
    const on = nodes.map((k) => this.gnd[k]);
    // the exact spot asked for, unless a body cannot stand there (inside a tree, against a wall): then the node beside it
    if (this.straight(this.px[goal], this.pz[goal], bx, bz, this.ny[goal], yg, this.gnd[goal])) { pts.push([bx, bz, yg]); on.push(this.gnd[goal]); }
    // pull tight along stretches of ground or of one floor
    const out: WP[] = []; let px = ax, pz = az, py = ys, pg = this.gnd[start], i = 1;
    while (i < pts.length) {
      let j = i;
      while (j + 1 < pts.length && this.straight(px, pz, pts[j + 1][0], pts[j + 1][1], py, pts[j + 1][2], pg & on[j + 1])) j++;
      out.push(pts[j]); [px, pz, py] = pts[j]; pg = on[j]; i = j + 1;
    }
    // already on the goal's own spot (and the exact point asked for is against something): that spot is the way
    if (!out.length) out.push(pts[pts.length - 1]);
    return out;
  }
  private hasNear(i: number, j: number, y1: number, y2: number, ground: number): boolean {
    if (i < 0 || j < 0 || i >= this.nx || j >= this.nz) return false;
    const c = i + j * this.nx, lo = Math.min(y1, y2) - 0.05, hi = Math.max(y1, y2) + STEP;
    for (let k = this.first[c]; k < this.first[c] + this.count[c]; k++) if ((ground && this.gnd[k]) || (this.ny[k] >= lo && this.ny[k] <= hi)) return true;
    return false;
  }
  /**
   * a straight walk from a (height y) to b (height yb): along the ground when both ends are ground, else on one
   * floor: nothing in the way and the floor stays at y all along (no gap, no step)
   */
  private straight(ax: number, az: number, bx: number, bz: number, y: number, yb: number, ground: number): boolean {
    if (this.extra.length && !this.clear(ax, az, bx, bz, ground ? -1 : y, 0.42, this.extra)) return false;
    if (!ground && Math.abs(yb - y) > 0.05) return false;
    const obs = this.alongSeg(ax, az, bx, bz, 0.6);
    if (ground) return this.clear(ax, az, bx, bz, -1, 0.42, obs); // the ground has no gaps
    if (!this.clear(ax, az, bx, bz, y, 0.42, obs)) return false;
    const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / 0.3);
    for (let k = 1; k < n; k++) { const t = k / n; if (Math.abs(floorAt(obs, ax + (bx - ax) * t, az + (bz - az) * t, y + 0.1, 0.3) - y) > 0.05) return false; }
    return true;
  }
  /** the obstacles whose footprint (grown by pad) reaches the box around a stretch from a to b */
  private alongSeg(ax: number, az: number, bx: number, bz: number, pad: number): Obstacle[] {
    const x0 = Math.min(ax, bx) - pad, x1 = Math.max(ax, bx) + pad, z0 = Math.min(az, bz) - pad, z1 = Math.max(az, bz) + pad, out: Obstacle[] = [];
    const ext = this.ext;
    for (let i = 0; i < this.obs.length; i++) {
      const r = ext[i], o = this.obs[i];
      if (o.x + r >= x0 && o.x - r <= x1 && o.z + r >= z0 && o.z - r <= z1) out.push(o);
    }
    return out;
  }
}

/** binary min-heap of node ids by priority */
class Heap {
  ids: number[] = []; pr: number[] = [];
  get size() { return this.ids.length; }
  push(id: number, p: number) {
    const a = this.ids, q = this.pr; let i = a.length; a.push(id); q.push(p);
    while (i > 0) { const up = (i - 1) >> 1; if (q[up] <= p) break; a[i] = a[up]; q[i] = q[up]; i = up; }
    a[i] = id; q[i] = p;
  }
  pop(): number {
    const a = this.ids, q = this.pr, top = a[0], id = a.pop()!, p = q.pop()!;
    if (a.length) {
      let i = 0; const n = a.length;
      for (;;) {
        let c = 2 * i + 1; if (c >= n) break;
        if (c + 1 < n && q[c + 1] < q[c]) c++;
        if (q[c] >= p) break;
        a[i] = a[c]; q[i] = q[c]; i = c;
      }
      a[i] = id; q[i] = p;
    }
    return top;
  }
}
