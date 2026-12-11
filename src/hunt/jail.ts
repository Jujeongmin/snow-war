// The snowman jail by the town square: caught santas wait here until a free teammate holds `act` next to it.
import { RESCUE_SEC } from './rules.ts';
import type { Round, SantaInput } from './round.ts';
import type { Town } from '../town/world.ts';

/** the jail, in the back gardens of the middle block (where the tree stood before it moved to the crossroads) */
export function jailSpot(town: Town) { const p = town.yard ?? town.plaza; return { x: p.x - p.r - 3, z: p.z }; }
/** the snow pile next to the jail, where kids refill snowballs */
export function pileSpot(town: Town) { const j = jailSpot(town); return { x: j.x, z: j.z + 3.5 }; }

/** a caught santa goes to the jail */
export function jail(r: Round, slot: number) {
  const b = r.bodies[slot], j = jailSpot(r.town), n = r.bodies.filter((o) => o.jailed).length;
  b.jailed = true; b.moving = false; b.busy = null;
  b.x = j.x + Math.cos(n * 2.1) * 1.2; b.z = j.z + Math.sin(n * 2.1) * 1.2; b.y = 0;
}

export const RESCUE_REACH = 2;
const rescues = new WeakMap<Round, Map<number, { t: number; tick: number }>>();

/** a free real santa holding `act` within RESCUE_REACH of the jail for RESCUE_SEC frees every jailed teammate.
 *  It makes noise ('rescue', loud 0.6, once a second). Letting go starts it over */
export function stepRescue(r: Round, dt: number, santa: Map<number, SantaInput>) {
  let m = rescues.get(r); if (!m) rescues.set(r, (m = new Map()));
  const j = jailSpot(r.town), caught = r.santasIn.filter((n) => r.bodies[n].jailed);
  for (const n of r.santasIn) {
    const b = r.bodies[n], inp = santa.get(n);
    if (!caught.length || b.jailed || !inp?.act || Math.hypot(b.x - j.x, b.z - j.z) > RESCUE_REACH) { m.delete(n); continue; }
    let w = m.get(n); if (!w) m.set(n, (w = { t: 0, tick: 0 }));
    w.tick -= dt; if (w.tick <= 0) { w.tick += 1; r.emit('rescue', b, 0.6); }
    w.t += dt;
    if (w.t >= RESCUE_SEC) {
      caught.forEach((c, i) => { const o = r.bodies[c]; o.jailed = false; o.x = j.x + 2 + i * 0.8; o.z = j.z + 1.5; });
      m.clear(); return;
    }
  }
}
