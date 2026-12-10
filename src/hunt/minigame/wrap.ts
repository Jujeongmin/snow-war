// Wrap a gift, three steps on the work table:
//   1. cut the paper along the dashed curve with the scissors (drag). Straying off the line tears the paper (a slip,
//      once per stray); the cut carries on when you come back to it.
//   2. fold the three flaps over the box, in the order the pulsing crease shows (tap each).
//   3. draw a loop round the knot to tie the bow (one stroke that goes all the way round).
// Drawn on a 2D canvas, no words. The first time, a felt mitten shows the move for the step on screen.
import { cutOff } from './judge.ts';
import { MAKERS, type MgCtx, type Minigame } from './host.ts';
import { firstTime, mitten } from './paper.ts';

const N = 64; // samples along the cut line
const RED = '#b8322b', DOT = '#f3e3c8', KRAFT = '#c18a4f', GOLD = '#e0b245', GOLD_D = '#a87a22';
type Flap = { k: number /* 0 open .. 1 folded */ };

class Wrap implements Minigame {
  readonly kind = 'wrap' as const;
  private readonly ctx: MgCtx;
  private cv!: HTMLCanvasElement; private g!: CanvasRenderingContext2D;
  private w = 0; private h = 0; private dpr = 1; private t = 0;
  private stage = 0; private wait = 0; // seconds before the next step shows (a finished step is seen first)
  // layout
  private S = 400; private cx = 0; private cy = 0;
  // step 1: cut
  private line: { x: number; y: number }[] = []; private prog = 0; private armed = true; private cutting = false;
  private tears: { x: number; y: number; a: number }[] = []; private shake = 0;
  // step 2: folds (left, right, top)
  private flaps: Flap[] = [{ k: 0 }, { k: 0 }, { k: 0 }]; private nextFlap = 0; private wobble = 0;
  // step 3: bow
  private path: { x: number; y: number }[] = []; private loop: { x: number; y: number }[] | null = null; private ghost: { x: number; y: number }[] = []; private fade = 0;
  private hint = firstTime('wrap'); private pointer: { x: number; y: number } | null = null;

  constructor(ctx: MgCtx) { this.ctx = ctx; }

  mount(el: HTMLElement) {
    this.cv = document.createElement('canvas'); this.cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:crosshair';
    el.append(this.cv); this.g = this.cv.getContext('2d')!;
    this.cv.addEventListener('pointerdown', this.onDown); this.cv.addEventListener('pointermove', this.onMove);
    this.cv.addEventListener('pointerup', this.onUp); this.cv.addEventListener('pointercancel', this.onUp);
    this.resize();
  }

  resume(done: number) {
    this.stage = Math.min(3, done);
    if (done >= 1) this.prog = N - 1;
    if (done >= 2) { this.flaps.forEach((f) => (f.k = 1)); this.nextFlap = 3; }
  }

  resize() {
    this.dpr = Math.min(devicePixelRatio, 2); this.w = this.cv.clientWidth; this.h = this.cv.clientHeight;
    this.cv.width = Math.round(this.w * this.dpr); this.cv.height = Math.round(this.h * this.dpr);
    this.S = Math.min(this.w * 0.86, this.h - 110, 560); this.cx = this.w / 2; this.cy = this.h / 2 + 20;
    const S = this.S, x0 = this.cx - S / 2;
    this.line = Array.from({ length: N }, (_, i) => { const t = i / (N - 1); return { x: x0 + S * (0.05 + 0.9 * t), y: this.cy + S * 0.3 + Math.sin(t * Math.PI * 2) * S * 0.045 }; });
  }

  // ---------------------------------------------------------------- input
  private at(e: PointerEvent) { return { x: e.offsetX, y: e.offsetY }; }
  private onDown = (e: PointerEvent) => {
    if (this.hint.show) { this.hint.show = false; this.hint.seen(); }
    try { this.cv.setPointerCapture(e.pointerId); } catch { /* a pointer that is already gone */ } const p = this.at(e); this.pointer = p;
    if (this.wait > 0) return;
    if (this.stage === 0) { const end = this.line[this.prog]; this.cutting = Math.hypot(p.x - end.x, p.y - end.y) < Math.max(44, this.S * 0.12); this.armed = true; }
    else if (this.stage === 1) this.tapFlap(p);
    else if (this.stage === 2) { this.path = [p]; this.fade = 0; }
  };
  private onMove = (e: PointerEvent) => {
    const p = this.at(e); this.pointer = p;
    if (this.wait > 0) return;
    if (this.stage === 0 && this.cutting) this.cut(p);
    else if (this.stage === 2 && this.path.length) this.path.push(p);
  };
  private onUp = () => {
    this.cutting = false;
    if (this.stage === 2 && this.path.length) { if (this.isLoop(this.path)) { this.loop = this.path; this.finish(); } else { this.ghost = this.path; this.fade = 1; } }
    this.path = []; // a stroke that did not go round fades away
  };

  /** scissors at p: the cut advances along the line near p; off the line by more than the judge allows tears it */
  private cut(p: { x: number; y: number }) {
    let best = this.prog, bd = Infinity;
    for (let i = Math.max(0, this.prog - 3); i <= Math.min(N - 1, this.prog + 6); i++) { const d = Math.hypot(this.line[i].x - p.x, this.line[i].y - p.y); if (d < bd) { bd = d; best = i; } }
    if (cutOff(bd, this.S)) {
      if (this.armed) { this.armed = false; this.tears.push({ x: p.x, y: p.y, a: Math.random() * Math.PI }); this.shake = 1; this.ctx.step(false); }
      return;
    }
    if (bd < this.S * 0.02) this.armed = true; // back on the line: the next stray counts again
    this.prog = Math.max(this.prog, best);
    if (this.prog >= N - 1) { this.cutting = false; this.finish(); }
  }

  private flapPoly(i: number) {
    const B = this.S * 0.5, bx = this.cx - B / 2, by = this.cy - B / 2 - this.S * 0.06, f = B * 0.55;
    if (i === 0) return { crease: [{ x: bx, y: by }, { x: bx, y: by + B }], out: { x: -f, y: 0 } };
    if (i === 1) return { crease: [{ x: bx + B, y: by }, { x: bx + B, y: by + B }], out: { x: f, y: 0 } };
    return { crease: [{ x: bx, y: by }, { x: bx + B, y: by }], out: { x: 0, y: -f } };
  }
  private tapFlap(p: { x: number; y: number }) {
    for (let i = 0; i < 3; i++) {
      const fp = this.flapPoly(i), [a, b] = fp.crease;
      const minx = Math.min(a.x, b.x, a.x + fp.out.x), maxx = Math.max(a.x, b.x, a.x + fp.out.x), miny = Math.min(a.y, b.y, a.y + fp.out.y), maxy = Math.max(a.y, b.y, a.y + fp.out.y);
      if (this.flaps[i].k > 0 || p.x < minx - 10 || p.x > maxx + 10 || p.y < miny - 10 || p.y > maxy + 10) continue;
      if (i !== this.nextFlap) { this.wobble = 1; return; } // not this one yet: it springs back
      this.flaps[i].k = 0.01; this.nextFlap++;
      if (this.nextFlap === 3) this.finish();
      return;
    }
  }

  /** one stroke all the way round the knot, never through it nor far off */
  private isLoop(path: { x: number; y: number }[]) {
    if (path.length < 8) return false;
    const c = this.knot, B = this.S * 0.5; let turn = 0;
    for (let i = 0; i < path.length; i++) {
      const r = Math.hypot(path[i].x - c.x, path[i].y - c.y); if (r < B * 0.08 || r > B * 0.95) return false;
      if (i) { const a0 = Math.atan2(path[i - 1].y - c.y, path[i - 1].x - c.x), a1 = Math.atan2(path[i].y - c.y, path[i].x - c.x); turn += Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0)); }
    }
    return Math.abs(turn) > Math.PI * 2 * 0.85;
  }
  private get knot() { return { x: this.cx, y: this.cy - this.S * 0.06 }; }

  private finish() { this.ctx.step(true); this.stage++; this.wait = this.stage < 3 ? 0.45 : 99; }

  // ---------------------------------------------------------------- frame
  update(dt: number) {
    this.t += dt; this.wait = Math.max(0, this.wait - dt);
    this.shake = Math.max(0, this.shake - dt * 3); this.wobble = Math.max(0, this.wobble - dt * 4); this.fade = Math.max(0, this.fade - dt * 2.5);
    for (const f of this.flaps) if (f.k > 0 && f.k < 1) f.k = Math.min(1, f.k + dt * 4);
    const g = this.g; g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.clearRect(0, 0, this.w, this.h);
    g.save(); g.translate(Math.sin(this.t * 50) * 4 * this.shake, 0);
    const view = this.stage === 0 || (this.stage === 1 && this.wait > 0) ? 0 : this.stage === 1 || (this.stage === 2 && this.wait > 0) ? 1 : 2;
    if (view === 0) this.drawCut(); else if (view === 1) this.drawFold(); else this.drawBow();
    g.restore();
    if (this.hint.show) this.drawHint(view);
  }

  private dots(x: number, y: number, w: number, h: number) {
    const g = this.g; g.fillStyle = RED; g.fillRect(x, y, w, h);
    g.fillStyle = DOT; const s = Math.max(18, this.S / 16);
    for (let j = 0; j * s < h + s; j++) for (let i = 0; i * s < w + s; i++) { const px = x + i * s + (j % 2 ? s / 2 : 0), py = y + j * s; if (px < x + w && py < y + h) { g.beginPath(); g.arc(px, py, s * 0.11, 0, Math.PI * 2); g.fill(); } }
    g.strokeStyle = 'rgba(224,178,69,.55)'; g.lineWidth = 2; for (let i = 0; i * s * 2 < w; i++) { g.beginPath(); g.moveTo(x + i * s * 2 + s * 0.75, y); g.lineTo(x + i * s * 2 + s * 0.75, y + h); g.stroke(); }
  }

  private drawCut() {
    const g = this.g, S = this.S, x0 = this.cx - S / 2, y0 = this.cy - S * 0.42;
    g.save(); g.shadowColor = 'rgba(40,20,5,.45)'; g.shadowBlur = 14; g.shadowOffsetY = 6; g.fillStyle = RED; g.fillRect(x0, y0, S, S * 0.84); g.restore();
    g.save(); g.beginPath(); g.rect(x0, y0, S, S * 0.84); g.clip(); this.dots(x0, y0, S, S * 0.84); g.restore();
    // the dashed line ahead, the cut behind
    g.lineWidth = 3; g.setLineDash([10, 8]); g.strokeStyle = '#fff6e0'; g.beginPath();
    this.line.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.stroke(); g.setLineDash([]);
    g.strokeStyle = '#3b1612'; g.lineWidth = 3; g.beginPath(); for (let i = 0; i <= this.prog; i++) { const p = this.line[i]; i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y); } g.stroke();
    for (const r of this.tears) this.tear(r.x, r.y, r.a);
    const p = this.cutting && this.pointer ? this.pointer : this.line[this.prog]; this.scissors(p.x, p.y, this.cutting);
  }

  private tear(x: number, y: number, a: number) {
    const g = this.g, k = this.S / 260; g.save(); g.translate(x, y); g.rotate(a); g.scale(k, k);
    g.shadowColor = 'rgba(60,15,10,.5)'; g.shadowBlur = 4; g.fillStyle = '#f7efe0'; g.beginPath(); g.moveTo(-26, 0);
    for (let i = 0; i <= 8; i++) g.lineTo(-26 + i * 6.5, (i % 2 ? -6 : 5) + Math.sin(i * 1.7) * 2);
    for (let i = 8; i >= 0; i--) g.lineTo(-26 + i * 6.5, (i % 2 ? 2 : -2));
    g.closePath(); g.fill(); g.restore();
  }

  private scissors(x: number, y: number, open: boolean) {
    const g = this.g, a = open ? 0.28 + Math.sin(this.t * 22) * 0.18 : 0.3;
    g.save(); g.translate(x, y); g.rotate(Math.PI - 0.15); // blades point along the cut, handles behind
    for (const s of [-1, 1]) {
      g.save(); g.rotate(s * a);
      g.fillStyle = '#d8dde3'; g.strokeStyle = '#7b848e'; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(0, 0); g.lineTo(-30, -3 * s); g.lineTo(-30, 1 * s); g.closePath(); g.fill(); g.stroke(); // blade
      g.fillStyle = '#c8322b'; g.beginPath(); g.ellipse(16, 4 * s, 10, 6.5, 0, 0, Math.PI * 2); g.fill(); // handle
      g.fillStyle = '#f3e3c8'; g.beginPath(); g.ellipse(16, 4 * s, 5, 3, 0, 0, Math.PI * 2); g.fill();
      g.restore();
    }
    g.fillStyle = '#4a5058'; g.beginPath(); g.arc(0, 0, 2.5, 0, Math.PI * 2); g.fill();
    g.restore();
  }

  private box() {
    const g = this.g, B = this.S * 0.5, bx = this.cx - B / 2, by = this.cy - B / 2 - this.S * 0.06;
    g.save(); g.shadowColor = 'rgba(40,20,5,.5)'; g.shadowBlur = 12; g.shadowOffsetY = 5; g.fillStyle = KRAFT; g.fillRect(bx, by, B, B); g.restore();
    g.strokeStyle = 'rgba(80,45,15,.5)'; g.lineWidth = 2; g.strokeRect(bx + 1, by + 1, B - 2, B - 2);
    return { B, bx, by };
  }

  /** one flap: a tapered sheet hinged on its crease. fold 0 lies open outside the box, 1 lies folded over it; past
   *  halfway the plain cream back of the paper shows */
  private flap(a: { x: number; y: number }, b: { x: number; y: number }, out: { x: number; y: number }, fold: number, wob: number) {
    const g = this.g, s = 1 - 2 * fold, lx = b.x - a.x, ly = b.y - a.y, tp = 0.14, ox = out.x * s + (out.x ? wob : 0), oy = out.y * s + (out.y ? wob : 0);
    const pts = [a, b, { x: b.x + ox - lx * tp, y: b.y + oy - ly * tp }, { x: a.x + ox + lx * tp, y: a.y + oy + ly * tp }];
    const path = () => { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.closePath(); };
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
    g.save(); g.shadowColor = 'rgba(40,20,5,.35)'; g.shadowBlur = fold > 0 && fold < 1 ? 14 : 5; g.shadowOffsetY = 3; g.fillStyle = s < 0 ? '#f1e6cf' : RED; path(); g.fill(); g.restore();
    g.save(); path(); g.clip();
    if (s >= 0) this.dots(x0, y0, w + 1, h + 1); else { g.fillStyle = '#f1e6cf'; g.fillRect(x0, y0, w + 1, h + 1); g.fillStyle = 'rgba(184,50,43,.12)'; g.fillRect(x0, y0, w + 1, h + 1); }
    // light falls off toward the crease while it turns
    const sh = Math.abs(s); if (sh < 0.98) { g.fillStyle = `rgba(30,10,5,${(1 - sh) * 0.25})`; g.fillRect(x0, y0, w + 1, h + 1); }
    g.restore();
    g.strokeStyle = 'rgba(60,15,10,.3)'; g.lineWidth = 1.2; path(); g.stroke();
  }

  private drawFold() {
    const { B, bx, by } = this.box(), g = this.g, f = B * 0.55;
    this.flap({ x: bx, y: by + B }, { x: bx + B, y: by + B }, { x: 0, y: f }, 1, 0); // the bottom flap went first
    const order = [0, 1, 2].sort((p, q) => (this.flaps[p].k > 0 ? 1 : 0) - (this.flaps[q].k > 0 ? 1 : 0) || this.flaps[p].k - this.flaps[q].k);
    for (const i of order) {
      const fp = this.flapPoly(i), [a, b] = fp.crease, k = this.flaps[i].k;
      this.flap(a, b, fp.out, k, i === this.nextFlap ? Math.sin(this.t * 30) * 5 * this.wobble : 0);
      if (k === 0 && i === this.nextFlap) { // the crease to fold next pulses
        g.strokeStyle = `rgba(255,246,224,${0.55 + 0.45 * Math.sin(this.t * 6)})`; g.lineWidth = 4; g.setLineDash([9, 7]);
        g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); g.setLineDash([]);
      }
    }
  }

  private drawBow() {
    const g = this.g, B = this.S * 0.5, bx = this.cx - B / 2, by = this.cy - B / 2 - this.S * 0.06, c = this.knot;
    g.save(); g.shadowColor = 'rgba(40,20,5,.5)'; g.shadowBlur = 12; g.shadowOffsetY = 5; g.fillStyle = RED; g.fillRect(bx, by, B, B); g.restore();
    g.save(); g.beginPath(); g.rect(bx, by, B, B); g.clip(); this.dots(bx, by, B, B); g.restore();
    // ribbon cross
    const rw = B * 0.12; g.fillStyle = GOLD; g.fillRect(c.x - rw / 2, by, rw, B); g.fillRect(bx, c.y - rw / 2, B, rw);
    g.strokeStyle = GOLD_D; g.lineWidth = 1.5; g.strokeRect(c.x - rw / 2, by, rw, B); g.strokeRect(bx, c.y - rw / 2, B, rw);
    const ribbon = (pts: { x: number; y: number }[], alpha: number) => {
      if (pts.length < 2) return; g.save(); g.globalAlpha = alpha; g.lineCap = 'round'; g.lineJoin = 'round';
      for (const [col, wd] of [[GOLD_D, 13], [GOLD, 9]] as const) { g.strokeStyle = col; g.lineWidth = wd; g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.stroke(); }
      g.restore();
    };
    if (this.loop) { // the tied bow: two loops either side of the knot
      const L = B * 0.22; for (const s of [-1, 1]) { g.fillStyle = GOLD; g.strokeStyle = GOLD_D; g.lineWidth = 2; g.beginPath(); g.ellipse(c.x + s * L * 0.7, c.y - L * 0.2, L * 0.75, L * 0.42, s * -0.35, 0, Math.PI * 2); g.fill(); g.stroke(); }
    } else { ribbon(this.path, 1); ribbon(this.ghost, this.fade); }
    g.fillStyle = GOLD; g.strokeStyle = GOLD_D; g.lineWidth = 2; g.beginPath(); g.arc(c.x, c.y, B * 0.07, 0, Math.PI * 2); g.fill(); g.stroke(); // the knot
  }

  /** the first time: the mitten shows this step's move */
  private drawHint(view: number) {
    const c = (this.t % 2.6) / 2.6;
    if (view === 0) { const i = Math.min(N - 1, Math.floor(c * 1.2 * (N - 1))); const p = this.line[i]; mitten(this.g, p.x + 6, p.y + 10, true); }
    else if (view === 1) { const fp = this.flapPoly(Math.min(2, this.nextFlap)), a = fp.crease[0], b = fp.crease[1]; mitten(this.g, (a.x + b.x) / 2 + fp.out.x * 0.5, (a.y + b.y) / 2 + fp.out.y * 0.5, c > 0.5 && c < 0.65); }
    else { const k = this.knot, r = this.S * 0.5 * 0.4, a = c * Math.PI * 2; mitten(this.g, k.x + Math.cos(a) * r, k.y + Math.sin(a) * r, true); }
  }

  dispose() {
    this.cv.removeEventListener('pointerdown', this.onDown); this.cv.removeEventListener('pointermove', this.onMove);
    this.cv.removeEventListener('pointerup', this.onUp); this.cv.removeEventListener('pointercancel', this.onUp);
    this.cv.width = this.cv.height = 0;
  }
}

MAKERS.wrap = (ctx) => new Wrap(ctx);
