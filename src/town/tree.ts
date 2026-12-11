// The town tree in the middle block: a big felt pine that the whole town decorates. Every delivery in the town adds
// to the goal (board.ts); along the way lights come on one by one, and each goal reached (a level) hangs more baubles,
// puts more presents underneath and makes the star on top shine brighter. The level is kept on the server, so the
// tree a Santa comes back to tomorrow is the one the town left.
//
// The body is sculpted once from signed distances (treeBody.ts) in a worker, so it never holds up a frame.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { surf } from './clay.ts';
import { TIERS, lobes, phase, rimR, sculptTree, tierH, tierY, type TreeBody } from './treeBody.ts';
import type { Tree } from './net.ts';

const LIGHTS_PER = 14, MAX_LIGHTS = 210, BAUBLES_PER = 6, MAX_BAUBLES = 84, MAX_GIFTS = 18;
const LIGHT_COLS = [0xffd36a, 0xff6a5a, 0x7fd0ff, 0xb8ff8a, 0xffa6e0];
const BAUBLE_COLS = [0xc8342c, 0xe0b040, 0x3a7fd0, 0xf2efe6, 0x8a4fc0, 0x2f8f58];
const GIFT_COLS = [0xb8322a, 0x2f7d4a, 0xe2b04a, 0x3d6b8f, 0xf1e6cf, 0x8a5a9a];

/** the tree's fat five-point star, outer radius 0.75, centred on its thickness. puff rounds it up like a stuffed felt
 *  star (the close-up's); 0 is the town's crisp one */
export function starGeometry(puff = 0) {
  const sh = new THREE.Shape();
  for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.32 : 0.75; i ? sh.lineTo(Math.cos(a) * r, Math.sin(a) * r) : sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
  const sg = puff
    ? new THREE.ExtrudeGeometry(sh, { depth: 0.18 * puff, bevelEnabled: true, bevelSize: 0.1 * puff, bevelThickness: 0.16 * puff, bevelSegments: 8, bevelOffset: -0.1 * puff })
    : new THREE.ExtrudeGeometry(sh, { depth: 0.18, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 2 });
  return sg.translate(0, 0, -(puff ? 0.18 * puff : 0.18) / 2);
}

export class TownTree {
  root = new THREE.Group();
  private lights: THREE.InstancedMesh;
  private baubles: THREE.InstancedMesh;
  private gifts: THREE.InstancedMesh;
  private star: THREE.Mesh;
  private starM: THREE.MeshBasicMaterial;
  private lightCols: THREE.Color[] = [];
  private shown = { lights: 0, glow: 0 };
  private want = { lights: 0, lv: 0 };
  private flash = 0;
  private c = new THREE.Color();
  /** when set, decides whether the star is lit (else: lit from the first level) */
  starLit: boolean | null = null;

  constructor(scene: THREE.Scene, x: number, z: number) {
    this.root.position.set(x, 0, z);
    scene.add(this.root);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    // lights and baubles sit on the tiers' surface; placed now from the same shapes the body is sculpted from
    const tiers = Array.from({ length: TIERS }, (_, k) => k);
    const R = (() => { let v = 7; return () => { v = (v * 16807) % 2147483647; return v / 2147483647; }; })();
    const onSurface = (k: number, t: number, a: number, out: number) => {
      const y0 = tierY(k), h = tierH(k), y = y0 + t * h;
      const rr = rimR(k, t, a) + out;
      return p.set(Math.cos(a) * rr, y + 0.05, Math.sin(a) * rr);
    };
    const lightG = new THREE.SphereGeometry(0.12, 8, 6);
    this.lights = new THREE.InstancedMesh(lightG, new THREE.MeshBasicMaterial({ toneMapped: false }), MAX_LIGHTS);
    for (let i = 0; i < MAX_LIGHTS; i++) {
      // a spiral garland: from the bottom tier round and up
      const u = i / MAX_LIGHTS, k = Math.min(TIERS - 1, Math.floor(u * TIERS)), f = u * TIERS - k;
      onSurface(k, 0.12 + f * 0.62, u * Math.PI * 2 * 9 + R() * 0.2, 0.06);
      this.lights.setMatrixAt(i, m4.compose(p, q, s.setScalar(1)));
      const col = new THREE.Color(LIGHT_COLS[i % LIGHT_COLS.length]).multiplyScalar(2.2);
      this.lightCols.push(col); this.lights.setColorAt(i, col);
    }
    // (the order lights come on in: shuffled, so the first few are spread round the tree)
    const order = Array.from({ length: MAX_LIGHTS }, (_, i) => i).sort(() => R() - 0.5);
    const mats = order.map((i) => { const m = new THREE.Matrix4(); this.lights.getMatrixAt(i, m); return m; });
    mats.forEach((m, j) => this.lights.setMatrixAt(j, m));
    this.lightCols = order.map((i) => this.lightCols[i]);
    this.lights.computeBoundingSphere(); // with every instance counted: computed at count 0 it would cull them all
    this.lights.count = 0;
    this.root.add(this.lights);

    const bG = new THREE.SphereGeometry(0.2, 14, 10);
    this.baubles = new THREE.InstancedMesh(bG, new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0.15, emissive: 0x222018 }), MAX_BAUBLES);
    for (let i = 0; i < MAX_BAUBLES; i++) {
      const k = tiers[i % TIERS], a = R() * Math.PI * 2;
      onSurface(k, 0.06 + R() * 0.35, a, 0.12);
      p.y -= 0.12;
      this.baubles.setMatrixAt(i, m4.compose(p, q, s.setScalar(0.8 + R() * 0.5)));
      this.baubles.setColorAt(i, new THREE.Color(BAUBLE_COLS[i % BAUBLE_COLS.length]));
    }
    this.baubles.computeBoundingSphere(); // with every instance counted: computed at count 0 it would cull them all
    this.baubles.count = 0; this.baubles.castShadow = true;
    this.root.add(this.baubles);

    // a gold bead garland, there from the start: swags looped from bough tip to bough tip round every tier, sagging in
    // between (one instanced mesh)
    {
      const pts: THREE.Vector3[] = [];
      for (let k = 0; k < TIERS; k++) {
        const n = lobes(k), per = 11;
        for (let j = 0; j < n; j++) for (let b = 0; b < per; b++) {
          const f = b / per, a = ((j + f) * Math.PI * 2 + phase(k)) / n;
          pts.push(onSurface(k, 0.36 - 0.22 * Math.sin(Math.PI * f), a, 0.09).clone());
        }
      }
      const beads = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.075, 1), new THREE.MeshStandardMaterial({ color: 0xffd36a, roughness: 0.35, metalness: 0.25, emissive: 0x7a5410 }), pts.length);
      pts.forEach((v, i) => beads.setMatrixAt(i, m4.compose(v, q, s.setScalar(1))));
      beads.computeBoundingSphere();
      this.root.add(beads);
    }

    const gG = new RoundedBoxGeometry(1, 1, 1, 2, 0.08); // soft edges: a sharp box catches no light
    this.gifts = new THREE.InstancedMesh(gG, new THREE.MeshStandardMaterial({ roughness: 0.6 }), MAX_GIFTS);
    for (let i = 0; i < MAX_GIFTS; i++) {
      const a = (i / MAX_GIFTS) * Math.PI * 2 * 2.3 + R(), r = 3.3 + R() * 0.9 + (i % 3) * 0.25, w = 0.45 + R() * 0.45, hh = 0.35 + R() * 0.45;
      p.set(Math.cos(a) * r, hh / 2, Math.sin(a) * r);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), R() * 3);
      this.gifts.setMatrixAt(i, m4.compose(p, q, s.set(w, hh, w * (0.7 + R() * 0.5))));
      this.gifts.setColorAt(i, new THREE.Color(GIFT_COLS[i % GIFT_COLS.length]));
    }
    q.identity();
    this.gifts.computeBoundingSphere(); // with every instance counted: computed at count 0 it would cull them all
    this.gifts.count = 0; this.gifts.castShadow = true;
    this.root.add(this.gifts);

    // the star: a fat five-point star, gold; it glows brighter with every level
    const sg = starGeometry();
    this.starM = new THREE.MeshBasicMaterial({ color: 0xc8a040, toneMapped: false });
    this.star = new THREE.Mesh(sg, this.starM);
    this.star.position.y = tierY(TIERS - 1) + tierH(TIERS - 1) + 0.55;
    this.root.add(this.star);

    // the body
    this.sculpt();
  }

  /** the body: sculpted in a worker where there is one (it takes about a second), else here */
  private sculpt() {
    const done = (b: TreeBody) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(b.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(b.nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(b.col, 3));
      g.setIndex(new THREE.BufferAttribute(b.idx, 1));
      const m = new THREE.Mesh(g, surf('fur', 0, 0.06));
      m.castShadow = true; m.receiveShadow = true;
      this.root.add(m);
    };
    const here = () => setTimeout(() => done(sculptTree()), 400);
    if (typeof Worker === 'undefined') return here();
    try {
      const w = new Worker(new URL('./treeWorker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (e: MessageEvent<TreeBody>) => { done(e.data); w.terminate(); };
      w.onerror = () => { w.terminate(); here(); };
    } catch { here(); }
  }

  /** the town's tree now; `up` when it just went up a level (flash) */
  set(t: Tree, up = false) {
    const frac = t.goal > 0 ? Math.min(1, t.n / t.goal) : 0;
    this.want.lights = Math.min(MAX_LIGHTS, Math.floor((t.lv + frac) * LIGHTS_PER));
    this.want.lv = t.lv;
    this.baubles.count = Math.min(MAX_BAUBLES, t.lv * BAUBLES_PER);
    this.gifts.count = Math.min(MAX_GIFTS, t.lv * 2);
    if (up) this.flash = 1;
  }

  /** the star's height in the world, for fireworks */
  get top() { return this.root.position.y + this.star.position.y; }

  update(dt: number, time: number, cam: THREE.Camera) {
    // lights come on one at a time
    if (this.shown.lights < this.want.lights) this.shown.lights = Math.min(this.want.lights, this.shown.lights + dt * 20);
    else this.shown.lights = this.want.lights;
    const n = Math.floor(this.shown.lights);
    if (this.lights.count !== n) this.lights.count = n;
    // twinkle
    for (let i = 0; i < n; i++) {
      const tw = 0.55 + 0.45 * Math.sin(time * (1.3 + (i % 7) * 0.31) + i * 2.1);
      this.lights.setColorAt(i, this.c.copy(this.lightCols[i]).multiplyScalar(tw + this.flash * 1.5));
    }
    if (this.lights.instanceColor) this.lights.instanceColor.needsUpdate = true;
    // the star: dull gold until the first level, then brighter with each one, flaring on a new level
    const g = Math.min(1, this.want.lv / 6);
    this.shown.glow += (g - this.shown.glow) * Math.min(1, dt * 2);
    const k = (this.starLit ?? this.want.lv > 0) ? 1.2 + this.shown.glow * 1.6 + 0.25 * Math.sin(time * 2.2) : 0.75;
    this.starM.color.setRGB(1.0 * k + this.flash * 2, 0.78 * k + this.flash * 1.6, 0.32 * k + this.flash);
    // (the star faces the camera, turning a little: seen edge on it would be a sliver)
    this.star.quaternion.copy(cam.quaternion); this.star.rotateZ(Math.sin(time * 0.8) * 0.12);
    this.flash = Math.max(0, this.flash - dt * 0.7);
  }
}
