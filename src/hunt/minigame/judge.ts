// How each mission minigame calls a step ok or a slip. Pure numbers, no DOM, so the thresholds are tested and the same
// on every screen: lengths are judged against the panel's size, never raw pixels.

/** nice list: ticking a name that is on the note is right; anything else is a slip */
export const pickName = (wanted: readonly string[], picked: string) => wanted.includes(picked);

/** scissors: straying more than 3.5% of the panel width off the dotted line tears the paper */
export const cutOff = (distPx: number, panelPx: number) => distPx > panelPx * 0.035;

/** a bolt turned `turned` rad toward the mark at `target`: let go within 0.18 rad of it = ok; past it by 0.4 = it
 *  strips and springs out; otherwise keep turning */
export function boltState(turned: number, target: number): 'more' | 'ok' | 'slip' {
  if (turned > target + 0.4) return 'slip';
  return Math.abs(turned - target) <= 0.18 ? 'ok' : 'more';
}

/** reindeer: rubbing a snow clump off its coat, how much is left (1 = whole, 0 = brushed off) after `rub` px of
 *  brush movement over it, any direction */
export const CLUMP_RUB = 260;
export const clumpLeft = (rub: number) => Math.max(0, 1 - rub / CLUMP_RUB);

/** soot: scrubbing faster than 2.2 panel widths a second knocks a lump down the flue */
export const scrubSlip = (pxPerSec: number, panelPx: number) => pxPerSec > panelPx * 2.2;

/** star: set down more than 0.12 of the spike gap off centre */
export const starOff = (offset: number) => Math.abs(offset) > 0.12;

/** stocking: a point inside the mouth, a w x h opening centred at (x, y) turned by tilt */
export function inMouth(x: number, y: number, mouth: { x: number; y: number; w: number; h: number; tilt: number }) {
  const c = Math.cos(-mouth.tilt), s = Math.sin(-mouth.tilt), dx = x - mouth.x, dy = y - mouth.y;
  const lx = dx * c - dy * s, ly = dx * s + dy * c;
  return Math.abs(lx) <= mouth.w / 2 && Math.abs(ly) <= mouth.h / 2;
}
