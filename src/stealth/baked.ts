// The house as modelled and lit in Blender (tools/house): static geometry with light baked into lightmaps.
// public/house/house.bin is gzip of, per atlas, quantised vertices (position, normal, lightmap uv, material) and
// delta-coded triangle indices; house.json says where each array starts, the material table ([pattern, 0xrrggbb]),
// the bulbs and lit windows the game draws, and how to decode each lightmap (rgb = t^2 * max).
// Surfaces keep the procedural patterns of gb.ts; the light is all in the map, so the shader is unlit.
import * as THREE from 'three';
import { GB, PAT_GLSL, T } from './gb.ts';

export interface BakedMeta {
  materials: [number, number][];
  meshes: { name: string; verts: number; tris: number; min: number[]; max: number[]; pos: number; nrm: number; uv: number; mat: number; idx: number }[];
  lightmaps: Record<string, { max: number; size: number }>;
  /** x y z r  r g b  twinkle */
  glow: number[][];
  /** x y z w h nx nz  r g b */
  panes: number[][];
}

export interface Baked {
  group: THREE.Group;
  meta: BakedMeta;
  /** shared by every baked material */
  uniforms: { uTime: { value: number }; uFire: { value: THREE.Vector4 }; uLmScale: { value: number } };
}

/** house.bin, or house.bin.txt (the same bytes in base64) where a host will not serve .bin */
async function fetchBin(url: string): Promise<ArrayBuffer> {
  const r = await fetch(url);
  if (r.ok && !(r.headers.get('content-type') || '').includes('text/html')) return r.arrayBuffer();
  const t = await fetch(url + '.txt').then((r) => r.text());
  const b = atob(t.trim()), out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out.buffer;
}

async function gunzip(buf: ArrayBuffer): Promise<ArrayBuffer> {
  const b = new Uint8Array(buf);
  if (b[0] !== 0x1f || b[1] !== 0x8b) return buf;     // the server already took the gzip off
  const s = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(s).arrayBuffer();
}

const VERT = /* glsl */ `
attribute vec4 aCP;
attribute vec2 aLm;
varying vec3 vCol; varying float vPat; varying vec3 vW; varying vec3 vWN; varying vec2 vLm;
#include <common>
#include <fog_pars_vertex>
void main() {
  vec3 c = aCP.rgb / 255.0;
  vCol = mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
  vPat = aCP.a;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz; vWN = normal; vLm = aLm;
  vec4 mvPosition = viewMatrix * w;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const FRAG = /* glsl */ `
uniform sampler2D uLm; uniform float uLmMax; uniform float uLmScale;
uniform vec4 uFire;
varying vec3 vCol; varying float vPat; varying vec3 vW; varying vec3 vWN; varying vec2 vLm;
#include <common>
#include <fog_pars_fragment>
${PAT_GLSL}
void main() {
  float rough;
  vec3 base = surface(vPat, vW, normalize(vWN), vCol, rough);
  vec3 t = texture2D(uLm, vLm).rgb;
  vec3 L = t * t * uLmMax * uLmScale;
  // the coals breathe: whatever they light rises and falls with them
  float near = smoothstep(3.2, 0.4, distance(vW, uFire.xyz)) * step(vW.x, 0.9) * step(vW.y, 2.9);
  L *= 1.0 + uFire.w * near;
  gl_FragColor = vec4(base * L, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

export async function loadBaked(base: string, opts: { mobile: boolean; creak: { r: THREE.Vector4[]; y: number[] } }): Promise<Baked> {
  const [meta, bin] = await Promise.all([
    fetch(base + 'house.json').then((r) => r.json() as Promise<BakedMeta>),
    fetchBin(base + 'house.bin').then(gunzip),
  ]);
  const loader = new THREE.TextureLoader();
  const uniforms = { uTime: { value: 0 }, uFire: { value: new THREE.Vector4(-6.25, 0.3, 0, 0) }, uLmScale: { value: 1 } };
  const uCreak = { value: opts.creak.r }, uCreakY = { value: opts.creak.y };
  const group = new THREE.Group(); group.name = 'baked';

  // material table -> per-vertex sRGB colour + pattern
  const mt = new Uint8Array(meta.materials.length * 4);
  meta.materials.forEach(([p, c], i) => { mt[i * 4] = (c >> 16) & 255; mt[i * 4 + 1] = (c >> 8) & 255; mt[i * 4 + 2] = c & 255; mt[i * 4 + 3] = p; });

  await Promise.all(meta.meshes.map(async (m) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Uint16Array(bin, m.pos, m.verts * 3), 3, true));
    const nb = new THREE.InterleavedBuffer(new Int8Array(bin, m.nrm, m.verts * 4), 4);
    g.setAttribute('normal', new THREE.InterleavedBufferAttribute(nb, 3, 0, true));
    g.setAttribute('aLm', new THREE.BufferAttribute(new Uint16Array(bin, m.uv, m.verts * 2), 2, true));
    const mi = new Uint16Array(bin, m.mat, m.verts), cp = new Uint8Array(m.verts * 4);
    for (let i = 0; i < m.verts; i++) { const k = mi[i] * 4; cp[i * 4] = mt[k]; cp[i * 4 + 1] = mt[k + 1]; cp[i * 4 + 2] = mt[k + 2]; cp[i * 4 + 3] = mt[k + 3]; }
    g.setAttribute('aCP', new THREE.BufferAttribute(cp, 4, false));
    const d = new Int32Array(bin, m.idx, m.tris * 3), idx = new Uint32Array(d.length);
    let a = 0; for (let i = 0; i < d.length; i++) { a += d[i]; idx[i] = a; }
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeBoundingSphere();

    const lm = meta.lightmaps[m.name];
    const tex = await loader.loadAsync(`${base}lm-${m.name}${opts.mobile ? '-m' : ''}.webp`);
    tex.flipY = false; tex.colorSpace = THREE.NoColorSpace; tex.anisotropy = 4; tex.needsUpdate = true;
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, fog: true,
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
        uLm: { value: tex }, uLmMax: { value: lm.max }, uLmScale: uniforms.uLmScale, uFire: uniforms.uFire,
        uCreak, uCreakY,
      },
    });
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = m.name;
    mesh.position.set(m.min[0], m.min[1], m.min[2]);
    mesh.scale.set(m.max[0] - m.min[0], m.max[1] - m.min[1], m.max[2] - m.min[2]);
    mesh.matrixAutoUpdate = false; mesh.updateMatrix();
    group.add(mesh);
  }));

  return { group, meta, uniforms };
}

/** the bulbs (twinkling) and the neighbours' lit windows, as emissive geometry */
export function glowGeometry(meta: BakedMeta, glow: GB) {
  const sph = new THREE.SphereGeometry(1, 8, 6);
  meta.glow.forEach(([x, y, z, r, cr, cg, cb, tw], i) => {
    glow.twinkle(i * 2.3, tw ? 0.5 : 0).geo(sph, T(x, y, z, 0, Math.max(r, 0.012)), new THREE.Color().setRGB(cr, cg, cb));
  });
  glow.twinkle(0, 0);
  const q = new THREE.PlaneGeometry(1, 1);
  for (const [x, y, z, w, h, nx, nz, cr, cg, cb] of meta.panes) {
    glow.geo(q, T(x - nx * 0.04, y, z - nz * 0.04, Math.atan2(nx, nz), w, h, 1), new THREE.Color().setRGB(cr * 0.8, cg * 0.8, cb * 0.8));
  }
}
