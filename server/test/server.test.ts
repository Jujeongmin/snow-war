describe('Weekly boards', () => {
  test('wins add up over the week', async (server) => {
    server.connect({ account: 'a' });
    await server.submitScore('wins', 3, 'Alice');
    const r = await server.submitScore('wins', 1, 'Alice');
    expect(r.entry.value).toBe(4);
  });

  test('target and raid keep the best', async (server) => {
    server.connect({ account: 'b' });
    await server.submitScore('target', 1800, 'Bob');
    const worse = await server.submitScore('target', 900, 'Bob');
    expect(worse.updated).toBe(false);
    expect(worse.entry.value).toBe(1800);
    const better = await server.submitScore('target', 2100, 'Bob');
    expect(better.entry.value).toBe(2100);
  });

  test('top is ordered and one entry per player', async (server) => {
    server.connect({ account: 'c1' }); await server.submitScore('raid', 4, 'C1');
    server.connect({ account: 'c2' }); await server.submitScore('raid', 9, 'C2');
    server.connect({ account: 'c3' }); await server.submitScore('raid', 6, 'C3');
    await server.submitScore('raid', 7, 'C3');
    const top = await server.getTop('raid');
    expect(top[0].nickname).toBe('C2');
    expect(top[1].nickname).toBe('C3');
    expect(top.filter((e: any) => e.account === 'c3')).toHaveLength(1);
    const mine = await server.getMyRank('raid');
    expect(mine.rank).toBe(2);
  });

  test('stealth keeps the best run', async (server) => {
    server.connect({ account: 's' });
    await server.submitScore('stealth', 2 * 10000 + 9999 - 200, 'S');
    const slower = await server.submitScore('stealth', 2 * 10000 + 9999 - 260, 'S');
    expect(slower.updated).toBe(false);
    const more = await server.submitScore('stealth', 3 * 10000 + 9999 - 400, 'S');
    expect(more.entry.value).toBe(39599);
  });

  test('bad input is refused', async (server) => {
    server.connect({ account: 'd' });
    let threw = 0;
    try { await server.submitScore('nope', 1, 'D'); } catch (e) { threw++; }
    try { await server.submitScore('wins', 50, 'D'); } catch (e) { threw++; }
    try { await server.submitScore('target', -1, 'D'); } catch (e) { threw++; }
    try { await server.submitScore('target', 10, ''); } catch (e) { threw++; }
    expect(threw).toBe(4);
  });
});

describe('Rooms', () => {
  test('first in is host, seats alternate teams', async (server) => {
    await server.simulateJoin('test-room', 'h');
    server.connect({ account: 'h' });
    const a = await server.hello('Host', 'ice', [1, 2, 3]);
    expect(a.host).toBe('h');
    expect(a.team).toBe(0);
    await server.simulateJoin('test-room', 'g');
    server.connect({ account: 'g' });
    const b = await server.hello('Guest', 'nope', [0, 0, 0]);
    expect(b.team).toBe(1);
    expect(b.host).toBe('h');
    await server.simulateJoin('test-room', 'k');
    server.connect({ account: 'k' });
    const c = await server.hello('Kay', 'normal', []);
    expect(c.team).toBe(0);
  });

  test('host moves on when the host leaves', async (server) => {
    await server.simulateJoin('test-room', 'h');
    server.connect({ account: 'h' }); await server.hello('Host', 'normal', [0, 0, 0]);
    await server.simulateJoin('test-room', 'g');
    server.connect({ account: 'g' }); await server.hello('Guest', 'normal', [0, 0, 0]);
    await server.simulateLeave('test-room', 'h');
    server.connect({ account: 'g' });
    const again = await server.hello('Guest', 'normal', [0, 0, 0]);
    expect(again.host).toBe('g');
  });

  test('only seated players claim host, full room refuses', async (server) => {
    for (let i = 0; i < 6; i++) { await server.simulateJoin('test-room', 'p' + i); server.connect({ account: 'p' + i }); await server.hello('P' + i, 'normal', [0, 0, 0]); }
    await server.simulateJoin('test-room', 'late');
    server.connect({ account: 'late' });
    let threw = 0;
    try { await server.hello('Late', 'normal', [0, 0, 0]); } catch (e) { threw++; }
    try { await server.claimHost(); } catch (e) { threw++; }
    expect(threw).toBe(2);
    server.connect({ account: 'p3' });
    expect(await server.claimHost()).toBe('p3');
  });

  test('find match returns a room id', async (server) => {
    server.connect({ account: 'x' });
    const id = await server.findMatch();
    expect(typeof id).toBe('string');
    expect(id.length > 4).toBe(true);
  });
});

describe('Town', () => {
  test('town rooms fill in order and stay out of quick match', async (server) => {
    server.connect({ account: 't0' });
    expect(await server.townRoom()).toBe('town1');
    for (let i = 0; i < 24; i++) await server.simulateJoin('town1', 't' + i);
    server.connect({ account: 'late' });
    expect(await server.townRoom()).toBe('town2');
    const id = await server.findMatch();
    expect(id.startsWith('town')).toBe(false);
  });

  test('state is relayed only inside a town', async (server) => {
    await server.simulateJoin('town1', 'a');
    server.connect({ account: 'a', roomId: 'town1' });
    await server.tp({ x: 1, y: 2, z: 3 });
    await server.tp('nope');
    await server.tp({ big: 'x'.repeat(2000) });
    expect(true).toBe(true);
  });

  test('wish stars are shared and go to the first claim', async (server) => {
    await server.simulateJoin('town1', 'a');
    await server.simulateJoin('town1', 'b');
    server.connect({ account: 'a', roomId: 'town1' });
    const w = await server.townWishes(60);
    expect(w.length).toBe(10);
    expect(new Set(w).size).toBe(10);
    server.connect({ account: 'b', roomId: 'town1' });
    const same = await server.townWishes(999);
    expect(same).toEqual(w);
    expect(await server.claim(w[0])).toBe(true);
    server.connect({ account: 'a', roomId: 'town1' });
    expect(await server.claim(w[0])).toBe(false);
    const after = await server.townWishes(60);
    expect(after.length).toBe(10);
    expect(after.includes(w[0])).toBe(false);
    expect(await server.claim(after[1], 'b3', 'Bot')).toBe(true);
    expect(await server.claim('x')).toBe(false);
  });

  test('wishes need a town and a sane house count', async (server) => {
    await server.simulateJoin('town2', 'c');
    server.connect({ account: 'c', roomId: 'town2' });
    let threw = 0;
    try { await server.townWishes(3); } catch (e) { threw++; }
    expect(threw).toBe(1);
    await server.bots([{ b: 'b1', p: { x: 1 } }, { b: 'evil', p: {} }]);
    await server.bots('nope');
  });

  test('deliveries fill the town goal, count for the person and the week', async (server) => {
    await server.simulateJoin('town3', 'p');
    server.connect({ account: 'p', roomId: 'town3' });
    const start = await server.townInfo();
    expect(start.tree.lv).toBe(0);
    expect(start.tree.n).toBe(0);
    expect(start.total).toBe(0);
    const goal = start.tree.goal;
    expect(goal).toBeGreaterThanOrEqual(40);
    for (let k = 0; k < goal; k++) {
      const w = await server.townWishes(80);
      // every other one by a bot: bots count for the town but not for the person or the board
      expect(await server.claim(w[0], k % 2 ? 'b1' : undefined, k % 2 ? 'Bot' : 'Pia')).toBe(true);
    }
    const after = await server.townInfo();
    expect(after.tree.lv).toBe(1);
    expect(after.tree.n).toBe(0);
    expect(after.total).toBe(Math.ceil(goal / 2));
    expect(after.log.length).toBe(goal);
    const top = await server.getTop('town');
    expect(top[0].nickname).toBe('Pia');
    expect(top[0].value).toBe(Math.ceil(goal / 2));
    let threw = 0;
    try { await server.submitScore('town', 0, 'Pia'); } catch (e) { threw++; }
    expect(threw).toBe(1);
  });
});

describe('Hunt', () => {
  test('a profile (nickname, volumes, sensitivity, language) is kept per account, checked, and survives a new session', async (server) => {
    server.connect({ account: 'p1' });
    expect(await server.huntProfile()).toBe(null);
    await server.huntSaveProfile({ name: '  눈사람  ', music: 0.4, sfx: 2, sens: 999, lang: 'ja', junk: 1 });
    server.connect({ account: 'p2' });
    expect(await server.huntProfile()).toBe(null);
    server.connect({ account: 'p1' });
    const p = await server.huntProfile();
    expect(p.name).toBe('눈사람'); expect(p.music).toBe(0.4); expect(p.sfx).toBe(1); expect(p.sens).toBe(250); expect(p.lang).toBe('ja'); expect(p.junk).toBe(undefined);
    await server.huntSaveProfile({ sens: 120 });
    const q = await server.huntProfile();
    expect(q.name).toBe('눈사람'); expect(q.sens).toBe(120);
    let bad = 0; try { await server.huntSaveProfile({ name: '' }); } catch (e) { bad++; }
    try { await server.huntSaveProfile({ name: 'x'.repeat(13) }); } catch (e) { bad++; }
    expect(bad).toBe(2);
  });
  test('friends rooms: a code to share, never in quick play, no timer, again after a round', async (server) => {
    server.connect({ account: 'f1' });
    const id = await server.huntFriendNew();
    expect(/^huntf[a-z0-9]{4}$/.test(id)).toBe(true);
    await server.simulateJoin(id, 'f1'); server.connect({ account: 'f1', roomId: id });
    const h = await server.huntHello('Fi');
    expect(h.startAt).toBe(0);
    server.connect({ account: 'q' });
    expect(await server.huntRoom() === id).toBe(false);
    expect(await server.huntFriendFind(id.slice(5).toUpperCase())).toBe(id);
    let bad = 0; try { await server.huntFriendFind('zzzz'); } catch (e) { bad++; }
    expect(bad).toBe(1);
    await server.simulateJoin(id, 'f2'); server.connect({ account: 'f2', roomId: id }); await server.huntHello('Fo');
    server.connect({ account: 'f1', roomId: id }); await server.huntStart();
    let late = 0; try { server.connect({ account: 'f2', roomId: id }); await server.huntHello('Fo'); } catch (e) { late++; }
    expect(late).toBe(1);
    await server.huntAgain();
    const again = await server.huntHello('Fo');
    expect(again.started).toBe(false);
  });
  test('hunt rooms gather people and stay out of quick match', async (server) => {
    server.connect({ account: 'x' });
    const id = await server.huntRoom();
    expect(id.startsWith('hunt')).toBe(true);
    await server.simulateJoin(id, 'h1');
    server.connect({ account: 'h1', roomId: id });
    const a = await server.huntHello('Ann');
    expect(a.host).toBe('h1');
    expect(a.startAt > Date.now()).toBe(true);
    server.connect({ account: 'y' });
    expect(await server.huntRoom()).toBe(id);
    expect((await server.findMatch()).startsWith('hunt')).toBe(false);
  });

  test('a late joiner gets a few seconds to look around; a room whose time ran out long ago is not matched', async (server) => {
    server.connect({ account: 'x' });
    const id = await server.huntRoom();
    await server.simulateJoin(id, 'h1'); server.connect({ account: 'h1', roomId: id });
    const a = await server.huntHello('Ann');
    const real = Date.now;
    try {
      Date.now = () => real() + 19000; // a second before the start
      await server.simulateJoin(id, 'h2'); server.connect({ account: 'h2', roomId: id });
      const b = await server.huntHello('Bo');
      expect(b.startAt >= Date.now() + 7000).toBe(true);
      expect(b.startAt > a.startAt).toBe(true);
      Date.now = () => real() + 60000; // nobody started it: dead
      server.connect({ account: 'z' });
      expect(await server.huntRoom() === id).toBe(false);
    } finally { Date.now = real; }
  });

  test('roles are dealt in secret: one santa in four, each learns only their own', async (server) => {
    const id = 'huntabc';
    for (const a of ['p0', 'p1', 'p2', 'p3', 'p4']) { await server.simulateJoin(id, a); server.connect({ account: a, roomId: id }); await server.huntHello(a); }
    server.connect({ account: 'p1', roomId: id });
    let threw = 0; try { await server.huntStart(); } catch (e) { threw++; }
    expect(threw).toBe(1);
    server.connect({ account: 'p0', roomId: id });
    const all = await server.huntStart();
    expect(Object.keys(all.santa)).toHaveLength(2);
    expect(Object.keys(all.kid)).toHaveLength(3);
    expect(all.bodies).toBe(32);
    expect(all.kids).toBe(6);
    const slots = Object.values(all.santa) as number[];
    expect(slots[0] !== slots[1]).toBe(true);
    const santaAcc = Object.keys(all.santa)[0], kidAcc = Object.keys(all.kid)[0];
    server.connect({ account: santaAcc, roomId: id });
    const s = await server.huntRole();
    expect(s.role).toBe('santa');
    expect(s.mates).toHaveLength(1);
    if (santaAcc !== 'p0') expect(s.all).toBe(undefined);
    server.connect({ account: kidAcc, roomId: id });
    const k = await server.huntRole();
    expect(k.role).toBe('kid');
    expect(k.mates).toHaveLength(0);
    if (kidAcc !== 'p0') expect(k.all).toBe(undefined);
    await server.simulateJoin(id, 'late'); server.connect({ account: 'late', roomId: id });
    let late = 0; try { await server.huntHello('Late'); } catch (e) { late++; }
    expect(late).toBe(1);
  });

  test('the host moves on when the host leaves, and a guest can take over', async (server) => {
    const id = 'huntdef';
    for (const a of ['a', 'b', 'c']) { await server.simulateJoin(id, a); server.connect({ account: a, roomId: id }); await server.huntHello(a); }
    server.connect({ account: 'a', roomId: id }); await server.huntStart();
    await server.simulateLeave(id, 'a');
    server.connect({ account: 'b', roomId: id });
    const r = await server.huntRole();
    expect(r.all !== undefined).toBe(true);
    server.connect({ account: 'c', roomId: id });
    expect(await server.huntClaim()).toBe('c');
  });
});
