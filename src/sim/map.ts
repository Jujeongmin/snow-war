// Arena geometry shared by the simulation, the bots and the renderer: obstacles (boxes that may be turned, upright
// cylinders), snow piles, bases and spawns, plus the collision and ray queries the rest of the game uses.
// Units are metres; y is up. Team 0 (red) defends the -x end, team 1 (green) the +x end.

// y0..h is the vertical extent: most things stand on the ground (y0 = 0); floors, roofs, bridges and the upper part
// of a wall above a window or door float (y0 > 0) and can be walked under.
export interface Box { kind: 'box'; x: number; z: number; hw: number; hd: number; h: number; y0: number; yaw: number; tag: string; c: number; s: number; grp?: string }
export interface Cyl { kind: 'cyl'; x: number; z: number; r: number; h: number; y0: number; tag: string }
export type Obstacle = Box | Cyl;
export interface Pile { x: number; z: number; r: number }
export interface Rect { x0: number; z0: number; x1: number; z1: number }
/**
 * a smooth mound of snow: an ellipse (radii rx, rz, turned by yaw) rising to h, flat on top inside `flat` (0..1 of
 * the radius). Overlapping hills take the higher one. Slopes stay walkable: keep r * (1 - flat) >= 2.2 * h.
 */
export interface Hill { x: number; z: number; rx: number; rz: number; h: number; yaw?: number; flat?: number }
export interface MapDef {
  id: string; name: string;
  /** waypoints on the routes between the bases (bots pick one when they attack) */
  lanes: [number, number][];
  /** raised spots worth standing on: [x, y, z] (snipers use them) */
  perches: [number, number, number][];
  hx: number; hz: number;              // half size of the playable area
  obstacles: Obstacle[];
  piles: Pile[];
  ice: Rect[];                         // slippery ground
  /** raised ground (the rest is flat at y = 0) */
  hills: Hill[];
  home: [{ x: number; z: number }, { x: number; z: number }];
  spawns: [[number, number][], [number, number][]];
}

export const box = (x: number, z: number, w: number, d: number, h: number, tag = 'crate', yaw = 0, y0 = 0): Box =>
  ({ kind: 'box', x, z, hw: w / 2, hd: d / 2, h, y0, yaw, tag, c: Math.cos(yaw), s: Math.sin(yaw) });
export const cyl = (x: number, z: number, r: number, h: number, tag = 'post', y0 = 0): Cyl => ({ kind: 'cyl', x, z, r, h, y0, tag });

/** how high a step can be walked up without jumping */
export const STEP = 0.36;

// mirror the +x half to the -x half (the arena is symmetric about x = 0)
function mirrored(list: Obstacle[]): Obstacle[] {
  const out: Obstacle[] = [];
  for (const o of list) {
    out.push(o);
    if (Math.abs(o.x) < 0.01) continue;
    out.push(o.kind === 'box' ? box(-o.x, o.z, o.hw * 2, o.hd * 2, o.h, o.tag, -o.yaw, o.y0) : cyl(-o.x, o.z, o.r, o.h, o.tag, o.y0));
  }
  return out;
}
const mirrorPts = <T extends { x: number }>(l: T[]): T[] => l.flatMap((p) => [p, { ...p, x: -p.x }]);

/** the small mirrored square: the Krampus raid and the target range use it */
export function squareMap(): MapDef {
  const hx = 26, hz = 18;
  const half: Obstacle[] = [
    // market stalls either side of the middle lane
    box(7, -6, 3.2, 1.6, 2.1, 'stall'), box(7, 6, 3.2, 1.6, 2.1, 'stall'),
    // houses that split off the side lanes
    box(11.5, -12.2, 5, 3, 5.1, 'house'), box(11.5, 12.2, 5, 3, 5.1, 'house'),
    // crates you can hide behind or jump onto
    box(11, 0, 1.2, 1.2, 1.0, 'crate'), box(4, -11.5, 1.1, 1.1, 0.9, 'crate'), box(4, 11.5, 1.1, 1.1, 0.9, 'crate'),
    box(16.5, -8.5, 1.4, 1.0, 1.0, 'crate'), box(16.5, 8.5, 1.4, 1.0, 1.0, 'crate'),
    box(3.2, -4.2, 1.0, 1.0, 0.9, 'crate'), box(3.2, 4.2, 1.0, 1.0, 0.9, 'crate'),
    // the base fort: two low snow walls in front of the sack
    box(19.5, -3.6, 0.8, 3.0, 1.0, 'fort'), box(19.5, 3.6, 0.8, 3.0, 1.0, 'fort'),
    // street lamps
    cyl(14.5, -4.8, 0.18, 3.2, 'lamp'), cyl(14.5, 4.8, 0.18, 3.2, 'lamp'), cyl(8, -15.5, 0.18, 3.2, 'lamp'), cyl(8, 15.5, 0.18, 3.2, 'lamp'),
    // the great tree in the middle
    cyl(0, 0, 1.7, 7, 'tree'),
  ];
  return {
    id: 'square', name: '작은 광장', hx, hz, lanes: [], perches: [], hills: [],
    obstacles: mirrored(half),
    piles: mirrorPts([{ x: 21.5, z: -9.5, r: 1.8 }, { x: 21.5, z: 9.5, r: 1.8 }, { x: 15.5, z: 0, r: 1.6 }]),
    ice: [],
    home: [{ x: -23.5, z: 0 }, { x: 23.5, z: 0 }],
    spawns: [
      [[-24.5, -12], [-24.5, 12], [-22.5, -14.5], [-22.5, 14.5], [-25, -15.5], [-25, 15.5]],
      [[24.5, -12], [24.5, 12], [22.5, -14.5], [22.5, 14.5], [25, -15.5], [25, 15.5]],
    ],
  };
}


// ---------------- geometry queries ----------------

/** box-local coordinates of a world point */
function toLocal(b: Box, x: number, z: number): [number, number] {
  const dx = x - b.x, dz = z - b.z;
  return [dx * b.c - dz * b.s, dx * b.s + dz * b.c];
}
function toWorldDir(b: Box, lx: number, lz: number): [number, number] {
  return [lx * b.c + lz * b.s, -lx * b.s + lz * b.c];
}

/** push a vertical circle (feet at y, body height bh) out of every obstacle it overlaps; returns true if it touched */
export function pushOut(obs: Obstacle[], p: { x: number; y: number; z: number }, r: number, bh = 1.3, step = 0): boolean {
  let touched = false;
  for (const o of obs) {
    // on top of it (or low enough to step onto), or wholly below it
    if (p.y >= o.h - 0.02 - step || p.y + bh <= o.y0) continue;
    if (o.kind === 'cyl') {
      const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz), m = o.r + r;
      if (d < m) { const k = d > 1e-6 ? (m - d) / d : 1; p.x += (d > 1e-6 ? dx : 1) * k; p.z += dz * k; touched = true; }
    } else {
      const [lx, lz] = toLocal(o, p.x, p.z);
      const cx = Math.max(-o.hw, Math.min(o.hw, lx)), cz = Math.max(-o.hd, Math.min(o.hd, lz));
      let dx = lx - cx, dz = lz - cz; const d = Math.hypot(dx, dz);
      if (d >= r) continue;
      if (d > 1e-6) { const k = (r - d) / d; dx *= k; dz *= k; }
      else { // centre inside: leave by the nearest face
        const ex = o.hw - Math.abs(lx), ez = o.hd - Math.abs(lz);
        if (ex < ez) { dx = Math.sign(lx || 1) * (ex + r); dz = 0; } else { dz = Math.sign(lz || 1) * (ez + r); dx = 0; }
      }
      const [wx, wz] = toWorldDir(o, dx, dz); p.x += wx; p.z += wz; touched = true;
    }
  }
  return touched;
}

/** the floor height under (x, z) for something whose feet are at y: the highest top it can stand on */
export function floorAt(obs: Obstacle[], x: number, z: number, y: number, r = 0.2): number {
  let f = 0;
  for (const o of obs) {
    if (o.h <= f || o.h > y + STEP) continue;
    if (o.kind === 'cyl') { if (Math.hypot(x - o.x, z - o.z) < o.r + r * 0.5) f = o.h; }
    else { const [lx, lz] = toLocal(o, x, z); if (Math.abs(lx) < o.hw + r * 0.5 && Math.abs(lz) < o.hd + r * 0.5) f = o.h; }
  }
  return f;
}

/** the lowest underside above a body whose head was below it: a ceiling to bump into (Infinity if none) */
export function ceilingAt(obs: Obstacle[], x: number, z: number, headWas: number, r = 0.2): number {
  let c = Infinity;
  for (const o of obs) {
    if (o.y0 <= 0 || o.y0 < headWas - 0.05 || o.y0 >= c) continue;
    if (o.kind === 'cyl') { if (Math.hypot(x - o.x, z - o.z) < o.r + r * 0.7) c = o.y0; }
    else { const [lx, lz] = toLocal(o, x, z); if (Math.abs(lx) < o.hw + r * 0.7 && Math.abs(lz) < o.hd + r * 0.7) c = o.y0; }
  }
  return c;
}

/** does a sphere overlap an obstacle? returns it */
export function sphereHit(obs: Obstacle[], x: number, y: number, z: number, r: number): Obstacle | null {
  for (const o of obs) {
    if (y - r > o.h || y + r < o.y0) continue;
    if (o.kind === 'cyl') { if (Math.hypot(x - o.x, z - o.z) < o.r + r) return o; }
    else {
      const [lx, lz] = toLocal(o, x, z);
      const dx = Math.max(Math.abs(lx) - o.hw, 0), dz = Math.max(Math.abs(lz) - o.hd, 0), dy = Math.max(y - o.h, o.y0 - y, 0);
      if (dx * dx + dz * dz + dy * dy < r * r) return o;
    }
  }
  return null;
}

/** first hit of the segment a -> b against the obstacles (as a fraction 0..1 of the way), or 1 if clear */
export function segment(obs: Obstacle[], ax: number, ay: number, az: number, bx: number, by: number, bz: number, pad = 0): number {
  let best = 1;
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  for (const o of obs) {
    // the part of the segment inside the obstacle's height band
    let t0 = 0, t1 = 1;
    const lo = o.y0 - pad, hi = o.h + pad;
    if (Math.abs(dy) < 1e-9) { if (ay < lo || ay > hi) continue; }
    else { let u0 = (lo - ay) / dy, u1 = (hi - ay) / dy; if (u0 > u1) { const q = u0; u0 = u1; u1 = q; } t0 = Math.max(t0, u0); t1 = Math.min(t1, u1); if (t0 > t1) continue; }
    if (t0 >= best) continue;
    let t: number;
    if (o.kind === 'cyl') t = rayCyl(ax, az, dx, dz, o.x, o.z, o.r + pad, t0, t1);
    else {
      const [lax, laz] = toLocal(o, ax, az);
      t = raySlab2(lax, laz, dx * o.c - dz * o.s, dx * o.s + dz * o.c, o.hw + pad, o.hd + pad, t0, t1);
    }
    if (t < best) best = t;
  }
  return best;
}
/** where the last rayCyl / raySlab2 hit leaves the shape again */
let tOut = 1;
/** first t in [t0, t1] where the line is inside the circle, or 2 */
function rayCyl(ax: number, az: number, dx: number, dz: number, cx: number, cz: number, r: number, t0: number, t1: number): number {
  const fx = ax - cx, fz = az - cz, a = dx * dx + dz * dz, b = 2 * (fx * dx + fz * dz), c = fx * fx + fz * fz - r * r;
  if (a < 1e-12) { tOut = t1; return c <= 0 ? t0 : 2; }
  const disc = b * b - 4 * a * c; if (disc < 0) return 2;
  const sq = Math.sqrt(disc), e0 = (-b - sq) / (2 * a), e1 = (-b + sq) / (2 * a);
  const s0 = Math.max(t0, e0), s1 = Math.min(t1, e1);
  tOut = s1;
  return s0 <= s1 ? s0 : 2;
}
function raySlab2(ax: number, az: number, dx: number, dz: number, hw: number, hd: number, t0: number, t1: number): number {
  for (const [p, d, h] of [[ax, dx, hw], [az, dz, hd]]) {
    if (Math.abs(d) < 1e-12) { if (p < -h || p > h) return 2; continue; }
    let u0 = (-h - p) / d, u1 = (h - p) / d; if (u0 > u1) { const q = u0; u0 = u1; u1 = q; }
    t0 = Math.max(t0, u0); t1 = Math.min(t1, u1); if (t0 > t1) return 2;
  }
  tOut = t1;
  return t0;
}

export const onIce = (m: MapDef, x: number, z: number) => m.ice.some((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);
export const pileAt = (m: MapDef, x: number, z: number) => m.piles.some((p) => Math.hypot(x - p.x, z - p.z) < p.r);

/** height of the ground at (x, z) */
export function groundAt(m: { hills: Hill[] }, x: number, z: number): number {
  let g = 0;
  for (const h of m.hills) {
    const c = Math.cos(h.yaw ?? 0), s = Math.sin(h.yaw ?? 0), dx = x - h.x, dz = z - h.z;
    const lx = (dx * c - dz * s) / h.rx, lz = (dx * s + dz * c) / h.rz, d = Math.hypot(lx, lz);
    if (d >= 1) continue;
    const f = h.flat ?? 0, t = Math.min(1, (1 - d) / (1 - f)), y = h.h * t * t * (3 - 2 * t);
    if (y > g) g = y;
  }
  return g;
}
/**
 * first point where the segment a -> b dips under the ground (fraction 0..1), or 1. The ground is sampled every
 * half metre and the crossing is then narrowed down, so the point lies on the surface.
 */
export function groundHit(m: { hills: Hill[] }, ax: number, ay: number, az: number, bx: number, by: number, bz: number): number {
  if (!m.hills.length) return by < 0 && ay > by ? Math.max(0, ay / (ay - by)) : 1;
  const under = (t: number) => ay + (by - ay) * t < groundAt(m, ax + (bx - ax) * t, az + (bz - az) * t);
  const n = Math.max(2, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.5));
  for (let i = 1; i <= n; i++) {
    if (!under(i / n)) continue;
    let lo = (i - 1) / n, hi = i / n;
    for (let k = 0; k < 7; k++) { const mid = (lo + hi) / 2; if (under(mid)) hi = mid; else lo = mid; }
    return lo;
  }
  return 1;
}
/** the height something stands at: the ground or the highest top it can stand on (feet at y) */
export function standAt(m: MapDef, obs: Obstacle[], x: number, z: number, y: number, r = 0.2): number {
  return Math.max(floorAt(obs, x, z, y, r), groundAt(m, x, z));
}
/** nothing between two points: no obstacle and no hill */
export function sees(m: MapDef, obs: Obstacle[], ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
  return segment(obs, ax, ay, az, bx, by, bz) >= 1 && groundHit(m, ax, ay, az, bx, by, bz) >= 1;
}
/**
 * can a body walk straight from a to b along the ground? Nothing (grown by pad) may stand in the band between knee
 * and head height above the ground where the line passes it. On flat ground this is two segment tests.
 */
export function groundClear(m: MapDef, obs: Obstacle[], ax: number, az: number, bx: number, bz: number, pad: number, lo = 0.5, hi = 1.15): boolean {
  const dx = bx - ax, dz = bz - az;
  for (const o of obs) {
    let t: number;
    if (o.kind === 'cyl') t = rayCyl(ax, az, dx, dz, o.x, o.z, o.r + pad, 0, 1);
    else { const [lax, laz] = toLocal(o, ax, az); t = raySlab2(lax, laz, dx * o.c - dz * o.s, dx * o.s + dz * o.c, o.hw + pad, o.hd + pad, 0, 1); }
    if (t > 1) continue;
    const y0 = o.y0 - pad, y1 = o.h + pad;
    for (const u of [t, (t + tOut) / 2, tOut]) {
      const g = groundAt(m, ax + dx * u, az + dz * u);
      if ((g + lo >= y0 && g + lo <= y1) || (g + hi >= y0 && g + hi <= y1)) return false;
    }
  }
  return true;
}
/**
 * stand things on the hills: anything resting on the ground (y0 = 0) whose footprint is raised gets taller by the
 * lowest ground under it, so it still sticks out by its own height (it stays solid down to 0, under the snow)
 */
export function settle(m: MapDef): MapDef {
  const lifted = new Map<string, number>(), key = (o: Obstacle) => o.x.toFixed(2) + ',' + o.z.toFixed(2);
  for (const o of m.obstacles) {
    if (o.y0 > 0) continue;
    const pts: [number, number][] = o.kind === 'cyl' ? [[o.x, o.z], [o.x + o.r, o.z], [o.x - o.r, o.z], [o.x, o.z + o.r], [o.x, o.z - o.r]]
      : [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => [o.x + a * o.hw * o.c + b * o.hd * o.s, o.z - a * o.hw * o.s + b * o.hd * o.c]);
    const g = Math.min(...pts.map(([x, z]) => groundAt(m, x, z)));
    if (g > 0.01) { o.h += g; (o as Obstacle & { base?: number }).base = g; if (o.kind === 'cyl') lifted.set(key(o), g); }
  }
  // the upper parts of a tree (a stack of narrower cylinders) go up with its trunk
  for (const o of m.obstacles) {
    const g = o.kind === 'cyl' && o.y0 > 0 && o.tag.endsWith('-top') ? lifted.get(key(o)) : undefined;
    if (g) { o.y0 += g; o.h += g; }
  }
  return m;
}