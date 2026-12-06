// The stealth rules, with no drawing: Santa moves in first person, every step makes a little noise (more when he
// hurries, on loose boards, or on a toy), light decides how easily he is seen, the dog walks its rounds and follows
// noises, and the girl sleeps lightly. Fixed 60 Hz steps, deterministic for a given input stream.
import { pushOut, standAt, ceilingAt, segment, STEP } from '../sim/map.ts';
import { Nav } from '../sim/nav.ts';
import type { WP } from '../sim/nav.ts';
import type { Level } from './level.ts';

export const S = {
  radius: 0.3, height: 1.3, crouchH: 0.85, eye: 1.15, crouchEye: 0.72,
  walk: 2.3, sneak: 1.25, run: 4.2, accel: 14, g: 20,
  // how far a footstep carries (m)
  stepLoud: { sneak: 1.0, walk: 3.0, run: 7.5 }, creakAdd: 3.5, strideSneak: 0.55, strideWalk: 0.75,
  // snowballs
  ballSpeed: 13, ballG: 14, ballLoud: 6.5,
  // the dog
  dogWalk: 1.25, dogRun: 2.8, dogFov: 1.0, dogRange: 7.5, dogEye: 0.45, dogTouch: 0.75, sniff: 3.5,
  // the girl
  kidFov: 1.25, kidRange: 6.5, kidAwake: 6, kidDecay: 0.06,
  // seeing: how quickly suspicion fills at full light, point blank
  spotRate: 1.6,
};

export interface StealthInput {
  /** move, world space, length 0..1 */
  mx: number; mz: number;
  yaw: number; pitch: number;
  crouch: boolean; run: boolean;
  /** held: do the thing here (leave a present, eat a cookie, climb out) */
  use: boolean;
  /** pressed: throw a snowball where the view points */
  toss: boolean;
  /** a lit screen in front of the face (the laptop): 0..1, makes Santa easier to see */
  glow?: number;
}
export const idle = (yaw = 0): StealthInput => ({ mx: 0, mz: 0, yaw, pitch: 0, crouch: false, run: false, use: false, toss: false });

export type Ev =
  | { e: 'step'; x: number; y: number; z: number; loud: number; creak: boolean }
  | { e: 'squeak'; id: string; x: number; y: number; z: number }
  | { e: 'toss' } | { e: 'splat'; x: number; y: number; z: number }
  | { e: 'heard'; who: 'dog' | 'kid'; x: number; z: number }
  | { e: 'spotted'; who: 'dog' | 'kid' } | { e: 'lost'; who: 'dog' | 'kid' }
  | { e: 'kidStir' } | { e: 'kidWake' } | { e: 'kidSleep' }
  | { e: 'useStart'; id: string } | { e: 'used'; id: string } | { e: 'crunch' }
  | { e: 'caught'; by: 'dog' | 'kid' } | { e: 'done' } | { e: 'room'; id: string };

export interface Ball { x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number }

export class StealthSim {
  lv: Level; nav: Nav; t = 0;
  phase: 'play' | 'caught' | 'done' = 'play'; caughtBy: 'dog' | 'kid' | null = null;
  me = { x: 0, y: 0, z: 0, vx: 0, vz: 0, vy: 0, yaw: 0, pitch: 0, crouch: 1, ground: true, crouching: true };
  /** 0..1: how visible Santa is right now (light, crouching, moving) */
  vis = 0; light = 0;
  /** the loudest noise of the last half second, for the noise ring */
  lastLoud = 0;
  snow: number; balls: Ball[] = [];
  done = new Set<string>(); using: string | null = null; useT = 0;
  room = '';
  stats = { spotted: 0, squeaks: 0, creaks: 0, tossed: 0, kidWoke: 0 };
  dog = { x: 0, y: 0, z: 0, yaw: 0, state: 'patrol' as 'patrol' | 'listen' | 'investigate' | 'sniff' | 'suspicious' | 'bark', sus: 0, wp: 0, wait: 0, path: [] as WP[], goal: null as null | [number, number], seen: false, speed: 0 };
  kid = { state: 'sleep' as 'sleep' | 'stir' | 'awake', wake: 0, sus: 0, awakeT: 0, look: 0, seen: false };
  events: Ev[] = [];
  private stride = 0; private squeakT = new Map<string, number>(); private crunchT = 0;

  constructor(lv: Level) {
    this.lv = lv; this.nav = new Nav(lv.map, { pad: 0.3, jump: false });
    const s = lv.spawn; Object.assign(this.me, { x: s.x, y: s.y, z: s.z, yaw: s.yaw });
    this.snow = lv.snowballs;
    this.dog.x = lv.dog.x; this.dog.z = lv.dog.z; this.dog.wait = lv.dog.route[0][2];
  }
  drain() { const e = this.events; this.events = []; return e; }
  get obs() { return this.lv.map.obstacles; }
  /** the next step that has to be done (optional ones are not in the way) */
  get next() { return this.lv.steps.find((s) => !s.optional && !this.done.has(s.id)) ?? null; }
  eyeY() { const m = this.me; return m.y + S.crouchEye + (S.eye - S.crouchEye) * (1 - m.crouch); }

  step(dt: number, inp: StealthInput) {
    this.t += dt;
    this.lastLoud = Math.max(0, this.lastLoud - dt * 6);
    if (this.phase !== 'play') { this.updateDog(dt); return; }
    this.move(dt, inp);
    this.updateUse(dt, inp);
    if (inp.toss && this.snow > 0) this.toss(inp);
    this.updateBalls(dt);
    this.updateVis(inp);
    this.updateDog(dt);
    this.updateKid(dt);
  }

  // ---------------- Santa ----------------
  private move(dt: number, inp: StealthInput) {
    const m = this.me;
    m.yaw = inp.yaw; m.pitch = inp.pitch;
    // crouch: holding it, or forced under something low
    const room = ceilingAt(this.obs, m.x, m.z, m.y + S.crouchH - 0.02) - m.y;
    const wantCrouch = inp.crouch || room < S.height + 0.05;
    m.crouching = wantCrouch;
    m.crouch += ((wantCrouch ? 1 : 0) - m.crouch) * Math.min(1, dt * 10);
    const l = Math.min(1, Math.hypot(inp.mx, inp.mz));
    const top = wantCrouch ? S.sneak : inp.run ? S.run : S.walk;
    const tx = l > 0.01 ? inp.mx / Math.hypot(inp.mx, inp.mz) * top * l : 0, tz = l > 0.01 ? inp.mz / Math.hypot(inp.mx, inp.mz) * top * l : 0;
    const k = Math.min(1, dt * S.accel);
    m.vx += (tx - m.vx) * k; m.vz += (tz - m.vz) * k;
    const ox = m.x, oz = m.z;
    m.x += m.vx * dt; m.z += m.vz * dt;
    m.vy -= S.g * dt; m.y += m.vy * dt;
    const bh = m.crouch > 0.5 ? S.crouchH : S.height;
    for (let i = 0; i < 2; i++) pushOut(this.obs, m, S.radius, bh, m.ground ? STEP : m.vy < 0 ? 0.3 : 0);
    const floor = standAt(this.lv.map, this.obs, m.x, m.z, m.y, S.radius);
    if (m.y <= floor || (m.ground && m.y - floor <= STEP)) { m.y = floor; m.vy = 0; m.ground = true; } else m.ground = false;
    // footsteps
    const moved = Math.hypot(m.x - ox, m.z - oz);
    if (m.ground && moved > 0.0005) {
      this.stride += moved;
      const sp = Math.hypot(m.vx, m.vz), kind = wantCrouch ? 'sneak' : sp > (S.walk + S.run) / 2 ? 'run' : 'walk';
      const len = kind === 'sneak' ? S.strideSneak : S.strideWalk;
      if (this.stride >= len) {
        this.stride = 0;
        const creak = this.lv.creaky.some((r) => Math.abs(r.y - m.y) < 0.4 && m.x > r.x0 && m.x < r.x1 && m.z > r.z0 && m.z < r.z1);
        // a slow step on a loose board still creaks, a little
        const loud = S.stepLoud[kind] * Math.min(1, 0.35 + sp / top) + (creak ? S.creakAdd * (kind === 'sneak' ? 0.45 : 1) : 0);
        if (creak) this.stats.creaks++;
        this.noise(m.x, m.y, m.z, loud);
        this.events.push({ e: 'step', x: m.x, y: m.y, z: m.z, loud, creak });
      }
    }
    // toys underfoot
    for (const q of this.lv.squeakers) {
      if (Math.abs(q.y - m.y) > 0.4 || Math.hypot(q.x - m.x, q.z - m.z) > q.r + S.radius * 0.6) continue;
      if (this.t - (this.squeakT.get(q.id) ?? -9) < 2.5) continue;
      this.squeakT.set(q.id, this.t); this.stats.squeaks++;
      this.noise(q.x, q.y, q.z, q.loud);
      this.events.push({ e: 'squeak', id: q.id, x: q.x, y: q.y, z: q.z });
    }
    // which room
    const rm = this.lv.rooms.find((r) => Math.abs(r.y - m.y) < 1.2 && m.x >= r.rect.x0 && m.x <= r.rect.x1 && m.z >= r.rect.z0 && m.z <= r.rect.z1);
    if (rm && rm.id !== this.room) { this.room = rm.id; this.events.push({ e: 'room', id: rm.id }); }
  }

  /** where Santa can do something now, if anywhere */
  usable(): (Level['steps'][number]) | null {
    const m = this.me, need = this.next;
    for (const s of this.lv.steps) {
      if (this.done.has(s.id) || Math.abs(s.y - m.y) > 0.8 || Math.hypot(s.x - m.x, s.z - m.z) > s.r + 0.35) continue;
      if (s.optional || s === need) return s;
    }
    return null;
  }
  private updateUse(dt: number, inp: StealthInput) {
    const s = inp.use ? this.usable() : null;
    if (!s) { this.using = null; this.useT = 0; return; }
    if (this.using !== s.id) { this.using = s.id; this.useT = 0; this.events.push({ e: 'useStart', id: s.id }); }
    this.useT += dt;
    if (s.id === 'cookies') { this.crunchT -= dt; if (this.crunchT <= 0) { this.crunchT = 0.55; this.noise(s.x, s.y, s.z, 2.2); this.events.push({ e: 'crunch' }); } }
    if (this.useT >= s.hold) {
      this.done.add(s.id); this.using = null; this.useT = 0;
      this.events.push({ e: 'used', id: s.id });
      if (s.id === 'exit') { this.phase = 'done'; this.events.push({ e: 'done' }); }
    }
  }

  private toss(inp: StealthInput) {
    const m = this.me; this.snow--; this.stats.tossed++;
    const c = Math.cos(inp.pitch), fx = Math.sin(inp.yaw) * c, fz = Math.cos(inp.yaw) * c, fy = Math.sin(inp.pitch);
    const y = this.eyeY() - 0.15;
    this.balls.push({ x: m.x + fx * 0.35, y, z: m.z + fz * 0.35, vx: fx * S.ballSpeed, vy: fy * S.ballSpeed + 2.2, vz: fz * S.ballSpeed, t: 0 });
    this.events.push({ e: 'toss' });
  }
  private updateBalls(dt: number) {
    for (let i = this.balls.length - 1; i >= 0; i--) {
      const b = this.balls[i]; b.t += dt; b.vy -= S.ballG * dt;
      const nx = b.x + b.vx * dt, ny = b.y + b.vy * dt, nz = b.z + b.vz * dt;
      const t = segment(this.obs, b.x, b.y, b.z, nx, ny, nz, 0.05);
      const floor = standAt(this.lv.map, this.obs, nx, nz, b.y + 0.2, 0.05);
      if (t < 1 || ny <= floor || b.t > 3) {
        const hx = b.x + (nx - b.x) * Math.min(t, 1), hy = Math.max(floor, b.y + (ny - b.y) * Math.min(t, 1)), hz = b.z + (nz - b.z) * Math.min(t, 1);
        this.noise(hx, hy, hz, S.ballLoud);
        this.events.push({ e: 'splat', x: hx, y: hy, z: hz });
        this.balls.splice(i, 1);
      } else { b.x = nx; b.y = ny; b.z = nz; }
    }
  }

  /** light where Santa stands, and how visible that makes him */
  lightAt(x: number, y: number, z: number) {
    let L = 0.1;
    for (const l of this.lv.lights) {
      if (Math.abs(l.y - y - 0.8) > 2.2) continue;
      const d = Math.hypot(l.x - x, l.z - z, (l.y - y - 0.8) * 0.5); if (d >= l.r) continue;
      if (segment(this.obs, l.x, l.y, l.z, x, y + 0.9, z) < 0.98) continue;
      L += l.k * Math.pow(1 - d / l.r, 1.3);
    }
    return Math.min(1, L);
  }
  private updateVis(inp: StealthInput) {
    const m = this.me;
    this.light = this.lightAt(m.x, m.y, m.z);
    const moving = Math.hypot(m.vx, m.vz) > 0.4;
    this.vis = Math.min(1, this.light * (1 - 0.45 * m.crouch) * (moving ? 1.2 : 0.85) + (inp.run ? 0.15 : 0) + (inp.glow ?? 0) * 0.3);
  }

  /** a sound at a point: whoever hears it reacts */
  noise(x: number, y: number, z: number, loud: number) {
    this.lastLoud = Math.max(this.lastLoud, loud);
    // the dog (ground floor)
    const d = this.dog;
    const eff = (lx: number, ly: number, lz: number) => {
      let k = loud;
      if (segment(this.obs, x, y + 0.5, z, lx, ly, lz) < 1) k *= 0.55;      // through a wall or a floor
      if (Math.abs(ly - y) > 2) k *= 0.45;                                    // from the other floor
      return k - Math.hypot(lx - x, lz - z, (ly - y) * 0.5);
    };
    if (d.state !== 'bark' && eff(d.x, d.y + S.dogEye, d.z) > 0) {
      if (d.state !== 'investigate' && d.state !== 'suspicious') this.events.push({ e: 'heard', who: 'dog', x, z });
      d.state = 'listen'; d.wait = 0.7; d.goal = [x, z]; d.path = [];
      d.yaw = Math.atan2(x - d.x, z - d.z);
    }
    // the girl
    const k = this.kid, kp = this.lv.kid;
    if (k.state !== 'awake') {
      const e = eff(kp.x, kp.y, kp.z);
      if (e > 0) {
        k.wake += Math.min(0.7, e / Math.max(loud, 1) * 0.9 + 0.12);
        this.events.push({ e: 'heard', who: 'kid', x, z });
        if (k.wake >= 1) this.wakeKid();
        else if (k.wake > 0.45 && k.state === 'sleep') { k.state = 'stir'; this.events.push({ e: 'kidStir' }); }
      }
    }
  }

  // ---------------- the dog ----------------
  /** can someone at (x, y, z) facing yaw see Santa? returns 0 or how strongly (distance and light) */
  private sight(x: number, y: number, z: number, yaw: number, fov: number, range: number) {
    const m = this.me, ty = m.y + (m.crouch > 0.5 ? 0.55 : 0.95);
    const dx = m.x - x, dz = m.z - z, dist = Math.hypot(dx, dz, (ty - y) * 0.6);
    if (dist > range) return 0;
    let a = Math.atan2(dx, dz) - yaw; a = Math.atan2(Math.sin(a), Math.cos(a));
    if (Math.abs(a) > fov && dist > 1.2) return 0;
    if (segment(this.obs, x, y, z, m.x, ty, m.z) < 1) return 0;
    // close up even the dark does not hide him
    return Math.max(this.vis, dist < 1.6 ? 0.8 : 0) * (1.4 - dist / range);
  }
  private updateDog(dt: number) {
    const d = this.dog, lv = this.lv;
    d.y = standAt(lv.map, this.obs, d.x, d.z, d.y + 0.2, 0.25);
    if (d.state === 'bark') { const m = this.me; d.yaw = Math.atan2(m.x - d.x, m.z - d.z); d.speed = 0; return; }
    // eyes
    const s = this.phase === 'play' ? this.sight(d.x, d.y + S.dogEye, d.z, d.yaw, S.dogFov, S.dogRange) : 0;
    const was = d.seen; d.seen = s > 0;
    if (s > 0) {
      d.sus = Math.min(1, d.sus + dt * S.spotRate * s);
      if (!was && d.sus > 0.15) { this.events.push({ e: 'spotted', who: 'dog' }); this.stats.spotted++; }
      if (d.sus > 0.3) { d.state = 'suspicious'; d.goal = [this.me.x, this.me.z]; d.path = []; }
    } else {
      d.sus = Math.max(0, d.sus - dt * 0.22);
      if (was) this.events.push({ e: 'lost', who: 'dog' });
    }
    const m = this.me;
    if (this.phase === 'play' && (d.sus >= 1 || (Math.hypot(m.x - d.x, m.z - d.z) < S.dogTouch && Math.abs(m.y - d.y) < 1))) { this.catch('dog'); d.state = 'bark'; return; }
    // legs
    let target: [number, number] | null = null, speed = S.dogWalk;
    if (d.state === 'listen') { d.wait -= dt; d.speed = 0; if (d.wait <= 0) d.state = 'investigate'; return; }
    if (d.state === 'investigate' || d.state === 'suspicious') {
      target = d.goal; speed = d.state === 'suspicious' ? S.dogWalk * 0.8 : S.dogRun * 0.75;
      if (d.state === 'suspicious' && s <= 0 && d.sus < 0.3) d.state = 'investigate';
    } else if (d.state === 'sniff') {
      d.wait -= dt; d.speed = 0; d.yaw += Math.sin(this.t * 2.3) * dt * 1.6;
      if (d.wait <= 0) { d.state = 'patrol'; d.path = []; }
      return;
    } else {
      const r = lv.dog.route[d.wp];
      if (Math.hypot(r[0] - d.x, r[1] - d.z) < 0.3) {
        d.wait -= dt; d.speed = 0;
        if (d.wait <= 0) { d.wp = (d.wp + 1) % lv.dog.route.length; d.wait = lv.dog.route[d.wp][2]; d.path = []; }
        return;
      }
      target = [r[0], r[1]];
    }
    if (!target) return;
    if (!d.path.length) {
      d.path = this.nav.path(d.x, d.z, target[0], target[1], d.y, 0);
      if (!d.path.length) d.path = [[target[0], target[1], 0]];
    }
    const wp = d.path[0], dx = wp[0] - d.x, dz = wp[1] - d.z, l = Math.hypot(dx, dz);
    if (l < 0.15) {
      d.path.shift();
      if (!d.path.length && (d.state === 'investigate' || d.state === 'suspicious')) {
        if (Math.hypot(target[0] - d.x, target[1] - d.z) < 0.6) { d.state = 'sniff'; d.wait = S.sniff; d.goal = null; }
      }
      return;
    }
    const v = Math.min(speed, l / dt);
    d.x += dx / l * v * dt; d.z += dz / l * v * dt; d.speed = v;
    let a = Math.atan2(dx, dz) - d.yaw; a = Math.atan2(Math.sin(a), Math.cos(a)); d.yaw += a * Math.min(1, dt * 8);
  }

  // ---------------- the girl ----------------
  private wakeKid() {
    const k = this.kid; k.state = 'awake'; k.awakeT = S.kidAwake; k.wake = 1; k.look = 0; this.stats.kidWoke++;
    this.events.push({ e: 'kidWake' });
  }
  private updateKid(dt: number) {
    const k = this.kid, kp = this.lv.kid;
    if (k.state === 'awake') {
      k.awakeT -= dt;
      // sits up and looks round the room: door, desk, the foot of the bed
      k.look = kp.yaw + Math.sin((S.kidAwake - k.awakeT) * 0.9) * 0.9;
      const s = this.sight(kp.x, kp.y + 0.45, kp.z + 0.3, k.look, S.kidFov, S.kidRange);
      const was = k.seen; k.seen = s > 0;
      if (s > 0) { k.sus = Math.min(1, k.sus + dt * S.spotRate * 1.3 * s); if (!was) { this.events.push({ e: 'spotted', who: 'kid' }); this.stats.spotted++; } }
      else { k.sus = Math.max(0, k.sus - dt * 0.3); if (was) this.events.push({ e: 'lost', who: 'kid' }); }
      if (k.sus >= 1) { this.catch('kid'); return; }
      if (k.awakeT <= 0) { k.state = 'sleep'; k.wake = 0.35; k.sus = 0; k.seen = false; this.events.push({ e: 'kidSleep' }); }
      return;
    }
    k.wake = Math.max(0, k.wake - dt * S.kidDecay);
    if (k.state === 'stir' && k.wake < 0.3) k.state = 'sleep';
  }

  private catch(by: 'dog' | 'kid') {
    if (this.phase !== 'play') return;
    this.phase = 'caught'; this.caughtBy = by; this.events.push({ e: 'caught', by });
  }

  /** 1..3 stars for a finished run */
  stars() {
    let s = 1;
    if (this.stats.spotted === 0) s++;
    if (this.stats.kidWoke === 0 && this.stats.squeaks === 0) s++;
    return s;
  }
}
