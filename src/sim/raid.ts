// Krampus raid (co-op): imps run in from the edges, grab a gift from the pile around the great tree and run off
// with it. Hit an imp and it drops the gift back. Every fifth wave a giant Krampus marches in, throws coal and
// steals gifts himself; his sack (on his back) is his weak point. Ten waves; lose when the pile is empty.
import { Match } from './match.ts';
import type { Ball, Player, PlayerInput } from './match.ts';
import { squareMap } from './map.ts';
import { Nav } from './nav.ts';
import { R, BALLS, flightTime, launch } from './rules.ts';
import { segment } from './map.ts';
import type { BallType } from './rules.ts';
import type { Skill } from './bot.ts';
import { SKILLS } from './bot.ts';

export interface Imp { id: number; x: number; z: number; vx: number; vz: number; hp: number; big: boolean; state: 'in' | 'grab' | 'out' | 'dead'; t: number; gift: boolean; face: number; hurtT: number; tx: number; tz: number; path: number[][]; repath: number }
export interface Krampus { x: number; z: number; face: number; hp: number; max: number; state: 'walk' | 'throw' | 'steal' | 'down'; t: number; throwT: number; stealT: number; hurtT: number; moving: number }
export interface Coal { x: number; y: number; z: number; vx: number; vy: number; vz: number }
export type RaidEvent =
  | { e: 'impHit'; x: number; y: number; z: number; kill: boolean; by: string }
  | { e: 'giftBack'; x: number; z: number } | { e: 'giftLost' } | { e: 'grab'; x: number; z: number }
  | { e: 'kHit'; weak: boolean; x: number; y: number; z: number } | { e: 'kDown' } | { e: 'kThrow' } | { e: 'kSteal' }
  | { e: 'coal'; x: number; z: number } | { e: 'wave'; n: number; boss: boolean } | { e: 'cleared'; n: number } | { e: 'lost' } | { e: 'won' };

export const PILE = { x: 0, z: 0, r: 3.4 };
export const WAVES = 10, GIFTS = 20, BREAK = 12;
const PTS = { imp: 20, big: 50, krampus: 500, wave: 100 };

export class RaidSim {
  match: Match; imps: Imp[] = []; krampus: Krampus | null = null; coal: Coal[] = [];
  wave = 0; gifts = GIFTS; toSpawn = 0; spawnT = 0; breakT = 4; state: 'break' | 'wave' | 'won' | 'lost' = 'break';
  events: RaidEvent[] = []; points = 0; private nid = 1; private nav: Nav; skill: Skill;
  allies: string[] = [];
  private rand: () => number;
  constructor(skill: Skill, seed = 1) {
    this.skill = skill;
    let s = seed >>> 0 || 1; this.rand = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
    const map = squareMap();
    map.spawns = [[[-4.5, -3], [4.5, -3], [-4.5, 3], [4.5, 3], [0, -4.8], [0, 4.8]], [[30, 30]]];
    this.match = new Match({ map, free: true, hitExtra: (b) => this.hitBall(b), splashExtra: (b, r) => this.splash(b, r) });
    this.nav = new Nav(map, { jump: false });
  }
  addPlayer(id: string, name: string, ball: BallType, bot: boolean): Player {
    const p = this.match.addPlayer(id, name, 0, bot, ball);
    if (bot) this.allies.push(id);
    return p;
  }

  // ---------------- waves ----------------
  private startWave() {
    this.wave++; this.state = 'wave';
    const boss = this.wave % 5 === 0;
    const crowd = 0.6 + 0.2 * Math.min(4, this.match.players.length);
    this.toSpawn = Math.round((boss ? 2 + this.wave : 3 + this.wave * 2) * crowd);
    this.spawnT = 1;
    if (boss) {
      const hp = (30 + (this.wave / 5 - 1) * 20) * (0.6 + 0.2 * Math.min(4, this.match.players.length));
      const side = this.rand() < 0.5 ? -1 : 1;
      this.krampus = { x: side * 30, z: (this.rand() - 0.5) * 10, face: 0, hp, max: hp, state: 'walk', t: 0, throwT: 3, stealT: 0, hurtT: 0, moving: 1 };
    }
    this.events.push({ e: 'wave', n: this.wave, boss });
  }
  private spawnImp() {
    const m = this.match.map, edge = Math.floor(this.rand() * 4);
    const x = edge < 2 ? (edge ? 1 : -1) * (m.hx + 2) : (this.rand() - 0.5) * m.hx * 1.6;
    const z = edge >= 2 ? (edge === 3 ? 1 : -1) * (m.hz + 2) : (this.rand() - 0.5) * m.hz * 1.6;
    const big = this.wave >= 3 && this.rand() < 0.12 + this.wave * 0.02;
    const a = this.rand() * Math.PI * 2;
    this.imps.push({ id: this.nid++, x, z, vx: 0, vz: 0, hp: big ? 3 : 1, big, state: 'in', t: 0, gift: false, face: 0, hurtT: 0, tx: PILE.x + Math.cos(a) * PILE.r, tz: PILE.z + Math.sin(a) * PILE.r, path: [], repath: 0 });
  }
  impSpeed(i: Imp) { return ((i.big ? 2.2 : 3.0) + this.wave * 0.12) * (this.skill === 'easy' ? 0.85 : this.skill === 'hard' ? 1.12 : 1); }

  step(dt: number, inputs: Map<string, PlayerInput>) {
    const m = this.match;
    if (m.phase === 'countdown' || this.state === 'won' || this.state === 'lost') { m.step(dt, inputs); return; }
    for (const id of this.allies) inputs.set(id, this.ally(m.get(id)!, dt));
    m.step(dt, inputs);
    if (this.state === 'break') { this.breakT -= dt; if (this.breakT <= 0) this.startWave(); }
    if (this.state === 'wave') {
      this.spawnT -= dt;
      if (this.toSpawn > 0 && this.spawnT <= 0) { this.spawnImp(); this.toSpawn--; this.spawnT = Math.max(0.45, 2.0 - this.wave * 0.13) * (0.6 + this.rand() * 0.8); }
    }
    this.stepImps(dt);
    this.stepKrampus(dt);
    this.stepCoal(dt);
    if (this.state === 'wave' && this.toSpawn === 0 && !this.imps.some((i) => i.state !== 'dead') && !this.krampus) {
      this.points += PTS.wave; this.events.push({ e: 'cleared', n: this.wave });
      if (this.wave >= WAVES) { this.state = 'won'; this.events.push({ e: 'won' }); m.end(0); }
      else { this.state = 'break'; this.breakT = BREAK; for (const p of m.players) { p.snow = Math.max(p.snow, R.snowStart); } }
    }
    const carried = this.imps.filter((i) => i.gift && i.state !== 'dead').length + (this.krampusGifts || 0);
    if (this.gifts <= 0 && carried === 0 && (this.state as string) !== 'lost' && (this.state as string) !== 'won') { this.state = 'lost'; this.events.push({ e: 'lost' }); m.end(1); }
  }
  krampusGifts = 0;

  private stepImps(dt: number) {
    const m = this.match, obs = m.obstacles();
    for (const i of this.imps) {
      if (i.state === 'dead') continue;
      i.hurtT = Math.max(0, i.hurtT - dt);
      if (i.state === 'grab') { i.t += dt; i.vx = i.vz = 0; if (i.t > 0.9) { if (this.gifts > 0) { this.gifts--; i.gift = true; this.events.push({ e: 'grab', x: i.x, z: i.z }); } i.state = 'out'; i.path = []; i.repath = 0; } continue; }
      if (i.state === 'in' && this.gifts <= 0) { i.state = 'out'; i.path = []; i.repath = 0; }
      if (i.state === 'in' && Math.hypot(i.tx - i.x, i.tz - i.z) < 0.7) { i.state = 'grab'; i.t = 0; continue; }
      const mp = m.map, inside = Math.abs(i.x) < mp.hx - 1 && Math.abs(i.z) < mp.hz - 1;
      // where to: the pile spot on the way in; the nearest edge on the way out
      let gx = i.tx, gz = i.tz;
      if (i.state === 'out') {
        const ex = mp.hx - Math.abs(i.x), ez = mp.hz - Math.abs(i.z);
        if (ex < ez) { gx = Math.sign(i.x || 1) * (mp.hx + 5); gz = i.z; } else { gx = i.x; gz = Math.sign(i.z || 1) * (mp.hz + 5); }
      }
      let tx = gx, tz = gz;
      if (!inside) {
        // outside the playable area there is nothing in the way: walk in (or out) straight
        if (i.state === 'in') { tx = Math.max(-mp.hx + 2, Math.min(mp.hx - 2, i.x)); tz = Math.max(-mp.hz + 2, Math.min(mp.hz - 2, i.z)); if (Math.abs(tx - i.x) < 0.1 && Math.abs(tz - i.z) < 0.1) { tx = gx; tz = gz; } }
      } else {
        if (m.t > i.repath || !i.path.length) {
          const cx = Math.max(-mp.hx + 1.5, Math.min(mp.hx - 1.5, gx)), cz = Math.max(-mp.hz + 1.5, Math.min(mp.hz - 1.5, gz));
          i.path = this.nav.path(i.x, i.z, cx, cz); i.repath = m.t + 1.0 + this.rand() * 0.5;
        }
        // (a waypoint is passed only once it is reached: cutting the corner at half a metre walks an imp into the
        // crate the way bends around, and there it stayed)
        while (i.path.length > 1 && Math.hypot(i.path[0][0] - i.x, i.path[0][1] - i.z) < 0.3) i.path.shift();
        const wp = i.path[0];
        // (at the end of the way, on to the goal itself: the spot at the pile, or off the edge)
        if (wp && (i.path.length > 1 || Math.hypot(wp[0] - i.x, wp[1] - i.z) > 0.5)) { tx = wp[0]; tz = wp[1]; }
      }
      const dx = tx - i.x, dz = tz - i.z, d = Math.hypot(dx, dz);
      if (d < 0.05) continue;
      const sp = this.impSpeed(i) * (i.gift ? 0.85 : 1) * (i.hurtT > 0 ? 0.3 : 1);
      i.vx = dx / d * sp; i.vz = dz / d * sp;
      i.x += i.vx * dt; i.z += i.vz * dt; i.face = Math.atan2(i.vx, i.vz);
      const q = { x: i.x, y: 0, z: i.z };
      // the tree and the pile are walked around by pushing out (imps are small and nimble)
      for (const o of obs) if (o.h > 0.5) {
        if (o.kind === 'cyl') { const ex = q.x - o.x, ez = q.z - o.z, e = Math.hypot(ex, ez), r = o.r + 0.35; if (e < r) { q.x = o.x + ex / e * r; q.z = o.z + ez / e * r; } }
      }
      const pushed = Math.hypot(q.x - i.x, q.z - i.z) > 0.001;
      if (pushed) { // slide sideways along the obstacle
        i.x = q.x; i.z = q.z;
      }
      const touched = blockAvoid(obs, i);
      void touched;
      if (i.state === 'out' && (Math.abs(i.x) > m.map.hx + 3 || Math.abs(i.z) > m.map.hz + 3)) {
        i.state = 'dead'; if (i.gift) { this.events.push({ e: 'giftLost' }); i.gift = false; }
      }
      // imps bump players they run into (1 damage, then they keep going)
      for (const p of m.players) if (p.alive && Math.hypot(p.x - i.x, p.z - i.z) < 0.7 && m.t > p.shieldUntil && m.t - p.lastHurt > 1.2) m.damage(p, 1, 'imp', false, null);
    }
    if (this.imps.length > 60) this.imps = this.imps.filter((i) => i.state !== 'dead');
  }

  private stepKrampus(dt: number) {
    const k = this.krampus; if (!k) return;
    const m = this.match;
    k.hurtT = Math.max(0, k.hurtT - dt);
    if (k.state === 'down') { k.t += dt; if (k.t > 3) { this.krampus = null; } return; }
    const dx = PILE.x - k.x, dz = PILE.z - k.z, d = Math.hypot(dx, dz);
    k.throwT -= dt;
    // throw coal at the nearest player in reach
    const targets = m.players.filter((p) => p.alive && Math.hypot(p.x - k.x, p.z - k.z) < 26);
    if (k.throwT <= 0 && targets.length) {
      const p = targets.sort((a, b) => Math.hypot(a.x - k.x, a.z - k.z) - Math.hypot(b.x - k.x, b.z - k.z))[0];
      const v = 17, tf = flightTime(Math.hypot(p.x - k.x, p.z - k.z), v, 18);
      const aim = [p.x + p.vx * tf * 0.8, 0.3, p.z + p.vz * tf * 0.8], o = [k.x, 3.6, k.z];
      const vel = launch(o, aim, v, 18);
      this.coal.push({ x: o[0], y: o[1], z: o[2], vx: vel[0], vy: vel[1], vz: vel[2] });
      k.throwT = Math.max(1.1, 2.6 - this.wave * 0.1); k.state = 'throw'; k.t = 0; k.face = Math.atan2(p.x - k.x, p.z - k.z);
      this.events.push({ e: 'kThrow' });
    }
    if (k.state === 'throw') { k.t += dt; k.moving = 0; if (k.t > 0.7) k.state = 'walk'; return; }
    if (d > PILE.r + 2.6) {
      const sp = 1.7; k.x += dx / d * sp * dt; k.z += dz / d * sp * dt; k.face = Math.atan2(dx, dz); k.moving = 1; k.state = 'walk';
      // he walks through snow walls, smashing them
      for (const w of [...m.walls]) if (Math.hypot(w.x - k.x, w.z - k.z) < 2.2) { w.hp = 0; w.until = m.t; }
    } else {
      k.moving = 0; k.state = 'steal'; k.stealT += dt;
      if (k.stealT > 3) { k.stealT = 0; if (this.gifts > 0) { this.gifts--; this.events.push({ e: 'kSteal' }); this.events.push({ e: 'giftLost' }); } }
    }
  }

  private stepCoal(dt: number) {
    const m = this.match, keep: Coal[] = [];
    for (const c of this.coal) {
      c.vy -= 18 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
      if (c.y <= 0.2) {
        for (const p of m.players) if (p.alive && Math.hypot(p.x - c.x, p.z - c.z) < 1.8) m.damage(p, 1, 'krampus', false, null);
        this.events.push({ e: 'coal', x: c.x, z: c.z });
      } else keep.push(c);
    }
    this.coal = keep;
  }

  // ---------------- balls against monsters ----------------
  private hitBall(b: Ball): boolean {
    for (const i of this.imps) {
      if (i.state === 'dead') continue;
      const r = i.big ? 0.6 : 0.42, cy = i.big ? 0.65 : 0.45;
      if (Math.hypot(b.x - i.x, b.y - cy, b.z - i.z) < r + b.r) { this.hurtImp(i, b.dmg, b.owner); return true; }
    }
    const k = this.krampus;
    if (k && k.state !== 'down') {
      const hx = b.x - k.x, hz = b.z - k.z;
      if (Math.hypot(hx, hz) < 1.15 + b.r && b.y < 4.2) {
        // the sack sits on his back: a ball arriving from behind hits it
        const back = -(Math.sin(k.face) * hx + Math.cos(k.face) * hz) / Math.max(0.01, Math.hypot(hx, hz));
        const weak = back > 0.35 && b.y > 1.6;
        const dmg = b.dmg * (weak ? 3 : 1) * (BALLS[b.type].breaksWall ? 1.5 : 1);
        k.hp -= dmg; k.hurtT = 0.25;
        this.events.push({ e: 'kHit', weak, x: b.x, y: b.y, z: b.z });
        const owner = this.match.get(b.owner); if (owner) { owner.score += weak ? 15 : 5; owner.stats.hits++; }
        if (k.hp <= 0) { k.hp = 0; k.state = 'down'; k.t = 0; this.points += PTS.krampus; if (owner) { owner.score += PTS.krampus; owner.stats.kos++; } this.events.push({ e: 'kDown' }); }
        return true;
      }
    }
    return false;
  }
  private splash(b: Ball, r: number) {
    for (const i of this.imps) if (i.state !== 'dead' && Math.hypot(i.x - b.x, i.z - b.z) < r) this.hurtImp(i, 1, b.owner);
    const k = this.krampus; if (k && k.state !== 'down' && Math.hypot(k.x - b.x, k.z - b.z) < r + 1) { k.hp -= 1; k.hurtT = 0.2; if (k.hp <= 0) { k.state = 'down'; k.t = 0; this.points += PTS.krampus; this.events.push({ e: 'kDown' }); } }
  }
  private hurtImp(i: Imp, dmg: number, by: string) {
    i.hp -= dmg; i.hurtT = 0.4;
    const kill = i.hp <= 0;
    this.events.push({ e: 'impHit', x: i.x, y: 0.5, z: i.z, kill, by });
    const owner = this.match.get(by);
    if (kill) {
      i.state = 'dead';
      const pts = i.big ? PTS.big : PTS.imp; this.points += pts;
      if (owner) { owner.score += pts; owner.stats.kos++; }
      if (i.gift) { i.gift = false; this.gifts++; this.events.push({ e: 'giftBack', x: i.x, z: i.z }); }
    } else if (owner) owner.score += 5;
  }

  // ---------------- allies ----------------
  private allyState = new Map<string, { goal: [number, number]; path: number[][]; at: number; aimT: number; hold: number }>();
  private ally(me: Player, dt: number): PlayerInput {
    const m = this.match, sk = SKILLS[this.skill];
    const inp: PlayerInput = { mx: 0, mz: 0, yaw: me.yaw, aim: null, fire: false, scoop: false, wall: false, dash: false, jump: false, drop: false };
    if (!me.alive) return inp;
    let st = this.allyState.get(me.id);
    if (!st) { st = { goal: [me.x, me.z], path: [], at: 0, aimT: 0, hold: 0 }; this.allyState.set(me.id, st); }
    // pick a target: gift carriers first, then the nearest to the pile, Krampus's back when he is here
    const obs = m.obstacles();
    let best: { x: number; z: number; y: number; vx: number; vz: number } | null = null, bs = Infinity;
    for (const i of this.imps) {
      if (i.state === 'dead') continue;
      const d = Math.hypot(i.x - me.x, i.z - me.z); if (d > 28) continue;
      if (segment(obs, me.x, me.y + R.eye, me.z, i.x, 0.5, i.z) < 1) continue;
      const s = d - (i.gift ? 12 : 0) + Math.hypot(i.x - PILE.x, i.z - PILE.z) * 0.3;
      if (s < bs) { bs = s; best = { x: i.x, z: i.z, y: 0.5, vx: i.vx, vz: i.vz }; }
    }
    const k = this.krampus;
    if (k && k.state !== 'down' && (!best || bs > 8)) {
      const bx = k.x - Math.sin(k.face) * 0.9, bz = k.z - Math.cos(k.face) * 0.9;
      best = { x: bx, z: bz, y: 2.4, vx: 0, vz: 0 };
    }
    // stand between the pile and the threat, or circle behind Krampus
    let gx = PILE.x + Math.sin(me.id.length * 2.1 + m.t * 0.1) * 6, gz = PILE.z + Math.cos(me.id.length * 2.1 + m.t * 0.1) * 6;
    if (k && k.state !== 'down') { gx = k.x - Math.sin(k.face) * 9; gz = k.z - Math.cos(k.face) * 9; }
    if (me.snow < 2 && !best) { const pile = m.map.piles.reduce((a, p) => (Math.hypot(p.x - me.x, p.z - me.z) < Math.hypot(a.x - me.x, a.z - me.z) ? p : a)); gx = pile.x; gz = pile.z; }
    if (Math.hypot(gx - st.goal[0], gz - st.goal[1]) > 2 || m.t > st.at) { st.goal = [gx, gz]; st.path = this.nav.path(me.x, me.z, gx, gz); st.at = m.t + 0.8; }
    while (st.path.length > 1 && Math.hypot(st.path[0][0] - me.x, st.path[0][1] - me.z) < 0.8) st.path.shift();
    const wp = st.path[0];
    if (wp) { const dx = wp[0] - me.x, dz = wp[1] - me.z, d = Math.hypot(dx, dz); if (d > 0.8) { inp.mx = dx / d; inp.mz = dz / d; } }
    if (best) {
      const def = BALLS[me.ball], d = Math.hypot(best.x - me.x, best.z - me.z);
      const tf = flightTime(d, def.speed[0], def.g);
      const err = sk.aimErr * d;
      const aim = [best.x + best.vx * tf + (this.rand() - 0.5) * err, best.y, best.z + best.vz * tf + (this.rand() - 0.5) * err];
      inp.aim = aim; inp.yaw = Math.atan2(aim[0] - me.x, aim[2] - me.z);
      st.aimT += dt;
      if (st.aimT > sk.react && me.snow >= def.cost && d < 24) { if (me.charge < 0 || me.charge < (d > 15 ? R.chargeTime : 0)) inp.fire = true; }
      inp.mx *= 0.5; inp.mz *= 0.5;
    } else {
      st.aimT = 0;
      if (inp.mx || inp.mz) inp.yaw = Math.atan2(inp.mx, inp.mz);
      if (me.snow < R.snowMax - 1) inp.scoop = true;
    }
    return inp;
  }
  drain(): RaidEvent[] { const e = this.events; this.events = []; return e; }
}

// imps step around boxes: if inside a grown box, push out the short way
function blockAvoid(obs: ReturnType<Match['obstacles']>, i: Imp): boolean {
  let hit = false;
  for (const o of obs) {
    if (o.kind !== 'box' || o.h < 0.5) continue;
    const dx = i.x - o.x, dz = i.z - o.z, lx = dx * o.c - dz * o.s, lz = dx * o.s + dz * o.c, r = 0.35;
    const ex = o.hw + r - Math.abs(lx), ez = o.hd + r - Math.abs(lz);
    if (ex > 0 && ez > 0) {
      let nx = lx, nz = lz;
      if (ex < ez) nx = Math.sign(lx || 1) * (o.hw + r); else nz = Math.sign(lz || 1) * (o.hd + r);
      i.x = o.x + nx * o.c + nz * o.s; i.z = o.z - nx * o.s + nz * o.c; hit = true;
    }
  }
  return hit;
}
