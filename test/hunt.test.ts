// Real Santa Hunt rules, headless: head counts, sounds and hearing, the round, kid tools, the snowman jail, the
// answer-free view and the AI kid. (ONLY=<part of a name>: just the tests whose name has it)
import assert from 'node:assert/strict';
import { MISSIONS, kidSlots, santaCount } from '../src/hunt/rules.ts';
import { hear } from '../src/hunt/sound.ts';
import { rng } from '../src/town/world.ts';

let pass = 0;
const test = (name: string, fn: () => void) => { if (process.env.ONLY && !name.includes(process.env.ONLY)) return; fn(); pass++; console.log('ok', name); };

// ------------------------------------------------------------------ Task 1: rules
test('santa count grows with people', () => {
  assert.deepEqual([1, 2, 4, 5, 8, 9].map(santaCount), [1, 1, 1, 2, 2, 3]);
});
test('kid slots fill with AI', () => {
  assert.equal(kidSlots(1), 3); // alone: 1 santa, 3 AI kids
  assert.equal(kidSlots(4), 3); // 1 santa, 3 human kids
  assert.equal(kidSlots(5), 6); // 2 santas, 3 humans + 3 AI
});
test('louder missions pay more', () => {
  const m = Object.values(MISSIONS).sort((a, b) => a.loud - b.loud);
  for (let i = 1; i < m.length; i++) assert.ok(m[i].points >= m[i - 1].points);
});

console.log(`\n${pass} passed`);
