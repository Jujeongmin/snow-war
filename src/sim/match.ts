// One match of the snowball war: players, snowballs, snow walls, and the two rule sets: the gift sacks (capture the
// other team's sack) and team deathmatch (every knock-out is a point).
// Pure logic (no rendering), stepped at a fixed rate. Offline every rule runs here; online the same code runs on
// each client for its own player and the server owns health, sacks and score (see net/).
import { R, RULES, BALLS, PTS, launch } from './rules.ts';
import type { BallType, Rule } from './rules.ts';
import { pushOut, ceilingAt, sphereHit, onIce, pileAt, box, groundAt, standAt, segment, STEP } from './map.ts';
import type { MapDef, Obstacle, Box } from './map.ts';

export type Team = 0 | 1;
export interface PlayerInput {
  mx: number; mz: number;          // wanted move direction in world space (length <= 1)
  yaw: number;                     // aim yaw: forward = (sin yaw, 0, cos yaw)
  aim: number[] | null;            // world point under the crosshair
  fire: boolean; scoop: boolean;   // held
  wall: boolean; dash: boolean; jump: boolean; drop: boolean; // pressed this step
}
export const idleInput = (): PlayerInput => ({ mx: 0, mz: 0, yaw: 0, aim: null, fire: false, scoop: false, wall: false, dash: false, jump: false, drop: false });

export interface Stats { hits: number; kos: number; downs: number; captures: number; returns: number; pickups: number; throws: number; walls: number; tackles: number; charged: number }
export interface Player {
  id: string; name: string; team: Team; bot: boolean; remote: boolean;
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  yaw: number; face: number;        // aim yaw, body yaw
  hp: number; snow: number; ball: BallType;
  alive: boolean; respawnAt: number; shieldUntil: number;
  dashUntil: number; dashReady: number; dashDir: [number, number]; stunUntil: number;
  charge: number;                   // seconds held, -1 when not charging
  throwReady: number; throwAt: number; scoopT: number; scooping: boolean;
  lastHurt: number; regenT: number; ground: boolean;
  carrying: Team | -1; dropLockUntil: number; wallReady: number;
  score: number; stats: Stats; skin: number; looks?: number[];
}
export interface Ball { id: number; owner: string; team: Team; type: BallType; x: number; y: number; z: number; vx: number; vy: number; vz: number; dmg: number; r: number; born: number; full: boolean }
export interface Wall { id: number; team: Team; owner: string; x: number; y: number; z: number; yaw: number; hp: number; until: number; born: number; o: Box }
export interface Sack { team: Team; state: 'home' | 'carried' | 'dropped'; x: number; y: number; z: number; carrier: string | null; droppedAt: number }
export type Phase = 'countdown' | 'play' | 'over';

export type GameEvent =
  | { e: 'throw'; id: string; ball: Ball }
  | { e: 'hit'; id: string; by: string; dmg: number; x: number; y: number; z: number; full: boolean }
  | { e: 'ko'; id: string; by: string }
  | { e: 'splat'; x: number; y: number; z: number; r: number; type: BallType }
  | { e: 'wall'; id: string; wall: Wall } | { e: 'wallHit'; wall: Wall } | { e: 'wallBreak'; wall: Wall }
  | { e: 'pickup'; id: string; team: Team } | { e: 'drop'; id: string; team: Team } | { e: 'return'; id: string | null; team: Team }
  | { e: 'capture'; id: string; team: Team } | { e: 'dash'; id: string } | { e: 'tackle'; id: string; by: string }
  | { e: 'respawn'; id: string } | { e: 'jump'; id: string } | { e: 'land'; id: string; v: number } | { e: 'scoop'; id: string }
  | { e: 'phase'; phase: Phase } | { e: 'overtime' } | { e: 'empty'; id: string } | { e: 'wallNo'; id: string };

export interface MatchOptions {
  map: MapDef;
  /** 'sack' (default): capture the gift sacks; 'tdm': no sacks, every knock-out is a point */
  rule?: Rule;
  matchTime?: number; toWin?: number;
  /** online: hits are reported instead of applied (the server decides) */
  onHit?: (ball: Ball, victim: Player) => boolean;
  /** other things a ball can hit (raid monsters, targets): return true when the ball is used up */
  hitExtra?: (ball: Ball) => boolean;
  /** splash damage on other things */
  splashExtra?: (ball: Ball, radius: number) => void;
  /** no gift sacks and no clock (raid and target modes run their own rules) */
  free?: boolean;
  /** online host: also rules on remote players (respawn, regen, sacks) */
  host?: boolean;
  /** online guest: the host rules on everything; phase, clock, health and sacks arrive in snapshots */
  mirror?: boolean;
  /** online guest: a dash that would tackle someone is reported instead */
  onTackle?: (victim: Player, by: Player) => void;
}

const newStats = (): Stats => ({ hits: 0, kos: 0, downs: 0, captures: 0, returns: 0, pickups: 0, throws: 0, walls: 0, tackles: 0, charged: 0 });

export class Match {
  map: MapDef; rule: Rule; t = 0; phase: Phase = 'countdown'; phaseT = R.countdown;
  /** length of the match, and what is left of it */
  matchTime: number; timeLeft: number; overtime = false; toWin: number; score: [number, number] = [0, 0]; winner: Team | -1 | null = null;
  /** seconds a knocked-out player stays out */
  respawn: number;
  players: Player[] = []; balls: Ball[] = []; walls: Wall[] = []; sacks: [Sack, Sack];
  events: GameEvent[] = [];
  opts: MatchOptions;
  nextId = 1; private solid: Obstacle[];

  constructor(opts: MatchOptions) {
    this.opts = opts; this.map = opts.map;
    this.setRule(opts.rule ?? 'sack'); this.timeLeft = this.matchTime;
    this.sacks = [0, 1].map((t) => ({ team: t as Team, state: 'home', ...this.homeSpot(t as Team), carrier: null, droppedAt: 0 })) as [Sack, Sack];
    this.solid = this.map.obstacles;
  }

  /** the rule set and the numbers that go with it (an online guest takes the host's word for it) */
  setRule(rule: Rule) {
    const d = RULES[rule], o = this.opts;
    this.rule = rule; this.matchTime = o.matchTime ?? d.time; this.toWin = o.toWin ?? d.toWin; this.respawn = o.free ? R.respawn : d.respawn;
  }
  /** where a team's sack rests at home */
  private homeSpot(t: Team) { const h = this.map.home[t]; return { x: h.x, y: groundAt(this.map, h.x, h.z), z: h.z }; }
  /** static obstacles plus the snow walls standing right now */
  obstacles(): Obstacle[] { return this.walls.length ? this.solid.concat(this.walls.map((w) => w.o)) : this.solid; }

  addPlayer(id: string, name: string, team: Team, bot = false, ball: BallType = 'normal'): Player {
    const p: Player = {
      id, name, team, bot, remote: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, face: 0,
      hp: R.hp, snow: R.snowStart, ball, alive: true, respawnAt: 0, shieldUntil: 0,
      dashUntil: 0, dashReady: 0, dashDir: [0, 1], stunUntil: 0, charge: -1, throwReady: 0, throwAt: -9, scoopT: 0, scooping: false,
      lastHurt: -99, regenT: 0, ground: true, carrying: -1, dropLockUntil: 0, wallReady: 0, score: 0, stats: newStats(), skin: 0,
    };
    this.players.push(p); this.spawn(p, false);
    return p;
  }
  removePlayer(id: string) {
    const p = this.get(id); if (!p) return;
    if (p.carrying !== -1) this.dropSack(p, false);
    this.players = this.players.filter((q) => q !== p);
  }
  get(id: string) { return this.players.find((p) => p.id === id); }
  teamOf(t: Team) { return this.players.filter((p) => p.team === t); }

  spawn(p: Player, shield = true) {
    const list = this.map.spawns[p.team], mates = this.teamOf(p.team);
    const [x, z] = list[Math.max(0, mates.indexOf(p)) % list.length];
    p.x = x; p.z = z; p.y = groundAt(this.map, x, z); p.vx = p.vy = p.vz = 0; p.ground = true;
    p.yaw = p.face = p.team === 0 ? Math.PI / 2 : -Math.PI / 2;
    p.hp = R.hp; p.snow = Math.max(p.snow, R.snowStart); p.alive = true; p.charge = -1; p.stunUntil = 0; p.dashUntil = 0;
    p.shieldUntil = shield ? this.t + R.spawnShield : 0;
  }

  // ---------------- stepping ----------------
  step(dt: number, inputs: Map<string, PlayerInput>) {
    this.t += dt;
    if (this.opts.mirror) { this.stepMirror(dt, inputs); return; }
    if (this.phase === 'countdown') {
      this.phaseT -= dt;
      for (const p of this.players) if (!p.remote) this.move(p, idleInput(), dt, true);
      if (this.phaseT <= 0) this.setPhase('play');
      return;
    }
    if (this.phase === 'over') {
      for (const p of this.players) if (!p.remote) this.move(p, idleInput(), dt, true);
      this.stepBalls(dt);
      return;
    }
    if (!this.opts.free) this.timeLeft -= dt;
    for (const p of this.players) {
      if (p.remote) { if (this.opts.host) this.ruleRemote(p, dt); continue; }
      if (!p.alive) { if (this.t >= p.respawnAt) { this.spawn(p); this.events.push({ e: 'respawn', id: p.id }); } continue; }
      this.act(p, inputs.get(p.id) || idleInput(), dt);
    }
    this.stepBalls(dt);
    this.stepWalls();
    if (this.opts.free) return;
    if (this.rule === 'sack') this.stepSacks();
    if (this.timeLeft <= 0 && this.phase === 'play') {
      if (this.score[0] !== this.score[1]) this.end(this.score[0] > this.score[1] ? 0 : 1);
      else if (!this.overtime) { this.overtime = true; this.timeLeft = R.overtime; this.events.push({ e: 'overtime' }); }
      else this.end(-1);
    }
  }

  /** guest step: only this client's own player acts; everything ruled on arrives from the host */
  private stepMirror(dt: number, inputs: Map<string, PlayerInput>) {
    if (this.phase === 'play') this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.phase === 'countdown') this.phaseT = Math.max(0, this.phaseT - dt);
    for (const p of this.players) {
      if (p.remote || !p.alive) continue;
      if (this.phase === 'play') this.act(p, inputs.get(p.id) || idleInput(), dt);
      else this.move(p, idleInput(), dt, true);
    }
    this.stepBalls(dt);
  }
  /** host: the rules a remote player's own client does not run */
  private ruleRemote(p: Player, dt: number) {
    if (!p.alive) {
      if (this.t >= p.respawnAt) { this.spawn(p); this.events.push({ e: 'respawn', id: p.id }); }
      return;
    }
    if (p.hp < R.hp && this.t - p.lastHurt > R.regenDelay) { p.regenT += dt; if (p.regenT >= R.regenEvery) { p.regenT = 0; p.hp++; } } else p.regenT = 0;
    this.touchSacks(p);
  }

  setPhase(ph: Phase) { this.phase = ph; this.events.push({ e: 'phase', phase: ph }); }
  end(w: Team | -1) { this.winner = w; this.timeLeft = Math.max(0, this.timeLeft); this.setPhase('over'); }

  private act(p: Player, inp: PlayerInput, dt: number) {
    const stunned = this.t < p.stunUntil;
    p.yaw = inp.yaw;
    // regen
    if (p.hp < R.hp && this.t - p.lastHurt > R.regenDelay) { p.regenT += dt; if (p.regenT >= R.regenEvery) { p.regenT = 0; p.hp++; } } else p.regenT = 0;
    if (stunned) { p.charge = -1; p.scooping = false; this.move(p, idleInput(), dt, true); return; }

    // sack drop (pass)
    if (inp.drop && p.carrying !== -1 && !this.opts.mirror) { this.dropSack(p, true); p.dropLockUntil = this.t + R.dropLock; }

    // scoop snow: hold, walking slowly
    p.scooping = inp.scoop && p.snow < R.snowMax && p.ground && this.t >= p.dashUntil && p.charge < 0;
    if (p.scooping) {
      const behindWall = this.walls.some((w) => w.team === p.team && Math.hypot(w.x - p.x, w.z - p.z) < 2.6);
      const every = pileAt(this.map, p.x, p.z) ? R.scoopPile : behindWall ? R.scoopWall : R.scoopEvery;
      p.scoopT += dt; if (p.scoopT >= every) { p.scoopT = 0; p.snow++; this.events.push({ e: 'scoop', id: p.id }); }
    } else p.scoopT = 0;

    // throwing: hold to pack, release to throw
    const def = BALLS[p.ball];
    if (inp.fire && !p.scooping && this.t >= p.throwReady) {
      if (p.charge < 0) { if (p.snow >= def.cost) p.charge = 0; else if (inp.fire) this.noSnow(p); }
      else p.charge = Math.min(R.chargeTime, p.charge + dt);
    } else if (!inp.fire && p.charge >= 0) {
      this.throwBall(p, inp.aim);
    }

    // snow wall
    if (inp.wall && p.snow >= R.wallCost && this.t >= p.wallReady && p.ground) this.buildWall(p);
    else if (inp.wall && p.snow < R.wallCost) this.noSnow(p);

    // dash
    if (inp.dash && this.t >= p.dashReady && p.carrying === -1 && p.ground) {
      const l = Math.hypot(inp.mx, inp.mz);
      p.dashDir = l > 0.2 ? [inp.mx / l, inp.mz / l] : [Math.sin(p.face), Math.cos(p.face)];
      p.dashUntil = this.t + R.dashTime; p.dashReady = this.t + R.dashCool; p.charge = -1;
      this.events.push({ e: 'dash', id: p.id });
    }
    this.move(p, inp, dt, false);
    if (this.t < p.dashUntil) this.tackles(p);
    this.touchSacks(p);
  }
  private lastEmpty = new Map<string, number>();
  private noSnow(p: Player) {
    if (this.t - (this.lastEmpty.get(p.id) || -9) > 1.2) { this.lastEmpty.set(p.id, this.t); this.events.push({ e: 'empty', id: p.id }); }
  }

  /** movement and collision; `idle` = no control (countdown, stunned, after the match) */
  move(p: Player, inp: PlayerInput, dt: number, idle: boolean) {
    // ice is slippery for feet on it, not on a bridge or a boat above it
    const ice = p.y - groundAt(this.map, p.x, p.z) < 0.05 && onIce(this.map, p.x, p.z);
    const dashing = this.t < p.dashUntil;
    let want = R.run;
    if (p.carrying !== -1) want *= R.carryMul;
    if (p.charge >= 0) want *= R.chargeMul;
    if (p.scooping) want = R.scoopSpeed;
    let mx = idle ? 0 : inp.mx, mz = idle ? 0 : inp.mz;
    const l = Math.hypot(mx, mz); if (l > 1) { mx /= l; mz /= l; }
    if (dashing) {
      const s = R.dashSpeed * (ice ? 1.25 : 1);
      p.vx = p.dashDir[0] * s; p.vz = p.dashDir[1] * s;
    } else {
      const tx = mx * want, tz = mz * want;
      const acc = !p.ground ? R.airAccel : ice ? R.iceAccel : R.accel;
      const dx = tx - p.vx, dz = tz - p.vz, d = Math.hypot(dx, dz), k = Math.min(1, (acc * dt) / Math.max(d, 1e-6));
      p.vx += dx * k; p.vz += dz * k;
      if (ice && l < 0.1) { const f = Math.max(0, 1 - R.iceFric * dt); p.vx *= f; p.vz *= f; }
    }
    // body yaw: towards the aim while packing or just after a throw, else along the movement
    const sp = Math.hypot(p.vx, p.vz);
    const aimLock = p.charge >= 0 || this.t - p.throwAt < 0.45;
    const target = aimLock ? p.yaw : sp > 0.6 ? Math.atan2(p.vx, p.vz) : p.face;
    let da = target - p.face; da = Math.atan2(Math.sin(da), Math.cos(da));
    p.face += da * Math.min(1, dt * (aimLock ? 20 : 12));
    // jump and gravity
    if (!idle && inp.jump && p.ground && !dashing) { p.vy = R.jumpV; p.ground = false; this.events.push({ e: 'jump', id: p.id }); }
    p.vy -= R.g * dt;
    const obs = this.obstacles();
    const headWas = p.y + R.height, walking = p.ground && p.vy <= 0;
    p.x += p.vx * dt; p.z += p.vz * dt; p.y += p.vy * dt;
    // bump the head on a floor above
    if (p.vy > 0) { const c = ceilingAt(obs, p.x, p.z, headWas, R.radius); if (p.y + R.height > c) { p.y = c - R.height; p.vy = 0; } }
    // walking steps up; falling onto a top lands on it even if the feet dipped a little below it this frame
    // (again while it touched something: out of one wall in a corner can be into the other)
    const step = p.ground ? STEP : p.vy < 0 ? 0.3 : 0;
    for (let k = 0; k < 3 && pushOut(obs, p, R.radius, R.height, step); k++);
    p.x = Math.max(-this.map.hx + R.radius, Math.min(this.map.hx - R.radius, p.x));
    p.z = Math.max(-this.map.hz + R.radius, Math.min(this.map.hz - R.radius, p.z));
    const floor = standAt(this.map, obs, p.x, p.z, p.y, R.radius);
    // walking down a slope or a stair the feet stay on it; a drop higher than a step is a fall
    if (p.y <= floor || (walking && p.y - floor <= STEP)) {
      if (!p.ground && p.vy < -3) this.events.push({ e: 'land', id: p.id, v: -p.vy });
      p.y = floor; p.vy = 0; p.ground = true;
    } else if (p.y > floor + 0.05) p.ground = false;
    // players do not overlap (soft push); pushed along a slope the feet stay on it
    let pushed = false;
    for (const q of this.players) {
      if (q === p || !q.alive) continue;
      const dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz), m = R.radius * 2;
      if (d < m && d > 1e-6 && Math.abs(p.y - q.y) < 1) { const k = (m - d) / d * 0.5; p.x += dx * k; p.z += dz * k; pushed = true; }
    }
    // a shove never puts a body into a wall: out of the solid things again, then onto the surface there
    if (pushed) {
      for (let k = 0; k < 2 && pushOut(obs, p, R.radius, R.height, p.ground ? STEP : 0); k++);
      p.x = Math.max(-this.map.hx + R.radius, Math.min(this.map.hx - R.radius, p.x));
      p.z = Math.max(-this.map.hz + R.radius, Math.min(this.map.hz - R.radius, p.z));
      this.feet(p, obs);
    }
  }
  /** after a shove from the side: feet on the ground stay on the surface they are on, and nobody ends up in a hill */
  private feet(p: Player, obs: Obstacle[]) {
    const f = standAt(this.map, obs, p.x, p.z, p.y, R.radius);
    if (p.ground && Math.abs(f - p.y) <= STEP) p.y = f;
    else p.y = Math.max(p.y, groundAt(this.map, p.x, p.z));
  }

  /** a tackle the host rules on (a guest's dash) */
  tackle(q: Player, p: Player) {
    if (q.team === p.team || !q.alive || this.t < q.stunUntil || this.t < q.shieldUntil) return;
    q.stunUntil = this.t + R.stunTime; q.charge = -1;
    p.score += PTS.tackle; p.stats.tackles++;
    this.events.push({ e: 'tackle', id: q.id, by: p.id });
  }
  private tackles(p: Player) {
    for (const q of this.players) {
      if (q.team === p.team || !q.alive || this.t < q.stunUntil || this.t < q.shieldUntil) continue;
      if (Math.hypot(q.x - p.x, q.z - p.z) > R.dashHitR || Math.abs(q.y - p.y) > 1) continue;
      if (this.opts.onTackle) { this.opts.onTackle(q, p); q.stunUntil = this.t + R.stunTime; continue; }
      q.stunUntil = this.t + R.stunTime; q.charge = -1;
      q.vx = p.dashDir[0] * 6; q.vz = p.dashDir[1] * 6;
      p.score += PTS.tackle; p.stats.tackles++;
      this.events.push({ e: 'tackle', id: q.id, by: p.id });
    }
  }

  throwBall(p: Player, aim: number[] | null) {
    const def = BALLS[p.ball];
    const c = Math.min(1, Math.max(0, p.charge) / R.chargeTime), full = c >= 0.999;
    p.charge = -1;
    if (p.snow < def.cost) return null;
    p.snow -= def.cost; p.throwReady = this.t + R.throwCool; p.throwAt = this.t;
    const v = def.speed[0] + (def.speed[1] - def.speed[0]) * c;
    // the ball leaves the throwing hand, a little to the right and in front
    const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    const o = [p.x + fx * 0.45 - fz * 0.25, p.y + R.hand, p.z + fz * 0.45 + fx * 0.25];
    const target = aim || [p.x + fx * 15, p.y + R.hand, p.z + fz * 15];
    const vel = launch(o, target, v, def.g);
    const b: Ball = { id: this.nextId++, owner: p.id, team: p.team, type: p.ball, x: o[0], y: o[1], z: o[2], vx: vel[0], vy: vel[1], vz: vel[2], dmg: full ? def.dmg[1] : def.dmg[0], r: def.r, born: this.t, full };
    this.balls.push(b);
    p.stats.throws++; if (full) p.stats.charged++;
    this.events.push({ e: 'throw', id: p.id, ball: b });
    return b;
  }
  /** a ball thrown elsewhere (online): add it so it flies here too */
  addBall(b: Ball) { b.id = this.nextId++; this.balls.push(b); }

  private stepBalls(dt: number) {
    const obs = this.obstacles();
    const keep: Ball[] = [];
    for (const b of this.balls) {
      const def = BALLS[b.type];
      // sub-steps so fast balls do not pass through thin things
      const n = Math.max(1, Math.ceil(Math.hypot(b.vx, b.vy, b.vz) * dt / 0.25));
      let gone = false;
      for (let i = 0; i < n && !gone; i++) {
        const h = dt / n;
        b.vy -= def.g * h; b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h;
        gone = this.collideBall(b, obs);
      }
      if (!gone && this.t - b.born > def.life) { this.splat(b, null); gone = true; }
      if (!gone) keep.push(b);
    }
    this.balls = keep;
  }

  /** returns true when the ball is used up */
  private collideBall(b: Ball, obs: Obstacle[]): boolean {
    if (this.opts.hitExtra && this.opts.hitExtra(b)) { this.splat(b, null, true); return true; }
    // players (the thrower's own team is not hurt, but blocks nothing either)
    for (const p of this.players) {
      if (!p.alive || p.team === b.team) continue;
      const cy = Math.max(p.y + 0.2, Math.min(p.y + R.height - 0.15, b.y));
      if (Math.hypot(b.x - p.x, b.z - p.z) < R.radius + b.r && Math.abs(b.y - cy) < b.r + 0.2) {
        if (BALLS[b.type].splash) { this.splat(b, null); return true; }
        if (this.opts.onHit) { if (this.opts.onHit(b, p)) { this.splat(b, null, true); return true; } continue; }
        this.damage(p, b.dmg, b.owner, b.full, b);
        this.splat(b, null, true);
        return true;
      }
    }
    const g = groundAt(this.map, b.x, b.z);
    if (b.y <= g || Math.abs(b.x) > this.map.hx + 4 || Math.abs(b.z) > this.map.hz + 4) { b.y = Math.max(b.y, g); this.splat(b, null); return true; }
    const o = sphereHit(obs, b.x, b.y, b.z, b.r);
    if (o) {
      const w = this.walls.find((w) => w.o === o);
      if (w) this.hitWall(w, b);
      this.splat(b, o);
      return true;
    }
    return false;
  }

  private splat(b: Ball, _o: Obstacle | null, onPlayer = false) {
    const def = BALLS[b.type];
    if (def.splash && !this.opts.onHit) {
      for (const p of this.players) {
        if (!p.alive || p.team === b.team) continue;
        if (Math.hypot(p.x - b.x, p.y + 0.6 - b.y, p.z - b.z) < def.splash) this.damage(p, b.dmg, b.owner, false, null);
      }
    } else if (def.splash && this.opts.onHit) {
      for (const p of this.players) {
        if (!p.alive || p.team === b.team) continue;
        if (Math.hypot(p.x - b.x, p.y + 0.6 - b.y, p.z - b.z) < def.splash) this.opts.onHit(b, p);
      }
    }
    if (def.splash && this.opts.splashExtra) this.opts.splashExtra(b, def.splash);
    this.events.push({ e: 'splat', x: b.x, y: b.y, z: b.z, r: onPlayer ? 0 : b.r, type: b.type });
  }

  /** apply damage (offline, or on the server's word online) */
  damage(p: Player, dmg: number, by: string, full: boolean, b: Ball | null) {
    if (!p.alive || this.t < p.shieldUntil || this.phase !== 'play') return;
    p.hp -= dmg; p.lastHurt = this.t; p.regenT = 0;
    const src = this.get(by);
    if (src) { src.score += PTS.hit; src.stats.hits++; }
    if (full && b) { const l = Math.hypot(b.vx, b.vz) || 1; p.vx += b.vx / l * R.knock; p.vz += b.vz / l * R.knock; }
    this.events.push({ e: 'hit', id: p.id, by, dmg, x: p.x, y: p.y + 1, z: p.z, full });
    if (p.hp <= 0) this.knockOut(p, by);
  }
  knockOut(p: Player, by: string) {
    p.hp = 0; p.alive = false; p.respawnAt = this.t + this.respawn; p.charge = -1; p.scooping = false;
    p.stats.downs++;
    const src = this.get(by); if (src) { src.score += PTS.ko; src.stats.kos++; }
    if (p.carrying !== -1) this.dropSack(p, false);
    this.events.push({ e: 'ko', id: p.id, by });
    // team deathmatch: a point for the other team; in overtime the first knock-out decides
    if (this.rule === 'tdm' && !this.opts.free && this.phase === 'play') {
      const t = (1 - p.team) as Team;
      if (++this.score[t] >= this.toWin || this.overtime) this.end(t);
    }
  }

  // ---------------- snow walls ----------------
  private buildWall(p: Player) {
    // walls are packed from the snow on the ground: not up on a roof, a floor or a bridge
    const fx = Math.sin(p.face), fz = Math.cos(p.face);
    const x = p.x + fx * R.wallDist, z = p.z + fz * R.wallDist;
    if (p.y - groundAt(this.map, p.x, p.z) > 0.05 || !this.placeWall(p, x, z, p.face)) {
      // (said once in a while, not on every press)
      if (this.t - (this.lastNoWall.get(p.id) ?? -9) > 0.8) { this.lastNoWall.set(p.id, this.t); this.events.push({ e: 'wallNo', id: p.id }); }
      return;
    }
    p.snow -= R.wallCost; p.wallReady = this.t + R.wallCool;
  }
  private lastNoWall = new Map<string, number>();
  /**
   * a wall at a spot (also the host placing a guest's wall), or null when there is no room for it. The whole wall
   * has to stand clear of the map and of the other snow walls; where it does not, it is tried a little closer to
   * the one building it. Someone standing where it goes is nudged out of it, but only to a spot where they fit
   */
  placeWall(p: Player, x: number, z: number, yaw: number): Wall | null {
    const bx = -Math.sin(yaw), bz = -Math.cos(yaw);
    for (const back of WALL_BACK) {
      const wx = x + bx * back, wz = z + bz * back;
      const { o, y, rise } = wallBox(this.map, wx, wz, yaw);
      // not out of the arena, nor across a slope too steep to pack snow on
      if (Math.abs(wx) > this.map.hx - 1 || Math.abs(wz) > this.map.hz - 1 || rise > WALL_SLOPE) continue;
      // not into a house wall, a stair, a fence or a tree, nor into another snow wall (a little air between them)
      if (this.solid.some((q) => cuts(o, y, q, 0.03)) || this.walls.some((w) => cuts(o, y, w.o, -0.08))) continue;
      const moves = this.nudges(o);
      if (!moves) continue;
      p.stats.walls++;
      const mine = this.walls.filter((w) => w.owner === p.id);
      if (mine.length >= R.wallMax) this.breakWall(mine[0]);
      const w: Wall = { id: this.nextId++, team: p.team, owner: p.id, x: wx, y, z: wz, yaw, hp: R.wallHp, until: this.t + R.wallLife, born: this.t, o };
      this.walls.push(w);
      const obs = this.obstacles();
      for (const [q, nx, nz] of moves) { q.x = nx; q.z = nz; this.feet(q, obs); }
      this.events.push({ e: 'wall', id: p.id, wall: w });
      return w;
    }
    return null;
  }
  /**
   * where everyone standing in a new wall `o` is moved to: straight out of it by the nearest face, and only when
   * they fit there (nothing else around them, inside the arena). Null when someone would not fit: no wall then
   */
  private nudges(o: Box): [Player, number, number][] | null {
    const out: [Player, number, number][] = [];
    let obs: Obstacle[] | null = null;
    for (const q of this.players) {
      if (!q.alive) continue;
      const c = { x: q.x, y: q.y, z: q.z };
      if (!pushOut([o], c, R.radius, R.height)) continue;
      obs ??= this.obstacles();
      if (Math.abs(c.x) > this.map.hx - R.radius || Math.abs(c.z) > this.map.hz - R.radius) return null;
      // (fits: nothing else there would push the body anywhere)
      const t = { ...c };
      pushOut(obs, t, R.radius, R.height, q.ground ? STEP : 0);
      if (Math.hypot(t.x - c.x, t.z - c.z) > 0.01) return null;
      out.push([q, c.x, c.z]);
    }
    return out;
  }
  private hitWall(w: Wall, b: Ball) {
    w.hp -= BALLS[b.type].breaksWall ? w.hp : 1;
    if (b.team !== w.team) { const owner = this.get(w.owner); if (owner) owner.score += PTS.wallBlock; }
    if (w.hp <= 0) this.breakWall(w); else this.events.push({ e: 'wallHit', wall: w });
  }
  breakWall(w: Wall) {
    this.walls = this.walls.filter((x) => x !== w); this.events.push({ e: 'wallBreak', wall: w });
    // a sack dropped on top of the wall comes down with it
    for (const s of this.sacks) if (s.state === 'dropped' && s.y > w.y + 0.05 && sphereHit([w.o], s.x, w.o.h - 0.1, s.z, 0.35)) {
      s.y = standAt(this.map, this.obstacles(), s.x, s.z, s.y + 0.1, 0.3);
    }
  }
  private stepWalls() { for (const w of this.walls) if (this.t >= w.until) this.breakWall(w); }

  // ---------------- sacks ----------------
  private touchSacks(p: Player) {
    if (this.opts.onHit || this.opts.free || this.rule !== 'sack') return; // online: the server rules on sacks
    for (const s of this.sacks) {
      if (s.state === 'carried') continue;
      if (Math.hypot(p.x - s.x, p.z - s.z) > R.pickR || Math.abs(p.y - s.y) > 1.4) continue; // (reach: a sack up on a snow wall too)
      // nothing in between: not through a house wall or a floor (low down, or an arm reaching over a fence or the
      // edge of a wall top)
      const obs = this.obstacles();
      if (segment(obs, p.x, p.y + 0.5, p.z, s.x, s.y + 0.35, s.z) < 1 && segment(obs, p.x, p.y + 1.6, p.z, s.x, s.y + 0.35, s.z) < 1) continue;
      if (s.team !== p.team && p.carrying === -1 && this.t >= p.dropLockUntil) {
        s.state = 'carried'; s.carrier = p.id; p.carrying = s.team;
        p.score += PTS.pickup; p.stats.pickups++;
        this.events.push({ e: 'pickup', id: p.id, team: s.team });
      } else if (s.team === p.team && s.state === 'dropped') {
        this.returnSack(s, p);
      }
    }
    // capture
    if (p.carrying !== -1) {
      const home = this.map.home[p.team], own = this.sacks[p.team];
      if (own.state === 'home' && Math.hypot(p.x - home.x, p.z - home.z) < R.captureR) {
        const s = this.sacks[p.carrying];
        p.carrying = -1; s.state = 'home'; s.carrier = null; Object.assign(s, this.homeSpot(s.team));
        this.score[p.team]++; p.score += PTS.capture; p.stats.captures++;
        this.events.push({ e: 'capture', id: p.id, team: p.team });
        if (this.score[p.team] >= this.toWin || this.overtime) this.end(p.team);
      }
    }
  }
  dropSack(p: Player, pass: boolean) {
    const s = this.sacks[p.carrying as Team]; if (!s) return;
    p.carrying = -1; s.state = 'dropped'; s.carrier = null; s.x = p.x; s.z = p.z; s.droppedAt = this.t;
    // a dropped sack lands on whatever floor is under the carrier, clear of anything that rises above that floor
    // (walls, and on a stair the next step up), on the floor it ends up over
    // (wedged where it does not fit, as on a narrow step against a wall: the nearest spot around where it does)
    const obs = this.obstacles(), y0 = p.y + 0.1;
    const fit = (x: number, z: number): { x: number; y: number; z: number } | null => {
      const q = { x, y: standAt(this.map, obs, x, z, y0, 0.3), z };
      for (let k = 0; k < 3; k++) {
        const moved = pushOut(obs, q, 0.4, 0.6);
        q.x = Math.max(-this.map.hx + 0.4, Math.min(this.map.hx - 0.4, q.x)); q.z = Math.max(-this.map.hz + 0.4, Math.min(this.map.hz - 0.4, q.z));
        q.y = standAt(this.map, obs, q.x, q.z, q.y + 0.05, 0.3);
        if (!moved) return q;
      }
      return null;
    };
    // (a spot on the floor the carrier was on first, then one below it)
    const floor = standAt(this.map, obs, p.x, p.z, y0, 0.3);
    let q = fit(p.x, p.z), low: typeof q = null;
    if (q && q.y < floor - STEP) { low = q; q = null; }
    for (let r = 0.3; !q && r <= 2.1; r += 0.3) for (let a = 0; a < 12 && !q; a++) {
      q = fit(p.x + Math.cos(a * Math.PI / 6) * r, p.z + Math.sin(a * Math.PI / 6) * r);
      if (q && q.y < floor - STEP) { low ??= q; q = null; }
    }
    q ??= low ?? { x: p.x, y: floor, z: p.z };
    s.x = q.x; s.z = q.z; s.y = q.y;
    this.events.push({ e: 'drop', id: p.id, team: s.team });
    void pass;
  }
  private returnSack(s: Sack, by: Player | null) {
    s.state = 'home'; s.carrier = null; Object.assign(s, this.homeSpot(s.team));
    if (by) { by.score += PTS.ret; by.stats.returns++; }
    this.events.push({ e: 'return', id: by ? by.id : null, team: s.team });
  }
  private stepSacks() {
    if (this.opts.onHit) return;
    for (const s of this.sacks) {
      if (s.state === 'carried') { const c = this.get(s.carrier); if (c) { s.x = c.x; s.y = c.y; s.z = c.z; } else this.returnSack(s, null); }
      else if (s.state === 'dropped' && this.t - s.droppedAt > R.sackReturn) this.returnSack(s, null);
    }
  }

  /** player with the best personal score (ties: more captures, then hits) */
  mvp(): Player | null {
    return [...this.players].sort((a, b) => b.score - a.score || b.stats.captures - a.stats.captures || b.stats.hits - a.stats.hits)[0] || null;
  }
  drain(): GameEvent[] { const e = this.events; this.events = []; return e; }
}

/** the steepest ground a snow wall is packed on: the ground under it differs by at most this much */
export const WALL_SLOPE = 1.2;
/** how much closer to the one building it a wall is tried when the spot in front is taken */
const WALL_BACK = [0, 0.25, 0.5, 0.75];
/**
 * the solid box of a snow wall at a spot, the height its foot is at, and how much the ground under it rises. The
 * wall runs across `yaw`. It stands on the lowest ground under it and its top is R.wallH above the highest, out of
 * reach of a standing jump from beside it (on a slope it is taller at its low end; from well up a steep slope a
 * running jump still clears it, as it clears anything else that low)
 */
export function wallBox(map: MapDef, x: number, z: number, yaw: number): { o: Box; y: number; rise: number } {
  const o = box(x, z, R.wallW, R.wallD, R.wallH, 'wall', yaw);
  // (u along the wall, v across it, in metres from its middle)
  const at = (u: number, v: number) => groundAt(map, x + o.c * u + o.s * v, z - o.s * u + o.c * v);
  let lo = Infinity, hi = -Infinity;
  for (const u of [-1, -0.5, 0, 0.5, 1]) for (const v of [-1, 0, 1]) { const g = at(u * o.hw, v * o.hd); lo = Math.min(lo, g); hi = Math.max(hi, g); }
  o.h = hi + R.wallH;
  return { o, y: lo, rise: hi - lo };
}

/**
 * does a box `o` standing from height y cut into obstacle q by more than `tol` (a negative tol: or come closer to it
 * than that)? The footprints are tested on the four edge directions of the two (separating axes)
 */
export function cuts(o: Box, y: number, q: Obstacle, tol: number): boolean {
  if (q.y0 >= o.h - tol || q.h <= y + tol) return false;
  if (q.kind === 'cyl') {
    const dx = q.x - o.x, dz = q.z - o.z, lx = dx * o.c - dz * o.s, lz = dx * o.s + dz * o.c;
    const ex = Math.abs(lx) - o.hw, ez = Math.abs(lz) - o.hd;
    if (ex <= 0 && ez <= 0) return true;
    return Math.hypot(Math.max(ex, 0), Math.max(ez, 0)) < q.r - tol;
  }
  const dx = q.x - o.x, dz = q.z - o.z;
  // each box's local x and z axes in world space
  const axes = [[o.c, -o.s], [o.s, o.c], [q.c, -q.s], [q.s, q.c]];
  for (const [nx, nz] of axes) {
    const ro = o.hw * Math.abs(o.c * nx - o.s * nz) + o.hd * Math.abs(o.s * nx + o.c * nz);
    const rq = q.hw * Math.abs(q.c * nx - q.s * nz) + q.hd * Math.abs(q.s * nx + q.c * nz);
    if (Math.abs(dx * nx + dz * nz) >= ro + rq - tol) return false;
  }
  return true;
}
