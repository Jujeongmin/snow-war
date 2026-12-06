// Geometry batching for the house: everything static is collected per material into one buffer (position, normal,
// linear colour, surface pattern id, and for glowing bits a twinkle phase), then drawn in a handful of draw calls.
// Surface patterns (planks, wallpaper, brick, tiles...) are drawn in the shader from world position, so nothing
// needs UVs or texture files.
import * as THREE from 'three';

export const PAT = {
  none: 0, wallpaper: 1, planks: 2, checker: 3, brick: 4, tile: 5, carpet: 6, wood: 7, fabric: 8, shingle: 9,
  siding: 10, plaster: 11, snow: 12, knit: 13, paint: 14, metal: 15, stone: 16, needles: 17, bark: 18, soot: 19, paper: 20,
};

const _c = new THREE.Color(), _v = new THREE.Vector3(), _n = new THREE.Vector3(), _m3 = new THREE.Matrix3();

export class GB {
  pos: number[] = []; nrm: number[] = []; col: number[] = []; pat: number[] = []; tw: number[] = []; idx: number[] = [];
  private tw0 = 0; private tw1 = 0;
  /** twinkle (phase, amount) for what is added next; glow material only */
  twinkle(phase: number, amt: number) { this.tw0 = phase; this.tw1 = amt; return this; }
  private vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, c: THREE.Color, p: number) {
    this.pos.push(x, y, z); this.nrm.push(nx, ny, nz); this.col.push(c.r, c.g, c.b); this.pat.push(p); this.tw.push(this.tw0, this.tw1);
    return this.pos.length / 3 - 1;
  }
  /** a quad a-b-c-d (counter-clockwise seen from the front) */
  quad(a: number[], b: number[], c: number[], d: number[], n: number[], color: THREE.ColorRepresentation, p = 0) {
    const cc = color instanceof THREE.Color ? color : _c.set(color);
    const i = this.vert(a[0], a[1], a[2], n[0], n[1], n[2], cc, p);
    this.vert(b[0], b[1], b[2], n[0], n[1], n[2], cc, p); this.vert(c[0], c[1], c[2], n[0], n[1], n[2], cc, p); this.vert(d[0], d[1], d[2], n[0], n[1], n[2], cc, p);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  /**
   * axis-aligned box; `face(side)` may return a [colour, pattern] per side (or null to leave the side out).
   * sides: px nx py ny pz nz
   */
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, color: THREE.ColorRepresentation, p = 0,
    face?: (side: string, cx: number, cy: number, cz: number) => [THREE.ColorRepresentation, number] | null) {
    const F: [string, number[], number[][]][] = [
      ['px', [1, 0, 0], [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]]],
      ['nx', [-1, 0, 0], [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]]],
      ['py', [0, 1, 0], [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]]],
      ['ny', [0, -1, 0], [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]]],
      ['pz', [0, 0, 1], [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]],
      ['nz', [0, 0, -1], [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]]],
    ];
    for (const [s, n, q] of F) {
      let c = color, pp = p;
      if (face) {
        const cx = (q[0][0] + q[2][0]) / 2, cy = (q[0][1] + q[2][1]) / 2, cz = (q[0][2] + q[2][2]) / 2;
        const r = face(s, cx, cy, cz); if (!r) continue; [c, pp] = r;
      }
      this.quad(q[0], q[1], q[2], q[3], n, c, pp);
    }
  }
  /** any geometry, moved by m */
  geo(g: THREE.BufferGeometry, m: THREE.Matrix4 | null, color: THREE.ColorRepresentation, p = 0) {
    const P = g.attributes.position, N = g.attributes.normal, C = g.attributes.color;
    const cc = (color instanceof THREE.Color ? color : _c.set(color)).clone();
    if (m) _m3.getNormalMatrix(m);
    const base = this.pos.length / 3;
    for (let i = 0; i < P.count; i++) {
      _v.fromBufferAttribute(P, i); if (m) _v.applyMatrix4(m);
      if (N) { _n.fromBufferAttribute(N, i); if (m) _n.applyMatrix3(_m3).normalize(); } else _n.set(0, 1, 0);
      const k = C ? new THREE.Color(cc.r * C.getX(i), cc.g * C.getY(i), cc.b * C.getZ(i)) : cc;
      this.vert(_v.x, _v.y, _v.z, _n.x, _n.y, _n.z, k, p);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) this.idx.push(base + g.index.getX(i));
    else for (let i = 0; i < P.count; i++) this.idx.push(base + i);
  }
  /** a box turned by yaw about its centre (x, z) */
  obox(x: number, z: number, w: number, d: number, y0: number, y1: number, yaw: number, color: THREE.ColorRepresentation, p = 0) {
    this.geo(BOX, T(x, (y0 + y1) / 2, z, yaw, w, y1 - y0, d), color, p);
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aPat', new THREE.Float32BufferAttribute(this.pat, 1));
    g.setAttribute('aTw', new THREE.Float32BufferAttribute(this.tw, 2));
    g.setIndex(this.idx.length > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    return g;
  }
  get empty() { return this.idx.length === 0; }
}

export const BOX = new THREE.BoxGeometry(1, 1, 1);
export const _q = new THREE.Quaternion(), _e = new THREE.Euler();
/** translate, turn (yaw, then pitch x, roll z), scale */
export function T(x: number, y: number, z: number, ry = 0, sx = 1, sy = sx, sz = sx, rx = 0, rz = 0) {
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), new THREE.Vector3(sx, sy, sz));
}

// --------------------------------------------------------------------------------------------------------------
// materials
// --------------------------------------------------------------------------------------------------------------
export const PAT_GLSL = /* glsl */ `
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
float line(float x, float w){ float f = abs(fract(x) - 0.5); return smoothstep(0.5 - w, 0.5 - w * 0.4, f); }
uniform vec4 uCreak[3]; uniform float uCreakY[3];
// returns a colour multiplier; may also swap in a trim colour (trim.a = mix)
vec3 surface(float pat, vec3 w, vec3 n, vec3 base, out float rough) {
  vec3 an = abs(n); rough = 0.85;
  vec2 uv = an.y > 0.5 ? w.xz : (an.x > 0.5 ? vec2(w.z, w.y) : vec2(w.x, w.y));
  float fine = vn2(uv * 60.0) * 0.06 + vn2(uv * 7.0) * 0.06;
  if (pat < 0.5) return base * (0.97 + fine * 0.5);
  if (pat < 1.5) { // wallpaper, with skirting, panelling to dado height (ground floor), picture rail
    if (an.y > 0.5) return base;
    float fy = w.y < 2.95 ? 0.0 : 3.0, ly = w.y - fy, u = an.x > 0.5 ? w.z : w.x;
    vec3 trim = vec3(0.80, 0.76, 0.68);
    if (ly < 0.14) { rough = 0.5; return trim * (ly > 0.125 ? 0.8 : 1.0); }
    if (fy < 0.5 && ly < 0.92) {
      if (ly > 0.86) { rough = 0.5; return trim * (ly < 0.875 ? 0.78 : 1.0); }
      float groove = line(u / 0.16, 0.06);
      return base * 0.62 * (1.0 - groove * 0.35) * (0.97 + fine);
    }
    if (ly > 2.62 && fy < 0.5) { rough = 0.5; return trim * (ly < 2.64 ? 0.8 : 1.0); }
    float st = step(0.5, fract(u * 3.2));
    float motif = smoothstep(0.08, 0.04, length(fract(vec2(u * 3.2 + 0.25, ly * 3.2)) - 0.5));
    return base * (0.92 + st * 0.08 + motif * 0.1) * (0.97 + fine * 0.6);
  }
  if (pat < 2.5) { // floor boards along x
    float row = floor(w.z / 0.14), off = h21(vec2(row, 3.0)) * 1.3;
    float col = floor((w.x + off) / 1.3), tone = 0.78 + 0.34 * h21(vec2(row, col));
    float seam = max(line(w.z / 0.14 + 0.5, 0.03), line((w.x + off) / 1.3 + 0.5, 0.01));
    float grain = vn2(vec2(w.x * 3.0, w.z * 70.0)) * 0.18 + vn2(vec2(w.x * 0.6, w.z * 9.0)) * 0.12;
    float worn = 0.0;
    for (int i = 0; i < 3; i++) {
      vec4 r = uCreak[i];
      if (abs(w.y - uCreakY[i]) < 0.1 && w.x > r.x && w.x < r.z && w.z > r.y && w.z < r.w) worn = 1.0;
    }
    rough = 0.55 + worn * 0.25;
    return base * tone * (0.9 + grain) * (1.0 - seam * 0.55) * (1.0 + worn * (0.18 + 0.2 * vn2(w.xz * 9.0)));
  }
  if (pat < 3.5) { // kitchen checker
    vec2 c = floor(w.xz / 0.32); float k = mod(c.x + c.y, 2.0);
    float grout = max(line(w.x / 0.32 + 0.5, 0.025), line(w.z / 0.32 + 0.5, 0.025));
    rough = 0.35;
    return mix(vec3(0.78, 0.76, 0.7), vec3(0.16, 0.17, 0.19), k) * (1.0 - grout * 0.4) * (0.97 + fine);
  }
  if (pat < 4.5) { // brick
    float v = an.y > 0.5 ? w.z : w.y, row = floor(v / 0.075);
    float u = (an.x > 0.5 ? w.z : w.x) + mod(row, 2.0) * 0.11;
    float mortar = max(line(v / 0.075 + 0.5, 0.09), line(u / 0.22 + 0.5, 0.035));
    float t = 0.75 + 0.4 * h21(vec2(row, floor(u / 0.22)));
    return mix(base * t * (0.9 + fine * 2.0), vec3(0.32, 0.3, 0.28), mortar);
  }
  if (pat < 5.5) { // small square tiles
    float grout = max(line(uv.x / 0.15 + 0.5, 0.04), line(uv.y / 0.15 + 0.5, 0.04));
    rough = 0.3;
    return base * (1.0 - grout * 0.3) * (0.96 + 0.06 * h21(floor(uv / 0.15)));
  }
  if (pat < 6.5) { rough = 1.0; return base * (0.85 + vn2(uv * 140.0) * 0.25 + vn2(uv * 3.0) * 0.1); } // rug
  if (pat < 7.5) { // wood grain
    float g = vn2(vec2(uv.x * 2.0 + uv.y * 0.3, uv.y * 38.0)) * 0.25 + vn2(uv * vec2(1.0, 6.0)) * 0.15;
    rough = 0.6; return base * (0.85 + g);
  }
  if (pat < 8.5) { // upholstery
    float wv = (sin(uv.x * 900.0) * sin(uv.y * 900.0)) * 0.04;
    rough = 1.0; return base * (0.92 + wv + vn2(uv * 30.0) * 0.1);
  }
  if (pat < 9.5) { // shingles
    float row = floor(w.y / 0.16), u = w.x + mod(row, 2.0) * 0.17;
    float edge = smoothstep(0.75, 1.0, fract(w.y / 0.16));
    return base * (0.75 + 0.35 * h21(vec2(row, floor(u / 0.34)))) * (1.0 - edge * 0.4) * (1.0 - line(u / 0.34 + 0.5, 0.03) * 0.3);
  }
  if (pat < 10.5) { // clapboard siding
    float f = fract(w.y / 0.19);
    return base * (0.8 + f * 0.25) * (1.0 - smoothstep(0.95, 1.0, f) * 0.5) * (0.96 + fine);
  }
  if (pat < 11.5) { rough = 0.95; return base * (0.96 + fine * 0.6); } // plaster
  if (pat < 12.5) { rough = 0.7; return base * (0.95 + vn2(uv * 25.0) * 0.08); } // snow
  if (pat < 13.5) { // knit
    vec2 k = vec2(uv.x * 55.0, uv.y * 40.0);
    float v = abs(fract(k.x) - 0.5) * 2.0, s = sin((k.y + v * 0.8) * 6.2832) * 0.5 + 0.5;
    rough = 1.0; return base * (0.75 + s * 0.3);
  }
  if (pat < 14.5) { rough = 0.45; return base * (0.97 + fine * 0.4); } // paint / enamel
  if (pat < 15.5) { rough = 0.35; return base * (0.9 + vn2(vec2(uv.x * 4.0, uv.y * 160.0)) * 0.12 + fine * 0.4); } // metal
  if (pat < 16.5) { // field stone: irregular courses, mottled faces, recessed mortar
    float v = an.y > 0.5 ? w.z : w.y, row = floor(v / 0.2);
    float u = (an.x > 0.5 ? w.z : w.x) + h21(vec2(row, 7.0)) * 0.5;
    float len = 0.26 + 0.18 * h21(vec2(row, floor(u / 0.36)));
    float mortar = max(line(v / 0.2 + 0.5, 0.06), line(u / len + 0.5, 0.03));
    float t = 0.72 + 0.4 * h21(vec2(row, floor(u / len))) + vn2(uv * 9.0) * 0.18;
    rough = 0.95; return mix(base * t, base * 0.45, mortar);
  }
  if (pat < 17.5) { float s = vn2(uv * vec2(45.0, 12.0)) * 0.5 + vn2(uv * 140.0) * 0.3; rough = 1.0; return base * (0.65 + s); } // needles
  if (pat < 18.5) { float s = vn2(vec2(uv.x * 34.0, uv.y * 3.0)); rough = 1.0; return base * (0.6 + s * 0.6 + fine); } // bark
  if (pat < 19.5) { rough = 1.0; return base * (0.75 + vn2(uv * 6.0) * 0.4 + vn2(uv * 40.0) * 0.15); } // soot
  // printed paper: a faint stripe and a small repeating sprig
  float u = an.x > 0.5 ? w.z : w.x;
  float st = step(0.5, fract(u * 3.2));
  float motif = smoothstep(0.07, 0.035, length(fract(vec2(u * 3.2 + 0.25, w.y * 3.2)) - 0.5));
  rough = 0.9; return base * (0.93 + st * 0.06 + motif * 0.09) * (0.97 + fine * 0.6);
}
`;

export function patterned(opts: THREE.MeshStandardMaterialParameters = {}, creak?: { r: THREE.Vector4[]; y: number[] }) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, ...opts });
  const uCreak = { value: creak?.r ?? [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] };
  const uCreakY = { value: creak?.y ?? [-99, -99, -99] };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uCreak = uCreak; sh.uniforms.uCreakY = uCreakY;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aPat; varying float vPat; varying vec3 vW; varying vec3 vWN;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvPat = aPat; vW = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vPat; varying vec3 vW; varying vec3 vWN;\n' + PAT_GLSL)
      .replace('#include <color_fragment>', '#include <color_fragment>\nfloat pRough; diffuseColor.rgb = surface(vPat, vW, vWN, diffuseColor.rgb, pRough);')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = pRough;');
  };
  m.customProgramCacheKey = () => 'pat1';
  return m;
}

/** emissive bulbs: vertex colour (may exceed 1), twinkling by aTw */
export function glowMat(time: { value: number }) {
  const m = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = time;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aTw; uniform float uTime; varying float vTw;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTw = 1.0 - aTw.y * (0.5 + 0.5 * sin(uTime * 1.7 + aTw.x));');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vTw;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vTw;');
  };
  m.customProgramCacheKey = () => 'glow1';
  return m;
}

/** a soft round halo (additive sprite) */
let haloTex: THREE.Texture | null = null;
export function halo(color: THREE.ColorRepresentation, size: number, opacity = 1) {
  if (!haloTex) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d')!, gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    haloTex = new THREE.CanvasTexture(c); haloTex.colorSpace = THREE.SRGBColorSpace;
  }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }));
  s.scale.setScalar(size);
  return s;
}
