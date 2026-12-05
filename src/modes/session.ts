// What every game mode provides to the main loop.
import type { Match, PlayerInput } from '../sim/match.ts';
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
