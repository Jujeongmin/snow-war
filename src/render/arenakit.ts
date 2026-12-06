// Shared building blocks for the arena renderer: seeded random, matrices, template geometries, the palette and the
// batches every static model is merged into (one mesh per material bucket and region).
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { MapDef } from '../sim/map.ts';
// ------------------------------------------------------------------------------------------------------------------
// small helpers
// ------------------------------------------------------------------------------------------------------------------

export function rng(seed: number) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0; let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next, range: (a: number, b: number) => a + (b - a) * next(), int: (a: number, b: number) => Math.floor(a + (b - a + 1) * next()),
    pick: <T>(l: T[]): T => l[Math.floor(next() * l.length) % l.length], chance: (p: number) => next() < p,
  };
}
export type Rng = ReturnType<typeof rng>;

export const _q = new THREE.Quaternion(), _eu = new THREE.Euler(), _pv = new THREE.Vector3(), _sv = new THREE.Vector3();
/** translate * rotate (YXZ: yaw, then pitch about local x, then roll) * scale */
export function T(x: number, y: number, z: number, ry = 0, sx = 1, sy = sx, sz = sx, rx = 0, rz = 0): THREE.Matrix4 {
  _eu.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_eu);
  return new THREE.Matrix4().compose(_pv.set(x, y, z), _q, _sv.set(sx, sy, sz));
}
export const mul = (a: THREE.Matrix4, b: THREE.Matrix4) => new THREE.Matrix4().multiplyMatrices(a, b);
export const hdr = (r: number, g: number, b: number) => new THREE.Color().setRGB(r, g, b); // linear, may exceed 1
export const col = (h: number) => new THREE.Color(h);
export const lerpC = (a: number, b: number, t: number) => new THREE.Color(a).lerp(new THREE.Color(b), t);

export function seqIndex(g: THREE.BufferGeometry) {
  const n = g.attributes.position.count, idx = new (n > 65535 ? Uint32Array : Uint16Array)(n);
  for (let i = 0; i < n; i++) idx[i] = i;
  g.setIndex(new THREE.BufferAttribute(idx, 1));
}
/** faceted look: split vertices and recompute normals */
export function flat(g: THREE.BufferGeometry) {
  const f = g.index ? g.toNonIndexed() : g.clone();
  f.deleteAttribute('normal'); f.computeVertexNormals(); return f;
}
/** smooth normals across seams (lathe / cone seams) */
export function smooth(g: THREE.BufferGeometry) {
  const s = g.clone();
  for (const k of Object.keys(s.attributes)) if (k !== 'position' && k !== 'color') s.deleteAttribute(k);
  const m = mergeVertices(s, 1e-4); m.computeVertexNormals(); return m;
}

// value noise for vertex displacement
export function hash3(x: number, y: number, z: number) { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); }
export function vnoise3(x: number, y: number, z: number) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), fx = x - ix, fy = y - iy, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
  const L = (a: number, b: number, t: number) => a + (b - a) * t;
  const c = (dx: number, dy: number, dz: number) => hash3(ix + dx, iy + dy, iz + dz);
  return L(L(L(c(0, 0, 0), c(1, 0, 0), u), L(c(0, 1, 0), c(1, 1, 0), u), v), L(L(c(0, 0, 1), c(1, 0, 1), u), L(c(0, 1, 1), c(1, 1, 1), u), v), w);
}

export function catenary(a: THREE.Vector3, b: THREE.Vector3, sag: number, step: number) {
  const n = Math.max(2, Math.ceil(a.distanceTo(b) / step)), out: THREE.Vector3[] = [];
  for (let i = 0; i <= n; i++) { const t = i / n; out.push(new THREE.Vector3().lerpVectors(a, b, t).add(new THREE.Vector3(0, -sag * 4 * t * (1 - t), 0))); }
  return out;
}

// shared template geometries (only ever cloned into batches)
export const G = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl6: new THREE.CylinderGeometry(1, 1, 1, 6), cyl8: new THREE.CylinderGeometry(1, 1, 1, 8),
  cyl12: new THREE.CylinderGeometry(1, 1, 1, 12), cyl20: new THREE.CylinderGeometry(1, 1, 1, 20),
  cone6: new THREE.ConeGeometry(1, 1, 6), cone8: new THREE.ConeGeometry(1, 1, 8), cone12: new THREE.ConeGeometry(1, 1, 12),
  ico0: new THREE.IcosahedronGeometry(1, 0), ico1: new THREE.IcosahedronGeometry(1, 1), ico2: new THREE.IcosahedronGeometry(1, 2),
  oct: new THREE.OctahedronGeometry(1, 0),
  sph: new THREE.SphereGeometry(1, 12, 8),
  quad: new THREE.PlaneGeometry(1, 1),
  halfDisc: (() => { const g = new THREE.CylinderGeometry(1, 1, 1, 10, 1, false, Math.PI / 2, Math.PI); g.rotateX(-Math.PI / 2); return g; })(),
};
export const torusCache = new Map<string, THREE.TorusGeometry>();
export const torus = (r: number, t: number, rs = 6, ts = 16) => {
  const k = `${r}|${t}|${rs}|${ts}`; let g = torusCache.get(k);
  if (!g) { g = new THREE.TorusGeometry(r, t, rs, ts); torusCache.set(k, g); }
  return g;
};
export const rboxCache = new Map<string, THREE.BufferGeometry>();
export const rbox = (w: number, h: number, d: number, r: number, seg = 1) => {
  const k = `${w.toFixed(3)}|${h.toFixed(3)}|${d.toFixed(3)}|${r.toFixed(3)}|${seg}`; let g = rboxCache.get(k);
  if (!g) { g = new RoundedBoxGeometry(w, h, d, seg, r); rboxCache.set(k, g); }
  return g;
};
// triangular prism: cross-section (z, y) = (-0.5, 0), (0.5, 0), (0, 1); x from -0.5 to 0.5 (gable ends)
export const PRISM = (() => {
  const P: number[] = [];
  const tri = (a: number[], b: number[], c: number[]) => P.push(...a, ...b, ...c);
  const A = [-0.5, 0, -0.5], B = [-0.5, 0, 0.5], C = [-0.5, 1, 0], A2 = [0.5, 0, -0.5], B2 = [0.5, 0, 0.5], C2 = [0.5, 1, 0];
  tri(A, B, C); tri(A2, C2, B2); tri(A, C, C2); tri(A, C2, A2); tri(B, B2, C2); tri(B, C2, C);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals();
  return g;
})();
// 5-point star (extruded), centred, in the xy plane
export const STAR = (() => {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.42 : 1; const x = Math.cos(a) * r, y = Math.sin(a) * r; if (i) s.lineTo(x, y); else s.moveTo(x, y); }
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.25, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.08, bevelSegments: 1 });
  g.translate(0, 0, -0.125); return g;
})();

// palette
export const P = {
  snow: 0xf2f6fc, snowShade: 0xc2d0e6, snowBlue: 0xdde8f8,
  wood: 0x8a5a36, woodDark: 0x4e3220, woodLight: 0xb07a48, plank: 0x9b6a40,
  iron: 0x22252c, stone: 0x6d6870, stoneDark: 0x4d4a52, brick: 0x8e3a2a,
  gold: 0xe2b341, cream: 0xf3e6c8, needle: 0x1c4a2c, needleDark: 0x123522, needleTip: 0x2f6a3a,
  icicle: 0xbfe4ff,
};
export const FACADES = [0xa1452f, 0xc98e4c, 0x3f6a6a, 0xd9c7a0, 0x6c4a6e, 0x8a6a4a, 0x7a2f2f, 0x4f6a8a, 0xb0603a, 0x5e7550];
export const BULBS = [hdr(1.6, 0.22, 0.12), hdr(1.6, 0.95, 0.22), hdr(0.3, 0.65, 1.8), hdr(0.3, 1.45, 0.38), hdr(1.5, 0.4, 1.05), hdr(1.5, 1.05, 0.55)];
export const WARM_BULB = hdr(1.6, 1.0, 0.45);
export const warmGlass = (r: Rng) => hdr(1.0, 0.5 + r.next() * 0.18, 0.16 + r.next() * 0.12).multiplyScalar(r.chance(0.15) ? 0.45 : 0.8 + r.next() * 0.35);
export const CURTAINS = [0x8a1e1e, 0xe8dcc0, 0x2a5a3a, 0x6a2a4a, 0xc89a3a];

// ------------------------------------------------------------------------------------------------------------------
// batching: geometry is collected per (material bucket, region) and merged at the end
// ------------------------------------------------------------------------------------------------------------------

export type BK = 'std' | 'snow' | 'gloss' | 'glow';
/** per-vertex effect data: cut-away slot (0 = none), see-through weight, baked warm interior light, surface pattern */
export interface Fx { slot?: number; cone?: number; lit?: number; mat?: number }
/** surface patterns drawn by the std material (see MAT_GLSL in arena.ts) */
export const MAT = { none: 0, planks: 1, logs: 2, stone: 3, plaster: 4, floor: 5, shingle: 6, brick: 7, leaf: 8, hay: 9, siding: 10, snowyFloor: 11, rock: 12 };
export class Batch {
  parts = new Map<string, THREE.BufferGeometry[]>();
  /** triangles added so far (for budget checks) */
  tris = 0;
  private twSeed = 0;
  private hx: number; private hz: number;
  constructor(hx: number, hz: number) { this.hx = hx; this.hz = hz; }
  add(bk: BK, g: THREE.BufferGeometry, m: THREE.Matrix4 | null, c: THREE.ColorRepresentation, tw = 0, fx: Fx | null = null) {
    const geo = g.clone();
    for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'color' && k !== 'aFx') geo.deleteAttribute(k);
    if (m) geo.applyMatrix4(m);
    if (!geo.attributes.normal) geo.computeVertexNormals();
    const n = geo.attributes.position.count;
    const cc = c instanceof THREE.Color ? c : new THREE.Color(c);
    const src = geo.attributes.color as THREE.BufferAttribute | undefined;
    const ca = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      ca[i * 3] = cc.r * (src ? src.getX(i) : 1); ca[i * 3 + 1] = cc.g * (src ? src.getY(i) : 1); ca[i * 3 + 2] = cc.b * (src ? src.getZ(i) : 1);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(ca, 3));
    if (!geo.attributes.aFx) {
      const fa = new Float32Array(n * 4);
      if (fx) for (let i = 0; i < n; i++) { fa[i * 4] = fx.slot ?? 0; fa[i * 4 + 1] = fx.cone ?? 0; fa[i * 4 + 2] = fx.lit ?? 0; fa[i * 4 + 3] = fx.mat ?? 0; }
      geo.setAttribute('aFx', new THREE.BufferAttribute(fa, 4));
    }
    if (bk === 'glow') {
      const ph = (this.twSeed++ * 2.39996) % 6.2832, ta = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) { ta[i * 2] = ph; ta[i * 2 + 1] = tw; }
      geo.setAttribute('aTw', new THREE.BufferAttribute(ta, 2));
    }
    if (!geo.index) seqIndex(geo);
    this.tris += geo.index!.count / 3;
    geo.computeBoundingBox();
    const bb = geo.boundingBox!, cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2;
    let region = 'in';
    if (Math.abs(cx) > this.hx + 1.5 || Math.abs(cz) > this.hz + 1.5) region = 'o' + Math.floor(((Math.atan2(cz, cx) + Math.PI) / (Math.PI * 2)) * 6) % 6;
    const key = bk + '|' + region;
    let l = this.parts.get(key); if (!l) this.parts.set(key, (l = []));
    l.push(geo);
  }
}

/** a builder bound to a local frame (and to the effect data its pieces carry) */
export class Kit {
  B: Batch; M: THREE.Matrix4; fx: Fx | null;
  constructor(B: Batch, M: THREE.Matrix4, fx: Fx | null = null) { this.B = B; this.M = M; this.fx = fx; }
  sub(m: THREE.Matrix4) { return new Kit(this.B, mul(this.M, m), this.fx); }
  /** the same frame with other effect data */
  w(fx: Fx) { return new Kit(this.B, this.M, { ...this.fx, ...fx }); }
  g(bk: BK, geo: THREE.BufferGeometry, m: THREE.Matrix4, c: THREE.ColorRepresentation, tw = 0) { this.B.add(bk, geo, mul(this.M, m), c, tw, this.fx); }
  box(bk: BK, x: number, y: number, z: number, sx: number, sy: number, sz: number, c: THREE.ColorRepresentation, ry = 0, rx = 0, rz = 0) {
    this.B.add(bk, G.box, mul(this.M, T(x, y, z, ry, sx, sy, sz, rx, rz)), c, 0, this.fx);
  }
  /** box from its corners */
  bx(bk: BK, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, c: THREE.ColorRepresentation) {
    this.B.add(bk, G.box, mul(this.M, T((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, 0, x1 - x0, y1 - y0, z1 - z0)), c, 0, this.fx);
  }
  rbox(bk: BK, x: number, y: number, z: number, sx: number, sy: number, sz: number, r: number, c: THREE.ColorRepresentation, ry = 0, rx = 0, rz = 0, seg = 1) {
    this.B.add(bk, rbox(sx, sy, sz, Math.min(r, sx / 2 - 0.001, sy / 2 - 0.001, sz / 2 - 0.001), seg), mul(this.M, T(x, y, z, ry, 1, 1, 1, rx, rz)), c, 0, this.fx);
  }
  /** cylinder from y0 to y1 */
  cyl(bk: BK, geo: THREE.BufferGeometry, x: number, y0: number, z: number, y1: number, r: number, c: THREE.ColorRepresentation, ry = 0) {
    this.B.add(bk, geo, mul(this.M, T(x, (y0 + y1) / 2, z, ry, r, y1 - y0, r)), c, 0, this.fx);
  }
  ball(bk: BK, geo: THREE.BufferGeometry, x: number, y: number, z: number, r: number, c: THREE.ColorRepresentation, tw = 0) {
    this.B.add(bk, geo, mul(this.M, T(x, y, z, 0, r)), c, tw, this.fx);
  }
  /** a flat rectangle facing +z */
  quad(bk: BK, x: number, y: number, z: number, sx: number, sy: number, c: THREE.ColorRepresentation) { this.B.add(bk, G.quad, mul(this.M, T(x, y, z, 0, sx, sy, 1)), c, 0, this.fx); }
  /** an axis-aligned box with its own colour / pattern / light per face (faces left out are not built) */
  faces(bk: BK, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, f: Faces) {
    const g = faceBox(x0, x1, y0, y1, z0, z1, f, this.fx);
    if (g) this.B.add(bk, g, this.M, 0xffffff);
  }
  pt(x: number, y: number, z: number) { return new THREE.Vector3(x, y, z).applyMatrix4(this.M); }
}

export interface Face { c: THREE.ColorRepresentation; mat?: number; lit?: number }
export interface Faces { px?: Face | null; nx?: Face | null; py?: Face | null; ny?: Face | null; pz?: Face | null; nz?: Face | null }
const _fc = new THREE.Color();
export function faceBox(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, f: Faces, fx: Fx | null): THREE.BufferGeometry | null {
  const pos: number[] = [], nrm: number[] = [], colr: number[] = [], afx: number[] = [], idx: number[] = [];
  const quad = (face: Face | null | undefined, p: number[][], n: number[]) => {
    if (!face) return;
    const b = pos.length / 3; _fc.set(face.c);
    for (const v of p) { pos.push(v[0], v[1], v[2]); nrm.push(n[0], n[1], n[2]); colr.push(_fc.r, _fc.g, _fc.b); afx.push(fx?.slot ?? 0, fx?.cone ?? 0, face.lit ?? fx?.lit ?? 0, face.mat ?? fx?.mat ?? 0); }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  quad(f.px, [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0]);
  quad(f.nx, [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0]);
  quad(f.py, [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0]);
  quad(f.ny, [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0]);
  quad(f.pz, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1]);
  quad(f.nz, [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1]);
  if (!pos.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3)); g.setAttribute('aFx', new THREE.Float32BufferAttribute(afx, 4));
  g.setIndex(idx);
  return g;
}

export interface Ctx {
  B: Batch; R: Rng; map: MapDef; mobile: boolean; plaza: boolean;
  /** height of the drawn ground (the simulation's hills, plus the rolling backdrop outside the bounds) */
  ground: (x: number, z: number) => number;
  wires: THREE.Vector3[];
  halos: { p: THREE.Vector3; size: number; c: THREE.Color }[];
  pools: number[][];                       // ground light pools: x, z, radius, strength
  lampLights: { p: THREE.Vector3; prio: number; color: number; intensity: number; dist: number }[];
  flags: THREE.BufferGeometry[];
  fires: THREE.Vector3[];
}

export function strand(ctx: Ctx, a: THREE.Vector3, b: THREE.Vector3, sag: number, step: number, palette: THREE.Color[] | null, size = 0.05, tw = 0.55, fx: Fx | null = null) {
  const pts = catenary(a, b, sag, ctx.mobile ? step * 1.4 : step);
  if (!fx) for (let i = 0; i < pts.length - 1; i++) ctx.wires.push(pts[i], pts[i + 1]);
  pts.forEach((p, i) => {
    const c = palette ? palette[(i + ctx.wires.length) % palette.length] : WARM_BULB;
    ctx.B.add('glow', G.oct, T(p.x, p.y - size * 1.4, p.z, i, size, size * 1.3, size), c, tw, fx);
  });
}
