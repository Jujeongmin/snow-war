// Character dressing for the plush Santas: team colours, cosmetics (hats, sweater patterns, scarves), the floating
// nameplate, the snowball in hand, the gift sack on the back, dizzy stars, a draw-call optimiser and a fur LOD helper.
//
// Units: everything attached to a Santa is modelled in the Santa's own units (the SDF model's frame: the soles are at
// y = GROUND_Y, the top of the Santa hat at ~3.2). At the game scale CHAR_SCALE = 0.4 one unit is 0.4 m.
// Head cosmetics live in the "neutral head frame" of sdfSanta.ts (HEAD, BAND, CUP ... coordinates) under the head bone.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { NECK, sdfBone } from '../santa/sdfSanta.ts';
import { CLOTH_RED } from '../santa/santa2.ts';
import type { SantaRig } from '../santa/santa2.ts';

export const CHAR_SCALE = 0.4;
/** suit colours (linear): team 0 classic red (the baked default), team 1 a rich pine green */
export const TEAM_CLOTH: [THREE.Color, THREE.Color] = [CLOTH_RED.clone(), new THREE.Color(0.012, 0.15, 0.04)];
/** UI colours (CSS) matching the suits */
export const TEAM_CSS = ['#e5423b', '#35b25e'];

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const rigOf = (santa: THREE.Object3D) => santa.userData.rig as SantaRig;

/** recolour a Santa's suit + hat for a team */
export function setTeam(santa: THREE.Object3D, team: 0 | 1) { rigOf(santa).setCloth(TEAM_CLOTH[team]); }

// ---------------------------------------------------------------------------------------------------------------
// small helpers
// ---------------------------------------------------------------------------------------------------------------
function hash(n: number) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
/** lumpy plush displacement along the normals (keeps the seams closed: uses the position, not the vertex index) */
function lumpy(geo: THREE.BufferGeometry, amp: number, freq: number) {
  if (!geo.index) { // polyhedra are unindexed: weld them so the normals come out smooth
    geo.deleteAttribute('uv'); geo.deleteAttribute('normal'); geo = mergeVertices(geo); geo.computeVertexNormals();
  }
  const p = geo.attributes.position, n = geo.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const d = amp * (Math.sin(x * freq + 1.3) * Math.sin(y * freq * 1.13 + 0.7) * Math.sin(z * freq * 0.91 + 2.1) + 0.5 * Math.sin(x * freq * 2.3 + y * freq * 1.7 + z * freq * 2.9));
    p.setXYZ(i, x + n.getX(i) * d, y + n.getY(i) * d, z + n.getZ(i) * d);
  }
  geo.computeVertexNormals();
  return geo;
}
/** bake a mesh tree into per-material merged meshes under one group (static parts only) */
function mergeTree(root: THREE.Object3D): THREE.Group {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const casts = new Map<THREE.Material, boolean>();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const mat = m.material as THREE.Material;
    let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    g = new THREE.BufferGeometry().copy(g);
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
    if (!byMat.has(mat)) byMat.set(mat, []);
    byMat.get(mat).push(g);
    casts.set(mat, (casts.get(mat) || false) || m.castShadow);
  });
  const out = new THREE.Group();
  for (const [mat, list] of byMat) {
    const mesh = new THREE.Mesh(mergeGeometries(list, false), mat);
    mesh.castShadow = casts.get(mat); mesh.receiveShadow = true;
    out.add(mesh);
  }
  return out;
}
function envOf(santa: THREE.Object3D): THREE.Texture | null {
  let env: THREE.Texture | null = null;
  santa.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial; if (!env && m && m.envMap) env = m.envMap; });
  return env;
}

// knitted fabric: rows of V stitches, coloured row by row (`rows` = colour per row, repeating)
const texCache = new Map<string, THREE.CanvasTexture>();
function knitTex(rows: string[], stitches = 8, key = rows.join(',') + stitches): THREE.CanvasTexture {
  if (texCache.has(key)) return texCache.get(key);
  const W = 256, H = Math.round((W / stitches) * 0.8) * rows.length, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d'), sw = W / stitches, rh = H / rows.length;
  for (let r = 0; r < rows.length; r++) {
    x.fillStyle = rows[r]; x.fillRect(0, r * rh, W, rh);
    for (let s = 0; s < stitches; s++) {
      for (const side of [-1, 1]) {
        // one leg of the V: a slanted lozenge, lit from the top
        const cx = s * sw + sw / 2 + side * sw * 0.22, cy = r * rh + rh / 2;
        const g = x.createLinearGradient(cx, cy - rh / 2, cx, cy + rh / 2);
        g.addColorStop(0, 'rgba(255,255,255,0.22)'); g.addColorStop(0.55, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.35)');
        x.save(); x.translate(cx, cy); x.rotate(side * 0.55);
        x.beginPath(); x.ellipse(0, 0, sw * 0.2, rh * 0.62, 0, 0, Math.PI * 2); x.fillStyle = g; x.fill();
        x.restore();
      }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  texCache.set(key, t);
  return t;
}
function knitMat(rows: string[], repeat: [number, number], stitches = 8) {
  const t = knitTex(rows, stitches).clone(); t.repeat.set(...repeat); t.needsUpdate = true;
  return new THREE.MeshPhysicalMaterial({ map: t, bumpMap: t, bumpScale: 1.2, roughness: 0.92, sheen: 1, sheenRoughness: 0.45, sheenColor: new THREE.Color(0.55, 0.55, 0.55) });
}
const felt = (color: number, sheen = 0.9) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.95, sheen, sheenRoughness: 0.5, sheenColor: new THREE.Color(0.45, 0.42, 0.4) });

// ---------------------------------------------------------------------------------------------------------------
// hats (neutral head frame). With a cosmetic hat on, rig.hideHat wraps the Santa hat (knitted dome + fur brim) down
// onto the skull, where it reads as a cap of white hair (the knit ends up on the crown of the head, inside a circle
// of radius ~0.31 above hat-local y ~0.17), folds the floppy tail away and hides the headset band: the hat is worn
// over the band, the ear cups sit over the hat's rim. Hats are modelled in the hat frame: origin at the centre of
// the rim plane (HAT_BASE), y up the hat, pitched so the rim is higher at the front (just over the eyebrows) than at
// the back. In that frame the scalp is the ellipsoid centred (0, -0.215, 0) with radii (0.63, 0.44, 0.54) (+ 0.035 of
// hair) and the ear cups reach up to y ~0.14 at |x| > 0.62.
// ---------------------------------------------------------------------------------------------------------------
const HAT_BASE = V3(0, 2.1, -0.02), HAT_TILT = -0.12; // rim centre and pitch (front up)
const RIM = 0.645, ZS = 0.88; // rim radius at the sides; hats are shallower front to back, like the head
function lathe(pts: THREE.Vector2[] | number[][], seg = 40) { return new THREE.LatheGeometry((pts as any[]).map((p) => (Array.isArray(p) ? new THREE.Vector2(p[0], p[1]) : p)), seg); }
/** smooth lathe profile through control points */
function profile(pts: number[][], n = 24) { return new THREE.SplineCurve(pts.map(([r, y]) => new THREE.Vector2(r, y))).getPoints(n).map((p) => new THREE.Vector2(Math.max(p.x, 1e-3), p.y)); }
/** soft slouch: lean the top of a hat geometry back / sideways (shear by height) */
function slouch(geo: THREE.BufferGeometry, y0: number, y1: number, dx: number, dz: number) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const t = Math.min(Math.max((p.getY(i) - y0) / (y1 - y0), 0), 1), k = t * t; p.setXYZ(i, p.getX(i) + dx * k, p.getY(i), p.getZ(i) + dz * k); }
  geo.computeVertexNormals();
  return geo;
}
/** fluffy yarn pom-pom: a ball of short tufts */
function pompom(r: number, mat: THREE.Material) {
  const g = mergeVertices(new THREE.IcosahedronGeometry(r, 5).deleteAttribute('uv').deleteAttribute('normal')); g.computeVertexNormals();
  const p = g.attributes.position, n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / r, y = p.getY(i) / r, z = p.getZ(i) / r;
    const d = r * (0.2 * Math.abs(Math.sin(x * 9 + 1.3) * Math.sin(y * 9.7 + 0.7) * Math.sin(z * 8.3 + 2.1)) + 0.1 * Math.sin(x * 21 + y * 17 + z * 23) + 0.06 * (hash(i) - 0.5));
    p.setXYZ(i, p.getX(i) + n.getX(i) * d, p.getY(i) + n.getY(i) * d, p.getZ(i) + n.getZ(i) * d);
  }
  g.computeVertexNormals();
  return new THREE.Mesh(g, mat);
}

/** soft knit beanie: a slouchy dome with a thick folded cuff and (optionally) a fluffy pom-pom */
function beanie(rows: string[], cuffRows: string[], pomColor: number | null, stripes: [number, number] = [9, 2.5]) {
  const g = new THREE.Group();
  const dome = slouch(lumpy(lathe(profile([[RIM + 0.005, 0.1], [RIM + 0.022, 0.22], [0.635, 0.36], [0.56, 0.5], [0.41, 0.585], [0.21, 0.625], [0.001, 0.635]], 22), 44), 0.012, 7), 0.2, 0.64, -0.02, -0.08);
  const body = new THREE.Mesh(dome, knitMat(rows, stripes)); body.scale.z = ZS; g.add(body);
  // folded cuff: a thick ribbed band round the rim, pulled down to the eyebrows
  const cuffG = lumpy(lathe(profile([[RIM - 0.02, -0.035], [RIM + 0.045, -0.045], [RIM + 0.078, 0.03], [RIM + 0.08, 0.15], [RIM + 0.062, 0.23], [RIM + 0.02, 0.255], [RIM - 0.01, 0.24]], 16), 44), 0.008, 9);
  const cuff = new THREE.Mesh(cuffG, knitMat(cuffRows, [14, 1])); cuff.scale.z = ZS; g.add(cuff);
  if (pomColor !== null) { const p = pompom(0.2, felt(pomColor, 1)); p.position.set(-0.02, 0.77, -0.08 * ZS); g.add(p); }
  return g;
}

function antler(s: number, mat: THREE.Material) {
  const parts: THREE.BufferGeometry[] = [];
  const branch = (pts: THREE.Vector3[], r0: number, r1: number) => {
    const curve = new THREE.CatmullRomCurve3(pts), tube = new THREE.TubeGeometry(curve, 12, 1, 8);
    // taper: scale each ring towards its centre
    const p = tube.attributes.position, c = V3(), q = V3();
    for (let i = 0; i < p.count; i++) {
      const ring = Math.floor(i / 9), t = ring / 12;
      curve.getPointAt(t, c); q.fromBufferAttribute(p, i).sub(c).multiplyScalar(r0 + (r1 - r0) * t).add(c); p.setXYZ(i, q.x, q.y, q.z);
    }
    tube.computeVertexNormals(); parts.push(tube);
    const tip = new THREE.SphereGeometry(r1, 8, 6); tip.translate(pts[pts.length - 1].x, pts[pts.length - 1].y, pts[pts.length - 1].z); parts.push(tip);
  };
  // rooted on the dome beside the crown, rising up and a little out
  const K = 0.62, R = (x: number, y: number, z: number) => V3((0.27 + x * K) * s, 0.5 + y * K, -0.08 + z * K);
  branch([R(-0.04, -0.1, 0), R(0.06, 0.4, -0.03), R(0.2, 0.75, -0.08), R(0.24, 1.02, -0.04)], 0.062, 0.036);
  branch([R(0.07, 0.42, -0.03), R(0.34, 0.5, 0.08), R(0.5, 0.68, 0.1)], 0.045, 0.032);
  branch([R(0.2, 0.75, -0.08), R(0.4, 0.86, -0.02), R(0.52, 1.02, 0.02)], 0.04, 0.03);
  branch([R(0.03, 0.22, 0), R(-0.1, 0.46, 0.1), R(-0.13, 0.62, 0.14)], 0.04, 0.03);
  return new THREE.Mesh(mergeGeometries(parts.map((g) => g.index ? g.toNonIndexed() : g).map((g) => { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); return g; })), mat);
}

/** small gentleman's top hat, perched on the crown of the head */
function topHat(env: THREE.Texture | null) {
  const g = new THREE.Group();
  const black = new THREE.MeshPhysicalMaterial({ color: 0x17161b, roughness: 0.75, sheen: 1, sheenRoughness: 0.35, sheenColor: new THREE.Color(0.35, 0.33, 0.42) });
  const crown = new THREE.Mesh(lathe([[0.465, 0.12], [0.455, 0.45], [0.47, 0.72], [0.5, 0.84], [0.485, 0.885], [0.36, 0.905], [0.001, 0.905]], 48), black);
  crown.scale.z = ZS; g.add(crown);
  // brim, curled up at the sides (clear of the ear cups)
  const brimG = lathe([[0.44, 0.13], [0.62, 0.115], [0.72, 0.15], [0.745, 0.195], [0.715, 0.19], [0.6, 0.155], [0.44, 0.17]], 48);
  const p = brimG.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), a = Math.atan2(z, x); p.setY(i, p.getY(i) + 0.32 * Math.cos(a) ** 2 * Math.max(0, Math.hypot(x, z) - 0.47)); }
  brimG.computeVertexNormals();
  const brim = new THREE.Mesh(brimG, black); brim.scale.z = ZS; g.add(brim);
  const satin = new THREE.MeshPhysicalMaterial({ color: 0xc89a3c, metalness: 0.5, roughness: 0.35, sheen: 0.6, sheenColor: new THREE.Color(1, 0.8, 0.45), envMap: env, envMapIntensity: 0.6 });
  const band = new THREE.Mesh(lathe([[0.472, 0.18], [0.478, 0.19], [0.47, 0.36], [0.462, 0.37]], 48), satin);
  band.scale.z = ZS; g.add(band);
  // holly sprig on the band
  const leafMat = new THREE.MeshPhysicalMaterial({ color: 0x1f5a2a, roughness: 0.5, clearcoat: 0.6, sheen: 0.3 });
  const berryMat = new THREE.MeshPhysicalMaterial({ color: 0xb01020, roughness: 0.3, clearcoat: 1 });
  const holly = new THREE.Group(); holly.position.set(0.3, 0.28, 0.375 * ZS); holly.rotation.y = 0.65; holly.scale.setScalar(0.62); g.add(holly);
  const leafShape = new THREE.Shape();
  leafShape.moveTo(0, 0);
  for (let i = 0; i <= 6; i++) { const t = i / 6, w = Math.sin(Math.PI * t) * 0.11 + (i % 2 ? 0.035 : 0); leafShape.lineTo(t * 0.42, w); }
  for (let i = 6; i >= 0; i--) { const t = i / 6, w = Math.sin(Math.PI * t) * 0.11 + (i % 2 ? 0.035 : 0); leafShape.lineTo(t * 0.42, -w); }
  const leafG = new THREE.ExtrudeGeometry(leafShape, { depth: 0.015, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 1 });
  for (const [a, tilt] of [[0.5, 0.2], [2.5, -0.2], [-1.0, 0.1]]) { const l = new THREE.Mesh(leafG, leafMat); l.rotation.set(tilt, 0, a); holly.add(l); }
  for (const [x, y] of [[0, 0.04], [0.07, -0.05], [-0.07, -0.04]]) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 8), berryMat); b.position.set(x, y, 0.07); holly.add(b); }
  g.rotation.z = -0.06; // worn at a slightly jaunty angle
  return g;
}

/** royal crown: gold circlet with a velvet cap and an ermine band, resting on the crown of the head */
function crown(env: THREE.Texture | null) {
  const g = new THREE.Group();
  const velvet = new THREE.MeshPhysicalMaterial({ color: 0x4a1468, roughness: 0.8, sheen: 1, sheenRoughness: 0.3, sheenColor: new THREE.Color(0.9, 0.5, 1) });
  const cap = new THREE.Mesh(lathe(profile([[0.45, 0.14], [0.455, 0.36], [0.4, 0.52], [0.26, 0.61], [0.001, 0.64]], 16)), velvet); cap.scale.z = ZS; g.add(cap);
  const gold = new THREE.MeshPhysicalMaterial({ color: 0xe0a83a, metalness: 0.9, roughness: 0.28, envMap: env, envMapIntensity: 1.1, emissive: 0x2a1600 });
  // circlet with eight rounded points
  const N = 8, seg = 96, ring: number[] = [], idx: number[] = [], YB = 0.1, H0 = 0.37, H1 = 0.6, R0 = 0.5;
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2, ph = (i / seg) * N, f = Math.pow(Math.abs(Math.cos(Math.PI * ph)), 1.6), top = H0 + (H1 - H0) * f;
    const x = Math.cos(a) * R0, z = Math.sin(a) * R0 * ZS, nx = Math.cos(a) * 0.045, nz = Math.sin(a) * 0.045 * ZS;
    ring.push(x, YB, z, x, top, z, x - nx, top, z - nz, x - nx, YB, z - nz);
  }
  for (let i = 0; i < seg; i++) for (let k = 0; k < 4; k++) {
    const a = i * 4 + k, b = i * 4 + ((k + 1) % 4), c = a + 4, d = b + 4;
    idx.push(a, c, b, b, c, d);
  }
  const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(ring, 3)); cg.setIndex(idx); cg.computeVertexNormals();
  g.add(new THREE.Mesh(cg, gold));
  // jewels, a bead on each point, orb and cross on top
  const jewels = [new THREE.MeshPhysicalMaterial({ color: 0x1a4cff, roughness: 0.1, clearcoat: 1, emissive: 0x050f40, transmission: 0 }),
    new THREE.MeshPhysicalMaterial({ color: 0xff2040, roughness: 0.1, clearcoat: 1, emissive: 0x300008 })];
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2, x = Math.cos(a) * (R0 + 0.02), z = Math.sin(a) * (R0 + 0.02) * ZS;
    const j = new THREE.Mesh(new THREE.SphereGeometry(0.045, 14, 10), jewels[i % 2]); j.position.set(x, 0.31, z); j.scale.set(1, 1.2, 0.6); j.lookAt(x * 2, 0.31, z * 2); g.add(j);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.038, 12, 8), gold); ball.position.set(Math.cos(a) * (R0 - 0.02), H1 + 0.02, Math.sin(a) * (R0 - 0.02) * ZS); g.add(ball);
  }
  const orb = new THREE.Mesh(new THREE.SphereGeometry(0.075, 20, 14), gold); orb.position.y = 0.7; g.add(orb);
  const cr1 = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.17, 0.04), gold); cr1.position.y = 0.83; g.add(cr1);
  const cr2 = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.04, 0.04), gold); cr2.position.y = 0.85; g.add(cr2);
  // ermine band
  const ermine = new THREE.Mesh(lumpy(new THREE.TorusGeometry(0.5, 0.085, 14, 64).rotateX(Math.PI / 2), 0.012, 30), felt(0xf4f1ea, 1));
  ermine.scale.z = ZS; ermine.position.y = 0.14; g.add(ermine);
  const spotMat = felt(0x141414, 0.3);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.3, sp = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 6), spotMat);
    sp.position.set(Math.cos(a) * 0.58, 0.15 + 0.03 * Math.sin(i * 2.7), Math.sin(a) * 0.58 * ZS); sp.scale.set(1, 1.6, 1); g.add(sp);
  }
  return g;
}

/** a little knitted Christmas tree worn like a party hat: three tiers, fairy lights, a star, a fur trim */
function treeHat(env: THREE.Texture | null) {
  const g = new THREE.Group();
  const pine = knitMat(['#2f7d3a', '#2a7334', '#2f7d3a', '#276a31'], [7, 2.2]);
  const tiers: [number, number, number][] = [[0.56, 0.16, 0.52], [0.44, 0.44, 0.44], [0.31, 0.7, 0.4]];
  for (const [r, y, h] of tiers) {
    const cone = new THREE.Mesh(lathe(profile([[r * 0.7, y + 0.05], [r * 0.98, y - 0.005], [r, y + 0.03], [r * 0.8, y + h * 0.3], [r * 0.42, y + h * 0.68], [0.015, y + h]], 14)), pine);
    cone.scale.z = ZS; g.add(cone);
  }
  const gold = new THREE.MeshPhysicalMaterial({ color: 0xffc23a, metalness: 0.8, roughness: 0.3, envMap: env, envMapIntensity: 1, emissive: 0xff9a10, emissiveIntensity: 0.6 });
  const star = new THREE.Shape();
  for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.065 : 0.155; if (i) star.lineTo(Math.cos(a) * r, Math.sin(a) * r); else star.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
  const sg = new THREE.ExtrudeGeometry(star, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.015, bevelSegments: 2 }); sg.center();
  const st = new THREE.Mesh(sg, gold); st.position.y = 1.2; g.add(st);
  // fairy lights along the edge of each tier
  const bulbMats = [0xff4040, 0xffd040, 0x40a0ff, 0xff60e0].map((c) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(1.6), toneMapped: false }));
  tiers.forEach(([r, y], ti) => {
    const n = [9, 7, 5][ti];
    for (let i = 0; i < n; i++) {
      const a = ((i + ti * 0.5) / n) * Math.PI * 2, b = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 6), bulbMats[(i + ti) % 4]);
      b.position.set(Math.cos(a) * (r + 0.01), y + 0.02, Math.sin(a) * (r + 0.01) * ZS); g.add(b);
    }
  });
  const trim = new THREE.Mesh(lumpy(new THREE.TorusGeometry(0.48, 0.085, 12, 56).rotateX(Math.PI / 2), 0.012, 30), felt(0xf4f1ea, 1));
  trim.scale.z = ZS; trim.position.y = 0.14; g.add(trim);
  return g;
}

/** reindeer beanie: brown knit with a cream cuff, felt antlers and ears, and a little face (bead eyes, red nose) */
function reindeerHat(env: THREE.Texture | null) {
  void env;
  const g = beanie(['#7a4a2a', '#71431f'], ['#e9e2d4', '#dcd3c2'], null);
  const tan = felt(0xc9a06a, 0.8), brown = felt(0x7a4a2a, 1), pink = felt(0xe8b0a0, 0.6);
  for (const s of [-1, 1]) {
    g.add(antler(s, tan));
    // felt ears sticking out above the ear cups
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 10), brown);
    ear.scale.set(1.15, 0.42, 0.62); ear.position.set(0.66 * s, 0.4, -0.04); ear.rotation.set(0, 0.25 * s, s * 0.45); g.add(ear);
    const inner = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 8), pink);
    inner.scale.set(1.1, 0.3, 0.5); inner.position.set(0.675 * s, 0.405, 0.01); inner.rotation.copy(ear.rotation); g.add(inner);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.038, 12, 8), new THREE.MeshPhysicalMaterial({ color: 0x0a0a0c, roughness: 0.25, clearcoat: 1 }));
    eye.position.set(0.15 * s, 0.43, 0.49); g.add(eye);
  }
  const nose = pompom(0.085, new THREE.MeshPhysicalMaterial({ color: 0xe0202a, roughness: 0.6, sheen: 1, sheenColor: new THREE.Color(1, 0.4, 0.4), emissive: 0x400000 }));
  nose.position.set(0, 0.33, 0.585); g.add(nose);
  return g;
}

type HatDef = { name: string; build?: (env: THREE.Texture | null) => THREE.Group };
type SweaterDef = { name: string; pattern: number; a?: number; b?: number; scale?: number };
type ScarfDef = { name: string; rows?: string[]; fringe?: number; fluffy?: boolean };

/** cosmetics catalogue; index 0 = default / none. Indices are what profiles store. */
export const COSMETICS: { hat: HatDef[]; sweater: SweaterDef[]; scarf: ScarfDef[] } = {
  hat: [
    { name: '산타 모자' },
    { name: '방울 털모자', build: () => beanie(['#f1ece2', '#f1ece2', '#24345e', '#24345e'], ['#24345e', '#1e2c52'], 0xf6f2ea) },
    { name: '루돌프 모자', build: reindeerHat },
    { name: '신사 실크해트', build: topHat },
    { name: '황금 왕관', build: crown },
    { name: '트리 모자', build: treeHat },
  ],
  sweater: [
    { name: '기본 산타복', pattern: 0 },
    { name: '줄무늬 니트', pattern: 1, a: 0xf2ece0, b: 0xe2b44a },
    { name: '노르딕 눈꽃', pattern: 2, a: 0xf4efe6, b: 0xf4efe6 },
    { name: '버팔로 체크', pattern: 3, a: 0x121218, b: 0x121218 },
    { name: '눈송이 물방울', pattern: 4, a: 0xffffff, b: 0xcfe4ff },
    { name: '황금 요크 니트', pattern: 5, a: 0xe8b040, b: 0xf6f1e6 },
  ],
  scarf: [
    { name: '목도리 없음' },
    { name: '크림 니트 목도리', rows: ['#efe8da', '#e6dece'], fringe: 0xefe8da },
    { name: '하늘 줄무늬 목도리', rows: ['#8fc4f0', '#8fc4f0', '#f6f4ee', '#f6f4ee'], fringe: 0xf6f4ee },
    { name: '네이비 체크 목도리', rows: ['#22305a', '#22305a', '#d8b04a', '#22305a', '#22305a', '#f0ead8'], fringe: 0xd8b04a },
    { name: '황금 털목도리', rows: ['#e2b24a', '#d6a43e'], fringe: 0xf2cf6a, fluffy: true },
  ],
};

// ---------------------------------------------------------------------------------------------------------------
// scarf: a knitted band round the shoulders under the beard, one end hanging down the belly (left), the other thrown
// over the right shoulder down the back. Fitted to the torso surface once (sdfSanta's shapes must be initialised,
// which buildPlushSanta does).
// ---------------------------------------------------------------------------------------------------------------
let scarfGeo: { ring: THREE.BufferGeometry; tails: THREE.BufferGeometry; fringe: THREE.BufferGeometry } | null = null;
function torsoSurface(p: THREE.Vector3, dir: THREE.Vector3, off: number) {
  // march from outside along -dir to the torso surface (+ offset)
  const q = p.clone().addScaledVector(dir, 1.2);
  for (let i = 0; i < 200; i++) {
    const d = Math.min(sdfBone('torso', q.x, q.y, q.z), sdfBone('spine', q.x, q.y, q.z), sdfBone('hips', q.x, q.y, q.z)) - off;
    if (d < 0.002) break;
    q.addScaledVector(dir, -Math.max(d * 0.8, 0.003));
  }
  return q;
}
/** sweep a flat, rounded cross-section (half width w along `up`, half thickness th along the outward normal) */
function ribbon(pts: THREE.Vector3[], ups: THREE.Vector3[], w: number[], th: number, closed: boolean, around = 10) {
  const n = pts.length, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  let len = 0;
  for (let i = 0; i < n; i++) {
    if (i) len += pts[i].distanceTo(pts[i - 1]);
    const a = pts[(i - 1 + n) % n], b = pts[(i + 1) % n];
    const T = (closed ? b.clone().sub(a) : pts[Math.min(i + 1, n - 1)].clone().sub(pts[Math.max(i - 1, 0)])).normalize();
    const U = ups[i].clone().addScaledVector(T, -ups[i].dot(T)).normalize(), N = V3().crossVectors(U, T).normalize();
    for (let k = 0; k <= around; k++) {
      const ang = (k / around) * Math.PI * 2, c = Math.cos(ang), s = Math.sin(ang);
      const e = Math.sign(c) * Math.abs(c) ** 0.5; // squarish edges
      pos.push(...pts[i].clone().addScaledVector(U, w[i] * e).addScaledVector(N, th * s).toArray());
      uv.push(k / around, len / (w[0] * 2));
    }
  }
  const ring = around + 1, segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) for (let k = 0; k < around; k++) {
    const i2 = (i + 1) % n, a = i * ring + k, b = i * ring + k + 1, c = i2 * ring + k, d = i2 * ring + k + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
const SCARF_DIP = 0.27;
function buildScarfGeo() {
  if (scarfGeo) return scarfGeo;
  const Y = 1.27, C = V3(0, Y, -0.04), ringPts: THREE.Vector3[] = [], ringUp: THREE.Vector3[] = [], N = 40;
  for (let i = 0; i < N; i++) {
    // a = 0: front. The band lies on the shoulders and dips onto the chest in front, so it passes UNDER the beard
    // (never through the head, where it used to show inside the open mouth)
    const a = (i / N) * Math.PI * 2, f = Math.max(0, Math.cos(a)) ** 1.5, dir = V3(Math.sin(a), 0.18 * (1 - f), Math.cos(a)).normalize();
    const s = torsoSurface(V3(0, Y - SCARF_DIP * f, -0.04), dir, 0.07);
    ringPts.push(s); ringUp.push(V3(0, 1, 0).addScaledVector(dir, -0.35).normalize());
  }
  const ring = ribbon(ringPts, ringUp, new Array(N).fill(0.14), 0.065, true, 12);
  // tails: one down the belly at x ~ 0.36 (left), one down the back at x ~ -0.34 (right), each from under the ring
  const tail = (x0: number, front: boolean, y0: number, y1: number, steps: number) => {
    const pts: THREE.Vector3[] = [], ups: THREE.Vector3[] = [], w: number[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, y = y0 + (y1 - y0) * t, x = x0 + (front ? 0.06 : -0.04) * t;
      const p = torsoSurface(V3(x, y, 0), V3(0.25 * Math.sign(x0), 0.05, front ? 1 : -1).normalize(), 0.06 + 0.03 * Math.sin(Math.PI * t));
      pts.push(p); ups.push(V3(1, 0, 0));
      w.push(0.13 - 0.01 * t);
    }
    return { g: ribbon(pts, ups, w, 0.045, false, 10), end: pts[steps], dir: pts[steps].clone().sub(pts[steps - 1]).normalize() };
  };
  const tA = tail(0.38, true, 1.08, 0.7, 14), tB = tail(-0.36, false, 1.25, 0.72, 14);
  const fr: THREE.BufferGeometry[] = [];
  for (const t of [tA, tB]) for (let k = -2; k <= 2; k++) {
    const c = new THREE.CylinderGeometry(0.018, 0.012, 0.13, 5);
    c.translate(0, -0.065, 0);
    const q = new THREE.Quaternion().setFromUnitVectors(V3(0, -1, 0), t.dir); c.applyQuaternion(q);
    c.translate(t.end.x + k * 0.045, t.end.y, t.end.z); fr.push(c.toNonIndexed());
  }
  for (const f of fr) f.deleteAttribute('uv');
  const tails = mergeGeometries([tA.g, tB.g]);
  scarfGeo = { ring, tails, fringe: mergeGeometries(fr) };
  return scarfGeo;
}
function makeScarf(def: ScarfDef) {
  const geo = buildScarfGeo(), g = new THREE.Group();
  const mat = knitMat(def.rows, [3, 1.2], 6);
  if (def.fluffy) { mat.sheen = 1; mat.sheenRoughness = 0.25; mat.sheenColor = new THREE.Color(1, 0.85, 0.5); mat.roughness = 0.7; }
  const ring = new THREE.Mesh(geo.ring, mat), tails = new THREE.Mesh(geo.tails, mat), fringe = new THREE.Mesh(geo.fringe, felt(def.fringe, 1));
  for (const m of [ring, tails]) { m.castShadow = true; m.receiveShadow = true; }
  g.add(ring, tails, fringe);
  return g;
}

// ---------------------------------------------------------------------------------------------------------------
// attachCosmetics
// ---------------------------------------------------------------------------------------------------------------
/**
 * Dress a Santa (the group returned by buildPlushSanta). Call again any time to change the looks; out-of-range
 * indices fall back to 0. Hats follow the head bone, scarves the chest (spine bone), sweaters recolour the suit.
 */
const hatCache: THREE.Group[] = [], scarfCache: THREE.Group[] = [];
export function attachCosmetics(santa: THREE.Group, c: { hat?: number; sweater?: number; scarf?: number }): void {
  const rig = rigOf(santa), B = rig.bones, prev = santa.userData.cosmetics as { hat?: THREE.Object3D; scarf?: THREE.Object3D } | undefined;
  if (prev?.hat) prev.hat.removeFromParent();
  if (prev?.scarf) prev.scarf.removeFromParent();
  const env = envOf(santa), cur: { hat?: THREE.Object3D; scarf?: THREE.Object3D; looks: typeof c } = { looks: { ...c } };
  // hat
  const hd = COSMETICS.hat[c.hat | 0] || COSMETICS.hat[0];
  const cover = !!hd.build;
  rig.hideHat(cover);
  if (cover) {
    const frame = new THREE.Group(); frame.position.set(-NECK[0], -NECK[1], -NECK[2]); // neutral head frame
    const hat = new THREE.Group(); hat.position.copy(HAT_BASE); hat.rotation.x = HAT_TILT; frame.add(hat);
    const hi = COSMETICS.hat.indexOf(hd);
    if (!hatCache[hi]) { hatCache[hi] = mergeTree(hd.build(env)); hatCache[hi].traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; }); }
    hat.add(hatCache[hi].clone()); // shares geometry + materials with every Santa wearing it
    frame.name = 'cosmetic-hat';
    B.head.add(frame); cur.hat = frame;
  }
  // sweater
  const sw = COSMETICS.sweater[c.sweater | 0] || COSMETICS.sweater[0];
  rig.setPattern(sw.pattern, sw.a !== undefined ? new THREE.Color(sw.a) : undefined, sw.b !== undefined ? new THREE.Color(sw.b) : undefined, sw.scale || 1);
  // scarf
  const sc = COSMETICS.scarf[c.scarf | 0] || COSMETICS.scarf[0];
  if (sc.rows) {
    const frame = new THREE.Group(); frame.name = 'cosmetic-scarf';
    frame.position.set(-rig.restPos.spine[0], -rig.restPos.spine[1], -rig.restPos.spine[2]); // bind pose -> spine bone
    const si = COSMETICS.scarf.indexOf(sc);
    if (!scarfCache[si]) scarfCache[si] = makeScarf(sc);
    frame.add(scarfCache[si].clone()); B.spine.add(frame); cur.scarf = frame;
  }
  santa.userData.cosmetics = cur;
}

// ---------------------------------------------------------------------------------------------------------------
// nameplate
// ---------------------------------------------------------------------------------------------------------------
/**
 * Billboard name tag with HP pips. `obj` is a group: put it above the head (e.g. y = 1.85 m on the player root,
 * outside the Santa's scale). Up close it is ~0.9 m wide; beyond NEAR metres it keeps a constant screen size, so it
 * stays readable at 20 m+ (about 90 x 34 px on a 720p screen at a 60 degree vertical fov).
 */
export function makeNameplate(): { obj: THREE.Object3D; set(name: string, team: 0 | 1, hp: number, maxHp: number): void } {
  const W = 512, H = 192, NEAR = 7, WM = 0.95, HM = WM * (H / W);
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, toneMapped: false });
  const sprite = new THREE.Sprite(mat); sprite.center.set(0.5, 0); sprite.scale.set(WM, HM, 1); sprite.renderOrder = 10;
  const obj = new THREE.Group(); obj.add(sprite);
  const wp = V3();
  sprite.onBeforeRender = (_r, _s, cam) => {
    sprite.getWorldPosition(wp);
    const d = wp.distanceTo(cam.position), k = Math.max(1, d / NEAR);
    const ws = obj.parent ? obj.parent.getWorldScale(V3()).x : 1;
    sprite.scale.set((WM * k) / ws, (HM * k) / ws, 1); sprite.updateMatrixWorld();
  };
  const rr = (x: number, y: number, w: number, h: number, r: number) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); };
  function set(name: string, team: 0 | 1, hp: number, maxHp: number) {
    const col = TEAM_CSS[team] || TEAM_CSS[0];
    ctx.clearRect(0, 0, W, H);
    // name pill
    ctx.font = 'bold 64px "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", "WenQuanYi Zen Hei", sans-serif';
    let fs = 64; while (ctx.measureText(name).width > W - 70 && fs > 30) { fs -= 4; ctx.font = ctx.font.replace(/\d+px/, fs + 'px'); }
    const tw = Math.min(W - 16, ctx.measureText(name).width + 56), x0 = (W - tw) / 2;
    rr(x0, 8, tw, 96, 30); ctx.fillStyle = 'rgba(10,14,30,0.72)'; ctx.fill();
    ctx.lineWidth = 7; ctx.strokeStyle = col; ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 8; ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.strokeText(name, W / 2, 58);
    ctx.fillStyle = '#ffffff'; ctx.fillText(name, W / 2, 58);
    // HP pips: rounded snow-dots, team coloured when full
    const n = Math.max(1, maxHp | 0), pw = 64, gap = 16, total = n * pw + (n - 1) * gap, px0 = (W - total) / 2;
    for (let i = 0; i < n; i++) {
      const x = px0 + i * (pw + gap);
      rr(x - 4, 118, pw + 8, 52, 16); ctx.fillStyle = 'rgba(10,14,30,0.75)'; ctx.fill();
      rr(x, 122, pw, 44, 13); ctx.fillStyle = i < hp ? col : 'rgba(255,255,255,0.12)'; ctx.fill();
      if (i < hp) { rr(x + 6, 126, pw - 12, 12, 6); ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.fill(); }
    }
    tex.needsUpdate = true;
  }
  set('', 0, 3, 3);
  return { obj, set };
}

// ---------------------------------------------------------------------------------------------------------------
// held snowball, hand + back attachments, the gift sack
// ---------------------------------------------------------------------------------------------------------------
const snowMat = new THREE.MeshStandardMaterial({ color: 0xf4f8ff, roughness: 0.75, emissive: 0x1a2030 });
let snowGeo: THREE.BufferGeometry | null = null;
/** a packed snowball, radius r metres (default = the normal ball), to hold in the hand; attach with attachToHand */
export function makeHeldSnowball(r = 0.13): THREE.Object3D {
  if (!snowGeo) snowGeo = lumpy(new THREE.IcosahedronGeometry(1, 4), 0.045, 5.5);
  const m = new THREE.Mesh(snowGeo, snowMat); m.castShadow = true;
  m.scale.setScalar(r / CHAR_SCALE);
  const g = new THREE.Group(); g.add(m); g.name = 'held-snowball';
  return g;
}
/** where a held object sits in the hand bone's frame (palm side, between thumb and fingers) */
const HAND_GRIP: Record<'L' | 'R', THREE.Vector3> = { R: V3(-0.17, -0.2, 0.16), L: V3(0.17, -0.2, 0.16) };
/** parent `obj` to the Santa's hand bone (right by default), at the palm. obj is in Santa units (see makeHeldSnowball) */
export function attachToHand(santa: THREE.Object3D, obj: THREE.Object3D, side: 'L' | 'R' = 'R'): void {
  const b = rigOf(santa).bones['hand' + side];
  obj.position.copy(HAND_GRIP[side]); b.add(obj);
}
const _m = new THREE.Matrix4();
/** world position of the palm (e.g. the launch point of a thrown snowball) */
export function handWorldPosition(santa: THREE.Object3D, out = V3(), side: 'L' | 'R' = 'R'): THREE.Vector3 {
  const b = rigOf(santa).bones['hand' + side];
  b.updateWorldMatrix(true, false);
  return out.copy(HAND_GRIP[side]).applyMatrix4(_m.copy(b.matrixWorld));
}

/**
 * Object that rides on a bone of the Santa it is added to, wherever in that Santa's tree it is added (so
 * `santa.add(sack)` works as well as parenting to the bone). Its own position/rotation are in the bone's frame.
 */
class BoneRider extends THREE.Group {
  boneName: string;
  constructor(boneName: string) { super(); this.boneName = boneName; }
  private bone(): THREE.Bone | null {
    let p: THREE.Object3D = this.parent, rig: SantaRig = null;
    while (p && !rig) { rig = p.userData.rig; p = p.parent; }
    const b = rig && rig.bones[this.boneName];
    return b && this.parent !== b ? b : null;
  }
  private ride(b: THREE.Bone) {
    if (this.matrixAutoUpdate) this.updateMatrix();
    this.matrixWorld.multiplyMatrices(b.matrixWorld, this.matrix);
    this.matrixWorldNeedsUpdate = false;
  }
  updateMatrixWorld(force?: boolean) {
    const b = this.bone();
    if (!b) { super.updateMatrixWorld(force); return; }
    this.ride(b);
    for (const c of this.children) c.updateMatrixWorld(true);
  }
  updateWorldMatrix(updateParents: boolean, updateChildren: boolean) {
    const b = this.bone();
    if (!b) { super.updateWorldMatrix(updateParents, updateChildren); return; }
    if (updateParents) b.updateWorldMatrix(true, false);
    this.ride(b);
    if (updateChildren) for (const c of this.children) c.updateWorldMatrix(false, true);
  }
}

const SACK_CLOTH = [0xb3241f, 0x1f7a3c];
const sackCache: Record<number, THREE.BufferGeometry> = {};
/**
 * The team's gift sack, carried on the back. Add it to the Santa (anywhere in its tree, e.g. `santa.add(sack)`):
 * it follows the spine bone. Toggle `.visible` to show it.
 */
export function makeSackOnBack(team: 0 | 1): THREE.Object3D {
  const rider = new BoneRider('spine'); rider.name = 'sack-on-back';
  rider.position.set(0, 0.34, -0.98); rider.rotation.set(-0.18, 0, 0.06);
  const g = new THREE.Group(); g.scale.setScalar(1.05); rider.add(g);
  if (!sackCache[0]) {
    // round-bottomed bag, cinched neck, a frilly mouth
    const prof = [[0.001, -0.55], [0.3, -0.53], [0.5, -0.42], [0.6, -0.2], [0.6, 0.05], [0.5, 0.3], [0.3, 0.46], [0.17, 0.52], [0.2, 0.58], [0.3, 0.66], [0.28, 0.7], [0.2, 0.66]];
    sackCache[0] = lumpy(new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 36), 0.022, 7);
  }
  const cloth = new THREE.MeshPhysicalMaterial({ color: SACK_CLOTH[team], roughness: 0.9, sheen: 1, sheenRoughness: 0.45, sheenColor: new THREE.Color(1, 0.85, 0.8) });
  const bag = new THREE.Mesh(sackCache[0], cloth); bag.scale.set(1, 1, 0.82); bag.castShadow = true; g.add(bag);
  // gold rope tie with tassels
  const gold = new THREE.MeshPhysicalMaterial({ color: 0xe0b040, roughness: 0.45, metalness: 0.4, sheen: 0.6, sheenColor: new THREE.Color(1, 0.85, 0.4) });
  const tie = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.045, 8, 28), gold); tie.rotation.x = Math.PI / 2; tie.position.y = 0.52; tie.scale.set(1, 0.82, 1); g.add(tie);
  for (const s of [-1, 1]) { const t = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.18, 4, 8), gold); t.position.set(0.12 * s, 0.38, -0.16); t.rotation.z = s * 0.25; g.add(t); }
  // big white star patch on the outside (reads at a distance against either suit colour)
  const star = new THREE.Shape();
  for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.12 : 0.28; if (i) star.lineTo(Math.cos(a) * r, Math.sin(a) * r); else star.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
  const sm = new THREE.Mesh(new THREE.ExtrudeGeometry(star, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2 }), felt(0xf6f1e4, 1));
  sm.position.set(0, -0.02, -0.5); sm.rotation.y = Math.PI; g.add(sm);
  // gifts peeking out of the mouth
  const giftCols = [0x2a62c8, 0xf0c030, 0xd8d8e8];
  giftCols.forEach((c, i) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), felt(c, 0.6)); b.position.set(-0.1 + i * 0.1, 0.72 + (i % 2) * 0.05, (i - 1) * 0.04); b.rotation.set(0.3 * i, 0.5 * i, 0.2); g.add(b);
  });
  // shoulder straps
  const strap = felt(0x6b4a2a, 0.5);
  for (const s of [-1, 1]) {
    const c = new THREE.CatmullRomCurve3([V3(0.18 * s, 0.5, 0.05), V3(0.34 * s, 0.52, 0.5), V3(0.42 * s, 0.38, 0.92), V3(0.5 * s, 0.05, 1.18)]);
    const m = new THREE.Mesh(new THREE.TubeGeometry(c, 16, 0.045, 6), strap); m.castShadow = true; g.add(m);
  }
  const merged = mergeTree(g); g.clear(); g.add(merged);
  return rider;
}
/** parent any object to the spine bone (in the chest's frame, Santa units) */
export function attachToBack(santa: THREE.Object3D, obj: THREE.Object3D): void { rigOf(santa).bones.spine.add(obj); }

// ---------------------------------------------------------------------------------------------------------------
// dizzy stars circling over the head while stunned
// ---------------------------------------------------------------------------------------------------------------
/** little gold stars orbiting the head; `update(t, on)` each frame (fades in/out) */
export function makeStunStars(santa: THREE.Object3D): { obj: THREE.Object3D; update(dt: number, on: boolean): void } {
  const rider = new BoneRider('head'); rider.position.set(0, 1.25, -0.02);
  const star = new THREE.Shape();
  for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.06 : 0.15; if (i) star.lineTo(Math.cos(a) * r, Math.sin(a) * r); else star.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
  const geo = new THREE.ExtrudeGeometry(star, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.015, bevelSegments: 1 }); geo.center();
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.25, 0.35), toneMapped: false, transparent: true });
  const stars: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(geo, mat); rider.add(m); stars.push(m); }
  santa.add(rider); rider.visible = false;
  let k = 0, t = 0;
  return {
    obj: rider,
    update(dt, on) {
      k += ((on ? 1 : 0) - k) * (1 - Math.exp(-dt * 8)); t += dt;
      rider.visible = k > 0.02; mat.opacity = k;
      stars.forEach((m, i) => {
        const a = t * 3.2 + (i * Math.PI) / 2;
        m.position.set(Math.cos(a) * 0.75, 0.1 * Math.sin(a * 2 + i), Math.sin(a) * 0.6); m.rotation.set(0.3, -a, t * 4 + i);
        m.scale.setScalar(k);
      });
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------
// performance helpers
// ---------------------------------------------------------------------------------------------------------------
const optCache: { key: string; geos: THREE.BufferGeometry[]; mats: THREE.Material[]; cast: boolean[] }[] = [];
/**
 * Merge the Santa's static head gear (headset cups, mic, band) and belt buckle into one mesh per material, sharing
 * the merged geometry and the materials between all Santas. Cuts a Santa from ~33 to ~13 draw calls (+ shadows).
 * Call once after buildPlushSanta, before attachCosmetics.
 */
export function optimizeSanta(santa: THREE.Object3D): void {
  const rig = rigOf(santa), hg = rig.headBand.parent;
  const groups: [string, THREE.Object3D, (o: THREE.Object3D) => boolean][] = [
    ['band', rig.headBand, () => true],
    ['head', hg, (o) => o !== rig.headBand && !rig.eyes.includes(o as THREE.Group)],
  ];
  // the buckle group rides on the hips bone (moved by rig.update): merge its parts in place
  const hips = rig.bones.hips;
  const bk = hips.children.find((c) => !(c as THREE.Bone).isBone && c.children.some((m) => (m as THREE.Mesh).isMesh));
  if (bk) groups.push(['buckle', bk, () => true]);
  for (const [key, parent, keep] of groups) {
    const kids = parent.children.filter(keep);
    let entry = optCache.find((e) => e.key === key);
    if (!entry) {
      const tmp = new THREE.Group();
      for (const k of kids) tmp.add(k.clone(true));
      const merged = mergeTree(tmp);
      const ms = merged.children as THREE.Mesh[];
      entry = { key, geos: ms.map((m) => m.geometry), mats: ms.map((m) => m.material as THREE.Material), cast: ms.map((m) => m.castShadow) };
      optCache.push(entry);
    }
    for (const k of kids) k.removeFromParent();
    entry.geos.forEach((g, i) => { const m = new THREE.Mesh(g, entry.mats[i]); m.castShadow = entry.cast[i]; m.receiveShadow = true; parent.add(m); });
  }
}

/**
 * Fur LOD: shells by camera distance (metres). Desktop ~12 shells up close, phone ~6; the shells are dropped
 * entirely past 16 m (sub-pixel fur). Cheap: call every frame or a few times a second.
 */
export function furLod(santa: THREE.Object3D, distance: number, mobile = false): void {
  const rig = rigOf(santa);
  const near = mobile ? 6 : 12;
  const n = distance < 4 ? near : distance < 9 ? Math.round(near * 0.66) : 4;
  rig.shells.visible = distance < (mobile ? 12 : 16);
  if (rig.shells.visible) rig.setShells(n);
}
