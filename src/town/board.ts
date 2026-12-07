// The wish stars everyone in the town shares. On Verse8 the game server keeps the list and decides who got a star
// first (server.ts: townWishes, claim); everywhere else this client keeps it, so a Santa alone (or with tabs on
// ?local) still races his own bots for the same stars. A claimed star goes out and a new one lights at once.
import type { Net } from './net.ts';

export type WishChange = (i: number | null, by: string, nm: string) => void;

export class Board {
  list: number[] = [];
  shared = false;
  ready = false;
  onChange: WishChange | null = null;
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
        this.net.onWish = (m) => { this.list = m.w.slice(); this.onChange?.(m.i, m.by, m.nm || ''); };
        this.list = w.slice(); this.ready = true; this.onChange?.(null, '', '');
        return;
      } catch (e) { console.warn('shared wishes failed, keeping them here', e); }
    }
    this.shared = false;
    while (this.list.length < 9) { const h = this.pick(this.list, -1); if (h === null) break; this.list.push(h); }
    this.ready = true; this.onChange?.(null, '', '');
  }

  /** a present went down chimney `i`. Resolves true if it was ours (first in). `bot` is one of our bots' ids. */
  async claim(i: number, bot?: string, name?: string): Promise<boolean> {
    if (this.shared) {
      try { return await this.net.call<boolean>('claim', bot ? [i, bot, name ?? ''] : [i]); } catch { return false; }
    }
    if (!this.list.includes(i)) return false;
    this.list = this.list.filter((v) => v !== i);
    const h = this.pick(this.list, i); if (h !== null) this.list.push(h);
    this.onChange?.(i, bot ? `${this.me}~${bot}` : this.me, name ?? '');
    return true;
  }
}
