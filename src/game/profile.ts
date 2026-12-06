// The player's saved profile: name, experience and level, what is unlocked, chosen looks, daily missions, settings.
import type { BallType } from '../sim/rules.ts';
import { BALLS } from '../sim/rules.ts';

export interface Looks { hat: number; sweater: number; scarf: number }
export interface Settings { sens: number; vol: number; music: number; invert: boolean; quality: 'auto' | 'high' | 'low' }
export interface MissionState { id: string; have: number; done: boolean }
export interface ProfileData {
  name: string; xp: number; ball: BallType; looks: Looks; settings: Settings;
  day: string; missions: MissionState[]; best: { target: number; raid: number }; wins: number; games: number;
}
/** counts gathered during one game, fed to missions and experience */
export interface Tally { hitsFull: number; returns: number; captures: number; kos: number; walls: number; tackles: number; win: boolean; raidWave: number; target: number; score: number }
export const emptyTally = (): Tally => ({ hitsFull: 0, returns: 0, captures: 0, kos: 0, walls: 0, tackles: 0, win: false, raidWave: 0, target: 0, score: 0 });

export const MISSIONS: { id: string; text: string; need: number; key: keyof Tally }[] = [
  { id: 'full5', text: '꽉 뭉친 눈덩이로 5번 맞히기', need: 5, key: 'hitsFull' },
  { id: 'ret1', text: '선물 쟁탈: 우리 자루 1번 되찾기', need: 1, key: 'returns' },
  { id: 'cap1', text: '선물 쟁탈: 상대 자루 1번 가져오기', need: 1, key: 'captures' },
  { id: 'ko10', text: '10번 쓰러뜨리기', need: 10, key: 'kos' },
  { id: 'wall3', text: '눈벽 3번 세우기', need: 3, key: 'walls' },
  { id: 'tackle2', text: '돌진으로 2번 넘어뜨리기', need: 2, key: 'tackles' },
  { id: 'win1', text: '대전 1번 이기기', need: 1, key: 'win' },
  { id: 'raid5', text: '크람푸스 습격 5파 넘기기', need: 5, key: 'raidWave' },
  { id: 'tgt1500', text: '사격 도전 1500점 넘기기', need: 1500, key: 'target' },
];
export const MISSION_XP = 150;

/** experience needed to go from level n to n + 1 */
export const xpToNext = (n: number) => 200 + 60 * n;
export function levelOf(xp: number): { level: number; into: number; need: number } {
  let level = 1, left = xp;
  while (left >= xpToNext(level)) { left -= xpToNext(level); level++; }
  return { level, into: left, need: xpToNext(level) };
}

// what each level unlocks (look indices refer to COSMETICS in render/characters.ts)
export type Unlock = { kind: 'ball'; ball: BallType } | { kind: 'hat' | 'sweater' | 'scarf'; index: number };
export const UNLOCKS: Record<number, Unlock> = {
  2: { kind: 'scarf', index: 1 }, 3: { kind: 'ball', ball: 'ice' }, 4: { kind: 'hat', index: 1 }, 5: { kind: 'ball', ball: 'big' },
  6: { kind: 'sweater', index: 1 }, 7: { kind: 'scarf', index: 2 }, 8: { kind: 'ball', ball: 'glitter' }, 9: { kind: 'hat', index: 2 },
  10: { kind: 'sweater', index: 2 }, 11: { kind: 'scarf', index: 3 }, 12: { kind: 'hat', index: 3 }, 13: { kind: 'sweater', index: 3 },
  14: { kind: 'hat', index: 4 }, 15: { kind: 'scarf', index: 4 }, 16: { kind: 'sweater', index: 4 }, 18: { kind: 'hat', index: 5 }, 20: { kind: 'sweater', index: 5 },
};
export function unlockedLooks(level: number, kind: 'hat' | 'sweater' | 'scarf'): number[] {
  const out = [0]; for (const [l, u] of Object.entries(UNLOCKS)) if (+l <= level && u.kind === kind) out.push((u as { index: number }).index);
  return out;
}
export const ballUnlocked = (b: BallType, level: number) => BALLS[b].level <= level;

const KEY = 'snowwar-profile-v1';
const today = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
function pickMissions(day: string): MissionState[] {
  let h = 0; for (const ch of day) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const pool = MISSIONS.map((m) => m.id), out: MissionState[] = [];
  // at most one for the sack rule a day (it is played only when picked against bots)
  const sack = ['ret1', 'cap1'];
  while (out.length < 3) {
    h = (h * 1103515245 + 12345) >>> 0; const id = pool.splice(h % pool.length, 1)[0]; out.push({ id, have: 0, done: false });
    if (sack.includes(id)) for (const o of sack) { const i = pool.indexOf(o); if (i >= 0) pool.splice(i, 1); }
  }
  return out;
}

export function loadProfile(): ProfileData {
  let p: ProfileData | null = null;
  try { p = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { p = null; }
  const def: ProfileData = {
    name: '', xp: 0, ball: 'normal', looks: { hat: 0, sweater: 0, scarf: 0 },
    settings: { sens: 1, vol: 0.8, music: 0.5, invert: false, quality: 'auto' },
    day: '', missions: [], best: { target: 0, raid: 0 }, wins: 0, games: 0,
  };
  p = { ...def, ...(p || {}), settings: { ...def.settings, ...(p?.settings || {}) }, looks: { ...def.looks, ...(p?.looks || {}) }, best: { ...def.best, ...(p?.best || {}) } };
  if (p.day !== today()) { p.day = today(); p.missions = pickMissions(p.day); }
  if (!p.name) p.name = '눈사람' + Math.floor(100 + Math.random() * 900);
  return p;
}
export function saveProfile(p: ProfileData) { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* storage full or blocked */ } }

export interface Reward { xp: number; from: number; to: number; unlocks: Unlock[]; missions: string[] }
/** add one game's tally: experience = personal score / 2 (x1.5 on a win) + missions */
export function applyGame(p: ProfileData, t: Tally): Reward {
  const from = levelOf(p.xp).level;
  let xp = Math.round(t.score / 2 * (t.win ? 1.5 : 1)) + 20;
  const done: string[] = [];
  if (p.day !== today()) { p.day = today(); p.missions = pickMissions(p.day); }
  for (const m of p.missions) {
    if (m.done) continue;
    const def = MISSIONS.find((d) => d.id === m.id); if (!def) continue;
    const v = def.key === 'win' ? (t.win ? 1 : 0) : (t[def.key] as number);
    m.have = def.key === 'target' || def.key === 'raidWave' ? Math.max(m.have, v) : m.have + v;
    if (m.have >= def.need) { m.done = true; xp += MISSION_XP; done.push(def.text); }
  }
  p.xp += xp; p.games++; if (t.win) p.wins++;
  if (t.target > p.best.target) p.best.target = t.target;
  if (t.raidWave > p.best.raid) p.best.raid = t.raidWave;
  const to = levelOf(p.xp).level, unlocks: Unlock[] = [];
  for (let l = from + 1; l <= to; l++) if (UNLOCKS[l]) unlocks.push(UNLOCKS[l]);
  saveProfile(p);
  return { xp, from, to, unlocks, missions: done };
}
export const missionText = (m: MissionState) => { const d = MISSIONS.find((x) => x.id === m.id); return d ? { text: d.text, need: d.need } : { text: m.id, need: 1 }; };
