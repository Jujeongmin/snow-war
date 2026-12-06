// Headless checks of the stealth mission: node test/stealth.test.ts
import assert from 'node:assert/strict';
import { minaHouse, FLOOR2 } from '../src/stealth/level.ts';
import { StealthSim, idle, S } from '../src/stealth/sim.ts';
import type { StealthInput } from '../src/stealth/sim.ts';
import { Nav } from '../src/sim/nav.ts';

const DT = 1 / 60;
let pass = 0;
const test = (name: string, fn: () => void) => { fn(); pass++; console.log('ok', name); };

/** walk Santa along a nav path to (x, z) on floor y; returns true when he gets there */
function walkTo(sim: StealthSim, nav: Nav, x: number, z: number, y: number, opts: { crouch?: boolean; max?: number } = {}) {
  const m = sim.me;
  // change floors the way a player does: line up with the bottom tread (or the top step), then go straight
  const leg = (x: number, z: number, y: number) => follow(sim, nav, x, z, y, opts);
  if (y - m.y > 1.5 && !(leg(1.6, 4.3, 0) && leg(2.7, 4.3, 0.3) && leg(2.75, -0.8, FLOOR2))) return false;
  if (m.y - y > 1.5 && !(leg(2.75, -0.8, FLOOR2) && leg(2.7, 4.3, 0.3) && leg(1.6, 4.3, 0))) return false;
  return follow(sim, nav, x, z, y, opts);
}
function follow(sim: StealthSim, nav: Nav, x: number, z: number, y: number, opts: { crouch?: boolean; max?: number } = {}) {
  const m = sim.me;
  const path = nav.path(m.x, m.z, x, z, m.y, y);
  if (!path.length) return false;
  let best = 1e9, stall = 0;
  for (let s = 0; s < (opts.max ?? 60 * 40) && path.length; s++) {
    const wp = path[0], dx = wp[0] - m.x, dz = wp[1] - m.z, l = Math.hypot(dx, dz);
    // a waypoint cut into a corner can be unreachable by a body: move on to the next once progress stops
    if (l < best - 0.01) { best = l; stall = 0; } else if (++stall > 20 && path.length > 1) { path.shift(); best = 1e9; stall = 0; continue; }
    if (l < 0.2 && Math.abs(wp[2] - m.y) < 0.4) { path.shift(); best = 1e9; stall = 0; continue; }
    const inp: StealthInput = { ...idle(), mx: dx / Math.max(l, 1e-6), mz: dz / Math.max(l, 1e-6), yaw: Math.atan2(dx, dz), crouch: !!opts.crouch };
    sim.step(DT, inp); sim.drain();
    if (sim.phase !== 'play') return false;
  }
  return Math.hypot(m.x - x, m.z - z) < 0.6 && Math.abs(m.y - y) < 0.5;
}
/** a sim where the dog and the girl cannot catch Santa (for movement checks) */
function quietSim() {
  const sim = new StealthSim(minaHouse());
  sim.dog.x = 6.5; sim.dog.z = 4.6; (sim as any).updateDog = () => {}; (sim as any).updateKid = () => {};
  return sim;
}

test('Santa starts inside the hearth, crouched, and can crawl out', () => {
  const sim = quietSim(), m = sim.me;
  for (let i = 0; i < 30; i++) sim.step(DT, idle(m.yaw));
  assert.ok(Math.abs(m.y) < 0.01, 'on the floor: ' + m.y);
  assert.ok(m.crouching, 'the hearth is low: forced crouch');
  for (let i = 0; i < 90; i++) sim.step(DT, { ...idle(Math.PI / 2), mx: 1, mz: 0, crouch: true });
  assert.ok(m.x > -5.4, 'out of the fireplace: ' + m.x.toFixed(2));
  for (let i = 0; i < 30; i++) sim.step(DT, idle(Math.PI / 2));
  assert.ok(!m.crouching, 'stands up in the room');
});

test('every mission spot is reachable on foot, upstairs included', () => {
  const sim = quietSim(), nav = new Nav(sim.lv.map, { pad: 0.32, jump: false });
  for (let i = 0; i < 80; i++) sim.step(DT, { ...idle(Math.PI / 2), mx: 1, mz: 0, crouch: true });
  for (const s of sim.lv.steps) {
    if (s.id === 'exit') continue;
    assert.ok(walkTo(sim, nav, s.x + (s.id === 'cookies' ? 0.6 : 0.4), s.z, s.y), `reached ${s.id} (at ${sim.me.x.toFixed(1)}, ${sim.me.y.toFixed(1)}, ${sim.me.z.toFixed(1)})`);
  }
  assert.ok(walkTo(sim, nav, -5.4, 0, 0), 'back at the fireplace');
});

test('the whole mission can be done: present, stocking, out', () => {
  const sim = quietSim(), nav = new Nav(sim.lv.map, { pad: 0.32, jump: false }), m = sim.me;
  for (let i = 0; i < 80; i++) sim.step(DT, { ...idle(Math.PI / 2), mx: 1, mz: 0, crouch: true });
  const hold = (n: number) => { for (let i = 0; i < n; i++) { sim.step(DT, { ...idle(m.yaw), use: true }); } };
  for (const id of ['tree', 'stocking']) {
    const s = sim.lv.steps.find((q) => q.id === id)!;
    assert.ok(walkTo(sim, nav, s.x, s.z + (id === 'tree' ? -0.4 : 0.3), s.y), 'walk to ' + id);
    hold(Math.ceil(s.hold / DT) + 5);
    assert.ok(sim.done.has(id), id + ' done');
  }
  assert.ok(walkTo(sim, nav, -5.4, 0, 0), 'back to the fireplace');
  for (let i = 0; i < 60; i++) sim.step(DT, { ...idle(-Math.PI / 2), mx: -1, mz: 0, crouch: true });
  hold(80);
  assert.equal(sim.phase, 'done');
});

test('the dog walks its whole round without getting stuck, and misses Santa hiding in the hearth', () => {
  const sim = new StealthSim(minaHouse());
  const seen = new Set<number>(); let still = 0, maxStill = 0;
  for (let i = 0; i < 60 * 150; i++) {
    const x = sim.dog.x, z = sim.dog.z;
    sim.step(DT, { ...idle(Math.PI / 2), crouch: true }); sim.drain();
    seen.add(sim.dog.wp);
    const moved = Math.hypot(sim.dog.x - x, sim.dog.z - z) > 1e-4;
    still = moved || sim.dog.wait > 0 ? 0 : still + DT; maxStill = Math.max(maxStill, still);
  }
  assert.equal(sim.phase, 'play', 'not caught while hiding');
  assert.equal(seen.size, sim.lv.dog.route.length, 'visited every point: ' + [...seen].join(','));
  assert.ok(maxStill < 2, 'never stuck: ' + maxStill.toFixed(1));
});

test('a snowball draws the dog to where it lands', () => {
  const sim = quietSim(); (sim as any).updateDog = StealthSim.prototype['updateDog'];
  sim.dog.x = 5.9; sim.dog.z = 4.0; sim.dog.wait = 999;
  sim.me.x = 3.9; sim.me.z = -3.3;
  // from the kitchen door, lob one down the kitchen towards the dog bed (but well short of it)
  sim.step(DT, { ...idle(0.12), pitch: -0.15, toss: true });
  let heard = false, sniffed = false, splat: number[] | null = null;
  for (let i = 0; i < 60 * 12; i++) {
    sim.step(DT, { ...idle(0), crouch: true });
    for (const e of sim.drain()) { if (e.e === 'heard' && e.who === 'dog') heard = true; if (e.e === 'splat') splat = [e.x, e.z]; }
    if (sim.dog.state === 'sniff') sniffed = true;
  }
  assert.ok(splat && splat[1] < 2.5, 'landed in the kitchen: ' + splat);
  assert.ok(heard, 'the dog heard it'); assert.ok(sniffed, 'went and sniffed');
});

test('walking in the open in front of the dog gets Santa caught; sneaking in the dark behind it does not', () => {
  const a = new StealthSim(minaHouse());
  a.dog.x = -1.5; a.dog.z = 0; a.dog.yaw = -Math.PI / 2; a.dog.wait = 999; a.dog.wp = 0; (a.dog as any).state = 'sniff';
  a.me.x = -4.0; a.me.z = 2.6; // by the tree: lit
  for (let i = 0; i < 60 * 6 && a.phase === 'play'; i++) a.step(DT, { ...idle(0), mx: 0.3, mz: 0 });
  assert.equal(a.phase, 'caught'); assert.equal(a.caughtBy, 'dog');
  const b = new StealthSim(minaHouse());
  b.dog.x = 5.9; b.dog.z = 4.0; b.dog.yaw = 0; b.dog.wait = 999;
  b.me.x = 2.4; b.me.z = -4.0;
  for (let i = 0; i < 60 * 4; i++) b.step(DT, { ...idle(0), crouch: true });
  assert.equal(b.phase, 'play');
});

test('the girl wakes to a squeaky toy and goes back to sleep', () => {
  const sim = quietSim(); (sim as any).updateKid = StealthSim.prototype['updateKid'];
  const duck = sim.lv.squeakers.find((q) => q.id === 'duck')!;
  sim.me.x = -1.0; sim.me.z = -1.2; sim.me.y = FLOOR2;
  for (let i = 0; i < 10; i++) sim.step(DT, idle());
  // step on the duck twice
  let woke = false;
  for (let k = 0; k < 2; k++) {
    sim.me.x = duck.x; sim.me.z = duck.z; sim.step(DT, idle());
    for (const e of sim.drain()) if (e.e === 'kidWake') woke = true;
    sim.me.x = -1.0; sim.me.z = -1.2; for (let i = 0; i < 60 * 3; i++) sim.step(DT, { ...idle(), crouch: true });
    for (const e of sim.drain()) if (e.e === 'kidWake') woke = true;
  }
  assert.ok(woke, 'woke up: ' + sim.kid.wake.toFixed(2));
  for (let i = 0; i < 60 * (S.kidAwake + 1); i++) sim.step(DT, { ...idle(), crouch: true });
  assert.ok(sim.phase === 'play' ? sim.kid.state === 'sleep' : true, 'asleep again or caught: ' + sim.kid.state);
});

console.log(`\n${pass} passed`);
