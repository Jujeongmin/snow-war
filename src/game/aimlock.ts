// Aim help for thumbs and sticks. An enemy near the crosshair (and in sight) becomes the target: the camera leans
// towards them, the throw goes where they will be when the ball arrives, and a bracket on screen shows who it is.
// With a mouse there is no lock: aiming stays the player's skill.
import * as THREE from 'three';
import { segment } from '../sim/map.ts';
import type { Obstacle } from '../sim/map.ts';
import { R, BALLS } from '../sim/rules.ts';
import type { Player } from '../sim/match.ts';
import type { ShoulderCam } from './camera.ts';

const PICK = 0.21;  // rad from the view direction to pick a new target (about 12 degrees)
const KEEP = 0.38;  // rad before a held target is let go
const RANGE = 34;

export class AimLock {
  target: Player | null = null;
  private el: HTMLElement;
  private v = new THREE.Vector3();
  constructor() {
    this.el = document.createElement('div'); this.el.id = 'lock';
    this.el.innerHTML = '<i></i><i></i><i></i><i></i>';
    document.body.appendChild(this.el);
  }

  /** pick or keep a target; call once a frame */
  update(on: boolean, cam: ShoulderCam, me: Player, players: Player[], obs: Obstacle[]) {
    if (!on || !me.alive) { this.target = null; return; }
    const o = cam.cam.position, f = cam.fwd(new THREE.Vector3());
    const angle = (q: Player) => {
      const v = this.v.set(q.x - o.x, q.y + 0.8 - o.y, q.z - o.z); const d = v.length();
      return d > RANGE ? 9 : v.normalize().angleTo(f);
    };
    const seen = (q: Player) => segment(obs, me.x, me.y + R.eye, me.z, q.x, q.y + 0.8, q.z) >= 1;
    const t = this.target;
    if (t && (!t.alive || t.team === me.team || angle(t) > KEEP || !seen(t))) this.target = null;
    let best: Player | null = this.target, ba = this.target ? angle(this.target) * 0.7 : PICK;
    for (const q of players) {
      if (q === me || q.team === me.team || !q.alive || q === this.target) continue;
      const a = angle(q); if (a < ba && seen(q)) { ba = a; best = q; }
    }
    this.target = best;
  }

  /** where to throw so the ball meets the target, given the throw speed it will leave with */
  lead(me: Player): number[] | null {
    const q = this.target; if (!q) return null;
    const def = BALLS[me.ball], c = me.charge >= 0 ? Math.min(1, me.charge / R.chargeTime) : 0;
    const v = def.speed[0] + (def.speed[1] - def.speed[0]) * c;
    let x = q.x, z = q.z;
    // two passes: the flight time depends on where the meeting point is
    for (let i = 0; i < 2; i++) {
      const tf = Math.min(1.2, Math.hypot(x - me.x, z - me.z) / v * 1.08);
      x = q.x + q.vx * tf; z = q.z + q.vz * tf;
    }
    return [x, q.y + 0.75, z];
  }

  /** turn the camera towards the meeting point: firmly while packing, gently otherwise */
  steer(cam: ShoulderCam, me: Player, dt: number, packing: boolean, strength: number) {
    const p = this.lead(me); if (!p) return;
    const o = cam.cam.position;
    let d = Math.atan2(p[0] - o.x, p[2] - o.z) - cam.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
    cam.yaw += d * Math.min(1, dt * (packing ? 9 : 2.5) * strength);
    const h = Math.hypot(p[0] - o.x, p[2] - o.z), want = Math.atan2(p[1] - o.y, h);
    if (packing) cam.pitch += (want - cam.pitch) * Math.min(1, dt * 5 * strength);
  }

  /** the bracket on screen */
  draw(camera: THREE.Camera, me: Player, show: boolean) {
    const q = this.target;
    if (!q || !show) { this.el.style.display = 'none'; return; }
    this.v.set(q.x, q.y + 0.75, q.z).project(camera);
    if (this.v.z > 1) { this.el.style.display = 'none'; return; }
    const x = (this.v.x * 0.5 + 0.5) * innerWidth, y = (-this.v.y * 0.5 + 0.5) * innerHeight;
    const d = Math.hypot(q.x - me.x, q.z - me.z), size = Math.max(34, Math.min(110, 900 / Math.max(d, 1)));
    this.el.style.display = 'block'; this.el.style.left = x + 'px'; this.el.style.top = y + 'px';
    this.el.style.width = this.el.style.height = size + 'px';
    this.el.className = me.charge >= R.chargeTime ? 'full' : me.charge >= 0 ? 'pack' : '';
  }
}
