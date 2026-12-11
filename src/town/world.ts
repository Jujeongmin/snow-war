// The town: a snowed-in neighbourhood of gabled houses on a street grid, laid out from a seed. Everything Santa can
// stand on is a "solid": a footprint with a top surface (flat or a gable roof) and an underside. Collision is
// column-wise: at any (x, z) the solids give the spans that are filled, so roofs, chimneys, sheds and fences are all
// walkable and the slopes are exact. Units are metres, y up, north is -z.

export interface Solid {
  x0: number; x1: number; z0: number; z1: number;
  /** flat top, or the eave height of a gable */
  y: number;
  /** gable: slope (rise per metre across the ridge), ridge axis, ridge position, half span (walls) */
  gable?: { p: number; axis: 'x' | 'z'; c: number; hw: number };
  /** underside: 0 for walls and boxes; overhangs are a thin slab */
  bottom: number;
  kind: 'wall' | 'roof' | 'chimney' | 'box' | 'fence' | 'trunk';
  /** house index for roofs and chimneys */
  house?: number;
}

export interface House {
  i: number; cx: number; cz: number;
  /** width along the ridge, depth across it, wall height, slope, overhang */
  w: number; d: number; h: number; p: number; o: number;
  axis: 'x' | 'z';
  /** which way the front door faces: +1 / -1 along the axis across the ridge */
  front: 1 | -1;
  ridge: number;
  chimney: { x: number; z: number; top: number; r: number };
  wall: number; trim: number; roof: number; door: number;
  storeys: 1 | 2;
  /** step-ups next to the house that lead to the eaves (shed, woodpile, porch roof) */
}

export interface Prop { kind: 'pine' | 'lamp' | 'snowman' | 'shed' | 'woodpile' | 'porch' | 'fence' | 'mailbox' | 'bench'; x: number; z: number; r: number; s: number; w?: number; d?: number; h?: number }

export interface Town {
  houses: House[];
  solids: Solid[];
  props: Prop[];
  roads: { x0: number; x1: number; z0: number; z1: number }[];
  half: number;
  /** cells of solids for fast lookup */
  grid: Map<number, Solid[]>;
  spawn: { x: number; z: number; yaw: number };
  /** the town tree, in the back gardens of the middle block (seen over the roofs) */
  plaza: { x: number; z: number; r: number };
  /** the quiet back-garden spot the tree would take by default (the hunt keeps its jail there when the tree moves) */
  yard: { x: number; z: number; r: number };
}

export function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const WALLS = [0xa8322d, 0xe8dcc2, 0x3d6b8f, 0x4c7a55, 0xd9a441, 0x8a5a9a, 0xc9634a, 0x6b8fa8, 0xf0e6d0, 0x2f4f6f];
const ROOFS = [0x3a2c2a, 0x2c3440, 0x4a2a26, 0x33402f];

const CELL = 8;
const key = (i: number, j: number) => (i + 512) * 1024 + (j + 512);

/** plazaAt: put the town tree there instead of in the middle block's gardens (the hunt puts it on a crossroads) */
export function makeTown(seed = 1224, plazaAt?: { x: number; z: number }): Town {
  const R = rng(seed);
  const houses: House[] = [], solids: Solid[] = [], props: Prop[] = [], roads: Town['roads'] = [];
  // streets: 4 x 4 lines, 46 m apart, 8 m wide; blocks between them
  const lines = [-69, -23, 23, 69], RW = 8, half = 92;
  for (const c of lines) { roads.push({ x0: -half, x1: half, z0: c - RW / 2, z1: c + RW / 2 }); roads.push({ x0: c - RW / 2, x1: c + RW / 2, z0: -half, z1: half }); }

  const addHouse = (cx: number, cz: number, w: number, d: number, front: 1 | -1, twoStorey: boolean) => {
    const i = houses.length, axis: 'x' | 'z' = 'x';
    const h = twoStorey ? 5.6 : 3.1, p = 0.62 + R() * 0.3, o = 0.45;
    const ridge = h + (d / 2) * p;
    // the chimney rises through one slope near an end of the ridge
    const cxo = (R() < 0.5 ? -1 : 1) * (w / 2 - 1.1), czo = (R() < 0.5 ? -1 : 1) * Math.min(d / 2 - 1.0, 1.2);
    const roofAt = h + (d / 2 - Math.abs(czo)) * p;
    const ch = { x: cx + cxo, z: cz + czo, top: Math.max(ridge + 0.55, roofAt + 1.0), r: 0.42 };
    const hs: House = { i, cx, cz, w, d, h, p, o, axis, front, ridge, chimney: ch, storeys: twoStorey ? 2 : 1,
      wall: WALLS[Math.floor(R() * WALLS.length)], trim: 0xf4efe6, roof: ROOFS[Math.floor(R() * ROOFS.length)], door: [0x7a1f1f, 0x1f3d5a, 0x2f5a35, 0x5a3a1f][Math.floor(R() * 4)] };
    houses.push(hs);
    // walls + roof as one gable solid over the footprint, and a thin overhang all round
    solids.push({ x0: cx - w / 2, x1: cx + w / 2, z0: cz - d / 2, z1: cz + d / 2, y: h, gable: { p, axis, c: cz, hw: d / 2 }, bottom: 0, kind: 'wall', house: i });
    solids.push({ x0: cx - w / 2 - o, x1: cx + w / 2 + o, z0: cz - d / 2 - o, z1: cz + d / 2 + o, y: h, gable: { p, axis, c: cz, hw: d / 2 }, bottom: h - o * p - 0.28, kind: 'roof', house: i });
    solids.push({ x0: ch.x - ch.r, x1: ch.x + ch.r, z0: ch.z - ch.r, z1: ch.z + ch.r, y: ch.top, bottom: 0, kind: 'chimney', house: i });
    return hs;
  };

  const blocks: [number, number][] = [];
  for (let a = 0; a < lines.length - 1; a++) for (let b = 0; b < lines.length - 1; b++) blocks.push([(lines[a] + lines[a + 1]) / 2, (lines[b] + lines[b + 1]) / 2]);
  // blocks are 38 m inside the kerbs: a row of houses along the north street and one along the south street,
  // close enough along a row to run from roof to roof, a back garden between the rows
  for (const [bx, bz] of blocks) {
    for (const side of [-1, 1] as const) {
      const n = 3, span = 34, gaps = [1.6 + R() * 1.6, 1.6 + R() * 1.6];
      const ws = [0, 0, 0].map(() => 8.5 + R() * 2.5);
      const total = ws.reduce((s, v) => s + v, 0) + gaps[0] + gaps[1];
      let x = bx - Math.min(span, total) / 2;
      for (let k = 0; k < n; k++) {
        const w = ws[k], d = 7 + R() * 1.5;
        const cz = bz + side * (19 - 5.5 - d / 2);
        addHouse(x + w / 2, cz, w, d, side, R() < 0.45);
        x += w + (gaps[k] ?? 0);
      }
    }
  }
  // step-ups: every house gets something to climb its eaves from (shed, woodpile, porch roof on the 2-storey ones)
  for (const hs of houses) {
    const back = -hs.front, ez = hs.cz + back * (hs.d / 2 + 1.2);
    const ex = hs.cx + (R() - 0.5) * (hs.w - 3);
    if (hs.storeys === 2) {
      // a porch roof at 2.7 m on the front, a shed at the back
      props.push({ kind: 'porch', x: hs.cx + (R() - 0.5) * 2, z: hs.cz + hs.front * (hs.d / 2 + 1.0), r: 0, s: 1, w: 3.2, d: 2.0, h: 2.75 });
    }
    if (R() < 0.6) props.push({ kind: 'shed', x: ex, z: ez + back * 0.6, r: 0, s: 1, w: 2.4, d: 2.0, h: 1.75 });
    else props.push({ kind: 'woodpile', x: ex, z: ez, r: 0, s: 1, w: 2.2, d: 1.0, h: 1.4 });
  }
  for (const pr of props) {
    if (pr.kind === 'porch') solids.push({ x0: pr.x - pr.w! / 2, x1: pr.x + pr.w! / 2, z0: pr.z - pr.d! / 2, z1: pr.z + pr.d! / 2, y: pr.h!, bottom: pr.h! - 0.25, kind: 'box' });
    else solids.push({ x0: pr.x - pr.w! / 2, x1: pr.x + pr.w! / 2, z0: pr.z - pr.d! / 2, z1: pr.z + pr.d! / 2, y: pr.h!, bottom: 0, kind: 'box' });
  }
  // street lamps along the roads, pines and snowmen in the gardens
  for (const c of lines) for (let t = -half + 10; t < half; t += 18) {
    if (lines.some((l) => Math.abs(l - t) < 7)) continue;
    props.push({ kind: 'lamp', x: c + RW / 2 + 0.8, z: t, r: 0, s: 1 });
    props.push({ kind: 'lamp', x: t + 9, z: c - RW / 2 - 0.8, r: 0, s: 1 });
  }
  const free = (x: number, z: number, r: number) => !solids.some((s) => x > s.x0 - r && x < s.x1 + r && z > s.z0 - r && z < s.z1 + r) && !roads.some((q) => x > q.x0 - r && x < q.x1 + r && z > q.z0 - r && z < q.z1 + r);
  for (let k = 0; k < 420; k++) {
    const x = (R() * 2 - 1) * (half + 30), z = (R() * 2 - 1) * (half + 30), s = 0.8 + R() * 0.9;
    const outside = Math.abs(x) > half - 2 || Math.abs(z) > half - 2;
    if (!outside && R() < 0.55) continue;
    if (!free(x, z, 1.5 * s)) continue;
    props.push({ kind: 'pine', x, z, r: R() * 6.28, s: outside ? s * 1.4 : s });
    if (!outside) solids.push({ x0: x - 0.3 * s, x1: x + 0.3 * s, z0: z - 0.3 * s, z1: z + 0.3 * s, y: 2.0 * s, bottom: 0, kind: 'trunk' });
  }
  for (let k = 0; k < 60; k++) {
    const x = (R() * 2 - 1) * (half - 6), z = (R() * 2 - 1) * (half - 6);
    if (!free(x, z, 1.4)) continue;
    props.push({ kind: 'snowman', x, z, r: R() * 6.28, s: 0.8 + R() * 0.4 });
    solids.push({ x0: x - 0.4, x1: x + 0.4, z0: z - 0.4, z1: z + 0.4, y: 1.4, bottom: 0, kind: 'box' });
    if (props.filter((p) => p.kind === 'snowman').length >= 14) break;
  }

  // the town tree stands in the middle block's gardens: clear the pines and snowmen there, a solid core to bump into
  // (the spot in the middle gardens furthest from any house, shed or woodpile)
  const plaza = { x: 0, z: 0, r: 3.2 };
  let bestGap = -1;
  for (let x = -14; x <= 14; x += 0.5) for (let z = -2; z <= 2; z += 0.5) {
    let gap = 1e9;
    for (const q of solids) if (q.kind === 'wall' || (q.kind === 'box' && q.bottom === 0 && q.x1 - q.x0 > 1)) gap = Math.min(gap, Math.max(q.x0 - x, x - q.x1, q.z0 - z, z - q.z1, 0));
    gap -= Math.abs(x) * 0.02; // (nearer the middle, all else equal)
    if (gap > bestGap) { bestGap = gap; plaza.x = x; plaza.z = z; }
  }
  const yard = { ...plaza };
  if (plazaAt) { plaza.x = plazaAt.x; plaza.z = plazaAt.z; }
  const clear = (x: number, z: number) => Math.hypot(x - plaza.x, z - plaza.z) > plaza.r + 2.2 && Math.hypot(x - yard.x, z - yard.z) > yard.r + 2.2 && Math.hypot(x - (yard.x - yard.r - 3), z - yard.z) > 3.2;
  for (let k = props.length - 1; k >= 0; k--) if ((props[k].kind === 'pine' || props[k].kind === 'snowman') && !clear(props[k].x, props[k].z)) props.splice(k, 1);
  for (let k = solids.length - 1; k >= 0; k--) { const q = solids[k]; if ((q.kind === 'trunk' || (q.kind === 'box' && q.y === 1.4 && q.x1 - q.x0 < 1)) && !clear((q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2)) solids.splice(k, 1); }
  solids.push({ x0: plaza.x - 1.6, x1: plaza.x + 1.6, z0: plaza.z - 1.6, z1: plaza.z + 1.6, y: 12, bottom: 0, kind: 'trunk' });

  const grid = new Map<number, Solid[]>();
  for (const s of solids) {
    for (let i = Math.floor(s.x0 / CELL); i <= Math.floor(s.x1 / CELL); i++) for (let j = Math.floor(s.z0 / CELL); j <= Math.floor(s.z1 / CELL); j++) {
      const k = key(i, j); let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(s);
    }
  }
  return { houses, solids, props, roads, half, grid, spawn: { x: 0, z: -23, yaw: 0 }, plaza, yard };
}

const EMPTY: Solid[] = [];
export function near(t: Town, x: number, z: number) { return t.grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? EMPTY; }

/** top surface of a solid at (x, z), or -Infinity if outside it */
export function topOf(s: Solid, x: number, z: number) {
  if (x < s.x0 || x > s.x1 || z < s.z0 || z > s.z1) return -Infinity;
  if (!s.gable) return s.y;
  const g = s.gable, a = Math.abs((g.axis === 'x' ? z : x) - g.c);
  return s.y + (g.hw - a) * g.p;
}
export function bottomOf(s: Solid, x: number, z: number) {
  if (s.kind === 'roof') return topOf(s, x, z) - 0.32;
  return s.bottom;
}

/** highest surface at (x, z) no higher than yMax (ground is 0) */
export function floorAt(t: Town, x: number, z: number, yMax = Infinity) {
  let best = 0;
  for (const s of near(t, x, z)) { const y = topOf(s, x, z); if (y > best && y <= yMax) best = y; }
  return best;
}
/** the solid under (x, z) that floorAt found (null: the ground) */
export function surfaceAt(t: Town, x: number, z: number, yMax = Infinity): Solid | null {
  let best = 0, hit: Solid | null = null;
  for (const s of near(t, x, z)) { const y = topOf(s, x, z); if (y > best && y <= yMax) { best = y; hit = s; } }
  return hit;
}
/** is anything solid between heights y0 and y1 at (x, z)? */
export function filled(t: Town, x: number, z: number, y0: number, y1: number) {
  for (const s of near(t, x, z)) {
    const top = topOf(s, x, z); if (top === -Infinity) continue;
    if (top > y0 && bottomOf(s, x, z) < y1) return s;
  }
  return null;
}
/** downhill gradient of the surface (rise per metre) at (x, z): zero on flat tops and the ground */
export function slopeAt(s: Solid | null, x: number, z: number): [number, number] {
  if (!s || !s.gable) return [0, 0];
  const g = s.gable, d = (g.axis === 'x' ? z : x) - g.c, sg = Math.sign(d) || 1;
  return g.axis === 'x' ? [0, sg * g.p] : [sg * g.p, 0];
}

/** add a collision box after the town is made (props placed by a game mode), indexed like the town's own */
export function addSolid(t: Town, s: Solid) {
  t.solids.push(s);
  for (let i = Math.floor(s.x0 / CELL); i <= Math.floor(s.x1 / CELL); i++) for (let j = Math.floor(s.z0 / CELL); j <= Math.floor(s.z1 / CELL); j++) {
    const k = key(i, j); let a = t.grid.get(k); if (!a) t.grid.set(k, a = []); a.push(s);
  }
}
