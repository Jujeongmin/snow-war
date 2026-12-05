// Buildings, stairs, bridges and fences. The simulation describes them as plain boxes tagged with a group id; here
// every group is dressed as one thing: walls with an outside and an inside, cased door and window openings, plank
// floors, beamed ceilings, snowy flat roofs with parapets, pitched roofs above their slab, real steps. Every drawn
// face is a face of a collision box (or sits a few centimetres proud of one), so what you see is what you hit.
// Pieces that can hide the player carry a cut-away slot (roof / upper floor) the arena fades when asked to.
import * as THREE from 'three';
import type { Box, Obstacle } from '../sim/map.ts';
import { T, G, P, MAT, Kit, lerpC, hdr, strand, BULBS, torus } from './arenakit.ts';
import type { Ctx, Face, Fx } from './arenakit.ts';

type Side = 'n' | 's' | 'w' | 'e';
export interface HouseInfo {
  grp: string; tag: string; x0: number; x1: number; z0: number; z1: number;
  /** wall height: the roof slab starts here */
  H: number; roof: 'flat' | 'peak' | 'none';
  /** cut-away slots (indices into the arena's uCut uniform) */
  roofSlot: number; floorSlot: number;
  /** underside of the upper floor (Infinity if there is none) and the part of the footprint it covers */
  floorY: number; floorRect: { x0: number; x1: number; z0: number; z1: number } | null;
  /** where the room lantern hangs (the arena parks its one interior light here) */
  lamp: THREE.Vector3;
}
export interface Structures { houses: HouseInfo[]; handled: Set<Obstacle> }

interface Style {
  ext: number; extMat: number; int: number; intMat: number; trim: number; roof: number; floor: number; floorMat: number;
  plinth: number | null; frame: number | null; pitch: number; door: number; lights: boolean; chimney: boolean;
}
const STYLES: Record<string, Style> = {
  barn: { ext: 0x8c3226, extMat: MAT.planks, int: 0x8f6a45, intMat: MAT.planks, trim: 0xe6dcc6, roof: 0x3a3f4c, floor: 0x7a6248, floorMat: MAT.floor, plinth: 0x5e5a62, frame: null, pitch: 0.62, door: 0x6e241c, lights: true, chimney: false },
  wall: { ext: 0x7d6446, extMat: MAT.planks, int: 0x94714a, intMat: MAT.planks, trim: 0x4a3524, roof: 0x4a3a30, floor: 0x7d6347, floorMat: MAT.floor, plinth: null, frame: null, pitch: 0.5, door: 0x4a3524, lights: false, chimney: false },
  house: { ext: 0xd8c6a0, extMat: MAT.plaster, int: 0xc9b48c, intMat: MAT.plaster, trim: 0x4a3122, roof: 0x6a2e28, floor: 0x8a6440, floorMat: MAT.floor, plinth: 0x625d66, frame: 0x4a3122, pitch: 0.6, door: 0x23492f, lights: true, chimney: true },
  church: { ext: 0x8f8c95, extMat: MAT.stone, int: 0xa39d96, intMat: MAT.stone, trim: 0x5d5964, roof: 0x2e3b4a, floor: 0x77737c, floorMat: MAT.stone, plinth: 0x56525c, frame: null, pitch: 0.95, door: 0x4d2a1c, lights: false, chimney: false },
  lodge: { ext: 0x7c5030, extMat: MAT.logs, int: 0x9a6c42, intMat: MAT.logs, trim: 0x3d281a, roof: 0x4d2e24, floor: 0x86603c, floorMat: MAT.floor, plinth: 0x5e5a62, frame: null, pitch: 0.6, door: 0x7a1f1f, lights: true, chimney: true },
  cabin: { ext: 0x6b4529, extMat: MAT.logs, int: 0x8f6540, intMat: MAT.logs, trim: 0x35241a, roof: 0x2f4a3d, floor: 0x80593a, floorMat: MAT.floor, plinth: null, frame: null, pitch: 0.6, door: 0x2c4a34, lights: true, chimney: true },
  hut: { ext: 0x9c3b2e, extMat: MAT.siding, int: 0x9a7650, intMat: MAT.planks, trim: 0xe9e2d2, roof: 0x3b3f4a, floor: 0x86663f, floorMat: MAT.floor, plinth: null, frame: null, pitch: 0.55, door: 0x3a2a20, lights: false, chimney: false },
  boathouse: { ext: 0x4d6a7c, extMat: MAT.planks, int: 0x8d7252, intMat: MAT.planks, trim: 0xe9e2d2, roof: 0x3a3f4c, floor: 0x7f6648, floorMat: MAT.floor, plinth: null, frame: null, pitch: 0.5, door: 0x2f4656, lights: true, chimney: false },
};
// plastered houses and painted huts come in several colours
const HOUSE_EXT = [0xd8c6a0, 0xb9563c, 0x5f8284, 0xcf9a55, 0x8b6f8f];
const HUT_EXT = [0x9c3b2e, 0x2f6f7a, 0xc8952e];
const WALL_TAGS = new Set(Object.keys(STYLES));
const WOOD = 0x7a5232, WOOD_DARK = 0x4b3120, SNOW_STEP = 0xdfe7f4;
const LIT_WALL = 0.5, LIT_FLOOR = 0.62, LIT_CEIL = 0.42;

const near = (a: number, b: number, e = 0.012) => Math.abs(a - b) < e;

export function buildStructures(ctx: Ctx): Structures {
  const groups = new Map<string, Box[]>(), handled = new Set<Obstacle>();
  for (const o of ctx.map.obstacles) {
    if (o.kind !== 'box' || !o.grp) continue;
    let l = groups.get(o.grp); if (!l) groups.set(o.grp, (l = []));
    l.push(o); handled.add(o);
  }
  const K = new Kit(ctx.B, new THREE.Matrix4(), { cone: 1 });
  const houses: HouseInfo[] = [];
  const stairGroups: Box[][] = [];
  let nHouse = 0, nHut = 0;
  for (const [grp, l] of groups) {
    if (l.some((b) => WALL_TAGS.has(b.tag))) {
      if (houses.length >= 15) continue;
      const tag = l.find((b) => WALL_TAGS.has(b.tag))!.tag;
      const st = { ...STYLES[tag] };
      if (tag === 'house') { st.ext = HOUSE_EXT[nHouse % HOUSE_EXT.length]; st.roof = [0x6a2e28, 0x3a3f4c, 0x4d3a2e][nHouse % 3]; st.door = [0x23492f, 0x7a1f1f, 0x2b3f63][nHouse % 3]; nHouse++; }
      if (tag === 'hut') { st.ext = HUT_EXT[nHut % HUT_EXT.length]; nHut++; }
      houses.push(house(ctx, K, grp, tag, l, st, houses.length));
    } else if (l[0].tag === 'stair') stairGroups.push(l);
    else if (l[0].tag === 'fence') fenceLine(ctx, K, l);
    else deck(ctx, K, l);
  }
  for (const l of stairGroups) stairs(ctx, K, l, houses);
  for (const h of houses) lantern(ctx, K, h, stairGroups);
  return { houses, handled };
}

// ------------------------------------------------------------------------------------------------------------------

function house(ctx: Ctx, K0: Kit, grp: string, tag: string, l: Box[], st: Style, index: number): HouseInfo {
  const walls = l.filter((b) => b.tag === tag);
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, H = 0, t = 1e9;
  for (const b of walls) { x0 = Math.min(x0, b.x - b.hw); x1 = Math.max(x1, b.x + b.hw); z0 = Math.min(z0, b.z - b.hd); z1 = Math.max(z1, b.z + b.hd); H = Math.max(H, b.h); t = Math.min(t, b.hw * 2, b.hd * 2); }
  const floors = l.filter((b) => b.tag === 'floor'), roofs = l.filter((b) => b.tag === 'roof'), peaks = l.filter((b) => b.tag === 'peak'), parapets = l.filter((b) => b.tag === 'parapet');
  const roofSlot = 1 + index * 2, floorSlot = 2 + index * 2;
  const roofKind: HouseInfo['roof'] = roofs.length ? 'flat' : peaks.length ? 'peak' : 'none';
  const K = K0, KR = K0.w({ slot: roofSlot }), KF = K0.w({ slot: floorSlot });
  const ext: Face = { c: st.ext, mat: st.extMat }, int: Face = { c: st.int, mat: st.intMat, lit: LIT_WALL }, rev: Face = { c: st.trim, lit: 0.2 };
  const sideOf = (b: Box): Side => near(b.z, z0 + t / 2) && b.hd * 2 < t + 0.01 ? 'n' : near(b.z, z1 - t / 2) && b.hd * 2 < t + 0.01 ? 's' : near(b.x, x0 + t / 2) ? 'w' : 'e';
  /** a box given along a side (s from the side's start), in height, and outwards from the wall's outer face */
  const sb = (side: Side, s0: number, s1: number, y0: number, y1: number, d0: number, d1: number): [number, number, number, number, number, number] =>
    side === 'n' ? [x0 + s0, x0 + s1, y0, y1, z0 - d1, z0 - d0] : side === 's' ? [x0 + s0, x0 + s1, y0, y1, z1 + d0, z1 + d1]
      : side === 'w' ? [x0 - d1, x0 - d0, y0, y1, z0 + s0, z0 + s1] : [x1 + d0, x1 + d1, y0, y1, z0 + s0, z0 + s1];
  const sLen = (side: Side) => (side === 'n' || side === 's' ? x1 - x0 : z1 - z0);

  // ---- walls ----
  interface Col { s0: number; s1: number; low: number; high: number }
  const cols: Record<Side, Col[]> = { n: [], s: [], w: [], e: [] };
  const floorLevels = [...new Set(floors.map((f) => +f.h.toFixed(2)))];
  for (const b of walls) {
    const side = sideOf(b), bx0 = b.x - b.hw, bx1 = b.x + b.hw, bz0 = b.z - b.hd, bz1 = b.z + b.hd;
    const full = b.y0 < 0.01 && b.h > H - 0.01;
    const top: Face | null = b.h < H - 0.01 ? rev : roofKind === 'none' ? { c: P.snow } : null, bot: Face | null = b.y0 > 0.01 ? rev : null;
    const alongX = side === 'n' || side === 's';
    const endA: Face | null = alongX ? (near(bx0, x0) ? ext : rev) : (near(bz0, z0 + t) ? null : rev);
    const endB: Face | null = alongX ? (near(bx1, x1) ? ext : rev) : (near(bz1, z1 - t) ? null : rev);
    K.faces('std', bx0, bx1, b.y0, b.h, bz0, bz1, {
      nz: side === 'n' ? ext : side === 's' ? int : endA, pz: side === 's' ? ext : side === 'n' ? int : endB,
      nx: side === 'w' ? ext : side === 'e' ? int : endA, px: side === 'e' ? ext : side === 'w' ? int : endB,
      py: top, ny: bot,
    });
    const s0 = alongX ? bx0 - x0 : bz0 - z0, s1 = alongX ? bx1 - x0 : bz1 - z0;
    if (!full) {
      let c = cols[side].find((q) => near(q.s0, s0) && near(q.s1, s1));
      if (!c) cols[side].push((c = { s0, s1, low: 0, high: H }));
      if (b.y0 < 0.01) c.low = Math.max(c.low, b.h); else c.high = Math.min(c.high, b.y0);
    }
    // stone plinth along the foot of the wall
    if (st.plinth !== null && b.y0 < 0.01) {
      const a = alongX && near(bx0, x0) ? s0 - 0.03 : s0, bb = alongX && near(bx1, x1) ? s1 + 0.03 : s1, pl: Face = { c: st.plinth, mat: MAT.stone };
      const [px0, px1, py0, py1, pz0, pz1] = sb(side, a, bb, -0.3, Math.min(0.34, b.h), 0, 0.03);
      K.faces('std', px0, px1, py0, py1, pz0, pz1, { px: pl, nx: pl, pz: pl, nz: pl, py: { c: lerpC(st.plinth, P.snow, 0.55) } });
    }
    // timber frame: rails at each storey and under the eaves, studs on the long panels
    if (st.frame !== null) {
      const bands: [number, number][] = [[H - 0.2, H], ...floorLevels.map((y): [number, number] => [y - 0.2, y])];
      for (const [ya, yb] of bands) if (b.y0 <= ya + 0.001 && b.h >= yb - 0.001) K.bx('std', ...sb(side, s0, s1, ya, yb, -0.01, 0.025), st.frame);
      if (full && s1 - s0 > 1.5) {
        const n = Math.round((s1 - s0) / 1.3);
        for (let i = 1; i < n; i++) { const s = s0 + ((s1 - s0) * i) / n; K.bx('std', ...sb(side, s - 0.07, s + 0.07, 0.34, H - 0.2, -0.01, 0.025), st.frame); }
      }
    }
  }
  if (st.frame !== null) {
    // corner posts
    for (const cx of [x0, x1]) for (const cz of [z0, z1]) {
      const ax = cx === x0 ? cx - 0.03 : cx - 0.2, az = cz === z0 ? cz - 0.03 : cz - 0.2;
      K.bx('std', ax, ax + 0.23, 0.3, H, az, az + 0.23, st.frame);
    }
  }

  // ---- openings: casing outside and inside, sills, door lamps and door leaves ----
  const KL = K.w({ lit: 0.3 });
  for (const side of ['n', 's', 'w', 'e'] as Side[]) {
    const L = sLen(side), list = cols[side].sort((a, b) => a.s0 - b.s0);
    list.forEach((c, ci) => {
      const cw = 0.11, a = Math.max(0.02, c.s0 - cw), b = Math.min(L - 0.02, c.s1 + cw), y0 = c.low, y1 = c.high;
      const isDoor = y0 < 0.01 || floorLevels.some((f) => near(f, y0, 0.05));
      const topBoard = y1 < H - 0.01;
      // outside
      K.bx('std', ...sb(side, a, c.s0, y0, y1 + (topBoard ? cw : 0), -0.01, 0.035), st.trim);
      K.bx('std', ...sb(side, c.s1, b, y0, y1 + (topBoard ? cw : 0), -0.01, 0.035), st.trim);
      if (topBoard) K.bx('std', ...sb(side, c.s0, c.s1, y1, y1 + cw, -0.01, 0.035), st.trim);
      // inside
      KL.bx('std', ...sb(side, a, c.s0, y0, y1 + (topBoard ? cw : 0), -t - 0.02, -t + 0.01), st.trim);
      KL.bx('std', ...sb(side, c.s1, b, y0, y1 + (topBoard ? cw : 0), -t - 0.02, -t + 0.01), st.trim);
      if (topBoard) KL.bx('std', ...sb(side, c.s0, c.s1, y1, y1 + cw, -t - 0.02, -t + 0.01), st.trim);
      if (!isDoor) {
        // sill with snow on it
        K.bx('std', ...sb(side, a - 0.04, b + 0.04, y0 - 0.07, y0, -0.01, 0.1), st.trim);
        const [qx0, qx1, , , qz0, qz1] = sb(side, a - 0.02, b + 0.02, 0, 0, 0.005, 0.1);
        K.rbox('snow', (qx0 + qx1) / 2, y0 + 0.02, (qz0 + qz1) / 2, qx1 - qx0, 0.07, qz1 - qz0, 0.03, P.snow);
      } else if (y0 < 0.01) {
        const w = c.s1 - c.s0, mid = (c.s0 + c.s1) / 2;
        // a lamp over the door
        if (topBoard && y1 + 0.5 < H) {
          const [lx0, lx1, , , lz0, lz1] = sb(side, mid - 0.05, mid + 0.05, 0, 0, 0.03, 0.2);
          const lx = (lx0 + lx1) / 2, lz = (lz0 + lz1) / 2, ly = y1 + 0.34;
          K.bx('std', ...sb(side, mid - 0.025, mid + 0.025, ly + 0.08, ly + 0.13, 0, 0.16), P.iron);
          const [gx0, gx1, , , gz0, gz1] = sb(side, mid - 0.07, mid + 0.07, 0, 0, 0.08, 0.22);
          K.cyl('glow', G.cyl6, (gx0 + gx1) / 2, ly - 0.1, (gz0 + gz1) / 2, ly + 0.08, 0.07, hdr(1.6, 1.0, 0.45));
          K.g('std', G.cone6, T((gx0 + gx1) / 2, ly + 0.11, (gz0 + gz1) / 2, 0, 0.11, 0.08, 0.11), P.iron);
          ctx.halos.push({ p: new THREE.Vector3(lx, ly, lz), size: 1.0, c: hdr(1.0, 0.6, 0.25) });
          const [ox0, ox1, , , oz0, oz1] = sb(side, mid - 0.1, mid + 0.1, 0, 0, 1.0, 1.2);
          ctx.pools.push([(ox0 + ox1) / 2, (oz0 + oz1) / 2, 2.2, 0.6]);
        }
        // the door leaf, swung open flat against the wall if there is room for it
        if (w <= 1.7) {
          const prev = list[ci - 1], next = list[ci + 1];
          const right = c.s1 + 0.14 + w < Math.min(L - 0.25, next ? next.s0 - 0.2 : 1e9), left = c.s0 - 0.14 - w > Math.max(0.25, prev ? prev.s1 + 0.2 : -1e9);
          if (right || left) {
            const d0 = right ? c.s1 + 0.14 : c.s0 - 0.14 - w, d1 = d0 + w;
            K.w({ mat: MAT.planks }).bx('std', ...sb(side, d0, d1, 0.04, y1 - 0.02, 0.03, 0.085), st.door);
            for (const hy of [0.45, y1 - 0.45]) K.bx('std', ...sb(side, d0, d1, hy - 0.04, hy + 0.04, 0.085, 0.1), P.iron);
            K.bx('gloss', ...sb(side, right ? d1 - 0.16 : d0 + 0.08, right ? d1 - 0.08 : d0 + 0.16, 1.0, 1.08, 0.085, 0.13), P.gold);
          }
        }
        // a doorstep outside
        K.w({ mat: MAT.stone }).bx('std', ...sb(side, c.s0 - 0.1, c.s1 + 0.1, -0.2, 0.05, 0.0, 0.34), 0x77737c);
      }
    });
  }

  // ---- ground floor ----
  K.faces('std', x0 + 0.012, x1 - 0.012, -0.1, 0.03, z0 + 0.012, z1 - 0.012, { py: { c: st.floor, mat: st.floorMat, lit: LIT_FLOOR } });

  // ---- upper floors with beams underneath ----
  const alongX = x1 - x0 >= z1 - z0; // beams span the short way
  const ix0 = x0 + t, ix1 = x1 - t, iz0 = z0 + t, iz1 = z1 - t;
  const beams = (KB: Kit, r: { x0: number; x1: number; z0: number; z1: number }, yTop: number, c: number) => {
    const from = alongX ? ix0 : iz0, to = alongX ? ix1 : iz1, n = Math.max(2, Math.round((to - from) / 1.3));
    for (let i = 1; i < n; i++) {
      const u = from + ((to - from) * i) / n;
      const a0 = Math.max(alongX ? r.z0 : r.x0, alongX ? iz0 : ix0), a1 = Math.min(alongX ? r.z1 : r.x1, alongX ? iz1 : ix1);
      if (u - 0.08 < (alongX ? r.x0 : r.z0) || u + 0.08 > (alongX ? r.x1 : r.z1) || a1 - a0 < 0.2) continue;
      if (alongX) KB.bx('std', u - 0.07, u + 0.07, yTop - 0.15, yTop + 0.01, a0, a1, c); else KB.bx('std', a0, a1, yTop - 0.15, yTop + 0.01, u - 0.07, u + 0.07, c);
    }
  };
  let floorY = Infinity, floorRect: HouseInfo['floorRect'] = null;
  for (const f of floors) {
    const r = { x0: Math.max(f.x - f.hw, x0 + 0.012), x1: Math.min(f.x + f.hw, x1 - 0.012), z0: Math.max(f.z - f.hd, z0 + 0.012), z1: Math.min(f.z + f.hd, z1 - 0.012) };
    const edge: Face = { c: WOOD_DARK, lit: 0.3 };
    KF.faces('std', r.x0, r.x1, f.y0, f.h, r.z0, r.z1, { py: { c: st.floor, mat: st.floorMat, lit: LIT_FLOOR }, ny: { c: lerpC(st.int, 0x000000, 0.25), mat: MAT.floor, lit: LIT_CEIL }, px: edge, nx: edge, pz: edge, nz: edge });
    beams(KF.w({ lit: 0.3 }), r, f.y0, WOOD_DARK);
    floorY = Math.min(floorY, f.y0);
    floorRect = floorRect ? { x0: Math.min(floorRect.x0, r.x0), x1: Math.max(floorRect.x1, r.x1), z0: Math.min(floorRect.z0, r.z0), z1: Math.max(floorRect.z1, r.z1) } : { ...r };
  }

  // ---- roof ----
  const cornice: Face = { c: lerpC(st.trim, st.ext, 0.25) }, ceil: Face = { c: lerpC(st.int, 0x000000, 0.2), mat: MAT.floor, lit: LIT_CEIL };
  for (const r of [...roofs, ...peaks]) {
    const rx0 = r.x - r.hw, rx1 = r.x + r.hw, rz0 = r.z - r.hd, rz1 = r.z + r.hd;
    KR.faces('std', rx0, rx1, r.y0, r.h, rz0, rz1, { ny: ceil, px: cornice, nx: cornice, pz: cornice, nz: cornice });
    if (r.tag === 'roof') KR.faces('snow', rx0, rx1, r.y0, r.h, rz0, rz1, { py: { c: P.snow } });
    beams(KR.w({ lit: 0.3 }), { x0: rx0, x1: rx1, z0: rz0, z1: rz1 }, r.y0, WOOD_DARK);
  }
  for (const p of parapets) {
    const px0 = p.x - p.hw, px1 = p.x + p.hw, pz0 = p.z - p.hd, pz1 = p.z + p.hd;
    KR.faces('std', px0, px1, p.y0, p.h, pz0, pz1, { px: ext, nx: ext, pz: ext, nz: ext });
    KR.faces('snow', px0, px1, p.h - 0.02, p.h, pz0, pz1, { py: { c: P.snow } });
    KR.rbox('snow', p.x, p.h + 0.025, p.z, p.hw * 2 - 0.02, 0.09, p.hd * 2 - 0.02, 0.04, P.snow);
  }
  if (roofKind === 'flat' && st.lights && parapets.length) {
    // a string of bulbs along the parapet that faces the middle of the map
    const side: Side = Math.abs((z0 + z1) / 2) > Math.abs((x0 + x1) / 2) * 0.7 ? ((z0 + z1) / 2 < 0 ? 's' : 'n') : ((x0 + x1) / 2 < 0 ? 'e' : 'w');
    const [ax, bx, , , az, bz] = sb(side, 0.2, sLen(side) - 0.2, 0, 0, 0.05, 0.05), y = H + 0.18;
    const alongSide = side === 'n' || side === 's';
    strand(ctx, new THREE.Vector3(ax, y, alongSide ? (az + bz) / 2 : az), new THREE.Vector3(alongSide ? bx : (ax + bx) / 2, y, alongSide ? (az + bz) / 2 : bz), 0.16, 0.3, index % 2 ? BULBS : null, 0.045, 0.55, { slot: roofSlot, cone: 1 });
  }
  if (peaks.length) pitched(ctx, KR, st, tag, x0, x1, z0, z1, H + 0.25, index, roofSlot);

  return { grp, tag, x0, x1, z0, z1, H, roof: roofKind, roofSlot, floorSlot, floorY, floorRect, lamp: new THREE.Vector3((x0 + x1) / 2, H - 0.5, (z0 + z1) / 2) };
}

/** a gable roof standing on the slab whose top is at y0 */
function pitched(ctx: Ctx, K0: Kit, st: Style, tag: string, x0: number, x1: number, z0: number, z1: number, y0: number, index: number, slot: number) {
  const turned = z1 - z0 > x1 - x0; // ridge along z
  const w = turned ? z1 - z0 : x1 - x0, d = turned ? x1 - x0 : z1 - z0;
  const K = K0.sub(T((x0 + x1) / 2, y0, (z0 + z1) / 2, turned ? Math.PI / 2 : 0));
  const rise = st.pitch * d / 2, ov = 0.32, th = 0.13, a = Math.atan2(rise, d / 2), slope = Math.hypot(d / 2, rise) * (1 + ov / (d / 2));
  // gable ends
  for (const sx of [-1, 1]) {
    const g = new THREE.BufferGeometry();
    const v = sx > 0 ? [w / 2, 0, d / 2, w / 2, 0, -d / 2, w / 2, rise, 0] : [-w / 2, 0, -d / 2, -w / 2, 0, d / 2, -w / 2, rise, 0];
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([sx, 0, 0, sx, 0, 0, sx, 0, 0], 3));
    K.w({ mat: st.extMat }).g('std', g, new THREE.Matrix4(), st.ext);
    // barge boards along the gable edge
    for (const s of [-1, 1]) K.box('std', sx * (w / 2 + ov - 0.04), rise / 2 + 0.02 - (rise * ov) / d, s * (d / 4 + ov / 2), 0.07, 0.16, slope, st.trim, 0, s * a);
    // a round attic window
    const r = Math.min(0.34, rise * 0.2);
    K.g('std', G.cyl12, T(sx * (w / 2 + 0.02), rise * 0.36, 0, 0, r + 0.07, 0.05, r + 0.07, 0, Math.PI / 2), st.trim);
    K.g('glow', G.cyl12, T(sx * (w / 2 + 0.03), rise * 0.36, 0, 0, r, 0.05, r, 0, Math.PI / 2), hdr(1.0, 0.6, 0.22));
  }
  const KS = K.w({ mat: MAT.shingle });
  for (const side of [1, -1]) {
    const dir = new THREE.Vector3(0, -Math.sin(a), side * Math.cos(a)), nrm = new THREE.Vector3(0, Math.cos(a), side * Math.sin(a));
    const c = new THREE.Vector3(0, rise, 0).addScaledVector(dir, slope / 2).addScaledVector(nrm, th / 2);
    KS.box('std', c.x, c.y, c.z, w + ov * 2, th, slope, st.roof, 0, side * a);
    const sc = c.clone().addScaledVector(nrm, th / 2 + 0.06);
    K.rbox('snow', sc.x, sc.y, sc.z, w + ov * 2 - 0.05, 0.16, slope - 0.04, 0.075, P.snow, 0, side * a);
    const e = new THREE.Vector3(0, rise, 0).addScaledVector(dir, slope).addScaledVector(nrm, th + 0.04);
    K.g('snow', G.cyl8, T(e.x, e.y, e.z, 0, 0.1, w + ov * 2 - 0.04, 0.1, 0, Math.PI / 2), P.snow);
    // icicles along the eaves
    if (!ctx.mobile) for (let x = -w / 2 - ov + 0.15; x < w / 2 + ov - 0.1; x += 0.24) {
      if (!ctx.R.chance(0.65)) continue;
      const L = ctx.R.range(0.08, 0.3);
      K.g('gloss', G.cone6, T(x, e.y - 0.1 - L / 2, e.z - side * 0.04, 0, 0.028, L, 0.028, Math.PI), P.icicle);
    }
    if (st.lights && (index + (side > 0 ? 0 : 1)) % 2 === 0) strand(ctx, K.pt(-w / 2 - ov + 0.1, e.y - 0.13, e.z), K.pt(w / 2 + ov - 0.1, e.y - 0.13, e.z), 0.2, 0.34, index % 3 ? BULBS : null, 0.045, 0.55, { slot, cone: 1 });
  }
  K.g('snow', G.cyl8, T(0, rise + th + 0.03, 0, 0, 0.13, w + ov * 2, 0.13, 0, Math.PI / 2), P.snow);
  if (st.chimney) {
    const cx = (index % 2 ? 1 : -1) * w * 0.27, cz = -d * 0.2, cy0 = rise * 0.45, cy1 = rise + 0.7;
    K.w({ mat: MAT.brick }).box('std', cx, (cy0 + cy1) / 2, cz, 0.6, cy1 - cy0, 0.6, P.brick);
    K.box('std', cx, cy1 + 0.04, cz, 0.72, 0.08, 0.72, P.stoneDark);
    K.rbox('snow', cx, cy1 + 0.12, cz, 0.68, 0.12, 0.68, 0.05, P.snow);
  }
  if (tag === 'church') {
    // a bell turret with a spire on the west end of the ridge
    const tx = -w / 2 + 1.1, ty = rise * 0.55;
    K.w({ mat: MAT.stone }).box('std', tx, ty + 1.2, 0, 1.5, 2.4 + rise * 0.45, 1.5, st.ext);
    const top = ty + 2.4 + rise * 0.225;
    K.box('std', tx, top + 0.06, 0, 1.75, 0.12, 1.75, st.trim);
    for (const [fx, fz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) K.box('glow', tx + fx * 0.755, top - 0.75, fz * 0.755, fx ? 0.02 : 0.42, 0.8, fz ? 0.02 : 0.42, hdr(1.1, 0.75, 0.32));
    K.w({ mat: MAT.shingle }).g('std', G.cone8, T(tx, top + 0.12 + 1.6, 0, Math.PI / 8, 1.2, 3.2, 1.2), st.roof);
    K.g('snow', G.cone8, T(tx, top + 0.12 + 2.5, 0, Math.PI / 8, 0.56, 1.5, 0.56), P.snow);
    K.box('gloss', tx, top + 3.75, 0, 0.07, 0.75, 0.07, P.gold); K.box('gloss', tx, top + 3.85, 0, 0.07, 0.07, 0.42, P.gold);
    ctx.halos.push({ p: K.pt(tx, top - 0.7, 0), size: 3.2, c: hdr(0.5, 0.36, 0.18) });
  }
  if (tag === 'barn') {
    // a wreath on the gable that looks at the yard
    const sx = (x0 + x1) / 2 < 0 ? 1 : -1, gx = (turned ? 0 : sx) * (w / 2 + 0.06);
    if (!turned) { K.g('std', torus(0.5, 0.13, 6, 18), T(gx, rise * 0.36, 0, Math.PI / 2), P.needle); K.box('std', gx + sx * 0.05, rise * 0.36 - 0.5, 0, 0.05, 0.22, 0.3, 0xc4161c); }
  }
}

/** the room lantern: hangs where the ceiling is highest and nothing stands underneath */
function lantern(ctx: Ctx, K0: Kit, h: HouseInfo, stairGroups: Box[][]) {
  const t = 0.3;
  const blocked = (x: number, z: number) => stairGroups.some((l) => l.some((b) => Math.abs(x - b.x) < b.hw + 0.5 && Math.abs(z - b.z) < b.hd + 0.5));
  const underFloor = (x: number, z: number) => !!h.floorRect && h.floorY < Infinity && ctx.map.obstacles.some((o) => o.kind === 'box' && o.grp === h.grp && o.tag === 'floor' && Math.abs(x - o.x) < o.hw && Math.abs(z - o.z) < o.hd);
  const hang = (wantFloor: boolean, slot: number, ceilY: number, fy: number) => {
    let best: [number, number] | null = null, bd = 1e9;
    const cx = (h.x0 + h.x1) / 2, cz = (h.z0 + h.z1) / 2;
    for (let i = 1; i < 8; i++) for (let j = 1; j < 8; j++) {
      const x = h.x0 + t + ((h.x1 - h.x0 - 2 * t) * i) / 8, z = h.z0 + t + ((h.z1 - h.z0 - 2 * t) * j) / 8;
      if (underFloor(x, z) !== wantFloor || (wantFloor && blocked(x, z))) continue;
      // keep clear of the edge of a loft
      if (underFloor(x + 0.8, z) !== wantFloor || underFloor(x - 0.8, z) !== wantFloor || underFloor(x, z + 0.8) !== wantFloor || underFloor(x, z - 0.8) !== wantFloor) continue;
      const d = Math.hypot(x - cx, z - cz); if (d < bd) { bd = d; best = [x, z]; }
    }
    if (!best) return null;
    const [x, z] = best, drop = Math.max(0.18, Math.min(0.55, ceilY - 2.45)), y = ceilY - drop;
    const K = K0.w({ slot });
    K.bx('std', x - 0.012, x + 0.012, y + 0.14, ceilY, z - 0.012, z + 0.012, P.iron);
    K.g('std', G.cone6, T(x, y + 0.1, z, 0, 0.17, 0.1, 0.17), P.iron);
    K.cyl('glow', G.cyl6, x, y - 0.14, z, y + 0.06, 0.1, hdr(1.7, 1.1, 0.5));
    K.cyl('std', G.cyl6, x, y - 0.18, z, y - 0.14, 0.12, P.iron);
    ctx.halos.push({ p: new THREE.Vector3(x, y - 0.04, z), size: 1.7, c: hdr(1.0, 0.62, 0.28) });
    // a rug under the lantern
    if (fy < 0.1 && (h.tag === 'house' || h.tag === 'lodge' || h.tag === 'cabin') && !blocked(x, z)) {
      const rw = Math.min(2.6, h.x1 - h.x0 - 2.4), rd = Math.min(1.8, h.z1 - h.z0 - 2.4);
      if (rw > 1 && rd > 0.8) {
        K0.faces('std', x - rw / 2, x + rw / 2, 0, 0.045, z - rd / 2, z + rd / 2, { py: { c: 0x7a1f24, lit: LIT_FLOOR } });
        K0.faces('std', x - rw / 2 + 0.14, x + rw / 2 - 0.14, 0, 0.053, z - rd / 2 + 0.14, z + rd / 2 - 0.14, { py: { c: 0xb8923e, lit: LIT_FLOOR } });
        K0.faces('std', x - rw / 2 + 0.2, x + rw / 2 - 0.2, 0, 0.061, z - rd / 2 + 0.2, z + rd / 2 - 0.2, { py: { c: 0x8c2a2c, lit: LIT_FLOOR } });
      }
    }
    return new THREE.Vector3(x, y - 0.1, z);
  };
  const top = hang(false, h.roofSlot, h.H, h.floorRect && h.floorRect.x1 - h.floorRect.x0 > h.x1 - h.x0 - 0.1 && h.floorRect.z1 - h.floorRect.z0 > h.z1 - h.z0 - 0.1 ? 1 : 0);
  const low = h.floorY < Infinity ? hang(true, h.floorSlot, h.floorY, 0) : null;
  // a building whose upper floor covers everything still wants its upper lantern: hang it over the floor
  let up = top;
  if (!top && h.floorY < Infinity) {
    const x = (h.x0 + h.x1) / 2, z = (h.z0 + h.z1) / 2, y = h.H - 0.5, K = K0.w({ slot: h.roofSlot });
    K.bx('std', x - 0.012, x + 0.012, y + 0.14, h.H, z - 0.012, z + 0.012, P.iron);
    K.g('std', G.cone6, T(x, y + 0.1, z, 0, 0.17, 0.1, 0.17), P.iron);
    K.cyl('glow', G.cyl6, x, y - 0.14, z, y + 0.06, 0.1, hdr(1.7, 1.1, 0.5));
    ctx.halos.push({ p: new THREE.Vector3(x, y - 0.04, z), size: 1.7, c: hdr(1.0, 0.62, 0.28) });
    up = new THREE.Vector3(x, y - 0.1, z);
  }
  h.lamp.copy(low ?? up ?? h.lamp);
  (h as HouseInfo & { lampUp?: THREE.Vector3 }).lampUp = up ?? undefined;
}

// ------------------------------------------------------------------------------------------------------------------

function stairs(ctx: Ctx, K0: Kit, l: Box[], houses: HouseInfo[]) {
  const steps = l.slice().sort((a, b) => a.h - b.h), n = steps.length;
  const f = steps[0], last = steps[n - 1];
  const inside = houses.find((h) => f.x > h.x0 && f.x < h.x1 && f.z > h.z0 && f.z < h.z1);
  let dx = 0, dz = 0;
  if (n > 1) { dx = Math.sign(Math.round((last.x - f.x) * 100)); dz = Math.sign(Math.round((last.z - f.z) * 100)); }
  else { if (f.hw < f.hd) dx = 1; else dz = 1; }
  const stone = !inside && ctx.plaza && Math.max(f.hw, f.hd) * 2 >= 2.9;
  const lit = inside ? 0.45 : 0;
  const side: Face = stone ? { c: 0x7b7780, mat: MAT.stone } : { c: inside ? 0x7d5936 : 0x6a4a30, mat: MAT.planks, lit };
  const tread: Face = inside ? { c: 0xa87c4e, mat: MAT.floor, lit } : stone ? { c: SNOW_STEP, mat: MAT.none } : { c: 0x9a7248, mat: MAT.snowyFloor };
  const riser: Face = stone ? { c: 0x65616b, mat: MAT.stone } : { c: inside ? 0x5e4028 : WOOD_DARK, lit };
  const K = K0;
  steps.forEach((s, i) => {
    const x0 = s.x - s.hw, x1 = s.x + s.hw, z0 = s.z - s.hd, z1 = s.z + s.hd, prev = i ? steps[i - 1].h : s.y0, end = i === n - 1;
    // the body: its two flanks
    K.faces('std', x0, x1, s.y0 - (s.y0 < 0.01 ? 0.25 : 0), s.h, z0, z1, dx ? { pz: side, nz: side } : { px: side, nx: side });
    // the tread and the riser up to it
    K.faces('std', x0, x1, prev, s.h, z0, z1, { py: tread, nx: dx > 0 ? riser : null, px: dx < 0 ? riser : null, nz: dz > 0 ? riser : null, pz: dz < 0 ? riser : null });
    // the back of the top step
    if (end) K.faces('std', x0, x1, s.y0 - (s.y0 < 0.01 ? 0.25 : 0), s.h, z0, z1, { px: dx > 0 ? side : null, nx: dx < 0 ? side : null, pz: dz > 0 ? side : null, nz: dz < 0 ? side : null, ny: s.y0 > 0.01 ? side : null });
    // a nosing board (inside) or a lip of snow (outside) on the front edge of the tread
    const nb = inside ? 'std' : 'snow', nc = inside ? 0xbf9460 : P.snow, e = 0.035;
    const KN = inside ? K.w({ lit }) : K;
    if (dx) KN.bx(nb, dx > 0 ? x0 - e : x1 - 0.1, dx > 0 ? x0 + 0.1 : x1 + e, s.h - 0.045, s.h + 0.012, z0 + 0.01, z1 - 0.01, nc);
    else KN.bx(nb, x0 + 0.01, x1 - 0.01, s.h - 0.045, s.h + 0.012, dz > 0 ? z0 - e : z1 - 0.1, dz > 0 ? z0 + 0.1 : z1 + e, nc);
  });
}

function deck(ctx: Ctx, K: Kit, l: Box[]) {
  for (const b of l) {
    const x0 = b.x - b.hw, x1 = b.x + b.hw, z0 = b.z - b.hd, z1 = b.z + b.hd;
    if (b.tag === 'rail') {
      const f: Face = { c: WOOD, mat: MAT.planks };
      K.faces('std', x0, x1, b.y0, b.h, z0, z1, { px: f, nx: f, pz: f, nz: f });
      // a cap rail with snow on it
      const thinX = b.hw < b.hd;
      K.bx('std', x0 - (thinX ? 0.03 : 0), x1 + (thinX ? 0.03 : 0), b.h - 0.07, b.h, z0 - (thinX ? 0 : 0.03), z1 + (thinX ? 0 : 0.03), WOOD_DARK);
      K.rbox('snow', b.x, b.h + 0.03, b.z, b.hw * 2 + (thinX ? 0.04 : -0.02), 0.09, b.hd * 2 + (thinX ? -0.02 : 0.04), 0.04, P.snow);
      continue;
    }
    const jetty = b.tag === 'jetty', sideF: Face = { c: jetty ? 0x5d4630 : WOOD_DARK, mat: MAT.planks };
    K.faces('std', x0, x1, b.y0 - (b.y0 < 0.01 ? 0.3 : 0), b.h, z0, z1, {
      py: { c: 0x9a7248, mat: MAT.snowyFloor }, ny: b.y0 > 0.01 ? { c: 0x5a3e28, mat: MAT.floor } : null, px: sideF, nx: sideF, pz: sideF, nz: sideF,
    });
    if (b.y0 > 0.01) {
      // joists under a raised deck (inside its thickness, so they add nothing to walk into)
      const alongX = b.hw > b.hd, L = (alongX ? b.hw : b.hd) * 2, n = Math.max(2, Math.round(L / 1.2));
      for (let i = 0; i <= n; i++) {
        const u = -L / 2 + 0.07 + ((L - 0.14) * i) / n;
        if (alongX) K.bx('std', b.x + u - 0.06, b.x + u + 0.06, b.y0 - 0.08, b.y0 + 0.01, z0 + 0.02, z1 - 0.02, WOOD_DARK);
        else K.bx('std', x0 + 0.02, x1 - 0.02, b.y0 - 0.08, b.y0 + 0.01, b.z + u - 0.06, b.z + u + 0.06, WOOD_DARK);
      }
    } else if (jetty) {
      // mooring piles at the corners, flush with the sides
      const alongX = b.hw > b.hd, L = (alongX ? b.hw : b.hd) * 2, n = Math.max(1, Math.round(L / 2));
      for (let i = 0; i <= n; i++) for (const s of [-1, 1]) {
        const u = -L / 2 + 0.14 + ((L - 0.28) * i) / n;
        const px = alongX ? b.x + u : b.x + s * (b.hw - 0.1), pz = alongX ? b.z + s * (b.hd - 0.1) : b.z + u;
        K.cyl('std', G.cyl8, px, -0.2, pz, b.h + 0.02, 0.13, 0x4a3524);
        K.g('snow', G.sph, T(px, b.h + 0.02, pz, 0, 0.12, 0.06, 0.12), P.snow);
      }
    }
  }
}

function fenceLine(ctx: Ctx, K: Kit, l: Box[]) {
  for (const b of l) {
    const x0 = b.x - b.hw, x1 = b.x + b.hw, z0 = b.z - b.hd, z1 = b.z + b.hd, alongX = b.hw > b.hd;
    const f: Face = { c: 0x7a5a3c, mat: MAT.planks };
    K.faces('std', x0, x1, -0.2, b.h, z0, z1, { px: f, nx: f, pz: f, nz: f, py: { c: P.snowShade } });
    K.rbox('snow', b.x, b.h + 0.03, b.z, b.hw * 2 - 0.02, 0.1, b.hd * 2 - 0.02, 0.045, P.snow);
    // posts and two rails, a few centimetres proud of the boards
    const L = (alongX ? b.hw : b.hd) * 2, n = Math.max(1, Math.round(L / 2.2));
    for (let i = 0; i <= n; i++) {
      const u = -L / 2 + 0.09 + ((L - 0.18) * i) / n, px = alongX ? b.x + u : b.x, pz = alongX ? b.z : b.z + u;
      K.bx('std', px - (alongX ? 0.09 : b.hw + 0.03), px + (alongX ? 0.09 : b.hw + 0.03), -0.2, b.h + 0.02, pz - (alongX ? b.hd + 0.03 : 0.09), pz + (alongX ? b.hd + 0.03 : 0.09), WOOD_DARK);
    }
    for (const y of [0.3, b.h - 0.28]) {
      if (alongX) K.bx('std', x0, x1, y - 0.05, y + 0.05, z0 - 0.02, z1 + 0.02, 0x5c412b);
      else K.bx('std', x0 - 0.02, x1 + 0.02, y - 0.05, y + 0.05, z0, z1, 0x5c412b);
    }
  }
}
