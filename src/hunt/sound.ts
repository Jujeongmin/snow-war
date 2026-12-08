// Sounds in a round and how a listener hears them. A SoundEvent knows which santa made it (src, a neutral slot
// number); a Clue is what reaches a kid: kind, a fuzzy spot and how fuzzy, never the source.
import type { MissionKind } from './rules.ts';

/** a mission kind = a step of that mission done right; slip = a step gone wrong (any mission, loud) */
export type SoundKind = MissionKind | 'step' | 'trap' | 'freezeMove' | 'rescue' | 'star' | 'grumble' | 'slip';
/** src = the santa's slot number (neutral). Never handed to a kid */
export interface SoundEvent { kind: SoundKind; x: number; z: number; loud: number; t: number; src: number }
export interface Clue { kind: SoundKind; x: number; z: number; err: number; t: number }

export const HEAR_RANGE = 40;

/** a clue if the sound reaches (lx, lz), else null. Carries HEAR_RANGE * loud; the spot is off by up to
 *  err = 2 + dist * (1.2 - loud) * 0.5, so far and quiet sounds are vaguer */
export function hear(lx: number, lz: number, ev: SoundEvent, rand: () => number): Clue | null {
  const dist = Math.hypot(ev.x - lx, ev.z - lz);
  if (dist > HEAR_RANGE * ev.loud) return null;
  const err = 2 + dist * (1.2 - ev.loud) * 0.5;
  const a = rand() * Math.PI * 2, r = err * Math.sqrt(rand());
  return { kind: ev.kind, x: ev.x + Math.cos(a) * r, z: ev.z + Math.sin(a) * r, err, t: ev.t };
}
