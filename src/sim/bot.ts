// Bot players. Each bot has a personality (rusher, guard, sniper) and a difficulty, and produces the same
// PlayerInput a person would, so bots and people follow exactly the same rules.
import { R, BALLS, flightTime, launch } from './rules.ts';
import { sees, segment, sphereHit, groundHit, pileAt, floorAt, groundAt, onIce, STEP } from './map.ts';
import type { MapDef, Obstacle } from './map.ts';
import { Nav } from './nav.ts';
import type { WP, Search } from './nav.ts';
import type { Match, Player, PlayerInput, Team, Wall } from './match.ts';

export type Role = 'rush' | 'guard' | 'snipe';
export type Skill = 'easy' | 'normal' | 'hard';
interface SkillDef { aimErr: number; react: number; wallUse: number; chargeMul: number; dodge: number; sight: number }
export const SKILLS: Record<Skill, SkillDef> = {
  easy: { aimErr: 0.16, react: 0.75, wallUse: 0.15, chargeMul: 0.6, dodge: 0.3, sight: 20 },
  normal: { aimErr: 0.075, react: 0.42, wallUse: 0.45, chargeMul: 0.9, dodge: 0.65, sight: 26 },
  hard: { aimErr: 0.035, react: 0.22, wallUse: 0.8, chargeMul: 1, dodge: 1, sight: 32 },
};
/** how far from the hand a throw is checked against the map before it is let go (metres) */
const NEAR = 3;
/** attackers gather no nearer the enemy sack than this, out of easy reach of whoever guards it (metres) */
const RALLY_MIN = 20;
/** seconds left when the team not ahead in a sack match sends its guard in as well */
const ALL_IN = 90;
export const ROLE_NAME: Record<Role, string> = { rush: '돌격형', guard: '수비형', snipe: '저격형' };
const BOT_NAMES = ['루돌', '진저', '토피', '모찌', '코코', '베리', '눈송', '호두', '꼬마솔', '방울', '쿠키', '민트'];
export const botName = (i: number) => BOT_NAMES[i % BOT_NAMES.length];

// a tiny seeded random so a match can be replayed in tests
function rng(seed: number) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; }

type Spot = { x: number; z: number };
/** what a team's bots share: the enemies they have seen lately, who plays which part, and the attack under way */
export class Intel {
  seen = new Map<string, { x: number; y: number; z: number; t: number }>();
  roles = new Map<string, Role>();
  /** sack attack: the waypoint the attackers gather at, when it was picked, and when the last of them went in */
  lane: [number, number] | null = null; laneAt = -99; goAt = -99;
}

export class Bot {
  rand: () => number; sk: SkillDef; intel = new Intel();
  /** the way being walked, where it ends (the goal as far as it can be reached), and the goal it was made for */
  path: WP[] = []; goal: number[] | null = null; want: number[] | null = null; repathAt = 0;
  target: string | null = null; seenAt = 0; holdCharge = 0; strafe = 1; strafeAt = 0;
  /** where the last throw was aimed while the target was in view, and when (a packed ball goes there if it hides) */
  private lastAim: number[] | null = null; private lastAimAt = -9; private heldAt = -1;
  post: number[] | null = null; postAt = 0; wing: number;
  id: string; role: Role; skill: Skill; nav: Nav;
  // one life: set again after every respawn
  private fresh = true; private urgent = false; private rallyAt = -1; private goingIn = false; private empty = false;
  private lane: [number, number] | null = null; private hunting = false;
  // getting unstuck
  private shut = false; private anchor: [number, number] = [0, 0]; private anchorAt = 0; private hops = 0;
  private sideDir: [number, number] = [0, 0]; private sideUntil = 0;
  private area: [number, number] = [0, 0]; private areaAt = 0; private detour: number[] | null = null; private detourUntil = 0;
  /** how often this bot gave a way up as not walkable (tests want to see none) */
  gaveUp = 0;

  constructor(id: string, role: Role, skill: Skill, nav: Nav, seed = 1) {
    this.id = id; this.role = role; this.skill = skill; this.nav = nav;
    this.rand = rng(seed); this.sk = SKILLS[skill];
    this.wing = this.rand() < 0.5 ? -1 : 1;
  }

  think(m: Match, dt: number): PlayerInput {
    const me = m.get(this.id);
    const inp: PlayerInput = { mx: 0, mz: 0, yaw: me ? me.yaw : 0, aim: null, fire: false, scoop: false, wall: false, dash: false, jump: false, drop: false };
    if (!me || !me.alive || m.phase !== 'play') { this.target = null; this.fresh = true; return inp; }
    if (this.fresh) {
      this.fresh = false; this.path = []; this.want = null; this.goal = null; this.finding = null; this.lane = null; this.rallyAt = -1; this.goingIn = false; this.detourUntil = 0;
      this.anchor = this.area = [me.x, me.z]; this.anchorAt = this.areaAt = m.t; this.hops = 0;
      this.intel.roles.set(this.id, this.role);
      // the first way of a life is planned a frame or two apart from bot to bot: when play starts, every bot needs
      // one at once and the long searches would all land in the same frame
      this.repathAt = m.t + Math.max(0, m.players.indexOf(me)) / 30;
    }
    if (!this.goal && m.t < this.repathAt) return inp;
    const enemy = (1 - me.team) as Team, home = m.map.home[me.team], foeHome = m.map.home[enemy];
    // direction towards the enemy base, and across it
    const fl = Math.hypot(foeHome.x - home.x, foeHome.z - home.z) || 1;
    const fwd: [number, number] = [(foeHome.x - home.x) / fl, (foeHome.z - home.z) / fl], side: [number, number] = [-fwd[1], fwd[0]];

    const foe = this.pickTarget(m, me);

    // ---- where to go ----
    this.urgent = false;
    let goal: number[]; // x, z and, for a raised spot, its height
    if (this.detour && m.t < this.detourUntil) goal = this.detour;
    else if (m.rule === 'tdm') goal = this.fightGoal(m, me, !!foe, fwd, side);
    else goal = this.sackGoal(m, me, !!foe, fwd, side);
    const urgent = this.urgent;

    // ---- path ----
    // (not in the air: half way up a jump the body is level with a ledge it is not on)
    // (with no way at all, a new try now and then, not every frame)
    // (a search already under way is carried on)
    if (this.finding || m.t >= this.repathAt && (!this.path.length || (me.ground && (!this.want || m.t > this.repathAt)))
      || (me.ground && this.want && Math.hypot(goal[0] - this.want[0], goal[1] - this.want[1]) > 1.5)) this.route(m, me, goal);
    if (!this.goal) return inp; // (the first way of this life is still being looked for)
    const go = steer(m.map, me, this.path), wp = this.path[0], end = this.goal!;
    let mx = go.mx, mz = go.mz;
    inp.jump = go.jump;
    const atGoal = Math.hypot(end[0] - me.x, end[1] - me.z) < 1.0 && Math.abs(end[2] - me.y) < 1.2;

    // ---- combat ----
    const def = BALLS[me.ball];
    let knock = false;
    if (foe) {
      if (this.target !== foe.id) { this.target = foe.id; this.seenAt = m.t; this.holdCharge = this.chargePlan(me, foe); }
      const d = dist(me, foe);
      // aim where the target will be when the ball arrives
      const v = def.speed[0] + (def.speed[1] - def.speed[0]) * Math.min(1, Math.max(0, me.charge) / R.chargeTime);
      let px = foe.x, pz = foe.z;
      for (let k = 0; k < 2; k++) { const tf = flightTime(Math.hypot(px - me.x, pz - me.z), v, def.g); px = foe.x + foe.vx * tf; pz = foe.z + foe.vz * tf; }
      const err = this.sk.aimErr * d;
      const aim = [px + (this.rand() - 0.5) * 2 * err, foe.y + 0.75 + (this.rand() - 0.5) * err, pz + (this.rand() - 0.5) * 2 * err];
      inp.yaw = Math.atan2(aim[0] - me.x, aim[2] - me.z); inp.aim = aim; this.lastAim = aim; this.lastAimAt = m.t;
      const reacted = m.t - this.seenAt > this.sk.react;
      const maxRange = rangeOf(def.speed[1], def.g) * 0.85;
      // a carrier runs: packing a ball slows it down. It only throws (quick ones) at someone in its way home
      const home0 = m.map.home[me.team], hx = home0.x - me.x, hz = home0.z - me.z;
      const inWay = d < 7 || (foe.x - me.x) * hx + (foe.z - me.z) * hz > 0.7 * d * Math.hypot(hx, hz);
      const fight = me.carrying === -1 || inWay;
      if (reacted && d < maxRange && me.snow >= def.cost && (fight || me.charge >= 0)) {
        // keep packing until the planned charge, then let go (a quick throw at close range)
        const need = d < 7 || me.carrying !== -1 ? 0 : this.holdCharge;
        if (me.charge < 0 || me.charge < need) inp.fire = true;
        else { inp.fire = false; this.holdCharge = this.chargePlan(me, foe); }
      }
      // dodge sideways while fighting (not when carrying or chasing a carrier, nor right before a climb: a sidestep
      // there sends the jump past the ledge)
      const climb = wp && wp[2] > me.y + STEP && Math.hypot(wp[0] - me.x, wp[1] - me.z) < 3;
      if (!urgent && !climb && this.rand() < this.sk.dodge) {
        if (m.t > this.strafeAt) { this.strafe = this.rand() < 0.5 ? -1 : 1; this.strafeAt = m.t + 0.6 + this.rand() * 0.9; }
        const sx = -Math.cos(inp.yaw) * this.strafe, sz = Math.sin(inp.yaw) * this.strafe;
        const k = atGoal ? 0.8 : this.role === 'rush' && me.hp >= 2 ? 0.2 : 0.45; mx = mx * (1 - k) + sx * k; mz = mz * (1 - k) + sz * k;
      } else if (urgent && !climb && d > 5 && (mx || mz) && me.y - groundAt(m.map, me.x, me.z) < 0.05 && this.rand() < this.sk.dodge) {
        // in a hurry (carrying, running in for the sack) and under fire: weave from side to side at full speed, so a
        // ball thrown where the body was heading misses
        if (m.t > this.strafeAt) { this.strafe = -this.strafe; this.strafeAt = m.t + 0.3 + this.rand() * 0.4; }
        const l = Math.hypot(mx, mz), sx = -mz / l * this.strafe, sz = mx / l * this.strafe;
        const wx = mx / l + sx * 0.8, wz = mz / l + sz * 0.8, wl = Math.hypot(wx, wz);
        mx = wx / wl * l; mz = wz / wl * l;
      }
      // a snow wall when hurt and under fire
      // (not while the last ball is still on its way out, nor as one leaves the hand: the wall would stand in its path)
      if (me.hp <= 1 && d < 16 && me.snow >= R.wallCost + 1 && this.rand() < this.sk.wallUse * dt * 3 && m.t - me.throwAt > 0.2 && (me.charge < 0 || inp.fire)) { inp.wall = true; inp.yaw = Math.atan2(foe.x - me.x, foe.z - me.z); }
    } else {
      this.target = null;
      if (mx || mz) inp.yaw = Math.atan2(mx, mz);
      // a snow wall shuts the only way: knock it down
      const w = this.shut && me.snow >= def.cost ? this.wallAhead(m, me) : null;
      knock = !!w;
      if (w) { inp.aim = [w.x, w.o.h - 0.5, w.z]; inp.yaw = Math.atan2(w.x - me.x, w.z - me.z); inp.fire = me.charge < 0 && m.t >= me.throwReady; }
      // the target ducked out of view with a ball packed: keep it a moment for them to show again, then throw it
      // where they were (never at nothing)
      else if (me.charge >= 0) {
        if (this.lastAim) { inp.aim = this.lastAim; inp.yaw = Math.atan2(this.lastAim[0] - me.x, this.lastAim[2] - me.z); }
        inp.fire = !!this.lastAim && m.t - this.lastAimAt < 1.0;
      }
      // guards build a wall at their post when they have spare snow
      else if (this.role === 'guard' && atGoal && me.snow >= 9 && m.t - me.throwAt > 0.2 && this.rand() < this.sk.wallUse * dt) { inp.wall = true; inp.yaw = Math.atan2(fwd[0], fwd[1]); }
    }

    // about to throw with a wall of our own in the way (the ball leaves the hand lower and to the right of the eye that
    // saw the target): keep the ball and step out from behind it, one way and then the other (with the target in
    // view not for ever: a throw now beats none). Something of the map right in front of the hand (a fence, a fort,
    // the edge of a roof) is no use throwing into at all: the ball is kept, and with the target in view the bot steps
    // aside and hops to throw over it from the top of the jump
    let aside = false;
    const blocked = !inp.fire && me.charge >= 0 && inp.aim && !knock ? this.arcBlocked(m, me, inp.aim, inp.yaw) : 0;
    if (blocked) {
      if (this.heldAt < 0) { this.heldAt = m.t; this.strafe = this.rand() < 0.5 ? -1 : 1; }
      const held = m.t - this.heldAt;
      if (blocked === 2 || !foe || held < 2.5) inp.fire = true;
      if (foe && held < (blocked === 2 ? 4 : 2.5)) {
        aside = true;
        const k = this.strafe * (held % 2.4 < 1.2 ? 1 : -1), sx = -Math.cos(inp.yaw) * k, sz = Math.sin(inp.yaw) * k;
        mx = mx * 0.3 + sx * 0.7; mz = mz * 0.3 + sz * 0.7;
        if (blocked === 2 && me.ground && held > 0.3 && Math.floor(held / 0.9) !== Math.floor((held - dt) / 0.9)) inp.jump = true;
      }
    } else if (me.charge < 0) this.heldAt = -1;

    // refill: stand on a pile, or scoop where it is quiet; with nothing left to throw, scoop a couple right here
    // even under fire (two enemies facing each other empty-handed would dance for ever)
    const onPile = pileAt(m.map, me.x, me.z);
    if (me.snow < def.cost) this.empty = true; else if (me.snow > def.cost) this.empty = false;
    // (empty-handed also in a hurry: a chaser or a carrier waiting at home with nothing to throw is no use at all;
    // only a carrier still on the way keeps running)
    const refill = urgent ? this.empty && (me.carrying === -1 || atGoal)
      : this.empty || (onPile && me.snow < 8) || (!foe && me.snow < 4) || (atGoal && !foe && me.snow < 7);
    if (me.snow < R.snowMax && me.charge < 0 && !inp.fire && refill) {
      inp.scoop = true;
    }

    // dash: towards the sack along a clear line, or into a carrier of our sack
    if (me.carrying === -1 && m.t >= me.dashReady && me.charge < 0) {
      const thief = m.rule === 'sack' && m.sacks[me.team].carrier ? m.get(m.sacks[me.team].carrier!) : null;
      const tgt = thief && dist(me, thief) < 6 ? thief : null;
      if (tgt && this.nav.clear(me.x, me.z, tgt.x, tgt.z)) { inp.dash = true; const d = dist(me, tgt); mx = (tgt.x - me.x) / d; mz = (tgt.z - me.z) / d; }
      else if (this.role === 'rush' && !foe && wp && Math.hypot(wp[0] - me.x, wp[1] - me.z) > 7 && this.rand() < dt * 0.8) inp.dash = true;
    }
    // carrier passes the sack to a team mate when nearly knocked out and a mate is right there
    if (me.carrying !== -1 && me.hp === 1 && foe && m.teamOf(me.team).some((q) => q !== me && q.alive && dist(q, me) < 2.2)) inp.drop = true;

    if (atGoal && !foe && !urgent && !aside) { mx *= 0.2; mz *= 0.2; }

    // ---- unstick ----
    // no headway although walking: hop and look for the way again, then a step to the side, and so on in turns
    const trying = (mx !== 0 || mz !== 0) && !inp.scoop && !atGoal && m.t >= me.stunUntil;
    if (!trying || Math.hypot(me.x - this.anchor[0], me.z - this.anchor[1]) > 0.7) { this.anchor = [me.x, me.z]; this.anchorAt = m.t; this.hops = 0; }
    if (m.t - this.anchorAt > 0.6 * (this.hops + 1)) {
      this.repathAt = 0;
      if (++this.hops % 2) inp.jump = true;
      else { const s = this.rand() < 0.5 ? -1 : 1, b = this.rand() < 0.4 ? -1 : 0.3; this.sideDir = unit(-mz * s + mx * b, mx * s + mz * b); this.sideUntil = m.t + 0.45; }
    }
    if (m.t < this.sideUntil) { mx = this.sideDir[0]; mz = this.sideDir[1]; }
    // still around the same spot after a long while (not fighting there): this way cannot be walked. Somewhere else
    // first, then again
    if (!trying || foe || Math.hypot(me.x - this.area[0], me.z - this.area[1]) > 3) { this.area = [me.x, me.z]; this.areaAt = m.t; }
    else if (m.t - this.areaAt > 6) {
      const far = m.map.lanes.filter(([x, z]) => Math.hypot(x - me.x, z - me.z) > 8).sort((a, b) => Math.hypot(a[0] - me.x, a[1] - me.z) - Math.hypot(b[0] - me.x, b[1] - me.z));
      const [x, z] = far.length ? far[Math.floor(this.rand() * Math.min(3, far.length))] : [home.x, home.z];
      this.detour = [x, z]; this.detourUntil = m.t + 4; this.areaAt = m.t; this.lane = null; this.post = null; this.gaveUp++;
    }

    inp.mx = mx; inp.mz = mz;
    return inp;
  }

  /**
   * find the way to a goal, around the snow walls; when they shut every way, the way through them. A long search is
   * spread over a few frames (the old way is walked meanwhile): call again each frame until it returns true
   */
  private route(m: Match, me: Player, goal: number[]): boolean {
    const walls = m.walls.map((w) => w.o), gy = goal[2] ?? -1;
    let q = this.finding;
    // (a new search when the goal has moved on, not for every small shift of it)
    if (!q || Math.hypot(goal[0] - q.goal[0], goal[1] - q.goal[1]) > 2.5 || Math.abs((goal[2] ?? -1) - (q.goal[2] ?? -1)) > 0.5) {
      q = this.finding = { goal, stage: 0, it: this.nav.search(me.x, me.z, goal[0], goal[1], me.y, gy, walls), x: me.x, z: me.z, y: me.y };
      this.shut = false;
    }
    for (;;) {
      const path = this.nav.run(q.it, m.t);
      if (!path) return false;
      // (shut by the walls only when there is a way without them)
      if (!path.length && q.stage === 0 && walls.length) { q.stage = 1; q.it = this.nav.search(q.x, q.z, goal[0], goal[1], q.y, gy); continue; }
      if (q.stage === 1) this.shut = path.length > 0;
      // nothing leads to that height (someone seen up on a thing nobody can climb): the ground below it will do
      if (!path.length && q.stage < 2 && gy >= 0) { q.stage = 2; q.it = this.nav.search(q.x, q.z, goal[0], goal[1], q.y, -1); continue; }
      this.finding = null;
      this.want = goal; this.path = path; this.repathAt = m.t + 0.7 + this.rand() * 0.3;
      const end = path[path.length - 1];
      this.goal = end ? [end[0], end[1], end[2]] : [me.x, me.z, me.y];
      return true;
    }
  }
  /** a search under way: for which goal, how far the fallbacks have got, and from where it set out */
  private finding: { goal: number[]; stage: number; it: Search; x: number; z: number; y: number } | null = null;
  /** the snow wall standing across the next stretch of the path (else the nearest one close by) */
  private wallAhead(m: Match, me: Player): Wall | null {
    let px = me.x, pz = me.z;
    for (const wp of this.path.slice(0, 3)) {
      for (const w of m.walls) if (dist(me, w) < 9 && segment([w.o], px, w.o.h - 0.3, pz, wp[0], w.o.h - 0.3, wp[1], 0.45) < 1) return w;
      px = wp[0]; pz = wp[1];
    }
    return m.walls.filter((w) => w.team !== me.team && dist(me, w) < 4).sort((a, b) => dist(me, a) - dist(me, b))[0] ?? null;
  }

  /**
   * would a ball thrown now at `aim` be stopped on its way? 1: by a snow wall of our own team; 2: by the map (or the
   * ground) within the first few metres from the hand. 0: neither. (The arc as thrown, from the hand)
   */
  private arcBlocked(m: Match, me: Player, aim: number[], yaw: number): number {
    const walls = m.walls.filter((w) => w.team === me.team && dist(me, w) < 30).map((w) => w.o);
    const def = BALLS[me.ball], v = def.speed[0] + (def.speed[1] - def.speed[0]) * Math.min(1, Math.max(0, me.charge) / R.chargeTime);
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const o = [me.x + fx * 0.45 - fz * 0.25, me.y + R.hand, me.z + fz * 0.45 + fx * 0.25];
    const vel = launch(o, aim, v, def.g), hs = Math.hypot(vel[0], vel[2]) || 1;
    const T = Math.min(2, Math.hypot(aim[0] - o[0], aim[2] - o[2]) / hs), near = Math.min(T, NEAR / hs);
    const solid = m.map.obstacles;
    // (the hand itself in something: pressed against a wall)
    if (sphereHit(solid, o[0], o[1], o[2], def.r)) return 2;
    let px = o[0], py = o[1], pz = o[2];
    for (let t = 0.05; t <= T + 0.05; t += 0.05) {
      const tt = Math.min(t, T), x = o[0] + vel[0] * tt, y = o[1] + vel[1] * tt - 0.5 * def.g * tt * tt, z = o[2] + vel[2] * tt;
      if (walls.length && segment(walls, px, py, pz, x, y, z, def.r) < 1) return 1;
      if (tt - 0.05 < near && (segment(solid, px, py, pz, x, y, z, def.r) < 1 || groundHit(m.map, px, py, pz, x, y, z) < 1)) return 2;
      if (!walls.length && tt >= near) break;
      px = x; py = y; pz = z;
      if (tt >= T) break;
    }
    return 0;
  }

  /** how many more of us are standing than of them */
  private upBy(m: Match, me: Player): number {
    return m.players.filter((q) => q.team === me.team && q.alive).length - m.players.filter((q) => q.team !== me.team && q.alive).length;
  }

  private chargePlan(me: Player, foe: Player): number {
    const d = dist(me, foe);
    const base = this.role === 'snipe' ? 1 : this.role === 'guard' ? 0.7 : 0.35;
    const want = d > 18 ? 1 : base;
    return Math.min(R.chargeTime, want * R.chargeTime * this.sk.chargeMul * (0.85 + this.rand() * 0.3));
  }

  // ---------------- gift sacks ----------------
  /**
   * the carrier runs home with the others covering the rear; a stolen sack is chased and a dropped one fetched;
   * otherwise rushers and snipers attack together and the guard keeps the base (and joins when the enemy is thin)
   */
  private sackGoal(m: Match, me: Player, inSight: boolean, fwd: [number, number], side: [number, number]): number[] {
    const home = m.map.home[me.team], foeHome = m.map.home[1 - me.team], mine = m.sacks[me.team], theirs = m.sacks[1 - me.team];
    this.urgent = true;
    if (me.carrying !== -1) return [home.x, home.z];
    const thief = mine.carrier ? m.get(mine.carrier) : null;
    if (thief && (this.role !== 'rush' || dist(me, thief) < 22)) {
      // cut the thief off: head for where they will be on their way home
      const l = dist(thief, foeHome) || 1, k = Math.min(l, dist(me, thief) * 0.5, 10);
      return k < 2 ? [thief.x, thief.z, thief.y] : [thief.x + (foeHome.x - thief.x) / l * k, thief.z + (foeHome.z - thief.z) / l * k];
    }
    if (mine.state === 'dropped' && (this.role === 'guard' || dist(me, mine) < 16)) return [mine.x, mine.z, mine.y];
    this.urgent = false;
    if (me.snow < 2 && !inSight) return this.nearestPile(m, me);
    const near = dist(me, theirs) < 9 ? [theirs.x, theirs.z, theirs.y] : null;
    if (theirs.state === 'carried') {
      const c = m.get(theirs.carrier!);
      this.goingIn = false; this.rallyAt = -1;
      if (!c || this.role === 'guard') return this.guardPost(m, me, fwd, side);
      // between the carrier and the base the sack came from, a little to one side
      return this.inside(m, c.x + fwd[0] * 3.5 + side[0] * 2.5 * this.wing, c.z + fwd[1] * 3.5 + side[1] * 2.5 * this.wing);
    }
    // (late in a match the team not ahead goes all in, the guard too: a level score is no use to it)
    const allIn = (m.overtime || m.timeLeft < ALL_IN) && m.score[me.team] <= m.score[1 - me.team];
    if (this.role === 'guard' && this.upBy(m, me) < 2 && !allIn) return near ?? this.guardPost(m, me, fwd, side);
    return near ?? this.attackGoal(m, me, theirs);
  }

  /**
   * the attack on the enemy sack: everyone attacking takes the same route and waits at its waypoint until the
   * others have caught up (not for ever); then they go in together
   */
  private attackGoal(m: Match, me: Player, sack: Spot & { y: number; state: string }): number[] {
    const it = this.intel, own = m.map.home[me.team], toSack = dist(me, sack), in_ = [sack.x, sack.z, sack.y];
    // (the last stretch in is a run for the sack, no stopping to trade throws: whoever stops at the door is knocked out)
    if (this.goingIn || sack.state !== 'home' || toSack < 12) { this.goingIn = true; if (toSack < 14) this.urgent = true; return in_; }
    if (!it.lane || (m.t - it.laneAt > 35 && dist(me, own) < 15)) {
      // waypoints that lie on the way: nearer to the sack than our base is, without a big detour, and not at its door
      const d0 = dist(own, sack);
      const ok = m.map.lanes.filter(([x, z]) => { const a = Math.hypot(x - own.x, z - own.z), b = Math.hypot(x - sack.x, z - sack.z); return b < d0 - 4 && b > RALLY_MIN && a + b < d0 * 1.6; });
      it.lane = ok.length ? ok[Math.floor(this.rand() * ok.length)] : [sack.x, sack.z]; it.laneAt = m.t;
    }
    const [lx, lz] = it.lane, toLane = Math.hypot(me.x - lx, me.z - lz);
    if (toLane > 3.5 && toSack > Math.hypot(lx - sack.x, lz - sack.z) + 1) return [lx, lz];
    if (this.rallyAt < 0) this.rallyAt = m.t;
    // someone attacking who is not here yet (knocked out, or still on the way)
    const late = m.players.some((q) => {
      if (q.team !== me.team || q === me) return false;
      const role = it.roles.get(q.id);
      return role ? role !== 'guard' && (!q.alive || dist(q, me) > 9) : q.alive && dist(q, me) > 9 && dist(q, me) < 25;
    });
    // (waiting long enough for a mate who was knocked out on the way to come back and catch up: one at a time, the
    // attackers only walk into the guard)
    if (!late || m.t - this.rallyAt > 18 || m.t - it.goAt < 6) { this.goingIn = true; it.goAt = m.t; return in_; }
    return toLane > 3.5 ? [me.x, me.z] : [lx, lz];
  }

  // ---------------- team deathmatch ----------------
  /**
   * no sack to run for: rushers hunt (the enemy the team saw last, else a sweep through the lanes on the enemy
   * side), guards move with the team mate furthest forward, snipers hold a perch within range of the fight
   */
  private fightGoal(m: Match, me: Player, inSight: boolean, fwd: [number, number], side: [number, number]): number[] {
    if (me.snow < 2 && !inSight) return this.nearestPile(m, me);
    const known = this.lastSeen(m, me), up = this.upBy(m, me);
    // (once after someone, a bot stays after them from a little further off: the way round a house can lead away first)
    const hunt = (r: number) => (this.hunting = !!known && dist(me, known) < (this.hunting ? r * 1.4 : r));
    if (this.role === 'rush' || (this.role === 'snipe' && up >= 1) || up >= 2) return hunt(30) ? [known!.x, known!.z, known!.y] : this.sweep(m, me);
    if (this.role === 'guard') {
      const home = m.map.home[me.team], ahead = (q: Spot) => (q.x - home.x) * fwd[0] + (q.z - home.z) * fwd[1];
      const lead = m.players.filter((q) => q.team === me.team && q !== me && q.alive).sort((a, b) => ahead(b) - ahead(a))[0];
      if (!lead) return this.guardPost(m, me, fwd, side);
      if (hunt(14)) return [known!.x, known!.z, known!.y];
      // a few metres behind and to one side of the leader (the side is kept for a while)
      if (m.t > this.postAt) { this.wing = this.rand() < 0.5 ? -1 : 1; this.postAt = m.t + 8 + this.rand() * 6; }
      return this.inside(m, lead.x - fwd[0] * 4 + side[0] * 3 * this.wing, lead.z - fwd[1] * 4 + side[1] * 3 * this.wing);
    }
    return this.perchPost(m, me, known, fwd, side);
  }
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
  private perchPost(m: Match, me: Player, known: Spot | null, fwd: [number, number], side: [number, number]): number[] {
    if (!this.post || m.t > this.postAt) {
      const own = m.map.home[me.team], foe = m.map.home[1 - me.team];
      const at = known ?? { x: (own.x + foe.x) / 2, z: (own.z + foe.z) / 2 };
      const ok = m.map.perches.filter(([x, , z]) => Math.hypot(x - own.x, z - own.z) < Math.hypot(x - foe.x, z - foe.z) + 12)
        .map((p) => ({ p, d: Math.abs(Math.hypot(p[0] - at.x, p[2] - at.z) - 14) + this.rand() * 8 })).sort((a, b) => a.d - b.d);
      if (ok.length) { const [x, y, z] = ok[0].p; this.post = [x, z, y]; }
      else { const a = 14 + this.rand() * 6, b = this.wing * (3 + this.rand() * 9); this.post = this.inside(m, own.x + fwd[0] * a + side[0] * b, own.z + fwd[1] * a + side[1] * b); }
      this.postAt = m.t + 10 + this.rand() * 8;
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
      this.intel.seen.set(q.id, { x: q.x, y: q.ground ? q.y : -1, z: q.z, t: m.t }); // in the air: the ground below
      const s = d - (q.carrying === me.team ? 15 : 0) - (q.id === this.target ? 3 : 0);
      if (s < bs) { bs = s; best = q; }
    }
    return best;
  }
  private nearestPile(m: Match, me: Player): [number, number] {
    const own = m.map.home[me.team], foe = m.map.home[1 - me.team];
    let best = m.map.piles[0], bd = Infinity;
    for (const p of m.map.piles) { const d = dist(p, me) + (dist(p, foe) < dist(p, own) ? 8 : 0); if (d < bd) { bd = d; best = p; } }
    return [best.x, best.z];
  }
  private guardPost(m: Match, me: Player, fwd: [number, number], side: [number, number]): number[] {
    if (!this.post || m.t > this.postAt) {
      const h = m.map.home[me.team], a = 6 + this.rand() * 4, b = (this.rand() - 0.5) * 10;
      this.post = this.inside(m, h.x + fwd[0] * a + side[0] * b, h.z + fwd[1] * a + side[1] * b); this.postAt = m.t + 6 + this.rand() * 6;
    }
    return this.post;
  }
  private inside(m: Match, x: number, z: number): [number, number] {
    return [Math.max(-m.map.hx + 1.5, Math.min(m.map.hx - 1.5, x)), Math.max(-m.map.hz + 1.5, Math.min(m.map.hz - 1.5, z))];
  }
}

const dist = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
const unit = (x: number, z: number): [number, number] => { const l = Math.hypot(x, z) || 1; return [x / l, z / l]; };
/** longest throw on flat ground at speed v */
export const rangeOf = (v: number, g: number) => (v * v) / g * 0.98;

/** fill a match: give every bot slot a personality in turn; the bots of a team share what they know */
export function makeBots(m: Match, nav: Nav, skill: Skill, seed = 7): Bot[] {
  const roles: Role[] = ['rush', 'guard', 'snipe'];
  const count = [0, 0], intel = [new Intel(), new Intel()];
  return m.players.filter((p) => p.bot).map((p, i) => {
    const b = new Bot(p.id, roles[count[p.team]++ % 3], skill, nav, seed + i * 101);
    b.intel = intel[p.team]; b.intel.roles.set(b.id, b.role);
    return b;
  });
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
  // on ice a run-up skids past the ledge it is for: come in slowly
  if (wp[2] > me.y + STEP && d < 2.5 && me.y - groundAt(map, me.x, me.z) < 0.05 && onIce(map, me.x, me.z)) { mx *= 0.5; mz *= 0.5; }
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
