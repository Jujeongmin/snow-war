// Host and guest over a fake room relay with 60 ms latency: the guest sees the same match, its hits count on the
// host, and when the host leaves the guest takes over.
import assert from 'node:assert/strict';
import { Online } from '../src/modes/online.ts';
import type { Net } from '../src/modes/online.ts';
import { Bot } from '../src/sim/bot.ts';
import { Nav } from '../src/sim/nav.ts';

let T = 0;
const LAT = 0.06;
const room: { host: string | null; seats: Record<string, any> } = { host: null, seats: {} };
const clients = new Map<string, { msg: Map<string, ((m: any) => void)[]>; room: ((s: any) => void)[]; gone: boolean }>();
const queue: { at: number; fn: () => void }[] = [];
const later = (fn: () => void) => queue.push({ at: T + LAT, fn });
function broadcast(type: string, m: any) { for (const c of clients.values()) if (!c.gone) for (const cb of c.msg.get(type) ?? []) later(() => cb(JSON.parse(JSON.stringify(m)))); }
function roomChanged() { for (const c of clients.values()) if (!c.gone) for (const cb of c.room) later(() => cb(JSON.parse(JSON.stringify(room)))); }

function connect(acc: string, name: string): Net {
  const c = { msg: new Map(), room: [] as ((s: any) => void)[], gone: false };
  clients.set(acc, c);
  const n = Object.values(room.seats).reduce((a: number[], s: any) => (a[s.team]++, a), [0, 0]);
  room.seats[acc] = { team: n[0] <= n[1] ? 0 : 1, name, ball: 'normal', looks: [0, 0, 0] };
  if (!room.host) room.host = acc;
  roomChanged();
  return {
    account: acc, roomId: 'r1',
    send(fn, arg) {
      if (c.gone) return;
      if (fn === 'st') broadcast('st', { a: acc, s: arg });
      else if (fn === 'act') broadcast('act', { ...arg, a: acc });
      else if (fn === 'snap' && room.host === acc) broadcast('snap', arg);
    },
    async call(fn) {
      if (fn === 'claimHost') { room.host = acc; broadcast('host', { host: acc }); roomChanged(); return acc; }
      return null;
    },
    onMsg(type, cb) { const l = c.msg.get(type) ?? []; l.push(cb); c.msg.set(type, l); return () => {}; },
    onRoom(cb) { c.room.push(cb); later(() => cb(JSON.parse(JSON.stringify(room)))); return () => {}; },
    close() { c.gone = true; },
  };
}
function leave(acc: string) {
  clients.get(acc)!.gone = true; delete room.seats[acc];
  if (room.host === acc) { room.host = Object.keys(room.seats)[0] ?? null; broadcast('host', { host: room.host }); }
  roomChanged();
}

const DT = 1 / 60;
const H = new Online(connect('h', 'Host'), 'plaza', { name: 'Host', ball: 'normal', looks: [0, 0, 0], team: 0, host: true, now: () => T });
const G = new Online(connect('g', 'Guest'), 'plaza', { name: 'Guest', ball: 'normal', looks: [1, 1, 1], team: 1, host: false, now: () => T });
const drivers = new Map<Online, Bot>([[H, new Bot('h', 'rush', 'hard', new Nav(H.match.map), 3)], [G, new Bot('g', 'rush', 'hard', new Nav(G.match.map), 5)]]);
const live = new Set([H, G]);
let maxGap = 0, far = 0, frames = 0;
function run(sec: number, check?: () => void) {
  for (let i = 0; i < sec * 60; i++) {
    T += DT;
    queue.sort((a, b) => a.at - b.at);
    while (queue.length && queue[0].at <= T) queue.shift()!.fn();
    for (const s of live) { s.step(DT, drivers.get(s)!.think(s.match, DT)); s.match.drain(); }
    check?.();
  }
}

run(1);
assert.equal(G.match.players.length, 6, 'guest sees six players');
assert.deepEqual(G.match.players.map((p) => p.id).sort(), H.match.players.map((p) => p.id).sort(), 'same players');
assert.equal(H.match.get('g')!.team, 1);
run(14);
assert.equal(H.match.phase, 'play'); assert.equal(G.match.phase, 'play');
run(120, () => {
  const a = H.match.get('g'), b = G.match.get('g');
  if (a && b && b.alive && a.alive) { const g = Math.hypot(a.x - b.x, a.z - b.z) - Math.hypot(b.vx, b.vz) * 0.25; maxGap = Math.max(maxGap, g); frames++; if (g > 1.2) far++; }
});
const gh = H.match.get('g')!;
console.log('guest on host: throws seen', H.match.players.length, 'hits', gh.stats.hits, 'score', H.match.score, G.match.score, 'max gap', maxGap.toFixed(2), 'far frames', far, '/', frames);
assert.ok(gh.stats.hits > 0, 'guest hits count on the host');
assert.ok(far / frames < 0.03, 'guest position follows on the host (apart from the moment of a respawn)');
assert.deepEqual(G.match.score, H.match.score, 'same score');
assert.ok(Math.abs(G.match.timeLeft - H.match.timeLeft) < 0.5, 'same clock');

// the host leaves
const before = G.match.players.filter((p) => p.bot).map((p) => [p.x, p.z]);
live.delete(H); leave('h');
run(3);
assert.ok(G.isHost, 'guest took over');
assert.ok(!G.match.get('h'), 'host is gone');
assert.equal(G.match.players.length, 6, 'a bot filled the seat');
const tl = G.match.timeLeft;
run(10);
assert.ok(G.match.timeLeft < tl - 9 || G.match.phase === 'over', 'clock runs on the new host');
const after = G.match.players.filter((p) => p.bot).map((p) => [p.x, p.z]);
assert.ok(after.some((q, i) => before[i] && Math.hypot(q[0] - before[i][0], q[1] - before[i][1]) > 1), 'bots move on the new host');
console.log('ok online: sync, hits, host migration');
