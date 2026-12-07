// What the laptop shows: the briefing (Mina's letter, the house, the threats) and, during the mission, the floor
// plan with where Santa is and what is left to do. Drawn on a canvas that the laptop's screen uses as a texture.
import type { Level } from './level.ts';
import { FLOOR2 } from './level.ts';
import type { StealthSim } from './sim.ts';
import type { LaptopScreen } from './fp.ts';

const BG = '#0b1016', INK = '#d9e2ea', DIM = '#6f7f8c', ACC = '#5fe3c0', WARN = '#ffb020', RED = '#ff4a3d';
const MONO = '"SF Mono", "Menlo", "Consolas", "Roboto Mono", monospace';
const SANS = '"Pretendard", "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif';

// art from the UI set (public/ui), drawn once it has loaded; whatever is on screen is redrawn when a picture arrives
const IMG: Record<string, HTMLImageElement> = {};
let redraw: (() => void) | null = null;
function img(n: string) {
  let i = IMG[n];
  if (!i) { i = IMG[n] = new Image(); i.src = `${import.meta.env.BASE_URL}ui/${n}.webp`; i.onload = () => redraw?.(); }
  return i.complete && i.naturalWidth ? i : null;
}
function pic(g: CanvasRenderingContext2D, n: string, x: number, y: number, w: number, rot = 0) {
  const i = img(n); if (!i) return;
  const h = w * i.naturalHeight / i.naturalWidth;
  g.save(); g.translate(x + w / 2, y + h / 2); g.rotate(rot); g.drawImage(i, -w / 2, -h / 2, w, h); g.restore();
}
function box(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  g.fillStyle = 'rgba(18,26,36,0.9)'; g.fillRect(x, y, w, h);
  g.strokeStyle = 'rgba(255,255,255,0.14)'; g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
}
function head(g: CanvasRenderingContext2D, x: number, y: number, s: string) {
  g.fillStyle = ACC; g.fillRect(x, y - 13, 3, 17);
  g.font = `700 17px ${SANS}`; g.fillStyle = INK; g.fillText(s, x + 10, y);
}

function frame(g: CanvasRenderingContext2D, title: string, right: string, t: number) {
  const W = g.canvas.width, H = g.canvas.height;
  g.fillStyle = BG; g.fillRect(0, 0, W, H);
  g.fillStyle = 'rgba(255,255,255,0.015)'; for (let y = 0; y < H; y += 3) g.fillRect(0, y, W, 1);
  box(g, 8, 8, W - 16, 40);
  pic(g, 'emblem', 16, 12, 32);
  g.textBaseline = 'middle';
  g.font = `600 14px ${MONO}`; g.fillStyle = INK; g.fillText(`NORTH POLE OPS  ·  ${title}`, 60, 28);
  g.textAlign = 'right'; g.fillStyle = ACC; g.fillText('LIVE', W - 20, 28);
  const lw = g.measureText('LIVE').width;
  if (Math.floor(t * 2) % 2 === 0) { g.beginPath(); g.arc(W - 30 - lw, 28, 4, 0, 7); g.fill(); }
  g.fillStyle = DIM; g.fillText(right, W - 52 - lw, 28); g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
}

/** the house seen from above, one floor; returns the transform used */
function plan(g: CanvasRenderingContext2D, lv: Level, floor: 0 | 1, x0: number, y0: number, w: number, h: number) {
  const s = Math.min(w / 14.4, h / 10.4), ox = x0 + w / 2, oy = y0 + h / 2;
  const P = (x: number, z: number) => [ox + x * s, oy + z * s] as const;
  const fy = floor ? FLOOR2 : 0;
  // rooms
  for (const r of lv.rooms) {
    if ((r.y > 0 ? 1 : 0) !== floor) continue;
    const [a, b] = P(r.rect.x0, r.rect.z0), [c, d] = P(r.rect.x1, r.rect.z1);
    g.fillStyle = 'rgba(95,227,192,0.05)'; g.fillRect(a, b, c - a, d - b);
    g.font = `500 12px ${SANS}`; g.fillStyle = DIM; g.textAlign = 'center'; g.fillText(r.name, (a + c) / 2, b + 16); g.textAlign = 'left';
  }
  // furniture, faint; walls, bright
  for (const o of lv.map.obstacles) {
    if (o.kind !== 'box') continue;
    const onFloor = o.y0 < fy + 1.5 && o.h > fy + 0.2 && o.y0 >= fy - 0.25;
    if (!onFloor || o.tag === 'floor' || o.tag === 'peak' || o.tag === 'glass') continue;
    const [a, b] = P(o.x - o.hw, o.z - o.hd), [c, d] = P(o.x + o.hw, o.z + o.hd);
    if (o.tag === 'wall' || o.tag === 'brick') {
      if (o.y0 > fy + 1.0) continue;   // above a door
      g.fillStyle = INK; g.fillRect(a, b, c - a, d - b);
    } else if (o.tag === 'stair') {
      g.strokeStyle = 'rgba(217,226,234,0.35)'; g.lineWidth = 1; g.strokeRect(a, b, c - a, d - b);
    } else { g.fillStyle = 'rgba(217,226,234,0.14)'; g.fillRect(a, b, c - a, d - b); }
  }
  for (const o of lv.map.obstacles) if (o.kind === 'cyl' && o.y0 <= fy + 0.2 && o.h > fy) { const [a, b] = P(o.x, o.z); g.fillStyle = 'rgba(217,226,234,0.14)'; g.beginPath(); g.arc(a, b, o.r * s, 0, 7); g.fill(); }
  // loose boards
  for (const c of lv.creaky) {
    if ((c.y > 0 ? 1 : 0) !== floor) continue;
    const [a, b] = P(c.x0, c.z0), [cc, d] = P(c.x1, c.z1);
    g.save(); g.beginPath(); g.rect(a, b, cc - a, d - b); g.clip();
    g.strokeStyle = 'rgba(255,176,32,0.35)'; g.lineWidth = 1;
    for (let k = -h; k < w; k += 8) { g.beginPath(); g.moveTo(a + k, b); g.lineTo(a + k + (d - b), d); g.stroke(); }
    g.restore();
  }
  return P;
}

function diamond(g: CanvasRenderingContext2D, x: number, y: number, r: number, col: string, fill = false) {
  g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y); g.closePath();
  if (fill) { g.fillStyle = col; g.fill(); } else { g.strokeStyle = col; g.lineWidth = 2; g.stroke(); }
}

const LETTER = [
  'Dear Santa,',
  'I have been good almost all year.',
  'Biscuit has been good too (mostly).',
  'Please could I have a telescope',
  'so I can see you coming.',
  'Cookies are on the table.',
  '            Love, Mina (7)',
];

export function drawBriefing(scr: LaptopScreen, lv: Level, page: number, t: number) {
  redraw = () => drawBriefing(scr, lv, page, t);
  const g = scr.ctx, W = scr.canvas.width, H = scr.canvas.height;
  frame(g, page === 1 ? 'FLOOR PLAN' : 'BRIEFING', `${page + 1}/3`, t);
  if (page === 0) {
    // the target
    box(g, 8, 56, 238, 378);
    head(g, 20, 82, '목표: 미나 (7)');
    pic(g, 'dossier-photos-mina', 30, 96, 186, -0.04);
    pic(g, 'paper-tape', 14, 92, 70, -0.5);
    const rows: [string, string][] = [['주소', '눈송이길 12'], ['취침', '21:00'], ['경계', '낮음']];
    g.font = `500 13px ${SANS}`;
    rows.forEach(([a, b], i) => {
      const y = 352 + i * 26;
      g.fillStyle = DIM; g.fillText(a, 22, y); g.fillStyle = INK; g.fillText(b, 84, y);
      g.fillStyle = 'rgba(255,255,255,0.1)'; g.fillRect(22, y + 8, 210, 1); g.fillRect(72, y - 14, 1, 18);
    });
    // her letter
    box(g, 254, 56, 252, 378);
    pic(g, 'paper-letter', 270, 66, 210, 0.03);
    pic(g, 'paper-clip', 432, 58, 26, 0.1);
    g.font = `600 11px ${MONO}`; g.fillStyle = DIM; g.fillText('LETTER (TRANSCRIPT)', 268, 346);
    g.fillStyle = ACC; g.fillRect(268, 358, 3, 44);
    g.font = `500 15px ${SANS}`; g.fillStyle = INK;
    g.fillText('망원경 갖고 싶어요.', 280, 374); g.fillText('산타 오는 거 보게요. 쿠키는 식탁에!', 280, 396);
    // the job
    box(g, 514, 56, 246, 378);
    head(g, 526, 82, '임무');
    const obj = ['트리 밑에 선물 두기', '미나의 양말 채우기', '굴뚝으로 나가기', '선택: 쿠키와 우유'];
    g.font = `500 14px ${SANS}`;
    obj.forEach((o, i) => {
      const y = 112 + i * 28;
      g.strokeStyle = i < 3 ? ACC : DIM; g.lineWidth = 1.5; g.strokeRect(530, y - 12, 13, 13);
      g.fillStyle = i < 3 ? INK : DIM; g.fillText(o, 552, y);
      g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(530, y + 8, 216, 1);
    });
    pic(g, 'dossier-photos-biscuit', 532, 236, 130, 0.05);
    pic(g, 'paper-stamp', 664, 300, 82, -0.2);
    g.fillStyle = WARN; g.fillRect(526, 404, 3, 20);
    g.font = `500 13px ${SANS}`; g.fillStyle = INK; g.fillText('주의: 비스킷 (개) · 귀가 밝음', 536, 419);
  } else if (page === 1) {
    box(g, 8, 56, W - 16, H - 112);
    g.font = `600 14px ${MONO}`; g.fillStyle = ACC; g.fillText('1F', 24, 78); g.fillText('2F', W / 2 + 12, 78);
    const P1 = plan(g, lv, 0, 20, 84, W / 2 - 30, H - 150);
    const P2 = plan(g, lv, 1, W / 2 + 4, 84, W / 2 - 30, H - 150);
    g.strokeStyle = 'rgba(255,176,32,0.8)'; g.setLineDash([5, 5]); g.lineWidth = 1.5; g.beginPath();
    lv.dog.route.forEach(([x, z], i) => { const [a, b] = P1(x, z); if (i) g.lineTo(a, b); else g.moveTo(a, b); });
    g.closePath(); g.stroke(); g.setLineDash([]);
    ring(g, ...P1(lv.dog.x, lv.dog.z), WARN); ring(g, ...P2(lv.kid.x, lv.kid.z), WARN);
    const sp = lv.spawn; const [sx, sz] = P1(sp.x, sp.z);
    g.fillStyle = ACC; g.beginPath(); g.moveTo(sx, sz - 8); g.lineTo(sx + 7, sz + 6); g.lineTo(sx - 7, sz + 6); g.closePath(); g.fill();
    for (const s of lv.steps) { if (s.id === 'exit') continue; const [a, b] = (s.y > 0 ? P2 : P1)(s.x, s.z); ring(g, a, b, s.optional ? DIM : ACC); }
    legend(g, H);
  } else {
    box(g, 8, 56, 374, 378); box(g, 390, 56, 370, 378);
    head(g, 20, 82, '장비');
    const rows: [string, string, string][] = [
      ['icons-actions-throw', '눈덩이 × 3', '던진 곳에서 소리가 난다. 개를 유인.'],
      ['icons-actions-sound', '헤드셋', '본부 틴슬과 무전.'],
      ['icons-actions-laptop', '노트북', '실시간 도면. 화면 불빛이 몸을 드러낸다.'],
    ];
    rows.forEach(([ic, a, b], i) => {
      const y = 104 + i * 92;
      g.fillStyle = 'rgba(255,255,255,0.05)'; g.fillRect(20, y, 350, 80);
      pic(g, ic, 32, y + 18, 44);
      g.font = `700 16px ${SANS}`; g.fillStyle = ACC; g.fillText(a, 92, y + 32);
      g.font = `400 13px ${SANS}`; g.fillStyle = INK; g.fillText(b, 92, y + 56);
    });
    head(g, 402, 82, '규칙');
    const rules: [string, string][] = [
      ['icons-mission-eye', '빛 속에서는 잘 보인다. 웅크리면 덜 보이고 발소리도 작다.'],
      ['icons-mission-noise', '뛰면 집 전체에 들린다.'],
      ['icons-mission-creak', '헐거운 바닥과 장난감을 조심.'],
      ['icons-mission-dog', '의심 표시가 가득 차면 발각.'],
    ];
    rules.forEach(([ic, r], i) => {
      const y = 104 + i * 72;
      pic(g, ic, 404, y + 8, 40);
      g.font = `400 13px ${SANS}`; g.fillStyle = INK;
      wrap(g, r, 458, y + 26, 290, 19);
    });
  }
  box(g, 8, H - 46, W - 16, 38);
  g.font = `500 13px ${MONO}`; g.fillStyle = DIM; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(page < 2 ? '◀ ▶  페이지  ·  클릭해서 다음' : '클릭해서 작전 개시', W / 2, H - 27);
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  scr.tex.needsUpdate = true;
}

function ring(g: CanvasRenderingContext2D, x: number, y: number, col: string) {
  g.strokeStyle = col; g.lineWidth = 2.5; g.beginPath(); g.arc(x, y, 8, 0, 7); g.stroke();
  g.fillStyle = col; g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill();
}
function legend(g: CanvasRenderingContext2D, H: number) {
  g.font = `500 13px ${SANS}`; g.textBaseline = 'middle';
  const items: [string, string][] = [[ACC, '목표'], [WARN, '개 · 아이'], ['rgba(255,176,32,0.6)', '삐걱이는 바닥']];
  items.forEach(([c, s], i) => {
    const x = 24 + i * 150, y = H - 72;
    if (i < 2) { g.strokeStyle = c; g.lineWidth = 2; g.beginPath(); g.arc(x + 6, y, 6, 0, 7); g.stroke(); }
    else { g.strokeStyle = c; g.lineWidth = 1.5; for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(x + k * 5, y + 6); g.lineTo(x + k * 5 + 6, y - 6); g.stroke(); } }
    g.fillStyle = INK; g.fillText('= ' + s, x + 18, y);
  });
  g.textBaseline = 'alphabetic';
}
function wrap(g: CanvasRenderingContext2D, s: string, x: number, y: number, w: number, lh: number) {
  let line = '';
  for (const word of s.split(' ')) {
    const t = line ? line + ' ' + word : word;
    if (g.measureText(t).width > w && line) { g.fillText(line, x, y); y += lh; line = word; } else line = t;
  }
  if (line) g.fillText(line, x, y);
}

export function drawMap(scr: LaptopScreen, sim: StealthSim, t: number) {
  const g = scr.ctx, W = scr.canvas.width, H = scr.canvas.height, lv = sim.lv;
  const floor: 0 | 1 = sim.me.y > 1.5 ? 1 : 0;
  redraw = null;
  frame(g, floor ? 'FLOOR PLAN · 2F' : 'FLOOR PLAN · 1F', `${Math.floor(sim.t / 60)}:${String(Math.floor(sim.t % 60)).padStart(2, '0')}`, t);
  box(g, 8, 56, W - 16, H - 64);
  const P = plan(g, lv, floor, 20, 62, W - 40, H - 100);
  legend(g, H + 46);
  for (const s of lv.steps) {
    if (sim.done.has(s.id) || (s.y > 0 ? 1 : 0) !== floor) continue;
    const [a, b] = P(s.x, s.z); ring(g, a, b, s.optional ? DIM : ACC);
    if (sim.next?.id === s.id) { g.strokeStyle = `rgba(95,227,192,${0.6 * (1 - (t % 1))})`; g.lineWidth = 2; g.beginPath(); g.arc(a, b, 10 + (t % 1) * 14, 0, 7); g.stroke(); }
  }
  // the dog: where it is, on the ground floor (a ping every second, it fades)
  if (!floor) {
    const k = 1 - (t % 1); const [a, b] = P(sim.dog.x, sim.dog.z);
    g.fillStyle = WARN; g.beginPath(); g.arc(a, b, 6, 0, 7); g.fill();
    g.strokeStyle = `rgba(255,176,32,${k * 0.7})`; g.lineWidth = 2; g.beginPath(); g.arc(a, b, 6 + (1 - k) * 18, 0, 7); g.stroke();
  } else {
    const [a, b] = P(lv.kid.x, lv.kid.z); g.fillStyle = sim.kid.state === 'awake' ? RED : WARN; g.beginPath(); g.arc(a, b, 6, 0, 7); g.fill();
  }
  // Santa: a pointed marker
  const [mx, mz] = P(sim.me.x, sim.me.z), yaw = sim.me.yaw;
  g.save(); g.translate(mx, mz); g.rotate(-yaw + Math.PI);
  g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(0, -11); g.lineTo(7, 8); g.lineTo(0, 4); g.lineTo(-7, 8); g.closePath(); g.fill();
  g.restore();
  scr.tex.needsUpdate = true;
}
