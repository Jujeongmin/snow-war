// Headless checks of the match rules, the terrain and the bots: node test/sim.test.ts
import assert from 'node:assert/strict';
import { Match, idleInput, wallBox } from '../src/sim/match.ts';
import type { PlayerInput, GameEvent, Player } from '../src/sim/match.ts';
import { MAPS, squareMap } from '../src/sim/arenas.ts';
import { box, groundAt, sees, pushOut, standAt, sphereHit, segment, STEP } from '../src/sim/map.ts';
import type { MapDef, Obstacle } from '../src/sim/map.ts';
import { Nav } from '../src/sim/nav.ts';
import { Bot, makeBots, steer } from '../src/sim/bot.ts';
import type { Skill } from '../src/sim/bot.ts';
import { R, RULES, TEAM, launch } from '../src/sim/rules.ts';
import type { Rule } from '../src/sim/rules.ts';
import { RaidSim } from '../src/sim/raid.ts';

const DT = 1 / 60;
let pass = 0;
// (ONLY=<part of a name>: just the tests whose name has it)
const test = (name: string, fn: () => void) => { if (process.env.ONLY && !name.includes(process.env.ONLY)) return; fn(); pass++; console.log('ok', name); };
const maps = new Map<string, MapDef>(), navs = new Map<string, Nav>();
const mapOf = (id: string) => maps.get(id) ?? (maps.set(id, MAPS[id]()), maps.get(id)!);
const navOf = (id: string) => navs.get(id) ?? (navs.set(id, new Nav(mapOf(id))), navs.get(id)!);

/** a bare field with one hill in the middle: 3 m high, flat on top, slopes about as steep as the arenas have */
function hillMap(): MapDef {
  const six = (x: number): [number, number][] => [[x, -5], [x, 5], [x, -2], [x, 2], [x, -8], [x, 8]];
  return {
    id: 'hill', name: 'hill', hx: 30, hz: 16, lanes: [], perches: [], obstacles: [], ice: [],
    piles: [{ x: -22, z: 10, r: 1.8 }, { x: 22, z: -10, r: 1.8 }],
    hills: [{ x: 0, z: 0, rx: 10, rz: 10, h: 3, flat: 0.3 }],
    home: [{ x: -26, z: 0 }, { x: 26, z: 0 }], spawns: [six(-28), six(28)],
  };
}
/** a bare field with a hut near the west end: four walls, one door (east, 1.6 m wide, under a lintel) */
function hutMap(): MapDef {
  const m = hillMap(); m.id = 'hut'; m.hills = [];
  m.obstacles = [
    box(-20, -3, 6.4, 0.4, 2.6, 'wall'), box(-20, 3, 6.4, 0.4, 2.6, 'wall'), box(-23, 0, 0.4, 6.4, 2.6, 'wall'),
    box(-17, -2, 0.4, 2.4, 2.6, 'wall'), box(-17, 2, 0.4, 2.4, 2.6, 'wall'), box(-17, 0, 0.4, 1.6, 2.6, 'wall', 0, 2.2),
  ];
  return m;
}
const play = (map: MapDef, rule: Rule = 'sack', o: { toWin?: number; matchTime?: number } = {}) => { const m = new Match({ map, rule, ...o }); m.phase = 'play'; return m; };
const put = (p: Player, x: number, z: number, map: MapDef) => { p.x = x; p.z = z; p.y = groundAt(map, x, z); p.vx = p.vy = p.vz = 0; p.ground = true; p.shieldUntil = 0; };
function run(m: Match, sec: number, input: (t: number) => Map<string, PlayerInput> = () => new Map(), each?: () => void): GameEvent[] {
  const ev: GameEvent[] = [];
  for (let i = 0; i < sec / DT && m.phase !== 'over'; i++) { m.step(DT, input(i * DT)); ev.push(...m.drain()); each?.(); }
  return ev;
}

/** one match of bots only; `still` and `pocket` are the longest a bot stood frozen / hung around one spot (1 m) while it wanted to be elsewhere */
function botMatch(mapId: string, rule: Rule, skill: Skill, seed: number, size = TEAM, seconds = 480) {
  const m = new Match({ map: mapOf(mapId), rule });
  for (let i = 0; i < size * 2; i++) m.addPlayer('b' + i, 'bot' + i, (i % 2) as 0 | 1, true);
  const bots = makeBots(m, navOf(mapId), skill, seed), byId = new Map(bots.map((b) => [b.id, b]));
  const inputs = new Map<string, PlayerInput>();
  const events: Record<string, number> = {}, kos = [0, 0];
  let still = 0, pocket = 0, worst = '';
  const stillT = new Map<string, number>(), spot = new Map<string, { x: number; z: number; t: number }>();
  for (let s = 0; s < seconds / DT && m.phase !== 'over'; s++) {
    for (const b of bots) inputs.set(b.id, b.think(m, DT));
    const before = new Map(m.players.map((p) => [p.id, [p.x, p.z]]));
    m.step(DT, inputs);
    for (const e of m.drain()) { events[e.e] = (events[e.e] || 0) + 1; if (e.e === 'ko') kos[1 - m.get(e.id)!.team]++; }
    if (m.phase === 'play') for (const p of m.players) {
      const [x, z] = before.get(p.id)!, bot = byId.get(p.id)!, far = bot.goal ? Math.hypot(bot.goal[0] - p.x, bot.goal[1] - p.z) > 2 : false;
      const free = !p.alive || p.scooping || !far || m.t < p.stunUntil;
      const v = free || Math.hypot(p.x - x, p.z - z) > 0.001 ? 0 : (stillT.get(p.id) || 0) + DT; stillT.set(p.id, v); still = Math.max(still, v);
      let k = spot.get(p.id); if (!k) spot.set(p.id, (k = { x: p.x, z: p.z, t: 0 }));
      if (free || Math.hypot(p.x - k.x, p.z - k.z) > 1) { k.x = p.x; k.z = p.z; k.t = 0; }
      else if ((k.t += DT) > pocket) { pocket = k.t; worst = `${p.id} ${bot.role} t=${m.t.toFixed(1)} at (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}) goal ${bot.goal?.map((q) => q.toFixed(1))}`; }
      assert.ok(Math.abs(p.x) <= m.map.hx && Math.abs(p.z) <= m.map.hz, 'inside the arena');
      assert.ok(Number.isFinite(p.x + p.y + p.z), 'finite position');
      assert.ok(p.y >= groundAt(m.map, p.x, p.z) - 0.01, `${p.id} sinks into the ground at t=${m.t.toFixed(2)} (${p.x.toFixed(2)}, ${p.y.toFixed(3)}, ${p.z.toFixed(2)}), ground ${groundAt(m.map, p.x, p.z).toFixed(3)}`);
    }
  }
  return { m, events, kos, still, pocket, worst, gaveUp: bots.reduce((a, b) => a + b.gaveUp, 0) };
}

/** walk from a to a goal with the bots' path following; true when the body gets there within a minute */
function walk(map: MapDef, nav: Nav, ax: number, az: number, gx: number, gz: number, gy: number): boolean {
  const m = play(map), p = m.addPlayer('a', 'A', 0); put(p, ax, az, map);
  let path = nav.path(p.x, p.z, gx, gz, p.y, gy), still = 0, lx = p.x, lz = p.z, repath = 1;
  const inp = new Map<string, PlayerInput>();
  for (let s = 0; s < 60 / DT; s++) {
    if (s * DT > repath && p.ground) { path = nav.path(p.x, p.z, gx, gz, p.y, gy); repath = s * DT + 1; }
    const i = idleInput(), go = steer(map, p, path);
    i.mx = go.mx; i.mz = go.mz; i.jump = go.jump; if (go.mx || go.mz) i.yaw = Math.atan2(i.mx, i.mz);
    if (Math.hypot(p.x - lx, p.z - lz) < 0.02) { still += DT; if (still > 0.6) { i.jump = true; still = 0; repath = 0; } } else still = 0;
    lx = p.x; lz = p.z;
    inp.set('a', i); m.step(DT, inp);
    if (Math.hypot(p.x - gx, p.z - gz) < 1.0 && (gy < 0 || Math.abs(p.y - gy) < 0.3)) return true;
  }
  return false;
}

// ---------------- throwing, walls, sacks ----------------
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
  assert.deepEqual(m.score, [0, 0], 'with the sacks a knock-out is no point');
  for (let i = 0; i < (RULES.sack.respawn - 1) / DT; i++) m.step(DT, new Map());
  assert.equal(b.alive, false, 'still out');
  for (let i = 0; i < 1.2 / DT; i++) m.step(DT, new Map());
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
  const m = new Match({ map: mapOf(mapId) });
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

// ---------------- team deathmatch ----------------
test('tdm: a knock-out is a point for the other team, the sacks stay where they are', () => {
  const m = play(squareMap(), 'tdm');
  const a = m.addPlayer('a', 'A', 0), b = m.addPlayer('b', 'B', 1);
  assert.equal(m.toWin, RULES.tdm.toWin); assert.equal(m.matchTime, RULES.tdm.time); assert.equal(m.timeLeft, RULES.tdm.time);
  b.shieldUntil = 0; m.damage(b, R.hp, 'a', false, null);
  assert.equal(b.alive, false); assert.deepEqual(m.score, [1, 0]); assert.equal(a.stats.kos, 1);
  // the gift sack is not in play: walking over it does nothing
  const foe = m.map.home[1]; a.x = foe.x - 0.5; a.z = foe.z;
  const ev = run(m, RULES.tdm.respawn - 0.5);
  assert.equal(a.carrying, -1); assert.equal(m.sacks[1].state, 'home'); assert.ok(!ev.some((e) => e.e === 'pickup'));
  assert.equal(b.alive, false, 'still out');
  run(m, 0.7);
  assert.equal(b.alive, true, 'back after the deathmatch respawn time');
  a.shieldUntil = 0; m.damage(a, R.hp, 'b', false, null);
  assert.deepEqual(m.score, [1, 1]);
});

test('tdm: the first team to the target wins', () => {
  const m = play(squareMap(), 'tdm', { toWin: 3 });
  m.addPlayer('a', 'A', 0); const foes = [m.addPlayer('b', 'B', 1), m.addPlayer('c', 'C', 1), m.addPlayer('d', 'D', 1)];
  for (const [i, q] of foes.entries()) {
    assert.equal(m.phase, 'play');
    q.shieldUntil = 0; m.damage(q, R.hp, 'a', false, null);
    assert.equal(m.score[0], i + 1);
  }
  assert.equal(m.phase, 'over'); assert.equal(m.winner, 0);
  // nothing counts after the end
  const late = m.addPlayer('e', 'E', 1); late.shieldUntil = 0; m.damage(late, R.hp, 'a', false, null);
  assert.deepEqual(m.score, [3, 0]);
});

test('tdm: at the clock the team ahead wins; level means overtime, where the next knock-out decides', () => {
  let m = play(squareMap(), 'tdm', { matchTime: 2 });
  let a = m.addPlayer('a', 'A', 0), b = m.addPlayer('b', 'B', 1);
  a.shieldUntil = 0; m.damage(a, R.hp, 'b', false, null);
  run(m, 3);
  assert.equal(m.phase, 'over'); assert.equal(m.winner, 1); assert.deepEqual(m.score, [0, 1]);
  // level at the clock
  m = play(squareMap(), 'tdm', { matchTime: 2 });
  a = m.addPlayer('a', 'A', 0); b = m.addPlayer('b', 'B', 1);
  const ev = run(m, 3);
  assert.ok(m.overtime && m.phase === 'play', 'overtime'); assert.ok(ev.some((e) => e.e === 'overtime'));
  b.shieldUntil = 0; m.damage(b, 1, 'a', false, null);
  assert.equal(m.phase, 'play', 'a hit is not a knock-out');
  m.damage(b, R.hp, 'a', false, null);
  assert.equal(m.phase, 'over'); assert.equal(m.winner, 0); assert.deepEqual(m.score, [1, 0]);
  // nobody falls in overtime: a draw
  m = play(squareMap(), 'tdm', { matchTime: 1 });
  m.addPlayer('a', 'A', 0); m.addPlayer('b', 'B', 1);
  run(m, R.overtime + 2);
  assert.equal(m.phase, 'over'); assert.equal(m.winner, -1);
});

test('the rule can be set on a running match (an online guest follows its host)', () => {
  const m = play(squareMap(), 'sack');
  assert.equal(m.respawn, RULES.sack.respawn); assert.equal(m.toWin, RULES.sack.toWin);
  m.setRule('tdm');
  assert.equal(m.rule, 'tdm'); assert.equal(m.respawn, RULES.tdm.respawn); assert.equal(m.toWin, RULES.tdm.toWin); assert.equal(m.matchTime, RULES.tdm.time);
});

// ---------------- terrain ----------------
test('walking over a hill: the feet stay on the snow all the way up and down', () => {
  const map = hillMap(), m = play(map), a = m.addPlayer('a', 'A', 0);
  put(a, -13, 0, map);
  let top = 0, off = 0;
  const east = new Map([['a', { ...idleInput(), mx: 1, yaw: Math.PI / 2 }]]);
  run(m, 5, () => east, () => { top = Math.max(top, a.y); if (!a.ground || Math.abs(a.y - groundAt(map, a.x, a.z)) > 0.01) off++; });
  assert.ok(Math.abs(top - 3) < 0.01, 'over the top: ' + top.toFixed(2));
  assert.equal(off, 0, 'never off the ground');
  assert.ok(a.x > 12 && a.y === 0, 'down on the other side');
  // standing still on the slope: no sliding; a jump comes down on the slope again
  put(a, -6, 0, map); const y0 = a.y;
  assert.ok(y0 > 1 && y0 < 2.5);
  run(m, 1);
  assert.ok(Math.abs(a.x + 6) < 1e-6 && a.y === y0 && a.ground, 'stands on the slope');
  let air = 0;
  run(m, 1.5, (t) => new Map([['a', { ...idleInput(), jump: t === 0 }]]), () => { if (!a.ground) air++; });
  assert.ok(air > 20, 'jumped'); assert.ok(a.ground && Math.abs(a.y - y0) < 1e-6, 'landed on the slope');
});

test('spawns, sacks and a dropped sack rest on the ground of a hill', () => {
  const map = hillMap(); map.home[0] = { x: 0, z: 0 }; map.spawns[0][0] = [-6, 1];
  const m = play(map), a = m.addPlayer('a', 'A', 0);
  assert.equal(m.sacks[0].y, 3, 'the sack on the hill top');
  assert.ok(a.y > 1 && a.y === groundAt(map, -6, 1) && a.ground, 'spawned on the slope');
  // pick the other sack up, drop it on the slope
  put(a, map.home[1].x - 0.5, 0, map); m.step(DT, new Map());
  assert.equal(a.carrying, 1);
  put(a, 5, 2, map); m.step(DT, new Map([['a', { ...idleInput(), drop: true }]]));
  const s = m.sacks[1];
  assert.equal(s.state, 'dropped'); assert.ok(s.y > 1 && Math.abs(s.y - groundAt(map, s.x, s.z)) < 1e-6, 'the dropped sack lies on the slope');
  // and can be picked up there again
  run(m, R.dropLock + 0.2);
  assert.equal(a.carrying, 1);
  // carried home up the hill: it counts on the hill top
  put(a, 0.5, 0, map); m.step(DT, new Map());
  assert.equal(m.score[0], 1);
});

test('a snowball splats on a hill; the hill shields whoever stands behind it', () => {
  const map = hillMap(), m = play(map), a = m.addPlayer('a', 'A', 0, false, 'ice'), b = m.addPlayer('b', 'B', 1);
  put(a, -12, 0, map); put(b, 12, 0, map);
  const throwAt = (p: number[]) => run(m, 1.6, (t) => new Map([['a', { ...idleInput(), yaw: Math.PI / 2, aim: p, fire: t < 0.1 }]]));
  let ev = throwAt([b.x, b.y + 0.8, b.z]);
  let splat = ev.find((e) => e.e === 'splat') as Extract<GameEvent, { e: 'splat' }>;
  assert.ok(ev.some((e) => e.e === 'throw') && splat, 'thrown and landed');
  assert.ok(splat.x > -10 && splat.x < 0 && splat.y > 0.3, 'on the near slope');
  assert.ok(Math.abs(splat.y - groundAt(map, splat.x, splat.z)) < 0.05, 'the mark lies on the surface');
  assert.equal(b.hp, R.hp, 'not hit behind the hill');
  // aimed at a spot on the slope: it lands there
  const spot = [-5, groundAt(map, -5, 3), 3];
  ev = throwAt(spot); splat = ev.find((e) => e.e === 'splat') as Extract<GameEvent, { e: 'splat' }>;
  assert.ok(Math.hypot(splat.x - spot[0], splat.y - spot[1], splat.z - spot[2]) < 0.6, 'lands where it was aimed');
  // someone standing on the hill can be hit
  put(b, -3, 0, map);
  ev = throwAt([b.x, b.y + 0.8, b.z]);
  assert.equal(b.hp, R.hp - 1, 'hit on the hill');
  // a glitter bomb on the slope catches who stands next to it there
  a.ball = 'glitter'; put(b, -5, 0, map); b.hp = R.hp;
  ev = throwAt([-5, groundAt(map, -5, 1.5), 1.5]);
  assert.equal(b.hp, R.hp - 1, 'splash on the slope');
});

test('a hill blocks the view: bots do not see through it', () => {
  const map = hillMap(), m = play(map), a = m.addPlayer('a', 'A', 0, true), b = m.addPlayer('b', 'B', 1);
  assert.equal(sees(map, [], -12, R.eye, 0, 12, 0.9, 0), false, 'across the hill');
  assert.equal(sees(map, [], 0, 3 + R.eye, 0, 12, 0.9, 0), true, 'from the top');
  assert.equal(sees(map, [], -12, R.eye, 12, 12, 0.9, 12), true, 'past the hill');
  const bot = new Bot('a', 'rush', 'hard', new Nav(map), 1);
  put(a, -12, 0, map); put(b, 12, 0, map);
  assert.equal(bot.pickTarget(m, a), null, 'hidden behind the hill');
  // (the bot thinks, its feet stay where they are)
  let fired = false;
  const watch = () => { fired = false; run(m, 1.5, () => { fired ||= bot.think(m, DT).fire; return new Map(); }); };
  watch();
  assert.ok(!fired && bot.target === null, 'nothing to throw at');
  put(b, -2, 0, map);
  assert.equal(bot.pickTarget(m, a), b, 'in view on the hill');
  watch();
  assert.ok(fired && bot.target === 'b', 'seen and thrown at');
});

test('the way to a hill top goes up the slope, and a snow wall stands on a slope', () => {
  const map = hillMap(), nav = new Nav(map);
  const path = nav.path(-13, 0, 0, 0, 0, 3), end = path[path.length - 1];
  assert.ok(path.length > 0 && Math.hypot(end[0], end[1]) < 0.6 && Math.abs(end[2] - 3) < 0.01, 'a path that ends on the top');
  assert.ok(walk(map, nav, -13, 0, 0, 0, 3), 'walked up');
  // wall
  const m = play(map), a = m.addPlayer('a', 'A', 0);
  put(a, -6, 0, map); a.face = a.yaw = Math.PI / 2; a.snow = 10;
  m.step(DT, new Map([['a', { ...idleInput(), yaw: Math.PI / 2, wall: true }]]));
  assert.equal(m.walls.length, 1);
  const w = m.walls[0], mid = groundAt(map, w.x, w.z);
  // (the wall runs along z here: its corners are 1.5 m along and 0.3 m across)
  const under = [-1, 0, 1].flatMap((u) => [-1, 0, 1].map((v) => groundAt(map, w.x + v * R.wallD / 2, w.z + u * R.wallW / 2)));
  assert.ok(mid > a.y, 'uphill of the builder');
  assert.ok(Math.abs(w.o.h - (Math.max(...under) + R.wallH)) < 0.02, 'full height above the highest ground under it: not climbed from its high side');
  assert.ok(Math.abs(w.y - Math.min(...under)) < 0.02 && w.y <= mid, 'its foot at the lowest ground under it');
  assert.deepEqual(wallBox(map, w.x, w.z, w.yaw).y, w.y);
  assert.ok(sphereHit([w.o], w.x, mid + 0.6, w.z, 0.13), 'solid above the slope');
  assert.ok(!sphereHit([w.o], w.x, w.o.h + 0.2, w.z, 0.13), 'and no higher than a wall');
  // up on a roof there is no snow to pack a wall from (it would stand on the ground below)
  const roofMap = hillMap(); roofMap.hills = []; roofMap.obstacles = [box(0, 0, 3, 3, 2.5, 'roof')];
  const m2 = play(roofMap), b = m2.addPlayer('b', 'B', 0);
  put(b, 0, 0, roofMap); b.y = 2.5; b.snow = 10;
  m2.step(DT, new Map([['b', { ...idleInput(), wall: true }]]));
  assert.ok(b.ground && b.y === 2.5 && m2.walls.length === 0, 'no wall from a roof');
});

test('a snow wall never cuts into the map or another wall, and nobody is shoved into a house by one', () => {
  // random spots and turns on both arenas: every wall that goes up stands clear of everything built
  let seed = 7; const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };
  for (const id of Object.keys(MAPS)) {
    const map = mapOf(id), m = play(map, 'tdm'), p = m.addPlayer('a', 'A', 0);
    let up = 0;
    for (let i = 0; i < 1500; i++) {
      m.walls = [];
      const w = m.placeWall(p, (rnd() * 2 - 1) * map.hx, (rnd() * 2 - 1) * map.hz, rnd() * Math.PI); if (!w) continue; up++;
      // (the middle and the ends of the wall, just inside its faces, at knee and chest height)
      for (const u of [-1, -0.5, 0, 0.5, 1]) for (const v of [-1, 1]) for (const dy of [0.4, 1.0]) {
        const x = w.x + w.o.c * u * (w.o.hw - 0.08) + w.o.s * v * (w.o.hd - 0.08), z = w.z - w.o.s * u * (w.o.hw - 0.08) + w.o.c * v * (w.o.hd - 0.08);
        const hit = sphereHit(map.obstacles, x, Math.max(groundAt(map, x, z), w.y) + dy, z, 0.04);
        assert.ok(!hit, `${id}: a wall at (${w.x.toFixed(2)}, ${w.z.toFixed(2)}) turned ${w.yaw.toFixed(2)} cuts into ${hit?.tag}`);
      }
    }
    assert.ok(up > 1000, `${id}: walls go up in most open spots (${up} of 1500)`);
  }
  // pressing twice on one spot: the second wall goes up just behind the first, not inside it
  const map = mapOf('plaza'), m = play(map, 'tdm'), a = m.addPlayer('a', 'A', 0);
  put(a, -20, -2, map); a.snow = 10; a.face = a.yaw = Math.PI / 2;
  run(m, 1.1, (t) => new Map([['a', { ...idleInput(), yaw: Math.PI / 2, wall: t === 0 || Math.abs(t - 1) < DT / 2 }]]));
  assert.equal(m.walls.length, 2, 'two walls');
  const [w1, w2] = m.walls;
  assert.ok(Math.abs(w1.x - w2.x) >= R.wallD + 0.05, 'side by side, with air between them: ' + (w1.x - w2.x).toFixed(2));
  // someone pressed against the outside of a house, a wall built right behind them: they stay outside
  const m2 = play(map, 'tdm'), v = m2.addPlayer('v', 'V', 1), b = m2.addPlayer('b', 'B', 0);
  put(v, -3.83, -24.5 - R.radius, map); put(b, -3.83, -25.1 - R.wallDist, map); b.snow = 10; b.face = b.yaw = 0;
  run(m2, 0.1, () => new Map([['b', { ...idleInput(), yaw: 0, wall: true }]]));
  assert.ok(!pushOut(map.obstacles, { x: v.x, y: v.y, z: v.z }, R.radius - 0.01, R.height, STEP), `not inside the house wall: (${v.x.toFixed(2)}, ${v.z.toFixed(2)})`);
  run(m2, 2, () => new Map([['v', { ...idleInput(), mz: 1 }]]));
  assert.ok(v.z < -24.5, 'and walking on does not take them through it: z = ' + v.z.toFixed(2));
  for (const w of m2.walls) for (const q of [v, b]) assert.ok(!pushOut([w.o], { x: q.x, y: q.y, z: q.z }, R.radius - 0.01, R.height), 'nobody left inside the snow wall');
});

test('a snow wall on flat ground cannot be jumped onto', () => {
  const map = hillMap(); map.hills = [];
  for (let jd = 0.1; jd < 2.2; jd += 0.15) {
    const m = play(map, 'tdm'), a = m.addPlayer('a', 'A', 0), e = m.addPlayer('e', 'E', 1);
    put(e, 20, 10, map);
    assert.ok(m.placeWall(e, 0, 0, Math.PI / 2), 'a wall across x');
    put(a, -5, 0, map);
    let jumped = false, top = 0;
    run(m, 2.5, () => { const j = !jumped && a.x > -R.wallD / 2 - R.radius - jd; jumped ||= j; return new Map([['a', { ...idleInput(), mx: 1, jump: j }]]); }, () => { if (a.ground) top = Math.max(top, a.y); });
    assert.ok(top < 0.05 && a.x < 0, `jumped ${jd.toFixed(2)} m before it: stood at ${top.toFixed(2)}, ended at x = ${a.x.toFixed(2)}`);
  }
});

test('a dropped sack is not picked up or brought home through a wall, and lands clear of the steps of a stair', () => {
  const map = mapOf('plaza');
  // the church wall between a dropped green sack and a red player, well within reach
  const m = play(map), r = m.addPlayer('r', 'R', 0), g = m.addPlayer('g', 'G', 1);
  const s = m.sacks[1]; s.state = 'dropped'; s.x = 26.75; s.z = -25.92; s.y = 0; s.droppedAt = 0;
  put(r, 26.75, -24.75, map); put(g, 0, 0, map);
  assert.ok(segment(map.obstacles, r.x, 1, r.z, s.x, 1, s.z) < 1, 'a wall between them');
  const ev = run(m, 0.2);
  assert.ok(!ev.some((e) => e.e === 'pickup' || e.e === 'return'), 'nothing through the wall');
  // on its own side it is brought home
  put(g, 26.75, -26.9, map);
  assert.ok(run(m, 0.2).some((e) => e.e === 'return'), 'brought home from its own side');
  // a carrier knocked out on a stair: the sack rests on a step, clear of the next one up
  const stair = map.obstacles.filter((o) => o.tag === 'stair');
  let checked = 0;
  for (const o of stair.slice(0, 40)) {
    const m3 = play(map), c = m3.addPlayer('c', 'C', 0); m3.addPlayer('d', 'D', 1);
    c.x = o.x; c.z = o.z; c.y = o.h; c.carrying = 1; m3.sacks[1].state = 'carried'; m3.sacks[1].carrier = 'c';
    m3.dropSack(c, false); checked++;
    const k = m3.sacks[1];
    assert.ok(!pushOut(map.obstacles, { x: k.x, y: k.y, z: k.z }, 0.39, 0.6), `the sack dropped at (${o.x.toFixed(2)}, ${o.h.toFixed(2)}, ${o.z.toFixed(2)}) sits in something`);
    assert.ok(Math.abs(standAt(map, map.obstacles, k.x, k.z, k.y + 0.05, 0.3) - k.y) < 0.01, 'and rests on a floor');
  }
  assert.ok(checked > 10);
});

test('the way: a goal nothing leads to is known at once, and a path crosses a parapet but does not walk along it', () => {
  for (const id of Object.keys(MAPS)) {
    const map = mapOf(id), nav = navOf(id) as Nav & { narrow: Uint8Array; ny: Float32Array; px: Float32Array; pz: Float32Array };
    // (every node checked against the ones that can be walked to from the red base: a goal not among them costs no search)
    const home = map.home[0];
    let tried = 0;
    for (let k = 0; k < nav.ny.length && tried < 400; k += 37) {
      const t0 = performance.now(), p = nav.path(home.x, home.z, nav.px[k], nav.pz[k], 0, nav.ny[k]), ms = performance.now() - t0;
      if (!p.length) { tried++; assert.ok(ms < 2, `${id}: no way to (${nav.px[k].toFixed(1)}, ${nav.ny[k].toFixed(2)}, ${nav.pz[k].toFixed(1)}), found out in ${ms.toFixed(1)} ms`); }
    }
    let narrow = 0; for (let k = 0; k < nav.ny.length; k++) narrow += nav.narrow[k];
    assert.ok(narrow > 0, `${id}: parapet and rail tops are known as narrow`);
  }
});

// ---------------- the arenas ----------------
const BUILT = new Set(['wall', 'house', 'barn', 'church', 'lodge', 'cabin', 'hut', 'boathouse', 'floor', 'roof', 'peak', 'parapet', 'stair', 'bridge', 'jetty', 'rail', 'post', 'fence', 'fort', 'stage', 'stall', 'canopy', 'well', 'lamp', 'cart', 'sleigh', 'boat', 'bench', 'bonfire']);
for (const id of Object.keys(MAPS)) test(`${id}: nothing built for flat ground stands on a slope, the slopes can be walked, no spot is blocked`, () => {
  const m = mapOf(id);
  const ring = (x: number, z: number, r: number) => { const l: [number, number][] = [[x, z]]; for (let a = 0; a < 8; a++) l.push([x + Math.cos(a * Math.PI / 4) * r, z + Math.sin(a * Math.PI / 4) * r]); return l; };
  const foot = (o: Obstacle): [number, number][] => o.kind === 'cyl' ? ring(o.x, o.z, o.r)
    : [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => [o.x + a * o.hw * o.c + b * o.hd * o.s, o.z - a * o.hw * o.s + b * o.hd * o.c]);
  const spread = (pts: [number, number][]) => { const g = pts.map(([x, z]) => groundAt(m, x, z)); return [Math.min(...g), Math.max(...g)]; };
  for (const o of m.obstacles) {
    const [lo, hi] = spread(foot(o));
    if (hi > 0.005 && BUILT.has(o.tag)) assert.ok(hi - lo <= 0.02 && o.y0 === 0, `${o.tag} at (${o.x.toFixed(1)}, ${o.z.toFixed(1)}) stands on a slope: ground ${lo.toFixed(2)}..${hi.toFixed(2)}`);
  }
  m.home.forEach((h, t) => assert.ok(spread(ring(h.x, h.z, R.captureR))[1] <= 0.005, `home ${t} on flat ground`));
  m.spawns.forEach((l, t) => l.forEach(([x, z], i) => { const [lo, hi] = spread(ring(x, z, 0.8)); assert.ok(hi - lo <= 0.02, `spawn ${t}.${i} on level ground`); }));
  let steep = 0;
  for (let x = -m.hx; x < m.hx; x += 0.25) for (let z = -m.hz; z < m.hz; z += 0.25) steep = Math.max(steep, Math.abs(groundAt(m, x + 0.25, z) - groundAt(m, x, z)) / 0.25, Math.abs(groundAt(m, x, z + 0.25) - groundAt(m, x, z)) / 0.25);
  assert.ok(steep < 0.75, 'steepest slope (rise per metre): ' + steep.toFixed(2));
  const blocked = (x: number, z: number, y = groundAt(m, x, z)) => pushOut(m.obstacles, { x, y, z }, R.radius, R.height, STEP);
  const pts: [string, number, number][] = [...m.home.map((h, t) => [`home ${t}`, h.x, h.z] as [string, number, number]), ...m.piles.map((p, i) => [`pile ${i}`, p.x, p.z] as [string, number, number]), ...m.lanes.map(([x, z], i) => [`lane ${i}`, x, z] as [string, number, number])];
  for (const [n, x, z] of pts) assert.ok(!blocked(x, z), `${n} at (${x}, ${z}) is inside something`);
  for (const [x, y, z] of m.perches) { assert.ok(Math.abs(standAt(m, m.obstacles, x, z, y + 0.1) - y) < 0.05, `perch (${x}, ${y}, ${z}) has a floor at its height`); assert.ok(!blocked(x, z, y), `perch (${x}, ${y}, ${z}) is free`); }
});

for (const id of Object.keys(MAPS)) test(`${id}: six a side each get a spawn point of their own, on the ground and clear of things`, () => {
  const map = mapOf(id), m = new Match({ map });
  for (let i = 0; i < 12; i++) m.addPlayer('p' + i, 'P' + i, (i % 2) as 0 | 1);
  for (const p of m.players) {
    assert.equal(p.y, groundAt(map, p.x, p.z), 'on the ground');
    assert.ok(!pushOut(map.obstacles, { x: p.x, y: p.y, z: p.z }, R.radius, R.height, STEP), `${p.id} spawns inside something`);
    for (const q of m.players) if (q !== p) assert.ok(Math.hypot(p.x - q.x, p.z - q.z) > R.radius * 2, 'a spot of their own');
    assert.ok(Math.hypot(p.x - map.home[p.team].x, p.z - map.home[p.team].z) < 12, 'near their base');
  }
});

for (const id of Object.keys(MAPS)) test(`${id}: every perch, lane and base can be walked to from both bases`, () => {
  const map = mapOf(id), nav = navOf(id);
  const goals: [string, number, number, number][] = [...map.perches.map(([x, y, z], i) => [`perch ${i}`, x, z, y] as [string, number, number, number]),
    ...map.lanes.map(([x, z], i) => [`lane ${i}`, x, z, -1] as [string, number, number, number]), ...map.home.map((h, t) => [`home ${t}`, h.x, h.z, -1] as [string, number, number, number])];
  for (const t of [0, 1]) for (const [n, gx, gz, gy] of goals) assert.ok(walk(map, nav, map.home[t].x, map.home[t].z, gx, gz, gy), `${id}: from base ${t} to ${n} (${gx}, ${gz}${gy >= 0 ? ', up at ' + gy : ''})`);
});

// ---------------- bots ----------------
test('a bot shut into a hut by a snow wall knocks the wall down and walks out', () => {
  const map = hutMap(), m = play(map), a = m.addPlayer('a', 'A', 0, true), e = m.addPlayer('e', 'E', 1);
  const bot = new Bot('a', 'rush', 'normal', new Nav(map), 3);
  put(a, -20, 0, map);
  assert.ok(m.placeWall(e, -16.2, 0, Math.PI / 2), 'a wall across the door');
  assert.equal(bot.nav.path(a.x, a.z, 20, 0, 0, -1, m.walls.map((w) => w.o)).length, 0, 'no way round it');
  let onWall = 0;
  const ev = run(m, 12, () => new Map([['a', bot.think(m, DT)]]), () => { if (a.ground && a.y > 0.5) onWall++; });
  assert.ok(ev.some((x) => x.e === 'wallBreak'), 'the wall is down');
  assert.ok(a.x > -15, 'out of the hut: x = ' + a.x.toFixed(1));
  assert.equal(onWall, 0, 'not by climbing onto the wall under the lintel');
  // with a door left open next to it the bot just walks round
  const m2 = play(map), a2 = m2.addPlayer('a', 'A', 0, true), e2 = m2.addPlayer('e', 'E', 1), bot2 = new Bot('a', 'rush', 'normal', new Nav(map), 3);
  put(a2, -12, 0, map); m2.placeWall(e2, -10, 0, Math.PI / 2);
  const ev2 = run(m2, 2, () => new Map([['a', bot2.think(m2, DT)]]));
  assert.ok(a2.x > -6 && !ev2.some((x) => x.e === 'wallBreak' || x.e === 'throw'), 'round the wall, no snow wasted on it');
});

test('two bots facing each other with no snow left scoop some instead of dancing', () => {
  const map = hillMap(); map.hills = [];
  const m = play(map, 'tdm'), a = m.addPlayer('a', 'A', 0, true), b = m.addPlayer('b', 'B', 1, true);
  const bots = makeBots(m, new Nav(map), 'normal', 5);
  put(a, -4, 0, map); put(b, 4, 0, map); a.snow = b.snow = 0;
  const ev = run(m, 8, () => new Map(bots.map((q) => [q.id, q.think(m, DT)])));
  assert.ok(ev.some((e) => e.e === 'scoop' && e.id === 'a') && ev.some((e) => e.e === 'scoop' && e.id === 'b'), 'both scooped');
  assert.ok(ev.some((e) => e.e === 'throw'), 'and the fight goes on');
});

const SEEDS = [1, 2], captures: Record<string, number> = {}, level: Record<string, string[]> = {};
// QUICK=1 leaves the long bot matches out
const QUICK = process.env.QUICK === '1';
for (const mapId of Object.keys(MAPS)) for (const rule of ['tdm', 'sack'] as Rule[]) for (const skill of ['easy', 'normal', 'hard'] as Skill[]) {
  if (!QUICK) test(`bot match ${mapId} ${RULES[rule].name} ${skill}: ${rule === 'tdm' ? 'knock-outs score, the match ends' : 'the sacks are fought over'}, nobody stuck`, () => {
    const sum: Record<string, number> = {}; let still = 0, pocket = 0, worst = '', gaveUp = 0; const scores: string[] = [];
    for (const seed of SEEDS) {
      const r = botMatch(mapId, rule, skill, seed), m = r.m;
      for (const k in r.events) sum[k] = (sum[k] || 0) + r.events[k];
      still = Math.max(still, r.still); gaveUp += r.gaveUp; if (r.pocket > pocket) { pocket = r.pocket; worst = r.worst; }
      scores.push(`${m.score.join(':')} in ${Math.round(m.matchTime - m.timeLeft + (m.overtime ? R.overtime : 0))}s`);
      assert.equal(m.phase, 'over', 'the match ends');
      if (rule === 'tdm') {
        assert.deepEqual(m.score, r.kos, 'the score is the knock-outs');
        assert.ok(m.winner === 0 || m.winner === 1, 'someone wins');
        assert.ok(Math.max(...m.score) === m.toWin || m.timeLeft <= 0 || m.overtime, 'at the target or at the clock');
        assert.ok(!r.events.pickup && !r.events.capture, 'no sacks in a deathmatch');
      } else {
        assert.equal(m.score[0] + m.score[1], r.events.capture || 0, 'the score is the captures');
        if (m.score[0] === m.score[1]) (level[mapId] ??= []).push(`${skill} ${seed}: ${m.score.join(':')}`);
      }
    }
    console.log(`   ${scores.join(', ')}; knock-outs ${sum.ko}, throws ${sum.throw}, hits ${sum.hit}, walls ${sum.wall || 0}${rule === 'sack' ? `, pickups ${sum.pickup || 0}, captures ${sum.capture || 0}` : ''}; longest halt ${still.toFixed(1)}s, around one spot ${pocket.toFixed(1)}s`);
    assert.ok(sum.throw > 60 * SEEDS.length && sum.hit > 15 * SEEDS.length, 'bots throw and hit');
    // (also with the sacks: both carriers waiting at home for their own sack is no reason to stop fighting)
    assert.ok(sum.ko > (rule === 'tdm' ? 40 : 25) * SEEDS.length, 'knock-outs happen: ' + sum.ko);
    if (rule === 'sack') assert.ok((sum.pickup || 0) >= 2, 'the sacks are taken: ' + (sum.pickup || 0));
    assert.ok(still < 8, 'no bot stands frozen for long: ' + still.toFixed(1));
    assert.ok(pocket < 8, 'no bot hangs around one spot for long: ' + pocket.toFixed(1) + 's ' + worst);
    assert.equal(gaveUp, 0, 'no bot had to give a way up');
    captures[mapId] = (captures[mapId] || 0) + (sum.capture || 0);
  });
}
for (const mapId of Object.keys(MAPS)) if (!QUICK) test(`${mapId}: sacks are carried home, and few sack matches end level`, () => {
  const lv = level[mapId] ?? [];
  console.log(`   captures ${captures[mapId]} in six matches; level ${lv.length}${lv.length ? ` (${lv.join(', ')})` : ''}`);
  assert.ok(captures[mapId] >= 4, 'captures in six matches: ' + captures[mapId]);
  // (a level result now and then is fine; six minutes of 0:0 every other match is not)
  assert.ok(lv.length <= 2 && lv.filter((x) => x.endsWith(' 0:0')).length <= 1, 'level results: ' + lv.join(', '));
});

if (!QUICK) test('four a side works the same (the team size is a number)', () => {
  for (const [mapId, rule] of [['plaza', 'tdm'], ['lake', 'sack']] as [string, Rule][]) {
    const r = botMatch(mapId, rule, 'normal', 1, 4);
    console.log(`   ${mapId} ${rule} 4v4: ${r.m.score.join(':')}, knock-outs ${r.events.ko}, longest halt ${r.still.toFixed(1)}s, around one spot ${r.pocket.toFixed(1)}s`);
    assert.equal(r.m.players.length, 8); assert.equal(r.m.phase, 'over');
    assert.ok(r.still < 8 && r.pocket < 8, 'nobody stuck: ' + r.worst);
  }
});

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
