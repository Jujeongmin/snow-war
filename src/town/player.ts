// Santa on foot: run, sprint, jump (with coyote time and a jump buffer), slide down snowy roofs, catch a ledge and
// pull up, fall. Collision is column-wise against the town's solids (world.ts): the body is a short cylinder, the
// feet stand on the highest surface within a step.
import type { Town, Solid } from './world.ts';
import { floorAt, surfaceAt, filled, slopeAt } from './world.ts';

export const P = {
  r: 0.34, h: 1.45, step: 0.45,
  walk: 4.6, sprint: 7.6, acc: 14, airAcc: 4.5, grav: 24, jump: 8.8,
  coyote: 0.13, buffer: 0.14,
  /** ledge catch: how far above the feet a ledge can be caught (from the air, or from the ground while running) */
  reachLo: 0.5, reachHi: 2.35, mantleT: 0.65,
  /** while climbing he first hangs with the edge this far above his feet (his hands on it), then pulls up */
  hangDrop: 0.68,
  /** roofs steeper than this are slippery */
  slip: 0.5,
};

export type Ev = { e: 'jump' } | { e: 'land'; v: number } | { e: 'mantle' } | { e: 'slide'; on: boolean } | { e: 'step'; loud: number };

export class Player {
  x = 0; y = 0; z = 0; vx = 0; vy = 0; vz = 0; yaw = 0;
  ground = true; air = 0; buffer = 0; sliding = false;
  surf: Solid | null = null;
  mantle: { t: number; x0: number; y0: number; z0: number; x1: number; y1: number; z1: number } | null = null;
  stepT = 0;
  events: Ev[] = [];
  /** catch ledges and pull up (off where climbing would give a player away), and the take-off speed of a jump */
  climb = true; jumpV = P.jump;
  /** walking and sprinting speed (the hunt makes kids quicker than santas) */
  walkV = P.walk; sprintV = P.sprint;
  private t: Town;
  constructor(t: Town) { this.t = t; }

  place(x: number, z: number, yaw = 0) { this.x = x; this.z = z; this.y = floorAt(this.t, x, z); this.vx = this.vy = this.vz = 0; this.yaw = yaw; this.ground = true; this.mantle = null; }

  private blocked(x: number, z: number, y: number) {
    const r = P.r;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2, sx = x + Math.cos(a) * r, sz = z + Math.sin(a) * r;
      if (filled(this.t, sx, sz, y + P.step, y + P.h)) return true;
    }
    return !!filled(this.t, x, z, y + P.step, y + P.h);
  }

  /** mx/my: stick (right, forward) in camera space; camYaw: the camera's heading */
  step(dt: number, mx: number, my: number, camYaw: number, sprint: boolean, jumpPressed: boolean) {
    const t = this.t;
    if (this.mantle) {
      const m = this.mantle; m.t += dt;
      const k = Math.min(1, m.t / P.mantleT);
      // a quick reach up till the hands are on the edge, a moment hanging there, the pull up, then over the edge
      const kf = Math.max(0, (k - 0.35) / 0.65);
      const e = (v: number) => v * v * (3 - 2 * v), c = (v: number) => Math.min(1, Math.max(0, v));
      const yHang = Math.max(m.y0, m.y1 - P.hangDrop);
      this.y = m.y0 + (yHang - m.y0) * e(c(k / 0.14)) + (m.y1 - yHang) * e(c((k - 0.24) / 0.38));
      this.x = m.x0 + (m.x1 - m.x0) * e(kf); this.z = m.z0 + (m.z1 - m.z0) * e(kf);
      if (k >= 1) { this.mantle = null; this.ground = true; this.vy = 0; this.vx *= 0.3; this.vz *= 0.3; this.surf = surfaceAt(t, this.x, this.z, this.y + 0.05); }
      return;
    }
    const fx = Math.sin(camYaw), fz = Math.cos(camYaw), rx = -Math.cos(camYaw), rz = Math.sin(camYaw);
    let dx = rx * mx + fx * my, dz = rz * mx + fz * my;
    const dl = Math.hypot(dx, dz); if (dl > 1) { dx /= dl; dz /= dl; }
    const want = Math.min(1, dl);
    if (want > 0.1) { const ty = Math.atan2(dx, dz); let a = ty - this.yaw; a = Math.atan2(Math.sin(a), Math.cos(a)); this.yaw += a * Math.min(1, dt * (this.ground ? 12 : 5)); }

    // slope under the feet
    const [gx, gz] = this.ground ? slopeAt(this.surf, this.x, this.z) : [0, 0];
    const steep = Math.hypot(gx, gz);
    const slippery = steep > P.slip;
    let speed = sprint ? this.sprintV : this.walkV;
    if (slippery) {
      // uphill is hard work, downhill runs away with you
      const along = (dx * gx + dz * gz) / Math.max(steep, 1e-6); // +1 = downhill
      speed *= along < 0 ? 0.62 : 1.05;
    }
    const tx = dx * speed * want, tz = dz * speed * want;
    const acc = this.ground ? (slippery ? P.acc * 0.35 : P.acc) : P.airAcc;
    this.vx += (tx - this.vx) * Math.min(1, acc * dt); this.vz += (tz - this.vz) * Math.min(1, acc * dt);
    if (this.ground && slippery) {
      const s = P.grav * (steep / Math.sqrt(1 + steep * steep)) * 0.42;
      this.vx += (gx / steep) * s * dt; this.vz += (gz / steep) * s * dt;
    }
    const hv = Math.hypot(this.vx, this.vz);
    const slideNow = this.ground && slippery && hv > 3.2 && (this.vx * gx + this.vz * gz) > 0;
    if (slideNow !== this.sliding) { this.sliding = slideNow; this.events.push({ e: 'slide', on: slideNow }); }

    // jump (buffered, with coyote time after leaving an edge)
    if (jumpPressed) this.buffer = P.buffer; else this.buffer = Math.max(0, this.buffer - dt);
    this.air = this.ground ? 0 : this.air + dt;
    if (this.buffer > 0 && (this.ground || this.air < P.coyote)) {
      this.vy = this.jumpV + Math.min(1.2, hv * 0.08); this.ground = false; this.air = P.coyote; this.buffer = 0;
      this.events.push({ e: 'jump' });
    }

    // horizontal move with wall sliding
    const nx = this.x + this.vx * dt, nz = this.z + this.vz * dt;
    if (!this.blocked(nx, nz, this.y)) { this.x = nx; this.z = nz; }
    else {
      // a ledge ahead within reach: catch it and pull up
      if (this.climb && this.tryMantle(dx || Math.sin(this.yaw), dz || Math.cos(this.yaw), want)) return;
      if (!this.blocked(nx, this.z, this.y)) { this.x = nx; this.vz *= 0.5; }
      else if (!this.blocked(this.x, nz, this.y)) { this.z = nz; this.vx *= 0.5; }
      else { this.vx = 0; this.vz = 0; }
    }

    // vertical
    if (!this.ground) {
      this.vy -= P.grav * dt;
      if (this.vy > 0 && filled(t, this.x, this.z, this.y + P.h - 0.05, this.y + P.h + 0.05)) this.vy = 0; // head under an eave
      this.y += this.vy * dt;
      const fl = floorAt(t, this.x, this.z, this.y + 0.25);
      if (this.y <= fl && this.vy <= 0) {
        this.events.push({ e: 'land', v: -this.vy });
        this.y = fl; this.vy = 0; this.ground = true; this.surf = surfaceAt(t, this.x, this.z, fl + 0.01);
      }
    } else {
      const fl = floorAt(t, this.x, this.z, this.y + P.step);
      if (fl < this.y - 0.4) { this.ground = false; this.vy = Math.min(0, this.vy); this.air = 0; }
      else { this.y = fl; this.surf = surfaceAt(t, this.x, this.z, fl + 0.01); }
      // footsteps
      if (hv > 0.5) { this.stepT -= dt * hv / 1.25; if (this.stepT <= 0) { this.stepT = 1; this.events.push({ e: 'step', loud: hv / P.sprint }); } }
    }
  }

  private tryMantle(dx: number, dz: number, want: number) {
    if (want < 0.3) return false;
    const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    for (const reach of [P.r + 0.25, P.r + 0.5]) {
      const px = this.x + dx * reach, pz = this.z + dz * reach;
      const top = floorAt(this.t, px, pz, this.y + P.reachHi);
      const rise = top - this.y;
      if (rise < P.reachLo || rise > P.reachHi) continue;
      if (this.ground && rise > 1.1) continue; // from standing only low ledges; jump for the high ones
      if (filled(this.t, px, pz, top + 0.05, top + P.h)) continue;
      const ex = this.x + dx * (reach + 0.3), ez = this.z + dz * (reach + 0.3);
      const ey = floorAt(this.t, ex, ez, top + 0.4);
      this.mantle = { t: 0, x0: this.x, y0: this.y, z0: this.z, x1: ex, y1: Math.max(ey, top), z1: ez };
      this.vy = 0; this.ground = false;
      this.events.push({ e: 'mantle' });
      return true;
    }
    return false;
  }
}
