// build.ts — clay character kit for the hunt (from the cozy-3d-character kit's proto.ts, trimmed to what the kids use).
// Build collects clay blobs, finish() meshes them; every mesh remembers its clay in userData.clay so a rig can regroup limbs.
// Textures (eyes, face drawings) and materials are cached and shared by every copy: never dispose them per character.
import * as THREE from "three";
import { Clay, type D, ell, cap, tor, shells, surf, type Surf } from "../../town/clay.ts";
export type Style = { body: "bean" | "chibi"; fur: boolean; eye?: number; layers?: number; coarse?: number };
export const SKIN = 0xffd2ae, WHITE = 0xfbf6ee, RED = 0xdb2430, DARK = 0x2a1a14;

/** 얼굴 · 몸 자리 (콩 / 큰 머리) */
const DIM = {
  bean: { hy: 1.36, hr: [0.475, 0.5, 0.46], by: 0.6, br: [0.49, 0.52, 0.46], ey: 1.42, gap: 0.17, es: 0.118, arm: [0.42, 1.0, 0.66, 0.66], top: 1.86, leg: 0.18, hand: 0.125, armR: 0.115 },
  chibi: { hy: 1.27, hr: [0.61, 0.54, 0.55], by: 0.5, br: [0.43, 0.43, 0.38], ey: 1.25, gap: 0.235, es: 0.15, arm: [0.33, 0.7, 0.58, 0.45], top: 1.81, leg: 0.17, hand: 0.125, armR: 0.11 },
};
type Dim = (typeof DIM)["bean"];

/** 머리카락에 다 가려지는 작은 속 머리 */
export const HEAD = [0, 1.27, -0.02, 0.55, 0.5, 0.45];
export class Build {
  g = new THREE.Group();
  parts: { c: Clay; s: Surf; fur: number }[] = [];
  d: Dim;
  bald: D[] = []; // 이 모양들 둘레는 털이 짧다. 눈은 eyes() 가 넣는다. 입 · 모자 · 가방 · 끈은 직접 넣는다: b.bald.push(모자.dist)
  st: Style;
  constructor(st: Style) { this.st = st; this.d = DIM[st.body] as Dim; }
  clay(s: Surf, lo: number[], hi: number[], res = 0.026, fur = 0) { const c = new Clay(lo, hi, res * (this.st.coarse ?? 1)); this.parts.push({ c, s, fur }); return c; }
  all = () => this.parts.map((p) => p.c.dist);
  /** 앞에서 본 (x, y) 자리의 겉면 z · 법선. dir -1 = 뒤에서. 옆과 위는 못 찾는다.
   *  ds 를 안 주면 지금까지 만든 모든 덩어리에서 찾으니 얼굴에 붙일 때는 [몸.dist] 를 준다. 두 덩어리 사이 골에서는 n 이 엉뚱하니 방향을 직접 정한다 */
  hit(x: number, y: number, ds: D[] = this.all(), dir = 1) {
    const f = (a: number, b: number, c: number) => Math.min(...ds.map((d) => d(a, b, c)));
    let z = 1.4 * dir;
    for (let i = 0; i < 60; i++) { const v = f(x, y, z); if (v < 0.001) break; z -= v * 0.8 * dir; if (z * dir < -1) break; }
    const e = 0.01, n = new THREE.Vector3(f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)).normalize();
    return { p: new THREE.Vector3(x, y, z), n };
  }
  slow: string[] = []; // 덩어리마다 걸린 시간 (무거운 것부터 셋)
  finish() {
    const ds = this.all(), took: [string, number][] = [];
    for (const [i, { c, s, fur }] of this.parts.entries()) {
      const t0 = performance.now();
      const geo = c.mesh(ds.filter((d) => d !== c.dist), s === "skin" ? 0.45 : 1), m = new THREE.Mesh(geo, surf(s));
      m.castShadow = m.receiveShadow = true; m.userData.clay = c;
      this.g.add(m);
      if (fur && this.st.fur) { const lo = new Clay(c.lo, c.hi, Math.max(0.04, c.res * 1.6)); lo.ops = c.ops; const f = new THREE.Mesh(shells(lo.mesh(ds.filter((d) => d !== c.dist)), (x, y, z) => { let m = 1; for (const q of this.bald) m = Math.min(m, Math.max(0, q(x, y, z)) / 0.09); return m; }, this.st.layers), surf(s === "skin" ? "fur" : s, fur)); f.receiveShadow = true; f.userData.clay = c; this.g.add(f); }
      took.push([`${i}번째 ${s}`, performance.now() - t0]);
    }
    this.slow = took.sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n, t]) => `${n} ${Math.round(t)}ms`);
    return this.g;
  }
  add(geo: THREE.BufferGeometry, mat: THREE.Material, p: THREE.Vector3, n?: THREE.Vector3, sc = [1, 1, 1]) {
    const m = new THREE.Mesh(geo, mat); m.position.copy(p); m.scale.set(sc[0], sc[1], sc[2]); m.castShadow = true;
    if (n) m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
    this.g.add(m); return m;
  }
}

// ── 얼굴: 반짝이는 큰 눈 (살짝 볼록) + 겉면에 붙인 그림 (입 · 볼 · 눈썹) ──
const tex = new Map<string, THREE.CanvasTexture>();
export function canvas(key: string, w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  let t = tex.get(key);
  if (!t) { const cv = document.createElement("canvas"); cv.width = w; cv.height = h; draw(cv.getContext("2d")!); t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; tex.set(key, t); }
  return t;
}
function eyeTex(iris: string, deep: string) {
  return canvas("eye" + iris, 256, 256, (c) => {
    c.fillStyle = "#2a1712"; c.fillRect(0, 0, 256, 256); // 얇은 테
    const e = (x: number, y: number, rx: number, ry: number, f: string | CanvasGradient) => { c.fillStyle = f; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, 7); c.fill(); };
    const gr = c.createLinearGradient(0, 50, 0, 240); gr.addColorStop(0, deep); gr.addColorStop(0.45, deep); gr.addColorStop(1, iris);
    e(128, 131, 112, 114, "#ffffff"); const sh = c.createLinearGradient(0, 10, 0, 90); sh.addColorStop(0, "rgba(120,90,90,.55)"); sh.addColorStop(1, "rgba(120,90,90,0)"); e(128, 131, 112, 114, sh);
    e(128, 134, 97, 113, "#2a1712"); e(128, 135, 91, 107, gr);
    e(128, 126, 54, 66, "#150a08");
    const lo = c.createRadialGradient(128, 214, 4, 128, 206, 62); lo.addColorStop(0, "rgba(255,240,210,.75)"); lo.addColorStop(1, "rgba(255,240,210,0)");
    e(128, 200, 56, 26, lo);
    e(94, 84, 33, 38, "#fff"); e(166, 172, 15, 17, "rgba(255,255,255,.95)");
  });
}
const EYE = [[1, 1.2, 0.42], [0.6, 1.12, 0.5], [0.76, 1.14, 0.46], [0.84, 1.06, 0.46], [0.76, 1.14, 0.44]]; // 크기 · 세로 비율 · 볼록함
function softTex(kind: number, iris: string, deep: string) {
  return canvas("soft" + kind + iris, 256, 256, (c) => {
    const e = (x: number, y: number, w: number, h: number, f: string | CanvasGradient) => { c.fillStyle = f; c.beginPath(); c.ellipse(x, y, w, h, 0, 0, 7); c.fill(); };
    if (kind === 3) {
      c.fillStyle = "#fffdf8"; c.fillRect(0, 0, 256, 256);
      const g = c.createLinearGradient(0, 60, 0, 210); g.addColorStop(0, "#1c100c"); g.addColorStop(1, "#4a2c1e"); e(128, 140, 74, 80, g); e(102, 108, 24, 26, "#fff"); return;
    }
    const g = c.createLinearGradient(0, 20, 0, 250); g.addColorStop(0, "#1a0f0c"); g.addColorStop(0.5, "#24150f"); g.addColorStop(1, kind === 1 ? "#3a241a" : deep); c.fillStyle = g; c.fillRect(0, 0, 256, 256);
    if (kind !== 1) { const q = c.createRadialGradient(128, 214, 8, 128, 204, kind === 4 ? 118 : 84); q.addColorStop(0, iris); q.addColorStop(kind === 4 ? 0.65 : 0.3, iris + (kind === 4 ? "cc" : "99")); q.addColorStop(1, iris + "00"); c.fillStyle = q; c.fillRect(0, 0, 256, 256); if (kind === 4) e(128, 122, 50, 60, "#160c0a"); }
    e(92, 82, kind === 1 ? 32 : 30, kind === 1 ? 34 : 34, "#fff"); if (kind !== 1) e(168, 176, 12, 13, "rgba(255,255,255,.8)");
  });
}
export function eyes(b: Build, o: { iris?: string; deep?: string; y?: number; gap?: number; s?: number; ds?: D[]; lash?: boolean } = {}) {
  const { d } = b, y = o.y ?? d.ey, gap = o.gap ?? d.gap, s = (o.s ?? d.es) * EYE[b.st.eye ?? 0][0], K = b.st.eye ?? 0;
  const geo = new THREE.SphereGeometry(1, 28, 20); const p = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, 0.5 + p.getX(i) * 0.5, 0.5 + p.getY(i) * 0.5);
  const tx = K ? softTex(K, o.iris ?? "#a8582a", o.deep ?? "#4a2110") : eyeTex(o.iris ?? "#a8582a", o.deep ?? "#4a2110");
  const mat = new THREE.MeshStandardMaterial({ map: tx, roughness: 0.12, emissive: 0xffffff, emissiveMap: tx, emissiveIntensity: K ? 0.12 : 0.28 });
  for (const k of [-1, 1]) {
    const h = b.hit(k * gap, y, o.ds); b.bald.push(ell(h.p.x, h.p.y, h.p.z, s * 0.95, s * 1.2, s)); const n = h.n.clone().lerp(new THREE.Vector3(0, 0, 1), 0.45).normalize();
    b.add(geo, mat, h.p.addScaledVector(n, -s * 0.1), n, [s, s * EYE[K][1], s * EYE[K][2]]);
  }
}
/** 입 · 눈썹 · 주근깨 그림을 얼굴 겉면에 붙인다. 그림판 가장자리는 잘려 보일 수 있으니 넓게 번지는 볼 색은 얼굴 덩어리에 paint() 로 칠한다 */
export function face(b: Build, key: string, cx: number, cy: number, w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, ds?: D[], lift = 0.006) {
  const t = canvas(key, 512, 512, draw), N = 26, P: number[] = [], U: number[] = [], No: number[] = [], I: number[] = [];
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    const u = i / N, v = j / N, q = b.hit(cx + (u - 0.5) * w, cy + (v - 0.5) * h, ds);
    q.p.addScaledVector(q.n, lift); P.push(q.p.x, q.p.y, q.p.z); No.push(q.n.x, q.n.y, q.n.z); U.push(u, v);
    if (i < N && j < N) { const a = j * (N + 1) + i; I.push(a, a + 1, a + N + 2, a, a + N + 2, a + N + 1); }
  }
  for (let i = I.length - 3; i >= 0; i -= 3) { const z = [0, 1, 2].map((k) => P[I[i + k] * 3 + 2]); if (Math.min(...z) < 0 || Math.max(...z) - Math.min(...z) > 0.12) I.splice(i, 3); }
  const on = new Set(I), k0 = I[0] ?? 0; for (let v = 0; v < P.length / 3; v++) if (!on.has(v)) for (let a = 0; a < 3; a++) P[v * 3 + a] = P[k0 * 3 + a]; // 얼굴을 빗나간 점이 크기 상자를 키우지 않게
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(No, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I);
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.22, transparent: true, roughness: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  m.receiveShadow = true; m.renderOrder = 2;
  b.g.add(m);
}
type Ctx = CanvasRenderingContext2D;
export const cheeks = (c: Ctx, x: number, y: number, r: number, col = "255,92,92") => { for (const k of [-1, 1]) { const X = 256 + k * x, g = c.createRadialGradient(X, y, 0, X, y, r); g.addColorStop(0, `rgba(${col},.5)`); g.addColorStop(0.55, `rgba(${col},.3)`); g.addColorStop(1, `rgba(${col},0)`); c.fillStyle = g; c.fillRect(X - r, y - r, 2 * r, 2 * r); } };
export const line = (c: Ctx, w: number, col: string, f: () => void) => { c.lineWidth = w; c.strokeStyle = col; c.lineCap = c.lineJoin = "round"; c.beginPath(); f(); c.stroke(); };
/** 활짝 웃는 입 (혀까지) */
export const grin = (c: Ctx, x: number, y: number, w: number, h: number) => {
  c.save(); c.beginPath(); c.moveTo(x - w, y); c.quadraticCurveTo(x, y + h * 0.35, x + w, y); c.quadraticCurveTo(x + w * 0.75, y + h, x, y + h); c.quadraticCurveTo(x - w * 0.75, y + h, x - w, y); c.closePath(); c.fillStyle = "#6a1616"; c.fill(); c.clip();
  c.fillStyle = "#f0727a"; c.beginPath(); c.ellipse(x, y + h * 1.02, w * 0.62, h * 0.42, 0, 0, 7); c.fill(); c.restore();
  line(c, 7, "#3c1410", () => { c.moveTo(x - w - 5, y - 4); c.quadraticCurveTo(x, y + h * 0.35, x + w + 5, y - 4); });
};
export const brow = (c: Ctx, x: number, y: number, w: number, col: string, up = 10, lw = 13) => { for (const k of [-1, 1]) line(c, lw, col, () => { c.moveTo(256 + k * (x - w), y); c.quadraticCurveTo(256 + k * x, y - up * 2, 256 + k * (x + w), y + up * 0.4); }); };

export function scarf(b: Build, c1: number, c2: number) {
  const { d } = b, y = b.st.body === "bean" ? 1.02 : 0.8, R = b.st.body === "bean" ? 0.46 : 0.37, s = b.clay("knit", [-0.75, 0.2, -0.7], [0.75, 1.3, 0.8], 0.024);
  s.add(tor(y, R, 0.095, { sy: 1.15 }), c1).add(tor(y + 0.07, R * 0.93, 0.075, { tilt: 0.1 }), c1, 0.02);
  s.add(ell(0.2, y - 0.02, R + 0.05, 0.1, 0.095, 0.08), c1, 0.03).add(cap([0.21, y - 0.08, R + 0.05], [0.27, y - 0.38, R * 1.0 + 0.04], 0.07, 0.085), c1, 0.03);
  s.paint((x, yy) => Math.abs(yy - (y - 0.3)) - 0.028, c2, 0.006);
  for (let i = -1; i <= 1; i++) s.add(cap([0.275 + i * 0.05, y - 0.43, R + 0.045], [0.285 + i * 0.062, y - 0.52, R + 0.045], 0.025, 0.02), c2, 0.015);
  void d;
}

