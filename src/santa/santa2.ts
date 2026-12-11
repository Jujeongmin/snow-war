import * as THREE from 'three';
import { generateSanta, initShapes, HEAD, BAND, EYES, BELT_Y, POSES, NECK, NECK_W, CUP, BONES, sdfHead, sdfWorld, bandRadius, COLOR, MAT } from './sdfSanta.ts';
import type { PoseName, SantaMeshData, Vec3 } from './sdfSanta.ts';
import feltURL from './felt.png';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import knitURL from './knit.png';
import boucleURL from './boucle.png';

const SHELLS = 36;

/** the skinned rig stored on the root group's userData.rig (driven by anim.ts) */
export interface SantaRig {
  bones: Record<string, THREE.Bone>;
  restPos: Record<string, Vec3>; // bone rest positions (bind pose, character frame)
  skeleton: THREE.Skeleton;
  base: THREE.SkinnedMesh;
  shells: THREE.SkinnedMesh;
  body: THREE.Group;
  eyes: THREE.Group[];
  furSway: THREE.Vector3;
  update: () => void;
  setShells(n: number): number;
  /** recolour the red cloth (suit + hat; the hat gets `hat` or a slightly brighter shade). Default = classic red */
  setCloth(color: THREE.Color, hat?: THREE.Color): void;
  /** knitted pattern over the suit cloth: 0 none, 1 broad stripes, 2 nordic chest band, 3 buffalo check, 4 big snow dots,
   *  5 yoke; a/b = accent colours */
  setPattern(type: number, a?: THREE.Color, b?: THREE.Color, scale?: number): void;
  /** the headset's head band group (hidden by cover hats) */
  headBand: THREE.Object3D;
  /** make room for a cosmetic hat: wrap the knitted dome and the fur brim down onto the skull (HAT_CAP; they read as
   *  a cap of white hair), fold the floppy tail away and hide the headset band (the ear cups stay). Off = the normal
   *  Santa hat */
  hideHat(on: boolean): void;
}
/** the knitted dome squashes towards the brim centre (character frame) by these factors when the hat is hidden */
export const HAT_SQUASH = { c: [0, 2.213, -0.03] as Vec3, s: [0.85, 0.42, 0.85] as Vec3 };
/** with a cosmetic hat on, the Santa hat's dome and brim are wrapped onto this ellipsoid round the skull (character frame) */
export const HAT_CAP = { c: [0, 1.8, -0.02] as Vec3, r: [0.63, 0.44, 0.54] as Vec3 };
/** default cloth colours (linear) of the suit and the hat, as baked into the vertex colours */
export const CLOTH_RED = new THREE.Color(...COLOR[MAT.RED]), CLOTH_HAT = new THREE.Color(...COLOR[MAT.HAT]);
/** per-character cloth uniforms, shared by the base and shell materials of one Santa */
function clothUniforms() {
  return {
    uCloth: { value: CLOTH_RED.clone() }, uClothHat: { value: CLOTH_HAT.clone() },
    uPattern: { value: new THREE.Vector2(0, 1) }, uHatSquash: { value: 0 }, uPatA: { value: new THREE.Color(1, 0.95, 0.85) }, uPatB: { value: new THREE.Color(0.8, 0.6, 0.2) },
  };
}
type ClothUniforms = ReturnType<typeof clothUniforms>;
// the knitted hat is a touch brighter than the suit: keep that ratio for any cloth colour
const HAT_K = [CLOTH_HAT.r / CLOTH_RED.r, CLOTH_HAT.g / CLOTH_RED.g, CLOTH_HAT.b / CLOTH_RED.b].map((k) => Math.min(Math.max(k, 1), 1.2));
type MatOpts = THREE.MeshPhysicalMaterialParameters;

// baked fabric tiles: R = albedo, G = occlusion, B = height
function dataTex(url: string) {
  const t = new THREE.TextureLoader().load(url);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 8;
  return t;
}
const KNIT_TEX = dataTex(knitURL);
const BOUCLE_TEX = dataTex(boucleURL);
const FELT_TEX = dataTex(feltURL);

/** a fill on the santas' own colours (0: off), so they read as bright as the clay kids under the same night light;
 *  shared by every santa, set by the page */
export const santaLift = { value: 0 };
// shared shader injection for base + shell fur passes
function furify<M extends THREE.Material>(material: M, isShell: boolean, cloth: ClothUniforms = clothUniforms()): M {
  material.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, cloth);
    sh.defines = sh.defines || {};
    if (isShell) sh.defines.IS_SHELL = '';
    sh.defines.BELT_Y = BELT_Y.toFixed(4);
    sh.uniforms.uShells = material.userData.uShells;
    sh.uniforms.uFurSway = material.userData.uFurSway;
    sh.uniforms.tKnit = { value: KNIT_TEX };
    sh.uniforms.tBoucle = { value: BOUCLE_TEX };
    sh.uniforms.tFelt = { value: FELT_TEX };
    sh.uniforms.uLift = santaLift;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec2 aFur; attribute vec3 aSurf; attribute vec4 aKind; attribute vec3 aKnit;
        uniform float uShells; uniform vec3 uFurSway; uniform vec3 uCloth; uniform vec3 uClothHat; uniform float uHatSquash;
        varying vec3 vBase; varying vec3 vBaseN; varying float vShell; varying vec2 vFur; varying vec3 vSurf; varying vec4 vKind; varying vec3 vKnit;
        // cosmetic hat on: the knitted dome (aKind.y = knit weight) and the fur brim round it are wrapped down onto
        // the skull (HAT_CAP), where they read as a cap of white hair that a hat can sit on. Returns the weight.
        float hatFold(vec3 p, out vec3 q, out vec3 n) {
          vec3 bc = vec3(${HAT_SQUASH.c.join(', ')});
          vec2 f = vec2(p.x / 0.52, (p.z - bc.z) / 0.45); f /= max(length(f), 1e-4);
          vec3 cl = vec3(0.52 * f.x, bc.y + 0.085 * f.y - 0.07 * f.x * f.x, bc.z + 0.45 * f.y); // brim centre line
          float w = max(aKind.y, (1.0 - smoothstep(0.31, 0.41, distance(p, cl))) * smoothstep(cl.y - 0.24, cl.y - 0.16, p.y));
          vec3 cc = vec3(${HAT_CAP.c.join(', ')}), cr = vec3(${HAT_CAP.r.join(', ')});
          vec3 d = normalize((p - cc) / cr);
          q = cc + d * cr; n = normalize(d / cr);
          return w * uHatSquash;
        }`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        vec3 hatQ = position, hatN = normal; float hatW = 0.0;
        if (uHatSquash > 0.0) { hatW = hatFold(position, hatQ, hatN); objectNormal = normalize(mix(objectNormal, hatN, hatW)); }`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        transformed = mix(transformed, hatQ, hatW);
        #ifdef IS_SHELL
          vShell = (float(gl_InstanceID) + 1.0) / uShells;
          // shells grow along the bind-pose normal; the bones then carry them with the surface
          transformed += normalize(mix(normal, hatN, hatW)) * aFur.x * vShell;
        #else
          vShell = 0.0;
        #endif
        vBase = position; vBaseN = normal; vFur = aFur; vSurf = aSurf; vKind = aKind; vKnit = aKnit;`)
      .replace('#include <color_vertex>', `#include <color_vertex>
        // team colour: the suit (boucle) and hat (knit) weights are exactly aKind.x / aKind.y
        vColor.rgb += aKind.x * (uCloth - vec3(${CLOTH_RED.toArray().join(', ')})) + aKind.y * (uClothHat - vec3(${CLOTH_HAT.toArray().join(', ')}));`)
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>
        #ifdef IS_SHELL
          // loose fibres sag (and lag behind when the body moves); yarn loops and stitches stay put
          float loose = aFur.x * vShell * vShell * mix(1.0, 0.22, clamp(aKind.x + aKind.y, 0.0, 1.0));
          transformed.y -= loose * 0.45;
          transformed += uFurSway * loose;
        #endif`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D tKnit; uniform sampler2D tBoucle; uniform sampler2D tFelt; uniform float uLift;
        uniform vec2 uPattern; uniform vec3 uPatA; uniform vec3 uPatB;
        varying vec3 vBase; varying vec3 vBaseN; varying float vShell; varying vec2 vFur; varying vec3 vSurf; varying vec4 vKind; varying vec3 vKnit;
        float gBump = 0.0;
        // sweater patterns on the suit, in bind-pose coordinates: returns (accent A, accent B) coverage
        vec2 knitPattern(vec3 p, vec3 n, float type, float sc){
          // The patterns are big colour blocks on purpose: in play a Santa is seen from 5-25 m, where anything
          // finer than a hand's width disappears. Each sweater has its own layout (bands / chest band / checks /
          // dots / yoke), so they can be told apart by silhouette of colour alone; at least half the cloth keeps
          // the team colour.
          // wrap-around coordinate: arc length round the body, the arms (bind pose: out along x) use their own ring
          float ax = abs(p.x);
          bool arm = ax > 0.66 && p.y > 0.9; // (below that it is the side of the belly)
          float u = (arm ? atan(p.y - 1.1, p.z) * 0.22 + sign(p.x) * 3.0 : atan(p.x, p.z) * 0.7) * sc;
          float yv = (arm ? ax : p.y) * sc;
          if (type < 1.5) { // stripes: broad accent hoops round the body and sleeves, a thin line between them
            float f = fract(((arm ? ax - 0.6 : p.y - 0.7) / 0.25) * sc);
            return vec2(smoothstep(0.0, 0.04, f) * smoothstep(0.5, 0.46, f), smoothstep(0.045, 0.02, abs(f - 0.75)));
          }
          if (type < 2.5) { // nordic: one broad band across the chest, back and sleeves, cut by big diamonds, zigzag rims
            float v = arm ? (ax - 0.86) / 0.11 : (p.y - 0.98) / 0.14; // -1..1 across the band
            float dd = abs(fract(u * 3.2 + 0.5) - 0.5) * 2.0 + abs(v) * 1.15;
            float zig = step(abs(abs(v) - 1.24 - 0.1 * (abs(fract(u * 6.4) - 0.5) * 4.0 - 1.0)), 0.085);
            return vec2(step(abs(v), 1.0) * (1.0 - step(dd, 0.72)) + step(dd, 0.28), zig);
          }
          if (type < 3.5) { // buffalo check: big squares in three tones (cloth, half, accent)
            float sx = step(0.5, fract(u * 1.9)), sy = step(0.5, fract(yv * 2.4));
            return vec2(0.46 * (sx + sy), 0.0);
          }
          if (type < 4.5) { // snowballs: staggered rows of big dots with small ones between
            vec2 q = vec2(u, yv) * 3.4; q.x += 0.5 * mod(floor(q.y), 2.0);
            vec2 g = fract(q) - 0.5;
            float big = smoothstep(0.33, 0.29, length(g));
            return vec2(big, smoothstep(0.11, 0.08, length(abs(g) - 0.5)));
          }
          // yoke: the shoulders, upper sleeves and a hem band in the accent colour, a zigzag line under the yoke
          float zz = 0.05 * (abs(fract(u * 3.0) - 0.5) * 4.0 - 1.0);
          float yoke = arm ? step(ax, 0.84 + zz) : step(1.05 + zz, p.y);
          float hem = arm ? 0.0 : step(abs(p.y - 0.72), 0.03);
          float line = arm ? step(abs(ax - 0.905 - zz), 0.022) : step(abs(p.y - 0.97 - zz), 0.022);
          return vec2(max(yoke, hem), line);
        }
        // the same sweater carried onto the knitted Santa hat (the biggest patch of cloth seen from behind):
        // L = length along the hat from the brim to the tip, a = angle round it
        vec2 hatPattern(float type){
          float L = vKnit.z * 0.038, a = atan(vKnit.y, vKnit.x) / 6.2832;
          if (type < 1.5) { float f = fract(L / 0.34 + 0.2); return vec2(smoothstep(0.0, 0.05, f) * smoothstep(0.5, 0.45, f), 0.0); }
          if (type < 2.5) { // one band above the brim, cut by diamonds
            float v = (L - 0.52) / 0.13, dd = abs(fract(a * 6.0 + 0.5) - 0.5) * 2.0 + abs(v) * 1.15;
            return vec2(step(abs(v), 1.0) * (1.0 - step(dd, 0.72)) + step(dd, 0.28), 0.0);
          }
          if (type < 3.5) return vec2(0.46 * (step(0.5, fract(a * 4.0)) + step(0.5, fract(L / 0.36))), 0.0);
          if (type < 4.5) {
            vec3 q = vBase * 3.3; q.xz += 0.5 * mod(floor(q.y), 2.0); // balls in space: round dots on the dome too
            return vec2(smoothstep(0.36, 0.32, length(fract(q) - 0.5)), 0.0);
          }
          return vec2(step(0.78, L), step(abs(L - 0.68), 0.03)); // yoke: the tail of the hat in the accent colour
        }
        float h13(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
        float vn3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(h13(i), h13(i + vec3(1,0,0)), f.x), mix(h13(i + vec3(0,1,0)), h13(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(h13(i + vec3(0,0,1)), h13(i + vec3(1,0,1)), f.x), mix(h13(i + vec3(0,1,1)), h13(i + vec3(1,1,1)), f.x), f.y), f.z); }
        float gTuft = 1.0;
        float strand(vec3 q, float s){
          vec3 c = floor(q), f = fract(q);
          vec3 j = vec3(h13(c), h13(c + 17.1), h13(c + 31.7)) * 0.7 + 0.15;
          float len = (0.4 + 0.6 * h13(c + 5.3)) * gTuft;
          if (s > len) return 0.0;
          return step(length(f - j), 0.62 * (1.0 - s / len));
        }
        // knit: u around the hat, v towards the tip (in stitches / rows), sheared into V stitches.
        // derivatives are taken analytically so the seam at the back does not break filtering.
        vec2 gKuv, gKdx, gKdy;
        void knitSetup(){
          vec2 p = vKnit.xy; float k = length(p) + 1e-5, r2 = dot(p, p) + 1e-6;
          vec2 px = dFdx(p), py = dFdy(p);
          vec2 uv = vec2(atan(p.y, p.x) * k, vKnit.z);
          vec2 dx = vec2((p.x * px.y - p.y * px.x) / r2 * k, dFdx(vKnit.z));
          vec2 dy = vec2((p.x * py.y - p.y * py.x) / r2 * k, dFdy(vKnit.z));
          float fu = fract(uv.x) - 0.5;
          uv.y -= abs(fu) * 1.33;
          float sg = sign(fu) * 1.33;
          dx.y -= sg * dx.x; dy.y -= sg * dy.x;
          gKuv = uv; gKdx = dx; gKdy = dy;
        }
        // boucle: triplanar loop-pile tile (0.3 units per tile), sharp blend so loops stay crisp
        vec3 boucleTex(vec3 p, vec3 n){
          vec3 w = pow(abs(n), vec3(8.0)); w /= (w.x + w.y + w.z);
          p *= 3.3;
          return texture2D(tBoucle, p.zy).rgb * w.x + texture2D(tBoucle, p.xz + 0.37).rgb * w.y + texture2D(tBoucle, p.xy + 0.71).rgb * w.z;
        }
        // needle felt (skin, hands): matted curly fibres, 0.25 units per tile, soft triplanar blend
        vec3 feltTex(vec3 p, vec3 n){
          vec3 w = pow(abs(n), vec3(4.0)); w /= (w.x + w.y + w.z);
          p *= 4.0;
          return texture2D(tFelt, p.zy).rgb * w.x + texture2D(tFelt, p.xz + 0.37).rgb * w.y + texture2D(tFelt, p.xy + 0.71).rgb * w.z;
        }
        vec3 pnArb(vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDir){
          vec3 vSigmaX = normalize(dFdx(surf_pos)), vSigmaY = normalize(dFdy(surf_pos));
          vec3 R1 = cross(vSigmaY, surf_norm), R2 = cross(surf_norm, vSigmaX);
          float fDet = dot(vSigmaX, R1) * faceDir;
          vec3 vGrad = sign(fDet) * (dHdxy.x * R1 + dHdxy.y * R2);
          return normalize(abs(fDet) * surf_norm - vGrad);
        }`)
      .replace('void main() {', `void main() {
        knitSetup();
        bool kB = vKind.x > 0.5, kK = vKind.y > 0.5, kF = vKind.w > 0.5;
        vec3 fab = vec3(1.0, 1.0, 0.0);
        if (kK) fab = textureGrad(tKnit, gKuv, gKdx, gKdy).rgb;
        else if (kB) fab = boucleTex(vBase, normalize(vBaseN));
        else if (kF) fab = feltTex(vBase, normalize(vBaseN));
        #ifdef IS_SHELL
          if (vFur.x < 0.002) discard;
          float cov = 0.0;
          if (kB || kK) {
            float s = vShell;
            // the yarn relief rises out of the baked height map...
            float ridge = kK ? 0.55 : 0.7;
            cov = (s < ridge && fab.b > s / ridge) ? 1.0 : 0.0;
            // ...with a sparse halo of loose fibres above it
            vec3 q = vBase * vFur.y;
            q += vec3(sin(s * 9.0 + vBase.y * 60.0), cos(s * 8.0 + vBase.x * 60.0), sin(s * 7.0 + vBase.z * 60.0)) * 0.35 * s;
            vec3 q2 = q * 1.13 + 0.5;
            float halo = max(strand(q, s) * step(0.8, h13(floor(q) + 9.1)), strand(q2, s) * step(0.8, h13(floor(q2) + 9.1)));
            cov = max(cov, halo);
          } else {
            // wool gathers into tufts; felt stays even
            float tuftAmt = smoothstep(0.015, 0.03, vFur.x);
            gTuft = mix(1.0, mix(0.55, 1.0, smoothstep(0.2, 0.8, vn3(vBase * 26.0) * 0.7 + vn3(vBase * 61.0) * 0.3)), tuftAmt);
            if (vShell > gTuft) discard;
            vec3 q = vBase * vFur.y;
            // curl: wool fibres twist as they rise
            q += vec3(sin(vShell * 9.0 + vBase.y * 60.0), cos(vShell * 8.0 + vBase.x * 60.0), sin(vShell * 7.0 + vBase.z * 60.0)) * 0.35 * vShell;
            cov = kF ? strand(q, vShell) * step(0.55, h13(floor(q) + 3.7))
                     : max(strand(q, vShell), strand(q * 1.13 + 0.5, vShell));
          }
          if (cov < 0.5) discard;
        #endif`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        if (uPattern.x > 0.5 && vKind.x > 0.01) {
          vec2 pm = clamp(knitPattern(vBase, normalize(vBaseN), uPattern.x, uPattern.y), 0.0, 1.0) * vKind.x;
          diffuseColor.rgb = mix(mix(diffuseColor.rgb, uPatA, pm.x), uPatB, pm.y);
        }
        if (uPattern.x > 0.5 && vKind.y > 0.01) {
          vec2 hm = clamp(hatPattern(uPattern.x), 0.0, 1.0) * vKind.y;
          diffuseColor.rgb = mix(mix(diffuseColor.rgb, uPatA, hm.x), uPatB, hm.y);
        }
        float deep = clamp(vFur.x * 7.0, 0.0, 0.22);
        diffuseColor.rgb *= mix(1.0 - deep, 1.12, vShell);
        if (kK || kB) {
          #ifdef IS_SHELL
            diffuseColor.rgb *= fab.r * mix(0.6, 1.0, fab.g);
          #else
            diffuseColor.rgb *= fab.r * mix(0.32, 1.0, fab.g);
            gBump = fab.b * (kK ? 0.006 : 0.005);
          #endif
        }
        if (kF) {
          // felt: faint fibre mottling and a fine matted relief; the fuzz shells stay the skin colour
          #ifndef IS_SHELL
            diffuseColor.rgb *= mix(0.86, 1.04, fab.r) * mix(0.8, 1.0, fab.g);
            gBump = fab.b * 0.0016;
          #endif
        }
        if (vKind.z > 0.5) {
          // leather belt: fine grain + pale stitching along both edges
          diffuseColor.rgb *= 0.86 + 0.28 * vn3(vBase * 160.0);
          float yy = abs(vBase.y - BELT_Y);
          float ang = atan(vBase.x, vBase.z) * 0.64;
          float st = smoothstep(0.0065, 0.0025, abs(yy - 0.064)) * step(0.42, fract(ang / 0.026));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.15, 0.14), st);
          gBump -= st * 0.0015;
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = vSurf.x;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        #ifndef IS_SHELL
          normal = pnArb(-vViewPosition, normal, vec2(dFdx(gBump), dFdy(gBump)), faceDirection);
        #endif`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          // the page's fill: an even lift on the cloth's own colour, a little more towards the edges
          float rimL = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 2.0);
          totalEmissiveRadiance += diffuseColor.rgb * uLift * (0.6 + 0.6 * rimL);
        }
        #ifdef IS_SHELL
          float rimT = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 2.5);
          totalEmissiveRadiance += diffuseColor.rgb * rimT * vShell * 0.18;
        #endif`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
          material.clearcoat = vSurf.z;
        #endif
        #ifdef USE_SHEEN
          // fabric sheen takes the cloth's own hue and is broken up a little (uniform sheen looks fake)
          vec3 tint = diffuseColor.rgb / max(max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)), 1e-3);
          material.sheenColor = sheenColor * mix(vec3(1.0), tint, 0.7) * vSurf.y * (0.8 + 0.4 * vn3(vBase * 23.0));
        #endif`);
  };
  material.userData.uShells = { value: SHELLS };
  material.userData.uFurSway = { value: new THREE.Vector3() };
  material.customProgramCacheKey = () => (isShell ? 'fur-shell-v10' : 'fur-base-v10');
  return material;
}

// the eyes' look, made once and shared by every santa (never disposed per santa) ------------------------
let beadM: THREE.MeshStandardMaterial | null = null, beadG: THREE.SphereGeometry | null = null;
function beadEye() {
  if (beadM) return beadM;
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const c = cv.getContext('2d')!;
  const e = (x: number, y: number, w: number, h: number, f: string | CanvasGradient) => { c.fillStyle = f; c.beginPath(); c.ellipse(x, y, w, h, 0, 0, 7); c.fill(); };
  const g = c.createLinearGradient(0, 20, 0, 250); g.addColorStop(0, '#1a0f0c'); g.addColorStop(0.5, '#24150f'); g.addColorStop(1, '#4a2110'); c.fillStyle = g; c.fillRect(0, 0, 256, 256);
  const q = c.createRadialGradient(128, 214, 8, 128, 204, 84); q.addColorStop(0, '#a8582a'); q.addColorStop(0.3, '#a8582a99'); q.addColorStop(1, '#a8582a00'); c.fillStyle = q; c.fillRect(0, 0, 256, 256);
  e(92, 82, 30, 34, '#fff'); e(168, 176, 12, 13, 'rgba(255,255,255,.8)');
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return (beadM = new THREE.MeshStandardMaterial({ map: t, roughness: 0.12, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.12 }));
}
/** a sphere with its picture laid on from the front (u, v from x, y), so the catch-light sits where it is drawn */
function beadEyeGeo() {
  if (beadG) return beadG;
  const g = new THREE.SphereGeometry(1, 28, 20), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, 0.5 + p.getX(i) * 0.5, 0.5 + p.getY(i) * 0.5);
  return (beadG = g);
}

// helpers -------------------------------------------------------------------------------------------
const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
function marchHead(x: number, y: number) { // face surface point + normal under (x, y) in the neutral head frame
  let z = 1.2;
  for (let i = 0; i < 400; i++) { const d = sdfHead(x, y, z); if (d < 0.0004) break; z -= Math.max(d * 0.9, 0.0015); }
  const e = 0.004;
  const n = V3(sdfHead(x + e, y, z) - sdfHead(x - e, y, z), sdfHead(x, y + e, z) - sdfHead(x, y - e, z), sdfHead(x, y, z + e) - sdfHead(x, y, z - e)).normalize();
  return { p: V3(x, y, z), n };
}
function marchWorld(x: number, y: number) {
  let z = 1.2;
  for (let i = 0; i < 400; i++) { const d = sdfWorld(x, y, z); if (d < 0.0004) break; z -= Math.max(d * 0.9, 0.0015); }
  const e = 0.004;
  const n = V3(sdfWorld(x + e, y, z) - sdfWorld(x - e, y, z), sdfWorld(x, y + e, z) - sdfWorld(x, y - e, z), sdfWorld(x, y, z + e) - sdfWorld(x, y, z - e)).normalize();
  return { p: V3(x, y, z), n };
}
function roundRectShape(w: number, h: number, r: number) {
  const s = new THREE.Shape();
  s.moveTo(-w + r, -h); s.lineTo(w - r, -h); s.quadraticCurveTo(w, -h, w, -h + r); s.lineTo(w, h - r); s.quadraticCurveTo(w, h, w - r, h);
  s.lineTo(-w + r, h); s.quadraticCurveTo(-w, h, -w, h - r); s.lineTo(-w, -h + r); s.quadraticCurveTo(-w, -h, -w + r, -h);
  return s;
}
// rounded-rectangle cross-section swept along the headband profile (radial offset r0..r1, half-width hz)
function bandSweep(r0: number, r1: number, hz: number, rr: number) {
  const cr = (r1 - r0) / 2, cm = (r0 + r1) / 2, rad = Math.min(rr, cr - 1e-4, hz - 1e-4), seg = 6, prof: [number, number][] = [];
  const corners = [[cm + cr - rad, hz - rad, 0], [cm - cr + rad, hz - rad, Math.PI / 2], [cm - cr + rad, -hz + rad, Math.PI], [cm + cr - rad, -hz + rad, 1.5 * Math.PI]];
  for (const [cx, cz, a0] of corners) for (let i = 0; i <= seg; i++) { const a = a0 + (Math.PI / 2) * (i / seg); prof.push([cx + Math.cos(a) * rad, cz + Math.sin(a) * rad]); }
  const m = prof.length, steps = 180, pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = BAND.t0 + (Math.PI - 2 * BAND.t0) * (i / steps), rb = bandRadius(t), c = Math.cos(t), s = Math.sin(t);
    for (const [dr, dz] of prof) pos.push(c * (rb + dr), BAND.vc + s * (rb + dr), dz);

  }
  for (let i = 0; i < steps; i++) for (let j = 0; j < m; j++) {
    const a = i * m + j, b = i * m + ((j + 1) % m), c2 = (i + 1) * m + j, d = (i + 1) * m + ((j + 1) % m);
    idx.push(a, c2, d, a, d, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
// box spanning two points (local y along a->b)
function barBetween(a: THREE.Vector3, b: THREE.Vector3, w: number, d: number, r: number, mat: THREE.Material) {
  const len = a.distanceTo(b);
  const m = new THREE.Mesh(new RoundedBoxGeometry(w, len, d, 3, r), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(V3(0, 1, 0), b.clone().sub(a).normalize());
  m.castShadow = true;
  return m;
}

// one GPU copy of the skinned surface per mesh data: every Santa built from the same data shares these buffers
const GEO_CACHE = new WeakMap<SantaMeshData, { geo: THREE.BufferGeometry; furIndex: THREE.BufferAttribute }>();
let shapesFor: PoseName | null = null;

// pre: mesh data already generated (e.g. in a worker, see santaWorker.js). Building several Santas from the same
// `pre` object shares the geometry (vertex buffers are uploaded once); materials and the skeleton are per instance.
export function buildPlushSanta(step = 0.015, envMap: THREE.Texture | null = null, poseName: PoseName = 'stand', pre: SantaMeshData | null = null): THREE.Group {
  const pose = POSES[poseName];
  if (pre && shapesFor !== poseName) { initShapes(poseName); shapesFor = poseName; }
  if (!pre) shapesFor = poseName;
  const data = pre || generateSanta(step, poseName);
  const cached = pre && GEO_CACHE.get(pre);
  const geo = cached ? cached.geo : new THREE.BufferGeometry();
  if (!cached) {
  geo.setAttribute('position', new THREE.BufferAttribute(data.position, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(data.normal, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(data.color, 3));
  geo.setAttribute('aFur', new THREE.BufferAttribute(data.fur, 2));
  geo.setAttribute('aSurf', new THREE.BufferAttribute(data.surf, 3));
  geo.setAttribute('aKind', new THREE.BufferAttribute(data.kind, 4));
  geo.setAttribute('aKnit', new THREE.BufferAttribute(data.knit, 3));
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(data.skinIndex, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(data.skinWeight, 4));
  geo.setIndex(new THREE.BufferAttribute(data.index, 1));
  geo.computeBoundingSphere();
  if (pre) GEO_CACHE.set(pre, { geo, furIndex: new THREE.BufferAttribute(data.furIndex, 1) });
  }

  const g = new THREE.Group();
  // skeleton: every bone sits at its rest position with identity rotation (the mesh is modelled in the bind pose)
  const bones: Record<string, THREE.Bone> = {}, restPos: Record<string, Vec3> = {};
  for (const [name, parent, p] of BONES) {
    const b = new THREE.Bone(); b.name = name;
    if (parent) { const pp = restPos[parent]; b.position.set(p[0] - pp[0], p[1] - pp[1], p[2] - pp[2]); bones[parent].add(b); }
    else { b.position.set(p[0], p[1], p[2]); g.add(b); }
    bones[name] = b; restPos[name] = p;
  }
  g.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(BONES.map((b) => bones[b[0]]));
  const IDENT = new THREE.Matrix4();

  const matOpts: MatOpts = { vertexColors: true, roughness: 0.92, sheen: 1.0, sheenRoughness: 0.5, sheenColor: new THREE.Color(0.34, 0.32, 0.32), clearcoat: 1.0, clearcoatRoughness: 0.32 };
  const cloth = clothUniforms();
  const baseMat = furify(new THREE.MeshPhysicalMaterial(matOpts), false, cloth);
  const base = new THREE.SkinnedMesh(geo, baseMat);
  base.bind(skeleton, IDENT);
  base.castShadow = true; base.receiveShadow = true; base.frustumCulled = false;

  // fur shells: the same skinned surface drawn SHELLS times (instance id = shell index)
  const sgeo = new THREE.InstancedBufferGeometry();
  for (const k of ['position', 'normal', 'color', 'aFur', 'aSurf', 'aKind', 'aKnit', 'skinIndex', 'skinWeight']) sgeo.setAttribute(k, geo.getAttribute(k));
  sgeo.setIndex(cached ? cached.furIndex : pre ? GEO_CACHE.get(pre).furIndex : new THREE.BufferAttribute(data.furIndex, 1));
  sgeo.instanceCount = SHELLS;
  sgeo.boundingSphere = geo.boundingSphere.clone();
  const shellFurMat = furify(new THREE.MeshPhysicalMaterial(matOpts), true, cloth);
  const shells = new THREE.SkinnedMesh(sgeo, shellFurMat);
  shells.bind(skeleton, IDENT);
  shells.receiveShadow = true; shells.frustumCulled = false;

  g.add(base, shells);
  // head accessories live in the neutral head frame and turn with the head bone
  const headPivot = bones.head;
  if (!pose.rest) headPivot.rotation.set(pose.head.pitch, pose.head.yaw, pose.head.roll, 'YXZ');
  const hg = new THREE.Group(); hg.position.set(-NECK[0], -NECK[1], -NECK[2]); headPivot.add(hg);

  // ----- eyes: the kids' kind (hunt/char/build.ts softTex): one glossy dark-brown bead, a warm glow low in it and a
  // big catch-light high on the outside, a little self-lit so they read at night; seated on the face -----
  const eyeM = beadEye(), eyeG = beadEyeGeo();
  const W: Vec3 = [0.112, 0.15, 0.1];
  const eyeGroups: THREE.Group[] = [];
  for (const [ex, ey] of EYES) {
    const hit = marchHead(ex, ey);
    const fwd = hit.n.clone().add(V3(0, 0, 1.2)).normalize(); // mostly forward, a little outward like the key art
    const eye = new THREE.Group();
    eye.position.copy(hit.p).addScaledVector(fwd, -W[2] * 0.36);
    eye.quaternion.setFromUnitVectors(V3(0, 0, 1), fwd);
    const w = new THREE.Mesh(eyeG, eyeM); w.scale.set(...W); eye.add(w); // (both catch-lights high on the left, as on the kids)
    hg.add(eye); eyeGroups.push(eye);
  }

  // ----- gold buckle on the belt (satin gold, no glare) -----
  const gold = new THREE.MeshPhysicalMaterial({ color: 0xb3802c, metalness: 0.85, roughness: 0.4, envMap, envMapIntensity: 0.22 });

  {
    const bh = marchWorld(0, BELT_Y);
    const frame = roundRectShape(0.145, 0.112, 0.035); frame.holes.push(roundRectShape(0.098, 0.066, 0.018));
    const bk = new THREE.Group();
    bk.position.copy(bh.p).addScaledVector(bh.n, 0.004);
    bk.quaternion.setFromUnitVectors(V3(0, 0, 1), bh.n);
    const fm = new THREE.Mesh(new THREE.ExtrudeGeometry(frame, { depth: 0.016, bevelEnabled: true, bevelThickness: 0.009, bevelSize: 0.009, bevelSegments: 4, curveSegments: 10 }), gold);
    fm.castShadow = true; bk.add(fm);
    const bar = new THREE.Mesh(new RoundedBoxGeometry(0.022, 0.15, 0.022, 2, 0.008), gold); bar.position.set(-0.03, 0, 0.012); bk.add(bar);
    const tongueStrap = new THREE.Mesh(new RoundedBoxGeometry(0.2, 0.118, 0.012, 2, 0.005), new THREE.MeshPhysicalMaterial({ color: 0x141316, roughness: 0.42, clearcoat: 0.5 }));
    tongueStrap.position.set(0.03, 0, 0.002); bk.add(tongueStrap);
    // the buckle rides on the belt, which bends between hips and spine
    bk.position.sub(V3(...restPos.hips));
    bones.hips.add(bk);
    const bkP = bk.position.clone(), bkQ = bk.quaternion.clone(), spP = bones.spine.position.clone(), tmp = V3(0, 0, 0), q0 = new THREE.Quaternion();
    const bkT = Math.min(Math.max((BELT_Y - 0.45) / 0.35, 0), 1);
    g.userData.updateBuckle = () => {
      tmp.copy(bkP).sub(spP).applyQuaternion(bones.spine.quaternion).add(spP);
      bk.position.lerpVectors(bkP, tmp, bkT);
      bk.quaternion.copy(q0.identity().slerp(bones.spine.quaternion, bkT)).multiply(bkQ);
    };
  }

  // ----- headset -----
  // brushed satin aluminium (key art): soft broad highlights, no mirror reflections
  const alu = new THREE.MeshPhysicalMaterial({ color: 0xc3c6cc, metalness: 0.7, roughness: 0.46, clearcoat: 0.25, clearcoatRoughness: 0.4, envMap, envMapIntensity: 0.45 });

  const gun = new THREE.MeshPhysicalMaterial({ color: 0x7c8088, metalness: 0.75, roughness: 0.42, clearcoat: 0.3, envMap, envMapIntensity: 0.45 });
  const shellMat = new THREE.MeshPhysicalMaterial({ color: 0x2e3036, roughness: 0.46, clearcoat: 0.55, clearcoatRoughness: 0.3, sheen: 0.35, sheenColor: 0x6a7080, envMap, envMapIntensity: 0.45 });
  const leather = new THREE.MeshPhysicalMaterial({ color: 0x18191d, roughness: 0.45, clearcoat: 0.6, clearcoatRoughness: 0.28, envMap, envMapIntensity: 0.5 });
  const fabric = new THREE.MeshPhysicalMaterial({ color: 0x24252b, roughness: 0.92, sheen: 0.8, sheenColor: 0x4d5059 });
  const rubber = new THREE.MeshPhysicalMaterial({ color: 0x151619, roughness: 0.55, clearcoat: 0.3, envMap, envMapIntensity: 0.3 });
  const ledMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 1.45, 1.7), toneMapped: false });

  // padded headband following the hat; it lives in the band plane, tilted forward about the cup axis
  const bandG = new THREE.Group(); bandG.position.set(0, BAND.py, BAND.pz); bandG.rotation.x = BAND.tilt; hg.add(bandG);
  const bandOuter = new THREE.Mesh(bandSweep(-0.004, BAND.r1, BAND.hz, BAND.rr), shellMat); bandOuter.castShadow = true; bandG.add(bandOuter);
  bandG.add(new THREE.Mesh(bandSweep(BAND.r0, -0.002, BAND.hz - 0.012, 0.016), fabric));

  const CS = CUP.scale, CUPX = CUP.inner + 0.108 * CS;
  for (const s of [-1, 1]) {
    // silver end block where the band ends, and the slider rail down to the cup (band-plane coords)
    const te = s > 0 ? BAND.t0 + 0.04 : Math.PI - BAND.t0 - 0.04;
    const rb = bandRadius(te), rad = V3(Math.cos(te), Math.sin(te), 0), tan = V3(-Math.sin(te), Math.cos(te), 0);
    const bc = V3(0, BAND.vc, 0).addScaledVector(rad, rb + 0.004);
    const block = new THREE.Mesh(new RoundedBoxGeometry(0.1, 0.16, 0.19, 3, 0.03), alu);
    block.position.copy(bc); block.rotation.z = te; block.castShadow = true; bandG.add(block);
    const lowEnd = bc.clone().addScaledVector(tan, s > 0 ? -0.07 : 0.07);
    const hinge = V3(s * (CUPX + 0.05 * CS), CUP.R + 0.025, 0);
    bandG.add(barBetween(lowEnd, hinge, 0.034, 0.1, 0.012, alu));

    const yoke = new THREE.Mesh(new RoundedBoxGeometry(0.075, 0.06, 0.13, 3, 0.022), alu); yoke.position.copy(hinge); yoke.castShadow = true; bandG.add(yoke);

    // ear cup: brushed silver shell, gunmetal cap, cyan LED arc, black leatherette cushion
    const cup = new THREE.Group(); cup.position.set(s * CUPX, CUP.y, CUP.z); cup.rotation.z = -s * Math.PI / 2; cup.scale.setScalar(CS); hg.add(cup);
    const prof = [[0, 0.0], [0.238, 0.0], [0.25, 0.012], [0.254, 0.04], [0.246, 0.07], [0.222, 0.092], [0.18, 0.102], [0, 0.102]].map(([a, b]) => new THREE.Vector2(a, b));
    const shell = new THREE.Mesh(new THREE.LatheGeometry(prof, 64), alu); shell.castShadow = true; cup.add(shell);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.168, 0.172, 0.014, 64), gun); cap.position.y = 0.104; cup.add(cap);
    const capRing = new THREE.Mesh(new THREE.TorusGeometry(0.172, 0.0055, 8, 64), alu); capRing.rotation.x = Math.PI / 2; capRing.position.y = 0.106; cup.add(capRing);
    // LED arc on the chamfer, facing forward
    const arc = 1.05, ledDirY = -0.25, ledDirZ = 0.97;
    const alpha = Math.atan2(ledDirZ, ledDirY * -s); // angle from local +x towards local +z
    const led = new THREE.Mesh(new THREE.TorusGeometry(0.236, 0.0075, 8, 40, arc), ledMat);
    led.rotation.set(Math.PI / 2, -(alpha - arc / 2), 0, 'YXZ'); led.position.y = 0.078; cup.add(led);
    const innerRing = new THREE.Mesh(new THREE.CylinderGeometry(0.236, 0.236, 0.022, 64), rubber); innerRing.position.y = -0.008; cup.add(innerRing);
    const cushion = new THREE.Mesh(new THREE.TorusGeometry(0.168, 0.063, 24, 64), leather);
    cushion.rotation.x = Math.PI / 2; cushion.scale.z = 0.85; cushion.position.y = -0.058; cushion.castShadow = true; cup.add(cushion);
    const cloth = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.012, 40), fabric); cloth.position.y = -0.07; cup.add(cloth);
  }
  // mic boom from Santa's right cup to the corner of the mouth
  {
    // starts on the front-lower rim of the (scaled) right cup
    const ra = -0.95, rp = V3(-(CUPX + 0.055 * CS), CUP.y + Math.sin(ra) * 0.33, CUP.z + Math.cos(ra) * 0.33);
    const pts = [rp, V3(-0.8, 1.5, 0.36), V3(-0.65, 1.39, 0.55), V3(-0.47, 1.37, 0.67), V3(-0.35, 1.39, 0.71)];

    const curve = new THREE.CatmullRomCurve3(pts);
    const boom = new THREE.Mesh(new THREE.TubeGeometry(curve, 60, 0.0135, 12), rubber); boom.castShadow = true; hg.add(boom);
    const end = pts[pts.length - 1], dir = curve.getTangent(1).normalize();
    const cap = new THREE.Mesh(new THREE.CapsuleGeometry(0.046, 0.075, 8, 20), fabric);
    cap.position.copy(end).addScaledVector(dir, 0.055); cap.quaternion.setFromUnitVectors(V3(0, 1, 0), dir); cap.castShadow = true; hg.add(cap);
    const root = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 20), alu);
    root.position.copy(pts[0]); root.quaternion.setFromUnitVectors(V3(0, 1, 0), curve.getTangent(0)); hg.add(root);
  }

  if (pose.sit) addPosterProps(g, envMap, matOpts);
  if (pose.yOffset) g.position.y = pose.yOffset;
  const root = new THREE.Group(); root.add(g);
  root.userData.stats = data.stats;
  root.userData.rig = {
    bones, restPos, skeleton, base, shells, body: g, eyes: eyeGroups,

    furSway: shellFurMat.userData.uFurSway.value,
    update: g.userData.updateBuckle,
    setShells(n) { n = Math.max(4, Math.min(SHELLS, Math.round(n))); sgeo.instanceCount = n; shellFurMat.userData.uShells.value = n; return n; },
    setCloth(c, hat) {
      cloth.uCloth.value.copy(c);
      if (hat) cloth.uClothHat.value.copy(hat); else cloth.uClothHat.value.setRGB(c.r * HAT_K[0], c.g * HAT_K[1], c.b * HAT_K[2]);
    },
    setPattern(type, a, b, scale = 1) {
      cloth.uPattern.value.set(type, scale);
      if (a) cloth.uPatA.value.copy(a);
      if (b) cloth.uPatB.value.copy(b);
    },
    headBand: bandG,
    hideHat(on) {
      cloth.uHatSquash.value = on ? 1 : 0;
      bandG.visible = !on;
      // the floppy tail (and its pompom) folds away into a point inside the skull
      const p = restPos.hat1, h = restPos.head, c = HAT_CAP.c;
      if (on) bones.hat1.position.set(c[0] - h[0], c[1] - h[1], c[2] - h[2]);
      else bones.hat1.position.set(p[0] - h[0], p[1] - h[1], p[2] - h[2]);
      bones.hat1.scale.setScalar(on ? 1e-3 : 1);
    },
  } satisfies SantaRig;
  return root;

}

// felt-covered mesh using the same shell-fur shading as Santa
function feltMesh(geo: THREE.BufferGeometry, rgb: Vec3, fur: [number, number], matOpts: MatOpts) {
  const n = geo.attributes.position.count;
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).map((_, i) => rgb[i % 3]), 3));
  geo.setAttribute('aFur', new THREE.BufferAttribute(new Float32Array(n * 2).map((_, i) => (i % 2 ? fur[1] : fur[0])), 2));
  geo.setAttribute('aSurf', new THREE.BufferAttribute(new Float32Array(n * 3).map((_, i) => [0.95, 1, 0][i % 3]), 3));
  geo.setAttribute('aKind', new THREE.BufferAttribute(new Float32Array(n * 4).map((_, i) => [1, 0, 0, 0][i % 4]), 4));

  geo.setAttribute('aKnit', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  const grp = new THREE.Group();
  const b = new THREE.Mesh(geo, furify(new THREE.MeshPhysicalMaterial(matOpts), false)); b.castShadow = b.receiveShadow = true;
  const sh = new THREE.InstancedMesh(geo, furify(new THREE.MeshPhysicalMaterial(matOpts), true), SHELLS);
  for (let i = 0; i < SHELLS; i++) sh.setMatrixAt(i, new THREE.Matrix4());
  grp.add(b, sh);
  return grp;
}

function addPosterProps(g: THREE.Group, envMap: THREE.Texture | null, matOpts: MatOpts) {
  // ----- laptop on the lap -----
  const alu = new THREE.MeshPhysicalMaterial({ color: 0xb9bdc4, metalness: 0.7, roughness: 0.38, clearcoat: 0.3, envMap, envMapIntensity: 0.3 });
  const keys = new THREE.MeshStandardMaterial({ color: 0x2a2c31, roughness: 0.6 });
  const lap = new THREE.Group(); lap.position.set(0.12, 0.74, 0.9); lap.rotation.set(0.25, 0.3, 0.04, 'YXZ'); g.add(lap);
  const base = new THREE.Mesh(new RoundedBoxGeometry(0.9, 0.035, 0.58, 4, 0.015), alu); base.castShadow = true; lap.add(base);
  const kb = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.004, 0.26), keys); kb.position.set(0, 0.019, 0.04); lap.add(kb);
  const pad = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.003, 0.11), new THREE.MeshStandardMaterial({ color: 0xb0b4ba, roughness: 0.4, metalness: 0.5 }));
  pad.position.set(0, 0.019, -0.19); lap.add(pad);
  const hinge = new THREE.Group(); hinge.position.set(0, 0.018, 0.285); hinge.rotation.x = -0.22; lap.add(hinge); // lid leans away from Santa
  const lid = new THREE.Mesh(new RoundedBoxGeometry(0.9, 0.58, 0.022, 4, 0.01), alu); lid.position.y = 0.29; lid.castShadow = true; hinge.add(lid);
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.82, 0.5), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 0.3, 0.55) }));
  screen.position.set(0, 0.29, -0.012); screen.rotation.y = Math.PI; hinge.add(screen);
  // glowing isometric cube logo on the back of the lid
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 1.6, 1.3), toneMapped: false });
  const cubeLogo = new THREE.Group(); cubeLogo.position.set(0, 0.31, 0.013); hinge.add(cubeLogo);
  const s3 = 0.05, verts: THREE.Vector3[] = [];
  for (let i = 0; i < 8; i++) verts.push(new THREE.Vector3(i & 1 ? s3 : -s3, i & 2 ? s3 : -s3, i & 4 ? s3 : -s3));
  const iso = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.atan(1 / Math.SQRT2), Math.PI / 4, 0));
  verts.forEach((v) => v.applyQuaternion(iso));
  for (let a = 0; a < 8; a++) for (let b = a + 1; b < 8; b++) {
    const d = a ^ b; if (d !== 1 && d !== 2 && d !== 4) continue;
    const va = verts[a], vb = verts[b];
    const edge = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, va.distanceTo(vb), 6), glow);
    edge.position.copy(va).add(vb).multiplyScalar(0.5); edge.position.z = 0;
    const dir = vb.clone().sub(va); dir.z = 0;
    edge.scale.y = dir.length() / va.distanceTo(vb);
    edge.rotation.z = Math.atan2(-dir.x, dir.y);
    cubeLogo.add(edge);
  }

  // ----- red felt gift with a gold satin bow -----
  const gift = new THREE.Group(); gift.position.set(-1.18, 0.2 + 0.28, 0.2); gift.rotation.y = 0.3; gift.scale.setScalar(1.12); g.add(gift);
  gift.add(feltMesh(new RoundedBoxGeometry(0.5, 0.5, 0.5, 6, 0.05), [0.5, 0.022, 0.035], [0.016, 210], matOpts));
  const satin = new THREE.MeshPhysicalMaterial({ color: 0xc08a3a, metalness: 0.35, roughness: 0.38, sheen: 0.8, sheenColor: new THREE.Color(0.9, 0.7, 0.4), clearcoat: 0.3, envMap, envMapIntensity: 0.35 });
  const r1 = new THREE.Mesh(new RoundedBoxGeometry(0.535, 0.535, 0.1, 3, 0.02), satin); gift.add(r1);
  const r2 = new THREE.Mesh(new RoundedBoxGeometry(0.1, 0.535, 0.535, 3, 0.02), satin); gift.add(r2);
  for (const s of [-1, 1]) {
    const loop = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.035, 12, 32), satin);
    loop.scale.set(1.5, 1.05, 0.35); loop.position.set(0.14 * s, 0.35, 0); loop.rotation.set(0, 0, s * 0.45); gift.add(loop);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.2, 0.012), satin);
    tail.position.set(0.06 * s, 0.2, 0.2); tail.rotation.set(0.5, 0, s * 0.5); gift.add(tail);
  }
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 12), satin); knot.scale.set(1, 0.85, 0.8); knot.position.y = 0.3; gift.add(knot);
}
