// Bot players. Each bot has a personality (rusher, guard, sniper) and a difficulty, and produces the same
// PlayerInput a person would, so bots and people follow exactly the same rules.
import { R, BALLS, flightTime } from './rules.ts';
import { sees, pileAt, floorAt, groundAt } from './map.ts';
import type { MapDef, Obstacle } from './map.ts';
import { Nav } from './nav.ts';
import type { WP } from './nav.ts';
import { STEP } from './map.ts';
import type { Match, Player, PlayerInput, Team } from './match.ts';

export type Role = 'rush' | 'guard' | 'snipe';
export type Skill = 'easy' | 'normal' | 'hard';
interface SkillDef { aimErr: number; react: number; wallUse: number; chargeMul: number; dodge: number; sight: number }
export const SKILLS: Record<Skill, SkillDef> = {
  easy: { aimErr: 0.16, react: 0.75, wallUse: 0.15, chargeMul: 0.6, dodge: 0.3, sight: 20 },
  normal: { aimErr: 0.075, react: 0.42, wallUse: 0.45, chargeMul: 0.9, dodge: 0.65, sight: 26 },
  hard: { aimErr: 0.035, react: 0.22, wallUse: 0.8, chargeMul: 1, dodge: 1, sight: 32 },
};
export const ROLE_NAME: Record<Role, string> = { rush: '돌격형', guard: '수비형', snipe: '저격형' };
const BOT_NAMES = ['루돌', '진저', '토피', '모찌', '코코', '베리', '눈송', '호두', '꼬마솔', '방울', '쿠키', '민트'];
export const botName = (i: number) => BOT_NAMES[i % BOT_NAMES.length];

// a tiny seeded random so a match can be replayed in tests
function rng(seed: number) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; }

/** what a team's bots have seen lately: they call out enemies to each other */
export class Intel { seen = new Map<string, { x: number; y: number; z: number; t: number }>(); }

export class Bot {
  rand: () => number; sk: SkillDef; intel = new Intel();
  path: WP[] = []; goal: number[] | null = null; repathAt = 0;
  target: string | null = null; seenAt = 0; holdCharge = 0; strafe = 1; strafeAt = 0;
  post: number[] | null = null; postAt = 0; stuckT = 0; lastPos: [number, number] = [0, 0];
  id: string; role: Role; skill: Skill; nav: Nav;
  constructor(id: string, role: Role, skill: Skill, nav: Nav, seed = 1) {
    this.id = id; this.role = role; this.skill = skill; this.nav = nav;
    this.rand = rng(seed); this.sk = SKILLS[skill];
  }

  think(m: Match, dt: number): PlayerInput {
    const me = m.get(this.id);
    const inp: PlayerInput = { mx: 0, mz: 0, yaw: me ? me.yaw : 0, aim: null, fire: false, scoop: false, wall: false, dash: false, jump: false, drop: false };
    if (!me || !me.alive || m.phase !== 'play') { this.target = null; return inp; }
    const enemy = (1 - me.team) as Team, home = m.map.home[me.team], foeHome = m.map.home[enemy];
    const mySack = m.sacks[me.team], foeSack = m.sacks[enemy];
    // direction towards the enemy base, and across it
    const fl = Math.hypot(foeHome.x - home.x, foeHome.z - home.z) || 1;
    const fwd: [number, number] = [(foeHome.x - home.x) / fl, (foeHome.z - home.z) / fl], side: [number, number] = [-fwd[1], fwd[0]];

    const foe = this.pickTarget(m, me);

    // ---- where to go ----
    let goal: number[]; // x, z and, for a raised spot, its height
    let urgent = false;
    const carrierOfMine = mySack.carrier ? m.get(mySack.carrier) : null;
    if (m.rule === 'tdm') goal = this.fightGoal(m, me, !!foe, fwd, side);
    else if (me.carrying !== -1) { goal = [home.x, home.z]; urgent = true; }
    else if (carrierOfMine && (this.role !== 'rush' || dist(me, carrierOfMine) < 12)) { goal = [carrierOfMine.x, carrierOfMine.z]; urgent = true; }
    else if (mySack.state === 'dropped' && (this.role === 'guard' || Math.hypot(me.x - mySack.x, me.z - mySack.z) < 14)) { goal = [mySack.x, mySack.z]; urgent = true; }
    else if (me.snow < 2 && !foe) goal = this.nearestPile(m, me);
    else if (foeSack.state === 'carried' && foeSack.carrier) {
      const c = m.get(foeSack.carrier)!; // escort the team mate with the sack, a few metres ahead of them
      const k = this.role === 'snipe' ? 4 : -2;
      goal = this.role === 'guard' ? this.guardPost(m, me, fwd, side) : [c.x - fwd[0] * 3 + side[0] * k, c.z - fwd[1] * 3 + side[1] * k];
    } else if (this.role === 'rush' || this.pushing(m, me) || (this.role === 'snipe' && foeSack.state === 'dropped')) goal = this.attackGoal(m, me, foeSack);
    else if (this.role === 'guard') goal = this.guardPost(m, me, fwd, side);
    else goal = this.snipePost(m, me, fwd, side);
    // rushers also grab the sack whenever it lies close
    if (m.rule === 'sack' && me.carrying === -1 && foeSack.state !== 'carried' && Math.hypot(me.x - foeSack.x, me.z - foeSack.z) < 9) goal = [foeSack.x, foeSack.z];

    // ---- path ----
    // (not in the air: half way up a jump the body is level with a ledge it is not on)
    if (!this.path.length || (me.ground && (!this.goal || Math.hypot(goal[0] - this.goal[0], goal[1] - this.goal[1]) > 1.5 || m.t > this.repathAt))) {
      this.goal = goal; this.path = this.nav.path(me.x, me.z, goal[0], goal[1], me.y, goal[2] ?? -1); this.repathAt = m.t + 0.7 + this.rand() * 0.3;
    }
    const go = steer(m.map, me, this.path), wp = this.path[0];
    let mx = go.mx, mz = go.mz;
    inp.jump = go.jump;
    const atGoal = Math.hypot(goal[0] - me.x, goal[1] - me.z) < 1.0;

    // ---- combat ----
    const def = BALLS[me.ball];
    if (foe) {
      if (this.target !== foe.id) { this.target = foe.id; this.seenAt = m.t; this.holdCharge = this.chargePlan(me, foe); }
      const d = dist(me, foe);
      // aim where the target will be when the ball arrives
      const v = def.speed[0] + (def.speed[1] - def.speed[0]) * Math.min(1, Math.max(0, me.charge) / R.chargeTime);
      let px = foe.x, pz = foe.z;
      for (let k = 0; k < 2; k++) { const tf = flightTime(Math.hypot(px - me.x, pz - me.z), v, def.g); px = foe.x + foe.vx * tf; pz = foe.z + foe.vz * tf; }
      const err = this.sk.aimErr * d;
      const aim = [px + (this.rand() - 0.5) * 2 * err, foe.y + 0.75 + (this.rand() - 0.5) * err, pz + (this.rand() - 0.5) * 2 * err];
      inp.yaw = Math.atan2(aim[0] - me.x, aim[2] - me.z); inp.aim = aim;
      const reacted = m.t - this.seenAt > this.sk.react;
      const maxRange = rangeOf(def.speed[1], def.g) * 0.85;
      if (reacted && d < maxRange && me.snow >= def.cost) {
        // keep packing until the planned charge, then let go (a quick throw at close range)
        const need = d < 7 ? 0 : this.holdCharge;
        if (me.charge < 0 || me.charge < need) inp.fire = true;
        else { inp.fire = false; this.holdCharge = this.chargePlan(me, foe); }
      }
      // dodge sideways while fighting (not when carrying or chasing a carrier)
      if (!urgent && this.rand() < this.sk.dodge) {
        if (m.t > this.strafeAt) { this.strafe = this.rand() < 0.5 ? -1 : 1; this.strafeAt = m.t + 0.6 + this.rand() * 0.9; }
        const sx = -Math.cos(inp.yaw) * this.strafe, sz = Math.sin(inp.yaw) * this.strafe;
        const k = atGoal ? 0.8 : this.role === 'rush' && me.hp >= 2 ? 0.2 : 0.45; mx = mx * (1 - k) + sx * k; mz = mz * (1 - k) + sz * k;
      }
      // a snow wall when hurt and under fire
      if (me.hp <= 1 && d < 16 && me.snow >= R.wallCost + 1 && this.rand() < this.sk.wallUse * dt * 3 && me.charge < 0) { inp.wall = true; inp.yaw = Math.atan2(foe.x - me.x, foe.z - me.z); }
    } else {
      this.target = null;
      if (me.charge >= 0) inp.fire = false;
      if (mx || mz) inp.yaw = Math.atan2(mx, mz);
      // guards build a wall at their post when they have spare snow
      if (this.role === 'guard' && atGoal && me.snow >= 9 && this.rand() < this.sk.wallUse * dt) { inp.wall = true; inp.yaw = Math.atan2(fwd[0], fwd[1]); }
    }

    // refill: stand on a pile, or scoop where it is quiet
    const onPile = pileAt(m.map, me.x, me.z);
    if (me.snow < R.snowMax && me.charge < 0 && !urgent && ((onPile && me.snow < 8) || (!foe && me.snow < 4) || (atGoal && !foe && me.snow < 7))) {
      inp.scoop = true;
    }

    // dash: towards the sack along a clear line, or into a carrier of our sack
    if (me.carrying === -1 && m.t >= me.dashReady && me.charge < 0) {
      const tgt = carrierOfMine && dist(me, carrierOfMine) < 6 ? carrierOfMine : null;
      if (tgt && this.nav.clear(me.x, me.z, tgt.x, tgt.z)) { inp.dash = true; const d = dist(me, tgt); mx = (tgt.x - me.x) / d; mz = (tgt.z - me.z) / d; }
      else if (this.role === 'rush' && !foe && wp && Math.hypot(wp[0] - me.x, wp[1] - me.z) > 7 && this.rand() < dt * 0.8) inp.dash = true;
    }
    // carrier passes the sack to a team mate when nearly knocked out and a mate is right there
    if (me.carrying !== -1 && me.hp === 1 && foe && m.teamOf(me.team).some((q) => q !== me && q.alive && dist(q, me) < 2.2)) inp.drop = true;

    // unstick: if we have not moved for a while, hop and re-path
    if (Math.hypot(me.x - this.lastPos[0], me.z - this.lastPos[1]) < 0.02 && (mx || mz) && !inp.scoop) {
      this.stuckT += dt; if (this.stuckT > 0.6) { inp.jump = true; this.repathAt = 0; this.stuckT = 0; }
    } else this.stuckT = 0;
    this.lastPos = [me.x, me.z];

    if (atGoal && !foe && !urgent) { mx *= 0.2; mz *= 0.2; }
    inp.mx = mx; inp.mz = mz;
    return inp;
  }

  /** more of us standing than of them: the sniper (one up) and the guard (two up) join the attack */
  private pushing(m: Match, me: Player): boolean {
    const up = m.players.filter((q) => q.team === me.team && q.alive).length - m.players.filter((q) => q.team !== me.team && q.alive).length;
    return (this.role === 'snipe' && up >= 1) || (this.role === 'guard' && up >= 2);
  }
  /** run for the enemy sack through one of the map's routes (a waypoint on the way), picked at random per run */
  lane: [number, number] | null = null;
  private attackGoal(m: Match, me: Player, sack: { x: number; z: number; state: string }): [number, number] {
    const toSack = Math.hypot(me.x - sack.x, me.z - sack.z);
    if (sack.state !== 'home' || toSack < 14) { this.lane = null; return [sack.x, sack.z]; }
    if (!this.lane) {
      // waypoints that lie on the way: closer to the sack than we are, without a big detour
      const ok = m.map.lanes.filter(([x, z]) => { const a = Math.hypot(x - me.x, z - me.z), b = Math.hypot(x - sack.x, z - sack.z); return b < toSack - 4 && a + b < toSack * 1.6; });
      this.lane = ok.length ? ok[Math.floor(this.rand() * ok.length)] : [sack.x, sack.z];
    }
    const [lx, lz] = this.lane;
    // reached it, or already closer to the sack than the waypoint is: head in
    if (Math.hypot(me.x - lx, me.z - lz) < 3 || toSack < Math.hypot(lx - sack.x, lz - sack.z) + 1) { this.lane = [sack.x, sack.z]; return [sack.x, sack.z]; }
    return [lx, lz];
  }

  private chargePlan(me: Player, foe: Player): number {
    const d = dist(me, foe);
    const base = this.role === 'snipe' ? 1 : this.role === 'guard' ? 0.7 : 0.35;
    const want = d > 18 ? 1 : base;
    return Math.min(R.chargeTime, want * R.chargeTime * this.sk.chargeMul * (0.85 + this.rand() * 0.3));
  }

  // ---------------- team deathmatch ----------------
  /**
   * no sack to run for: rushers hunt (the enemy the team saw last, else a sweep through the lanes on the enemy
   * side), guards move with the team mate furthest forward, snipers hold a perch within range of the fight
   */
  private fightGoal(m: Match, me: Player, inSight: boolean, fwd: [number, number], side: [number, number]): number[] {
    if (me.snow < 2 && !inSight) return this.nearestPile(m, me);
    const known = this.lastSeen(m, me);
    if (this.role === 'rush' || this.pushing(m, me)) return known && dist(me, known) < 30 ? [known.x, known.z, known.y] : this.sweep(m, me);
    if (this.role === 'guard') {
      const home = m.map.home[me.team], ahead = (q: { x: number; z: number }) => (q.x - home.x) * fwd[0] + (q.z - home.z) * fwd[1];
      const lead = m.players.filter((q) => q.team === me.team && q !== me && q.alive).sort((a, b) => ahead(b) - ahead(a))[0];
      if (!lead) return this.guardPost(m, me, fwd, side);
      if (known && dist(me, known) < 14) return [known.x, known.z, known.y];
      // a few metres behind and to one side of the leader (the side is kept for a while)
      if (m.t > this.postAt) { this.wing = this.rand() < 0.5 ? -1 : 1; this.postAt = m.t + 8 + this.rand() * 6; }
      return this.inside(m, lead.x - fwd[0] * 4 + side[0] * 3 * this.wing, lead.z - fwd[1] * 4 + side[1] * 3 * this.wing);
    }
    return this.perchPost(m, me, known, fwd, side);
  }
  wing = 1;
  /** the freshest enemy position the team knows (seen in the last few seconds and still standing) */
  private lastSeen(m: Match, me: Player): { x: number; y: number; z: number } | null {
    let best: { x: number; y: number; z: number } | null = null, bd = Infinity;
    for (const [id, s] of this.intel.seen) {
      const q = m.get(id);
      if (!q || !q.alive || m.t - s.t > 6) { this.intel.seen.delete(id); continue; }
      const d = dist(me, s) + (m.t - s.t) * 3; if (d < bd) { bd = d; best = s; }
    }
    return best;
  }
  /** walk the lanes on the enemy side one after another until someone turns up */
  private sweep(m: Match, me: Player): number[] {
    const own = m.map.home[me.team], foe = m.map.home[1 - me.team];
    if (!this.lane || Math.hypot(me.x - this.lane[0], me.z - this.lane[1]) < 3) {
      const far = m.map.lanes.filter(([x, z]) => Math.hypot(x - foe.x, z - foe.z) < Math.hypot(x - own.x, z - own.z) + 10 && Math.hypot(x - me.x, z - me.z) > 6);
      this.lane = far.length ? far[Math.floor(this.rand() * far.length)] : [foe.x, foe.z];
    }
    return this.lane;
  }
  /** a perch on our side of the fight: near enough to throw from, picked again after a while */
  private perchPost(m: Match, me: Player, known: { x: number; z: number } | null, fwd: [number, number], side: [number, number]): number[] {
    if (!this.post || m.t > this.postAt) {
      const own = m.map.home[me.team], foe = m.map.home[1 - me.team];
      const at = known ?? { x: (own.x + foe.x) / 2, z: (own.z + foe.z) / 2 };
      const ok = m.map.perches.filter(([x, , z]) => Math.hypot(x - own.x, z - own.z) < Math.hypot(x - foe.x, z - foe.z) + 12)
        .map((p) => ({ p, d: Math.abs(Math.hypot(p[0] - at.x, p[2] - at.z) - 14) + this.rand() * 8 })).sort((a, b) => a.d - b.d);
      if (!ok.length) return this.snipePost(m, me, fwd, side);
      const [x, y, z] = ok[0].p;
      this.post = [x, z, y]; this.postAt = m.t + 10 + this.rand() * 8;
    }
    return this.post;
  }

  /** the closest enemy in sight; carriers of our sack first. Everyone in sight is called out to the team */
  pickTarget(m: Match, me: Player): Player | null {
    const obs = m.obstacles();
    let best: Player | null = null, bs = Infinity;
    for (const q of m.players) {
      if (q.team === me.team || !q.alive || m.t < q.shieldUntil) continue;
      const d = dist(me, q); if (d > this.sk.sight) continue;
      if (!sees(m.map, obs, me.x, me.y + R.eye, me.z, q.x, q.y + 0.9, q.z)) continue;
      this.intel.seen.set(q.id, { x: q.x, y: q.y, z: q.z, t: m.t });
      const s = d - (q.carrying === me.team ? 15 : 0) - (q.id === this.target ? 3 : 0);
      if (s < bs) { bs = s; best = q; }
    }
    return best;
  }
  private nearestPile(m: Match, me: Player): [number, number] {
    let best = m.map.piles[0], bd = Infinity;
    for (const p of m.map.piles) { const d = Math.hypot(p.x - me.x, p.z - me.z) + (Math.hypot(p.x - m.map.home[1 - me.team].x, p.z - m.map.home[1 - me.team].z) < Math.hypot(p.x - m.map.home[me.team].x, p.z - m.map.home[me.team].z) ? 8 : 0); if (d < bd) { bd = d; best = p; } }
    return [best.x, best.z];
  }
  private guardPost(m: Match, me: Player, fwd: [number, number], side: [number, number]): number[] {
    if (!this.post || m.t > this.postAt) {
      const h = m.map.home[me.team], a = 6 + this.rand() * 4, b = (this.rand() - 0.5) * 10;
      this.post = this.inside(m, h.x + fwd[0] * a + side[0] * b, h.z + fwd[1] * a + side[1] * b); this.postAt = m.t + 6 + this.rand() * 6;
    }
    return this.post;
  }
  private snipePost(m: Match, me: Player, fwd: [number, number], side: [number, number]): number[] {
    if (!this.post || m.t > this.postAt) {
      const own = m.map.home[me.team], foe = m.map.home[1 - me.team];
      const mine = m.map.perches.filter(([x, , z]) => Math.hypot(x - own.x, z - own.z) < Math.hypot(x - foe.x, z - foe.z) + 6);
      if (mine.length && this.rand() < 0.65) {
        const [x, y, z] = mine[Math.floor(this.rand() * mine.length)];
        this.post = [x, z, y]; this.postAt = m.t + 10 + this.rand() * 8;
        return this.post;
      }
      const h = own, a = 14 + this.rand() * 6, b = (this.rand() < 0.5 ? -1 : 1) * (3 + this.rand() * 9);
      this.post = this.inside(m, h.x + fwd[0] * a + side[0] * b, h.z + fwd[1] * a + side[1] * b); this.postAt = m.t + 5 + this.rand() * 5;
    }
    return this.post;
  }
  private inside(m: Match, x: number, z: number): [number, number] {
    return [Math.max(-m.map.hx + 1.5, Math.min(m.map.hx - 1.5, x)), Math.max(-m.map.hz + 1.5, Math.min(m.map.hz - 1.5, z))];
  }
}

const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const unit = (x: number, z: number): [number, number] => { const l = Math.hypot(x, z) || 1; return [x / l, z / l]; };
/** longest throw on flat ground at speed v */
export const rangeOf = (v: number, g: number) => (v * v) / g * 0.98;

/** fill a match: give every bot slot a personality in turn */
export function makeBots(m: Match, nav: Nav, skill: Skill, seed = 7): Bot[] {
  const roles: Role[] = ['rush', 'guard', 'snipe'];
  const count = [0, 0], intel = [new Intel(), new Intel()];
  return m.players.filter((p) => p.bot).map((p, i) => { const b = new Bot(p.id, roles[count[p.team]++ % 3], skill, nav, seed + i * 101); b.intel = intel[p.team]; return b; });
}

type Body = { x: number; y: number; z: number; vx: number; vz: number; ground: boolean };
/**
 * a waypoint is done with: close by and standing on the same surface (the same floor, or both on the ground, which
 * may slope). In the air nothing counts: half way up a jump the body is level with ledges it is not on
 */
export function reached(map: MapDef, me: Body, wp: WP): boolean {
  if (!me.ground || Math.hypot(wp[0] - me.x, wp[1] - me.z) >= 0.8) return false;
  return Math.abs(wp[2] - me.y) < STEP || (Math.abs(me.y - groundAt(map, me.x, me.z)) < 0.05 && Math.abs(wp[2] - groundAt(map, wp[0], wp[1])) < 0.05);
}
/** follow a path: the waypoints already reached are dropped; returns the direction to walk in and whether to jump */
export function steer(map: MapDef, me: Body, path: WP[]): { mx: number; mz: number; jump: boolean } {
  while (path.length > 1 && reached(map, me, path[0])) path.shift();
  const wp = path[0];
  if (!wp) return { mx: 0, mz: 0, jump: false };
  const dx = wp[0] - me.x, dz = wp[1] - me.z, d = Math.hypot(dx, dz);
  let mx = 0, mz = 0;
  if (d > 0.4) { mx = dx / d; mz = dz / d; }
  // right at a waypoint that is on another level (below the edge of a crate or a roof): keep going, off the edge
  else if (path.length > 1) [mx, mz] = d > 0.08 ? [dx / d, dz / d] : unit(path[1][0] - me.x, path[1][1] - me.z);
  // jump only once the body is heading for the ledge: carried sideways by a run-up it would sail past a small crate
  const sp = Math.hypot(me.vx, me.vz), onCourse = sp < 1.5 || me.vx * dx + me.vz * dz > 0.75 * sp * d;
  return { mx, mz, jump: d > 0.01 && onCourse && wantJump(map.obstacles, me, dx / d, dz / d, wp[2]) };
}

/**
 * a ledge or crate right ahead that the path climbs onto (higher than a stair step, low enough to jump):
 * stairs are walked, only a real ledge is jumped
 */
export function wantJump(obs: Obstacle[], me: Body, ux: number, uz: number, wpY: number): boolean {
  if (!me.ground || wpY <= me.y + STEP) return false;
  const ahead = floorAt(obs, me.x + ux * 0.55, me.z + uz * 0.55, me.y + 1.0 - STEP, 0.1);
  return ahead > me.y + STEP;
}
