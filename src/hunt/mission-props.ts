// What stands at the sleigh and reindeer jobs, so a job spot is a place and not just a ring on the road: a felt
// sleigh parked at the kerb with an open toolbox beside it, and a felt reindeer with a hay bale and a feed trough,
// head down to eat now and then, ears flicking. The sleigh and reindeer are the delivery game's own (sleigh.ts); the
// box, bale and trough are built here with rounded edges and vertex-colour shade. Each piece gets a collision box so
// santas walk round it (and can hop on the sleigh).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { reindeer, sleighBody } from '../town/sleigh.ts';
import { addSolid, type Town } from '../town/world.ts';

const mats = new Map<number, THREE.MeshStandardMaterial>();
/** one material per colour, shared by every prop on the page (never disposed) */
const mat = (c: number, rough = 0.85, metal = 0) => {
  const k = c * 10 + Math.round(rough * 9) + metal * 1e9;
  let m = mats.get(k); if (!m) mats.set(k, m = new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: metal, vertexColors: true }));
  return m;
};
/** a rounded box with shade baked into vertex colour: darker toward its bottom (ao), so it sits on the ground */
function box(w: number, h: number, d: number, r: number, c: number, ao = 0.35, rough = 0.85, metal = 0) {
  const g = new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3));
  const p = g.attributes.position, col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const t = (p.getY(i) + h / 2) / h, k = 1 - ao + ao * Math.min(1, t * 1.6); col[i * 3] = k; col[i * 3 + 1] = k; col[i * 3 + 2] = k * (0.97 + 0.03 * k); }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.Mesh(g, mat(c, rough, metal)); m.castShadow = true; m.receiveShadow = true;
  return m;
}
const at = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) => { o.position.set(x, y, z); o.rotation.set(rx, ry, rz); return o; };

/** fold a static prop into one mesh per material (a toolbox is a dozen parts, one draw call). The part geometries
 *  are made for this prop alone, so they are disposed once merged */
function merged(g: THREE.Group) {
  const by = new Map<THREE.Material, THREE.BufferGeometry[]>();
  g.updateMatrixWorld(true);
  for (const c of g.children as THREE.Mesh[]) {
    const geo = c.geometry.clone().applyMatrix4(c.matrix); c.geometry.dispose();
    if (!geo.attributes.color) { const n = geo.attributes.position.count; geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3)); }
    for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'color'].includes(k)) geo.deleteAttribute(k);
    const l = by.get(c.material as THREE.Material) ?? []; l.push(geo.index ? geo.toNonIndexed() : geo); by.set(c.material as THREE.Material, l);
  }
  const out = new THREE.Group();
  for (const [m, gs] of by) { const mm = new THREE.Mesh(mergeGeometries(gs, false)!, m); mm.castShadow = true; mm.receiveShadow = true; out.add(mm); gs.forEach((x) => x.dispose()); }
  return out;
}

/** collision for a w x d footprint at (x, z) turned by yaw (rounded to the nearest quarter turn), top at y */
function solid(t: Town, x: number, z: number, w: number, d: number, yaw: number, y: number) {
  const side = Math.abs(Math.sin(yaw)) > 0.7, hw = (side ? d : w) / 2, hd = (side ? w : d) / 2;
  addSolid(t, { x0: x - hw, x1: x + hw, z0: z - hd, z1: z + hd, y, bottom: 0, kind: 'box' });
}

/** an open wooden toolbox: planks, a dowel handle, a hammer and a gold spanner sticking out */
function toolbox() {
  const g = new THREE.Group(), wood = 0x8a5a36, dark = 0x5e3b22;
  g.add(at(box(0.56, 0.05, 0.3, 0.015, wood, 0.2), 0, 0.025, 0));
  for (const s of [-1, 1]) g.add(at(box(0.56, 0.2, 0.035, 0.012, wood), 0, 0.15, s * 0.135));
  for (const s of [-1, 1]) g.add(at(box(0.035, 0.36, 0.27, 0.012, dark), s * 0.262, 0.18, 0));
  const dowel = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.5, 12).rotateZ(Math.PI / 2), mat(0xc9a46a, 0.7));
  g.add(at(dowel, 0, 0.33, 0));
  // hammer: handle and head
  g.add(at(box(0.04, 0.34, 0.04, 0.015, 0xb07a48), -0.1, 0.3, 0.05, 0, 0.25, 0.2));
  g.add(at(box(0.16, 0.05, 0.05, 0.02, 0x4b5058, 0.1, 0.4, 0.6), -0.135, 0.46, 0.09, 0, 0.25, 0.2));
  // spanner: a bar with a ring end
  g.add(at(box(0.035, 0.3, 0.012, 0.005, 0xd9a43a, 0.1, 0.35, 0.8), 0.12, 0.3, -0.04, 0, -0.2, -0.3));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.012, 8, 18), mat(0xd9a43a, 0.35, 1));
  g.add(at(ring, 0.17, 0.44, -0.06, 0, -0.2, -0.3));
  return merged(g);
}

/** a hay bale: a rounded block of straw with two twine bands and a few loose wisps on top */
function bale() {
  const g = new THREE.Group();
  g.add(at(box(0.95, 0.5, 0.55, 0.1, 0xd9b563, 0.4, 1), 0, 0.25, 0));
  for (const s of [-1, 1]) g.add(at(box(0.04, 0.52, 0.57, 0.1, 0x8a6a3a, 0.2, 1), s * 0.25, 0.25, 0));
  const wisp = new THREE.CylinderGeometry(0.006, 0.006, 0.28, 5);
  for (let k = 0; k < 9; k++) { const m = new THREE.Mesh(wisp, mat(0xe6c878, 1)); g.add(at(m, -0.38 + k * 0.09, 0.51, (k % 3 - 1) * 0.12, k * 0.7, Math.PI / 2 - 0.15, 0)); }
  // snow on top
  g.add(at(box(0.8, 0.06, 0.42, 0.03, 0xf3f7fc, 0.08, 0.9), 0.05, 0.52, 0));
  return merged(g);
}

/** a feed trough: two plank sides, ends, legs, oats inside */
function trough() {
  const g = new THREE.Group(), wood = 0x7a5034;
  for (const s of [-1, 1]) g.add(at(box(0.9, 0.2, 0.04, 0.012, wood), 0, 0.42, s * 0.15, 0, s * 0.25, 0));
  for (const s of [-1, 1]) g.add(at(box(0.04, 0.24, 0.36, 0.012, wood), s * 0.45, 0.42, 0));
  g.add(at(box(0.9, 0.04, 0.22, 0.012, wood), 0, 0.33, 0));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(at(box(0.05, 0.34, 0.05, 0.015, 0x5e3b22, 0.4), sx * 0.38, 0.17, sz * 0.12));
  g.add(at(box(0.84, 0.05, 0.22, 0.02, 0xc9a050, 0.2, 1), 0, 0.4, 0)); // oats
  return merged(g);
}

export interface Deer { head: THREE.Object3D; t: number; eat: number }

/** park a sleigh at the kerb beside a job ring at (x, z). out = unit step from the ring toward the kerb; the sleigh
 *  runs along the road */
export function placeSleigh(scene: THREE.Scene, town: Town, x: number, z: number, ox: number, oz: number) {
  const ax = oz, az = ox, yaw = Math.atan2(ax, az), cx = x + ox * 1.75, cz = z + oz * 1.75; // (ax, az): along the road
  const g = new THREE.Group(); g.add(sleighBody()); g.position.set(cx, 0.05, cz); g.rotation.y = yaw; scene.add(g);
  // the toolbox lies open on the road beside the ring, toward the sleigh's front
  const tb = toolbox(); tb.position.set(x + ox * 0.5 + ax * 1.6, 0, z + oz * 0.5 + az * 1.6); tb.rotation.y = yaw + 0.4; scene.add(tb);
  solid(town, cx, cz, 1.2, 2.9, yaw, 0.85);
  return g;
}

/** a reindeer standing at the kerb beside a job ring, a hay bale behind it and a trough at its nose */
export function placeReindeer(scene: THREE.Scene, town: Town, x: number, z: number, ox: number, oz: number, nose: boolean): Deer {
  const fx = oz, fz = ox, yaw = Math.atan2(fx, fz), cx = x + ox * 1.7, cz = z + oz * 1.7; // faces along the road
  const r = reindeer(nose); r.g.position.set(cx, -0.02, cz); r.g.rotation.y = yaw; r.g.scale.setScalar(0.9); scene.add(r.g);
  // legs stand straight (they are built for the gallop pose)
  for (const l of r.legs) { l.up.rotation.x = 0; l.low.rotation.x = 0; }
  const tr = trough(); tr.position.set(cx + fx * 1.05, 0, cz + fz * 1.05); tr.rotation.y = yaw + Math.PI / 2; scene.add(tr);
  const b = bale(); b.position.set(cx - fx * 1.15 + ox * 0.35, 0, cz - fz * 1.15 + oz * 0.35); b.rotation.y = yaw + Math.PI / 2 + 0.2; scene.add(b);
  solid(town, cx, cz, 0.6, 1.4, yaw, 1.2);
  solid(town, tr.position.x, tr.position.z, 0.4, 0.95, yaw, 0.5);
  return { head: r.head, t: Math.random() * 10, eat: 0 };
}

/** idle life: every few seconds the head dips into the trough for a mouthful, otherwise a slow look about */
export function stepDeer(d: Deer, dt: number) {
  d.t += dt;
  const cycle = d.t % 9, down = cycle > 5.5 && cycle < 8 ? 1 : 0;
  d.eat += (down - d.eat) * Math.min(1, dt * 3);
  d.head.rotation.x = 0.9 * d.eat + Math.sin(d.t * 7) * 0.04 * d.eat;
  d.head.rotation.y = (1 - d.eat) * Math.sin(d.t * 0.5) * 0.35;
}
