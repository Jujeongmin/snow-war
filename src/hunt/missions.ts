// The missions as steps: what a santa does in a mission's minigame, step by step, and what each step sounds like.
// A step done right makes the mission's quiet work sound; a slip (a slipped bolt, a torn sheet) makes a loud sound and
// the step has to be tried again. A slip never stops a santa finishing: its only cost is the noise. Bots fake the same
// steps at a human pace and slip now and then, so one slip on its own never proves who is real.
// Shared by the rules (round.ts), the balance tool and the game page, so a number tuned here is the one that ships.
import type { MissionKind } from './rules.ts';

/** steps = how many steps the minigame has; work / slip = loudness (0..1) of a done step / a slip; points = meter */
export interface MissionSteps { steps: number; work: number; slip: number; points: number }

export const STEPS: Record<MissionKind, MissionSteps> = {
  list: { steps: 3, work: 0.2, slip: 0.8, points: 16 },
  wrap: { steps: 3, work: 0.3, slip: 0.85, points: 24 },
  stocking: { steps: 3, work: 0.3, slip: 0.85, points: 24 },
  chimney: { steps: 2, work: 0.35, slip: 0.9, points: 28 },
  sleigh: { steps: 3, work: 0.35, slip: 0.9, points: 40 },
  reindeer: { steps: 2, work: 0.35, slip: 0.9, points: 40 },
  tree: { steps: 3, work: 0.95, slip: 0.95, points: 0 }, // hanging the star: loud whatever you do
};

/** chance a faking bot slips on a step; seconds between a bot's steps; seconds a half-done mission waits for you */
export const BOT_SLIP = 0.15, BOT_BEAT: [number, number] = [1.2, 2.5], KEEP_SEC = 20;

export interface StepState { kind: MissionKind; done: number }

/** one step tried: ok advances, a slip does not. finished once every step is done */
export function stepResult(s: StepState, ok: boolean): { sound: 'work' | 'slip'; loud: number; finished: boolean } {
  const m = STEPS[s.kind];
  if (!ok) return { sound: 'slip', loud: m.slip, finished: false };
  s.done = Math.min(m.steps, s.done + 1);
  return { sound: 'work', loud: m.work, finished: s.done >= m.steps };
}
