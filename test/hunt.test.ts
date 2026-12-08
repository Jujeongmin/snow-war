// Real Santa Hunt rules, headless: head counts, sounds and hearing, the round, kid tools, the snowman jail, the
// answer-free view and the AI kid. (ONLY=<part of a name>: just the tests whose name has it)
import assert from 'node:assert/strict';
import { BOTS, METER_GOAL, MISSIONS, ROUND_SEC, STAR_SEC, kidSlots, santaCount } from '../src/hunt/rules.ts';
import { hear } from '../src/hunt/sound.ts';
import { Round } from '../src/hunt/round.ts';
import { makeTown, rng } from '../src/town/world.ts';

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

// ------------------------------------------------------------------ Task 2: sound and hearing
test('quiet sounds die out sooner', () => {
  const r = rng(1);
  assert.equal(hear(0, 0, { kind: 'list', x: 20, z: 0, loud: 0.2, t: 0, src: 0 }, r), null);
  assert.ok(hear(0, 0, { kind: 'sleigh', x: 20, z: 0, loud: 0.8, t: 0, src: 0 }, r));
});
test('far clues are fuzzier and never carry the source', () => {
  const r = rng(2);
  const near = hear(0, 0, { kind: 'tree', x: 5, z: 0, loud: 0.85, t: 0, src: 7 }, r)!;
  const far = hear(0, 0, { kind: 'tree', x: 30, z: 0, loud: 0.85, t: 0, src: 7 }, r)!;
  assert.ok(far.err > near.err);
  assert.ok(!('src' in far));
  assert.ok(Math.hypot(far.x - 30, far.z) <= far.err);
});

// ------------------------------------------------------------------ Task 3: the round
const town = makeTown();
const hold = (r: Round, s: number, sec: number, act = true) => { for (let t = 0; t < sec; t += 1 / 30) r.step(1 / 30, new Map([[s, { mx: 0, mz: 0, run: false, act }]])); };
const putAt = (r: Round, s: number, p: { x: number; z: number }) => Object.assign(r.bodies[s], { x: p.x, z: p.z });
test('round mixes santas among bots', () => {
  const r = new Round(town, 2, 1);
  assert.equal(r.bodies.length, BOTS + 2);
  assert.equal(r.santaSlots.length, 2);
  assert.notDeepEqual(r.santaSlots, [BOTS, BOTS + 1]); // not bunched at the end (seed 1)
});
test('holding a mission fills the meter and makes noise', () => {
  const r = new Round(town, 1, 1); const s = r.santaSlots[0]; const sp = r.spots.find((p) => p.kind === 'sleigh')!;
  putAt(r, s, sp);
  let heard = 0;
  for (let t = 0; t < MISSIONS.sleigh.sec + 0.1; t += 1 / 30) { r.step(1 / 30, new Map([[s, { mx: 0, mz: 0, run: false, act: true }]])); heard += r.sounds.filter((e) => e.kind === 'sleigh' && e.src === s).length; }
  assert.equal(r.meter, MISSIONS.sleigh.points);
  assert.ok(heard >= MISSIONS.sleigh.sec - 1);
});
test('letting go of a mission early gives nothing', () => {
  const r = new Round(town, 1, 1); const s = r.santaSlots[0]; putAt(r, s, r.spots.find((p) => p.kind === 'wrap')!);
  hold(r, s, MISSIONS.wrap.sec - 1); hold(r, s, 0.2, false); hold(r, s, 1.5);
  assert.equal(r.meter, 0);
});
test('bots fake missions without filling the meter', () => {
  const r = new Round(town, 1, 3); let fake = 0;
  for (let t = 0; t < 120; t += 1 / 10) { r.step(1 / 10, new Map()); fake += r.sounds.filter((e) => !r.santaSlots.includes(e.src) && e.kind in MISSIONS).length; }
  assert.ok(fake > 0); assert.equal(r.meter, 0);
});
test('walking santas and bots leave footsteps', () => {
  const r = new Round(town, 1, 4); const s = r.santaSlots[0]; let mine = 0, bots = 0;
  for (let t = 0; t < 5; t += 1 / 30) { r.step(1 / 30, new Map([[s, { mx: 1, mz: 0, run: true, act: false }]])); for (const e of r.sounds) if (e.kind === 'step') e.src === s ? mine++ : bots++; }
  assert.ok(mine >= 5 && bots > 0);
});
test('star after full meter wins for santas', () => {
  const r = new Round(town, 1, 5); const s = r.santaSlots[0]; r.meter = METER_GOAL; putAt(r, s, r.spots.find((p) => p.kind === 'tree')!);
  hold(r, s, STAR_SEC + 0.1);
  assert.equal(r.outcome, 'santas');
});
test('time out during star is a kid win', () => {
  const r = new Round(town, 1, 6); const s = r.santaSlots[0]; r.meter = METER_GOAL; putAt(r, s, r.spots.find((p) => p.kind === 'tree')!);
  r.time = ROUND_SEC - (STAR_SEC - 1); hold(r, s, STAR_SEC);
  assert.equal(r.outcome, 'kids');
});
test('all santas leaving ends as fled', () => {
  const r = new Round(town, 2, 7);
  r.leave(r.santaSlots[0]); r.step(0.1, new Map()); assert.equal(r.outcome, null);
  r.leave(r.santaSlots[1]); r.step(0.1, new Map()); assert.equal(r.outcome, 'fled');
});

console.log(`\n${pass} passed`);
