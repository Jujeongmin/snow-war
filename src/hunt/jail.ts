// The snowman jail by the town square: caught santas wait here until a free teammate holds `act` next to it.
import type { Round } from './round.ts';
import type { Town } from '../town/world.ts';

/** the jail, on the far side of the square from the tree */
export function jailSpot(town: Town) { const p = town.plaza; return { x: p.x - p.r - 3, z: p.z }; }
/** the snow pile next to the jail, where kids refill snowballs */
export function pileSpot(town: Town) { const j = jailSpot(town); return { x: j.x, z: j.z + 3.5 }; }

/** a caught santa goes to the jail */
export function jail(r: Round, slot: number) {
  const b = r.bodies[slot], j = jailSpot(r.town), n = r.bodies.filter((o) => o.jailed).length;
  b.jailed = true; b.moving = false; b.busy = null;
  b.x = j.x + Math.cos(n * 2.1) * 1.2; b.z = j.z + Math.sin(n * 2.1) * 1.2; b.y = 0;
}
