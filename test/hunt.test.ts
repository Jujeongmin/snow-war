// Real Santa Hunt rules, headless: head counts, sounds and hearing, the round, kid tools, the snowman jail, the
// answer-free view and the AI kid. (ONLY=<part of a name>: just the tests whose name has it)
import assert from 'node:assert/strict';
import { BOTS, CAROL_COOLDOWN, CAROL_RADIUS, METER_GOAL, MISSIONS, RESCUE_SEC, ROUND_SEC, SNOWBALLS, STAR_SEC, TRAPS_PER_KID, WRONG_HIT_COOLDOWN, kidSlots, santaCount } from '../src/hunt/rules.ts';
import { checkTraps, judgeCarol, placeTrap, refill, startCarol, throwAt, tickKid, type Kid, type Trap } from '../src/hunt/tools.ts';
import { jail, jailSpot, pileSpot } from '../src/hunt/jail.ts';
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

// ------------------------------------------------------------------ Task 4: kid tools
const kidAt = (x: number, z: number, o: Partial<Kid> = {}): Kid => ({ id: 0, x, z, balls: SNOWBALLS, cooldown: 0, traps: TRAPS_PER_KID, carolCd: 0, human: true, ...o });
const aBot = (r: Round) => r.bodies.find((b) => !r.isSanta(b.slot))!;
test('snowball on the real santa catches', () => {
  const r = new Round(town, 2, 8); const s = r.bodies[r.santaSlots[0]]; const k = kidAt(s.x + 3, s.z);
  assert.equal(throwAt(r, k, s.slot), 'caught');
  assert.ok(s.jailed); assert.equal(k.balls, SNOWBALLS - 1);
});
test('snowball on a bot costs a cooldown and makes it grumble', () => {
  const r = new Round(town, 1, 8); const b = aBot(r); const k = kidAt(b.x + 3, b.z);
  assert.equal(throwAt(r, k, b.slot), 'bot');
  assert.equal(k.cooldown, WRONG_HIT_COOLDOWN);
  assert.ok(r.sounds.some((e) => e.kind === 'grumble' && e.src === b.slot));
  assert.ok(!b.jailed);
});
test('throw during cooldown is ignored', () => {
  const r = new Round(town, 1, 8); const b = aBot(r); const k = kidAt(b.x + 3, b.z);
  throwAt(r, k, b.slot); const left = k.balls;
  assert.equal(throwAt(r, k, b.slot), 'ignored'); assert.equal(k.balls, left);
  tickKid(k, WRONG_HIT_COOLDOWN + 0.01); assert.equal(throwAt(r, k, b.slot), 'bot');
});
test('no snowballs or out of range, no throw', () => {
  const r = new Round(town, 1, 8); const s = r.bodies[r.santaSlots[0]];
  assert.equal(throwAt(r, kidAt(s.x + 3, s.z, { balls: 0 }), s.slot), 'ignored');
  assert.equal(throwAt(r, kidAt(s.x + 30, s.z), s.slot), 'ignored');
  assert.ok(!s.jailed);
});
test('refill only at the pile', () => {
  const r = new Round(town, 1, 8); const p = pileSpot(town);
  const far = kidAt(p.x + 20, p.z, { balls: 0 }); refill(r, far); assert.equal(far.balls, 0);
  const at = kidAt(p.x + 1, p.z, { balls: 0 }); refill(r, at); assert.equal(at.balls, SNOWBALLS);
});
test('traps ring only for the real santa', () => {
  const r = new Round(town, 1, 9); const b = aBot(r), s = r.bodies[r.santaSlots[0]]; const traps: Trap[] = [];
  const k = kidAt(b.x, b.z); assert.ok(placeTrap(r, k, traps)); assert.equal(k.traps, TRAPS_PER_KID - 1);
  r.sounds = []; checkTraps(r, traps);
  assert.equal(traps.length, 1); assert.ok(!r.sounds.some((e) => e.kind === 'trap'));
  Object.assign(s, { x: traps[0].x + 0.5, z: traps[0].z }); checkTraps(r, traps);
  assert.equal(traps.length, 0); assert.ok(r.sounds.some((e) => e.kind === 'trap' && e.loud === 0.7));
});
test('a kid runs out of traps', () => {
  const r = new Round(town, 1, 9); const k = kidAt(0, 0); const traps: Trap[] = [];
  for (let i = 0; i < TRAPS_PER_KID; i++) assert.ok(placeTrap(r, k, traps));
  assert.ok(!placeTrap(r, k, traps)); assert.equal(traps.length, TRAPS_PER_KID);
});
test('carol: bots always on beat, a santa who misses is heard', () => {
  const r = new Round(town, 1, 10); const s = r.bodies[r.santaSlots[0]]; const k = kidAt(s.x + 2, s.z);
  const c = startCarol(r, k)!; assert.ok(c); assert.equal(c.beats.length, 4); assert.equal(k.carolCd, CAROL_COOLDOWN);
  assert.equal(startCarol(r, k), null); // still cooling down
  r.sounds = [];
  assert.deepEqual(judgeCarol(r, c, new Map()), [s.slot]);
  assert.equal(r.sounds.filter((e) => e.kind === 'carolOff').length, 4);
  r.sounds = [];
  assert.deepEqual(judgeCarol(r, c, new Map([[s.slot, c.beats.map((t) => t + 0.1)]])), []);
  assert.equal(r.sounds.length, 0);
});
test('carol does not reach a santa out of range', () => {
  const r = new Round(town, 1, 10); const s = r.bodies[r.santaSlots[0]];
  const c = startCarol(r, kidAt(s.x + CAROL_RADIUS + 5, s.z))!;
  assert.deepEqual(judgeCarol(r, c, new Map()), []);
});

// ------------------------------------------------------------------ Task 5: snowman jail and rescue
const actAt = (r: Round, s: number, sec: number, also: Map<number, { mx: number; mz: number; run: boolean; act: boolean }> = new Map()) => {
  for (let t = 0; t < sec; t += 1 / 30) r.step(1 / 30, new Map([[s, { mx: 0, mz: 0, run: false, act: true }], ...also]));
};
test('a lone santa caught ends the round', () => {
  const r = new Round(town, 1, 11); jail(r, r.santaSlots[0]); r.step(0.1, new Map());
  assert.equal(r.outcome, 'kids');
});
test('a teammate frees the jailed santa', () => {
  const r = new Round(town, 2, 12); const [a, b] = r.santaSlots; const j = jailSpot(town);
  jail(r, a); putAt(r, b, { x: j.x + 1, z: j.z });
  let rescued = false;
  for (let t = 0; t < RESCUE_SEC + 0.1; t += 1 / 30) { r.step(1 / 30, new Map([[b, { mx: 0, mz: 0, run: false, act: true }]])); rescued ||= r.sounds.some((e) => e.kind === 'rescue'); }
  assert.ok(!r.bodies[a].jailed); assert.ok(rescued); assert.equal(r.outcome, null);
});
test('letting go stops the rescue', () => {
  const r = new Round(town, 2, 12); const [a, b] = r.santaSlots; const j = jailSpot(town);
  jail(r, a); putAt(r, b, { x: j.x + 1, z: j.z });
  actAt(r, b, RESCUE_SEC - 1); r.step(0.1, new Map()); actAt(r, b, 1.5);
  assert.ok(r.bodies[a].jailed);
});
test('last free santa caught mid-rescue ends the round', () => {
  const r = new Round(town, 2, 13); const [a, b] = r.santaSlots; const j = jailSpot(town);
  jail(r, a); putAt(r, b, { x: j.x + 1, z: j.z });
  actAt(r, b, 1); jail(r, b); r.step(1 / 30, new Map([[b, { mx: 0, mz: 0, run: false, act: true }]]));
  assert.equal(r.outcome, 'kids'); assert.ok(r.bodies[a].jailed);
});

console.log(`\n${pass} passed`);
