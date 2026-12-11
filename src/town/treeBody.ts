// The town tree's body, sculpted from signed distances (clay.ts): six tiers of drooping boughs, deep green in towards
// the trunk and lighter at the tips, snow in clumps on the boughs' backs and a lump hanging off each tip, a drift
// round the foot, shade baked into the folds. Pure maths (no DOM), so a worker can run it (treeWorker.ts).
import { Clay, ell, noise, type D } from './clay.ts';

export const TIERS = 6;
export interface TreeBody { pos: Float32Array; nor: Float32Array; col: Float32Array; idx: Uint32Array }

export const tierR = (k: number) => 3.1 - k * 0.47, tierY = (k: number) => 1.15 + k * 1.42, tierH = (k: number) => 2.7 - k * 0.16;
/** branches round a tier: how many, and where the first one points */
export const lobes = (k: number) => 10 - k, phase = (k: number) => k * 1.7;
/** 0 between two branches, 1 at a branch's tip: a pointed bump, so the rim reads as boughs, not a wavy plate */
const lobe = (k: number, a: number) => Math.pow(0.5 + 0.5 * Math.cos(a * lobes(k) - phase(k)), 2.2);
/** the tier's radius at height fraction t (0 base, 1 tip) round angle a */
export const rimR = (k: number, t: number, a: number) => tierR(k) * (1 - t) * (1 + (0.2 * lobe(k, a) - 0.06) * (1 - t) * (1 - t)) + 0.05;
/** a cone tier of boughs: radius rimR at its base `y0`, tip `h` above; the boughs' ends droop */
function tier(k: number): D {
  const r = tierR(k), y0 = tierY(k), h = tierH(k);
  return (x, y, z) => {
    const q = Math.hypot(x, z), a = Math.atan2(z, x), l = lobe(k, a);
    const t = Math.min(1, Math.max(0, (y - y0) / h));
    const side = (q - rimR(k, t, a)) * 0.85;
    const u = q / r, bottom = y0 - 0.3 * u - 0.32 * l * u * u - y; // under the boughs: lifts towards the rim, the tips hang down
    return Math.max(side, bottom, y - (y0 + h));
  };
}
/** skip a shape far from its own slab of the tree (a cylinder radius rMax, heights yLo..yHi): there the cheap bound
 *  (never more than the true distance, and well clear of any blend) stands in. Every shape is measured at every
 *  sample, so this is most of the sculpting time saved */
const near = (d: D, rMax: number, yLo: number, yHi: number): D => (x, y, z) => {
  const b = Math.max(Math.hypot(x, z) - rMax, yLo - y, y - yHi);
  return b > 0.45 ? b : d(x, y, z);
};
const slab = (k: number) => [tierR(k) * 1.25 + 0.2, tierY(k) - 0.9, tierY(k) + tierH(k) + 0.3] as const;
/** snow lying on a tier's boughs: the tier's own top, raised a little, kept to its outer half, lumpy */
function snowCap(k: number): D {
  const t = tier(k), r = tierR(k), y0 = tierY(k), h = tierH(k);
  return (x, y, z) => {
    const q = Math.hypot(x, z), base = t(x, y - 0.13, z);
    if (base > 0.4) return base;
    const l = lobe(k, Math.atan2(z, x)), lump = (noise(x * 2.6, y * 2.6, z * 2.6) - 0.5) * 0.08;
    // clumps on the boughs' backs (not in the gaps between them), patchy, out from the trunk: the green shows between
    return Math.max(base + lump, (0.42 - l) * 0.9, (0.42 - noise(x * 1.3 + 9, y * 1.3, z * 1.3)) * 0.5, 0.55 * r - q + (y - y0) * 0.45, y - (y0 + h * 0.5));
  };
}
/** a lump of snow hanging off the tip of each bough (the nearest one found from the angle: one shape for the ring) */
function snowDrips(k: number): D {
  const n = lobes(k), y0 = tierY(k), r = tierR(k);
  return (x, y, z) => {
    const a = Math.atan2(z, x), i = Math.round((a * n - phase(k)) / (Math.PI * 2)), ai = (i * Math.PI * 2 + phase(k)) / n;
    const R = rimR(k, 0, ai) - 0.12, cx = Math.cos(ai) * R, cz = Math.sin(ai) * R, cy = y0 - 0.3 - 0.32 + 0.1;
    const dx = x - cx, dy = (y - cy) / 0.8, dz = z - cz;
    return Math.hypot(dx, dy, dz) * 0.8 - 0.17 * (0.85 + 0.3 * ((i * 7919) % 5) / 5) - 0.01 * r;
  };
}


export function sculptTree(): TreeBody {
  const R0 = tierR(0) * 1.22 + 0.2;
  const c = new Clay([-R0, -0.1, -R0], [R0, tierY(TIERS - 1) + tierH(TIERS - 1) + 0.4, R0], 0.1);
  // a drift heaped round the trunk, so the tree stands in the snow, not on it
  c.add(ell(0, -0.05, 0, 2.6, 0.55, 2.6), 0xeef3fa, 0.05);
  c.add((x, y, z) => Math.max(Math.hypot(x, z) - 0.5, -y, y - 2.2), 0x5a3a26, 0.3);
  for (let k = 0; k < TIERS; k++) c.add(near(tier(k), ...slab(k)), 0x2b6a42, 0.25);
  // colour: the boughs' tips lighter and a touch yellow, deep and blue-green in towards the trunk and underneath
  for (let k = 0; k < TIERS; k++) {
    const y0 = tierY(k), h = tierH(k);
    c.paint(near((x, y, z) => { const t = Math.min(1, Math.max(0, (y - y0) / h)), a = Math.atan2(z, x); return Math.max(rimR(k, t, a) * 0.72 - Math.hypot(x, z), y0 - 0.75 - y, y - (y0 + h * 0.7)); }, ...slab(k)), 0x5d9a58, 0.35);
    c.paint(near((x, y, z) => Math.max(y - (y0 - 0.05) + 0.25 * Math.hypot(x, z) / tierR(k), y0 - 0.85 - y), ...slab(k)), 0x1a5236, 0.22);
  }
  // snow: lying on the boughs, and hanging off their tips
  for (let k = 0; k < TIERS; k++) c.add(near(snowCap(k), ...slab(k)), 0xf2f5fa, 0.08).add(near(snowDrips(k), ...slab(k)), 0xf2f5fa, 0.07);
  c.lift(1.1);
  const g = c.mesh([], 0.9);
  return { pos: g.attributes.position.array as Float32Array, nor: g.attributes.normal.array as Float32Array, col: g.attributes.color.array as Float32Array, idx: Uint32Array.from(g.index!.array) };
}
