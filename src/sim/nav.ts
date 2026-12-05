// Path finding for bots: a 1 m grid over the arena with obstacles grown by the body radius, A* over it, then the
// path pulled tight with line-of-sight checks so bots run straight where they can.
import { segment } from './map.ts';
import type { MapDef, Obstacle } from './map.ts';

export class Nav {
  readonly cell = 1; nx: number; nz: number; ox: number; oz: number;
  blocked: Uint8Array; obs: Obstacle[]; map: MapDef;
  constructor(map: MapDef, pad = 0.5) {
    this.map = map;
    this.obs = map.obstacles.filter((o) => o.h > 0.45);
    this.nx = Math.round(map.hx * 2 / this.cell); this.nz = Math.round(map.hz * 2 / this.cell);
    this.ox = -map.hx; this.oz = -map.hz;
    this.blocked = new Uint8Array(this.nx * this.nz);
    for (let i = 0; i < this.nx; i++) for (let j = 0; j < this.nz; j++) {
      const [x, z] = this.center(i, j);
      if (Math.abs(x) > map.hx - pad || Math.abs(z) > map.hz - pad) { this.blocked[i + j * this.nx] = 1; continue; }
      for (const o of this.obs) {
        let inside: boolean;
        if (o.kind === 'cyl') inside = Math.hypot(x - o.x, z - o.z) < o.r + pad;
        else { const dx = x - o.x, dz = z - o.z, lx = dx * o.c - dz * o.s, lz = dx * o.s + dz * o.c; inside = Math.abs(lx) < o.hw + pad && Math.abs(lz) < o.hd + pad; }
        if (inside) { this.blocked[i + j * this.nx] = 1; break; }
      }
    }
  }
  center(i: number, j: number): [number, number] { return [this.ox + (i + 0.5) * this.cell, this.oz + (j + 0.5) * this.cell]; }
  cellOf(x: number, z: number): [number, number] {
    return [Math.max(0, Math.min(this.nx - 1, Math.floor((x - this.ox) / this.cell))), Math.max(0, Math.min(this.nz - 1, Math.floor((z - this.oz) / this.cell)))];
  }
  free(i: number, j: number) { return i >= 0 && j >= 0 && i < this.nx && j < this.nz && !this.blocked[i + j * this.nx]; }
  /** nearest free cell (spiral search) */
  nearestFree(i: number, j: number): [number, number] {
    if (this.free(i, j)) return [i, j];
    for (let r = 1; r < 8; r++) for (let a = -r; a <= r; a++) for (const [di, dj] of [[a, -r], [a, r], [-r, a], [r, a]]) if (this.free(i + di, j + dj)) return [i + di, j + dj];
    return [i, j];
  }
  /** can a body walk straight from a to b? */
  clear(ax: number, az: number, bx: number, bz: number, pad = 0.42): boolean {
    return segment(this.obs, ax, 0.5, az, bx, 0.5, bz, pad) >= 1;
  }

  /** world-space waypoints from a to b (b included), or [] when unreachable */
  path(ax: number, az: number, bx: number, bz: number): [number, number][] {
    if (this.clear(ax, az, bx, bz)) return [[bx, bz]];
    const [si, sj] = this.nearestFree(...this.cellOf(ax, az)), [gi, gj] = this.nearestFree(...this.cellOf(bx, bz));
    const N = this.nx * this.nz, start = si + sj * this.nx, goal = gi + gj * this.nx;
    const g = new Float32Array(N).fill(Infinity), from = new Int32Array(N).fill(-1), closed = new Uint8Array(N);
    const open: number[] = [start]; const f = new Float32Array(N).fill(Infinity);
    const h = (k: number) => { const i = k % this.nx, j = (k / this.nx) | 0; const dx = Math.abs(i - gi), dz = Math.abs(j - gj); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz); };
    g[start] = 0; f[start] = h(start);
    while (open.length) {
      let bi = 0; for (let k = 1; k < open.length; k++) if (f[open[k]] < f[open[bi]]) bi = k;
      const cur = open[bi]; open[bi] = open[open.length - 1]; open.pop();
      if (cur === goal) break;
      if (closed[cur]) continue; closed[cur] = 1;
      const ci = cur % this.nx, cj = (cur / this.nx) | 0;
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
        if (!di && !dj) continue;
        const ni = ci + di, nj = cj + dj; if (!this.free(ni, nj)) continue;
        if (di && dj && (!this.free(ci + di, cj) || !this.free(ci, cj + dj))) continue; // no corner cutting
        const nk = ni + nj * this.nx, cost = g[cur] + (di && dj ? 1.414 : 1);
        if (cost < g[nk]) { g[nk] = cost; from[nk] = cur; f[nk] = cost + h(nk); open.push(nk); }
      }
    }
    if (from[goal] < 0 && goal !== start) return [];
    const cells: [number, number][] = [];
    for (let k = goal; k !== -1 && k !== start; k = from[k]) cells.push(this.center(k % this.nx, (k / this.nx) | 0));
    cells.reverse(); cells.push([bx, bz]);
    // pull tight: from each point, jump to the farthest point still in a straight line
    const out: [number, number][] = []; let px = ax, pz = az, i = 0;
    while (i < cells.length) {
      let j = cells.length - 1;
      while (j > i && !this.clear(px, pz, cells[j][0], cells[j][1])) j--;
      out.push(cells[j]); [px, pz] = cells[j]; i = j + 1;
    }
    return out;
  }
}
