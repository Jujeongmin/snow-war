// The mountain backdrop: two or three ridge layers round the arena at different distances, each a continuous strip
// of joined peaks (uneven spacing, a few big summits among smaller ones, lopsided flanks), with snowfields, rock
// bands on the steep faces and a ragged snowline baked into vertex colours. It does not use the scene fog: each layer
// is hazed towards the sky colour behind it (more for the far layers and at the foot), so the moonlit snow still
// reads at 150-300 m, and the moon side gets a cold rim light.
import * as THREE from 'three';
import { rng, vnoise3 } from './arenakit.ts';

interface Layer { d: number; hMax: number; base: number; peaks: number; haze: number; depth: number; snow: number; seed: number }

const VERT = `
attribute float aHaze; attribute float aFoot;
varying vec3 vW; varying vec3 vN; varying vec3 vC; varying float vHaze; varying float vFoot;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); vC = color; vHaze = aHaze; vFoot = aFoot;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const FRAG = `
uniform vec3 uMoon; uniform vec3 uFog;
varying vec3 vW; varying vec3 vN; varying vec3 vC; varying float vHaze; varying float vFoot;
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main(){
  vec3 N = normalize(vN), V = normalize(cameraPosition - vW), d = -V;
  // the sky behind (same gradient and city glow as the sky dome near the horizon)
  float y = d.y;
  vec3 sky = mix(vec3(0.16, 0.2, 0.42), vec3(0.05, 0.08, 0.22), smoothstep(-0.02, 0.18, y));
  sky += vec3(0.35, 0.18, 0.12) * exp(-max(y, 0.0) * 14.0) * 0.32;
  float diff = max(dot(N, uMoon), 0.0);
  float lum = dot(vC, vec3(0.3, 0.5, 0.2));
  vec3 amb = vec3(0.075, 0.09, 0.17) * (0.55 + 0.45 * N.y);
  vec3 c = vC * (amb + vec3(0.42, 0.5, 0.78) * diff);
  // cold rim on the edges that face the moon
  vec2 nh = normalize(N.xz + 1e-5), mh = normalize(uMoon.xz);
  float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0) * max(dot(nh, mh), 0.0);
  c += vec3(0.32, 0.42, 0.75) * rim * (0.15 + 0.6 * lum);
  // a little grain so big snowfields are not flat
  c *= 0.94 + 0.06 * h21(floor(vW.xz * 0.5));
  // the foot sinks into the same dark haze as the scene fog over the ground in front of it
  float haze = clamp(vHaze + vFoot * 0.5, 0.0, 0.95);
  gl_FragColor = vec4(mix(c, mix(sky, uFog, vFoot * 0.85), haze), 1.0);
}`;

export function buildMountains(opts: { mobile: boolean; seed: number; moon: THREE.Vector3; fog: THREE.ColorRepresentation }) {
  const R = rng(opts.seed);
  const layers: Layer[] = opts.mobile
    ? [
      { d: 150, hMax: 34, base: 9, peaks: 11, haze: 0.24, depth: 40, snow: 0.42, seed: 1 },
      { d: 230, hMax: 78, base: 22, peaks: 9, haze: 0.42, depth: 60, snow: 0.34, seed: 2 },
    ]
    : [
      { d: 140, hMax: 30, base: 8, peaks: 13, haze: 0.2, depth: 36, snow: 0.45, seed: 1 },
      { d: 190, hMax: 52, base: 15, peaks: 11, haze: 0.34, depth: 50, snow: 0.36, seed: 2 },
      { d: 270, hMax: 92, base: 26, peaks: 9, haze: 0.48, depth: 70, snow: 0.3, seed: 3 },
    ];
  const NA = opts.mobile ? 220 : 480, ROWS = opts.mobile ? 5 : 9;
  const geos: THREE.BufferGeometry[] = [];
  const snowC = new THREE.Color(0xe2eaf7), snowShade = new THREE.Color(0xb9c7e0), rockC = new THREE.Color(0x2c3343), rockLight = new THREE.Color(0x4a5163), forest = new THREE.Color(0x121b20);
  const tmp = new THREE.Color();
  for (const L of layers) {
    // peaks round the ring: uneven gaps, a few tall summits, lopsided flanks
    const gaps: number[] = [];
    for (let i = 0; i < L.peaks; i++) gaps.push(R.range(0.45, 1.75));
    const gs = gaps.reduce((a, b) => a + b, 0);
    let acc = R.range(0, Math.PI * 2);
    const peaks = gaps.map((g) => {
      acc += (g / gs) * Math.PI * 2;
      const big = R.chance(0.3), h = L.hMax * (big ? R.range(0.78, 1.0) : R.range(0.32, 0.62));
      const span = h * R.range(1.2, 2.3) / L.d; // half width in radians
      return { a: acc, h, wl: span * R.range(0.6, 1.5), wr: span * R.range(0.6, 1.5), p: R.range(1.15, 1.7) };
    });
    const ph = R.range(0, 100);
    const crest = (a: number) => {
      let y = L.base * (0.65 + 0.7 * vnoise3(Math.cos(a) * 3 + ph, Math.sin(a) * 3, L.seed));
      for (const k of peaks) {
        let da = a - k.a; da = Math.atan2(Math.sin(da), Math.cos(da));
        const t = da < 0 ? -da / k.wl : da / k.wr;
        if (t >= 1) continue;
        y = Math.max(y, k.h * Math.pow(1 - t, k.p));
      }
      // ridged detail, stronger on the high parts
      const ca = Math.cos(a) * L.d * 0.06, sa = Math.sin(a) * L.d * 0.06;
      const rn = 1 - Math.abs(vnoise3(ca + ph, sa, 3.7) * 2 - 1), fn = vnoise3(ca * 3.1, sa * 3.1 + ph, 1.3);
      return y * (0.9 + 0.12 * rn) + (fn - 0.5) * y * 0.08;
    };
    const W = NA + 1, H = ROWS + 1;
    const pos = new Float32Array(W * H * 3), haze = new Float32Array(W * H), foot = new Float32Array(W * H);
    const cr = new Float32Array(W);
    for (let i = 0; i < W; i++) cr[i] = crest((i / NA) * Math.PI * 2);
    for (let i = 0; i < W; i++) {
      const a = (i / NA) * Math.PI * 2, top = cr[i], ca = Math.cos(a), sa = Math.sin(a);
      for (let j = 0; j < H; j++) {
        const f = j / ROWS;
        // the face rises concave from the foot to the crest; gullies push the face in and out
        const gully = (vnoise3(ca * L.d * 0.09, sa * L.d * 0.09, f * 2.5 + L.seed) - 0.5) * 2;
        const y = -6 + (top + 6) * (1 - Math.pow(1 - f, 1.7)) + (j > 0 && j < ROWS ? gully * top * 0.05 : 0);
        const r = L.d + f * (L.depth + top * 0.5) + gully * 4 * Math.sin(f * Math.PI);
        const k = (j * W + i) * 3;
        pos[k] = ca * r; pos[k + 1] = y; pos[k + 2] = sa * r;
        haze[j * W + i] = L.haze;
        foot[j * W + i] = 1 - Math.min(1, Math.max(0, (y + 2) / (L.hMax * 0.45)));
      }
    }
    const idx: number[] = [];
    for (let j = 0; j < ROWS; j++) for (let i = 0; i < NA; i++) {
      const a = j * W + i, b = a + 1, c = a + W, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    // the seam at a = 0 / 2pi: average the normals of the two columns
    const nrm = g.attributes.normal as THREE.BufferAttribute;
    for (let j = 0; j < H; j++) {
      const p = j * W, q = j * W + NA;
      const nx = nrm.getX(p) + nrm.getX(q), ny = nrm.getY(p) + nrm.getY(q), nz = nrm.getZ(p) + nrm.getZ(q), l = Math.hypot(nx, ny, nz) || 1;
      nrm.setXYZ(p, nx / l, ny / l, nz / l); nrm.setXYZ(q, nx / l, ny / l, nz / l);
    }
    // colours: snow where the slope holds it and above a ragged snowline, rock bands on steep faces, dark forest
    // along the foot of the near layer
    const cs = new Float32Array(W * H * 3);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const v = j * W + i, x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2], ny = nrm.getY(v);
      const n1 = vnoise3(x * 0.05, y * 0.08, z * 0.05), n2 = vnoise3(x * 0.16 + 5, y * 0.2, z * 0.16);
      const line = L.hMax * L.snow + (n1 - 0.5) * L.hMax * 0.35;
      const hold = ny - 0.36 - (n2 - 0.5) * 0.35; // > 0: gentle enough for snow
      const band = Math.abs(Math.sin(y * 0.22 + n1 * 5)) < 0.22 && ny < 0.8; // strata across the faces
      let snow = Math.min(1, Math.max(0, (y - line) / 4)) * Math.min(1, Math.max(0, hold * 5));
      if (band) snow *= 0.25;
      if (y > line + L.hMax * 0.15 && hold > -0.1) snow = Math.max(snow, 0.85);
      tmp.copy(rockC).lerp(rockLight, n2 * 0.7);
      if (L.seed === 1 && y < 4 + n1 * 6) tmp.lerp(forest, 0.8);
      tmp.lerp(n2 > 0.55 ? snowC : snowShade, snow);
      cs[v * 3] = tmp.r; cs[v * 3 + 1] = tmp.g; cs[v * 3 + 2] = tmp.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cs, 3));
    g.setAttribute('aHaze', new THREE.BufferAttribute(haze, 1));
    g.setAttribute('aFoot', new THREE.BufferAttribute(foot, 1));
    geos.push(g);
  }
  // one geometry for all layers (indices offset)
  let nv = 0, ni = 0;
  for (const g of geos) { nv += g.attributes.position.count; ni += g.index!.count; }
  const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), C = new Float32Array(nv * 3), Hz = new Float32Array(nv), F = new Float32Array(nv), I = new Uint32Array(ni);
  let ov = 0, oi = 0;
  for (const g of geos) {
    const c = g.attributes.position.count;
    P.set(g.attributes.position.array as Float32Array, ov * 3); N.set(g.attributes.normal.array as Float32Array, ov * 3); C.set(g.attributes.color.array as Float32Array, ov * 3);
    Hz.set(g.attributes.aHaze.array as Float32Array, ov); F.set(g.attributes.aFoot.array as Float32Array, ov);
    const ix = g.index!.array; for (let k = 0; k < ix.length; k++) I[oi + k] = ix[k] + ov;
    ov += c; oi += ix.length; g.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(C, 3)); geo.setAttribute('aHaze', new THREE.BufferAttribute(Hz, 1)); geo.setAttribute('aFoot', new THREE.BufferAttribute(F, 1));
  geo.setIndex(new THREE.BufferAttribute(I, 1));
  geo.computeBoundingSphere();
  const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, vertexColors: true, fog: false, uniforms: { uMoon: { value: opts.moon.clone().normalize() }, uFog: { value: new THREE.Color(opts.fog) } } });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'mountains'; mesh.castShadow = false; mesh.receiveShadow = false; mesh.renderOrder = -5;
  return mesh;
}
