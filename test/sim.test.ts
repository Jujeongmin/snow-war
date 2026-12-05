// Headless checks of the match rules and the bots: node test/sim.test.ts
import assert from 'node:assert/strict';
import { Match, idleInput } from '../src/sim/match.ts';
import type { PlayerInput } from '../src/sim/match.ts';
import { MAPS, squareMap } from '../src/sim/arenas.ts';
import { Nav } from '../src/sim/nav.ts';
import { makeBots } from '../src/sim/bot.ts';
import type { Skill } from '../src/sim/bot.ts';
import { R, launch } from '../src/sim/rules.ts';
import { RaidSim } from '../src/sim/raid.ts';

const DT = 1 / 60;
let pass = 0;
const test = (name: string, fn: () => void) => { fn(); pass++; console.log('ok', name); };

function botMatch(mapId: string, skill: Skill, seed: number, seconds = 300) {
  const m = new Match({ map: MAPS[mapId]() });
  for (let i = 0; i < 6; i++) m.addPlayer('b' + i, 'bot' + i, (i % 2) as 0 | 1, true);
  const nav = new Nav(m.map);
  const bots = makeBots(m, nav, skill, seed);
  const inputs = new Map<string, PlayerInput>();
  const events: Record<string, number> = {};
  let maxStill = 0; const still = new Map<string, number>();
  for (let s = 0; s < seconds / DT && m.phase !== 'over'; s++) {
    for (const b of bots) inputs.set(b.id, b.think(m, DT));
    const before = new Map(m.players.map((p) => [p.id, [p.x, p.z]]));
    m.step(DT, inputs);
    for (const e of m.drain()) events[e.e] = (events[e.e] || 0) + 1;
    if (m.phase === 'play') for (const p of m.players) {
      const [x, z] = before.get(p.id)!; const bot = bots.find((b) => b.id === p.id)!, far = bot.goal ? Math.hypot(bot.goal[0] - p.x, bot.goal[1] - p.z) > 2 : false;
      const moved = Math.hypot(p.x - x, p.z - z) > 0.001 || !p.alive || p.scooping || !far || m.t < p.stunUntil;
      const v = moved ? 0 : (still.get(p.id) || 0) + DT; still.set(p.id, v); maxStill = Math.max(maxStill, v);
      assert.ok(Math.abs(p.x) <= m.map.hx && Math.abs(p.z) <= m.map.hz, 'inside the arena');
      assert.ok(Number.isFinite(p.x + p.y + p.z), 'finite position');
    }
  }
  return { m, events, maxStill };
}

test('launch hits the aimed point', () => {
  const o = [0, 1, 0], p = [12, 1, 5], v = 24, g = 25;
  const [vx, vy, vz] = launch(o, p, v, g);
  const d = Math.hypot(p[0], p[2]), t = d / Math.hypot(vx, vz);
  assert.ok(Math.abs(o[1] + vy * t - 0.5 * g * t * t - p[1]) < 0.05);
  assert.ok(Math.abs(vx * t - p[0]) < 0.05 && Math.abs(vz * t - p[2]) < 0.05);
});

test('charged hit does 2, quick hit 1, then knock-out, respawn and regen', () => {
  const m = new Match({ map: squareMap() });
  const a = m.addPlayer('a', 'A', 0), b = m.addPlayer('b', 'B', 1);
  m.phase = 'play';
  a.x = 0; a.z = -8; b.x = 0; b.z = -2; b.shieldUntil = 0;
  const inp = new Map<string, PlayerInput>();
  const aimAt = () => ({ ...idleInput(), yaw: 0, aim: [b.x, b.y + 0.8, b.z] });
  // full charge
  for (let i = 0; i < 60; i++) { inp.set('a', { ...aimAt(), fire: true }); m.step(DT, inp); }
  inp.set('a', aimAt()); for (let i = 0; i < 40; i++) m.step(DT, inp);
  assert.equal(b.hp, 1, 'charged throw takes 2');
  // quick throw
  b.x = 0; b.z = -2; b.vx = b.vz = 0;
  for (let i = 0; i < 30; i++) m.step(DT, inp);
  inp.set('a', { ...aimAt(), fire: true }); m.step(DT, inp);
  inp.set('a', aimAt()); for (let i = 0; i < 40; i++) m.step(DT, inp);
  assert.equal(b.alive, false, 'knocked out');
  assert.equal(a.stats.kos, 1);
  for (let i = 0; i < (R.respawn + 0.2) / DT; i++) m.step(DT, new Map());
  assert.equal(b.alive, true, 'respawned'); assert.equal(b.hp, R.hp);
});

test('snow walls block snowballs and break after 4 hits', () => {
  const m = new Match({ map: squareMap() });
  const a = m.addPlayer('a', 'A', 0), b = m.addPlayer('b', 'B', 1);
  m.phase = 'play';
  a.x = 0; a.z = -9; b.x = 0; b.z = -3; b.shieldUntil = 0; b.face = Math.PI; b.snow = 10;
  const inp = new Map<string, PlayerInput>();
  inp.set('b', { ...idleInput(), yaw: Math.PI, wall: true }); m.step(DT, inp); inp.delete('b');
  assert.equal(m.walls.length, 1);
  a.snow = 10;
  for (let k = 0; k < 4; k++) {
    for (let i = 0; i < 25; i++) { inp.set('a', { ...idleInput(), aim: [b.x, 0.8, b.z] }); m.step(DT, inp); }
    inp.set('a', { ...idleInput(), fire: true, aim: [b.x, 0.8, b.z] }); m.step(DT, inp);
    inp.set('a', { ...idleInput(), aim: [b.x, 0.8, b.z] }); for (let i = 0; i < 30; i++) m.step(DT, inp);
  }
  assert.equal(b.hp, R.hp, 'the wall took the hits');
  assert.equal(m.walls.length, 0, 'wall broke');
});

for (const mapId of ['plaza', 'lake']) test(`carrying the enemy sack home scores and the dropped sack returns (${mapId})`, () => {
  const m = new Match({ map: MAPS[mapId]() });
  const a = m.addPlayer('a', 'A', 0); m.phase = 'play';
  const foe = m.map.home[1], home = m.map.home[0];
  a.x = foe.x - 0.5; a.z = foe.z; m.step(DT, new Map());
  assert.equal(a.carrying, 1);
  a.x = home.x + 1; a.z = home.z; m.step(DT, new Map());
  assert.equal(m.score[0], 1); assert.equal(m.sacks[1].state, 'home');
  // drop and auto return
  a.x = foe.x - 0.5; a.z = foe.z; m.step(DT, new Map());
  m.step(DT, new Map([['a', { ...idleInput(), drop: true }]]));
  assert.equal(m.sacks[1].state, 'dropped');
  a.x = home.x; a.z = home.z + 3;
  for (let i = 0; i < (R.sackReturn + 0.5) / DT; i++) m.step(DT, new Map());
  assert.equal(m.sacks[1].state, 'home');
});

for (const mapId of ['plaza', 'lake']) for (const skill of ['easy', 'normal', 'hard'] as Skill[]) {
  test(`bot match ${mapId} ${skill}: throws, hits, captures, nobody stuck`, () => {
    let captures = 0, hits = 0, throws = 0, walls = 0, worstStill = 0, ended = 0;
    for (let seed = 1; seed <= 3; seed++) {
      const { m, events, maxStill } = botMatch(mapId, skill, seed);
      captures += events.capture || 0; hits += events.hit || 0; throws += events.throw || 0; walls += events.wall || 0;
      worstStill = Math.max(worstStill, maxStill); if (m.phase === 'over') ended++;
      if (seed === 1) console.log(`   ${mapId}/${skill}: score ${m.score.join(':')} t=${m.t.toFixed(0)}s`, JSON.stringify(events), 'mvp', m.mvp()?.name);
    }
    assert.ok(throws > 60, 'bots throw: ' + throws);
    assert.ok(hits > 15, 'bots hit: ' + hits);
    assert.ok(captures >= 1, 'someone scores in 3 matches: ' + captures);
    assert.ok(worstStill < 8, 'no bot stands frozen for long: ' + worstStill.toFixed(1));
  });
}

test('raid: waves advance, Krampus comes on wave 5, the game ends', () => {
  const r = new RaidSim('normal', 5);
  for (let i = 0; i < 3; i++) r.addPlayer('a' + i, 'A' + i, 'normal', true);
  const ev: Record<string, number> = {};
  for (let s = 0; s < 60 * 60 * 20 && r.state !== 'won' && r.state !== 'lost'; s++) { r.step(DT, new Map()); for (const e of r.drain()) ev[e.e] = (ev[e.e] || 0) + 1; r.match.drain(); }
  console.log('   raid:', r.state, 'wave', r.wave, JSON.stringify(ev));
  assert.ok(r.state === 'won' || r.state === 'lost', 'ended');
  assert.ok((ev.cleared || 0) >= 4, 'cleared several waves');
  assert.ok((ev.kHit || 0) > 0, 'Krampus was hit');
});

console.log(`\n${pass} passed`);
