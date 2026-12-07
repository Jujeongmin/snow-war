// Children who stayed up. Some deep lit front windows have a little felt doll of a child in them: idle, they fidget and peek; when
// Santa comes near they notice and bounce on their toes; wave at them (or laugh, or dance) and they wave back, the
// first time with a little cheer. They stand in the box between the window's glow and its glazing bars (build.ts).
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
    // small felt dolls standing in the deep lit windows: pyjamas, a round face, hair or a bobble hat, bead eyes and
    // rosy cheeks. A little warm emissive stands in for the room light falling on them from behind.
    const mats = new Map<string, THREE.Material>();
    const felt = (c: number, sheen = 0.9) => {
      const k = 'f' + c + sheen; let m = mats.get(k);
      if (!m) { m = new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.92, sheen, sheenRoughness: 0.45, sheenColor: new THREE.Color(1, 0.85, 0.7), emissive: new THREE.Color(c).multiplyScalar(0.18) }); mats.set(k, m); }
      return m;
    };
    const skinM = new THREE.MeshStandardMaterial({ color: 0xffe2cf, roughness: 0.6, emissive: new THREE.Color(0xb86a40).multiplyScalar(0.42) });
    const beadM = new THREE.MeshStandardMaterial({ color: 0x1a1010, roughness: 0.2, metalness: 0.1 });
    const hiM = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const cheekM = new THREE.MeshStandardMaterial({ color: 0xf08a8a, roughness: 0.8, transparent: true, opacity: 0.75 });
    const S = (r: number, w = 16, h = 12) => new THREE.SphereGeometry(r, w, h);
    const headG = S(0.13, 20, 16), bodyG = new THREE.CapsuleGeometry(0.13, 0.16, 6, 14), collarG = new THREE.TorusGeometry(0.085, 0.025, 8, 18).rotateX(Math.PI / 2);
    const armG = new THREE.CapsuleGeometry(0.042, 0.17, 4, 8).translate(0, 0.13, 0), handG = S(0.048, 10, 8).translate(0, 0.25, 0);
    const eyeG = S(0.019, 10, 8), hiG = S(0.006, 6, 4), cheekG = S(0.03, 10, 6).scale(1, 0.6, 0.35), noseG = S(0.017, 8, 6);
    const mouthG = new THREE.TorusGeometry(0.022, 0.006, 5, 10, Math.PI).rotateZ(Math.PI);
    const PJ = [0xc8392f, 0x2f7d4a, 0x3a63c4, 0xe7a73a, 0x8f5ac8, 0xf2ece0];
    const HAIR = [0x3a2418, 0x6b3f22, 0xc9893e, 0x1c1614, 0xa0522d];
    const add = (p: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); p.add(o); return o; };
    for (const [, ws] of byHouse) {
      if (R() > 0.55) continue;
      const w = ws[Math.floor(R() * ws.length)];
      const g = new THREE.Group();
      const size = 1.0 + R() * 0.25;
      const pj = felt(PJ[Math.floor(R() * PJ.length)]), hairC = HAIR[Math.floor(R() * HAIR.length)], hair = felt(hairC, 0.6);
      add(g, bodyG, pj, 0, -0.33, 0).scale.set(1, 1, 0.85);
      add(g, collarG, felt(0xf4efe6), 0, -0.19, 0);
      // buttons down the front
      for (let b = 0; b < 2; b++) add(g, S(0.014, 8, 6), felt(0xf4efe6, 0.4), 0, -0.27 - b * 0.08, 0.11);
      const head = add(g, headG, skinM, 0, 0, 0); head.scale.set(1.08, 1, 1);
      // face, slightly below the middle of the head (reads as younger)
      for (const sd of [-1, 1]) {
        add(g, eyeG, beadM, sd * 0.045, -0.005, 0.118);
        add(g, hiG, hiM, sd * 0.045 + 0.006, 0.003, 0.135);
        add(g, cheekG, cheekM, sd * 0.078, -0.04, 0.1).rotation.y = sd * 0.5;
      }
      add(g, noseG, skinM, 0, -0.03, 0.13);
      add(g, mouthG, beadM, 0, -0.06, 0.122);
      // hair: a cap over the top and back, then one of: pigtails, a bobble hat, a fringe tuft
      const cap = add(g, S(0.138, 18, 12), hair, 0, 0.035, -0.02); cap.scale.set(1.1, 0.92, 1.02);
      const look = R();
      if (look < 0.33) for (const sd of [-1, 1]) { add(g, S(0.05, 10, 8), hair, sd * 0.15, 0.0, -0.02).scale.set(0.8, 1.2, 0.8); add(g, S(0.016, 8, 6), felt(0xd94a6a), sd * 0.13, 0.04, -0.02); }
      else if (look < 0.66) {
        const hatC = felt(PJ[Math.floor(R() * PJ.length)]);
        add(g, new THREE.ConeGeometry(0.13, 0.2, 14, 1, true).translate(0, 0.1, 0), hatC, 0, 0.09, -0.01).rotation.z = 0.25;
        add(g, new THREE.TorusGeometry(0.125, 0.03, 8, 20).rotateX(Math.PI / 2), felt(0xf4efe6), 0, 0.085, -0.01);
        add(g, S(0.04, 10, 8), felt(0xf4efe6), -0.05, 0.28, -0.01);
      } else add(g, S(0.05, 10, 8), hair, 0.03, 0.14, 0.07).scale.set(1.4, 0.6, 0.8);
      const arms: THREE.Group[] = [];
      for (const s of [-1, 1]) {
        const a = new THREE.Group(); a.position.set(s * 0.14, -0.22, 0);
        add(a, armG, pj); add(a, handG, skinM); add(a, new THREE.TorusGeometry(0.044, 0.014, 6, 12).rotateX(Math.PI / 2), felt(0xf4efe6), 0, 0.215, 0);
        a.rotation.z = s * 2.9; g.add(a); arms.push(a);
      }
      g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = false; });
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
