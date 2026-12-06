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
const SHIFT = [[0, 0], [0.17, 0], [-0.17, 0], [0, 0.17], [0, -0.17]];
const inside = (o: Obstacle, x: number, z: number, g: number) => {
  if (o.kind === 'cyl') return Math.hypot(x - o.x, z - o.z) < o.r + g;
  const dx = x - o.x, dz = z - o.z, lx = dx * o.c - dz * o.s, lz = dx * o.s + dz * o.c;
  return Math.abs(lx) < o.hw + g && Math.abs(lz) < o.hd + g;
};

export class Nav {
  readonly cell = 0.5; nx: number; nz: number; ox: number; oz: number;
  obs: Obstacle[]; map: MapDef; jump: boolean;
  /** node heights, and for each cell the range of its nodes in `ny` (nodes of a cell are stored together) */
  ny: Float32Array; first: Int32Array; count: Uint8Array; cellOfNode: Int32Array;
  /** 1 for a node that is the ground itself (it may slope) */
  gnd: Uint8Array;
  /** where each node stands (the middle of its cell, or a little off it in a tight spot) */
  px: Float32Array; pz: Float32Array;
  private buckets: Obstacle[][]; private bx: number;
  /** things standing in the way for the path being searched (snow walls): not in the grid, checked on the fly */
  private extra: Obstacle[] = [];
  constructor(map: MapDef, opts: { pad?: number; jump?: boolean } = {}) {
    const pad = opts.pad ?? 0.42;
    this.map = map; this.jump = opts.jump ?? true;
    this.obs = map.obstacles;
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
  }
  private near(x: number, z: number): Obstacle[] {
    const i = Math.max(0, Math.min(this.bx - 1, Math.floor((x - this.ox) / B))), j = Math.max(0, Math.floor((z - this.oz) / B));
    return this.buckets[Math.min(this.buckets.length - 1, i + j * this.bx)];
  }
  /** nothing solid over a node between two heights (a wall over a doorway, a floor overhead) */
  private open(k: number, lo: number, hi: number): boolean {
    const x = this.px[k], z = this.pz[k];
    for (const o of this.near(x, z)) if (o.y0 < hi && o.h > lo && inside(o, x, z, 0.25)) return false;
    return true;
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
    const start = this.nodeAt(ax, az, ay), goal = this.nodeAt(bx, bz, by);
    if (start < 0 || goal < 0) return [];
    this.extra = walls;
    const ys = this.ny[start], yg = this.gnd[goal] ? groundAt(this.map, bx, bz) : this.ny[goal];
    if (Math.abs(ay - ys) < 0.5 && this.straight(ax, az, bx, bz, ys, this.ny[goal], this.gnd[start] & this.gnd[goal])) return [[bx, bz, yg]];
    const M = this.ny.length, nx = this.nx;
    const g = new Float32Array(M).fill(Infinity), from = new Int32Array(M).fill(-1), closed = new Uint8Array(M);
    const gc = this.cellOfNode[goal], gi = gc % nx, gj = (gc / nx) | 0;
    const h = (k: number) => { const c = this.cellOfNode[k], dx = Math.abs(c % nx - gi), dz = Math.abs(((c / nx) | 0) - gj); return (Math.max(dx, dz) + 0.414 * Math.min(dx, dz)) * this.cell; };
    const heap = new Heap();
    g[start] = 0; heap.push(start, h(start));
    let found = false, steps = 0;
    while (heap.size && steps++ < 60000) {
      const cur = heap.pop();
      if (cur === goal) { found = true; break; }
      if (closed[cur]) continue; closed[cur] = 1;
      const c = this.cellOfNode[cur], ci = c % nx, cj = (c / nx) | 0, y1 = this.ny[cur];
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
          if (k < 0 || closed[k]) continue;
          if (walls.length && k !== goal && this.walled(k)) continue;
          const y2 = this.ny[k];
          const gg = this.gnd[k] & this.gnd[cur];
          if (diag && (!this.hasNear(ci + di, cj, y1, y2, gg) || !this.hasNear(ci, cj + dj, y1, y2, gg))) continue; // no corner cutting
          const dy = y2 - y1;
          // stepping off needs the way out to be open at this height, hopping up needs headroom here
          if (k !== level && !(dy < 0 ? this.open(k, y1 + STEP, y1 + R.height) : this.open(cur, y1 + R.height, y2 + R.height))) continue;
          const cost = g[cur] + (diag ? 0.707 : 0.5) + (k === level ? 0 : dy > 0 ? 0.8 : -dy * 0.15);
          if (cost < g[k]) { g[k] = cost; from[k] = cur; heap.push(k, cost + h(k)); }
        }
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
    if (ground) return this.clear(ax, az, bx, bz); // the ground has no gaps
    if (Math.abs(yb - y) > 0.05 || !this.clear(ax, az, bx, bz, y)) return false;
    const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / 0.3);
    for (let k = 1; k < n; k++) { const t = k / n; if (Math.abs(floorAt(this.obs, ax + (bx - ax) * t, az + (bz - az) * t, y + 0.1, 0.3) - y) > 0.05) return false; }
    return true;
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
