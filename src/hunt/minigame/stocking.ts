// Fill a stocking: by the fire, three little gifts wait on the mantel (a wrapped box, a candy cane, a felt bear); drag
// each into the knitted stocking that swings on its brass hook. The mouth tilts with the swing, so you let go when it
// is under the gift. A gift let go anywhere else tumbles onto the hearth (a slip) and hops back onto the mantel; let go
// right where it sat, it just goes back quietly. A 3D close-up on the Closeup stage; only the soft rings and the
// first-time felt mitten are drawn over it. No words.
import * as THREE from 'three';
import { inMouth } from './judge.ts';
import { Closeup } from './closeup.ts';
import { MAKERS, type MgCtx, type Minigame } from './host.ts';
import { firstTime, mitten } from './paper.ts';
import { canvas, feltMat, feltNormal, glowSprite, knitNormal, planks, rbox, rng, tex } from './props.ts';

const TAU = Math.PI * 2;
/** gifts are dragged on this plane, in front of the stocking so one held over it is never hidden behind it */
const DRAG_Z = 0.42, SHELF_Y = 1.2, HOOK = new THREE.Vector3(0.45, 1.1, 0.24), FLOOR = 0.09;
type Kind = 'box' | 'cane' | 'bear';
interface Gift { kind: Kind; g: THREE.Group; home: THREE.Vector3; state: 'shelf' | 'drag' | 'fall' | 'in'; t: number; vel: THREE.Vector3; spin: THREE.Vector3; slot: number }

/** bricks: warm reds with pale mortar, a little soot and wear */
function bricks(rx: number, ry: number) {
  const n = 512, [c, g] = canvas(n), r = rng(21), bw = n / 4, bh = n / 8;
  g.fillStyle = '#cdbba2'; g.fillRect(0, 0, n, n);
  for (let row = 0; row < 8; row++) for (let k = -1; k < 5; k++) {
    const x = k * bw + (row % 2 ? bw / 2 : 0), y = row * bh, l = 30 + r() * 10, h = 8 + r() * 10;
    g.fillStyle = `hsl(${h},${48 + r() * 12}%,${l}%)`; g.beginPath(); g.roundRect(x + 4, y + 4, bw - 8, bh - 8, 6); g.fill();
    for (let s = 0; s < 40; s++) { g.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,220,200'},${0.05 + r() * 0.07})`; g.fillRect(x + 6 + r() * (bw - 14), y + 6 + r() * (bh - 14), 2 + r() * 5, 2 + r() * 3); }
  }
  const map = tex(c, true, rx, ry);
  const [hc, hg] = canvas(n); hg.drawImage(c, 0, 0); // the height: mortar low, bricks high
  const id = hg.getImageData(0, 0, n, n), d = id.data;
  for (let i = 0; i < d.length; i += 4) { const v = d[i] > 180 && d[i + 1] > 160 ? 40 : 200; d[i] = d[i + 1] = d[i + 2] = v; }
  hg.putImageData(id, 0, 0); hg.filter = 'blur(3px)'; hg.drawImage(hc, 0, 0);
  return { map, height: hc };
}

/** the stocking's knit colours along its length: red, two cream bands below the cuff, a green heel and a cream toe */
function stockingMap() {
  const [c, g] = canvas(256, 64);
  g.fillStyle = '#c0322b'; g.fillRect(0, 0, 256, 64);
  g.fillStyle = '#f2e9d8'; g.fillRect(26, 0, 14, 64); g.fillRect(52, 0, 14, 64);
  g.fillStyle = '#2f7a43'; g.fillRect(150, 0, 34, 64);
  g.fillStyle = '#f2e9d8'; g.fillRect(222, 0, 34, 64);
  const t = tex(c, true, 1, 1); t.wrapS = THREE.ClampToEdgeWrapping; return t;
}

/** candy-cane stripes */
function caneMap() {
  const [c, g] = canvas(128); g.fillStyle = '#fbf6ee'; g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#d0302b'; for (let i = -2; i < 6; i++) { g.beginPath(); g.moveTo(i * 32, 0); g.lineTo(i * 32 + 16, 0); g.lineTo(i * 32 + 16 + 128, 128); g.lineTo(i * 32 + 128, 128); g.fill(); }
  return tex(c, true, 6, 1);
}

class StockingFill implements Minigame {
  readonly kind = 'stocking' as const;
  private readonly ctx: MgCtx;
  private stage!: Closeup;
  private root: HTMLElement | null = null; private cv!: HTMLCanvasElement; private g!: CanvasRenderingContext2D;
  private w = 0; private h = 0; private dpr = 1; private t = 0; private aimed = 0;
  private gifts: Gift[] = [];
  private held: Gift | null = null; private over = false;
  private pivot!: THREE.Group; private bulge = 0; private tilt = 0;
  private fire!: THREE.PointLight; private flames: THREE.Mesh[] = []; private glows: THREE.Sprite[] = [];
  private hint = firstTime('stocking');
  private readonly V = new THREE.Vector3(); private readonly S = new THREE.Vector2();
  private readonly ray = new THREE.Raycaster(); private readonly ndc = new THREE.Vector2(); private readonly plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -DRAG_Z);

  constructor(ctx: MgCtx) { this.ctx = ctx; }

  mount(el: HTMLElement) {
    this.root = el.closest('#mg'); this.root?.classList.add('three');
    this.stage = new Closeup(this.ctx.renderer); this.stage.fit(el.parentElement ?? el);
    this.room(this.stage.scene); this.stocking(this.stage.scene); this.makeGifts(this.stage.scene);
    this.cv = document.createElement('canvas'); this.cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none';
    el.append(this.cv); this.g = this.cv.getContext('2d')!;
    this.cv.addEventListener('pointerdown', this.onDown); this.cv.addEventListener('pointermove', this.onMove);
    this.cv.addEventListener('pointerup', this.onUp); this.cv.addEventListener('pointercancel', this.onUp);
    this.resize();
  }

  /** a brick fireplace with a log fire, a wooden mantel with a pine garland, two candles, a wreath on the chimney
   *  breast and a stone hearth */
  private room(sc: THREE.Scene) {
    sc.background = new THREE.Color(0x1d1410);
    for (const o of sc.children) { const l = o as THREE.HemisphereLight; if (l.isHemisphereLight) { l.intensity = 0.7; l.color.set(0xffdcb8); } }
    this.stage.key.intensity = 1.25; this.stage.key.position.set(-2.2, 4, 4);
    const br = bricks(2, 2), brick = new THREE.MeshStandardMaterial({ map: br.map, roughness: 0.9, bumpMap: tex(br.height, false, 2, 2), bumpScale: 2.5 });
    const wallBr = bricks(4, 3), wallM = new THREE.MeshStandardMaterial({ map: wallBr.map, roughness: 0.92, bumpMap: tex(wallBr.height, false, 4, 3), bumpScale: 2, color: 0xb9a596 });
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(6, 3.6), wallM); wall.position.set(0, 1.8, -0.32); wall.receiveShadow = true; sc.add(wall);
    const add = (m: THREE.Mesh, x: number, y: number, z: number) => { m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; sc.add(m); return m; };
    // the surround: two pillars and a lintel round the opening
    add(rbox(0.6, 1.05, 0.46, 0.03, brick), -0.8, 0.6, -0.08); add(rbox(0.6, 1.05, 0.46, 0.03, brick), 0.8, 0.6, -0.08);
    add(rbox(2.2, 0.26, 0.46, 0.03, brick), 0, 0.98, -0.08);
    const soot = new THREE.MeshStandardMaterial({ color: 0x1a110d, roughness: 1 });
    add(new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.86, 0.05), soot), 0, 0.5, -0.29);
    // the hearth: two stone slabs
    const stone = planks({ boards: 3, hue: 25, sat: 10, light: 46, seed: 9 }), stoneM = new THREE.MeshStandardMaterial({ map: stone.map, normalMap: stone.normal, roughness: 0.8 });
    add(rbox(2.6, 0.09, 0.9, 0.025, stoneM), 0, 0.045, 0.12);
    // the floor: wide boards running out into the room, and a red felt rug with a cream border by the hearth
    const boards = planks({ boards: 6, hue: 24, sat: 38, light: 30, seed: 8, rx: 3, ry: 3 }), boardM = new THREE.MeshStandardMaterial({ map: boards.map, normalMap: boards.normal, roughness: 0.75 });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(7, 5).rotateX(-Math.PI / 2), boardM); floor.position.set(0, 0, 2.1); floor.receiveShadow = true; sc.add(floor);
    const rugEdge = add(rbox(2.0, 0.02, 1.0, 0.01, feltMat(0xc9b896, feltNormal(3, 3))), 0, 0.01, 1.2); rugEdge.castShadow = false;
    const rug = add(rbox(1.86, 0.024, 0.86, 0.01, feltMat(0x7e1c20, feltNormal(4, 4))), 0, 0.012, 1.2); rug.castShadow = false;
    // logs and the fire: three flame tongues, an orange light that flickers, a glow
    const bark = new THREE.MeshStandardMaterial({ color: 0x4a2f1f, roughness: 0.95, normalMap: feltNormal(3, 1, 3, 5), normalScale: new THREE.Vector2(1, 1) });
    for (const [x, ry, rz] of [[-0.12, 0.25, 0.08], [0.14, -0.3, -0.06], [0.0, 1.4, 0.0]] as const) {
      const l = add(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.075, 0.62, 18), bark), x, 0.15 + (rz === 0 ? 0.11 : 0), -0.12); l.rotation.set(0, ry, Math.PI / 2 + rz);
    }
    const fm = (c: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(1.4), toneMapped: false, transparent: true, opacity: 0.72, depthWrite: false, blending: THREE.AdditiveBlending });
    for (const [x, h, c] of [[-0.12, 0.26, 0xff5a12], [0.1, 0.22, 0xff6e1a], [0.0, 0.32, 0xff9a30]] as const) {
      const f = new THREE.Mesh(new THREE.ConeGeometry(0.07, h, 18, 1, true), fm(c)); f.position.set(x, 0.24 + h / 2, -0.12); sc.add(f); this.flames.push(f);
    }
    const glow = glowSprite(0xff7a2c, 1.0); glow.position.set(0, 0.4, -0.1); sc.add(glow); this.glows.push(glow);
    this.fire = new THREE.PointLight(0xff8a3c, 1.8, 4, 1.6); this.fire.position.set(0, 0.45, 0.15); sc.add(this.fire);
    // the mantel: a thick wooden shelf with a darker front edge
    const wood = planks({ boards: 2, hue: 26, sat: 42, light: 36, seed: 5, rx: 3, ry: 1 }), woodM = new THREE.MeshStandardMaterial({ map: wood.map, normalMap: wood.normal, roughness: 0.7 });
    add(rbox(2.6, 0.1, 0.5, 0.03, woodM), 0, 1.15, -0.06);
    add(rbox(2.4, 0.06, 0.08, 0.02, woodM), 0, 1.08, 0.15);
    // the garland: a sagging rope of felt pine puffs with red berries and gold beads along the shelf's front
    const pineM = feltMat(0x2e6b3c, feltNormal(2, 2)), pine2 = feltMat(0x3d7f48, feltNormal(2, 2)), berry = feltMat(0xc8262a, null, 0.6, 1), gold = new THREE.MeshStandardMaterial({ color: 0xe0b048, metalness: 0.85, roughness: 0.3 });
    const puff = new THREE.IcosahedronGeometry(0.06, 2), bead = new THREE.SphereGeometry(0.022, 14, 10), r = rng(7);
    for (let i = 0; i <= 44; i++) {
      const u = i / 44, x = -1.25 + u * 2.5, sag = Math.abs(Math.sin(u * Math.PI * 3)) * 0.09;
      const p = add(new THREE.Mesh(puff, i % 2 ? pineM : pine2), x, 1.08 - sag, 0.2); p.rotation.set(r() * 3, r() * 3, r() * 3); p.scale.setScalar(0.85 + r() * 0.35);
      if (i % 5 === 2) add(new THREE.Mesh(bead, i % 10 === 2 ? berry : gold), x + 0.02, 1.06 - sag, 0.26);
    }
    // two candles at the ends of the shelf, flames and a soft glow (no extra lights)
    const wax = new THREE.MeshStandardMaterial({ color: 0xf3e6cc, roughness: 0.55, emissive: 0x4a2a10, emissiveIntensity: 0.25 });
    for (const [x, h] of [[1.05, 0.26], [0.85, 0.18]] as const) {
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, h, 24), wax), x, 1.2 + h / 2, -0.12);
      const f = new THREE.Mesh(new THREE.SphereGeometry(0.018, 12, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.9, 0.8), toneMapped: false }));
      f.scale.set(1, 1.9, 1); f.position.set(x, 1.2 + h + 0.035, -0.12); sc.add(f); this.flames.push(f);
      const gl = glowSprite(0xffb050, 0.32); gl.position.copy(f.position); sc.add(gl); this.glows.push(gl);
    }
    // a wreath on the chimney breast above the shelf
    const wreath = new THREE.Group(); wreath.position.set(-0.3, 1.82, -0.26); wreath.scale.setScalar(0.62); sc.add(wreath);
    wreath.add(new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.085, 20, 56), pineM));
    for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU, b = new THREE.Mesh(bead, i % 3 ? gold : berry); b.scale.setScalar(1.3); b.position.set(Math.cos(a) * 0.27, Math.sin(a) * 0.27, 0.08); wreath.add(b); }
    const bowM = feltMat(0xc0262a, feltNormal(2, 2));
    for (const sg of [-1, 1]) { const loop = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.026, 10, 24), bowM); loop.scale.set(1, 0.6, 0.5); loop.position.set(sg * 0.08, -0.27, 0.1); wreath.add(loop); }
    wreath.traverse((o) => { o.castShadow = true; });
  }

  /** a knitted stocking on a brass hook: a leg bending into a foot (one tube, so no seam), a cream cuff with a rolled
   *  rim, a dark inside so the mouth reads as an opening, and a loop of cord over the hook */
  private stocking(sc: THREE.Scene) {
    const brass = new THREE.MeshStandardMaterial({ color: 0xc89a48, metalness: 0.85, roughness: 0.3 });
    const hook = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.011, 10, 24, Math.PI * 1.3), brass); hook.position.copy(HOOK).add(new THREE.Vector3(0, 0.01, -0.01)); hook.rotation.set(0, Math.PI / 2, -0.6); sc.add(hook);
    const plateM = add0(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.012, 20).rotateX(Math.PI / 2), brass)); plateM.position.set(HOOK.x, HOOK.y + 0.03, 0.19); sc.add(plateM);
    this.pivot = new THREE.Group(); this.pivot.position.copy(HOOK); sc.add(this.pivot);
    const knit = new THREE.MeshPhysicalMaterial({ map: stockingMap(), roughness: 0.95, sheen: 0.8, sheenRoughness: 0.5, sheenColor: new THREE.Color(0.6, 0.5, 0.45), normalMap: knitNormal(8, 3), normalScale: new THREE.Vector2(0.8, 0.8), side: THREE.DoubleSide });
    const path = new THREE.CatmullRomCurve3([[0, -0.12], [0, -0.32], [0.005, -0.5], [-0.04, -0.63], [-0.15, -0.69], [-0.27, -0.68]].map(([x, y]) => new THREE.Vector3(x, y, 0)));
    const leg = new THREE.Mesh(new THREE.TubeGeometry(path, 64, 0.115, 40, false), knit); leg.scale.z = 0.78; leg.castShadow = true; this.pivot.add(leg);
    const toe = new THREE.Mesh(new THREE.SphereGeometry(0.115, 40, 24), knit); toe.position.set(-0.27, -0.68, 0); toe.scale.set(0.75, 1, 0.78); toe.castShadow = true; this.pivot.add(toe);
    const cream = feltMat(0xf4ecdd, feltNormal(3, 3), 0.8);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.13, 0.15, 48, 1, true), cream); cuff.material.side = THREE.DoubleSide; cuff.position.y = -0.09; cuff.scale.z = 0.8; cuff.castShadow = true; this.pivot.add(cuff);
    for (const y of [-0.015, -0.165]) { const rim = new THREE.Mesh(new THREE.TorusGeometry(0.137, 0.022, 14, 48), cream); rim.rotation.x = Math.PI / 2; rim.position.y = y; rim.scale.y = 0.8; this.pivot.add(rim); }
    const inside = new THREE.Mesh(new THREE.CircleGeometry(0.13, 40), new THREE.MeshStandardMaterial({ color: 0x2a0d0a, roughness: 1 })); inside.rotation.x = -Math.PI / 2; inside.position.y = -0.07; inside.scale.y = 0.8; this.pivot.add(inside);
    const cord = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.008, 8, 24), feltMat(0xf4ecdd, null)); cord.position.set(0.1, -0.03, 0); this.pivot.add(cord);
    function add0(m: THREE.Mesh) { m.castShadow = true; return m; }
  }

  private makeGifts(sc: THREE.Scene) {
    const kinds: Kind[] = ['box', 'cane', 'bear'];
    kinds.forEach((kind, i) => {
      const g = kind === 'box' ? this.box() : kind === 'cane' ? this.cane() : this.bear();
      const home = new THREE.Vector3(-0.9 + i * 0.34, SHELF_Y, 0.0);
      g.position.copy(home); g.scale.setScalar(1.3); g.traverse((o) => { o.castShadow = true; }); sc.add(g);
      this.gifts.push({ kind, g, home, state: 'shelf', t: 0, vel: new THREE.Vector3(), spin: new THREE.Vector3(), slot: i });
    });
  }
  /** a felt-wrapped box with a gold ribbon both ways and a bow; origin at its foot */
  private box() {
    const g = new THREE.Group(), felt = feltMat(0x2f7a43, feltNormal(2, 2)), rib = new THREE.MeshStandardMaterial({ color: 0xe2b548, metalness: 0.55, roughness: 0.35 });
    const b = rbox(0.17, 0.15, 0.15, 0.02, felt); b.position.y = 0.075; g.add(b);
    const r1 = rbox(0.035, 0.155, 0.155, 0.006, rib); r1.position.y = 0.075; g.add(r1);
    const r2 = rbox(0.175, 0.155, 0.035, 0.006, rib); r2.position.y = 0.075; g.add(r2);
    for (const sg of [-1, 1]) { const l = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.012, 10, 24), rib); l.position.set(sg * 0.035, 0.17, 0); l.rotation.set(0, 0, sg * 0.5); l.scale.set(1, 0.7, 0.6); g.add(l); }
    return g;
  }
  /** a striped candy cane standing on its foot */
  private cane() {
    const g = new THREE.Group(), pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 8; i++) pts.push(new THREE.Vector3(0, i * 0.024, 0));
    for (let i = 1; i <= 10; i++) { const a = (i / 10) * Math.PI; pts.push(new THREE.Vector3(-0.05 + Math.cos(a) * 0.05, 0.192 + Math.sin(a) * 0.05, 0)); }
    pts.push(new THREE.Vector3(-0.1, 0.17, 0));
    const m = new THREE.MeshStandardMaterial({ map: caneMap(), roughness: 0.3 });
    const c = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.022, 16, false), m); c.position.x = 0.03; g.add(c);
    for (const p of [pts[0], pts[pts.length - 1]]) { const cap = new THREE.Mesh(new THREE.SphereGeometry(0.022, 16, 10), m); cap.position.copy(p).add(c.position); g.add(cap); }
    return g;
  }
  /** a felt bear sitting up: body, head, ears, a cream muzzle, bead eyes and a red scarf */
  private bear() {
    const g = new THREE.Group(), fur = feltMat(0xa8703f, feltNormal(2, 2)), cream = feltMat(0xe8cfa6, null), black = new THREE.MeshStandardMaterial({ color: 0x1d130c, roughness: 0.3 }), red = feltMat(0xc8322b, null);
    const s = (r: number, m: THREE.Material, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) => { const o = new THREE.Mesh(new THREE.SphereGeometry(r, 28, 18), m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); g.add(o); return o; };
    s(0.065, fur, 0, 0.065, 0, 1, 0.95, 0.9);
    s(0.052, fur, 0, 0.165, 0.005);
    for (const sx of [-1, 1]) { s(0.02, fur, sx * 0.04, 0.208, 0); s(0.022, fur, sx * 0.055, 0.03, 0.04, 1, 0.8, 1.2); }
    s(0.024, cream, 0, 0.152, 0.047, 1.2, 0.85, 0.8);
    s(0.009, black, 0, 0.16, 0.066);
    for (const sx of [-1, 1]) s(0.007, black, sx * 0.02, 0.18, 0.046);
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.012, 10, 28), red); scarf.rotation.x = Math.PI / 2; scarf.position.y = 0.118; g.add(scarf);
    return g;
  }

  resume(done: number) { for (let i = 0; i < done && i < this.gifts.length; i++) this.putIn(this.gifts[i], true); }

  resize() {
    this.dpr = Math.min(devicePixelRatio, 2); this.w = this.cv.clientWidth; this.h = this.cv.clientHeight;
    this.cv.width = Math.round(this.w * this.dpr); this.cv.height = Math.round(this.h * this.dpr);
  }

  /** from the front and a little above, as close as keeps the gifts, the stocking's toe and the hearth in the frame */
  private aim() {
    const a = this.stage.aspect; if (Math.abs(a - this.aimed) < 1e-4) return; this.aimed = a;
    const pts = [new THREE.Vector3(-1.0, 1.45, 0), new THREE.Vector3(0.7, 1.45, 0), new THREE.Vector3(-0.1, 0.0, 0.5), new THREE.Vector3(0.75, 0.3, 0.3)];
    this.stage.frame(pts, new THREE.Vector3(0, 0.32, 1), new THREE.Vector3(-0.12, 0.78, 0), 0.88, 0.84);
  }

  private scr(p: THREE.Vector3) { return this.stage.toScreen(p, this.S).clone(); }
  /** the stocking's mouth on screen: centre, size and tilt, a little generous */
  private get mouth() {
    const c = this.scr(this.pivot.localToWorld(this.V.set(0, -0.06, 0))), e = this.scr(this.pivot.localToWorld(this.V.set(0.14, -0.06, 0)));
    const w = Math.max(60, Math.hypot(e.x - c.x, e.y - c.y) * 2.5);
    return { x: c.x, y: c.y - w * 0.12, w, h: w * 0.95, tilt: -this.tilt };
  }
  private giftScr(gf: Gift) { return this.scr(this.V.copy(gf.g.position).setY(gf.g.position.y + 0.12)); }
  private giftR(gf: Gift) { const c = this.giftScr(gf), e = this.scr(this.V.copy(gf.g.position).setY(gf.g.position.y + 0.25)); return Math.max(34, Math.hypot(e.x - c.x, e.y - c.y) * 1.5); }

  /** the pointer on the drag plane */
  private onPlane(x: number, y: number, out: THREE.Vector3) {
    this.ndc.set((x / this.w) * 2 - 1, -(y / this.h) * 2 + 1); this.ray.setFromCamera(this.ndc, this.stage.cam);
    return this.ray.ray.intersectPlane(this.plane, out);
  }

  private onDown = (e: PointerEvent) => {
    if (this.hint.show) { this.hint.show = false; this.hint.seen(); }
    const x = e.offsetX, y = e.offsetY;
    let best: Gift | null = null, bd = Infinity;
    for (const gf of this.gifts) { if (gf.state !== 'shelf') continue; const c = this.giftScr(gf), d = Math.hypot(c.x - x, c.y - y); if (d < this.giftR(gf) && d < bd) { best = gf; bd = d; } }
    if (!best) return;
    try { this.cv.setPointerCapture(e.pointerId); } catch { /* a pointer that is already gone */ }
    this.held = best; best.state = 'drag'; best.t = 0; this.onMove(e);
  };
  private onMove = (e: PointerEvent) => {
    const gf = this.held; if (!gf) return;
    const p = this.onPlane(e.offsetX, e.offsetY, new THREE.Vector3()); if (!p) return;
    gf.g.userData.to = p.setY(p.y - 0.12); // hold it by its middle
    const c = this.scr(this.V.copy(p).setY(p.y + 0.12)); this.over = inMouth(c.x, c.y, this.mouth);
  };
  private onUp = () => {
    const gf = this.held; this.held = null; if (!gf) return;
    const c = this.giftScr(gf);
    if (inMouth(c.x, c.y, this.mouth)) { this.putIn(gf, false); this.ctx.step(true); this.over = false; return; }
    this.over = false;
    if (gf.g.position.distanceTo(gf.home) < 0.22 || c.y < this.scr(this.V.set(0, SHELF_Y, 0)).y + 6) { gf.state = 'shelf'; gf.t = 0; return; } // put back: no harm
    gf.state = 'fall'; gf.t = 0; gf.vel.set((Math.random() - 0.5) * 0.8, 0.6, 0.3); gf.spin.set((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 9);
    this.ctx.step(false);
  };

  /** into the stocking: it joins the stocking (so it swings with it) and settles with its top peeking over the cuff */
  private putIn(gf: Gift, now: boolean) {
    gf.state = 'in'; gf.t = now ? 1 : 0; this.bulge = now ? 0 : 1;
    this.pivot.attach(gf.g);
    gf.g.userData.from = gf.g.position.clone(); gf.g.userData.q0 = gf.g.quaternion.clone(); gf.g.userData.s0 = gf.g.scale.x;
    if (now) this.settle(gf, 1);
  }
  private settle(gf: Gift, k: number) {
    const e = 1 - (1 - k) ** 3, to = this.V.set(-0.07 + gf.slot * 0.07, -0.11 + (gf.slot % 2) * 0.03, (gf.slot - 1) * 0.03);
    gf.g.position.lerpVectors(gf.g.userData.from, to, e).y += Math.sin(Math.min(1, k) * Math.PI) * 0.12;
    gf.g.quaternion.slerpQuaternions(gf.g.userData.q0, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, (gf.slot - 1) * 0.3)), e);
    gf.g.scale.setScalar(THREE.MathUtils.lerp(gf.g.userData.s0, 0.8, e));
  }

  update(dt: number) {
    this.t += dt;
    this.tilt = Math.sin(this.t * 1.5) * 0.28 + Math.sin(this.t * 0.6) * 0.07; // a slow, uneven swing
    this.bulge = Math.max(0, this.bulge - dt * 3);
    this.pivot.rotation.set(Math.sin(this.t * 1.1) * 0.06, 0, this.tilt); this.pivot.scale.setScalar(1 + this.bulge * 0.06);
    for (const gf of this.gifts) {
      gf.t += dt; const o = gf.g;
      if (gf.state === 'shelf') { o.position.lerp(gf.home, Math.min(1, dt * 12)); o.rotation.set(0, 0, 0); o.position.y = gf.home.y + Math.max(0, Math.sin(this.t * 2.2 + gf.slot * 1.4)) * 0.006; }
      else if (gf.state === 'drag') { const to = o.userData.to as THREE.Vector3 | undefined; if (to) o.position.lerp(to, Math.min(1, dt * 22)); o.rotation.set(0, 0, Math.sin(this.t * 10) * 0.06); }
      else if (gf.state === 'fall') { // tumble to the hearth, bounce, then hop back to the mantel
        gf.vel.y -= 7 * dt; o.position.addScaledVector(gf.vel, dt); o.rotation.x += gf.spin.x * dt; o.rotation.y += gf.spin.y * dt; o.rotation.z += gf.spin.z * dt;
        if (o.position.y < FLOOR) { o.position.y = FLOOR; gf.vel.y *= -0.35; gf.vel.x *= 0.6; gf.vel.z *= 0.4; gf.spin.multiplyScalar(0.5); }
        if (gf.t > 1.2) { gf.state = 'shelf'; o.position.copy(gf.home).setY(gf.home.y + 0.25); o.rotation.set(0, 0, 0); }
      } else if (gf.state === 'in' && gf.t < 1) this.settle(gf, Math.min(1, gf.t / 0.35));
    }
    const fl = 1 + Math.sin(this.t * 11) * 0.06 + Math.sin(this.t * 6.3) * 0.08 + Math.sin(this.t * 23) * 0.04;
    this.fire.intensity = 1.8 * fl;
    this.flames.forEach((f, i) => { f.scale.y = (i < 3 ? 1 : 1.9) * (1 + Math.sin(this.t * (9 + i * 3) + i) * 0.12); });
    this.glows[0].scale.setScalar(1.0 * fl);
    this.aim(); this.stage.render(); this.draw();
  }

  private draw() {
    const g = this.g; g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.clearRect(0, 0, this.w, this.h);
    const vg = g.createRadialGradient(this.w * 0.5, this.h * 0.5, Math.min(this.w, this.h) * 0.32, this.w * 0.5, this.h * 0.5, Math.hypot(this.w, this.h) * 0.62);
    vg.addColorStop(0, 'rgba(20,8,4,0)'); vg.addColorStop(1, 'rgba(20,8,4,.5)'); g.fillStyle = vg; g.fillRect(0, 0, this.w, this.h);
    // the stocking's mouth: drop here (bright while a gift is in hand, green when it is right over it)
    const m = this.mouth, pulse = 1 + Math.sin(this.t * 4) * 0.06;
    g.save(); g.translate(m.x, m.y); g.rotate(m.tilt);
    g.strokeStyle = this.over ? 'rgba(130,220,120,.95)' : `rgba(255,244,230,${this.held ? 0.85 : 0.35})`; g.lineWidth = this.over ? 5 : 4;
    g.setLineDash([8, 7]); g.lineDashOffset = -this.t * 20; g.beginPath(); g.ellipse(0, 0, (m.w / 2) * pulse, (m.h / 2) * pulse, 0, 0, TAU); g.stroke(); g.setLineDash([]);
    g.restore();
    // a soft ring round each gift still on the mantel while nothing is held: pick me up
    if (!this.held) for (const gf of this.gifts) {
      if (gf.state !== 'shelf') continue;
      const c = this.giftScr(gf), r = this.giftR(gf) * (0.9 + Math.sin(this.t * 4 + gf.slot) * 0.05);
      g.strokeStyle = 'rgba(255,244,230,.5)'; g.lineWidth = 3; g.setLineDash([6, 6]); g.beginPath(); g.arc(c.x, c.y, r, 0, TAU); g.stroke(); g.setLineDash([]);
    }
    if (this.hint.show) { // the mitten lifts the first gift over to the stocking
      const gf = this.gifts.find((q) => q.state === 'shelf'); if (!gf) return;
      const s = this.giftScr(gf), c = (this.t % 2.4) / 2.4, k = Math.min(1, Math.max(0, (c - 0.15) / 0.6)), e = k * k * (3 - 2 * k);
      const x = s.x + (m.x - s.x) * e, y = s.y + (m.y - s.y) * e - Math.sin(e * Math.PI) * 50;
      mitten(g, x + 8, y + 18, c > 0.12 && c < 0.8);
    }
  }

  dispose() {
    this.cv.removeEventListener('pointerdown', this.onDown); this.cv.removeEventListener('pointermove', this.onMove);
    this.cv.removeEventListener('pointerup', this.onUp); this.cv.removeEventListener('pointercancel', this.onUp);
    this.stage.dispose(); this.root?.classList.remove('three'); this.root = null; this.held = null; this.gifts = [];
  }
}

MAKERS.stocking = (ctx) => new StockingFill(ctx);
