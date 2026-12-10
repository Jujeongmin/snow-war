// clay.ts (from the cozy-3d-character kit; surf() takes an extra glow for lit windows) — 점토처럼 빚는 도구 (three.js 0.186 에서 만듦). 거리 함수 덩어리 → 부드러운 합치기 → 그물 → 겉감 · 털
// 단위: 캐릭터 키 약 1.8~2.8. y = 위, +z = 앞, 발바닥 y = 0
// 예) const c = new Clay([-1,0,-1],[1,2,1],0.026).add(ell(0,1,0,.5),0xb5743f).add(ell(.3,1.4,0,.2),0xffe6bf,0.08);
//     const geo = c.mesh(); scene.add(new THREE.Mesh(geo, surf("fur")), new THREE.Mesh(shells(geo, () => 1), surf("fur", 0.034)));
// 느려질 때) 거리 함수 하나가 다른 모든 덩어리의 그늘 계산에도 쓰인다. 무거운 모양은 멀면 대충 잰 값을 바로 돌려준다 (tube 안의 far 처럼)
import * as THREE from "three";

export type D = (x: number, y: number, z: number) => number;
type RGB = [number, number, number];
const rgb = (c: number): RGB => { const k = new THREE.Color(c); return [k.r, k.g, k.b]; }; // 선형
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ss = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

// ── 모양 ──
/** 타원 공 (rz · rx = 기울기) */
export const ell = (cx: number, cy: number, cz: number, rx: number, ry = rx, rz = rx, az = 0, ax = 0): D => {
  const c = Math.cos(-az), s = Math.sin(-az), c2 = Math.cos(-ax), s2 = Math.sin(-ax);
  return (x, y, z) => {
    let X = x - cx, Y = y - cy, Z = z - cz;
    [X, Y] = [X * c - Y * s, X * s + Y * c];
    [Y, Z] = [Y * c2 - Z * s2, Y * s2 + Z * c2];
    const a = X / rx, b = Y / ry, d = Z / rz, k0 = Math.sqrt(a * a + b * b + d * d);
    const a2 = a / rx, b2 = b / ry, d2 = d / rz, k1 = Math.sqrt(a2 * a2 + b2 * b2 + d2 * d2);
    return k1 < 1e-6 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
  };
};
/** 양 끝 굵기가 다른 알약 */
export const cap = (a: number[], b: number[], ra: number, rb = ra): D => {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l2 = dx * dx + dy * dy + dz * dz;
  return (x, y, z) => {
    const X = x - a[0], Y = y - a[1], Z = z - a[2], t = clamp((X * dx + Y * dy + Z * dz) / l2);
    return Math.hypot(X - dx * t, Y - dy * t, Z - dz * t) - (ra + (rb - ra) * t);
  };
};
/** 가로로 누운 고리 (납작하게 sy) */
export const tor = (cy: number, R: number, r: number, o: { sy?: number; x?: number; z?: number; tilt?: number; ez?: number } = {}): D => {
  const c = Math.cos(o.tilt ?? 0), s = Math.sin(o.tilt ?? 0), sy = o.sy ?? 1, ez = o.ez ?? 1;
  return (x, y, z) => {
    let X = x - (o.x ?? 0), Y = y - cy, Z = (z - (o.z ?? 0)) / ez;
    [X, Y] = [X * c + Y * s, -X * s + Y * c];
    return Math.hypot(Math.hypot(X, Z) - R, Y / sy) * Math.min(1, sy) - r * Math.min(1, sy);
  };
};
/** 휘어진 굵은 관 (꼬리 · 뿔 · 끈). 점들과 굵기들 → d = 거리, t = 가장 가까운 자리 0~1 (줄무늬를 칠할 때) */
export function tube(pts: number[][], rs: number[], n = 24) {
  const cv = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), P = cv.getPoints(n);
  const R = P.map((_, i) => { const u = (i / n) * (rs.length - 1), k = Math.min(rs.length - 2, Math.floor(u)), f = u - k; return rs[k] + (rs[k + 1] - rs[k]) * f * f * (3 - 2 * f); });
  const bb = new THREE.Box3().setFromPoints(P).expandByScalar(Math.max(...R)), far = (x: number, y: number, z: number) => Math.hypot(Math.max(bb.min.x - x, 0, x - bb.max.x), Math.max(bb.min.y - y, 0, y - bb.max.y), Math.max(bb.min.z - z, 0, z - bb.max.z));
  const near = (x: number, y: number, z: number) => {
    let d = 9, t = 0;
    for (let i = 0; i < n; i++) {
      const a = P[i], b = P[i + 1], dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, h = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy + (z - a.z) * dz) / (dx * dx + dy * dy + dz * dz)));
      const e = Math.hypot(x - a.x - dx * h, y - a.y - dy * h, z - a.z - dz * h) - (R[i] + (R[i + 1] - R[i]) * h);
      if (e < d) { d = e; t = (i + h) / n; }
    }
    return [d, t];
  };
  return { d: ((x, y, z) => { const f = far(x, y, z); return f > 0.25 ? f : near(x, y, z)[0]; }) as D, t: (x: number, y: number, z: number) => near(x, y, z)[1], len: cv.getLength() };
}
/** 원점에 빚은 모양을 옮기고 돌린다. 예) loc([0, 1.7, 0], [0, 0, 0.13], cyl(0.4, -0.08, 0.14, 0.03)) */
export const loc = (p: number[], r: number[], d: D): D => {
  const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(r[0], r[1], r[2])).setPosition(p[0], p[1], p[2]).invert().elements;
  return (x, y, z) => d(m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]);
};
/** 둥근 상자 (반 크기 a · b · c, 모서리 둥글기 r). 가방 · 상자 · 책 */
export const box = (a: number, b: number, c: number, r: number): D => (x, y, z) => {
  const X = Math.abs(x) - a + r, Y = Math.abs(y) - b + r, Z = Math.abs(z) - c + r;
  return Math.hypot(Math.max(X, 0), Math.max(Y, 0), Math.max(Z, 0)) + Math.min(Math.max(X, Y, Z), 0) - r;
};
/** 둥근 원기둥 (반지름 R, 아래 y0 ~ 위 y1, 모서리 둥글기 r). 모자 · 컵 · 챙 */
export const cyl = (R: number, y0: number, y1: number, r: number): D => (x, y, z) => {
  const X = Math.hypot(x, z) - R + r, Y = Math.abs(y - (y0 + y1) / 2) - (y1 - y0) / 2 + r;
  return Math.hypot(Math.max(X, 0), Math.max(Y, 0)) + Math.min(Math.max(X, Y), 0) - r;
};
/** 울퉁불퉁 (털 뭉치) */
const hash = (a: number, b: number, c: number) => { let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export const noise = (x: number, y: number, z: number) => {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), f = (t: number) => t * t * (3 - 2 * t), u = f(x - X), v = f(y - Y), w = f(z - Z);
  const L = (a: number, b: number, t: number) => a + (b - a) * t;
  const e = (k: number) => L(L(hash(X, Y, Z + k), hash(X + 1, Y, Z + k), u), L(hash(X, Y + 1, Z + k), hash(X + 1, Y + 1, Z + k), u), v);
  return L(e(0), e(1), w);
};
export const fluff = (d: D, amt = 0.035, freq = 14): D => (x, y, z) => { const e = d(x, y, z); return e > 0.2 ? e - amt : e - (noise(x * freq, y * freq, z * freq) - 0.35) * amt * 2; };
export const mir = (d: D): D => (x, y, z) => d(Math.abs(x), y, z);

type Op = { t: 0 | 1 | 2; d: D; c: RGB; k: number; cw: number };
export class Clay {
  ops: Op[] = [];
  lo: number[]; hi: number[]; res: number;
  constructor(lo: number[], hi: number[], res = 0.026) { this.lo = lo; this.hi = hi; this.res = res; }
  add(d: D, c: number, k = 0.05, cw = 0.012) { this.ops.push({ t: 0, d, c: rgb(c), k: Math.max(k, 1e-4), cw }); return this; }
  paint(d: D, c: number, cw = 0.015) { this.ops.push({ t: 1, d, c: rgb(c), k: 0, cw }); return this; }
  /** 여기까지 칠한 색을 통째로 밝게. 흰 천 · 종이가 그늘에서 회색으로 죽을 때 맨 끝에 1.25~1.6 */
  lift(k: number) { for (const o of this.ops) o.c = [o.c[0] * k, o.c[1] * k, o.c[2] * k]; return this; }
  cut(d: D, k = 0.02) { this.ops.push({ t: 2, d, c: [0, 0, 0], k, cw: 0 }); return this; }
  dist: D = (x, y, z) => {
    let v = 9;
    for (const o of this.ops) {
      if (o.t === 1) continue;
      const e = o.d(x, y, z);
      if (o.t === 0) { const h = clamp(0.5 + (0.5 * (v - e)) / o.k); v = v + (e - v) * h - o.k * h * (1 - h); }
      else { const h = clamp(0.5 - (0.5 * (v + e)) / o.k); v = v + (-e - v) * h + o.k * h * (1 - h); }
    }
    return v;
  };
  color(x: number, y: number, z: number): RGB {
    let v = 9, c: RGB = [1, 1, 1];
    for (const o of this.ops) {
      const e = o.d(x, y, z);
      if (o.t === 2) continue;
      const t = o.t === 1 ? 1 - ss(-o.cw, o.cw, e) : v > 8 ? 1 : ss(-o.cw, o.cw, v - e);
      c = [c[0] + (o.c[0] - c[0]) * t, c[1] + (o.c[1] - c[1]) * t, c[2] + (o.c[2] - c[2]) * t];
      if (o.t === 0) v = Math.min(v, e);
    }
    return c;
  }
  /** 그물로 (surface nets) — 색 · 법선 · 오목한 곳 그늘(around = 다른 덩어리까지) */
  mesh(around: D[] = [], shade = 1): THREE.BufferGeometry {
    const { lo, hi, res, dist } = this, n = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / res) + 1), [nx, ny, nz] = n;
    const V = new Float32Array(nx * ny * nz).fill(1), at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
    const B = 6, far = B * res * 0.95 + 0.05;
    for (let K = 0; K < nz; K += B) for (let J = 0; J < ny; J += B) for (let I = 0; I < nx; I += B) {
      const m = dist(lo[0] + (I + B / 2) * res, lo[1] + (J + B / 2) * res, lo[2] + (K + B / 2) * res), skip = Math.abs(m) > far * 1.5;
      for (let k = K; k < Math.min(nz, K + B); k++) for (let j = J; j < Math.min(ny, J + B); j++) for (let i = I; i < Math.min(nx, I + B); i++)
        V[at(i, j, k)] = skip ? m : dist(lo[0] + i * res, lo[1] + j * res, lo[2] + k * res);
    }
    const id = new Int32Array(nx * ny * nz).fill(-1), P: number[] = [], idx: number[] = [];
    for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      let mask = 0, cnt = 0, sx = 0, sy = 0, sz = 0;
      for (let c = 0; c < 8; c++) if (V[at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))] < 0) mask |= 1 << c;
      if (!mask || mask === 255) continue;
      for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) {
        if (a & b || !!(mask & (1 << a)) === !!(mask & (1 << (a | b)))) continue;
        const va = V[at(i + (a & 1), j + ((a >> 1) & 1), k + (a >> 2))], q = a | b, vb = V[at(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))], t = va / (va - vb);
        sx += (a & 1) + (b === 1 ? t : 0); sy += ((a >> 1) & 1) + (b === 2 ? t : 0); sz += (a >> 2) + (b === 4 ? t : 0); cnt++;
      }
      id[at(i, j, k)] = P.length / 3;
      P.push(lo[0] + (i + sx / cnt) * res, lo[1] + (j + sy / cnt) * res, lo[2] + (k + sz / cnt) * res);
    }
    const quad = (a: number, b: number, c: number, d: number, f: boolean) => { if (Math.min(a, b, c, d) < 0) return; f ? idx.push(a, b, c, a, c, d) : idx.push(a, c, b, a, d, c); };
    for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const v = V[at(i, j, k)] < 0;
      if (v !== V[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], v);
      if (v !== V[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], v);
      if (v !== V[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], v);
    }
    const N: number[] = [], C: number[] = [], e = 0.006, all = [dist, ...around];
    for (let p = 0; p < P.length; p += 3) {
      for (let it = 0; it < 2; it++) { // 겉면에 딱 붙인다
        const [x, y, z] = [P[p], P[p + 1], P[p + 2]], v = dist(x, y, z), gx = dist(x + e, y, z) - dist(x - e, y, z), gy = dist(x, y + e, z) - dist(x, y - e, z), gz = dist(x, y, z + e) - dist(x, y, z - e), l = Math.hypot(gx, gy, gz) || 1;
        const s = clamp(v, -res, res); P[p] -= (gx / l) * s; P[p + 1] -= (gy / l) * s; P[p + 2] -= (gz / l) * s;
        if (it) N.push(gx / l, gy / l, gz / l);
      }
      const [x, y, z] = [P[p], P[p + 1], P[p + 2]], q = N.length - 3; let ao = 1;
      for (const h of [0.05, 0.12, 0.22]) { const X = x + N[q] * h, Y = y + N[q + 1] * h, Z = z + N[q + 2] * h; let m = Y; for (const d of all) m = Math.min(m, d(X, Y, Z)); ao -= clamp(1 - m / h) * 0.2 * shade; }
      const c = this.color(x, y, z); ao = clamp(ao, 0.4, 1);
      C.push(c[0] * ao, c[1] * ao * (0.96 + 0.04 * ao), c[2] * ao * (0.92 + 0.08 * ao));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(C, 3));
    g.setIndex(idx);
    return g;
  }
}

// ── 겉감 ──
export type Surf = "skin" | "felt" | "knit" | "fur" | "cookie" | "boot" | "coat";
const GLSL = `
float h31(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float vn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
float tex(vec3 p){
#if SURF==1
 return vn(p*70.)*.6+vn(p*24.)*.8;
#elif SURF==2
 float u=atan(p.x,p.z)*9.5, v=p.y*17.; float w=abs(fract(u)-.5); float s=.5+.5*sin((v+w*1.5)*6.2832); return s*.9*(1.-smoothstep(.33,.5,w))+.15*vn(p*90.);
#elif SURF==3
 return vn(p*vec3(60.,16.,60.))*1.2+vn(p*vec3(26.,8.,26.))*.8;
#elif SURF==4
 return vn(p*34.)*.7+vn(p*90.)*.5+step(.83,vn(p*20.))*-.5;
#elif SURF==6
 return vn(p*95.)*.35+vn(p*9.)*.9;
#else
 return vn(p*8.)*.3;
#endif
}`;
const KIND: Record<Surf, [number, number, number, number]> = { skin: [0, 0.0, 0.5, 0.4], felt: [1, 0.006, 0.95, 0.5], knit: [2, 0.016, 0.92, 0.45], fur: [3, 0.006, 0.95, 0.7], cookie: [4, 0.009, 0.7, 0.3], boot: [5, 0.0, 0.28, 0.25], coat: [6, 0.007, 0.9, 0.5] }; // [번호, 올록볼록, 거칠기, 가장자리 빛]
const mats = new Map<string, THREE.Material>();
/** 겉감 재질. shell 이 있으면 진짜 털 (바깥으로 밀어 낸 얇은 겹마다 털 가닥만 남긴다) */
export function surf(kind: Surf, shell = 0, glow = 0): THREE.Material {
  const key = kind + shell + "g" + glow, old = mats.get(key);
  if (old) return old;
  const [n, amt, rough, rim] = KIND[kind];
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough });
  m.defines = { ...(m.defines ?? {}), SURF: n, ...(shell ? { SHELL: 1 } : {}) };
  m.customProgramCacheKey = () => key;
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\nvarying vec3 vO;varying vec3 vON;\n#ifdef SHELL\nattribute float lay;attribute float len;varying float vL;varying float vLen;\n#endif`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\nvO=position;vON=normal;\n#ifdef SHELL\nvL=lay;vLen=len;transformed+=(normal+vec3(0.,-.45,0.)*lay)*lay*len*${shell.toFixed(3)};\n#endif`);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vO;varying vec3 vON;uniform mat3 normalMatrix;\n#ifdef SHELL\nvarying float vL;varying float vLen;\n#endif\n${GLSL}`)
      .replace("#include <color_fragment>", `#include <color_fragment>
#ifdef SHELL
 if(vLen<.12) discard; vec3 sp=vO*88.; vec3 ci=floor(sp); float hh=h31(ci+7.); vec3 fp=fract(sp)-.5;
 float keep=hh*.6+.35+vn(vO*9.)*.2; if(vL>keep||length(fp)>.86*(1.-vL*.62)) discard;
 diffuseColor.rgb*=.8+.32*vL;
#endif`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
 {float aa=1.-smoothstep(.0025,.011,length(fwidth(vO))); // the weave fades out once it is finer than a pixel (no shimmer at game distance)
 float t0=tex(vO);const float e=.006;vec3 gg=vec3(tex(vO+vec3(e,0,0))-t0,tex(vO+vec3(0,e,0))-t0,tex(vO+vec3(0,0,e))-t0)/e;vec3 nn=normalize(vON);gg-=dot(gg,nn)*nn;normal=normalize(normal-normalMatrix*gg*${amt.toFixed(4)}*aa);diffuseColor.rgb*=1.+(t0-.6)*${(amt * 14).toFixed(3)}*aa;}`)
      .replace("#include <opaque_fragment>", `{float fr=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),2.6);outgoingLight+=diffuseColor.rgb*${((kind === "skin" ? 0.3 : 0.14) + glow).toFixed(3)};outgoingLight+=(diffuseColor.rgb*.85+vec3(.06,.05,.04))*fr*${rim.toFixed(2)}*1.6;}\n#include <opaque_fragment>`);
  };
  mats.set(key, m);
  return m;
}
/** 털 겹 — 한 번에 그리게 합친다 */
export function shells(g: THREE.BufferGeometry, len: (x: number, y: number, z: number) => number, layers = 9) {
  const p = g.attributes.position.array, n = g.attributes.normal.array, c = g.attributes.color.array, ix = g.index!.array, v = p.length / 3;
  const P = new Float32Array(p.length * layers), N = new Float32Array(p.length * layers), C = new Float32Array(p.length * layers), L = new Float32Array(v * layers), E = new Float32Array(v * layers), I = new Uint32Array(ix.length * layers);
  const le = new Float32Array(v).map((_, i) => len(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]));
  for (let l = 0; l < layers; l++) { E.set(le, l * v); P.set(p, l * p.length); N.set(n, l * p.length); C.set(c, l * p.length); L.fill((l + 1) / layers, l * v, (l + 1) * v); for (let i = 0; i < ix.length; i++) I[l * ix.length + i] = ix[i] + l * v; }
  const o = new THREE.BufferGeometry();
  o.setAttribute("position", new THREE.BufferAttribute(P, 3)); o.setAttribute("normal", new THREE.BufferAttribute(N, 3)); o.setAttribute("color", new THREE.BufferAttribute(C, 3)); o.setAttribute("lay", new THREE.BufferAttribute(L, 1)); o.setAttribute("len", new THREE.BufferAttribute(E, 1)); o.setIndex(new THREE.BufferAttribute(I, 1));
  return o;
}
