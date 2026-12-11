// The lobby everyone online walks in together before a round: one of the game server's town rooms ("town1", ...,
// up to 24 people each: townRoom picks the first with room), whose 'tp' relay passes each person's state to the
// rest. A state is { s: [x, y, z, yaw, speed, air], n: name, w: how many times they have waved }. Nobody leaving is
// announced, so the page drops a person it has not heard from for a few seconds. Also the hunt's weekly board
// ('hunt': rounds won). Without a game server (a local build) the lobby is just me.
import { server } from '../net/gs.ts';

export interface HubState { s: number[]; n: string; w: number }
export interface Hub {
  readonly account: string;
  send(p: HubState): void;
  on(cb: (a: string, p: HubState) => void): void;
  /** a chat line to everyone in this lobby room (the server's 'act' relay) */
  say(m: { k: 'chat'; t: string; n: string }): void;
  onSay(cb: (m: { a: string; t: string; n: string }) => void): void;
  close(): Promise<void>;
}
const timeout = <T>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<never>((_, no) => setTimeout(() => no(new Error('timeout')), ms))]);

export async function joinHub(): Promise<Hub | null> {
  const gs = await server(); if (!gs) return null;
  try {
    const roomId = await timeout(gs.remoteFunction('townRoom', []) as Promise<string>, 8000);
    try { await timeout(gs.joinRoom(roomId), 10000); } catch { await new Promise((r) => setTimeout(r, 600)); await timeout(gs.joinRoom(roomId), 10000); }
    let open = true;
    return {
      account: gs.account,
      send: (p) => { if (open) gs.remoteFunction('tp', [p], { needResponse: false }).catch(() => { /* the next one goes out soon */ }); },
      on: (cb) => gs.onRoomMessage(roomId, 'tp', (m: any) => {
        const p = m?.p;
        if (!open || typeof m?.a !== 'string' || !p || !Array.isArray(p.s) || p.s.length !== 6 || p.s.some((v: unknown) => !Number.isFinite(Number(v)))) return;
        cb(m.a, { s: p.s.map(Number), n: String(p.n ?? '').slice(0, 12), w: Number(p.w) | 0 });
      }),
      say: (m) => { if (open) gs.remoteFunction('act', [m], { needResponse: false }).catch(() => { /* lost: chat is a bonus */ }); },
      onSay: (cb) => gs.onRoomMessage(roomId, 'act', (m: any) => {
        if (!open || m?.k !== 'chat' || typeof m.a !== 'string' || typeof m.t !== 'string') return;
        cb({ a: m.a, t: m.t.slice(0, 60), n: String(m.n ?? '').slice(0, 12) });
      }),
      close: async () => { open = false; try { await gs.leaveRoom(); } catch { /* already gone */ } },
    };
  } catch (e) {
    console.warn('hub: could not join', e);
    return null;
  }
}

export interface RankRow { rank: number; name: string; wins: number; me: boolean }
interface Entry { account: string; nickname: string; value: number }
/** a round won: one more on this week's board */
export async function addWin(name: string) {
  const gs = await server(); if (!gs) return;
  try { await gs.remoteFunction('submitScore', ['hunt', 1, name.slice(0, 12) || 'Santa']); } catch { /* the board is a bonus */ }
}
/** a new name: shown on this week's board at once if I am on it (adds 0 wins, the server keeps the new nickname) */
export async function renameOnBoard(name: string) {
  const gs = await server(); if (!gs) return;
  try {
    const mine = await timeout(gs.remoteFunction('getMyRank', ['hunt']) as Promise<{ entry: Entry | null }>, 8000);
    if (mine.entry) await gs.remoteFunction('submitScore', ['hunt', 0, name.slice(0, 12)]);
  } catch { /* the next win carries it */ }
}
/** a person's nickname and settings, kept on the server under their account (so on any device they sign in on) */
export interface Profile { name?: string; music?: number; sfx?: number; sens?: number; lang?: 'ko' | 'en' | 'ja' }
/** my saved profile: null before the first save, or without a server */
export async function loadProfile(): Promise<Profile | null> {
  const gs = await server(); if (!gs) return null;
  try { return await timeout(gs.remoteFunction('huntProfile', []) as Promise<Profile | null>, 8000); } catch { return null; }
}
let pending: Profile = {}, pendingT: ReturnType<typeof setTimeout> | undefined;
/** save some of my profile; changes close together (a slider dragged) go out as one call a moment later */
export function saveProfile(p: Profile) {
  Object.assign(pending, p); clearTimeout(pendingT);
  pendingT = setTimeout(async () => {
    const q = pending; pending = {};
    const gs = await server(); if (!gs) return;
    try { await gs.remoteFunction('huntSaveProfile', [q]); } catch { /* kept in this browser; the next change tries again */ Object.assign(pending, { ...q, ...pending }); }
  }, 800);
}
/** this week's top 20 and my own place (null: no server) */
export async function topWins(): Promise<RankRow[] | null> {
  const gs = await server(); if (!gs) return null;
  try {
    const [top, mine] = await Promise.all([
      timeout(gs.remoteFunction('getTop', ['hunt']) as Promise<Entry[]>, 8000),
      timeout(gs.remoteFunction('getMyRank', ['hunt']) as Promise<{ entry: Entry | null; rank: number | null }>, 8000),
    ]);
    const rows = top.map((e, i) => ({ rank: i + 1, name: e.nickname, wins: e.value, me: e.account === gs.account }));
    if (mine.entry && !rows.some((r) => r.me)) rows.push({ rank: mine.rank ?? 0, name: mine.entry.nickname, wins: mine.entry.value, me: true });
    return rows;
  } catch { return null; }
}
