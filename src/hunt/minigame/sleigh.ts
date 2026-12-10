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
import { addFur, coverBackground, dentNormal, feltMat, feltNormal, lantern, nightSky, pine, planks, plaid, rbox, rng, rust, snowField, wrapNormal } from './props.ts';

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
  private aimed = 0; private lamp!: ReturnType<typeof lantern>;
  private readonly C = new THREE.Vector3(0.5, 0.2, -0.05); private readonly V = new THREE.Vector3(); private readonly S = new THREE.Vector2();

  constructor(ctx: MgCtx) { this.ctx = ctx; }

  mount(el: HTMLElement) {
    this.root = el.closest('#mg'); this.root?.classList.add('three');
    this.stage = new Closeup(this.ctx.renderer); this.stage.fit(el.parentElement ?? el);
    const sc = this.stage.scene;
    const sleigh = sleighBody(true); sc.add(sleigh);
    this.dress(sleigh); this.yard(sc);
    // brackets and bolts on the three posts of the near runner: worn, rusty iron plates, steel bolts
    const rs = rust(1, 1), iron = new THREE.MeshStandardMaterial({ map: rs.map, normalMap: rs.normal, metalness: 0.55, roughness: 0.62 });
    const steel = new THREE.MeshStandardMaterial({ color: 0xc9ced4, metalness: 0.9, roughness: 0.32, normalMap: dentNormal(1, 1, 0.8), normalScale: new THREE.Vector2(0.3, 0.3) });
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

  /** felt fibres on the body, a yarn-wrapped gold runner, shell fur on the cream rim, a holly patch on the side and a
   *  tartan blanket thrown over the back */
  private dress(sleigh: THREE.Group) {
    const fn = feltNormal(4, 4), wrapped = new THREE.MeshStandardMaterial({ color: 0xdcaa44, metalness: 0.7, roughness: 0.38, normalMap: wrapNormal(40, 1), normalScale: new THREE.Vector2(0.7, 0.7) });
    sleigh.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return; const mt = m.material as THREE.MeshPhysicalMaterial;
      if (mt.userData.shared) m.material = wrapped; // the town's shared gold: this close-up gets its own, wrapped in yarn
      else if (mt.isMeshPhysicalMaterial && !mt.normalMap) { mt.normalMap = fn; mt.normalScale.set(0.5, 0.5); }
    });
    addFur(sleigh, 5, 0.022, 170);
    // holly: two felt leaves with pointed edges and three berries, stitched on the near side
    const leaf = new THREE.Shape(); leaf.moveTo(0, 0);
    for (let i = 1; i <= 6; i++) { const t = i / 6; leaf.lineTo(t * 0.2, Math.sin(t * Math.PI) * 0.05 + (i % 2 ? 0.015 : 0)); }
    for (let i = 5; i >= 0; i--) { const t = i / 6; leaf.lineTo(t * 0.2, -Math.sin(t * Math.PI) * 0.05 - (i % 2 ? 0.015 : 0)); }
    const lg = new THREE.ExtrudeGeometry(leaf, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2 }).rotateY(Math.PI / 2);
    const green = feltMat(0x3d7f3a, feltNormal(2, 2)), berry = feltMat(0xc8262a, null, 0.6, 1);
    const holly = new THREE.Group(); holly.position.set(0.6, 0.56, 0.12); this.stage.scene.add(holly);
    for (const a of [0.5, 2.5]) { const l = new THREE.Mesh(lg, green); l.rotation.x = -a; holly.add(l); }
    for (const [y, z] of [[0.02, -0.01], [-0.025, 0.02], [-0.02, -0.035]] as const) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.027, 20, 14), berry); b.position.set(0.02, y, z); holly.add(b); }
    holly.traverse((o) => { o.castShadow = true; });
    // the blanket: over the high back on the near side, hanging down the outside, with a cream fringe
    const tartan = new THREE.MeshPhysicalMaterial({ map: plaid(1.4, 1.4), roughness: 0.95, sheen: 0.8, sheenRoughness: 0.5, sheenColor: new THREE.Color(0.5, 0.4, 0.38), normalMap: feltNormal(3, 3), normalScale: new THREE.Vector2(0.5, 0.5) });
    const bl = new THREE.Group(); bl.position.set(0.5, 1.02, -0.88); bl.rotation.set(0.15, 0, 0); this.stage.scene.add(bl);
    const fold = rbox(0.26, 0.04, 0.34, 0.018, tartan); fold.position.set(-0.02, 0.0, 0); bl.add(fold);
    const drape = rbox(0.04, 0.5, 0.34, 0.018, tartan); drape.position.set(0.12, -0.25, 0); drape.rotation.z = 0.06; bl.add(drape);
    const fr = feltMat(0xf2e6cc, null);
    for (let i = 0; i < 9; i++) { const f = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.005, 0.07, 6), fr); f.position.set(0.135, -0.53, -0.15 + i * 0.0375); bl.add(f); }
    bl.traverse((o) => { o.castShadow = o.receiveShadow = true; });
  }

  /** the yard by the barn at night: snow with drifts round the runners, a red barn wall with a cross-braced door and a
   *  wreath, snowy pines, a moonlit sky; a lantern on the snow by the curl, a felt toolbox and a wrench */
  private yard(sc: THREE.Scene) {
    sc.background = nightSky(0.25, 0.14);
    for (const o of sc.children) { const l = o as THREE.Light; if ((l as THREE.HemisphereLight).isHemisphereLight) { l.intensity = 0.75; (l as THREE.HemisphereLight).color.set(0xb9ccff); } }
    this.stage.key.intensity = 1.1; this.stage.key.color.set(0xdfe8ff); this.stage.key.position.set(2, 5, -2); // the moon, from behind and above
    sc.add(snowField(9, 4, [[0.62, 0.2, 0.5, 0.05], [0.62, -1.1, 0.45, 0.07], [-0.6, 0.2, 0.6, 0.06], [1.6, -1.8, 0.9, 0.12], [-1.4, 1.8, 1, 0.1]]).translateY(-0.07));
    // the barn: red vertical boards, white trim, a cross-braced door, snow on the eave, a wreath with a bow
    const red = planks({ boards: 8, hue: 2, sat: 58, light: 33, rx: 2, ry: 1, seed: 4 }); red.map.center.set(0.5, 0.5); red.map.rotation = Math.PI / 2; red.normal.center.set(0.5, 0.5); red.normal.rotation = Math.PI / 2;
    const redM = new THREE.MeshStandardMaterial({ map: red.map, normalMap: red.normal, roughness: 0.85 });
    const white = planks({ boards: 1, hue: 38, sat: 30, light: 86, seed: 6 }), whiteM = new THREE.MeshStandardMaterial({ map: white.map, normalMap: white.normal, roughness: 0.8 });
    const barn = new THREE.Group(); barn.position.set(-2.6, 0, -3.3); barn.rotation.y = -0.4; // off to the back, so the red sleigh stands against the sky and pines sc.add(barn);
    const wall = new THREE.Mesh(new THREE.BoxGeometry(0.12, 3.6, 5.2), redM); wall.position.y = 1.7; barn.add(wall);
    const add = (m: THREE.Mesh, x: number, y: number, z: number, rx = 0) => { m.position.set(x, y, z); m.rotation.x = rx; m.castShadow = m.receiveShadow = true; barn.add(m); return m; };
    const dz = 0.9, DW = 1.5, DH = 2.3; // the door: a frame, the cross brace
    for (const [y, z, h, w] of [[DH, dz, 0.12, DW + 0.12], [DH / 2, dz - DW / 2, DH, 0.12], [DH / 2, dz + DW / 2, DH, 0.12], [DH / 2, dz, 0.1, DW]] as const) add(rbox(0.06, h, w, 0.02, whiteM), 0.09, y, z);
    for (const [y, rx] of [[DH * 0.25, 1], [DH * 0.75, 1]] as const) for (const sg of [-1, 1]) add(rbox(0.05, 0.1, Math.hypot(DW, DH / 2) - 0.1, 0.02, whiteM), 0.1, y, dz, sg * Math.atan2(DH / 2, DW) * rx);
    const eave = rbox(0.6, 0.14, 5.4, 0.05, new THREE.MeshStandardMaterial({ color: 0xf1f5fb, roughness: 0.8 })); add(eave, 0.2, 3.5, 0);
    const pineM = feltMat(0x2c5a3a, feltNormal(3, 3), 0.8), bowM = feltMat(0xc0262a, feltNormal(2, 2)), goldB = new THREE.MeshStandardMaterial({ color: 0xe0b048, metalness: 0.85, roughness: 0.3 });
    const wreath = new THREE.Group(); wreath.position.set(0.18, DH * 0.72, dz); wreath.rotation.y = Math.PI / 2; barn.add(wreath);
    wreath.add(new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.09, 20, 56), pineM));
    const r = rng(12); for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2, b = new THREE.Mesh(new THREE.SphereGeometry(0.03, 14, 10), i % 3 ? goldB : bowM); b.position.set(Math.cos(a) * 0.3, Math.sin(a) * 0.3, 0.08 + r() * 0.02); wreath.add(b); }
    for (const sg of [-1, 1]) { const loop = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.03, 10, 24), bowM); loop.scale.set(1, 0.6, 0.5); loop.position.set(sg * 0.09, 0.3, 0.1); wreath.add(loop); const tl = rbox(0.05, 0.2, 0.02, 0.01, bowM); tl.position.set(sg * 0.06, 0.16, 0.1); tl.rotation.z = sg * 0.3; wreath.add(tl); }
    // pines and a warm window glow far off
    const needles = feltMat(0x24483a, null), snowM = new THREE.MeshStandardMaterial({ color: 0xf1f5fb, roughness: 0.8 });
    for (const [x, z, h] of [[-2.6, 1.6, 2.6], [-3.6, 0.2, 3.2], [-2.4, -1.3, 2.4], [-4.6, 2.8, 3.4], [0.6, -5.6, 3.4], [-5, -1.6, 3]] as const) { const p = pine(h, needles, snowM); p.position.set(x, -0.05, z); sc.add(p); }
    // the lantern by the curl, its glow warming the gold
    const lamp = lantern(0.8, 3.5); lamp.g.position.set(1.45, 0.38, 1.35); sc.add(lamp.g); this.lamp = lamp;
    // a felt toolbox (open, a wooden handle, nuts inside) and a wrench in the snow
    const box = new THREE.Group(); box.position.set(1.7, -0.04, -0.95); box.rotation.y = 0.35; sc.add(box);
    const boxM = feltMat(0xb3241f, feltNormal(3, 3)), wood = planks({ boards: 2, hue: 28, sat: 40, light: 40, seed: 3 }), woodM = new THREE.MeshStandardMaterial({ map: wood.map, roughness: 0.8 });
    for (const [x, z, w, d] of [[0, -0.15, 0.5, 0.03], [0, 0.15, 0.5, 0.03], [-0.235, 0, 0.03, 0.3], [0.235, 0, 0.03, 0.3]] as const) { const b = rbox(w, 0.2, d, 0.012, boxM); b.position.set(x, 0.1, z); box.add(b); }
    const fl = rbox(0.47, 0.03, 0.28, 0.01, boxM); fl.position.y = 0.02; box.add(fl);
    for (const x of [-0.235, 0.235]) { const p = rbox(0.03, 0.18, 0.05, 0.01, woodM); p.position.set(x, 0.28, 0); box.add(p); }
    const hd = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.5, 14).rotateZ(Math.PI / 2), woodM); hd.position.y = 0.35; box.add(hd);
    const nut = new THREE.CylinderGeometry(0.03, 0.03, 0.022, 6), nutM = new THREE.MeshStandardMaterial({ color: 0x9aa1aa, metalness: 0.85, roughness: 0.4 });
    for (let i = 0; i < 6; i++) { const n = new THREE.Mesh(nut, nutM); n.position.set(-0.15 + (i % 3) * 0.07, 0.06 + Math.floor(i / 3) * 0.02, -0.04 + (i % 2) * 0.06); n.rotation.set(r() * 0.6, r() * 2, r() * 0.6); box.add(n); }
    box.traverse((o) => { o.castShadow = o.receiveShadow = true; });
    const ws = new THREE.Shape(); ws.absarc(0, 0, 0.06, 0.6, Math.PI * 2 - 0.6, false); ws.lineTo(0.09, -0.02); ws.lineTo(0.09, 0.02); ws.closePath();
    const hole = new THREE.Path(); hole.absarc(0.44, 0, 0.025, 0, Math.PI * 2, true);
    const body = new THREE.Shape(); body.moveTo(0.05, -0.025); body.lineTo(0.42, -0.025); body.absarc(0.44, 0, 0.045, -Math.PI / 2, Math.PI / 2, false); body.lineTo(0.05, 0.025); body.closePath(); body.holes.push(hole);
    const wgeo = new THREE.ExtrudeGeometry([ws, body], { depth: 0.015, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.005, bevelSegments: 2 }).rotateX(-Math.PI / 2);
    const wrench = new THREE.Mesh(wgeo, new THREE.MeshStandardMaterial({ color: 0x8d949c, metalness: 0.85, roughness: 0.42, normalMap: dentNormal(4, 4), normalScale: new THREE.Vector2(0.3, 0.3) }));
    wrench.position.set(1.55, -0.03, 0.35); wrench.rotation.y = 2.5; wrench.castShadow = true; sc.add(wrench);
  }

  resume(done: number) { for (let i = 0; i < done && i < this.bolts.length; i++) { const b = this.bolts[i]; b.state = 'tight'; b.turned = b.target; } }

  resize() {
    this.dpr = Math.min(devicePixelRatio, 2); this.w = this.cv.clientWidth; this.h = this.cv.clientHeight;
    this.cv.width = Math.round(this.w * this.dpr); this.cv.height = Math.round(this.h * this.dpr);
  }

  /** a wide window: side-on, a little from the front and above, with the curl in the frame. A tall one: looking along the
   *  runner from in front of the curl, so the three bolts climb up the screen big enough to grab. Either way as close as
   *  keeps every bolt and its ring in the frame */
  private aim() {
    const a = this.stage.aspect; if (Math.abs(a - this.aimed) < 1e-4) return; this.aimed = a; // only when the window changes shape
    const tall = THREE.MathUtils.clamp((1.1 - a) / 0.45, 0, 1);
    const dir = this.V.set(1, 0.24 + 0.36 * tall, 0.42 + 0.9 * tall).normalize().clone(), look = this.C.set(0.55, 0.22 + 0.08 * tall, 0.15 - 0.1 * tall);
    const pts = this.bolts.flatMap((b) => [-1, 1].flatMap((s) => [new THREE.Vector3(0.6, 0.08 + s * 0.28, b.root.position.z), new THREE.Vector3(0.6, 0.08, b.root.position.z + s * 0.28)]));
    if (tall < 0.5) pts.push(new THREE.Vector3(0.5, 0.8, 1.65)); // the curl
    this.stage.frame(pts, dir, look);
    coverBackground(this.stage.scene.background as THREE.Texture, a, 0.25);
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
    const fl = 1 + Math.sin(this.t * 13) * 0.04 + Math.sin(this.t * 7.3) * 0.05; this.lamp.light.intensity = 3.5 * fl; this.lamp.flame.scale.set(1, 1.8 * fl, 1);
    this.aim(); this.stage.render(); this.draw();
  }

  private draw() {
    const g = this.g, U = this.dpr;
    g.setTransform(U, 0, 0, U, 0, 0); g.clearRect(0, 0, this.w, this.h);
    const vg = g.createRadialGradient(this.w * 0.5, this.h * 0.45, Math.min(this.w, this.h) * 0.3, this.w * 0.5, this.h * 0.5, Math.hypot(this.w, this.h) * 0.62);
    vg.addColorStop(0, 'rgba(8,14,32,0)'); vg.addColorStop(1, 'rgba(8,14,32,.5)'); g.fillStyle = vg; g.fillRect(0, 0, this.w, this.h); // night falls off at the corners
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
