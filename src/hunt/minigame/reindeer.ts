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
import { addFur, dentNormal, feltMat, feltNormal, knitNormal, lantern, planks, rbox, rng, ropeCoil, snowflakeKnit, straw, windowView, wrapNormal } from './props.ts';

const TAU = Math.PI * 2, STROKES = 3;
const FLANK = new THREE.Vector3(0.27, 1.0, -0.02), GRAIN = new THREE.Vector3(0, -0.22, -1).normalize();
const BALE = new THREE.Vector3(0.62, 0, -0.95), BALE_TOP = 0.46, TROUGH = new THREE.Vector3(0.3, 0, 1.12), CARRY_Y = 0.5;
interface Pt { x: number; y: number }

class ReindeerCare implements Minigame {
  readonly kind = 'reindeer' as const;
  private readonly ctx: MgCtx;
  private stage!: Closeup;
  private root: HTMLElement | null = null; private cv!: HTMLCanvasElement; private g!: CanvasRenderingContext2D;
  private w = 0; private h = 0; private dpr = 1; private t = 0;
  private deer!: ReturnType<typeof reindeer>;
  private pail!: THREE.Group; private lamp!: ReturnType<typeof lantern>; private pailHay!: THREE.Mesh; private troughHay!: THREE.Mesh;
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
    this.deer = reindeer(false, true, true); sc.add(this.deer.g);
    this.dress(); this.stable(sc);
    this.pailHome();
    this.cv = document.createElement('canvas'); this.cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none';
    el.append(this.cv); this.g = this.cv.getContext('2d')!;
    this.cv.addEventListener('pointerdown', this.onDown); this.cv.addEventListener('pointermove', this.onMove);
    this.cv.addEventListener('pointerup', this.onUp); this.cv.addEventListener('pointercancel', this.onUp);
    this.resize();
  }

  /** dress the reindeer for the close-up: felt fibres on every part, shell fur on the coat (short on the face, so the
   *  eyes stay clear), a red felt collar with three big bells, a green knitted scarf with a hanging end, and a knitted
   *  saddle cloth with snowflakes and a fluffy cream hem */
  private dress() {
    const { g, body, head } = this.deer, fn = feltNormal(3, 3);
    g.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshPhysicalMaterial; if ((o as THREE.Mesh).isMesh && m.isMeshPhysicalMaterial && !m.normalMap) { m.normalMap = fn; m.normalScale.set(0.45, 0.45); } });
    const red = feltMat(0xb3241f, feltNormal(6, 1)), cream = feltMat(0xf4ead6, null); cream.userData.fur = true;
    const green = feltMat(0x2f6b3a, knitNormal(26, 3), 0.9);
    const bell = new THREE.MeshStandardMaterial({ color: 0xe0ae48, metalness: 0.9, roughness: 0.28 }), slit = new THREE.MeshStandardMaterial({ color: 0x2a1c10, roughness: 0.8 });
    const tilt = Math.PI / 2 + 0.55, add = (m: THREE.Mesh) => { m.castShadow = true; body.add(m); return m; };
    const collar = add(new THREE.Mesh(new THREE.TorusGeometry(0.168, 0.042, 20, 72), red)); collar.position.set(0, 1.2, 0.6); collar.rotation.x = tilt;
    for (let k = -1; k <= 1; k++) {
      const b = new THREE.Group(); b.position.set(k * 0.1, 1.07 - Math.abs(k) * 0.015, 0.69 - Math.abs(k) * 0.045); body.add(b);
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.052, 32, 24), bell); s.castShadow = true; b.add(s);
      const cut = new THREE.Mesh(new RoundedBoxGeometry(0.07, 0.008, 0.03, 2, 0.003), slit); cut.position.set(0, -0.022, 0.036); cut.rotation.x = 0.5; b.add(cut);
      const hole = new THREE.Mesh(new THREE.SphereGeometry(0.009, 10, 8), slit); hole.position.set(0, -0.03, 0.043); b.add(hole);
      const loop = new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.005, 8, 20), bell); loop.position.y = 0.056; b.add(loop);
    }
    const scarf = add(new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.058, 20, 72), green)); scarf.position.set(0, 1.31, 0.55); scarf.rotation.x = tilt;
    const tail = add(new THREE.Mesh(new RoundedBoxGeometry(0.045, 0.34, 0.12, 3, 0.02), green)); tail.position.set(0.17, 1.13, 0.6); tail.rotation.set(-0.25, 0, 0.18);
    for (let i = 0; i < 5; i++) { const f = add(new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.006, 0.06, 6), green)); f.position.set(0.2 + 0.002 * i, 0.94, 0.56 + i * 0.022); f.rotation.set(-0.25, 0, 0.18); }
    // the saddle cloth: part of a cylinder over the barrel, a knit pattern turned so its border runs along the hems
    const L = 2.4, R = 0.295, len = 0.42, cz = -0.03, pat = snowflakeKnit(); pat.center.set(0.5, 0.5); pat.rotation = Math.PI / 2;
    const cloth = new THREE.MeshPhysicalMaterial({ map: pat, roughness: 0.95, sheen: 0.8, sheenRoughness: 0.5, sheenColor: new THREE.Color(0.5, 0.4, 0.38), normalMap: knitNormal(10, 14), normalScale: new THREE.Vector2(0.8, 0.8), side: THREE.DoubleSide });
    const blanket = add(new THREE.Mesh(new THREE.CylinderGeometry(R, R, len, 72, 1, true, Math.PI - L / 2, L).rotateX(Math.PI / 2), cloth)); blanket.position.set(0, 1.0, cz);
    for (const s of [-1, 1]) {
      const hem = add(new THREE.Mesh(new THREE.CapsuleGeometry(0.022, len, 6, 14).rotateX(Math.PI / 2), cream)); hem.position.set(s * R * Math.sin(L / 2), 1.0 + R * Math.cos(L / 2), cz);
      const end = add(new THREE.Mesh(new THREE.TorusGeometry(R, 0.02, 10, 64, L), cream)); end.position.set(0, 1.0, cz + s * len / 2); end.rotation.z = Math.PI / 2 - L / 2;
    }
    // fur last, so the hems get it too; short on the head, medium on the slim lower legs
    const under = (o: THREE.Object3D, p: THREE.Object3D) => { for (let q: THREE.Object3D | null = o; q; q = q.parent) if (q === p) return true; return false; };
    const lows = this.deer.legs.map((l) => l.low);
    addFur(g, 6, 0.03, 150, (m) => (under(m, head) ? 0.4 : lows.some((l) => under(m, l)) ? 0.6 : m.material === cream ? 0.8 : 1));
    g.traverse((o) => { o.receiveShadow = true; });
  }

  /** the stable: a plank wall with a frosty window onto a snowy night, a lantern on a bracket, a rope on a peg, a straw
   *  floor; a big bale (the pail waits on it) and a plank trough with carrots and apples by the reindeer's head */
  private stable(sc: THREE.Scene) {
    sc.background = new THREE.Color(0x140d08);
    for (const o of sc.children) { const l = o as THREE.Light; if ((l as THREE.HemisphereLight).isHemisphereLight) l.intensity = 0.5; }
    this.stage.key.intensity = 1.0; this.stage.key.color.set(0xffd2a0); this.stage.key.position.set(2.5, 4, 2.2); // from the lantern's side
    const wall = planks({ boards: 6, hue: 22, sat: 36, light: 21, nails: true, rx: 3, ry: 2 }), beam = planks({ boards: 2, hue: 20, sat: 34, light: 17, seed: 5 });
    const wallM = new THREE.MeshStandardMaterial({ map: wall.map, normalMap: wall.normal, roughness: 0.9 }), beamM = new THREE.MeshStandardMaterial({ map: beam.map, normalMap: beam.normal, roughness: 0.85 });
    const put = (m: THREE.Mesh, x: number, y: number, z: number) => { m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; sc.add(m); return m; };
    put(new THREE.Mesh(new THREE.BoxGeometry(0.08, 3.4, 7), wallM), -1.22, 1.7, 0);
    for (const z of [-1.95, 1.95]) put(rbox(0.18, 3.4, 0.18, 0.03, beamM), -1.12, 1.7, z);
    put(rbox(0.2, 0.22, 7, 0.04, beamM), -1.1, 2.75, 0);
    // the floor: straw over boards, and loose stalks lying about
    const st = straw(5, 5), floorM = new THREE.MeshStandardMaterial({ color: 0x9c7c58, map: st.map, normalMap: st.normal, roughness: 1 });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(8, 8).rotateX(-Math.PI / 2), floorM); floor.receiveShadow = true; sc.add(floor);
    const strawM = new THREE.MeshStandardMaterial({ color: 0xe2b860, roughness: 0.9 }), r = rng(7), N = 520;
    const loose = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.17, 5), strawM, N), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler();
    for (let i = 0; i < N; i++) {
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 2.3; E.set(Math.PI / 2 + (r() - 0.5) * 0.3, r() * Math.PI, 0);
      M.compose(new THREE.Vector3(0.3 + Math.cos(a) * d, 0.006 + r() * 0.01, Math.sin(a) * d), Q.setFromEuler(E), new THREE.Vector3(1, 0.6 + r() * 0.8, 1)); loose.setMatrixAt(i, M);
    }
    loose.receiveShadow = true; sc.add(loose);
    // the window: a night view with frost, a wooden frame with a cross, snow on the sill; a little cool light from it
    const win = new THREE.Group(); win.position.set(-1.16, 1.78, -1.0); sc.add(win);
    const view = new THREE.Mesh(new THREE.PlaneGeometry(1.24, 1.04).rotateY(Math.PI / 2), new THREE.MeshBasicMaterial({ map: windowView() })); win.add(view);
    for (const [y, z, h, d] of [[0.56, 0, 0.1, 1.44], [-0.56, 0, 0.12, 1.44], [0, 0.66, 1.2, 0.1], [0, -0.66, 1.2, 0.1], [0, 0, 1.06, 0.05], [0, 0, 0.05, 1.26]] as const) {
      const f = rbox(0.09, h, d, 0.018, beamM); f.position.set(0.03, y, z); f.castShadow = true; win.add(f);
    }
    const snowM = new THREE.MeshStandardMaterial({ color: 0xf1f5fb, roughness: 0.8, normalMap: feltNormal(2, 2, 1.2, 4), normalScale: new THREE.Vector2(0.6, 0.6) });
    const sill = rbox(0.2, 0.07, 1.5, 0.03, snowM); sill.position.set(0.08, -0.64, 0); win.add(sill);
    const drift = new THREE.Mesh(new THREE.SphereGeometry(0.5, 32, 12), snowM); drift.scale.set(0.08, 0.05, 1.25); drift.position.set(0.05, -0.5, 0); win.add(drift);
    const moon = new THREE.PointLight(0x9fbcff, 1.6, 4, 1.6); moon.position.set(-0.7, 1.8, -1.0); sc.add(moon);
    // the lantern on an iron bracket over the reindeer's head, and a coil of rope on a peg
    const iron = new THREE.MeshStandardMaterial({ color: 0x2f2a27, metalness: 0.7, roughness: 0.55 });
    put(rbox(0.6, 0.04, 0.05, 0.012, iron), -0.9, 2.42, 1.05); put(rbox(0.04, 0.3, 0.05, 0.012, iron), -1.15, 2.3, 1.05);
    const lamp = lantern(1, 7); lamp.g.position.set(-0.64, 2.4, 1.05); sc.add(lamp.g); this.lamp = lamp;
    const rope = ropeCoil(0.17, new THREE.MeshStandardMaterial({ color: 0xb89a6a, roughness: 0.95, normalMap: wrapNormal(18, 1), normalScale: new THREE.Vector2(1, 1) }));
    rope.position.set(-1.13, 2.0, 0.15); sc.add(rope); put(rbox(0.12, 0.04, 0.04, 0.01, beamM), -1.12, 2.18, 0.15);
    // the bale: a big straw block with two twine bands and stalks poking out
    const bs = straw(1.2, 1, 3, 0.25), baleM = new THREE.MeshStandardMaterial({ map: bs.map, normalMap: bs.normal, roughness: 1 });
    const twine = new THREE.MeshStandardMaterial({ color: 0x9c7a4c, roughness: 0.95, normalMap: wrapNormal(1, 10), normalScale: new THREE.Vector2(1, 1) });
    const bale = new THREE.Group(); bale.position.copy(BALE); sc.add(bale);
    const bb = rbox(0.5, BALE_TOP, 0.86, 0.06, baleM); bb.position.y = BALE_TOP / 2; bb.castShadow = bb.receiveShadow = true; bale.add(bb);
    for (const z of [-0.22, 0.22]) { const band = rbox(0.515, BALE_TOP + 0.012, 0.025, 0.01, twine); band.position.set(0, BALE_TOP / 2, z); bale.add(band); }
    for (let i = 0; i < 22; i++) { const s = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.12 + r() * 0.08, 5), strawM); s.position.set((r() - 0.5) * 0.5, BALE_TOP * (0.3 + r() * 0.7), (r() < 0.5 ? -1 : 1) * 0.43); s.rotation.set((r() - 0.5) * 2, 0, (r() - 0.5) * 2); bale.add(s); }
    // the trough: planks, a little apart at the ends; carrots and apples in it already, hay heaps up when poured
    const tw = planks({ boards: 3, hue: 26, sat: 38, light: 36, seed: 9 }), troughM = new THREE.MeshStandardMaterial({ map: tw.map, normalMap: tw.normal, roughness: 0.85 });
    const tr = new THREE.Group(); tr.position.copy(TROUGH); sc.add(tr);
    const TW = 0.44, TH = 0.21, TL = 0.8, T = 0.045; // shallow, so what is in it shows
    for (const s of [-1, 1]) {
      const side = rbox(T, TH, TL, 0.014, troughM); side.position.set(s * (TW / 2 - T / 2), TH / 2, 0); tr.add(side);
      const end = rbox(TW + 0.04, TH + 0.03, T, 0.014, troughM); end.position.set(0, (TH + 0.03) / 2, s * (TL / 2 + T / 2)); tr.add(end);
    }
    const bot = rbox(TW - 2 * T, T, TL, 0.01, troughM); bot.position.y = 0.1; tr.add(bot);
    tr.traverse((o) => { o.castShadow = o.receiveShadow = true; });
    this.troughHay = new THREE.Mesh(new THREE.SphereGeometry(0.16, 32, 20), baleM); this.troughHay.position.set(0, 0.125, -0.08); this.troughHay.scale.set(0.95, 0.001, 1.75); tr.add(this.troughHay);
    const orange = feltMat(0xe2702a, null), leaf = feltMat(0x3f8a3c, null), apple = new THREE.MeshPhysicalMaterial({ color: 0xc4282a, roughness: 0.4, clearcoat: 0.4 }), stem = feltMat(0x5a3a1c, null);
    for (const [x, z, a] of [[-0.06, 0.24, 0.3], [0.07, 0.28, -0.2]] as const) {
      const c = new THREE.Group(); c.position.set(x, 0.155, z); c.rotation.set(Math.PI / 2 - 0.15, 0, a); tr.add(c);
      const body = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.19, 20), orange); body.rotation.x = Math.PI; c.add(body);
      for (let k = 0; k < 3; k++) { const l = new THREE.Mesh(new THREE.ConeGeometry(0.008, 0.08, 6), leaf); l.position.set((k - 1) * 0.01, 0.13, 0); l.rotation.z = (k - 1) * 0.35; c.add(l); }
    }
    for (const [x, z] of [[0.08, 0.12], [-0.08, 0.1]] as const) {
      const a = new THREE.Mesh(new THREE.SphereGeometry(0.052, 28, 20), apple); a.scale.set(1, 0.9, 1); a.position.set(x, 0.17, z); tr.add(a);
      const s = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.005, 0.03, 6), stem); s.position.set(x, 0.225, z); s.rotation.z = 0.3; tr.add(s);
    }
    // the tin pail, waiting on the bale: hammered tin with two bands, a wire handle with a wooden grip
    const tin = new THREE.MeshStandardMaterial({ color: 0xbfc6cf, metalness: 0.85, roughness: 0.36, normalMap: dentNormal(3, 1), normalScale: new THREE.Vector2(0.4, 0.4), side: THREE.DoubleSide });
    this.pail = new THREE.Group(); sc.add(this.pail);
    const pb = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.085, 0.16, 48, 1, true), tin); pb.position.y = 0.08; pb.castShadow = true; this.pail.add(pb);
    const pbot = new THREE.Mesh(new THREE.CircleGeometry(0.085, 48).rotateX(Math.PI / 2), tin); pbot.position.y = 0.002; this.pail.add(pbot);
    for (const [y, rr] of [[0.16, 0.11], [0.05, 0.094], [0.11, 0.102]] as const) { const b = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.006, 10, 56).rotateX(Math.PI / 2), tin); b.position.y = y; this.pail.add(b); }
    const hd = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.004, 8, 40, Math.PI), iron); hd.position.y = 0.16; this.pail.add(hd);
    const grip = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.07, 4, 12).rotateZ(Math.PI / 2), troughM); grip.position.y = 0.27; this.pail.add(grip);
    this.pailHay = new THREE.Mesh(new THREE.SphereGeometry(0.095, 28, 16), baleM); this.pailHay.position.y = 0.14; this.pailHay.scale.set(1, 0.55, 1); this.pail.add(this.pailHay);
  }

  resume(done: number) { if (done >= 1) { this.phase = 'feed'; this.strokes = STROKES; } }

  resize() {
    this.dpr = Math.min(devicePixelRatio, 2); this.w = this.cv.clientWidth; this.h = this.cv.clientHeight;
    this.cv.width = Math.round(this.w * this.dpr); this.cv.height = Math.round(this.h * this.dpr);
  }

  private pailHome() { this.pail.position.set(BALE.x, BALE_TOP, BALE.z); this.pail.rotation.set(0, 0, 0); }

  /** brushing: close on the flank and head; feeding: the whole reindeer with the bale and trough */
  private aim(dt: number) {
    const a = this.stage.aspect, key = this.phase + a.toFixed(3);
    if (key !== this.aimed) {
      this.aimed = key;
      const feed = this.phase !== 'brush', V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
      const pts = feed ? [V(0.3, 1.95, 0), V(0.6, 0, -1.25), V(0.5, 0, 1.5), V(0.3, 0, 0), V(0.3, 1.6, 0.9)]
        : [V(0.27, 0.7, -0.55), V(0.27, 1.3, -0.55), V(0.27, 0.7, 0.55), V(0.27, 1.3, 0.55), V(0.27, 1.75, 0.75), V(0.27, 1.45, 1.08), V(0.27, 2.0, 0.6)] // the flank, and the face so it is never cut off;
      const look = feed ? V(0.3, 1.0, 0) : V(0.27, 1.18, 0.05); // a little high: more of the stable, less bare floor
      this.camTo.copy(this.stage.frame(pts, V(1, feed ? 0.3 : 0.18, feed ? 0.3 : 0.12), look, 0.9, 0.84)); this.lookTo.copy(look);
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
      const p = this.scr(this.pail.getWorldPosition(this.V)), b = this.scr(this.V.set(BALE.x, BALE_TOP / 2, BALE.z));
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
    if (this.home > 0) { this.home = Math.max(0, this.home - dt * 3); this.pail.position.lerp(this.V.set(BALE.x, BALE_TOP, BALE.z), 1 - this.home); }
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
    const fl = 1 + Math.sin(this.t * 13) * 0.04 + Math.sin(this.t * 7.3) * 0.05; this.lamp.light.intensity = 7 * fl; this.lamp.flame.scale.set(1, 1.8 * fl, 1); // the flame flickers
    this.aim(dt); this.stage.render(); this.draw();
  }

  private draw() {
    const g = this.g, U = this.dpr;
    g.setTransform(U, 0, 0, U, 0, 0); g.clearRect(0, 0, this.w, this.h); g.lineCap = g.lineJoin = 'round';
    // a warm vignette: the stable's corners fall into shadow, the lantern-lit middle stays
    const vg = g.createRadialGradient(this.w * 0.45, this.h * 0.42, Math.min(this.w, this.h) * 0.3, this.w * 0.5, this.h * 0.5, Math.hypot(this.w, this.h) * 0.62);
    vg.addColorStop(0, 'rgba(20,10,4,0)'); vg.addColorStop(1, 'rgba(20,10,4,.55)'); g.fillStyle = vg; g.fillRect(0, 0, this.w, this.h);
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
