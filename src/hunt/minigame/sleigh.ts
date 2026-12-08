// Fix the sleigh: three bolts hold the near runner's brackets, and they have worked loose. Grab a bolt and drag round
// it, clockwise, to screw it in; a ring round the bolt shows how far it has turned and the snug band. Let go in the
// band and the bolt is tight (a step). Keep cranking past it and the thread strips: the bolt springs out, pings off
// the runner and clatters in the snow (a slip), then sits back loose. A 3D close-up on the Closeup stage, with a 2D
// ring drawn over it. No words. The first time, a felt mitten circles the first bolt.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { sleighBody } from '../../town/sleigh.ts';
import { boltState } from './judge.ts';
import { Closeup } from './closeup.ts';
import { MAKERS, type MgCtx, type Minigame } from './host.ts';
import { firstTime, mitten } from './paper.ts';

const TAU = Math.PI * 2, OUT = 0.06; // a loose bolt stands this far proud of the washer
interface Bolt { root: THREE.Group; head: THREE.Group; target: number; turned: number; state: 'loose' | 'tight' | 'fly'; t: number; click: number; vel: THREE.Vector3; pos: THREE.Vector3 }

/** a hex bolt head with a rounded bevel and a slot; flat sides stay crisp, the bevel shades smooth */
function hexHead() {
  const s = new THREE.Shape(), r = 0.07;
  for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + Math.PI / 6; if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r); else s.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.035, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 4, curveSegments: 1 });
  g.rotateY(Math.PI / 2); // extrude along +x, towards the camera
  return toCreasedNormals(g, Math.PI / 5);
}

class SleighFix implements Minigame {
  readonly kind = 'sleigh' as const;
  private readonly ctx: MgCtx;
  private stage!: Closeup;
  private root: HTMLElement | null = null; private cv!: HTMLCanvasElement; private g!: CanvasRenderingContext2D;
  private w = 0; private h = 0; private dpr = 1; private t = 0;
  private bolts: Bolt[] = [];
  private active: Bolt | null = null; private lastAng = 0;
  private hint = firstTime('sleigh');
  private aimed = 0;
  private readonly C = new THREE.Vector3(0.5, 0.2, -0.05); private readonly V = new THREE.Vector3(); private readonly S = new THREE.Vector2();

  constructor(ctx: MgCtx) { this.ctx = ctx; }

  mount(el: HTMLElement) {
    this.root = el.closest('#mg'); this.root?.classList.add('three');
    this.stage = new Closeup(this.ctx.renderer); this.stage.fit(el.parentElement ?? el);
    const sc = this.stage.scene;
    const sleigh = sleighBody(true); sc.add(sleigh);
    const snow = new THREE.Mesh(new THREE.CircleGeometry(5, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xc9d3e0, roughness: 0.95 }));
    snow.position.y = -0.06; snow.receiveShadow = true; sc.add(snow);
    sleigh.traverse((o) => { o.receiveShadow = true; });
    // brackets and bolts on the three posts of the near runner
    const iron = new THREE.MeshStandardMaterial({ color: 0x4b5360, metalness: 0.75, roughness: 0.42 });
    const steel = new THREE.MeshStandardMaterial({ color: 0xc3c9d1, metalness: 0.92, roughness: 0.26 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x23272d, metalness: 0.6, roughness: 0.5 });
    const plate = new RoundedBoxGeometry(0.035, 0.27, 0.27, 3, 0.014), washer = new THREE.CylinderGeometry(0.095, 0.095, 0.014, 48).rotateZ(Math.PI / 2);
    const head = hexHead(), slot = new RoundedBoxGeometry(0.01, 0.1, 0.018, 2, 0.004), shaft = new THREE.CylinderGeometry(0.03, 0.03, 0.16, 24).rotateZ(Math.PI / 2).translate(-0.08, 0, 0);
    for (const z of [-0.8, 0.0, 0.7]) {
      const p = new THREE.Mesh(plate, iron); p.position.set(0.535, 0.08, z); p.castShadow = p.receiveShadow = true; sc.add(p);
      const root = new THREE.Group(); root.position.set(0.553, 0.08, z); sc.add(root);
      const w = new THREE.Mesh(washer, steel); w.position.x = 0.007; w.castShadow = true; root.add(w);
      const hd = new THREE.Group(); root.add(hd);
      const hm = new THREE.Mesh(head, steel); hm.castShadow = true; hd.add(hm);
      const sl = new THREE.Mesh(slot, dark); sl.position.x = 0.055; hd.add(sl);
      hd.add(new THREE.Mesh(shaft, steel));
      const target = 0.9 * Math.PI + Math.random() * 0.8 * Math.PI;
      this.bolts.push({ root, head: hd, target, turned: 0, state: 'loose', t: Math.random() * 3, click: 0, vel: new THREE.Vector3(), pos: new THREE.Vector3() });
    }
    this.cv = document.createElement('canvas'); this.cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none';
    el.append(this.cv); this.g = this.cv.getContext('2d')!;
    this.cv.addEventListener('pointerdown', this.onDown); this.cv.addEventListener('pointermove', this.onMove);
    this.cv.addEventListener('pointerup', this.onUp); this.cv.addEventListener('pointercancel', this.onUp);
    this.resize();
  }

  resume(done: number) { for (let i = 0; i < done && i < this.bolts.length; i++) { const b = this.bolts[i]; b.state = 'tight'; b.turned = b.target; } }

  resize() {
    this.dpr = Math.min(devicePixelRatio, 2); this.w = this.cv.clientWidth; this.h = this.cv.clientHeight;
    this.cv.width = Math.round(this.w * this.dpr); this.cv.height = Math.round(this.h * this.dpr);
  }

  /** frame the three bolts whatever the window's shape: side-on in a wide window, looking down the runner in a tall
   *  one (so the bolts stack up the screen), then as close as keeps every bolt and its ring inside the frame */
  private aim() {
    const a0 = this.stage.aspect; if (Math.abs(a0 - this.aimed) < 1e-4) return; this.aimed = a0; // only when the window changes shape
    const cam = this.stage.cam, a = a0, k = THREE.MathUtils.clamp((1.15 - a) / 0.6, 0, 1);
    const dir = this.V.set(1 - 0.55 * k, 0.17 + 0.75 * k, 0.2 + 0.8 * k).normalize().clone();
    const look = this.C.set(0.55, 0.2 - 0.14 * k, -0.05);
    const pts = this.bolts.flatMap((b) => [-1, 1].flatMap((s) => [new THREE.Vector3(0.6, 0.08 + s * 0.28, b.root.position.z), new THREE.Vector3(0.6, 0.08, b.root.position.z + s * 0.28)]));
    if (k < 0.5) pts.push(new THREE.Vector3(0.3, 1.1, -0.9)); // wide: the top of the sack too, so it reads as a sleigh
    cam.aspect = a; cam.updateProjectionMatrix();
    const fits = (d: number) => {
      cam.position.copy(dir).multiplyScalar(d).add(look); cam.lookAt(look); cam.updateMatrixWorld();
      return pts.every((p) => { const v = p.clone().project(cam); return Math.abs(v.x) < 0.86 && Math.abs(v.y) < 0.8 && v.z < 1; });
    };
    let lo = 0.6, hi = 16;
    for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; if (fits(m)) hi = m; else lo = m; }
    fits(hi);
  }

  private centre(b: Bolt) { return this.stage.toScreen(b.root.getWorldPosition(this.V), this.S).clone(); }
  private ring(b: Bolt) {
    const c = this.centre(b), e = this.stage.toScreen(b.root.localToWorld(this.V.set(0, 0.095, 0)), this.S);
    return Math.max(38, Math.min(84, Math.hypot(e.x - c.x, e.y - c.y) * 1.9));
  }

  private onDown = (e: PointerEvent) => {
    if (this.hint.show) { this.hint.show = false; this.hint.seen(); }
    const x = e.offsetX, y = e.offsetY;
    let best: Bolt | null = null, bd = Infinity;
    for (const b of this.bolts) {
      if (b.state !== 'loose') continue;
      const c = this.centre(b), d = Math.hypot(c.x - x, c.y - y);
      if (d < this.ring(b) + 26 && d < bd) { best = b; bd = d; }
    }
    if (!best) return;
    try { this.cv.setPointerCapture(e.pointerId); } catch { /* a pointer that is already gone */ }
    const c = this.centre(best); this.active = best; this.lastAng = Math.atan2(y - c.y, x - c.x);
  };
  private onMove = (e: PointerEvent) => {
    const b = this.active; if (!b) return;
    const c = this.centre(b), dx = e.offsetX - c.x, dy = e.offsetY - c.y;
    if (Math.hypot(dx, dy) < 12) return; // right over the middle the angle jumps about: wait for the finger to come round
    const ang = Math.atan2(dy, dx); let d = ang - this.lastAng; this.lastAng = ang;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    b.turned = Math.max(0, b.turned + d);
    b.click += Math.max(0, d);
    while (b.click > 0.42) { b.click -= 0.42; this.ctx.cue?.('tick-sleigh'); }
    if (boltState(b.turned, b.target) === 'slip') this.strip(b);
  };
  private onUp = () => {
    const b = this.active; this.active = null; if (!b || b.state !== 'loose') return;
    if (boltState(b.turned, b.target) === 'ok') { b.state = 'tight'; b.t = 0; b.turned = b.target; this.ctx.step(true); }
  };

  /** turned too far: the thread goes, the bolt jumps out and lands in the snow */
  private strip(b: Bolt) {
    this.active = null; b.state = 'fly'; b.t = 0; b.click = 0;
    b.pos.set(OUT * 0.2, 0, 0); b.vel.set(1.3 + Math.random() * 0.4, 1.4 + Math.random() * 0.5, (Math.random() - 0.5) * 0.8);
    this.ctx.step(false);
  }

  update(dt: number) {
    this.t += dt;
    for (const b of this.bolts) {
      b.t += dt;
      const hd = b.head;
      if (b.state === 'fly') {
        b.vel.y -= 7 * dt; b.pos.addScaledVector(b.vel, dt);
        const floor = -0.06 - b.root.position.y + 0.07;
        if (b.pos.y < floor) { b.pos.y = floor; b.vel.y *= -0.35; b.vel.x *= 0.55; b.vel.z *= 0.55; }
        hd.position.copy(b.pos); hd.rotation.set(-b.t * 14, b.t * 6, b.t * 9);
        if (b.t > 1.15) { b.state = 'loose'; b.turned = 0; b.t = 0; hd.rotation.set(0, 0, 0); }
        continue;
      }
      const k = Math.min(1, b.turned / b.target);
      hd.position.set(OUT * (1 - k), 0, 0);
      hd.rotation.set(-b.turned, 0, 0);
      if (b.state === 'loose' && b !== this.active && b.turned === 0) { hd.rotation.y = Math.sin(b.t * 5) * 0.06; hd.rotation.z = Math.sin(b.t * 3.7) * 0.05; } // a loose bolt wobbles
      if (b.state === 'tight') { const p = Math.max(0, 1 - b.t * 4); hd.scale.setScalar(1 + p * 0.12); } else hd.scale.setScalar(1);
    }
    this.aim(); this.stage.render(); this.draw();
  }

  private draw() {
    const g = this.g, U = this.dpr;
    g.setTransform(U, 0, 0, U, 0, 0); g.clearRect(0, 0, this.w, this.h);
    g.lineCap = 'round';
    for (const b of this.bolts) {
      if (b.state === 'fly') continue;
      const c = this.centre(b), R = this.ring(b), top = -Math.PI / 2;
      if (b.state === 'tight') { // a snug bolt: a short gold flash, then a small green ring
        const f = Math.max(0, 1 - b.t * 2.5);
        g.strokeStyle = `rgba(120,200,120,${0.55 + f * 0.4})`; g.lineWidth = 4; g.beginPath(); g.arc(c.x, c.y, R * (0.55 + f * 0.3), 0, TAU); g.stroke();
        if (f > 0) { g.strokeStyle = `rgba(255,220,140,${f})`; g.lineWidth = 3; g.beginPath(); g.arc(c.x, c.y, R * (1 + (1 - f) * 0.5), 0, TAU); g.stroke(); }
        continue;
      }
      const live = b === this.active || b.turned > 0;
      // the track, the snug band, and where it starts to strip
      g.lineWidth = live ? 10 : 6; g.strokeStyle = live ? 'rgba(20,26,34,.55)' : 'rgba(255,244,230,.22)';
      g.beginPath(); g.arc(c.x, c.y, R, 0, TAU); g.stroke();
      if (!live) { // an arrow nudging clockwise
        const a = this.t * 1.6 % TAU; g.strokeStyle = 'rgba(255,244,230,.7)'; g.lineWidth = 4;
        g.beginPath(); g.arc(c.x, c.y, R, top + a, top + a + 0.9); g.stroke();
        const ex = c.x + Math.cos(top + a + 0.9) * R, ey = c.y + Math.sin(top + a + 0.9) * R, ta = top + a + 0.9 + Math.PI / 2;
        g.fillStyle = 'rgba(255,244,230,.8)'; g.beginPath(); g.moveTo(ex + Math.cos(ta) * 9, ey + Math.sin(ta) * 9); g.lineTo(ex + Math.cos(ta + 2.4) * 7, ey + Math.sin(ta + 2.4) * 7); g.lineTo(ex + Math.cos(ta - 2.4) * 7, ey + Math.sin(ta - 2.4) * 7); g.fill();
        continue;
      }
      g.lineWidth = 10;
      g.strokeStyle = 'rgba(214,72,60,.75)'; g.beginPath(); g.arc(c.x, c.y, R, top + b.target + 0.4, top + Math.min(TAU - 0.02, b.target + 1.1)); g.stroke();
      g.strokeStyle = 'rgba(110,200,110,.95)'; g.beginPath(); g.arc(c.x, c.y, R, top + b.target - 0.18, top + b.target + 0.18); g.stroke();
      const st = boltState(b.turned, b.target);
      g.lineWidth = 5; g.strokeStyle = st === 'ok' ? '#e9ffd8' : '#fff4e6';
      if (b.turned > 0.02) { g.beginPath(); g.arc(c.x, c.y, R, top, top + b.turned); g.stroke(); }
      const kx = c.x + Math.cos(top + b.turned) * R, ky = c.y + Math.sin(top + b.turned) * R;
      g.fillStyle = st === 'ok' ? '#7fd47f' : '#fff4e6'; g.strokeStyle = 'rgba(40,30,20,.6)'; g.lineWidth = 2;
      g.beginPath(); g.arc(kx, ky, 8, 0, TAU); g.fill(); g.stroke();
    }
    if (this.hint.show) {
      const b = this.bolts.find((q) => q.state === 'loose'); if (!b) return;
      const c = this.centre(b), R = this.ring(b), a = -Math.PI / 2 + (this.t * 2.4) % TAU;
      mitten(g, c.x + Math.cos(a) * R, c.y + Math.sin(a) * R + 18, true);
    }
  }

  dispose() {
    this.cv.removeEventListener('pointerdown', this.onDown); this.cv.removeEventListener('pointermove', this.onMove);
    this.cv.removeEventListener('pointerup', this.onUp); this.cv.removeEventListener('pointercancel', this.onUp);
    this.stage.dispose(); this.root?.classList.remove('three'); this.root = null; this.active = null; this.bolts = [];
  }
}

MAKERS.sleigh = (ctx) => new SleighFix(ctx);
