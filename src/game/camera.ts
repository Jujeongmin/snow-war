// Over-the-shoulder camera: orbits the player with yaw / pitch from the mouse or stick, sits right of the head,
// pulls in while packing a snowball, and never goes through walls or under the snow. Also finds what the crosshair
// points at.
import * as THREE from 'three';
import { segment, groundAt, groundHit } from '../sim/map.ts';
import type { Obstacle, Hill } from '../sim/map.ts';
import { R } from '../sim/rules.ts';
import type { Player } from '../sim/match.ts';

export interface AimHit { point: number[]; player: Player | null; dist: number }

export class ShoulderCam {
  yaw = 0; pitch = 0.08; dist = 3.4; side = 0.7;
  zoom = 0; shake = 0; kick = 0;
  readonly cam: THREE.PerspectiveCamera;
  private pos = new THREE.Vector3(); private pivot = new THREE.Vector3(); private ready = false;
  sens = 0.0024;
  /** the hills of the arena in play (the camera stays above them and the aim stops at them) */
  land: { hills: Hill[] } = { hills: [] };
  constructor(cam: THREE.PerspectiveCamera) { this.cam = cam; }

  look(dx: number, dy: number) {
    this.yaw -= dx * this.sens; this.pitch -= dy * this.sens * 0.9;
    this.pitch = Math.max(-0.75, Math.min(0.95, this.pitch));
  }
  /** forward direction (where the crosshair points) */
  fwd(out = new THREE.Vector3()) { const c = Math.cos(this.pitch); return out.set(Math.sin(this.yaw) * c, Math.sin(this.pitch), Math.cos(this.yaw) * c); }
  /** camera-relative move -> world (x = right, y = forward) */
  moveDir(x: number, y: number): [number, number] {
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), rx = -fz, rz = fx;
    return [fx * y + rx * x, fz * y + rz * x];
  }
  snap(p: { x: number; y: number; z: number }, yaw: number) { this.yaw = yaw; this.pitch = 0.08; this.ready = false; this.update(0, p, [], false); }

  update(dt: number, p: { x: number; y: number; z: number }, obs: Obstacle[], aiming: boolean) {
    // the pivot follows the body smoothly in height (jumps), tightly sideways
    const ty = p.y + 1.25;
    if (!this.ready) this.pivot.set(p.x, ty, p.z);
    else { this.pivot.x = p.x; this.pivot.z = p.z; this.pivot.y += (ty - this.pivot.y) * Math.min(1, dt * 12); }
    this.zoom += ((aiming ? 1 : 0) - this.zoom) * Math.min(1, dt * 8);
    const dist = this.dist - this.zoom * 0.9, side = this.side + this.zoom * 0.1;
    const f = this.fwd(new THREE.Vector3());
    const rx = -Math.cos(this.yaw), rz = Math.sin(this.yaw);
    const want = new THREE.Vector3(this.pivot.x - f.x * dist + rx * side, this.pivot.y - f.y * dist + 0.15, this.pivot.z - f.z * dist + rz * side);
    // pull in if a wall or a hill is between the head and the camera
    const t = Math.min(segment(obs, this.pivot.x, this.pivot.y, this.pivot.z, want.x, want.y, want.z, 0.25),
      groundHit(this.land, this.pivot.x, this.pivot.y - 0.3, this.pivot.z, want.x, want.y - 0.3, want.z));
    if (t < 1) want.lerpVectors(this.pivot, want, Math.max(0.15, t - 0.05));
    want.y = Math.max(want.y, groundAt(this.land, want.x, want.z) + 0.35);
    if (!this.ready) { this.pos.copy(want); this.ready = true; }
    else this.pos.lerp(want, Math.min(1, dt * 22));
    this.cam.position.copy(this.pos);
    if (this.shake > 0) {
      const s = this.shake * 0.12; this.cam.position.x += (Math.random() - 0.5) * s; this.cam.position.y += (Math.random() - 0.5) * s;
      this.shake = Math.max(0, this.shake - dt * 3);
    }
    this.kick = Math.max(0, this.kick - dt * 6);
    const look = this.cam.position.clone().addScaledVector(f, 10); look.y += this.kick * 0.25;
    this.cam.lookAt(look);
    const fov = 64 - this.zoom * 8; if (Math.abs(this.cam.fov - fov) > 0.05) { this.cam.fov = fov; this.cam.updateProjectionMatrix(); }
  }

  /** what the crosshair points at: the first obstacle, enemy or ground along the view ray (max 70 m) */
  aim(obs: Obstacle[], players: Player[], me: Player): AimHit {
    const o = this.cam.position, f = this.fwd(new THREE.Vector3());
    const L = 70;
    const ex = o.x + f.x * L, ey = o.y + f.y * L, ez = o.z + f.z * L;
    let t = Math.min(segment(obs, o.x, o.y, o.z, ex, ey, ez), groundHit(this.land, o.x, o.y, o.z, ex, ey, ez)) * L;
    let hitP: Player | null = null;
    for (const q of players) {
      if (q === me || !q.alive || q.team === me.team) continue;
      // ray vs upright capsule: closest approach to the body axis
      const cx = q.x - o.x, cz = q.z - o.z, along = cx * f.x + cz * f.z, h2 = f.x * f.x + f.z * f.z;
      const s = h2 > 1e-6 ? along / h2 : 0; if (s <= 0 || s >= t) continue;
      const px = o.x + f.x * s - q.x, pz = o.z + f.z * s - q.z, py = o.y + f.y * s;
      if (Math.hypot(px, pz) < R.radius + 0.05 && py > q.y && py < q.y + R.height) { t = s; hitP = q; }
    }
    // never aim at a point behind the player's own body (camera is behind the shoulder)
    t = Math.max(t, this.dist + 0.8);
    return { point: [o.x + f.x * t, o.y + f.y * t, o.z + f.z * t], player: hitP, dist: t };
  }

  /** small pull of the aim towards an enemy near the crosshair (touch and gamepad) */
  assist(players: Player[], me: Player, dt: number, strength: number) {
    const o = this.cam.position, f = this.fwd(new THREE.Vector3());
    let best: Player | null = null, ba = 0.07;
    for (const q of players) {
      if (q.team === me.team || !q.alive) continue;
      const v = new THREE.Vector3(q.x - o.x, q.y + 0.8 - o.y, q.z - o.z); const d = v.length(); if (d > 35) continue;
      const a = v.normalize().angleTo(f); if (a < ba) { ba = a; best = q; }
    }
    if (!best) return;
    const want = Math.atan2(best.x - o.x, best.z - o.z);
    let d = want - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
    this.yaw += d * Math.min(1, dt * 6 * strength);
  }
}
