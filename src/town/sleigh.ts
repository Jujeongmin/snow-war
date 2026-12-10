// The sleigh and its team. Called with F: it swoops in from behind, Santa hops in, and it flies where you look
// (W faster, S slower). F again and Santa jumps out wherever he is. Gifts dropped from it keep the sleigh's speed.
import * as THREE from 'three';
import type { Town } from './world.ts';
import { floorAt } from './world.ts';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const felt = (c: number, sheen = 0.8) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.9, sheen, sheenRoughness: 0.5, sheenColor: new THREE.Color(0.5, 0.45, 0.4) });
const gold = new THREE.MeshStandardMaterial({ color: 0xd9a43a, metalness: 0.85, roughness: 0.3 });
gold.userData.shared = true; // one gold for every sleigh and deer: whoever disposes a sleigh skips it

/** a felt reindeer: deep chest and a white ruff, slim jointed legs, a long head with a soft muzzle, branching antlers,
 *  a red collar of bells and a saddle pad. Legs pivot at shoulder/hip and knee so it can gallop through the air. */
export function reindeer(nose: boolean, fine = false, bare = false) {
  const q = (n: number) => Math.round(n * (fine ? 1.9 : 1)); // close-up: rounder everything (1.9: smooth at close-up size, and the shell fur repeats every triangle 6 times)
  const g = new THREE.Group();
  const fur = felt(0x7a4a2c), light = felt(0xe6d2b0), cream = felt(0xf3ead8, 1), dark = felt(0x24160f, 0.3), bone = felt(0xd9c49c, 0.4);
  const red = felt(0xb02420, 0.9);
  for (const m of [fur, light, cream]) m.userData.fur = true; // a close-up may grow shell fur on these
  const ant = fine ? 1.5 : 1; // close-up: chunky felt antlers
  const add = (m: THREE.Mesh, p: THREE.Object3D = g) => { p.add(m); return m; };
  const S = (r: number, mt: THREE.Material, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, seg = q(14)) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.round(seg * 0.7)), mt); m.position.set(x, y, z); m.scale.set(sx, sy, sz); return m; };
  const body = new THREE.Group(); g.add(body);
  // torso: chest, barrel and rump overlap into one soft shape
  add(S(0.27, fur, 0, 1.02, 0.32, 1, 1.08, 1.05), body);
  add(new THREE.Mesh(new THREE.CapsuleGeometry(0.235, 0.5, q(6), q(14)).rotateX(Math.PI / 2), fur), body).position.set(0, 1.0, 0.0);
  add(S(0.25, fur, 0, 1.03, -0.33, 1, 1.0, 1.0), body);
  add(S(0.2, light, 0, 0.86, 0.02, 1.0, 0.7, 1.9), body); // pale belly
  add(S(0.15, light, 0, 1.05, 0.5, 0.95, 1.2, 0.75), body); // the pale ruff on the chest
  // neck, rising forward
  const neck = add(new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.17, 0.5, q(12)), fur), body); neck.position.set(0, 1.3, 0.5); neck.rotation.x = 0.55;
  add(S(0.085, light, 0, 1.22, 0.6, 1, 1.5, 0.8), body);
  // head
  const head = new THREE.Group(); head.position.set(0, 1.55, 0.66); body.add(head);
  add(S(0.15, fur, 0, 0, 0, 0.95, 0.92, 1.2), head);
  const muz = add(new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.115, 0.22, q(12)).rotateX(Math.PI / 2), light), head); muz.position.set(0, -0.06, 0.2); muz.rotation.x = 0.18;
  add(S(0.088, light, 0, -0.085, 0.31, 1.05, 0.85, 0.9), head);
  const nm = nose ? new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 0.3, 0.22), toneMapped: false }) : dark;
  add(S(nose ? 0.06 : 0.045, nm, 0, -0.06, 0.39, 1.15, 0.9, 0.9), head);
  if (nose) {
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0xff3a2a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    glow.scale.setScalar(0.42); glow.position.set(0, -0.06, 0.42); head.add(glow);
  }
  const eyeHi = new THREE.MeshBasicMaterial({ color: 0xffffff });
  for (const sd of [-1, 1]) {
    add(S(0.032, dark, sd * 0.1, 0.04, 0.1), head);
    add(S(0.009, eyeHi, sd * 0.118, 0.055, 0.122, 1, 1, 1, q(6)), head);
    // ears: soft leaves angled out and back
    const ear = add(S(0.07, fur, sd * 0.15, 0.09, -0.06, 0.45, 1.25, 0.32), head); ear.rotation.set(-0.3, sd * 0.4, -sd * 1.05);
    add(S(0.05, light, sd * 0.155, 0.09, -0.045, 0.3, 1.0, 0.2), head).rotation.copy(ear.rotation);
    // antlers: a main beam that sweeps back, up and forward, a brow tine and three tines off the top
    const c = new THREE.CatmullRomCurve3([new THREE.Vector3(sd * 0.07, 0.12, -0.05), new THREE.Vector3(sd * 0.17, 0.3, -0.16), new THREE.Vector3(sd * 0.3, 0.5, -0.12), new THREE.Vector3(sd * 0.38, 0.66, 0.02), new THREE.Vector3(sd * 0.4, 0.76, 0.16)]);
    add(new THREE.Mesh(new THREE.TubeGeometry(c, q(16), 0.024 * ant, q(6)), bone), head);
    add(S(0.026 * ant, bone, c.getPoint(1).x, c.getPoint(1).y, c.getPoint(1).z), head);
    const tines: [number, number, number, number][] = [[0.12, 0.02, 0.06, 0.16], [0.5, 0.02, 0.16, 0.1], [0.68, 0.0, 0.17, 0.12], [0.84, -0.03, 0.12, 0.13]];
    for (const [u, ox, oy, oz] of tines) {
      const p0 = c.getPoint(u), p1 = p0.clone().add(new THREE.Vector3(sd * ox, oy, oz)), pm = p0.clone().lerp(p1, 0.5).add(new THREE.Vector3(0, 0.02, -0.01));
      add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(p0, pm, p1), q(5), 0.016 * ant, q(5)), bone), head);
      if (fine) add(S(0.016 * ant, bone, p1.x, p1.y, p1.z, 1, 1, 1, q(6)), head); // a round tip
    }
  }
  // collar with bells, a strap round the girth and a red saddle pad (a close-up dresses its own: bare)
  if (!bare) {
  const collar = add(new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.04, q(8), q(20)), red), body); collar.position.set(0, 1.22, 0.58); collar.rotation.x = Math.PI / 2 + 0.55;
  for (let k = -1; k <= 1; k++) { const b = add(new THREE.Mesh(new THREE.SphereGeometry(0.045, q(10), q(8)), gold), body); b.position.set(k * 0.11, 1.08 - Math.abs(k) * 0.02 + 0.02, 0.66 - Math.abs(k) * 0.05); }
  const girth = add(new THREE.Mesh(new THREE.TorusGeometry(0.255, 0.03, q(6), q(22)), red), body); girth.position.set(0, 1.0, 0.12);
  const pad = add(new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.05, 0.34), red), body); pad.position.set(0, 1.26, 0.08);
  add(new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.02, 0.36), gold), body).position.set(0, 1.24, 0.08);
  }
  // tail: a little white flag
  add(S(0.07, cream, 0, 1.12, -0.58, 0.8, 1.2, 0.7), body).rotation.x = -0.6;
  // legs: upper (thick) from the shoulder or hip, a knee, a slim lower leg, a pale tuft and a hoof
  const legs: { up: THREE.Group; low: THREE.Group; front: boolean }[] = [];
  for (const [x, z, front] of [[-0.13, 0.36, true], [0.13, 0.36, true], [-0.14, -0.36, false], [0.14, -0.36, false]] as [number, number, boolean][]) {
    const up = new THREE.Group(); up.position.set(x, 0.98, z); body.add(up);
    const th = add(new THREE.Mesh(new THREE.CapsuleGeometry(front ? 0.075 : 0.095, 0.2, q(4), q(10)), fur), up); th.position.y = -0.14;
    const low = new THREE.Group(); low.position.y = -0.3; up.add(low);
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.046, 0.28, q(8)), fur), low).position.y = -0.14;
    add(S(0.05, cream, 0, -0.29, 0, 1, 0.8, 1, q(8)), low);
    const hoof = add(new THREE.Mesh(new THREE.CylinderGeometry(0.043, 0.056, 0.07, q(10)), dark), low); hoof.position.y = -0.34;
    legs.push({ up, low, front });
  }
  mergeRigid(g);
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  return { g, body, legs, head };
}
/** fold the plain meshes under each node into one mesh per material, keeping the moving groups apart: a reindeer
 *  goes from ~60 draws to a dozen */
function mergeRigid(root: THREE.Object3D) {
  const nodes: THREE.Object3D[] = [];
  root.traverse((o) => { if (!(o as THREE.Mesh).isMesh) nodes.push(o); });
  for (const n of nodes) {
    const byMat = new Map<THREE.Material, THREE.Mesh[]>();
    for (const c of n.children) {
      const m = c as THREE.Mesh;
      if (!m.isMesh || m.children.length || Array.isArray(m.material)) continue;
      const l = byMat.get(m.material as THREE.Material) ?? []; l.push(m); byMat.set(m.material as THREE.Material, l);
    }
    for (const [mt, ms] of byMat) {
      if (ms.length < 2) continue;
      const geos = ms.map((m) => {
        m.updateMatrix(); const g = m.geometry.clone().applyMatrix4(m.matrix);
        for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
        return g;
      });
      const indexed = geos.every((g) => g.index);
      const merged = mergeGeometries(indexed ? geos : geos.map((g) => (g.index ? g.toNonIndexed() : g)), false);
      if (!merged) continue;
      for (const m of ms) n.remove(m);
      const mm = new THREE.Mesh(merged, mt); mm.castShadow = true; n.add(mm);
    }
  }
}
let _glow: THREE.Texture | null = null;
function glowTex() {
  if (_glow) return _glow;
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d')!;
  const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 64, 64); return (_glow = new THREE.CanvasTexture(c));
}

/** fine = close-up detail (round runners and posts, a smooth sack) for the mission close-up camera */
export function sleighBody(fine = false) {
  const g = new THREE.Group();
  const red = felt(0xb3201c, 0.5), trim = gold, seat = felt(0x5a1414, 1);
  // side profile: a tub with a curled front and a high back
  const sh = new THREE.Shape();
  sh.moveTo(-1.05, 0.25); sh.lineTo(0.75, 0.25); sh.bezierCurveTo(1.15, 0.25, 1.3, 0.7, 1.05, 0.95); sh.bezierCurveTo(0.9, 1.1, 0.7, 0.95, 0.85, 0.82);
  sh.bezierCurveTo(0.6, 0.6, 0.2, 0.6, -0.4, 0.75); sh.bezierCurveTo(-0.8, 0.9, -1.0, 1.25, -1.15, 1.2); sh.bezierCurveTo(-1.3, 1.1, -1.15, 0.5, -1.05, 0.25);
  const side = new THREE.ExtrudeGeometry(sh, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: fine ? 5 : 2, curveSegments: fine ? 40 : 16 });
  for (const s of [-1, 1]) { const m = new THREE.Mesh(side, red); m.rotation.y = -Math.PI / 2; m.position.x = s * 0.55 + (s < 0 ? 0 : -0.1); m.position.x = s > 0 ? 0.55 : -0.45; g.add(m); }
  const floor = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.12, 1.9), red); floor.position.set(0, 0.32, -0.1); g.add(floor);
  const back = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.8, 0.12), red); back.position.set(0, 0.75, -1.0); back.rotation.x = 0.2; g.add(back);
  const cush = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.18, 0.7), seat); cush.position.set(0, 0.5, -0.6); g.add(cush);
  // runners: gold tubes curling up at the front
  for (const s of [-1, 1]) {
    // close-up: a thick runner that sweeps up in front of the tub and rolls into a spiral
    const pts: [number, number][] = fine ? [[0, -1.2], [-0.05, 0.4], [0.02, 1.15], [0.2, 1.52], [0.46, 1.7], [0.72, 1.62], [0.8, 1.43], [0.7, 1.31], [0.57, 1.36], [0.58, 1.48], [0.66, 1.47]]
      : [[0, -1.2], [-0.05, 0.4], [0.05, 1.2], [0.45, 1.45], [0.65, 1.2]];
    const c = new THREE.CatmullRomCurve3(pts.map(([y, z]) => new THREE.Vector3(s * 0.5, y, z)));
    g.add(new THREE.Mesh(new THREE.TubeGeometry(c, fine ? 160 : 30, fine ? 0.05 : 0.035, fine ? 24 : 8), trim));
    if (fine) { const cap = new THREE.Mesh(new THREE.SphereGeometry(0.05, 24, 16), trim); cap.position.copy(c.getPoint(1)); g.add(cap); }
    for (const z of [-0.8, 0.0, 0.7]) { const post = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.3, fine ? 20 : 6), trim); post.position.set(s * 0.5, 0.15, z); g.add(post); }
  }
  // the sack of presents behind the seat
  const sack = new THREE.Mesh(new THREE.SphereGeometry(0.42, fine ? 40 : 14, fine ? 28 : 10), felt(0x7a5232)); sack.scale.set(1, 1.1, 0.9); sack.position.set(0, 0.85, -0.95); g.add(sack);
  const cols = [0x2f7d3a, 0x2a5aa8, 0xd9a43a, 0xc8312b];
  const ribbon = felt(0xf1e2b8, 0.9);
  for (let k = 0; k < 4; k++) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.28), felt(cols[k])); b.position.set(-0.3 + k * 0.2, 1.15 + (k % 2) * 0.12, -1.0); b.rotation.set(0.2 * k, 0.6 * k, 0.1); g.add(b);
    if (fine) { // a ribbon each way round and a bow on top
      b.add(new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.25, 0.05), ribbon), new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.25, 0.29), ribbon));
      for (const a of [-0.7, 0.7]) { const l = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.012, 8, 20), ribbon); l.position.set(Math.sin(a) * 0.035, 0.14, 0); l.rotation.set(0, 0, a); b.add(l); }
    }
  }
  if (fine) rim(g, sh);
  mergeRigid(g);
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  return g;
}

/** close-up only: a fluffy cream roll along the top edge of each side (from the front curl over the low middle to the
 *  high back), with running stitches just under it on the outside. Its felt is marked for shell fur */
function rim(g: THREE.Group, sh: THREE.Shape) {
  const cream = felt(0xf4ead6, 1); cream.userData.fur = true;
  const thread = felt(0xf3dca0, 0.6);
  const top = [...sh.curves[1].getPoints(24).slice(12), ...sh.curves[2].getPoints(16).slice(1), ...sh.curves[3].getPoints(40).slice(1), ...sh.curves[4].getPoints(30).slice(1)];
  const dash = new THREE.CapsuleGeometry(0.008, 0.035, 3, 6);
  for (const s of [-1, 1]) {
    const x = s > 0 ? 0.5 : -0.5, c = new THREE.CatmullRomCurve3(top.map((p) => new THREE.Vector3(x, p.y + 0.02, p.x)));
    g.add(new THREE.Mesh(new THREE.TubeGeometry(c, 200, 0.055, 16), cream));
    const L = c.getLength(), n = Math.floor(L / 0.075);
    for (let i = 2; i < n - 1; i++) {
      const u = i / n, p = c.getPointAt(u), t = c.getTangentAt(u), m = new THREE.Mesh(dash, thread);
      m.position.set(x + s * 0.095, p.y - 0.12, p.z); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), t); g.add(m);
    }
  }
}

export type SleighState = 'away' | 'coming' | 'flying' | 'leaving' | 'scripted';

export class Sleigh {
  root = new THREE.Group();
  /** where Santa sits (child of root) */
  seat = new THREE.Object3D();
  state: SleighState = 'away';
  x = 0; y = 0; z = 0; yaw = 0; pitch = 0; roll = 0; speed = 0;
  vx = 0; vy = 0; vz = 0;
  private team: ReturnType<typeof reindeer>[] = [];
  private t = 0; private from = new THREE.Vector3(); private to = new THREE.Vector3(); private ctrl = new THREE.Vector3();
  private trail: THREE.Points; private trailPos: Float32Array; private trailAge: Float32Array; private trailI = 0;
  private town: Town;
  constructor(scene: THREE.Scene, town: Town) {
    this.town = town;
    const body = sleighBody(); this.root.add(body);
    this.seat.position.set(0, 0.42, -0.45); this.root.add(this.seat);
    // the team: two pairs, Rudolph out in front; traces from the sleigh up the line
    const spots: [number, number, boolean][] = [[-0.5, 2.5, false], [0.5, 2.5, false], [-0.5, 4.05, false], [0.5, 4.05, false], [0, 5.6, true]];
    spots.forEach(([x, z, nose]) => { const r = reindeer(nose); r.g.position.set(x, -0.2, z); r.g.scale.setScalar(0.85); this.root.add(r.g); this.team.push(r); });
    const leather = felt(0x3a1a10, 0.2);
    const strap = (a: THREE.Vector3, b: THREE.Vector3) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1, 5).translate(0, 0.5, 0).rotateX(Math.PI / 2), leather);
      m.position.copy(a); m.lookAt(b); m.scale.z = a.distanceTo(b); this.root.add(m);
    };
    const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    for (const s of [-1, 1]) {
      strap(V3(s * 0.32, 0.62, 1.15), V3(s * 0.5, 0.65, 2.35)); // shafts to the first pair
      strap(V3(s * 0.5, 0.65, 2.85), V3(s * 0.5, 0.65, 3.9)); // first pair to the second
      strap(V3(s * 0.5, 0.65, 4.4), V3(s * 0.08, 0.65, 5.45)); // second pair to Rudolph
      strap(V3(s * 0.18, 0.95, -0.2), V3(s * 0.5, 1.0, 2.9)); // reins in Santa's hands
    }
    // a swingletree bar across the front of the sleigh
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.2, 6).rotateZ(Math.PI / 2), gold); bar.position.set(0, 0.62, 1.15); this.root.add(bar);
    this.root.visible = false; scene.add(this.root);
    // a trail of sparkles from the runners
    const N = 220; this.trailPos = new Float32Array(N * 3); this.trailAge = new Float32Array(N).fill(9);
    const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.BufferAttribute(this.trailPos, 3)); tg.setAttribute('age', new THREE.BufferAttribute(this.trailAge, 1));
    this.trail = new THREE.Points(tg, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute float age; varying float vA; void main(){ vA = age; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = clamp((1.0 - age) * 60.0 / -mv.z, 0.0, 14.0); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(vec3(1.0, 0.85, 0.5) * (1.0 - vA) * 1.6 * smoothstep(0.5, 0.0, d), 1.0); }',
    }));
    this.trail.frustumCulled = false; scene.add(this.trail);
  }

  /** swoop in to pick Santa up at (x, y, z) */
  call(x: number, y: number, z: number, camYaw: number) {
    const bx = -Math.sin(camYaw), bz = -Math.cos(camYaw);
    this.from.set(x + bx * 26, y + 14, z + bz * 26);
    this.to.set(x, y + 0.25, z);
    this.ctrl.set(x + bx * 6, y + 1.5, z + bz * 6);
    this.state = 'coming'; this.t = 0; this.root.visible = true;
    this.yaw = Math.atan2(-bx, -bz);
  }
  /** cut scenes place it by hand */
  pose(x: number, y: number, z: number, yaw: number, pitch: number, roll: number) {
    this.state = 'scripted'; this.root.visible = true;
    this.x = x; this.y = y; this.z = z; this.yaw = yaw; this.pitch = pitch; this.roll = roll;
  }
  /** Santa jumped off: fly on and away */
  leave() { this.state = 'leaving'; this.t = 0; }

  update(dt: number, time: number, ctl: { yaw: number; pitch: number; fast: boolean; slow: boolean; up?: boolean; down?: boolean; climb?: number }) {
    const P = new THREE.Vector3();
    if (this.state === 'coming') {
      this.t += dt / 1.25;
      const k = Math.min(1, this.t), u = 1 - k;
      P.copy(this.from).multiplyScalar(u * u).addScaledVector(this.ctrl, 2 * u * k).addScaledVector(this.to, k * k);
      const dxx = P.x - this.x, dzz = P.z - this.z;
      if (Math.hypot(dxx, dzz) > 0.01) this.yaw = Math.atan2(dxx, dzz);
      this.x = P.x; this.y = P.y; this.z = P.z; this.pitch = 0.2 * u;
      this.speed = 14;
    } else if (this.state === 'flying') {
      // steer towards where the camera looks (A/D turn the view, so they steer too). With `climb` (-1..1, W/S or the
      // stick) the nose is level unless you climb or dive, and looking up or down only moves the camera; without it
      // the nose follows the view and Space/C add to it
      let a = ctl.yaw - this.yaw; a = Math.atan2(Math.sin(a), Math.cos(a));
      const turn = Math.max(-2.1, Math.min(2.1, a * 3.4));
      this.yaw += turn * dt;
      this.roll += (-turn * 0.42 - this.roll) * Math.min(1, dt * 5);
      const tp = ctl.climb !== undefined ? Math.max(-0.6, Math.min(0.65, ctl.climb * 0.6))
        : Math.max(-0.6, Math.min(0.65, (ctl.pitch + 0.3) * 1.35 + (ctl.up ? 0.5 : 0) - (ctl.down ? 0.5 : 0)));
      this.pitch += (tp - this.pitch) * Math.min(1, dt * 3.2);
      const target = ctl.fast ? 26 : ctl.slow ? 7 : 15;
      this.speed += (target - this.speed) * Math.min(1, dt * (target > this.speed ? 1.6 : 2.4));
      this.vx = Math.sin(this.yaw) * Math.cos(this.pitch) * this.speed;
      this.vz = Math.cos(this.yaw) * Math.cos(this.pitch) * this.speed;
      this.vy = Math.sin(this.pitch) * this.speed;
      this.x += this.vx * dt; this.y += this.vy * dt; this.z += this.vz * dt;
      // keep clear of roofs and the ground, and inside the sky over the town
      const fl = floorAt(this.town, this.x, this.z) + 2.2;
      if (this.y < fl) { this.y += (fl - this.y) * Math.min(1, dt * 8); this.pitch = Math.max(this.pitch, 0.1); }
      if (this.y > 48) { this.y = 48; this.pitch = Math.min(this.pitch, 0); }
      const lim = this.town.half + 40, r = Math.hypot(this.x, this.z);
      if (r > lim) { this.x *= lim / r; this.z *= lim / r; this.yaw += dt * 1.2; }
    } else if (this.state === 'leaving') {
      this.t += dt;
      this.pitch += (0.5 - this.pitch) * Math.min(1, dt * 2);
      this.speed += (22 - this.speed) * Math.min(1, dt);
      this.x += Math.sin(this.yaw) * this.speed * dt; this.z += Math.cos(this.yaw) * this.speed * dt; this.y += Math.sin(this.pitch) * this.speed * dt;
      if (this.t > 3.5) { this.state = 'away'; this.root.visible = false; }
    }
    if (this.state !== 'away') {
      this.root.position.set(this.x, this.y, this.z);
      this.root.rotation.set(0, 0, 0); this.root.rotateY(this.yaw); this.root.rotateX(-this.pitch); this.root.rotateZ(this.roll);
      // gallop through the air
      // a flying gallop: forelegs reach and tuck, hind legs drive back; the body rocks and the head nods with it
      const pace = 6 + Math.min(1, this.speed / 24) * 5;
      this.team.forEach((r, i) => {
        const ph = time * pace + i * 0.9;
        r.legs.forEach((l, j) => {
          const q = ph + (j % 2) * 0.35;
          // forelegs reach forward and fold up under the chest; hind legs stretch out behind and kick
          if (l.front) { l.up.rotation.x = -0.95 - Math.sin(q) * 0.45; l.low.rotation.x = 0.9 + Math.max(0, Math.sin(q + 0.6)) * 1.2; }
          else { l.up.rotation.x = 0.85 + Math.sin(q + Math.PI) * 0.45; l.low.rotation.x = 0.15 + Math.max(0, Math.sin(q + Math.PI + 0.8)) * 0.6; }
        });
        r.body.rotation.x = Math.sin(ph) * 0.07; r.g.position.y = -0.2 + Math.sin(ph + 1.2) * 0.06;
        r.head.rotation.x = -Math.sin(ph) * 0.12;
      });
      // sparkles
      for (let k = 0; k < 3; k++) {
        const i = this.trailI++ % this.trailAge.length;
        const s = k % 2 ? 0.5 : -0.5, lx = s, ly = 0, lz = -1.1 + Math.random() * 0.3;
        const c = Math.cos(this.yaw), sn = Math.sin(this.yaw);
        this.trailPos[i * 3] = this.x + lx * c + lz * sn + (Math.random() - 0.5) * 0.2;
        this.trailPos[i * 3 + 1] = this.y + ly + (Math.random() - 0.5) * 0.2;
        this.trailPos[i * 3 + 2] = this.z - lx * sn + lz * c + (Math.random() - 0.5) * 0.2;
        this.trailAge[i] = 0;
      }
    }
    for (let i = 0; i < this.trailAge.length; i++) this.trailAge[i] = Math.min(9, this.trailAge[i] + dt / 1.1);
    (this.trail.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.trail.geometry.attributes.age as THREE.BufferAttribute).needsUpdate = true;
  }
  get arrived() { return this.state === 'coming' && this.t >= 1; }
}
