// Procedural "felted wool plush" Santa.
// Shapes are signed distance functions blended with smooth-min, then meshed as ONE seamless surface
// (naive surface nets). Each vertex carries colour, fur, surface and texture-kind data for the shader.

// ---------- types ----------
export type Vec3 = [number, number, number];
/** bounding sphere [x, y, z, r] */
export type Sphere4 = [number, number, number, number];
export type SDF = (x: number, y: number, z: number) => number;
export interface HeadRot { pitch: number; yaw: number; roll: number }
export interface Pose { head: HeadRot; sit: boolean; rest?: boolean; yOffset?: number; gaze: [number, number] }
export type PoseName = 'stand' | 'poster' | 'rest';
/** [bone name, parent bone name (null for the root), rest position (bind pose, world space)] */
export type BoneDef = [string, string | null, Vec3];
/** one SDF part of the character; `bone` is a bone name, or 'torso' / 'hat' for parts spread over several bones */
interface Part {
  mat: number; k: number; bone: string; fn: SDF; bx: number; by: number; bz: number; br: number;
  head?: boolean; raw?: SDF;
}
/** a hand SDF carrying its bounding sphere */
type HandSDF = SDF & { b?: Sphere4 };
/** mesh data produced by generateSanta (transferable between threads) */
export interface SantaMeshData {
  position: Float32Array; normal: Float32Array; color: Float32Array; fur: Float32Array; surf: Float32Array;
  kind: Float32Array; knit: Float32Array; skinIndex: Uint16Array; skinWeight: Float32Array;
  index: Uint32Array; furIndex: Uint32Array;
  stats: { verts: number; tris: number; furTris: number; evals: number; ms: number };
}
export interface Band {
  cy: number; t0: number; r0: number; r1: number; hz: number; rr: number; tilt: number; py: number; pz: number;
  pts: Vec3[]; rad: number[];
  vc?: number; // set right after the declaration (cy - py)
}

// ---------- materials ----------
export const MAT = { RED: 0, WOOL: 1, SKIN: 2, CHEEK: 3, NOSE: 4, BOOT: 5, BELT: 6, MOUTH: 7, TONGUE: 8, HAIR: 9, HAT: 10 };
export const COLOR = [
  [0.5, 0.022, 0.035], // RED suit (boucle)
  [1.0, 1.0, 0.99], // WOOL
  [0.86, 0.42, 0.31], // SKIN felted peach
  [0.85, 0.22, 0.2], // CHEEK
  [0.86, 0.3, 0.26], // NOSE salmon pink
  [0.075, 0.072, 0.078], // BOOT dark felt
  [0.045, 0.042, 0.046], // BELT leather
  [0.12, 0.012, 0.02], // MOUTH
  [0.62, 0.1, 0.16], // TONGUE
  [0.96, 0.955, 0.94], // HAIR
  [0.54, 0.025, 0.04], // HAT knit
];
// [fur length, strand frequency]
const FUR = [
  [0.02, 230], [0.032, 150], [0.0055, 420], [0.0055, 420], [0, 1],
  [0.016, 190], [0, 1], [0, 1], [0, 1], [0.03, 150], [0.022, 240],
];
// [roughness, sheen, clearcoat]
const SURF = [
  [0.95, 1, 0], [0.95, 1, 0], [0.86, 0.55, 0], [0.86, 0.55, 0], [0.44, 0.25, 0.3],

  [0.95, 1, 0], [0.4, 0.1, 0.55], [0.6, 0.1, 0], [0.4, 0.1, 0.3], [0.95, 1, 0], [0.95, 1, 0],
];
// texture kind [boucle, knit, leather, felt]
const KIND = [[1, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 1], [0, 0, 0, 1], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 1, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 1, 0, 0]];

// ---------- math helpers ----------
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
function smin(a: number, b: number, k: number) { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; }
function smax(a: number, b: number, k: number) { return -smin(-a, -b, k); }
function hash(i, j, k) {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 1440662683)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function vnoise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  let fx = x - xi, fy = y - yi, fz = z - zi;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const l = (a, b, t) => a + (b - a) * t;
  return l(
    l(l(hash(xi, yi, zi), hash(xi + 1, yi, zi), fx), l(hash(xi, yi + 1, zi), hash(xi + 1, yi + 1, zi), fx), fy),
    l(l(hash(xi, yi, zi + 1), hash(xi + 1, yi, zi + 1), fx), l(hash(xi, yi + 1, zi + 1), hash(xi + 1, yi + 1, zi + 1), fx), fy),
    fz) * 2 - 1;
}
// cloud-like lumps for wool masses
const clumps = (x, y, z, amp = 1) => amp * (0.024 * vnoise(x * 13 + 3.1, y * 13, z * 13) + 0.010 * vnoise(x * 31, y * 31 + 7.7, z * 31));
const feltLumps = (x, y, z) => 0.004 * vnoise(x * 9, y * 9, z * 9);

function sphere(x: number, y: number, z: number, cx: number, cy: number, cz: number, r: number) { return Math.hypot(x - cx, y - cy, z - cz) - r; }
function ellipsoid(x, y, z, cx, cy, cz, rx, ry, rz) {
  x -= cx; y -= cy; z -= cz;
  const k0 = Math.hypot(x / rx, y / ry, z / rz), k1 = Math.hypot(x / (rx * rx), y / (ry * ry), z / (rz * rz));
  return k1 === 0 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
}
function ellipsoidRotZ(x, y, z, cx, cy, cz, rx, ry, rz, ang) {
  const c = Math.cos(ang), s = Math.sin(ang), dx = x - cx, dy = y - cy;
  return ellipsoid(c * dx + s * dy, -s * dx + c * dy, z, 0, 0, cz, rx, ry, rz);
}
// iq round cone (capsule when r1 == r2)
function roundCone(px: number, py: number, pz: number, a: number[], b: number[], r1: number, r2: number) {
  const bax = b[0] - a[0], bay = b[1] - a[1], baz = b[2] - a[2];
  const l2 = bax * bax + bay * bay + baz * baz, rr = r1 - r2, a2 = l2 - rr * rr, il2 = 1 / l2;
  const pax = px - a[0], pay = py - a[1], paz = pz - a[2];
  const y = pax * bax + pay * bay + paz * baz, z = y - l2;
  const xx = pax * l2 - bax * y, xy = pay * l2 - bay * y, xz = paz * l2 - baz * y;
  const x2 = xx * xx + xy * xy + xz * xz, y2 = y * y * l2, z2 = z * z * l2;
  const k = Math.sign(rr) * rr * rr * x2;
  if (Math.sign(z) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
  if (Math.sign(y) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
  return (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
}
function torusAxis(x: number, y: number, z: number, c: number[], ax: number[], R: number, r: number) {
  const qx = x - c[0], qy = y - c[1], qz = z - c[2];
  const h = qx * ax[0] + qy * ax[1] + qz * ax[2];
  const rad = Math.hypot(qx - ax[0] * h, qy - ax[1] * h, qz - ax[2] * h);
  return Math.hypot(rad - R, h) - r;
}
function roundBox2(px, py, bx, by, r) { // 2D rounded box
  const qx = Math.abs(px) - bx + r, qy = Math.abs(py) - by + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}
const norm = (v: number[]): number[] => { const l = Math.hypot(...v); return v.map((a) => a / l); };

// ---------- shared geometry params (also used by the accessory meshes) ----------
export const HEAD: Vec3 = [0, 1.75, 0.02];
export const EYES: [number, number][] = [[-0.126, 1.835], [0.126, 1.835]];
// short coat: the fur hem sits right under the belt (key art), short thick legs come out below it
export const BELT_Y = 0.64;
const HEM_Y = 0.455;
// hat: a fat knitted cone that flops to Santa's right/back
const HAT: [Vec3, number][] = [
  [[0, 2.51, -0.05], 0.55], [[-0.03, 2.68, -0.08], 0.5], [[-0.17, 2.81, -0.12], 0.4], [[-0.42, 2.87, -0.16], 0.31],
  [[-0.68, 2.76, -0.2], 0.25], [[-0.89, 2.58, -0.23], 0.21], [[-1.04, 2.4, -0.25], 0.175],
];
export const POMPOM: Vec3 = [-1.13, 2.27, -0.27];
// thick, puffy fur brim (the key art's brim is about 1.5 eye-heights thick; a strip of forehead shows above the brows)
const BRIM: { c: Vec3; R: number; rz: number; tilt: number; dip: number; r: number; n: number; pts: Vec3[] } = { c: [0, 2.298, -0.03], R: 0.52, rz: 0.45, tilt: 0.085, dip: 0.07, r: 0.24, n: 56, pts: [] };
for (let i = 0; i < BRIM.n; i++) {
  const f = (i / BRIM.n) * 2 * Math.PI, sx = Math.cos(f), sz = Math.sin(f);
  BRIM.pts.push([BRIM.R * sx, BRIM.c[1] + BRIM.tilt * sz - BRIM.dip * sx * sx, BRIM.c[2] + BRIM.rz * sz]);
}
// height of the brim's centre line above (x, z): used to trim the hat so no knit shows under the brim
const brimY = (x, z) => BRIM.c[1] + BRIM.tilt * clamp((z - BRIM.c[2]) / BRIM.rz, -1, 1) - BRIM.dip * Math.min((x / BRIM.R) ** 2, 1);
// headset: the band lies in a plane through the ear-cup axis, tilted forward so it crosses the
// upper FRONT of the hat (key art), and follows the hat envelope in that plane (profile computed below).
// band-plane coords: u = x, v = up the plane (from the cup axis), w = plane normal.
export const BAND: Band = { cy: 2.1, t0: 0.42, r0: -0.038, r1: 0.046, hz: 0.08, rr: 0.03, tilt: 0.36, py: 1.9, pz: -0.04, pts: [], rad: [] };
BAND.vc = BAND.cy - BAND.py;
export function bandToWorld(u: number, v: number, w: number): Vec3 {
  const c = Math.cos(BAND.tilt), s = Math.sin(BAND.tilt);
  return [u, BAND.py + v * c - w * s, BAND.pz + v * s + w * c];
}
// big ear cups (key art: ~2.3 eye-heights across), centred a little above the eyes
export const CUP = { y: 1.9, z: -0.04, inner: 0.62, R: 0.34, scale: 1.36 };

// ---------- pose / head transform ----------
// head parts are modelled in a neutral frame and rotated about the neck pivot (Euler YXZ, same as THREE)
export const POSES: Record<PoseName, Pose> = {
  stand: { head: { pitch: 0, yaw: 0, roll: 0 }, sit: false, gaze: [0, -0.1] },
  poster: { head: { pitch: 0.18, yaw: -0.22, roll: 0.14 }, sit: true, yOffset: -0.2, gaze: [0.28, -0.75] },
  rest: { head: { pitch: 0, yaw: 0, roll: 0 }, sit: false, rest: true, gaze: [0.0, -0.3] },
};
export const NECK: Vec3 = [0, 1.3, 0]; // neck pivot in the neutral head frame
// the whole head sits a little lower on the body (short, squat plush proportions)
export const HEAD_DROP = 0.085;
export const NECK_W: Vec3 = [NECK[0], NECK[1] - HEAD_DROP, NECK[2]]; // the same pivot in world space
export function headMatrix(h: HeadRot): number[] {
  const cx = Math.cos(h.pitch), sx = Math.sin(h.pitch), cy = Math.cos(h.yaw), sy = Math.sin(h.yaw), cz = Math.cos(h.roll), sz = Math.sin(h.roll);
  // R = Ry * Rx * Rz (row-major)
  return [
    cy * cz + sy * sx * sz, -cy * sz + sy * sx * cz, sy * cx,
    cx * sz, cx * cz, -sx,
    -sy * cz + cy * sx * sz, sy * sz + cy * sx * cz, cy * cx,
  ];
}
let HM = headMatrix(POSES.stand.head);
let hx = 0, hy = 0, hz = 0;
function toHead(x: number, y: number, z: number) { // world -> neutral head frame (R^T)
  const dx = x - NECK_W[0], dy = y - NECK_W[1], dz = z - NECK_W[2];
  hx = HM[0] * dx + HM[3] * dy + HM[6] * dz + NECK[0];
  hy = HM[1] * dx + HM[4] * dy + HM[7] * dz + NECK[1];
  hz = HM[2] * dx + HM[5] * dy + HM[8] * dz + NECK[2];
}
export function fromHead(p: number[], M: number[] = HM): Vec3 { // neutral head frame -> world
  const dx = p[0] - NECK[0], dy = p[1] - NECK[1], dz = p[2] - NECK[2];
  return [M[0] * dx + M[1] * dy + M[2] * dz + NECK_W[0], M[3] * dx + M[4] * dy + M[5] * dz + NECK_W[1], M[6] * dx + M[7] * dy + M[8] * dz + NECK_W[2]];
}

export const BONES: BoneDef[] = [
  ['hips', null, [0, 0.5, 0]], ['spine', 'hips', [0, 0.72, 0]], ['head', 'spine', [0, 1.215, 0]],
  ['upperArmL', 'spine', [0.56, 1.13, -0.02]], ['foreArmL', 'upperArmL', [0.92, 1.105, -0.02]], ['handL', 'foreArmL', [1.22, 1.085, 0]],
  ['upperArmR', 'spine', [-0.56, 1.13, -0.02]], ['foreArmR', 'upperArmR', [-0.92, 1.105, -0.02]], ['handR', 'foreArmR', [-1.22, 1.085, 0]],
  ['thighL', 'hips', [0.33, 0.42, 0]], ['shinL', 'thighL', [0.34, 0.27, 0.01]], ['footL', 'shinL', [0.35, 0.08, 0.02]],
  ['thighR', 'hips', [-0.33, 0.42, 0]], ['shinR', 'thighR', [-0.34, 0.27, 0.01]], ['footR', 'shinR', [-0.35, 0.08, 0.02]],
];
// floppy hat tail: three bones along the tail (the dome under the headband stays with the head) + the pompom
const HAT_J = [3, 4, 5, 6];
['hat1', 'hat2', 'hat3', 'pom'].forEach((n, i) => {
  const p = HAT[HAT_J[i]][0];
  BONES.push([n, i ? BONES[BONES.length - 1][0] : 'head', [p[0], p[1] - HEAD_DROP, p[2]]]);
});
const BONE_ID: Record<string, number> = Object.fromEntries(BONES.map((b, i) => [b[0], i]));
// bone weights along the hat chain: u = position along the chain in segments (0 = base .. 6 = tip)
const HAT_BONES = ['head', 'hat1', 'hat2', 'hat3', 'pom'].map((n) => BONE_ID[n]);
const hatW = new Float64Array(5);
function hatWeights(u: number) {
  // joints at u = 3, 4, 5 (blend half-width 0.42, the first one only on the tail side so the pressed-in
  // groove under the headband never moves) and the pompom takes over just before the tip
  const s1 = smooth01((u - 3.0) / 0.7), s2 = smooth01((u - 3.58) / 0.84), s3 = smooth01((u - 4.58) / 0.84), s4 = smooth01((u - 5.55) / 0.4);
  hatW[0] = 1 - s1; hatW[1] = s1 - s2; hatW[2] = s2 - s3; hatW[3] = s3 - s4; hatW[4] = s4;
  for (let i = 0; i < 5; i++) if (hatW[i] < 0) hatW[i] = 0;
  return hatW;
}
function smooth01(t: number) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
// soft position along the hat chain for a point in the neutral head frame
function hatU(x, y, z) {
  let dmin = 1e9;
  HS.forEach((g, i) => {
    const px = x - g.A[0], py = y - g.A[1], pz = z - g.A[2];
    const t = clamp((px * g.dn[0] + py * g.dn[1] + pz * g.dn[2]) / g.L, 0, 1);
    const qx = px - g.dn[0] * t * g.L, qy = py - g.dn[1] * t * g.L, qz = pz - g.dn[2] * t * g.L;
    const T = hsTmp[i]; T[0] = Math.hypot(qx, qy, qz) - (g.rA + (g.rB - g.rA) * t); T[5] = i + t;
    dmin = Math.min(dmin, T[0]);
  });
  let ws = 0, U = 0;
  for (const T of hsTmp) { const w = Math.exp(-(T[0] - dmin) / 0.03); ws += w; U += w * T[5]; }
  return U / ws;
}
const SD = (s: number) => (s > 0 ? 'L' : 'R');

// ---------- hat + headband geometry (neutral head frame) ----------
function hatChain(x, y, z) {
  let d = 1e9;
  for (let i = 0; i < HAT.length - 1; i++) d = smin(d, roundCone(x, y, z, HAT[i][0], HAT[i + 1][0], HAT[i][1], HAT[i + 1][1]), 0.05);
  return d;
}
function brimTorus(x, y, z) { // tube swept along the saddle ring (only the nearby segments)
  const f = Math.atan2((z - BRIM.c[2]) / BRIM.rz, x / BRIM.R), i0 = Math.round((f / (2 * Math.PI)) * BRIM.n);
  let d = 1e9;
  for (let k = -3; k <= 2; k++) {
    const a = BRIM.pts[(((i0 + k) % BRIM.n) + BRIM.n) % BRIM.n], b = BRIM.pts[(((i0 + k + 1) % BRIM.n) + BRIM.n) % BRIM.n];
    d = Math.min(d, roundCone(x, y, z, a, b, BRIM.r, BRIM.r));
  }
  return d;
}
// headband profile: radius of the hat/brim envelope as seen from (0, BAND.cy) in the band plane
(function computeBand() {
  // only the hat's dome + brim carry the band; the floppy tail passes under it
  const dome = (x, y, z) => { let d = 1e9; for (let i = 0; i < 3; i++) d = smin(d, roundCone(x, y, z, HAT[i][0], HAT[i + 1][0], HAT[i][1], HAT[i + 1][1]), 0.05); return d; };
  const env = (u, v) => { const p = bandToWorld(u, v, 0); return Math.min(dome(p[0], p[1], p[2]) - 0.006, brimTorus(p[0], p[1], p[2]) - 0.02); };
  const n = 72, raw = [];
  for (let i = 0; i <= n; i++) {
    const t = BAND.t0 + ((Math.PI - 2 * BAND.t0) * i) / n, dx = Math.cos(t), dy = Math.sin(t);
    let r = 1.8;
    while (r > 0.2 && env(dx * r, BAND.vc + dy * r) > 0) r -= 0.002;
    raw.push(r);
  }
  // a stiff band bridges dips: local max, then smooth
  const W = 5, mx = raw.map((_, i) => Math.max(...raw.slice(Math.max(0, i - W), i + W + 1)));
  let sm = mx.slice();
  for (let it = 0; it < 4; it++) sm = sm.map((_, i) => { let a = 0, c = 0; for (let k = -3; k <= 3; k++) { const j = clamp(i + k, 0, n); a += sm[j]; c++; } return a / c; });
  BAND.rad = sm;
  BAND.pts = sm.map((r, i) => { const t = BAND.t0 + ((Math.PI - 2 * BAND.t0) * i) / n; return bandToWorld(Math.cos(t) * r, BAND.vc + Math.sin(t) * r, 0); });
})();
export function bandRadius(t: number) {
  const n = BAND.rad.length - 1, f = clamp(((t - BAND.t0) / (Math.PI - 2 * BAND.t0)) * n, 0, n), i = Math.min(Math.floor(f), n - 1), u = f - i;
  return BAND.rad[i] * (1 - u) + BAND.rad[i + 1] * u;
}
// SDF of the band's volume (rounded rectangle swept along the profile), used to press it into the hat
const BCOS = Math.cos(BAND.tilt), BSIN = Math.sin(BAND.tilt);
function bandDist(x, y, z) {
  const y0 = y - BAND.py, z0 = z - BAND.pz;
  const dx = x, dy = y0 * BCOS + z0 * BSIN - BAND.vc, w = -y0 * BSIN + z0 * BCOS, r = Math.hypot(dx, dy);
  let t = Math.atan2(dy, dx); if (t < -Math.PI / 2) t += 2 * Math.PI;
  const te = clamp(t, BAND.t0, Math.PI - BAND.t0), rb = bandRadius(te);
  const along = Math.abs(t - te) * r; // distance past the band ends
  const d2 = roundBox2(r - rb - (BAND.r0 + BAND.r1) / 2, w, (BAND.r1 - BAND.r0) / 2, BAND.hz, BAND.rr);

  return along > 0 ? Math.hypot(Math.max(d2, 0), along) : d2;
}
// ear cups press the hair / beard flat
function cupCarve(x, y, z) {
  const ax = Math.abs(x), rad = Math.hypot(y - CUP.y, z - CUP.z);
  return Math.max(rad - (CUP.R - 0.01), CUP.inner - ax, ax - 0.95);
}

// knit coordinates on the hat: arc length along the chain and angle around it (seam at the back)
const STITCH_W = 0.032, STITCH_H = 0.038;
const HS: { A: Vec3; L: number; dn: number[]; e1: number[]; e2: number[]; rA: number; rB: number; s0: number }[] = [];
{
  let acc = 0, e1 = [0, 0, 1];
  for (let i = 0; i < HAT.length - 1; i++) {
    const A = HAT[i][0], B = HAT[i + 1][0], d = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], L = Math.hypot(...d), dn = d.map((v) => v / L);
    const de = e1[0] * dn[0] + e1[1] * dn[1] + e1[2] * dn[2];
    e1 = norm([e1[0] - dn[0] * de, e1[1] - dn[1] * de, e1[2] - dn[2] * de]);
    const e2 = [dn[1] * e1[2] - dn[2] * e1[1], dn[2] * e1[0] - dn[0] * e1[2], dn[0] * e1[1] - dn[1] * e1[0]];
    HS.push({ A, L, dn, e1, e2, rA: HAT[i][1], rB: HAT[i + 1][1], s0: acc });
    acc += L;
  }
}
const hsTmp = HS.map(() => new Float64Array(6));
function hatKnit(x, y, z) {
  let dmin = 1e9;
  HS.forEach((g, i) => {
    const px = x - g.A[0], py = y - g.A[1], pz = z - g.A[2];
    const t = clamp((px * g.dn[0] + py * g.dn[1] + pz * g.dn[2]) / g.L, 0, 1);
    const qx = px - g.dn[0] * t * g.L, qy = py - g.dn[1] * t * g.L, qz = pz - g.dn[2] * t * g.L;
    const r = Math.hypot(qx, qy, qz) || 1e-6, rr = g.rA + (g.rB - g.rA) * t;
    const T = hsTmp[i]; T[0] = r - rr; T[1] = g.s0 + t * g.L; T[2] = (qx * g.e1[0] + qy * g.e1[1] + qz * g.e1[2]) / r;
    T[3] = (qx * g.e2[0] + qy * g.e2[1] + qz * g.e2[2]) / r; T[4] = rr;
    dmin = Math.min(dmin, T[0]);
  });
  let ws = 0, S = 0, cx = 0, cy = 0, rho = 0;
  for (const T of hsTmp) { const w = Math.exp(-(T[0] - dmin) / 0.03); ws += w; S += w * T[1]; cx += w * T[2]; cy += w * T[3]; rho += w * T[4]; }
  const cl = Math.hypot(cx, cy) || 1, k = rho / ws / STITCH_W;
  return [(cx / cl) * k, (cy / cl) * k, S / ws / STITCH_H];
}

// ---------- the character ----------
// round, wide belly (key art: the belly is about as wide as the headset), low soft shoulders
function torso(x, y, z) {
  let d = ellipsoid(x, y, z, 0, 0.84, 0, 0.75, 0.58, 0.66);
  d = smin(d, ellipsoid(x, y, z, 0, 0.55, 0, 0.8, 0.33, 0.7), 0.18);
  d = smin(d, ellipsoid(x, y, z, 0, 1.2, -0.02, 0.5, 0.2, 0.4), 0.15);
  return d + feltLumps(x, y, z);
}

let C: Part[] = [];
let mouthCarve: SDF, tongue: SDF;
function buildComponents(pose: Pose) {
C = [];
HM = headMatrix(pose.head);
let headPart = false;
const add = (mat: number, k: number, fn: SDF, b: number[], bone?: string) => {
  if (bone === undefined) bone = headPart ? 'head' : 'spine';
  if (headPart) {
    const c = fromHead([b[0], b[1], b[2]]);
    const f = fn;
    C.push({ mat, k, bone, head: true, raw: f, fn: (x, y, z) => { toHead(x, y, z); return f(hx, hy, hz); }, bx: c[0], by: c[1], bz: c[2], br: b[3] });
  } else C.push({ mat, k, bone, fn, bx: b[0], by: b[1], bz: b[2], br: b[3] });
};

// body
add(MAT.RED, 0.1, torso, [0, 0.8, 0, 1.0], 'torso');
// hem trim: a puffy band that follows the coat surface
add(MAT.WOOL, 0.03, (x, y, z) => smax(torso(x, y, z) - 0.1, Math.abs(y - HEM_Y) - 0.08, 0.06) - clumps(x, y, z), [0, HEM_Y, 0, 1.06], 'hips');
// wide leather belt riding on the coat
add(MAT.BELT, 0.012, (x, y, z) => smax(torso(x, y, z) - 0.03, Math.abs(y - BELT_Y) - 0.085, 0.022), [0, BELT_Y, 0, 0.98], 'torso');


// legs + boots
for (const s of [-1, 1]) {
  if (pose.rest) {
    // thigh / shin / boot are separate parts so each follows its own bone
    // short, thick plush legs with big round teddy-bear boots and fat fur cuffs (key art)
    const hip = [0.33 * s, 0.42, 0], knee = [0.34 * s, 0.27, 0.01], ank = [0.35 * s, 0.08, 0.02];
    add(MAT.RED, 0.06, (x, y, z) => roundCone(x, y, z, hip, knee, 0.27, 0.26) + feltLumps(x, y, z), [0.335 * s, 0.345, 0, 0.42], 'thigh' + SD(s));
    add(MAT.RED, 0.06, (x, y, z) => roundCone(x, y, z, knee, ank, 0.26, 0.245) + feltLumps(x, y, z), [0.345 * s, 0.185, 0.015, 0.42], 'shin' + SD(s));
    add(MAT.BOOT, 0.05, (x, y, z) => smax(smin(ellipsoid(x, y, z, 0.35 * s, -0.03, 0.07, 0.275, 0.215, 0.31),
      ellipsoid(x, y, z, 0.35 * s, 0.05, 0.02, 0.25, 0.17, 0.25), 0.08), -(y + 0.22), 0.05) + feltLumps(x, y, z), [0.35 * s, -0.02, 0.06, 0.45], 'foot' + SD(s));
    add(MAT.WOOL, 0.03, (x, y, z) => torusAxis(x, y, z, [0.35 * s, 0.15, 0.02], [0, 1, 0], 0.25, 0.09) - clumps(x, y, z, 0.8), [0.35 * s, 0.15, 0.02, 0.43], 'shin' + SD(s));
  } else if (!pose.sit) {
    add(MAT.RED, 0.08, (x, y, z) => roundCone(x, y, z, [0.26 * s, 0.38, 0], [0.28 * s, 0.2, 0.02], 0.2, 0.185) + feltLumps(x, y, z), [0.27 * s, 0.29, 0.01, 0.32]);
    add(MAT.BOOT, 0.05, (x, y, z) => smin(ellipsoid(x, y, z, 0.29 * s, 0.13, 0.13, 0.25, 0.17, 0.33),
      ellipsoid(x, y, z, 0.28 * s, 0.2, 0.02, 0.2, 0.15, 0.2), 0.08) + feltLumps(x, y, z), [0.28 * s, 0.15, 0.06, 0.4]);
    add(MAT.WOOL, 0.03, (x, y, z) => torusAxis(x, y, z, [0.28 * s, 0.27, 0.02], [0, 1, 0], 0.2, 0.085) - clumps(x, y, z, 0.9), [0.28 * s, 0.27, 0.02, 0.32]);
  } else {
    // sitting: thick legs stretched forward in a V, big round boot soles facing the viewer
    const hip = [0.28 * s, 0.46, 0.12], knee = [0.5 * s, 0.45, 0.45], ank = [0.66 * s, 0.44, 0.7];
    add(MAT.RED, 0.08, (x, y, z) => smin(roundCone(x, y, z, hip, knee, 0.22, 0.2), roundCone(x, y, z, knee, ank, 0.2, 0.18), 0.05) + feltLumps(x, y, z), [0.4 * s, 0.45, 0.44, 0.52]);
    const ax = norm([ank[0] - knee[0], 0, ank[2] - knee[2]]);
    const bc = [ank[0] + ax[0] * 0.17, 0.44, ank[2] + ax[2] * 0.17];
    add(MAT.BOOT, 0.05, (x, y, z) => smin(ellipsoid(x, y, z, bc[0], bc[1], bc[2], 0.27, 0.28, 0.21),
      ellipsoid(x, y, z, bc[0] - ax[0] * 0.08, bc[1] + 0.02, bc[2] - ax[2] * 0.08, 0.21, 0.21, 0.21), 0.06) + feltLumps(x, y, z), [bc[0], bc[1], bc[2], 0.34]);
    add(MAT.WOOL, 0.03, (x, y, z) => torusAxis(x, y, z, [ank[0] + ax[0] * 0.02, ank[1], ank[2] + ax[2] * 0.02], ax, 0.2, 0.08) - clumps(x, y, z, 0.8), [ank[0], ank[1], ank[2], 0.32]);
  }
}

// arms, cuffs, hands
for (const s of [-1, 1]) {
  let sh = [0.5 * s, 1.2, -0.02], el = [0.72 * s, 0.9, 0.06], wr = [0.79 * s, 0.66, 0.16];
  let hand: HandSDF | null = null;
  if (pose.rest) {
    sh = [0.56 * s, 1.13, -0.02]; el = [0.92 * s, 1.105, -0.02]; wr = [1.22 * s, 1.085, 0];
    // plush felt hand, palm down: a flat palm, four chubby fingers lying side by side (hard union keeps
    // the creases between them), slightly curled, and a two-segment thumb pointing forward
    const HC = Math.cos(0.6), HS_ = Math.sin(0.6), HSC = 1.08;
    hand = (x0, y0, z0) => {
      // relaxed T-pose hand: palm turned ~35 deg forward (thumb up-front) so every finger reads from the front.
      // modelled palm-down in a canonical space (wrist at x 1.12, y 1.14), scaled and rolled about the wrist axis
      const lx = (x0 - wr[0]) * s / HSC, ly = (y0 - wr[1]) / HSC, lz = (z0 - wr[2]) / HSC;
      const x = (1.12 + lx) * s, y = 1.14 + ly * HC - lz * HS_, z = ly * HS_ + lz * HC;
      // chubby plush mitt (key art): thick palm, short fat fingers, and a thick wrist that fills the cuff opening,
      // so the hand always reads as growing out of the sleeve
      let d = ellipsoid(x, y, z, 1.3 * s, 1.136, 0.0, 0.152, 0.092, 0.156);
      d = smin(d, roundCone(x, y, z, [1.05 * s, 1.14, 0], [1.22 * s, 1.138, 0], 0.1, 0.108), 0.05);
      const fz = [0.118, 0.04, -0.04, -0.115], len = [0.125, 0.145, 0.135, 0.105], rad = [0.053, 0.056, 0.054, 0.048], curl = [0.03, 0.04, 0.05, 0.055];
      let f = 1e9;
      for (let i = 0; i < 4; i++) {
        const b = 1.4 - (i === 3 ? 0.02 : 0);
        const k0 = [b * s, 1.142, fz[i] * 0.97], k1 = [(b + len[i] * 0.5) * s, 1.142 - curl[i] * 0.25, fz[i] * 1.04], k2 = [(b + len[i]) * s, 1.142 - curl[i], fz[i] * 1.09];
        f = Math.min(f, smin(roundCone(x, y, z, k0, k1, rad[i], rad[i] * 0.98), roundCone(x, y, z, k1, k2, rad[i] * 0.98, rad[i] * 0.9), 0.014));
      }

      d = smin(d, f, 0.028);
      const t0 = [1.25 * s, 1.125, 0.115], t1 = [1.32 * s, 1.11, 0.205], t2 = [1.372 * s, 1.1, 0.238];
      d = smin(d, smin(roundCone(x, y, z, t0, t1, 0.062, 0.056), roundCone(x, y, z, t1, t2, 0.056, 0.05), 0.014), 0.03); // thumb
      return d * HSC;
    };
    hand.b = [wr[0] + 0.36 * s, wr[1] - 0.01, 0.05, 0.45];

  } else if (pose.sit && s < 0) {
    // right hand pressed against the right ear cup
    const hc = fromHead([-0.88, 1.63, 0.08]);
    el = [-0.9, 1.05, 0.2]; wr = [hc[0] + 0.01, hc[1] - 0.14, hc[2] + 0.01];
    hand = (x, y, z) => {
      let d = ellipsoid(x, y, z, hc[0], hc[1], hc[2], 0.11, 0.16, 0.14);
      for (let f = 0; f < 3; f++) d = smin(d, roundCone(x, y, z, [hc[0] + 0.02, hc[1] + 0.06, hc[2] - 0.06 + f * 0.06], [hc[0] + 0.07, hc[1] + 0.19, hc[2] - 0.07 + f * 0.065], 0.045, 0.04), 0.03);
      return d;
    };
    hand.b = [hc[0], hc[1] + 0.05, hc[2], 0.3];
  } else if (pose.sit && s > 0) {
    // left hand typing on the laptop
    el = [0.74, 0.92, 0.36]; wr = [0.3, 0.86, 0.66];
    const hc = [0.16, 0.85, 0.74];
    hand = (x, y, z) => {
      let d = ellipsoid(x, y, z, hc[0], hc[1], hc[2], 0.13, 0.085, 0.13);
      for (let f = 0; f < 4; f++) d = smin(d, roundCone(x, y, z, [hc[0] - 0.08 + f * 0.055, hc[1] - 0.01, hc[2] + 0.06], [hc[0] - 0.1 + f * 0.06, hc[1] - 0.05, hc[2] + 0.15], 0.045, 0.04), 0.025);
      d = smin(d, roundCone(x, y, z, [hc[0] - 0.09, hc[1], hc[2]], [hc[0] - 0.15, hc[1] - 0.03, hc[2] + 0.06], 0.048, 0.042), 0.03); // thumb
      return d;
    };
    hand.b = [hc[0], hc[1], hc[2] + 0.04, 0.28];
  }
  const mid = [(sh[0] + wr[0]) / 2, (sh[1] + wr[1]) / 2, (sh[2] + wr[2]) / 2];
  if (pose.rest) {
    // short chubby sleeves (key art: sleeve about 0.4 face-widths thick)
    add(MAT.RED, 0.08, (x, y, z) => roundCone(x, y, z, sh, el, 0.24, 0.225) + feltLumps(x, y, z), [(sh[0] + el[0]) / 2, (sh[1] + el[1]) / 2, (sh[2] + el[2]) / 2, 0.48], 'upperArm' + SD(s));
    // sleeve ends inside the fur cuff (no red stub between cuff and hand)
    add(MAT.RED, 0.06, (x, y, z) => smax(roundCone(x, y, z, el, wr, 0.225, 0.21) + feltLumps(x, y, z), (x - wr[0]) * s, 0.03), [(el[0] + wr[0]) / 2, (el[1] + wr[1]) / 2, (el[2] + wr[2]) / 2, 0.44], 'foreArm' + SD(s));
  } else
  add(MAT.RED, 0.1, (x, y, z) => smin(roundCone(x, y, z, sh, el, 0.2, 0.18), roundCone(x, y, z, el, wr, 0.18, 0.17), 0.06) + feltLumps(x, y, z), [mid[0], mid[1], mid[2], 0.62]);
  const ax = norm([wr[0] - el[0], wr[1] - el[1], wr[2] - el[2]]);
  const cR = pose.rest ? 0.2 : 0.165, cr = pose.rest ? 0.09 : 0.08;
  add(MAT.WOOL, 0.03, (x, y, z) => torusAxis(x, y, z, [wr[0] - ax[0] * 0.01, wr[1] - ax[1] * 0.01, wr[2] - ax[2] * 0.01], ax, cR, cr) - clumps(x, y, z, 0.7), [wr[0], wr[1], wr[2], cR + cr + 0.07], 'foreArm' + SD(s));
  if (hand) add(MAT.SKIN, 0.05, hand, hand.b, 'hand' + SD(s));
  else add(MAT.SKIN, 0.05, (x, y, z) => {
    let d = ellipsoid(x, y, z, 0.81 * s, 0.53, 0.21, 0.125, 0.15, 0.12);
    d = smin(d, roundCone(x, y, z, [0.8 * s, 0.56, 0.27], [0.74 * s, 0.5, 0.33], 0.05, 0.045), 0.04); // thumb
    return d;
  }, [0.8 * s, 0.53, 0.24, 0.24]);
}

headPart = true;
// head: broad forehead under the hat, no pointed crown
const headSkin = (x, y, z) => smin(ellipsoid(x, y, z, HEAD[0], HEAD[1], HEAD[2], 0.58, 0.5, 0.5),
  ellipsoid(x, y, z, 0, 1.97, 0.0, 0.55, 0.32, 0.46), 0.16);
add(MAT.SKIN, 0.1, headSkin, [HEAD[0], HEAD[1] + 0.05, HEAD[2], 0.68]);
for (const s of [-1, 1]) add(MAT.SKIN, 0.14, (x, y, z) => ellipsoid(x, y, z, 0.3 * s, 1.58, 0.26, 0.25, 0.21, 0.23), [0.3 * s, 1.58, 0.26, 0.28]);
// rosy cheeks sit beside the eyes (the mustache covers everything below them)
for (const s of [-1, 1]) add(MAT.CHEEK, 0.09, (x, y, z) => sphere(x, y, z, 0.33 * s, 1.75, 0.33, 0.15), [0.33 * s, 1.75, 0.33, 0.17]);
// big round nose, overlapping the bottoms of the eyes
// (key art: a small round button, about two thirds of an eye wide, tucked right under the eyes)
add(MAT.NOSE, 0.03, (x, y, z) => ellipsoid(x, y, z, 0, 1.672, 0.588, 0.09, 0.08, 0.092), [0, 1.672, 0.588, 0.12]);

// eyebrows: big fluffy beans on the tops of the eyes, below the brim (small blend radius keeps a crease
// around them, so they read as separate pieces like in the key art)
for (const s of [-1, 1])
  add(MAT.WOOL, 0.015, (x, y, z) => smin(roundCone(x, y, z, [0.075 * s, 2.02, 0.52], [0.185 * s, 2.062, 0.5], 0.066, 0.086),
    roundCone(x, y, z, [0.185 * s, 2.062, 0.5], [0.33 * s, 2.005, 0.42], 0.086, 0.062), 0.05) - clumps(x, y, z, 0.5), [0.195 * s, 2.04, 0.47, 0.3]);
// hair at the back / sides
// a thick fluffy layer that follows the skull from the brim down to the collar, behind the ears
add(MAT.HAIR, 0.08, (x, y, z) => smax(smax(headSkin(x, y, z) - 0.085, z - 0.02, 0.12), 1.32 - y, 0.08) - clumps(x, y, z, 0.6), [0, 1.75, -0.15, 0.78]);
// mustache: a wide fluffy mass under the nose, rising outward to the bottoms of the eyes and running
// into the sideburns, so the face is framed in white from ear to ear (key art)
for (const s of [-1, 1])
  add(MAT.WOOL, 0.06, (x, y, z) => ellipsoidRotZ(x, y, z, 0.245 * s, 1.564, 0.47, 0.262, 0.12, 0.15, 0.13 * s) - clumps(x, y, z, 0.55), [0.245 * s, 1.59, 0.47, 0.34]);

add(MAT.WOOL, 0.05, (x, y, z) => sphere(x, y, z, 0, 1.545, 0.55, 0.07) - clumps(x, y, z, 0.45), [0, 1.545, 0.55, 0.12]);
// sideburns: from the mustache ends up to the brim, in front of the ear cups
for (const s of [-1, 1])
  add(MAT.WOOL, 0.07, (x, y, z) => roundCone(x, y, z, [0.5 * s, 1.6, 0.3], [0.555 * s, 1.99, 0.12], 0.12, 0.1) - clumps(x, y, z, 0.7), [0.53 * s, 1.8, 0.21, 0.36]);
// beard: round and wide rather than long
// (key art: the beard ends about 0.3 face-widths below the mouth)
const BEARD = [[0, 1.29, 0.44, 0.25], [-0.27, 1.36, 0.4, 0.22], [0.27, 1.36, 0.4, 0.22], [-0.44, 1.48, 0.29, 0.19], [0.44, 1.48, 0.29, 0.19],
  [-0.52, 1.62, 0.15, 0.15], [0.52, 1.62, 0.15, 0.15], [-0.53, 1.86, -0.02, 0.12], [0.53, 1.86, -0.02, 0.12],
  [0, 1.25, 0.41, 0.2], [-0.2, 1.29, 0.4, 0.19], [0.2, 1.29, 0.4, 0.19], [0, 1.38, 0.47, 0.15]];

add(MAT.WOOL, 0.06, (x, y, z) => {
  let d = 1e9;
  for (const [cx, cy, cz, r] of BEARD) d = smin(d, sphere(x, y, z, cx, cy, cz, r), 0.1);
  return d - clumps(x, y, z, 0.75);
}, [0, 1.42, 0.2, 0.76]);

// hat: fat knitted cone, pressed in by the headset band
add(MAT.HAT, 0.06, (x, y, z) => {
  let d = hatChain(x, y, z);
  d = smax(d, -(y - brimY(x, z) + 0.02), 0.04);
  d = smax(d, -(bandDist(x, y, z) - 0.006), 0.05);
  // soft fabric folds
  return d + feltLumps(x, y, z) + 0.012 * vnoise(x * 5.5 + 1.7, y * 5.5, z * 5.5 - 2.3);
}, [-0.45, 2.68, -0.12, 1.2], 'hat');
add(MAT.WOOL, 0.03, (x, y, z) => smax(brimTorus(x, y, z) - clumps(x, y, z, 0.7), -(bandDist(x, y, z) - 0.004), 0.035), [BRIM.c[0], BRIM.c[1] - 0.02, BRIM.c[2], 0.86]);

add(MAT.WOOL, 0.03, (x, y, z) => sphere(x, y, z, ...POMPOM, 0.19) - clumps(x, y, z, 1.4), [...POMPOM, 0.28], 'pom');

// open smiling mouth carved into the beard + tongue
// wide "D" smile: flat top under the mustache, round bottom
const mouthL = (x, y, z) => smax(ellipsoid(x, y, z, 0.0, 1.45, 0.56, 0.132, 0.112, 0.15), y - 1.49, 0.015);
const tongueL = (x, y, z) => ellipsoid(x, y, z, 0.0, 1.372, 0.5, 0.092, 0.046, 0.09);


mouthCarve = (x, y, z) => { toHead(x, y, z); return mouthL(hx, hy, hz); };
tongue = (x, y, z) => { toHead(x, y, z); return tongueL(hx, hy, hz); };
}

let N = 0;
let dists = new Float64Array(64);
function field(x: number, y: number, z: number, keep?: boolean) {
  let d = 1e9;
  for (let i = 0; i < N; i++) {
    const c = C[i], db = Math.hypot(x - c.bx, y - c.by, z - c.bz) - c.br;
    const di = db > 0.22 ? db : c.fn(x, y, z);
    if (keep) dists[i] = di;
    d = i === 0 ? di : smin(d, di, C[i].k);
  }
  d = smax(d, -mouthCarve(x, y, z), 0.025);
  d = smin(d, tongue(x, y, z), 0.01);
  toHead(x, y, z);
  d = smax(d, -cupCarve(hx, hy, hz), 0.05);
  return d;
}
// queries against the last generated character (world space / neutral head frame)
export const sdfWorld = (x, y, z) => field(x, y, z);
export const sdfHead = (x, y, z) => { const w = fromHead([x, y, z]); return field(w[0], w[1], w[2]); };

// ---------- surface nets ----------
// sets up the shape functions without meshing (for when the mesh was generated elsewhere, e.g. in a worker)
export function initShapes(poseName: PoseName = 'stand') { buildComponents(POSES[poseName]); N = C.length; dists = new Float64Array(N); }

export function generateSanta(step = 0.012, poseName: PoseName = 'stand'): SantaMeshData {
  const t0 = performance.now();
  const pose = POSES[poseName];
  buildComponents(pose);
  N = C.length; dists = new Float64Array(N);
  const min = pose.rest ? [-1.95, -0.3, -0.95] : [-1.5, -0.04, -0.92], max = pose.rest ? [1.95, 3.3, 0.98]

 : [1.15, 3.3, pose.sit ? 1.25 : 0.88];
  const nx = Math.ceil((max[0] - min[0]) / step) + 1, ny = Math.ceil((max[1] - min[1]) / step) + 1, nz = Math.ceil((max[2] - min[2]) / step) + 1;
  // coarse pass for narrow-band evaluation
  const cs = 4, cnx = Math.ceil(nx / cs) + 1, cny = Math.ceil(ny / cs) + 1, cnz = Math.ceil(nz / cs) + 1;
  const coarse = new Float32Array(cnx * cny * cnz);
  for (let k = 0; k < cnz; k++) for (let j = 0; j < cny; j++) for (let i = 0; i < cnx; i++)
    coarse[i + cnx * (j + cny * k)] = field(min[0] + i * cs * step, min[1] + j * cs * step, min[2] + k * cs * step);
  const band = cs * step * 1.9;
  const vals = new Float32Array(nx * ny * nz);
  let evals = 0;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const ci = Math.round(i / cs), cj = Math.round(j / cs), ck = Math.round(k / cs);
    const cv = coarse[ci + cnx * (cj + cny * ck)];
    const id = i + nx * (j + ny * k);
    if (Math.abs(cv) > band) { vals[id] = cv; continue; }
    vals[id] = field(min[0] + i * step, min[1] + j * step, min[2] + k * step); evals++;
  }

  const cellVert = new Int32Array(nx * ny * nz).fill(-1);
  const pos: number[] = [];
  const corner = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const cv = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let mask = 0;
    for (let c = 0; c < 8; c++) {
      const [a, b, d] = corner[c];
      cv[c] = vals[i + a + nx * (j + b + ny * (k + d))];
      if (cv[c] < 0) mask |= 1 << c;
    }
    if (mask === 0 || mask === 255) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [e0, e1] of edges) {
      const v0 = cv[e0], v1 = cv[e1];
      if ((v0 < 0) === (v1 < 0)) continue;
      const t = v0 / (v0 - v1);
      sx += corner[e0][0] + (corner[e1][0] - corner[e0][0]) * t;
      sy += corner[e0][1] + (corner[e1][1] - corner[e0][1]) * t;
      sz += corner[e0][2] + (corner[e1][2] - corner[e0][2]) * t;
      n++;
    }
    cellVert[i + nx * (j + ny * k)] = pos.length / 3;
    pos.push(min[0] + (i + sx / n) * step, min[1] + (j + sy / n) * step, min[2] + (k + sz / n) * step);
  }
  const idx: number[] = [];
  const cell = (i, j, k) => cellVert[i + nx * (j + ny * k)];
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const v0 = vals[i + nx * (j + ny * k)];
    const quads: number[][] = [];
    const vx = vals[i + 1 + nx * (j + ny * k)];
    if ((v0 < 0) !== (vx < 0)) quads.push([cell(i, j - 1, k - 1), cell(i, j, k - 1), cell(i, j, k), cell(i, j - 1, k)]);
    const vy = vals[i + nx * (j + 1 + ny * k)];
    if ((v0 < 0) !== (vy < 0)) quads.push([cell(i - 1, j, k - 1), cell(i, j, k - 1), cell(i, j, k), cell(i - 1, j, k)]);
    const vz = vals[i + nx * (j + ny * (k + 1))];
    if ((v0 < 0) !== (vz < 0)) quads.push([cell(i - 1, j - 1, k), cell(i, j - 1, k), cell(i, j, k), cell(i - 1, j, k)]);
    for (const q of quads) if (q.every((v) => v >= 0)) idx.push(q[0], q[1], q[2], q[0], q[2], q[3]);
  }

  // normals from the SDF gradient, colour + fur + surface by soft material weighting
  const vc = pos.length / 3;
  const nrm = new Float32Array(vc * 3), col = new Float32Array(vc * 3), fur = new Float32Array(vc * 2);
  const surf = new Float32Array(vc * 3), kind = new Float32Array(vc * 4), knit = new Float32Array(vc * 3);
  const w = new Float64Array(N);
  const skinIndex = new Uint16Array(vc * 4), skinWeight = new Float32Array(vc * 4);
  const bw = new Float64Array(BONES.length);
  for (let v = 0; v < vc; v++) {
    const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
    // gradient: trilinear blend of central differences on the grid (no extra SDF evaluations)
    const fx_ = (x - min[0]) / step, fy_ = (y - min[1]) / step, fz_ = (z - min[2]) / step;
    const i0 = Math.min(Math.max(Math.floor(fx_), 1), nx - 3), j0 = Math.min(Math.max(Math.floor(fy_), 1), ny - 3), k0 = Math.min(Math.max(Math.floor(fz_), 1), nz - 3);
    const tx = fx_ - i0, ty = fy_ - j0, tz = fz_ - k0;
    let gx = 0, gy = 0, gz = 0;
    for (let c = 0; c < 8; c++) {
      const a = c & 1, bb = (c >> 1) & 1, dd = c >> 2;
      const ii = i0 + a, jj = j0 + bb, kk = k0 + dd;
      const wgt = (a ? tx : 1 - tx) * (bb ? ty : 1 - ty) * (dd ? tz : 1 - tz);
      const V = (p, q, r) => vals[p + nx * (q + ny * r)];
      gx += wgt * (V(ii + 1, jj, kk) - V(ii - 1, jj, kk));
      gy += wgt * (V(ii, jj + 1, kk) - V(ii, jj - 1, kk));
      gz += wgt * (V(ii, jj, kk + 1) - V(ii, jj, kk - 1));
    }
    const gl = Math.hypot(gx, gy, gz) || 1;
    nrm.set([gx / gl, gy / gl, gz / gl], v * 3);
    const d = field(x, y, z, true);
    let r = 0, g = 0, b = 0, fl = 0, ff = 0, ws = 0, dmin = 1e9;
    let s0 = 0, s1 = 0, s2 = 0, k0_ = 0, k1_ = 0, k2_ = 0, k3_ = 0;
    for (let i = 0; i < N; i++) dmin = Math.min(dmin, dists[i]);
    for (let i = 0; i < N; i++) { w[i] = Math.exp(-(dists[i] - dmin) / (C[i].mat === MAT.BELT || C[i].mat === MAT.BOOT ? 0.004 : 0.008)); ws += w[i]; }
    // fur length uses a much tighter falloff than colour, so fur never bleeds onto the bare nose / eyes
    let wf = 0;
    for (let i = 0; i < N; i++) { const e = Math.exp(-(dists[i] - dmin) / 0.0025); wf += e; fl += FUR[C[i].mat][0] * e; ff += FUR[C[i].mat][1] * e; }
    fl /= wf; ff /= wf;
    for (let i = 0; i < N; i++) {
      const m = C[i].mat, wi = w[i] / ws;
      r += COLOR[m][0] * wi; g += COLOR[m][1] * wi; b += COLOR[m][2] * wi;
      s0 += SURF[m][0] * wi; s1 += SURF[m][1] * wi; s2 += SURF[m][2] * wi;
      k0_ += KIND[m][0] * wi; k1_ += KIND[m][1] * wi; k2_ += KIND[m][2] * wi; k3_ += KIND[m][3] * wi;
    }
    // mouth / tongue override
    const mc = -mouthCarve(x, y, z), tg = tongue(x, y, z);
    if (tg < 0.006) { [r, g, b] = COLOR[MAT.TONGUE]; fl = 0; [s0, s1, s2] = SURF[MAT.TONGUE]; k0_ = k1_ = k3_ = 0; }
    else if (mc > d - 0.006 && mc > -0.03) {
      const t = clamp((mc - d + 0.006) / 0.012, 0, 1);
      r += (COLOR[MAT.MOUTH][0] - r) * t; g += (COLOR[MAT.MOUTH][1] - g) * t; b += (COLOR[MAT.MOUTH][2] - b) * t; fl *= 1 - t;
      s0 += (SURF[MAT.MOUTH][0] - s0) * t; s1 += (SURF[MAT.MOUTH][1] - s1) * t; k3_ *= 1 - t;
    }
    col.set([r, g, b], v * 3);
    surf.set([s0, s1, s2], v * 3);
    kind.set([k0_, k1_, k2_, k3_], v * 4);

    if (k1_ > 0.01) { toHead(x, y, z); knit.set(hatKnit(hx, hy, hz), v * 3); }
    // skin weights: same soft nearest-part weighting, but wider so joints bend smoothly
    bw.fill(0);
    for (let i = 0; i < N; i++) {
      const wi = Math.exp(-(dists[i] - dmin) / 0.03);
      const bone = C[i].bone;
      if (bone === 'torso') { const t = clamp((y - 0.45) / 0.35, 0, 1); bw[BONE_ID.hips] += wi * (1 - t); bw[BONE_ID.spine] += wi * t; }
      else if (bone === 'hat') {
        if (wi < 1e-4) continue;
        toHead(x, y, z);
        const hw = hatWeights(hatU(hx, hy, hz));
        for (let q = 0; q < 5; q++) bw[HAT_BONES[q]] += wi * hw[q];
      } else bw[BONE_ID[bone]] += wi;

    }
    const order = Array.from(bw.keys()).sort((a, b2) => bw[b2] - bw[a]).slice(0, 4);
    let tw = 0; for (const o of order) tw += bw[o];
    order.forEach((o, k) => { skinIndex[v * 4 + k] = o; skinWeight[v * 4 + k] = bw[o] / tw; });
    fur.set([fl, ff], v * 2);
  }
  // fix winding against the gradient normal
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const wx = pos[c] - pos[a], wy = pos[c + 1] - pos[a + 1], wz = pos[c + 2] - pos[a + 2];
    const fx = uy * wz - uz * wy, fy = uz * wx - ux * wz, fz = ux * wy - uy * wx;
    const nx_ = nrm[a] + nrm[b] + nrm[c], ny_ = nrm[a + 1] + nrm[b + 1] + nrm[c + 1], nz_ = nrm[a + 2] + nrm[b + 2] + nrm[c + 2];
    if (fx * nx_ + fy * ny_ + fz * nz_ < 0) { const tmp = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = tmp; }
  }
  const furIdx: number[] = [];
  for (let t = 0; t < idx.length; t += 3)
    if (fur[idx[t] * 2] > 0.002 || fur[idx[t + 1] * 2] > 0.002 || fur[idx[t + 2] * 2] > 0.002) furIdx.push(idx[t], idx[t + 1], idx[t + 2]);

  return {
    position: new Float32Array(pos), normal: nrm, color: col, fur, surf, kind, knit, skinIndex, skinWeight,
    index: new Uint32Array(idx), furIndex: new Uint32Array(furIdx),
    stats: { verts: vc, tris: idx.length / 3, furTris: furIdx.length / 3, evals, ms: Math.round(performance.now() - t0) },
  };
}

// distance to the parts carried by one bone, in bind-pose coordinates of the last generated character
// (used by the animation clearance checker). Far away it returns a conservative lower bound.
export function sdfBone(bone: string, x: number, y: number, z: number, mat = -1) {
  let d = 1e9;
  for (const c of C) {
    if (c.bone !== bone || (mat >= 0 && c.mat !== mat)) continue;
    const db = Math.hypot(x - c.bx, y - c.by, z - c.bz) - c.br;
    d = Math.min(d, db > 0.25 ? db : c.fn(x, y, z));
  }
  return d;
}
// bounding sphere [x, y, z, r] of those parts
export function boneBounds(bone: string, mat = -1): Sphere4 {
  const cs = C.filter((c) => c.bone === bone && (mat < 0 || c.mat === mat));
  const cx = cs.reduce((s, c) => s + c.bx, 0) / cs.length, cy = cs.reduce((s, c) => s + c.by, 0) / cs.length, cz = cs.reduce((s, c) => s + c.bz, 0) / cs.length;
  return [cx, cy, cz, Math.max(...cs.map((c) => Math.hypot(c.bx - cx, c.by - cy, c.bz - cz) + c.br))];
}

