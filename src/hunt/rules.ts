// Numbers for one round of Real Santa Hunt, the head-count formula and the mission table. Everything here can be
// tuned; the balance tool (tools/hunt-balance.ts) is how to check a change.

export const ROUND_SEC = 300, BOTS = 30, MATCH_WAIT_SEC = 20;
/** a round's start: everyone still while the role card shows; then the santas (and the bots) set off, the kids this much later */
export const SANTA_GO_SEC = 4, KID_GO_SEC = 9;
export const SNOWBALLS = 3, TRAPS_PER_KID = 2, WRONG_HIT_COOLDOWN = 5, FREEZE_COOLDOWN = 30, FREEZE_RADIUS = 10;
/** the freeze whistle: how long a freeze lasts (random between), the grace to stop after the whistle, and at most one
 *  heard move per santa per FREEZE_TELL_GAP seconds */
export const FREEZE_MIN = 2, FREEZE_MAX = 3, FREEZE_GRACE = 0.35, FREEZE_TELL_GAP = 1;
export const RESCUE_SEC = 3, METER_GOAL = 100, THROW_RANGE = 12;

export type MissionKind = 'list' | 'wrap' | 'stocking' | 'chimney' | 'sleigh' | 'reindeer' | 'tree';
/** a mission's steps, loudness and points are in missions.ts */
export interface MissionDef { kind: MissionKind; name: string }

export const MISSIONS: Record<MissionKind, MissionDef> = {
  list: { kind: 'list', name: '착한 아이 명단 확인' },
  wrap: { kind: 'wrap', name: '선물 포장' },
  stocking: { kind: 'stocking', name: '양말 채우기' },
  chimney: { kind: 'chimney', name: '굴뚝 점검' },
  sleigh: { kind: 'sleigh', name: '썰매 정비' },
  reindeer: { kind: 'reindeer', name: '순록 돌보기' },
  tree: { kind: 'tree', name: '트리 장식' },
};

/** real santas in a round: one per four people, at least one */
export function santaCount(humans: number): number { return Math.max(1, Math.ceil(humans / 4)); }
/** kid places (humans first, AI fills the rest): at least three kids per santa */
export function kidSlots(humans: number): number { const s = santaCount(humans); return Math.max(3 * s, humans - s); }
