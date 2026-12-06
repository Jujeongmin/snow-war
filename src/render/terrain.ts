// The snow ground as a heightfield. Inside the bounds it is exactly the simulation's ground (groundAt); outside it
// carries on into the backdrop (rolling hills round the lake, flat streets round the plaza). Frozen water is one
// mesh for the union of the map's ice rects, with the distance to the shore baked in so the frost follows it.
import * as THREE from 'three';
import { groundAt } from '../sim/map.ts';
import type { MapDef } from '../sim/map.ts';
import { vnoise3 } from './arenakit.ts';

export interface Terrain {
  /** height of the drawn ground */
  heightAt(x: number, z: number): number;
  /** how far inside the ice (x, z) is, in metres (0 on the shore and outside, at most 2) */
  iceDepth(x: number, z: number): number;
  /** 0..1: bare rock showing through the snow on the flanks of the high hills (also baked into the ground as aRock) */
  rockAt(x: number, z: number): number;
  ground: THREE.BufferGeometry;
  ice: THREE.BufferGeometry | null;
}

const smooth01 = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function makeTerrain(map: MapDef, opts: { mobile: boolean; rolling: number; rock: number }): Terrain {
  const { hx, hz } = map;
  // ---- ice: a coarse mask and the distance to the shore ----
  const C = 0.25, nx = Math.ceil((hx * 2 + 8) / C), nz = Math.ceil((hz * 2 + 8) / C), ox = -hx - 4, oz = -hz - 4;
  const mask = new Uint8Array(nx * nz);
  const inIce = (x: number, z: number) => map.ice.some((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);
  if (map.ice.length) for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) mask[j * nx + i] = inIce(ox + (i + 0.5) * C, oz + (j + 0.5) * C) ? 1 : 0;
  const RAD = 8; // cells
  /** signed distance to the shore: > 0 inside the ice, < 0 outside (clamped to +-2) */
  const shore = (x: number, z: number) => {
    if (!map.ice.length) return -2;
    const ci = Math.floor((x - ox) / C), cj = Math.floor((z - oz) / C);
    const me = ci >= 0 && cj >= 0 && ci < nx && cj < nz ? mask[cj * nx + ci] : 0;
    let best = RAD * C;
    for (let dj = -RAD; dj <= RAD; dj++) for (let di = -RAD; di <= RAD; di++) {
      const i = ci + di, j = cj + dj;
      const v = i >= 0 && j >= 0 && i < nx && j < nz ? mask[j * nx + i] : 0;
      if (v === me) continue;
      // distance to that cell's box
      const ex = Math.max(0, Math.abs(x - (ox + (i + 0.5) * C)) - C / 2), ez = Math.max(0, Math.abs(z - (oz + (j + 0.5) * C)) - C / 2);
      const d = Math.hypot(ex, ez); if (d < best) best = d;
    }
    return me ? best : -best;
  };
  const iceDepth = (x: number, z: number) => Math.max(0, shore(x, z));

  const base = (x: number, z: number) => {
    let g = groundAt(map, x, z);
    const d = Math.max(Math.abs(x) - hx, Math.abs(z) - hz);
    if (d > 3 && opts.rolling > 0) {
      const k = smooth01(3, 45, d);
      g += opts.rolling * k * (vnoise3(x * 0.028 + 3.1, 0.5, z * 0.028) * 7 + vnoise3(x * 0.09, 1.5, z * 0.09 + 7) * 1.6 - 1.2 * (1 - k));
      if (g < 0) g = Math.max(g, -0.4);
    }
    return g;
  };
  const heightAt = base;
  /** the mesh surface: the ground, dipped under the ice and banked up a little along the shore */
  const surf = (x: number, z: number) => {
    let y = base(x, z);
    if (map.ice.length && Math.abs(x) < hx + 3 && Math.abs(z) < hz + 3) {
      const s = shore(x, z), wob = (vnoise3(x * 0.9, 2.2, z * 0.9) - 0.5) * 0.3;
      if (s > 0) y += 0.07 * (1 - smooth01(0, 0.3, s + wob * 0.4)) - 0.3 * smooth01(0.12, 0.8, s + wob);
      else y += 0.07 * (1 - smooth01(0, 0.9, -s)) * (0.7 + wob);
    }
    return y;
  };

  // ---- bare rock: patches stretched down the slope on the flanks of the high hills (polar noise, no seam) ----
  const high = map.hills.filter((h) => h.h >= 1.4);
  const rockAt = (x: number, z: number) => {
    if (opts.rock <= 0) return 0;
    let best = 0;
    high.forEach((h, i) => {
      const R = (h.rx + h.rz) / 2, dx = x - h.x, dz = z - h.z, rm = Math.hypot(dx, dz), r = rm / R;
      if (r > 1.02 || r < 0.15) return;
      const band = smooth01(0.2, 0.4, r) * (1 - smooth01(0.84, 1.0, r));
      const e = 0.35, gx = (groundAt(map, x + e, z) - groundAt(map, x - e, z)) / (2 * e), gz = (groundAt(map, x, z + e) - groundAt(map, x, z - e)) / (2 * e);
      const steep = smooth01(0.22, 0.42, Math.hypot(gx, gz));
      const cx = dx / (rm || 1), cz = dz / (rm || 1);
      const n = vnoise3(cx * 3.2 + i * 7.3, cz * 3.2, rm / 4.5) * 0.62 + vnoise3(cx * 8 + 2.1, cz * 8 + i, rm / 1.8) * 0.38;
      best = Math.max(best, band * steep * smooth01(0.5, 0.63, n));
    });
    return best * opts.rock;
  };

  // ---- ground mesh: fine inside the bounds, growing cells out to the horizon ----
  const fine = opts.mobile ? 1.0 : 0.5;
  const axis = (h: number) => {
    const a: number[] = [];
    const n = Math.ceil((h + 4) / fine);
    for (let i = -n; i <= n; i++) a.push(i * fine);
    let step = fine, x = n * fine;
    while (x < 260) { step = Math.min(40, step * 1.35); x += step; a.push(x); a.unshift(-x); }
    return a;
  };
  const xs = axis(hx), zs = axis(hz), W = xs.length, D = zs.length;
  const pos = new Float32Array(W * D * 3), nrm = new Float32Array(W * D * 3), rk = new Float32Array(W * D);
  for (let j = 0; j < D; j++) for (let i = 0; i < W; i++) {
    const x = xs[i], z = zs[j], k = (j * W + i) * 3, y = surf(x, z);
    pos[k] = x; pos[k + 1] = y; pos[k + 2] = z; rk[j * W + i] = rockAt(x, z);
    const e = 0.25, dx = (surf(x + e, z) - surf(x - e, z)) / (2 * e), dz = (surf(x, z + e) - surf(x, z - e)) / (2 * e), l = Math.hypot(dx, 1, dz);
    nrm[k] = -dx / l; nrm[k + 1] = 1 / l; nrm[k + 2] = -dz / l;
  }
  const idx = new Uint32Array((W - 1) * (D - 1) * 6);
  let q = 0;
  for (let j = 0; j < D - 1; j++) for (let i = 0; i < W - 1; i++) {
    const a = j * W + i, b = a + 1, c = a + W, d = c + 1;
    idx[q++] = a; idx[q++] = c; idx[q++] = b; idx[q++] = b; idx[q++] = c; idx[q++] = d;
  }
  const ground = new THREE.BufferGeometry();
  ground.setAttribute('position', new THREE.BufferAttribute(pos, 3)); ground.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  ground.setAttribute('aRock', new THREE.BufferAttribute(rk, 1));
  ground.setIndex(new THREE.BufferAttribute(idx, 1));
  ground.computeBoundingSphere(); ground.computeBoundingBox();

  // ---- ice mesh ----
  let ice: THREE.BufferGeometry | null = null;
  if (map.ice.length) {
    const cut = (vals: number[]) => {
      const u = [...new Set(vals.map((v) => +v.toFixed(3)))].sort((a, b) => a - b), out: number[] = [];
      for (let i = 0; i < u.length - 1; i++) { const n = Math.max(1, Math.ceil((u[i + 1] - u[i]) / 1.0)); for (let k = 0; k < n; k++) out.push(u[i] + ((u[i + 1] - u[i]) * k) / n); }
      out.push(u[u.length - 1]); return out;
    };
    const ax = cut(map.ice.flatMap((r) => [r.x0, r.x1])), az = cut(map.ice.flatMap((r) => [r.z0, r.z1]));
    const P: number[] = [], Dd: number[] = [], I: number[] = [], vid = new Map<number, number>();
    const vert = (i: number, j: number) => {
      const key = j * ax.length + i; let v = vid.get(key);
      if (v === undefined) { v = P.length / 3; vid.set(key, v); P.push(ax[i], 0.012, az[j]); Dd.push(Math.max(0, shore(ax[i], az[j]))); }
      return v;
    };
    for (let j = 0; j < az.length - 1; j++) for (let i = 0; i < ax.length - 1; i++) {
      if (!inIce((ax[i] + ax[i + 1]) / 2, (az[j] + az[j + 1]) / 2)) continue;
      const a = vert(i, j), b = vert(i + 1, j), c = vert(i, j + 1), d = vert(i + 1, j + 1);
      I.push(a, c, b, b, c, d);
    }
    ice = new THREE.BufferGeometry();
    ice.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    ice.setAttribute('aShore', new THREE.Float32BufferAttribute(Dd, 1));
    ice.setIndex(I); ice.computeVertexNormals(); ice.computeBoundingSphere();
  }
  return { heightAt, iceDepth, rockAt, ground, ice };
}
