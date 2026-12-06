// What every game mode provides to the main loop.
import type { Match, PlayerInput } from '../sim/match.ts';
import { RULES } from '../sim/rules.ts';
import { emptyTally } from '../game/profile.ts';
import type { Tally } from '../game/profile.ts';

export type ModeKind = 'bots' | 'quick' | 'raid' | 'target';
export interface HudOpts { free?: boolean; clockText?: string; sub?: string }
export interface ResultInfo { head: string; sub: string; tally: Tally; table: boolean }
export interface Session {
  kind: ModeKind;
  match: Match;
  meId: string;
  /** advance one fixed step with this client's input */
  step(dt: number, mine: PlayerInput): void;
  /** mode visuals (monsters, targets); called every frame */
  render?(dt: number, t: number): void;
  hud(): HudOpts;
  /** true once the game is over and the results can be shown */
  done(): boolean;
  result(): ResultInfo;
  dispose(): void;
  /** network status line, if any */
  status?(): string;
}

/** the result of a team match (either rule) for one player */
export function teamResult(m: Match, meId: string): ResultInfo {
  const me = m.get(meId)!, win = m.winner === me.team, tally = emptyTally();
  tally.win = win; tally.score = me.score; tally.kos = me.stats.kos; tally.captures = me.stats.captures; tally.returns = me.stats.returns;
  tally.walls = me.stats.walls; tally.tackles = me.stats.tackles;
  return { head: m.winner === -1 ? '무승부' : win ? '승리' : '패배', sub: `${RULES[m.rule].name} · ${m.score[0]} : ${m.score[1]}`, tally, table: true };
}
