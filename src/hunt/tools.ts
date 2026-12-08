// Kid tools, judged with the answer (server / host side): snowballs point at a santa, bell traps ring only for a real
// santa, and a carol makes every bot santa sing along on the beat while a real santa has to press in time.
import { CAROL_COOLDOWN, CAROL_RADIUS, SNOWBALLS, THROW_RANGE, TRAPS_PER_KID, WRONG_HIT_COOLDOWN } from './rules.ts';
export { THROW_RANGE };
import { jail, pileSpot } from './jail.ts';
import type { Round } from './round.ts';

export interface Kid { id: number; x: number; z: number; balls: number; cooldown: number; traps: number; carolCd: number; human: boolean }
export const PILE_RADIUS = 2.5, TRAP_RADIUS = 1.2, BEAT_SLACK = 0.15;
export type HitResult = 'caught' | 'bot' | 'ignored';

export function newKid(id: number, x: number, z: number, human: boolean): Kid {
  return { id, x, z, balls: SNOWBALLS, cooldown: 0, traps: TRAPS_PER_KID, carolCd: 0, human };
}
/** count down a kid's timers */
export function tickKid(k: Kid, dt: number) { k.cooldown = Math.max(0, k.cooldown - dt); k.carolCd = Math.max(0, k.carolCd - dt); }

/** throw at a santa body. A real santa goes to jail; a bot grumbles and the kid has to wait */
export function throwAt(r: Round, kid: Kid, slot: number): HitResult {
  const b = r.bodies[slot];
  if (!b || b.jailed || kid.cooldown > 0 || kid.balls <= 0 || Math.hypot(b.x - kid.x, b.z - kid.z) > THROW_RANGE) return 'ignored';
  kid.balls--;
  if (r.isSanta(slot)) { jail(r, slot); return 'caught'; }
  kid.cooldown = WRONG_HIT_COOLDOWN; r.emit('grumble', b, 0.5);
  return 'bot';
}

/** at the snow pile by the jail, a kid's snowballs fill up again */
export function refill(r: Round, kid: Kid) {
  const p = pileSpot(r.town);
  if (Math.hypot(p.x - kid.x, p.z - kid.z) <= PILE_RADIUS) kid.balls = SNOWBALLS;
}

export interface Trap { x: number; z: number; by: number }
export function placeTrap(_r: Round, kid: Kid, traps: Trap[]): boolean {
  if (kid.traps <= 0) return false;
  kid.traps--; traps.push({ x: kid.x, z: kid.z, by: kid.id });
  return true;
}
/** a real, free santa on a trap rings it (and it is used up). Bots walk over them without a sound */
export function checkTraps(r: Round, traps: Trap[]) {
  for (let i = traps.length - 1; i >= 0; i--) {
    const t = traps[i];
    const s = r.santasIn.map((n) => r.bodies[n]).find((b) => !b.jailed && Math.hypot(b.x - t.x, b.z - t.z) <= TRAP_RADIUS);
    if (!s) continue;
    r.sounds.push({ kind: 'trap', x: t.x, z: t.z, loud: 0.7, t: r.time, src: s.slot });
    traps.splice(i, 1);
  }
}

/** beats = the four beat times (round clock) */
export interface Carol { x: number; z: number; t: number; beats: number[] }
export function startCarol(r: Round, kid: Kid): Carol | null {
  if (kid.carolCd > 0) return null;
  kid.carolCd = CAROL_COOLDOWN;
  const t = r.time;
  return { x: kid.x, z: kid.z, t, beats: [1, 1.6, 2.2, 2.8].map((d) => t + d) };
}
/** after the carol: every free real santa in range must have pressed within BEAT_SLACK of each beat.
 *  Each missed beat is heard ('carolOff' where the santa stands). Returns the slots that slipped */
export function judgeCarol(r: Round, c: Carol, presses: Map<number, number[]>): number[] {
  const out: number[] = [];
  for (const n of r.santasIn) {
    const b = r.bodies[n];
    if (b.jailed || Math.hypot(b.x - c.x, b.z - c.z) > CAROL_RADIUS) continue;
    const p = presses.get(n) ?? [];
    let miss = 0;
    for (const beat of c.beats) if (!p.some((t) => Math.abs(t - beat) <= BEAT_SLACK)) { miss++; r.sounds.push({ kind: 'carolOff', x: b.x, z: b.z, loud: 0.6, t: beat, src: n }); }
    if (miss) out.push(n);
  }
  return out;
}
