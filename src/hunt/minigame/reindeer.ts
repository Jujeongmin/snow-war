// Look after a reindeer: first brush its flank three times the way the fur lies (faint arrows show the grain); brush
// against it and the reindeer snorts and stamps (a slip). Then scoop hay from the bale and pour it in the trough by
// its head. A 3D close-up on the Closeup stage with the brush, the grain and the strokes drawn over it. No words.
// The first time, a felt mitten shows a stroke along the grain.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { reindeer } from '../../town/sleigh.ts';
import { brushOk } from './judge.ts';
import { Closeup } from './closeup.ts';
import { MAKERS, type MgCtx, type Minigame } from './host.ts';
import { firstTime, mitten } from './paper.ts';

const TAU = Math.PI * 2, STROKES = 3;
const FLANK = new THREE.Vector3(0.27, 1.0, -0.02), GRAIN = new THREE.Vector3(0, -0.22, -1).normalize();
const BALE = new THREE.Vector3(0.62, 0, -0.95), TROUGH = new THREE.Vector3(0.3, 0, 1.12), CARRY_Y = 0.5;
interface Pt { x: number; y: number }

class ReindeerCare implements Minigame {
  readonly kind = 'reindeer' as const;
  private readonly ctx: MgCtx;
  private stage!: Closeup;
  private root: HTMLElement | null = null; private cv!: HTMLCanvasElement; private g!: CanvasRenderingContext2D;
  private w = 0; private h = 0; private dpr = 1; private t = 0;
  private deer!: ReturnType<typeof reindeer>;
  private pail!: THREE.Group; private pailHay!: THREE.Mesh; private troughHay!: THREE.Mesh;
  private phase: 'brush' | 'feed' | 'done' = 'brush';
  private strokes = 0;
  private stroke: Pt[] | null = null; private trails: { pts: Pt[]; t: number; ok: boolean }[] = [];
  private puffs: { x: number; y: number; vx: number; vy: number; t: number }[] = [];
  private snort = 0; private eat = -1; private pour = -1; private carry = false; private home = 0;
  private hint = firstTime('reindeer');
  private aimed = ''; private camTo = new THREE.Vector3(); private lookTo = new THREE.Vector3(); private look = new THREE.Vector3(); private camAt: THREE.Vector3 | null = null;
  private readonly V = new THREE.Vector3(); private readonly S = new THREE.Vector2(); private readonly ray = new THREE.Raycaster(); private readonly plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -CARRY_Y);

  constructor(ctx: MgCtx) { this.ctx = ctx; }

  mount(el: HTMLElement) {
    this.root = el.closest('#mg'); this.root?.classList.add('three');
    this.stage = new Closeup(this.ctx.renderer); this.stage.fit(el.parentElement ?? el);
    const sc = this.stage.scene;
    this.deer = reindeer(false, true); sc.add(this.deer.g);
    this.deer.g.traverse((o) => { o.receiveShadow = true; });
    const snow = new THREE.Mesh(new THREE.CircleGeometry(6, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xc9d3e0, roughness: 0.95 }));
    snow.receiveShadow = true; sc.add(snow);
    const straw = new THREE.MeshStandardMaterial({ color: 0xe0b85c, roughness: 1 }), twine = new THREE.MeshStandardMaterial({ color: 0x8a3a24, roughness: 0.9 });
    const wood = new THREE.MeshStandardMaterial({ color: 0x8a5a34, roughness: 0.85 }), inside = new THREE.MeshStandardMaterial({ color: 0x4a2e1a, roughness: 0.95 });
    const tin = new THREE.MeshStandardMaterial({ color: 0xb8c0c9, metalness: 0.85, roughness: 0.32, side: THREE.DoubleSide });
    // the bale, tied with two bands, a few stalks poking out
    const bale = new THREE.Group(); bale.position.copy(BALE); sc.add(bale);
    const bb = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.3, 0.55, 4, 0.06), straw); bb.position.y = 0.15; bb.castShadow = bb.receiveShadow = true; bale.add(bb);
    for (const z of [-0.14, 0.14]) { const band = new THREE.Mesh(new RoundedBoxGeometry(0.43, 0.31, 0.03, 2, 0.012), twine); band.position.set(0, 0.15, z); bale.add(band); }
    const stalk = new THREE.CylinderGeometry(0.005, 0.005, 0.14, 6);
    for (let i = 0; i < 9; i++) { const s = new THREE.Mesh(stalk, straw); s.position.set(-0.15 + (i % 3) * 0.15, 0.3, -0.2 + Math.floor(i / 3) * 0.2); s.rotation.set((i * 1.7) % 1 - 0.5, 0, ((i * 2.3) % 1) - 0.5); bale.add(s); }
    // the trough by its head: a wooden box with a dark inside, hay heaps up in it when poured
    const tr = new THREE.Group(); tr.position.copy(TROUGH); sc.add(tr);
    const tb = new THREE.Mesh(new RoundedBoxGeometry(0.34, 0.22, 0.62, 4, 0.03), wood); tb.position.y = 0.11; tb.castShadow = tb.receiveShadow = true; tr.add(tb);
    const ti = new THREE.Mesh(new RoundedBoxGeometry(0.26, 0.04, 0.54, 2, 0.015), inside); ti.position.y = 0.205; tr.add(ti);
    this.troughHay = new THREE.Mesh(new THREE.SphereGeometry(0.14, 32, 20), straw); this.troughHay.position.y = 0.2; this.troughHay.scale.set(0.9, 0.001, 1.8); tr.add(this.troughHay);
    // the tin pail, waiting on the bale
    this.pail = new THREE.Group(); sc.add(this.pail);
    const pb = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.08, 0.13, 40, 1, true), tin); pb.position.y = 0.065; pb.castShadow = true; this.pail.add(pb);
    const bot = new THREE.Mesh(new THREE.CircleGeometry(0.08, 40).rotateX(Math.PI / 2), tin); bot.position.y = 0.002; this.pail.add(bot);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.008, 12, 48).rotateX(Math.PI / 2), tin); rim.position.y = 0.13; this.pail.add(rim);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.006, 10, 40, Math.PI), tin); handle.position.y = 0.13; this.pail.add(handle);
    this.pailHay = new THREE.Mesh(new THREE.SphereGeometry(0.085, 28, 16), straw); this.pailHay.position.y = 0.12; this.pailHay.scale.set(1, 0.55, 1); this.pail.add(this.pailHay);
    this.pailHome();
    this.cv = document.createElement('canvas'); this.cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none';
    el.append(this.cv); this.g = this.cv.getContext('2d')!;
    this.cv.addEventListener('pointerdown', this.onDown); this.cv.addEventListener('pointermove', this.onMove);
    this.cv.addEventListener('pointerup', this.onUp); this.cv.addEventListener('pointercancel', this.onUp);
    this.resize();
  }

  resume(done: number) { if (done >= 1) { this.phase = 'feed'; this.strokes = STROKES; } }

  resize() {
    this.dpr = Math.min(devicePixelRatio, 2); this.w = this.cv.clientWidth; this.h = this.cv.clientHeight;
    this.cv.width = Math.round(this.w * this.dpr); this.cv.height = Math.round(this.h * this.dpr);
  }

  private pailHome() { this.pail.position.set(BALE.x, 0.3, BALE.z); this.pail.rotation.set(0, 0, 0); }

  /** brushing: close on the flank and head; feeding: the whole reindeer with the bale and trough */
  private aim(dt: number) {
    const a = this.stage.aspect, key = this.phase + a.toFixed(3);
    if (key !== this.aimed) {
      this.aimed = key;
      const feed = this.phase !== 'brush', V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
      const pts = feed ? [V(0.3, 1.95, 0), V(0.6, 0, -1.25), V(0.5, 0, 1.5), V(0.3, 0, 0), V(0.3, 1.6, 0.9)]
        : [V(0.27, 0.7, -0.55), V(0.27, 1.3, -0.55), V(0.27, 0.7, 0.55), V(0.27, 1.3, 0.55), V(0.27, 1.75, 0.75), V(0.27, 1.45, 1.08)] // the flank, and the face so it is never cut off;
      const look = feed ? V(0.3, 0.75, 0) : V(0.27, 1.05, 0.05);
      this.camTo.copy(this.stage.frame(pts, V(1, feed ? 0.45 : 0.18, feed ? 0.3 : 0.12), look, 0.9, 0.84)); this.lookTo.copy(look);
      if (!this.camAt) { this.camAt = this.camTo.clone(); this.look.copy(look); }
    }
    const k = 1 - Math.exp(-dt * 3.5), cam = this.stage.cam;
    this.camAt!.lerp(this.camTo, k); this.look.lerp(this.lookTo, k);
    cam.position.copy(this.camAt!); cam.lookAt(this.look);
  }

  private scr(p: THREE.Vector3) { return this.stage.toScreen(p, this.S).clone(); }
  /** the flank on screen: an ellipse round the barrel, and the way the fur lies there */
  private get flank() {
    const c = this.scr(FLANK), e1 = this.scr(this.V.copy(FLANK).add(new THREE.Vector3(0, 0, 0.5))), e2 = this.scr(this.V.copy(FLANK).add(new THREE.Vector3(0, 0.26, 0)));
    const gEnd = this.scr(this.V.copy(FLANK).addScaledVector(GRAIN, 0.3));
    return { x: c.x, y: c.y, rx: Math.max(60, Math.hypot(e1.x - c.x, e1.y - c.y)), ry: Math.max(40, Math.hypot(e2.x - c.x, e2.y - c.y)), grain: Math.atan2(gEnd.y - c.y, gEnd.x - c.x) };
  }

  private onDown = (e: PointerEvent) => {
    if (this.hint.show) { this.hint.show = false; this.hint.seen(); }
    const x = e.offsetX, y = e.offsetY;
    if (this.phase === 'brush') {
      const f = this.flank, dx = (x - f.x) / (f.rx * 1.25), dy = (y - f.y) / (f.ry * 1.4);
      if (dx * dx + dy * dy > 1) return;
      try { this.cv.setPointerCapture(e.pointerId); } catch { /* a pointer that is already gone */ }
      this.stroke = [{ x, y }];
    } else if (this.phase === 'feed' && this.pour < 0) {
      const p = this.scr(this.pail.getWorldPosition(this.V)), b = this.scr(this.V.set(BALE.x, 0.15, BALE.z));
      if (Math.hypot(p.x - x, p.y - y) > 64 && Math.hypot(b.x - x, b.y - y) > 80) return; // the pail, or the bale it sits on
      try { this.cv.setPointerCapture(e.pointerId); } catch { /* a pointer that is already gone */ }
      this.carry = true; this.carryTo(e);
    }
  };
  private onMove = (e: PointerEvent) => {
    if (this.stroke) { const l = this.stroke[this.stroke.length - 1]; if (Math.hypot(e.offsetX - l.x, e.offsetY - l.y) > 3) this.stroke.push({ x: e.offsetX, y: e.offsetY }); }
    if (this.carry) this.carryTo(e);
  };
  private onUp = () => {
    const s = this.stroke; this.stroke = null;
    if (s) {
      const a = s[0], b = s[s.length - 1], len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len < 46) return; // a dab, not a stroke
      const r = brushOk(Math.atan2(b.y - a.y, b.x - a.x), this.flank.grain);
      this.trails.push({ pts: s, t: 0, ok: r !== 'slip' });
      if (r === 'ok') {
        this.strokes++; this.ctx.cue?.('brush-reindeer');
        if (this.strokes >= STROKES) { this.phase = 'feed'; this.ctx.step(true); }
      } else if (r === 'slip') { this.snort = 1; this.ctx.step(false); }
      return;
    }
    if (this.carry) {
      this.carry = false;
      const p = this.pail.position, dx = p.x - TROUGH.x, dz = p.z - TROUGH.z;
      if (Math.hypot(dx * 1.6, dz) < 0.5) { this.pour = 0; this.ctx.cue?.('hay-reindeer'); } else this.home = 1;
    }
  };
  /** the pail follows the finger over the snow at carrying height */
  private carryTo(e: PointerEvent) {
    const b = this.cv.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1), this.stage.cam);
    if (!this.ray.ray.intersectPlane(this.plane, this.V)) return;
    this.pail.position.set(THREE.MathUtils.clamp(this.V.x, -0.2, 1.2), CARRY_Y, THREE.MathUtils.clamp(this.V.z, -1.4, 1.4));
  }

  update(dt: number) {
    this.t += dt;
    const { body, head, legs } = this.deer;
    // idle: breathing, a slow nod; a snort tosses the head and stamps the near forefoot; eating dips the head
    this.snort = Math.max(0, this.snort - dt * 1.4);
    const sn = Math.sin(this.snort * Math.PI) * (this.snort > 0 ? 1 : 0);
    body.position.y = Math.sin(this.t * 1.6) * 0.006 + sn * 0.02 * Math.sin(this.t * 40);
    head.rotation.set(Math.sin(this.t * 0.8) * 0.05 - sn * 0.45, 0, sn * 0.2 * Math.sin(this.t * 25));
    legs[1].up.rotation.x = -Math.max(0, Math.sin(this.snort * TAU)) * 0.7;
    if (this.snort > 0.6 && Math.random() < dt * 30) { const n = this.scr(head.localToWorld(this.V.set(0, -0.06, 0.42))); this.puffs.push({ x: n.x, y: n.y, vx: -30 - Math.random() * 40, vy: -10 - Math.random() * 25, t: 0 }); }
    if (this.eat >= 0) { this.eat += dt; head.rotation.x += Math.min(1, this.eat * 2) * 0.55 + Math.sin(this.eat * 14) * 0.04; }
    // pail: carried, going home, or pouring into the trough
    if (this.home > 0) { this.home = Math.max(0, this.home - dt * 3); this.pail.position.lerp(this.V.set(BALE.x, 0.3, BALE.z), 1 - this.home); }
    if (this.pour >= 0) {
      this.pour += dt; const p = Math.min(1, this.pour / 0.7);
      if (this.pour < 0.9) { this.pail.position.lerp(this.V.set(TROUGH.x + 0.12, 0.55, TROUGH.z - 0.1), 0.2); this.pail.rotation.x = Math.sin(p * Math.PI) * 1.9; }
      else { const q = Math.min(1, (this.pour - 0.9) * 3); this.pail.position.lerp(this.V.set(TROUGH.x + 0.34, 0, TROUGH.z - 0.32), q); this.pail.rotation.x *= 1 - q; } // set down by the trough
      this.pailHay.scale.y = 0.55 * (1 - p); this.troughHay.scale.y = 0.001 + p * 0.55;
      if (this.pour > 0.75 && this.phase === 'feed') { this.phase = 'done'; this.eat = 0; this.ctx.step(true); }
    }
    for (const tr of this.trails) tr.t += dt; this.trails = this.trails.filter((tr) => tr.t < 0.7);
    for (const p of this.puffs) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; } this.puffs = this.puffs.filter((p) => p.t < 0.8);
    this.pail.visible = this.phase !== 'brush';
    this.aim(dt); this.stage.render(); this.draw();
  }

  private draw() {
    const g = this.g, U = this.dpr;
    g.setTransform(U, 0, 0, U, 0, 0); g.clearRect(0, 0, this.w, this.h); g.lineCap = g.lineJoin = 'round';
    if (this.phase === 'brush') {
      const f = this.flank, ca = Math.cos(f.grain), sa = Math.sin(f.grain), pulse = 0.22 + 0.1 * Math.sin(this.t * 3);
      // the grain: faint chevrons combed over the flank
      g.strokeStyle = `rgba(255,240,215,${pulse})`; g.lineWidth = 3;
      for (let r = -1; r <= 1; r++) for (let c = -1; c <= 1; c++) {
        const x = f.x + ca * c * f.rx * 0.55 - sa * r * f.ry * 0.5, y = f.y + sa * c * f.rx * 0.55 + ca * r * f.ry * 0.5; // along the grain by c, across it by r
        const L = 12, ox = x + ca * 6 * Math.sin(this.t * 2 + c), oy = y + sa * 6 * Math.sin(this.t * 2 + c);
        g.beginPath(); g.moveTo(ox - ca * L - sa * 7, oy - sa * L + ca * 7); g.lineTo(ox, oy); g.lineTo(ox - ca * L + sa * 7, oy - sa * L - ca * 7); g.stroke();
      }
      // three pips over the back: how many good strokes
      for (let i = 0; i < STROKES; i++) {
        const x = f.x + (i - 1) * 22, y = f.y - f.ry - 26;
        g.fillStyle = i < this.strokes ? '#86d37c' : 'rgba(255,244,230,.28)'; g.strokeStyle = 'rgba(40,30,20,.5)'; g.lineWidth = 2;
        g.beginPath(); g.arc(x, y, 7, 0, TAU); g.fill(); g.stroke();
      }
    }
    // strokes: a soft comb trail, warm when it went with the grain, red when against
    for (const tr of [...this.trails, ...(this.stroke ? [{ pts: this.stroke, t: 0, ok: true }] : [])]) {
      if (tr.pts.length < 2) continue;
      const a = 1 - tr.t / 0.7;
      for (const [wd, al] of [[16, 0.18], [6, 0.45]] as const) {
        g.strokeStyle = tr.ok ? `rgba(255,236,200,${al * a})` : `rgba(230,80,60,${al * a * 1.4})`; g.lineWidth = wd;
        g.beginPath(); g.moveTo(tr.pts[0].x, tr.pts[0].y); for (const p of tr.pts) g.lineTo(p.x, p.y); g.stroke();
      }
    }
    if (this.stroke) { const p = this.stroke[this.stroke.length - 1]; this.brush(p.x, p.y); }
    // breath clouds from a snort
    for (const p of this.puffs) { g.fillStyle = `rgba(235,243,255,${0.55 * (1 - p.t / 0.8)})`; g.beginPath(); g.arc(p.x, p.y, 6 + p.t * 22, 0, TAU); g.fill(); }
    if (this.phase === 'feed' && !this.carry && this.pour < 0) { // a soft ring on the trough: pour here
      const c = this.scr(this.V.set(TROUGH.x, 0.25, TROUGH.z)), r = 34 + Math.sin(this.t * 4) * 4;
      g.strokeStyle = 'rgba(255,244,230,.55)'; g.lineWidth = 4; g.setLineDash([8, 8]); g.beginPath(); g.ellipse(c.x, c.y, r * 1.3, r * 0.6, 0, 0, TAU); g.stroke(); g.setLineDash([]);
    }
    if (this.hint.show && this.phase === 'brush') {
      const f = this.flank, k = (this.t * 0.8) % 1, L = f.rx * 0.9;
      mitten(g, f.x + Math.cos(f.grain) * L * (k - 0.5), f.y + Math.sin(f.grain) * L * (k - 0.5) + 16, true);
    }
  }

  /** a wooden grooming brush under the finger */
  private brush(x: number, y: number) {
    const g = this.g; g.save(); g.translate(x, y - 6); g.rotate(this.flank.grain);
    g.fillStyle = '#efe2c8'; for (let i = -3; i <= 3; i++) { g.fillRect(-26 + (i + 3) * 8, 6, 3, 9); }
    g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 6; g.shadowOffsetY = 3;
    g.fillStyle = '#9a6234'; g.beginPath(); g.ellipse(0, 0, 30, 11, 0, 0, TAU); g.fill();
    g.shadowColor = 'transparent'; g.fillStyle = '#b9804c'; g.beginPath(); g.ellipse(-4, -3, 20, 5, 0, 0, TAU); g.fill();
    g.restore();
  }

  dispose() {
    this.cv.removeEventListener('pointerdown', this.onDown); this.cv.removeEventListener('pointermove', this.onMove);
    this.cv.removeEventListener('pointerup', this.onUp); this.cv.removeEventListener('pointercancel', this.onUp);
    this.stage.dispose(); this.root?.classList.remove('three'); this.root = null;
  }
}

MAKERS.reindeer = (ctx) => new ReindeerCare(ctx);
