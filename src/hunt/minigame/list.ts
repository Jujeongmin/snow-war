// Nice list: a note pinned on the board names three children; find each on the long scroll (drag it up and down) and
// tick it. Ticking a name that is not on the note is a slip: the scroll's bottom roll drops and unrolls with a rattle
// (the page plays the sound), the wrong name is crossed out, and you look again. Drawn on a 2D canvas, no words but the
// names. The first time, a felt mitten shows the drag and the tap.
import { FONT } from '../i18n.ts';
import { pickName } from './judge.ts';
import { MAKERS, type MgCtx, type Minigame } from './host.ts';

const POOL: Record<string, string[]> = {
  ko: ['민준', '서연', '도윤', '하은', '지호', '수아', '예준', '지우', '시우', '하린', '주원', '유나', '건우', '채원', '현우', '소율', '우진', '다인'],
  en: ['Mia', 'Leo', 'Ivy', 'Noah', 'Ella', 'Theo', 'Ruby', 'Finn', 'Lily', 'Owen', 'Zoe', 'Jack', 'Ava', 'Max', 'Nora', 'Sam', 'Iris', 'Ben'],
  ja: ['はると', 'ゆい', 'そうた', 'さくら', 'ゆうと', 'ひな', 'れん', 'めい', 'かいと', 'あおい', 'りく', 'こはる', 'そら', 'ゆな', 'いつき', 'みお', 'たいち', 'りん'],
};
const ROWS = 14, WANT = 3, HINT_KEY = 'mg-hint-list';
const INK = '#2b2a4a', RED = '#b8302a';

interface Row { name: string; tick: number /* 0..1 drawn */; bad: boolean }

class NiceList implements Minigame {
  readonly kind = 'list' as const;
  private cv!: HTMLCanvasElement; private g!: CanvasRenderingContext2D;
  private w = 0; private h = 0; private dpr = 1;
  private rows: Row[] = []; private wanted: string[] = [];
  private off = 0; private vel = 0; private drop = 0; private shake = 0; private t = 0;
  private down: { x: number; y: number; off: number; at: number; moved: number } | null = null;
  private hint = !localStorage.getItem(HINT_KEY);
  // layout (CSS px)
  private note = { x: 0, y: 0, w: 0, h: 0 }; private scroll = { x: 0, y: 0, w: 0, h: 0 }; private rowH = 48;

  private readonly ctx: MgCtx;
  constructor(ctx: MgCtx) {
    this.ctx = ctx;
    const lang = document.documentElement.lang in POOL ? document.documentElement.lang : 'en';
    const names = [...POOL[lang]].sort(() => Math.random() - 0.5).slice(0, ROWS);
    this.rows = names.map((name) => ({ name, tick: 0, bad: false }));
    // wanted names sit spread down the scroll, so at least one needs a drag
    const idx = [Math.floor(Math.random() * 4), 5 + Math.floor(Math.random() * 4), 10 + Math.floor(Math.random() * 4)];
    this.wanted = idx.map((i) => names[i]);
  }

  mount(el: HTMLElement) {
    this.cv = document.createElement('canvas'); this.cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none';
    el.append(this.cv); this.g = this.cv.getContext('2d')!;
    this.cv.addEventListener('pointerdown', this.onDown); this.cv.addEventListener('pointermove', this.onMove);
    this.cv.addEventListener('pointerup', this.onUp); this.cv.addEventListener('pointercancel', this.onUp);
    this.resize();
  }

  resume(done: number) {
    for (let i = 0; i < done && i < WANT; i++) { const r = this.rows.find((r) => r.name === this.wanted[i])!; r.tick = 1; }
  }

  resize() {
    // layout size, not getBoundingClientRect: the window opens with a scale animation that would shrink the measure
    const r = { width: this.cv.clientWidth, height: this.cv.clientHeight }; this.dpr = Math.min(devicePixelRatio, 2);
    this.w = r.width; this.h = r.height; this.cv.width = Math.round(r.width * this.dpr); this.cv.height = Math.round(r.height * this.dpr);
    const pad = 18, top = 70; // the close button lives in the top-right corner
    if (this.w > this.h * 1.05) { // side by side
      // the note and the scroll side by side, the pair centred on the board
      const nw = Math.min(280, this.w * 0.28), sw = Math.min(460, this.w * 0.44), x0 = (this.w - nw - 36 - sw) / 2;
      this.note = { x: x0, y: top, w: nw, h: Math.min(40 + WANT * 54, this.h - top - pad) };
      this.scroll = { x: x0 + nw + 36, y: 28, w: sw, h: this.h - 28 - pad - 8 };
    } else { // phone: note on top, scroll below
      this.note = { x: pad, y: top, w: this.w - pad * 2 - 4, h: 132 };
      const sy = this.note.y + this.note.h + 18; this.scroll = { x: pad + 8, y: sy, w: this.w - pad * 2 - 16, h: this.h - sy - pad };
    }
    this.rowH = Math.max(48, Math.min(60, this.scroll.h / 7));
    this.clamp();
  }

  private get inner() { const s = this.scroll; return { x: s.x, y: s.y + 26, w: s.w, h: s.h - 52 }; }
  private get maxOff() { return Math.max(0, ROWS * this.rowH + 20 - this.inner.h); }
  private clamp() { this.off = Math.max(0, Math.min(this.maxOff, this.off)); }

  private onDown = (e: PointerEvent) => {
    this.cv.setPointerCapture(e.pointerId); this.vel = 0;
    this.down = { x: e.offsetX, y: e.offsetY, off: this.off, at: performance.now(), moved: 0 };
    if (this.hint) { this.hint = false; localStorage.setItem(HINT_KEY, '1'); }
  };
  private onMove = (e: PointerEvent) => {
    if (!this.down) return;
    const dy = e.offsetY - this.down.y; this.down.moved = Math.max(this.down.moved, Math.abs(dy), Math.abs(e.offsetX - this.down.x));
    const before = this.off; this.off = this.down.off - dy; this.clamp(); this.vel = (this.off - before) * 60;
  };
  private onUp = (e: PointerEvent) => {
    const d = this.down; this.down = null; if (!d) return;
    if (d.moved < 10 && performance.now() - d.at < 500) this.tap(e.offsetX, e.offsetY); else this.vel = Math.max(-1800, Math.min(1800, this.vel));
  };

  private tap(x: number, y: number) {
    const i = this.inner; if (x < i.x || x > i.x + i.w || y < i.y || y > i.y + i.h) return;
    const k = Math.floor((y - i.y + this.off - 10) / this.rowH), r = this.rows[k];
    if (!r || r.tick > 0 || r.bad) return;
    if (pickName(this.wanted, r.name)) { r.tick = 0.01; this.ctx.step(true); }
    else { r.bad = true; this.drop = 1; this.shake = 1; this.ctx.step(false); }
  }

  update(dt: number) {
    this.t += dt;
    if (!this.down && Math.abs(this.vel) > 5) { this.off += this.vel * dt; this.vel *= Math.exp(-dt * 5); this.clamp(); }
    for (const r of this.rows) if (r.tick > 0 && r.tick < 1) r.tick = Math.min(1, r.tick + dt * 6);
    this.drop = Math.max(0, this.drop - dt * 1.4); this.shake = Math.max(0, this.shake - dt * 2.5);
    this.draw();
  }

  private draw() {
    const g = this.g; g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.clearRect(0, 0, this.w, this.h);
    this.drawNote(); this.drawScroll();
    if (this.hint) this.drawMitten();
  }

  private drawNote() {
    const g = this.g, n = this.note;
    g.save(); g.translate(n.x + n.w / 2, n.y + n.h / 2); g.rotate(-0.025);
    g.shadowColor = 'rgba(40,20,5,.45)'; g.shadowBlur = 10; g.shadowOffsetY = 5;
    g.fillStyle = '#f6eed8'; g.beginPath(); g.roundRect(-n.w / 2, -n.h / 2, n.w, n.h, 6); g.fill(); g.shadowColor = 'transparent';
    g.strokeStyle = 'rgba(90,120,170,.28)'; g.lineWidth = 1;
    const side = this.w > this.h * 1.05, lh = side ? Math.min(56, (n.h - 40) / WANT) : (n.h - 24) / WANT;
    for (let k = 1; k <= WANT; k++) { const y = -n.h / 2 + 18 + k * lh; g.beginPath(); g.moveTo(-n.w / 2 + 10, y); g.lineTo(n.w / 2 - 10, y); g.stroke(); }
    // the pin
    g.fillStyle = RED; g.beginPath(); g.arc(0, -n.h / 2 + 4, 9, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.arc(-3, -n.h / 2 + 1, 3, 0, Math.PI * 2); g.fill();
    const fs = Math.min(26, lh * 0.55); g.font = `900 ${fs}px ${FONT}`; g.textBaseline = 'alphabetic';
    this.wanted.forEach((name, k) => {
      const y = -n.h / 2 + 18 + (k + 1) * lh - 8, found = this.rows.find((r) => r.name === name)!.tick;
      this.box(-n.w / 2 + 22, y - fs * 0.75, fs * 0.8, found);
      g.fillStyle = INK; g.fillText(name, -n.w / 2 + 34 + fs * 0.8, y);
    });
    g.restore();
  }

  private drawScroll() {
    const g = this.g, s = this.scroll, i = this.inner, sh = Math.sin(this.t * 40) * 3 * this.shake;
    g.save(); g.translate(sh, 0);
    // paper
    g.shadowColor = 'rgba(40,20,5,.4)'; g.shadowBlur = 12; g.shadowOffsetY = 6;
    g.fillStyle = '#f3e7cc'; g.fillRect(i.x + 8, i.y - 4, i.w - 16, i.h + 8 + this.drop * 60); g.shadowColor = 'transparent';
    g.save(); g.beginPath(); g.rect(i.x + 8, i.y, i.w - 16, i.h + this.drop * 60); g.clip();
    const fs = Math.min(26, this.rowH * 0.46); g.font = `700 ${fs}px ${FONT}`; g.textBaseline = 'middle';
    g.strokeStyle = 'rgba(200,60,50,.35)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(i.x + 46, i.y); g.lineTo(i.x + 46, i.y + i.h + 60); g.stroke();
    this.rows.forEach((r, k) => {
      const y = i.y + 10 + k * this.rowH - this.off, mid = y + this.rowH / 2;
      if (y > i.y + i.h + 60 || y + this.rowH < i.y) return;
      g.strokeStyle = 'rgba(90,120,170,.3)'; g.lineWidth = 1; g.beginPath(); g.moveTo(i.x + 14, y + this.rowH); g.lineTo(i.x + i.w - 14, y + this.rowH); g.stroke();
      g.fillStyle = r.bad ? 'rgba(43,42,74,.45)' : INK; g.fillText(r.name, i.x + 58, mid + 1);
      this.box(i.x + i.w - 24 - fs, mid - fs * 0.45, fs * 0.9, r.tick);
      if (r.bad) { g.strokeStyle = RED; g.lineWidth = 3; g.lineCap = 'round'; const tw = g.measureText(r.name).width; g.beginPath(); g.moveTo(i.x + 52, mid + 4); g.lineTo(i.x + 64 + tw, mid - 3); g.stroke(); }
    });
    g.restore();
    // rolls top and bottom (the bottom one drops on a slip)
    this.roll(s.x, s.y + 6, s.w); this.roll(s.x, i.y + i.h + 4 + this.drop * 60, s.w);
    g.restore();
  }

  private roll(x: number, y: number, w: number) {
    const g = this.g, gr = g.createLinearGradient(0, y - 12, 0, y + 12);
    gr.addColorStop(0, '#e6d4ad'); gr.addColorStop(0.45, '#cdb486'); gr.addColorStop(1, '#8c7148');
    g.fillStyle = gr; g.beginPath(); g.roundRect(x, y - 12, w, 24, 12); g.fill();
    for (const ex of [x - 6, x + w - 10]) { const k = g.createLinearGradient(0, y - 14, 0, y + 14); k.addColorStop(0, '#d9473d'); k.addColorStop(1, '#7d1d18'); g.fillStyle = k; g.beginPath(); g.roundRect(ex, y - 14, 16, 28, 7); g.fill(); }
  }

  /** a hand-drawn tick box; tick 0..1 draws the check stroke */
  private box(x: number, y: number, s: number, tick: number) {
    const g = this.g; g.strokeStyle = INK; g.lineWidth = 2; g.lineJoin = 'round'; g.strokeRect(x, y, s, s);
    if (tick <= 0) return;
    g.strokeStyle = RED; g.lineWidth = 3.5; g.lineCap = 'round'; g.beginPath();
    const a = Math.min(1, tick * 2), b = Math.max(0, tick * 2 - 1);
    g.moveTo(x + s * 0.1, y + s * 0.5); g.lineTo(x + s * (0.1 + 0.3 * a), y + s * (0.5 + 0.35 * a));
    if (b > 0) g.lineTo(x + s * (0.4 + 0.75 * b), y + s * (0.85 - 1.05 * b));
    g.stroke();
  }

  /** first time only: a felt mitten drags the scroll up, then taps a row, over and over until you touch */
  private drawMitten() {
    const g = this.g, i = this.inner, c = (this.t % 3.2) / 3.2;
    let x = i.x + i.w * 0.6, y: number, press = 0;
    if (c < 0.45) { const k = c / 0.45; y = i.y + i.h * (0.75 - 0.45 * k); press = 1; }
    else if (c < 0.7) { const k = (c - 0.45) / 0.25; y = i.y + i.h * (0.3 + 0.15 * k); x -= 30 * k; }
    else { y = i.y + i.h * 0.45; x -= 30; press = c > 0.8 && c < 0.88 ? 1 : 0; }
    g.save(); g.translate(x, y); g.scale(press ? 0.9 : 1, press ? 0.9 : 1); g.rotate(-0.3); g.globalAlpha = 0.92;
    g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 8; g.shadowOffsetY = press ? 2 : 8;
    g.fillStyle = '#c8322b'; g.beginPath(); g.roundRect(-16, -8, 32, 44, 14); g.fill(); // palm
    g.beginPath(); g.ellipse(-18, 12, 8, 13, -0.5, 0, Math.PI * 2); g.fill(); // thumb
    g.shadowColor = 'transparent'; g.fillStyle = '#f4efe6'; g.beginPath(); g.roundRect(-18, 30, 36, 14, 7); g.fill(); // cuff
    g.fillStyle = '#a92822'; g.beginPath(); g.arc(0, -4, 9, Math.PI, 0); g.fill();
    g.restore();
  }

  dispose() {
    this.cv.removeEventListener('pointerdown', this.onDown); this.cv.removeEventListener('pointermove', this.onMove);
    this.cv.removeEventListener('pointerup', this.onUp); this.cv.removeEventListener('pointercancel', this.onUp);
    this.cv.width = this.cv.height = 0;
  }
}

MAKERS.list = (ctx) => new NiceList(ctx);
