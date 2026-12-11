// Dresses the town (world.ts) as a toy-like winter village: every static part is a vertex-coloured piece merged into
// a handful of meshes (solid, snow, glow), so the whole neighbourhood is a few draw calls. Trees and snowmen are
// instanced. Light from windows and lamps is faked with soft pools on the snow; the moon is the one shadowing light.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Town, House } from './world.ts';
import { rng } from './world.ts';
import { lamp, pineGeometry, porch, shed, snowman, woodpile } from './townprops.ts';

type Bucket = THREE.BufferGeometry[];
const C = new THREE.Color();
function put(b: Bucket, g: THREE.BufferGeometry, m: THREE.Matrix4, col: number | THREE.Color, jitter = 0, R?: () => number) {
  const geo = (g.index ? g.toNonIndexed() : g.clone()).applyMatrix4(m);
  geo.deleteAttribute('uv');
  const n = geo.attributes.position.count, c = new Float32Array(n * 3);
  C.set(col as THREE.ColorRepresentation);
  if (jitter && R) { const k = 1 + (R() - 0.5) * jitter; C.multiplyScalar(k); }
  for (let i = 0; i < n; i++) { c[i * 3] = C.r; c[i * 3 + 1] = C.g; c[i * 3 + 2] = C.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
  b.push(geo);
}
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3();
const mat = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => M.compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), S.set(sx, sy, sz));
const BOX = new THREE.BoxGeometry(1, 1, 1), CYL = new THREE.CylinderGeometry(1, 1, 1, 10), SPH = new THREE.SphereGeometry(1, 12, 8);
/** a rolled sausage of snow along x (length L, radius r, squashed to sy in height), turned by ry */
function roll(b: Bucket, x: number, y: number, z: number, ry: number, L: number, r: number, sy: number, col: number) {
  put(b, new THREE.CapsuleGeometry(r, Math.max(0.01, L - 2 * r), 3, 10).rotateZ(Math.PI / 2), mat(x, y, z, 0, ry, 0, 1, sy, 1), col);
}

/** lite (phones): the ripples only shade the colour, no tilted normal (three fewer noise samples a pixel) */
function snowMaterial(lite = false) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 });
  if (lite) m.defines = { ...(m.defines ?? {}), LITE: 1 };
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; varying vec3 vWn;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.0)).xyz; vWn = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vWp; varying vec3 vWn;
float hs(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(hs(i), hs(i+vec3(1,0,0)), f.x), mix(hs(i+vec3(0,1,0)), hs(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(hs(i+vec3(0,0,1)), hs(i+vec3(1,0,1)), f.x), mix(hs(i+vec3(0,1,1)), hs(i+vec3(1,1,1)), f.x), f.y), f.z); }
float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
// wind-blown snow: soft ripples across the wind, bent and broken up by a slow noise, on gentle lumps
float drift(vec2 p){
  float w = n2(p * 0.35);
  float r = sin(dot(p, vec2(0.83, 0.56)) * 3.1 + w * 7.0) * (0.35 + 0.65 * n2(p * 0.6 + 4.0));
  return r * 0.12 + n2(p * 0.9) * 0.3 + n2(p * 2.7) * 0.07;
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  float nn = vn(vWp * 1.7) * 0.6 + vn(vWp * 6.0) * 0.4;
  // broad patches a shade bluer where the snow lies lower, and the fine grain on top
  float up = smoothstep(0.55, 0.95, vWn.y);
  float lo = n2(vWp.xz * 0.12) * 0.6 + n2(vWp.xz * 0.45) * 0.4;
  // the ripples' crests catch more light than their troughs (read even where the moon is behind)
  float cr = drift(vWp.xz) * 2.2 - 0.35;
  diffuseColor.rgb *= (0.93 + 0.12 * nn) * mix(vec3(1.0), mix(vec3(0.86, 0.91, 1.0), vec3(1.04, 1.03, 1.0), clamp(lo * 0.6 + cr * 0.6, 0.0, 1.0)), up);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  {
    // the ripples tilt the normal (flat ground and the tops of banks), fading out once finer than a few pixels
    float up = smoothstep(0.55, 0.95, vWn.y);
    float fw = length(fwidth(vWp.xz));
    float k = up * (1.0 - smoothstep(0.08, 0.35, fw));
#ifdef LITE
    k = 0.0;
#endif
    if (k > 0.0) {
      const float e = 0.08;
      float d0 = drift(vWp.xz);
      vec2 g = vec2(drift(vWp.xz + vec2(e, 0.0)) - d0, drift(vWp.xz + vec2(0.0, e)) - d0) / e;
      normal = normalize(normal - (viewMatrix * vec4(g.x, 0.0, g.y, 0.0)).xyz * k * 1.6);
    }
  }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  // glints: tiny facets that catch the moon, flicking on and off as the eye moves; none far off (they would only fizz)
  vec3 gc = floor(vWp * 38.0);
  float gl = step(0.986, hs(gc + floor(cameraPosition * 1.7) * 0.173));
  float gd = 1.0 - smoothstep(14.0, 40.0, distance(cameraPosition, vWp));
  totalEmissiveRadiance += vec3(0.75, 0.85, 1.0) * gl * gd * 0.55;`);
  };
  return m;
}
function solidMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; varying vec3 vWn;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.0)).xyz; vWn = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vWp; varying vec3 vWn;
float hs2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  // clapboard on the walls: horizontal boards with a shadow line, a little grain
  float side = 1.0 - abs(vWn.y);
  float b = fract(vWp.y / 0.26);
  float board = mix(1.0, 0.78 + 0.22 * smoothstep(0.0, 0.12, b), side * step(0.5, side));
  float grain = 0.95 + 0.05 * hs2(floor(vec2(vWp.x + vWp.z, vWp.y / 0.26) * vec2(1.5, 1.0)));
  diffuseColor.rgb *= board * grain;
  // the streets and paths (flat, at the ground): packed snow, mottled, with grit and a little slush in the hollows
  float road = step(0.9, vWn.y) * (1.0 - step(0.06, vWp.y));
  if (road > 0.0) {
    vec2 pq = vWp.xz;
    vec2 f = fract(pq * 1.3); f = f * f * (3.0 - 2.0 * f);
    float b0 = hs2(floor(pq * 1.3)), b1 = hs2(floor(pq * 1.3) + vec2(1.0, 0.0)), b2 = hs2(floor(pq * 1.3) + vec2(0.0, 1.0)), b3 = hs2(floor(pq * 1.3) + vec2(1.0, 1.0));
    float mott = mix(mix(b0, b1, f.x), mix(b2, b3, f.x), f.y);
    float grit = hs2(floor(pq * 22.0));
    diffuseColor.rgb *= (0.84 + 0.28 * mott) * (0.94 + 0.1 * grit);
  }`);
  };
  return m;
}

/** props: vertex colour (with baked shade) and a fine grain, no clapboard lines */
function woodMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vWp;
float hs3(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float vn3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(hs3(i), hs3(i+vec3(1,0,0)), f.x), mix(hs3(i+vec3(0,1,0)), hs3(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(hs3(i+vec3(0,0,1)), hs3(i+vec3(1,0,1)), f.x), mix(hs3(i+vec3(0,1,1)), hs3(i+vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  float g = vn3(vWp * vec3(9.0, 2.2, 9.0)) * 0.6 + vn3(vWp * 31.0) * 0.4;
  diffuseColor.rgb *= 0.86 + 0.2 * g;`);
  };
  return m;
}

export interface TownView {
  root: THREE.Group;
  /** wishes: per house, the star over the chimney (null until lit) */
  setWish(i: number, on: boolean): void;
  update(t: number, cam: THREE.Camera): void;
  pools: THREE.Mesh;
  /** lit windows facing the street, where a child might be watching */
  windows: Win[];
}
export interface Win { x: number; y: number; z: number; side: number; house: number; floor: number }

/** one tyre rut, tiling along v: a soft-edged band that wanders a little, mottled where the snow packed unevenly */
function rutTexture() {
  const w = 32, hgt = 256, c = document.createElement('canvas'); c.width = w; c.height = hgt;
  const g = c.getContext('2d')!, img = g.createImageData(w, hgt), d = img.data, T = Math.PI * 2;
  const hs = (i: number) => { const x = Math.sin(i * 127.1) * 43758.5453; return x - Math.floor(x); };
  // smooth periodic noise along the rut (whole cycles only, so the strip tiles)
  const wob = (y: number, k: number, ph: number) => Math.sin(T * k * y / hgt + ph);
  for (let y = 0; y < hgt; y++) {
    const mid = w / 2 + 2.6 * wob(y, 2, 0.4) + 1.2 * wob(y, 5, 2.1);
    const half = 7.5 + 1.6 * wob(y, 3, 1.3) + 0.8 * wob(y, 9, 0.2);
    const depth = 0.72 + 0.18 * wob(y, 4, 2.8) + 0.1 * wob(y, 11, 0.9);
    for (let x = 0; x < w; x++) {
      const e = Math.abs(x + 0.5 - mid) / half;
      let a = e >= 1 ? 0 : (1 - e * e) ** 1.6;                  // soft shoulders, no hard edge
      a *= depth * (0.75 + 0.25 * hs(y * 31 + x * 7));            // packed-snow speckle
      if (hs(y * 13 + x * 3 + 5) > 0.93) a *= 0.45;               // a few clean flecks
      const i = (y * w + x) * 4; d[i] = d[i + 1] = d[i + 2] = 255; d[i + 3] = Math.round(a * 150);
    }
  }
  g.putImageData(img, 0, 0);
  const tx = new THREE.CanvasTexture(c); tx.wrapS = THREE.ClampToEdgeWrapping; tx.wrapT = THREE.RepeatWrapping;
  tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4;
  return tx;
}

export function buildTown(t: Town, opts: { mobile: boolean }): TownView {
  const R = rng(77);
  const solid: Bucket = [], snow: Bucket = [], glow: Bucket = [], pool: Bucket = [], wood: Bucket = [];
  /** tyre ruts pressed into the road snow: soft decal strips, drawn as one mesh */
  const ruts: { x: number; z: number; along: boolean; L: number; v0: number }[] = [];
  const PB = { wood, solid, snow, glow };
  const root = new THREE.Group(); root.name = 'town';

  // ---------------------------------------------------------------- ground, roads, kerb snowbanks
  const G = 260;
  const ground = new THREE.PlaneGeometry(G * 2, G * 2, 1, 1).rotateX(-Math.PI / 2);
  put(snow, ground, mat(0, 0, 0), 0xe3ebf5);
  // street lines are where the roads cross; banks and tracks stop short of each crossing
  const RW = 8, lines = [...new Set(t.roads.filter((r) => r.x1 - r.x0 > r.z1 - r.z0).map((r) => (r.z0 + r.z1) / 2))];
  const doorX = (h: House) => { const n = Math.max(2, Math.floor(h.w / 2.6)); return h.cx - h.w / 2 + (Math.floor(n / 2) + 0.5) * (h.w / n); };
  /** cut the stretch [a, b] by gaps (centre, half width) */
  const cut = (a: number, b: number, gaps: [number, number][]) => {
    let segs: [number, number][] = [[a, b]];
    for (const [c, hw] of gaps) segs = segs.flatMap(([s0, s1]) => (c + hw <= s0 || c - hw >= s1) ? [[s0, s1] as [number, number]] : [[s0, c - hw], [c + hw, s1]].filter(([u, v]) => v - u > 0.6) as [number, number][]);
    return segs;
  };
  for (const r of t.roads) {
    const w = r.x1 - r.x0, d = r.z1 - r.z0, along = w > d;
    // packed snow on the road, a shade darker in the middle where the cars go
    put(solid, BOX, mat((r.x0 + r.x1) / 2, 0.01, (r.z0 + r.z1) / 2, 0, 0, 0, w, 0.02, d), 0x9aa5b7);
    const c = along ? (r.z0 + r.z1) / 2 : (r.x0 + r.x1) / 2, lo = along ? r.x0 : r.z0, hi = along ? r.x1 : r.z1;
    const cross: [number, number][] = lines.map((l) => [l, RW / 2 + 0.9]);
    // the plough's banks along both kerbs, broken at crossings and where a front path comes out
    for (const s of [-1, 1]) {
      const kerb = c + s * RW / 2;
      const gaps = [...cross];
      for (const h of t.houses) {
        if (along && Math.abs(h.cz + h.front * (h.d / 2 + 5.5) - kerb) < 3) gaps.push([doorX(h), 1.3]);
      }
      for (const [a, b] of cut(lo, hi, gaps)) {
        const L = b - a, m = (a + b) / 2;
        // tapered ends: the roll is a capsule, so the bank rounds off by itself
        roll(snow, along ? m : kerb, 0.05, along ? kerb : m, along ? 0 : Math.PI / 2, L, 0.55, 0.45, 0xeef3fa);
      }
    }
    // tyre tracks down each lane, faint, stopping at the crossings
    for (const [a, b] of cut(lo, hi, lines.map((l) => [l, RW / 2]))) {
      const L = b - a, m = (a + b) / 2;
      for (const o of [-2.5, -1.3, 1.3, 2.5]) ruts.push({ x: along ? m : c + o, z: along ? c + o : m, along, L, v0: ruts.length * 0.37 });
    }
  }
  // a shovelled path from each front door to the street
  for (const h of t.houses) {
    const fz = h.cz + h.front * h.d / 2, kerb = h.cz + h.front * (h.d / 2 + 5.5), L = Math.abs(kerb - fz) - 0.9;
    put(solid, BOX, mat(doorX(h), 0.015, (fz + kerb) / 2 + h.front * 0.45, 0, 0, 0, 1.3, 0.02, L), 0xb4bfcf);
  }

  // ---------------------------------------------------------------- houses
  const wishes: THREE.Object3D[] = [];
  const windows: Win[] = [];
  for (const h of t.houses) houseParts(h, solid, snow, glow, pool, R, windows);

  // ---------------------------------------------------------------- props
  const pines = t.props.filter((p) => p.kind === 'pine');
  const houseOf = (x: number, z: number) => t.houses.reduce((a, h) => (Math.abs(h.cx - x) + Math.abs(h.cz - z) < Math.abs(a.cx - x) + Math.abs(a.cz - z) ? h : a));
  for (const p of t.props) {
    if (p.kind === 'lamp') {
      lamp(PB, p.x, p.z, 1);
      lightPool(pool, p.x, p.z, 5.5, 0xffb870, 0.55);
    } else if (p.kind === 'shed') {
      shed(PB, p.x, p.z, p.w!, p.d!, p.h!, Math.sign(p.z - houseOf(p.x, p.z).cz) || 1, R);
    } else if (p.kind === 'woodpile') {
      woodpile(PB, p.x, p.z, p.w!, p.d!, p.h!, Math.sign(houseOf(p.x, p.z).cz - p.z) || 1, R);
    } else if (p.kind === 'porch') {
      porch(PB, p.x, p.z, p.w!, p.d!, p.h!, Math.sign(p.z - houseOf(p.x, p.z).cz) || 1, R);
    } else if (p.kind === 'snowman') {
      snowman(PB, p.x, p.z, p.r, p.s, R);
    }
  }

  const solidMat = solidMaterial(), snowMat = snowMaterial(opts.mobile);
  const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: true });
  const mk = (b: Bucket, m: THREE.Material, shadow: boolean) => {
    const g = mergeGeometries(b, false)!; g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, m); mesh.castShadow = shadow; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; root.add(mesh); return mesh;
  };
  mk(solid, solidMat, true); mk(snow, snowMat, true); mk(glow, glowMat, false); mk(wood, woodMaterial(), true);
  // soft additive light pools on the snow under windows and lamps
  const poolTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!; const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); const tx = new THREE.CanvasTexture(c); return tx; })();
  const poolGeo = mergeGeometries(pool.map((g) => { const uv = g.attributes.uv; void uv; return g; }), false)!;
  const pools = new THREE.Mesh(poolGeo, new THREE.MeshBasicMaterial({ map: poolTex, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: true, toneMapped: false }));
  pools.renderOrder = 2; pools.matrixAutoUpdate = false; root.add(pools);
  // tyre ruts: soft, wobbly, mottled strips (not hard bars), faded out near the crossings
  if (ruts.length) {
    const W = 0.62, REP = 7, pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (const r of ruts) {
      const h = r.L / 2, n = pos.length / 3, v1 = r.v0 + r.L / REP;
      // corners: across (-W/2..W/2) x along (-h..h); u runs across the rut, v along it
      for (const [a, b, u, v] of [[-W / 2, -h, 0, r.v0], [W / 2, -h, 1, r.v0], [W / 2, h, 1, v1], [-W / 2, h, 0, v1]] as const) {
        if (r.along) pos.push(r.x + b, 0.024, r.z + a); else pos.push(r.x + a, 0.024, r.z + b);
        uv.push(u, v);
      }
      // swapping the axes mirrors the quad, so the cross-street strips wind the other way to keep facing up
      if (r.along) idx.push(n, n + 1, n + 2, n, n + 2, n + 3); else idx.push(n, n + 2, n + 1, n, n + 3, n + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length).fill(0).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setIndex(idx); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: rutTexture(), color: 0x66748a, roughness: 0.95, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    m.receiveShadow = true; m.renderOrder = 1; m.matrixAutoUpdate = false; root.add(m);
  }

  // ---------------------------------------------------------------- pines (instanced)
  {
    const n = pines.length;
    const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.14, 0.2, 1.2, 7).translate(0, 0.6, 0), new THREE.MeshStandardMaterial({ color: 0x4a3222, roughness: 1 }), n);
    const pg = pineGeometry();
    const needles = new THREE.InstancedMesh(pg.needles, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }), n);
    const caps = new THREE.InstancedMesh(pg.snow, snowMat.clone(), n);
    (caps.material as THREE.MeshStandardMaterial).vertexColors = false; (caps.material as THREE.MeshStandardMaterial).color.set(0xeef3fa);
    pines.forEach((p, i) => { mat(p.x, 0, p.z, 0, p.r, 0, p.s, p.s * (0.9 + (i % 5) * 0.06), p.s); trunk.setMatrixAt(i, M); needles.setMatrixAt(i, M); caps.setMatrixAt(i, M); });
    for (const m of [trunk, needles, caps]) { m.castShadow = true; m.receiveShadow = true; root.add(m); }
  }

  // ---------------------------------------------------------------- distant hills
  // One ring of land round the village with two ranges on it: low wooded hills close in and taller snowy mountains
  // behind. Heights come from a few smooth waves round the ring, and each range has a rounded (bell-shaped) cross
  // section, so summits are domes and shoulders, not cones. Smooth normals; colour by height and steepness.
  {
    const Rh = rng(5);
    const wave = (n: number, lo: number, hi: number) => {
      const fs = Array.from({ length: n }, (_, i) => ({ f: Math.round(lo + (hi - lo) * (i / Math.max(1, n - 1))) + Math.floor(Rh() * 2), p: Rh() * Math.PI * 2, w: 1 / (1 + i * 0.7) }));
      const tot = fs.reduce((s, q) => s + q.w, 0);
      return (a: number) => fs.reduce((s, q) => s + Math.sin(a * q.f + q.p) * q.w, 0) / tot; // about -1..1
    };
    const nearW = wave(4, 5, 17), farW = wave(5, 3, 13), detail = wave(4, 23, 47);
    const bell = (r: number, c: number, w: number) => Math.exp(-((r - c) * (r - c)) / (2 * w * w));
    const r0 = 150, r1 = 380, NA = 360, NR = 64;
    const height = (a: number, r: number) => {
      const n = 0.5 + 0.5 * nearW(a), f = 0.5 + 0.5 * farW(a);
      const hNear = (5 + 16 * n * n) * bell(r, 192, 24);
      const hFar = (16 + 42 * f * f) * bell(r, 285 + 25 * farW(a + 1.3), 46);
      const rough = (0.6 + 0.4 * f) * detail(a + r * 0.004) * 1.6 * Math.min(1, (r - r0) / 30);
      return Math.max(hNear, hFar) + 0.35 * Math.min(hNear, hFar) + rough - 2;
    };
    const pos = new Float32Array((NA + 1) * (NR + 1) * 3), col = new Float32Array((NA + 1) * (NR + 1) * 3);
    const lo = new THREE.Color(0x4a5d78), mid = new THREE.Color(0x8fa3c0), top = new THREE.Color(0xe4ecf7), haze = new THREE.Color(0x5b6d96), c = new THREE.Color();
    for (let j = 0; j <= NR; j++) {
      const r = r0 + (r1 - r0) * Math.pow(j / NR, 1.15);
      for (let i = 0; i <= NA; i++) {
        const a = (i / NA) * Math.PI * 2, y = height(a, r), k = (j * (NA + 1) + i) * 3;
        pos[k] = Math.cos(a) * r; pos[k + 1] = y; pos[k + 2] = Math.sin(a) * r;
        // snow on the heights, darker wooded slopes low down
        const s = THREE.MathUtils.smoothstep(y, 6, 30);
        c.copy(lo).lerp(mid, THREE.MathUtils.smoothstep(y, -1, 10)).lerp(top, s);
        // night haze: the farther the paler and bluer (the scene's fog would turn the ring into one dark lump)
        c.lerp(haze, 0.25 + 0.45 * THREE.MathUtils.smoothstep(r, r0, r1));
        col[k] = c.r; col[k + 1] = c.g; col[k + 2] = c.b;
      }
    }
    const idx: number[] = [];
    for (let j = 0; j < NR; j++) for (let i = 0; i < NA; i++) {
      const a = j * (NA + 1) + i, b = a + 1, cc = a + NA + 1, d = cc + 1;
      idx.push(a, b, cc, b, d, cc);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, fog: false }));
    m.matrixAutoUpdate = false; root.add(m);
  }

  // ---------------------------------------------------------------- wish stars over chimneys
  const starGeo = (() => { const s = new THREE.Shape(); for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2 + Math.PI / 2, r = k % 2 ? 0.16 : 0.38; if (k) s.lineTo(Math.cos(a) * r, Math.sin(a) * r); else s.moveTo(Math.cos(a) * r, Math.sin(a) * r); } return new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 1 }).translate(0, 0, -0.05); })();
  const starMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.78, 0.25).multiplyScalar(1.5), toneMapped: false });
  // the beam: a soft gold shaft that marks the house from afar and fades away as you come close, so it never washes
  // out the roof you are standing on
  const beamMat = new THREE.ShaderMaterial({
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
    vertexShader: 'varying float vH; varying vec3 vW; varying vec3 vN; void main(){ vH = position.y / 16.0; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: 'varying float vH; varying vec3 vW; varying vec3 vN; void main(){ vec3 v = normalize(cameraPosition - vW); float rim = pow(abs(dot(v, vN)), 1.5); float near = smoothstep(7.0, 28.0, distance(cameraPosition, vW)); float a = (1.0 - vH) * (1.0 - vH) * rim * near * 0.42; gl_FragColor = vec4(vec3(1.0, 0.78, 0.36) * a, 1.0); }',
  });
  for (const h of t.houses) {
    const g = new THREE.Group(); g.position.set(h.chimney.x, h.chimney.top, h.chimney.z); g.visible = false;
    const star = new THREE.Mesh(starGeo, starMat); star.position.y = 2.2; g.add(star);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.3, 16, 12, 1, true).translate(0, 8 + 0.6, 0), beamMat); g.add(beam);
    root.add(g); wishes.push(g);
  }

  return {
    root, pools, windows,
    setWish(i, on) { wishes[i].visible = on; },
    update(time, cam) {
      for (const w of wishes) if (w.visible) {
        const s = w.children[0]; s.rotation.y = time * 1.6; s.position.y = 2.2 + Math.sin(time * 2 + w.position.x) * 0.15;
      }
    },
  };
}

function lightPool(b: Bucket, x: number, z: number, r: number, col: number, k: number) {
  const g = new THREE.PlaneGeometry(r * 2, r * 2).rotateX(-Math.PI / 2);
  g.translate(x, 0.035, z);
  const n = g.attributes.position.count, c = new Float32Array(n * 3);
  C.set(col).multiplyScalar(k);
  for (let i = 0; i < n; i++) { c[i * 3] = C.r; c[i * 3 + 1] = C.g; c[i * 3 + 2] = C.b; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  b.push(g);
}

/** one house: walls + gables in one extrusion, two roof slabs, a thick snow blanket with a rolled lip, windows,
 *  door with wreath, chimney, icicles, and (on some) a string of coloured lights under the eaves */
function houseParts(h: House, solid: Bucket, snow: Bucket, glow: Bucket, pool: Bucket, R: () => number, wins: Win[]) {
  const { cx, cz, w, d, h: H, p, o } = h, hd = d / 2, ridge = h.ridge;
  // walls + gable ends: the house profile (across, y) extruded along the ridge (x)
  const prof = new THREE.Shape([new THREE.Vector2(-hd, 0), new THREE.Vector2(hd, 0), new THREE.Vector2(hd, H), new THREE.Vector2(0, ridge), new THREE.Vector2(-hd, H)]);
  const walls = new THREE.ExtrudeGeometry(prof, { depth: w, bevelEnabled: false }).translate(0, 0, -w / 2).rotateY(Math.PI / 2);
  // ExtrudeGeometry's shape x becomes -z after rotateY(pi/2): across axis = z
  put(solid, walls, mat(cx, 0, cz), h.wall, 0.05, R);
  // foundation
  put(solid, BOX, mat(cx, 0.2, cz, 0, 0, 0, w + 0.12, 0.4, d + 0.12), 0x5c5a5e);
  // corner boards and the fascia under the eaves
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) put(solid, BOX, mat(cx + sx * w / 2, H / 2, cz + sz * hd, 0, 0, 0, 0.16, H, 0.16), h.trim);
  // roof slabs
  const run = hd + o, slab = Math.hypot(run, run * p), ang = Math.atan(p);
  for (const s of [-1, 1]) {
    const mz = cz + s * (run / 2), my = H + (hd - run / 2) * p;
    put(solid, BOX, mat(cx, my + 0.05, mz, s * ang, 0, 0, w + 2 * o, 0.16, slab), h.roof);
    // snow blanket on top, a touch shorter so the roof edge shows, and the rolled lip hanging over the eave
    put(snow, BOX, mat(cx, my + 0.2 + 0.02, mz - s * 0.02, s * ang, 0, 0, w + 2 * o - 0.1, 0.2, slab - 0.05), 0xf3f7fc);
    const ey = H - o * p + 0.18, ez = cz + s * (hd + o - 0.05);
    roll(snow, cx, ey, ez, 0, w + 2 * o - 0.05, 0.16, 1, 0xf3f7fc);
    // icicles along the eave
    for (let x = -w / 2 - o + 0.3; x < w / 2 + o - 0.2; x += 0.35 + R() * 0.4) {
      const L = 0.15 + R() * 0.45;
      put(glow, new THREE.ConeGeometry(0.035, 1, 5).rotateX(Math.PI), mat(cx + x, ey - 0.12 - L / 2, ez + s * 0.02, 0, 0, 0, 1, L, 1), 0x9fc4e8);
    }
  }
  // ridge cap of snow
  roll(snow, cx, ridge + 0.26, cz, 0, w + 2 * o - 0.1, 0.2, 0.7, 0xf3f7fc);
  // chimney: brick stack, a cap, snow on the cap and a dark mouth
  const ch = h.chimney, cr = ch.r;
  put(solid, BOX, mat(ch.x, ch.top / 2, ch.z, 0, 0, 0, cr * 2, ch.top, cr * 2), 0x8a3b2c, 0.1, R);
  put(solid, BOX, mat(ch.x, ch.top + 0.06, ch.z, 0, 0, 0, cr * 2 + 0.16, 0.12, cr * 2 + 0.16), 0x5b5b5f);
  put(snow, BOX, mat(ch.x, ch.top + 0.15, ch.z, 0, 0, 0, cr * 2 + 0.2, 0.1, cr * 2 + 0.2), 0xf3f7fc);
  put(solid, BOX, mat(ch.x, ch.top + 0.205, ch.z, 0, 0, 0, cr * 1.3, 0.02, cr * 1.3), 0x0d0b0b);

  // windows: rows per storey on both long walls; most are lit
  const storeys = h.storeys, win = (x: number, y: number, z: number, side: number, lit: boolean, ww = 1.0, wh = 1.25) => {
    if (lit && side === h.front) { deepWin(x, y, z, side, ww, wh); return; }
    const fz = z + side * 0.07;
    put(solid, BOX, mat(x, y, fz, 0, 0, 0, ww + 0.22, wh + 0.22, 0.1), h.trim);
    const gc = lit ? [0xffc46a, 0xffb455, 0xffd28a][Math.floor(R() * 3)] : 0x1c2533;
    put(glow, BOX, mat(x, y, fz + side * 0.04, 0, 0, 0, ww, wh, 0.04), gc);
    put(solid, BOX, mat(x, y, fz + side * 0.07, 0, 0, 0, 0.06, wh, 0.03), h.trim);
    put(solid, BOX, mat(x, y + wh * 0.1, fz + side * 0.07, 0, 0, 0, ww, 0.06, 0.03), h.trim);
    put(snow, BOX, mat(x, y - wh / 2 - 0.12, fz + side * 0.08, 0, 0, 0, ww + 0.3, 0.1, 0.24), 0xf3f7fc);
    if (lit) lightPool(pool, x, z + side * 1.8, 2.2, 0xffa050, 0.42);
  };
  // lit street windows are deep boxes that stand out from the wall: the glow sits at the back, the glazing bars at
  // the front, and a child can stand in the space between (kids.ts)
  const DEEP = 0.38;
  const deepWin = (x: number, y: number, z: number, side: number, ww: number, wh: number) => {
    const zc = z + side * DEEP / 2, t = 0.11;
    put(solid, BOX, mat(x, y + wh / 2 + t / 2, zc, 0, 0, 0, ww + 2 * t, t, DEEP), h.trim);
    put(solid, BOX, mat(x, y - wh / 2 - t / 2, zc, 0, 0, 0, ww + 2 * t, t, DEEP), h.trim);
    for (const sx of [-1, 1]) put(solid, BOX, mat(x + sx * (ww / 2 + t / 2), y, zc, 0, 0, 0, t, wh, DEEP), h.trim);
    // inside: warm back wall and a dimmer sill so the box reads as a room behind glass
    put(glow, BOX, mat(x, y, z + side * 0.04, 0, 0, 0, ww, wh, 0.04), [0xffc46a, 0xffb455, 0xffd28a][Math.floor(R() * 3)]);
    put(solid, BOX, mat(x, y - wh / 2 + 0.03, zc, 0, 0, 0, ww, 0.06, DEEP - 0.04), 0x8a5a3c);
    // glazing bars at the front
    const fz = z + side * (DEEP - 0.02);
    put(solid, BOX, mat(x, y, fz, 0, 0, 0, 0.05, wh, 0.03), h.trim);
    put(solid, BOX, mat(x, y + wh * 0.18, fz, 0, 0, 0, ww, 0.05, 0.03), h.trim);
    // a snowy sill in front, and the drift on top of the box
    put(snow, BOX, mat(x, y - wh / 2 - t - 0.04, z + side * (DEEP + 0.06), 0, 0, 0, ww + 0.36, 0.1, 0.24), 0xf3f7fc);
    roll(snow, x, y + wh / 2 + t + 0.02, zc, 0, ww + 0.2, 0.09, 0.5, 0xf3f7fc);
    lightPool(pool, x, z + side * 1.8, 2.2, 0xffa050, 0.42);
  };
  for (const side of [-1, 1]) {
    const n = Math.max(2, Math.floor(w / 2.6));
    for (let s = 0; s < storeys; s++) for (let k = 0; k < n; k++) {
      const x = cx - w / 2 + (k + 0.5) * (w / n), y = 1.5 + s * 2.6;
      if (s === 0 && side === h.front && k === Math.floor(n / 2)) continue; // the door goes here
      const lit = R() < 0.72;
      win(x, y, cz + side * hd, side, lit);
      if (lit && side === h.front) wins.push({ x, y, z: cz + side * hd + side * 0.17, side, house: h.i, floor: s });
    }
  }
  // front door, frame, step, wreath
  {
    const n = Math.max(2, Math.floor(w / 2.6)), dx = cx - w / 2 + (Math.floor(n / 2) + 0.5) * (w / n), fz = cz + h.front * hd;
    put(solid, BOX, mat(dx, 1.12, fz + h.front * 0.05, 0, 0, 0, 1.25, 2.3, 0.1), h.trim);
    put(solid, BOX, mat(dx, 1.05, fz + h.front * 0.1, 0, 0, 0, 0.95, 2.05, 0.06), h.door);
    put(snow, BOX, mat(dx, 0.12, fz + h.front * 0.55, 0, 0, 0, 1.6, 0.24, 0.9), 0xf3f7fc);
    put(solid, new THREE.TorusGeometry(0.22, 0.07, 6, 18), mat(dx, 1.55, fz + h.front * 0.15, 0, 0, 0), 0x245c33);
    put(solid, SPH, mat(dx, 1.36, fz + h.front * 0.18, 0, 0, 0, 0.07, 0.05, 0.04), 0xc8312b);
    put(glow, SPH, mat(dx + 0.7, 2.0, fz + h.front * 0.15, 0, 0, 0, 0.09, 0.12, 0.09), 0xffd08a);
    lightPool(pool, dx, fz + h.front * 1.4, 2.6, 0xffb060, 0.5);
  }
  // string lights under the front eave on about half the houses
  if (R() < 0.6) {
    const s = h.front, ez = cz + s * (hd + o - 0.08), ey = H - o * p - 0.05;
    const cols = [0xff4a3d, 0x3dff7a, 0x4ab0ff, 0xffd23d, 0xff7ad0];
    let k = 0;
    for (let x = -w / 2 - o + 0.25; x < w / 2 + o - 0.2; x += 0.42) {
      const sag = Math.sin(((x + w / 2) / 1.26) * Math.PI) * 0.06;
      put(glow, SPH, mat(cx + x, ey - Math.abs(sag), ez, 0, 0, 0, 0.055, 0.075, 0.055), cols[k++ % cols.length]);
    }
  }
}
