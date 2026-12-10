// Check the chimney: on a snowy tiled roof at night, looking down into a round felt-brick chimney. First lift the tin
// hood off (drag it up). Then scrub the soot off the inside of the flue with the wire brush until the ring round the
// top fills. Scrub too fast and a clump of soot breaks off and rumbles down the flue (a slip); what you cleaned stays
// clean. A 3D close-up on the Closeup stage: the brush is a real one that follows the finger into the flue; only the
// ring and the soot specks are drawn over it. No words. The first time, a felt mitten shows how.
import * as THREE from 'three';
import { scrubSlip } from './judge.ts';
import { Closeup } from './closeup.ts';
import { MAKERS, type MgCtx, type Minigame } from './host.ts';
import { firstTime, mitten } from './paper.ts';
import { canvas, dentNormal, feltMat, feltNormal, lantern, rbox, rng, rust, tex } from './props.ts';

const TAU = Math.PI * 2, TOP = 1.0, R_OUT = 0.46, R_IN = 0.3, LIFT_PX = 90, SCRUB_WIDTHS = 3;
const RIDGE = 0.95, TILT = 0.28, roofY = (z: number) => 0.05 - z * Math.tan(TILT); // the roof falls towards the viewer
/** where the brush works: a level a little inside the top of the flue */
const BRUSH_Y = TOP - 0.14, BRUSH_R = R_IN - 0.11;
interface Lump { m: THREE.Mesh; v: THREE.Vector3; t: number }

/** felt bricks with cream mortar, staggered rows, each brick its own red */
function feltBricks(rx: number, ry: number, dark = false) {
  const [c, g] = canvas(512, 256), r = rng(dark ? 9 : 4);
  g.fillStyle = dark ? '#4a3a32' : '#d8c8ae'; g.fillRect(0, 0, 512, 256);
  const rows = 8, cols = 6, bh = 256 / rows, bw = 512 / cols;
  for (let row = 0; row < rows; row++) for (let k = -1; k <= cols; k++) {
    const x = k * bw + (row % 2 ? bw / 2 : 0), j = r();
    g.fillStyle = dark ? `hsl(${10 + j * 8}, ${30 + j * 10}%, ${20 + j * 7}%)` : `hsl(${6 + j * 10}, ${52 + j * 12}%, ${36 + j * 10}%)`;
    g.beginPath(); g.roundRect(x + 4, row * bh + 4, bw - 8, bh - 8, 7); g.fill();
    g.fillStyle = 'rgba(255,225,200,.12)'; g.fillRect(x + 9, row * bh + 7, bw - 18, 4); // a lit top edge
    g.fillStyle = 'rgba(40,10,5,.18)'; g.fillRect(x + 9, row * bh + bh - 10, bw - 18, 4); // and a shaded foot
  }
  for (let i = 0; i < 1400; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '255,235,220' : '40,15,10'},${0.05 + r() * 0.08})`; g.fillRect(r() * 512, r() * 256, 1 + r() * 3, 1); } // felt fuzz
  return tex(c, true, rx, ry);
}

/** clay roof tiles: overlapping rows of round-ended tiles, the overlap in shadow */
function roofTiles(rx: number, ry: number) {
  const [c, g] = canvas(512), r = rng(7), n = 4, tw = 512 / n, th = 512 / n;
  g.fillStyle = '#3a1712'; g.fillRect(0, 0, 512, 512);
  for (let row = 0; row < n + 1; row++) for (let k = -1; k <= n; k++) {
    const x = k * tw + (row % 2 ? tw / 2 : 0), y = row * th - th * 0.25, j = r();
    const gr = g.createLinearGradient(0, y, 0, y + th * 1.25);
    gr.addColorStop(0, `hsl(${8 + j * 8}, 45%, ${20 + j * 5}%)`); gr.addColorStop(0.75, `hsl(${10 + j * 8}, ${50 + j * 10}%, ${34 + j * 8}%)`); gr.addColorStop(1, `hsl(${12 + j * 6}, 55%, ${42 + j * 6}%)`);
    g.fillStyle = gr; g.beginPath(); g.moveTo(x + 4, y); g.lineTo(x + tw - 4, y); g.lineTo(x + tw - 4, y + th * 0.95); g.quadraticCurveTo(x + tw / 2, y + th * 1.25, x + 4, y + th * 0.95); g.closePath(); g.fill();
  }
  // snow caught on the tiles: a soft crust along the top of each row, thick in places, gone in others
  for (let row = 0; row < n + 1; row++) {
    const y = row * th - th * 0.25 + th * 0.28;
    for (let x = 0; x < 512; x += 6) {
      const k = Math.max(0, Math.sin(x / 40 + row * 2.1) * 0.6 + Math.sin(x / 13 + row) * 0.3 + 0.25); if (k <= 0) continue;
      const hgt = 4 + k * 20, sg = g.createLinearGradient(0, y - hgt, 0, y + 4);
      sg.addColorStop(0, 'rgba(236,242,252,0)'); sg.addColorStop(0.35, 'rgba(232,239,250,.95)'); sg.addColorStop(1, 'rgba(190,204,228,.9)');
      g.fillStyle = sg; g.beginPath(); g.ellipse(x, y, 7, hgt, 0, 0, TAU); g.fill();
    }
  }
  for (let i = 0; i < 2000; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '255,220,200' : '30,10,5'},${0.04 + r() * 0.07})`; g.fillRect(r() * 512, r() * 512, 1 + r() * 2, 1); }
  return tex(c, true, rx, ry);
}

/** the view past the ridge: night sky with a moon, then the village down the hill (snowy hills, pines, cottages with
 *  warm windows, a church and the lit town tree). A tall picture laid behind the scene; aim() slides it so the
 *  village sits just over the ridge whatever the window's shape */
const BACK = 2048, HORIZON = 1700;
function backdrop() {
  const w = BACK, h = BACK, [c, g] = canvas(w, h), r = rng(31), y0 = HORIZON - 260; // y0: the far hills
  const sky = g.createLinearGradient(0, 0, 0, HORIZON); sky.addColorStop(0, '#08102a'); sky.addColorStop(0.6, '#162a58'); sky.addColorStop(1, '#4d67a0');
  g.fillStyle = sky; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 700; i++) { g.fillStyle = `rgba(255,250,235,${0.3 + r() * 0.6})`; g.beginPath(); g.arc(r() * w, r() * (HORIZON - 200), 0.8 + r() * 2.2, 0, TAU); g.fill(); }
  const mx = w * 0.66, my = HORIZON - 330, halo = g.createRadialGradient(mx, my, 30, mx, my, 330); halo.addColorStop(0, 'rgba(220,232,255,.55)'); halo.addColorStop(1, 'rgba(220,232,255,0)');
  g.fillStyle = halo; g.fillRect(mx - 330, my - 330, 660, 660);
  const moon = g.createRadialGradient(mx - 20, my - 20, 6, mx, my, 86); moon.addColorStop(0, '#fffdf2'); moon.addColorStop(1, '#e6e3d2'); g.fillStyle = moon; g.beginPath(); g.arc(mx, my, 84, 0, TAU); g.fill();
  g.fillStyle = 'rgba(170,170,160,.25)'; for (const [dx, dy, rr] of [[-26, -12, 18], [22, 18, 13], [8, -32, 9]]) { g.beginPath(); g.arc(mx + dx, my + dy, rr, 0, TAU); g.fill(); }
  const hill = (yy: number, amp: number, col: string, ph: number) => { g.fillStyle = col; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 8) g.lineTo(x, yy + Math.sin(x / 260 + ph) * amp + Math.sin(x / 70 + ph * 2) * amp * 0.25); g.lineTo(w, h); g.fill(); };
  const tree = (x: number, y: number, s: number, col: string, snow = true) => { for (let k = 0; k < 3; k++) { const ty = y - k * s * 0.5, tw = s * (0.55 - k * 0.13); g.fillStyle = col; g.beginPath(); g.moveTo(x, ty - s * 0.7); g.lineTo(x - tw, ty); g.lineTo(x + tw, ty); g.fill(); if (snow) { g.fillStyle = 'rgba(225,235,250,.75)'; g.beginPath(); g.moveTo(x, ty - s * 0.7); g.lineTo(x - tw * 0.45, ty - s * 0.32); g.lineTo(x + tw * 0.3, ty - s * 0.4); g.fill(); } } };
  const glow = (x: number, y: number, rr: number, a: number) => { const gr = g.createRadialGradient(x, y, 1, x, y, rr); gr.addColorStop(0, `rgba(255,196,110,${a})`); gr.addColorStop(1, 'rgba(255,196,110,0)'); g.fillStyle = gr; g.fillRect(x - rr, y - rr, rr * 2, rr * 2); };
  hill(y0, 40, '#2e4472', 0.4); for (let i = 0; i < 40; i++) tree(r() * w, y0 + 10 + r() * 30, 34 + r() * 26, '#1c3044');
  hill(y0 + 90, 26, '#6c84b4', 1.9);
  const house = (x: number, y: number, s: number) => {
    g.fillStyle = '#3c2f36'; g.fillRect(x - s, y - s * 0.9, s * 2, s * 0.9);
    g.fillStyle = '#dfe7f6'; g.beginPath(); g.moveTo(x - s * 1.25, y - s * 0.85); g.lineTo(x, y - s * 1.75); g.lineTo(x + s * 1.25, y - s * 0.85); g.fill();
    g.fillStyle = '#4a3a3a'; g.fillRect(x + s * 0.45, y - s * 1.75, s * 0.28, s * 0.6); // a chimney
    for (const dx of [-0.55, 0.3]) { glow(x + dx * s + s * 0.12, y - s * 0.45, s * 1.1, 0.4); g.fillStyle = '#ffcf86'; g.fillRect(x + dx * s, y - s * 0.6, s * 0.25, s * 0.28); }
  };
  for (let i = 0; i < 22; i++) house(50 + i * 92 + r() * 40, y0 + 160 + r() * 70, 20 + r() * 12);
  const cx = w * 0.3; g.fillStyle = '#3a2e38'; g.fillRect(cx, y0 + 40, 60, 120); g.beginPath(); g.moveTo(cx - 10, y0 + 44); g.lineTo(cx + 30, y0 - 80); g.lineTo(cx + 70, y0 + 44); g.fill(); glow(cx + 30, y0 + 80, 46, 0.5); g.fillStyle = '#ffd896'; g.fillRect(cx + 22, y0 + 66, 16, 28);
  const tx = w * 0.5, ty = y0 + 230; tree(tx, ty, 110, '#1f4a35', false);
  for (let i = 0; i < 40; i++) { const t = r(), y = ty - t * 95, x = tx + (r() - 0.5) * (1 - t) * 100; glow(x, y, 12, 0.9); g.fillStyle = ['#ffe28a', '#ff8a7a', '#9ee6ff'][i % 3]; g.fillRect(x - 2.5, y - 2.5, 5, 5); }
  g.fillStyle = '#ffe9a0'; g.beginPath(); g.arc(tx, ty - 104, 7, 0, TAU); g.fill(); glow(tx, ty - 104, 34, 0.8);
  hill(HORIZON + 30, 18, '#55699a', 3.2); for (let i = 0; i < 30; i++) tree(r() * w, HORIZON + 70 + r() * 60, 40 + r() * 30, '#1a2c3e'); // the near hillside, mostly hidden by the ridge
  for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(255,255,255,${0.3 + r() * 0.5})`; g.beginPath(); g.arc(r() * w, r() * HORIZON, 1 + r() * 2.4, 0, TAU); g.fill(); } // falling snow
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** see-through diamond mesh for the hood's sides */
function lattice() {
  const [c, g] = canvas(256, 64); g.clearRect(0, 0, 256, 64); g.strokeStyle = '#fff'; g.lineWidth = 3;
  for (let x = -64; x < 320; x += 16) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 64, 64); g.stroke(); g.beginPath(); g.moveTo(x + 64, 0); g.lineTo(x, 64); g.stroke(); }
  g.lineWidth = 6; g.beginPath(); g.moveTo(0, 2); g.lineTo(256, 2); g.moveTo(0, 62); g.lineTo(256, 62); g.stroke();
  return tex(c, false, 4, 1);
}

/** a chimney sweep's brush: a ball of wire bristles on a twisted steel rod with a ring at the end. Origin = the
 *  middle of the ball, the rod along +y */
function sweepBrush() {
  const g = new THREE.Group(), r = rng(17), N = 280;
  const wire = new THREE.MeshStandardMaterial({ color: 0x4a4540, metalness: 0.55, roughness: 0.55 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x8f8b86, metalness: 0.85, roughness: 0.32, normalMap: dentNormal(), normalScale: new THREE.Vector2(0.3, 0.3) });
  const brass = new THREE.MeshStandardMaterial({ color: 0xb8893e, metalness: 0.85, roughness: 0.35 });
  const bristle = new THREE.CylinderGeometry(0.0022, 0.0012, 0.12, 4, 1).translate(0, 0.06, 0);
  const head = new THREE.InstancedMesh(bristle, wire, N), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), d = new THREE.Vector3(), s = new THREE.Vector3();
  for (let i = 0; i < N; i++) { // even directions round the ball (a Fibonacci sphere), a little ragged
    const y = 1 - (i + 0.5) * 2 / N, rr = Math.sqrt(1 - y * y), a = i * 2.39996;
    d.set(Math.cos(a) * rr + (r() - 0.5) * 0.1, y * 0.85, Math.sin(a) * rr + (r() - 0.5) * 0.1).normalize();
    q.setFromUnitVectors(up, d); m.compose(new THREE.Vector3(), q, s.setScalar(0.85 + r() * 0.3)); head.setMatrixAt(i, m);
  }
  head.castShadow = true; g.add(head);
  const hub = new THREE.Mesh(new THREE.SphereGeometry(0.026, 20, 14), steel); g.add(hub);
  const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.017, 0.07, 18), brass); ferrule.position.y = 0.085; g.add(ferrule);
  const L = 1.35;
  for (const ph of [0, Math.PI]) { // two wires twisted together
    const pts: THREE.Vector3[] = []; for (let i = 0; i <= 60; i++) { const t = i / 60, a = t * 46 + ph; pts.push(new THREE.Vector3(Math.cos(a) * 0.006, 0.11 + t * (L - 0.15), Math.sin(a) * 0.006)); }
    const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 240, 0.0065, 6), steel); tube.castShadow = true; g.add(tube);
  }
  const eye = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.007, 10, 28), steel); eye.position.y = L + 0.02; g.add(eye);
  g.traverse((o) => { (o as THREE.Mesh).raycast = () => {}; }); // the brush never stands between the finger and the soot
  return g;
}

/** a felt sprig of holly: two spiky leaves and three berries */
function holly() {
  const g = new THREE.Group(), sh = new THREE.Shape(), n = 3, L = 0.17, W = 0.045;
  sh.moveTo(0, 0); for (let i = 1; i <= n; i++) { const x = (i / n) * L; sh.quadraticCurveTo(x - L / n / 2, W * 0.55, x, W * (i < n ? 1 : 0)); } for (let i = n - 1; i >= 0; i--) { const x = (i / n) * L; sh.quadraticCurveTo(x + L / n / 2, -W * 0.55, x, -W * (i > 0 ? 1 : 0)); }
  const leaf = new THREE.ExtrudeGeometry(sh, { depth: 0.008, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 3, curveSegments: 6 }), green = feltMat(0x2e6b38, feltNormal(2, 2, 2.5), 0.6);
  for (const [a, tilt] of [[0.5, 0.25], [2.5, -0.2]] as const) { const m = new THREE.Mesh(leaf, green); m.rotation.set(-Math.PI / 2 + tilt, a, 0); m.castShadow = true; g.add(m); }
  const red = new THREE.MeshPhysicalMaterial({ color: 0xc4202a, roughness: 0.45, clearcoat: 0.4, sheen: 0.5, sheenColor: new THREE.Color(1, 0.6, 0.6) });
  for (const [x, z] of [[0, 0], [0.03, 0.02], [-0.01, 0.034]] as const) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.022, 18, 12), red); b.position.set(x, 0.025, z); b.castShadow = true; g.add(b); }
  return g;
}

/** the sweep's felt tool bag, open at the top: a striped towel over the edge, a tin with a lid, a tied cloth sack */
function toolBag() {
  const g = new THREE.Group(), fn = feltNormal(2, 2, 2.4, 6);
  const brown = feltMat(0x7a5634, fn, 0.7), dark = feltMat(0x5a3d24, fn, 0.7), cream = feltMat(0xeee4d2, fn, 0.6);
  const body = rbox(0.48, 0.3, 0.26, 0.07, brown); body.position.y = 0.15; body.castShadow = body.receiveShadow = true; g.add(body);
  const inside = rbox(0.42, 0.02, 0.2, 0.01, feltMat(0x2a1c12, null)); inside.position.y = 0.295; g.add(inside);
  const pocket = rbox(0.3, 0.15, 0.04, 0.03, dark); pocket.position.set(0, 0.13, 0.13); pocket.castShadow = true; g.add(pocket);
  const strap = rbox(0.05, 0.2, 0.015, 0.006, dark); strap.position.set(0.09, 0.19, 0.153); g.add(strap);
  const buckle = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.006, 8, 4), new THREE.MeshStandardMaterial({ color: 0xc09040, metalness: 0.85, roughness: 0.3 }));
  buckle.rotation.z = Math.PI / 4; buckle.scale.set(1, 0.8, 1); buckle.position.set(0.09, 0.13, 0.162); g.add(buckle);
  // a stitched seam round the rim
  const stitch = new THREE.MeshStandardMaterial({ color: 0xe8d8b8, roughness: 0.8 });
  for (let i = 0; i < 22; i++) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.003, 0.004), stitch); const x = -0.21 + i * 0.02; s.position.set(x, 0.27, 0.132); g.add(s); }
  // a towel with red stripes, folded over the front edge
  const [tc, tg] = canvas(64); tg.fillStyle = '#f2ece0'; tg.fillRect(0, 0, 64, 64); tg.fillStyle = '#c23a32'; for (const y of [40, 48]) tg.fillRect(0, y, 64, 4);
  const towelMat = new THREE.MeshPhysicalMaterial({ map: tex(tc, true), roughness: 0.95, sheen: 0.8, sheenColor: new THREE.Color(0.6, 0.6, 0.6), normalMap: fn, normalScale: new THREE.Vector2(0.8, 0.8) });
  const t1 = rbox(0.16, 0.025, 0.14, 0.01, towelMat); t1.position.set(-0.11, 0.31, 0.05); t1.castShadow = true; g.add(t1);
  const t2 = rbox(0.16, 0.16, 0.025, 0.01, towelMat); t2.position.set(-0.11, 0.23, 0.14); t2.rotation.x = 0.12; t2.castShadow = true; g.add(t2);
  // the tin
  const tin = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, metalness: 0.8, roughness: 0.35, normalMap: dentNormal(1, 1, 0.8), normalScale: new THREE.Vector2(0.4, 0.4) });
  const can = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.15, 28), tin); can.position.set(0.06, 0.36, -0.02); can.castShadow = true; g.add(can);
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.02, 28), tin); lid.position.set(0.06, 0.44, -0.02); g.add(lid);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.004, 8, 20, Math.PI), tin); handle.position.set(0.06, 0.45, -0.02); g.add(handle);
  // the sack, tied with red yarn
  const sack = new THREE.Mesh(new THREE.SphereGeometry(0.075, 24, 16), cream); sack.scale.set(1, 1.1, 0.95); sack.position.set(0.17, 0.36, 0.02); sack.castShadow = true; g.add(sack);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.022, 0.05, 16), cream); neck.position.set(0.17, 0.46, 0.02); g.add(neck);
  const tie = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.006, 8, 20), feltMat(0xc0282c, null)); tie.rotation.x = Math.PI / 2; tie.position.set(0.17, 0.445, 0.02); g.add(tie);
  return g;
}

class Chimney implements Minigame {
  readonly kind = 'chimney' as const;
  private readonly ctx: MgCtx;
  private stage!: Closeup;
  private root: HTMLElement | null = null; private cv!: HTMLCanvasElement; private g!: CanvasRenderingContext2D;
  private w = 0; private h = 0; private dpr = 1; private t = 0;
  private phase: 'cap' | 'scrub' | 'done' = 'cap';
  private cap!: THREE.Group; private capY = 0; private capFly = -1; private drag: { y0: number } | null = null; private capDrop = 0;
  private soot!: THREE.Mesh; private sootCv!: HTMLCanvasElement; private sootG!: CanvasRenderingContext2D; private sootTex!: THREE.CanvasTexture;
  private gauge = 0; private scrub: { x: number; y: number } | null = null; private samples: { t: number; d: number }[] = []; private cool = 0; private rasp = 0;
  private lumps: Lump[] = []; private lumpGeo!: THREE.BufferGeometry; private lumpMat!: THREE.Material;
  private specks: { x: number; y: number; vy: number; t: number }[] = [];
  private brush!: THREE.Group; private brushAt = new THREE.Vector3(); private brushOn = false; private shake = 0;
  private lamp!: ReturnType<typeof lantern>;
  private hint = firstTime('chimney');
  private aimed = 0;
  private readonly V = new THREE.Vector3(); private readonly S = new THREE.Vector2();
  private readonly ray = new THREE.Raycaster(); private readonly plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -BRUSH_Y);

  constructor(ctx: MgCtx) { this.ctx = ctx; }

  mount(el: HTMLElement) {
    this.root = el.closest('#mg'); this.root?.classList.add('three');
    this.stage = new Closeup(this.ctx.renderer); this.stage.fit(el.parentElement ?? el);
    const sc = this.stage.scene;
    // a moonlit night: cool light from behind and above, the lantern warm in front
    sc.background = backdrop();
    for (const o of sc.children) { const l = o as THREE.HemisphereLight; if (l.isHemisphereLight) { l.intensity = 0.5; l.color.set(0xb9ccff); l.groundColor.set(0x3a2a26); } }
    sc.environmentIntensity = 0.3; this.stage.key.intensity = 1.1; this.stage.key.color.set(0xdfe8ff); this.stage.key.position.set(-1.5, 5, -2.5);

    // the roof: tiles from the ridge just behind the stack down past the viewer, snow lying in drifts, a snowy ridge
    // roll; past the ridge the roof falls away out of sight and the village shows
    const roofGeo = new THREE.PlaneGeometry(9, RIDGE + 4.5).rotateX(-Math.PI / 2).translate(0, 0, (4.5 - RIDGE) / 2);
    const fn = feltNormal(10, 10, 1.6, 5);
    const roof = new THREE.Mesh(roofGeo, new THREE.MeshStandardMaterial({ map: roofTiles(10, 6.5), roughness: 0.85, normalMap: fn, normalScale: new THREE.Vector2(0.5, 0.5) }));
    roof.rotation.x = TILT; roof.position.y = 0.05; roof.receiveShadow = true; sc.add(roof);
    const snowSolid = feltMat(0xbac6da, feltNormal(3, 3, 2, 8), 0.7, 0.6);
    const ridge = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 9, 8, 24).rotateZ(Math.PI / 2), snowSolid); ridge.scale.set(1, 0.55, 0.8); ridge.position.set(0, roofY(-RIDGE) + 0.05, -RIDGE); sc.add(ridge);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(9, 3).rotateX(-Math.PI / 2).translate(0, 0, -1.5), roof.material); back.rotation.x = -1.0; back.position.set(0, roofY(-RIDGE), -RIDGE); sc.add(back);
    // the stack: felt bricks, sunk into a drift where it meets the roof
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(R_OUT, R_OUT + 0.015, TOP + 0.6, 72, 1, true), new THREE.MeshPhysicalMaterial({ map: feltBricks(3, 1.5), roughness: 0.95, sheen: 0.7, sheenRoughness: 0.5, sheenColor: new THREE.Color(0.6, 0.45, 0.4), normalMap: feltNormal(4, 2, 2.2, 2), normalScale: new THREE.Vector2(0.7, 0.7) }));
    wall.position.y = TOP - 0.06 - (TOP + 0.6) / 2; wall.castShadow = wall.receiveShadow = true; sc.add(wall);
    const drift = new THREE.Group(); drift.rotation.x = TILT; drift.position.y = 0.05; sc.add(drift);
    const dr = new THREE.Mesh(new THREE.TorusGeometry(R_OUT + 0.02, 0.07, 16, 72).rotateX(Math.PI / 2), snowSolid); dr.scale.set(1, 0.5, 1); dr.receiveShadow = true; drift.add(dr);
    // the crown: chunky grey stone blocks, each with its own lump of snow (thicker on the outer edge, none inside)
    const stone = feltMat(0x6c6965, feltNormal(1, 1, 2.6, 11), 0.8, 0.6), r = rng(5), NB = 12;
    const mortar = new THREE.Mesh(new THREE.RingGeometry(R_IN - 0.005, R_OUT + 0.02, 72, 1).rotateX(-Math.PI / 2), feltMat(0x6e6a64, null)); mortar.position.y = TOP + 0.035; sc.add(mortar);
    for (let i = 0; i < NB; i++) {
      const a = (i / NB) * TAU + 0.13, rr = (R_IN + R_OUT + 0.09) / 2, hgt = 0.12 + (r() - 0.5) * 0.02;
      const b = rbox(0.2, hgt, 0.2, 0.035, stone); b.position.set(Math.cos(a) * rr, TOP + 0.01 + (hgt - 0.12) / 2, Math.sin(a) * rr); b.rotation.y = Math.PI / 2 - a + (r() - 0.5) * 0.06;
      b.castShadow = b.receiveShadow = true; sc.add(b);
      const sn = rbox(0.15 + r() * 0.04, 0.035, 0.07 + r() * 0.04, 0.016, snowSolid); sn.position.set(Math.cos(a) * (rr + 0.055), TOP + 0.07 + hgt / 2 - 0.06, Math.sin(a) * (rr + 0.055)); sn.rotation.y = b.rotation.y + (r() - 0.5) * 0.2; sn.castShadow = true; sc.add(sn);
      if (r() < 0.55) { const lip = new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 10), snowSolid); lip.scale.set(1.4, 0.6, 0.8); lip.position.set(Math.cos(a) * (R_OUT + 0.06), TOP + 0.04, Math.sin(a) * (R_OUT + 0.06)); lip.rotation.y = -a; sc.add(lip); }
    }
    // the flue: darker brick going down into the black (dimmer with depth, painted in the vertex colours)
    const flueGeo = new THREE.CylinderGeometry(R_IN, R_IN, 1.4, 64, 8, true), fp = flueGeo.attributes.position, fc = new Float32Array(fp.count * 3);
    for (let i = 0; i < fp.count; i++) { const k = Math.pow((fp.getY(i) + 0.7) / 1.4, 2.6), v = 0.04 + k * 0.96; fc[i * 3] = fc[i * 3 + 1] = fc[i * 3 + 2] = v; }
    flueGeo.setAttribute('color', new THREE.BufferAttribute(fc, 3));
    const flue = new THREE.Mesh(flueGeo, new THREE.MeshStandardMaterial({ map: feltBricks(2, 1.6), vertexColors: true, roughness: 1, side: THREE.BackSide, normalMap: feltNormal(3, 2, 2, 4), normalScale: new THREE.Vector2(0.6, 0.6) }));
    flue.position.y = TOP - 0.7; flue.receiveShadow = true; sc.add(flue);
    const bounce = new THREE.PointLight(0xffc890, 1.4, 1.6, 1.5); bounce.position.set(0, TOP + 0.25, 0.3); sc.add(bounce); // the lantern's glow reaching into the top of the flue
    const deep = new THREE.Mesh(new THREE.CircleGeometry(R_IN, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x030202 })); deep.position.y = TOP - 1.35; sc.add(deep);
    // soot on the upper flue: an alpha map we scrub away (blotchy, thickest at the top where the smoke cools)
    this.sootCv = document.createElement('canvas'); this.sootCv.width = 512; this.sootCv.height = 64; this.sootG = this.sootCv.getContext('2d')!;
    const sg = this.sootG, grad = sg.createLinearGradient(0, 0, 0, 64); grad.addColorStop(0, '#fff'); grad.addColorStop(0.75, '#f4f4f4'); grad.addColorStop(1, '#9a9a9a');
    sg.fillStyle = grad; sg.fillRect(0, 0, 512, 64); // thick at the top where the smoke cools, thinning lower down
    for (let i = 0; i < 70; i++) { sg.fillStyle = `rgba(0,0,0,${0.08 + Math.random() * 0.18})`; sg.beginPath(); sg.ellipse(Math.random() * 512, 20 + Math.random() * 44, 4 + Math.random() * 14, 3 + Math.random() * 8, 0, 0, TAU); sg.fill(); }
    this.sootTex = new THREE.CanvasTexture(this.sootCv);
    this.soot = new THREE.Mesh(new THREE.CylinderGeometry(R_IN - 0.004, R_IN - 0.004, 0.5, 64, 1, true), new THREE.MeshStandardMaterial({ color: 0x090706, roughness: 1, alphaMap: this.sootTex, transparent: true, side: THREE.BackSide, depthWrite: false }));
    this.soot.position.y = TOP - 0.27; sc.add(this.soot);

    // the hood: a snowy tin dome with a rusty rim band, diamond mesh sides, a knob on top
    this.cap = new THREE.Group(); this.cap.position.y = TOP + 0.07; sc.add(this.cap);
    const rs = rust(2, 0.4), tin = new THREE.MeshStandardMaterial({ color: 0x9ba2a9, metalness: 0.7, roughness: 0.5, normalMap: dentNormal(3, 3, 1.6), normalScale: new THREE.Vector2(0.8, 0.8), side: THREE.DoubleSide });
    const band = new THREE.MeshStandardMaterial({ map: rs.map, normalMap: rs.normal, metalness: 0.6, roughness: 0.6 });
    const dome = [[0.001, 0.31], [0.1, 0.3], [0.24, 0.26], [0.36, 0.2], [0.44, 0.155], [0.46, 0.14], [0.45, 0.13], [0.38, 0.15], [0.001, 0.29]].map(([x, y]) => new THREE.Vector2(x, y));
    const hat = new THREE.Mesh(new THREE.LatheGeometry(dome, 72), tin); hat.castShadow = true; this.cap.add(hat);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.462, 0.462, 0.035, 72, 1, true), band); rim.position.y = 0.135; rim.castShadow = true; this.cap.add(rim);
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.13, 48, 1, true), new THREE.MeshStandardMaterial({ color: 0x6f6a64, metalness: 0.7, roughness: 0.5, alphaMap: lattice(), alphaTest: 0.5, side: THREE.DoubleSide }));
    mesh.position.y = 0.068; mesh.castShadow = true; this.cap.add(mesh);
    for (const y of [0.006, 0.13]) { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.01, 8, 64).rotateX(Math.PI / 2), band); ring.position.y = y; this.cap.add(ring); }
    for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + 0.4, st = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.13, 0.012), band); st.position.set(Math.cos(a) * 0.345, 0.068, Math.sin(a) * 0.345); st.rotation.y = Math.PI / 2 - a; this.cap.add(st); }
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.045, 24, 16), tin); knob.position.y = 0.375; this.cap.add(knob);
    for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU, rv = new THREE.Mesh(new THREE.SphereGeometry(0.011, 10, 8), band); rv.position.set(Math.cos(a) * 0.463, 0.135, Math.sin(a) * 0.463); this.cap.add(rv); }
    // snow over the top: a soft cushion, lumpy at the edge, the knob poking through
    const capSnow = new THREE.Mesh(new THREE.LatheGeometry([[0.001, 0.3], [0.3, 0.235], [0.355, 0.2], [0.37, 0.215], [0.33, 0.245], [0.24, 0.3], [0.12, 0.345], [0.001, 0.36]].map(([x, y]) => new THREE.Vector2(x, y)), 64), snowSolid);
    const cp = capSnow.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < cp.count; i++) { const x = cp.getX(i), z = cp.getZ(i), rr = Math.hypot(x, z), a = Math.atan2(z, x), k = 1 + (Math.sin(a * 5) * 0.06 + Math.sin(a * 11 + 1) * 0.04) * Math.min(1, rr / 0.2); cp.setX(i, x * k); cp.setZ(i, z * k); }
    capSnow.geometry.computeVertexNormals(); capSnow.castShadow = true; this.cap.add(capSnow);

    // on the roof: the lantern, the tool bag, holly in the drift, and the brush leaning on the crown
    this.lamp = lantern(0.85, 3.2); this.lamp.g.position.set(-0.64, roofY(0.42) + 0.4, 0.42); sc.add(this.lamp.g);
    const bag = toolBag(); bag.position.set(0.68, roofY(0.5) - 0.02, 0.5); bag.rotation.set(TILT, -0.45, 0); sc.add(bag);
    const ho = holly(); ho.position.set(-0.22, roofY(0.56) + 0.05, 0.56); ho.scale.setScalar(1.3); ho.rotation.set(TILT, 0.3, 0); sc.add(ho);
    this.brush = sweepBrush(); sc.add(this.brush); this.restBrush();

    this.lumpGeo = new THREE.IcosahedronGeometry(0.05, 3); this.lumpMat = new THREE.MeshStandardMaterial({ color: 0x1a1512, roughness: 1 });
    this.cv = document.createElement('canvas'); this.cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none';
    el.append(this.cv); this.g = this.cv.getContext('2d')!;
    this.cv.addEventListener('pointerdown', this.onDown); this.cv.addEventListener('pointermove', this.onMove);
    this.cv.addEventListener('pointerup', this.onUp); this.cv.addEventListener('pointercancel', this.onUp);
    this.resize();
  }

  resume(done: number) { if (done >= 1) { this.phase = 'scrub'; this.capFly = 9; this.capRest(1); } }

  resize() {
    this.dpr = Math.min(devicePixelRatio, 2); this.w = this.cv.clientWidth; this.h = this.cv.clientHeight;
    this.cv.width = Math.round(this.w * this.dpr); this.cv.height = Math.round(this.h * this.dpr);
  }

  /** the hood on its way (k 0..1) from the top to the roof behind on the left, leaning on the stack */
  private capRest(k: number) {
    const arc = Math.sin(k * Math.PI), x = -k * 0.62, z = -k * 0.55, y0 = TOP + 0.07 + 0.35;
    this.cap.position.set(x, y0 + arc * 0.3 + k * (TOP - 0.25 - y0), z); this.cap.rotation.set(-k * 0.35, k * 0.5, k * 1.05);
  }

  /** the brush leaning on the crown at the right, its rod down to the roof by the bag */
  private restBrush() { this.pose(this.V.set(0.6, TOP + 0.12, 0.08), new THREE.Vector3(0.95, -0.1, 0.52)); this.brushOn = false; }
  /** put the brush's ball at `head` with its rod pointing at `toward` */
  private pose(head: THREE.Vector3, toward: THREE.Vector3) {
    this.brush.position.copy(head); this.brush.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), toward.clone().sub(head).normalize());
  }

  /** looking down into the top from the front, close enough that the opening fills most of the window */
  private aim() {
    const a = this.stage.aspect; if (Math.abs(a - this.aimed) < 1e-4) return; this.aimed = a;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < 8; i++) { const q = (i / 8) * TAU; pts.push(new THREE.Vector3(Math.cos(q) * 0.62, TOP + 0.1, Math.sin(q) * 0.62)); }
    pts.push(new THREE.Vector3(0, TOP + 0.75, 0)); // room above for the hood to lift
    this.stage.frame(pts, new THREE.Vector3(0, 1.25, 1), new THREE.Vector3(0, TOP + 0.04, 0), 0.8, 0.76);
    // the backdrop: one screen shows 1024 of its rows; the horizon row goes where the ridge is on screen
    const bg = this.stage.scene.background as THREE.Texture, ry = this.scr(this.V.set(0, roofY(-RIDGE) + 0.1, -RIDGE)).y / Math.max(1, this.h), rep = 1024 / BACK;
    bg.repeat.set(Math.min(1, a * rep), rep); bg.offset.set(0.5 - bg.repeat.x / 2, 1 - HORIZON / BACK - (1 - ry) * rep);
  }

  private scr(p: THREE.Vector3) { return this.stage.toScreen(p, this.S).clone(); }
  /** the flue's opening on screen: centre and radii */
  private get mouth() {
    const c = this.scr(this.V.set(0, TOP, 0)), e1 = this.scr(this.V.set(R_IN, TOP, 0)), e2 = this.scr(this.V.set(0, TOP, R_IN));
    return { x: c.x, y: c.y, rx: Math.abs(e1.x - c.x), ry: Math.abs(e2.y - c.y) };
  }

  /** the brush follows the finger: its ball on the working level inside the flue, the rod up towards me */
  private brushTo(x: number, y: number) {
    this.ray.setFromCamera(new THREE.Vector2((x / this.w) * 2 - 1, -(y / this.h) * 2 + 1), this.stage.cam);
    const p = this.ray.ray.intersectPlane(this.plane, this.V); if (!p) return;
    const rr = Math.hypot(p.x, p.z); if (rr > BRUSH_R) p.multiplyScalar(BRUSH_R / rr); p.y = BRUSH_Y;
    this.brushAt.copy(p); this.brushOn = true;
  }

  private onDown = (e: PointerEvent) => {
    if (this.hint.show) { this.hint.show = false; this.hint.seen(); }
    const x = e.offsetX, y = e.offsetY, m = this.mouth;
    if (this.phase === 'cap' && this.capFly < 0) {
      const c = this.scr(this.V.set(0, TOP + 0.25, 0));
      if (Math.hypot(x - c.x, (y - c.y) * 1.3) > Math.max(70, m.rx * 1.3)) return;
      try { this.cv.setPointerCapture(e.pointerId); } catch { /* a pointer that is already gone */ }
      this.drag = { y0: y };
    } else if (this.phase === 'scrub') {
      const dx = (x - m.x) / (m.rx * 1.35), dy = (y - m.y) / (m.ry * 1.6);
      if (dx * dx + dy * dy > 1) return;
      try { this.cv.setPointerCapture(e.pointerId); } catch { /* a pointer that is already gone */ }
      this.scrub = { x, y }; this.samples = []; this.brushTo(x, y);
    }
  };
  private onMove = (e: PointerEvent) => {
    const x = e.offsetX, y = e.offsetY;
    if (this.drag) {
      this.capY = Math.max(0, Math.min(1, (this.drag.y0 - y) / LIFT_PX));
      if (this.capY >= 1) { this.drag = null; this.capFly = 0; this.ctx.step(true); this.phase = 'scrub'; }
      return;
    }
    if (!this.scrub || this.phase !== 'scrub') return;
    const d = Math.hypot(x - this.scrub.x, y - this.scrub.y); this.scrub = { x, y }; this.brushTo(x, y);
    if (d < 0.5) return;
    this.samples.push({ t: this.t, d }); this.samples = this.samples.filter((s) => this.t - s.t < 0.15);
    const span = Math.max(0.05, this.t - this.samples[0].t), speed = this.samples.reduce((a, s) => a + s.d, 0) / span, panel = this.mouth.rx * 2;
    const hit = this.stage.pick(e.clientX, e.clientY);
    if (hit?.object === this.soot && hit.uv) this.wipe(hit.uv.x, hit.uv.y);
    if (this.cool <= 0 && this.samples.length > 3 && scrubSlip(speed, panel)) { this.knock(); return; }
    this.gauge = Math.min(1, this.gauge + d / (panel * SCRUB_WIDTHS));
    this.rasp += d; if (this.rasp > 55) { this.rasp = 0; this.ctx.cue?.('scrub-chimney'); }
    if (Math.random() < 0.5) this.specks.push({ x: x + (Math.random() - 0.5) * 30, y: y + 6, vy: 40 + Math.random() * 60, t: 0 });
    if (this.gauge >= 1) { this.phase = 'done'; this.scrub = null; this.restBrush(); this.ctx.step(true); }
  };
  private onUp = () => {
    if (this.drag) { this.drag = null; if (this.capY > 0.05) this.capDrop = 1; }
    if (this.scrub) { this.scrub = null; this.restBrush(); }
  };

  /** rub the soot off round where the brush touched the flue (wrapping round the seam) */
  private wipe(u: number, v: number) {
    const g = this.sootG; g.globalCompositeOperation = 'destination-out';
    for (const du of [-1, 0, 1]) { g.beginPath(); g.arc((u + du) * 512, (1 - v) * 64, 26, 0, TAU); g.fillStyle = 'rgba(0,0,0,.35)'; g.fill(); }
    g.globalCompositeOperation = 'source-over'; this.sootTex.needsUpdate = true;
  }

  /** too fast: a clump breaks off and goes down the flue */
  private knock() {
    this.cool = 1; this.scrub = null; this.shake = 0.35; this.restBrush();
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(this.lumpGeo, this.lumpMat), a = Math.random() * TAU, r = R_IN * 0.7;
      m.position.set(Math.cos(a) * r, TOP - 0.1 - Math.random() * 0.1, Math.sin(a) * r); m.scale.setScalar(0.5 + Math.random() * 0.9);
      this.stage.scene.add(m); this.lumps.push({ m, v: new THREE.Vector3(-Math.cos(a) * 0.3, -0.2 - Math.random() * 0.5, -Math.sin(a) * 0.3), t: i * 0.05 });
    }
    this.ctx.step(false);
  }

  update(dt: number) {
    this.t += dt; this.cool = Math.max(0, this.cool - dt); this.shake = Math.max(0, this.shake - dt);
    // the hood: follows the drag up, drops back if let go, flies off to the roof once lifted
    if (this.capDrop > 0) { this.capDrop = Math.max(0, this.capDrop - dt * 5); this.capY *= this.capDrop; if (this.capDrop === 0) this.ctx.cue?.('cap-chimney'); }
    if (this.capFly >= 0 && this.capFly < 9) {
      this.capFly += dt; const k = Math.min(1, this.capFly / 0.6); this.capRest(k);
      if (k >= 1) { this.capFly = 9; this.ctx.cue?.('cap-chimney'); }
    } else if (this.capFly < 0) { this.cap.position.set(0, TOP + 0.07 + this.capY * 0.35, 0); this.cap.rotation.z = this.capY * 0.08 * Math.sin(this.t * 9); }
    // the brush in the flue: the ball where the finger is, scrubbing a little on its own, the rod up out of the top
    if (this.brushOn) {
      const j = this.scrub ? Math.sin(this.t * 40) * 0.008 : 0, head = this.V.copy(this.brushAt).add(new THREE.Vector3(j, 0, -j));
      this.pose(head, new THREE.Vector3(head.x * 1.3, head.y + 0.75, head.z + 1)); // the rod out over the front rim towards me this.brush.rotateY(this.t * 2);
    }
    // soot clumps tumbling into the dark
    for (const l of this.lumps) { l.t -= dt; if (l.t > 0) continue; l.v.y -= 3 * dt; l.m.position.addScaledVector(l.v, dt); l.m.rotation.x += dt * 4; if (l.m.position.y < TOP - 1.3) l.m.visible = false; }
    for (const l of this.lumps.filter((q) => !q.m.visible)) this.stage.scene.remove(l.m);
    this.lumps = this.lumps.filter((q) => q.m.visible);
    if (this.phase === 'done') { const m = this.soot.material as THREE.MeshStandardMaterial; m.opacity = Math.max(0, m.opacity - dt * 2); }
    for (const s of this.specks) { s.t += dt; s.y += s.vy * dt; } this.specks = this.specks.filter((s) => s.t < 0.5);
    const fl = 1 + Math.sin(this.t * 13) * 0.04 + Math.sin(this.t * 7.3) * 0.05; this.lamp.light.intensity = 3.2 * fl; this.lamp.flame.scale.set(1, 1.8 * fl, 1);
    this.aim();
    if (this.shake > 0) { const s = this.shake * 0.02; this.stage.cam.position.x += Math.sin(this.t * 70) * s; this.stage.cam.position.y += Math.cos(this.t * 63) * s; }
    this.stage.render();
    if (this.shake > 0) this.aimed = 0; // put the camera back next frame
    this.draw();
  }

  private draw() {
    const g = this.g, U = this.dpr, m = this.mouth;
    g.setTransform(U, 0, 0, U, 0, 0); g.clearRect(0, 0, this.w, this.h); g.lineCap = 'round';
    const vg = g.createRadialGradient(this.w * 0.5, this.h * 0.5, Math.min(this.w, this.h) * 0.3, this.w * 0.5, this.h * 0.5, Math.hypot(this.w, this.h) * 0.62);
    vg.addColorStop(0, 'rgba(8,14,32,0)'); vg.addColorStop(1, 'rgba(8,14,32,.5)'); g.fillStyle = vg; g.fillRect(0, 0, this.w, this.h); // night falls off at the corners
    if (this.phase === 'cap' && this.capFly < 0) { // an arrow over the hood: up
      const c = this.scr(this.V.set(0, TOP + 0.47 + this.capY * 0.35, 0)), b = Math.sin(this.t * 4) * 5;
      g.strokeStyle = 'rgba(255,244,230,.8)'; g.lineWidth = 5; g.beginPath(); g.moveTo(c.x, c.y - 10 + b); g.lineTo(c.x, c.y - 46 + b); g.stroke();
      g.beginPath(); g.moveTo(c.x - 12, c.y - 34 + b); g.lineTo(c.x, c.y - 48 + b); g.lineTo(c.x + 12, c.y - 34 + b); g.stroke();
    }
    if (this.phase !== 'cap') { // the ring round the top fills as the flue comes clean
      const rx = m.rx * 1.45 + 14, ry = m.ry * 1.45 + 14, top = -Math.PI / 2;
      g.lineWidth = 9; g.strokeStyle = 'rgba(20,26,34,.5)'; g.beginPath(); g.ellipse(m.x, m.y, rx, ry, 0, 0, TAU); g.stroke();
      if (this.gauge > 0) { g.strokeStyle = this.phase === 'done' ? '#86d37c' : '#fff4e6'; g.beginPath(); g.ellipse(m.x, m.y, rx, ry, 0, top, top + this.gauge * TAU); g.stroke(); }
      if (this.cool > 0) { g.strokeStyle = `rgba(214,72,60,${this.cool * 0.8})`; g.lineWidth = 4; g.beginPath(); g.ellipse(m.x, m.y, rx + 8, ry + 8, 0, 0, TAU); g.stroke(); }
    }
    for (const s of this.specks) { g.fillStyle = `rgba(25,20,18,${0.8 * (1 - s.t / 0.5)})`; g.fillRect(s.x, s.y, 3, 3); }
    if (this.hint.show) {
      if (this.phase === 'cap') { const c = this.scr(this.V.set(0, TOP + 0.3, 0)), k = (this.t * 0.9) % 1; mitten(g, c.x, c.y - k * LIFT_PX + 20, k > 0.1); }
      else if (this.phase === 'scrub') mitten(g, m.x + Math.sin(this.t * 3) * m.rx * 0.6, m.y + 10, true);
    }
  }

  dispose() {
    this.cv.removeEventListener('pointerdown', this.onDown); this.cv.removeEventListener('pointermove', this.onMove);
    this.cv.removeEventListener('pointerup', this.onUp); this.cv.removeEventListener('pointercancel', this.onUp);
    this.stage.dispose(); this.lumpGeo.dispose(); this.lumpMat.dispose(); // lumps already gone from the scene were not seen by the stage
    this.root?.classList.remove('three'); this.root = null;
  }
}

MAKERS.chimney = (ctx) => new Chimney(ctx);
