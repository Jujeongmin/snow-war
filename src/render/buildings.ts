// Buildings, stairs, bridges and fences. The simulation describes them as plain boxes tagged with a group id; here
// every group is dressed as one thing: walls with an outside and an inside, cased door and window openings, plank
// floors, beamed ceilings, snowy flat roofs with parapets, pitched roofs above their slab, real steps. Every drawn
// face is a face of a collision box (or sits a few centimetres proud of one), so what you see is what you hit.
// Pieces that can hide the player carry a cut-away slot (roof / upper floor) the arena fades when asked to.
import * as THREE from 'three';
import type { Box, Obstacle } from '../sim/map.ts';
import { T, G, P, MAT, Kit, lerpC, hdr, strand, BULBS, torus, STAR, rng, mul } from './arenakit.ts';
import type { Ctx, Face, Fx } from './arenakit.ts';

type Side = 'n' | 's' | 'w' | 'e';
export interface HouseInfo {
  grp: string; tag: string; x0: number; x1: number; z0: number; z1: number;
  /** wall height: the roof slab starts here */
  H: number; roof: 'flat' | 'peak' | 'none';
  /** cut-away slots (indices into the arena's uCut uniform; 0 = never cut) */
  roofSlot: number; floorSlot: number;
  /** underside of the upper floor (Infinity if there is none) and the part of the footprint it covers */
  floorY: number; floorRect: { x0: number; x1: number; z0: number; z1: number } | null;
  /** where the room lantern hangs (the arena parks its one interior light here), and the upper storey's lantern */
  lamp: THREE.Vector3; lampUp: THREE.Vector3 | null;
  /** how far that light has to reach from each lantern to fill the room */
  reach: number; reachUp: number;
  /** the drawn roof: highest point (ridge, chimney excluded) and how far its eaves reach past the walls */
  roofTop: number; eaves: number;
}
export interface Structures { houses: HouseInfo[]; handled: Set<Obstacle> }

interface Style {
  ext: number; extMat: number; int: number; intMat: number; trim: number; roof: number; floor: number; floorMat: number;
  plinth: number | null; frame: number | null; pitch: number; door: number; lights: boolean; chimney: boolean;
  /** wainscot colour (plastered rooms), things that hang on the walls, what lies on the floor */
  dado: number | null; decor: string[]; rug: 'rug' | 'runner' | 'straw' | 'none';
}
const STYLES: Record<string, Style> = {
  barn: { ext: 0x8c3226, extMat: MAT.planks, int: 0x94704a, intMat: MAT.planks, trim: 0xe6dcc6, roof: 0x3a3f4c, floor: 0x66533f, floorMat: MAT.floor, plinth: 0x5e5a62, frame: null, pitch: 0.62, door: 0x6e241c, lights: true, chimney: false, dado: null, decor: ['wheel', 'wreath', 'rope'], rug: 'straw' },
  wall: { ext: 0x7d6446, extMat: MAT.planks, int: 0x94714a, intMat: MAT.planks, trim: 0x4a3524, roof: 0x4a3a30, floor: 0x65513c, floorMat: MAT.floor, plinth: null, frame: null, pitch: 0.5, door: 0x4a3524, lights: false, chimney: false, dado: null, decor: ['rope', 'wheel'], rug: 'none' },
  house: { ext: 0xd8c6a0, extMat: MAT.plaster, int: 0xd2bf98, intMat: MAT.plaster, trim: 0x4a3122, roof: 0x6a2e28, floor: 0x70502f, floorMat: MAT.floor, plinth: 0x625d66, frame: 0x4a3122, pitch: 0.6, door: 0x23492f, lights: true, chimney: true, dado: 0x6a4428, decor: ['picture', 'wreath', 'picture'], rug: 'rug' },
  church: { ext: 0x8f8c95, extMat: MAT.stone, int: 0xa8a29b, intMat: MAT.stone, trim: 0x5d5964, roof: 0x2e3b4a, floor: 0x6b6770, floorMat: MAT.stone, plinth: 0x56525c, frame: null, pitch: 0.95, door: 0x4d2a1c, lights: false, chimney: false, dado: null, decor: ['banner', 'banner'], rug: 'runner' },
  lodge: { ext: 0x8a5a36, extMat: MAT.logs, int: 0xa07246, intMat: MAT.logs, trim: 0x3d281a, roof: 0x4d2e24, floor: 0x694a2e, floorMat: MAT.floor, plinth: 0x5e5a62, frame: null, pitch: 0.6, door: 0x7a1f1f, lights: true, chimney: true, dado: null, decor: ['skis', 'picture', 'wreath'], rug: 'rug' },
  cabin: { ext: 0x7c5030, extMat: MAT.logs, int: 0x966a42, intMat: MAT.logs, trim: 0x35241a, roof: 0x2f4a3d, floor: 0x644529, floorMat: MAT.floor, plinth: null, frame: null, pitch: 0.6, door: 0x2c4a34, lights: true, chimney: true, dado: null, decor: ['wreath', 'skis', 'picture'], rug: 'rug' },
  hut: { ext: 0x9c3b2e, extMat: MAT.siding, int: 0xa07c54, intMat: MAT.planks, trim: 0xe9e2d2, roof: 0x3b3f4a, floor: 0x6c5234, floorMat: MAT.floor, plinth: null, frame: null, pitch: 0.55, door: 0x3a2a20, lights: false, chimney: false, dado: null, decor: ['rods', 'picture'], rug: 'none' },
  boathouse: { ext: 0x4d6a7c, extMat: MAT.planks, int: 0x957a58, intMat: MAT.planks, trim: 0xe9e2d2, roof: 0x3a3f4c, floor: 0x675239, floorMat: MAT.floor, plinth: null, frame: null, pitch: 0.5, door: 0x2f4656, lights: true, chimney: false, dado: null, decor: ['oars', 'ring', 'oars'], rug: 'none' },
};
// plastered houses and painted huts come in several colours
const HOUSE_EXT = [0xd8c6a0, 0xb9563c, 0x5f8284, 0xcf9a55, 0x8b6f8f];
const HUT_EXT = [0x9c3b2e, 0x2f6f7a, 0xc8952e];
const WALL_TAGS = new Set(Object.keys(STYLES));
const WOOD = 0x8b6a47, WOOD_DARK = 0x4b3120, SNOW_STEP = 0xdfe7f4;
/** snow lying on flat roofs (a shade cooler than the ground, so the roofs read as their own tier) and parapet coping */
const ROOF_SNOW = 0xdbe4f2, COPING = 0x6d6870;
const LIT_WALL = 0.5, LIT_FLOOR = 0.55, LIT_CEIL = 0.4, LIT_PROP = 0.45;

const near = (a: number, b: number, e = 0.012) => Math.abs(a - b) < e;
const isNS = (s: Side) => s === 'n' || s === 's';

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
  for (const l of groups.values()) if (!l.some((b) => WALL_TAGS.has(b.tag)) && l[0].tag === 'stair') stairGroups.push(l);
  const stairBoxes = stairGroups.flat();
  let nHouse = 0, nHut = 0;
  for (const [grp, l] of groups) {
    if (l.some((b) => WALL_TAGS.has(b.tag))) {
      const tag = l.find((b) => WALL_TAGS.has(b.tag))!.tag;
      const st = { ...STYLES[tag] };
      if (tag === 'house') { st.ext = HOUSE_EXT[nHouse % HOUSE_EXT.length]; st.roof = [0x6a2e28, 0x3a3f4c, 0x4d3a2e][nHouse % 3]; st.door = [0x23492f, 0x7a1f1f, 0x2b3f63][nHouse % 3]; nHouse++; }
      if (tag === 'hut') { st.ext = HUT_EXT[nHut % HUT_EXT.length]; nHut++; }
      houses.push(house(ctx, K, grp, tag, l, st, houses.length, stairBoxes));
    } else if (l[0].tag === 'stair') continue;
    else if (l[0].tag === 'fence') fenceLine(ctx, K, l);
    else deck(ctx, K, l);
  }
  for (const l of stairGroups) stairs(ctx, K, l, houses);
  for (const h of houses) lantern(ctx, K, h, stairGroups);
  return { houses, handled };
}

// ------------------------------------------------------------------------------------------------------------------

interface Hole { s0: number; s1: number; y0: number; y1: number }
/** the openings of one wall: whatever the wall pieces (s0, s1, y0, y1) leave free of the rectangle a..b x 0..H */
function holesOf(rects: number[][], a: number, b: number, H: number): Hole[] {
  const uniq = (v: number[], lo: number, hi: number) => {
    const o: number[] = [];
    for (const x of v.filter((q) => q > lo - 0.004 && q < hi + 0.004).sort((p, q) => p - q)) if (!o.length || x - o[o.length - 1] > 0.004) o.push(x);
    return o;
  };
  const S = uniq([a, b, ...rects.flatMap((r) => [r[0], r[1]])], a, b), Y = uniq([0, H, ...rects.flatMap((r) => [r[2], r[3]])], 0, H);
  const ns = S.length - 1, ny = Y.length - 1, full = new Uint8Array(Math.max(0, ns * ny));
  for (let i = 0; i < ns; i++) for (let j = 0; j < ny; j++) {
    const s = (S[i] + S[i + 1]) / 2, y = (Y[j] + Y[j + 1]) / 2;
    if (rects.some((r) => s > r[0] && s < r[1] && y > r[2] && y < r[3])) full[i * ny + j] = 1;
  }
  const out: Hole[] = [];
  for (let i = 0; i < ns; i++) for (let j = 0; j < ny; j++) {
    if (full[i * ny + j]) continue;
    let i1 = i, j1 = j;
    while (i1 + 1 < ns && !full[(i1 + 1) * ny + j]) i1++;
    grow: while (j1 + 1 < ny) { for (let k = i; k <= i1; k++) if (full[k * ny + j1 + 1]) break grow; j1++; }
    for (let k = i; k <= i1; k++) for (let m = j; m <= j1; m++) full[k * ny + m] = 1;
    out.push({ s0: S[i], s1: S[i1 + 1], y0: Y[j], y1: Y[j1 + 1] });
  }
  return out;
}

/** things that hang flat on an inside wall, drawn in the wall's frame: x along the wall, y up, z out into the room */
const crossed = (K: Kit, item: (k: Kit, i: number) => void) => { item(K.sub(T(0, 0, 0.012, 0, 1, 1, 1, 0, 0.62)), 0); item(K.sub(T(0, 0, 0.034, 0, 1, 1, 1, 0, -0.62)), 1); };
const DECOR: Record<string, (K: Kit, i: number) => void> = {
  wreath: (K) => {
    K.w({ mat: MAT.leaf }).g('std', torus(0.27, 0.075, 6, 16), T(0, 0, 0.036, 0, 1, 1, 0.45), 0x2a6a3c);
    K.box('std', 0, -0.26, 0.062, 0.24, 0.1, 0.016, 0xc4161c); K.box('std', 0, -0.27, 0.07, 0.07, 0.07, 0.016, 0xe2b341);
    for (let i = 0; i < 5; i++) { const a = 0.6 + i * 1.26; K.box('glow', Math.cos(a) * 0.27, Math.sin(a) * 0.27, 0.074, 0.035, 0.035, 0.012, hdr(1.4, 0.25, 0.15)); }
  },
  picture: (K, i) => {
    K.box('std', 0, 0, 0.015, 0.8, 0.58, 0.03, WOOD_DARK);
    K.box('std', 0, 0.075, 0.033, 0.68, 0.31, 0.006, [0x3d5a94, 0x8f5238, 0x356353][i % 3]); K.box('std', 0, -0.155, 0.033, 0.68, 0.15, 0.006, 0xe6edf6);
    K.box('std', -0.12 + (i % 2) * 0.24, -0.02, 0.038, 0.2, 0.2, 0.006, 0x1f4a2e, 0, 0, Math.PI / 4);
  },
  banner: (K, i) => {
    const c = [0x1d5c38, 0x24493a][i % 2];
    K.box('std', 0, 0.75, 0.025, 0.86, 0.05, 0.04, 0x6a4a2a); K.box('std', 0, 0, 0.014, 0.7, 1.5, 0.012, c);
    K.box('std', 0, -0.6, 0.022, 0.7, 0.08, 0.006, 0xd9b24a); K.box('std', 0, 0.2, 0.022, 0.3, 0.3, 0.006, 0xd9b24a, 0, 0, Math.PI / 4);
  },
  ring: (K) => {
    K.g('std', torus(0.3, 0.085, 6, 18), T(0, 0, 0.04, 0, 1, 1, 0.45), 0xe9e4d8);
    for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + (i * Math.PI) / 2; K.box('std', Math.cos(a) * 0.3, Math.sin(a) * 0.3, 0.041, 0.2, 0.19, 0.082, 0xb82a24, 0, 0, a); }
  },
  skis: (K) => crossed(K, (k, i) => { k.box('std', 0, 0, 0.01, 1.55, 0.09, 0.02, i ? 0x2f5f9a : 0xb8322c); k.box('std', 0.72, 0, 0.012, 0.12, 0.09, 0.024, 0xe6e2d6); k.box('std', -0.1, 0, 0.014, 0.22, 0.07, 0.028, 0x23252b); }),
  oars: (K) => crossed(K, (k) => { k.box('std', -0.12, 0, 0.01, 1.3, 0.05, 0.02, 0xb58a58); k.box('std', 0.7, 0, 0.01, 0.4, 0.15, 0.02, 0xa23a2c); }),
  wheel: (K) => {
    K.g('std', torus(0.44, 0.05, 6, 20), T(0, 0, 0.03, 0, 1, 1, 0.5), 0x6a4a2c);
    for (let i = 0; i < 4; i++) K.box('std', 0, 0, 0.022, 0.84, 0.045, 0.02, 0x7d5a36, 0, 0, (i * Math.PI) / 4);
    K.g('std', G.cyl8, T(0, 0, 0.03, 0, 0.09, 0.05, 0.09, Math.PI / 2), 0x3a3d45);
  },
  rope: (K) => {
    K.box('std', 0, 0.3, 0.03, 0.07, 0.07, 0.06, 0x4a3524);
    for (const [r, y] of [[0.26, 0], [0.2, -0.02], [0.14, -0.04]]) K.g('std', torus(r, 0.035, 5, 16), T(0, y, 0.02 + (0.26 - r) * 0.12, 0, 1, 1, 0.5), 0xb59a66);
  },
  rods: (K) => crossed(K, (k) => { k.box('std', 0, 0, 0.01, 1.5, 0.025, 0.02, 0x6a4a2c); k.box('std', -0.5, -0.04, 0.012, 0.09, 0.09, 0.024, 0x2a2c33); }),
};

function house(ctx: Ctx, K0: Kit, grp: string, tag: string, l: Box[], st: Style, index: number, stairBoxes: Box[]): HouseInfo {
  const walls = l.filter((b) => b.tag === tag);
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, H = 0, t = 0.3, tn = 0;
  const thick = new Map<number, number>();
  for (const b of walls) {
    x0 = Math.min(x0, b.x - b.hw); x1 = Math.max(x1, b.x + b.hw); z0 = Math.min(z0, b.z - b.hd); z1 = Math.max(z1, b.z + b.hd); H = Math.max(H, b.h);
    const k = Math.round(Math.min(b.hw, b.hd) * 200) / 100; thick.set(k, (thick.get(k) ?? 0) + 1);
  }
  // the wall thickness is the commonest thin side (slivers between two openings can be thinner)
  for (const [k, n] of thick) if (n > tn) { t = k; tn = n; }
  // a floor slab standing on the ground (the fishing huts' raised plank floors) is the ground floor, not an upper storey
  const floors = l.filter((b) => b.tag === 'floor' && b.y0 > 0.05), raised = l.filter((b) => b.tag === 'floor' && b.y0 <= 0.05);
  const groundY = raised.length ? Math.max(...raised.map((b) => b.h)) : 0.03;
  const roofs = l.filter((b) => b.tag === 'roof'), parapets = l.filter((b) => b.tag === 'parapet');
  // only the slab of a pitched roof is drawn as a slab: the gable above it stands in for anything stacked on top
  const peaks = l.filter((b) => b.tag === 'peak' && b.y0 < H + 0.05);
  const slots = index < (32 - 1) / 2 - 0.5, roofSlot = slots ? 1 + index * 2 : 0, floorSlot = slots ? 2 + index * 2 : 0;
  const roofKind: HouseInfo['roof'] = roofs.length ? 'flat' : peaks.length ? 'peak' : 'none';
  const K = K0, KR = K0.w({ slot: roofSlot }), KF = K0.w({ slot: floorSlot }), KI = K0.w({ lit: LIT_PROP });
  const ext: Face = { c: st.ext, mat: st.extMat, lit: 0.09 }, int: Face = { c: st.int, mat: st.intMat, lit: LIT_WALL }, rev: Face = { c: st.trim, lit: 0.2 };
  const sideOf = (b: Box): Side => {
    const bz0 = b.z - b.hd, bz1 = b.z + b.hd;
    return near(bz0, z0) && bz1 < z0 + t + 0.012 ? 'n' : near(bz1, z1) && bz0 > z1 - t - 0.012 ? 's' : b.x < (x0 + x1) / 2 ? 'w' : 'e';
  };
  /** a box given along a side (s from the side's start), in height, and outwards from the wall's outer face */
  const sb = (side: Side, s0: number, s1: number, y0: number, y1: number, d0: number, d1: number): [number, number, number, number, number, number] =>
    side === 'n' ? [x0 + s0, x0 + s1, y0, y1, z0 - d1, z0 - d0] : side === 's' ? [x0 + s0, x0 + s1, y0, y1, z1 + d0, z1 + d1]
      : side === 'w' ? [x0 - d1, x0 - d0, y0, y1, z0 + s0, z0 + s1] : [x1 + d0, x1 + d1, y0, y1, z0 + s0, z0 + s1];
  /** the same, measured from the inside face into the room */
  const ib = (side: Side, s0: number, s1: number, y0: number, y1: number, p0: number, p1: number) => sb(side, s0, s1, y0, y1, -t - p1, -t - p0);
  /** a frame on the inside face: x along the wall, y up, z into the room */
  const wf = (side: Side, s: number, y: number) => side === 'n' ? T(x0 + s, y, z0 + t, 0) : side === 's' ? T(x0 + s, y, z1 - t, Math.PI) : side === 'w' ? T(x0 + t, y, z0 + s, Math.PI / 2) : T(x1 - t, y, z0 + s, -Math.PI / 2);
  /** a point s along a side, p out from its inside face */
  const ip = (side: Side, s: number, y: number, p: number) => side === 'n' ? new THREE.Vector3(x0 + s, y, z0 + t + p) : side === 's' ? new THREE.Vector3(x0 + s, y, z1 - t - p) : side === 'w' ? new THREE.Vector3(x0 + t + p, y, z0 + s) : new THREE.Vector3(x1 - t - p, y, z0 + s);
  const sLen = (side: Side) => (side === 'n' || side === 's' ? x1 - x0 : z1 - z0);
  const SIDES: Side[] = ['n', 's', 'w', 'e'];

  // ---- walls ----
  const rects: Record<Side, number[][]> = { n: [], s: [], w: [], e: [] };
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
    rects[side].push([s0, s1, b.y0, b.h]);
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
  const holes: Record<Side, Hole[]> = { n: [], s: [], w: [], e: [] };
  const KL = K.w({ lit: 0.3 });
  for (const side of SIDES) {
    const L = sLen(side), alongX = side === 'n' || side === 's';
    const list = (holes[side] = holesOf(rects[side], alongX ? 0 : t, alongX ? L : L - t, H).sort((a, b) => a.s0 - b.s0));
    for (const c of list) {
      // a slit too narrow for anything to pass (two openings set almost side by side) is closed with a post
      if (c.s1 - c.s0 < 0.12) { K.w({ lit: 0.25 }).bx('std', ...sb(side, c.s0 - 0.06, c.s1 + 0.06, c.y0, c.y1, -t - 0.022, 0.035), st.frame ?? st.trim); continue; }
      const cw = 0.11, a = Math.max(0.02, c.s0 - cw), b = Math.min(L - 0.02, c.s1 + cw), y0 = c.y0, y1 = c.y1;
      const isDoor = y0 < 0.01 || floorLevels.some((f) => near(f, y0, 0.05));
      const topBoard = y1 < H - 0.01, yt = y1 + (topBoard ? cw : 0);
      // outside
      K.bx('std', ...sb(side, a, c.s0, y0, yt, -0.01, 0.035), st.trim);
      K.bx('std', ...sb(side, c.s1, b, y0, yt, -0.01, 0.035), st.trim);
      if (topBoard) K.bx('std', ...sb(side, c.s0, c.s1, y1, y1 + cw, -0.01, 0.035), st.trim);
      // inside
      KL.bx('std', ...ib(side, a, c.s0, y0, yt, -0.01, 0.022), st.trim);
      KL.bx('std', ...ib(side, c.s1, b, y0, yt, -0.01, 0.022), st.trim);
      if (topBoard) KL.bx('std', ...ib(side, c.s0, c.s1, y1, y1 + cw, -0.01, 0.022), st.trim);
      if (!isDoor) {
        // sill with snow on it
        K.bx('std', ...sb(side, a - 0.04, b + 0.04, y0 - 0.07, y0, -0.01, 0.1), st.trim);
        const [qx0, qx1, , , qz0, qz1] = sb(side, a - 0.02, b + 0.02, 0, 0, 0.005, 0.1);
        K.rbox('snow', (qx0 + qx1) / 2, y0 + 0.02, (qz0 + qz1) / 2, qx1 - qx0, 0.07, qz1 - qz0, 0.03, P.snow);
        // town houses: a window box of fir sprigs and berries under the ground-floor windows
        if (tag === 'house' && y0 < 1.6 && y0 > 0.5) {
          K.w({ mat: MAT.planks }).bx('std', ...sb(side, a, b, y0 - 0.32, y0 - 0.08, 0.1, 0.27), [0x7a3a26, 0x2f4a3a, 0x5a3a26][index % 3]);
          const n = Math.max(ctx.mobile ? 3 : 4, Math.round((b - a) / (ctx.mobile ? 0.26 : 0.14)));
          for (let i = 0; i < n; i++) {
            const u = a + 0.06 + ((b - a - 0.12) * i) / (n - 1), [fx0, fx1, , , fz0, fz1] = sb(side, u, u, 0, 0, 0.14 + (i % 2) * 0.06, 0.14 + (i % 2) * 0.06);
            K.g('std', G.cone6, T((fx0 + fx1) / 2, y0 - 0.02 + (i % 3) * 0.03, (fz0 + fz1) / 2, i, 0.07, 0.2, 0.07, (i % 2 ? 0.25 : -0.25) * (isNS(side) ? 1 : 0), (i % 2 ? 0.25 : -0.25) * (isNS(side) ? 0 : 1)), i % 2 ? P.needle : P.needleTip);
            if (i % 3 === 1) K.ball('std', G.ico0, (fx0 + fx1) / 2, y0 + 0.04, (fz0 + fz1) / 2, 0.035, 0xc4161c);
          }
          const [sx0, sx1, , , sz0, sz1] = sb(side, a, b, 0, 0, 0.1, 0.28);
          K.rbox('snow', (sx0 + sx1) / 2, y0 - 0.07, (sz0 + sz1) / 2, sx1 - sx0 - 0.02, 0.05, sz1 - sz0 - 0.02, 0.02, P.snow);
        }
      } else if (y0 < 0.01) {
        const w = c.s1 - c.s0, mid = (c.s0 + c.s1) / 2;
        // a lamp over the door
        if (topBoard && y1 + 0.5 < H && w > 0.7) {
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
        // town houses: a painted sign on a wrought-iron arm beside the door, high over heads
        if (tag === 'house' && topBoard && H > 2.9) {
          const free = (u: number) => u > 0.4 && u < L - 0.4 && !list.some((q) => q.y1 > 2.5 && q.y0 < 3.2 && u > q.s0 - 0.25 && u < q.s1 + 0.25);
          const su = [c.s1 + 0.35, c.s0 - 0.35].find(free);
          if (su !== undefined) {
            const sy = Math.min(H - 0.35, y1 + 0.55);
            K.bx('std', ...sb(side, su - 0.03, su + 0.03, sy - 0.03, sy + 0.03, 0, 0.78), P.iron);
            K.bx('std', ...sb(side, su - 0.02, su + 0.02, sy - 0.32, sy, 0, 0.04), P.iron);
            const signC = [0x7a1f1f, 0x1f4a32, 0x23365e][index % 3];
            const [bx0, bx1, by0, by1, bz0, bz1] = sb(side, su - 0.025, su + 0.025, sy - 0.62, sy - 0.08, 0.16, 0.72);
            K.bx('std', bx0, bx1, by0, by1, bz0, bz1, signC);
            const [ex0, ex1, ey0, ey1, ez0, ez1] = sb(side, su - 0.032, su + 0.032, sy - 0.58, sy - 0.12, 0.2, 0.68);
            K.bx('std', ex0, ex1, ey0, ey0 + 0.03, ez0, ez1, P.gold); K.bx('std', ex0, ex1, ey1 - 0.03, ey1, ez0, ez1, P.gold);
            const cx = (ex0 + ex1) / 2, cz = (ez0 + ez1) / 2, cy = (ey0 + ey1) / 2, rotY = isNS(side) ? Math.PI / 2 : 0;
            // the trade emblem: a pretzel ring, a star or a key, painted gold on both faces
            if (index % 3 === 0) K.g('gloss', torus(0.12, 0.025, 5, 14), T(cx, cy, cz, rotY, 1, 1, 1.4), P.gold);
            else if (index % 3 === 1) K.g('gloss', STAR, T(cx, cy, cz, rotY, 0.14, 0.14, 0.3), P.gold);
            else { K.g('gloss', torus(0.06, 0.02, 4, 10), T(cx, cy + 0.08, cz, rotY, 1, 1, 1.4), P.gold); K.box('gloss', cx, cy - 0.06, cz, isNS(side) ? 0.07 : 0.07, 0.2, 0.07, P.gold); }
            const [tx0, tx1, , , tz0, tz1] = sb(side, su - 0.03, su + 0.03, 0, 0, 0.14, 0.74);
            K.rbox('snow', (tx0 + tx1) / 2, sy - 0.06, (tz0 + tz1) / 2, tx1 - tx0 + 0.01, 0.04, tz1 - tz0, 0.015, P.snow);
          }
        }
        // the door leaf, swung open flat against the wall if there is room for it
        if (w <= 1.7 && w > 0.7) {
          const clear = (d0: number, d1: number) => d0 > 0.25 && d1 < L - 0.25 && !list.some((q) => q !== c && q.y0 < y1 && q.s0 < d1 + 0.2 && q.s1 > d0 - 0.2);
          const right = clear(c.s1 + 0.14, c.s1 + 0.14 + w), left = clear(c.s0 - 0.14 - w, c.s0 - 0.14);
          if (right || left) {
            const d0 = right ? c.s1 + 0.14 : c.s0 - 0.14 - w, d1 = d0 + w;
            K.w({ mat: MAT.planks }).bx('std', ...sb(side, d0, d1, 0.04, y1 - 0.02, 0.03, 0.085), st.door);
            for (const hy of [0.45, y1 - 0.45]) K.bx('std', ...sb(side, d0, d1, hy - 0.04, hy + 0.04, 0.085, 0.1), P.iron);
            K.bx('gloss', ...sb(side, right ? d1 - 0.16 : d0 + 0.08, right ? d1 - 0.08 : d0 + 0.16, 1.0, 1.08, 0.085, 0.13), P.gold);
          }
        }
        // a doorstep outside
        if (w > 0.6) K.w({ mat: MAT.stone }).bx('std', ...sb(side, c.s0 - 0.1, c.s1 + 0.1, -0.2, 0.05, 0.0, 0.34), 0x77737c);
      }
    }
  }

  // ---- ground floor ----
  K.faces('std', x0 + 0.012, x1 - 0.012, -0.1, 0.03, z0 + 0.012, z1 - 0.012, { py: { c: st.floor, mat: st.floorMat, lit: LIT_FLOOR } });
  for (const f of raised) {
    const edge: Face = { c: WOOD_DARK, lit: 0.3 };
    K.faces('std', f.x - f.hw + 0.004, f.x + f.hw - 0.004, 0.03, f.h, f.z - f.hd + 0.004, f.z + f.hd - 0.004, { py: { c: st.floor, mat: st.floorMat, lit: LIT_FLOOR }, px: edge, nx: edge, pz: edge, nz: edge });
  }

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
  const ceilC = lerpC(st.int, 0x2a1c12, 0.42);
  for (const f of floors) {
    const r = { x0: Math.max(f.x - f.hw, x0 + 0.012), x1: Math.min(f.x + f.hw, x1 - 0.012), z0: Math.max(f.z - f.hd, z0 + 0.012), z1: Math.min(f.z + f.hd, z1 - 0.012) };
    const edge: Face = { c: WOOD_DARK, lit: 0.3 };
    KF.faces('std', r.x0, r.x1, f.y0, f.h, r.z0, r.z1, { py: { c: st.floor, mat: st.floorMat, lit: LIT_FLOOR }, ny: { c: ceilC, mat: MAT.floor, lit: LIT_CEIL }, px: edge, nx: edge, pz: edge, nz: edge });
    beams(KF.w({ lit: 0.3 }), r, f.y0, WOOD_DARK);
    floorY = Math.min(floorY, f.y0);
    floorRect = floorRect ? { x0: Math.min(floorRect.x0, r.x0), x1: Math.max(floorRect.x1, r.x1), z0: Math.min(floorRect.z0, r.z0), z1: Math.max(floorRect.z1, r.z1) } : { ...r };
  }

  // ---- the rooms: skirting, wainscot, light strings, a hearth and things on the walls ----
  // Everything here lies within a few centimetres of a wall face, so none of it can be taken for cover.
  const mine = stairBoxes.filter((b) => b.x > x0 && b.x < x1 && b.z > z0 && b.z < z1);
  /** free stretches of a wall's inside face between a and b for the height band ya..yb: no opening, no stair against it */
  const runs = (side: Side, a: number, b: number, ya: number, yb: number, pad: number, useStairs = true): [number, number][] => {
    const cuts: [number, number][] = [];
    for (const h of holes[side]) if (h.y0 < yb && h.y1 > ya) cuts.push([h.s0 - pad, h.s1 + pad]);
    if (useStairs) for (const q of mine) {
      if (q.h < ya - 0.05 || q.y0 > yb) continue;
      const along = side === 'n' || side === 's', touch = side === 'n' ? q.z - q.hd < iz0 + 0.5 : side === 's' ? q.z + q.hd > iz1 - 0.5 : side === 'w' ? q.x - q.hw < ix0 + 0.5 : q.x + q.hw > ix1 - 0.5;
      if (touch) cuts.push(along ? [q.x - q.hw - x0 - 0.15, q.x + q.hw - x0 + 0.15] : [q.z - q.hd - z0 - 0.15, q.z + q.hd - z0 + 0.15]);
    }
    let out: [number, number][] = [[a, b]];
    for (const [c0, c1] of cuts) out = out.flatMap(([p, q]): [number, number][] => (c1 <= p || c0 >= q ? [[p, q]] : [[p, c0], [c1, q]])).filter(([p, q]) => q - p > 0.05);
    return out;
  };
  /** storeys: floor height, ceiling height, and for each side the stretch of wall that has floor in front of it */
  const storeys: { base: number; top: number; span: (side: Side) => [number, number][] }[] = [{ base: groundY, top: Math.min(H, floorY), span: (side) => [[t, sLen(side) - t]] }];
  if (floors.length) storeys.push({
    base: floors[0].h, top: H,
    span: (side) => floors.filter((f) => side === 'n' ? f.z - f.hd < iz0 + 0.05 : side === 's' ? f.z + f.hd > iz1 - 0.05 : side === 'w' ? f.x - f.hw < ix0 + 0.05 : f.x + f.hw > ix1 - 0.05)
      .map((f): [number, number] => side === 'n' || side === 's' ? [Math.max(t, f.x - f.hw - x0), Math.min(x1 - x0 - t, f.x + f.hw - x0)] : [Math.max(t, f.z - f.hd - z0), Math.min(z1 - z0 - t, f.z + f.hd - z0)]),
  });
  /** the stretches of one side for a storey, joined where the floor pieces behind them meet */
  const spans = (sy: (typeof storeys)[number], side: Side) => {
    const out: [number, number][] = [];
    for (const [a, b] of sy.span(side).sort((p, q) => p[0] - q[0])) { const last = out[out.length - 1]; if (last && a < last[1] + 0.05) last[1] = Math.max(last[1], b); else out.push([a, b]); }
    return out;
  };
  const longSides: Side[] = alongX ? ['n', 's'] : ['w', 'e'];
  let nDecor = index, hearth: { side: Side; s: number } | null = null;
  // wall stretches taken by furniture (things hung on the walls keep clear of them)
  const reserved: { si: number; side: Side; p: number; q: number }[] = [];
  /** a stretch of len along a wall of storey sy, free up to yb above its floor, not yet used; claims and returns its middle */
  const freeOn = (sy: (typeof storeys)[number], used: { side: Side; p: number; q: number }[]) => (side: Side, len: number, yb: number) => {
    for (const [a, b] of spans(sy, side)) for (const [p0, q0] of runs(side, a + 0.1, b - 0.1, sy.base, sy.base + yb, 0.12)) {
      let gaps: [number, number][] = [[p0, q0]];
      for (const u of used) if (u.side === side) gaps = gaps.flatMap(([p, q]): [number, number][] => (u.q + 0.2 <= p || u.p - 0.2 >= q ? [[p, q]] : [[p, u.p - 0.2], [u.q + 0.2, q]]));
      const g = gaps.find(([p, q]) => q - p >= len);
      if (g) { used.push({ side, p: g[0], q: g[0] + len }); reserved.push({ si: storeys.indexOf(sy), side, p: g[0], q: g[0] + len }); return g[0] + len / 2; }
    }
    return null;
  };
  // ---- the workshop's upper floor: a workbench under a tool board, stacked toy crates, sleigh runners on the wall ----
  if (tag === 'house' && floors.length && storeys.length > 1 && x1 - x0 < 8.5 && z1 - z0 < 8.5) {
    const sy = storeys[1], KW = K0.w({ lit: LIT_PROP, slot: roofSlot }), used: { side: Side; p: number; q: number }[] = [];
    const free = freeOn(sy, used);
    const order: Side[] = ['n', 'e', 's', 'w'];
    let benchAt: { side: Side; s: number } | null = null;
    // workbench: top at 0.9, 0.42 deep, a vise, a tool board above it
    for (const side of order) {
      const s = free(side, 1.8, 2.0); if (s === null) continue;
      const F = KW.w({ mat: MAT.planks }).sub(wf(side, s, sy.base));
      benchAt = { side, s };
      // (the top sits in the work lamp's pool of light)
      KW.w({ mat: MAT.planks, lit: 0.95 }).sub(wf(side, s, sy.base)).box('std', 0, 0.88, 0.22, 1.7, 0.06, 0.42, 0xa8804f);
      for (const sx of [-0.78, 0.78]) F.box('std', sx, 0.43, 0.22, 0.07, 0.85, 0.36, WOOD_DARK);
      F.box('std', 0, 0.22, 0.22, 1.5, 0.04, 0.34, WOOD_DARK);
      F.box('std', 0.6, 0.96, 0.36, 0.16, 0.1, 0.12, 0x3a4a5a); F.box('std', 0.6, 0.96, 0.44, 0.03, 0.03, 0.14, 0x9aa0a8);
      F.box('std', 0, 1.55, 0.012, 1.5, 0.9, 0.02, 0x6a5038);
      // tools hung on the board: a saw, a hammer, a mallet, a square, and a row of chisels
      F.box('std', -0.45, 1.62, 0.03, 0.55, 0.16, 0.008, 0x9aa0a8, 0, 0, 0.05); F.box('std', -0.76, 1.64, 0.035, 0.12, 0.12, 0.02, 0x7a3a22);
      F.box('std', 0.05, 1.6, 0.035, 0.04, 0.34, 0.03, 0x8a6a46); F.box('std', 0.05, 1.76, 0.04, 0.16, 0.05, 0.04, 0x2a2c31);
      F.box('std', 0.3, 1.6, 0.035, 0.05, 0.3, 0.03, 0x8a6a46); F.box('std', 0.3, 1.76, 0.045, 0.14, 0.08, 0.07, 0x9a7a52);
      F.box('std', 0.55, 1.68, 0.03, 0.3, 0.035, 0.01, 0xa8a8a8); F.box('std', 0.42, 1.55, 0.03, 0.035, 0.28, 0.01, 0xa8a8a8);
      for (let i = 0; i < 4; i++) F.box('std', -0.6 + i * 0.12, 1.3, 0.03, 0.025, 0.2, 0.02, i % 2 ? 0x8a6a46 : 0x6a4a2c);
      // on the bench: a half-painted wooden horse and some shavings
      F.box('std', -0.35, 1.03, 0.22, 0.34, 0.1, 0.12, 0xb8322c); F.box('std', -0.2, 1.13, 0.22, 0.1, 0.14, 0.09, 0xb8322c);
      for (const lx of [-0.48, -0.24]) for (const lz of [0.18, 0.26]) F.box('std', lx, 0.95, lz, 0.03, 0.08, 0.03, 0xd9b24a);
      for (let i = 0; i < 5; i++) F.box('std', 0.1 + i * 0.07, 0.915, 0.15 + (i % 2) * 0.12, 0.08, 0.006, 0.03, 0xd8b884, i * 0.7);
      break;
    }
    // stacked toy crates: two side by side and one on top, lids, a doll and a drum peeking out
    for (const side of order) {
      const s = free(side, 1.0, 1.2); if (s === null) continue;
      const F = KW.w({ mat: MAT.planks }).sub(wf(side, s, sy.base));
      const crateC = [0x9a7a52, 0x8a6a46, 0xa88a5e];
      [[-0.24, 0, 0.46], [0.24, 0, 0.44], [-0.05, 0.46, 0.4]].forEach(([cx, cy, sz], i) => {
        F.box('std', cx, cy + sz / 2, 0.25, sz, sz, 0.42, crateC[i]);
        F.box('std', cx, cy + sz * 0.35, 0.462, sz + 0.01, 0.05, 0.006, lerpC(crateC[i], 0x000000, 0.35));
        F.box('std', cx, cy + sz * 0.75, 0.462, sz + 0.01, 0.05, 0.006, lerpC(crateC[i], 0x000000, 0.35));
      });
      F.cyl('std', G.cyl12, 0.24, 0.44, 0.25, 0.6, 0.13, 0x2c5f9a); F.cyl('std', G.cyl12, 0.24, 0.6, 0.25, 0.62, 0.135, 0xe9e2d2);
      F.cyl('std', G.cyl8, -0.12, 0.86, 0.3, 1.0, 0.05, 0x2a6a3c); F.ball('std', G.ico1, -0.12, 1.05, 0.3, 0.05, 0xe8c8a8);
      break;
    }
    // a pair of sleigh runners hung on the wall on iron hooks, 1.35 to 1.8 m up, curls at the front
    for (const side of order) {
      const s = free(side, 1.9, 1.95); if (s === null) continue;
      const F = KW.sub(wf(side, s, sy.base));
      for (const [dy, dz] of [[1.38, 0.05], [1.56, 0.1]]) {
        F.box('std', -0.05, dy, dz, 1.5, 0.06, 0.04, 0x9a2a24);
        for (let k = 0; k < 4; k++) { const a = (k / 4) * Math.PI / 2, a1 = ((k + 1) / 4) * Math.PI / 2, r = 0.2; F.box('std', 0.7 + (Math.sin(a) + Math.sin(a1)) / 2 * r, dy + (1 - (Math.cos(a) + Math.cos(a1)) / 2) * r, dz, 0.07, 0.06, 0.04, 0x9a2a24, 0, 0, (a + a1) / 2); }
        F.box('std', -0.05, dy - 0.035, dz, 1.5, 0.015, 0.045, 0x9aa0a8);
      }
      for (const hx of [-0.5, 0.35]) { F.box('std', hx, 1.33, 0.07, 0.03, 0.03, 0.14, P.iron); F.box('std', hx, 1.37, 0.135, 0.03, 0.08, 0.02, P.iron); }
      break;
    }
    // a shelf of painted toys waiting for Christmas: two boards on brackets, soldiers, drums, a rocking horse, tops
    for (const side of order) {
      const s = free(side, 1.7, 2.0); if (s === null) continue;
      const F = KW.w({ mat: MAT.planks }).sub(wf(side, s, sy.base)), R = rng(Math.round(s * 17) + index);
      const toy = KW.sub(wf(side, s, sy.base));
      for (const y of [1.15, 1.6]) {
        F.box('std', 0, y, 0.13, 1.6, 0.035, 0.26, 0x8a6a46);
        for (const bx of [-0.65, 0.65]) F.box('std', bx, y - 0.1, 0.03, 0.04, 0.17, 0.06, WOOD_DARK, 0, -0.6);
        let u = -0.72;
        while (u < 0.66) {
          const kind = R.int(0, 3), top = y + 0.0175;
          if (kind === 0) { // a nutcracker soldier
            const c = R.pick([0xb8242a, 0x2c4f8a, 0x1d5c38]);
            toy.cyl('std', G.cyl8, u + 0.04, top, 0.14, top + 0.12, 0.032, 0x1a1a22);
            toy.cyl('std', G.cyl8, u + 0.04, top + 0.12, 0.14, top + 0.2, 0.038, c);
            toy.ball('std', G.ico1, u + 0.04, top + 0.225, 0.14, 0.03, 0xe8c8a8);
            toy.cyl('std', G.cyl8, u + 0.04, top + 0.245, 0.14, top + 0.3, 0.033, 0x1a1a22);
            u += 0.12;
          } else if (kind === 1) { // a drum
            const r = R.range(0.06, 0.08);
            toy.cyl('std', G.cyl12, u + r, top, 0.14, top + r * 1.3, r, R.pick([0xb8242a, 0x2c5f9a]));
            toy.cyl('std', G.cyl12, u + r, top + r * 1.3, 0.14, top + r * 1.3 + 0.01, r * 1.02, 0xe9e2d2);
            u += r * 2 + 0.05;
          } else if (kind === 2) { // a little rocking horse
            const c = R.pick([0xe9e2d2, 0x8a5a34]);
            toy.box('std', u + 0.11, top + 0.012, 0.14, 0.22, 0.024, 0.03, 0xb8242a);
            toy.box('std', u + 0.11, top + 0.1, 0.14, 0.15, 0.06, 0.05, c);
            toy.box('std', u + 0.19, top + 0.15, 0.14, 0.05, 0.09, 0.04, c, 0, 0, -0.4);
            for (const lx of [0.06, 0.16]) toy.box('std', u + lx, top + 0.045, 0.14, 0.02, 0.06, 0.04, c);
            u += 0.27;
          } else { // a spinning top
            toy.g('std', G.cone8, T(u + 0.05, top + 0.04, 0.14, 0, 0.05, 0.06, 0.05, Math.PI), R.pick([0xd9b24a, 0xb8242a, 0x2a6a3c]));
            toy.cyl('std', G.cyl6, u + 0.05, top + 0.07, 0.14, top + 0.11, 0.008, WOOD_DARK);
            u += 0.12;
          }
        }
      }
      break;
    }
    // a hanging work lamp over the bench throws a warm pool on it
    const bench = benchAt as { side: Side; s: number } | null;
    if (bench && sy.top - sy.base > 2.4) {
      const M = wf(bench.side, bench.s, sy.base), L = KW.sub(M);
      L.bx('std', -0.006, 0.006, 2.12, sy.top - sy.base, 0.314, 0.326, P.iron);
      L.g('std', G.cone8, T(0, 2.09, 0.32, 0, 0.16, 0.1, 0.16), 0x2a4a3a);
      L.cyl('glow', G.cyl6, 0, 2.0, 0.32, 2.05, 0.05, hdr(1.8, 1.2, 0.55));
      ctx.halos.push({ p: new THREE.Vector3(0, 1.98, 0.32).applyMatrix4(M), size: 0.8, c: hdr(1.0, 0.62, 0.28) });
    }
  }

  // ---- the lodge's upper room: a blanket chest under the eaves, a peg rail with coats and scarves, snowshoes on the wall ----
  if (tag === 'lodge' && floors.length && storeys.length > 1) {
    const sy = storeys[1], KW = K0.w({ lit: LIT_PROP, slot: roofSlot }), used: { side: Side; p: number; q: number }[] = [];
    const free = freeOn(sy, used), order: Side[] = ['w', 'n', 's', 'e'], R = rng(index * 7 + 3);
    // the chest: 0.4 m deep, folded blankets and a pillow on its lid
    for (const side of order) {
      const s = free(side, 1.3, 1.0); if (s === null) continue;
      const F = KW.w({ mat: MAT.planks }).sub(wf(side, s, sy.base)), wood = 0x7a4a2c;
      F.box('std', 0, 0.24, 0.2, 1.2, 0.46, 0.38, wood);
      F.box('std', 0, 0.485, 0.2, 1.24, 0.04, 0.4, lerpC(wood, 0x000000, 0.25));
      for (const bx of [-0.45, 0.45]) F.box('std', bx, 0.24, 0.392, 0.06, 0.46, 0.008, P.iron);
      F.box('std', 0, 0.36, 0.396, 0.08, 0.1, 0.01, 0xc8a040);
      const KB = KW.sub(wf(side, s, sy.base));
      [[0xa8242a, 0.11, 0.0], [0x2c5a3c, 0.09, 0.02], [0xb8322c, 0.08, -0.01]].forEach(([c, hh, dx], i) => {
        const y = 0.505 + [0, 0.11, 0.2][i];
        KB.rbox('std', -0.22 + dx, y + hh / 2, 0.2, 0.62, hh, 0.34, 0.03, c);
        KB.box('std', -0.22 + dx, y + hh / 2, 0.2, 0.63, 0.018, 0.345, 0xe9e2d2);
      });
      KB.rbox('std', 0.33, 0.56, 0.2, 0.42, 0.1, 0.3, 0.045, 0xe9e2d2);
      break;
    }
    // a peg rail at 1.6 m: a long red coat, a striped scarf, a knitted cap, a lantern
    for (const side of order) {
      const s = free(side, 1.5, 1.9); if (s === null) continue;
      const F = KW.sub(wf(side, s, sy.base));
      F.w({ mat: MAT.planks }).box('std', 0, 1.62, 0.015, 1.4, 0.1, 0.03, 0x5a3a24);
      for (let i = 0; i < 5; i++) F.cyl('std', G.cyl6, -0.56 + i * 0.28, 1.6, 0.03, 1.64, 0.015, 0x3d281a, 0), F.box('std', -0.56 + i * 0.28, 1.6, 0.07, 0.025, 0.025, 0.08, 0x3d281a);
      // coat: shoulders, a long body, fur trim at the hem
      F.rbox('std', -0.56, 1.25, 0.1, 0.42, 0.7, 0.12, 0.05, 0xa8242a);
      F.rbox('std', -0.56, 0.86, 0.1, 0.46, 0.1, 0.13, 0.04, 0xe9e2d2);
      // scarf: two striped tails
      for (const dx of [-0.05, 0.05]) for (let k = 0; k < 6; k++) F.box('std', -0.28 + dx, 1.52 - k * 0.09, 0.06 + Math.abs(dx) * 0.2, 0.09, 0.09, 0.02, k % 2 ? 0xe9e2d2 : 0x2c5a3c);
      // knitted cap with a bobble
      F.g('std', G.ico1, T(0.0, 1.53, 0.09, 0, 0.11, 0.13, 0.09), 0x2c4f8a); F.ball('std', G.ico1, 0.0, 1.67, 0.09, 0.045, 0xe9e2d2);
      F.box('std', 0.0, 1.5, 0.09, 0.25, 0.04, 0.2, 0xe9e2d2);
      // a second scarf, red, and a pair of mittens on a string
      for (let k = 0; k < 7; k++) F.box('std', 0.28, 1.53 - k * 0.085, 0.06, 0.1, 0.085, 0.02, k % 2 ? 0xb8242a : 0x8a1a1f);
      for (const dx of [-0.07, 0.07]) F.rbox('std', 0.56 + dx, 1.38, 0.06, 0.1, 0.14, 0.04, 0.03, 0xb8242a);
      F.box('std', 0.56, 1.5, 0.06, 0.005, 0.2, 0.005, 0xe9e2d2);
      break;
    }
    // snowshoes: a pair of ash frames with rawhide lacing, crossed on the wall
    for (const side of order) {
      const s = free(side, 0.9, 2.0); if (s === null) continue;
      const F = KW.sub(wf(side, s, sy.base + 1.3));
      for (const sx of [-1, 1]) {
        const S = F.sub(T(sx * 0.16, 0, 0.03 + (sx > 0 ? 0.02 : 0), 0, 1, 1, 1, 0, sx * 0.25));
        S.g('std', torus(0.18, 0.016, 4, 16), T(0, 0.05, 0, 0, 0.75, 1.55, 1), 0x9a7650);
        S.box('std', 0, -0.33, 0, 0.03, 0.22, 0.02, 0x9a7650);
        for (let k = -3; k <= 3; k++) S.box('std', 0, 0.05 + k * 0.07, 0, 0.24 * Math.sqrt(1 - (k / 4) ** 2), 0.008, 0.006, 0xd8c8a0);
        for (let k = -2; k <= 2; k++) S.box('std', k * 0.045, 0.05, 0, 0.008, 0.48 * Math.sqrt(1 - (k / 3) ** 2), 0.006, 0xd8c8a0);
        S.box('std', 0, 0.02, 0.012, 0.16, 0.035, 0.01, 0x5a3a24);
      }
      R.next();
      break;
    }
  }

  storeys.forEach((sy, si) => {
    const room = sy.top - sy.base;
    if (room < 1.7) return;
    for (const side of SIDES) for (const [a, b] of spans(sy, side)) {
      if (b - a < 0.3) continue;
      // skirting board (and a wainscot with its rail in plastered rooms)
      for (const [p, q] of runs(side, a, b, sy.base, sy.base + 0.13, 0.11, false)) KI.bx('std', ...ib(side, p, q, sy.base, sy.base + 0.13, -0.005, 0.018), WOOD_DARK);
      if (st.dado !== null) for (const [p, q] of runs(side, a, b, sy.base + 0.13, sy.base + 0.9, 0.11, false)) {
        KI.w({ mat: MAT.planks }).bx('std', ...ib(side, p, q, sy.base + 0.13, sy.base + 0.84, -0.005, 0.012), st.dado);
        KI.bx('std', ...ib(side, p, q, sy.base + 0.84, sy.base + 0.91, -0.005, 0.03), lerpC(st.dado, 0x000000, 0.3));
      }
      // a string of bulbs under the ceiling of the long walls
      if (st.lights && longSides.includes(side)) for (const [p, q] of runs(side, a + 0.2, b - 0.2, sy.top - 0.45, sy.top - 0.16, 0.2, si === 0)) {
        if (q - p < 1.2) continue;
        const y = sy.top - (si === 0 && floors.length ? 0.32 : 0.24), A = ip(side, p, y, 0.05), Bv = ip(side, q, y, 0.05);
        KI.bx('std', ...ib(side, p, q, y + 0.035, y + 0.055, -0.005, 0.02), WOOD_DARK);
        strand(ctx, A, Bv, 0.07, 0.36, (index + si) % 2 ? BULBS : null, 0.04, 0.5, { cone: 1 });
      }
    }
    // the hearth: stone surround, a dark firebox with a flat fire in it, a mantel with stockings
    if (si === 0 && st.chimney && room > 2.1) {
      const order: Side[] = alongX ? ['w', 'e', 'n', 's'] : ['n', 's', 'w', 'e'];
      for (const side of order) {
        const r = runs(side, t + 0.3, sLen(side) - t - 0.3, sy.base, sy.base + 2.0, 0.3).filter(([p, q]) => q - p > 2.0).sort((u, v) => (v[1] - v[0]) - (u[1] - u[0]))[0];
        if (!r) continue;
        const s = (r[0] + r[1]) / 2, F = K0.w({ lit: 0.55 }).sub(wf(side, s, sy.base));
        F.w({ mat: MAT.stone }).box('std', 0, 0.66, 0.02, 1.5, 1.32, 0.04, 0x8a858c);
        F.w({ lit: 0.05 }).box('std', 0, 0.42, 0.043, 0.86, 0.8, 0.006, 0x140d0b);
        F.w({ lit: 0.2 }).box('std', 0, 0.09, 0.05, 0.62, 0.1, 0.012, 0x3a2416, 0, 0, 0.05);
        for (const [fx, fh, fw] of [[-0.16, 0.36, 0.13], [0.02, 0.5, 0.16], [0.19, 0.3, 0.12]]) {
          F.g('glow', G.cone6, T(fx, 0.13 + fh / 2, 0.056, 0, fw, fh, 0.012), hdr(1.7, 0.62, 0.12), 0.9);
          F.g('glow', G.cone6, T(fx + 0.01, 0.12 + fh * 0.3, 0.064, 0, fw * 0.55, fh * 0.6, 0.01), hdr(2.0, 1.3, 0.45), 0.9);
        }
        F.box('std', 0, 1.36, 0.035, 1.7, 0.08, 0.07, WOOD_DARK);
        [0xb8242a, 0x2c6a3c, 0xb8242a].forEach((c, i) => { const u = -0.5 + i * 0.5; F.box('std', u, 1.18, 0.05, 0.13, 0.28, 0.012, c); F.box('std', u + 0.045, 1.065, 0.05, 0.22, 0.1, 0.012, c); F.box('std', u, 1.3, 0.052, 0.15, 0.07, 0.016, 0xf0ede6); });
        if (room > 2.5) DECOR.wreath(F.sub(T(0, 1.95, 0)), 0);
        ctx.halos.push({ p: ip(side, s, sy.base + 0.4, 0.25), size: 1.1, c: hdr(0.9, 0.42, 0.14) });
        hearth = { side, s };
        break;
      }
    }
    // things on the walls
    if (room < 2.2) return;
    for (const side of SIDES) for (const [a, b] of spans(sy, side)) for (const [p, q] of runs(side, a + 0.25, b - 0.25, sy.base + 0.95, sy.base + 2.15, 0.3)) {
      const places = q - p > 4.6 ? [p + (q - p) * 0.25, p + (q - p) * 0.75] : q - p > 1.3 ? [(p + q) / 2] : [];
      for (const s of places) {
        if (si === 0 && hearth && hearth.side === side && Math.abs(hearth.s - s) < 1.6) continue;
        if (reserved.some((r) => r.si === si && r.side === side && r.p < s + 0.55 && r.q > s - 0.55)) continue;
        const kind = st.decor[nDecor % st.decor.length];
        DECOR[kind](KI.sub(wf(side, s, sy.base + (kind === 'banner' ? 1.35 : 1.5))), nDecor++);
      }
    }
  });

  // ---- the church: wall benches, an altar with candles and an advent wreath, a rose window, braced roof trusses ----
  if (tag === 'church') {
    const KC = K0.w({ lit: LIT_PROP }), gal = floorRect, wood = 0x5a3a24;
    // the gallery end is the altar end; the rest of the hall is open to the roof
    const altarSide: Side = gal ? (near(gal.x1, x1 - 0.012, 0.05) && gal.x0 > x0 + 1 ? 'e' : near(gal.x0, x0 + 0.012, 0.05) && gal.x1 < x1 - 1 ? 'w' : near(gal.z1, z1 - 0.012, 0.05) ? 's' : 'n') : 'e';
    const hall = { x0: altarSide === 'w' && gal ? gal.x1 : ix0, x1: altarSide === 'e' && gal ? gal.x0 : ix1, z0: altarSide === 'n' && gal ? gal.z1 : iz0, z1: altarSide === 's' && gal ? gal.z0 : iz1 };
    // benches with a panelled back along the long walls of the hall (0.34 m deep: a body against the wall covers them)
    for (const side of longSides) {
      const a = isNS(side) ? hall.x0 - x0 + 0.15 : hall.z0 - z0 + 0.15, b = isNS(side) ? hall.x1 - x0 - 0.15 : hall.z1 - z0 - 0.15;
      for (const [p, q] of runs(side, a, b, 0, 1.05, 0.12)) {
        if (q - p < 1.2) continue;
        const F = KC.w({ mat: MAT.planks }).sub(wf(side, (p + q) / 2, groundY)), L = q - p;
        F.box('std', 0, 0.44, 0.18, L, 0.05, 0.32, wood);
        F.box('std', 0, 0.75, 0.025, L, 0.6, 0.03, lerpC(wood, 0x000000, 0.2));
        F.box('std', 0, 1.06, 0.04, L + 0.04, 0.05, 0.07, lerpC(wood, 0x000000, 0.35));
        const nl = Math.max(2, Math.round(L / 1.2) + 1);
        for (let i = 0; i < nl; i++) F.box('std', -L / 2 + 0.06 + ((L - 0.12) * i) / (nl - 1), 0.21, 0.2, 0.06, 0.42, 0.26, lerpC(wood, 0x000000, 0.35));
      }
    }
    // the altar against the end wall, under the gallery
    const aL = sLen(altarSide) / 2, aRun = runs(altarSide, aL - 0.9, aL + 0.9, 0, 1.6, 0.1).find(([p, q]) => q - p > 1.75);
    if (aRun) {
      const F = KC.sub(wf(altarSide, aL, groundY));
      F.w({ mat: MAT.stone }).box('std', 0, 0.47, 0.2, 1.6, 0.94, 0.38, 0xb4ada4);
      F.box('std', 0, 0.955, 0.21, 1.7, 0.03, 0.42, 0x9a9389);
      F.box('std', 0, 0.62, 0.395, 0.9, 0.5, 0.008, 0x1d5c38);
      F.box('std', 0, 0.62, 0.4, 0.12, 0.5, 0.006, 0xd9b24a);
      F.box('std', 0, 0.36, 0.4, 0.9, 0.04, 0.006, 0xd9b24a);
      // the advent wreath: a ring of fir with four candles, one of them pink, two lit
      const W = F.sub(T(-0.42, 0.97, 0.2));
      W.w({ mat: MAT.leaf }).g('std', torus(0.17, 0.05, 5, 14), T(0, 0.03, 0, 0, 1, 1, 1, Math.PI / 2), 0x2a6a3c);
      for (let i = 0; i < 4; i++) {
        const a = Math.PI / 4 + (i * Math.PI) / 2, cx = Math.cos(a) * 0.17, cz = Math.sin(a) * 0.17, ch = 0.14 + i * 0.015;
        W.cyl('std', G.cyl8, cx, 0.03, cz, 0.03 + ch, 0.025, i === 2 ? 0xd88aa8 : 0x6a3a7a);
        if (i < 2) W.g('glow', G.cone6, T(cx, 0.05 + ch, cz, 0, 0.012, 0.05, 0.012), hdr(2.0, 1.25, 0.45), 0.8);
      }
      for (let i = 0; i < 3; i++) W.ball('std', G.ico0, Math.cos(i * 2.1) * 0.24, 0.05, Math.sin(i * 2.1) * 0.24, 0.025, 0xc4161c);
      // a cluster of church candles at the other end
      [[0.3, 0.28, 0.035], [0.42, 0.2, 0.03], [0.52, 0.34, 0.035], [0.36, 0.14, 0.028], [0.6, 0.22, 0.03]].forEach(([u, ch, rr], i) => {
        F.cyl('std', G.cyl8, u, 0.97, 0.14 + (i % 2) * 0.12, 0.97 + ch, rr, 0xf1eadb);
        F.g('glow', G.cone6, T(u, 0.995 + ch, 0.14 + (i % 2) * 0.12, 0, 0.014, 0.055, 0.014), hdr(2.0, 1.25, 0.45), 0.8);
      });
      F.box('gloss', 0, 1.3, 0.04, 0.05, 0.6, 0.03, P.gold); F.box('gloss', 0, 1.42, 0.045, 0.32, 0.05, 0.03, P.gold);
      ctx.halos.push({ p: K0.sub(wf(altarSide, aL, groundY)).pt(0.3, 1.25, 0.3), size: 1.3, c: hdr(1.0, 0.65, 0.3) });
    }
    // a rose window high in the wall opposite the altar, on both faces of the wall
    const rs: Side = altarSide === 'e' ? 'w' : altarSide === 'w' ? 'e' : altarSide === 'n' ? 's' : 'n', rU = sLen(rs) / 2, rY = Math.min(H - 1.0, 4.4);
    if (runs(rs, rU - 0.9, rU + 0.9, rY - 0.9, rY + 0.9, 0.05, false).some(([p, q]) => q - p > 1.75)) {
      for (const outside of [false, true]) {
        const M = outside ? mul(wf(rs, rU, rY), T(0, 0, -t, Math.PI)) : wf(rs, rU, rY);
        const F = K0.w({ lit: outside ? 0.1 : LIT_PROP }).sub(M);
        F.g('std', G.cyl20, T(0, 0, 0.02, 0, 0.78, 0.04, 0.78, Math.PI / 2), st.trim);
        const cols = [hdr(0.9, 0.18, 0.15), hdr(0.2, 0.55, 0.3), hdr(0.95, 0.7, 0.2), hdr(0.25, 0.35, 0.95)];
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          F.g('glow', G.cyl12, T(Math.cos(a) * 0.42, Math.sin(a) * 0.42, 0.045, 0, 0.2, 0.01, 0.2, Math.PI / 2), cols[i % 4], 0.15);
          F.box('std', Math.cos(a) * 0.4, Math.sin(a) * 0.4, 0.05, 0.035, 0.66, 0.012, 0x2a2c31, 0, 0, a + Math.PI / 2);
        }
        F.g('glow', G.cyl12, T(0, 0, 0.045, 0, 0.2, 0.01, 0.2, Math.PI / 2), hdr(1.1, 0.85, 0.35), 0.15);
        F.g('std', torus(0.7, 0.05, 4, 24), T(0, 0, 0.05), st.trim);
      }
    }
    // braced trusses over the open hall: a corbel on each long wall, a curved brace up to every ceiling beam
    const from = alongX ? ix0 : iz0, to = alongX ? ix1 : iz1, nb = Math.max(2, Math.round((to - from) / 1.3)), KT = K0.w({ lit: 0.3, slot: roofSlot });
    for (let i = 1; i < nb; i++) {
      const u = from + ((to - from) * i) / nb;
      if (u < (alongX ? hall.x0 : hall.z0) + 0.2 || u > (alongX ? hall.x1 : hall.z1) - 0.2) continue;
      for (const side of longSides) {
        const s = u - (alongX ? x0 : z0), Fw = KT.sub(wf(side, s, 0));
        Fw.box('std', 0, H - 1.55, 0.09, 0.16, 0.5, 0.18, WOOD_DARK);
        for (let k = 0; k < 4; k++) {
          const a0 = (k / 4) * Math.PI / 2, a1 = ((k + 1) / 4) * Math.PI / 2, R0 = 1.05;
          const p0 = [R0 - Math.cos(a0) * R0, Math.sin(a0) * R0], p1 = [R0 - Math.cos(a1) * R0, Math.sin(a1) * R0];
          const mx = (p0[0] + p1[0]) / 2 + 0.12, my = H - 1.3 + (p0[1] + p1[1]) / 2, len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) + 0.04, ang = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]);
          Fw.box('std', 0, my, mx, 0.12, len, 0.12, WOOD_DARK, 0, Math.PI / 2 - ang, 0);
        }
      }
    }
  }

  // ---- roof ----
  const cornice: Face = { c: lerpC(st.trim, st.ext, 0.25) }, ceil: Face = { c: ceilC, mat: MAT.floor, lit: LIT_CEIL };
  for (const r of [...roofs, ...peaks]) {
    const rx0 = r.x - r.hw, rx1 = r.x + r.hw, rz0 = r.z - r.hd, rz1 = r.z + r.hd;
    KR.faces('std', rx0, rx1, r.y0, r.h, rz0, rz1, { ny: ceil, px: cornice, nx: cornice, pz: cornice, nz: cornice });
    if (r.tag === 'roof') KR.faces('snow', rx0, rx1, r.y0, r.h, rz0, rz1, { py: { c: ROOF_SNOW } });
    beams(KR.w({ lit: 0.3 }), { x0: rx0, x1: rx1, z0: rz0, z1: rz1 }, r.y0, WOOD_DARK);
  }
  const hut = tag === 'hut';
  for (const p of parapets) {
    const px0 = p.x - p.hw, px1 = p.x + p.hw, pz0 = p.z - p.hd, pz1 = p.z + p.hd;
    if (hut) {
      // the fishing huts' roofs have a boarded timber rail: plank panels, a post at each end, a cap rail
      const pf: Face = { c: 0x9a7852, mat: MAT.planks, lit: 0.08 };
      KR.faces('std', px0, px1, p.y0, p.h - 0.06, pz0, pz1, { px: pf, nx: pf, pz: pf, nz: pf });
      const alongP = p.hw > p.hd, e = 0.035;
      KR.bx('std', px0 - (alongP ? 0.01 : e), px1 + (alongP ? 0.01 : e), p.h - 0.07, p.h + 0.01, pz0 - (alongP ? e : 0.01), pz1 + (alongP ? e : 0.01), WOOD_DARK);
      for (const end of [0, 1]) {
        const c = alongP ? (end ? px1 - 0.06 : px0 + 0.06) : (end ? pz1 - 0.06 : pz0 + 0.06);
        if (alongP) KR.bx('std', c - 0.065, c + 0.065, p.y0 - 0.02, p.h + 0.05, pz0 - e, pz1 + e, WOOD_DARK);
        else KR.bx('std', px0 - e, px1 + e, p.y0 - 0.02, p.h + 0.05, c - 0.065, c + 0.065, WOOD_DARK);
      }
      KR.rbox('snow', p.x, p.h + 0.035, p.z, p.hw * 2 + (alongP ? 0 : 0.05), 0.07, p.hd * 2 + (alongP ? 0.05 : 0), 0.03, P.snow);
      continue;
    }
    KR.faces('std', px0, px1, p.y0, p.h - 0.06, pz0, pz1, { px: ext, nx: ext, pz: ext, nz: ext });
    // a stone coping, a little proud of both faces, so the parapet's top edge reads against the snow
    const along = p.hw > p.hd, cop: Face = { c: COPING, mat: MAT.stone, lit: 0.05 };
    KR.faces('std', px0 - (along ? 0.005 : 0.04), px1 + (along ? 0.005 : 0.04), p.h - 0.07, p.h, pz0 - (along ? 0.04 : 0.005), pz1 + (along ? 0.04 : 0.005),
      { px: cop, nx: cop, pz: cop, nz: cop, ny: cop, py: { c: P.snow } });
    KR.rbox('snow', p.x, p.h + 0.025, p.z, p.hw * 2 - 0.02, 0.09, p.hd * 2 - 0.02, 0.04, P.snow);
  }
  // flat roofs: snow banked into the parapet corners and a roof hatch with a vent pipe, both off the walking lines
  for (const r of roofs) {
    if (hut || !parapets.length) continue;
    const rx0 = r.x - r.hw, rx1 = r.x + r.hw, rz0 = r.z - r.hd, rz1 = r.z + r.hd;
    const inPar = (x: number, z: number) => parapets.some((p) => Math.abs(x - p.x) < p.hw + 0.05 && Math.abs(z - p.z) < p.hd + 0.05);
    const corners: [number, number, number, number][] = [];
    for (const [cx, sx] of [[rx0, 1], [rx1, -1]]) for (const [cz, sz] of [[rz0, 1], [rz1, -1]]) {
      if (!inPar(cx + sx * 0.7, cz + sz * 0.12) || !inPar(cx + sx * 0.12, cz + sz * 0.7)) continue;
      corners.push([cx, cz, sx, sz]);
      const R = rng(Math.round(cx * 13 + cz * 7));
      // centred 0.7 m in from both outer faces with a reach of at most 0.6 m, so its outer edge stays buried in the
      // 0.25 m parapet (never through the outside wall) and its bottom stays above the ceiling under the roof slab
      const ex = R.range(0.45, 0.6), ez = R.range(0.45, 0.6), ey = R.range(0.15, 0.2), ccx = cx + sx * 0.7, ccz = cz + sz * 0.7;
      if (Math.min(ccx - rx0, rx1 - ccx) < Math.max(ex, ez) + 0.05 || Math.min(ccz - rz0, rz1 - ccz) < Math.max(ex, ez) + 0.05 || r.h - 0.03 - ey < r.y0 + 0.01)
        throw new Error(`roof drift leaves the roof at ${cx},${cz}`);
      KR.g('snow', G.ico1, T(ccx, r.h - 0.03, ccz, R.range(0, 6), ex, ey, ez), ROOF_SNOW);
    }
    // the hatch goes in the corner furthest from anything walked onto the roof from (stairs, bridges)
    const ways = ctx.map.obstacles.filter((o): o is Box => o.kind === 'box' && (o.tag === 'stair' || o.tag === 'bridge') && o.h > r.h - 0.6 && Math.abs(o.x - r.x) < r.hw + 3 && Math.abs(o.z - r.z) < r.hd + 3);
    const far = corners.map((c) => ({ c, d: Math.min(99, ...ways.map((w) => Math.hypot(w.x - c[0], w.z - c[1]))) })).sort((a, b) => b.d - a.d)[0];
    if (far && rx1 - rx0 > 3.5 && rz1 - rz0 > 3.5) {
      const [cx, cz, sx, sz] = far.c, hx = cx + sx * 1.45, hz = cz + sz * 1.3, y = r.h;
      KR.w({ mat: MAT.planks }).bx('std', hx - 0.45, hx + 0.45, y, y + 0.1, hz - 0.35, hz + 0.35, 0x5a4636);
      KR.bx('std', hx - 0.4, hx + 0.4, y + 0.1, y + 0.13, hz - 0.3, hz + 0.3, 0x6a5440);
      KR.rbox('snow', hx, y + 0.15, hz, 0.78, 0.05, 0.58, 0.02, ROOF_SNOW);
      // a vent stub, low enough (0.28 m with its cap) to stand for nothing a player or a snowball would hit
      KR.cyl('std', G.cyl8, hx + sx * 0.85, y, hz - sz * 0.15, y + 0.2, 0.06, 0x5a5e66);
      KR.g('std', G.cone8, T(hx + sx * 0.85, y + 0.23, hz - sz * 0.15, 0, 0.12, 0.06, 0.12), 0x3c3f45);
      KR.g('snow', G.cone8, T(hx + sx * 0.85, y + 0.28, hz - sz * 0.15, 0, 0.1, 0.03, 0.1), P.snow);
    }
  }
  if (hut) {
    const pipe = hutDressing(ctx, K, KR, st, { x0, x1, z0, z1 }, H, t, roofKind === 'flat', holes, sb);
    hutInterior(ctx, K0.w({ lit: LIT_PROP }), { x0, x1, z0, z1 }, groundY, pipe, wf, runs, sLen, index);
  }
  if (roofKind === 'flat' && st.lights && parapets.length) {
    // a string of bulbs along the parapet that faces the middle of the map
    const side: Side = Math.abs((z0 + z1) / 2) > Math.abs((x0 + x1) / 2) * 0.7 ? ((z0 + z1) / 2 < 0 ? 's' : 'n') : ((x0 + x1) / 2 < 0 ? 'e' : 'w');
    const [ax, bx, , , az, bz] = sb(side, 0.2, sLen(side) - 0.2, 0, 0, 0.05, 0.05), y = H + 0.18;
    const alongSide = side === 'n' || side === 's';
    strand(ctx, new THREE.Vector3(ax, y, alongSide ? (az + bz) / 2 : az), new THREE.Vector3(alongSide ? bx : (ax + bx) / 2, y, alongSide ? (az + bz) / 2 : bz), 0.16, 0.3, index % 2 ? BULBS : null, 0.045, 0.55, { slot: roofSlot, cone: 1 });
  }
  let roofTop = roofKind === 'flat' ? H + 1.1 : H + 0.25, eaves = 0;
  if (peaks.length) { const rise = pitched(ctx, KR, st, tag, x0, x1, z0, z1, H + 0.25, index, roofSlot); roofTop = H + 0.25 + rise + 0.25; eaves = 0.4; }

  return { grp, tag, x0, x1, z0, z1, H, roof: roofKind, roofSlot, floorSlot, floorY, floorRect, lamp: new THREE.Vector3((x0 + x1) / 2, H - 0.5, (z0 + z1) / 2), lampUp: null, reach: 9, reachUp: 9, roofTop, eaves };
}

/**
 * The fishing huts: a drip edge with a snow lip round the roof, corner boards, a tin stovepipe up the wall with the
 * fewest openings, and an augered fishing hole with a tip-up flag on the ice outside it. All of it is within a few
 * centimetres of a wall or flat on the ice (the pipe stands 0.2 m proud at most).
 */
type SB = (side: Side, s0: number, s1: number, y0: number, y1: number, d0: number, d1: number) => [number, number, number, number, number, number];
function hutDressing(ctx: Ctx, K: Kit, KR: Kit, st: Style, r: { x0: number; x1: number; z0: number; z1: number }, H: number, t: number, flatRoof: boolean, holes: Record<Side, Hole[]>, sb: SB): { side: Side; u: number } {
  const { x0, x1, z0, z1 } = r, SIDES: Side[] = ['n', 's', 'w', 'e'];
  const len = (s: Side) => (s === 'n' || s === 's' ? x1 - x0 : z1 - z0);
  const trim: Face = { c: st.trim, lit: 0.05 };
  // corner boards on both faces of each corner
  for (const side of SIDES) for (const s of [0, len(side)]) {
    const a = s === 0 ? -0.035 : s - 0.13, b = s === 0 ? 0.13 : s + 0.035;
    const [bx0, bx1, by0, by1, bz0, bz1] = sb(side, a, b, -0.05, H - 0.02, -0.005, 0.03);
    K.faces('std', bx0, bx1, by0, by1, bz0, bz1, { px: trim, nx: trim, pz: trim, nz: trim });
  }
  if (flatRoof) {
    // drip edge: a fascia board round the roof slab and a narrow ledge under the rail with a lip of snow on it
    for (const side of SIDES) {
      const L = len(side);
      K.bx('std', ...sb(side, -0.05, L + 0.05, H - 0.06, H + 0.26, -0.005, 0.04), st.trim);
      KR.bx('std', ...sb(side, -0.15, L + 0.15, H + 0.2, H + 0.27, 0.0, 0.15), WOOD_DARK);
      const [qx0, qx1, , , qz0, qz1] = sb(side, -0.12, L + 0.12, 0, 0, 0.0, 0.14);
      KR.rbox('snow', (qx0 + qx1) / 2, H + 0.29, (qz0 + qz1) / 2, qx1 - qx0, 0.06, qz1 - qz0, 0.025, P.snow);
    }
  }
  // stovepipe up the side with the least opening
  const open = (s: Side) => holes[s].reduce((a, h) => a + (h.s1 - h.s0) * (h.y1 - h.y0), 0);
  const side = SIDES.slice().sort((a, b) => open(a) - open(b) || len(b) - len(a))[0];
  const L = len(side), free = (u: number) => !holes[side].some((h) => u > h.s0 - 0.3 && u < h.s1 + 0.3);
  const u = [L - 0.55, 0.55, L / 2].find(free) ?? L - 0.55;
  const [cx0, cx1, , , cz0, cz1] = sb(side, u - 0.07, u + 0.07, 0, 0, 0.06, 0.2), px = (cx0 + cx1) / 2, pz = (cz0 + cz1) / 2;
  const top = H + (flatRoof ? 1.45 : 0.9), tin = 0x50545c;
  const [sx0, sx1, , , sz0, sz1] = sb(side, u - 0.07, u + 0.07, 0, 0, -0.01, 0.2);
  // out of the wall through a square thimble plate, a short run, a rounded elbow, then straight up
  const ns = side === 'n' || side === 's', rx = ns ? Math.PI / 2 : 0, rz = ns ? 0 : Math.PI / 2;
  K.g('std', G.cyl8, T((sx0 + sx1) / 2, 1.25, (sz0 + sz1) / 2, 0, 0.068, 0.2, 0.068, rx, rz), tin);
  K.bx('std', ...sb(side, u - 0.17, u + 0.17, 1.08, 1.42, -0.005, 0.018), 0x2e3137);
  const [tx0, tx1, , , tz0, tz1] = sb(side, u - 0.02, u + 0.02, 0, 0, 0.035, 0.065);
  K.g('std', G.cyl8, T((tx0 + tx1) / 2, 1.25, (tz0 + tz1) / 2, 0, 0.078, 0.03, 0.078, rx, rz), 0x3c3f45);
  K.ball('std', G.ico1, px, 1.25, pz, 0.072, tin);
  K.cyl('std', G.cyl8, px, 1.25, pz, top, 0.068, tin);
  for (const y of [1.6, 2.3, H + 0.6]) K.cyl('std', G.cyl8, px, y, pz, y + 0.04, 0.078, 0x3c3f45);
  for (const y of [1.9, H - 0.3]) K.bx('std', ...sb(side, u - 0.02, u + 0.02, y - 0.02, y + 0.02, -0.005, 0.15), P.iron);
  K.g('std', G.cone8, T(px, top + 0.12, pz, 0, 0.16, 0.1, 0.16), P.iron);
  K.cyl('std', G.cyl8, px, top, pz, top + 0.07, 0.035, P.iron);
  K.g('snow', G.cone8, T(px, top + 0.2, pz, 0, 0.13, 0.06, 0.13), P.snow);
  // a fishing hole on the ice: the first clear spot out from the walls
  const map = ctx.map;
  const clear = (x: number, z: number, rad: number) => map.ice.some((q) => x > q.x0 + 0.5 && x < q.x1 - 0.5 && z > q.z0 + 0.5 && z < q.z1 - 0.5)
    && !map.obstacles.some((o) => o.kind === 'cyl' ? Math.hypot(o.x - x, o.z - z) < o.r + rad : Math.abs(o.x - x) < o.hw + rad && Math.abs(o.z - z) < o.hd + rad);
  for (const sd of SIDES) {
    const Ls = len(sd), [ax0, ax1, , , az0, az1] = sb(sd, Ls * 0.3, Ls * 0.3, 0, 0, 1.4, 1.4), hx = (ax0 + ax1) / 2, hz = (az0 + az1) / 2;
    if (!clear(hx, hz, 0.9)) continue;
    const y = 0.012;
    K.cyl('std', G.cyl20, hx, y - 0.01, hz, y + 0.004, 0.2, 0x0b1520);
    K.g('snow', torus(0.25, 0.06, 5, 18), T(hx, y + 0.005, hz, 0, 1, 0.35, 1, Math.PI / 2), P.snowBlue);
    for (let i = 0; i < 5; i++) { const a = i * 1.3 + hx, rr = 0.42 + (i % 2) * 0.1; K.g('snow', G.ico0, T(hx + Math.cos(a) * rr, y + 0.02, hz + Math.sin(a) * rr, a, 0.07, 0.035, 0.06), P.snowBlue); }
    // tip-up: a cross of slats over the hole and a sprung flag
    K.box('std', hx, y + 0.02, hz, 0.7, 0.025, 0.045, WOOD, 0.4);
    K.box('std', hx, y + 0.045, hz, 0.045, 0.025, 0.7, WOOD, 0.4);
    K.cyl('std', G.cyl6, hx + 0.1, y + 0.05, hz - 0.05, y + 0.62, 0.012, P.iron);
    K.box('std', hx + 0.17, y + 0.57, hz - 0.05, 0.13, 0.09, 0.008, 0xe0561c);
    break;
  }
  return { side, u };
}

/**
 * Inside a fishing hut: a bench against the longest blank wall, a little iron stove under the stovepipe's thimble, a
 * net hung on another wall, and the reason for the hut, a hole augered through a hatch in the plank floor with a
 * tip-up over it. Everything stands within 0.4 m of a wall (a body is pushed out to 0.36 m) or lies flat on the floor.
 */
function hutInterior(ctx: Ctx, K: Kit, r: { x0: number; x1: number; z0: number; z1: number }, base: number, pipe: { side: Side; u: number },
  wf: (side: Side, s: number, y: number) => THREE.Matrix4, runs: (side: Side, a: number, b: number, ya: number, yb: number, pad: number, useStairs?: boolean) => [number, number][],
  sLen: (side: Side) => number, index: number) {
  const SIDES: Side[] = ['n', 's', 'w', 'e'], t = 0.3, iron = 0x2a2c31, used: Side[] = [];
  // the stove, if the pipe's wall is clear under the thimble
  const fit = (side: Side, s: number, w: number, y1: number) => runs(side, t, sLen(side) - t, base, y1, 0.05).some(([p, q]) => p <= s - w / 2 + 0.01 && q >= s + w / 2 - 0.01);
  if (fit(pipe.side, pipe.u, 0.48, base + 1.3)) {
    const F = K.sub(wf(pipe.side, pipe.u, base));
    for (const sx of [-0.15, 0.15]) for (const sz of [0.1, 0.32]) F.box('std', sx, 0.06, sz, 0.04, 0.12, 0.04, iron);
    F.box('std', 0, 0.36, 0.21, 0.42, 0.48, 0.36, 0x33363c);
    F.box('std', 0, 0.61, 0.21, 0.46, 0.03, 0.4, 0x1f2125);
    F.box('std', 0, 0.33, 0.392, 0.26, 0.2, 0.012, 0x1f2125);
    F.w({ lit: 0 }).box('glow', 0, 0.29, 0.4, 0.2, 0.035, 0.006, hdr(1.8, 0.55, 0.1));
    F.cyl('std', G.cyl8, 0, 0.625, 0.13, 1.25 - 0.05, 0.06, 0x50545c);
    F.ball('std', G.ico1, 0, 1.25, 0.13, 0.064, 0x50545c);
    F.g('std', G.cyl8, T(0, 1.25, 0.065, 0, 0.06, 0.13, 0.06, Math.PI / 2), 0x50545c);
    F.box('std', 0, 1.25, 0.008, 0.3, 0.3, 0.016, 0x2e3137);
    ctx.halos.push({ p: K.sub(wf(pipe.side, pipe.u, base)).pt(0, 0.3, 0.5), size: 0.8, c: hdr(0.8, 0.3, 0.08) });
    used.push(pipe.side);
  }
  // the bench along the longest free stretch of another wall
  const R = rng(index * 17 + 5);
  const bench = SIDES.filter((sd) => !used.includes(sd)).map((side) => ({ side, run: runs(side, t + 0.05, sLen(side) - t - 0.05, base, base + 0.95, 0.06).sort((p, q) => (q[1] - q[0]) - (p[1] - p[0]))[0] }))
    .filter((c) => c.run && c.run[1] - c.run[0] > 0.9).sort((a, b) => (b.run[1] - b.run[0]) - (a.run[1] - a.run[0]))[0];
  if (bench) {
    const L = Math.min(1.7, bench.run[1] - bench.run[0] - 0.1), F = K.w({ mat: MAT.planks }).sub(wf(bench.side, (bench.run[0] + bench.run[1]) / 2, base));
    F.box('std', 0, 0.43, 0.17, L, 0.05, 0.32, 0x8a6a46);
    for (const sx of [-1, 1]) F.box('std', sx * (L / 2 - 0.12), 0.2, 0.17, 0.05, 0.41, 0.26, WOOD_DARK);
    F.box('std', 0, 0.2, 0.05, L - 0.2, 0.06, 0.03, WOOD_DARK);
    // a tackle box and a thermos on it
    F.box('std', -L / 2 + 0.35, 0.53, 0.17, 0.32, 0.15, 0.2, [0x2f5f3a, 0x7a2a22, 0x2a4a6a][index % 3]);
    F.box('std', -L / 2 + 0.35, 0.615, 0.17, 0.08, 0.02, 0.03, 0x1b1c20);
    F.cyl('std', G.cyl8, L / 2 - 0.3, 0.455, 0.2, 0.72, 0.045, 0xa83228);
    F.cyl('std', G.cyl8, L / 2 - 0.3, 0.72, 0.2, 0.76, 0.04, 0x1b1c20);
    used.push(bench.side);
  }
  // a fishing net with cork floats hung on a free wall, high
  for (const side of SIDES) {
    if (used.includes(side)) continue;
    const run = runs(side, t + 0.1, sLen(side) - t - 0.1, base + 1.0, base + 2.0, 0.1).find(([p, q]) => q - p > 1.1);
    if (!run) continue;
    const F = K.sub(wf(side, (run[0] + run[1]) / 2, base + 1.55)), W = 0.95, Hn = 0.75;
    for (let i = 0; i <= 6; i++) { const x = -W / 2 + (W * i) / 6; F.box('std', x, -0.04 * Math.sin((i / 6) * Math.PI), 0.02, 0.012, Hn, 0.008, 0x8d917c, 0, 0, (i - 3) * 0.03); }
    for (let j = 0; j <= 5; j++) { const y = Hn / 2 - (Hn * j) / 5, sag = 0.05 * Math.sin((j / 5) * Math.PI); F.box('std', 0, y - sag, 0.024, W, 0.012, 0.008, 0x8d917c); }
    F.box('std', 0, Hn / 2 + 0.03, 0.03, W + 0.12, 0.035, 0.035, WOOD_DARK);
    for (let i = 0; i < 4; i++) F.g('std', G.cyl8, T(-W / 2 + 0.12 + (i * (W - 0.24)) / 3, Hn / 2 - 0.02, 0.04, 0, 0.045, 0.07, 0.045, Math.PI / 2), 0xc88a3a);
    break;
  }
  // the hole through a hatch in the floor, with a tip-up over it
  const cx = (r.x0 + r.x1) / 2 + R.range(-0.2, 0.2), cz = (r.z0 + r.z1) / 2 + R.range(-0.2, 0.2), y = base;
  const KH = K.sub(T(cx, y, cz, R.range(0, 1.5)));
  for (const [x, z, w, d] of [[0, -0.33, 0.72, 0.06], [0, 0.33, 0.72, 0.06], [-0.33, 0, 0.06, 0.6], [0.33, 0, 0.06, 0.6]]) KH.box('std', x, 0.006, z, w, 0.012, d, WOOD_DARK);
  KH.box('std', 0, 0.002, 0, 0.6, 0.004, 0.6, 0x3a2a1c);
  KH.cyl('std', G.cyl20, 0, 0.004, 0, 0.008, 0.19, 0x0b1520);
  KH.g('snow', torus(0.2, 0.035, 5, 18), T(0, 0.01, 0, 0, 1, 0.3, 1, Math.PI / 2), P.snowBlue);
  KH.box('std', 0, 0.022, 0, 0.62, 0.022, 0.04, WOOD);
  KH.cyl('std', G.cyl6, 0.08, 0.03, 0, 0.5, 0.01, P.iron);
  KH.box('std', 0.14, 0.46, 0, 0.12, 0.08, 0.006, 0xe0561c);
  // an ice auger leaning in a corner
  const cs = SIDES.find((sd) => !used.includes(sd) && fit(sd, 0.5, 0.2, base + 1.2));
  if (!cs) return;
  const FA = K.sub(wf(cs, 0.5, base));
  FA.cyl('std', G.cyl6, 0, 0, 0.12, 1.15, 0.022, 0x8a8f99);
  FA.g('std', G.cyl8, T(0, 0.18, 0.12, 0, 0.06, 0.3, 0.06), 0x6a6e78);
  FA.box('std', 0, 1.15, 0.12, 0.42, 0.03, 0.03, 0xa83228);
}

/** a gable roof standing on the slab whose top is at y0 */
function pitched(ctx: Ctx, K0: Kit, st: Style, tag: string, x0: number, x1: number, z0: number, z1: number, y0: number, index: number, slot: number): number {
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
  return rise;
}

/** the room lanterns: one under the roof, one under the upper floor, each where nothing stands underneath */
function lantern(ctx: Ctx, K0: Kit, h: HouseInfo, stairGroups: Box[][]) {
  const t = 0.3, st = STYLES[h.tag];
  const blocked = (x: number, z: number) => stairGroups.some((l) => l.some((b) => Math.abs(x - b.x) < b.hw + 0.5 && Math.abs(z - b.z) < b.hd + 0.5));
  const floors = ctx.map.obstacles.filter((o): o is Box => o.kind === 'box' && o.grp === h.grp && o.tag === 'floor' && o.y0 > 0.05);
  const underFloor = (x: number, z: number) => floors.some((o) => Math.abs(x - o.x) < o.hw && Math.abs(z - o.z) < o.hd);
  /** hang one from the ceiling at ceilY over the floor at fy, over (wantFloor) or beside the upper floor */
  const hang = (wantFloor: boolean, slot: number, ceilY: number, fy: number, any = false) => {
    let best: [number, number] | null = null, bd = 1e9;
    const cx = (h.x0 + h.x1) / 2, cz = (h.z0 + h.z1) / 2;
    for (let i = 1; i < 8; i++) for (let j = 1; j < 8; j++) {
      const x = h.x0 + t + ((h.x1 - h.x0 - 2 * t) * i) / 8, z = h.z0 + t + ((h.z1 - h.z0 - 2 * t) * j) / 8;
      if (!any && (underFloor(x, z) !== wantFloor || (wantFloor && blocked(x, z)))) continue;
      // keep clear of the edge of a loft
      if (!any && (underFloor(x + 0.8, z) !== wantFloor || underFloor(x - 0.8, z) !== wantFloor || underFloor(x, z + 0.8) !== wantFloor || underFloor(x, z - 0.8) !== wantFloor)) continue;
      const d = Math.hypot(x - cx, z - cz); if (d < bd) { bd = d; best = [x, z]; }
    }
    if (!best) return null;
    // low rooms get a small lamp tight under the ceiling so nobody walks into its glare
    const room = ceilY - fy, k = THREE.MathUtils.clamp((room - 1.9) / 0.9, 0.55, 1);
    const [x, z] = best, drop = THREE.MathUtils.clamp(room - 2.35, 0.12, 0.55), y = ceilY - drop - 0.2 * k;
    const K = K0.w({ slot });
    K.bx('std', x - 0.012, x + 0.012, y + 0.14 * k, ceilY, z - 0.012, z + 0.012, P.iron);
    K.g('std', G.cone6, T(x, y + 0.1 * k, z, 0, 0.17 * k, 0.1 * k, 0.17 * k), P.iron);
    K.cyl('glow', G.cyl6, x, y - 0.14 * k, z, y + 0.06 * k, 0.1 * k, hdr(1.7, 1.1, 0.5).multiplyScalar(0.6 + 0.4 * k));
    K.cyl('std', G.cyl6, x, y - 0.18 * k, z, y - 0.14 * k, 0.12 * k, P.iron);
    ctx.halos.push({ p: new THREE.Vector3(x, y - 0.04, z), size: 1.5 * k * k, c: hdr(1.0, 0.62, 0.28) });
    // something on the floor under it: a rug, a church runner, straw in the barn
    if (fy < 0.1 && st.rug !== 'none') {
      const W = h.x1 - h.x0, D = h.z1 - h.z0, long = W >= D;
      const KL = K0.w({ lit: LIT_FLOOR });
      if (st.rug === 'runner') {
        const hw = long ? W / 2 - 1.2 : 0.55, hd = long ? 0.55 : D / 2 - 1.2;
        KL.faces('std', cx - hw, cx + hw, 0, 0.045, cz - hd, cz + hd, { py: { c: 0x7a1f24 } });
        KL.faces('std', cx - hw + 0.1, cx + hw - 0.1, 0, 0.053, cz - hd + 0.1, cz + hd - 0.1, { py: { c: 0x93282c } });
      } else if (st.rug === 'straw') {
        // loose hay swept against the walls: three or four drifts, each a couple of low flattened mounds hard against
        // the boards (under 0.15 m, inside 0.4 m of the wall, so nothing reads as cover) with wisps thinning out
        // into the room. Muted towards the floor colour; each wisp a little higher than the last so no tops coplanar.
        const R = rng(Math.round(x * 31 + z * 7)), KS = K0.w({ mat: MAT.hay, lit: 0.45 }), nW = ctx.mobile ? 26 : 64;
        const walls = ctx.map.obstacles.filter((o): o is Box => o.kind === 'box' && o.grp === h.grp && o.y0 < 0.3 && o.h > 1.2 && !['floor', 'roof', 'peak', 'stair', 'parapet'].includes(o.tag));
        const solid = (px: number, pz: number) => walls.some((o) => Math.abs(px - o.x) < o.hw - 0.01 && Math.abs(pz - o.z) < o.hd - 0.01);
        const inside = (px: number, pz: number, m: number) => !blocked(px, pz) && px > h.x0 + t + m && px < h.x1 - t - m && pz > h.z0 + t + m && pz < h.z1 - t - m;
        // candidate spots on the four inner faces: (point on the face, inward normal, along-wall direction)
        const faces: [number, number, number, number][] = [];
        const ix0 = h.x0 + t, ix1 = h.x1 - t, iz0 = h.z0 + t, iz1 = h.z1 - t;
        for (let u = ix0 + 0.9; u <= ix1 - 0.9; u += 0.3) { faces.push([u, iz0, 0, 1]); faces.push([u, iz1, 0, -1]); }
        for (let v = iz0 + 0.9; v <= iz1 - 0.9; v += 0.3) { faces.push([ix0, v, 1, 0]); faces.push([ix1, v, -1, 0]); }
        const ok = (f: [number, number, number, number]) => {
          const [fx, fz, nx, nz] = f, ax = -nz, az = nx;
          for (const s of [-0.8, -0.4, 0, 0.4, 0.8]) {
            const px = fx + ax * s, pz = fz + az * s;
            if (!solid(px - nx * 0.12, pz - nz * 0.12) || !inside(px + nx * 0.45, pz + nz * 0.45, -0.2)) return false;
          }
          return true;
        };
        const spots: [number, number, number, number][] = [];
        for (const f of faces.filter(ok).sort(() => R.next() - 0.5)) {
          if (spots.length >= (ctx.mobile ? 3 : 4)) break;
          if (spots.some((q) => Math.hypot(q[0] - f[0], q[1] - f[1]) < 2.2)) continue;
          spots.push(f);
        }
        let k = 0;
        spots.forEach(([fx, fz, nx, nz], si) => {
          const ax = -nz, az = nx, yaw = Math.atan2(ax, az) - Math.PI / 2;
          // the mounds: long along the wall, shallow, sunk into the floor
          const nm = R.int(2, 3);
          for (let m = 0; m < nm; m++) {
            const s = R.range(-0.55, 0.55), L = R.range(0.4, 0.65), Dp = R.range(0.22, 0.3), Hh = R.range(0.1, 0.14);
            const px = fx + ax * s + nx * (Dp * 0.55), pz = fz + az * s + nz * (Dp * 0.55);
            KS.g('std', G.ico1, T(px, -Hh * 0.15 + m * 0.004, pz, yaw + R.range(-0.25, 0.25), L, Hh, Dp), [0x95804f, 0x8a7548, 0xa08a5a][(m + si) % 3]);
          }
          // the wisps: densest at the wall, thinning out over about a metre
          const per = Math.round(nW / Math.max(1, spots.length));
          for (let i = 0, made = 0; i < per * 3 && made < per; i++) {
            const d = 0.12 + Math.min(1.1, -Math.log(1 - R.next() * 0.98) * 0.32), s = R.range(-1, 1) * (0.9 - d * 0.3);
            const px = fx + ax * s + nx * d, pz = fz + az * s + nz * d;
            if (!inside(px, pz, 0.05)) continue;
            const L = R.range(0.16, 0.36), W = R.range(0.02, 0.04);
            KS.g('std', G.box, T(px, 0.037 + k * 0.0005, pz, yaw + R.range(-0.7, 0.7), L, 0.008, W), [0x9a845a, 0x8f7a52, 0xa38d60][k % 3]);
            k++; made++;
          }
        });
      } else if (!blocked(x, z)) {
        const rw = Math.min(2.6, W - 2.4), rd = Math.min(1.8, D - 2.4);
        if (rw > 1 && rd > 0.8) {
          KL.faces('std', x - rw / 2, x + rw / 2, 0, 0.045, z - rd / 2, z + rd / 2, { py: { c: 0x7a1f24 } });
          KL.faces('std', x - rw / 2 + 0.14, x + rw / 2 - 0.14, 0, 0.053, z - rd / 2 + 0.14, z + rd / 2 - 0.14, { py: { c: 0xb8923e } });
          KL.faces('std', x - rw / 2 + 0.2, x + rw / 2 - 0.2, 0, 0.061, z - rd / 2 + 0.2, z + rd / 2 - 0.2, { py: { c: 0x8c2a2c } });
        }
      }
    }
    return new THREE.Vector3(x, y - 0.1, z);
  };
  const whole = !!h.floorRect && h.floorRect.x1 - h.floorRect.x0 > h.x1 - h.x0 - 0.1 && h.floorRect.z1 - h.floorRect.z0 > h.z1 - h.z0 - 0.1;
  const upY = h.floorY < Infinity ? h.floorY + 0.2 : 0;
  // under the roof: over the open part of the room, or over the upper floor if that covers everything
  const top = hang(false, h.roofSlot, h.H, whole ? upY : 0) ?? (h.floorY < Infinity ? hang(true, h.roofSlot, h.H, upY, true) : null);
  const low = h.floorY < Infinity ? hang(true, h.floorSlot, h.floorY, 0) : null;
  const reach = (p: THREE.Vector3) => 1.2 * Math.max(...[h.x0, h.x1].flatMap((x) => [h.z0, h.z1].flatMap((z) => [0, h.H].map((y) => Math.hypot(p.x - x, p.y - y, p.z - z)))));
  h.lamp.copy(low ?? top ?? h.lamp); h.lampUp = top;
  h.reach = reach(h.lamp); h.reachUp = top ? reach(top) : h.reach;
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
  // a flight that starts high up (the upper flight of a tower) is solid down to the ground: board it in as a stair
  // tower in lighter weathered planks with a frame, so it reads as built, not as a dark block
  const tower = !inside && !stone && f.h - f.y0 > 1.3;
  const side: Face = stone ? { c: 0x7b7780, mat: MAT.stone } : tower ? { c: 0x86684a, mat: MAT.planks, lit: 0.06 } : { c: inside ? 0x6b4a2e : 0x6a4a30, mat: MAT.planks, lit };
  const tread: Face = inside ? { c: 0xb08552, mat: MAT.floor, lit } : stone ? { c: SNOW_STEP, mat: MAT.none } : { c: 0x9a7248, mat: MAT.snowyFloor };
  const riser: Face = stone ? { c: 0x65616b, mat: MAT.stone } : { c: inside ? 0x5e4028 : WOOD_DARK, lit };
  const K = K0;
  steps.forEach((s, i) => {
    const x0 = s.x - s.hw, x1 = s.x + s.hw, z0 = s.z - s.hd, z1 = s.z + s.hd, prev = i ? steps[i - 1].h : s.y0, end = i === n - 1;
    // the body: its two flanks
    K.faces('std', x0, x1, s.y0 - (s.y0 < 0.01 ? 0.25 : 0), s.h, z0, z1, dx ? { pz: side, nz: side, ny: s.y0 > 0.01 ? side : null } : { px: side, nx: side, ny: s.y0 > 0.01 ? side : null });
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
  if (tower && n > 1) {
    // frame on both flanks (a few centimetres proud of the boards): corner and middle posts, a sill, a stringer under
    // the steps and cross braces between the posts
    const along = !!dx, sgn = along ? dx : dz;
    const u0 = along ? (sgn > 0 ? f.x - f.hw : f.x + f.hw) : (sgn > 0 ? f.z - f.hd : f.z + f.hd);
    const u1 = along ? (sgn > 0 ? last.x + last.hw : last.x - last.hw) : (sgn > 0 ? last.z + last.hd : last.z - last.hd);
    const half = along ? f.hd : f.hw, c0 = along ? f.z : f.x, base = f.y0 - 0.2, L = Math.abs(u1 - u0);
    const hAt = (u: number) => { const t = Math.abs(u - u0) / L; return f.h + (last.h - f.h) * Math.min(1, t * n / Math.max(1, n - 1)); };
    const dark = 0x4a3524, mid = 0x5c412b;
    for (const sd of [-1, 1]) {
      const off = c0 + sd * (half + 0.03);
      // a box with its long axis along the run at (u, y), rotated by `tilt` in the vertical plane of the flank
      const piece = (u: number, y: number, len: number, hgt: number, tilt: number, c: number) => {
        if (along) K.box('std', u, y, off, len, hgt, 0.07, c, 0, 0, tilt * sgn);
        else K.box('std', off, y, u, 0.07, hgt, len, c, 0, -tilt * sgn, 0);
      };
      const um = (u0 + u1) / 2;
      for (const u of [u0 + (u1 - u0) * 0.025, um, u1 - (u1 - u0) * 0.025]) { const top = hAt(u) - 0.02; piece(u, (base + top) / 2, 0.16, top - base, 0, dark); }
      piece(um, f.y0 + 0.1, L, 0.14, 0, mid);
      const rise = last.h - f.h, ang = Math.atan2(rise, L * (n - 1) / n);
      piece(um, (f.h + last.h) / 2 - 0.32, Math.hypot(L, rise), 0.16, ang, mid);
      // cross braces in each bay, below the stringer
      for (const [a, b] of [[u0, um], [um, u1]]) {
        const top = Math.min(hAt(a), hAt(b)) - 0.55, bot = f.y0 + 0.2, w = Math.abs(b - a), hh = top - bot;
        if (hh < 0.4) continue;
        const d = Math.hypot(w, hh), t = Math.atan2(hh, w);
        piece((a + b) / 2, (top + bot) / 2, d - 0.1, 0.11, t, mid); piece((a + b) / 2, (top + bot) / 2, d - 0.1, 0.11, -t, mid);
      }
    }
  }
}

function deck(ctx: Ctx, K: Kit, l: Box[]) {
  for (const b of l) {
    const x0 = b.x - b.hw, x1 = b.x + b.hw, z0 = b.z - b.hd, z1 = b.z + b.hd;
    if (b.tag === 'rail') {
      // a boarded balustrade: boards, posts a little proud of them, a cap rail with snow on it
      const f: Face = { c: WOOD, mat: MAT.planks }, thinX = b.hw < b.hd, L = (thinX ? b.hd : b.hw) * 2;
      K.faces('std', x0, x1, b.y0, b.h, z0, z1, { px: f, nx: f, pz: f, nz: f });
      const n = Math.max(1, Math.round(L / 1.5));
      for (let i = 0; i <= n; i++) {
        const u = -L / 2 + 0.07 + ((L - 0.14) * i) / n;
        if (thinX) K.bx('std', x0 - 0.025, x1 + 0.025, b.y0 - 0.02, b.h - 0.02, b.z + u - 0.07, b.z + u + 0.07, 0x5f422b);
        else K.bx('std', b.x + u - 0.07, b.x + u + 0.07, b.y0 - 0.02, b.h - 0.02, z0 - 0.025, z1 + 0.025, 0x5f422b);
      }
      K.bx('std', x0 - (thinX ? 0.04 : 0), x1 + (thinX ? 0.04 : 0), b.h - 0.07, b.h, z0 - (thinX ? 0 : 0.04), z1 + (thinX ? 0 : 0.04), 0x5f422b);
      K.rbox('snow', b.x, b.h + 0.03, b.z, b.hw * 2 + (thinX ? 0.05 : -0.02), 0.09, b.hd * 2 + (thinX ? -0.02 : 0.05), 0.04, P.snow);
      // the plaza's bridges carry a string of lights on the outside of each rail
      if (ctx.plaza && l.some((q) => q.tag === 'bridge') && L > 2.5) {
        const deckBox = l.find((q) => q.tag === 'bridge')!, out = thinX ? Math.sign(b.x - deckBox.x) || 1 : Math.sign(b.z - deckBox.z) || 1, y = b.h - 0.16;
        const A = thinX ? new THREE.Vector3(b.x + out * (b.hw + 0.05), y, z0 + 0.15) : new THREE.Vector3(x0 + 0.15, y, b.z + out * (b.hd + 0.05));
        const Bv = thinX ? new THREE.Vector3(b.x + out * (b.hw + 0.05), y, z1 - 0.15) : new THREE.Vector3(x1 - 0.15, y, b.z + out * (b.hd + 0.05));
        strand(ctx, A, Bv, 0.1, 0.4, null, 0.045, 0.55, { cone: 1 });
      }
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
