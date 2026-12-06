// Offline team match against bots, either rule (also the fallback when the online room cannot be reached).
import { Match } from '../sim/match.ts';
import type { PlayerInput, Team } from '../sim/match.ts';
import { MAPS } from '../sim/arenas.ts';
import { Nav } from '../sim/nav.ts';
import { makeBots, botName } from '../sim/bot.ts';
import type { Bot, Skill } from '../sim/bot.ts';
import { TEAM } from '../sim/rules.ts';
import type { BallType, Rule } from '../sim/rules.ts';
import { teamResult } from './session.ts';
import type { Session, ResultInfo } from './session.ts';

export interface VersusOptions { map: string; rule: Rule; skill: Skill; name: string; ball: BallType; /** players a side */ size?: number }

export class Versus implements Session {
  kind: 'bots' = 'bots';
  match: Match; meId = 'me'; bots: Bot[]; private inputs = new Map<string, PlayerInput>(); private overAt = -1;
  constructor(o: VersusOptions) {
    this.match = new Match({ map: MAPS[o.map](), rule: o.rule });
    const n = o.size ?? TEAM;
    this.match.addPlayer('me', o.name, 0, false, o.ball);
    const balls: BallType[] = ['normal', 'normal', 'ice', 'big', 'normal', 'glitter'];
    for (let i = 1; i < n * 2; i++) {
      const team = (i < n ? 0 : 1) as Team;
      const p = this.match.addPlayer('bot' + i, botName(i - 1), team, true, o.skill === 'easy' ? 'normal' : balls[i % balls.length]);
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
  result(): ResultInfo { return teamResult(this.match, this.meId); }
  dispose() { /* nothing outside the match */ }
}
