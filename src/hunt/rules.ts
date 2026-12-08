// Numbers for one round of Real Santa Hunt, the head-count formula and the mission table. Everything here can be
// tuned; the balance tool (tools/hunt-balance.ts) is how to check a change.

export const ROUND_SEC = 300, BOTS = 20, MATCH_WAIT_SEC = 20;
export const SNOWBALLS = 3, TRAPS_PER_KID = 2, WRONG_HIT_COOLDOWN = 3, CAROL_COOLDOWN = 30, CAROL_RADIUS = 10;
export const RESCUE_SEC = 3, STAR_SEC = 5, METER_GOAL = 100, THROW_RANGE = 12;

export type MissionKind = 'list' | 'wrap' | 'stocking' | 'chimney' | 'sleigh' | 'reindeer' | 'tree';
/** sec = seconds held in place, loud = 0..1 how far the sound carries, points = toward the shared meter */
export interface MissionDef { kind: MissionKind; name: string; sec: number; loud: number; points: number }

export const MISSIONS: Record<MissionKind, MissionDef> = {
  list: { kind: 'list', name: '착한 아이 명단 확인', sec: 3, loud: 0.2, points: 16 },
  wrap: { kind: 'wrap', name: '선물 포장', sec: 4, loud: 0.45, points: 24 },
  stocking: { kind: 'stocking', name: '양말 채우기', sec: 4, loud: 0.5, points: 24 },
  chimney: { kind: 'chimney', name: '굴뚝 점검', sec: 4, loud: 0.5, points: 28 },
  sleigh: { kind: 'sleigh', name: '썰매 정비', sec: 5, loud: 0.8, points: 40 },
  reindeer: { kind: 'reindeer', name: '순록 돌보기', sec: 5, loud: 0.8, points: 40 },
  tree: { kind: 'tree', name: '트리 장식', sec: 5, loud: 0.85, points: 44 },
};

/** real santas in a round: one per four people, at least one */
export function santaCount(humans: number): number { return Math.max(1, Math.ceil(humans / 4)); }
/** kid places (humans first, AI fills the rest): at least three kids per santa */
export function kidSlots(humans: number): number { const s = santaCount(humans); return Math.max(3 * s, humans - s); }
