// This week's board for the stealth mission on the Verse8 game server (server/src/server.ts, board 'stealth').
// A run is one number: stars * 10000 + (9999 - seconds), so more stars rank higher and, at equal stars, the faster
// run. Offline (no VITE_AGENT8_VERSE, or the server cannot be reached) nothing is shown.
import { server, VERSE } from '../net/gs.ts';

interface Entry { account: string; nickname: string; value: number }
export interface RankRow { rank: number; name: string; stars: number; secs: number; me: boolean }

export const score = (stars: number, secs: number) => stars * 10000 + Math.max(0, 9999 - Math.round(secs));
const decode = (v: number) => ({ stars: Math.floor(v / 10000), secs: 9999 - (v % 10000) });

export function nickname(): string {
  let n = localStorage.getItem('sn-name');
  if (!n) { n = '산타' + String(100 + Math.floor(Math.random() * 900)); localStorage.setItem('sn-name', n); }
  return n;
}
export function setNickname(n: string) { const v = n.trim().slice(0, 12); if (v) localStorage.setItem('sn-name', v); return v; }

export const online = () => !!VERSE;

/** submit a finished run (if it is a run) and read the board back; null when offline */
export async function rankRun(stars: number, secs: number | null): Promise<RankRow[] | null> {
  const gs = await server(); if (!gs) return null;
  try {
    if (secs !== null) await gs.remoteFunction('submitScore', ['stealth', score(stars, secs), nickname()]);
    const [top, mine] = await Promise.all([
      gs.remoteFunction('getTop', ['stealth']) as Promise<Entry[]>,
      gs.remoteFunction('getMyRank', ['stealth']) as Promise<{ entry: Entry | null; rank: number | null }>,
    ]);
    const rows: RankRow[] = top.slice(0, 5).map((e, i) => ({ rank: i + 1, name: e.nickname, ...decode(e.value), me: e.account === gs.account }));
    if (mine.entry && !rows.some((r) => r.me)) rows.push({ rank: mine.rank ?? 0, name: mine.entry.nickname, ...decode(mine.entry.value), me: true });
    return rows;
  } catch { return null; }
}
