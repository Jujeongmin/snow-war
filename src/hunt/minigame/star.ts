// Hang the star (the win): the top of the town's felt tree at night, the village down the hill behind it. The felt star
// swings on a red yarn string over the tip: tap to let it go. Dropped over the spike it lands on it; dropped off to one
// side (starOff) it bounces off the top tier, knocks the baubles and tumbles away (a slip), and a new go comes down on
// the string. Then push it down onto the spike (drag down), then plug the lights in: drag the plug on its wire to the
// socket at the end of the garland. The bulbs come on one by one along the rope and the star lights up; only then is
// the last step done (the window closes on the win at once). No words. The first time, a felt mitten shows how.
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { starGeometry } from '../../town/tree.ts';
import { starOff } from './judge.ts';
import { Closeup } from './closeup.ts';
import { MAKERS, type MgCtx, type Minigame } from './host.ts';
import { firstTime, mitten } from './paper.ts';
import { BACK, HORIZON, canvas, feltMat, feltNormal, glowSprite, lantern, planks, rbox, rng, tex, village, wrapNormal } from './props.ts';

const TAU = Math.PI * 2;
/** the felt tip of the tree, and where the star's cone sits on it: pushed home, and only perched */
const TIP = 1.12, SEAT = 1.03, PERCH = SEAT + 0.07, PUSH_PX = 70;
/** the star group: origin = the bottom of its cone; the star's middle and the top point the string is tied to */
const MID = 0.26, TOPPT = 0.52, STAR_S = 0.35;
/** the swing: a pendulum from high above, L long, out to ±SWING_X, one way and back in PERIOD s */
const PIV = 2.0 + 1.2, L = 1.2, SWING_X = 0.3, PERIOD = 2.3, HANG = PIV - L - TOPPT;
/** starOff takes the miss in these units (so |x| < 0.066 lands on the spike) */
const GAP = 0.55;

interface Tier { top: number; bot: number; r0: number; r1: number; lobes: number; col: number }
const TIERS: Tier[] = [
  { top: TIP, bot: 0.66, r0: 0.001, r1: 0.34, lobes: 7, col: 0x2f7d3a },
  { top: 0.86, bot: 0.22, r0: 0.1, r1: 0.62, lobes: 9, col: 0x2b7535 },
  { top: 0.44, bot: -0.3, r0: 0.18, r1: 0.88, lobes: 11, col: 0x286c32 },
  { top: 0.0, bot: -0.86, r0: 0.3, r1: 1.12, lobes: 13, col: 0x25652f },
];

/** one felt tier of the tree: a skirt with a scalloped, rolled hem and an underside going back in. The profile runs
 *  bottom (underside, inside) to top, as a lathe wants it for outward faces; w is how much the scallops move a point */
function tierProfile(t: Tier) {
  const p: [number, number, number][] = [[t.r1 * 0.45, t.bot + 0.12, 0.25], [t.r1 * 0.72, t.bot + 0.03, 0.6], [t.r1 - 0.03, t.bot - 0.025, 1], [t.r1 + 0.012, t.bot - 0.022, 1], [t.r1 + 0.028, t.bot + 0.004, 1]];
  for (let j = 1; j <= 13; j++) { const s = 1 - j / 13; p.push([t.r0 + (t.r1 - t.r0) * Math.pow(s, 0.85) + 0.012 * s, t.bot + (t.top - t.bot) * (1 - s), Math.pow(s, 2.5)]); }
  return p;
}
/** a point of a tier at angle a (0 = facing the viewer, +z) and profile place q (a float index into the profile) */
function tierAt(t: Tier, k: number, a: number, q: number, out = new THREE.Vector3()) {
  const p = tierProfile(t), i = Math.max(0, Math.min(p.length - 2, Math.floor(q))), f = Math.max(0, Math.min(1, q - i)), A = p[i], B = p[i + 1];
  let r = A[0] + (B[0] - A[0]) * f, y = A[1] + (B[1] - A[1]) * f; const w = A[2] + (B[2] - A[2]) * f;
  const lob = Math.pow(Math.abs(Math.sin((t.lobes * a) / 2)), 0.7);
  r += w * (lob - 0.5) * 0.06 * t.r1; y += -w * lob * (0.07 + 0.11 * t.r1) + w * 0.012 * Math.sin(a * 3 + k * 1.7);
  return out.set(Math.sin(a) * r, y, Math.cos(a) * r);
}
/** profile place of the outer surface s of the way down (0 top, 1 hem) */
const qOf = (s: number) => 4 + (1 - s) * 13;
/** the outward normal there, by finite differences */
function tierNormal(t: Tier, k: number, a: number, q: number) {
  const p = tierAt(t, k, a, q), pa = tierAt(t, k, a + 0.01, q).sub(p), pq = tierAt(t, k, a, q - 0.05).sub(p);
  return pq.cross(pa).normalize();
}
function tierGeometry(t: Tier, k: number) {
  const prof = tierProfile(t), P = prof.length, N = t.lobes * 12, pos: number[] = [], uv: number[] = [], idx: number[] = [], v = new THREE.Vector3();
  const col: number[] = [];
  for (let i = 0; i <= N; i++) for (let j = 0; j < P; j++) {
    const a = (i / N) * TAU; tierAt(t, k, a, j, v); pos.push(v.x, v.y, v.z); uv.push((i / N) * t.lobes * 0.5, j / (P - 1));
    // baked shade: dark on the underside, dim up top where the tier above hangs over it, a little dark in the notches
    const s = j <= 4 ? 1 : 1 - (j - 4) / 13, under = j < 3 ? 0.4 + j * 0.15 : 1, over = k ? 0.32 + 0.68 * Math.min(1, s / 0.5) : 0.85 + 0.15 * Math.min(1, s / 0.3);
    const notch = 0.82 + 0.18 * Math.pow(Math.abs(Math.sin((t.lobes * a) / 2)), 0.5), f = under * over * (j <= 4 ? notch : 1);
    col.push(f, f, f * 0.96);
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < P - 1; j++) { const a = i * P + j, b = a + P, c = b + 1, d = a + 1; idx.push(a, b, d, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
  g.computeVertexNormals();
  const n = g.attributes.normal as THREE.BufferAttribute; // the seam: the first and last columns are the same points
  for (let j = 0; j < P; j++) { const a = j, b = N * P + j, x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z) || 1; n.setXYZ(a, x / l, y / l, z / l); n.setXYZ(b, x / l, y / l, z / l); }
  return g;
}

/** a soft, lumpy pat of snow (a squashed, dented ball), about 0.1 across */
function snowLump(r: () => number) {
  const g = new THREE.IcosahedronGeometry(0.05, 3), p = g.attributes.position as THREE.BufferAttribute, ph = [r() * 9, r() * 9, r() * 9];
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.18 * Math.sin(x * 60 + ph[0]) * Math.sin(z * 55 + ph[1]) + 0.1 * Math.sin(y * 80 + ph[2]); p.setXYZ(i, x * k, y * k, z * k); }
  g.deleteAttribute('normal'); g.deleteAttribute('uv'); const m = mergeVertices(g); g.dispose(); m.computeVertexNormals(); return m;
}

/** push a point out of the tree (the tiers taken as plain cones, 4 cm of room) */
function outside(p: THREE.Vector3) {
  let need = 0;
  for (const t of TIERS) if (p.y <= t.top && p.y >= t.bot - 0.08) { const s = Math.min(1, (t.top - p.y) / (t.top - t.bot)); need = Math.max(need, t.r0 + (t.r1 - t.r0) * Math.pow(s, 0.85) + 0.04); }
  const r = Math.hypot(p.x, p.z); if (r < need) { if (r < 1e-4) p.z = need; else { p.x *= need / r; p.z *= need / r; } }
  return p;
}

/** a felt bauble's cover: a plain colour with stitched bands and two big snowflakes */
function baubleTex(bg: string, fg: string) {
  const [c, g] = canvas(256, 128); g.fillStyle = bg; g.fillRect(0, 0, 256, 128);
  g.strokeStyle = fg; g.lineCap = 'round';
  for (const cx of [64, 192]) for (let k = 0; k < 6; k++) {
    const a = (k / 6) * TAU, ex = cx + Math.cos(a) * 22, ey = 64 + Math.sin(a) * 22 * 2; g.lineWidth = 4; g.beginPath(); g.moveTo(cx, 64); g.lineTo(ex, ey); g.stroke();
    g.lineWidth = 3; const mx = cx + Math.cos(a) * 13, my = 64 + Math.sin(a) * 26; for (const d of [-0.7, 0.7]) { g.beginPath(); g.moveTo(mx, my); g.lineTo(mx + Math.cos(a + d) * 7, my + Math.sin(a + d) * 14); g.stroke(); }
  }
  g.setLineDash([6, 6]); g.lineWidth = 2.5; for (const y of [22, 106]) { g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke(); }
  const r = rng(13); for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '255,240,225' : '30,10,5'},${0.05 + r() * 0.07})`; g.fillRect(r() * 256, r() * 128, 1 + r() * 3, 1); }
  return tex(c, true);
}

/** cream running stitches: an instanced row of tiny dashes, each lying on a surface at p along t with normal n */
function stitches(list: { p: THREE.Vector3; t: THREE.Vector3; n: THREE.Vector3 }[], mat: THREE.Material, len = 0.018) {
  const m = new THREE.InstancedMesh(new THREE.BoxGeometry(len, 0.0045, 0.004), mat, list.length), M = new THREE.Matrix4(), y = new THREE.Vector3();
  list.forEach((s, i) => { y.crossVectors(s.n, s.t).normalize(); M.makeBasis(s.t, y, s.n).setPosition(s.p.clone().addScaledVector(s.n, 0.003)); m.setMatrixAt(i, M); });
  return m;
}

/** a hanging ornament: the group sits on the hook (on the tier); the thing hangs `drop` below on a cream thread and
 *  swings on its own (ax, az) */
interface Hanger { g: THREE.Group; ax: number; az: number; vx: number; vz: number; side: number }

function bow(red: THREE.Material) {
  const g = new THREE.Group();
  for (const s of [-1, 1]) {
    const loop = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.016, 10, 24), red); loop.scale.set(1, 0.62, 0.55); loop.position.x = s * 0.045; loop.rotation.z = s * 0.25; loop.castShadow = true; g.add(loop);
    const tail = rbox(0.03, 0.09, 0.012, 0.005, red); tail.position.set(s * 0.025, -0.05, 0.004); tail.rotation.z = s * 0.35; tail.castShadow = true; g.add(tail);
  }
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.022, 16, 12), red); knot.scale.set(1, 0.9, 0.8); g.add(knot);
  return g;
}

class HangStar implements Minigame {
  readonly kind = 'tree' as const;
  private readonly ctx: MgCtx;
  private stage!: Closeup;
  private root: HTMLElement | null = null; private cv!: HTMLCanvasElement; private g!: CanvasRenderingContext2D;
  private w = 0; private h = 0; private dpr = 1; private t = 0;
  private phase: 'swing' | 'fall' | 'miss' | 'reel' | 'push' | 'plug' | 'light' | 'done' = 'swing';
  private star!: THREE.Group; private starMat!: THREE.MeshPhysicalMaterial; private starGlow!: THREE.Sprite; private starLight!: THREE.PointLight;
  private yarn!: THREE.Mesh; private yarnTop = PIV; private yarnX = 0; private swingT = 0;
  private fall = { vx: 0, vy: 0, spin: 0, t: 0, ok: false };
  private push = 0; private pushDrag: { y0: number } | null = null; private pushBack = 0;
  private plug!: THREE.Group; private wire: THREE.Mesh | null = null; private wireMat!: THREE.Material; private plugAt = new THREE.Vector3(); private plugHome = new THREE.Vector3();
  private plugDrag = false; private plugBack = 0; private wireKey = '';
  private socket = new THREE.Vector3(); private socketN = new THREE.Vector3();
  private bulbsOff!: THREE.InstancedMesh; private bulbsOn!: THREE.InstancedMesh; private bulbM: THREE.Matrix4[] = []; private bulbGlow: THREE.Sprite[] = []; private lit = 0; private treeLight!: THREE.PointLight;
  private hangers: Hanger[] = [];
  private lamp!: ReturnType<typeof lantern>;
  private cool = 0; private shake = 0; private lightT = 0;
  private flakes: { x: number; y: number; s: number; v: number }[] = [];
  private hint = firstTime('tree');
  private aimed = 0;
  private readonly V = new THREE.Vector3(); private readonly S = new THREE.Vector2();
  private readonly ray = new THREE.Raycaster(); private readonly plane = new THREE.Plane();

  constructor(ctx: MgCtx) { this.ctx = ctx; }

  mount(el: HTMLElement) {
    this.root = el.closest('#mg'); this.root?.classList.add('three');
    this.stage = new Closeup(this.ctx.renderer); this.stage.fit(el.parentElement ?? el);
    const sc = this.stage.scene;
    sc.background = village({ moon: [0.64, 780], townTree: false });
    for (const o of sc.children) { const l = o as THREE.HemisphereLight; if (l.isHemisphereLight) { l.intensity = 0.45; l.color.set(0xc4d2ff); l.groundColor.set(0x3a2a26); } }
    sc.environmentIntensity = 0.22; this.stage.key.intensity = 1.7; this.stage.key.color.set(0xffd9a8); this.stage.key.position.set(-1.6, 6, 2.2);
    const rim = new THREE.DirectionalLight(0xa8c4ff, 0.9); rim.position.set(2.5, 2.5, -3); sc.add(rim); // moonlight round the far edge

    // the tree: four felt tiers, darker going down, cream running stitches along each hem, snow lying here and there
    const cream = new THREE.MeshStandardMaterial({ color: 0xf2e6c8, roughness: 0.85 });
    const fnT = feltNormal(6, 3, 2.4, 7), snow = feltMat(0xd6dfee, feltNormal(3, 3, 2, 8), 0.7, 0.6);
    const sts: { p: THREE.Vector3; t: THREE.Vector3; n: THREE.Vector3 }[] = [];
    TIERS.forEach((t, k) => {
      const fm = feltMat(t.col, fnT, 1.2, 0.5); fm.vertexColors = true; fm.sheenColor.set(0.45, 0.7, 0.45); const m = new THREE.Mesh(tierGeometry(t, k), fm); m.castShadow = m.receiveShadow = true; sc.add(m);
      const q = qOf(0.9), n = Math.round(t.lobes * 9);
      for (let i = 0; i < n; i++) {
        const a = ((i + 0.5) / n) * TAU, lob = Math.abs(Math.sin((t.lobes * a) / 2)); if (lob < 0.25) continue; // not down in the notches
        const p = tierAt(t, k, a, q - 0.5 + 0.0), tg = tierAt(t, k, a + 0.01, q - 0.5).sub(p).normalize(); sts.push({ p, t: tg, n: tierNormal(t, k, a, q - 0.5) });
      }
      const r = rng(40 + k); // snow: soft flat lumps on the tier's shoulders
      for (let i = 0; i < 3 + k; i++) {
        const a = (r() - 0.5) * 3.6, s = 0.25 + r() * 0.45, qq = qOf(s), p = tierAt(t, k, a, qq), nn = tierNormal(t, k, a, qq);
        const lump = new THREE.Mesh(snowLump(r), snow); lump.scale.set(0.8 + r() * 0.5, 0.4, 0.7 + r() * 0.3);
        lump.position.copy(p).addScaledVector(nn, 0.006); lump.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), nn.clone().lerp(new THREE.Vector3(0, 1, 0), 0.5).normalize()); lump.castShadow = true; sc.add(lump);
      }
    });
    sc.add(stitches(sts, cream));

    // the garland: jute rope in two loops round the front, warm bulbs hanging off it (dark until the plug goes in)
    const jute = new THREE.MeshStandardMaterial({ color: 0xc9a36c, roughness: 0.9, normalMap: wrapNormal(20, 1), normalScale: new THREE.Vector2(0.8, 0.8) });
    const bulbAt: THREE.Vector3[] = [];
    const loop = (k: number, a0: number, a1: number, s0: number, s1: number) => {
      const t = TIERS[k], pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 24; i++) { const f = i / 24, a = a0 + (a1 - a0) * f, s = s0 + (s1 - s0) * f, q = qOf(s), p = tierAt(t, k, a, q); pts.push(p.addScaledVector(tierNormal(t, k, a, q), 0.022)); }
      const cur = new THREE.CatmullRomCurve3(pts), rope = new THREE.Mesh(new THREE.TubeGeometry(cur, 120, 0.011, 7), jute); rope.castShadow = true; sc.add(rope);
      const n = Math.round(cur.getLength() / 0.12); for (let i = 1; i < n; i++) bulbAt.push(cur.getPointAt(i / n));
      return cur;
    };
    const g1 = loop(1, -1.25, 1.05, 0.3, 0.78); loop(2, 1.3, -1.3, 0.25, 0.7);
    const bulbGeo = new THREE.SphereGeometry(0.02, 14, 10).scale(1, 1.35, 1).translate(0, -0.03, 0);
    this.bulbsOff = new THREE.InstancedMesh(bulbGeo, new THREE.MeshPhysicalMaterial({ color: 0xe8dcc0, roughness: 0.25, transmission: 0, clearcoat: 0.6 }), bulbAt.length);
    this.bulbsOn = new THREE.InstancedMesh(bulbGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.7, 0.85), toneMapped: false }), bulbAt.length);
    const capGeo = new THREE.CylinderGeometry(0.009, 0.011, 0.018, 10).translate(0, -0.006, 0), caps = new THREE.InstancedMesh(capGeo, new THREE.MeshStandardMaterial({ color: 0xb08a4a, metalness: 0.8, roughness: 0.35 }), bulbAt.length);
    const glowProto = glowSprite(0xffb45a, 0.16), M = new THREE.Matrix4(), Z = new THREE.Matrix4().makeScale(0, 0, 0);
    bulbAt.forEach((p, i) => {
      M.makeRotationZ(Math.sin(i * 2.3) * 0.35).setPosition(p); this.bulbM.push(M.clone());
      this.bulbsOff.setMatrixAt(i, M); this.bulbsOn.setMatrixAt(i, Z); caps.setMatrixAt(i, M);
      const s = i ? glowProto.clone() : glowProto; s.position.copy(p).add(this.V.set(0, -0.03, 0.01)); s.visible = false; sc.add(s); this.bulbGlow.push(s);
    });
    this.bulbsOn.frustumCulled = false; this.bulbsOff.castShadow = true; sc.add(this.bulbsOff, this.bulbsOn, caps);
    this.treeLight = new THREE.PointLight(0xffb860, 0, 3, 1.6); this.treeLight.position.set(0, 0.45, 0.9); sc.add(this.treeLight);

    // the socket at the end of the first loop, facing out: a felt-wrapped block with two holes
    const end = g1.getPointAt(1), tier1 = TIERS[1], aEnd = 1.12, qEnd = qOf(0.8);
    this.socketN.copy(tierNormal(tier1, 1, aEnd, qEnd)).lerp(this.V.set(0, 0, 1), 0.45).normalize();
    this.socket.copy(tierAt(tier1, 1, aEnd, qEnd)).addScaledVector(this.socketN, 0.03);
    const sock = new THREE.Group(); sock.position.copy(this.socket); sock.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), this.socketN); sc.add(sock);
    const fnS = feltNormal(2, 2, 2.2, 5), red = feltMat(0xc0302e, fnS, 0.6);
    const block = rbox(0.12, 0.095, 0.06, 0.022, feltMat(0xf0e4cc, fnS, 0.6)); block.position.z = -0.022; block.castShadow = true; sock.add(block);
    const hole = new THREE.MeshBasicMaterial({ color: 0x120c08 });
    for (const x of [-0.018, 0.018]) { const h = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.022, 0.004), hole); h.position.set(x, 0, 0.009); sock.add(h); }
    const trim = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.006, 8, 32), red); trim.position.z = 0.008; sock.add(trim);
    const ropeIn = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([end, end.clone().lerp(this.socket, 0.5).add(this.V.set(0, -0.02, 0.01)), this.socket.clone().addScaledVector(this.socketN, -0.03).add(this.V.set(-0.03, 0, 0))]), 16, 0.011, 7), jute); sc.add(ropeIn);

    // the star: stuffed gold felt with a cream running stitch round it, on a ribbed gold cone; it glows when lit
    this.star = new THREE.Group(); sc.add(this.star);
    const gold = feltMat(0xf0a21c, feltNormal(2, 2, 2, 12), 0.7, 0.8); gold.sheenColor.set(1, 0.8, 0.4); gold.emissive.set(0xff8a10); gold.emissiveIntensity = 0.06; this.starMat = gold;
    const sm = new THREE.Mesh(starGeometry(0.7), gold); sm.scale.setScalar(STAR_S); sm.position.y = MID; sm.castShadow = true; this.star.add(sm);
    this.star.updateMatrixWorld(true);
    const ray = new THREE.Raycaster(), sst: { p: THREE.Vector3; t: THREE.Vector3; n: THREE.Vector3 }[] = [];
    for (let i = 0; i < 10; i++) { // dashes along the star's outline, a little in from the edge, both faces
      const a0 = Math.PI / 2 + (i * Math.PI) / 5, a1 = Math.PI / 2 + ((i + 1) * Math.PI) / 5, r0 = (i % 2 ? 0.32 : 0.75) * 0.8, r1 = ((i + 1) % 2 ? 0.32 : 0.75) * 0.8;
      const A = new THREE.Vector2(Math.cos(a0) * r0, Math.sin(a0) * r0), B = new THREE.Vector2(Math.cos(a1) * r1, Math.sin(a1) * r1), n = Math.max(2, Math.round(A.distanceTo(B) / 0.085));
      for (let k = 0; k < n; k++) for (const side of [1, -1]) {
        const f = (k + 0.5) / n, x = (A.x + (B.x - A.x) * f) * STAR_S, y = (A.y + (B.y - A.y) * f) * STAR_S + MID;
        ray.set(new THREE.Vector3(x, y, side), new THREE.Vector3(0, 0, -side)); const hit = ray.intersectObject(sm)[0]; if (!hit?.face) continue;
        sst.push({ p: hit.point, t: new THREE.Vector3(B.x - A.x, B.y - A.y, 0).normalize(), n: hit.face.normal.clone().applyQuaternion(sm.quaternion).normalize() });
      }
    }
    this.star.add(stitches(sst, cream, 0.022));
    const coneP = [[0.001, 0.12], [0.06, 0.012], [0.068, -0.002], [0.082, 0.004], [0.083, 0.016], [0.074, 0.032], [0.062, 0.075], [0.05, 0.115], [0.04, 0.15], [0.028, 0.168], [0.001, 0.172]].map(([x, y]) => new THREE.Vector2(x, y));
    const cone = new THREE.Mesh(new THREE.LatheGeometry(coneP, 48), gold); cone.castShadow = true; this.star.add(cone);
    for (const [y, r] of [[0.03, 0.077], [0.085, 0.06], [0.135, 0.046]]) { const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.008, 8, 40).rotateX(Math.PI / 2), gold); ring.position.y = y; this.star.add(ring); }
    this.starGlow = glowSprite(0xff9a28, 1.1); this.starGlow.position.y = MID; this.starGlow.material.opacity = 0; this.star.add(this.starGlow);
    this.starLight = new THREE.PointLight(0xffc070, 0, 2.4, 1.6); this.starLight.position.set(0, MID, 0.25); this.star.add(this.starLight);
    // the string it hangs from: red yarn up out of the frame
    this.yarn = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 1, 6).translate(0, 0.5, 0), feltMat(0xb82a2a, null)); sc.add(this.yarn);

    // the plug on its wire, tucked under the star until it is on
    this.plug = new THREE.Group(); this.plug.visible = false; sc.add(this.plug);
    const pb = rbox(0.06, 0.075, 0.042, 0.014, red); pb.castShadow = true; this.plug.add(pb);
    const band = rbox(0.064, 0.016, 0.046, 0.006, feltMat(0xf0e4cc, fnS, 0.6)); band.position.y = 0.012; this.plug.add(band);
    const relief = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.016, 0.032, 12), red); relief.position.y = 0.052; this.plug.add(relief);
    const brass = new THREE.MeshStandardMaterial({ color: 0xd0a050, metalness: 0.9, roughness: 0.3 });
    for (const x of [-0.018, 0.018]) { const pr = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.034, 0.014), brass); pr.position.set(x, -0.052, 0); this.plug.add(pr); }
    this.wireMat = new THREE.MeshStandardMaterial({ color: 0x8a2320, roughness: 0.7, normalMap: wrapNormal(30, 1), normalScale: new THREE.Vector2(0.6, 0.6) }); // a cloth-covered cord
    this.plugHome.copy(outside(new THREE.Vector3(0.1, SEAT - 0.29, 0.2)));

    // ornaments: felt baubles with snowflakes, a gingerbread house, a bell, a candy cane, a pinecone, a stocking, bows
    const r = rng(77), fnO = feltNormal(2, 1, 2.2, 9);
    const hang = (k: number, a: number, s: number, drop: number, thing: THREE.Object3D) => {
      const t = TIERS[k], q = qOf(s), n = tierNormal(t, k, a, q), p = tierAt(t, k, a, q).addScaledVector(n, 0.085).add(this.V.set(0, drop + 0.07, 0)), g = new THREE.Group(); g.position.copy(p); sc.add(g);
      const th = new THREE.Mesh(new THREE.CylinderGeometry(0.0025, 0.0025, drop, 4).translate(0, -drop / 2, 0), cream); g.add(th);
      thing.position.y = -drop; thing.traverse((o) => { (o as THREE.Mesh).castShadow = true; }); g.add(thing);
      this.hangers.push({ g, ax: 0, az: 0, vx: 0, vz: 0, side: Math.sign(p.x) || 1 });
    };
    const ball = (bg: string, fg: string) => { const b = new THREE.Group(); const m = new THREE.Mesh(new THREE.SphereGeometry(0.075, 32, 24), new THREE.MeshPhysicalMaterial({ map: baubleTex(bg, fg), roughness: 0.92, sheen: 0.9, sheenRoughness: 0.5, sheenColor: new THREE.Color(0.6, 0.5, 0.45), normalMap: fnO, normalScale: new THREE.Vector2(0.6, 0.6) })); m.position.y = -0.075; m.rotation.y = r() * TAU; b.add(m); const capM = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.02, 16), brass); capM.position.y = -0.004; b.add(capM); return b; };
    hang(1, -0.62, 0.55, 0.05, ball('#c22f2d', '#f4e9d2'));
    hang(2, 0.62, 0.42, 0.06, ball('#e8dcc4', '#b8282b'));
    hang(2, -0.95, 0.72, 0.05, ball('#2f6aa8', '#f4e9d2'));
    hang(3, 0.2, 0.35, 0.05, ball('#c22f2d', '#f4e9d2'));
    // the gingerbread house
    const gb = new THREE.Group(), ginger = feltMat(0xa8693a, fnO, 0.6), icing = feltMat(0xf6f0e4, null, 0.4, 0.6);
    const walls = rbox(0.11, 0.085, 0.05, 0.012, ginger); walls.position.y = -0.075; gb.add(walls);
    for (const s of [-1, 1]) { const rf = rbox(0.075, 0.014, 0.065, 0.006, icing); rf.position.set(s * 0.03, -0.012, 0); rf.rotation.z = -s * 0.62; gb.add(rf); }
    const win = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.15, 0.5), toneMapped: false });
    for (const x of [-0.028, 0.028]) { const wdw = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.022, 0.004), win); wdw.position.set(x, -0.07, 0.026); gb.add(wdw); }
    const door = rbox(0.022, 0.034, 0.006, 0.004, feltMat(0x6a3e20, null)); door.position.set(0, -0.1, 0.026); gb.add(door);
    hang(2, -0.28, 0.5, 0.04, gb);
    // a bell with a red bow
    const bellP = [[0.001, -0.002], [0.05, 0.0], [0.055, 0.008], [0.045, 0.02], [0.034, 0.05], [0.03, 0.075], [0.022, 0.088], [0.001, 0.092]].map(([x, y]) => new THREE.Vector2(x, y));
    const bl = new THREE.Group(), bellM = new THREE.MeshStandardMaterial({ color: 0xd9a640, metalness: 0.85, roughness: 0.32, side: THREE.DoubleSide });
    const bm = new THREE.Mesh(new THREE.LatheGeometry(bellP, 32), bellM); bm.position.y = -0.1; bl.add(bm);
    const clap = new THREE.Mesh(new THREE.SphereGeometry(0.014, 12, 10), bellM); clap.position.y = -0.105; bl.add(clap);
    const bb = bow(feltMat(0xc0302e, fnS, 0.6)); bb.scale.setScalar(0.55); bb.position.set(0, -0.006, 0.01); bl.add(bb);
    hang(3, -0.55, 0.32, 0.05, bl);
    // a candy cane
    const [cc, cg] = canvas(128, 16); cg.fillStyle = '#f6f0e6'; cg.fillRect(0, 0, 128, 16); cg.fillStyle = '#c42a2a'; for (let x = -16; x < 144; x += 16) { cg.beginPath(); cg.moveTo(x, 0); cg.lineTo(x + 7, 0); cg.lineTo(x + 15, 16); cg.lineTo(x + 8, 16); cg.fill(); }
    const cane = new THREE.CatmullRomCurve3([new THREE.Vector3(0, -0.2, 0), new THREE.Vector3(0, -0.05, 0), new THREE.Vector3(0.012, -0.012, 0), new THREE.Vector3(0.04, 0, 0), new THREE.Vector3(0.066, -0.014, 0), new THREE.Vector3(0.074, -0.045, 0)]);
    const cm = new THREE.Mesh(new THREE.TubeGeometry(cane, 48, 0.013, 12), new THREE.MeshPhysicalMaterial({ map: tex(cc, true, 6, 1), roughness: 0.4, clearcoat: 0.6 })); const cn = new THREE.Group(); cm.position.set(-0.04, -0.004, 0); cn.add(cm);
    hang(3, 0.75, 0.45, 0.012, cn);
    // a pinecone: brown scales round a spiral
    const pc = new THREE.Group(), scaleM = feltMat(0x7a4f2c, fnO, 0.5, 0.5), sg = new THREE.SphereGeometry(0.016, 10, 8), sc2 = new THREE.InstancedMesh(sg, scaleM, 70), Mx = new THREE.Matrix4(), Q = new THREE.Quaternion(), Sx = new THREE.Vector3();
    for (let i = 0; i < 70; i++) { const f = i / 70, y = -0.02 - f * 0.1, rr = 0.012 + Math.sin(f * Math.PI) * 0.03 + (1 - f) * 0.004, a = i * 2.39996; Q.setFromEuler(new THREE.Euler(0.6, -a, 0, 'YXZ')); Mx.compose(new THREE.Vector3(Math.sin(a) * rr, y, Math.cos(a) * rr), Q, Sx.set(1.2, 0.45, 1)); sc2.setMatrixAt(i, Mx); }
    sc2.castShadow = true; pc.add(sc2); hang(3, -0.15, 0.62, 0.03, pc);
    // a little stocking
    const sh = new THREE.Shape(); sh.moveTo(-0.03, 0); sh.lineTo(0.03, 0); sh.lineTo(0.03, -0.07); sh.quadraticCurveTo(0.034, -0.1, 0.06, -0.1); sh.quadraticCurveTo(0.08, -0.105, 0.075, -0.125); sh.quadraticCurveTo(0.07, -0.14, 0.02, -0.135); sh.quadraticCurveTo(-0.03, -0.13, -0.03, -0.09); sh.closePath();
    const st = new THREE.Group(), sock2 = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.02, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.01, bevelSegments: 4 }), feltMat(0xc0302e, fnS, 0.7));
    sock2.position.set(0, -0.012, -0.01); st.add(sock2); const cuff = rbox(0.075, 0.026, 0.042, 0.012, feltMat(0xf4ecdc, fnS, 0.7)); cuff.position.y = -0.008; st.add(cuff);
    hang(2, 0.95, 0.75, 0.03, st);
    // a big red bow on the top tier, on the front, and two small ones lower down
    const bowRed = feltMat(0xc42e2c, fnS, 0.7);
    const putBow = (k: number, a: number, s: number, sz: number) => { const t = TIERS[k], q = qOf(s), b = bow(bowRed); b.scale.setScalar(sz); b.position.copy(tierAt(t, k, a, q)).addScaledVector(tierNormal(t, k, a, q), 0.02); b.lookAt(b.position.clone().add(tierNormal(t, k, a, q))); sc.add(b); };
    putBow(1, 0.05, 0.32, 1.3); putBow(2, 0.25, 0.85, 0.8);

    // the ladder on the left, snow on its rungs; a lantern on a post behind it
    const wood = planks({ boards: 2, hue: 28, sat: 42, light: 36, seed: 6 }), woodM = new THREE.MeshStandardMaterial({ map: wood.map, normalMap: wood.normal, roughness: 0.85 });
    const lad = new THREE.Group(); lad.position.set(-0.82, -1.3, 0.62); lad.rotation.set(-0.32, 0.35, 0.05); sc.add(lad);
    for (const x of [-0.17, 0.17]) { const rail = rbox(0.055, 2.6, 0.06, 0.015, woodM); rail.position.set(x, 1.3, 0); rail.castShadow = rail.receiveShadow = true; lad.add(rail); }
    for (let i = 0; i < 6; i++) {
      const y = 0.3 + i * 0.4, rung = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.34, 14).rotateZ(Math.PI / 2), woodM); rung.position.set(0, y, 0); rung.castShadow = true; lad.add(rung);
      const sn = new THREE.Mesh(new THREE.CapsuleGeometry(0.02, 0.26, 6, 12).rotateZ(Math.PI / 2), snow); sn.scale.set(1, 0.7, 1.15); sn.position.set(0, y + 0.022, 0); lad.add(sn);
    }
    const post = rbox(0.09, 3.4, 0.09, 0.02, woodM); post.position.set(-1.35, 0.6, -0.35); post.castShadow = true; sc.add(post);
    const arm = rbox(0.42, 0.07, 0.07, 0.02, woodM); arm.position.set(-1.16, 2.18, -0.35); sc.add(arm);
    const armSnow = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.36, 6, 12).rotateZ(Math.PI / 2), snow); armSnow.scale.set(1, 0.55, 1.1); armSnow.position.set(-1.15, 2.225, -0.35); sc.add(armSnow);
    this.lamp = lantern(0.75, 2.6); this.lamp.g.position.set(-1.0, 2.13, -0.35); sc.add(this.lamp.g);

    this.cv = document.createElement('canvas'); this.cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none';
    el.append(this.cv); this.g = this.cv.getContext('2d')!;
    this.cv.addEventListener('pointerdown', this.onDown); this.cv.addEventListener('pointermove', this.onMove);
    this.cv.addEventListener('pointerup', this.onUp); this.cv.addEventListener('pointercancel', this.onUp);
    for (let i = 0; i < 70; i++) this.flakes.push({ x: Math.random(), y: Math.random(), s: 1 + Math.random() * 2.2, v: 0.03 + Math.random() * 0.06 });
    this.resize(); this.place();
  }

  resume(done: number) {
    if (done >= 1) this.yarnTop = PIV + 2;
    if (done >= 1) { this.phase = 'push'; this.push = 0; }
    if (done >= 2) { this.phase = 'plug'; this.push = 1; this.plug.visible = true; this.plugAt.copy(this.plugHome); }
    this.place();
  }

  resize() {
    this.dpr = Math.min(devicePixelRatio, 2); this.w = this.cv.clientWidth; this.h = this.cv.clientHeight;
    this.cv.width = Math.round(this.w * this.dpr); this.cv.height = Math.round(this.h * this.dpr);
  }

  /** the star where the phase puts it; the string from its top point up to the pivot (or snapping away) */
  private place() {
    const s = this.star;
    if (this.phase === 'swing' || this.phase === 'reel') {
      const th = Math.asin(SWING_X / L) * Math.sin((this.swingT / PERIOD) * TAU), reel = this.phase === 'reel' ? Math.max(0, 1 - this.fall.t / 0.8) : 0;
      const ax = Math.sin(th) * L, ay = PIV - Math.cos(th) * L + reel * 1.4;
      s.rotation.set(0, 0, th); s.position.set(ax, ay, 0).sub(this.V.set(0, TOPPT, 0).applyAxisAngle(new THREE.Vector3(0, 0, 1), th));
    } else if (this.phase === 'push' || this.phase === 'plug' || this.phase === 'light' || this.phase === 'done') {
      const k = this.phase === 'push' ? this.push : 1; s.position.set(0, PERCH + (SEAT - PERCH) * k, 0); s.rotation.set(0, 0, (1 - k) * 0.1);
    }
    s.updateMatrixWorld();
    // the yarn: from the star's top point up to the pivot; once let go it whips up out of the frame from yarnTop
    const swing = this.phase === 'swing' || this.phase === 'reel', up = new THREE.Vector3(0, 1, 0);
    if (swing) {
      const at = this.V.set(0, TOPPT, 0).applyMatrix4(s.matrixWorld), d = new THREE.Vector3(0, PIV, 0).sub(at);
      this.yarn.position.copy(at); this.yarn.scale.set(1, d.length() + 1.5, 1); this.yarn.quaternion.setFromUnitVectors(up, d.normalize()); this.yarn.visible = true;
    } else {
      this.yarn.visible = this.yarnTop < PIV + 1; this.yarn.position.set(this.yarnX, this.yarnTop, 0); this.yarn.quaternion.identity(); this.yarn.scale.set(1, 3, 1);
    }
  }

  /** looking at the top of the tree, a little from below, the swing and the socket all in the frame */
  private aim() {
    const a = this.stage.aspect; if (Math.abs(a - this.aimed) < 1e-4) return; this.aimed = a;
    const pts = [new THREE.Vector3(0, HANG + TOPPT + 0.12, 0), new THREE.Vector3(-SWING_X - 0.27, HANG + MID, 0), new THREE.Vector3(SWING_X + 0.27, HANG + MID, 0),
      new THREE.Vector3(-0.62, 0.22, 0.2), new THREE.Vector3(0.62, 0.22, 0.2), new THREE.Vector3(0, -0.05, 0.6)];
    this.stage.frame(pts, new THREE.Vector3(0, 0.08, 1), new THREE.Vector3(0, 0.95, 0), 0.9, 0.9);
    // the village: the land starts low on the screen, the houses just above it, either side of the tree
    const bg = this.stage.scene.background as THREE.Texture, rep = 1024 / BACK, ry = 0.84;
    bg.repeat.set(Math.min(1, a * rep), rep); bg.offset.set(0.5 - bg.repeat.x / 2, 1 - HORIZON / BACK - (1 - ry) * rep);
  }

  private scr(p: THREE.Vector3) { return this.stage.toScreen(p, this.S).clone(); }
  private get starMid() { return this.scr(this.V.set(0, MID, 0).applyMatrix4(this.star.matrixWorld)); }

  private onDown = (e: PointerEvent) => {
    if (this.hint.show) { this.hint.show = false; this.hint.seen(); }
    const x = e.offsetX, y = e.offsetY;
    if (this.phase === 'swing' && this.cool <= 0) { // let go: it drops straight down from where it is
      const ox = this.star.position.x; this.fall = { vx: 0, vy: 0, spin: 0, t: 0, ok: !starOff(ox / GAP) }; this.phase = 'fall'; this.yarnX = this.yarn.position.x; this.yarnTop = this.yarn.position.y;
      this.star.rotation.z *= 0.5; return;
    }
    if (this.phase === 'push') {
      const c = this.starMid; if (Math.hypot(x - c.x, y - c.y) > Math.max(70, this.w * 0.16)) return;
      try { this.cv.setPointerCapture(e.pointerId); } catch { /* a pointer that is already gone */ }
      this.pushDrag = { y0: y - this.push * PUSH_PX }; this.pushBack = 0; return;
    }
    if (this.phase === 'plug') {
      const c = this.scr(this.plugAt); if (Math.hypot(x - c.x, y - c.y) > 56) return;
      try { this.cv.setPointerCapture(e.pointerId); } catch { /* a pointer that is already gone */ }
      this.plugDrag = true; this.plugBack = 0;
      this.plane.setFromNormalAndCoplanarPoint(this.stage.cam.getWorldDirection(new THREE.Vector3()).negate(), this.socket);
    }
  };
  private onMove = (e: PointerEvent) => {
    const x = e.offsetX, y = e.offsetY;
    if (this.pushDrag) {
      this.push = Math.max(0, Math.min(1, (y - this.pushDrag.y0) / PUSH_PX));
      if (this.push >= 1) { this.pushDrag = null; this.phase = 'plug'; this.ctx.cue?.('seat-star'); this.shake = 0.12; this.ctx.step(true); this.plug.visible = true; this.plugAt.copy(this.plugHome).add(this.V.set(0, 0.2, 0)); this.plugBack = 1; }
      return;
    }
    if (this.plugDrag) {
      this.ray.setFromCamera(new THREE.Vector2((x / this.w) * 2 - 1, -(y / this.h) * 2 + 1), this.stage.cam);
      const p = this.ray.ray.intersectPlane(this.plane, this.V); if (!p) return;
      this.plugAt.copy(p);
      const d = this.scr(this.socket).distanceTo(new THREE.Vector2(x, y));
      if (d < Math.max(26, this.w * 0.05)) { this.plugDrag = false; this.plugAt.copy(this.socket); this.phase = 'light'; this.lightT = 0; this.ctx.cue?.('plug-star'); }
    }
  };
  private onUp = () => {
    if (this.pushDrag) { this.pushDrag = null; this.pushBack = 1; }
    if (this.plugDrag) { this.plugDrag = false; this.plugBack = 1; }
  };

  /** the plug: dangling (prongs down) or, near the socket, turned to go in; the wire from under the star to it */
  private placePlug() {
    const near = Math.max(0, 1 - this.plugAt.distanceTo(this.socket) / 0.25);
    const qd = new THREE.Quaternion(), qs = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), this.socketN.clone().negate());
    this.plug.quaternion.copy(qd).slerp(qs, near);
    this.plug.position.copy(this.plugAt).addScaledVector(this.socketN, near * 0.05 * (this.phase === 'plug' ? 1 : 0.85));
    const up = this.V.set(0, 1, 0).applyQuaternion(this.plug.quaternion), B = this.plug.position.clone().addScaledVector(up, 0.06);
    const key = B.toArray().map((v) => v.toFixed(3)).join(); if (key === this.wireKey) return; this.wireKey = key;
    const A = new THREE.Vector3(0.02, SEAT + 0.02, 0.085), sag = Math.min(0.12, A.distanceTo(B) * 0.35);
    const mid = A.clone().lerp(B, 0.5).add(new THREE.Vector3(0, -sag, 0.05));
    const rough = new THREE.CatmullRomCurve3([A, A.clone().add(new THREE.Vector3(0.01, -0.05, 0.04)), mid, B.clone().addScaledVector(up, 0.03), B]);
    const cur = new THREE.CatmullRomCurve3(rough.getPoints(24).map((p, i, all) => (i && i < all.length - 1 ? outside(p) : p))); // laid over the felt, never through it
    const geo = new THREE.TubeGeometry(cur, 40, 0.008, 6);
    if (this.wire) { this.wire.geometry.dispose(); this.wire.geometry = geo; } else { this.wire = new THREE.Mesh(geo, this.wireMat); this.wire.castShadow = true; this.stage.scene.add(this.wire); }
  }

  update(dt: number) {
    this.t += dt; this.cool = Math.max(0, this.cool - dt); this.shake = Math.max(0, this.shake - dt);
    if (this.phase === 'swing') this.swingT += dt;
    if (this.phase === 'reel') { this.fall.t += dt; this.swingT += dt; if (this.fall.t >= 0.8) this.phase = 'swing'; }
    if (this.phase === 'fall') { // straight down; on the spike it stops perched, off it the top tier throws it aside
      const f = this.fall; f.vy -= 6 * dt; this.star.position.y += f.vy * dt; this.star.rotation.z *= 1 - dt * 6;
      const land = f.ok ? PERCH : TIP - 0.05 - Math.abs(this.star.position.x) * 0.9;
      if (this.star.position.y <= land) {
        if (f.ok) { this.star.position.y = PERCH; this.phase = 'push'; this.push = 0; this.shake = 0.1; this.ctx.step(true); }
        else this.miss();
      }
      this.yarnTop += dt * 9;
    }
    if (this.phase === 'miss') {
      const f = this.fall; f.t += dt; f.vy -= 5 * dt; this.star.position.x += f.vx * dt; this.star.position.y += f.vy * dt; this.star.rotation.z += f.spin * dt; this.star.position.z += dt * 0.5;
      if (f.t > 1.2) { this.phase = 'reel'; this.fall.t = 0; this.swingT = PERIOD * 0.25 * (Math.random() < 0.5 ? 1 : 3); }
    }
    if (this.phase === 'push' && this.pushBack > 0) { this.pushBack = Math.max(0, this.pushBack - dt * 4); this.push *= this.pushBack; }
    if (this.phase === 'plug' || this.phase === 'light' || this.phase === 'done') {
      if (this.plugBack > 0 && !this.plugDrag) { this.plugBack = Math.max(0, this.plugBack - dt * 3); this.plugAt.lerp(this.plugHome, 1 - Math.pow(0.002, dt)); }
      if (this.phase === 'plug' && !this.plugDrag && this.plugBack === 0) this.plugAt.copy(this.plugHome).add(this.V.set(Math.sin(this.t * 1.7) * 0.006, 0, 0));
      this.placePlug();
    }
    if (this.phase === 'light') { // bulbs along the rope one by one, then the star
      this.lightT += dt; const n = Math.min(this.bulbM.length, Math.floor(this.lightT / 0.045));
      for (; this.lit < n; this.lit++) { this.bulbsOn.setMatrixAt(this.lit, this.bulbM[this.lit]); this.bulbsOff.setMatrixAt(this.lit, new THREE.Matrix4().makeScale(0, 0, 0)); this.bulbGlow[this.lit].visible = true; }
      this.bulbsOn.instanceMatrix.needsUpdate = this.bulbsOff.instanceMatrix.needsUpdate = true;
      this.treeLight.intensity = 0.9 * Math.min(1, this.lightT / 0.8);
      const k = Math.max(0, Math.min(1, (this.lightT - 0.5) / 0.5)); this.starMat.emissiveIntensity = 0.06 + k * 0.75; this.starGlow.material.opacity = k * 0.8; this.starLight.intensity = k * 2.2;
      if (this.lightT > 1.25) { this.phase = 'done'; this.ctx.step(true); }
    }
    if (this.phase === 'done') { this.starGlow.material.opacity = 0.75 + Math.sin(this.t * 5) * 0.1; }
    // baubles: a little sway of their own, kicked hard by a falling star
    for (const h of this.hangers) {
      h.vx += (-30 * h.ax - 2.4 * h.vx) * dt; h.vz += (-30 * h.az - 2.4 * h.vz) * dt + Math.sin(this.t * 0.9 + h.g.position.x * 7) * 0.02 * dt;
      h.ax += h.vx * dt; h.az += h.vz * dt; h.g.rotation.set(h.ax, 0, h.az);
    }
    const fl = 1 + Math.sin(this.t * 13) * 0.04 + Math.sin(this.t * 7.3) * 0.05; this.lamp.light.intensity = 2.6 * fl; this.lamp.flame.scale.set(1, 1.8 * fl, 1);
    this.place();
    this.aim();
    if (this.shake > 0) { const s = this.shake * 0.03; this.stage.cam.position.x += Math.sin(this.t * 70) * s; this.stage.cam.position.y += Math.cos(this.t * 63) * s; }
    this.stage.render();
    if (this.shake > 0) this.aimed = 0;
    this.draw(dt);
  }

  /** dropped wide: the star hits the tier, bounces off to that side spinning, and knocks the baubles there */
  private miss() {
    const sx = Math.sign(this.star.position.x) || 1;
    this.phase = 'miss'; this.cool = 1.6; this.shake = 0.3;
    this.fall = { vx: sx * (0.9 + Math.random() * 0.3), vy: 1.1, spin: -sx * 7, t: 0, ok: false };
    for (const h of this.hangers) { const k = h.side === sx ? 1 : 0.35; h.vz += (Math.random() - 0.3) * 5 * k * sx; h.vx += (Math.random() - 0.5) * 3 * k; }
    this.ctx.step(false);
  }

  private draw(dt: number) {
    const g = this.g, U = this.dpr;
    g.setTransform(U, 0, 0, U, 0, 0); g.clearRect(0, 0, this.w, this.h); g.lineCap = 'round';
    // snow falling past, softly
    g.fillStyle = 'rgba(255,255,255,.75)';
    for (const f of this.flakes) { f.y += f.v * dt; f.x += Math.sin(this.t * 0.7 + f.s * 3) * 0.004 * dt; if (f.y > 1.02) { f.y = -0.02; f.x = Math.random(); } g.globalAlpha = 0.35 + f.s * 0.2; g.beginPath(); g.arc(f.x * this.w, f.y * this.h, f.s, 0, TAU); g.fill(); }
    g.globalAlpha = 1;
    const vg = g.createRadialGradient(this.w * 0.5, this.h * 0.5, Math.min(this.w, this.h) * 0.3, this.w * 0.5, this.h * 0.5, Math.hypot(this.w, this.h) * 0.62);
    vg.addColorStop(0, 'rgba(8,14,32,0)'); vg.addColorStop(1, 'rgba(8,14,32,.45)'); g.fillStyle = vg; g.fillRect(0, 0, this.w, this.h);
    if (this.phase === 'swing' || this.phase === 'reel') { // a soft ring over the tip: drop it here
      const c = this.scr(this.V.set(0, TIP + 0.02, 0)), p = 0.5 + 0.5 * Math.sin(this.t * 4);
      g.strokeStyle = `rgba(255,236,180,${0.35 + p * 0.35})`; g.lineWidth = 3; g.setLineDash([6, 7]); g.beginPath(); g.ellipse(c.x, c.y, 22 + p * 4, 9 + p * 2, 0, 0, TAU); g.stroke(); g.setLineDash([]);
    }
    if (this.cool > 0 && this.phase !== 'push') { const c = this.scr(this.V.set(0, TIP + 0.02, 0)); g.strokeStyle = `rgba(214,72,60,${Math.min(1, this.cool) * 0.8})`; g.lineWidth = 4; g.beginPath(); g.ellipse(c.x, c.y, 34, 14, 0, 0, TAU); g.stroke(); }
    if (this.phase === 'push') { // an arrow down beside the star
      const c = this.starMid, x = c.x + Math.max(60, this.w * 0.14), b = Math.sin(this.t * 4) * 5;
      g.strokeStyle = 'rgba(255,244,230,.85)'; g.lineWidth = 5; g.beginPath(); g.moveTo(x, c.y - 28 + b); g.lineTo(x, c.y + 14 + b); g.stroke();
      g.beginPath(); g.moveTo(x - 12, c.y + 2 + b); g.lineTo(x, c.y + 16 + b); g.lineTo(x + 12, c.y + 2 + b); g.stroke();
    }
    if (this.phase === 'plug') { // the socket breathes; a dotted way to it from the plug while it is held
      const s = this.scr(this.socket), p = 0.5 + 0.5 * Math.sin(this.t * 4);
      g.strokeStyle = `rgba(255,236,180,${0.4 + p * 0.4})`; g.lineWidth = 3; g.beginPath(); g.arc(s.x, s.y, 20 + p * 5, 0, TAU); g.stroke();
      if (this.plugDrag) { const c = this.scr(this.plugAt); g.setLineDash([3, 8]); g.beginPath(); g.moveTo(c.x, c.y); g.lineTo(s.x, s.y); g.stroke(); g.setLineDash([]); }
    }
    if (this.phase === 'light' || this.phase === 'done') { // sparkles round the lit star
      const c = this.starMid, k = Math.min(1, this.lightT / 1.2);
      for (let i = 0; i < 10; i++) { const a = i * 2.4 + this.t * 0.6, rr = 50 + 30 * Math.sin(this.t * 2 + i), s = 2 + 2 * Math.max(0, Math.sin(this.t * 6 + i * 1.7)); g.fillStyle = `rgba(255,240,190,${0.8 * k})`; g.beginPath(); g.arc(c.x + Math.cos(a) * rr, c.y + Math.sin(a) * rr * 0.9, s, 0, TAU); g.fill(); }
    }
    if (this.hint.show) {
      if (this.phase === 'swing') { const c = this.scr(this.V.set(0, TIP + 0.2, 0.3)), k = (this.t * 0.8) % 1; mitten(g, c.x + 50, c.y, k > 0.6 && k < 0.8); }
      else if (this.phase === 'push') { const c = this.starMid, k = (this.t * 0.9) % 1; mitten(g, c.x, c.y - 10 + k * PUSH_PX * 0.8, k > 0.1); }
      else if (this.phase === 'plug') { const a = this.scr(this.plugHome), b = this.scr(this.socket), k = (this.t * 0.6) % 1; mitten(g, a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k + 14, k > 0.1); }
    }
  }

  dispose() {
    this.cv.removeEventListener('pointerdown', this.onDown); this.cv.removeEventListener('pointermove', this.onMove);
    this.cv.removeEventListener('pointerup', this.onUp); this.cv.removeEventListener('pointercancel', this.onUp);
    this.stage.dispose(); // the wire, bulbs, glows and the star are all in the scene
    this.root?.classList.remove('three'); this.root = null;
  }
}

MAKERS.tree = (ctx) => new HangStar(ctx);
