// The town's small props, built for close looks: woodpile, shed, porch roof, street lamp and snowman. Each part goes
// into one of the town's merged buckets (wood / solid / snow / glow) with vertex colour, so the whole set stays a few
// draw calls. What makes them read as made things rather than boxes (3d-object-quality):
//  - silhouettes with a story: a rack with posts, a lean-to roof, turned porch posts, a curled lamp bracket
//  - at least three surfaces each: bark and end grain, painted planks and metal, snow and coal and knit
//  - ambient occlusion baked into vertex colour: darker near the ground and in the stack, lighter on top
//  - rounded edges (RoundedBox, lathe, capsules) and real thickness; snow sits on things, it never floats
//  - jitter in size, tilt and tint so no two logs or planks match
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type Bucket = THREE.BufferGeometry[];
export interface Buckets { wood: Bucket; solid: Bucket; snow: Bucket; glow: Bucket }

const C = new THREE.Color(), P = new THREE.Vector3();
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3();
const mat = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => M.compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz, 'YXZ')), S.set(sx, sy, sz));

interface Opt { jitter?: number; R?: () => number; ao?: number; base?: number; top?: number }
/** put g (moved by m) in bucket b, coloured col. ao: vertices within ao metres of the ground (base) get darker;
 *  top: an extra 0..top lift toward the piece's upper half (light from above) */
function add(b: Bucket, g: THREE.BufferGeometry, m: THREE.Matrix4, col: number, o: Opt = {}) {
  const geo = (g.index ? g.toNonIndexed() : g.clone());
  geo.computeBoundingBox(); const by0 = geo.boundingBox!.min.y, by1 = geo.boundingBox!.max.y;
  const ly = geo.attributes.position.array.slice() as Float32Array;
  geo.applyMatrix4(m); geo.deleteAttribute('uv');
  const n = geo.attributes.position.count, c = new Float32Array(n * 3), pos = geo.attributes.position;
  C.set(col); if (o.jitter && o.R) C.multiplyScalar(1 + (o.R() - 0.5) * o.jitter);
  for (let i = 0; i < n; i++) {
    P.fromBufferAttribute(pos, i);
    let k = 1;
    if (o.ao) { const t = Math.min(1, Math.max(0, (P.y - (o.base ?? 0)) / o.ao)); k *= 0.55 + 0.45 * t * t * (3 - 2 * t); }
    if (o.top) { const t = by1 > by0 ? (ly[i * 3 + 1] - by0) / (by1 - by0) : 1; k *= 1 - o.top + o.top * (0.6 + 0.8 * t); }
    c[i * 3] = C.r * k; c[i * 3 + 1] = C.g * k; c[i * 3 + 2] = C.b * k * (k < 1 ? 0.96 + 0.04 * k : 1); // warm shade: blue drops a touch in the dark
  }
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
  b.push(geo);
}

// shared shapes (cloned into the buckets, never rendered themselves)
const rb = new Map<string, THREE.BufferGeometry>();
/** rounded box, cached by size */
function rbox(w: number, h: number, d: number, r = 0.03) {
  const k = `${w.toFixed(3)}|${h.toFixed(3)}|${d.toFixed(3)}|${r}`;
  let g = rb.get(k); if (!g) { g = new RoundedBoxGeometry(w, h, d, 1, Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3)); rb.set(k, g); }
  return g;
}
const SPH = new THREE.SphereGeometry(1, 20, 14), SPH_LO = new THREE.SphereGeometry(1, 12, 9), SPH_TINY = new THREE.SphereGeometry(1, 8, 6); // tiny: bulbs, coal, berries
const CYL = (r0: number, r1: number, h: number, seg = 18, open = false) => new THREE.CylinderGeometry(r0, r1, h, seg, 1, open);
const roll = (L: number, r: number) => new THREE.CapsuleGeometry(r, Math.max(0.01, L - 2 * r), 4, 16).rotateZ(Math.PI / 2);
/** a lumpy ball (snow): an icosphere pushed in and out by a few smooth waves */
function lump(seed: number, amp = 0.06) {
  // an icosphere comes unindexed: weld it first, or computeVertexNormals gives every triangle its own flat normal
  const ico = new THREE.IcosahedronGeometry(1, 7); ico.deleteAttribute('normal'); ico.deleteAttribute('uv');
  const g = mergeVertices(ico), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    P.fromBufferAttribute(p, i);
    const k = 1 + amp * (Math.sin(P.x * 3.1 + seed) * Math.cos(P.y * 2.7 + seed * 1.7) + 0.6 * Math.sin(P.z * 4.3 + seed * 0.6));
    p.setXYZ(i, P.x * k, P.y * k, P.z * k);
  }
  g.computeVertexNormals(); return g;
}

const UP = new THREE.Vector3(0, 1, 0), D = new THREE.Vector3();
type V3 = readonly [number, number, number];
/** a tapered stick from a to b */
function seg(b: Bucket, a: V3, e: V3, r0: number, r1: number, col: number) {
  D.set(e[0] - a[0], e[1] - a[1], e[2] - a[2]); const L = D.length(); D.normalize();
  M.compose(V.set((a[0] + e[0]) / 2, (a[1] + e[1]) / 2, (a[2] + e[2]) / 2), Q.setFromUnitVectors(UP, D), S.set(1, 1, 1));
  add(b, CYL(r1, r0, L, 8), M, col);
}

const BARK = 0x5e3d28, END = 0xd6a466, ENDRING = 0xa9733f, POST = 0x6e4c34, SNOW = 0xf3f7fc, METAL = 0x8b929c, COAL = 0x1b1b20;

// ---------------------------------------------------------------------------------------------------- woodpile
/** a split-log stack in a rack against the house wall. wallZ = which side the wall is on (+1 / -1 along z).
 *  The collision box is w x d x h; the stack fills it and its snow-topped crown sits at h */
export function woodpile(B: Buckets, x: number, z: number, w: number, d: number, h: number, wallZ: number, R: () => number) {
  // the rack: two runners on the ground, a post at each corner
  for (const s of [-1, 1]) add(B.wood, rbox(w + 0.2, 0.1, 0.14, 0.03), mat(x, 0.05, z + s * (d / 2 - 0.18)), POST, { ao: 0.3, jitter: 0.15, R });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(B.wood, rbox(0.12, h + 0.08, 0.12, 0.03), mat(x + sx * (w / 2 + 0.04), (h + 0.08) / 2, z + sz * (d / 2 - 0.12), 0, 0, sx * 0.02), POST, { ao: 0.8, jitter: 0.15, R });
  // logs, staggered like a real stack: each row sits in the dips of the one below
  const r = 0.155, dy = r * 1.72, rows = Math.max(1, Math.floor((h - 0.1 - r) / dy) + 1);
  let topY = 0;
  for (let k = 0; k < rows; k++) {
    const odd = k % 2, n = Math.floor((w - 0.06) / (2 * r)) - odd, y = 0.1 + r + k * dy;
    for (let j = 0; j < n; j++) {
      const rr = r * (0.82 + 0.3 * R()), len = d * (0.9 + 0.14 * R()), lx = x - (n - 1) * r + j * 2 * r + (R() - 0.5) * 0.03, lz = z + (R() - 0.5) * 0.08;
      const ry = (R() - 0.5) * 0.08, rz = (R() - 0.5) * 0.06;
      const shade = 0.75 + 0.25 * (k / Math.max(1, rows - 1)); // the lower rows sit in the stack's shade
      add(B.wood, CYL(rr, rr * 0.97, len, 16, true).rotateX(Math.PI / 2), mat(lx, y, lz, 0, ry, rz), BARK, { jitter: 0.3, R, ao: 0.7 });
      const endCol = C.set(END).multiplyScalar(shade).getHex(); // C is shared scratch: read it out before add() reuses it
      for (const e of [-1, 1]) { // end grain: pale cut face with a darker ring and a dark heart
        const ez = lz + e * len / 2, face = mat(lx + Math.sin(ry) * e * len / 2, y, ez, 0, ry + (e < 0 ? Math.PI : 0), rz);
        add(B.wood, new THREE.CircleGeometry(rr * 0.96, 16), face, endCol, { jitter: 0.12, R });
        add(B.wood, new THREE.RingGeometry(rr * 0.42, rr * 0.52, 16).translate(0, 0, 0.004), face, ENDRING, { jitter: 0.1, R });
        add(B.wood, new THREE.CircleGeometry(rr * 0.12, 8).translate(0, 0, 0.005), face, 0x6e4526);
      }
      topY = Math.max(topY, y + rr);
    }
  }
  // snow: a soft crown on the top row and drifts along the foot of the stack (never a floating slab)
  add(B.snow, roll(w * 0.92, 0.17), mat(x, topY - 0.02, z, 0, 0, 0, 1, 0.55, d / 0.34 * 0.42), SNOW, { top: 0.15 });
  for (let i = 0; i < 3; i++) add(B.snow, SPH_LO, mat(x + (i - 1) * w * 0.3 + (R() - 0.5) * 0.2, topY + 0.04, z + (R() - 0.5) * 0.2, 0, R() * 3, 0, 0.26, 0.09, 0.22), SNOW);
  add(B.snow, roll(w + 0.5, 0.3), mat(x, 0.02, z - wallZ * (d / 2 + 0.05), 0, 0, 0, 1, 0.38, 0.9), SNOW, { ao: 0.25 });
  // a chopping block with the axe left in it, out in front
  const bx = x - w * 0.28, bz = z - wallZ * (d / 2 + 0.75);
  add(B.wood, CYL(0.27, 0.3, 0.46, 24), mat(bx, 0.23, bz), BARK, { ao: 0.4, jitter: 0.2, R });
  add(B.wood, new THREE.CircleGeometry(0.255, 24).rotateX(-Math.PI / 2), mat(bx, 0.462, bz), END, { jitter: 0.1, R });
  add(B.wood, new THREE.RingGeometry(0.1, 0.12, 24).rotateX(-Math.PI / 2), mat(bx, 0.466, bz), ENDRING);
  const ax = 0.55, tilt = -0.75;
  add(B.wood, CYL(0.022, 0.028, ax, 8), mat(bx + Math.sin(-tilt) * ax / 2 * 0.9, 0.5 + Math.cos(tilt) * ax / 2, bz, 0, 0, tilt), 0x9a6a3c, { jitter: 0.1, R });
  add(B.solid, rbox(0.05, 0.12, 0.17, 0.015), mat(bx + 0.02, 0.5, bz, 0, 0, tilt), METAL);
  add(B.snow, roll(0.4, 0.07), mat(bx, 0.47, bz + 0.05, 0, 0.6, 0, 1, 0.5, 1), SNOW);
}

// ---------------------------------------------------------------------------------------------------- shed
const SHED_PAINT = [0xb24a36, 0x8f6446, 0x527e5e, 0x5d76a6]; // a step brighter than wanted: night light and baked shade pull them down
/** a little plank shed with a lean-to roof, a braced door toward the yard (doorZ) and one lit window */
export function shed(B: Buckets, x: number, z: number, w: number, d: number, h: number, doorZ: number, R: () => number) {
  const paint = SHED_PAINT[Math.floor(R() * SHED_PAINT.length)], trim = 0xefe6d6, wh = h - 0.28;
  add(B.solid, rbox(w + 0.12, 0.16, d + 0.12, 0.04), mat(x, 0.08, z), 0x5c5a60, { ao: 0.2, jitter: 0.1, R }); // stone footing
  // vertical boards, each its own tint, on all four sides (gaps read as dark lines between them)
  const boards = (len: number, along: 'x' | 'z', off: number) => {
    const n = Math.max(3, Math.round(len / 0.21)), bw = len / n;
    for (let i = 0; i < n; i++) {
      const c = -len / 2 + (i + 0.5) * bw, bh = wh + (R() - 0.5) * 0.04;
      const m = along === 'x' ? mat(x + c, 0.16 + bh / 2, z + off) : mat(x + off, 0.16 + bh / 2, z + c);
      add(B.wood, along === 'x' ? rbox(bw - 0.018, bh, 0.06, 0.012) : rbox(0.06, bh, bw - 0.018, 0.012), m, paint, { jitter: 0.16, R, ao: 0.9 });
    }
  };
  add(B.wood, rbox(w - 0.1, wh, d - 0.1, 0.02), mat(x, 0.16 + wh / 2, z), 0x241a14); // dark core behind the gaps
  boards(w, 'x', d / 2 - 0.03); boards(w, 'x', -d / 2 + 0.03); boards(d - 0.06, 'z', w / 2 - 0.03); boards(d - 0.06, 'z', -w / 2 + 0.03);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(B.wood, rbox(0.12, wh + 0.04, 0.12, 0.02), mat(x + sx * (w / 2 - 0.02), 0.16 + wh / 2, z + sz * (d / 2 - 0.02)), trim, { ao: 0.9 });
  // door with a Z brace and a latch
  const dz = z + doorZ * (d / 2 + 0.03), dw = 0.8, dh = wh * 0.86;
  add(B.wood, rbox(dw, dh, 0.05, 0.015), mat(x - w * 0.18, 0.18 + dh / 2, dz), paint, { ao: 0.9 });
  for (const yy of [0.25, dh - 0.12]) add(B.wood, rbox(dw - 0.04, 0.1, 0.04, 0.01), mat(x - w * 0.18, 0.18 + yy, dz + doorZ * 0.04), trim);
  add(B.wood, rbox(0.09, Math.hypot(dw - 0.1, dh - 0.4), 0.04, 0.01), mat(x - w * 0.18, 0.18 + dh / 2, dz + doorZ * 0.04, 0, 0, Math.atan2(dw - 0.1, dh - 0.4) * -doorZ), trim);
  add(B.solid, SPH_LO, mat(x - w * 0.18 + 0.3, 0.18 + dh * 0.5, dz + doorZ * 0.07, 0, 0, 0, 0.035, 0.035, 0.035), 0xc9a23c);
  // a small four-pane window with warm light behind it
  const wx = x + w * 0.24, wy = 0.16 + wh * 0.6, wz = z + doorZ * (d / 2 + 0.035);
  add(B.glow, new THREE.PlaneGeometry(0.5, 0.42), mat(wx, wy, wz + doorZ * 0.005, 0, doorZ > 0 ? 0 : Math.PI, 0), 0xffc878);
  for (const [fw, fh, ox, oy] of [[0.62, 0.07, 0, 0.24], [0.62, 0.07, 0, -0.24], [0.07, 0.55, 0.3, 0], [0.07, 0.55, -0.3, 0], [0.04, 0.45, 0, 0], [0.5, 0.04, 0, 0]] as const)
    add(B.wood, rbox(fw, fh, 0.05, 0.01), mat(wx + ox, wy + oy, wz + doorZ * 0.02), trim);
  // lean-to roof: thick, overhanging, sloping down toward the yard, with a fascia board
  const slope = 0.16, rw = w + 0.4, rd = d + 0.45;
  add(B.wood, rbox(rw, 0.1, rd, 0.03), mat(x, h - 0.12, z, doorZ * slope), 0x3a2a22, { jitter: 0.1, R });
  // snow blanket on the roof with a rolled lip over the low edge and a few icicles
  add(B.snow, rbox(rw - 0.08, 0.16, rd - 0.1, 0.07), mat(x, h - 0.01, z - doorZ * 0.02, doorZ * slope), SNOW, { top: 0.12 });
  const ly = h - 0.08 - Math.sin(slope) * rd / 2, lz = z + doorZ * (rd / 2 - 0.02);
  add(B.wood, rbox(rw + 0.02, 0.16, 0.05, 0.015), mat(x, ly - 0.1, lz + doorZ * 0.02), trim); // fascia board
  add(B.snow, roll(rw - 0.05, 0.11), mat(x, ly + 0.04, lz), SNOW);
  for (let ix = -rw / 2 + 0.2; ix < rw / 2 - 0.15; ix += 0.25 + R() * 0.35) {
    const L = 0.1 + R() * 0.3; add(B.glow, new THREE.ConeGeometry(0.03, 1, 5).rotateX(Math.PI), mat(x + ix, ly - 0.05 - L / 2, lz + doorZ * 0.02, 0, 0, 0, 1, L, 1), 0x9fc4e8);
  }
  add(B.snow, roll(w + 0.6, 0.28), mat(x, 0.02, z - doorZ * (d / 2 + 0.1), 0, 0, 0, 1, 0.35, 0.9), SNOW, { ao: 0.25 }); // drift behind
}

// ---------------------------------------------------------------------------------------------------- porch
/** the front porch roof on a two-storey house: turned posts, a railing on the sides, roof with fascia, snow lip,
 *  icicles and a string of coloured bulbs. out = the street side (+1 / -1 along z) */
export function porch(B: Buckets, x: number, z: number, w: number, d: number, h: number, out: number, R: () => number) {
  const white = 0xf4efe6, fz = z + out * (d / 2 - 0.15);
  const lathe = new THREE.LatheGeometry([[0.1, 0], [0.1, 0.16], [0.075, 0.2], [0.065, 0.3], [0.065, h * 0.55], [0.085, h * 0.58], [0.06, h * 0.62], [0.06, h - 0.32], [0.09, h - 0.28], [0.09, h - 0.2]].map(([r, y]) => new THREE.Vector2(r, y)), 16);
  for (const sx of [-1, 1]) add(B.solid, lathe, mat(x + sx * (w / 2 - 0.15), 0, fz), white, { ao: 0.6 });
  // deck boards
  add(B.wood, rbox(w, 0.12, d, 0.03), mat(x, 0.06, z), 0x6b5444, { ao: 0.15 });
  for (let i = 0; i < 3; i++) add(B.wood, rbox(w - 0.2, 0.12, 0.3, 0.03), mat(x, 0.06 - (i + 1) * 0.05, z + out * (d / 2 + 0.15 + i * 0.3)), 0x6b5444, { ao: 0.2 }); // steps down
  // side railings: top rail, bottom rail, balusters
  for (const sx of [-1, 1]) {
    const rx = x + sx * (w / 2 - 0.15), z0 = z - out * (d / 2 - 0.1), len = d - 0.25, zc = (z0 + fz) / 2;
    add(B.solid, rbox(0.08, 0.06, len, 0.02), mat(rx, 0.9, zc), white);
    add(B.solid, rbox(0.06, 0.05, len, 0.02), mat(rx, 0.22, zc), white);
    for (let k = 1; k < 7; k++) add(B.solid, rbox(0.035, 0.66, 0.035, 0.01), mat(rx, 0.56, z0 + (fz - z0) * (k / 7)), white);
    add(B.snow, roll(len, 0.06), mat(rx, 0.95, zc, 0, Math.PI / 2, 0, 1, 0.6, 1), SNOW);
  }
  // roof: beam, slab, fascia, then the snow
  add(B.solid, rbox(w + 0.1, 0.2, 0.16, 0.03), mat(x, h - 0.2, fz), white);
  add(B.wood, rbox(w + 0.3, 0.14, d + 0.25, 0.04), mat(x, h - 0.05, z + out * 0.08, out * 0.06), 0x3b2f2c);
  add(B.solid, rbox(w + 0.34, 0.16, 0.05, 0.015), mat(x, h - 0.09, z + out * (d / 2 + 0.22)), white);
  add(B.snow, rbox(w + 0.2, 0.18, d + 0.12, 0.08), mat(x, h + 0.09, z + out * 0.06, out * 0.06), SNOW, { top: 0.12 });
  const ly = h - 0.02, lz = z + out * (d / 2 + 0.24);
  add(B.snow, roll(w + 0.3, 0.12), mat(x, ly + 0.06, lz), SNOW);
  for (let ix = -w / 2 - 0.1; ix < w / 2 + 0.1; ix += 0.22 + R() * 0.3) {
    const L = 0.12 + R() * 0.4; add(B.glow, new THREE.ConeGeometry(0.03, 1, 5).rotateX(Math.PI), mat(x + ix, ly - 0.12 - L / 2, lz + out * 0.03, 0, 0, 0, 1, L, 1), 0x9fc4e8);
  }
  // a string of bulbs sagging between the posts, along the beam
  const bulbs = [0xff5a4a, 0x5ad06a, 0xffd04a, 0x4aa8ff];
  for (let k = 0; k <= 12; k++) {
    const t = k / 12, bx = x - w / 2 + 0.15 + t * (w - 0.3), by = h - 0.36 - Math.sin(t * Math.PI) * 0.16;
    add(B.glow, SPH_TINY, mat(bx, by, fz + out * 0.1, 0, 0, 0, 0.045, 0.06, 0.045), bulbs[k % 4]);
  }
}

// ---------------------------------------------------------------------------------------------------- lamp
/** a cast-iron street lamp: stepped plinth, fluted post with collars, a four-pane lantern with a pyramid cap and
 *  finial, a holly wreath with a red bow for the season, and snow on every ledge */
export function lamp(B: Buckets, x: number, z: number, face: number) {
  const iron = 0x1f2a26, H = 3.6;
  add(B.solid, new THREE.LatheGeometry([[0, 0], [0.24, 0], [0.24, 0.12], [0.18, 0.16], [0.18, 0.34], [0.12, 0.42], [0.075, 0.5], [0, 0.5]].map(([r, y]) => new THREE.Vector2(r, y)), 16), mat(x, 0, z), iron, { ao: 0.5 });
  add(B.solid, CYL(0.055, 0.07, H - 0.5, 16), mat(x, 0.5 + (H - 0.5) / 2, z), iron);
  for (const y of [1.1, 2.6, H - 0.05]) add(B.solid, new THREE.TorusGeometry(0.075, 0.025, 6, 16).rotateX(Math.PI / 2), mat(x, y, z), iron);
  // lantern
  const ly = H + 0.25;
  add(B.solid, rbox(0.34, 0.05, 0.34, 0.015), mat(x, H + 0.02, z), iron);
  add(B.glow, rbox(0.26, 0.4, 0.26, 0.02), mat(x, ly, z), 0xffd9a0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(B.solid, rbox(0.03, 0.44, 0.03, 0.008), mat(x + sx * 0.14, ly, z + sz * 0.14), iron);
  add(B.solid, new THREE.ConeGeometry(0.28, 0.22, 4).rotateY(Math.PI / 4), mat(x, ly + 0.32, z), iron);
  add(B.solid, SPH_LO, mat(x, ly + 0.47, z, 0, 0, 0, 0.04, 0.05, 0.04), iron);
  add(B.snow, new THREE.ConeGeometry(0.25, 0.1, 4).rotateY(Math.PI / 4), mat(x, ly + 0.41, z), SNOW);
  add(B.snow, new THREE.CylinderGeometry(0.2, 0.24, 0.07, 16), mat(x, 0.47, z), SNOW); // on the plinth
  // wreath and bow on the street side of the post
  const wz = z + face * 0.09, wy = 2.25;
  add(B.solid, new THREE.TorusGeometry(0.17, 0.065, 8, 18), mat(x, wy, wz), 0x2c6b3c, { jitter: 0.2, R: Math.random });
  for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2 + 0.3; add(B.solid, SPH_TINY, mat(x + Math.cos(a) * 0.17, wy + Math.sin(a) * 0.17, wz + face * 0.06, 0, 0, 0, 0.028, 0.028, 0.028), 0xd8262a); }
  for (const s of [-1, 1]) add(B.solid, SPH_LO, mat(x + s * 0.07, wy - 0.17, wz + face * 0.07, 0, 0, s * 0.5, 0.075, 0.045, 0.03), 0xc22a26);
  for (const s of [-1, 1]) add(B.solid, rbox(0.04, 0.16, 0.012, 0.005), mat(x + s * 0.05, wy - 0.27, wz + face * 0.07, 0, 0, s * 0.25), 0xc22a26);
}

// ---------------------------------------------------------------------------------------------------- snowman
const SCARF = [0xc8312b, 0x2f6b3a, 0x2a5aa8, 0xe0a030];
/** a hand-rolled snowman: lumpy balls with grey shade underneath, coal eyes, smile and buttons, a carrot, stick
 *  arms with twigs, a knitted scarf with fringed tails, and a top hat with a band. Faces along r */
export function snowman(B: Buckets, x: number, z: number, r: number, s: number, R: () => number) {
  const fx = Math.sin(r), fz = Math.cos(r), sx = Math.cos(r), sz = -Math.sin(r);
  const at = (f: number, side: number, y: number) => [x + fx * f + sx * side, y, z + fz * f + sz * side] as const;
  const balls: [number, number][] = [[0.48, 0.46], [1.0, 0.34], [1.44, 0.25]];
  balls.forEach(([y, rad], i) => add(B.snow, lump(R() * 10 + i, 0.05), mat(x, y * s, z, 0, R() * 6, 0, rad * s, rad * s * 0.94, rad * s), 0xf6f8fb, { ao: 0.45 * s, base: (y - rad) * s, top: 0.08 }));
  add(B.snow, roll(1.3 * s, 0.25 * s), mat(x, 0.02, z, 0, r, 0, 1, 0.35, 1.2), 0xf0f4fa, { ao: 0.2 });
  const hy = 1.44 * s, hr = 0.25 * s;
  // coal: eyes, smile, buttons
  for (const e of [-1, 1]) add(B.solid, SPH_TINY, mat(...at(hr * 0.9, e * hr * 0.36, hy + hr * 0.25), 0, 0, 0, 0.032 * s, 0.032 * s, 0.032 * s), COAL);
  for (let k = 0; k < 5; k++) { const a = (k / 4 - 0.5) * 1.3; add(B.solid, SPH_TINY, mat(...at(hr * 0.93 * Math.cos(a * 0.4), Math.sin(a) * hr * 0.5, hy - hr * 0.35 - Math.cos(a) * 0.03 * s + 0.03 * s), 0, 0, 0, 0.022 * s, 0.022 * s, 0.022 * s), COAL); }
  for (let k = 0; k < 3; k++) add(B.solid, SPH_TINY, mat(...at(0.34 * s * 0.97, 0, (1.08 - k * 0.16) * s), 0, 0, 0, 0.035 * s, 0.035 * s, 0.03 * s), COAL);
  // carrot with grooves
  const cg = new THREE.ConeGeometry(0.05 * s, 0.32 * s, 12, 3).rotateX(Math.PI / 2).translate(0, 0, 0.16 * s);
  add(B.solid, cg, mat(...at(hr * 0.85, 0, hy), -0.08, r, 0), 0xe8742a, { top: 0.15 });
  // stick arms: from the body out and up, each with two twigs
  for (const e of [-1, 1]) {
    const lift = 0.35 + R() * 0.35, L = 0.62 * s;
    const p0 = at(0, e * 0.28 * s, 1.06 * s), dir = [sx * e * Math.cos(lift), Math.sin(lift), sz * e * Math.cos(lift)] as const;
    const p1 = [p0[0] + dir[0] * L, p0[1] + dir[1] * L, p0[2] + dir[2] * L] as const;
    seg(B.wood, p0, p1, 0.024 * s, 0.014 * s, 0x4a3020);
    for (const [t, up] of [[0.6, 0.9], [0.82, -0.5]] as const) {
      const q0 = [p0[0] + dir[0] * L * t, p0[1] + dir[1] * L * t, p0[2] + dir[2] * L * t] as const;
      seg(B.wood, q0, [q0[0] + dir[0] * 0.1 * s + fx * 0.03 * s, q0[1] + up * 0.12 * s, q0[2] + dir[2] * 0.1 * s + fz * 0.03 * s], 0.011 * s, 0.006 * s, 0x4a3020);
    }
  }
  // knitted scarf: a ring at the neck and two tails, ribbed by alternating shades
  const sc = SCARF[Math.floor(R() * SCARF.length)];
  add(B.solid, new THREE.TorusGeometry(0.27 * s, 0.07 * s, 12, 32).rotateX(Math.PI / 2), mat(x, 1.24 * s, z), sc, { top: 0.2 });
  for (let k = 0; k < 4; k++) add(B.solid, rbox(0.12 * s, 0.09 * s, 0.05 * s, 0.02 * s), mat(...at(0.24 * s + k * 0.008 * s, 0.12 * s, (1.16 - k * 0.085) * s), 0.15, r, 0.08), k % 2 ? sc : new THREE.Color(sc).multiplyScalar(0.8).getHex());
  for (let k = 0; k < 4; k++) add(B.solid, rbox(0.015 * s, 0.05 * s, 0.015 * s, 0.005 * s), mat(...at(0.28 * s, 0.08 * s + k * 0.025 * s, 0.81 * s), 0, r, 0), sc);
  // top hat with a red band
  const ty = hy + hr * 0.82;
  add(B.solid, CYL(0.26 * s, 0.26 * s, 0.03 * s, 28), mat(x, ty, z, 0.06, 0, 0.08), COAL);
  add(B.solid, CYL(0.16 * s, 0.17 * s, 0.28 * s, 24), mat(x, ty + 0.15 * s, z, 0.06, 0, 0.08), COAL);
  add(B.solid, CYL(0.172 * s, 0.176 * s, 0.05 * s, 24), mat(x, ty + 0.04 * s, z, 0.06, 0, 0.08), 0xb8262a);
  add(B.snow, CYL(0.15 * s, 0.16 * s, 0.03 * s, 24), mat(x + 0.012 * s, ty + 0.3 * s, z + 0.01 * s, 0.06, 0, 0.08), SNOW);
}

// ---------------------------------------------------------------------------------------------------- pine
/** one pine for instancing: five drooping tiers whose lower rim is cut into branch tips (alternating long and short,
 *  the long ones dipping), darker deep inside and at each tier's underside, lighter at the tips; and the snow that
 *  lies on each tier as its own mesh, ragged at the edge so green shows between the drifts. Unit size: about 5 m. */
export function pineGeometry(): { needles: THREE.BufferGeometry; snow: THREE.BufferGeometry } {
  const tiers = 5, segs = 22, N: THREE.BufferGeometry[] = [], Sn: THREE.BufferGeometry[] = [];
  const dark = new THREE.Color(0x12301f), mid = new THREE.Color(0x1f4a33), tip = new THREE.Color(0x3b7a4e), c = new THREE.Color();
  for (let k = 0; k < tiers; k++) {
    const f = k / (tiers - 1), r = 1.65 - f * 1.15, h = 1.5 - f * 0.45, y = 0.7 + k * 0.86;
    // rings: apex, shoulder (bulging), rim (jagged) and an underside back to the trunk
    const pos: number[] = [], col: number[] = [], idx: number[] = [];
    const ring = (rad: (i: number) => number, yy: (i: number) => number, shade: (i: number) => THREE.Color) => {
      const base = pos.length / 3;
      for (let i = 0; i <= segs; i++) { const a = (i / segs) * Math.PI * 2; pos.push(Math.cos(a) * rad(i), yy(i), Math.sin(a) * rad(i)); const s = shade(i); col.push(s.r, s.g, s.b); }
      return base;
    };
    const longTip = (i: number) => i % 2 === 0;
    const rings = [
      ring(() => 0.02, () => y + h, () => c.copy(mid)),
      ring(() => r * 0.62, () => y + h * 0.42, () => c.copy(mid).lerp(tip, 0.3).clone()),
      ring((i) => r * (longTip(i) ? 1.0 : 0.8), (i) => y - (longTip(i) ? 0.16 : 0.02), (i) => (longTip(i) ? tip : mid).clone()),
      ring(() => r * 0.35, () => y + 0.12, () => dark.clone()),
      ring(() => 0.08, () => y + 0.25, () => dark.clone()),
    ];
    for (let q = 0; q < rings.length - 1; q++) for (let i = 0; i < segs; i++) {
      const a = rings[q] + i, b = rings[q + 1] + i;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx); g.computeVertexNormals(); N.push(g.toNonIndexed());
    // snow on this tier: hugs the upper slope a touch above it and stops in a ragged edge short of the tips
    const sp: number[] = [], si: number[] = [];
    const sring = (rad: (i: number) => number, yy: (i: number) => number) => { const b0 = sp.length / 3; for (let i = 0; i <= segs; i++) { const a = (i / segs) * Math.PI * 2; sp.push(Math.cos(a) * rad(i), yy(i), Math.sin(a) * rad(i)); } return b0; };
    const ragged = (i: number) => 0.62 + 0.22 * Math.abs(Math.sin(i * 2.3 + k * 1.7)) + (longTip(i) ? 0.1 : 0);
    const s0 = sring(() => 0.02, () => y + h + 0.05), s1 = sring(() => r * 0.6, () => y + h * 0.42 + 0.07), s2 = sring((i) => r * ragged(i), (i) => { const t = (ragged(i) - 0.62) / 0.38; return y + h * 0.42 + t * (-0.1 - h * 0.42) + 0.05; });
    for (const [a0, b0] of [[s0, s1], [s1, s2]]) for (let i = 0; i < segs; i++) si.push(a0 + i, b0 + i, a0 + i + 1, a0 + i + 1, b0 + i, b0 + i + 1);
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); sg.setIndex(si); sg.computeVertexNormals(); Sn.push(sg.toNonIndexed());
  }
  const merge = (list: THREE.BufferGeometry[], withColor: boolean) => {
    let n = 0; for (const g of list) n += g.attributes.position.count;
    const p = new Float32Array(n * 3), nr = new Float32Array(n * 3), cl = withColor ? new Float32Array(n * 3) : null; let o = 0;
    for (const g of list) { p.set(g.attributes.position.array as Float32Array, o * 3); nr.set(g.attributes.normal.array as Float32Array, o * 3); if (cl) cl.set(g.attributes.color.array as Float32Array, o * 3); o += g.attributes.position.count; }
    const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(p, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nr, 3)); if (cl) out.setAttribute('color', new THREE.BufferAttribute(cl, 3));
    return out;
  };
  return { needles: merge(N, true), snow: merge(Sn, false) };
}
