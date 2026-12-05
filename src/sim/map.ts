// Arena geometry shared by the simulation, the bots and the renderer: obstacles (boxes that may be turned, upright
// cylinders), snow piles, bases and spawns, plus the collision and ray queries the rest of the game uses.
// Units are metres; y is up. Team 0 (red) defends the -x end, team 1 (green) the +x end.

export interface Box { kind: 'box'; x: number; z: number; hw: number; hd: number; h: number; yaw: number; tag: string; c: number; s: number }
export interface Cyl { kind: 'cyl'; x: number; z: number; r: number; h: number; tag: string }
export type Obstacle = Box | Cyl;
export interface Pile { x: number; z: number; r: number }
export interface Rect { x0: number; z0: number; x1: number; z1: number }
export interface MapDef {
  id: string; name: string;
  hx: number; hz: number;              // half size of the playable area
  obstacles: Obstacle[];
  piles: Pile[];
  ice: Rect[];                         // slippery ground
  home: [{ x: number; z: number }, { x: number; z: number }];
  spawns: [[number, number][], [number, number][]];
}

export const box = (x: number, z: number, w: number, d: number, h: number, tag = 'crate', yaw = 0): Box =>
  ({ kind: 'box', x, z, hw: w / 2, hd: d / 2, h, yaw, tag, c: Math.cos(yaw), s: Math.sin(yaw) });
export const cyl = (x: number, z: number, r: number, h: number, tag = 'post'): Cyl => ({ kind: 'cyl', x, z, r, h, tag });

// mirror the +x half to the -x half (the arena is symmetric about x = 0)
function mirrored(list: Obstacle[]): Obstacle[] {
  const out: Obstacle[] = [];
  for (const o of list) {
    out.push(o);
    if (Math.abs(o.x) < 0.01) continue;
    out.push(o.kind === 'box' ? box(-o.x, o.z, o.hw * 2, o.hd * 2, o.h, o.tag, -o.yaw) : cyl(-o.x, o.z, o.r, o.h, o.tag));
  }
  return out;
}
const mirrorPts = <T extends { x: number }>(l: T[]): T[] => l.flatMap((p) => [p, { ...p, x: -p.x }]);

export function plazaMap(): MapDef {
  const hx = 26, hz = 18;
  const half: Obstacle[] = [
    // market stalls either side of the middle lane
    box(7, -6, 3.2, 1.6, 2.1, 'stall'), box(7, 6, 3.2, 1.6, 2.1, 'stall'),
    // houses that split off the side lanes
    box(11.5, -12.2, 5, 3, 3.6, 'house'), box(11.5, 12.2, 5, 3, 3.6, 'house'),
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
    id: 'plaza', name: '트리 광장', hx, hz,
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

export function lakeMap(): MapDef {
  const hx = 27, hz = 18;
  const half: Obstacle[] = [
    // reeds and rocks at the lake shore, pine woods along the sides
    box(9, -9.5, 2.2, 1.4, 1.1, 'rock', 0.4), box(9, 9.5, 2.2, 1.4, 1.1, 'rock', -0.4),
    cyl(13, -14, 1.1, 5, 'pine'), cyl(16.5, -12.5, 1.1, 5, 'pine'), cyl(13, 14, 1.1, 5, 'pine'), cyl(16.5, 12.5, 1.1, 5, 'pine'),
    cyl(6, -15.5, 1.0, 5, 'pine'), cyl(6, 15.5, 1.0, 5, 'pine'),
    box(12.5, 0, 1.2, 2.4, 1.0, 'crate'), box(17, -5, 1.2, 1.2, 1.0, 'crate'), box(17, 5, 1.2, 1.2, 1.0, 'crate'),
    box(20, -3.6, 0.8, 3.0, 1.0, 'fort'), box(20, 3.6, 0.8, 3.0, 1.0, 'fort'),
    box(2.5, -2.5, 1.1, 1.1, 0.6, 'ice'), box(2.5, 2.5, 1.1, 1.1, 0.6, 'ice'),
  ];
  return {
    id: 'lake', name: '얼음 호수', hx, hz,
    obstacles: mirrored(half),
    piles: mirrorPts([{ x: 22, z: -9.5, r: 1.8 }, { x: 22, z: 9.5, r: 1.8 }, { x: 15, z: -10, r: 1.5 }]),
    ice: [{ x0: -9, z0: -9, x1: 9, z1: 9 }],
    home: [{ x: -24, z: 0 }, { x: 24, z: 0 }],
    spawns: [
      [[-25, -12], [-25, 12], [-23, -14.5], [-23, 14.5], [-25.5, -15.5], [-25.5, 15.5]],
      [[25, -12], [25, 12], [23, -14.5], [23, 14.5], [25.5, -15.5], [25.5, 15.5]],
    ],
  };
}

export const MAPS: Record<string, () => MapDef> = { plaza: plazaMap, lake: lakeMap };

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
export function pushOut(obs: Obstacle[], p: { x: number; y: number; z: number }, r: number, bh = 1.3): boolean {
  let touched = false;
  for (const o of obs) {
    if (p.y >= o.h - 0.02 || p.y + bh <= 0) continue; // standing on top of it, or far above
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
    if (o.h <= f || o.h > y + 0.3) continue;
    if (o.kind === 'cyl') { if (Math.hypot(x - o.x, z - o.z) < o.r + r * 0.5) f = o.h; }
    else { const [lx, lz] = toLocal(o, x, z); if (Math.abs(lx) < o.hw + r * 0.5 && Math.abs(lz) < o.hd + r * 0.5) f = o.h; }
  }
  return f;
}

/** does a sphere overlap an obstacle? returns it */
export function sphereHit(obs: Obstacle[], x: number, y: number, z: number, r: number): Obstacle | null {
  for (const o of obs) {
    if (y - r > o.h) continue;
    if (o.kind === 'cyl') { if (Math.hypot(x - o.x, z - o.z) < o.r + r) return o; }
    else {
      const [lx, lz] = toLocal(o, x, z);
      const dx = Math.max(Math.abs(lx) - o.hw, 0), dz = Math.max(Math.abs(lz) - o.hd, 0), dy = Math.max(y - o.h, 0);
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
    let t: number;
    if (o.kind === 'cyl') t = rayCyl(ax, az, dx, dz, o.x, o.z, o.r + pad);
    else {
      const [lax, laz] = toLocal(o, ax, az);
      const ldx = dx * o.c - dz * o.s, ldz = dx * o.s + dz * o.c;
      t = raySlab2(lax, laz, ldx, ldz, o.hw + pad, o.hd + pad);
    }
    if (t >= best) continue;
    // check the height where the ray enters (and leaves sideways: approximate by the entry point)
    const y = ay + dy * t;
    if (y <= o.h + pad && y >= -pad) best = t;
    else if (ay <= o.h && t <= 0) best = 0;
  }
  return best;
}
function rayCyl(ax: number, az: number, dx: number, dz: number, cx: number, cz: number, r: number): number {
  const fx = ax - cx, fz = az - cz, a = dx * dx + dz * dz, b = 2 * (fx * dx + fz * dz), c = fx * fx + fz * fz - r * r;
  if (c <= 0) return 0;
  if (a < 1e-9) return 2;
  const disc = b * b - 4 * a * c; if (disc < 0) return 2;
  const t = (-b - Math.sqrt(disc)) / (2 * a);
  return t >= 0 && t <= 1 ? t : 2;
}
function raySlab2(ax: number, az: number, dx: number, dz: number, hw: number, hd: number): number {
  let t0 = 0, t1 = 1;
  for (const [p, d, h] of [[ax, dx, hw], [az, dz, hd]]) {
    if (Math.abs(d) < 1e-9) { if (p < -h || p > h) return 2; continue; }
    let u0 = (-h - p) / d, u1 = (h - p) / d; if (u0 > u1) { const s = u0; u0 = u1; u1 = s; }
    t0 = Math.max(t0, u0); t1 = Math.min(t1, u1); if (t0 > t1) return 2;
  }
  return t0;
}

export const onIce = (m: MapDef, x: number, z: number) => m.ice.some((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);
export const pileAt = (m: MapDef, x: number, z: number) => m.piles.some((p) => Math.hypot(x - p.x, z - p.z) < p.r);
