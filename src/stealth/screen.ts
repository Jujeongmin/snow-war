// What the laptop shows: the briefing (Mina's letter, the house, the threats) and, during the mission, the floor
// plan with where Santa is and what is left to do. Drawn on a canvas that the laptop's screen uses as a texture.
import type { Level } from './level.ts';
import { FLOOR2 } from './level.ts';
import type { StealthSim } from './sim.ts';
import type { LaptopScreen } from './fp.ts';

const BG = '#0b1016', INK = '#d9e2ea', DIM = '#6f7f8c', ACC = '#5fe3c0', WARN = '#ffb020', RED = '#ff4a3d';
const MONO = '"SF Mono", "Menlo", "Consolas", "Roboto Mono", monospace';
const SANS = '"Pretendard", "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif';

function frame(g: CanvasRenderingContext2D, title: string, right: string, t: number) {
  const W = g.canvas.width, H = g.canvas.height;
  g.fillStyle = BG; g.fillRect(0, 0, W, H);
  // faint scan lines
  g.fillStyle = 'rgba(255,255,255,0.018)'; for (let y = 0; y < H; y += 3) g.fillRect(0, y, W, 1);
  g.fillStyle = '#121a22'; g.fillRect(0, 0, W, 34);
  g.font = `600 14px ${MONO}`; g.fillStyle = ACC; g.textBaseline = 'middle';
  g.fillText('NORTH POLE OPS', 16, 17);
  g.fillStyle = INK; g.fillText(title, 170, 17);
  g.textAlign = 'right'; g.fillStyle = DIM; g.fillText(right, W - 16, 17); g.textAlign = 'left';
  // blinking record dot
  if (Math.floor(t * 2) % 2 === 0) { g.fillStyle = RED; g.beginPath(); g.arc(W - 16 - g.measureText(right).width - 14, 17, 4, 0, 7); g.fill(); }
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
  const g = scr.ctx, W = scr.canvas.width, H = scr.canvas.height;
  frame(g, 'OPERATION SILENT NIGHT', `HOUSE 1 / 5   ${page + 1}/3`, t);
  g.textBaseline = 'alphabetic';
  if (page === 0) {
    g.font = `700 30px ${SANS}`; g.fillStyle = INK; g.fillText('미나네 집', 32, 92);
    g.font = `500 15px ${MONO}`; g.fillStyle = DIM; g.fillText('TARGET  MINA, 7      ASSET  1 PRESENT, 1 STOCKING', 32, 120);
    // the letter, on paper
    g.save(); g.translate(400, 150); g.rotate(-0.03);
    g.fillStyle = '#efe8d8'; g.fillRect(0, 0, 330, 260);
    g.strokeStyle = 'rgba(80,110,160,0.25)'; for (let y = 40; y < 250; y += 28) { g.beginPath(); g.moveTo(14, y + 6); g.lineTo(316, y + 6); g.stroke(); }
    g.fillStyle = '#2a3550'; g.font = `italic 17px Georgia, serif`;
    LETTER.forEach((l, i) => g.fillText(l, 18, 38 + i * 28));
    g.restore();
    g.font = `500 16px ${SANS}`; g.fillStyle = INK;
    const obj = ['트리 밑에 선물 두기', '2층 미나의 양말 채우기', '굴뚝으로 빠져나오기'];
    obj.forEach((o, i) => { diamond(g, 42, 172 + i * 38, 6, ACC, i === 0); g.fillText(o, 60, 178 + i * 38); });
    g.fillStyle = DIM; g.font = `500 14px ${SANS}`; g.fillText('선택: 쿠키와 우유 (소리 주의)', 60, 178 + 3 * 38);
    g.fillStyle = WARN; g.fillText('발각되면 작전 실패. 아무도 깨우지 말 것.', 32, 400);
  } else if (page === 1) {
    g.font = `600 15px ${MONO}`; g.fillStyle = DIM; g.fillText('1F', 32, 64); g.fillText('2F', W / 2 + 12, 64);
    const P1 = plan(g, lv, 0, 20, 72, W / 2 - 30, H - 150);
    const P2 = plan(g, lv, 1, W / 2 + 4, 72, W / 2 - 30, H - 150);
    // the dog's rounds
    g.strokeStyle = 'rgba(255,176,32,0.8)'; g.setLineDash([5, 5]); g.lineWidth = 1.5; g.beginPath();
    lv.dog.route.forEach(([x, z], i) => { const [a, b] = P1(x, z); if (i) g.lineTo(a, b); else g.moveTo(a, b); });
    g.closePath(); g.stroke(); g.setLineDash([]);
    const [dx, dz] = P1(lv.dog.x, lv.dog.z); g.fillStyle = WARN; g.beginPath(); g.arc(dx, dz, 6, 0, 7); g.fill();
    const [kx, kz] = P2(lv.kid.x, lv.kid.z); g.fillStyle = WARN; g.beginPath(); g.arc(kx, kz, 6, 0, 7); g.fill();
    // entry and goals
    const sp = lv.spawn; const [sx, sz] = P1(sp.x, sp.z); g.strokeStyle = ACC; g.lineWidth = 2; g.strokeRect(sx - 7, sz - 7, 14, 14);
    for (const s of lv.steps) { if (s.id === 'exit') continue; const [a, b] = (s.y > 0 ? P2 : P1)(s.x, s.z); diamond(g, a, b, 7, s.optional ? DIM : ACC, !s.optional); }
    g.font = `500 14px ${SANS}`;
    const leg = [[WARN, '비스킷 (개) · 순찰 경로'], [WARN, '미나 (잠귀가 밝음)'], ['rgba(255,176,32,0.6)', '삐걱이는 바닥'], [ACC, '목표 · 진입점']];
    leg.forEach(([c, s], i) => { g.fillStyle = c; g.fillRect(32 + i * 180, H - 52, 10, 10); g.fillStyle = INK; g.fillText(s, 48 + i * 180, H - 42); });
  } else {
    g.font = `700 22px ${SANS}`; g.fillStyle = INK; g.fillText('장비', 32, 84);
    const rows: [string, string][] = [
      ['눈덩이 × 3', '던지면 떨어진 곳에서 소리가 난다. 개를 다른 곳으로 유인.'],
      ['헤드셋', '본부 틴슬과 무전. 상황을 알려준다.'],
      ['노트북', '실시간 도면. 단, 화면 불빛이 몸을 드러낸다.'],
    ];
    rows.forEach(([a, b], i) => { g.font = `600 17px ${SANS}`; g.fillStyle = ACC; g.fillText(a, 32, 132 + i * 54); g.font = `400 15px ${SANS}`; g.fillStyle = INK; g.fillText(b, 190, 132 + i * 54); });
    g.font = `700 22px ${SANS}`; g.fillStyle = INK; g.fillText('규칙', 32, 316);
    const rules = ['빛 속에서는 잘 보인다. 웅크리면 덜 보이고, 발소리도 작다.', '뛰면 집 전체에 들린다. 장난감과 헐거운 바닥을 조심.', '의심 표시가 가득 차면 발각.'];
    g.font = `400 15px ${SANS}`; rules.forEach((r, i) => { g.fillStyle = INK; g.fillText(r, 32, 352 + i * 30); });
  }
  g.font = `500 14px ${MONO}`; g.fillStyle = DIM; g.textAlign = 'right';
  g.fillText(page < 2 ? 'NEXT  ›' : 'START  ›', W - 24, H - 18); g.textAlign = 'left';
  scr.tex.needsUpdate = true;
}

export function drawMap(scr: LaptopScreen, sim: StealthSim, t: number) {
  const g = scr.ctx, W = scr.canvas.width, H = scr.canvas.height, lv = sim.lv;
  const floor: 0 | 1 = sim.me.y > 1.5 ? 1 : 0;
  frame(g, floor ? 'FLOOR PLAN  2F' : 'FLOOR PLAN  1F', `${Math.floor(sim.t / 60)}:${String(Math.floor(sim.t % 60)).padStart(2, '0')}`, t);
  const P = plan(g, lv, floor, 20, 48, W - 40, H - 70);
  for (const s of lv.steps) {
    if (sim.done.has(s.id) || (s.y > 0 ? 1 : 0) !== floor) continue;
    const [a, b] = P(s.x, s.z); const on = sim.next?.id === s.id; diamond(g, a, b, on ? 9 : 6, s.optional ? DIM : ACC, on);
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
