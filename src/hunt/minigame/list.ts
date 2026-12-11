// Nice list: on Santa's desk a note card pinned down names three children; find each on the long parchment scroll (drag
// it, the paper slides between its two rolls) and tick it. Ticking a name that is not on the note is a slip: the name is
// crossed out in red, the bottom roll jumps loose and rolls back with a rattle (the page plays the sound), and you look
// again. A 3D close-up on the Closeup stage (desk, scroll, card, ink pot and quill, a candle); the names and ticks are
// inked onto the paper's own texture. The first time, a felt mitten shows the drag and the tap. No words but the names.
import * as THREE from 'three';
import { FONT } from '../i18n.ts';
import { pickName } from './judge.ts';
import { Closeup } from './closeup.ts';
import { MAKERS, type MgCtx, type Minigame } from './host.ts';
import { firstTime, mitten } from './paper.ts';
import { canvas, feltMat, feltNormal, glowSprite, planks, rbox, rng, tex } from './props.ts';

const POOL: Record<string, string[]> = {
  ko: ['민준', '서연', '도윤', '하은', '지호', '수아', '예준', '지우', '시우', '하린', '주원', '유나', '건우', '채원', '현우', '소율', '우진', '다인'],
  en: ['Mia', 'Leo', 'Ivy', 'Noah', 'Ella', 'Theo', 'Ruby', 'Finn', 'Lily', 'Owen', 'Zoe', 'Jack', 'Ava', 'Max', 'Nora', 'Sam', 'Iris', 'Ben'],
  ja: ['はると', 'ゆい', 'そうた', 'さくら', 'ゆうと', 'ひな', 'れん', 'めい', 'かいと', 'あおい', 'りく', 'こはる', 'そら', 'ゆな', 'いつき', 'みお', 'たいち', 'りん'],
};
const ROWS = 16, WANT = 3;
const INK = '#2b2a4a', RED = '#b8302a';
/** the scroll: paper width and the length showing between the rolls (world), texture px per world unit, row height px */
const PW = 0.8, PL = 1.1, PX = 640, ROW = 72, TOP = 44, TEX_H = TOP + ROWS * ROW + 44, VIS = PL * PX, Y0 = 0.012;

interface Row { name: string; tick: number /* 0..1 drawn */; bad: boolean }

class NiceList implements Minigame {
  readonly kind = 'list' as const;
  private readonly ctx: MgCtx;
  private stage!: Closeup;
  private root: HTMLElement | null = null; private cv!: HTMLCanvasElement; private g!: CanvasRenderingContext2D;
  private w = 0; private h = 0; private dpr = 1; private t = 0; private aimed = 0;
  private rows: Row[] = []; private wanted: string[] = [];
  private off = 0; private vel = 0; private drop = 0; private shake = 0; private dirty = true;
  private down: { x: number; y: number; z: number; off: number; at: number; moved: number } | null = null;
  private bar: { y0: number; y1: number; x: number } | null = null; private barDrag: { y: number; off: number } | null = null; // the scrollbar beside the paper (screen px)
  private hint = firstTime('list');
  private scroll!: THREE.Group; private paper!: THREE.Mesh; private paperTex!: THREE.CanvasTexture; private pg!: CanvasRenderingContext2D;
  private noteTex!: THREE.CanvasTexture; private ng!: CanvasRenderingContext2D; private note!: THREE.Group;
  private topRoll!: THREE.Group; private botRoll!: THREE.Group; private flame!: THREE.Mesh; private glow!: THREE.Sprite; private candle!: THREE.PointLight;
  private grain!: HTMLCanvasElement;
  private readonly ray = new THREE.Raycaster(); private readonly ndc = new THREE.Vector2();
  private readonly desk = new THREE.Plane(new THREE.Vector3(0, 1, 0), -Y0); private readonly P = new THREE.Vector3();

  constructor(ctx: MgCtx) {
    this.ctx = ctx;
    const lang = document.documentElement.lang in POOL ? document.documentElement.lang : 'en';
    const names = [...POOL[lang]].sort(() => Math.random() - 0.5).slice(0, ROWS);
    this.rows = names.map((name) => ({ name, tick: 0, bad: false }));
    // wanted names sit spread down the scroll; the last is below the fold, so it needs a drag
    const idx = [Math.floor(Math.random() * 5), 6 + Math.floor(Math.random() * 4), 12 + Math.floor(Math.random() * 4)];
    this.wanted = idx.map((i) => names[i]);
  }

  mount(el: HTMLElement) {
    this.root = el.closest('#mg'); this.root?.classList.add('three');
    this.stage = new Closeup(this.ctx.renderer); this.stage.fit(el.parentElement ?? el);
    this.room(this.stage.scene); this.makeScroll(this.stage.scene); this.makeNote(this.stage.scene);
    this.cv = document.createElement('canvas'); this.cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none';
    el.append(this.cv); this.g = this.cv.getContext('2d')!;
    this.cv.addEventListener('pointerdown', this.onDown); this.cv.addEventListener('pointermove', this.onMove); this.cv.addEventListener('wheel', this.onWheel, { passive: false });
    this.cv.addEventListener('pointerup', this.onUp); this.cv.addEventListener('pointercancel', this.onUp);
    this.resize();
  }

  /** a dark oak desk lit by a candle, an ink pot with a quill */
  private room(sc: THREE.Scene) {
    sc.background = new THREE.Color(0x160f0b);
    for (const o of sc.children) { const l = o as THREE.HemisphereLight; if (l.isHemisphereLight) { l.intensity = 0.95; l.color.set(0xffe2bf); } }
    this.stage.key.intensity = 1.35; this.stage.key.position.set(-2.5, 5, 2.5);
    const wood = planks({ boards: 5, hue: 24, sat: 42, light: 30, seed: 6, rx: 2, ry: 2 });
    const desk = new THREE.Mesh(new THREE.PlaneGeometry(8, 8).rotateX(-Math.PI / 2).rotateY(Math.PI / 2), new THREE.MeshStandardMaterial({ map: wood.map, normalMap: wood.normal, roughness: 0.62 }));
    desk.receiveShadow = true; sc.add(desk);
    // the ink pot: dark glass, a brass collar, ink inside; the quill leaning out of it
    const pot = new THREE.Group(); pot.position.set(0.78, 0, -0.62); sc.add(pot);
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x1c2440, roughness: 0.08, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05 });
    const brass = new THREE.MeshStandardMaterial({ color: 0xc89b4a, metalness: 0.85, roughness: 0.32 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.13, 32), glass); body.position.y = 0.065; body.castShadow = true; pot.add(body);
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.066, 0.04, 28), brass); col.position.y = 0.15; col.castShadow = true; pot.add(col);
    const ink = new THREE.Mesh(new THREE.CircleGeometry(0.052, 24).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x090a14, roughness: 0.05 })); ink.position.y = 0.168; pot.add(ink);
    const quill = new THREE.Group(); quill.position.set(0, 0.16, 0); quill.rotation.set(0.25, 0, -0.55); pot.add(quill);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.006, 0.5, 8), new THREE.MeshStandardMaterial({ color: 0xf2ead8, roughness: 0.5 })); shaft.position.y = 0.17; quill.add(shaft);
    const vane = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), feltMat(0xf6efe2, feltNormal(2, 6, 3, 11), 0.8, 1)); vane.scale.set(0.045, 0.2, 0.006); vane.position.set(0.018, 0.27, 0); vane.rotation.z = -0.08; vane.castShadow = true; quill.add(vane);
    // the candle: a cream pillar in a brass dish, a flame and its warm light
    const cdl = new THREE.Group(); cdl.position.set(-0.85, 0, -0.75); sc.add(cdl);
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.11, 0.025, 32), brass); dish.position.y = 0.0125; dish.castShadow = true; cdl.add(dish);
    const wax = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.062, 0.26, 28), new THREE.MeshStandardMaterial({ color: 0xf3e7cc, roughness: 0.55, emissive: 0x4a2a10, emissiveIntensity: 0.25 })); wax.position.y = 0.155; wax.castShadow = true; cdl.add(wax);
    this.flame = new THREE.Mesh(new THREE.SphereGeometry(0.022, 16, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc46a).multiplyScalar(1.6), toneMapped: false }));
    this.flame.scale.set(1, 1.9, 1); this.flame.position.y = 0.32; cdl.add(this.flame);
    this.glow = glowSprite(0xffa040, 0.5); this.glow.position.y = 0.33; cdl.add(this.glow);
    this.candle = new THREE.PointLight(0xffb066, 1.4, 3.2, 1.6); this.candle.position.set(0, 0.42, 0); cdl.add(this.candle);
  }

  /** the parchment: a flat sheet between two wooden rolls with red knobs; its texture is the whole list, and only the
   *  part between the rolls shows (texture offset = how far it has been pulled) */
  private makeScroll(sc: THREE.Scene) {
    this.scroll = new THREE.Group(); sc.add(this.scroll);
    const [c, g] = canvas(512, TEX_H); this.pg = g;
    // a parchment grain drawn once and reused under every redraw
    const [gc, gg] = canvas(512, TEX_H), r = rng(21); this.grain = gc;
    gg.fillStyle = '#f4e7c5'; gg.fillRect(0, 0, 512, TEX_H);
    for (let i = 0; i < 2600; i++) { gg.fillStyle = r() < 0.5 ? `rgba(150,110,60,${r() * 0.08})` : `rgba(255,250,235,${r() * 0.12})`; gg.fillRect(r() * 512, r() * TEX_H, 1 + r() * 3, 1 + r() * 3); }
    const edge = gg.createLinearGradient(0, 0, 512, 0); edge.addColorStop(0, 'rgba(160,110,50,.28)'); edge.addColorStop(0.06, 'rgba(160,110,50,0)'); edge.addColorStop(0.94, 'rgba(160,110,50,0)'); edge.addColorStop(1, 'rgba(160,110,50,.28)');
    gg.fillStyle = edge; gg.fillRect(0, 0, 512, TEX_H);
    this.paperTex = tex(c); this.paperTex.wrapT = THREE.ClampToEdgeWrapping; this.paperTex.repeat.set(1, VIS / TEX_H);
    this.paper = new THREE.Mesh(new THREE.PlaneGeometry(PW, PL).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: this.paperTex, roughness: 0.9, color: 0xe2d5bb }));
    this.paper.position.y = Y0; this.paper.receiveShadow = true; this.scroll.add(this.paper);
    const under = new THREE.Mesh(new THREE.BoxGeometry(PW, 0.008, PL), new THREE.MeshStandardMaterial({ color: 0xd9c49a, roughness: 0.9 })); under.position.y = Y0 - 0.005; under.castShadow = true; this.scroll.add(under);
    const rollTex = tex(gc); rollTex.repeat.set(1, 0.15);
    const rollM = new THREE.MeshStandardMaterial({ map: rollTex, roughness: 0.9, color: 0xd6c8ab }), rod = new THREE.MeshStandardMaterial({ color: 0x6b3a1e, roughness: 0.45 }), knob = new THREE.MeshStandardMaterial({ color: 0xb8302a, roughness: 0.35, metalness: 0.1 });
    const roll = () => {
      const grp = new THREE.Group();
      const paperRoll = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, PW, 32).rotateZ(Math.PI / 2), rollM); paperRoll.castShadow = true; grp.add(paperRoll);
      for (const sx of [-1, 1]) {
        const end = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.05, 20).rotateZ(Math.PI / 2), rod); end.position.x = sx * (PW / 2 + 0.025); end.castShadow = true; grp.add(end);
        const k = new THREE.Mesh(new THREE.SphereGeometry(0.042, 24, 16), knob); k.scale.set(0.8, 1, 1); k.position.x = sx * (PW / 2 + 0.07); k.castShadow = true; grp.add(k);
      }
      grp.position.y = 0.05; this.scroll.add(grp); return grp;
    };
    this.topRoll = roll(); this.topRoll.position.z = -PL / 2 - 0.02;
    this.botRoll = roll(); this.botRoll.position.z = PL / 2 + 0.02;
  }

  /** the note: a cream card with the three names, pinned with a red pin, a little askew */
  private makeNote(sc: THREE.Scene) {
    this.note = new THREE.Group(); sc.add(this.note);
    const [c, g] = canvas(512, 384); this.ng = g; this.noteTex = tex(c);
    const card = rbox(0.62, 0.012, 0.46, 0.005, new THREE.MeshStandardMaterial({ color: 0xead9b4, roughness: 0.9 })); card.position.y = 0.006; card.castShadow = card.receiveShadow = true; this.note.add(card);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.45).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: this.noteTex, roughness: 0.9, color: 0xe2d5bb })); face.position.y = 0.0125; face.receiveShadow = true; this.note.add(face);
    const pin = new THREE.Mesh(new THREE.SphereGeometry(0.026, 20, 14), new THREE.MeshStandardMaterial({ color: 0xc8322b, roughness: 0.3 })); pin.position.set(0, 0.04, -0.19); pin.castShadow = true; this.note.add(pin);
    const needle = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.03, 6), new THREE.MeshStandardMaterial({ color: 0xbfbfbf, metalness: 0.9, roughness: 0.3 })); needle.position.set(0, 0.02, -0.19); this.note.add(needle);
  }

  resume(done: number) {
    for (let i = 0; i < done && i < WANT; i++) { const r = this.rows.find((r) => r.name === this.wanted[i])!; r.tick = 1; }
    this.dirty = true;
  }

  resize() {
    this.dpr = Math.min(devicePixelRatio, 2); this.w = this.cv.clientWidth; this.h = this.cv.clientHeight;
    this.cv.width = Math.round(this.w * this.dpr); this.cv.height = Math.round(this.h * this.dpr);
  }

  /** wide: the card left of the scroll; tall: the card above it. Then the camera, from above and a little in front */
  private aim() {
    const a = this.stage.aspect; if (Math.abs(a - this.aimed) < 1e-4) return; this.aimed = a;
    const wide = a > 1.05;
    if (wide) { this.scroll.position.set(0.32, 0, 0); this.note.position.set(-0.5, 0, -0.18); this.note.rotation.y = 0.07; }
    else { this.scroll.position.set(0, 0, 0.3); this.note.position.set(-0.05, 0, -0.62); this.note.rotation.y = 0.04; }
    const s = this.scroll.position, n = this.note.position, V = (x: number, z: number) => new THREE.Vector3(x, 0.05, z);
    const pts = [V(s.x - PW / 2 - 0.1, s.z - PL / 2 - 0.06), V(s.x + PW / 2 + 0.1, s.z - PL / 2 - 0.06), V(s.x - PW / 2 - 0.1, s.z + PL / 2 + 0.07), V(s.x + PW / 2 + 0.1, s.z + PL / 2 + 0.07),
      V(n.x - 0.32, n.z - 0.24), V(n.x + 0.32, n.z - 0.24)];
    const look = new THREE.Vector3(wide ? -0.05 : 0, 0, wide ? 0 : -0.05);
    this.stage.frame(pts, new THREE.Vector3(0, 2.4, 1), look, 0.94, 0.9);
  }

  // ---- input: drag the paper, tap a name ----

  /** where the pointer meets the desk */
  private onDesk(x: number, y: number) {
    this.ndc.set((x / this.w) * 2 - 1, -(y / this.h) * 2 + 1); this.ray.setFromCamera(this.ndc, this.stage.cam);
    return this.ray.ray.intersectPlane(this.desk, this.P);
  }
  private get maxOff() { return TEX_H - VIS; }
  private clamp() { this.off = Math.max(0, Math.min(this.maxOff, this.off)); }

  private onWheel = (e: WheelEvent) => { e.preventDefault(); this.vel = 0; this.off += e.deltaY * (e.deltaMode ? 40 : 1); this.clamp(); };
  private onDown = (e: PointerEvent) => {
    if (this.hint.show) { this.hint.show = false; this.hint.seen(); }
    const b = this.bar;
    if (b && Math.abs(e.offsetX - b.x) < 26 && e.offsetY > b.y0 - 16 && e.offsetY < b.y1 + 16) { // on the scrollbar: drag the thumb (or jump to where it was hit)
      try { this.cv.setPointerCapture(e.pointerId); } catch { /* gone */ } this.vel = 0;
      const th = this.thumb(); if (e.offsetY < th.a || e.offsetY > th.b) { this.off += ((e.offsetY - (th.a + th.b) / 2) / (b.y1 - b.y0 - (th.b - th.a))) * this.maxOff; this.clamp(); }
      this.barDrag = { y: e.offsetY, off: this.off }; return;
    }
    const p = this.onDesk(e.offsetX, e.offsetY); if (!p) return;
    try { this.cv.setPointerCapture(e.pointerId); } catch { /* a pointer that is already gone */ } this.vel = 0;
    this.down = { x: e.offsetX, y: e.offsetY, z: p.z, off: this.off, at: performance.now(), moved: 0 };
  };
  private onMove = (e: PointerEvent) => {
    const bd = this.barDrag, b = this.bar;
    if (bd && b) { const th = this.thumb(); this.off = bd.off + ((e.offsetY - bd.y) / Math.max(1, b.y1 - b.y0 - (th.b - th.a))) * this.maxOff; this.clamp(); return; }
    const d = this.down; if (!d) return;
    d.moved = Math.max(d.moved, Math.hypot(e.offsetX - d.x, e.offsetY - d.y));
    const p = this.onDesk(e.offsetX, e.offsetY); if (!p) return;
    const before = this.off; this.off = d.off - (p.z - d.z) * PX; this.clamp(); this.vel = (this.off - before) * 60; // the paper follows the finger
  };
  private onUp = (e: PointerEvent) => {
    if (this.barDrag) { this.barDrag = null; return; }
    const d = this.down; this.down = null; if (!d) return;
    if (d.moved < 10 && performance.now() - d.at < 500) this.tap(e.offsetX, e.offsetY); else this.vel = Math.max(-1600, Math.min(1600, this.vel));
  };

  private tap(x: number, y: number) {
    this.ndc.set((x / this.w) * 2 - 1, -(y / this.h) * 2 + 1); this.ray.setFromCamera(this.ndc, this.stage.cam);
    const hit = this.ray.intersectObject(this.paper)[0]; if (!hit?.uv) return;
    const v = this.paperTex.offset.y + hit.uv.y * this.paperTex.repeat.y, py = (1 - v) * TEX_H;
    const k = Math.floor((py - TOP) / ROW), r = this.rows[k];
    if (!r || r.tick > 0 || r.bad) return;
    if (pickName(this.wanted, r.name)) { r.tick = 0.01; this.ctx.step(true); }
    else { r.bad = true; this.drop = 1; this.shake = 1; this.ctx.step(false); }
    this.dirty = true;
  }

  update(dt: number) {
    this.t += dt;
    if (!this.down && Math.abs(this.vel) > 5) { this.off += this.vel * dt; this.vel *= Math.exp(-dt * 5); this.clamp(); }
    for (const r of this.rows) if (r.tick > 0 && r.tick < 1) { r.tick = Math.min(1, r.tick + dt * 5); this.dirty = true; }
    this.drop = Math.max(0, this.drop - dt * 1.4); this.shake = Math.max(0, this.shake - dt * 2.5);
    if (this.dirty) { this.dirty = false; this.inkPaper(); this.inkNote(); }
    this.paperTex.offset.y = 1 - this.paperTex.repeat.y - this.off / TEX_H;
    // the rolls turn as the paper runs; the bottom one jumps loose on a slip and rolls back
    this.topRoll.rotation.x = this.off / (0.05 * PX); this.botRoll.rotation.x = this.off / (0.05 * PX) + this.drop * 6;
    const j = Math.sin(this.drop * Math.PI); this.botRoll.position.set(0, 0.05 + j * 0.06, PL / 2 + 0.02 + j * 0.16);
    this.scroll.rotation.y = Math.sin(this.t * 40) * 0.012 * this.shake;
    const fl = 1 + Math.sin(this.t * 13) * 0.06 + Math.sin(this.t * 31) * 0.04;
    this.candle.intensity = 1.4 * fl; this.flame.scale.set(1, 1.9 * fl, 1); this.glow.scale.setScalar(0.5 * fl);
    this.aim(); this.stage.render(); this.draw();
  }

  // ---- ink ----

  /** the whole list onto the paper texture: faint rules, each name in ink, a box with a red tick, a wrong name struck */
  private inkPaper() {
    const g = this.pg; g.drawImage(this.grain, 0, 0);
    g.strokeStyle = RED; g.globalAlpha = 0.55; g.lineWidth = 3; g.beginPath(); g.moveTo(28, TOP - 14); g.lineTo(484, TOP - 14); g.moveTo(28, TOP - 8); g.lineTo(484, TOP - 8); g.stroke(); g.globalAlpha = 1;
    g.font = `700 38px ${FONT}`; g.textBaseline = 'middle';
    this.rows.forEach((r, k) => {
      const y = TOP + k * ROW, mid = y + ROW / 2;
      g.strokeStyle = 'rgba(90,70,120,.22)'; g.lineWidth = 2; g.beginPath(); g.moveTo(28, y + ROW - 2); g.lineTo(484, y + ROW - 2); g.stroke();
      g.fillStyle = INK; g.fillText(r.name, 52, mid + 2);
      this.box(g, 420, mid - 18, 34, r.tick);
      if (r.bad) { g.strokeStyle = RED; g.lineWidth = 5; g.lineCap = 'round'; const tw = g.measureText(r.name).width; g.beginPath(); g.moveTo(42, mid + 6); g.lineTo(62 + tw, mid - 4); g.stroke(); }
    });
    this.paperTex.needsUpdate = true;
  }

  /** the card: the three names to find, each with a box that is ticked once found */
  private inkNote() {
    const g = this.ng; g.fillStyle = '#f6ebcf'; g.fillRect(0, 0, 512, 384);
    g.strokeStyle = 'rgba(184,48,42,.5)'; g.lineWidth = 6; g.strokeRect(14, 14, 484, 356);
    g.font = `900 52px ${FONT}`; g.textBaseline = 'middle';
    this.wanted.forEach((name, k) => {
      const y = 110 + k * 92, found = this.rows.find((r) => r.name === name)!.tick;
      this.box(g, 56, y - 24, 46, found);
      g.fillStyle = INK; g.fillText(name, 132, y + 2);
      g.strokeStyle = 'rgba(90,70,120,.3)'; g.lineWidth = 2; g.beginPath(); g.moveTo(40, y + 40); g.lineTo(472, y + 40); g.stroke();
    });
    this.noteTex.needsUpdate = true;
  }

  /** a hand-drawn tick box; tick 0..1 draws the check stroke */
  private box(g: CanvasRenderingContext2D, x: number, y: number, s: number, tick: number) {
    g.strokeStyle = INK; g.lineWidth = 3; g.lineJoin = 'round'; g.strokeRect(x, y, s, s);
    if (tick <= 0) return;
    g.strokeStyle = RED; g.lineWidth = 6; g.lineCap = 'round'; g.beginPath();
    const a = Math.min(1, tick * 2), b = Math.max(0, tick * 2 - 1);
    g.moveTo(x + s * 0.1, y + s * 0.5); g.lineTo(x + s * (0.1 + 0.3 * a), y + s * (0.5 + 0.35 * a));
    if (b > 0) g.lineTo(x + s * (0.4 + 0.75 * b), y + s * (0.85 - 1.05 * b));
    g.stroke();
  }

  // ---- overlay: a soft vignette and the first-time mitten ----

  private draw() {
    const g = this.g; g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.clearRect(0, 0, this.w, this.h);
    const vg = g.createRadialGradient(this.w * 0.5, this.h * 0.5, Math.min(this.w, this.h) * 0.35, this.w * 0.5, this.h * 0.5, Math.hypot(this.w, this.h) * 0.62);
    vg.addColorStop(0, 'rgba(20,8,4,0)'); vg.addColorStop(1, 'rgba(20,8,4,.45)'); g.fillStyle = vg; g.fillRect(0, 0, this.w, this.h);
    this.drawBar(g);
    if (!this.hint.show) return;
    // the mitten drags the paper up, then taps a row, over and over until you touch
    const s = this.scroll.position, top = this.stage.toScreen(new THREE.Vector3(s.x + 0.1, Y0, s.z - PL * 0.25)), bot = this.stage.toScreen(new THREE.Vector3(s.x + 0.1, Y0, s.z + PL * 0.3));
    const c = (this.t % 3.2) / 3.2; let x = bot.x, y: number, press = false;
    if (c < 0.45) { const k = c / 0.45; y = bot.y + (top.y - bot.y) * k; press = true; }
    else if (c < 0.7) { const k = (c - 0.45) / 0.25; y = top.y + (bot.y - top.y) * 0.4 * k; x -= 30 * k; }
    else { y = top.y + (bot.y - top.y) * 0.4; x -= 30; press = c > 0.8 && c < 0.88; }
    mitten(g, x, y, press);
  }

  /** the thumb's top and bottom on the bar (screen px): its length is how much of the list shows */
  private thumb() {
    const b = this.bar!, len = Math.max(34, (b.y1 - b.y0) * (VIS / TEX_H)), a = b.y0 + (b.y1 - b.y0 - len) * (this.off / this.maxOff);
    return { a, b: a + len };
  }
  /** a felt-and-wood scrollbar right of the paper, from roll to roll: the list is longer than what shows */
  private drawBar(g: CanvasRenderingContext2D) {
    const s = this.scroll.position, top = this.stage.toScreen(new THREE.Vector3(s.x + PW / 2 + 0.09, Y0, s.z - PL / 2 + 0.06)), bot = this.stage.toScreen(new THREE.Vector3(s.x + PW / 2 + 0.09, Y0, s.z + PL / 2 - 0.06));
    this.bar = { x: (top.x + bot.x) / 2, y0: top.y, y1: bot.y };
    const b = this.bar, th = this.thumb(), w = 22;
    g.fillStyle = 'rgba(40,22,10,.55)'; g.beginPath(); g.roundRect(b.x - w / 2, b.y0, w, b.y1 - b.y0, w / 2); g.fill();
    g.strokeStyle = 'rgba(255,236,200,.35)'; g.lineWidth = 1.5; g.stroke();
    const hot = !!this.barDrag;
    g.fillStyle = hot ? '#ffe3a3' : '#f3d08a'; g.beginPath(); g.roundRect(b.x - w / 2 + 2, th.a + 2, w - 4, th.b - th.a - 4, (w - 4) / 2); g.fill();
    g.strokeStyle = '#8a5a2b'; g.lineWidth = 2; g.stroke();
    // little arrows at the ends, dim when there is no more that way
    const arrow = (y: number, dir: number, on: boolean) => { g.fillStyle = on ? 'rgba(255,236,200,.95)' : 'rgba(255,236,200,.3)'; g.beginPath(); g.moveTo(b.x - 10, y + dir * 5); g.lineTo(b.x + 10, y + dir * 5); g.lineTo(b.x, y - dir * 7); g.closePath(); g.fill(); };
    arrow(b.y0 - 15, 1, this.off > 1); arrow(b.y1 + 15, -1, this.off < this.maxOff - 1);
  }

  dispose() {
    this.cv.removeEventListener('wheel', this.onWheel);
    this.cv.removeEventListener('pointerdown', this.onDown); this.cv.removeEventListener('pointermove', this.onMove);
    this.cv.removeEventListener('pointerup', this.onUp); this.cv.removeEventListener('pointercancel', this.onUp);
    this.stage.dispose(); this.root?.classList.remove('three'); this.root = null; this.cv.width = this.cv.height = 0;
  }
}

MAKERS.list = (ctx) => new NiceList(ctx);
