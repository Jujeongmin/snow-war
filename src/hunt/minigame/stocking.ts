// Fill a stocking: three little gifts wait on the mantel; drag each into the stocking that sways on its hook. The
// mouth turns with the sway, so you drop when it faces you. A gift let go anywhere else tumbles to the hearth with a
// squeak and a clunk (a slip) and hops back onto the mantel; let go right where it sat, it just goes back quietly.
// Drawn on a 2D canvas, no words. The first time, a felt mitten carries the first gift in.
import { inMouth } from './judge.ts';
import { MAKERS, type MgCtx, type Minigame } from './host.ts';
import { firstTime, mitten } from './paper.ts';

type Kind = 'box' | 'cane' | 'bear';
interface Gift { kind: Kind; hx: number; hy: number; x: number; y: number; vx: number; vy: number; state: 'shelf' | 'drag' | 'fall' | 'in'; t: number; spin: number }

class Stocking implements Minigame {
  readonly kind = 'stocking' as const;
  private readonly ctx: MgCtx;
  private cv!: HTMLCanvasElement; private g!: CanvasRenderingContext2D;
  private w = 0; private h = 0; private dpr = 1; private t = 0;
  private gifts: Gift[] = (['box', 'cane', 'bear'] as Kind[]).map((kind) => ({ kind, hx: 0, hy: 0, x: 0, y: 0, vx: 0, vy: 0, state: 'shelf', t: 0, spin: 0 }));
  private held: Gift | null = null; private grab = { dx: 0, dy: 0 };
  private U = 1; // size unit (px)
  private hook = { x: 0, y: 0 }; private floor = 0; private mantel = { x: 0, y: 0, w: 0 };
  private tilt = 0; private bulge = 0;
  private hint = firstTime('stocking');

  constructor(ctx: MgCtx) { this.ctx = ctx; }

  mount(el: HTMLElement) {
    this.cv = document.createElement('canvas'); this.cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none';
    el.append(this.cv); this.g = this.cv.getContext('2d')!;
    this.cv.addEventListener('pointerdown', this.onDown); this.cv.addEventListener('pointermove', this.onMove);
    this.cv.addEventListener('pointerup', this.onUp); this.cv.addEventListener('pointercancel', this.onUp);
    this.resize();
  }

  resume(done: number) { for (let i = 0; i < done && i < 3; i++) this.gifts[i].state = 'in'; }

  resize() {
    this.dpr = Math.min(devicePixelRatio, 2); this.w = this.cv.clientWidth; this.h = this.cv.clientHeight;
    this.cv.width = Math.round(this.w * this.dpr); this.cv.height = Math.round(this.h * this.dpr);
    const W = Math.min(this.w - 40, 720), x0 = (this.w - W) / 2; this.U = Math.max(0.9, Math.min(1.4, W / 520)); // never smaller than a fingertip on a phone
    const top = Math.max(90, this.h * 0.2);
    this.mantel = { x: x0, y: top, w: W }; this.floor = this.h - 40;
    this.hook = { x: x0 + W * 0.68, y: top + 16 * this.U };
    this.gifts.forEach((gf, i) => { gf.hx = x0 + W * (0.12 + i * 0.15); gf.hy = top - 26 * this.U; if (gf.state === 'shelf') { gf.x = gf.hx; gf.y = gf.hy; } });
  }

  /** where the stocking's mouth is now: the cuff opening, turned with the sway */
  private get mouth() {
    const U = this.U, d = 30 * U; // hook to the cuff's middle
    return { x: this.hook.x - Math.sin(this.tilt) * d, y: this.hook.y + Math.cos(this.tilt) * d, w: 92 * U, h: 64 * U, tilt: this.tilt };
  }

  private onDown = (e: PointerEvent) => {
    if (this.hint.show) { this.hint.show = false; this.hint.seen(); }
    const x = e.offsetX, y = e.offsetY, r = 40 * this.U;
    const gf = this.gifts.find((q) => q.state === 'shelf' && Math.hypot(q.x - x, q.y - y) < Math.max(30, r));
    if (!gf) return;
    try { this.cv.setPointerCapture(e.pointerId); } catch { /* a pointer that is already gone */ }
    this.held = gf; gf.state = 'drag'; this.grab = { dx: gf.x - x, dy: gf.y - y };
  };
  private onMove = (e: PointerEvent) => { const gf = this.held; if (!gf) return; gf.x = e.offsetX + this.grab.dx; gf.y = e.offsetY + this.grab.dy; };
  private onUp = () => {
    const gf = this.held; this.held = null; if (!gf) return;
    if (inMouth(gf.x, gf.y, this.mouth)) { gf.state = 'in'; gf.t = 0; this.bulge = 1; this.ctx.step(true); return; }
    if (Math.hypot(gf.x - gf.hx, gf.y - gf.hy) < 40 * this.U) { gf.state = 'shelf'; gf.x = gf.hx; gf.y = gf.hy; return; } // put back: no harm
    gf.state = 'fall'; gf.t = 0; gf.vx = (Math.random() - 0.5) * 160; gf.vy = -60; gf.spin = (Math.random() - 0.5) * 8; this.ctx.step(false);
  };

  update(dt: number) {
    this.t += dt;
    this.tilt = Math.sin(this.t * 1.5) * 0.32 + Math.sin(this.t * 0.6) * 0.08; // a slow, uneven sway
    this.bulge = Math.max(0, this.bulge - dt * 3);
    for (const gf of this.gifts) {
      if (gf.state === 'fall') { // tumble to the hearth, bounce, then hop back to the mantel
        gf.t += dt; gf.vy += 1600 * dt; gf.x += gf.vx * dt; gf.y += gf.vy * dt;
        if (gf.y > this.floor - 14 * this.U) { gf.y = this.floor - 14 * this.U; gf.vy *= -0.38; gf.vx *= 0.6; }
        if (gf.t > 1.1) { gf.state = 'shelf'; gf.x = gf.hx; gf.y = gf.hy; gf.spin = 0; }
      }
      if (gf.state === 'in') gf.t += dt;
    }
    this.draw();
  }

  // ---------------------------------------------------------------- drawing
  private draw() {
    const g = this.g, U = this.U, m = this.mantel; g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.clearRect(0, 0, this.w, this.h);
    // fireplace: brick surround, firebox with a flickering glow, hearth
    const fx = m.x + m.w * 0.08, fw = m.w * 0.84, fy = m.y + 20 * U, fb = this.floor;
    g.fillStyle = '#8f3f2e'; g.fillRect(fx, fy, fw, fb - fy);
    g.strokeStyle = 'rgba(60,25,15,.55)'; g.lineWidth = 1.5;
    const bh = 18 * U, bw = 42 * U;
    for (let r = 0; fy + r * bh < fb; r++) { const y = fy + r * bh; g.beginPath(); g.moveTo(fx, y); g.lineTo(fx + fw, y); g.stroke(); for (let x = fx + (r % 2 ? bw / 2 : 0); x < fx + fw; x += bw) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, Math.min(fb, y + bh)); g.stroke(); } }
    const ox = fx + fw * 0.22, ow = fw * 0.56, oy = fy + (fb - fy) * 0.3;
    g.fillStyle = '#1d0f0a'; g.beginPath(); g.moveTo(ox, fb); g.lineTo(ox, oy + ow * 0.2); g.quadraticCurveTo(ox + ow / 2, oy - ow * 0.15, ox + ow, oy + ow * 0.2); g.lineTo(ox + ow, fb); g.fill();
    const fl = 0.75 + Math.sin(this.t * 9) * 0.1 + Math.sin(this.t * 23) * 0.07, gl = g.createRadialGradient(ox + ow / 2, fb - 10, 4, ox + ow / 2, fb - 10, ow * 0.6 * fl);
    gl.addColorStop(0, 'rgba(255,214,120,.95)'); gl.addColorStop(0.35, 'rgba(240,120,40,.7)'); gl.addColorStop(1, 'rgba(120,30,10,0)');
    g.fillStyle = gl; g.fillRect(ox, oy, ow, fb - oy);
    g.fillStyle = '#5a4234'; g.fillRect(m.x, fb, m.w, 16 * U); // hearth stone
    // the mantel shelf
    g.save(); g.shadowColor = 'rgba(30,12,4,.5)'; g.shadowBlur = 10; g.shadowOffsetY = 5;
    const wood = g.createLinearGradient(0, m.y - 4, 0, m.y + 22 * U); wood.addColorStop(0, '#9a6a40'); wood.addColorStop(1, '#5e3b22');
    g.fillStyle = wood; g.beginPath(); g.roundRect(m.x, m.y - 4, m.w, 24 * U, 4); g.fill(); g.restore();
    g.fillStyle = 'rgba(255,240,210,.18)'; g.fillRect(m.x + 4, m.y - 3, m.w - 8, 3);
    // garland along the mantel front
    for (let x = m.x + 10; x < m.x + m.w - 6; x += 16 * U) { g.fillStyle = x % 3 < 1.5 ? '#2f6b3a' : '#3c7d46'; g.beginPath(); g.arc(x, m.y + 22 * U + Math.sin(x * 0.05) * 3, 8 * U, 0, Math.PI * 2); g.fill(); }
    this.drawStocking();
    // gifts on the shelf and in flight (the one held is drawn last, on top)
    for (const gf of this.gifts) if (gf.state === 'shelf' || gf.state === 'fall') this.drawGift(gf, gf.x, gf.y, gf.state === 'fall' ? gf.t * gf.spin : 0, 1);
    if (this.held) this.drawGift(this.held, this.held.x, this.held.y, Math.sin(this.t * 10) * 0.05, 1.08);
    if (this.hint.show) this.drawHint();
  }

  private drawStocking() {
    const g = this.g, U = this.U, k = 1 + this.bulge * 0.06;
    g.save(); g.translate(this.hook.x, this.hook.y); g.rotate(this.tilt); g.scale(k, k);
    // loop on the hook
    g.strokeStyle = '#e8dcc0'; g.lineWidth = 3; g.beginPath(); g.ellipse(0, 0, 6 * U, 9 * U, 0, 0, Math.PI * 2); g.stroke();
    // gifts already in, peeking over the cuff
    this.gifts.filter((q) => q.state === 'in').forEach((q, i) => { const s = Math.min(1, q.t * 5); this.drawGift(q, (-24 + i * 22) * U, (12 - 14 * s) * U, -0.25 + i * 0.25, 0.7); });
    // the leg and foot (felt), then the cuff on top
    const body = new Path2D(); const u = U;
    body.moveTo(-40 * u, 30 * u); body.lineTo(40 * u, 30 * u); body.lineTo(42 * u, 140 * u);
    body.quadraticCurveTo(44 * u, 182 * u, 6 * u, 186 * u); body.lineTo(-58 * u, 188 * u);
    body.quadraticCurveTo(-92 * u, 186 * u, -86 * u, 158 * u); body.quadraticCurveTo(-80 * u, 132 * u, -42 * u, 128 * u); body.closePath();
    g.save(); g.shadowColor = 'rgba(30,8,4,.45)'; g.shadowBlur = 10; g.shadowOffsetY = 5; g.fillStyle = '#b8302a'; g.fill(body); g.restore();
    g.save(); g.clip(body); g.fillStyle = 'rgba(255,255,255,.08)'; for (let y = 40; y < 190; y += 16) { g.fillRect(-90 * u, y * u, 140 * u, 7 * u); } // knit stripes
    g.fillStyle = '#f4efe6'; g.beginPath(); g.ellipse(-60 * u, 170 * u, 26 * u, 16 * u, 0.2, 0, Math.PI * 2); g.fill(); // toe patch
    g.restore();
    g.fillStyle = '#f4efe6'; g.beginPath(); g.roundRect(-48 * u, 4 * u, 96 * u, 34 * u, 12 * u); g.fill(); // cuff
    g.fillStyle = 'rgba(200,190,170,.45)'; for (let i = 0; i < 9; i++) { g.beginPath(); g.arc((-40 + i * 10) * u, (14 + (i % 2) * 10) * u, 3 * u, 0, Math.PI * 2); g.fill(); }
    g.restore();
  }

  private drawGift(gf: Gift, x: number, y: number, rot: number, s: number) {
    const g = this.g, U = this.U * s;
    g.save(); g.translate(x, y); g.rotate(rot);
    g.shadowColor = 'rgba(30,12,4,.4)'; g.shadowBlur = 6; g.shadowOffsetY = 3;
    if (gf.kind === 'box') {
      g.fillStyle = '#2f6b3a'; g.beginPath(); g.roundRect(-24 * U, -22 * U, 48 * U, 44 * U, 5 * U); g.fill(); g.shadowColor = 'transparent';
      g.fillStyle = '#e0b245'; g.fillRect(-4 * U, -22 * U, 8 * U, 44 * U); g.fillRect(-24 * U, -4 * U, 48 * U, 8 * U);
      g.beginPath(); g.ellipse(-8 * U, -26 * U, 9 * U, 6 * U, -0.4, 0, Math.PI * 2); g.ellipse(8 * U, -26 * U, 9 * U, 6 * U, 0.4, 0, Math.PI * 2); g.fill();
    } else if (gf.kind === 'cane') {
      g.lineCap = 'round'; g.lineWidth = 11 * U; g.strokeStyle = '#f4efe6';
      const cane = () => { g.beginPath(); g.moveTo(6 * U, 26 * U); g.lineTo(6 * U, -10 * U); g.arc(-6 * U, -10 * U, 12 * U, 0, Math.PI, true); };
      cane(); g.stroke(); g.shadowColor = 'transparent'; g.lineWidth = 11 * U; g.strokeStyle = '#c8322b'; g.setLineDash([5 * U, 6 * U]); cane(); g.stroke(); g.setLineDash([]);
    } else {
      g.fillStyle = '#a8703f'; g.beginPath(); g.ellipse(0, 8 * U, 18 * U, 18 * U, 0, 0, Math.PI * 2); g.fill(); // body
      g.beginPath(); g.arc(0, -14 * U, 14 * U, 0, Math.PI * 2); g.fill(); g.shadowColor = 'transparent';
      for (const sx of [-1, 1]) { g.beginPath(); g.arc(sx * 11 * U, -25 * U, 6 * U, 0, Math.PI * 2); g.fill(); }
      g.fillStyle = '#e8cfa6'; g.beginPath(); g.ellipse(0, -10 * U, 7 * U, 5 * U, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#2b1a10'; for (const sx of [-1, 1]) { g.beginPath(); g.arc(sx * 5 * U, -17 * U, 1.8 * U, 0, Math.PI * 2); g.fill(); }
      g.beginPath(); g.arc(0, -11 * U, 2 * U, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#c8322b'; g.fillRect(-11 * U, -3 * U, 22 * U, 5 * U); // scarf
    }
    g.restore();
  }

  private drawHint() {
    const gf = this.gifts.find((q) => q.state === 'shelf'); if (!gf) return;
    const c = (this.t % 2.4) / 2.4, k = Math.min(1, Math.max(0, (c - 0.15) / 0.6)), e = k * k * (3 - 2 * k), m = this.mouth;
    const x = gf.hx + (m.x - gf.hx) * e, y = gf.hy + (m.y - gf.hy) * e - Math.sin(e * Math.PI) * 60 * this.U;
    if (c > 0.15 && c < 0.85) this.drawGift(gf, x, y, 0, 1.05);
    mitten(this.g, x + 8, y + 18, c > 0.12 && c < 0.8);
  }

  dispose() {
    this.cv.removeEventListener('pointerdown', this.onDown); this.cv.removeEventListener('pointermove', this.onMove);
    this.cv.removeEventListener('pointerup', this.onUp); this.cv.removeEventListener('pointercancel', this.onUp);
    this.cv.width = this.cv.height = 0;
  }
}

MAKERS.stocking = (ctx) => new Stocking(ctx);
