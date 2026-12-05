// Building kit for the arenas: houses you can walk into (walls with doors and windows, upper floors, flat roofs with
// a parapet), stairs, roof bridges and fences. Everything becomes plain boxes for the simulation; each piece carries
// a group id (`grp`) and a tag so the renderer can dress a building as one thing.
import { box, cyl } from './map.ts';
import type { Box, Obstacle } from './map.ts';

export type Side = 'n' | 's' | 'w' | 'e'; // n = the low-z edge, s = the high-z edge, w = low x, e = high x
export interface Opening {
  side: Side;
  /** centre of the opening, measured along the side from its start (n/s: from x0, w/e: from z0) */
  at: number; w: number;
  /** door (floor to 2.2 m), window (sill 1.0 to 2.0 m), or any band y0..y1 */
  kind?: 'door' | 'window'; y0?: number; y1?: number;
}
export interface HouseOpts {
  /** wall height (the roof sits on it) */
  H: number;
  open?: Opening[];
  /** 'flat': walkable roof with a parapet; 'peak': a pitched roof nobody stands on */
  roof?: 'flat' | 'peak' | 'none';
  /** gaps in the roof parapet (where stairs or bridges arrive), same convention as openings */
  roofGaps?: { side: Side; at: number; w: number }[];
  /** parts of the upper floors left open (stairwells), as rects */
  holes?: Rect4[];
  /** parts of the roof left open */
  roofHoles?: Rect4[];
  /** upper floors inside: rect and the height of its top */
  floors?: (Rect4 & { y: number })[];
  wallTag?: string; t?: number;
}
export type Rect4 = { x0: number; z0: number; x1: number; z1: number };

let grpN = 0;
const tagged = (b: Box, grp: string): Box => { b.grp = grp; return b; };
const slab = (r: Rect4, y0: number, y1: number, tag: string, grp: string) =>
  tagged(box((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2, r.x1 - r.x0, r.z1 - r.z0, y1, tag, 0, y0), grp);

/** a rect minus holes, as a few rects (holes are cut as full-width bands, which is enough for stairwells) */
function cut(r: Rect4, holes: Rect4[]): Rect4[] {
  let parts = [r];
  for (const h of holes) {
    const next: Rect4[] = [];
    for (const p of parts) {
      if (h.x1 <= p.x0 || h.x0 >= p.x1 || h.z1 <= p.z0 || h.z0 >= p.z1) { next.push(p); continue; }
      if (h.z0 > p.z0) next.push({ ...p, z1: h.z0 });
      if (h.z1 < p.z1) next.push({ ...p, z0: h.z1 });
      const z0 = Math.max(p.z0, h.z0), z1 = Math.min(p.z1, h.z1);
      if (h.x0 > p.x0) next.push({ x0: p.x0, x1: h.x0, z0, z1 });
      if (h.x1 < p.x1) next.push({ x0: h.x1, x1: p.x1, z0, z1 });
    }
    parts = next;
  }
  return parts.filter((p) => p.x1 - p.x0 > 0.05 && p.z1 - p.z0 > 0.05);
}

/** one straight wall from (ax, az) to (bx, bz), y from base to base + H, with openings along it */
function wall(out: Obstacle[], ax: number, az: number, bx: number, bz: number, base: number, H: number, t: number, open: Opening[], tag: string, grp: string) {
  const L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L;
  const piece = (s0: number, s1: number, y0: number, y1: number) => {
    if (s1 - s0 < 0.05 || y1 - y0 < 0.05) return;
    const cx = ax + ux * (s0 + s1) / 2, cz = az + uz * (s0 + s1) / 2, alongX = Math.abs(ux) > 0.5;
    out.push(tagged(box(cx, cz, alongX ? s1 - s0 : t, alongX ? t : s1 - s0, base + y1, tag, 0, base + y0), grp));
  };
  const ops = [...open].sort((a, b) => a.at - b.at);
  let s = 0;
  for (const o of ops) {
    const s0 = Math.max(0, o.at - o.w / 2), s1 = Math.min(L, o.at + o.w / 2);
    piece(s, s0, 0, H);
    const y0 = o.y0 ?? (o.kind === 'window' ? 1.0 : 0), y1 = o.y1 ?? (o.kind === 'window' ? 2.0 : 2.2);
    piece(s0, s1, 0, y0); piece(s0, s1, Math.min(H, y1), H);
    s = s1;
  }
  piece(s, L, 0, H);
}

/** a building on the rect, walls on its edges (inside the rect), roof and upper floors */
export function house(r: Rect4, o: HouseOpts): Obstacle[] {
  const grp = 'house' + ++grpN, t = o.t ?? 0.3, H = o.H, tag = o.wallTag ?? 'wall', out: Obstacle[] = [];
  const open = o.open ?? [], on = (s: Side) => open.filter((p) => p.side === s);
  const h = t / 2;
  wall(out, r.x0, r.z0 + h, r.x1, r.z0 + h, 0, H, t, on('n'), tag, grp);
  wall(out, r.x0, r.z1 - h, r.x1, r.z1 - h, 0, H, t, on('s'), tag, grp);
  // side walls fit between the long ones
  wall(out, r.x0 + h, r.z0 + t, r.x0 + h, r.z1 - t, 0, H, t, on('w').map((p) => ({ ...p, at: p.at - t })), tag, grp);
  wall(out, r.x1 - h, r.z0 + t, r.x1 - h, r.z1 - t, 0, H, t, on('e').map((p) => ({ ...p, at: p.at - t })), tag, grp);
  for (const f of o.floors ?? []) for (const p of cut(f, o.holes ?? [])) out.push(slab(p, f.y - 0.2, f.y, 'floor', grp));
  const roof = o.roof ?? 'flat';
  if (roof !== 'none') for (const p of cut(r, o.roofHoles ?? [])) out.push(slab(p, H, H + 0.25, roof === 'flat' ? 'roof' : 'peak', grp));
  if (roof === 'flat') {
    // knee-high parapet on the roof edges
    const gaps = (s: Side) => (o.roofGaps ?? []).filter((g) => g.side === s).map((g) => ({ ...g, kind: 'door' as const, y0: 0, y1: 9 }));
    const top = H + 0.25, ph = 0.8, pt = 0.25, q = pt / 2;
    wall(out, r.x0, r.z0 + q, r.x1, r.z0 + q, top, ph, pt, gaps('n'), 'parapet', grp);
    wall(out, r.x0, r.z1 - q, r.x1, r.z1 - q, top, ph, pt, gaps('s'), 'parapet', grp);
    wall(out, r.x0 + q, r.z0 + pt, r.x0 + q, r.z1 - pt, top, ph, pt, gaps('w').map((g) => ({ ...g, at: g.at - pt })), 'parapet', grp);
    wall(out, r.x1 - q, r.z0 + pt, r.x1 - q, r.z1 - pt, top, ph, pt, gaps('e').map((g) => ({ ...g, at: g.at - pt })), 'parapet', grp);
  }
  return out;
}

/**
 * straight stairs: the first step starts at (x, z) and they climb towards `dir` (n = -z, s = +z, w = -x, e = +x),
 * `w` wide, from height `from` to `to`, solid underneath down to `base` (the ground unless they sit on a floor)
 */
export function stairs(x: number, z: number, dir: Side, w: number, from: number, to: number, base = 0, run = 0.45, tag = 'stair'): Obstacle[] {
  const n = Math.max(1, Math.ceil((to - from) / 0.3 - 1e-6)), rise = (to - from) / n, grp = 'stair' + ++grpN;
  const dx = dir === 'e' ? 1 : dir === 'w' ? -1 : 0, dz = dir === 's' ? 1 : dir === 'n' ? -1 : 0;
  const out: Obstacle[] = [];
  for (let i = 0; i < n; i++) {
    const cx = x + dx * run * (i + 0.5), cz = z + dz * run * (i + 0.5);
    out.push(tagged(box(cx, cz, dx ? run : w, dx ? w : run, from + rise * (i + 1), tag, 0, base), grp));
  }
  return out;
}
/** where stairs made with the same arguments end (the far edge of the top step) */
export function stairsEnd(x: number, z: number, dir: Side, from: number, to: number, run = 0.45): [number, number] {
  const n = Math.max(1, Math.ceil((to - from) / 0.3 - 1e-6)), L = n * run;
  return [x + (dir === 'e' ? L : dir === 'w' ? -L : 0), z + (dir === 's' ? L : dir === 'n' ? -L : 0)];
}

/** a walkway slab (bridge, balcony, deck) with knee rails on the given sides */
export function deck(r: Rect4, top: number, rails: Side[] = [], tag = 'bridge', thick = 0.25): Obstacle[] {
  const grp = tag + ++grpN, out: Obstacle[] = [slab(r, top - thick, top, tag, grp)];
  const pt = 0.15;
  for (const s of rails) {
    const rr = s === 'n' ? { ...r, z1: r.z0 + pt } : s === 's' ? { ...r, z0: r.z1 - pt } : s === 'w' ? { ...r, x1: r.x0 + pt } : { ...r, x0: r.x1 - pt };
    out.push(slab(rr, top, top + 0.9, 'rail', grp));
  }
  return out;
}

/** posts under a deck or a roof */
export function posts(pts: [number, number][], h: number, r = 0.18, tag = 'post'): Obstacle[] {
  return pts.map(([x, z]) => cyl(x, z, r, h, tag));
}

/** a fence line from a to b with gaps [from, to] measured along it */
export function fence(ax: number, az: number, bx: number, bz: number, gaps: [number, number][] = [], h = 1.1, tag = 'fence'): Obstacle[] {
  const out: Obstacle[] = [], grp = 'fence' + ++grpN;
  wall(out, ax, az, bx, bz, 0, h, 0.25, gaps.map(([a, b]) => ({ side: 'n', at: (a + b) / 2, w: b - a, y0: 0, y1: 9 })), tag, grp);
  return out;
}
