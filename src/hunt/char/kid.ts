// kid.ts — the kids who hunt for the real Santa. Clay-sculpted like the plush Santa (knit beanie with a big pom,
// quilted puffer coat, felt mittens, fur-cuffed boots, knit scarf), three looks with different silhouettes:
// 0 = plain beanie, 1 = ear flaps with tassel poms, 2 = pigtails.
// Arms and legs are their own clay blobs; after meshing they are moved into pivot groups (shoulder, hip) so KidAnim can
// swing them. Each look is sculpted once and cached; every kid is a clone(), so geometry, materials and textures are
// shared and must never be disposed per kid (only the clone's groups go away with scene.remove).
import * as THREE from "three";
import { cap, type Clay, ell, fluff, mir, tor } from "../../town/clay.ts";
import { brow, Build, cheeks, eyes, face, grin, scarf, type Style } from "./build.ts";

export type KidLook = { coat: number; beanie: number; pom: number; scarf: [number, number]; hair: number; mitt: number; pants: number; boot: number; iris: string; deep: string; key: string; style: 0 | 1 | 2 };
export const KID_LOOKS: KidLook[] = [
  { coat: 0x4f9ef0, beanie: 0xf0584a, pom: 0xfff6ec, scarf: [0xffcf45, 0xfff1d6], hair: 0x6e4226, mitt: 0xf0584a, pants: 0x46527e, boot: 0x8a5634, iris: "#6a8fd8", deep: "#20306a", key: "kidA", style: 0 },
  { coat: 0x48c47e, beanie: 0xffc94a, pom: 0xff6a5a, scarf: [0xe8463c, 0xfff1d6], hair: 0x2e2420, mitt: 0xffc94a, pants: 0x5a4a6e, boot: 0x6e4630, iris: "#8a5a34", deep: "#3a1e10", key: "kidB", style: 1 },
  { coat: 0xb478ee, beanie: 0x5ad2cc, pom: 0xfff6ec, scarf: [0xff8fbc, 0xffffff], hair: 0xe0a85a, mitt: 0x5ad2cc, pants: 0x46527e, boot: 0x9a6038, iris: "#3f9a6a", deep: "#164a2e", key: "kidC", style: 2 },
];
/** shoulder and hip pivots in sculpt space (soles at y = 0, front +z, character's left = +x) */
export const PIVOT = { arm: [0.34, 0.74, 0.02], leg: [0.17, 0.33, 0.0] };
/** sculpt height is about 2.3; in the town a kid stands this tall (the plush Santa is 1.5) */
export const KID_HEIGHT = 1.3;
type Limbs = { armL: Clay[]; armR: Clay[]; legL: Clay[]; legR: Clay[] };

function sculpt(b: Build, L: KidLook): Limbs {
  const { d } = b, fy = d.ey;
  // body (puffer coat) + the head core the hair colours
  const c = b.clay("coat", [-0.75, 0.12, -0.7], [0.75, 1.95, 0.75], 0.026);
  c.add(ell(0, 0.53, 0, 0.45, 0.44, 0.4), L.coat).add(cap([0, 0.3, 0], [0, 0.75, 0], 0.43, 0.36), L.coat, 0.08);
  c.add(ell(0, d.hy, -0.02, 0.55, 0.5, 0.45), L.hair, 0.09);
  c.add(mir(ell(d.hr[0] * 0.78, d.hy - 0.06, -0.04, 0.12, 0.24, 0.26, -0.1)), L.hair, 0.14); // side hair, one blob with the head
  for (const y of [0.42, 0.62]) c.add(tor(y, 0.43 - (y - 0.42) * 0.25, 0.035, { ez: 0.9 }), L.coat, 0.03); // quilting
  c.paint((x, _y, z) => Math.max(Math.abs(x) - 0.012, -z), 0x2c3346, 0.006); // zip
  c.cut((_, y) => y - 0.22, 0.02);
  // face
  const f = b.clay("skin", [-1, 0.6, -0.3], [1, 1.85, 0.85], 0.022);
  f.add(ell(0, fy - 0.01, d.hr[2] * 0.4, d.hr[0] * 0.75, d.hr[1] * 0.74, d.hr[2] * 0.64), 0xffd6b8); // 볼은 덩어리 없이 face() 의 볼터치로만
  const nz = b.hit(0, fy - d.es * 1.05, [f.dist]).p.z;
  f.add(ell(0, fy - d.es * 1.05, nz, 0.045, 0.04, 0.045), 0xf8a890, 0.03, 0.02);
  // fringe under the beanie
  const h = b.clay("fur", [-0.9, 0.85, -0.85], [0.9, 1.6, 0.85], 0.024), y2 = d.hy + d.hr[1] * 0.3;
  for (const [x, r] of [[-0.55, 0.12], [-0.22, 0.13], [0.12, 0.135], [0.45, 0.12]]) h.add(ell(x * d.hr[0], y2 - Math.abs(x) * 0.05, d.hr[2] * (0.9 - Math.abs(x) * 0.3), r, r * 1.05, 0.08, -x * 0.6), L.hair, 0.03);
  h.cut((_, y) => d.hy + d.hr[1] * 0.42 - y, 0.02);
  eyes(b, { iris: L.iris, deep: L.deep, ds: [f.dist] });
  face(b, L.key, 0, fy - d.es * 0.6, d.hr[0] * 1.6, d.hr[0] * 1.4, (x) => { cheeks(x, 172, 300, 80, "255,90,80"); grin(x, 256, 322, 48, 50); brow(x, 112, 92, 30, "#5a3420", 9, 11); }, [f.dist]);
  // knit beanie: dome + folded cuff + big pom (the silhouette)
  const by = d.hy + d.hr[1] * 0.4, bn = b.clay("knit", [-0.85, by - 0.2, -0.8], [0.85, 2.15, 0.8], 0.025);
  bn.add(ell(0, d.hy + 0.16, -0.03, d.hr[0] * 1.0, d.hr[1] * 1.0, d.hr[2] * 1.03), L.beanie).cut((_, y) => y - (by - 0.02), 0.02);
  bn.add(tor(by + 0.02, d.hr[0] * 0.97, 0.1, { ez: d.hr[2] / d.hr[0] * 1.02, sy: 1.25 }), L.beanie, 0.03);
  bn.paint((_, y) => Math.abs(y - (by + 0.03)) - 0.035, 0xffffff, 0.01);
  const pom = b.clay("fur", [-0.4, 1.72, -0.4], [0.4, 2.35, 0.4], 0.022, 0.045);
  pom.add(fluff(ell(0.02, d.hy + 0.16 + d.hr[1] * 1.02 + 0.1, -0.04, 0.22, 0.2, 0.22), 0.03, 12), L.pom);
  b.bald.push(bn.dist);
  if (L.style === 1) {
    const ef = b.clay("knit", [-0.8, by - 0.45, -0.4], [0.8, by + 0.15, 0.35], 0.022);
    ef.add(mir(ell(d.hr[0] * 0.93, by - 0.14, -0.02, 0.1, 0.2, 0.17)), L.beanie);
    ef.paint((_, y) => Math.abs(y - (by - 0.2)) - 0.025, 0xffffff, 0.01);
    const tp = b.clay("fur", [-0.8, by - 0.75, -0.3], [0.8, by - 0.2, 0.3], 0.02, 0.03);
    tp.add(mir(fluff(ell(d.hr[0] * 0.95, by - 0.55, 0.0, 0.07, 0.07, 0.07), 0.02, 12)), L.pom);
    const st = b.clay("knit", [-0.8, by - 0.6, -0.2], [0.8, by - 0.2, 0.2], 0.018);
    st.add(mir(cap([d.hr[0] * 0.94, by - 0.3, -0.01], [d.hr[0] * 0.95, by - 0.5, 0.0], 0.022, 0.022)), L.beanie);
  } else if (L.style === 2) {
    const pt = b.clay("fur", [-1.0, d.hy - 0.45, -0.45], [1.0, d.hy + 0.2, 0.25], 0.022, 0.028);
    pt.add(mir(fluff(cap([d.hr[0] * 0.9, d.hy - 0.08, -0.12], [d.hr[0] * 1.18, d.hy - 0.3, -0.16], 0.1, 0.075), 0.02, 12)), L.hair);
    const tie = b.clay("felt", [-0.9, d.hy - 0.25, -0.35], [0.9, d.hy + 0.1, 0.1], 0.018);
    tie.add(mir(ell(d.hr[0] * 0.92, d.hy - 0.08, -0.12, 0.05, 0.06, 0.06)), L.scarf[0]);
  }
  scarf(b, L.scarf[0], L.scarf[1]);
  // arms (sleeve + mitten), left and right apart
  const [ax, ay, hx, hy] = [PIVOT.arm[0], PIVOT.arm[1], 0.55, 0.43];
  const arm = (k: number) => {
    const a = b.clay("coat", [k > 0 ? 0.1 : -0.8, 0.2, -0.4], [k > 0 ? 0.8 : -0.1, 0.95, 0.5], 0.024);
    a.add(cap([k * ax, ay, 0.02], [k * hx, hy, 0.07], 0.135, 0.12), L.coat);
    const m = b.clay("felt", [k > 0 ? 0.25 : -0.85, 0.1, -0.35], [k > 0 ? 0.85 : -0.25, 0.65, 0.5], 0.02);
    m.add(ell(k * (hx + 0.04), hy - 0.08, 0.09, 0.12, 0.135, 0.115), L.mitt).add(ell(k * (hx - 0.05), hy - 0.06, 0.16, 0.05, 0.075, 0.05, -k * 0.5), L.mitt, 0.035);
    m.add(cap([k * (hx - 0.012), hy + 0.02, 0.066], [k * (hx + 0.02), hy - 0.03, 0.074], 0.125, 0.12), L.mitt, 0.02); // mitten cuff: thin band hugging the sleeve end, along the arm
    m.paint((x, y) => Math.abs((k * x - hx) * 0.56 - (y - hy) * 0.82) - 0.012, 0xffffff, 0.006); // one white stripe on the cuff
    return [a, m];
  };
  // legs (trousers + fur-cuffed boots)
  const leg = (k: number) => {
    const p = b.clay("felt", [k > 0 ? -0.05 : -0.45, 0.0, -0.35], [k > 0 ? 0.45 : 0.05, 0.5, 0.45], 0.022);
    p.add(cap([k * PIVOT.leg[0], 0.36, 0.0], [k * PIVOT.leg[0], 0.2, 0.02], 0.15, 0.14), L.pants);
    const bt = b.clay("boot", [k > 0 ? -0.05 : -0.45, -0.05, -0.35], [k > 0 ? 0.45 : 0.05, 0.4, 0.5], 0.02);
    bt.add(ell(k * PIVOT.leg[0], 0.1, 0.09, 0.165, 0.11, 0.235), L.boot).add(cap([k * PIVOT.leg[0], 0.12, 0.01], [k * PIVOT.leg[0], 0.25, 0.01], 0.15, 0.155), L.boot, 0.06);
    bt.paint((_, y) => y - 0.035, 0x5a3a26, 0.006).cut((_, y) => y, 0.005);
    const cuff = b.clay("fur", [k > 0 ? -0.08 : -0.48, 0.15, -0.38], [k > 0 ? 0.48 : 0.08, 0.42, 0.42], 0.022, 0.03);
    cuff.add(fluff(tor(0.27, 0.15, 0.055, { x: k * PIVOT.leg[0], z: 0.01 }), 0.02, 13), 0xfff4e6);
    return [p, bt, cuff];
  };
  return { armL: arm(1), armR: arm(-1), legL: leg(1), legR: leg(-1) };
}

/** game-distance quality: 4 fur shells, 1.5x coarser mesh (about 56k triangles, ~250 ms per look) */
const GAME: Style = { body: "chibi", fur: true, eye: 2, layers: 4, coarse: 1.5 };
const cache = new Map<number, THREE.Group>();

/** the rigged template for one look: root > body > (meshes, armL, armR, legL, legR pivot groups). Sculpts on first use. */
function template(look: number): THREE.Group {
  let t = cache.get(look);
  if (t) return t;
  const b = new Build(GAME), limbs = sculpt(b, KID_LOOKS[look]), g = b.finish();
  const body = new THREE.Group(); body.name = "body";
  for (const key of ["armL", "armR", "legL", "legR"] as const) {
    const k = key.endsWith("L") ? 1 : -1, p = key.startsWith("arm") ? PIVOT.arm : PIVOT.leg;
    const pv = new THREE.Group(); pv.name = key; pv.position.set(k * p[0], p[1], p[2]); body.add(pv);
    const set = new Set<Clay>(limbs[key]);
    for (const m of [...g.children]) if (set.has(m.userData.clay)) { m.position.sub(pv.position); pv.add(m); }
  }
  for (const m of [...g.children]) body.add(m);
  for (const o of body.children) o.traverse((m) => { delete m.userData.clay; });
  body.scale.setScalar(KID_HEIGHT / 2.3);
  t = new THREE.Group(); t.add(body);
  cache.set(look, t);
  return t;
}

/** sculpt every look ahead of time (call during loading so the first kid doesn't hitch) */
export function preloadKids() { KID_LOOKS.forEach((_, i) => template(i)); }

export type KidRig = { root: THREE.Group; body: THREE.Object3D; armL: THREE.Object3D; armR: THREE.Object3D; legL: THREE.Object3D; legR: THREE.Object3D };
/** a new kid in look i (clone: shares geometry, materials and textures with the template) */
export function makeKid(look: number): KidRig {
  const root = template(look % KID_LOOKS.length).clone(true), body = root.getObjectByName("body")!;
  const get = (n: string) => body.getObjectByName(n)!;
  return { root, body, armL: get("armL"), armR: get("armR"), legL: get("legL"), legR: get("legR") };
}

/** walk cycle, snowball throw, dizzy wobble. Angles in radians; x rotation swings forward/back. */
export class KidAnim {
  private ph = 0; private thr = -1; private sp = 0; private rig: KidRig;
  private sing = 0; private singOn = false; private pulse = 9;
  /** the songbook (attachSongbook), shown while singing */
  book: THREE.Object3D | null = null;
  constructor(rig: KidRig) { this.rig = rig; }
  /** start the throw (right arm winds up, then flings forward); 0.5 s */
  throw() { this.thr = 0; }
  get throwing() { return this.thr >= 0; }
  /** open the songbook and conduct (true) or put it away (false) */
  setSinging(on: boolean) { this.singOn = on; if (on) this.pulse = 9; }
  /** a carol beat: the conducting hand snaps down and the kid bobs */
  beat() { this.pulse = 0; }
  /** speed in world units per second; dizzy = stunned after hitting a bot */
  update(dt: number, speed: number, dizzy = false) {
    const r = this.rig;
    this.sp += (Math.min(speed, 4.5) - this.sp) * Math.min(1, dt * 10);
    const run = Math.min(1, this.sp / 3.6);
    this.ph += dt * (4 + this.sp * 2.6);
    const s = Math.sin(this.ph), amp = 0.75 * run;
    r.legL.rotation.x = s * amp; r.legR.rotation.x = -s * amp;
    r.armL.rotation.x = -s * amp * 0.9; r.armR.rotation.x = s * amp * 0.9;
    r.armL.rotation.z = 0; r.armR.rotation.z = 0;
    r.body.position.y = Math.abs(Math.cos(this.ph)) * 0.06 * run;
    r.body.rotation.x = 0.12 * run; r.body.rotation.z = Math.sin(this.ph) * 0.04 * run;
    if (run < 0.05) { const br = Math.sin(this.ph * 0.35) * 0.03; r.armL.rotation.z = br; r.armR.rotation.z = -br; } // idle breathing sway
    if (this.thr >= 0) {
      this.thr += dt / 0.5; const t = this.thr;
      // wind up behind the head (0..0.45), fling forward (0.45..0.65), settle (..1)
      const e = (u: number) => u * u * (3 - 2 * u), up = e(Math.min(1, t / 0.45)), fl = e(Math.min(1, Math.max(0, (t - 0.45) / 0.2))), back = e(Math.min(1, Math.max(0, (t - 0.65) / 0.35)));
      const a = 3.0 * up - 4.6 * fl + 1.6 * back; // +x swings the hand back: up behind the head, fling to -1.6, settle to 0
      r.armR.rotation.x = a; r.armR.rotation.z = -0.2;
      r.armL.rotation.x = -0.9 * up + 1.5 * fl - 0.6 * back; r.armL.rotation.z = 0.25 * up * (1 - back); // free arm reaches forward for balance, then swings back
      const k = 1 - back;
      r.body.rotation.y = (0.45 * up - 0.9 * fl) * k; // twist the throwing shoulder back, then through
      r.body.rotation.x = (-0.18 * up + 0.42 * fl) * k + r.body.rotation.x * back; // lean back, then pitch forward on release
      if (t >= 1) { this.thr = -1; r.body.rotation.y = 0; }
    }
    // singing: left arm holds the book up, right arm conducts; eased in and out so it never pops
    this.sing += ((this.singOn ? 1 : 0) - this.sing) * Math.min(1, dt * 8);
    if (this.book) this.book.visible = this.sing > 0.35;
    if (this.sing > 0.01) {
      const w = this.sing, m = (a: number, b: number) => a + (b - a) * w;
      this.pulse += dt; const p = Math.exp(-this.pulse * 7) * Math.sin(Math.min(1, this.pulse / 0.08) * Math.PI / 2); // quick snap, slow release
      r.armL.rotation.x = m(r.armL.rotation.x, -1.15); r.armL.rotation.z = m(r.armL.rotation.z, -0.6);
      r.armR.rotation.x = m(r.armR.rotation.x, -1.7 + 0.75 * p + 0.08 * Math.sin(this.ph * 0.5)); r.armR.rotation.z = m(r.armR.rotation.z, 0.15);
      r.body.position.y = m(r.body.position.y, 0.035 * p); r.body.rotation.x = m(r.body.rotation.x, -0.08 + 0.06 * p);
      r.body.rotation.z = m(r.body.rotation.z, Math.sin(this.ph * 0.6) * 0.05);
    }
    if (dizzy) { const w = performance.now() / 1000 * 9; r.body.rotation.z = Math.sin(w) * 0.18; r.body.rotation.x = Math.cos(w) * 0.1; r.armL.rotation.z = 0.5; r.armR.rotation.z = -0.5; }
  }
  reset() { this.thr = -1; this.sp = 0; this.sing = 0; this.singOn = false; if (this.book) this.book.visible = false; const r = this.rig; for (const o of [r.legL, r.legR, r.armL, r.armR, r.body]) o.rotation.set(0, 0, 0); r.body.position.y = 0; }
}
