// Offline 3 v 3 against bots (also the fallback when the online room cannot be reached).
import { Match } from '../sim/match.ts';
import type { PlayerInput, Team } from '../sim/match.ts';
import { MAPS } from '../sim/arenas.ts';
import { Nav } from '../sim/nav.ts';
import { makeBots, botName } from '../sim/bot.ts';
import type { Bot, Skill } from '../sim/bot.ts';
import type { BallType } from '../sim/rules.ts';
import { emptyTally } from '../game/profile.ts';
import type { Session, ResultInfo } from './session.ts';

export interface VersusOptions { map: string; skill: Skill; name: string; ball: BallType; size?: number }

export class Versus implements Session {
  kind: 'bots' = 'bots';
  match: Match; meId = 'me'; bots: Bot[]; private inputs = new Map<string, PlayerInput>(); private overAt = -1;
  constructor(o: VersusOptions) {
    this.match = new Match({ map: MAPS[o.map]() });
    const n = o.size ?? 3;
    const me = this.match.addPlayer('me', o.name, 0, false, o.ball);
    void me;
    const balls: BallType[] = ['normal', 'normal', 'ice', 'big', 'normal', 'glitter'];
    let k = 0;
    for (let i = 1; i < n * 2; i++) {
      const team = (i < n ? 0 : 1) as Team;
      const p = this.match.addPlayer('bot' + i, botName(k++), team, true, o.skill === 'easy' ? 'normal' : balls[i % balls.length]);
      p.skin = i;
    }
    this.bots = makeBots(this.match, new Nav(this.match.map), o.skill, Math.floor(Math.random() * 1e6));
  }
  step(dt: number, mine: PlayerInput) {
    this.inputs.set(this.meId, mine);
    for (const b of this.bots) this.inputs.set(b.id, b.think(this.match, dt));
    this.match.step(dt, this.inputs);
    if (this.match.phase === 'over' && this.overAt < 0) this.overAt = this.match.t;
  }
  hud() { return {}; }
  done() { return this.overAt >= 0 && this.match.t - this.overAt > 3; }
  result(): ResultInfo {
    const m = this.match, me = m.get(this.meId)!;
    const win = m.winner === me.team;
    const tally = emptyTally();
    tally.win = win; tally.score = me.score; tally.kos = me.stats.kos; tally.captures = me.stats.captures; tally.returns = me.stats.returns;
    tally.walls = me.stats.walls; tally.tackles = me.stats.tackles;
    return { head: m.winner === -1 ? '무승부' : win ? '승리' : '패배', sub: `${m.score[0]} : ${m.score[1]}`, tally, table: true };
  }
  dispose() { /* nothing outside the match */ }
}
