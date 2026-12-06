// Quick match over the Verse8 room server: find a room, join it, take a seat, and wrap the SDK calls the online
// session uses. Returns null when anything fails, so the caller can fall back to a bot match.
import { server } from './gs.ts';
import { Online, mapFor, ruleFor } from '../modes/online.ts';
import type { Net } from '../modes/online.ts';
import type { BallType } from '../sim/rules.ts';

const timeout = <T>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<never>((_, no) => setTimeout(() => no(new Error('timeout')), ms))]);

export async function joinQuick(name: string, ball: BallType, looks: number[]): Promise<{ session: Online; mapId: string } | null> {
  const gs = await server(); if (!gs) return null;
  let joined = false;
  try {
    const roomId: string = await timeout(gs.remoteFunction('findMatch', []), 8000);
    await timeout(gs.joinRoom(roomId), 10000); joined = true;
    const seat = await timeout(gs.remoteFunction('hello', [name.slice(0, 12) || '플레이어', ball, looks]), 8000) as { team: 0 | 1; host: string | null };
    const net: Net = {
      account: gs.account, roomId,
      send: (fn, arg) => { gs.remoteFunction(fn, [arg], { needResponse: false }).catch(() => { /* next one goes out soon */ }); },
      call: (fn, args) => gs.remoteFunction(fn, args),
      onMsg: (type, cb) => gs.onRoomMessage(roomId, type, cb),
      onRoom: (cb) => gs.subscribeRoomState(roomId, cb),
      close: () => { try { gs.leaveRoom(); } catch { /* already gone */ } },
    };
    const mapId = mapFor(roomId);
    return { session: new Online(net, mapId, { name, ball, looks, team: seat.team, host: seat.host === gs.account, rule: ruleFor(roomId) }), mapId };
  } catch (e) {
    console.warn('quick match failed', e);
    if (joined) { try { gs.leaveRoom(); } catch { /* ignore */ } }
    return null;
  }
}
