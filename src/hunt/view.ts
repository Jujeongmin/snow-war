// What anyone on the kid side may know about the round: where every santa body is and what it visibly does, the
// meter and the clock. No bot flag, no santa list. This is the only round data the AI kid (kid.ts) gets.
import type { Round } from './round.ts';

/** a santa body as anyone can see it (no bot flag) */
export interface SeenBody { slot: number; x: number; z: number; moving: boolean; running: boolean; busy: boolean; jailed: boolean }
/** santas = real santas still in the round
 *  (everyone may know how many, never which), santasFree = of those, how many are not in jail */
export interface PublicView { time: number; bodies: SeenBody[]; meter: number; santas: number; santasFree: number }

/** who missed a carol beat is not in here: kids hear the off-beat ('carolOff' sounds) and work it out */
export function viewOf(r: Round): PublicView {
  return {
    time: r.time, meter: r.meter,
    santas: r.santasIn.length, santasFree: r.santasIn.filter((n) => !r.bodies[n].jailed).length,
    bodies: r.bodies.map((b) => ({ slot: b.slot, x: b.x, z: b.z, moving: b.moving, running: b.running, busy: b.busy !== null, jailed: b.jailed })),
  };
}
