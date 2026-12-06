// Host and guest over a fake room relay with 60 ms latency: the guest sees the same match, its hits count on the
// host, the rule of the room reaches the guest in the snapshots, and when the host leaves the guest takes over.
import assert from 'node:assert/strict';
import { Online, mapFor, ruleFor } from '../src/modes/online.ts';
import type { Net, OnlineOptions } from '../src/modes/online.ts';
import { Bot } from '../src/sim/bot.ts';
import { Nav } from '../src/sim/nav.ts';
import { MAPS } from '../src/sim/arenas.ts';
import { R, RULES, TEAM } from '../src/sim/rules.ts';

const DT = 1 / 60, LAT = 0.06;

/** a room as the server relays it, with its own clock; sessions are driven by a hard bot each */
function makeRoom(roomId: string, mapId: string) {
  let T = 0;
  const room: { host: string | null; seats: Record<string, any> } = { host: null, seats: {} };
  const clients = new Map<string, { msg: Map<string, ((m: any) => void)[]>; room: ((s: any) => void)[]; gone: boolean }>();
  const queue: { at: number; fn: () => void }[] = [];
  const later = (fn: () => void) => queue.push({ at: T + LAT, fn });
  const copy = (m: any) => JSON.parse(JSON.stringify(m));
  function broadcast(type: string, m: any) { for (const c of clients.values()) if (!c.gone) for (const cb of c.msg.get(type) ?? []) later(() => cb(copy(m))); }
  function roomChanged() { for (const c of clients.values()) if (!c.gone) for (const cb of c.room) later(() => cb(copy(room))); }
  function connect(acc: string, name: string): Net {
    const c = { msg: new Map(), room: [] as ((s: any) => void)[], gone: false };
    clients.set(acc, c);
    const n = Object.values(room.seats).reduce((a: number[], s: any) => (a[s.team]++, a), [0, 0]);
    room.seats[acc] = { team: n[0] <= n[1] ? 0 : 1, name, ball: 'normal', looks: [0, 0, 0] };
    if (!room.host) room.host = acc;
    roomChanged();
    return {
      account: acc, roomId,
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
      onRoom(cb) { c.room.push(cb); later(() => cb(copy(room))); return () => {}; },
      close() { c.gone = true; },
    };
  }
  const live = new Set<Online>(), drivers = new Map<Online, Bot>(), seen = new Map<Online, Record<string, number>>();
  const sizes: number[] = []; let n = 0;
  return {
    /** mean size of the host's snapshot while the match was played, as JSON */
    bytes: () => Math.round(sizes.reduce((a, b) => a + b, 0) / Math.max(1, sizes.length)),
    join(acc: string, name: string, o: Partial<OnlineOptions> = {}): Online {
      const net = connect(acc, name), team = room.seats[acc].team;
      const s = new Online(net, mapId, { name, ball: 'normal', looks: [team, team, team], team, host: room.host === acc, now: () => T, ...o });
      live.add(s); drivers.set(s, new Bot(acc, 'rush', 'hard', new Nav(s.match.map), 3 + live.size * 2)); seen.set(s, {});
      return s;
    },
    leave(s: Online) {
      const acc = s.meId; live.delete(s);
      clients.get(acc)!.gone = true; delete room.seats[acc];
      if (room.host === acc) { room.host = Object.keys(room.seats)[0] ?? null; broadcast('host', { host: room.host }); }
      roomChanged();
    },
    /** events a session's match gave out so far, by kind */
    events: (s: Online) => seen.get(s)!,
    run(sec: number, check?: () => boolean | void) {
      for (let i = 0; i < sec * 60; i++) {
        T += DT;
        queue.sort((a, b) => a.at - b.at);
        while (queue.length && queue[0].at <= T) queue.shift()!.fn();
        for (const s of live) { s.step(DT, drivers.get(s)!.think(s.match, DT)); const ev = seen.get(s)!; for (const e of s.match.drain()) ev[e.e] = (ev[e.e] || 0) + 1; }
        if (++n % 30 === 0) for (const s of live) if (s.isHost && s.match.phase === 'play') sizes.push(JSON.stringify(s.snapshot()).length);
        if (check?.()) return;
      }
    },
  };
}

// ---------------- the room decides the map and the rule ----------------
{
  const ids = ['r1', 'r2', 'lobby-7', 'x', '0f3a9c', 'room with a long name 12345'];
  for (const id of ids) {
    assert.ok(MAPS[mapFor(id)], 'a map that exists'); assert.equal(mapFor(id), mapFor(id));
    assert.equal(ruleFor(id), 'tdm', 'every quick match is a team deathmatch for now');
  }
  assert.ok(new Set(ids.map(mapFor)).size > 1, 'rooms get different maps');
  console.log('ok online: map and rule follow the room id');
}

// ---------------- gift sacks: sync, hits, host migration ----------------
{
  const R1 = makeRoom('r1', 'plaza');
  const H = R1.join('h', 'Host', { rule: 'sack' }), G = R1.join('g', 'Guest', { rule: 'sack' });
  let maxGap = 0, far = 0, frames = 0;
  R1.run(1);
  assert.equal(G.match.players.length, TEAM * 2, 'guest sees both teams full');
  assert.deepEqual(G.match.players.map((p) => p.id).sort(), H.match.players.map((p) => p.id).sort(), 'same players');
  assert.equal(H.match.get('g')!.team, 1);
  assert.equal(H.match.rule, 'sack'); assert.equal(G.match.rule, 'sack');
  R1.run(14);
  assert.equal(H.match.phase, 'play'); assert.equal(G.match.phase, 'play');
  R1.run(120, () => {
    const a = H.match.get('g'), b = G.match.get('g');
    if (a && b && b.alive && a.alive) { const g = Math.hypot(a.x - b.x, a.z - b.z) - Math.hypot(b.vx, b.vz) * 0.25; maxGap = Math.max(maxGap, g); frames++; if (g > 1.2) far++; }
  });
  const gh = H.match.get('g')!;
  console.log('   sack: guest hits on host', gh.stats.hits, 'score', H.match.score, G.match.score, 'max gap', maxGap.toFixed(2), 'far frames', far, '/', frames, 'snapshot', R1.bytes(), 'bytes');
  assert.ok(gh.stats.hits > 0, 'guest hits count on the host');
  assert.ok(far / frames < 0.03, 'guest position follows on the host (apart from the moment of a respawn)');
  assert.deepEqual(G.match.score, H.match.score, 'same score');
  assert.ok(Math.abs(G.match.timeLeft - H.match.timeLeft) < 0.5, 'same clock');
  assert.equal(H.match.respawn, RULES.sack.respawn);

  // a dropped sack: the guest knows how long until it goes home (it rules on that once it is the host)
  {
    const k = H.match.sacks[1], c = k.carrier ? H.match.get(k.carrier) : null;
    if (c) c.carrying = -1;
    k.state = 'dropped'; k.carrier = null; k.droppedAt = H.match.t - 5;
    R1.run(0.4);
    const g = G.match.sacks[1], left = (m: typeof H.match, s: typeof k) => R.sackReturn - (m.t - s.droppedAt);
    if (k.state === 'dropped' && g.state === 'dropped') assert.ok(Math.abs(left(G.match, g) - left(H.match, k)) < 0.4, `the time left on a dropped sack: guest ${left(G.match, g).toFixed(2)}, host ${left(H.match, k).toFixed(2)}`);
  }

  // the host leaves
  const before = G.match.players.filter((p) => p.bot).map((p) => [p.x, p.z]);
  R1.leave(H);
  R1.run(3);
  assert.ok(G.isHost, 'guest took over');
  assert.ok(!G.match.get('h'), 'host is gone');
  assert.equal(G.match.players.length, TEAM * 2, 'a bot filled the seat');
  assert.equal(G.match.rule, 'sack', 'the rule stays');
  const tl = G.match.timeLeft;
  R1.run(10);
  assert.ok(G.match.timeLeft < tl - 9 || G.match.phase === 'over', 'clock runs on the new host');
  const after = G.match.players.filter((p) => p.bot).map((p) => [p.x, p.z]);
  assert.ok(after.some((q, i) => before[i] && Math.hypot(q[0] - before[i][0], q[1] - before[i][1]) > 1), 'bots move on the new host');
  console.log('ok online, gift sacks: sync, hits, host migration');
}

// ---------------- team deathmatch: the guest takes the rule from the host, knock-outs score, the match ends ----------------
{
  const R2 = makeRoom('r2', 'lake');
  // the host plays what the room says; this guest was started with the other rule and has to follow
  const H = R2.join('h', 'Host'), G = R2.join('g', 'Guest', { rule: 'sack' });
  assert.equal(H.match.rule, 'tdm', 'the room is a team deathmatch'); assert.equal(G.match.rule, 'sack');
  assert.equal(H.match.toWin, RULES.tdm.toWin); assert.equal(H.match.matchTime, RULES.tdm.time);
  R2.run(1);
  assert.equal(G.match.rule, 'tdm', 'the guest plays the host\'s rule');
  assert.equal(G.match.toWin, RULES.tdm.toWin); assert.equal(G.match.respawn, RULES.tdm.respawn);
  R2.run(14);
  assert.equal(H.match.phase, 'play'); assert.equal(G.match.phase, 'play');
  assert.ok(Math.abs(G.match.timeLeft - H.match.timeLeft) < 0.5 && H.match.timeLeft > RULES.tdm.time - 5, 'the deathmatch clock on both');
  // a short match for the test: the host decides when it is over
  H.match.toWin = 12;
  R2.run(240, () => H.match.phase === 'over');
  R2.run(1);
  const ev = R2.events(H), evG = R2.events(G), kos = H.match.players.reduce((a, p) => a + p.stats.kos, 0);
  console.log('   tdm: score', H.match.score, G.match.score, 'winner', H.match.winner, 'knock-outs', ev.ko, 'seen by guest', evG.ko, 'guest hits on host', H.match.get('g')!.stats.hits, 'snapshot', R2.bytes(), 'bytes');
  assert.equal(H.match.phase, 'over', 'the match ends at the target'); assert.equal(G.match.phase, 'over', 'for the guest too');
  assert.equal(Math.max(...H.match.score), 12);
  assert.equal(H.match.score[0] + H.match.score[1], ev.ko, 'every knock-out is a point');
  assert.deepEqual(G.match.score, H.match.score, 'same score'); assert.equal(G.match.winner, H.match.winner, 'same winner');
  assert.ok(H.match.winner === 0 || H.match.winner === 1);
  assert.ok(evG.ko >= ev.ko - 1 && evG.ko <= ev.ko, 'the guest heard of the knock-outs');
  assert.ok(kos <= ev.ko, 'knock-outs are credited');
  for (const k of ['pickup', 'drop', 'capture', 'return']) assert.ok(!ev[k] && !evG[k], 'no sack events in a deathmatch: ' + k);
  for (const s of [...H.match.sacks, ...G.match.sacks]) assert.equal(s.state, 'home');
  assert.ok(H.match.get('g')!.stats.hits > 0, 'guest hits count on the host');
  assert.equal(H.result().tally.win, H.match.winner === 0); assert.equal(G.result().tally.win, G.match.winner === 1);
  assert.equal(H.result().head, H.match.winner === 0 ? '승리' : '패배');
  assert.ok(H.result().sub.includes(RULES.tdm.name), 'the result names the mode');
  console.log('ok online, team deathmatch: rule from the host, knock-outs score, same end on both');
}

// ---------------- team size ----------------
{
  const R3 = makeRoom('r3', 'plaza');
  const H = R3.join('h', 'Host', { size: 4 }), G = R3.join('g', 'Guest', { size: 4 });
  R3.run(60);
  assert.equal(H.match.players.length, 8); assert.equal(G.match.players.length, 8, 'four a side on the guest too');
  assert.deepEqual([H.match.teamOf(0).length, H.match.teamOf(1).length], [4, 4]);
  assert.deepEqual(G.match.score, H.match.score); assert.ok(R3.events(H).ko > 0, 'they fight');
  const rows = H.snapshot().p;
  console.log('ok online: four a side fills up with bots; snapshot', R3.bytes(), 'bytes,', Math.round(JSON.stringify(rows).length / rows.length), 'of them for each player');
}
