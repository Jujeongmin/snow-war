// Children who stayed up. Some deep lit front windows have a little clay doll of a child in them: idle, they fidget and peek; when
// Santa comes near they notice and bounce on their toes; wave at them (or laugh, or dance) and they wave back, the
// first time with a little cheer. They stand in the box between the window's glow and its glazing bars (build.ts).
// The dolls are sculpted once (clay.ts: blobs blended smoothly into one surface, colours and contact shade baked into the
// vertices) in a handful of looks, and every window clones one; geometry and materials are shared and never disposed.
import * as THREE from 'three';
import type { Win } from './build.ts';
import { rng } from './world.ts';
import { Clay, ell, cap, tor, surf, type D } from './clay.ts';

interface Kid {
  g: THREE.Group; arms: THREE.Group[]; w: Win; x: number; y: number; z: number;
  state: 'idle' | 'notice' | 'wave' | 'cheer'; t: number; greeted: boolean; ph: number; size: number; ready: boolean;
}

const PJ = [0xd8473a, 0x3d9a5c, 0x4a78d8, 0xf0b54a, 0xa070dc, 0x8fc0e6];
const HAIR = [0x4a2e1e, 0x7d4a28, 0xd99a48, 0x2a201c, 0xb4602f];
const SKIN = 0xffd9c2, CREAM = 0xfff4e6, PINK = 0xf27f8a;

/** one look: pyjama colour, hair colour, hairstyle (0 pigtails, 1 bobble hat, 2 tuft), hat colour */
type Look = { pj: number; hair: number; style: number; hat: number };

const sub = (a: D, b: D): D => (x, y, z) => Math.max(a(x, y, z), -b(x, y, z));

/** the head with hair (and hat): one sculpt. Head centre is the origin, as the old doll had it. */
function sculptHead(l: Look) {
  const c = new Clay([-0.24, -0.2, -0.22], [0.24, 0.42, 0.24], 0.0095);
  c.add(ell(0, 0, 0, 0.145, 0.135, 0.135), SKIN, 0.02, 0.008)
    .add(ell(0, -0.045, 0.06, 0.12, 0.085, 0.085), SKIN, 0.05, 0.008) // round chubby jaw
    .add(ell(0, -0.03, 0.133, 0.02, 0.017, 0.016), 0xffc9ae, 0.02, 0.006) // button nose
    .add(ell(0.142, -0.005, 0, 0.022, 0.034, 0.02), SKIN, 0.03, 0.006).add(ell(-0.142, -0.005, 0, 0.022, 0.034, 0.02), SKIN, 0.03, 0.006);
  // hair: a cap over the head with the face scooped out of its front, a little fringe falling on the forehead
  const capD = sub(ell(0, 0.03, -0.012, 0.158, 0.15, 0.152), ell(0, -0.075, 0.13, 0.15, 0.13, 0.13));
  c.add(capD, l.hair, 0.025, 0.006).add(ell(0.035, 0.085, 0.112, 0.06, 0.03, 0.03, -0.35), l.hair, 0.03, 0.006);
  if (l.style === 0) for (const sd of [-1, 1]) {
    c.add(ell(sd * 0.17, -0.01, -0.035, 0.052, 0.07, 0.052, sd * 0.35), l.hair, 0.035, 0.006)
      .add(ell(sd * 0.145, 0.045, -0.03, 0.022, 0.02, 0.022), 0xe8506e, 0.012, 0.004);
  } else if (l.style === 1) {
    c.add(cap([0, 0.1, -0.01], [-0.08, 0.32, -0.03], 0.15, 0.035), l.hat, 0.03, 0.006)
      .add(tor(0.095, 0.142, 0.036, { sy: 0.9 }), CREAM, 0.02, 0.006)
      .add(ell(-0.09, 0.345, -0.03, 0.048), CREAM, 0.02, 0.006);
  } else c.add(ell(0.02, 0.16, 0.04, 0.065, 0.035, 0.045, 0.45), l.hair, 0.04, 0.006);
  // painted: rosy cheeks, a little smile
  for (const sd of [-1, 1]) c.paint(ell(sd * 0.078, -0.048, 0.11, 0.036, 0.028, 0.05), PINK, 0.018);
  const smile: D = (x, y, z) => Math.max(Math.abs(Math.hypot(x, y + 0.045) - 0.036) - 0.007, y + 0.06, 0.1 - z);
  c.paint(smile, 0x7a2a2a, 0.004);
  return c.mesh([], 0.8);
}

/** body: a soft pear in pyjamas with a collar and two buttons (the window sill hides the legs) */
function sculptBody(l: Look) {
  const c = new Clay([-0.22, -0.62, -0.2], [0.22, -0.1, 0.2], 0.014);
  c.add(ell(0, -0.4, 0, 0.16, 0.2, 0.135), l.pj, 0.05, 0.01)
    .add(ell(0, -0.23, 0, 0.125, 0.085, 0.1), l.pj, 0.06, 0.01)
    .add(tor(-0.16, 0.075, 0.03, { sy: 0.8 }), CREAM, 0.03, 0.008);
  for (let b = 0; b < 2; b++) c.add(ell(0, -0.27 - b * 0.08, 0.118 + b * 0.012, 0.018, 0.018, 0.012), CREAM, 0.01, 0.005);
  return c.lift(1.1).mesh([], 0.8);
}

/** an arm pointing up from its shoulder pivot: sleeve, cuff, mitten hand */
function sculptArm(pj: number) {
  const c = new Clay([-0.09, -0.06, -0.09], [0.09, 0.33, 0.09], 0.01);
  c.add(cap([0, 0, 0], [0, 0.19, 0], 0.04, 0.035), pj, 0.02, 0.008)
    .add(tor(0.2, 0.038, 0.016), CREAM, 0.015, 0.005)
    .add(ell(0, 0.255, 0.004, 0.05, 0.056, 0.042), SKIN, 0.025, 0.006)
    .add(ell(0.035, 0.235, 0.02, 0.02, 0.026, 0.018, -0.5), SKIN, 0.02, 0.005);
  return c.lift(1.1).mesh([], 0.6);
}

export class Kids {
  list: Kid[] = [];
  constructor(scene: THREE.Scene, wins: Win[]) {
    const R = rng(2412);
    const byHouse = new Map<number, Win[]>();
    for (const w of wins) { const a = byHouse.get(w.house) ?? []; a.push(w); byHouse.set(w.house, a); }
    // A warm glow stands in for the room light falling on them from behind; felt for clothes and hair, smoother clay skin.
    const feltM = surf('felt', 0, 0.22), skinM = surf('coat', 0, 0.12);
    const beadM = new THREE.MeshStandardMaterial({ color: 0x1a1010, roughness: 0.15, metalness: 0.1 });
    const hiM = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const eyeG = new THREE.SphereGeometry(0.024, 12, 10).scale(1, 1.2, 0.6), hiG = new THREE.SphereGeometry(0.006, 6, 4);
    // a handful of looks, sculpted once
    const looks: Look[] = [];
    for (let i = 0; i < 6; i++) looks.push({ pj: PJ[i % PJ.length], hair: HAIR[(i * 3) % HAIR.length], style: i % 3, hat: PJ[(i + 2) % PJ.length] });
    // Sculpting all of them takes about half a second, so it runs one look per task after the town is up (the title
    // screen is showing then); each doll appears once its look is ready.
    const byLook: Kid[][] = looks.map(() => []);
    for (const [, ws] of byHouse) {
      if (R() > 0.55) continue;
      const w = ws[Math.floor(R() * ws.length)];
      const v = Math.floor(R() * looks.length);
      const g = new THREE.Group(); g.visible = false;
      const size = 1.0 + R() * 0.25;
      for (const sd of [-1, 1]) {
        const e = new THREE.Mesh(eyeG, beadM); e.position.set(sd * 0.05, -0.006, 0.128); g.add(e);
        const h = new THREE.Mesh(hiG, hiM); h.position.set(sd * 0.05 + 0.008, 0.006, 0.14); g.add(h);
      }
      const arms: THREE.Group[] = [];
      for (const s of [-1, 1]) {
        const a = new THREE.Group(); a.position.set(s * 0.13, -0.21, 0);
        a.rotation.z = s * 2.9; g.add(a); arms.push(a);
      }
      g.scale.setScalar(size);
      g.position.set(w.x + (R() - 0.5) * 0.12, w.y + 0.03, w.z);
      if (w.side < 0) g.rotation.y = Math.PI;
      scene.add(g);
      const kid: Kid = { g, arms, w, x: g.position.x, y: g.position.y, z: g.position.z, state: 'idle', t: R() * 5, greeted: false, ph: R() * 6, size, ready: false };
      this.list.push(kid); byLook[v].push(kid);
    }
    const armG = new Map<number, THREE.BufferGeometry>();
    const arm = (c: number) => { let g = armG.get(c); if (!g) { g = sculptArm(c); armG.set(c, g); } return g; };
    const bake = (v: number) => {
      if (v >= looks.length) return;
      const l = looks[v];
      if (byLook[v].length) {
        const head = sculptHead(l), body = sculptBody(l), a = arm(l.pj);
        for (const k of byLook[v]) {
          k.g.add(new THREE.Mesh(body, feltM), new THREE.Mesh(head, skinM));
          k.arms.forEach((p, i) => { const m = new THREE.Mesh(a, feltM); if (i === 0) m.scale.x = -1; p.add(m); });
          k.ready = true; k.g.visible = true;
        }
      }
      setTimeout(() => bake(v + 1), 0);
    };
    setTimeout(() => bake(0), 0);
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
      // about 24k triangles each: only the ones near enough to make out are drawn
      k.g.visible = k.ready && Math.abs(px - k.x) + Math.abs(pz - k.z) < 60;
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
