/**
 * Snowball war game server (Agent8 GameServer SDK 2.x).
 *
 * Weekly leaderboards, one collection per board and week ("wins_2026w50"), one item per player keyed by account:
 *   wins   - match points added up over the week (win in an online match 3, bot match 1..2)
 *   target - best target challenge score of the week
 *   raid   - best Krampus raid wave of the week
 */

type BoardId = 'wins' | 'target' | 'raid';
const BOARDS: BoardId[] = ['wins', 'target', 'raid'];
const LIMITS: Record<BoardId, number> = { wins: 3, target: 20000, raid: 50 }; // most a single game can add / score

interface Entry { account: string; nickname: string; value: number; updatedAt: number }

/** ISO-like week id in UTC, e.g. "2026w50" (weeks start on Monday) */
export function weekId(now: number): string {
  const d = new Date(now);
  const day = (d.getUTCDay() + 6) % 7; // Monday = 0
  const monday = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day);
  const jan1 = Date.UTC(new Date(monday).getUTCFullYear(), 0, 1);
  const week = Math.floor((monday - jan1) / (7 * 86400000)) + 1;
  return `${new Date(monday).getUTCFullYear()}w${week}`;
}
const coll = (board: BoardId, week = weekId(Date.now())) => `${board}_${week}`;

function checkBoard(board: unknown): BoardId {
  if (typeof board !== 'string' || !BOARDS.includes(board as BoardId)) throw new Error('Unknown board.');
  return board as BoardId;
}
function checkName(nickname: unknown): string {
  const name = typeof nickname === 'string' ? nickname.trim() : '';
  if (name.length < 1 || name.length > 12) throw new Error('Nickname must be 1 to 12 characters.');
  return name;
}

export class Server {
  /** add a game's result: wins add up, the other boards keep the best */
  async submitScore(board: BoardId, value: number, nickname: string): Promise<{ updated: boolean; entry: Entry }> {
    const b = checkBoard(board), name = checkName(nickname);
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > LIMITS[b]) throw new Error('Invalid value.');
    const v = Math.round(value);
    const c = coll(b);
    return $lock(`board:${c}:${$sender.account}`, async () => {
      const mine = await this.myEntry(c);
      let next: number, updated = true;
      if (b === 'wins') next = (mine?.value ?? 0) + v;
      else if (mine && mine.value >= v) { next = mine.value; updated = false; }
      else next = v;
      const entry = await $global.addCollectionItem(c, { account: $sender.account, nickname: name, value: next, updatedAt: Date.now() }, { id: $sender.account });
      return { updated, entry: entry as unknown as Entry };
    });
  }

  /** this week's top 20 of a board */
  async getTop(board: BoardId): Promise<Entry[]> {
    const rows = await $global.getCollectionItems(coll(checkBoard(board)), { orderBy: [{ field: 'value', direction: 'desc' }], limit: 20 });
    return rows as unknown as Entry[];
  }

  /** the caller's entry and rank this week (ties share a rank) */
  async getMyRank(board: BoardId): Promise<{ entry: Entry | null; rank: number | null }> {
    const c = coll(checkBoard(board));
    const entry = await this.myEntry(c);
    if (!entry) return { entry: null, rank: null };
    const higher = await $global.countCollectionItems(c, { filters: [{ field: 'value', operator: '>', value: entry.value }] });
    return { entry, rank: higher + 1 };
  }

  async myEntry(c: string): Promise<Entry | null> {
    const [e] = await $global.getCollectionItems(c, { filters: [{ field: 'account', operator: '==', value: $sender.account }] });
    return (e as unknown as Entry) ?? null;
  }
}
