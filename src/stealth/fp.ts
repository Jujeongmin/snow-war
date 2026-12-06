// First person: Santa's own arms in plush red with white wool cuffs and felt hands, a snowball in the right hand
// when he has one, and the laptop (the one from the poster) that he opens for the briefing and the floor plan.
// Everything here hangs off the camera.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { SantaRig } from '../santa/santa2.ts';
import type { Animator } from '../santa/anim.ts';
import { makeHeldSnowball, attachToHand } from '../render/characters.ts';

const RED = new THREE.Color().setRGB(0.5, 0.022, 0.035), WOOL = new THREE.Color().setRGB(0.95, 0.94, 0.92), SKIN = new THREE.Color().setRGB(0.86, 0.42, 0.31);

function plush(c: THREE.Color) {
  return new THREE.MeshStandardMaterial({ color: c, roughness: 1, metalness: 0 });
}

/** a soft mitten in one piece: a rounded body, the fingers curled a little, a thumb on the inside */
function mittenGeo(side: 1 | -1) {
  const g = new THREE.SphereGeometry(1, 28, 20), P = g.attributes.position;
  for (let i = 0; i < P.count; i++) {
    let x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    // z < 0 is the finger end: a little wider there, narrower at the wrist
    const w = 1 + (-z) * 0.12;
    x *= 0.046 * w; y *= 0.03 * (1 - Math.max(0, z) * 0.15); z *= 0.068;
    // curl the finger end down
    const f = Math.max(0, -z - 0.01); y -= f * f * 9; z += f * f * 3;
    P.setXYZ(i, x, y, z);
  }
  const t = new THREE.SphereGeometry(1, 16, 12), Q = t.attributes.position;
  const m = new THREE.Matrix4().compose(new THREE.Vector3(-side * 0.036, 0.004, -0.012), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.15, -side * 0.55, side * 0.35)), new THREE.Vector3(0.017, 0.016, 0.034));
  t.applyMatrix4(m);
  const merged = new THREE.BufferGeometry();
  const pos = new Float32Array((P.count + Q.count) * 3);
  pos.set(P.array as Float32Array, 0); pos.set(Q.array as Float32Array, P.count * 3);
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const ia = Array.from(g.index!.array), ib = Array.from(t.index!.array).map((v) => v + P.count);
  merged.setIndex([...ia, ...ib]); merged.computeVertexNormals();
  return merged;
}

/** one arm, anchored at the wrist: the mitten points forward (-z), the sleeve runs back and down out of view */
function arm(side: 1 | -1) {
  const g = new THREE.Group();
  const fore = new THREE.Group(); fore.rotation.set(1.25, side * 0.2, 0); g.add(fore);
  const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.066, 0.42, 18), plush(RED)); sleeve.rotation.x = Math.PI / 2; sleeve.position.z = 0.25; fore.add(sleeve);
  const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.014, 10, 22), plush(WOOL)); cuff.position.z = 0.035; fore.add(cuff);
  const hand = new THREE.Group(); g.add(hand);
  const mitt = new THREE.Mesh(mittenGeo(side), plush(SKIN)); mitt.position.z = -0.03; hand.add(mitt);
  return { g, hand };
}

const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _qh = new THREE.Quaternion(), _qf = new THREE.Quaternion(), _qt = new THREE.Quaternion(), _qu = new THREE.Quaternion();
const _h = new THREE.Vector3(), _n = new THREE.Vector3(), _m = new THREE.Matrix4();
/** an orthonormal frame: x along the axis, y the normal made square to it, z = -(x cross y) */
function basis(axis: THREE.Vector3, normal: THREE.Vector3) {
  const x = axis.clone().normalize();
  let y = normal.clone().addScaledVector(x, -normal.dot(x));
  if (y.lengthSq() < 1e-6) y = new THREE.Vector3(0, 1, 0).addScaledVector(x, -x.y);
  y.normalize();
  const z = new THREE.Vector3().crossVectors(x, y).negate();
  return new THREE.Matrix4().makeBasis(x, y, z);
}
/** camera-space hand directions per pose: fingers H and palm normal N, right hand (the left one is mirrored in x) */
const POSE: Record<string, { H: number[]; N: number[] }> = {
  idle: { H: [-0.2, 0.45, -1], N: [-1, 0.1, 0.35] },      // relaxed, the palms facing each other
  ball: { H: [-0.2, 0.35, -1], N: [-0.75, 0.66, 0] },      // the ball rests in the palm, turned up and in
  aim: { H: [0.02, 0.25, -1], N: [-0.15, 1, 0.1] },        // palm up under the ball, held out
  use: { H: [-0.12, -0.45, -1], N: [-0.3, -1, -0.15] },    // reaching down to put something down
  lap: { H: [-0.12, -0.15, -1], N: [-0.45, -0.9, 0] },     // on the laptop's edges
  throw: { H: [0, 1, -0.25], N: [0, 0.2, -1] },            // palm forward at the release
};
type PoseK = 'idle' | 'ball' | 'aim' | 'use' | 'lap' | 'throw';
const _acc = { H: new THREE.Vector3(), N: new THREE.Vector3() }, _tv = new THREE.Vector3();
function poseMix(ws: [PoseK, number][], mirror: boolean) {
  _acc.H.set(0, 0, 0); _acc.N.set(0, 0, 0);
  for (const [k, w] of ws) {
    if (w <= 0) continue;
    const p = POSE[k];
    _acc.H.addScaledVector(_tv.set(p.H[0], p.H[1], p.H[2]).normalize(), w);
    _acc.N.addScaledVector(_tv.set(p.N[0], p.N[1], p.N[2]).normalize(), w);
  }
  if (mirror) { _acc.H.x *= -1; _acc.N.x *= -1; }
  return { H: _acc.H.clone().normalize(), N: _acc.N.clone().normalize() };
}

export interface LaptopScreen { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; tex: THREE.CanvasTexture }

export class FirstPerson {
  root = new THREE.Group();
  private L = arm(-1); private R = arm(1);
  private ball: THREE.Mesh;
  laptop = new THREE.Group(); private hinge = new THREE.Group();
  screen: LaptopScreen;
  private screenMat: THREE.MeshBasicMaterial;
  /** 0 = put away, 1 = up and open */
  lapK = 0; lapWant = 0;
  private ballK = 0; private upL = 0;
  /** pose table (exposed for tuning) */
  poses = POSE;
  /** first-person arm tuning (wrist targets in camera space, hand turn) */
  tune = { x: 0.2, y: -0.28, z: -0.52, ax: 0.17, ay: -0.15, az: -0.48 };
  private bob = 0; private wind = 0; private throwT = -1; private useK = 0; private lastYaw = 0; private sway = new THREE.Vector2();
  typing = false;

  constructor(cam: THREE.Camera) {
    cam.add(this.root);
    this.root.add(this.L.g, this.R.g);
    this.ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.04, 2), new THREE.MeshStandardMaterial({ color: 0xf2f6ff, roughness: 0.7 }));
    this.ball.position.set(0, 0.045, -0.06); this.R.hand.add(this.ball);
    // the laptop
    const alu = new THREE.MeshStandardMaterial({ color: 0xb9bdc4, metalness: 0.6, roughness: 0.4 });
    const keys = new THREE.MeshStandardMaterial({ color: 0x2a2c31, roughness: 0.6 });
    const base = new THREE.Mesh(new RoundedBoxGeometry(0.34, 0.014, 0.23, 3, 0.006), alu); this.laptop.add(base);
    const kb = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.002, 0.1), keys); kb.position.set(0, 0.008, -0.02); this.laptop.add(kb);
    // key caps (a few rows of tiny dark squares) so typing reads
    const capG = new THREE.BoxGeometry(0.018, 0.003, 0.016), capM = new THREE.MeshStandardMaterial({ color: 0x18191c, roughness: 0.5 });
    const caps = new THREE.InstancedMesh(capG, capM, 13 * 4);
    let n = 0;
    for (let r = 0; r < 4; r++) for (let c = 0; c < 13; c++) caps.setMatrixAt(n++, new THREE.Matrix4().makeTranslation(-0.132 + c * 0.022, 0.0095, -0.058 + r * 0.022));
    this.laptop.add(caps);
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.002, 0.05), new THREE.MeshStandardMaterial({ color: 0xa8acb2, roughness: 0.4, metalness: 0.5 })); pad.position.set(0, 0.008, 0.07); this.laptop.add(pad);
    this.hinge.position.set(0, 0.007, -0.115); this.laptop.add(this.hinge);
    const lid = new THREE.Mesh(new RoundedBoxGeometry(0.34, 0.22, 0.008, 3, 0.004), alu); lid.position.y = 0.11; this.hinge.add(lid);
    const c = document.createElement('canvas'); c.width = 768; c.height = 480;
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    this.screen = { canvas: c, ctx: c.getContext('2d')!, tex };
    this.screenMat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.312, 0.195), this.screenMat); scr.position.set(0, 0.11, 0.0045); this.hinge.add(scr);
    // the glowing cube logo on the back of the lid
    const glow = new THREE.LineBasicMaterial({ color: new THREE.Color(0.35, 1.6, 1.3), toneMapped: false });
    const cube = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(0.03, 0.03, 0.03)), glow);
    cube.position.set(0, 0.115, -0.006); cube.rotation.set(Math.atan(1 / Math.SQRT2), Math.PI / 4, 0); cube.scale.z = 0.01; this.hinge.add(cube);
    // its screen lights the hands a little
    const sl = new THREE.PointLight(0x9ab8ff, 0, 0.8, 2); sl.position.set(0, 0.12, 0.08); this.hinge.add(sl); this.screenLight = sl;
    this.root.add(this.laptop);
    this.laptop.visible = false;
  }
  private screenLight: THREE.PointLight;

  // ---------------- Santa's own body (the plush character), seen from inside its head ----------------
  private santa: { box: THREE.Group; body: THREE.Group; rig: SantaRig; anim: Animator; held: THREE.Object3D } | null = null;
  /** use the plush Santa's own arms and hands (the stand-in mittens are hidden from then on) */
  attachSanta(body: THREE.Group, anim: Animator) {
    const rig = body.userData.rig as SantaRig;
    const box = new THREE.Group(); box.add(body); box.rotation.y = Math.PI;   // the model faces +z, the camera -z
    box.updateMatrixWorld(true);
    const head = rig.bones.head.getWorldPosition(new THREE.Vector3());
    // a little bigger than life and sat lower than the eye: the arms reach further into view, the shoulders stay out of it
    box.scale.setScalar(1.12); head.multiplyScalar(1.12);
    box.position.set(-head.x, -head.y - 0.19, -head.z - 0.1);
    const held = makeHeldSnowball(0.06); attachToHand(body, held, 'R');
    rig.setShells(6);
    for (const m of [rig.base, rig.shells]) { m.castShadow = false; m.frustumCulled = false; }
    this.root.add(box);
    this.santa = { box, body, rig, anim, held };
    this.L.g.visible = this.R.g.visible = false;
  }
  /** rest bases of the arm bones: bone axis, palm normal (palm down, turned 0.6 rad forward), as in the animator */
  private bind = (['L', 'R'] as const).map((sd) => ({ sd } as { sd: 'L' | 'R'; u?: THREE.Matrix4; f?: THREE.Matrix4; h?: THREE.Matrix4 }));
  private bindOf(side: 'L' | 'R') {
    const b = this.bind[side === 'L' ? 0 : 1];
    if (!b.h) {
      const B = this.santa!.rig.bones, s = side === 'L' ? 1 : -1, N0 = new THREE.Vector3(0, -Math.cos(0.6), Math.sin(0.6));
      b.u = basis(B['foreArm' + side].position.clone().normalize(), N0).transpose();
      b.f = basis(B['hand' + side].position.clone().normalize(), N0).transpose();
      b.h = basis(new THREE.Vector3(s, 0, 0), N0).transpose();
    }
    return b as Required<typeof b>;
  }
  /** point one arm at a wrist position, the fingers along H and the palm facing N (all in camera space). The forearm
   *  turns with the hand and the upper arm takes half of that turn, so the wrist and the sleeve never look wrung. */
  private ikArm(side: 'L' | 'R', wrist: THREE.Vector3, H: THREE.Vector3, N: THREE.Vector3) {
    const { rig } = this.santa!, B = rig.bones, bd = this.bindOf(side);
    const sp = B.spine, up = B['upperArm' + side], fo = B['foreArm' + side], ha = B['hand' + side];
    // camera space -> spine space
    const qc = sp.getWorldQuaternion(_q1).invert().multiply(this.root.getWorldQuaternion(_q2));
    const h = _h.copy(H).applyQuaternion(qc).normalize(), n = _n.copy(N).applyQuaternion(qc).normalize();
    const T = sp.worldToLocal(this.root.localToWorld(wrist.clone()));
    const S0 = up.position, a = fo.position.length(), b = ha.position.length();
    const dv = T.clone().sub(S0); let d = dv.length(); const dir = dv.normalize();
    d = Math.min(a + b - 1e-3, Math.max(Math.abs(a - b) + 1e-3, d));
    const al = Math.acos(Math.min(1, Math.max(-1, (a * a + d * d - b * b) / (2 * a * d))));
    const sg = side === 'L' ? 1 : -1;
    // the elbow hangs down and out
    const pole = new THREE.Vector3(sg * 0.7, -1, -0.2);
    const perp = pole.sub(dir.clone().multiplyScalar(pole.dot(dir))).normalize();
    const u = dir.clone().multiplyScalar(Math.cos(al)).add(perp.multiplyScalar(Math.sin(al))).normalize();
    const E = S0.clone().add(u.clone().multiplyScalar(a));
    const f = T.clone().sub(E).normalize();
    // the hand: fingers h, palm n; the forearm: along f with the palm's turn; the upper arm: along u, half the turn
    const qH = _qh.setFromRotationMatrix(_m.multiplyMatrices(basis(h, n), bd.h));
    const qF = _qf.setFromRotationMatrix(_m.multiplyMatrices(basis(f, n), bd.f));
    const qT = _qt.setFromRotationMatrix(_m.multiplyMatrices(basis(u, n), bd.u));
    const qU = _qu.setFromUnitVectors(fo.position.clone().normalize(), u).slerp(qT, 0.5);
    up.quaternion.copy(qU);
    fo.quaternion.copy(qU).invert().multiply(qF);
    ha.quaternion.copy(qF).invert().multiply(qH);
  }

  /** start the throw animation (the ball leaves at the forward swing) */
  toss() { this.throwT = 0; }

  update(dt: number, t: number, o: { speed: number; crouch: number; yaw: number; hasBall: boolean; using: number; aiming: boolean }) {
    // bob with the stride; sway against turning
    this.bob += dt * (o.speed > 0.1 ? 4 + o.speed * 2.6 : 0);
    const amp = Math.min(1, o.speed / 2.3) * (1 - o.crouch * 0.5);
    let dy = o.yaw - this.lastYaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); this.lastYaw = o.yaw;
    this.sway.x += (Math.max(-0.05, Math.min(0.05, dy * 1.5)) - this.sway.x) * Math.min(1, dt * 8);
    const bx = Math.sin(this.bob) * 0.012 * amp + this.sway.x, by = -Math.abs(Math.cos(this.bob)) * 0.014 * amp + Math.sin(t * 1.6) * 0.002;
    // laptop up / down
    this.lapK += (this.lapWant - this.lapK) * Math.min(1, dt * 5);
    const lk = this.lapK;
    this.laptop.visible = lk > 0.02;
    this.laptop.position.set(bx * 0.5, -0.36 + lk * 0.17 + by * 0.5, -0.42 + lk * 0.03);
    this.laptop.rotation.set(0.55 - lk * 0.05, 0, 0);
    const open = THREE.MathUtils.smoothstep(lk, 0.35, 1);
    this.hinge.rotation.x = -(0.05 + open * 1.72);    // lid swings open, tilted back past upright
    this.screenMat.color.setScalar(open);
    this.screenLight.intensity = open * 0.35;
    // use: both hands reach forward and down
    this.useK += ((o.using > 0 ? 1 : 0) - this.useK) * Math.min(1, dt * 6);
    // throw: wind back, then whip forward
    let tw = 0;
    if (this.throwT >= 0) { this.throwT += dt; const k = this.throwT; tw = k < 0.08 ? -k / 0.08 : k < 0.18 ? -1 + (k - 0.08) / 0.1 * 2.2 : Math.max(0, 1.2 - (k - 0.18) * 3); if (k > 0.6) this.throwT = -1; }
    this.wind += ((o.aiming ? 1 : 0) - this.wind) * Math.min(1, dt * 10);
    // arms: the right hand stays in view low at the right, palm turned in; it comes up to aim, and the left joins it
    // to put things down and to hold the laptop's edges
    const away = lk;
    const L = this.L.g, R = this.R.g;
    const k = this.tune, w = this.wind, u = this.useK * (1 - lk);
    const thr = this.throwT >= 0 ? Math.min(1, Math.abs(tw)) : 0;
    const sw = Math.sin(this.bob + 1) * 0.006 * amp;
    // idle -> laptop -> use, then the right hand's aim and throw on top
    const lx = k.x - away * 0.05 - u * 0.06, ly = k.y + by - away * 0.0 - u * 0.05, lz = k.z - away * 0.06 - u * 0.08;
    // the left hand only comes up to hold the laptop or to put something down; otherwise it hangs out of view
    const busyL = o.using > 0 || lk > 0.05;
    this.upL += ((busyL ? 1 : 0) - this.upL) * Math.min(1, dt * (busyL ? 10 : 5));
    const lowL = 1 - this.upL;
    L.position.set(-lx + bx - lowL * 0.05, ly + sw - lowL * 0.3, lz + lowL * 0.3);
    R.position.set(lx + bx + (k.ax - lx) * w, ly - sw + (k.ay - ly) * w + tw * 0.05, lz + (k.az - lz) * w - tw * 0.2);
    // typing: fingers tap while the laptop is open
    if (this.typing && open > 0.9) { L.position.y += Math.max(0, Math.sin(t * 22)) * 0.006; R.position.y += Math.max(0, Math.sin(t * 19 + 1)) * 0.006; }
    const idleW = Math.max(0, 1 - lk - u);
    const hb = o.hasBall && lk < 0.3 ? 1 : 0;
    this.ballK += (hb - this.ballK) * Math.min(1, dt * 8);
    const poseL = poseMix([['idle', idleW], ['lap', lk], ['use', u]], true);
    const rest = Math.max(0, idleW * (1 - w) * (1 - thr));
    const poseR = poseMix([['idle', rest * (1 - this.ballK)], ['ball', rest * this.ballK], ['lap', lk * (1 - w)], ['use', u * (1 - w) * (1 - thr)], ['aim', w * (1 - thr)], ['throw', thr]], false);
    if (this.santa) {
      const { anim, rig, held, box } = this.santa;
      L.visible = R.visible = false; this.ball.visible = false;
      anim.setSpeed(Math.min(1.6, o.speed / 2.3)); anim.update(dt);
      // no head (we are inside it) and no legs (the floor would cut them when crouching)
      for (const n of ['head', 'thighL', 'thighR']) rig.bones[n].scale.setScalar(1e-4);
      box.updateMatrixWorld(true);
      this.ikArm('L', L.position, poseL.H, poseL.N); this.ikArm('R', R.position, poseR.H, poseR.N);
      box.updateMatrixWorld(true);
      held.visible = o.hasBall && lk < 0.3 && !(this.throwT > 0.12);
    } else {
      L.visible = R.visible = true;
      this.ball.visible = o.hasBall && lk < 0.3 && !(this.throwT > 0.12);
    }
  }
}
