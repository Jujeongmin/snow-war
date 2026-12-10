// Look after a reindeer: three snow clumps are stuck to its coat, each with a soft ring round it; rub one back and
// forth with the brush and it shrinks and drops off (any direction). Brushing its face makes it snort and stamp (a
// slip). Then lift the pail off the bale and pour the hay in the trough by its head. A 3D close-up on the Closeup
// stage. No words: the first time, a felt mitten shows each step.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { reindeer } from '../../town/sleigh.ts';
import { clumpLeft } from './judge.ts';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Closeup } from './closeup.ts';
import { MAKERS, type MgCtx, type Minigame } from './host.ts';
import { firstTime, mitten } from './paper.ts';
import { dentNormal, feltMat, feltNormal, knitNormal, lantern, planks, rbox, rng, ropeCoil, snowflakeKnit, straw, windowView, wrapNormal } from './props.ts';

const TAU = Math.PI * 2;
/** where the snow clumps sit: height and length along the near (+x) side, found on the coat by a ray from the side.
 *  Rump, shoulder, and low on the barrel under the saddle cloth */
const CLUMPS: [number, number][] = [[1.08, -0.42], [1.12, 0.36], [0.82, -0.02]];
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
  private clumps: { m: THREE.Mesh; base: number; rub: number; fall: number; wob: number }[] = [];
  /** the brush on the coat: where the pointer is while it is down in the brushing step */
  private scrub: Pt | null = null; private snortAt = -9;
  private puffs: { x: number; y: number; vx: number; vy: number; t: number }[] = [];
  private snort = 0; private eat = -1; private pour = -1; private carry = false; private home = 0;
  private hint = firstTime('reindeer'); private hintFeed = firstTime('reindeer-feed');
  private aimed = ''; private camTo = new THREE.Vector3(); private lookTo = new THREE.Vector3(); private look = new THREE.Vector3(); private camAt: THREE.Vector3 | null = null;
  private readonly V = new THREE.Vector3(); private readonly S = new THREE.Vector2(); private readonly ray = new THREE.Raycaster(); private readonly plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -CARRY_Y);

  constructor(ctx: MgCtx) { this.ctx = ctx; }

  mount(el: HTMLElement) {
    this.root = el.closest('#mg'); this.root?.classList.add('three');
    this.stage = new Closeup(this.ctx.renderer); this.stage.fit(el.parentElement ?? el);
    const sc = this.stage.scene;
    this.deer = reindeer(false, true, true); sc.add(this.deer.g);
    this.dress(); this.stable(sc); this.snow(sc);
    this.pailHome();
    this.cv = document.createElement('canvas'); this.cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none';
    el.append(this.cv); this.g = this.cv.getContext('2d')!;
    this.cv.addEventListener('pointerdown', this.onDown); this.cv.addEventListener('pointermove', this.onMove);
    this.cv.addEventListener('pointerup', this.onUp); this.cv.addEventListener('pointercancel', this.onUp);
    this.resize();
  }

  /** dress the reindeer for the close-up: felt fibres on every part (no shell fur: plain felt reads cleaner), a red felt collar with three big bells, a green knitted scarf with a hanging end, and a knitted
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

  /** three lumpy snow clumps stuck on the near side of the coat, placed where a ray from the side meets it */
  private snow(sc: THREE.Scene) {
    this.deer.g.updateMatrixWorld(true);
    const r = rng(11), src = new THREE.IcosahedronGeometry(1, 3); src.deleteAttribute('normal'); src.deleteAttribute('uv');
    const geo = mergeVertices(src); src.dispose();
    const pos = geo.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); v.multiplyScalar(0.82 + r() * 0.3 + Math.max(0, v.y) * 0.15); pos.setXYZ(i, v.x, v.y, v.z); }
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ color: 0xf6f9ff, roughness: 0.85, normalMap: feltNormal(2, 2, 1.2, 4), normalScale: new THREE.Vector2(0.5, 0.5) });
    const ray = new THREE.Raycaster(), meshes: THREE.Object3D[] = []; this.deer.g.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o); });
    for (const [y, z] of CLUMPS) {
      ray.set(new THREE.Vector3(2, y, z), new THREE.Vector3(-1, 0, 0));
      const hit = ray.intersectObjects(meshes, false)[0]; if (!hit) continue;
      const m = new THREE.Mesh(geo, mat), base = 0.07 + r() * 0.015; m.castShadow = true;
      m.position.copy(hit.point).addScaledVector(new THREE.Vector3(1, 0, 0), base * 0.45);
      m.scale.set(base * 0.8, base, base * 1.15); m.rotation.set(r() * 3, r() * 3, r() * 3); sc.add(m);
      this.clumps.push({ m, base, rub: 0, fall: -1, wob: 0 });
    }
  }
  private get left() { return this.clumps.filter((c) => c.fall < 0).length; }

  resume(done: number) { if (done >= 1) { this.phase = 'feed'; for (const c of this.clumps) { c.fall = 9; c.m.visible = false; } } }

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
  /** the face on screen and how far round it counts as the face */
  private get face() { const c = this.scr(this.deer.head.localToWorld(this.V.set(0, 0, 0.2))); return { x: c.x, y: c.y, r: 70 }; }
  /** a clump on screen: centre and the radius the brush has to be within to rub it */
  private clumpScr(c: { m: THREE.Mesh; base: number }) {
    const p = this.scr(c.m.position), e = this.scr(this.V.copy(c.m.position).add(new THREE.Vector3(0, c.base, 0)));
    return { x: p.x, y: p.y, r: Math.max(34, Math.hypot(e.x - p.x, e.y - p.y) * 2.2) };
  }

  private onDown = (e: PointerEvent) => {
    if (this.phase === 'brush' && this.hint.show) { this.hint.show = false; this.hint.seen(); }
    if (this.phase === 'feed' && this.hintFeed.show) { this.hintFeed.show = false; this.hintFeed.seen(); }
    const x = e.offsetX, y = e.offsetY;
    if (this.phase === 'brush') {
      try { this.cv.setPointerCapture(e.pointerId); } catch { /* a pointer that is already gone */ }
      this.scrub = { x, y };
    } else if (this.phase === 'feed' && this.pour < 0) {
      const p = this.scr(this.pail.getWorldPosition(this.V)), b = this.scr(this.V.set(BALE.x, BALE_TOP / 2, BALE.z));
      if (Math.hypot(p.x - x, p.y - y) > 64 && Math.hypot(b.x - x, b.y - y) > 80) return; // the pail, or the bale it sits on
      try { this.cv.setPointerCapture(e.pointerId); } catch { /* a pointer that is already gone */ }
      this.carry = true; this.carryTo(e);
    }
  };
  private onMove = (e: PointerEvent) => {
    if (this.scrub) {
      const x = e.offsetX, y = e.offsetY, d = Math.hypot(x - this.scrub.x, y - this.scrub.y); this.scrub = { x, y };
      const f = this.face;
      if (Math.hypot(x - f.x, y - f.y) < f.r) { // the brush on its face: a snort and a stamp, once a second at most
        if (d > 2 && this.t - this.snortAt > 1.2) { this.snortAt = this.t; this.snort = 1; this.ctx.step(false); }
        return;
      }
      for (const c of this.clumps) {
        if (c.fall >= 0) continue;
        const p = this.clumpScr(c); if (Math.hypot(x - p.x, y - p.y) > p.r) continue;
        c.rub += d; c.wob = 1;
        if (clumpLeft(c.rub) <= 0) {
          c.fall = 0; this.ctx.cue?.('brush-reindeer');
          if (this.left === 0) { this.phase = 'feed'; this.scrub = null; this.ctx.step(true); }
        }
        break;
      }
    }
    if (this.carry) { this.carryTo(e); this.over = this.overTrough(e.offsetX, e.offsetY); }
  };
  private onUp = (e: PointerEvent) => {
    this.scrub = null;
    if (this.carry) {
      this.carry = false;
      if (this.overTrough(e.offsetX, e.offsetY)) { this.pour = 0; this.ctx.cue?.('hay-reindeer'); } else this.home = 1;
    }
  };
  /** the trough ring on screen: centre and radii, a little bigger than it is drawn */
  private get troughRing() { const c = this.scr(this.V.set(TROUGH.x, 0.25, TROUGH.z)); return { x: c.x, y: c.y, rx: 34 * 1.3 + 26, ry: 34 * 0.6 + 30 }; }
  /** let go over the trough: the finger or the pail (seen from the camera) inside its ring, or the pail right over it */
  private overTrough(x: number, y: number) {
    const r = this.troughRing, inside = (px: number, py: number) => ((px - r.x) / r.rx) ** 2 + ((py - r.y) / r.ry) ** 2 <= 1;
    const p = this.pail.position, pg = this.scr(this.V.set(p.x, 0.25, p.z));
    return inside(x, y) || inside(pg.x, pg.y) || Math.hypot((p.x - TROUGH.x) * 1.6, p.z - TROUGH.z) < 0.5;
  }
  private over = false;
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
    // clumps: shrink as they are rubbed and wobble under the brush; brushed off, they drop and burst on the straw
    for (const c of this.clumps) {
      if (c.fall < 0) { const k = 0.35 + 0.65 * clumpLeft(c.rub); c.wob = Math.max(0, c.wob - dt * 5); const w = 1 + Math.sin(this.t * 40) * 0.08 * c.wob; c.m.scale.set(c.base * 0.8 * k * w, c.base * k / w, c.base * 1.15 * k); continue; }
      if (!c.m.visible) continue;
      c.fall += dt; c.m.position.y -= dt * (0.6 + c.fall * 6); c.m.position.x += dt * 0.25;
      if (c.m.position.y < 0.04) { c.m.visible = false; const p = this.scr(c.m.position); for (let i = 0; i < 6; i++) this.puffs.push({ x: p.x, y: p.y, vx: (Math.random() - 0.5) * 90, vy: -20 - Math.random() * 30, t: 0 }); }
    }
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
      // a soft pulsing ring round each clump still on the coat: brush here
      for (const c of this.clumps) {
        if (c.fall >= 0) continue;
        const p = this.clumpScr(c), r = p.r * (1 + Math.sin(this.t * 4) * 0.08);
        g.strokeStyle = 'rgba(255,244,230,.7)'; g.lineWidth = 4; g.setLineDash([8, 7]); g.lineDashOffset = -this.t * 20;
        g.beginPath(); g.arc(p.x, p.y, r, 0, TAU); g.stroke(); g.setLineDash([]);
      }
      // pips over the back: clumps brushed off so far
      const top = this.scr(this.V.set(0.27, 1.55, -0.02));
      for (let i = 0; i < this.clumps.length; i++) {
        const x = top.x + (i - (this.clumps.length - 1) / 2) * 22;
        g.fillStyle = this.clumps[i].fall >= 0 ? '#86d37c' : 'rgba(255,244,230,.28)'; g.strokeStyle = 'rgba(40,30,20,.5)'; g.lineWidth = 2;
        g.beginPath(); g.arc(x, top.y, 7, 0, TAU); g.fill(); g.stroke();
      }
    }
    if (this.scrub) this.brush(this.scrub.x, this.scrub.y);
    // breath clouds from a snort
    for (const p of this.puffs) { g.fillStyle = `rgba(235,243,255,${0.55 * (1 - p.t / 0.8)})`; g.beginPath(); g.arc(p.x, p.y, 6 + p.t * 22, 0, TAU); g.fill(); }
    if (this.phase === 'feed' && this.pour < 0) {
      // the trough: pour here (brighter while the pail is in hand); the pail on the bale: pick me up
      const c = this.scr(this.V.set(TROUGH.x, 0.25, TROUGH.z)), r = 34 + Math.sin(this.t * 4) * 4;
      g.strokeStyle = this.carry && this.over ? 'rgba(130,220,120,.95)' : `rgba(255,244,230,${this.carry ? 0.9 : 0.45})`; g.lineWidth = this.carry && this.over ? 6 : 4; g.setLineDash([8, 8]); g.beginPath(); g.ellipse(c.x, c.y, r * 1.3, r * 0.6, 0, 0, TAU); g.stroke(); g.setLineDash([]);
      if (!this.carry) {
        const p = this.scr(this.V.copy(this.pail.position).setY(this.pail.position.y + 0.12)), pr = 40 + Math.sin(this.t * 4 + 1) * 4;
        g.strokeStyle = 'rgba(255,244,230,.75)'; g.lineWidth = 4; g.setLineDash([8, 7]); g.lineDashOffset = -this.t * 20; g.beginPath(); g.arc(p.x, p.y, pr, 0, TAU); g.stroke(); g.setLineDash([]);
        // a dashed arc from the pail over to the trough, marching that way, with an arrowhead: carry it there
        const mx = (p.x + c.x) / 2, my = Math.min(p.y, c.y) - Math.abs(p.x - c.x) * 0.28, at = (u: number) => ({ x: (1 - u) ** 2 * p.x + 2 * (1 - u) * u * mx + u * u * c.x, y: (1 - u) ** 2 * p.y + 2 * (1 - u) * u * my + u * u * (c.y - 10) });
        g.strokeStyle = 'rgba(255,244,230,.85)'; g.lineWidth = 5; g.lineCap = 'round'; g.setLineDash([12, 10]); g.lineDashOffset = this.t * 30;
        g.beginPath(); for (let i = 0; i <= 24; i++) { const q = at(0.12 + (i / 24) * 0.76); if (i) g.lineTo(q.x, q.y); else g.moveTo(q.x, q.y); } g.stroke(); g.setLineDash([]);
        const e1 = at(0.88), e0 = at(0.84), ang = Math.atan2(e1.y - e0.y, e1.x - e0.x);
        g.fillStyle = 'rgba(255,244,230,.9)'; g.beginPath(); g.moveTo(e1.x + Math.cos(ang) * 14, e1.y + Math.sin(ang) * 14); g.lineTo(e1.x + Math.cos(ang + 2.5) * 12, e1.y + Math.sin(ang + 2.5) * 12); g.lineTo(e1.x + Math.cos(ang - 2.5) * 12, e1.y + Math.sin(ang - 2.5) * 12); g.fill();
        if (this.hintFeed.show) { const k = (this.t * 0.6) % 1, e = k < 0.5 ? k * 2 : 1; mitten(g, p.x + (c.x - p.x) * e, p.y + (c.y - p.y) * e + 16, k < 0.5); }
      }
    }
    if (this.hint.show && this.phase === 'brush') { // the mitten rubs back and forth over the first clump
      const c = this.clumps.find((c) => c.fall < 0); if (c) { const p = this.clumpScr(c); mitten(g, p.x + Math.sin(this.t * 7) * 26, p.y + 16, true); }
    }
  }

  /** a wooden grooming brush under the finger */
  private brush(x: number, y: number) {
    const g = this.g; g.save(); g.translate(x, y - 6); g.rotate(-0.35);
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
