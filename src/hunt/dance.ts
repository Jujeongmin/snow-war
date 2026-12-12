// A real santa's urge to dance. It fills on its own through the round; a santa can let it out with a little dance
// (G, or the dance button) when no kid is looking, which empties it. Full, it can't be held in: the santa bursts into a
// longer, louder dance wherever he is. Bots never dance, so a kid who sees a santa dancing has found a real one.
//
// A dance I let out goes on until I move (or press it again); it drains the gauge as it goes. The song (a 120 BPM loop,
// two beats per loop of the dance) plays from the dancer while the dance lasts: a sneak dance's only near by, a forced
// one across the street. In the lobby anyone can dance, just for fun.
//
// The dances are clips baked onto the santa rig by tools/dance-bake.mjs (src/hunt/char/dances/*.json); one is picked at
// random each time. Sources and licences are in src/hunt/char/dances/CREDITS.md.
import type { DanceClip } from '../santa/anim.ts';

const mods = import.meta.glob('./char/dances/*.json', { eager: true, import: 'default' }) as Record<string, DanceClip>;
export const DANCES: DanceClip[] = Object.keys(mods).sort().map((k) => mods[k]);

/** empty to full, seconds (each round's santa fills a little faster or slower: URGE_FILL_SEC ± URGE_FILL_VAR) */
export const URGE_FILL_SEC = 45, URGE_FILL_VAR = 6;
/** a dance I let out empties a full gauge in this many seconds (and goes on until I move); the one I could not hold in lasts this long */
export const DANCE_SEC = 2.8, FORCED_SEC = 5.5;
/** a dance that goes on changes to another every this many seconds (two bars of the 120 BPM song) */
export const DANCE_SWITCH = 4;
/** a dance that goes on is heard by the kids again every this many seconds */
export const DANCE_EVERY = 2.8;
/** how loud each one is to the kids (a forced dance comes with a burst of music heard across the street) */
export const DANCE_LOUD = 0.35, FORCED_LOUD = 1;
/** how far (metres) another player hears a sneak dance's song; a forced one is heard as far as any sound */
export const DANCE_HEAR = 14;
/** how sure a kid gets, per second, of a santa it can see dancing within KID_SEES_DANCE metres */
export const KID_SEES_DANCE = 20, DANCE_SUSPICION = 4;

/** a random clip index (not the one just danced, when there is a choice) */
export function pickDance(last: number, rand: () => number = Math.random): number {
  const n = DANCES.length; if (n <= 1) return 0;
  let i = Math.floor(rand() * (n - 1)); if (i >= last) i++;
  return i;
}

/** a body's air field over the network: bit 0 airborne, bit 1 dancing, bit 2 a loud (forced) dance, the clip index above */
export const airBits = (air: boolean, dance: number, loud = false) => (air ? 1 : 0) | (dance >= 0 ? 2 | (loud ? 4 : 0) | (dance << 3) : 0);
export const airOf = (bits: number) => (bits & 1) !== 0;
export const danceOf = (bits: number) => (bits & 2 ? bits >> 3 : -1);
export const loudOf = (bits: number) => (bits & 6) === 6;
