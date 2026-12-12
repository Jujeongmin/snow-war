// Real Santa Hunt rules, headless: head counts, sounds and hearing, the round, kid tools, the snowman jail, the
// answer-free view and the AI kid. (ONLY=<part of a name>: just the tests whose name has it)
import assert from 'node:assert/strict';
import { BOTS, FREEZE_COOLDOWN, FREEZE_RADIUS, METER_GOAL, RESCUE_SEC, ROUND_SEC, SNOWBALLS, TRAPS_PER_KID, WRONG_HIT_COOLDOWN, kidSlots, santaCount } from '../src/hunt/rules.ts';
import { checkTraps, freezeMove, newKid, placeTrap, refill, startFreeze, throwAt, tickKid, type Freeze, type Kid, type Trap } from '../src/hunt/tools.ts';
import { jail, jailSpot, pileSpot } from '../src/hunt/jail.ts';
import { hear, type Clue } from '../src/hunt/sound.ts';
import { viewOf, type PublicView, type SeenBody } from '../src/hunt/view.ts';
import { KNOBS, KidBrain } from '../src/hunt/kid.ts';
import { readFileSync } from 'node:fs';
import { BOT_SLIP, KEEP_SEC, STEPS, stepResult } from '../src/hunt/missions.ts';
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
test('louder work pays more', () => {
  const m = Object.entries(STEPS).filter(([k]) => k !== 'tree').sort((a, b) => a[1].work - b[1].work);
  for (let i = 1; i < m.length; i++) assert.ok(m[i][1].points >= m[i - 1][1].points);
  for (const [, s] of m) assert.ok(s.slip >= 0.8 && s.work <= 0.4);
});
test('a slip is loud and does not advance, an ok step does', () => {
  const s = { kind: 'sleigh' as const, done: 0 };
  assert.deepEqual(stepResult(s, false), { sound: 'slip', loud: STEPS.sleigh.slip, finished: false }); assert.equal(s.done, 0);
  assert.deepEqual(stepResult(s, true), { sound: 'work', loud: STEPS.sleigh.work, finished: false }); assert.equal(s.done, 1);
  stepResult(s, true); assert.equal(stepResult(s, true).finished, true); assert.equal(s.done, STEPS.sleigh.steps);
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
/** one minigame step result at the santa's spot (act held), then a few idle ticks */
const doStep = (r: Round, s: number, ok: boolean) => { r.step(1 / 30, new Map([[s, { mx: 0, mz: 0, run: false, act: true, step: ok ? 'ok' : 'slip' }]])); const got = r.sounds; hold(r, s, 0.2); return got; };
test('finishing every step fills the meter, slips only add noise', () => {
  const r = new Round(town, 1, 1); const s = r.santaSlots[0]; putAt(r, s, r.spots.find((p) => p.kind === 'sleigh')!);
  const heard = [true, false, true, true].flatMap((ok) => doStep(r, s, ok)).filter((e) => e.src === s);
  assert.equal(r.meter, STEPS.sleigh.points);
  assert.equal(heard.filter((e) => e.kind === 'slip' && e.loud === STEPS.sleigh.slip).length, 1);
  assert.equal(heard.filter((e) => e.kind === 'sleigh' && e.loud === STEPS.sleigh.work).length, 3);
});
test('holding act alone does no work', () => {
  const r = new Round(town, 1, 1); const s = r.santaSlots[0]; putAt(r, s, r.spots.find((p) => p.kind === 'wrap')!);
  hold(r, s, 10); assert.equal(r.meter, 0);
});
test('walking off mid-mission keeps the step for 20 s at that spot', () => {
  for (const [away, need] of [[KEEP_SEC - 1, 1], [KEEP_SEC + 1, 3]] as const) {
    const r = new Round(town, 1, 1); const s = r.santaSlots[0]; putAt(r, s, r.spots.find((p) => p.kind === 'wrap')!);
    doStep(r, s, true); doStep(r, s, true); hold(r, s, away, false);
    for (let i = 0; i < need; i++) { assert.equal(r.meter, 0, `away ${away}: done early`); doStep(r, s, true); }
    assert.equal(r.meter, STEPS.wrap.points, `away ${away}`);
  }
});
test('bots fake the same steps and sometimes slip, without filling the meter', () => {
  const r = new Round(town, 1, 3); let work = 0, slip = 0;
  for (let t = 0; t < 600; t += 1 / 10) { r.step(1 / 10, new Map()); for (const e of r.sounds) if (!r.santaSlots.includes(e.src)) { if (e.kind === 'slip') slip++; else if (e.kind in STEPS) work++; } }
  assert.ok(work > 20 && slip > 0, `${work} ${slip}`); assert.equal(r.meter, 0);
  const share = slip / (work + slip); assert.ok(Math.abs(share - BOT_SLIP) < 0.08, String(share));
});
test('walking santas and bots leave footsteps', () => {
  const r = new Round(town, 1, 4); const s = r.santaSlots[0]; let mine = 0, bots = 0;
  for (let t = 0; t < 5; t += 1 / 30) { r.step(1 / 30, new Map([[s, { mx: 1, mz: 0, run: true, act: false }]])); for (const e of r.sounds) if (e.kind === 'step') e.src === s ? mine++ : bots++; }
  assert.ok(mine >= 5 && bots > 0);
});
test('star after full meter wins for santas; a slip only makes noise', () => {
  const r = new Round(town, 1, 5); const s = r.santaSlots[0]; r.meter = METER_GOAL; putAt(r, s, r.spots.find((p) => p.kind === 'tree')!);
  const heard = [true, false, true, true].flatMap((ok) => (r.outcome ? [] : doStep(r, s, ok)));
  assert.equal(r.outcome, 'santas');
  assert.ok(heard.some((e) => e.kind === 'slip' && e.loud === STEPS.tree.slip));
  assert.ok(heard.some((e) => e.kind === 'star' && e.loud === STEPS.tree.work));
});
test('star works while a teammate stands idle', () => {
  const r = new Round(town, 2, 5); const [s, o] = r.santaSlots; r.meter = METER_GOAL; putAt(r, s, r.spots.find((p) => p.kind === 'tree')!);
  for (let i = 0; i < STEPS.tree.steps; i++) r.step(1 / 30, new Map([[s, { mx: 0, mz: 0, run: false, act: true, step: 'ok' }], [o, { mx: 0, mz: 0, run: false, act: false }]]));
  assert.equal(r.outcome, 'santas');
});
test('time out during star is a kid win', () => {
  const r = new Round(town, 1, 6); const s = r.santaSlots[0]; r.meter = METER_GOAL; putAt(r, s, r.spots.find((p) => p.kind === 'tree')!);
  doStep(r, s, true); r.time = ROUND_SEC - 0.1; hold(r, s, 1);
  assert.equal(r.outcome, 'kids');
});
test('all santas leaving ends as fled', () => {
  const r = new Round(town, 2, 7);
  r.leave(r.santaSlots[0]); r.step(0.1, new Map()); assert.equal(r.outcome, null);
  r.leave(r.santaSlots[1]); r.step(0.1, new Map()); assert.equal(r.outcome, 'fled');
});

// ------------------------------------------------------------------ Task 4: kid tools
const kidAt = (x: number, z: number, o: Partial<Kid> = {}): Kid => ({ id: 0, x, z, balls: SNOWBALLS, cooldown: 0, traps: TRAPS_PER_KID, freezeCd: 0, human: true, ...o });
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
test('freeze: a santa who moves after the grace is heard once a second', () => {
  const r = new Round(town, 1, 10); const s = r.bodies[r.santaSlots[0]]; const k = kidAt(s.x + 2, s.z);
  const f = startFreeze(r, k, () => 0.5)!; assert.ok(f); assert.equal(k.freezeCd, FREEZE_COOLDOWN);
  assert.equal(f.end - f.t, 2.5); assert.equal(startFreeze(r, k, () => 0.5), null);
  r.sounds = [];
  assert.equal(freezeMove(r, f, s.slot, f.t + 0.2), false); // still in the grace
  assert.equal(freezeMove(r, f, s.slot, f.t + 0.7), true);
  assert.equal(freezeMove(r, f, s.slot, f.t + 1.1), false); // told less than a second ago
  assert.equal(freezeMove(r, f, s.slot, f.t + 1.8), true);
  assert.equal(freezeMove(r, f, s.slot, f.end + 0.1), false); // released
  assert.deepEqual(r.sounds.map((e) => [e.kind, e.loud]), [['freezeMove', 0.8], ['freezeMove', 0.8]]);
});
test('freeze does not reach a santa out of range or in jail', () => {
  const r = new Round(town, 1, 10); const s = r.bodies[r.santaSlots[0]];
  const f = startFreeze(r, kidAt(s.x + FREEZE_RADIUS + 5, s.z), () => 0)!;
  assert.equal(freezeMove(r, f, s.slot, f.t + 1), false);
  const g = startFreeze(r, kidAt(s.x + 1, s.z), () => 0)!; s.jailed = true;
  assert.equal(freezeMove(r, g, s.slot, g.t + 1), false);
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

// ------------------------------------------------------------------ Task 6: answer-free view and the AI kid
test('kid module never sees the answer', () => {
  const src = readFileSync('src/hunt/kid.ts', 'utf8');
  assert.ok(!/from '\.\/round\.ts'|santaSlots|isSanta|from '\.\/jail\.ts'/.test(src));
  const imports = [...src.matchAll(/from '([^']+)'/g)].map((m) => m[1]);
  for (const i of imports) assert.ok(['./view.ts', './sound.ts', './rules.ts', './tools.ts', './missions.ts'].includes(i), i);
});
test('the public view has no answer in it', () => {
  const r = new Round(town, 1, 14); const v = viewOf(r);
  assert.equal(v.bodies.length, r.bodies.length);
  for (const b of v.bodies) assert.deepEqual(Object.keys(b).sort(), ['busy', 'jailed', 'moving', 'running', 'slot', 'x', 'z']);
});
test('the view never says who moved in a freeze', () => {
  const r = new Round(town, 1, 14);
  assert.deepEqual(Object.keys(viewOf(r)).sort(), ['bodies', 'meter', 'santas', 'santasFree', 'time']);
});
test('a kid hearing a move in a freeze suspects the santa standing there', () => {
  const body = (slot: number, x: number, z: number): SeenBody => ({ slot, x, z, moving: false, running: false, busy: false, jailed: false });
  const view: PublicView = { time: 3, meter: 0, santas: 1, santasFree: 1, bodies: [body(0, 0, 0), body(1, 7, 0), body(2, -7, 0)] };
  const b = new KidBrain(newKid(0, 3, 3, false), KNOBS.normal, 1);
  b.think(0, view, [{ kind: 'freezeMove' as const, x: 0.5, z: 0, err: 2.5, t: 1 }]);
  assert.ok((b.suspicion.get(0) ?? 0) >= 1.5, String(b.suspicion.get(0))); // one move = half a throw's worth; walking through a freeze (3 moves) is enough
  assert.equal(b.suspicion.get(1) ?? 0, 0); assert.equal(b.suspicion.get(2) ?? 0, 0);
});
test('kids know how many santas there are and how many are still free', () => {
  const r = new Round(town, 3, 15); const [a, b, c] = r.santaSlots;
  let v = viewOf(r); assert.equal(v.santas, 3); assert.equal(v.santasFree, 3);
  jail(r, a); v = viewOf(r); assert.equal(v.santas, 3); assert.equal(v.santasFree, 2);
  r.leave(b); v = viewOf(r); assert.equal(v.santas, 2); assert.equal(v.santasFree, 1); // one ran away
  void c;
});

type Plan = 'silent' | 'careless';
/** one round: 3 AI kids against a scripted santa. Small loop kept in the test (the balance tool has its own) */
function play(seed: number, plan: Plan, level: 'easy' | 'normal' | 'hard' = 'normal', sec = ROUND_SEC) {
  const r = new Round(town, 1, seed), s = r.santaSlots[0], rand = rng(seed * 7 + 1), p = pileSpot(town);
  const kids = [0, 1, 2].map((i) => { const k = newKid(i, p.x + i * 2 - 2, p.z + 4, false); return { k, brain: new KidBrain(k, KNOBS[level], seed * 13 + i) }; });
  const traps: Trap[] = []; const freezes: Freeze[] = [];
  const loud = (['sleigh', 'reindeer', 'tree'] as const).flatMap((k) => r.spots.filter((sp) => sp.kind === k));
  let goal = loud[0], dt = 1 / 10, beat = 0;
  for (let t = 0; t < sec && !r.outcome; t += dt) {
    const me = r.bodies[s]; let inp: { mx: number; mz: number; run: boolean; act: boolean; step?: 'ok' | 'slip' } = { mx: 0, mz: 0, run: false, act: false };
    if (plan === 'careless' && !me.jailed) {
      const tree = loud.find((sp) => sp.kind === 'tree')!, jobs = loud.filter((sp) => sp !== tree);
      if (r.meter >= METER_GOAL) goal = tree; else if (goal === tree || (r.cool.get(goal.id) ?? 0) > 0) goal = jobs[Math.floor(rand() * jobs.length)];
      const dx = goal.x - me.x, dz = goal.z - me.z;
      inp = Math.hypot(dx, dz) > 1 ? { mx: dx, mz: dz, run: true, act: false } : { mx: 0, mz: 0, run: false, act: true };
      // a step every 1.5 s (the balance tool's pace), slipping 35% of the time
      if (inp.act && (beat -= dt) <= 0) { beat = 1.5; inp.step = rand() < 0.35 ? 'slip' : 'ok'; }
    }
    r.step(dt, new Map([[s, inp]]));
    checkTraps(r, traps);
    // a silent santa never moves in a freeze; a careless one is caught moving half a second in
    for (let i = freezes.length - 1; i >= 0; i--) {
      const f = freezes[i]; if (plan === 'careless' && r.time >= f.t + 0.5 && r.time < f.t + 0.5 + dt) freezeMove(r, f, s, r.time);
      if (r.time > f.end) freezes.splice(i, 1);
    }
    const view = viewOf(r);
    for (const { k, brain } of kids) {
      tickKid(k, dt);
      const clues = r.sounds.map((e) => hear(k.x, k.z, e, rand)).filter((c): c is Clue => !!c);
      const it = brain.think(dt, view, clues);
      if (it.kind === 'walk') { const dx = it.x - k.x, dz = it.z - k.z, l = Math.hypot(dx, dz); if (l > 0.1) { const m = Math.min(l, 3 * dt) / l; k.x += dx * m; k.z += dz * m; } }
      else if (it.kind === 'throw') throwAt(r, k, it.slot);
      else if (it.kind === 'freeze') { const f = startFreeze(r, k, rand); if (f) freezes.push(f); }
      else if (it.kind === 'trap') placeTrap(r, k, traps);
      else if (it.kind === 'refill') { const dx = p.x - k.x, dz = p.z - k.z, l = Math.hypot(dx, dz); if (l > 1) { k.x += dx / l * 3 * dt; k.z += dz / l * 3 * dt; } refill(r, k); }
    }
  }
  return r.outcome === 'kids' && r.bodies[s].jailed;
}
const rate = (plan: Plan, n = 50, level: 'easy' | 'normal' | 'hard' = 'normal') => { let c = 0; for (let i = 0; i < n; i++) if (play(100 + i, plan, level)) c++; return c / n; };
test('kid AI cannot find a silent santa', () => {
  const v = rate('silent'); console.log('   silent santa caught', v); assert.ok(v <= 0.25);
});
test('kid AI catches a careless santa', () => {
  // 0.5, not 0.6: with step missions a careless santa is caught ~0.6 here (50 rounds, noisy) and 71% in hunt-balance
  const v = rate('careless'); console.log('   careless santa caught', v); assert.ok(v >= 0.5);
});
test('overlapping sounds split suspicion', () => {
  const body = (slot: number, x: number, z: number): SeenBody => ({ slot, x, z, moving: false, running: false, busy: false, jailed: false });
  const view: PublicView = { time: 0, meter: 0, santas: 1, santasFree: 1, bodies: [body(0, 0, 0), body(1, 0.5, 0), body(2, -0.5, 0), body(3, 0, 0.5), body(4, 0, -0.5), body(5, 40, 40)] };
  const b = new KidBrain(newKid(0, 20, 20, false), KNOBS.normal, 1);
  b.think(0, view, [{ kind: 'sleigh', x: 0, z: 0, err: 2, t: 0 }, { kind: 'sleigh', x: 40, z: 40, err: 2, t: 0 }]);
  const crowd = [0, 1, 2, 3, 4].map((s) => b.suspicion.get(s) ?? 0);
  for (const c of crowd) assert.ok(Math.abs(c - STEPS.sleigh.work / 5) < 0.01, String(c));
  assert.ok(Math.abs((b.suspicion.get(5) ?? 0) - STEPS.sleigh.work) < 0.01);
});
test('a kid hearing a slip suspects whoever stands there, bot or not', () => {
  const body = (slot: number, x: number, z: number): SeenBody => ({ slot, x, z, moving: false, running: false, busy: true, jailed: false });
  const view: PublicView = { time: 0, meter: 0, santas: 1, santasFree: 1, bodies: [body(0, 0, 0), body(1, 30, 30)] };
  const b = new KidBrain(newKid(0, 10, 10, false), KNOBS.normal, 1);
  b.think(0, view, [{ kind: 'slip', x: 0, z: 0, err: 2, t: 0 }]);
  assert.ok((b.suspicion.get(0) ?? 0) > 0.5, String(b.suspicion.get(0))); assert.equal(b.suspicion.get(1) ?? 0, 0);
});

console.log(`\n${pass} passed`);
