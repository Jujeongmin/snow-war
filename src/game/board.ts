// Weekly leaderboards (server/src/server.ts: submitScore, getTop, getMyRank). Offline, this device's bests are shown.
import { server } from '../net/gs.ts';
import type { ProfileData } from './profile.ts';

export type BoardId = 'wins' | 'target' | 'raid';
export interface BoardRow { rank: number; name: string; value: number; me: boolean }
interface Entry { account: string; nickname: string; value: number }

export const board = {
  async submit(id: BoardId, value: number, name: string): Promise<void> {
    if (value <= 0) return;
    const gs = await server(); if (!gs) return;
    try { await gs.remoteFunction('submitScore', [id, value, name.slice(0, 12)]); } catch { /* kept locally in the profile */ }
  },
  async top(id: BoardId, p: ProfileData): Promise<{ rows: BoardRow[]; online: boolean }> {
    const gs = await server();
    if (gs) {
      try {
        const [top, mine] = await Promise.all([
          gs.remoteFunction('getTop', [id]) as Promise<Entry[]>,
          gs.remoteFunction('getMyRank', [id]) as Promise<{ entry: Entry | null; rank: number | null }>,
        ]);
        const rows: BoardRow[] = top.slice(0, 10).map((e, i) => ({ rank: i + 1, name: e.nickname, value: e.value, me: e.account === gs.account }));
        if (mine.entry && !rows.some((r) => r.me)) rows.push({ rank: mine.rank ?? 0, name: mine.entry.nickname, value: mine.entry.value, me: true });
        return { rows, online: true };
      } catch { /* fall back */ }
    }
    const value = id === 'wins' ? p.wins : id === 'target' ? p.best.target : p.best.raid;
    return { rows: value ? [{ rank: 1, name: p.name, value, me: true }] : [], online: false };
  },
};
