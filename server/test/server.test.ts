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
