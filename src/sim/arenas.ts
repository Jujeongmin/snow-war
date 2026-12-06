// The PvP arenas. Wide, not mirrored: every route, roof and room is placed by hand so that knowing the map pays off.
// Red (team 0) lives in the west, green (team 1) in the east, but the bases sit at different spots on each map.
// Heights: single-storey roofs and bridges are at 3.25 m, upper floors between 2.5 and 3.25 m, a jump clears 1.0 m.
import { box, cyl, settle } from './map.ts';
import type { MapDef, Obstacle } from './map.ts';
import { squareMap } from './map.ts';
import { house, stairs, deck, posts, fence } from './kit.ts';

// one storey: walls 3.0 m, walkable roof top 3.25 m
const ROOF1 = 3.25;

/**
 * trees collide like they are drawn: a pine is a cone, so its cylinder is split into a wide lower part and two
 * narrower ones on top ('pine-top' / 'tree-top'; the renderer draws the stack once, as tall as the whole of it)
 */
function treeStacks(list: Obstacle[]): Obstacle[] {
  const out: Obstacle[] = [];
  for (const t of list) {
    if (t.kind !== 'cyl' || t.y0 > 0 || (t.tag !== 'pine' && t.tag !== 'tree')) { out.push(t); continue; }
    const h = t.h;
    if (t.tag === 'pine') out.push(cyl(t.x, t.z, t.r, 0.5 * h, 'pine'), cyl(t.x, t.z, 0.7 * t.r, 0.78 * h, 'pine-top', 0.5 * h), cyl(t.x, t.z, 0.35 * t.r, h, 'pine-top', 0.78 * h));
    else out.push(cyl(t.x, t.z, t.r, 2.7 / 7 * h, 'tree'), cyl(t.x, t.z, 1.2 / 1.7 * t.r, 4.7 / 7 * h, 'tree-top', 2.7 / 7 * h), cyl(t.x, t.z, 0.7 / 1.7 * t.r, h, 'tree-top', 4.7 / 7 * h));
  }
  return out;
}

export function plazaMap(): MapDef {
  const hx = 38, hz = 26.5, o: Obstacle[] = [];
  const add = (...l: (Obstacle | Obstacle[])[]) => { for (const a of l) Array.isArray(a) ? o.push(...a) : o.push(a); };

  // ---------------- red farmyard (west) ----------------
  // barn: hay loft over the back half, inside stairs on the west wall, loft windows east and west
  add(house({ x0: -37, z0: 15, x1: -29, z1: 23 }, {
    H: 4.6, roof: 'peak', wallTag: 'barn',
    floors: [{ x0: -37, z0: 19, x1: -29, z1: 23, y: 2.5 }], holes: [{ x0: -36.75, z0: 19, x1: -35.45, z1: 20.05 }],
    open: [
      { side: 'n', at: 4.2, w: 3 }, { side: 's', at: 5.5, w: 1.4 },
      { side: 'e', at: 2.5, w: 1.6 }, { side: 'e', at: 6, w: 2.2, y0: 2.9, y1: 4.2 },
      { side: 'w', at: 6, w: 1.6, y0: 2.9, y1: 4.0 },
    ],
  }));
  add(stairs(-36.1, 16.0, 's', 1.0, 0, 2.5));
  // hay bales stacked into a climb east of the barn
  add(box(-26.8, 21.6, 1.5, 1.4, 0.8, 'hay'), box(-26.8, 20.2, 1.5, 1.4, 1.6, 'hay'), box(-26.8, 18.8, 1.5, 1.4, 2.4, 'hay'));
  add(box(-25.2, 18.8, 1.5, 1.4, 0.8, 'hay'));
  // fences: north with a gate, east with a gate; the south-east corner stays open
  add(fence(-38, -1, -23, -1, [[8, 11.5]]), fence(-23, -1, -23, 13, [[4, 8]]));
  // tool shed in the north-west, roof reached from two crates
  add(house({ x0: -34, z0: -14, x1: -29, z1: -9 }, {
    H: 2.3, roofGaps: [{ side: 'e', at: 2.4, w: 2.0 }],
    open: [{ side: 's', at: 2.5, w: 1.4 }, { side: 'n', at: 3.5, w: 1.2, kind: 'window' }],
  }));
  add(box(-27.4, -11.5, 1.0, 1.0, 0.85, 'crate'), box(-28.4, -11.5, 1.0, 1.0, 1.7, 'crate'));
  add(box(-28.5, 4.6, 0.8, 2.6, 1.0, 'fort'), box(-28.5, 9.4, 0.8, 2.6, 1.0, 'fort'));
  add(box(-25.6, 10, 2.4, 1.4, 1.2, 'cart', 0.35), cyl(-26.5, -4.5, 1.0, 0.9, 'well'));
  add(cyl(-36, -20, 1.0, 5, 'pine'), cyl(-31, -23, 1.1, 5.5, 'pine'), cyl(-25.5, -19.5, 1.0, 5, 'pine'), cyl(-36.5, -6, 0.9, 4.5, 'pine'), cyl(-23.5, -8.5, 1.0, 5, 'pine'));

  // ---------------- north street: bakery, inn, shop, joined by bridges at roof height ----------------
  add(house({ x0: -21, z0: -24.5, x1: -13, z1: -17.5 }, {
    H: 3, wallTag: 'house',
    roofGaps: [{ side: 'w', at: 2.8, w: 1.4 }, { side: 'e', at: 3.5, w: 2 }],
    open: [
      { side: 's', at: 2, w: 1.5 }, { side: 's', at: 5.5, w: 1.6, kind: 'window' },
      { side: 'n', at: 6, w: 1.3 }, { side: 'e', at: 5.6, w: 1.2, kind: 'window' },
    ],
  }));
  add(stairs(-21.6, -17.0, 'n', 1.1, 0, ROOF1));
  add(deck({ x0: -13, z0: -22, x1: -7, z1: -20 }, ROOF1, ['n', 's']));
  // inn: two storeys, the upper floor is level with the roofs and bridges either side
  add(house({ x0: -7, z0: -24.5, x1: 3, z1: -16.5 }, {
    H: 5.8, roof: 'peak', wallTag: 'house',
    floors: [{ x0: -7, z0: -24.5, x1: 3, z1: -16.5, y: ROOF1 }],
    holes: [{ x0: -6.75, z0: -24.25, x1: -1.35, z1: -22.9 }],
    open: [
      { side: 's', at: 2, w: 1.4, kind: 'window' }, { side: 's', at: 5, w: 1.6 }, { side: 's', at: 8, w: 1.4, kind: 'window' },
      { side: 's', at: 3.4, w: 1.3, y0: 4.1, y1: 5.1 }, { side: 's', at: 6.6, w: 1.3, y0: 4.1, y1: 5.1 },
      { side: 'w', at: 3.5, w: 1.6, y0: ROOF1, y1: 5.45 }, { side: 'w', at: 6.4, w: 1.3 },
      { side: 'e', at: 3.5, w: 1.6, y0: ROOF1, y1: 5.45 },
      { side: 'n', at: 7, w: 1.3, y0: 4.1, y1: 5.1 },
    ],
  }));
  add(stairs(-6.5, -23.6, 'e', 1.1, 0, ROOF1));
  add(deck({ x0: 3, z0: -22, x1: 7, z1: -20 }, ROOF1, ['n', 's']));
  add(house({ x0: 7, z0: -24.5, x1: 14, z1: -17.5 }, {
    H: 3, wallTag: 'house',
    roofGaps: [{ side: 'w', at: 3.5, w: 2 }, { side: 'e', at: 3.5, w: 1.4 }],
    open: [
      { side: 's', at: 1.5, w: 1.4, kind: 'window' }, { side: 's', at: 3.5, w: 1.6 }, { side: 's', at: 5.7, w: 1.4, kind: 'window' },
      { side: 'n', at: 5, w: 1.3 },
    ],
  }));
  add(box(14.6, -18.6, 1.1, 1.1, 0.85, 'crate'), box(14.6, -19.8, 1.1, 1.1, 1.7, 'crate'), box(14.6, -21, 1.1, 1.1, 2.55, 'crate'));
  add(cyl(-10, -15.5, 0.18, 3.2, 'lamp'), cyl(5, -15.5, 0.18, 3.2, 'lamp'), box(19.5, -21.5, 2.4, 1.2, 1.0, 'woodpile'));

  // ---------------- centre: the tree, stalls, stage, pavilion ----------------
  add(cyl(2, -2, 1.7, 7, 'tree'));
  add(box(-5, 5, 3.2, 1.6, 2.1, 'stall', 0.2), box(-6, -7.5, 3.2, 1.6, 2.1, 'stall', -0.3), box(13, -6.5, 3.2, 1.6, 2.1, 'stall', 1.3));
  add(box(-3, 3.4, 1.0, 1.0, 0.9, 'crate'), box(-4.2, -9.2, 1.0, 1.0, 0.9, 'crate'), box(11.4, -4.2, 1.0, 1.0, 0.9, 'crate'));
  add(box(9, 5, 5, 3.5, 0.9, 'stage'), stairs(9, 8.1, 'n', 2.0, 0, 0.9));
  add(posts([[-18, -8], [-14, -8], [-18, -4], [-14, -4]], 2.75, 0.2, 'post'), box(-16, -6, 4.9, 4.9, 3.0, 'canopy', 0, 2.75));
  add(cyl(-17, 5, 1.0, 0.9, 'well'), box(-13, 9.5, 3.6, 0.7, 1.1, 'hedge', 0.35), box(16.5, 2, 1.8, 1.8, 1.8, 'snowman'));
  add(cyl(-9, 0, 0.18, 3.2, 'lamp'), cyl(14.5, 1, 0.18, 3.2, 'lamp'), cyl(5, 11.5, 0.18, 3.2, 'lamp'));

  // ---------------- south: the frozen canal, a high footbridge, boats, a boathouse ----------------
  add(deck({ x0: -2, z0: 14.5, x1: 1, z1: 22 }, 2.2, ['w', 'e'], 'bridge', 0.3));
  add(stairs(-0.5, 10.9, 's', 3, 0, 2.2), stairs(-0.5, 25.6, 'n', 3, 0, 2.2));
  add(box(-11, 18.3, 4.6, 1.7, 0.9, 'boat', 0.12), box(11, 18, 4.6, 1.7, 0.9, 'boat', -0.1), box(24, 18.6, 4.6, 1.7, 0.9, 'boat', 0.05));
  add(house({ x0: -22, z0: 21.5, x1: -14, z1: 26.5 }, {
    H: 3, wallTag: 'boathouse',
    roofGaps: [{ side: 'n', at: 3.8, w: 1.8 }],
    open: [{ side: 'n', at: 1.8, w: 2.4 }, { side: 'w', at: 2.5, w: 1.2 }, { side: 's', at: 2, w: 1.2, kind: 'window' }],
  }));
  // outside stairs climb out of the canal straight onto the roof
  add(stairs(-18.2, 16.5, 's', 1.2, 0, ROOF1));
  add(box(7, 24.5, 1.2, 1.2, 1.0, 'crate'), box(8.3, 24.6, 1.0, 1.0, 0.9, 'crate'), box(17, 23.5, 2.6, 1.0, 1.0, 'woodpile'));
  add(cyl(-6, 23.5, 0.18, 3.2, 'lamp'), cyl(13, 23.5, 0.18, 3.2, 'lamp'));

  // ---------------- green: church square (east) ----------------
  // church: tall hall with a gallery at the east end, gallery windows look over the green base
  add(house({ x0: 26, z0: -25.5, x1: 36, z1: -18 }, {
    H: 6, roof: 'peak', wallTag: 'church',
    floors: [{ x0: 32, z0: -25.5, x1: 36, z1: -18, y: 3.0 }],
    open: [
      { side: 's', at: 4, w: 2.2 }, { side: 's', at: 1.5, w: 1.0, y0: 1.2, y1: 2.8 }, { side: 's', at: 8, w: 1.4, y0: 3.7, y1: 5.0 },
      { side: 'w', at: 3.5, w: 1.4 }, { side: 'n', at: 8, w: 1.2, y0: 3.7, y1: 5.0 },
    ],
  }));
  add(stairs(27.6, -24.6, 'e', 1.0, 0, 3.0));
  // workshop: two storeys, inside stairs on the east wall, upper windows face the plaza
  add(house({ x0: 19, z0: 1, x1: 26, z1: 8 }, {
    H: 5, roof: 'peak', wallTag: 'house',
    floors: [{ x0: 19, z0: 1, x1: 26, z1: 8, y: 2.5 }],
    holes: [{ x0: 24.4, z0: 3.2, x1: 25.7, z1: 7.7 }],
    open: [
      { side: 'w', at: 1.8, w: 1.6 }, { side: 'w', at: 4.6, w: 1.4, kind: 'window' },
      { side: 'w', at: 2.4, w: 1.2, y0: 3.3, y1: 4.3 }, { side: 'w', at: 5, w: 1.2, y0: 3.3, y1: 4.3 },
      { side: 's', at: 2, w: 1.5 }, { side: 'n', at: 3.5, w: 1.3, y0: 3.3, y1: 4.3 }, { side: 'e', at: 1.2, w: 1.2 },
    ],
  }));
  add(stairs(25.1, 7.4, 'n', 1.0, 0, 2.5));
  add(box(27.2, -11.4, 0.8, 2.6, 1.0, 'fort'), box(27.2, -6.6, 0.8, 2.6, 1.0, 'fort'));
  add(box(23.5, -15, 5, 0.8, 1.1, 'hedge'), box(33.5, 1.5, 5, 0.8, 1.1, 'hedge'), box(24.5, -2.5, 3.2, 1.6, 1.2, 'sleigh', 0.4));
  add(cyl(28, 12.5, 1.0, 5, 'pine'), cyl(35.6, 7.2, 1.0, 5, 'pine'), cyl(36.5, 13.5, 1.1, 5.5, 'pine'), cyl(31, 6, 0.9, 4.5, 'pine'));
  add(cyl(22, -12, 0.18, 3.2, 'lamp'), cyl(29.5, -15.5, 0.18, 3.2, 'lamp'));

  return settle({
    id: 'plaza', name: '트리 광장', hx, hz, obstacles: treeStacks(o),
    hills: [
      // pine hill in the north-west corner, behind the shed
      { x: -29.5, z: -22, rx: 6.5, rz: 6, h: 2.0, flat: 0.25 },
      // sledding hill on the green side, south of the workshop: looks over the canal and the plaza
      { x: 33, z: 9.5, rx: 7, rz: 6, h: 2.3, flat: 0.15 },
      // the square rises gently to the tree
      { x: 2, z: -2, rx: 7, rz: 6, h: 0.6, flat: 0.3 },
      // a knoll on the red side between the farm and the square
      { x: -17, z: 11, rx: 5, rz: 3.8, h: 1.2, flat: 0.2 },
    ],
    piles: [
      { x: -35, z: -3.5, r: 1.6 }, { x: -26.5, z: 2.5, r: 1.6 }, { x: -20, z: 14, r: 1.6 }, { x: -18, z: -12, r: 1.5 },
      { x: 6, z: -5, r: 1.6 }, { x: -9, z: 9, r: 1.5 }, { x: 4, z: -13, r: 1.4 }, { x: 15, z: 12, r: 1.5 },
      { x: 24.5, z: -9, r: 1.6 }, { x: 35.5, z: 4, r: 1.6 }, { x: 18, z: -16, r: 1.4 },
    ],
    ice: [{ x0: -24, z0: 15.5, x1: 34, z1: 21 }],
    home: [{ x: -32, z: 7 }, { x: 31, z: -9 }],
    spawns: [
      [[-36, 1.5], [-36, 4], [-36.5, 10], [-36.5, 12.5], [-34, 1.5], [-34, 12.5]],
      [[35, -15], [35, -12], [35.5, -6], [35.5, -3], [33, -15.5], [33, -2.5]],
    ],
    lanes: [[-17, -15], [-2, -14], [10, -15], [-8, -2], [3, 7], [-8, 13], [10, 13], [20, 11], [17, -9]],
    perches: [
      [-33, 2.5, 21], [-26.8, 2.4, 18.8], [-17, ROOF1, -21], [-18, ROOF1, 24], [-31.5, 2.55, -11.5],
      [-2, ROOF1, -18.5], [10.5, ROOF1, -21], [-0.5, 2.2, 18], [9, 0.9, 5],
      [34, 3.0, -21], [22.5, 2.5, 4.5], [-29.5, 2.0, -22], [33, 2.3, 9.5], [-3, 0.9, 3.4],
    ],
  });
}

export function lakeMap(): MapDef {
  const hx = 40, hz = 28, o: Obstacle[] = [];
  const add = (...l: (Obstacle | Obstacle[])[]) => { for (const a of l) Array.isArray(a) ? o.push(...a) : o.push(a); };

  // ---------------- red: the lodge on the west shore ----------------
  // two storeys; the upper floor opens onto a balcony over the lake, which has its own stairs down
  add(house({ x0: -38, z0: -7, x1: -30, z1: 0 }, {
    H: 5.2, roof: 'peak', wallTag: 'lodge',
    floors: [{ x0: -38, z0: -7, x1: -30, z1: 0, y: 2.6 }],
    holes: [{ x0: -37.75, z0: -6.75, x1: -36.3, z1: -2.4 }],
    open: [
      { side: 's', at: 4.5, w: 1.6 }, { side: 's', at: 2, w: 1.3, kind: 'window' }, { side: 's', at: 6.6, w: 1.2, y0: 3.4, y1: 4.4 },
      { side: 'e', at: 2, w: 1.4, kind: 'window' }, { side: 'e', at: 4.5, w: 1.6, y0: 2.6, y1: 4.8 }, { side: 'e', at: 6.1, w: 1.2 },
      { side: 'n', at: 5, w: 1.3 },
    ],
  }));
  add(stairs(-37, -6.4, 's', 1.2, 0, 2.6));
  add(deck({ x0: -30, z0: -4.5, x1: -27.5, z1: 0 }, 2.6, ['e', 's']));
  add(stairs(-28.75, -8.6, 's', 2.5, 0, 2.6));
  add(box(-31, 3.2, 0.8, 2.6, 1.0, 'fort'), box(-31, 8.8, 0.8, 2.6, 1.0, 'fort'));
  add(cyl(-25, 13, 0.8, 0.5, 'bonfire'), box(-26.6, 11.6, 2.2, 0.6, 0.5, 'bench', 0.6), box(-23.2, 11.6, 2.2, 0.6, 0.5, 'bench', -0.6));
  add(box(-36.5, 18, 2.6, 1.2, 1.1, 'woodpile'), box(-34, 21, 1.2, 1.2, 1.0, 'crate'));
  // jetty out onto the ice
  add(deck({ x0: -26, z0: 3, x1: -18, z1: 5 }, 0.6, [], 'jetty', 0.6), stairs(-26.9, 4, 'e', 2, 0, 0.6));

  // ---------------- the lake: fishing huts and a frozen boat on the ice ----------------
  // (a plank floor a little over the ice inside each hut: the walls are cover to fight from, not a skating rink)
  const planks = (x0: number, z0: number, x1: number, z1: number) => [{ x0: x0 + 0.3, z0: z0 + 0.3, x1: x1 - 0.3, z1: z1 - 0.3, y: 0.2 }];
  add(house({ x0: -9, z0: -6, x1: -5, z1: -2.5 }, {
    H: 2.4, wallTag: 'hut', floors: planks(-9, -6, -5, -2.5), roofGaps: [{ side: 'n', at: 2.4, w: 1.3 }],
    open: [{ side: 'w', at: 1.75, w: 1.2 }, { side: 'e', at: 1.75, w: 1.2, kind: 'window' }, { side: 's', at: 2, w: 1.0, kind: 'window' }],
  }));
  add(box(-6.6, -7.5, 1.0, 1.0, 0.9, 'barrel'), box(-6.6, -6.5, 1.0, 1.0, 1.8, 'crate'));
  add(house({ x0: 6, z0: 3, x1: 10, z1: 6.5 }, {
    H: 2.4, wallTag: 'hut', floors: planks(6, 3, 10, 6.5), roofGaps: [{ side: 's', at: 1.6, w: 1.3 }],
    open: [{ side: 'n', at: 2, w: 1.2 }, { side: 'w', at: 1.75, w: 1.1, kind: 'window' }, { side: 'e', at: 1.75, w: 1.1, kind: 'window' }],
  }));
  add(box(7.6, 8.0, 1.0, 1.0, 0.9, 'ice'), box(7.6, 7.0, 1.0, 1.0, 1.8, 'ice'));
  add(house({ x0: -2, z0: 9, x1: 1.5, z1: 12 }, { H: 2.4, roof: 'peak', wallTag: 'hut', floors: planks(-2, 9, 1.5, 12), open: [{ side: 'w', at: 1.5, w: 1.1 }, { side: 'n', at: 1.75, w: 1.0, kind: 'window' }] }));
  add(box(1.5, -4, 4.8, 1.8, 1.0, 'boat', 0.5), box(-14, 7, 1.2, 1.2, 0.7, 'ice'), box(14, -7, 1.3, 1.3, 0.7, 'ice'), box(17, 7, 1.1, 1.1, 0.7, 'ice'));
  add(box(-1, -12.5, 2.6, 1.5, 1.1, 'rock', 0.3), box(4.5, 14, 2.2, 1.4, 1.0, 'rock', -0.4));

  // ---------------- north shore: pine forest with a path, a cabin ----------------
  add(
    cyl(-30, -14, 1.1, 5.5, 'pine'), cyl(-26, -18, 1.0, 5, 'pine'), cyl(-21, -14.5, 1.0, 5, 'pine'), cyl(-17, -21, 1.1, 5.5, 'pine'),
    cyl(-12, -16.5, 0.9, 4.5, 'pine'), cyl(-6, -21.5, 1.0, 5, 'pine'), cyl(-1, -17, 1.0, 5, 'pine'), cyl(6, -22.5, 1.1, 5.5, 'pine'),
    cyl(10, -16.5, 1.0, 5, 'pine'), cyl(-34, -22, 1.0, 5, 'pine'), cyl(-28, -25, 1.0, 5, 'pine'), cyl(15, -25, 1.0, 5, 'pine'),
  );
  add(box(-23.5, -22, 2.4, 1.6, 1.2, 'rock', 0.5), box(-8.5, -24.5, 1.8, 1.3, 0.9, 'rock', -0.3), box(2.5, -19.5, 1.6, 1.2, 0.9, 'rock', 0.8));
  add(house({ x0: -16, z0: -28, x1: -9, z1: -23 }, {
    H: 3, wallTag: 'cabin', roofGaps: [{ side: 'e', at: 1.0, w: 1.4 }],
    open: [{ side: 's', at: 2.5, w: 1.4 }, { side: 's', at: 5.3, w: 1.2, kind: 'window' }, { side: 'w', at: 2.5, w: 1.1, kind: 'window' }],
  }));
  add(stairs(-8.45, -22.5, 'n', 1.1, 0, ROOF1));

  // ---------------- south shore: rock ridge, cabin, boat sheds ----------------
  // a ridge of rocks you can climb step by step to a lookout
  add(box(-16, 22, 2.2, 2.0, 0.8, 'rock', 0.1), box(-14, 21.5, 2.0, 2.2, 1.6, 'rock', -0.15), box(-12.2, 22.3, 2.0, 2.0, 2.4, 'rock', 0.2), box(-10.4, 23.2, 2.0, 2.0, 1.6, 'rock', -0.1));
  add(house({ x0: -3, z0: 20, x1: 4, z1: 26 }, {
    H: 4.8, roof: 'peak', wallTag: 'cabin',
    floors: [{ x0: -3, z0: 23, x1: 4, z1: 26, y: 2.4 }], holes: [{ x0: 2.5, z0: 23, x1: 3.75, z1: 24.25 }],
    open: [{ side: 'n', at: 2, w: 1.4 }, { side: 'n', at: 5.2, w: 1.2, kind: 'window' }, { side: 'w', at: 1.5, w: 1.2 }, { side: 'w', at: 4.5, w: 1.2, y0: 3.2, y1: 4.2 }, { side: 'e', at: 4.5, w: 1.2, y0: 3.2, y1: 4.2 }],
  }));
  add(stairs(3.15, 20.6, 's', 1.0, 0, 2.4));
  add(cyl(-22, 20, 1.0, 5, 'pine'), cyl(-27, 24, 1.1, 5.5, 'pine'), cyl(9, 24, 1.0, 5, 'pine'), cyl(14, 20.5, 1.0, 5, 'pine'), cyl(20, 25, 1.1, 5.5, 'pine'), cyl(-6, 26, 0.9, 4.5, 'pine'));
  add(box(11, 26, 3, 1.2, 1.0, 'woodpile'), box(-20.5, 15.5, 1.2, 1.2, 1.0, 'crate'));

  // ---------------- green: the north-east point, watchtower and boathouse ----------------
  add(house({ x0: 21, z0: -28, x1: 29, z1: -21 }, {
    H: 3, wallTag: 'boathouse', roofGaps: [{ side: 'e', at: 2.3, w: 1.4 }],
    open: [{ side: 's', at: 4, w: 3.2 }, { side: 'w', at: 3.5, w: 1.2 }, { side: 'n', at: 4, w: 1.4, kind: 'window' }],
  }));
  add(stairs(29.55, -21.0, 'n', 1.1, 0, ROOF1));
  // watchtower: two flights to a platform at 4 m that sees most of the lake
  add(stairs(30.6, -2.8, 'n', 1.2, 0, 2.0), deck({ x0: 30, z0: -7.6, x1: 31.4, z1: -5.95 }, 2.0, ['w']));
  add(stairs(31.4, -6.8, 'e', 1.4, 2.0, 4.0), deck({ x0: 34.55, z0: -9, x1: 38, z1: -4.6 }, 4.0, ['n', 's', 'e']));
  add(posts([[30.2, -7.4]], 1.75, 0.18, 'post'), posts([[34.8, -8.8], [37.8, -8.8], [34.8, -4.8], [37.8, -4.8]], 3.75, 0.18, 'post'));
  add(box(28, -17.5, 0.8, 2.6, 1.0, 'fort'), box(31.5, -13.2, 2.6, 0.8, 1.0, 'fort'));
  add(box(24, -10, 3.2, 1.6, 1.2, 'sleigh', -0.5), box(26, -14, 1.1, 1.1, 0.9, 'crate'), cyl(33, 2, 1.0, 5, 'pine'), cyl(38, 5, 1.0, 5, 'pine'), cyl(26, 6, 1.1, 5.5, 'pine'));
  add(cyl(29, 14, 1.0, 5, 'pine'), cyl(35, 18, 1.1, 5.5, 'pine'), box(31, 22, 6, 3.5, 2.2, 'rock', 0.2));
  // the summit cairn, and tall rocks on the mountain's outer flank (away from the trail up from the lake)
  add(cyl(28.42, 20.9, 0.38, 0.7, 'cairn'));
  add(box(33.5, 24.0, 0.9, 0.7, 1.6, 'rock', 0.4), box(36.0, 19.5, 0.8, 0.9, 1.4, 'rock', -0.3), box(30.0, 25.5, 1.0, 0.6, 1.2, 'rock', 0.9));

  return settle({
    id: 'lake', name: '얼음 호수', hx, hz, obstacles: treeStacks(o),
    hills: [
      // the mountain in the south-east: a summit that sees the whole lake
      { x: 27, z: 22, rx: 13, rz: 12, h: 4.5, flat: 0.15 },
      // a ridge of pines along the north shore
      { x: 3, z: -23, rx: 10, rz: 5, h: 1.8, flat: 0.2 },
      // a knoll behind the red lodge
      { x: -30, z: 20, rx: 6, rz: 5, h: 1.5, flat: 0.3 },
    ],
    piles: [
      { x: -35, z: 3, r: 1.6 }, { x: -27, z: -11, r: 1.5 }, { x: -29, z: 18, r: 1.6 }, { x: -15, z: -10, r: 1.4 },
      { x: -3, z: 16, r: 1.4 }, { x: 4, z: -9, r: 1.4 }, { x: 12, z: 16, r: 1.5 }, { x: 15, z: -18, r: 1.5 },
      { x: 25, z: -17, r: 1.6 }, { x: 36, z: -16, r: 1.6 }, { x: 24, z: 1, r: 1.5 }, { x: -20, z: -25, r: 1.4 },
    ],
    ice: [
      { x0: -18, z0: -12, x1: 18, z1: 12 }, { x0: -24, z0: -6, x1: -18, z1: 9 }, { x0: 18, z0: -14, x1: 25, z1: 4 },
      { x0: -9, z0: 12, x1: 10, z1: 17 }, { x0: -10, z0: -15, x1: 8, z1: -12 },
    ],
    home: [{ x: -34, z: 6 }, { x: 32, z: -17.5 }],
    spawns: [
      [[-38, 2], [-38, 10.5], [-38, 12.5], [-36, 14], [-33.5, 14], [-36, 2.5]],
      [[37.5, -13], [37.5, -17], [37.5, -21], [36, -24], [33, -24.5], [34.5, -12]],
    ],
    lanes: [[-22, -19], [-4, -19], [14, -13], [-10, 2], [8, -4], [20, -6], [-18, 18], [2, 17], [22, 10]],
    perches: [
      [-28.75, 2.6, -2], [-35, 2.6, -2], [-12.2, 2.4, 22.3], [-12.5, ROOF1, -25.5], [0.5, 2.4, 24.5],
      [-7, 2.65, -4.25], [8, 2.65, 4.75], [36, 4.0, -7], [25, ROOF1, -24.5], [27, 4.5, 22],
    ],
  });
}

export const MAPS: Record<string, () => MapDef> = { plaza: plazaMap, lake: lakeMap };
export { squareMap };
/** every arena by id, the small square included (the renderer needs it for the raid and the range) */
export const ALL_MAPS: Record<string, () => MapDef> = { ...MAPS, square: squareMap };
