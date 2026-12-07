// Mission 1, "Mina's house": a two-storey house on Christmas Eve. Santa comes down the chimney into the living room,
// leaves the big present under the tree, slips upstairs past the sleeping girl to fill her stocking, and leaves the
// way he came. Biscuit the dog walks the ground floor at night.
// Everything here is data: the obstacles (the same boxes the snowball game uses), the lights the stealth rules read,
// the noisy spots, the dog's rounds and the mission steps. Units are metres, y is up, north is -z.
import { box, cyl } from '../sim/map.ts';
import type { MapDef, Obstacle, Rect } from '../sim/map.ts';
import { house, stairs } from '../sim/kit.ts';

export const FLOOR2 = 3.0;        // top of the upper floor
export const WALL_T = 0.3;        // inside walls (the nav grid needs them this thick to see them)

export interface Light { x: number; y: number; z: number; r: number; k: number; color: number; kind: 'tree' | 'fire' | 'night' | 'moon' | 'lamp' }
/** something that makes a noise when stepped on (toys) */
export interface Squeaker { id: string; x: number; y: number; z: number; r: number; loud: number; kind: 'duck' | 'blocks' | 'bell' }
export interface Spot { id: string; x: number; y: number; z: number; r: number; label: string }
export interface Room { id: string; name: string; rect: Rect; y: number }
export interface Level {
  id: string; name: string;
  map: MapDef;
  lights: Light[];
  /** loose boards: footsteps on them are louder */
  creaky: (Rect & { y: number })[];
  squeakers: Squeaker[];
  rooms: Room[];
  spawn: { x: number; y: number; z: number; yaw: number };
  /** the mission steps, in order; `optional` ones are bonuses */
  steps: (Spot & { optional?: boolean; hold: number })[];
  dog: { x: number; z: number; route: [number, number, number][] };
  kid: { x: number; y: number; z: number; yaw: number; room: string };
  snowballs: number;
}

/** an axis-aligned inside wall from a to b at floor height `base`, `H` tall, with openings [from, to, top] along it */
function partition(out: Obstacle[], ax: number, az: number, bx: number, bz: number, base: number, H: number, open: [number, number, number][] = [], tag = 'wall') {
  const alongX = Math.abs(bx - ax) > Math.abs(bz - az), L = alongX ? bx - ax : bz - az, s0 = alongX ? ax : az;
  const piece = (a: number, b: number, y0: number, y1: number) => {
    if (b - a < 0.05 || y1 - y0 < 0.05) return;
    const c = s0 + (a + b) / 2;
    out.push(alongX ? box(c, az, b - a, WALL_T, base + y1, tag, 0, base + y0) : box(ax, c, WALL_T, b - a, base + y1, tag, 0, base + y0));
  };
  let s = 0;
  for (const [a, b, top] of [...open].sort((p, q) => p[0] - q[0])) { piece(s, a, 0, H); piece(a, b, top, H); s = b; }
  piece(s, L, 0, H);
}

export function minaHouse(): Level {
  const obs: Obstacle[] = [];
  const W = { x0: -7, z0: -5, x1: 7, z1: 5 };
  // ---- the shell: walls to the eaves, the upper floor, a pitched roof ----
  obs.push(...house(W, {
    H: 5.8, roof: 'peak', t: 0.3,
    open: [
      // ground floor windows (sill 1.0 .. 2.0): living room south and north, kitchen south and east
      { side: 's', at: 2.6, w: 1.4, kind: 'window' }, { side: 's', at: 5.4, w: 1.2, kind: 'window' }, { side: 's', at: 11.5, w: 1.2, kind: 'window' },
      { side: 'n', at: 3.5, w: 1.4, kind: 'window' }, { side: 'n', at: 12, w: 1.2, kind: 'window' },
      // upper floor windows
      { side: 'n', at: 2.5, w: 1.1, y0: 4.0, y1: 5.0 }, { side: 's', at: 3, w: 1.1, y0: 4.0, y1: 5.0 }, { side: 's', at: 12, w: 0.8, y0: 4.2, y1: 5.0 },
    ],
    floors: [{ ...W, y: FLOOR2 }],
    // the stairwell, and the chimney breast passes through
    holes: [{ x0: 2.1, z0: -0.5, x1: 3.45, z1: 4.75 }],
  }));
  // windows have panes: nobody climbs out
  const pane = (x: number, z: number, w: number, d: number, y0: number, y1: number) => obs.push(box(x, z, w, d, y1, 'glass', 0, y0));
  pane(-7 + 2.6, 4.85, 1.4, 0.06, 1.0, 2.0); pane(-7 + 5.4, 4.85, 1.2, 0.06, 1.0, 2.0); pane(-7 + 11.5, 4.85, 1.2, 0.06, 1.0, 2.0);
  pane(-7 + 3.5, -4.85, 1.4, 0.06, 1.0, 2.0); pane(-7 + 12, -4.85, 1.2, 0.06, 1.0, 2.0);
  pane(-7 + 2.5, -4.85, 1.1, 0.06, 4.0, 5.0); pane(-7 + 3, 4.85, 1.1, 0.06, 4.0, 5.0); pane(-7 + 12, 4.85, 0.8, 0.06, 4.2, 5.0);

  // ---- chimney breast on the west wall; the hearth opening is 1.2 wide and 1.0 high: crawl in and out ----
  const hx0 = -6.85, hx1 = -6.0;
  obs.push(box((hx0 + hx1) / 2, -0.85, hx1 - hx0, 0.5, 1.0, 'brick'), box((hx0 + hx1) / 2, 0.85, hx1 - hx0, 0.5, 1.0, 'brick'));
  obs.push(box((hx0 + hx1) / 2, 0, hx1 - hx0, 2.2, 5.8, 'brick', 0, 1.0));      // breast above the opening, up through both floors
  obs.push(box(-5.9, 0, 0.22, 2.5, 1.12, 'mantel', 0, 1.0));                     // mantel shelf
  obs.push(box(-5.75, 0, 0.5, 1.6, 0.04, 'hearth'));                             // stone hearth in front

  // ---- ground floor rooms ----
  // living room | hall: wide arch
  partition(obs, 1, -5, 1, 5, 0, 2.8, [[3.6, 6.2, 2.3]]);
  // hall | kitchen: one door at the north end
  partition(obs, 3.5, -5, 3.5, 5, 0, 2.8, [[1.2, 2.2, 2.15]]);
  // stairs along the east side of the hall, climbing north from the front of the house
  // a deep first tread so the flight can be entered from the side, then nine steps up to the landing
  obs.push(box(2.78, 4.3, 1.3, 0.9, 0.3, 'stair', 0, 0));
  obs.push(...stairs(2.78, 3.85, 'n', 1.3, 0.3, FLOOR2, 0, 0.48));
  obs.push(box(2.08, 1.33, 0.06, 3.65, 0.95, 'banister', 0, 0));                // rail on the open side, open at the foot (z 3.15 .. 4.75)
  // living room
  obs.push(cyl(-5.3, 3.6, 0.55, 2.7, 'xtree'));                                  // the tree (trunk and lower branches)
  obs.push(box(-2.9, 0, 0.95, 2.3, 0.46, 'sofa'), box(-2.52, 0, 0.22, 2.3, 0.92, 'sofa'));
  obs.push(box(-2.9, -1.22, 0.95, 0.18, 0.66, 'sofa'), box(-2.9, 1.22, 0.95, 0.18, 0.66, 'sofa'));
  obs.push(box(-4.55, 0, 0.62, 1.15, 0.42, 'table'));                            // coffee table: cookies and milk
  obs.push(box(-4.3, -3.75, 0.9, 0.9, 0.46, 'armchair'), box(-4.3, -4.12, 0.9, 0.18, 0.95, 'armchair'));
  obs.push(box(-1.4, -4.62, 1.8, 0.4, 1.95, 'shelf'));
  obs.push(box(0.4, 3.9, 0.7, 0.45, 0.8, 'cabinet'));
  // kitchen
  obs.push(box(6.42, -2.6, 0.62, 4.2, 0.92, 'counter'), box(5.0, -4.52, 2.2, 0.62, 0.92, 'counter'));
  obs.push(box(6.35, 1.4, 0.75, 0.75, 1.85, 'fridge'));
  obs.push(box(5.0, -0.9, 1.3, 0.85, 0.76, 'ktable'));
  obs.push(box(5.0, -1.65, 0.42, 0.42, 0.46, 'chair'), box(5.0, -0.15, 0.42, 0.42, 0.46, 'chair'), box(4.1, -0.9, 0.42, 0.42, 0.46, 'chair'));
  obs.push(cyl(5.9, 4.0, 0.5, 0.14, 'dogbed'));
  obs.push(box(6.86, 3.0, 0.1, 1.0, 2.1, 'door'));                                // back door, shut

  // ---- upper floor ----
  const F = FLOOR2, H2 = 2.8;
  // bedrooms | landing, with the girl's door and her parents' (shut)
  partition(obs, 1, -5, 1, 5, F, H2, [[3.35, 4.25, 2.1], [6.0, 6.9, 2.1]]);
  obs.push(box(1, 1.45, 0.06, 0.9, F + 2.1, 'door', 0, F));                       // parents' door, shut (z 1.0 .. 1.9)
  partition(obs, -7, 0, 1, 0, F, H2);                                            // between the two bedrooms
  // landing | bathroom
  partition(obs, 3.5, -5, 3.5, 5, F, H2, [[1.4, 2.3, 2.1]]);
  // banister round the stairwell on the landing
  obs.push(box(2.05, 2.13, 0.08, 5.25, F + 0.95, 'banister', 0, F));
  obs.push(box(2.78, 4.82, 1.4, 0.08, F + 0.95, 'banister', 0, F));
  // Mina's room (north-west)
  obs.push(box(-5.55, -3.75, 1.1, 2.0, F + 0.52, 'bed', 0, F), box(-5.55, -4.78, 1.1, 0.1, F + 1.05, 'bed', 0, F));
  obs.push(box(-3.2, -4.68, 1.3, 0.55, F + 1.9, 'wardrobe', 0, F));
  obs.push(box(-0.9, -4.55, 1.2, 0.6, F + 0.74, 'desk', 0, F));
  obs.push(box(-6.62, -1.1, 0.4, 0.4, F + 0.5, 'nightstand', 0, F));
  obs.push(box(0.635, -3.4, 0.43, 1.0, F + 0.9, 'shelf', 0, F));                 // toy shelf, a teddy on top
  // parents' room (south-west): beyond the shut door, heard and not seen
  obs.push(box(-5.0, 3.2, 1.8, 2.1, F + 0.55, 'bed', 0, F));
  // bathroom
  obs.push(box(6.1, -3.6, 1.4, 0.75, F + 0.55, 'tub', 0, F), box(4.2, 4.4, 0.6, 0.5, F + 0.85, 'sink', 0, F));
  obs.push(box(6.42, 0.6, 0.5, 0.6, F + 0.85, 'sink', 0, F));                    // toilet and cistern

  const map: MapDef = {
    id: 'mina', name: '미나네 집', lanes: [], perches: [], hx: 7.5, hz: 5.5, obstacles: obs, piles: [], ice: [], hills: [],
    home: [{ x: -6.3, z: 0 }, { x: -6.3, z: 0 }], spawns: [[[-6.3, 0]], [[-6.3, 0]]],
  };
  return {
    id: 'mina', name: '미나네 집', map,
    lights: [
      { x: -5.3, y: 1.6, z: 3.6, r: 3.6, k: 1.0, color: 0xffc27a, kind: 'tree' },
      { x: -6.2, y: 0.4, z: 0, r: 2.4, k: 0.55, color: 0xff7a30, kind: 'fire' },
      { x: -6.55, y: F + 0.6, z: -1.1, r: 2.2, k: 0.7, color: 0xffd9a0, kind: 'night' },
      { x: 6.35, y: 1.0, z: 0.95, r: 1.6, k: 0.5, color: 0xd8f0ff, kind: 'lamp' },     // the fridge's little light under the door
      // moonlight through the north windows
      { x: -3.5, y: 0.3, z: -3.9, r: 1.8, k: 0.45, color: 0x9fb6ff, kind: 'moon' },
      { x: 5.0, y: 0.3, z: -3.9, r: 1.6, k: 0.4, color: 0x9fb6ff, kind: 'moon' },
      { x: -4.5, y: F + 0.3, z: -3.9, r: 1.6, k: 0.4, color: 0x9fb6ff, kind: 'moon' },
    ],
    creaky: [
      { x0: 1.1, z0: -4.6, x1: 3.4, z1: -1.2, y: 0 },          // hall boards at the foot of the house
      { x0: -2.2, z0: -1.6, x1: 0.9, z1: -0.2, y: F },         // just inside Mina's door
      { x0: 1.1, z0: -1.5, x1: 3.4, z1: -0.1, y: F },          // top of the stairs
    ],
    squeakers: [
      { id: 'duck', x: -3.4, y: F, z: -2.1, r: 0.3, loud: 7, kind: 'duck' },
      { id: 'blocks', x: -1.7, y: F, z: -3.3, r: 0.35, loud: 6, kind: 'blocks' },
      { id: 'bell', x: -1.2, y: 0, z: 2.2, r: 0.3, loud: 6, kind: 'bell' },      // a jingle bell fallen off the tree
    ],
    rooms: [
      { id: 'living', name: '거실', rect: { x0: -7, z0: -5, x1: 1, z1: 5 }, y: 0 },
      { id: 'hall', name: '현관 복도', rect: { x0: 1, z0: -5, x1: 3.5, z1: 5 }, y: 0 },
      { id: 'kitchen', name: '부엌', rect: { x0: 3.5, z0: -5, x1: 7, z1: 5 }, y: 0 },
      { id: 'mina', name: '미나 방', rect: { x0: -7, z0: -5, x1: 1, z1: 0 }, y: F },
      { id: 'parents', name: '안방', rect: { x0: -7, z0: 0, x1: 1, z1: 5 }, y: F },
      { id: 'landing', name: '2층 복도', rect: { x0: 1, z0: -5, x1: 3.5, z1: 5 }, y: F },
      { id: 'bath', name: '욕실', rect: { x0: 3.5, z0: -5, x1: 7, z1: 5 }, y: F },
    ],
    spawn: { x: -6.32, y: 0, z: 0, yaw: Math.PI / 2 },
    steps: [
      { id: 'tree', label: '트리 밑에 선물 두기', x: -4.55, y: 0, z: 3.0, r: 0.9, hold: 1.6 },
      { id: 'stocking', label: '미나의 양말 채우기', x: -5.55, y: F, z: -2.45, r: 0.75, hold: 1.8 },
      { id: 'cookies', label: '쿠키와 우유', x: -4.55, y: 0, z: 0, r: 0.95, hold: 2.2, optional: true },
      { id: 'exit', label: '굴뚝으로 나가기', x: -6.32, y: 0, z: 0, r: 0.6, hold: 1.0 },
    ],
    dog: {
      x: 5.9, z: 4.0,
      // [x, z, seconds to stay]: kitchen, the hall, the living room by the tree, the hall again
      route: [[5.9, 4.0, 6], [4.6, -3.3, 1.5], [1.6, -3.0, 1.5], [1.5, 0, 0.5], [-1.5, -2.0, 1], [-2.0, 2.6, 3], [-0.2, 1.0, 1], [1.5, -0.6, 1], [4.6, -3.3, 2]],
    },
    kid: { x: -5.55, y: F + 0.55, z: -4.3, yaw: 0, room: 'mina' },
    snowballs: 3,
  };
}
