// Wrap a gift, three steps at the wrapping table (a 3D close-up on the Closeup stage, seen from above the table):
//   1. cut the red dotted paper along the dashed line with the scissors (drag them along it). Straying off the line
//      tears the paper (a slip, once per stray); the cut carries on when you come back to it. The cut-off strip slides
//      away and the box drops onto the sheet.
//   2. fold the three flaps up and over the box, in the order the pulsing outline shows (tap each). Tapping another
//      flap makes it twitch and lie back down.
//   3. draw a loop round the knot of the gold ribbon to tie the bow (one stroke all the way round).
// Only the guides (dashed line, outlines, rings) and the first-time felt mitten are drawn over it. No words.
import * as THREE from 'three';
import { cutOff } from './judge.ts';
import { Closeup } from './closeup.ts';
import { MAKERS, type MgCtx, type Minigame } from './host.ts';
import { firstTime, mitten } from './paper.ts';
import { canvas, feltMat, feltNormal, planks, rbox, tex } from './props.ts';

const TAU = Math.PI * 2, N = 64; // samples along the cut line
const PW = 1.6, PD = 1.2; // the paper sheet (x by z)
const B = 0.5, H = 0.34, FL = H + B / 2 + 0.02; // the box: side, height; a flap: up the side and half over the top
const lineZ = (u: number) => 0.36 + Math.sin(u * TAU) * 0.05; // the cut line, u 0..1 across the sheet
type P2 = { x: number; y: number };

/** wrapping paper: red with cream polka dots */
function paperTex(rx: number, ry: number) {
  const n = 256, [c, g] = canvas(n); g.fillStyle = '#b8322b'; g.fillRect(0, 0, n, n);
  g.fillStyle = '#f3e3c8'; for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { g.beginPath(); g.arc(i * 32 + (j % 2 ? 16 : 0) + 8, j * 32 + 16, 4.5, 0, TAU); g.fill(); }
  return tex(c, true, rx, ry);
}

class WrapGift implements Minigame {
  readonly kind = 'wrap' as const;
  private readonly ctx: MgCtx;
  private stage3!: Closeup;
  private root: HTMLElement | null = null; private cv!: HTMLCanvasElement; private g!: CanvasRenderingContext2D;
  private w = 0; private h = 0; private dpr = 1; private t = 0;
  private stage = 0; private wait = 0; // seconds before the next step shows (a finished step is seen first)
  // step 1: cut
  private line: THREE.Vector3[] = []; private prog = 0; private armed = true; private cutting = false;
  private tears: THREE.Vector3[] = []; private shake = 0; private snip = 0;
  private sheet!: THREE.Mesh; private strip!: THREE.Mesh; private stripT = -1;
  private scissors!: THREE.Group; private blades: THREE.Object3D[] = [];
  // step 2: the box and its flaps (left, right, back), each a side piece and a top piece on hinges
  private box!: THREE.Mesh; private boxT = -1; private cardM!: THREE.Material; private wrapM!: THREE.Material;
  private flaps: { a: THREE.Group; b: THREE.Group; k: number; mid: THREE.Vector3; corners: THREE.Vector3[] }[] = [];
  private flapRoot!: THREE.Group; private nextFlap = 0; private wobble = 0; private wobbleI = -1;
  // step 3: ribbon and bow
  private ribbon!: THREE.Group; private bow!: THREE.Group; private bowT = -1;
  private path: P2[] = []; private ghost: P2[] = []; private fade = 0;
  private idle = 0; // seconds since the last touch: on the bow step the mitten comes back to show the loop after a pause
  private hint = firstTime('wrap');
  private camTo = new THREE.Vector3(); private look = new THREE.Vector3(0, 0, 0.05); private aimed = -1; private aimView = -1;
  private readonly V = new THREE.Vector3(); private readonly S2 = new THREE.Vector2();
  private readonly ray = new THREE.Raycaster(); private readonly ndc = new THREE.Vector2(); private readonly plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  constructor(ctx: MgCtx) { this.ctx = ctx; }

  mount(el: HTMLElement) {
    this.root = el.closest('#mg'); this.root?.classList.add('three');
    this.stage3 = new Closeup(this.ctx.renderer); this.stage3.fit(el.parentElement ?? el);
    this.build(this.stage3.scene);
    this.cv = document.createElement('canvas'); this.cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none';
    el.append(this.cv); this.g = this.cv.getContext('2d')!;
    this.cv.addEventListener('pointerdown', this.onDown); this.cv.addEventListener('pointermove', this.onMove);
    this.cv.addEventListener('pointerup', this.onUp); this.cv.addEventListener('pointercancel', this.onUp);
    this.resize();
  }

  private build(sc: THREE.Scene) {
    sc.background = new THREE.Color(0x24170f);
    this.stage3.key.intensity = 1.5; this.stage3.key.position.set(-1.5, 5, 2.5);
    const add = <T extends THREE.Object3D>(o: T, x = 0, y = 0, z = 0) => { o.position.set(x, y, z); o.traverse((q) => { q.castShadow = q.receiveShadow = true; }); sc.add(o); return o; };
    // the table: a broad wooden top, and odds and ends of the trade round the sheet
    const wood = planks({ boards: 5, hue: 28, sat: 40, light: 42, seed: 12, rx: 1, ry: 2 }), woodM = new THREE.MeshStandardMaterial({ map: wood.map, normalMap: wood.normal, roughness: 0.72 });
    add(rbox(4.2, 0.12, 3.2, 0.04, woodM), 0, -0.065, 0);
    const paperM = new THREE.MeshStandardMaterial({ map: paperTex(1.4, 1.4), roughness: 0.6, side: THREE.DoubleSide });
    // the roll of the same paper at the back, a gold ribbon spool, a felt pincushion, a pencil
    const roll = add(new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.5, 40), new THREE.MeshStandardMaterial({ map: paperTex(3, 1), roughness: 0.6 })), -0.1, 0.11, -1.0); roll.rotation.z = Math.PI / 2;
    const gold = new THREE.MeshStandardMaterial({ color: 0xe0b245, metalness: 0.6, roughness: 0.32 });
    const spool = add(new THREE.Group(), 1.15, 0, -0.45);
    const at = <T extends THREE.Object3D>(o: T, y: number) => { o.position.y = y; return o; }; // (add() returns the parent, not the child)
    spool.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.1, 40), gold), 0.05));
    for (const y of [0.002, 0.1]) spool.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.01, 40), woodM), y));
    const cush = add(new THREE.Mesh(new THREE.SphereGeometry(0.13, 32, 16), feltMat(0x2f7a43, feltNormal(2, 2))), -1.2, 0.05, -0.5); cush.scale.set(1, 0.55, 1);
    const pencil = add(new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.5, 6), new THREE.MeshStandardMaterial({ color: 0x2f6aa8, roughness: 0.6 })), 1.1, 0.02, 0.55); pencil.rotation.set(0, 0.5, Math.PI / 2);
    // the sheet, as two pieces either side of the cut line: what stays, and the strip that comes off
    const edge = Array.from({ length: N }, (_, i) => { const u = i / (N - 1); return new THREE.Vector2(-PW / 2 + u * PW, -lineZ(u)); }); // shape y = -z
    const keep = new THREE.Shape([new THREE.Vector2(-PW / 2, PD / 2), new THREE.Vector2(PW / 2, PD / 2), ...[...edge].reverse()]);
    const cut = new THREE.Shape([...edge, new THREE.Vector2(PW / 2, -PD / 2), new THREE.Vector2(-PW / 2, -PD / 2)]);
    this.sheet = add(new THREE.Mesh(new THREE.ShapeGeometry(keep).rotateX(-Math.PI / 2), paperM), 0, 0.003, 0);
    this.strip = add(new THREE.Mesh(new THREE.ShapeGeometry(cut).rotateX(-Math.PI / 2), paperM.clone()), 0, 0.003, 0);
    (this.strip.material as THREE.MeshStandardMaterial).transparent = true;
    this.line = edge.map((p) => new THREE.Vector3(p.x, 0.005, -p.y));
    this.scissors = add(this.makeScissors(), this.line[0].x, 0.03, this.line[0].z); this.scissors.scale.setScalar(1.8);
    // the box: bare card until it is wrapped, then the paper all round; flaps and the ribbon start hidden
    this.cardM = new THREE.MeshStandardMaterial({ color: 0xd9b98a, roughness: 0.85, normalMap: feltNormal(2, 2, 1, 6), normalScale: new THREE.Vector2(0.3, 0.3) });
    this.wrapM = new THREE.MeshStandardMaterial({ map: paperTex(1, 1), roughness: 0.6 });
    this.box = add(rbox(B, H, B, 0.015, this.cardM), 0, H / 2, -0.05); this.box.visible = false;
    this.flapRoot = add(new THREE.Group(), 0, 0, -0.05); this.flapRoot.visible = false;
    const flapM = new THREE.MeshStandardMaterial({ map: paperTex(0.6, 0.6), roughness: 0.6, side: THREE.DoubleSide });
    const base = new THREE.Mesh(new THREE.BoxGeometry(B + 0.02, 0.004, B + 0.02), flapM); base.position.y = 0.002; this.flapRoot.add(base);
    const flap = (dir: THREE.Vector3, axis: 'x' | 'z', sign: number, lift: number) => {
      // a: hinged on the box's bottom edge; b: hinged on a's far end (the box's top edge once a stands up)
      const a = new THREE.Group(); a.position.copy(dir).multiplyScalar(B / 2).setY(0.004); this.flapRoot.add(a);
      const len1 = H + lift, w = B + 0.02, thin = 0.004;
      const along = (len: number) => (axis === 'x' ? new THREE.BoxGeometry(len, thin, w) : new THREE.BoxGeometry(w, thin, len));
      const s1 = new THREE.Mesh(along(len1), flapM); s1.position.copy(dir).multiplyScalar(len1 / 2); a.add(s1);
      const b = new THREE.Group(); b.position.copy(dir).multiplyScalar(len1); a.add(b);
      const s2 = new THREE.Mesh(along(B / 2 + 0.01), flapM); s2.position.copy(dir).multiplyScalar(B / 4 + 0.005); b.add(s2);
      s1.castShadow = s2.castShadow = true;
      const reach = B / 2 + len1 + B / 2, perp = axis === 'x' ? new THREE.Vector3(0, 0, w / 2) : new THREE.Vector3(w / 2, 0, 0);
      const near = dir.clone().multiplyScalar(B / 2), far = dir.clone().multiplyScalar(reach);
      this.flaps.push({ a, b, k: 0, mid: dir.clone().multiplyScalar((B / 2 + reach) / 2), corners: [near.clone().add(perp), far.clone().add(perp), far.clone().sub(perp), near.clone().sub(perp)] });
      a.userData.axis = axis; a.userData.sign = sign;
    };
    flap(new THREE.Vector3(-1, 0, 0), 'x', -1, 0.004); flap(new THREE.Vector3(1, 0, 0), 'x', 1, 0.01); flap(new THREE.Vector3(0, 0, -1), 'z', 1, 0.016);
    // the ribbon: a gold band each way round the wrapped box and a knot on top; the bow, two loops and two tails
    this.ribbon = add(new THREE.Group(), 0, 0, -0.05); this.ribbon.visible = false;
    this.ribbon.add(at(rbox(0.07, H + 0.03, B + 0.03, 0.006, gold), H / 2));
    this.ribbon.add(at(rbox(B + 0.03, H + 0.03, 0.07, 0.006, gold), H / 2));
    this.ribbon.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.045, 20, 12), gold), H + 0.02));
    this.bow = new THREE.Group(); this.bow.position.y = H + 0.03; this.ribbon.add(this.bow); this.bow.visible = false;
    for (const sg of [-1, 1]) {
      const l = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.022, 12, 32), gold); l.position.set(sg * 0.08, 0.05, 0); l.rotation.set(0, sg * 0.4, sg * 0.35); l.scale.set(1, 0.75, 0.6); this.bow.add(l);
      const tl = rbox(0.05, 0.008, 0.18, 0.003, gold); tl.position.set(sg * 0.05, 0.0, 0.1); tl.rotation.y = sg * 0.4; this.bow.add(tl);
    }
    this.ribbon.traverse((o) => { o.castShadow = true; });
  }

  /** steel blades on a brass pivot with red handles; origin at the pivot, points along +x */
  private makeScissors() {
    const g = new THREE.Group(), steel = new THREE.MeshStandardMaterial({ color: 0xd4d9de, metalness: 0.9, roughness: 0.25 }), red = feltMat(0xc8322b, feltNormal(2, 2));
    for (const sg of [-1, 1]) {
      const half = new THREE.Group(); g.add(half); this.blades.push(half);
      const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(0.22, sg * 0.006); s.lineTo(0.02, sg * 0.03); s.closePath();
      half.add(new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.006, bevelEnabled: false }).rotateX(-Math.PI / 2), steel));
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.011, 10, 28), red); ring.rotation.x = Math.PI / 2; ring.position.set(-0.07, 0, sg * 0.03); half.add(ring);
      const arm = rbox(0.05, 0.012, 0.016, 0.005, red); arm.position.set(-0.03, 0, sg * 0.015); half.add(arm);
    }
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.02, 14), new THREE.MeshStandardMaterial({ color: 0xc89a48, metalness: 0.85, roughness: 0.3 })); g.add(pin);
    return g;
  }

  resume(done: number) {
    this.stage = Math.min(3, done);
    if (done >= 1) { this.prog = N - 1; this.afterCut(true); }
    if (done >= 2) { this.flaps.forEach((f) => (f.k = 1)); this.nextFlap = 3; this.afterFold(true); }
  }

  resize() {
    this.dpr = Math.min(devicePixelRatio, 2); this.w = this.cv.clientWidth; this.h = this.cv.clientHeight;
    this.cv.width = Math.round(this.w * this.dpr); this.cv.height = Math.round(this.h * this.dpr);
  }

  /** view 0: the whole sheet from above the near edge; then closer on the box (the flaps spread out round it) */
  private aim(view: number, dt: number) {
    const cam = this.stage3.cam, a = this.stage3.aspect;
    if (view !== this.aimView || Math.abs(a - this.aimed) > 1e-4) {
      const first = this.aimView < 0 || Math.abs(a - this.aimed) > 1e-4; this.aimView = view; this.aimed = a;
      const keep = cam.position.clone(), R = B / 2 + FL + 0.05;
      const pts = view === 0 ? [[-PW / 2, PD / 2], [PW / 2, PD / 2], [-PW / 2, -PD / 2], [PW / 2, -PD / 2]].map(([x, z]) => new THREE.Vector3(x, 0, z))
        : view === 1 ? [[-R, 0, -0.05], [R, 0, -0.05], [0, 0, -0.05 - R], [0, 0, 0.3], [0, H + 0.15, -0.05]].map(([x, y, z]) => new THREE.Vector3(x, y, z))
        : [[-0.42, 0, -0.05], [0.42, 0, -0.05], [0, H + 0.3, -0.45], [0, 0, 0.35]].map(([x, y, z]) => new THREE.Vector3(x, y, z)); // the bow: close on the box
      this.look.set(0, view === 2 ? H * 0.6 : 0, view === 0 ? 0.04 : -0.08);
      this.camTo.copy(this.stage3.frame(pts, new THREE.Vector3(0, 1.1, 1), this.look, 0.9, 0.84));
      if (!first) cam.position.copy(keep);
    }
    cam.position.lerp(this.camTo, Math.min(1, dt * 5)); cam.lookAt(this.look); cam.updateMatrixWorld();
  }

  private scr(p: THREE.Vector3) { return this.stage3.toScreen(p, this.S2).clone(); }
  private onTable(x: number, y: number, h: number, out: THREE.Vector3) {
    this.ndc.set((x / this.w) * 2 - 1, -(y / this.h) * 2 + 1); this.ray.setFromCamera(this.ndc, this.stage3.cam);
    this.plane.constant = -h; return this.ray.ray.intersectPlane(this.plane, out);
  }
  /** the sheet's width on screen: tears are judged against it, like the panel before */
  private get panel() { const a = this.scr(this.V.set(-PW / 2, 0, 0.3)), b = this.scr(this.V.set(PW / 2, 0, 0.3)); return Math.hypot(b.x - a.x, b.y - a.y); }
  private get knot() { return this.scr(this.V.set(0, H + 0.03, -0.05)); }
  private get boxPx() { const a = this.scr(this.V.set(-B / 2, H, -0.05)), b = this.scr(this.V.set(B / 2, H, -0.05)); return Math.hypot(b.x - a.x, b.y - a.y); }

  // ---------------------------------------------------------------- input
  private onDown = (e: PointerEvent) => {
    this.idle = 0;
    if (this.hint.show) { this.hint.show = false; this.hint.seen(); }
    try { this.cv.setPointerCapture(e.pointerId); } catch { /* a pointer that is already gone */ }
    const p = { x: e.offsetX, y: e.offsetY };
    if (this.wait > 0) return;
    if (this.stage === 0) { const end = this.scr(this.line[this.prog]); this.cutting = Math.hypot(p.x - end.x, p.y - end.y) < Math.max(44, this.panel * 0.12); this.armed = true; if (this.cutting) this.cut(p); }
    else if (this.stage === 1) this.tapFlap(p);
    else if (this.stage === 2) { this.path = [p]; this.fade = 0; }
  };
  private onMove = (e: PointerEvent) => {
    const p = { x: e.offsetX, y: e.offsetY };
    if (this.wait > 0) return;
    if (this.stage === 0 && this.cutting) this.cut(p);
    else if (this.stage === 2 && this.path.length) this.path.push(p);
  };
  private onUp = () => {
    this.cutting = false;
    if (this.stage === 2 && this.path.length) { if (this.isLoop(this.path)) { this.bowT = 0; this.bow.visible = true; this.finish(); } else { this.ghost = this.path; this.fade = 1; } }
    this.path = []; // a stroke that did not go round fades away
  };

  /** scissors at p: the cut advances along the line near p; off the line by more than the judge allows tears it */
  private cut(p: P2) {
    const S = this.panel; let best = this.prog, bd = Infinity;
    for (let i = Math.max(0, this.prog - 3); i <= Math.min(N - 1, this.prog + 6); i++) { const q = this.scr(this.line[i]), d = Math.hypot(q.x - p.x, q.y - p.y); if (d < bd) { bd = d; best = i; } }
    const at = this.onTable(p.x, p.y, 0.03, new THREE.Vector3());
    if (at) this.scissors.position.lerp(at, 0.6);
    if (cutOff(bd, S)) {
      if (this.armed) { this.armed = false; if (at) this.tears.push(at.clone().setY(0.006)); this.shake = 1; this.ctx.step(false); }
      return;
    }
    if (bd < S * 0.02) this.armed = true; // back on the line: the next stray counts again
    if (best > this.prog) this.snip = 1;
    this.prog = Math.max(this.prog, best);
    if (this.prog >= N - 1) { this.cutting = false; this.finish(); this.afterCut(false); }
  }
  /** the strip slides off, the scissors go, the box drops onto the sheet and the flaps take the sheet's place */
  private afterCut(now: boolean) {
    this.scissors.visible = false; this.tears = [];
    this.stripT = now ? 9 : 0; this.boxT = now ? 9 : 0; this.box.visible = true;
    if (now) { this.strip.visible = false; this.sheet.visible = false; this.flapRoot.visible = true; }
  }

  private tapFlap(p: P2) {
    for (let i = 0; i < 3; i++) {
      const f = this.flaps[i]; if (f.k > 0) continue;
      const q = f.corners.map((c) => this.scr(this.V.copy(c).add(this.flapRoot.position)));
      if (!inPoly(p, q, 14)) continue;
      if (i !== this.nextFlap) { this.wobble = 1; this.wobbleI = i; return; } // not this one yet: it twitches and lies back down
      f.k = 0.01; this.nextFlap++;
      if (this.nextFlap === 3) this.finish();
      return;
    }
  }
  /** all three flaps over: the box is wrapped (its paper shows on every face) and the ribbon goes on */
  private afterFold(now: boolean) {
    this.box.material = this.wrapM; this.box.scale.setScalar(1.015); this.flapRoot.visible = false; this.ribbon.visible = true;
    if (now) this.bowT = -1;
  }

  /** one stroke all the way round the knot, never through it nor far off */
  private isLoop(path: P2[]) {
    if (path.length < 8) return false;
    const c = this.knot, b = this.boxPx; let turn = 0;
    for (let i = 0; i < path.length; i++) {
      const r = Math.hypot(path[i].x - c.x, path[i].y - c.y); if (r < b * 0.08 || r > b * 1.7) return false;
      if (i) { const a0 = Math.atan2(path[i - 1].y - c.y, path[i - 1].x - c.x), a1 = Math.atan2(path[i].y - c.y, path[i].x - c.x); turn += Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0)); }
    }
    return Math.abs(turn) > TAU * 0.8;
  }

  private finish() { this.ctx.step(true); this.stage++; this.wait = this.stage < 3 ? 0.6 : 99; }

  // ---------------------------------------------------------------- frame
  update(dt: number) {
    this.t += dt; this.wait = Math.max(0, this.wait - dt); if (!this.path.length) this.idle += dt;
    this.shake = Math.max(0, this.shake - dt * 3); this.wobble = Math.max(0, this.wobble - dt * 3); this.fade = Math.max(0, this.fade - dt * 2.5); this.snip = Math.max(0, this.snip - dt * 6);
    // scissors: rest at the end of the cut, pointing along it; the blades snap while cutting
    if (this.scissors.visible) {
      const i = Math.min(N - 2, this.prog), a = this.line[i], b = this.line[i + 1];
      if (!this.cutting) this.scissors.position.lerp(this.V.copy(this.line[this.prog]).setY(0.03), Math.min(1, dt * 10));
      this.scissors.rotation.y = Math.atan2(-(b.z - a.z), b.x - a.x);
      const open = this.cutting ? 0.08 + 0.22 * Math.abs(Math.sin(this.t * 14)) * (0.4 + this.snip) : 0.3;
      this.blades[0].rotation.y = open; this.blades[1].rotation.y = -open;
      this.scissors.position.y = 0.03 + (this.cutting ? 0 : Math.abs(Math.sin(this.t * 3)) * 0.02);
    }
    this.sheet.position.x = this.strip.position.x = Math.sin(this.t * 50) * 0.01 * this.shake;
    if (this.stripT >= 0 && this.stripT < 2) { // the strip slides off the near edge and fades
      this.stripT += dt; const k = Math.min(1, this.stripT / 0.6);
      this.strip.position.z = k * k * 0.7; (this.strip.material as THREE.MeshStandardMaterial).opacity = 1 - k; if (k >= 1) this.strip.visible = false;
    }
    if (this.boxT >= 0 && this.boxT < 2) { // the box drops in with a little bounce; the sheet turns into the flaps under it
      this.boxT += dt; const k = Math.min(1, this.boxT / 0.5), fall = 1 - k * k, after = this.boxT - 0.5;
      this.box.position.y = H / 2 + fall * 1.2 + (k >= 1 ? Math.max(0, Math.sin(after * 12)) * 0.03 * Math.exp(-after * 6) : 0);
      if (k >= 1 && this.sheet.visible) { this.sheet.visible = false; this.flapRoot.visible = true; }
    }
    // flaps: up the side, then over the top
    this.flaps.forEach((f, i) => {
      if (f.k > 0 && f.k < 1) { f.k = Math.min(1, f.k + dt * 3); if (f.k >= 1 && i === 2) this.afterFold(false); }
      const k = f.k, a1 = Math.min(1, k * 2) * (Math.PI / 2), a2 = Math.max(0, k * 2 - 1) * (Math.PI / 2), tw = i === this.wobbleI ? Math.sin(this.wobble * 18) * 0.25 * this.wobble : 0;
      const ax = f.a.userData.axis as 'x' | 'z', sg = f.a.userData.sign as number;
      if (ax === 'x') { f.a.rotation.z = sg * (a1 + tw); f.b.rotation.z = sg * a2; } else { f.a.rotation.x = sg * (a1 + tw); f.b.rotation.x = sg * a2; }
    });
    if (this.bowT >= 0 && this.bowT < 2) { this.bowT += dt; const k = Math.min(1, this.bowT / 0.35); this.bow.scale.setScalar(k < 1 ? k * 1.25 : 1 + Math.sin((this.bowT - 0.35) * 14) * 0.1 * Math.exp(-(this.bowT - 0.35) * 5)); }
    const view = this.stage === 0 || (this.stage === 1 && this.wait > 0.2) ? 0 : this.stage === 3 || (this.stage === 2 && this.wait < 0.3) ? 2 : 1;
    this.aim(view, dt); this.stage3.render(); this.draw();
  }

  private draw() {
    const g = this.g; g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.clearRect(0, 0, this.w, this.h);
    const vg = g.createRadialGradient(this.w * 0.5, this.h * 0.5, Math.min(this.w, this.h) * 0.32, this.w * 0.5, this.h * 0.5, Math.hypot(this.w, this.h) * 0.62);
    vg.addColorStop(0, 'rgba(20,10,4,0)'); vg.addColorStop(1, 'rgba(20,10,4,.45)'); g.fillStyle = vg; g.fillRect(0, 0, this.w, this.h);
    g.lineCap = 'round'; g.lineJoin = 'round';
    if (this.stage === 0) {
      const pts = this.line.map((p) => this.scr(p));
      g.strokeStyle = 'rgba(255,244,230,.9)'; g.lineWidth = 3; g.setLineDash([9, 8]); g.lineDashOffset = -this.t * 16;
      g.beginPath(); pts.slice(this.prog).forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.stroke(); g.setLineDash([]);
      if (this.prog > 0) { g.strokeStyle = 'rgba(40,14,10,.85)'; g.lineWidth = 3; g.beginPath(); pts.slice(0, this.prog + 1).forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.stroke(); }
      for (const tr of this.tears) { // a jagged rip where the scissors strayed
        const c = this.scr(tr); g.strokeStyle = '#f3e3c8'; g.lineWidth = 3; g.beginPath();
        for (let k = 0; k <= 6; k++) { const x = c.x - 14 + k * 4.7, y = c.y + (k % 2 ? -6 : 6); if (k) g.lineTo(x, y); else g.moveTo(x, y); } g.stroke();
      }
      if (!this.cutting) { const e = pts[this.prog], r = 30 + Math.sin(this.t * 4) * 4; g.strokeStyle = 'rgba(255,244,230,.75)'; g.lineWidth = 4; g.setLineDash([8, 7]); g.lineDashOffset = -this.t * 20; g.beginPath(); g.arc(e.x, e.y, r, 0, TAU); g.stroke(); g.setLineDash([]); }
    } else if (this.stage === 1 && this.wait <= 0.2 && this.nextFlap < 3) { // the next flap to fold: a pulsing outline
      const f = this.flaps[this.nextFlap], q = f.corners.map((c) => this.scr(this.V.copy(c).add(this.flapRoot.position)));
      g.strokeStyle = `rgba(255,244,230,${0.6 + Math.sin(this.t * 5) * 0.3})`; g.lineWidth = 4; g.setLineDash([9, 7]); g.lineDashOffset = -this.t * 20;
      g.beginPath(); q.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.closePath(); g.stroke(); g.setLineDash([]);
    } else if (this.stage === 2 && this.wait <= 0) { // round the knot: draw a loop here
      const c = this.knot, r = this.boxPx * 0.5 * (1 + Math.sin(this.t * 4) * 0.05);
      // a circular arrow going round the knot, chasing its tail: draw round like this
      const a0 = this.t * 2.2;
      g.strokeStyle = 'rgba(255,244,230,.85)'; g.lineWidth = 5; g.setLineDash([10, 8]); g.lineDashOffset = -this.t * 30;
      g.beginPath(); g.arc(c.x, c.y, r, a0, a0 + TAU * 0.86); g.stroke(); g.setLineDash([]);
      const ea = a0 + TAU * 0.86, ex = c.x + Math.cos(ea) * r, ey = c.y + Math.sin(ea) * r, tg = ea + Math.PI / 2;
      g.fillStyle = 'rgba(255,244,230,.95)'; g.beginPath(); g.moveTo(ex + Math.cos(tg) * 15, ey + Math.sin(tg) * 15); g.lineTo(ex + Math.cos(tg + 2.5) * 13, ey + Math.sin(tg + 2.5) * 13); g.lineTo(ex + Math.cos(tg - 2.5) * 13, ey + Math.sin(tg - 2.5) * 13); g.fill();
      const stroke = (p: P2[], a: number) => { if (p.length < 2) return; g.strokeStyle = `rgba(224,178,69,${a})`; g.lineWidth = 7; g.beginPath(); p.forEach((q, i) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y))); g.stroke(); };
      stroke(this.path, 0.95); if (this.fade > 0) stroke(this.ghost, this.fade * 0.6);
    }
    if ((this.hint.show || (this.stage === 2 && this.idle > 1.5)) && this.wait <= 0) {
      const c = (this.t % 2.6) / 2.6;
      if (this.stage === 0) { const i = Math.min(N - 1, Math.floor(c * 1.2 * (N - 1))), p = this.scr(this.line[i]); mitten(g, p.x + 6, p.y + 14, true); }
      else if (this.stage === 1 && this.nextFlap < 3) { const p = this.scr(this.V.copy(this.flaps[this.nextFlap].mid).add(this.flapRoot.position)); mitten(g, p.x, p.y + 10, c > 0.5 && c < 0.65); }
      else if (this.stage === 2) { const k = this.knot, r = this.boxPx * 0.5, a = c * TAU * 1.15 - Math.PI / 2;
        g.strokeStyle = 'rgba(224,178,69,.9)'; g.lineWidth = 7; g.beginPath(); g.arc(k.x, k.y, r, -Math.PI / 2, a); g.stroke();
        mitten(g, k.x + Math.cos(a) * r, k.y + Math.sin(a) * r, true); }
    }
  }

  dispose() {
    this.cv.removeEventListener('pointerdown', this.onDown); this.cv.removeEventListener('pointermove', this.onMove);
    this.cv.removeEventListener('pointerup', this.onUp); this.cv.removeEventListener('pointercancel', this.onUp);
    (this.box.material === this.cardM ? this.wrapM : this.cardM).dispose(); // the one not on the box is not in the scene
    this.stage3.dispose(); this.root?.classList.remove('three'); this.root = null; this.flaps = []; this.blades = [];
  }
}

/** p inside polygon q, or within pad px of it */
function inPoly(p: P2, q: P2[], pad: number) {
  let inside = false;
  for (let i = 0, j = q.length - 1; i < q.length; j = i++) {
    if ((q[i].y > p.y) !== (q[j].y > p.y) && p.x < ((q[j].x - q[i].x) * (p.y - q[i].y)) / (q[j].y - q[i].y) + q[i].x) inside = !inside;
  }
  if (inside) return true;
  for (let i = 0, j = q.length - 1; i < q.length; j = i++) {
    const ax = q[j].x, ay = q[j].y, dx = q[i].x - ax, dy = q[i].y - ay, l = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.y - ay) * dy) / l));
    if (Math.hypot(p.x - ax - dx * t, p.y - ay - dy * t) < pad) return true;
  }
  return false;
}

MAKERS.wrap = (ctx) => new WrapGift(ctx);
