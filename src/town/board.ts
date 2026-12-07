// The wish stars everyone in the town shares, and the town's goal. On Verse8 the game server keeps the list, decides
// who got a star first and counts every delivery toward the town tree (server.ts: townWishes, claim, townInfo);
// everywhere else this client keeps it all, so a Santa alone (or with tabs on ?local) still races his own bots for the
// same stars and still grows a tree (kept in localStorage). A claimed star goes out and a new one lights at once.
import type { Net, Tree, WishMsg } from './net.ts';

export type WishChange = (i: number | null, by: string, nm: string) => void;
/** the tree changed: `up` when that delivery finished the goal and the tree went up a level */
export type TreeChange = (t: Tree, up: boolean) => void;

/** what the ledger shows */
export interface Ledger {
  tree: Tree;
  /** my deliveries over all time */
  total: number;
  /** the town's last ten minutes, most deliveries first */
  recent: { name: string; n: number; me: boolean }[];
  /** this week's board, or null where there is none (off Verse8) */
  week: { top: { name: string; n: number; me: boolean }[]; rank: number | null; mine: number } | null;
}

/** the goal for the next level, as the server sets it (server.ts goalFor) */
export const goalFor = (users: number) => Math.max(40, Math.min(100, 36 + 4 * users));
const LOG_MS = 10 * 60 * 1000;
const load = <T>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) as T : d; } catch { return d; } };
const save = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };

export class Board {
  list: number[] = [];
  shared = false;
  ready = false;
  tree: Tree = load<Tree>('town-tree', { lv: 0, n: 0, goal: goalFor(1) });
  /** my deliveries over all time (the server's count on Verse8, this browser's elsewhere) */
  total = load<number>('town-total', 0);
  onChange: WishChange | null = null;
  onTree: TreeChange | null = null;
  /** deliveries seen in this town: by, name, time (all of them off Verse8; the server keeps the real log there) */
  private log: [string, string, number][] = [];
  private net: Net; private houses: number; private pick: (taken: number[], avoid: number) => number | null;

  /** `pick` chooses a house for a new star here when there is no server (away from Santa, not in `taken`) */
  constructor(net: Net, houses: number, pick: (taken: number[], avoid: number) => number | null) {
    this.net = net; this.houses = houses; this.pick = pick;
  }

  /** our own id as claims carry it */
  get me() { return this.net.selfId ?? 'me'; }

  async sync() {
    if (this.net.kind === 'verse') {
      try {
        const w = await this.net.call<number[]>('townWishes', [this.houses]);
        this.shared = true;
        this.net.onWish = (m: WishMsg) => {
          this.list = m.w.slice();
          this.log.push([m.by, m.nm || '', Date.now()]);
          if (m.g) { this.tree = m.g; this.onTree?.(m.g, !!m.up); }
          this.onChange?.(m.i, m.by, m.nm || '');
        };
        this.list = w.slice(); this.ready = true; this.onChange?.(null, '', '');
        void this.net.call<{ tree: Tree; total: number }>('townInfo', []).then((r) => { this.tree = r.tree; this.total = r.total; this.onTree?.(r.tree, false); }).catch(() => { /* the next delivery brings it */ });
        return;
      } catch (e) { console.warn('shared wishes failed, keeping them here', e); }
    }
    this.shared = false;
    while (this.list.length < 9) { const h = this.pick(this.list, -1); if (h === null) break; this.list.push(h); }
    this.ready = true; this.onChange?.(null, '', ''); this.onTree?.(this.tree, false);
  }

  /** a present went down chimney `i`. Resolves true if it was ours (first in). `bot` is one of our bots' ids. */
  async claim(i: number, bot?: string, name?: string): Promise<boolean> {
    if (this.shared) {
      try {
        const ok = await this.net.call<boolean>('claim', [i, bot ?? '', name ?? '']);
        if (ok && !bot) this.total++;
        return ok;
      } catch { return false; }
    }
    if (!this.list.includes(i)) return false;
    this.list = this.list.filter((v) => v !== i);
    const h = this.pick(this.list, i); if (h !== null) this.list.push(h);
    const by = bot ? `${this.me}~${bot}` : this.me;
    this.log.push([by, name ?? '', Date.now()]);
    if (!bot) { this.total++; save('town-total', this.total); }
    const t = this.tree; let up = false;
    t.n++; if (t.n >= t.goal) { t.lv++; t.n = 0; t.goal = goalFor(1 + this.net.others.size); up = true; }
    save('town-tree', t);
    this.onTree?.(t, up);
    this.onChange?.(i, by, name ?? '');
    return true;
  }

  /** the ledger: on Verse8 from the server, elsewhere from what this browser saw. `names` turns an id into a name. */
  async ledger(names: (by: string, nm: string) => string): Promise<Ledger> {
    let log = this.log, week: Ledger['week'] = null;
    if (this.shared) {
      try {
        const [info, top, mine] = await Promise.all([
          this.net.call<{ tree: Tree; log: [string, string, number][]; total: number }>('townInfo', []),
          this.net.call<{ account: string; nickname: string; value: number }[]>('getTop', ['town']),
          this.net.call<{ entry: { value: number } | null; rank: number | null }>('getMyRank', ['town']),
        ]);
        this.tree = info.tree; this.total = info.total; log = info.log;
        week = { top: top.slice(0, 10).map((e) => ({ name: e.nickname, n: e.value, me: e.account === this.me })), rank: mine.rank, mine: mine.entry?.value ?? 0 };
      } catch (e) { console.warn('ledger', e); }
    }
    const now = Date.now(), by = new Map<string, { name: string; n: number }>();
    for (const [who, nm, t] of log) {
      if (now - t > LOG_MS) continue;
      const r = by.get(who) ?? { name: '', n: 0 };
      r.n++; r.name = names(who, nm || r.name); by.set(who, r);
    }
    const recent = [...by.entries()].map(([who, r]) => ({ name: r.name, n: r.n, me: who === this.me })).sort((a, b) => b.n - a.n);
    return { tree: this.tree, total: this.total, recent, week };
  }
}
