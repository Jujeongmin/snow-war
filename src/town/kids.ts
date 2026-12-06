// Children who stayed up. A few lit front windows have a small silhouette in them: idle, they fidget and peek; when
// Santa comes near they notice and bounce on their toes; wave at them (or laugh, or dance) and they wave back, the
// first time with a little cheer. Flat shapes pressed between the window's glow and its glazing bars.
import * as THREE from 'three';
import type { Win } from './build.ts';
import { rng } from './world.ts';

interface Kid {
  g: THREE.Group; arms: THREE.Group[]; w: Win; x: number; y: number; z: number;
  state: 'idle' | 'notice' | 'wave' | 'cheer'; t: number; greeted: boolean; ph: number; size: number;
}

export class Kids {
  list: Kid[] = [];
  constructor(scene: THREE.Scene, wins: Win[]) {
    const R = rng(2412);
    const byHouse = new Map<number, Win[]>();
    for (const w of wins) { const a = byHouse.get(w.house) ?? []; a.push(w); byHouse.set(w.house, a); }
    const mat = new THREE.MeshBasicMaterial({ color: 0x2b1a12, fog: true });
    const flat = (geo: THREE.BufferGeometry) => geo.scale(1, 1, 0.08);
    const headG = flat(new THREE.SphereGeometry(0.12, 14, 10));
    const bodyG = flat(new THREE.CapsuleGeometry(0.13, 0.18, 4, 10));
    const armG = flat(new THREE.CapsuleGeometry(0.04, 0.24, 3, 6)).translate(0, 0.16, 0);
    const hairG = flat(new THREE.SphereGeometry(0.05, 8, 6));
    for (const [, ws] of byHouse) {
      if (R() > 0.45) continue;
      const w = ws[Math.floor(R() * ws.length)];
      const g = new THREE.Group();
      const size = 1.05 + R() * 0.2;
      const body = new THREE.Mesh(bodyG, mat); body.position.y = -0.33; g.add(body);
      const head = new THREE.Mesh(headG, mat); head.position.y = 0.0; g.add(head);
      // a bit of character: pigtails, a bobble hat or a tuft
      const look = R();
      if (look < 0.33) for (const s of [-1, 1]) { const h = new THREE.Mesh(hairG, mat); h.position.set(s * 0.13, 0.02, 0); g.add(h); }
      else if (look < 0.66) { const h = new THREE.Mesh(hairG, mat); h.position.set(0, 0.15, 0); h.scale.setScalar(1.3); g.add(h); }
      const arms: THREE.Group[] = [];
      for (const s of [-1, 1]) { const a = new THREE.Group(); a.position.set(s * 0.13, -0.22, 0); a.add(new THREE.Mesh(armG, mat)); a.rotation.z = s * 2.9; g.add(a); arms.push(a); }
      g.scale.setScalar(size);
      g.position.set(w.x + (R() - 0.5) * 0.12, w.y + 0.03, w.z);
      if (w.side < 0) g.rotation.y = Math.PI;
      scene.add(g);
      this.list.push({ g, arms, w, x: g.position.x, y: g.position.y, z: g.position.z, state: 'idle', t: R() * 5, greeted: false, ph: R() * 6, size });
    }
  }
  reset() { for (const k of this.list) { k.greeted = false; k.state = 'idle'; } }
  /** a child nearby who has seen Santa and not been greeted yet (for the prompt) */
  watching() { return this.list.find((k) => k.state === 'notice' && !k.greeted) ?? null; }
  /** Santa greets: everyone who can see him waves back; returns the kids greeted for the first time */
  greet(px: number, py: number, pz: number) {
    const fresh: Kid[] = [];
    for (const k of this.list) {
      if (!this.sees(k, px, py, pz)) continue;
      if (!k.greeted) fresh.push(k);
      k.greeted = true; k.state = 'wave'; k.t = 0;
    }
    return fresh;
  }
  private sees(k: Kid, px: number, py: number, pz: number) {
    const dx = px - k.x, dz = pz - k.z, d = Math.hypot(dx, dz);
    return d < 18 && py - k.y < 12 && dz * k.w.side > -1;
  }
  update(dt: number, time: number, px: number, py: number, pz: number) {
    for (const k of this.list) {
      k.t += dt;
      const near = this.sees(k, px, py, pz);
      if (k.state === 'idle' && near) { k.state = 'notice'; k.t = 0; }
      if (k.state === 'notice' && !near) { k.state = 'idle'; k.t = 0; }
      if (k.state === 'wave' && k.t > 2.8) { k.state = 'cheer'; k.t = 0; }
      if (k.state === 'cheer' && k.t > 1.4) { k.state = near ? 'notice' : 'idle'; k.t = 0; }
      const [l, r] = k.arms;
      let bob = 0, la = 2.9, ra = -2.9, lean = 0;
      if (k.state === 'idle') {
        // a slow fidget, now and then ducking out of sight
        bob = Math.sin(time * 0.7 + k.ph) * 0.02 - Math.max(0, Math.sin(time * 0.23 + k.ph)) ** 6 * 0.35;
        lean = Math.sin(time * 0.5 + k.ph) * 0.06;
      } else if (k.state === 'notice') {
        // on tiptoe, hands on the glass
        bob = Math.abs(Math.sin(time * 7 + k.ph)) * 0.05; la = 1.0; ra = -1.0;
      } else if (k.state === 'wave') {
        ra = -0.55 + Math.sin(time * 12 + k.ph) * 0.45;
        bob = Math.abs(Math.sin(time * 6)) * 0.03;
      } else {
        la = 0.35 + Math.sin(time * 14) * 0.15; ra = -0.35 - Math.sin(time * 14) * 0.15;
        bob = Math.abs(Math.sin(time * 9)) * 0.09;
      }
      // arms hang down near +-pi (the arm points up from its shoulder pivot); turning toward 0 raises them
      l.rotation.z += (la - l.rotation.z) * Math.min(1, dt * 12);
      r.rotation.z += (ra - r.rotation.z) * Math.min(1, dt * 12);
      k.g.position.y = k.y + bob * k.size; k.g.rotation.z = lean;
    }
  }
}
