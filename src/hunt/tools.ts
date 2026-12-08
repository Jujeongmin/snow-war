// Kid tools, judged with the answer (server / host side): snowballs point at a santa, bell traps ring only for a real
// santa, and a freeze whistle stops every bot santa dead while a real santa who moves before the release is heard.
import { FREEZE_COOLDOWN, FREEZE_GRACE, FREEZE_MAX, FREEZE_MIN, FREEZE_RADIUS, FREEZE_TELL_GAP, SNOWBALLS, THROW_RANGE, TRAPS_PER_KID, WRONG_HIT_COOLDOWN } from './rules.ts';
export { THROW_RANGE };
import { jail, pileSpot } from './jail.ts';
import type { Round } from './round.ts';

export interface Kid { id: number; x: number; z: number; balls: number; cooldown: number; traps: number; freezeCd: number; human: boolean }
export const PILE_RADIUS = 2.5, TRAP_RADIUS = 1.2;
export type HitResult = 'caught' | 'bot' | 'ignored';

export function newKid(id: number, x: number, z: number, human: boolean): Kid {
  return { id, x, z, balls: SNOWBALLS, cooldown: 0, traps: TRAPS_PER_KID, freezeCd: 0, human };
}
/** count down a kid's timers */
export function tickKid(k: Kid, dt: number) { k.cooldown = Math.max(0, k.cooldown - dt); k.freezeCd = Math.max(0, k.freezeCd - dt); }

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

/** a freeze: centre, start and release times (round clock), and when each santa was last heard moving in it */
export interface Freeze { x: number; z: number; t: number; end: number; told: Map<number, number> }
export function startFreeze(r: Round, kid: Kid, rand: () => number): Freeze | null {
  if (kid.freezeCd > 0) return null;
  kid.freezeCd = FREEZE_COOLDOWN;
  const t = r.time;
  return { x: kid.x, z: kid.z, t, end: t + FREEZE_MIN + rand() * (FREEZE_MAX - FREEZE_MIN), told: new Map() };
}
/** is this point frozen at time t */
export const inFreeze = (f: Freeze, x: number, z: number, t: number) => t >= f.t && t < f.end && Math.hypot(x - f.x, z - f.z) <= FREEZE_RADIUS;
/** a real santa moved at time t: heard ('freezeMove' where it stands) when it is free, inside, past the grace and not
 *  heard in the last FREEZE_TELL_GAP. Returns whether it was heard */
export function freezeMove(r: Round, f: Freeze, slot: number, t: number): boolean {
  const b = r.bodies[slot];
  if (b.jailed || !inFreeze(f, b.x, b.z, t) || t < f.t + FREEZE_GRACE) return false;
  const last = f.told.get(slot);
  if (last !== undefined && t - last < FREEZE_TELL_GAP) return false;
  f.told.set(slot, t);
  r.sounds.push({ kind: 'freezeMove', x: b.x, z: b.z, loud: 0.8, t, src: slot });
  return true;
}
