// The giant Krampus (about 4.1 m to the horn tips) and his imps, in the same plush-toy style as the Santas.
//
// How they are built:
//  - the furry body is modelled as a signed distance field (round cones + ellipsoids, smoothly blended) and meshed
//    with surface nets, so limbs, torso and face flow into each other instead of being a pile of separate balls;
//    colour, fur length and skin weights come from the nearest primitives;
//  - the fur is shell fur (the Santa's approach): the same skinned surface is drawn N times, pushed out along the
//    normal, and a strand pattern is cut out of every layer;
//  - hard parts (horns, hooves, claws, teeth, tongue, chains, the birch switch) are small parametric meshes merged
//    into the same skinned mesh (fur length 0), so a creature is a handful of draw calls.
// Animation is procedural, driven by the sim's state numbers.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2;
const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b);
const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const qa = new THREE.Quaternion(), AX = { x: V3(1, 0, 0), y: V3(0, 1, 0), z: V3(0, 0, 1) };
/** q = rotations applied in the listed order (first = innermost): rot(q, 'x', a, 'z', b, ...) */
function rot(q: THREE.Quaternion, ...ops: ('x' | 'y' | 'z' | number)[]) {
  q.identity();
  for (let i = 0; i < ops.length; i += 2) q.premultiply(qa.setFromAxisAngle(AX[ops[i] as 'x'], ops[i + 1] as number));
  return q;
}

// ---------------------------------------------------------------------------------------------------------------
// geometry helpers
// ---------------------------------------------------------------------------------------------------------------
function hash3(x: number, y: number, z: number) { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x: number, y: number, z: number) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  let fx = x - xi, fy = y - yi, fz = z - zi;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const h = (a: number, b: number, c: number) => hash3(xi + a, yi + b, zi + c);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  return l(l(l(h(0, 0, 0), h(1, 0, 0), fx), l(h(0, 1, 0), h(1, 1, 0), fx), fy), l(l(h(0, 0, 1), h(1, 0, 1), fx), l(h(0, 1, 1), h(1, 1, 1), fx), fy), fz) * 2 - 1;
}
const sphere = (r: number, seg = 24) => new THREE.SphereGeometry(r, seg, Math.round(seg * 0.7));
/** place a geometry: scale, then rotate (euler), then move */
function xf(geo: THREE.BufferGeometry, pos: THREE.Vector3 | number[], scale: number[] | number = 1, euler: number[] = [0, 0, 0]) {
  const s = typeof scale === 'number' ? [scale, scale, scale] : scale;
  const p = Array.isArray(pos) ? pos : pos.toArray();
  geo.applyMatrix4(new THREE.Matrix4().compose(V3(p[0], p[1], p[2]), new THREE.Quaternion().setFromEuler(new THREE.Euler(euler[0], euler[1], euler[2])), V3(s[0], s[1], s[2])));
  return geo;
}
/** point a geometry modelled along +y from a towards b */
function aim(geo: THREE.BufferGeometry, a: THREE.Vector3, b: THREE.Vector3) {
  geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), b.clone().sub(a).normalize()));
  geo.translate(a.x, a.y, a.z);
  return geo;
}
/**
 * tube along points with a radius function r(t) and an elliptical section (flat = thickness / width); closed with
 * round ends. Vertex colours from col(t) when given.
 */
function tube(pts: THREE.Vector3[], r: (t: number) => number, seg = 24, radial = 10, flat = 1, col?: (t: number, out: THREE.Color) => void) {
  const curve = new THREE.CatmullRomCurve3(pts), fr = curve.computeFrenetFrames(seg, false);
  const pos: number[] = [], cols: number[] = [], idx: number[] = [], c = V3(), p = V3(), cc = new THREE.Color(1, 1, 1);
  const ring = (t: number, i: number, k: number) => {
    curve.getPointAt(t, c);
    if (col) col(t, cc);
    for (let j = 0; j < radial; j++) {
      const a = (j / radial) * TAU;
      p.copy(c).addScaledVector(fr.normals[i], Math.cos(a) * r(t) * k).addScaledVector(fr.binormals[i], Math.sin(a) * r(t) * k * flat);
      pos.push(p.x, p.y, p.z); cols.push(cc.r, cc.g, cc.b);
    }
  };
  // rounded caps: two shrinking rings + a pole at each end
  const E = [[0, 0.02], [0.45, 0.6], [0.8, 0.9]];
  const rings: [number, number, number, number][] = []; // t, frame, radius factor, offset along the tangent (in radii)
  for (const [k, o] of E) rings.push([0, 0, Math.max(k, 0.02), -(1 - o)]);
  for (let i = 0; i <= seg; i++) rings.push([i / seg, i, 1, 0]);
  for (const [k, o] of E.slice().reverse()) rings.push([1, seg, Math.max(k, 0.02), 1 - o]);
  for (const [t, i, k, off] of rings) {
    const n0 = pos.length;
    ring(t, i, k);
    if (off) { const rr = r(t) * off * 0.8, tg = fr.tangents[i]; for (let q = n0; q < pos.length; q += 3) { pos[q] += tg.x * rr; pos[q + 1] += tg.y * rr; pos[q + 2] += tg.z * rr; } }
  }
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < radial; j++) {
    const a = i * radial + j, b = i * radial + ((j + 1) % radial), c2 = a + radial, d = b + radial;
    idx.push(a, c2, b, b, c2, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (col) g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
/** chain of interlocking chunky oval links along a curve */
function chain(pts: THREE.Vector3[], link = 0.13, thick = 0.03, closed = false) {
  const curve = new THREE.CatmullRomCurve3(pts, closed), L = curve.getLength(), n = Math.max(2, Math.round(L / (link * 0.8))), parts: THREE.BufferGeometry[] = [];
  const base = new THREE.TorusGeometry(link * 0.34, thick, 5, 10); base.scale(1, 1.5, 1);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, p = curve.getPointAt(t), tan = curve.getTangentAt(t);
    const g = base.clone();
    g.rotateY(i % 2 ? Math.PI / 2 : 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), tan));
    g.translate(p.x, p.y, p.z); parts.push(g);
  }
  return mergeGeometries(parts.map((g) => { g.deleteAttribute('uv'); return g; }));
}

// ---------------------------------------------------------------------------------------------------------------
// signed distance modelling
// ---------------------------------------------------------------------------------------------------------------
type BoneRef = string | [string, string, (p: THREE.Vector3) => number];
/** one SDF primitive: distance function, bounds, blend radius, bone(s), colour and fur length */
interface Prim { fn: (x: number, y: number, z: number) => number; lo: number[]; hi: number[]; k: number; bone: BoneRef; col: THREE.Color; fur: number }
/** round cone from a (radius ra) to b (radius rb) */
function rc(a: number[], b: number[], ra: number, rb: number, bone: BoneRef, col: number, fur: number, k = 0.12): Prim {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], ll = dx * dx + dy * dy + dz * dz || 1e-9, m = Math.max(ra, rb);
  return {
    fn: (x, y, z) => {
      const t = clamp(((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / ll, 0, 1);
      return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t, z - a[2] - dz * t) - (ra + (rb - ra) * t);
    },
    lo: [0, 1, 2].map((i) => Math.min(a[i], b[i]) - m), hi: [0, 1, 2].map((i) => Math.max(a[i], b[i]) + m), k, bone, col: new THREE.Color(col), fur,
  };
}
/** ellipsoid (centre c, radii r, optional euler rotation e) */
function el(c: number[], r: number[], bone: BoneRef, col: number, fur: number, k = 0.12, e: number[] = null): Prim {
  const m = Math.max(r[0], r[1], r[2]), M = e ? new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(e[0], e[1], e[2])).invert().elements : null;
  return {
    fn: (x, y, z) => {
      let px = x - c[0], py = y - c[1], pz = z - c[2];
      if (M) { const qx = M[0] * px + M[4] * py + M[8] * pz, qy = M[1] * px + M[5] * py + M[9] * pz, qz = M[2] * px + M[6] * py + M[10] * pz; px = qx; py = qy; pz = qz; }
      const k0 = Math.hypot(px / r[0], py / r[1], pz / r[2]), k1 = Math.hypot(px / (r[0] * r[0]), py / (r[1] * r[1]), pz / (r[2] * r[2]));
      return k1 < 1e-9 ? -Math.min(r[0], r[1], r[2]) : (k0 * (k0 - 1)) / k1;
    },
    lo: c.map((v) => v - m), hi: c.map((v) => v + m), k, bone, col: new THREE.Color(col), fur,
  };
}
/** the blended field of a primitive list at a point */
function fieldAt(prims: Prim[], x: number, y: number, z: number) {
  let v = 1e3;
  for (const p of prims) {
    if (x < p.lo[0] - 0.4 || x > p.hi[0] + 0.4 || y < p.lo[1] - 0.4 || y > p.hi[1] + 0.4 || z < p.lo[2] - 0.4 || z > p.hi[2] + 0.4) continue;
    const d = p.fn(x, y, z), h = Math.max(p.k - Math.abs(v - d), 0) / p.k;
    v = Math.min(v, d) - h * h * p.k * 0.25;
  }
  return v;
}
/** walk from `from` towards `to` until the surface (+ offset) is reached */
function onSurface(prims: Prim[], from: THREE.Vector3, to: THREE.Vector3, off = 0) {
  const p = from.clone(), dir = to.clone().sub(from), L = dir.length(); dir.normalize();
  let s = 0;
  for (let i = 0; i < 200 && s < L; i++) { const d = fieldAt(prims, p.x, p.y, p.z) - off; if (d < 0.003) break; const st = Math.min(Math.max(d * 0.7, 0.004), 0.1); p.addScaledVector(dir, st); s += st; }
  return p;
}
const _bw = new Float64Array(64);
/** soft skin weights (4 bones) of a point from the nearest primitives */
function skinAt(prims: Prim[], idx: Record<string, number>, p: THREE.Vector3, si: Uint16Array | number[], sw: Float32Array | number[], o: number, soft = 0.07) {
  let dmin = 1e9; const ds: number[] = [];
  for (const pr of prims) { const d = pr.fn(p.x, p.y, p.z); ds.push(d); if (d < dmin) dmin = d; }
  _bw.fill(0);
  prims.forEach((pr, i) => {
    const w = Math.exp(-(ds[i] - dmin) / soft); if (w < 1e-4) return;
    if (typeof pr.bone === 'string') _bw[idx[pr.bone]] += w;
    else { const t = clamp(pr.bone[2](p), 0, 1); _bw[idx[pr.bone[0]]] += w * (1 - t); _bw[idx[pr.bone[1]]] += w * t; }
  });
  let tot = 0; const best: number[] = [];
  for (let k = 0; k < 4; k++) { let bi = 0; for (let b = 1; b < 64; b++) if (_bw[b] > _bw[bi]) bi = b; best.push(bi, _bw[bi]); tot += _bw[bi]; _bw[bi] = -1; }
  for (let k = 0; k < 4; k++) { si[o + k] = best[k * 2 + 1] > 0 ? best[k * 2] : 0; sw[o + k] = Math.max(best[k * 2 + 1], 0) / tot; }
}
/**
 * mesh the blended field with surface nets (cell size `step`). The result is indexed and carries position, normal,
 * color, aFur (fur length) and skin weights. `mottle` varies the colour a little so the fur is not flat.
 */
function sdfMesh(prims: Prim[], step: number, idx: Record<string, number>, mottle = 0.18): THREE.BufferGeometry {
  const T0 = performance.now();
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const p of prims) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p.lo[i]); hi[i] = Math.max(hi[i], p.hi[i]); }
  for (let i = 0; i < 3; i++) { lo[i] -= step * 2.5; hi[i] += step * 2.5; }
  const nx = Math.ceil((hi[0] - lo[0]) / step) + 1, ny = Math.ceil((hi[1] - lo[1]) / step) + 1, nz = Math.ceil((hi[2] - lo[2]) / step) + 1;
  const vals = new Float32Array(nx * ny * nz).fill(1e3);
  for (const p of prims) {
    const m = p.k + step * 2;
    const r = [0, 1, 2].map((i) => [Math.max(0, Math.floor((p.lo[i] - m - lo[i]) / step)), Math.min([nx, ny, nz][i] - 1, Math.ceil((p.hi[i] + m - lo[i]) / step))]);
    for (let k = r[2][0]; k <= r[2][1]; k++) for (let j = r[1][0]; j <= r[1][1]; j++) for (let i = r[0][0]; i <= r[0][1]; i++) {
      const id = i + nx * (j + ny * k), d = p.fn(lo[0] + i * step, lo[1] + j * step, lo[2] + k * step), a = vals[id], h = Math.max(p.k - Math.abs(a - d), 0) / p.k;
      vals[id] = Math.min(a, d) - h * h * p.k * 0.25;
    }
  }
  const V = (i: number, j: number, k: number) => vals[i + nx * (j + ny * k)];
  // one vertex per cell that the surface crosses: the mean of its edge crossings
  const cx = nx - 1, cy = ny - 1, cell = new Int32Array(cx * cy * (nz - 1)).fill(-1), pos: number[] = [];
  const CO = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const ED = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]], c8 = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let neg = 0;
    for (let c = 0; c < 8; c++) { c8[c] = V(i + CO[c][0], j + CO[c][1], k + CO[c][2]); if (c8[c] < 0) neg++; }
    if (neg === 0 || neg === 8) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [a, b] of ED) {
      const va = c8[a], vb = c8[b]; if ((va < 0) === (vb < 0)) continue;
      const t = va / (va - vb);
      sx += CO[a][0] + (CO[b][0] - CO[a][0]) * t; sy += CO[a][1] + (CO[b][1] - CO[a][1]) * t; sz += CO[a][2] + (CO[b][2] - CO[a][2]) * t; n++;
    }
    cell[i + cx * (j + cy * k)] = pos.length / 3;
    pos.push(lo[0] + (i + sx / n) * step, lo[1] + (j + sy / n) * step, lo[2] + (k + sz / n) * step);
  }
  const CI = (i: number, j: number, k: number) => cell[i + cx * (j + cy * k)], index: number[] = [];
  const quad = (a: number, b: number, c: number, d: number) => { if (a >= 0 && b >= 0 && c >= 0 && d >= 0) index.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = V(i, j, k) < 0;
    if (s !== (V(i + 1, j, k) < 0)) quad(CI(i, j - 1, k - 1), CI(i, j, k - 1), CI(i, j, k), CI(i, j - 1, k));
    if (s !== (V(i, j + 1, k) < 0)) quad(CI(i - 1, j, k - 1), CI(i, j, k - 1), CI(i, j, k), CI(i - 1, j, k));
    if (s !== (V(i, j, k + 1) < 0)) quad(CI(i - 1, j - 1, k), CI(i, j - 1, k), CI(i, j, k), CI(i - 1, j, k));
  }
  // attributes
  const n = pos.length / 3, nrm = new Float32Array(n * 3), col = new Float32Array(n * 3), fur = new Float32Array(n), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  const p = V3(), e = step * 0.6, ds = new Float64Array(prims.length);
  for (let v = 0; v < n; v++) {
    const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
    const gx = fieldAt(prims, x + e, y, z) - fieldAt(prims, x - e, y, z), gy = fieldAt(prims, x, y + e, z) - fieldAt(prims, x, y - e, z), gz = fieldAt(prims, x, y, z + e) - fieldAt(prims, x, y, z - e), gl = Math.hypot(gx, gy, gz) || 1;
    nrm[v * 3] = gx / gl; nrm[v * 3 + 1] = gy / gl; nrm[v * 3 + 2] = gz / gl;
    let dmin = 1e9;
    for (let i = 0; i < prims.length; i++) { ds[i] = prims[i].fn(x, y, z); if (ds[i] < dmin) dmin = ds[i]; }
    let r = 0, g = 0, b = 0, f = 0, ws = 0, wf = 0;
    for (let i = 0; i < prims.length; i++) {
      const w = Math.exp(-(ds[i] - dmin) / 0.035), w2 = Math.exp(-(ds[i] - dmin) / 0.02), c = prims[i].col;
      r += c.r * w; g += c.g * w; b += c.b * w; ws += w; f += prims[i].fur * w2; wf += w2;
    }
    f /= wf; fur[v] = f;
    const m = 1 + mottle * Math.min(f * 12, 1) * vnoise(x * 4.3, y * 4.3 + 1.7, z * 4.3);
    col[v * 3] = (r / ws) * m; col[v * 3 + 1] = (g / ws) * m; col[v * 3 + 2] = (b / ws) * m;
    skinAt(prims, idx, p.set(x, y, z), si, sw, v * 4);
  }
  // wind every triangle against the gradient
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t] * 3, b = index[t + 1] * 3, c = index[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], wx = pos[c] - pos[a], wy = pos[c + 1] - pos[a + 1], wz = pos[c + 2] - pos[a + 2];
    if ((uy * wz - uz * wy) * (nrm[a] + nrm[b] + nrm[c]) + (uz * wx - ux * wz) * (nrm[a + 1] + nrm[b + 1] + nrm[c + 1]) + (ux * wy - uy * wx) * (nrm[a + 2] + nrm[b + 2] + nrm[c + 2]) < 0) { const q = index[t + 1]; index[t + 1] = index[t + 2]; index[t + 2] = q; }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aFur', new THREE.BufferAttribute(fur, 1));
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  geo.setIndex(index);
  if ((globalThis as any).__sdfLog) console.log('sdfMesh', prims.length, step, index.length / 3, Math.round(performance.now() - T0));
  return geo;
}

// ---------------------------------------------------------------------------------------------------------------
// plush + shell fur material
// ---------------------------------------------------------------------------------------------------------------
/**
 * plush material with vertex colours. As a shell material (`shells` given) it is drawn instanced: layer i is pushed
 * out along the normal by aFur * i / n (drooping a little under its own weight) and cut into strands.
 */
function plushMat(o: { shells?: { value: number }; density?: number; droop?: number } = {}) {
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.9, sheen: 1, sheenRoughness: 0.45, sheenColor: new THREE.Color(0.5, 0.42, 0.42) });
  const shell = !!o.shells, dens = (o.density || 36).toFixed(1), droop = (o.droop === undefined ? 0.5 : o.droop).toFixed(2);
  if (shell) m.defines.IS_SHELL = '';
  m.onBeforeCompile = (sh) => {
    if (shell) sh.uniforms.uShells = o.shells;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aFur; uniform float uShells; varying vec3 vBase; varying float vShell; varying float vFurLen;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef IS_SHELL
          vShell = (float(gl_InstanceID) + 1.0) / uShells;
          transformed += normal * aFur * vShell + vec3(0.0, -${droop}, 0.0) * aFur * vShell * vShell;
        #else
          vShell = 0.0;
        #endif
        vBase = position; vFurLen = aFur;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vBase; varying float vShell; varying float vFurLen;
        float kh(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        #ifdef IS_SHELL
          if (vFurLen < 0.004) discard;
          vec3 fq = vBase * ${dens} * (vFurLen < 0.06 ? 1.9 : 1.0);
          // locks: the strands of a patch lean the same way, more towards the tips
          fq += vShell * vShell * 1.3 * vec3(sin(vBase.y * 7.0 + vBase.z * 5.0), 0.0, cos(vBase.x * 6.0 - vBase.y * 4.0));
          vec3 fid = floor(fq), ff = fract(fq) - 0.5;
          float h1 = kh(fid), h2 = kh(fid + 7.31);
          float fs = vShell / mix(0.5, 1.0, h1);
          float fd = length(ff + (vec3(h2, h1, fract(h1 * 7.7 + h2)) - 0.5) * 0.35);
          if (fs > 1.0 || fd > 0.62 * (1.0 - 0.85 * fs)) discard;
          diffuseColor.rgb *= mix(0.5, 1.4, vShell) * (0.8 + 0.4 * h2);
        #else
          diffuseColor.rgb *= mix(1.0, 0.5, step(0.004, vFurLen));
        #endif`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        #ifdef IS_SHELL
          // soft rim on the fur tips so the silhouette keeps its form against a dark sky
          float rim = 1.0 - abs(dot(normalize(vViewPosition), normal));
          totalEmissiveRadiance += diffuseColor.rgb * rim * rim * vShell * 0.5;
        #endif`);
  };
  m.customProgramCacheKey = () => `plush-fur2-${shell ? 1 : 0}-${dens}-${droop}`;
  return m;
}

// ---------------------------------------------------------------------------------------------------------------
// skinned creature builder: parts are added in the bind pose (world coords); build() merges them into one
// SkinnedMesh per material (+ the fur shells of the plush one)
// ---------------------------------------------------------------------------------------------------------------
type BoneSpec = [string, string | null, number[]];
type ColorSpec = THREE.Color | number | 'keep' | ((p: THREE.Vector3) => THREE.Color);
class Creature {
  bones: Record<string, THREE.Bone> = {};
  rest: Record<string, THREE.Vector3> = {};
  list: THREE.Bone[] = [];
  idx: Record<string, number> = {};
  groups = new Map<THREE.Material, THREE.BufferGeometry[]>();
  root = new THREE.Group();
  constructor(specs: BoneSpec[]) {
    for (const [n, par, p] of specs) {
      const b = new THREE.Bone(); b.name = n;
      const w = V3(p[0], p[1], p[2]); this.rest[n] = w;
      if (par) { b.position.copy(w).sub(this.rest[par]); this.bones[par].add(b); } else { b.position.copy(w); this.root.add(b); }
      this.bones[n] = b; this.idx[n] = this.list.length; this.list.push(b);
    }
  }
  /**
   * add a part. bone = a bone name, [boneA, boneB, weightB(p)], a primitive list (soft weights from the nearest
   * primitives, so the part follows that body), or null when the geometry is already skinned (sdfMesh).
   * colour = plain, per-vertex function, or 'keep' (the geometry's own colours).
   */
  add(geo: THREE.BufferGeometry, mat: THREE.Material, bone: BoneRef | Prim[] | null = null, color: ColorSpec = 'keep') {
    const g = geo;
    const n = g.attributes.position.count, p = V3();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color', 'aFur', 'skinIndex', 'skinWeight'].includes(k)) g.deleteAttribute(k);
    if (!g.index) g.setIndex(Array.from({ length: n }, (_, i) => i));
    if (!g.attributes.normal) g.computeVertexNormals();
    if (color !== 'keep' || !g.attributes.color) {
      const col = new Float32Array(n * 3), fixed = typeof color === 'function' ? null : new THREE.Color(color === 'keep' ? 0xffffff : (color as number));
      for (let i = 0; i < n; i++) { const c = fixed || (color as (p: THREE.Vector3) => THREE.Color)(p.fromBufferAttribute(g.attributes.position, i)); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    }
    if (!g.attributes.aFur) g.setAttribute('aFur', new THREE.BufferAttribute(new Float32Array(n), 1));
    if (bone !== null) {
      const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
      const auto = Array.isArray(bone) && typeof bone[0] === 'object';
      for (let i = 0; i < n; i++) {
        p.fromBufferAttribute(g.attributes.position, i);
        if (auto) skinAt(bone as Prim[], this.idx, p, si, sw, i * 4, 0.1);
        else if (typeof bone === 'string') { si[i * 4] = this.idx[bone]; sw[i * 4] = 1; }
        else { const b = bone as [string, string, (p: THREE.Vector3) => number], w = clamp(b[2](p), 0, 1); si[i * 4] = this.idx[b[0]]; si[i * 4 + 1] = this.idx[b[1]]; sw[i * 4] = 1 - w; sw[i * 4 + 1] = w; }
      }
      g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
      g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    }
    if (!this.groups.has(mat)) this.groups.set(mat, []);
    this.groups.get(mat).push(g);
  }
  /** merged geometry per material (in insertion order) */
  merge(radius: number, center: THREE.Vector3) {
    const geos: THREE.BufferGeometry[] = [], mats: THREE.Material[] = [];
    for (const [mat, list] of this.groups) {
      const geo = mergeGeometries(list);
      geo.boundingSphere = new THREE.Sphere(center.clone(), radius);
      geos.push(geo); mats.push(mat);
    }
    return { geos, mats };
  }
  /** skinned meshes over this creature's own skeleton from (shared) merged geometries */
  buildFrom(geos: THREE.BufferGeometry[], mats: THREE.Material[]) {
    this.root.updateMatrixWorld(true);
    const skel = new THREE.Skeleton(this.list), meshes: THREE.SkinnedMesh[] = [];
    for (let i = 0; i < geos.length; i++) {
      const m = new THREE.SkinnedMesh(geos[i], mats[i]);
      m.bind(skel, new THREE.Matrix4());
      const isShell = (geos[i] as THREE.InstancedBufferGeometry).isInstancedBufferGeometry;
      m.castShadow = !isShell; m.receiveShadow = true;
      this.root.add(m); meshes.push(m);
    }
    return meshes;
  }
}
/** the fur shells of a merged plush geometry: the furry triangles only, drawn `count` times */
function shellGeo(geo: THREE.BufferGeometry, count: number) {
  const s = new THREE.InstancedBufferGeometry(), fur = geo.attributes.aFur, src = geo.index.array, idx: number[] = [];
  for (const k of Object.keys(geo.attributes)) s.setAttribute(k, geo.attributes[k]);
  for (let t = 0; t < src.length; t += 3) if (fur.getX(src[t]) > 0.004 || fur.getX(src[t + 1]) > 0.004 || fur.getX(src[t + 2]) > 0.004) idx.push(src[t], src[t + 1], src[t + 2]);
  s.setIndex(idx); s.instanceCount = count; s.boundingSphere = geo.boundingSphere.clone();
  return s;
}

const C = (hex: number, k = 1) => new THREE.Color(hex).multiplyScalar(k);

// wicker basket texture: woven strands over upright stakes, with an open lattice band; the emissive copy lights the
// gaps (the fire inside shines through the weave)
let basketTex: { map: THREE.CanvasTexture; glow: THREE.CanvasTexture } | null = null;
function makeBasketTextures() {
  if (basketTex) return basketTex;
  const W = 512, mk = () => { const c = document.createElement('canvas'); c.width = c.height = W; return c; };
  const a = mk(), b = mk(), x = a.getContext('2d'), y = b.getContext('2d');
  x.fillStyle = '#1c0f06'; x.fillRect(0, 0, W, W);
  // inner fire: brightest in the middle band
  const g = y.createLinearGradient(0, 0, 0, W);
  g.addColorStop(0, '#b45a10'); g.addColorStop(0.35, '#ffb030'); g.addColorStop(0.55, '#ffd060'); g.addColorStop(1, '#a04008');
  y.fillStyle = g; y.fillRect(0, 0, W, W);
  const RH = 32, CW = 64, B0 = 6, B1 = 9; // rows B0..B1 are the open lattice band
  const strand = (px: number, py: number, w: number, h: number, shade: number) => {
    for (const ctx of [x, y]) {
      ctx.beginPath(); (ctx as any).roundRect(px, py, w, h, h * 0.45);
      if (ctx === x) {
        const gr = x.createLinearGradient(0, py, 0, py + h), l = 150 + shade * 40;
        gr.addColorStop(0, `rgb(${l + 40},${l * 0.72 + 20},${l * 0.4})`); gr.addColorStop(0.5, `rgb(${l},${l * 0.66},${l * 0.34})`); gr.addColorStop(1, `rgb(${l * 0.45},${l * 0.27},${l * 0.12})`);
        ctx.fillStyle = gr;
      } else ctx.fillStyle = '#000';
      ctx.fill();
    }
  };
  for (let r = 0; r < W / RH; r++) {
    if (r >= B0 && r < B1) continue;
    for (let c = -1; c <= W / CW; c++) strand(c * CW + (r % 2) * (CW / 2) + 3, r * RH + 3, CW - 6, RH - 6, hash3(r, c, 1) - 0.5);
  }
  // lattice band: crossing canes with glowing diamonds between them, solid rails above and below
  for (const ctx of [x, y]) {
    ctx.lineCap = 'round';
    for (let c = -2; c <= W / CW + 1; c++) for (const s of [-1, 1]) {
      ctx.strokeStyle = ctx === x ? '#b98a4a' : '#000'; ctx.lineWidth = 15;
      ctx.beginPath(); ctx.moveTo(c * CW, B0 * RH); ctx.lineTo(c * CW + s * (B1 - B0) * RH * 0.67, B1 * RH); ctx.stroke();
    }
  }
  strand(-10, B0 * RH - 9, W + 20, 18, 0.3); strand(-10, B1 * RH - 9, W + 20, 18, 0.3);
  const map = new THREE.CanvasTexture(a), glow = new THREE.CanvasTexture(b);
  for (const t of [map, glow]) { t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; }
  basketTex = { map, glow };
  return basketTex;
}
let glowTex: THREE.CanvasTexture | null = null;
function glowSprite(color: THREE.Color, size: number) {
  if (!glowTex) {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128); glowTex = new THREE.CanvasTexture(c);
  }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false, fog: false }));
  s.scale.setScalar(size);
  return s;
}
/** ridged horn along points: cream at the base, darker towards the tip and in the grooves */
function hornGeo(pts: THREE.Vector3[], r0: number, r1: number, rings: number, seg = 44, radial = 12) {
  const a = new THREE.Color(0xeadcb8), b = new THREE.Color(0x6a5440);
  const ridge = (t: number) => 0.5 + 0.5 * Math.cos(t * rings * TAU);
  return tube(pts, (t) => mix(r0, r1, Math.pow(t, 0.85)) * (1 + 0.1 * ridge(t) * (1 - t * 0.6)), seg, radial, 1,
    (t, c) => c.copy(a).lerp(b, smooth(0.35, 1, t)).multiplyScalar(0.72 + 0.28 * ridge(t)));
}
/** a short, chunky, slightly hooked claw from `base` along `dir` */
function clawGeo(base: THREE.Vector3, dir: THREE.Vector3, hook: THREE.Vector3, len: number, r: number) {
  const a = new THREE.Color(0xe8dcc0), b = new THREE.Color(0x4a3a30);
  const p1 = base.clone().addScaledVector(dir, len * 0.5).addScaledVector(hook, len * 0.08), p2 = base.clone().addScaledVector(dir, len).addScaledVector(hook, len * 0.38);
  return tube([base.clone().addScaledVector(dir, -len * 0.25), base, p1, p2], (t) => r * (1 - 0.82 * t * t), 8, 8, 1, (t, c) => c.copy(a).lerp(b, smooth(0.5, 1, t)));
}

// ---------------------------------------------------------------------------------------------------------------
// the giant Krampus
// ---------------------------------------------------------------------------------------------------------------
export type KrampusState = { moving: number; throwing: number; hurt: number; down: number };
const K_SHELLS = 10;
/**
 * Krampus, ~4.1 m to the horn tips, facing +z, feet at y = 0. update(dt, t, state):
 *  - moving 0..1: walk blend (the stride is matched to ~1.7 m/s)
 *  - throwing 0..1: progress of one throw (0.7 s in the sim): wind-up to 0.12, the arm whips over the top and the coal
 *    leaves the hand at ~0.2 (hand ~3.9 m up), follow-through, recover by 1
 *  - hurt: > 0 while hit (a rising edge triggers a flinch; the basket flashes)
 *  - down 0..1: defeat (stagger, drop to the knees, slump forward onto the knuckles; the basket glow dies)
 * `sack` is the glowing weak point (the basket on his back; world position via sack.getWorldPosition), `hand` the
 * throwing hand.
 */
export function makeGiantKrampus(): { group: THREE.Group; update(dt: number, t: number, state: KrampusState): void; sack: THREE.Object3D; hand: THREE.Object3D } {
  const cr = new Creature([
    ['hips', null, [0, 1.6, 0]], ['spine', 'hips', [0, 1.95, 0.02]], ['chest', 'spine', [0, 2.4, 0.04]],
    ['neck', 'chest', [0, 2.8, 0.25]], ['head', 'neck', [0, 2.95, 0.42]], ['jaw', 'head', [0, 2.84, 0.72]],
    ['tongue1', 'jaw', [0.1, 2.58, 1.4]], ['tongue2', 'tongue1', [0.13, 2.28, 1.5]],
    ['earL', 'head', [0.46, 3.08, 0.5]], ['earR', 'head', [-0.46, 3.08, 0.5]],
    ['upperArmL', 'chest', [0.95, 2.72, 0.02]], ['foreArmL', 'upperArmL', [1.3, 2.0, 0.05]], ['handL', 'foreArmL', [1.36, 1.38, 0.25]],
    ['upperArmR', 'chest', [-0.95, 2.72, 0.02]], ['foreArmR', 'upperArmR', [-1.3, 2.0, 0.05]], ['handR', 'foreArmR', [-1.36, 1.38, 0.25]],
    ['thighL', 'hips', [0.45, 1.5, 0]], ['shinL', 'thighL', [0.55, 0.95, 0.35]], ['footL', 'shinL', [0.55, 0.5, -0.18]],
    ['thighR', 'hips', [-0.45, 1.5, 0]], ['shinR', 'thighR', [-0.55, 0.95, 0.35]], ['footR', 'shinR', [-0.55, 0.5, -0.18]],
    ['sack', 'chest', [0, 2.4, -1.12]],
  ]);
  const R = cr.rest, I = cr.idx, arr = (v: THREE.Vector3, dx = 0, dy = 0, dz = 0) => [v.x + dx, v.y + dy, v.z + dz];
  const shells = { value: K_SHELLS };
  const plush = plushMat(), furMat = plushMat({ shells, density: 52, droop: 0.55 });
  const metal = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.8, roughness: 0.4, emissive: 0x0c0c12 });
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.3, 0.2), toneMapped: false });
  const FUR = 0x2f2227, FUR_D = 0x241a20, FUR_L = 0x4a3436, MANE = 0x3a292c, FACE = 0x7a645c, MUZZLE = 0xbca896, SKIN = 0x40333a, NOSE = 0x1a1218, MOUTH = 0x5c1626, HOOF = 0x18141a, STEEL = 0x8c8e9c, BRASS = 0xe0a030;

  // ----- body: hunched, heavy shoulders, long arms, goat legs -----
  const torsoBlend = (p: THREE.Vector3) => smooth(1.9, 2.4, p.y), hipBlend = (p: THREE.Vector3) => smooth(1.55, 1.95, p.y);
  const body: Prim[] = [
    el([0, 1.62, 0], [0.6, 0.46, 0.5], 'hips', FUR, 0.13, 0.18),
    el([0, 2.05, 0.1], [0.72, 0.56, 0.6], ['hips', 'spine', hipBlend], FUR, 0.12, 0.2),
    el([0, 2.52, 0.08], [0.9, 0.56, 0.62], ['spine', 'chest', torsoBlend], FUR, 0.13, 0.2),
    el([0, 2.3, 0.5], [0.5, 0.5, 0.22], ['spine', 'chest', torsoBlend], FUR_L, 0.1, 0.2), // lighter chest / belly fur
    el([0, 2.8, -0.16], [0.96, 0.42, 0.56], 'chest', FUR_D, 0.17, 0.2), // shoulder hump
    rc([0, 2.72, 0.1], [0, 2.98, 0.42], 0.52, 0.44, 'neck', MANE, 0.2, 0.2), // neck with a thick mane
    el([0, 2.75, 0.5], [0.5, 0.3, 0.3], 'neck', MANE, 0.22, 0.2), // ruff under the chin
  ];
  for (const s of [-1, 1]) {
    const sd = s > 0 ? 'L' : 'R', sh = R['upperArm' + sd], eb = R['foreArm' + sd], wr = R['hand' + sd], hip = R['thigh' + sd], knee = R['shin' + sd], hock = R['foot' + sd];
    body.push(
      el(arr(sh, -0.04 * s, 0.02), [0.4, 0.36, 0.38], 'upperArm' + sd, FUR_D, 0.16, 0.16),
      rc(arr(sh), arr(eb), 0.3, 0.24, 'upperArm' + sd, FUR, 0.12, 0.14),
      rc(arr(eb), arr(wr, 0, 0.12), 0.25, 0.2, 'foreArm' + sd, FUR, 0.13, 0.1),
      el(arr(eb, 0.04 * s, -0.25, -0.1), [0.24, 0.3, 0.24], 'foreArm' + sd, FUR_D, 0.2, 0.1), // shaggy forearm
      rc(arr(hip), arr(knee), 0.4, 0.28, 'thigh' + sd, FUR, 0.13, 0.14),
      el(arr(hip, 0.06 * s, -0.1, -0.12), [0.4, 0.42, 0.42], 'thigh' + sd, FUR_D, 0.16, 0.16), // haunch
      rc(arr(knee), arr(hock), 0.26, 0.15, 'shin' + sd, FUR, 0.12, 0.1),
      rc(arr(hock), [0.55 * s, 0.24, 0.02], 0.14, 0.12, 'foot' + sd, FUR_D, 0.08, 0.08),
      el([0.55 * s, 0.25, 0.0], [0.17, 0.12, 0.18], 'foot' + sd, FUR_D, 0.17, 0.06), // fetlock tuft over the hoof
    );
  }
  cr.add(sdfMesh(body, 0.08, I), plush);

  // ----- head: goat skull, long muzzle, heavy angry brows, cheek ruffs, long ears -----
  const head: Prim[] = [
    el([0, 3.02, 0.62], [0.5, 0.45, 0.48], 'head', FUR, 0.09, 0.14),
    el([0, 3.36, 0.5], [0.3, 0.16, 0.28], 'head', MANE, 0.16, 0.1), // forelock between the horns
    rc([0, 2.98, 0.9], [0, 2.8, 1.42], 0.3, 0.18, 'head', FACE, 0.03, 0.14), // long muzzle
    el([0, 2.75, 1.5], [0.18, 0.15, 0.16], 'head', MUZZLE, 0.015, 0.1),
    el([0, 3.06, 1.08], [0.085, 0.2, 0.1], 'head', MUZZLE, 0.03, 0.08), // pale blaze up the nose
    el([0, 2.81, 1.64], [0.1, 0.07, 0.06], 'head', NOSE, 0, 0.03), // nose pad
    el([0, 2.66, 1.2], [0.15, 0.05, 0.3], 'head', MOUTH, 0, 0.04), // roof of the mouth
  ];
  for (const s of [-1, 1]) {
    const sd = s > 0 ? 'L' : 'R';
    head.push(
      el([0.44 * s, 2.86, 0.66], [0.26, 0.28, 0.26], 'head', MANE, 0.2, 0.14), // cheek ruff
      rc([0.09 * s, 3.25, 1.08], [0.44 * s, 3.38, 0.84], 0.06, 0.075, 'head', FUR_D, 0.06, 0.05), // brow, slanting down to the nose
      el([0.26 * s, 3.1, 0.97], [0.18, 0.16, 0.1], 'head', NOSE, 0, 0.05), // dark eye socket
      el([0.78 * s, 3.02, 0.44], [0.34, 0.075, 0.15], 'ear' + sd, FUR_D, 0.035, 0.07, [0, 0.25 * s, -0.4 * s]),
      el([0.8 * s, 3.03, 0.5], [0.24, 0.035, 0.09], 'ear' + sd, 0x9a5a62, 0, 0.03, [0, 0.25 * s, -0.4 * s]), // pink inside
    );
  }
  cr.add(sdfMesh(head, 0.046, I), plush);
  // lower jaw with a long shaggy goatee
  const jaw: Prim[] = [
    rc([0, 2.68, 0.84], [0, 2.52, 1.4], 0.17, 0.11, 'jaw', FACE, 0.02, 0.08),
    el([0, 2.59, 1.12], [0.11, 0.04, 0.24], 'jaw', MOUTH, 0, 0.03),
    rc([0, 2.5, 1.2], [0, 2.02, 1.12], 0.13, 0.035, 'jaw', MANE, 0.12, 0.08),
  ];
  cr.add(sdfMesh(jaw, 0.042, I), plush);
  for (const s of [-1, 1]) {
    // glowing eyes with a goat's bar pupil, a glint; under-bite fangs; ridged horns sweeping out, back and round
    cr.add(xf(sphere(1, 20), [0.26 * s, 3.1, 1.0], [0.14, 0.135, 0.1], [0, 0.25 * s, 0]), glow, 'head');
    cr.add(xf(sphere(1, 12), [0.275 * s, 3.1, 1.08], [0.075, 0.032, 0.03], [0, 0.25 * s, 0]), plush, 'head', 0x0a0608);
    cr.add(aim(new THREE.ConeGeometry(0.045, 0.15, 10), V3(0.1 * s, 2.64, 1.42), V3(0.105 * s, 2.79, 1.45)), plush, 'jaw', 0xf0e6cc);
    const hp = [[0.22, 3.34, 0.6], [0.37, 3.72, 0.52], [0.55, 4.0, 0.32], [0.74, 4.06, 0.02], [0.9, 3.9, -0.24], [1.0, 3.64, -0.3], [1.03, 3.42, -0.14], [0.98, 3.3, 0.06]].map(([x, y, z]) => V3(x * s, y, z));
    cr.add(hornGeo(hp, 0.16, 0.03, 13), plush, 'head');
  }
  // long curling tongue lolling out of the side of the mouth
  {
    const tp = [[0.04, 2.62, 1.05], [0.08, 2.64, 1.3], [0.12, 2.58, 1.46], [0.14, 2.42, 1.53], [0.13, 2.22, 1.5], [0.1, 2.06, 1.44], [0.08, 1.96, 1.47], [0.08, 1.95, 1.56], [0.08, 2.02, 1.6], [0.08, 2.08, 1.55], [0.08, 2.06, 1.5]].map(([x, y, z]) => V3(x, y, z));
    const a = new THREE.Color(0xc8283c), b = new THREE.Color(0xf06078);
    const g = tube(tp, (t) => mix(0.095, 0.05, t), 40, 10, 0.42, (t, c) => c.copy(a).lerp(b, smooth(0.5, 1, t)));
    const w1 = (p: THREE.Vector3) => smooth(2.62, 2.42, p.y) * (p.z > 1.3 ? 1 : 0), w2 = (p: THREE.Vector3) => smooth(2.34, 2.12, p.y);
    const si = new Uint16Array(g.attributes.position.count * 4), sw = new Float32Array(si.length), p = V3();
    for (let i = 0; i < si.length / 4; i++) {
      p.fromBufferAttribute(g.attributes.position, i);
      const a1 = w1(p), a2 = w2(p);
      si.set([I.jaw, I.tongue1, I.tongue2, 0], i * 4); sw.set([1 - a1, a1 * (1 - a2), a1 * a2, 0], i * 4);
    }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    cr.add(g, plush, null, 'keep');
  }

  // ----- hands: thick-fingered paws with short hooked claws; the left one is a fist round the birch switch -----
  const handPrims: Prim[] = [];
  for (const s of [-1, 1]) {
    const sd = s > 0 ? 'L' : 'R', bone = 'hand' + sd, wr = R[bone], curl = s > 0 ? 1.5 : 0.6;
    const palm = wr.clone().add(V3(0, -0.2, 0.03)), prims: Prim[] = [
      rc(arr(wr, 0, 0.12), arr(wr, 0, -0.05), 0.19, 0.17, bone, FUR, 0.1, 0.06),
      el(arr(palm), [0.12, 0.21, 0.2], bone, SKIN, 0, 0.06),
    ];
    const finger = (k: THREE.Vector3, c1: number, c2: number, l1: number, l2: number, r: number, spread: number) => {
      const d1 = V3(-s * Math.sin(c1), -Math.cos(c1), spread).normalize(), d2 = V3(-s * Math.sin(c2), -Math.cos(c2), spread * 0.5).normalize();
      const m = k.clone().addScaledVector(d1, l1), e = m.clone().addScaledVector(d2, l2);
      prims.push(rc(arr(k), arr(m), r, r * 0.9, bone, SKIN, 0, 0.035), rc(arr(m), arr(e), r * 0.9, r * 0.75, bone, SKIN, 0, 0.03));
      cr.add(clawGeo(e.clone().addScaledVector(d2, r * 0.3), d2, V3(-s * Math.cos(c2), Math.sin(c2), 0), 0.13, r * 0.72), plush, bone);
    };
    for (let f = 0; f < 4; f++) finger(palm.clone().add(V3(-0.01 * s, -0.17, 0.155 - f * 0.103)), curl * 0.55, curl * 1.3, 0.15, 0.13, f === 3 ? 0.058 : 0.066, 0.1 * (1.5 - f) * (s > 0 ? 0.3 : 1));
    finger(palm.clone().add(V3(-0.07 * s, 0.0, 0.17)), s > 0 ? 1.0 : 0.7, s > 0 ? 1.5 : 1.0, 0.13, 0.11, 0.07, s > 0 ? 0.1 : 0.9); // thumb
    cr.add(sdfMesh(prims, 0.036, I), plush);
    handPrims.push(...prims);
    // iron shackle with a few broken links
    const cuff = xf(new THREE.TorusGeometry(0.235, 0.055, 8, 22), wr.clone().add(V3(0, 0.1, 0)), 1, [Math.PI / 2, 0, 0]);
    cr.add(cuff, metal, 'foreArm' + sd, STEEL);
    cr.add(chain([wr.clone().add(V3(0.24 * s, 0.08, 0)), wr.clone().add(V3(0.29 * s, -0.12, 0.02)), wr.clone().add(V3(0.27 * s, -0.36, 0))], 0.13, 0.026), metal, 'foreArm' + sd, STEEL);
  }
  // birch switch (Rute): a bundle of twigs tied with red ribbon, gripped in the left fist, pointing forward and up
  {
    const hc = R.handL.clone().add(V3(-0.13, -0.48, 0.02)), dir = V3(0.12, 0.2, 1).normalize(), parts: THREE.BufferGeometry[] = [];
    const ux = V3(1, 0, 0), uy = V3().crossVectors(dir, ux).normalize(), a = new THREE.Color(), tw = [0x5a4a3c, 0x473a30, 0x6e5c4a, 0x3c3028];
    for (let i = 0; i < 19; i++) {
      const ang = i * 2.4, rr = 0.012 + 0.05 * Math.sqrt((i + 0.5) / 19), sp = 0.04 + 0.17 * ((i * 7) % 19) / 19, L = 1.2 + 0.4 * hash3(i, 2, 5);
      const off = ux.clone().multiplyScalar(Math.cos(ang)).addScaledVector(uy, Math.sin(ang));
      const p0 = hc.clone().addScaledVector(dir, -0.32).addScaledVector(off, rr), p1 = hc.clone().addScaledVector(dir, 0.22).addScaledVector(off, rr * 1.2);
      const p2 = hc.clone().addScaledVector(dir, 0.22 + L * 0.5).addScaledVector(off, rr + sp * L * 0.4).add(V3(0, 0.05 * L, 0));
      const p3 = hc.clone().addScaledVector(dir, 0.22 + L).addScaledVector(off, rr + sp * L).add(V3(0, 0.22 * L * hash3(i, 9, 1), 0));
      const c0 = new THREE.Color(tw[i % 4]);
      parts.push(tube([p0, p1, p2, p3], (t) => mix(0.024, 0.008, t), 10, 6, 1, (_t, c) => c.copy(c0)));
    }
    for (const o of [-0.16, 0.1]) {
      const band = new THREE.TorusGeometry(0.075, 0.03, 8, 16); band.scale(1, 1, 1.6);
      band.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V3(0, 0, 1), dir)); band.translate(hc.x + dir.x * o, hc.y + dir.y * o, hc.z + dir.z * o);
      band.deleteAttribute('uv'); a.set(0xc02030);
      band.setAttribute('color', new THREE.BufferAttribute(new Float32Array(band.attributes.position.count * 3).map((_, k) => a.toArray()[k % 3]), 3));
      parts.push(band);
    }
    cr.add(mergeGeometries(parts.map((g) => { g.deleteAttribute('uv'); return g; })), plush, 'handL', 'keep');
  }

  // ----- cloven hooves -----
  for (const s of [-1, 1]) {
    const bone = 'foot' + (s > 0 ? 'L' : 'R'), toes: Prim[] = [];
    for (const k of [-1, 1]) toes.push(el([0.55 * s + 0.085 * k, 0.1, 0.12], [0.1, 0.13, 0.2], bone, HOOF, 0, 0.02, [0.12, 0.12 * k, 0]));
    toes.push(el([0.55 * s, 0.14, -0.02], [0.15, 0.12, 0.14], bone, HOOF, 0, 0.04));
    cr.add(sdfMesh(toes, 0.032, I, 0), plush);
  }

  // ----- chains: a sash across the chest, a belt with a brass bell -----
  const allBody = body, torso = body.slice(0, 5);
  {
    const sash: THREE.Vector3[] = [], belt: THREE.Vector3[] = [];
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * TAU, o = V3(0, 2.36 + 0.52 * Math.sin(a), 0.05);
      sash.push(onSurface(torso, o.clone().add(V3(Math.sin(a) * 2, 0, Math.cos(a) * 2)), o, 0.1));
      const ob = V3(0, 1.74 - 0.07 * Math.cos(a), 0.05);
      belt.push(onSurface(torso, ob.clone().add(V3(Math.sin(a) * 2, 0, Math.cos(a) * 2)), ob, 0.1));
    }
    cr.add(chain(sash, 0.17, 0.034, true), metal, torso, STEEL);
    cr.add(chain(belt, 0.17, 0.034, true), metal, torso, STEEL);
    // bell hanging from the belt at the left hip
    const at = belt[3].clone(), bell = new THREE.LatheGeometry([[0.001, 0.2], [0.05, 0.2], [0.09, 0.14], [0.13, 0.02], [0.17, -0.1], [0.2, -0.14], [0.18, -0.16], [0.001, -0.12]].map(([r, y]) => new THREE.Vector2(r, y)), 18);
    bell.translate(at.x + 0.04, at.y - 0.42, at.z + 0.1); bell.deleteAttribute('uv');
    cr.add(bell, metal, 'hips', BRASS);
    cr.add(chain([at.clone().add(V3(0.02, -0.03, 0.03)), at.clone().add(V3(0.04, -0.22, 0.1))], 0.12, 0.024), metal, 'hips', STEEL);
    cr.add(xf(sphere(0.05, 10), [at.x + 0.04, at.y - 0.58, at.z + 0.1]), metal, 'hips', STEEL);
  }

  // ----- the wicker basket on his back: the glowing weak point -----
  {
    const bt = makeBasketTextures(), sb = cr.bones.sack;
    const wicker = new THREE.MeshStandardMaterial({ map: bt.map, bumpMap: bt.map, bumpScale: 2.5, roughness: 0.8, emissive: new THREE.Color(1, 0.6, 0.2), emissiveMap: bt.glow, emissiveIntensity: 1.6, side: THREE.DoubleSide });
    const prof = [[0.001, -0.66], [0.4, -0.66], [0.47, -0.6], [0.52, -0.3], [0.58, 0.1], [0.64, 0.5], [0.66, 0.62]];
    const bodyG = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 40);
    const uv = bodyG.attributes.uv; for (let i = 0; i < uv.count; i++) { uv.setX(i, uv.getX(i) * 3); uv.setY(i, clamp((bodyG.attributes.position.getY(i) + 0.66) / 1.28, 0, 1)); }
    const sackMesh = new THREE.Mesh(bodyG, wicker); sackMesh.scale.set(1, 1, 0.86); sackMesh.rotation.x = -0.1; sackMesh.castShadow = true; sb.add(sackMesh);
    // rim roll, leather straps, gifts poking out: one vertex-coloured mesh
    const props: THREE.BufferGeometry[] = [], paint = (g: THREE.BufferGeometry, hex: number) => {
      if (g.index === null) g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i));
      const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3);
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
      g.setAttribute('color', new THREE.BufferAttribute(a, 3)); props.push(g);
    };
    paint(xf(new THREE.TorusGeometry(0.66, 0.07, 10, 40), [0, 0.63, -0.06], [1, 1, 1], [Math.PI / 2 - 0.1, 0, 0]).scale(1, 1, 0.86), 0xa87a42);
    paint(xf(new THREE.TorusGeometry(0.44, 0.05, 8, 32), [0, -0.63, 0.06], [1, 1, 1], [Math.PI / 2 - 0.1, 0, 0]).scale(1, 1, 0.86), 0x8a6032);
    const gifts: [number[], number[], number, number[]][] = [[[-0.24, 0.72, 0.0], [0.34, 0.34, 0.34], 0xc8283c, [0.2, 0.4, 0.15]], [[0.2, 0.78, 0.1], [0.3, 0.42, 0.3], 0x2f6fe0, [-0.15, 0.2, -0.2]], [[0.05, 0.7, -0.26], [0.36, 0.26, 0.3], 0x2f9a4a, [0.25, -0.3, 0.1]]];
    for (const [p, sz, c, e] of gifts) {
      paint(xf(new THREE.BoxGeometry(sz[0], sz[1], sz[2]), p, 1, e), c);
      paint(xf(new THREE.BoxGeometry(sz[0] * 1.03, sz[1] * 1.03, sz[2] * 0.22), p, 1, e), 0xf2c640);
      paint(xf(new THREE.BoxGeometry(sz[0] * 0.22, sz[1] * 1.03, sz[2] * 1.03), p, 1, e), 0xf2c640);
    }
    for (const s of [-1, 1]) {
      // straps: from the rim over the shoulder, down the chest and back under the arm (in the sack bone's frame)
      const pts = [[0.4, 3.0, -0.62], [0.5, 3.24, -0.2], [0.56, 3.14, 0.3], [0.62, 2.74, 0.62], [0.7, 2.3, 0.5], [0.78, 2.02, 0.05], [0.5, 1.95, -0.62]].map(([x, y, z], i) => {
        const p = V3(x * s, y, z);
        return (i > 0 && i < 6 ? onSurface(torso, p.clone().add(V3(x * s, y - 2.4, z).normalize().multiplyScalar(0.8)), V3(0, 2.45, 0), 0.1) : p).sub(R.sack);
      });
      paint(tube(pts, () => 0.075, 28, 8, 0.4), 0x5a3a22);
    }
    const propMesh = new THREE.Mesh(mergeGeometries(props), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 })); propMesh.castShadow = true; sb.add(propMesh);
    const fire = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.3, 0.4), toneMapped: false });
    const mouth = new THREE.Mesh(xf(new THREE.CircleGeometry(0.6, 28), [0, 0.56, -0.05], [1, 0.86, 1], [-Math.PI / 2 - 0.1, 0, 0]), fire); sb.add(mouth);
    const halo = glowSprite(new THREE.Color(1.0, 0.55, 0.15), 3.0); halo.position.set(0, 0.05, -0.5); sb.add(halo);
    sb.userData = { mats: [wicker, fire], halo };
  }
  // coal lump in the throwing hand (shown during the wind-up)
  const coalG = new THREE.IcosahedronGeometry(0.2, 1); { const p = coalG.attributes.position; for (let i = 0; i < p.count; i++) { const k = 1 + 0.18 * vnoise(p.getX(i) * 9, p.getY(i) * 9, p.getZ(i) * 9); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); } }
  const coal = new THREE.Mesh(coalG, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 0.45, 0.08), toneMapped: false }));
  coal.position.set(0.12, -0.42, 0.06); cr.bones.handR.add(coal); coal.visible = false;

  {
    const { geos, mats } = cr.merge(3.4, V3(0, 2.1, 0)), pi = mats.indexOf(plush);
    geos.push(shellGeo(geos[pi], K_SHELLS)); mats.push(furMat);
    cr.buildFrom(geos, mats);
  }
  const group = new THREE.Group(); group.add(cr.root); group.name = 'krampus';
  const bodyRoot = cr.root, B = cr.bones;

  // ----- animation -----
  const S = { phase: 0, mv: 0, lastHurt: 0, hurtT: 9, down: 0 };
  const restP: Record<string, THREE.Vector3> = {};
  for (const n in B) restP[n] = B[n].position.clone();
  function update(dt: number, t: number, s: KrampusState) {
    dt = clamp(dt, 0, 1 / 20);
    S.mv += ((s.moving > 0 ? clamp(s.moving, 0, 1) : 0) - S.mv) * (1 - Math.exp(-dt * 4));
    if (s.hurt > 0 && S.lastHurt <= 0) S.hurtT = 0;
    S.lastHurt = s.hurt; S.hurtT += dt;
    const hk = S.hurtT < 0.7 ? Math.sin(Math.min(S.hurtT / 0.08, 1) * Math.PI / 2) * Math.exp(-S.hurtT * 5) : 0;
    S.down = Math.max(s.down > 0 ? s.down : 0, s.down > 0 ? S.down : 0);
    const d = S.down, mv = S.mv * (1 - smooth(0, 0.3, d));
    S.phase = (S.phase + dt * 0.45 * mv) % 1; // one stride (two steps) per ~2.2 s at full walk
    const ph = S.phase * TAU, sn = Math.sin(ph), cs = Math.cos(ph);
    const idle = 1 - mv, br = Math.sin(t * 1.6);
    // throw curve: arm angle about x (0 = hanging, + = back/up) and body lean
    const p = clamp(s.throwing, 0, 1), th = p > 0 && d === 0 ? 1 : 0;
    let armA = 0, lean = 0, twist = 0, elbow = 0;
    if (th) {
      if (p < 0.12) { const k = smooth(0, 0.12, p); armA = 2.7 * k; elbow = 1.3 * k; lean = -0.22 * k; twist = -0.35 * k; }
      else if (p < 0.3) { const k = smooth(0.12, 0.3, p); armA = mix(2.7, 5.1, k); elbow = mix(1.3, 0.2, k); lean = mix(-0.22, 0.3, k); twist = mix(-0.35, 0.3, k); }
      else { const k = smooth(0.3, 1, p); armA = mix(5.1, TAU, k); elbow = mix(0.2, 0, k); lean = mix(0.3, 0, k); twist = mix(0.3, 0, k); }
    }
    coal.visible = th === 1 && p < 0.2;

    // defeat stages: A stagger back, B the knees give way, C slump forward onto the knuckles
    const dA = smooth(0, 0.3, d) * (1 - smooth(0.3, 0.6, d)), dB = smooth(0.22, 0.62, d), dC = smooth(0.5, 1, d);
    const settle = dC * (1 + 0.06 * Math.sin(Math.min(1, (d - 0.5) * 2) * Math.PI) );
    // hips: heavy bob on each footfall, roll over the planted foot
    const bob = -0.09 * mv * Math.abs(cs) + 0.015 * br * idle;
    bodyRoot.position.set(0.05 * mv * sn, 0, 0);
    B.hips.position.copy(restP.hips).add(V3(0, bob - 0.06 * hk - 0.74 * dB, -0.12 * dA + 0.1 * dB));
    rot(B.hips.quaternion, 'z', 0.07 * mv * sn, 'y', 0.12 * mv * sn, 'x', 0.1 * mv - 0.12 * dA + 0.06 * dB + 0.04 * settle);
    rot(B.spine.quaternion, 'x', 0.06 + 0.08 * lean - 0.12 * hk - 0.12 * dA + 0.2 * settle, 'y', -0.06 * mv * sn + twist * 0.4);
    rot(B.chest.quaternion, 'x', 0.1 + 0.02 * br + lean - 0.25 * hk - 0.2 * dA + 0.2 * settle, 'y', -0.1 * mv * sn + twist * 0.6, 'z', -0.04 * mv * sn);
    rot(B.neck.quaternion, 'x', -0.1 - 0.25 * lean + 0.15 * hk + 0.25 * dA + 0.1 * settle);
    rot(B.head.quaternion, 'x', -0.06 + 0.05 * mv * Math.sin(ph * 2 + 0.6) - 0.35 * hk - 0.2 * dA + 0.16 * settle, 'y', idle * (1 - dB) * 0.3 * Math.sin(t * 0.4) - twist * 0.6, 'z', 0.07 * Math.sin(t * 0.7) * idle * (1 - dB) + 0.2 * dC);
    const jawA = 0.2 + 0.06 * Math.sin(t * 3.1) + 0.3 * hk + 0.25 * th * smooth(0.1, 0.25, p) * (1 - smooth(0.35, 0.8, p)) + 0.25 * dC;
    rot(B.jaw.quaternion, 'x', jawA);
    // tongue: hangs and swings (stays plumb while the jaw works)
    const tsw = 0.14 * Math.sin(t * 2.3) + 0.25 * mv * Math.sin(ph * 2) + 0.5 * hk;
    rot(B.tongue1.quaternion, 'x', -jawA * 0.7 + 0.5 * tsw - 0.15 * dC, 'z', 0.1 * Math.sin(t * 1.7) + 0.12 * mv * sn);
    rot(B.tongue2.quaternion, 'x', 0.7 * tsw - 0.3 * dC, 'z', 0.12 * Math.sin(t * 1.7 - 0.8));
    for (const sgn of [-1, 1]) {
      const sd = sgn > 0 ? 'L' : 'R', swing = 0.35 * mv * sn * sgn;
      rot(B['ear' + sd].quaternion, 'z', sgn * (0.08 * Math.sin(t * 1.3 + sgn) + 0.1 * mv * Math.sin(ph * 2) - 0.45 * hk - 0.35 * dC), 'y', sgn * 0.3 * hk);
      // arms: heavy swing; the left one carries the switch up in front; the right one throws; flung out when
      // hurt; the knuckles go down to the ground on defeat
      let ax = swing + 0.05 * br, az = sgn * (0.1 + 0.5 * hk + 0.4 * dA), el2 = -0.3 - 0.15 * mv, hx = -0.15 + 0.08 * Math.sin(t * 2 + sgn);
      if (sd === 'L') { ax = 0.15 + 0.3 * swing + 0.03 * br; el2 = -1.0 - 0.1 * mv * Math.sin(ph * 2) - 0.06 * br + 0.5 * hk; hx = -0.2 + 0.1 * Math.sin(t * 1.3); az = sgn * (0.16 + 0.4 * hk + 0.4 * dA); }
      if (sd === 'R' && th) { ax = armA; az = -0.42; el2 = -elbow; }
      ax = mix(ax, -0.62, dC); el2 = mix(el2, -0.18, dC); az = mix(az, sgn * 0.2, dC); hx = mix(hx, 0.9, dC);
      rot(B['upperArm' + sd].quaternion, 'x', ax, 'z', az);
      rot(B['foreArm' + sd].quaternion, 'x', el2);
      rot(B['hand' + sd].quaternion, 'x', hx);
      // legs: stride (forward = negative x), knee lift during the swing; fold under him on defeat
      const lp = ph + (sgn > 0 ? 0 : Math.PI), swingL = Math.sin(lp), lift = Math.max(0, Math.cos(lp)) * mv;
      rot(B['thigh' + sd].quaternion, 'x', -0.38 * mv * swingL - 0.3 * lift + 0.1 * dA - 0.12 * dB, 'z', sgn * 0.1 * dB);
      rot(B['shin' + sd].quaternion, 'x', 0.55 * lift + 0.72 * dB);
      rot(B['foot' + sd].quaternion, 'x', -0.35 * lift + 1.35 * dB);
    }
    // basket: lags and bounces; glows (pulse), flashes when hurt, dies on defeat
    rot(B.sack.quaternion, 'x', 0.04 * mv * Math.sin(ph * 2 - 0.8) + 0.1 * hk, 'z', 0.03 * mv * Math.sin(ph + 0.5));
    const sk = B.sack.userData, pulse = 0.75 + 0.25 * Math.sin(t * 3.3), life = 1 - smooth(0.3, 1, d);
    (sk.mats[0] as THREE.MeshStandardMaterial).emissiveIntensity = (1.5 * pulse + 4 * hk) * life;
    (sk.mats[1] as THREE.MeshBasicMaterial).color.setRGB(2.2, 1.3, 0.4).multiplyScalar((pulse + 2 * hk) * life);
    (sk.halo as THREE.Sprite).material.opacity = (0.5 * pulse + 0.6 * hk) * life;
    glow.color.setRGB(2.4, 1.3, 0.2).multiplyScalar(1 - 0.85 * smooth(0.4, 1, d));
  }
  update(0, 0, { moving: 0, throwing: 0, hurt: 0, down: 0 });
  return { group, update, sack: B.sack, hand: B.handR };
}

// ---------------------------------------------------------------------------------------------------------------
// imps
// ---------------------------------------------------------------------------------------------------------------
const IMP_SHELLS = 4;
let impGeo: THREE.BufferGeometry[] | null = null; // merged imp geometry (plush, eyes, fur shells), shared by every imp
let IMP_GLOW: THREE.MeshBasicMaterial | null = null, GIFT: THREE.Mesh | null = null;
const IMP_SHELL_UNI = { value: IMP_SHELLS };
const IMP_BONES: BoneSpec[] = [
  ['hips', null, [0, 0.34, 0]], ['body', 'hips', [0, 0.44, 0]], ['head', 'body', [0, 0.58, 0.02]],
  ['earL', 'head', [0.2, 0.7, 0]], ['earR', 'head', [-0.2, 0.7, 0]],
  ['armL', 'body', [0.2, 0.47, 0.04]], ['armR', 'body', [-0.2, 0.47, 0.04]],
  ['legL', 'hips', [0.11, 0.24, 0]], ['legR', 'hips', [-0.11, 0.24, 0]], ['tail', 'hips', [0, 0.3, -0.18]],
];
/**
 * Imp (~0.95 m tall incl. horns): a little Krampus kid: a round shaggy furball with a big head, big glowing eyes,
 * floppy ears, stubby horns, tiny hooves and a spade tail.
 * update(dt, t, { moving 0..1, carrying, hurt > 0 while hit }). Carrying: hugs a stolen gift in front of its belly.
 */
export function makeImp(): { group: THREE.Group; update(dt: number, t: number, state: { moving: number; carrying: boolean; hurt: number }): void } {
  const cr = new Creature(IMP_BONES), R = cr.rest, I = cr.idx;
  const mat = plushMat(), furMat = plushMat({ shells: IMP_SHELL_UNI, density: 90, droop: 0.35 }); // per imp (hurt flash)
  if (!IMP_GLOW) IMP_GLOW = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.7, 0.25), toneMapped: false });
  if (!impGeo) {
    const FUR = 0x3c2a48, FUR_D = 0x2c1e36, BELLY = 0x74597a, FACE = 0x8a6a8c, SKIN = 0x5a4060, HORN = 0xe6d6b0, HOOF = 0x18121c;
    const prims: Prim[] = [
      el([0, 0.37, 0], [0.2, 0.19, 0.18], ['hips', 'body', (p) => smooth(0.3, 0.5, p.y)], FUR, 0.035, 0.06),
      el([0, 0.35, 0.1], [0.14, 0.14, 0.1], 'body', BELLY, 0.02, 0.06),
      el([0, 0.67, 0.03], [0.25, 0.21, 0.22], 'head', FUR, 0.04, 0.05),
      el([0, 0.6, 0.2], [0.115, 0.08, 0.1], 'head', FACE, 0.008, 0.05), // short muzzle
      el([0, 0.635, 0.3], [0.035, 0.024, 0.02], 'head', 0x1a1018, 0, 0.012), // nose
      el([0, 0.565, 0.265], [0.07, 0.022, 0.03], 'head', 0x2a0c18, 0, 0.012), // grin
      el([0, 0.86, 0.02], [0.1, 0.06, 0.1], 'head', FUR_D, 0.06, 0.04), // scruffy tuft
    ];
    for (const s of [-1, 1]) {
      const sd = s > 0 ? 'L' : 'R', sh = R['arm' + sd], hand = sh.clone().add(V3(0.1 * s, -0.19, 0.07)), hip = R['leg' + sd];
      prims.push(
        el([0.19 * s, 0.6, 0.09], [0.09, 0.08, 0.08], 'head', FUR_D, 0.05, 0.04), // cheek fluff
        el([0.095 * s, 0.71, 0.215], [0.075, 0.075, 0.04], 'head', 0x140c18, 0, 0.02), // eye socket
        rc([0.03 * s, 0.775, 0.235], [0.16 * s, 0.81, 0.19], 0.028, 0.032, 'head', FUR_D, 0.02, 0.02), // brow
        el([0.36 * s, 0.72, -0.01], [0.17, 0.04, 0.08], 'ear' + sd, FUR, 0.012, 0.035, [0, 0.2 * s, 0.3 * s]),
        el([0.37 * s, 0.725, 0.02], [0.12, 0.018, 0.045], 'ear' + sd, 0xa05a80, 0, 0.015, [0, 0.2 * s, 0.3 * s]),
        rc(sh.toArray(), hand.toArray(), 0.055, 0.045, 'arm' + sd, FUR, 0.025, 0.03),
        el(hand.toArray(), [0.06, 0.055, 0.06], 'arm' + sd, SKIN, 0.004, 0.02),
        rc(hip.toArray(), [0.12 * s, 0.1, 0.02], 0.08, 0.055, 'leg' + sd, FUR, 0.03, 0.04),
        el([0.12 * s, 0.045, 0.05], [0.065, 0.05, 0.09], 'leg' + sd, HOOF, 0, 0.012),
      );
      cr.add(xf(sphere(1, 12), [0.095 * s, 0.71, 0.238], [0.058, 0.06, 0.03]), IMP_GLOW, 'head');
      cr.add(xf(sphere(1, 8), [0.097 * s, 0.71, 0.262], [0.03, 0.014, 0.01]), mat, 'head', 0x0a0608);
      cr.add(xf(sphere(1, 6), [0.075 * s, 0.735, 0.262], [0.011, 0.011, 0.006]), mat, 'head', 0xffffff);
      const hp = [[0.1, 0.84, 0.06], [0.14, 0.92, 0.05], [0.19, 0.975, 0.0], [0.2, 0.985, -0.06]].map(([x, y, z]) => V3(x * s, y, z));
      cr.add(hornGeo(hp, 0.042, 0.012, 5, 10, 7), mat, 'head');
      cr.add(aim(new THREE.ConeGeometry(0.014, 0.04, 6), V3(0.045 * s, 0.565, 0.285), V3(0.045 * s, 0.6, 0.29)), mat, 'head', 0xf4eee0);
      for (let f = 0; f < 3; f++) cr.add(aim(new THREE.ConeGeometry(0.013, 0.045, 5), hand.clone().add(V3((f - 1) * 0.028, -0.045, 0.025)), hand.clone().add(V3((f - 1) * 0.04, -0.1, 0.045))), mat, 'arm' + sd, HORN);
    }
    cr.add(sdfMesh(prims, 0.033, I, 0.2), mat);
    // spade tail
    const tp = [[0, 0.3, -0.16], [0, 0.26, -0.3], [0, 0.34, -0.42], [0, 0.48, -0.44]].map(([x, y, z]) => V3(x, y, z)), tc = new THREE.Color(FUR_D);
    cr.add(tube(tp, (t) => mix(0.028, 0.016, t), 12, 6, 1, (_t, c) => c.copy(tc)), mat, ['hips', 'tail', (p) => smooth(-0.14, -0.22, p.z)], 'keep');
    cr.add(xf(new THREE.ConeGeometry(0.065, 0.11, 4), [0, 0.54, -0.44], [1, 1, 0.45]), mat, 'tail', 0xb03048);
    const { geos, mats } = cr.merge(0.9, V3(0, 0.5, 0));
    const pi = mats.indexOf(mat), gi = mats.indexOf(IMP_GLOW);
    impGeo = [geos[pi], geos[gi], shellGeo(geos[pi], IMP_SHELLS)];
  }
  cr.buildFrom(impGeo, [mat, IMP_GLOW, furMat]);
  const group = new THREE.Group(); group.add(cr.root); group.name = 'imp';
  const B = cr.bones;
  // the stolen gift, hugged in front of the belly (one merged mesh, shown only while carrying)
  if (!GIFT) {
    const parts: [THREE.BufferGeometry, number][] = [[new THREE.BoxGeometry(0.4, 0.32, 0.32), 0x2f6fe0], [new THREE.BoxGeometry(0.42, 0.33, 0.07), 0xf2c640],
      [new THREE.BoxGeometry(0.07, 0.33, 0.34), 0xf2c640], [xf(new THREE.TorusGeometry(0.06, 0.022, 6, 12), [0.05, 0.19, 0], 1, [0, 0, 0.5]), 0xf2c640], [xf(new THREE.TorusGeometry(0.06, 0.022, 6, 12), [-0.05, 0.19, 0], 1, [0, 0, -0.5]), 0xf2c640]];
    const gg = mergeGeometries(parts.map(([g, c]) => {
      g = g.toNonIndexed(); g.deleteAttribute('uv');
      const col = new THREE.Color(c), a = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) col.toArray(a, i);
      g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
    }));
    GIFT = new THREE.Mesh(gg, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.55, sheen: 0.6, emissive: 0x101020 }));
    GIFT.castShadow = true;
  }
  const gift = GIFT.clone(); gift.position.set(0, -0.05, 0.36); gift.visible = false; B.body.add(gift);

  const S = { phase: Math.random(), mv: 0, carry: 0, hurtT: 9, last: 0, seed: Math.random() * 10 };
  const restP: Record<string, THREE.Vector3> = {}; for (const n in B) restP[n] = B[n].position.clone();
  function update(dt: number, t: number, s: { moving: number; carrying: boolean; hurt: number }) {
    dt = clamp(dt, 0, 1 / 20);
    S.mv += (clamp(s.moving, 0, 1) - S.mv) * (1 - Math.exp(-dt * 8));
    S.carry += ((s.carrying ? 1 : 0) - S.carry) * (1 - Math.exp(-dt * 10));
    if (s.hurt > 0 && S.last <= 0) S.hurtT = 0;
    S.last = s.hurt; S.hurtT += dt;
    const hk = S.hurtT < 0.5 ? Math.exp(-S.hurtT * 7) : 0;
    gift.visible = S.carry > 0.5;
    const mv = S.mv, c = S.carry, tt = t + S.seed;
    S.phase = (S.phase + dt * mv * 2.6) % 1; // quick scurry
    const ph = S.phase * TAU, sn = Math.sin(ph), hop = Math.abs(Math.sin(ph));
    // body: hop + squash on landing, lean into the run, a shudder when hit
    B.hips.position.copy(restP.hips).add(V3(0, 0.06 * mv * hop + 0.01 * Math.sin(tt * 3) * (1 - mv) - 0.05 * hk, 0));
    B.hips.scale.set(1 + 0.08 * hk, 1 - 0.12 * hk + 0.04 * mv * (hop - 0.5), 1 + 0.08 * hk);
    rot(B.hips.quaternion, 'x', 0.25 * mv * (1 - 0.6 * c) - 0.3 * hk, 'z', 0.12 * mv * sn + 0.2 * hk * Math.sin(S.hurtT * 40));
    rot(B.body.quaternion, 'z', -0.06 * mv * sn, 'y', 0.1 * Math.sin(tt * 0.9) * (1 - mv));
    rot(B.head.quaternion, 'x', -0.15 * mv * (1 - c) - 0.2 * c + 0.3 * hk, 'z', 0.1 * Math.sin(tt * 1.7) * (1 - mv));
    for (const sgn of [-1, 1]) {
      const sd = sgn > 0 ? 'L' : 'R', lp = ph + (sgn > 0 ? 0 : Math.PI);
      // arms pump while running; hugging the gift while carrying
      rot(B['arm' + sd].quaternion, 'x', mix(0.8 * mv * Math.sin(lp + Math.PI), -1.15, c) - 0.6 * hk, 'z', sgn * mix(0.15 + 0.6 * hk, -0.45, c));
      rot(B['leg' + sd].quaternion, 'x', -0.7 * mv * Math.sin(lp));
      rot(B['ear' + sd].quaternion, 'z', sgn * (-0.25 * mv * hop + 0.15 * Math.sin(tt * 2.3 + sgn) - 0.5 * hk), 'x', 0.2 * mv);
    }
    rot(B.tail.quaternion, 'y', 0.5 * Math.sin(tt * (3 + 5 * mv)), 'x', -0.3 * mv);
    gift.rotation.set(0.08 * Math.sin(ph * 2), 0.1 * Math.sin(tt), 0.06 * sn);
    // hurt flash
    mat.emissive.setRGB(1, 0.85, 0.85).multiplyScalar(hk * 0.6); furMat.emissive.copy(mat.emissive);
  }
  update(0, 0, { moving: 0, carrying: false, hurt: 0 });
  return { group, update };
}
