// Biscuit the dog and Mina in her bed. Both are small rigs of rounded shapes (no skinning), posed every frame
// from the simulation: the dog's walk cycle, sniffing, head turned at what it heard, the bark; the girl breathing,
// stirring, sitting up and looking round. Above each, a thin awareness mark that fills as they grow suspicious.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { StealthSim } from './sim.ts';
import { S } from './sim.ts';

const plush = (c: number, rough = 0.95) => new THREE.MeshStandardMaterial({ color: c, roughness: rough });
const sph = (r: number, m: THREE.Material, sx = 1, sy = 1, sz = 1) => { const o = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), m); o.scale.set(sx, sy, sz); o.castShadow = true; return o; };
const rbx = (w: number, h: number, d: number, r: number, m: THREE.Material) => { const o = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, r), m); o.castShadow = true; return o; };
const cap = (r: number, l: number, m: THREE.Material) => { const o = new THREE.Mesh(new THREE.CapsuleGeometry(r, l, 4, 10), m); o.castShadow = true; return o; };

/** a soft dark oval on the floor: the house's light is baked, so moving things carry their own contact shadow */
let blobTex: THREE.Texture | null = null;
export function blob(w: number, d: number, k = 0.55) {
  if (!blobTex) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d')!, gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.45, 'rgba(0,0,0,0.7)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    blobTex = new THREE.CanvasTexture(c);
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, opacity: k, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  m.rotation.x = -Math.PI / 2; m.position.y = 0.006; m.renderOrder = 1;
  return m;
}

/** awareness mark: the state's badge (public/ui/awareness-*.webp) with a thin bar under it that fills as suspicion grows */
type MarkState = 'calm' | 'asleep' | 'hearing' | 'sniffing' | 'suspicious' | 'searching' | 'alerted';
const MARK_IMG: Partial<Record<MarkState, HTMLImageElement>> = {};
function markImg(st: MarkState, onload: () => void) {
  if (st === 'calm') return null;
  let i = MARK_IMG[st];
  if (!i) { i = MARK_IMG[st] = new Image(); i.src = `${import.meta.env.BASE_URL}ui/awareness-${st}.webp`; }
  if (!i.complete) i.addEventListener('load', onload, { once: true });
  return i.complete && i.naturalWidth ? i : null;
}
function makeMark() {
  const c = document.createElement('canvas'); c.width = 96; c.height = 128;
  const g = c.getContext('2d')!;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false }));
  sp.scale.set(0.2, 0.267, 1); sp.renderOrder = 20;
  let last = -1, lastState = '';
  const draw = (k: number, st: MarkState) => {
    g.clearRect(0, 0, 96, 128);
    const im = markImg(st, () => { last = -1; });
    if (im) g.drawImage(im, 8, 0, 80, 80 * im.naturalHeight / im.naturalWidth);
    if (st !== 'asleep' && k > 0.01) {
      g.fillStyle = 'rgba(10,12,18,0.75)'; g.fillRect(14, 108, 68, 10);
      g.fillStyle = st === 'alerted' ? '#ff4a3d' : k > 0.55 ? '#ffb020' : '#e6edf3'; g.fillRect(16, 110, 64 * Math.min(1, k), 6);
    }
    tex.needsUpdate = true;
  };
  return {
    obj: sp,
    set(k: number, state: MarkState) {
      sp.visible = state !== 'calm';
      const q = Math.round(k * 24) / 24;
      if (q === last && state === lastState) return;
      last = q; lastState = state;
      draw(k, state);
    },
  };
}

export class DogView {
  root = new THREE.Group();
  private body = new THREE.Group(); private head = new THREE.Group(); private jaw: THREE.Object3D;
  private legs: THREE.Object3D[] = []; private tail: THREE.Object3D; private ears: THREE.Object3D[] = [];
  private phase = 0; private yaw = 0; private headYaw = 0; private barkT = 0;
  mark = makeMark();
  constructor(scene: THREE.Scene) {
    const fur = plush(0xc98a4a), light = plush(0xe8c08a), dark = plush(0x3a2418, 0.6), nose = plush(0x1a1412, 0.35);
    const collar = plush(0xb02a2a, 0.6), tagM = new THREE.MeshStandardMaterial({ color: 0xd8b040, metalness: 0.8, roughness: 0.3 });
    this.root.add(this.body);
    this.body.position.y = 0.36;
    const torso = sph(0.17, fur, 1, 0.95, 1.9); torso.position.z = 0; this.body.add(torso);
    const chest = sph(0.14, light, 1, 1, 1.1); chest.position.set(0, -0.02, 0.2); this.body.add(chest);
    // legs (pivot at the hip / shoulder)
    for (const [x, z] of [[-0.09, 0.2], [0.09, 0.2], [-0.09, -0.22], [0.09, -0.22]]) {
      const pivot = new THREE.Group(); pivot.position.set(x, -0.02, z);
      const leg = cap(0.045, 0.2, fur); leg.position.y = -0.15; pivot.add(leg);
      const paw = sph(0.05, light, 1, 0.7, 1.3); paw.position.set(0, -0.3, 0.02); pivot.add(paw);
      this.body.add(pivot); this.legs.push(pivot);
    }
    // tail
    const tp = new THREE.Group(); tp.position.set(0, 0.06, -0.3);
    const tl = cap(0.035, 0.22, fur); tl.position.y = 0.12; tl.rotation.x = 0; tp.add(tl); tp.rotation.x = -0.8;
    this.body.add(tp); this.tail = tp;
    // head
    this.head.position.set(0, 0.14, 0.32); this.body.add(this.head);
    const skull = sph(0.12, fur, 1, 0.95, 1.05); this.head.add(skull);
    const muzzle = rbx(0.11, 0.08, 0.14, 0.035, light); muzzle.position.set(0, -0.035, 0.11); this.head.add(muzzle);
    const n = sph(0.026, nose, 1.2, 0.9, 1); n.position.set(0, -0.01, 0.185); this.head.add(n);
    const jaw = rbx(0.09, 0.03, 0.11, 0.012, light); jaw.position.set(0, -0.085, 0.1); this.head.add(jaw); this.jaw = jaw;
    for (const s of [-1, 1]) {
      const eye = sph(0.018, dark); eye.position.set(s * 0.05, 0.03, 0.095); this.head.add(eye);
      const ep = new THREE.Group(); ep.position.set(s * 0.09, 0.07, -0.01);
      const ear = rbx(0.05, 0.14, 0.09, 0.02, plush(0x9a6232)); ear.position.y = -0.06; ep.add(ear); ep.rotation.z = s * 0.35;
      this.head.add(ep); this.ears.push(ep);
    }
    const col = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.018, 8, 20), collar); col.position.set(0, 0.06, 0.24); col.rotation.x = 1.2; this.body.add(col);
    const tg = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.005, 12), tagM); tg.position.set(0, -0.02, 0.32); tg.rotation.x = Math.PI / 2 - 0.3; this.body.add(tg);
    this.mark.obj.position.y = 0.95; this.root.add(this.mark.obj);
    this.root.add(blob(0.5, 0.95, 0.6));
    scene.add(this.root);
  }
  update(sim: StealthSim, dt: number, t: number) {
    const d = sim.dog;
    this.root.position.set(d.x, d.y, d.z);
    let a = d.yaw - this.yaw; a = Math.atan2(Math.sin(a), Math.cos(a)); this.yaw += a * Math.min(1, dt * 10);
    this.root.rotation.y = this.yaw;
    const sp = d.speed;
    this.phase += dt * (sp > 0.05 ? 3.2 + sp * 3.2 : 0);
    const sw = sp > 0.05 ? Math.min(0.75, 0.25 + sp * 0.22) : 0;
    this.legs.forEach((l, i) => { const ph = this.phase + (i === 0 || i === 3 ? 0 : Math.PI); l.rotation.x += (Math.sin(ph) * sw - l.rotation.x) * Math.min(1, dt * 14); });
    this.body.position.y = 0.36 + (sp > 0.05 ? Math.abs(Math.sin(this.phase)) * 0.02 : Math.sin(t * 2) * 0.004);
    // head: down to the floor when sniffing, up and alert when listening
    const sniff = d.state === 'sniff', listen = d.state === 'listen' || d.state === 'suspicious';
    const pitch = sniff ? 0.75 + Math.sin(t * 9) * 0.08 : listen ? -0.2 : 0.1;
    this.head.rotation.x += (pitch - this.head.rotation.x) * Math.min(1, dt * 6);
    const hy = sniff ? Math.sin(t * 1.9) * 0.5 : 0;
    this.headYaw += (hy - this.headYaw) * Math.min(1, dt * 5); this.head.rotation.y = this.headYaw;
    for (const [i, e] of this.ears.entries()) e.rotation.x = listen ? -0.5 : 0.05 * Math.sin(t * 3 + i);
    // tail: wags when patrolling, stiff and up when suspicious
    const wag = d.state === 'patrol' ? Math.sin(t * 9) * 0.5 : d.state === 'bark' ? Math.sin(t * 20) * 0.2 : 0;
    this.tail.rotation.z = wag; this.tail.rotation.x = listen || d.state === 'bark' ? -1.3 : -0.8;
    // bark: the jaw snaps
    if (d.state === 'bark') { this.barkT += dt; this.jaw.rotation.x = Math.max(0, Math.sin(this.barkT * 14)) * 0.5; }
    else this.jaw.rotation.x = 0;
    const st: MarkState = d.state === 'bark' ? 'alerted' : d.state === 'sniff' ? 'sniffing' : d.state === 'listen' ? 'hearing'
      : d.state === 'investigate' || d.state === 'suspicious' ? (d.sus > 0.55 ? 'searching' : 'suspicious') : d.sus > 0.02 ? 'suspicious' : 'calm';
    this.mark.set(d.state === 'bark' ? 1 : d.sus, st);
  }
}

export class KidView {
  root = new THREE.Group();
  private torso = new THREE.Group(); private head = new THREE.Group(); private blanket: THREE.Mesh;
  private up = 0; private look = 0;
  mark = makeMark();
  constructor(scene: THREE.Scene, sim: StealthSim) {
    const kp = sim.lv.kid;
    const skin = plush(0xf0c0a0, 0.8), hair = plush(0x5a3420, 0.9), pj = plush(0xa8c8e8), eye = plush(0x1a1414, 0.4);
    this.root.position.set(kp.x, kp.y - 0.05, kp.z); this.root.rotation.y = kp.yaw;
    // the torso pivots at the hips (z = +0.35 from the head end): lying back = rotation.x -1.45
    this.torso.position.set(0, 0, 0.5); this.root.add(this.torso);
    const body = cap(0.13, 0.32, pj); body.position.y = 0.24; this.torso.add(body);
    this.head.position.y = 0.55; this.torso.add(this.head);
    const h = sph(0.12, skin); this.head.add(h);
    const hr = sph(0.128, hair, 1, 0.9, 1); hr.position.set(0, 0.03, -0.025); this.head.add(hr);
    for (const s of [-1, 1]) {
      const p = sph(0.055, hair, 0.8, 1, 0.8); p.position.set(s * 0.13, 0.0, -0.03); this.head.add(p);   // pigtails
      const e = sph(0.013, eye); e.position.set(s * 0.04, 0.0, 0.11); e.name = 'eye'; this.head.add(e);
    }
    // blanket over the legs (the bed's quilt covers the rest)
    this.blanket = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.16, 1.0, 3, 0.07), plush(0xc85a6e));
    this.blanket.position.set(0, 0.0, 0.95); this.blanket.castShadow = true; this.root.add(this.blanket);
    this.mark.obj.position.set(0, 0.95, 0.4); this.root.add(this.mark.obj);
    // where she presses into the mattress and pillow
    const sh = blob(0.55, 1.3, 0.35); sh.position.set(0, -0.06, 0.2); this.root.add(sh);
    scene.add(this.root);
  }
  update(sim: StealthSim, dt: number, t: number) {
    const k = sim.kid;
    const want = k.state === 'awake' ? 1 : k.state === 'stir' ? 0.12 : 0;
    this.up += (want - this.up) * Math.min(1, dt * (want > this.up ? 3.5 : 1.5));
    // lying: torso back on the pillow (towards the headboard, -z); awake: sitting up
    this.torso.rotation.x = -1.48 * (1 - this.up) + Math.sin(t * 1.3) * 0.015 * (1 - this.up);
    this.torso.position.y = 0.02 + this.up * 0.05;
    let a = (k.state === 'awake' ? k.look - sim.lv.kid.yaw : Math.sin(t * 0.21) * 0.2) - this.look; a = Math.atan2(Math.sin(a), Math.cos(a));
    this.look += a * Math.min(1, dt * 4);
    this.head.rotation.y = this.look; this.head.rotation.x = k.state === 'awake' ? 0.1 : -0.1;
    // eyes shut while asleep
    for (const e of this.head.children) if (e.name === 'eye') e.scale.y = k.state === 'awake' ? 1 : 0.15;
    const st: MarkState = sim.phase === 'caught' && sim.caughtBy === 'kid' ? 'alerted' : k.state === 'awake' ? (k.sus > 0.02 ? 'searching' : 'suspicious')
      : k.state === 'stir' || k.wake > 0.1 ? 'asleep' : 'calm';
    this.mark.set(st === 'alerted' ? 1 : k.state === 'awake' ? k.sus : Math.min(0.5, k.wake * 0.5), st);
    void S;
  }
}
