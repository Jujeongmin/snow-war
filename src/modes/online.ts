// Online quick match (two teams, bots fill the empty seats).
// One client is the host: it runs the full rules and the bots and sends a snapshot about eight times a second.
// Every client moves its own player and sends its movement; throws are sent to everyone so the ball flies on every
// screen, but only the host's copy can hurt anyone. If the host leaves, the server names another player, whose
// client turns its mirror of the match into the real thing and takes over the bots.
import { Match, wallBox } from '../sim/match.ts';
import type { PlayerInput, Player, Team, Wall, GameEvent, Phase, MatchOptions } from '../sim/match.ts';
import { MAPS } from '../sim/arenas.ts';
import { R, BALLS, TEAM } from '../sim/rules.ts';
import type { BallType, Rule } from '../sim/rules.ts';
import { Nav } from '../sim/nav.ts';
import { makeBots, botName } from '../sim/bot.ts';
import type { Bot } from '../sim/bot.ts';
import { teamResult } from './session.ts';
import type { Session, ResultInfo } from './session.ts';

/** what the session needs from the room connection (net/room.ts, or a fake in tests) */
export interface Net {
  account: string;
  roomId: string;
  /** fire and forget */
  send(fn: string, arg: any): void;
  call(fn: string, args: any[]): Promise<any>;
  onMsg(type: string, cb: (m: any) => void): () => void;
  onRoom(cb: (s: any) => void): () => void;
  close(): void;
}
export interface Seat { team: Team; name: string; ball: string; looks: number[] }
export interface OnlineOptions {
  name: string; ball: BallType; looks: number[]; team: Team; host: boolean;
  /** the room's rule (default: what the room id says) and players a side */
  rule?: Rule; size?: number;
  now?: () => number;
}

const LOBBY = 12, SNAP = 0.125, ST = 0.12, FLUSH = 0.1, DELAY = 0.16, HOST_LOST = 4;
const BALL_LIST: BallType[] = ['normal', 'ice', 'big', 'glitter'];
const PHASES: Phase[] = ['countdown', 'play', 'over'];
const RULE_LIST: Rule[] = ['sack', 'tdm'];
/** events the host rules on and passes to the others */
const RULED = new Set(['hit', 'ko', 'pickup', 'drop', 'return', 'capture', 'tackle', 'respawn', 'overtime']);
const r2 = (v: number) => Math.round(v * 100) / 100;

const hash = (s: string) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };
/** the map follows the room, so everyone in it plays the same one */
export function mapFor(roomId: string): string { const ids = Object.keys(MAPS); return ids[hash(roomId) % ids.length]; }
/** the rules follow the room too. Every room is team deathmatch for now: add 'sack' here and the rooms split */
const QUICK_RULES: Rule[] = ['tdm'];
export function ruleFor(roomId: string): Rule { return QUICK_RULES[hash('rule ' + roomId) % QUICK_RULES.length]; }

interface Sample { t: number; s: number[] }

export class Online implements Session {
  kind: 'quick' = 'quick';
  match: Match; meId: string; net: Net; isHost = false; hostId: string | null = null;
  private mo: MatchOptions; private o: OnlineOptions; private now: () => number; private size: number;
  private nav: Nav; private bots: Bot[] = []; private botN = 0;
  private inputs = new Map<string, PlayerInput>();
  private seats: Record<string, Seat> = {};
  private buf = new Map<string, Sample[]>(); private lastSt = new Map<string, number>();
  private outbox: any[] = []; private flushT = 0; private stT = 0; private snapT = 0;
  private ring: [number, GameEvent][] = []; private seq = 0; private seen = -1;
  private lastSnap: number; private claimAt = -99; private openSent: boolean | null = null; private openT = 0;
  private wallIds = new Map<number, Wall>(); private pending: Wall[] = [];
  private overAt = -1; private unsub: (() => void)[] = []; private gotSnap = false;

  constructor(net: Net, mapId: string, o: OnlineOptions) {
    this.net = net; this.o = o; this.meId = net.account; this.now = o.now ?? (() => performance.now() / 1000);
    this.lastSnap = this.now(); this.size = o.size ?? TEAM;
    this.mo = { map: MAPS[mapId](), rule: o.rule ?? ruleFor(net.roomId) };
    this.match = new Match(this.mo);
    this.nav = new Nav(this.match.map);
    const me = this.match.addPlayer(this.meId, o.name, o.team, false, o.ball);
    me.looks = o.looks;
    this.match.phaseT = LOBBY;
    this.setRole(o.host);
    if (o.host) this.hostId = this.meId;
    this.unsub.push(
      net.onMsg('st', (m) => this.gotSt(m)),
      net.onMsg('act', (m) => this.gotAct(m)),
      net.onMsg('snap', (m) => this.gotSnapshot(m)),
      net.onMsg('host', (m) => this.gotHost(m.host)),
      net.onRoom((s) => { if (s.seats) this.gotSeats(s.seats); if (s.host !== undefined) this.gotHost(s.host); }),
    );
  }

  // ---------------- roles ----------------
  private setRole(host: boolean) {
    this.isHost = host;
    const mo = this.mo;
    mo.host = host; mo.mirror = !host;
    mo.onHit = host ? undefined : () => true;
    mo.onTackle = host ? undefined : (q, p) => { if (p.id === this.meId) this.queue({ k: 't', v: q.id }); };
    for (const p of this.match.players) if (p.bot) p.remote = !host;
    if (host) {
      // walls from snapshots become real walls; a guest's local walls are dropped
      this.pending = [];
      this.fillBots();
      this.lastSnap = this.now();
    } else this.bots = [];
  }
  private gotHost(host: string | null) {
    if (!host || host === this.hostId) return;
    this.hostId = host;
    if ((host === this.meId) !== this.isHost) this.setRole(host === this.meId);
  }

  // ---------------- seats (who is in the room) ----------------
  private gotSeats(seats: Record<string, Seat>) {
    this.seats = seats;
    if (!this.isHost) return;
    const m = this.match;
    for (const [acc, s] of Object.entries(seats)) {
      if (acc === this.meId || m.get(acc)) continue;
      const bot = m.players.filter((p) => p.bot && p.team === s.team).sort((a, b) => (a.carrying !== -1 ? 1 : 0) - (b.carrying !== -1 ? 1 : 0))[0];
      if (bot) m.removePlayer(bot.id);
      const p = m.addPlayer(acc, s.name, s.team, false, (BALL_LIST.includes(s.ball as BallType) ? s.ball : 'normal') as BallType);
      p.remote = true; p.looks = s.looks;
    }
    for (const p of [...m.players]) if (!p.bot && p.id !== this.meId && !seats[p.id]) { m.removePlayer(p.id); this.buf.delete(p.id); }
    this.fillBots();
    const humans = m.players.filter((p) => !p.bot).length;
    if (m.phase === 'countdown' && humans >= this.size * 2 && m.phaseT > R.countdown) m.phaseT = R.countdown;
  }
  /** host: bots fill each team up */
  private fillBots() {
    const m = this.match;
    if (m.phase !== 'over') {
      for (const team of [0, 1] as Team[]) {
        while (m.teamOf(team).length < this.size) {
          const n = ++this.botN, p = m.addPlayer('bot' + n, botName(n + 2), team, true, BALL_LIST[n % 3]);
          p.skin = n;
        }
        // too many after a late seat change: bots leave first
        while (m.teamOf(team).length > this.size) { const b = m.teamOf(team).find((p) => p.bot); if (!b) break; m.removePlayer(b.id); }
      }
    }
    this.bots = makeBots(m, this.nav, 'normal', 1000 + this.botN);
  }

  // ---------------- incoming ----------------
  private gotSt(msg: { a: string; s: number[] }) {
    if (msg.a === this.meId) return;
    this.push(msg.a, msg.s); this.lastSt.set(msg.a, this.now());
  }
  private push(id: string, s: number[]) {
    let b = this.buf.get(id); if (!b) this.buf.set(id, (b = []));
    b.push({ t: this.now(), s }); if (b.length > 12) b.shift();
  }
  private gotAct(msg: any) {
    if (msg.a === this.meId) return;
    if (msg.k === 'l') { for (const x of msg.l) this.gotAct({ ...x, a: msg.a }); return; }
    const m = this.match;
    if (msg.k === 'b') {
      const p = m.get(msg.id ?? msg.a); if (!p || !p.remote) return;
      const type = BALL_LIST[msg.t] ?? 'normal';
      const b = { id: 0, owner: p.id, team: p.team, type, x: msg.o[0], y: msg.o[1], z: msg.o[2], vx: msg.v[0], vy: msg.v[1], vz: msg.v[2], dmg: Math.min(msg.d, BALLS[type].dmg[1]), r: BALLS[type].r, born: m.t, full: !!msg.f };
      m.addBall(b); p.throwAt = m.t; p.charge = -1;
      m.events.push({ e: 'throw', id: p.id, ball: b });
      return;
    }
    if (!this.isHost) return;
    const p = m.get(msg.a); if (!p || !p.alive) return;
    if (msg.k === 'w') m.placeWall(p, +msg.x, +msg.z, +msg.y);
    else if (msg.k === 'd') { if (p.carrying !== -1) { m.dropSack(p, true); p.dropLockUntil = m.t + R.dropLock; } }
    else if (msg.k === 't') { const q = m.get(msg.v); if (q && Math.hypot(q.x - p.x, q.z - p.z) < R.dashHitR + 1.5) m.tackle(q, p); }
  }

  private gotSnapshot(s: any) {
    if (this.isHost) return;
    const m = this.match, now = this.now(), t = m.t;
    this.lastSnap = now;
    // rule, phase and clock
    const rule = RULE_LIST[s.ru];
    if (rule && rule !== m.rule) m.setRule(rule);
    const ph = PHASES[s.ph];
    if (ph !== m.phase) { m.phase = ph; if (ph !== 'countdown') m.events.push({ e: 'phase', phase: ph }); }
    m.phaseT = s.pt; m.timeLeft = s.tl; m.overtime = !!s.ot; m.score = [s.sc[0], s.sc[1]]; m.winner = s.w;
    // players
    const ids = new Set<string>();
    for (const row of s.p) {
      const [id, name, team, bot, skin, ball, x, y, z, yaw, face, hp, alive, carrying, sh, st, charge, flags, score, hits, kos, caps, rets, walls, tackles, resp, looks, downs] = row;
      ids.add(id);
      let p = m.get(id);
      if (!p) { p = m.addPlayer(id, name, team, !!bot, BALL_LIST[ball]); p.remote = id !== this.meId; p.skin = skin; if (looks) p.looks = looks; }
      if (p.team !== team) p.team = team;
      if (p.remote && (bot || now - (this.lastSt.get(id) ?? -9) > 1)) this.push(id, [x, y, z, yaw, face, charge, flags]);
      p.hp = hp; p.carrying = carrying; p.score = score;
      Object.assign(p.stats, { hits, kos, captures: caps, returns: rets, walls, tackles, downs: downs ?? 0 });
      p.shieldUntil = t + sh; p.stunUntil = Math.max(p.stunUntil, t + st);
      if (id === this.meId) {
        if (!alive && p.alive) { p.alive = false; p.charge = -1; p.scooping = false; }
        else if (alive && !p.alive) { m.spawn(p, false); p.shieldUntil = t + sh; }
      } else p.alive = !!alive;
      // (for everyone: should this client take over as host, the knocked-out come back when they were due to)
      p.respawnAt = t + resp;
    }
    for (const p of [...m.players]) if (!ids.has(p.id) && p.id !== this.meId) { p.carrying = -1; m.removePlayer(p.id); this.buf.delete(p.id); }
    // sacks
    // (a dropped sack also says how long until it goes home: should this client take over as host, it goes then)
    s.s.forEach((row: any[], i: number) => {
      const k = m.sacks[i]; k.state = (['home', 'carried', 'dropped'] as const)[row[0]]; k.x = row[1]; k.z = row[2]; k.carrier = row[3] || null; k.y = row[4] ?? 0;
      k.droppedAt = t - (R.sackReturn - (row[5] ?? R.sackReturn));
    });
    // walls
    const live = new Set<number>(), list: Wall[] = [];
    for (const [id, team, owner, x, z, yaw, hp, left] of s.wl) {
      const key = id + 1e6; live.add(key);
      let w = this.wallIds.get(key);
      if (!w) {
        const { o, y } = wallBox(m.map, x, z, yaw);
        w = { id: key, team, owner, x, z, yaw, hp, until: t + left, born: t, o, y };
        this.wallIds.set(key, w);
        // my own wall just arrived from the host: the local stand-in goes
        const mine = this.pending.findIndex((q) => owner === this.meId && Math.hypot(q.x - x, q.z - z) < 0.6);
        if (mine >= 0) this.pending.splice(mine, 1); else m.events.push({ e: 'wall', id: owner, wall: w });
      }
      if (hp < w.hp) m.events.push({ e: 'wallHit', wall: w });
      w.hp = hp; w.until = t + left; list.push(w);
    }
    for (const [key, w] of this.wallIds) if (!live.has(key)) { this.wallIds.delete(key); m.events.push({ e: 'wallBreak', wall: w }); }
    this.pending = this.pending.filter((w) => t - w.born < 1.5);
    m.walls = list.concat(this.pending);
    // ruled events, each once
    if (!this.gotSnap) { this.gotSnap = true; this.seen = s.ev.length ? s.ev[s.ev.length - 1][0] : -1; return; }
    for (const [q, e] of s.ev) if (q > this.seen) { this.seen = q; if (this.eventOk(e)) m.events.push(e); }
  }
  private eventOk(e: GameEvent) { return !('id' in e) || !e.id || !!this.match.get(e.id); }

  // ---------------- step ----------------
  step(dt: number, mine: PlayerInput) {
    const m = this.match, me = m.get(this.meId)!, now = this.now();
    this.interpolate(now);
    if (!this.isHost && mine.drop && me.carrying !== -1 && m.phase === 'play') this.queue({ k: 'd' });
    this.inputs.set(this.meId, mine);
    if (this.isHost) for (const b of this.bots) this.inputs.set(b.id, b.think(m, dt));
    const n0 = m.events.length;
    m.step(dt, this.inputs);
    // things others have to hear about
    for (const e of m.events.slice(n0)) {
      if (e.e === 'throw') {
        const p = m.get(e.id); if (!p || p.remote) continue;
        const b = e.ball;
        this.queue({ k: 'b', id: p.id === this.meId ? undefined : p.id, o: [r2(b.x), r2(b.y), r2(b.z)], v: [r2(b.vx), r2(b.vy), r2(b.vz)], t: BALL_LIST.indexOf(b.type), d: b.dmg, f: b.full ? 1 : 0 });
      } else if (e.e === 'wall' && !this.isHost && e.id === this.meId) {
        this.pending.push(e.wall); this.queue({ k: 'w', x: r2(e.wall.x), z: r2(e.wall.z), y: r2(e.wall.yaw) });
      } else if (this.isHost && (RULED.has(e.e) || e.e === 'phase')) {
        // a remote player respawned at base: old samples from where it fell are dropped
        if (e.e === 'respawn' && m.get(e.id)?.remote) this.buf.delete(e.id);
        this.ring.push([++this.seq, e]);
      }
    }
    if (this.isHost) this.hostDuties(dt);
    else {
      this.stT -= dt;
      if (this.stT <= 0 && me && me.alive) {
        this.stT = ST;
        this.net.send('st', [r2(me.x), r2(me.y), r2(me.z), r2(me.yaw), r2(me.face), r2(me.charge), this.flags(me)]);
      }
      if (now - this.lastSnap > HOST_LOST && now - this.claimAt > HOST_LOST + 2 && m.phase !== 'over') {
        this.claimAt = now; this.net.call('claimHost', []).then((h) => this.gotHost(h)).catch(() => { /* someone else did */ });
      }
    }
    this.flushT -= dt;
    if (this.flushT <= 0 && this.outbox.length) { this.flushT = FLUSH; this.net.send('act', this.outbox.length === 1 ? this.outbox[0] : { k: 'l', l: this.outbox }); this.outbox = []; }
    if (m.phase === 'over' && this.overAt < 0) this.overAt = m.t;
  }
  private queue(a: any) { this.outbox.push(a); }
  private flags(p: Player) { return (p.scooping ? 1 : 0) | (this.match.t < p.dashUntil ? 2 : 0) | (p.ground ? 4 : 0); }

  /** remote players are drawn a little in the past, between the two samples around that moment */
  private interpolate(now: number) {
    const m = this.match, at = now - DELAY;
    for (const p of m.players) {
      if (!p.remote) continue;
      const b = this.buf.get(p.id); if (!b || !b.length) continue;
      let i = b.length - 1; while (i > 0 && b[i - 1].t > at) i--;
      const B = b[i], A = i > 0 ? b[i - 1] : B;
      const span = B.t - A.t, jump = Math.hypot(B.s[0] - A.s[0], B.s[2] - A.s[2]) > 4; // a respawn: no sliding across the map
      const k = span > 0 && !jump ? Math.max(0, Math.min(1, (at - A.t) / span)) : 1;
      const a = A.s, s = B.s;
      const ang = (u: number, v: number) => u + Math.atan2(Math.sin(v - u), Math.cos(v - u)) * k;
      p.x = a[0] + (s[0] - a[0]) * k; p.y = a[1] + (s[1] - a[1]) * k; p.z = a[2] + (s[2] - a[2]) * k;
      p.yaw = ang(a[3], s[3]); p.face = ang(a[4], s[4]);
      if (span > 0) { p.vx = (s[0] - a[0]) / span; p.vz = (s[2] - a[2]) / span; p.vy = (s[1] - a[1]) / span; } else { p.vx = p.vz = 0; }
      if (now - B.t > 0.6) { p.vx = p.vz = 0; }
      p.charge = s[5]; p.scooping = !!(s[6] & 1); p.dashUntil = s[6] & 2 ? m.t + 0.05 : 0; p.ground = !!(s[6] & 4);
    }
  }

  // ---------------- host ----------------
  private hostDuties(dt: number) {
    const m = this.match;
    while (this.ring.length > 48) this.ring.shift();
    this.snapT -= dt;
    if (this.snapT <= 0) { this.snapT = SNAP; this.net.send('snap', this.snapshot()); }
    // the room takes people while there is enough of the match left
    this.openT -= dt;
    if (this.openT <= 0) {
      this.openT = 3;
      const open = m.phase === 'countdown' || (m.phase === 'play' && m.timeLeft > m.matchTime * 0.6);
      if (open !== this.openSent) { this.openSent = open; this.net.call('setOpen', [open]).catch(() => { this.openSent = null; }); }
    }
  }
  snapshot() {
    const m = this.match, t = m.t;
    return {
      ru: RULE_LIST.indexOf(m.rule), ph: PHASES.indexOf(m.phase), pt: r2(m.phaseT), tl: r2(m.timeLeft), ot: m.overtime ? 1 : 0, sc: m.score, w: m.winner,
      p: m.players.map((p) => [p.id, p.name, p.team, p.bot ? 1 : 0, p.skin, BALL_LIST.indexOf(p.ball), r2(p.x), r2(p.y), r2(p.z), r2(p.yaw), r2(p.face),
        p.hp, p.alive ? 1 : 0, p.carrying, r2(Math.max(0, p.shieldUntil - t)), r2(Math.max(0, p.stunUntil - t)), r2(p.charge), this.flags(p),
        p.score, p.stats.hits, p.stats.kos, p.stats.captures, p.stats.returns, p.stats.walls, p.stats.tackles, r2(Math.max(0, p.respawnAt - t)), p.looks ?? null, p.stats.downs]),
      s: m.sacks.map((k) => [['home', 'carried', 'dropped'].indexOf(k.state), r2(k.x), r2(k.z), k.carrier ?? '', r2(k.y), r2(Math.max(0, R.sackReturn - (t - k.droppedAt)))]),
      wl: m.walls.map((w) => [w.id, w.team, w.owner, r2(w.x), r2(w.z), r2(w.yaw), w.hp, r2(Math.max(0, w.until - t))]),
      ev: this.ring.slice(-24),
    };
  }

  // ---------------- session ----------------
  humans() { return this.match.players.filter((p) => !p.bot).length; }
  hud() {
    const m = this.match;
    if (m.phase === 'countdown' && m.phaseT > R.countdown) return { clockText: `${Math.ceil(m.phaseT)}`, sub: `참가자 모으는 중 ${this.humans()}/${this.size * 2} · 빈 자리는 봇` };
    return {};
  }
  status() {
    if (!this.isHost && this.now() - this.lastSnap > 1.5) return '연결 확인 중';
    return `온라인 ${this.humans()}명${this.isHost ? ' · 방장' : ''}`;
  }
  done() { return this.overAt >= 0 && this.match.t - this.overAt > 3; }
  result(): ResultInfo { return teamResult(this.match, this.meId); }
  dispose() {
    for (const u of this.unsub) u();
    this.net.call('bye', []).catch(() => { /* leaving anyway */ }).finally(() => this.net.close());
  }
}
