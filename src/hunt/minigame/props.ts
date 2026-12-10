// Set dressing for the 3D close-ups (reindeer stable, sleigh yard): canvas-made textures (felt, knit, wood planks,
// straw, rust, plaid, a night sky, a frosty window view), shell fur, a hanging oil lantern with a warm light, pine
// trees and snow. Everything here is made fresh for one close-up and freed by Closeup.dispose (meshes, sprites,
// materials and their textures; the scene background too).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;

/** a small seeded random, so every set looks the same each time it opens */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function canvas(w: number, h = w): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })!];
}
/** a repeating texture from a canvas; colour maps in sRGB, normal maps linear */
export function tex(c: HTMLCanvasElement, color = true, rx = 1, ry = rx) {
  const t = new THREE.CanvasTexture(c); if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 4; return t;
}

/** tileable value noise, period cells across n px */
function vnoise(n: number, period: number, r: () => number) {
  const g = new Float32Array(period * period).map(() => r()), out = new Float32Array(n * n), s = (t: number) => t * t * (3 - 2 * t);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const fx = (x / n) * period, fy = (y / n) * period, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = s(fx - x0), ty = s(fy - y0);
    const x1 = (x0 + 1) % period, y1 = (y0 + 1) % period, a = g[y0 * period + x0], b = g[y0 * period + x1], c = g[y1 * period + x0], d = g[y1 * period + x1];
    out[y * n + x] = a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
  }
  return out;
}
/** a normal map from a height field (wraps at the edges) */
function normalMap(h: Float32Array, n: number, k: number, rx = 1, ry = rx) {
  const [c, g] = canvas(n), img = g.createImageData(n, n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const dx = h[y * n + (x + 1) % n] - h[y * n + (x - 1 + n) % n], dy = h[((y + 1) % n) * n + x] - h[((y - 1 + n) % n) * n + x];
    let nx = -dx * k, ny = dy * k; const l = Math.hypot(nx, ny, 1); nx /= l; ny /= l; const i = (y * n + x) * 4;
    img.data[i] = (nx * 0.5 + 0.5) * 255; img.data[i + 1] = (ny * 0.5 + 0.5) * 255; img.data[i + 2] = (0.5 / l + 0.5) * 255; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0); return tex(c, false, rx, ry);
}
/** heights from a drawn canvas's brightness */
function lum(c: HTMLCanvasElement) {
  const n = c.width, d = c.getContext('2d')!.getImageData(0, 0, n, n).data, h = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) h[i] = (d[i * 4] * 0.3 + d[i * 4 + 1] * 0.55 + d[i * 4 + 2] * 0.15) / 255;
  return h;
}

/** pressed felt: soft lumps and a mat of short fibres */
function feltNormal_(rx = 1, ry = rx, k = 2.2, seed = 3) {
  const n = 256, r = rng(seed), h = new Float32Array(n * n);
  for (const [p, w] of [[8, 0.5], [24, 0.3], [64, 0.2]] as const) { const v = vnoise(n, p, r); for (let i = 0; i < h.length; i++) h[i] += v[i] * w; }
  for (let f = 0; f < 2200; f++) {
    let x = r() * n, y = r() * n; const a = r() * TAU, L = 3 + r() * 9, ca = Math.cos(a), sa = Math.sin(a);
    for (let s = 0; s < L; s++) { x += ca; y += sa; const i = (((y | 0) % n + n) % n) * n + (((x | 0) % n + n) % n); h[i] += 0.12; }
  }
  return normalMap(h, n, k, rx, ry);
}
/** stocking stitch: rows of little Vs */
function knitNormal_(rx = 1, ry = rx, k = 3) {
  const n = 256, cw = 16, ch = 12, h = new Float32Array(n * n), r = rng(9), nz = vnoise(n, 32, r);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = (x % cw) / cw, v = (y % ch) / ch; let m = 0;
    for (const s of [-1, 1]) {
      const px = u - (0.5 + s * 0.22), py = v - 0.5, a = s * 0.55, qx = px * Math.cos(a) - py * Math.sin(a), qy = px * Math.sin(a) + py * Math.cos(a);
      const d = (qx / 0.2) ** 2 + (qy / 0.62) ** 2; m = Math.max(m, Math.sqrt(Math.max(0, 1 - d)));
    }
    h[y * n + x] = m + nz[y * n + x] * 0.25;
  }
  return normalMap(h, n, k, rx, ry);
}
/** a spiral wrap of yarn round a rope or runner: diagonal ridges */
function wrapNormal_(rx = 1, ry = rx, k = 2.5) {
  const n = 128, h = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) h[y * n + x] = Math.sin(((x + y) / n) * TAU * 8) * 0.5 + Math.sin(((x * 3 - y) / n) * TAU * 6) * 0.06;
  return normalMap(h, n, k, rx, ry);
}
/** hammered tin / worn iron */
function dentNormal_(rx = 1, ry = rx, k = 1.2) {
  const n = 128, r = rng(5), a = vnoise(n, 12, r), b = vnoise(n, 32, r), h = a.map((v, i) => v * 0.7 + b[i] * 0.3);
  return normalMap(h, n, k, rx, ry);
}

/** planks: a colour map and its normal map. Planks run across u (horizontal boards) */
function planks_(opts: { boards: number; hue: number; sat: number; light: number; nails?: boolean; seed?: number; rx?: number; ry?: number }) {
  const n = 512, [c, g] = canvas(n), r = rng(opts.seed ?? 1), bh = n / opts.boards;
  for (let b = 0; b < opts.boards; b++) {
    const j = r() - 0.5, y0 = b * bh;
    g.fillStyle = `hsl(${opts.hue + j * 8},${opts.sat + j * 10}%,${opts.light + j * 9}%)`; g.fillRect(0, y0, n, bh);
    for (let l = 0; l < 26; l++) { // the grain: long wavy streaks
      const y = y0 + r() * bh, ph = r() * TAU, amp = 1 + r() * 3, dark = r() < 0.6;
      g.strokeStyle = dark ? `rgba(40,20,8,${0.08 + r() * 0.14})` : `rgba(255,225,180,${0.05 + r() * 0.08})`; g.lineWidth = 0.8 + r() * 1.8;
      g.beginPath(); for (let x = 0; x <= n; x += 16) g.lineTo(x, y + Math.sin(x / 60 + ph) * amp); g.stroke();
    }
    if (r() < 0.6) { const kx = r() * n, ky = y0 + bh * (0.3 + r() * 0.4); g.fillStyle = 'rgba(50,25,10,.45)'; g.beginPath(); g.ellipse(kx, ky, 9 + r() * 6, 4, 0, 0, TAU); g.fill(); } // a knot
    g.fillStyle = 'rgba(20,10,4,.85)'; g.fillRect(0, y0, n, 3); // the gap between boards
    g.fillStyle = 'rgba(255,230,190,.12)'; g.fillRect(0, y0 + 3, n, 2);
    if (opts.nails) for (const x of [24, n / 2 + 24]) { g.fillStyle = '#2a211b'; g.beginPath(); g.arc(x, y0 + bh / 2, 3.2, 0, TAU); g.fill(); g.fillStyle = 'rgba(255,255,255,.25)'; g.beginPath(); g.arc(x - 1, y0 + bh / 2 - 1, 1.2, 0, TAU); g.fill(); }
  }
  const map = tex(c, true, opts.rx ?? 1, opts.ry ?? 1), normal = normalMap(lum(c), n, 6, opts.rx ?? 1, opts.ry ?? 1);
  return { map, normal };
}
/** loose golden straw, strands mostly along u */
function straw_(rx = 1, ry = rx, seed = 2, spread = 0.35) {
  const n = 512, [c, g] = canvas(n), r = rng(seed);
  g.fillStyle = '#a77a32'; g.fillRect(0, 0, n, n);
  for (let i = 0; i < 2600; i++) {
    const x = r() * n, y = r() * n, a = (r() - 0.5) * spread * 2 + (r() < 0.12 ? Math.PI / 2 : 0), L = 24 + r() * 60, j = r();
    g.strokeStyle = `hsl(${38 + j * 12},${58 + j * 20}%,${42 + j * 34}%)`; g.lineWidth = 1.4 + r() * 2.2;
    for (const ox of [-n, 0, n]) for (const oy of [-n, 0, n]) { g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + ox + Math.cos(a) * L, y + oy + Math.sin(a) * L); g.stroke(); }
  }
  return { map: tex(c, true, rx, ry), normal: normalMap(lum(c), n, 7, rx, ry) };
}
/** red tartan for a blanket, with a cream fringe stripe pattern */
function plaid_(rx = 1, ry = rx) {
  const n = 256, [c, g] = canvas(n);
  g.fillStyle = '#b3262a'; g.fillRect(0, 0, n, n);
  const band = (p: number, w: number, col: string) => { g.fillStyle = col; g.fillRect(p, 0, w, n); g.fillRect(0, p, n, w); };
  band(40, 34, 'rgba(120,16,20,.55)'); band(168, 34, 'rgba(120,16,20,.55)'); band(110, 8, 'rgba(250,236,205,.8)'); band(236, 6, 'rgba(250,215,120,.7)'); band(20, 4, 'rgba(250,236,205,.6)');
  return tex(c, true, rx, ry);
}
/** a knitted blanket: red with a cream border and snowflakes, for a saddle cloth */
function snowflakeKnit_() {
  const n = 512, [c, g] = canvas(n);
  g.fillStyle = '#b8282b'; g.fillRect(0, 0, n, n);
  g.fillStyle = '#f2e6cc'; g.fillRect(0, 0, n, 34); g.fillRect(0, n - 34, n, 34); // the border at both long hems
  g.fillStyle = '#b8282b'; for (let x = 0; x < n; x += 32) { g.fillRect(x + 8, 10, 14, 14); g.fillRect(x + 8, n - 24, 14, 14); }
  g.strokeStyle = '#f2e6cc'; g.lineCap = 'round';
  for (const [x, y, s] of [[128, 150, 44], [384, 150, 44], [256, 300, 52], [128, 420, 40], [384, 420, 40]] as const) {
    g.lineWidth = 7;
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * TAU, ex = x + Math.cos(a) * s, ey = y + Math.sin(a) * s;
      g.beginPath(); g.moveTo(x, y); g.lineTo(ex, ey); g.stroke();
      g.lineWidth = 5; for (const t of [0.55]) { const mx = x + Math.cos(a) * s * t, my = y + Math.sin(a) * s * t; for (const d of [-0.7, 0.7]) { g.beginPath(); g.moveTo(mx, my); g.lineTo(mx + Math.cos(a + d) * s * 0.3, my + Math.sin(a + d) * s * 0.3); g.stroke(); } }
      g.lineWidth = 7;
    }
  }
  return tex(c, true);
}
/** rusty iron: dark grey with orange-brown blotches */
function rust_(rx = 1, ry = rx) {
  const n = 256, [c, g] = canvas(n), r = rng(11), a = vnoise(n, 8, r), b = vnoise(n, 40, r), img = g.createImageData(n, n);
  for (let i = 0; i < n * n; i++) {
    const t = Math.max(0, Math.min(1, (a[i] * 0.75 + b[i] * 0.35 - 0.45) * 2.4)), q = b[i];
    img.data[i * 4] = 62 + t * 96 + q * 14; img.data[i * 4 + 1] = 60 + t * 34 + q * 10; img.data[i * 4 + 2] = 62 - t * 30 + q * 8; img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0); return { map: tex(c, true, rx, ry), normal: normalMap(lum(c), n, 3, rx, ry) };
}

/** the night sky behind a scene: deep blue to a pale horizon, stars, a big soft moon at (mx, my) of the frame */
function nightSky_(mx = 0.7, my = 0.18) {
  const w = 1024, h = 1024, [c, g] = canvas(w, h), r = rng(21);
  const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#0b1430'); gr.addColorStop(0.55, '#1d3260'); gr.addColorStop(1, '#5a74a8');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 260; i++) { const y = r() * h * 0.7; g.fillStyle = `rgba(255,250,235,${0.3 + r() * 0.6})`; g.beginPath(); g.arc(r() * w, y, 0.6 + r() * 1.6, 0, TAU); g.fill(); }
  const x = mx * w, y = my * h, halo = g.createRadialGradient(x, y, 20, x, y, 220); halo.addColorStop(0, 'rgba(220,232,255,.55)'); halo.addColorStop(1, 'rgba(220,232,255,0)');
  g.fillStyle = halo; g.fillRect(0, 0, w, h);
  const moon = g.createRadialGradient(x - 14, y - 14, 4, x, y, 58); moon.addColorStop(0, '#fffdf2'); moon.addColorStop(1, '#e9e6d6');
  g.fillStyle = moon; g.beginPath(); g.arc(x, y, 56, 0, TAU); g.fill();
  g.fillStyle = 'rgba(180,180,170,.25)'; for (const [dx, dy, rr] of [[-18, -8, 12], [14, 12, 9], [6, -22, 6]]) { g.beginPath(); g.arc(x + dx, y + dy, rr, 0, TAU); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
/** a village at night seen from up high: sky with a moon, then down the hill snowy hills, pines, cottages with warm
 *  windows, a church and (townTree) the lit town tree. A tall picture laid behind a close-up as its background; the
 *  close-up slides it (repeat / offset) so row HORIZON lands where it wants the land to start. moon: x as a fraction of
 *  the width, y in rows above HORIZON */
export const BACK = 2048, HORIZON = 1700;
function village_(opts: { moon?: [number, number]; townTree?: boolean } = {}) {
  const w = BACK, h = BACK, [c, g] = canvas(w, h), r = rng(31), y0 = HORIZON - 260; // y0: the far hills
  const sky = g.createLinearGradient(0, 0, 0, HORIZON); sky.addColorStop(0, '#08102a'); sky.addColorStop(0.6, '#162a58'); sky.addColorStop(1, '#4d67a0');
  g.fillStyle = sky; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 700; i++) { g.fillStyle = `rgba(255,250,235,${0.3 + r() * 0.6})`; g.beginPath(); g.arc(r() * w, r() * (HORIZON - 200), 0.8 + r() * 2.2, 0, TAU); g.fill(); }
  const [mfx, mdy] = opts.moon ?? [0.66, 330], mx = w * mfx, my = HORIZON - mdy, halo = g.createRadialGradient(mx, my, 30, mx, my, 330); halo.addColorStop(0, 'rgba(220,232,255,.55)'); halo.addColorStop(1, 'rgba(220,232,255,0)');
  g.fillStyle = halo; g.fillRect(mx - 330, my - 330, 660, 660);
  const moon = g.createRadialGradient(mx - 20, my - 20, 6, mx, my, 86); moon.addColorStop(0, '#fffdf2'); moon.addColorStop(1, '#e6e3d2'); g.fillStyle = moon; g.beginPath(); g.arc(mx, my, 84, 0, TAU); g.fill();
  g.fillStyle = 'rgba(170,170,160,.25)'; for (const [dx, dy, rr] of [[-26, -12, 18], [22, 18, 13], [8, -32, 9]]) { g.beginPath(); g.arc(mx + dx, my + dy, rr, 0, TAU); g.fill(); }
  const hill = (yy: number, amp: number, col: string, ph: number) => { g.fillStyle = col; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 8) g.lineTo(x, yy + Math.sin(x / 260 + ph) * amp + Math.sin(x / 70 + ph * 2) * amp * 0.25); g.lineTo(w, h); g.fill(); };
  const tree = (x: number, y: number, s: number, col: string, snow = true) => { for (let k = 0; k < 3; k++) { const ty = y - k * s * 0.5, tw = s * (0.55 - k * 0.13); g.fillStyle = col; g.beginPath(); g.moveTo(x, ty - s * 0.7); g.lineTo(x - tw, ty); g.lineTo(x + tw, ty); g.fill(); if (snow) { g.fillStyle = 'rgba(225,235,250,.75)'; g.beginPath(); g.moveTo(x, ty - s * 0.7); g.lineTo(x - tw * 0.45, ty - s * 0.32); g.lineTo(x + tw * 0.3, ty - s * 0.4); g.fill(); } } };
  const glow = (x: number, y: number, rr: number, a: number) => { const gr = g.createRadialGradient(x, y, 1, x, y, rr); gr.addColorStop(0, `rgba(255,196,110,${a})`); gr.addColorStop(1, 'rgba(255,196,110,0)'); g.fillStyle = gr; g.fillRect(x - rr, y - rr, rr * 2, rr * 2); };
  hill(y0, 40, '#2e4472', 0.4); for (let i = 0; i < 40; i++) tree(r() * w, y0 + 10 + r() * 30, 34 + r() * 26, '#1c3044');
  hill(y0 + 90, 26, '#6c84b4', 1.9);
  const house = (x: number, y: number, s: number) => {
    g.fillStyle = '#3c2f36'; g.fillRect(x - s, y - s * 0.9, s * 2, s * 0.9);
    g.fillStyle = '#dfe7f6'; g.beginPath(); g.moveTo(x - s * 1.25, y - s * 0.85); g.lineTo(x, y - s * 1.75); g.lineTo(x + s * 1.25, y - s * 0.85); g.fill();
    g.fillStyle = '#4a3a3a'; g.fillRect(x + s * 0.45, y - s * 1.75, s * 0.28, s * 0.6); // a chimney
    for (const dx of [-0.55, 0.3]) { glow(x + dx * s + s * 0.12, y - s * 0.45, s * 1.1, 0.4); g.fillStyle = '#ffcf86'; g.fillRect(x + dx * s, y - s * 0.6, s * 0.25, s * 0.28); }
  };
  for (let i = 0; i < 22; i++) house(50 + i * 92 + r() * 40, y0 + 160 + r() * 70, 20 + r() * 12);
  const cx = w * 0.3; g.fillStyle = '#3a2e38'; g.fillRect(cx, y0 + 40, 60, 120); g.beginPath(); g.moveTo(cx - 10, y0 + 44); g.lineTo(cx + 30, y0 - 80); g.lineTo(cx + 70, y0 + 44); g.fill(); glow(cx + 30, y0 + 80, 46, 0.5); g.fillStyle = '#ffd896'; g.fillRect(cx + 22, y0 + 66, 16, 28);
  const tx = w * 0.5, ty = y0 + 230; if (opts.townTree !== false) { tree(tx, ty, 110, '#1f4a35', false);
  for (let i = 0; i < 40; i++) { const t = r(), y = ty - t * 95, x = tx + (r() - 0.5) * (1 - t) * 100; glow(x, y, 12, 0.9); g.fillStyle = ['#ffe28a', '#ff8a7a', '#9ee6ff'][i % 3]; g.fillRect(x - 2.5, y - 2.5, 5, 5); }
  g.fillStyle = '#ffe9a0'; g.beginPath(); g.arc(tx, ty - 104, 7, 0, TAU); g.fill(); glow(tx, ty - 104, 34, 0.8); }
  hill(HORIZON + 30, 18, '#55699a', 3.2); for (let i = 0; i < 30; i++) tree(r() * w, HORIZON + 70 + r() * 60, 40 + r() * 30, '#1a2c3e'); // the near hillside, mostly hidden by the ridge
  for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(255,255,255,${0.3 + r() * 0.5})`; g.beginPath(); g.arc(r() * w, r() * HORIZON, 1 + r() * 2.4, 0, TAU); g.fill(); } // falling snow
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** fit a square background picture to the frame like CSS cover (no stretching), keeping the column at fx (the moon)
 *  and the top in view */
export function coverBackground(t: THREE.Texture, aspect: number, fx = 0.5) {
  if (aspect < 1) { t.repeat.set(aspect, 1); t.offset.set(THREE.MathUtils.clamp(fx - aspect / 2, 0, 1 - aspect), 0); }
  else { t.repeat.set(1, 1 / aspect); t.offset.set(0, 1 - 1 / aspect); }
}
/** the view out of a stable window at night: sky and moon, snowy hills, pines, a lit cottage and a fence, frost
 *  creeping in from the corners */
function windowView_() {
  const w = 512, h = 448, [c, g] = canvas(w, h), r = rng(33);
  const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#0e1a3c'); gr.addColorStop(0.7, '#2f4a84'); gr.addColorStop(1, '#6d86bb');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(255,250,235,${0.3 + r() * 0.6})`; g.beginPath(); g.arc(r() * w, r() * h * 0.5, 0.6 + r() * 1.3, 0, TAU); g.fill(); }
  const mx = 380, my = 90, halo = g.createRadialGradient(mx, my, 10, mx, my, 120); halo.addColorStop(0, 'rgba(230,238,255,.6)'); halo.addColorStop(1, 'rgba(230,238,255,0)');
  g.fillStyle = halo; g.fillRect(0, 0, w, h); g.fillStyle = '#fffbe9'; g.beginPath(); g.arc(mx, my, 36, 0, TAU); g.fill();
  const hill = (y0: number, amp: number, col: string, ph: number) => { g.fillStyle = col; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 8) g.lineTo(x, y0 + Math.sin(x / 90 + ph) * amp); g.lineTo(w, h); g.fill(); };
  const pine = (x: number, y: number, s: number, col: string) => {
    g.fillStyle = col; for (let k = 0; k < 4; k++) { const ty = y - k * s * 0.55, tw = s * (0.9 - k * 0.18); g.beginPath(); g.moveTo(x, ty - s * 0.75); g.lineTo(x - tw, ty); g.lineTo(x + tw, ty); g.fill(); }
    g.fillStyle = 'rgba(240,246,255,.85)'; for (let k = 0; k < 4; k++) { const ty = y - k * s * 0.55, tw = s * (0.9 - k * 0.18); g.beginPath(); g.moveTo(x - tw, ty); g.lineTo(x - tw * 0.3, ty - s * 0.2); g.lineTo(x + tw * 0.6, ty - s * 0.08); g.lineTo(x + tw, ty); g.fill(); }
  };
  hill(300, 14, '#8fa3c9', 0); for (const [x, s] of [[60, 34], [110, 26], [440, 30], [480, 24]] as const) pine(x, 296, s, '#2b4a52');
  // the cottage: a box with a snowy roof and two warm windows
  g.fillStyle = '#4a3a3a'; g.fillRect(250, 280, 90, 54); g.fillStyle = '#eef3ff'; g.beginPath(); g.moveTo(238, 284); g.lineTo(295, 246); g.lineTo(352, 284); g.fill();
  for (const x of [262, 306]) { const lg = g.createRadialGradient(x + 11, 305, 2, x + 11, 305, 30); lg.addColorStop(0, 'rgba(255,200,110,.7)'); lg.addColorStop(1, 'rgba(255,200,110,0)'); g.fillStyle = lg; g.fillRect(x - 20, 275, 62, 60); g.fillStyle = '#ffd27a'; g.fillRect(x, 296, 22, 18); }
  hill(340, 10, '#c9d6ee', 1.7); hill(380, 8, '#e3ebf8', 3.1);
  g.strokeStyle = '#5a4a40'; g.lineWidth = 4; for (let x = 20; x < w; x += 46) { g.beginPath(); g.moveTo(x, 372); g.lineTo(x, 340); g.stroke(); } g.beginPath(); g.moveTo(0, 352); g.lineTo(w, 352); g.stroke();
  for (let i = 0; i < 120; i++) { g.fillStyle = `rgba(255,255,255,${0.4 + r() * 0.5})`; g.beginPath(); g.arc(r() * w, r() * h, 0.8 + r() * 1.6, 0, TAU); g.fill(); } // falling snow
  // frost: feathery branches from the four corners
  g.strokeStyle = 'rgba(235,245,255,.55)'; g.lineCap = 'round';
  const fern = (x: number, y: number, a: number, L: number, d: number) => { if (d > 3 || L < 6) return; const ex = x + Math.cos(a) * L, ey = y + Math.sin(a) * L; g.lineWidth = 3 - d * 0.7; g.beginPath(); g.moveTo(x, y); g.lineTo(ex, ey); g.stroke(); for (let k = 1; k <= 3; k++) { const t = k / 4, px = x + (ex - x) * t, py = y + (ey - y) * t; fern(px, py, a + 0.8, L * 0.4, d + 1); fern(px, py, a - 0.8, L * 0.4, d + 1); } };
  for (const [x, y, a] of [[0, 0, 0.8], [w, 0, 2.35], [0, h, -0.8], [w, h, -2.35]] as const) for (let k = -2; k <= 2; k++) fern(x, y, a + k * 0.28, 70 + r() * 40, 0);
  const fr = g.createRadialGradient(w / 2, h / 2, h * 0.35, w / 2, h / 2, h * 0.75); fr.addColorStop(0, 'rgba(225,238,255,0)'); fr.addColorStop(1, 'rgba(225,238,255,.5)'); g.fillStyle = fr; g.fillRect(0, 0, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

/** a soft round glow for a flame or a lamp */
export function glowSprite(color: number, size: number) {
  const [c, g] = canvas(64), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  s.scale.setScalar(size); return s;
}

/** felt: sheen, a fibre normal map */
export function feltMat(color: number, normal: THREE.Texture | null, k = 0.6, sheen = 0.9) {
  return new THREE.MeshPhysicalMaterial({ color, roughness: 0.92, sheen, sheenRoughness: 0.5, sheenColor: new THREE.Color(0.55, 0.5, 0.45), normalMap: normal, normalScale: new THREE.Vector2(k, k) });
}

/** an old oil lantern: a tin cap and ring, a glass chimney with a flame inside, four wire guards and a base. It lights
 *  the scene warm (a point light, no shadows: six shadow passes are too many for a phone). Origin = the ring on top */
export function lantern(scale = 1, lightPower = 5) {
  const g = new THREE.Group(); g.scale.setScalar(scale);
  const iron = new THREE.MeshStandardMaterial({ color: 0x3b3430, metalness: 0.7, roughness: 0.5, normalMap: dentNormal(), normalScale: new THREE.Vector2(0.5, 0.5) });
  const brass = new THREE.MeshStandardMaterial({ color: 0xb8893e, metalness: 0.85, roughness: 0.35 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xfff0d0, roughness: 0.08, transmission: 0, transparent: true, opacity: 0.32, emissive: 0xffb45a, emissiveIntensity: 0.55, depthWrite: false });
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, y: number) => { const o = new THREE.Mesh(geo, m); o.position.y = y; g.add(o); return o; };
  add(new THREE.TorusGeometry(0.045, 0.009, 10, 28), iron, -0.04);
  add(new THREE.CylinderGeometry(0.03, 0.11, 0.08, 32), iron, -0.12);
  add(new THREE.CylinderGeometry(0.115, 0.115, 0.018, 32), brass, -0.165);
  add(new THREE.SphereGeometry(0.095, 32, 20), glass, -0.28).scale.set(1, 1.25, 1);
  add(new THREE.CylinderGeometry(0.11, 0.12, 0.03, 32), brass, -0.405);
  add(new THREE.CylinderGeometry(0.12, 0.1, 0.07, 32), iron, -0.45);
  for (let k = 0; k < 4; k++) { // the wire guards bowing round the glass
    const a = (k / 4) * TAU + Math.PI / 4, pts = [-0.17, -0.22, -0.28, -0.34, -0.39].map((y, i) => new THREE.Vector3(Math.cos(a) * (0.1 + Math.sin((i / 4) * Math.PI) * 0.025), y, Math.sin(a) * (0.1 + Math.sin((i / 4) * Math.PI) * 0.025)));
    g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.006, 6), iron));
  }
  const flame = new THREE.Mesh(new THREE.SphereGeometry(0.022, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.9, 0.8), toneMapped: false }));
  flame.scale.set(1, 1.8, 1); flame.position.y = -0.3; g.add(flame);
  const glow = glowSprite(0xffb050, 0.55); glow.position.y = -0.29; g.add(glow);
  const light = new THREE.PointLight(0xffb15c, lightPower, 7, 1.6); light.position.y = -0.3; g.add(light);
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh && o !== flame) o.castShadow = true; });
  return { g, flame, glow, light };
}

/** a snowy pine: four stacked cones with snow caps */
export function pine(h: number, needles: THREE.Material, snow: THREE.Material) {
  const g = new THREE.Group();
  for (let k = 0; k < 4; k++) {
    const r = h * (0.36 - k * 0.07), y = h * (0.18 + k * 0.2), c = new THREE.Mesh(new THREE.ConeGeometry(r, h * 0.36, 20), needles); c.position.y = y; g.add(c);
    const s = new THREE.Mesh(new THREE.ConeGeometry(r * 0.75, h * 0.12, 20), snow); s.position.y = y + h * 0.1; g.add(s);
  }
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(h * 0.04, h * 0.05, h * 0.2, 10), needles); trunk.position.y = h * 0.05; g.add(trunk);
  return g;
}

/** snow: soft drifts (a displaced disc) with a sparkle normal map */
export function snowField(radius: number, seed = 4, bumps: [number, number, number, number][] = []) {
  const geo = new THREE.CircleGeometry(radius, 96, 0, TAU).rotateX(-Math.PI / 2), p = geo.attributes.position as THREE.BufferAttribute, r = rng(seed);
  const waves = Array.from({ length: 5 }, () => [r() * 2 - 1, r() * 2 - 1, 0.6 + r() * 1.2, r() * TAU] as const);
  // more rings so the drifts are smooth: CircleGeometry has only the centre and the rim
  const ring = new THREE.RingGeometry(0.001, radius, 96, 40).rotateX(-Math.PI / 2); geo.dispose();
  const q = ring.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < q.count; i++) {
    const x = q.getX(i), z = q.getZ(i); let y = 0;
    for (const [a, b, f, ph] of waves) y += Math.sin((x * a + z * b) * f + ph) * 0.025;
    for (const [bx, bz, br, bh] of bumps) { const d = Math.hypot(x - bx, z - bz) / br; if (d < 1) y += bh * (1 - d * d) ** 2; }
    q.setY(i, y);
  }
  void p; ring.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ color: 0x9eadc6, roughness: 0.72, normalMap: feltNormal(14, 14, 1.4, 8), normalScale: new THREE.Vector2(0.6, 0.6), emissive: 0x1a2640, emissiveIntensity: 0.2 });
  const m = new THREE.Mesh(ring, mat); m.receiveShadow = true; return m;
}

/** shell fur over every mesh whose material is marked userData.fur: `layers` copies pushed out along the normal, each
 *  keeping only round strand spots (smaller further out), darker at the root. `len(mesh)` scales the length per mesh
 *  (0 = none, e.g. short round the eyes). The shells share the mesh geometry and draw no shadows. */
export function addFur(root: THREE.Object3D, layers: number, len: number, density: number, lenOf: (m: THREE.Mesh) => number = () => 1) {
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !Array.isArray(m.material) && m.material.userData.fur) meshes.push(m); });
  const byMat = new Map<string, THREE.Material[]>();
  const shells = (base: THREE.Material, L: number) => {
    const key = base.uuid + L; let l = byMat.get(key); if (l) return l; l = [];
    for (let i = 1; i <= layers; i++) {
      const k = i / layers, m = (base as THREE.MeshPhysicalMaterial).clone(); m.userData = {}; m.normalMap = null;
      m.onBeforeCompile = (sh) => {
        sh.uniforms.uK = { value: k }; sh.uniforms.uLen = { value: L }; sh.uniforms.uDen = { value: density };
        sh.vertexShader = 'uniform float uK; uniform float uLen; uniform float uDen; varying vec3 vFurP;\n' + sh.vertexShader.replace('#include <begin_vertex>',
          'vec3 transformed = position + objectNormal * uLen * uK; transformed.y -= uLen * uK * uK * 0.4; vFurP = position * uDen;');
        sh.fragmentShader = 'uniform float uK; varying vec3 vFurP;\nfloat fh(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }\n' + sh.fragmentShader
          .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n vec3 cl = floor(vFurP); vec3 jt = vec3(fh(cl), fh(cl + 1.7), fh(cl + 3.3)) * 0.5 + 0.25; float rr = fh(cl + 7.1); if (length(fract(vFurP) - jt) > (1.0 - uK) * (0.42 + 0.3 * rr)) discard;')
          .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= mix(0.72, 1.12, uK);');
      };
      m.customProgramCacheKey = () => 'fur-shell';
      l.push(m);
    }
    byMat.set(key, l); return l;
  };
  for (const m of meshes) {
    const L = len * lenOf(m); if (L <= 0) continue;
    for (const mt of shells(m.material as THREE.Material, L)) {
      const s = new THREE.Mesh(m.geometry, mt); s.position.copy(m.position); s.quaternion.copy(m.quaternion); s.scale.copy(m.scale);
      s.userData.shell = true; m.parent!.add(s);
    }
  }
}

/** a coil of rope hanging on a peg */
export function ropeCoil(r: number, mat: THREE.Material) {
  const g = new THREE.Group();
  for (let k = 0; k < 4; k++) { const t = new THREE.Mesh(new THREE.TorusGeometry(r * (1 - k * 0.04), r * 0.13, 12, 48), mat); t.position.set(k * 0.012, -k * 0.02, 0); t.rotation.set(0, Math.PI / 2, 0.1 * k); g.add(t); }
  return g;
}

/** a rounded box (RoundedBoxGeometry) mesh */
export function rbox(w: number, h: number, d: number, r: number, m: THREE.Material) {
  return new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, r), m);
}

/** the painted textures are pure functions of their arguments and slow to paint (a fifth of a second for some): each is
 *  painted once per page and handed out as a fresh Texture on the same picture, so a window may still free its own */
const painted = new Map<string, unknown>();
function fresh<R>(v: R): R {
  if (v instanceof THREE.Texture) { const t = v.clone(); t.needsUpdate = true; return t as R; }
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fresh(x)])) as R;
  return v;
}
function memo<A extends unknown[], R>(name: string, f: (...a: A) => R): (...a: A) => R {
  return (...a: A) => { const key = name + JSON.stringify(a); if (!painted.has(key)) painted.set(key, f(...a)); return fresh(painted.get(key) as R); };
}
export const feltNormal = memo('feltNormal', feltNormal_);
export const knitNormal = memo('knitNormal', knitNormal_);
export const wrapNormal = memo('wrapNormal', wrapNormal_);
export const dentNormal = memo('dentNormal', dentNormal_);
export const planks = memo('planks', planks_);
export const straw = memo('straw', straw_);
export const plaid = memo('plaid', plaid_);
export const snowflakeKnit = memo('snowflakeKnit', snowflakeKnit_);
export const rust = memo('rust', rust_);
export const nightSky = memo('nightSky', nightSky_);
export const village = memo('village', village_);
export const windowView = memo('windowView', windowView_);
