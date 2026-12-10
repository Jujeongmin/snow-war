// Mission minigame judging, headless: every hand rule a minigame uses to call a step ok or a slip.
import assert from 'node:assert/strict';
import { boltState, clumpLeft, cutOff, inMouth, pickName, scrubSlip, starOff } from '../src/hunt/minigame/judge.ts';

let pass = 0;
const test = (name: string, fn: () => void) => { if (process.env.ONLY && !name.includes(process.env.ONLY)) return; fn(); pass++; console.log('ok', name); };

test('nice list: a wanted name is right, any other is a slip', () => {
  assert.equal(pickName(['Mina', 'Theo', 'Ivy'], 'Theo'), true);
  assert.equal(pickName(['Mina', 'Theo', 'Ivy'], 'Leo'), false);
});
test('scissors: off the line by more than 3.5% of the panel is a slip', () => {
  assert.equal(cutOff(13, 400), false); // 3.25%
  assert.equal(cutOff(15, 400), true); // 3.75%
});
test('bolt: stop on the mark within 0.18 rad, slip once 0.4 past it', () => {
  assert.equal(boltState(1.0, 2), 'more');
  assert.equal(boltState(2.17, 2), 'ok');
  assert.equal(boltState(1.83, 2), 'ok');
  assert.equal(boltState(2.3, 2), 'more'); // past the mark but not yet stripped: let go now is not ok, keep it in hand
  assert.equal(boltState(2.41, 2), 'slip');
});
test('snow clump: 260 px of rubbing brushes it off, shrinking on the way', () => {
  assert.equal(clumpLeft(0), 1);
  assert.equal(clumpLeft(130), 0.5);
  assert.equal(clumpLeft(260), 0); // gone
  assert.equal(clumpLeft(999), 0);
});
test('soot scrub: faster than 2.2 panel widths a second is a slip', () => {
  assert.equal(scrubSlip(800, 400), false);
  assert.equal(scrubSlip(900, 400), true);
});
test('star: off the spike by more than 0.12 of the gap is a slip', () => {
  assert.equal(starOff(0.1), false);
  assert.equal(starOff(-0.13), true);
});
test('stocking: in the mouth counts its tilt', () => {
  const mouth = { x: 100, y: 100, w: 60, h: 20, tilt: 0 };
  assert.equal(inMouth(125, 105, mouth), true);
  assert.equal(inMouth(100, 125, mouth), false);
  const tilted = { ...mouth, tilt: Math.PI / 2 }; // turned on its side: now tall and thin
  assert.equal(inMouth(100, 125, tilted), true);
  assert.equal(inMouth(125, 100, tilted), false);
});

console.log(`\n${pass} passed`);
