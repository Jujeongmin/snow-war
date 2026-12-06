// Mina's house on screen: built from the level's obstacles (walls, floors, stairs, furniture boxes) plus the
// dressing that only the eye needs (tree, garland, curtains, books, pictures, toys), the night outside (snow,
// neighbours' windows, moon) and the lights. Static geometry is batched per material.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Level } from './level.ts';
import { FLOOR2 } from './level.ts';
import type { Box, Obstacle } from '../sim/map.ts';
import { GB, PAT, T, patterned, glowMat, halo } from './gb.ts';

const F = FLOOR2;
const ROOM_TINT: Record<string, [number, number]> = {
  living: [0x56715c, PAT.wallpaper], hall: [0xb39a78, PAT.wallpaper], kitchen: [0xcfc4a2, PAT.wallpaper],
  mina: [0xc4949b, PAT.wallpaper], parents: [0x7d8aa0, PAT.wallpaper], landing: [0xae9c7e, PAT.wallpaper], bath: [0x9cc0ba, PAT.tile],
};
const SIDING = 0x6a2f2c, TRIM = 0xd9d2c2, CEIL = 0xd8d0c0, WOOD = 0x6e4a30, WOOD_D = 0x4a2f20, PAINT_W = 0xd6cfc0;

export interface HouseView {
  root: THREE.Group;
  time: { value: number };
  /** things that change during the mission */
  props: { gift: THREE.Object3D; stocking: THREE.Object3D; stockingFull: THREE.Object3D; cookies: THREE.Object3D; milk: THREE.Object3D; squeakers: Map<string, THREE.Object3D> };
  /** where the moon light comes from (for the shadow camera) */
  moon: THREE.DirectionalLight;
  update(t: number, dt: number): void;
}

export function buildHouse(lv: Level, opts: { mobile: boolean; shadows: boolean }): HouseView {
  const root = new THREE.Group();
  const time = { value: 0 };
  const roomAt = (x: number, y: number, z: number) => lv.rooms.find((r) => Math.abs(y - (r.y + 1.4)) < 1.45 && x >= r.rect.x0 + 0.1 && x <= r.rect.x1 - 0.1 && z >= r.rect.z0 + 0.1 && z <= r.rect.z1 - 0.1)?.id ?? null;
  const inside = (x: number, z: number) => x > -6.85 && x < 6.85 && z > -4.85 && z < 4.85;

  const creak = { r: lv.creaky.map((c) => new THREE.Vector4(c.x0, c.z0, c.x1, c.z1)), y: lv.creaky.map((c) => c.y) };
  while (creak.r.length < 3) { creak.r.push(new THREE.Vector4()); creak.y.push(-99); }
  const mats = {
    std: patterned({}, creak),
    glass: new THREE.MeshStandardMaterial({ color: 0x6f8fb8, transparent: true, opacity: 0.18, roughness: 0.05, metalness: 0.2, depthWrite: false }),
    glow: glowMat(time),
  };
  const S = new GB(), Gl = new GB();

  // ---------------------------------------------------------------- the boxes of the level
  const faceFor = (o: Box) => (side: string, cx: number, cy: number, cz: number): [THREE.ColorRepresentation, number] | null => {
    const n = side === 'px' ? [1, 0, 0] : side === 'nx' ? [-1, 0, 0] : side === 'py' ? [0, 1, 0] : side === 'ny' ? [0, -1, 0] : side === 'pz' ? [0, 0, 1] : [0, 0, -1];
    const px = cx + n[0] * 0.12, py = cy + n[1] * 0.12, pz = cz + n[2] * 0.12;
    switch (o.tag) {
      case 'wall': {
        if (n[1] !== 0) return n[1] > 0 && cy > 5.5 ? null : [CEIL, PAT.plaster];
        if (!inside(px, pz)) return [SIDING, PAT.siding];
        const r = roomAt(px, py, pz);
        // the reveal of a window or a door: painted trim
        const thin = (n[0] !== 0 ? o.hd : o.hw) < 0.2;
        if (!r || thin) return [TRIM, PAT.paint];
        const [c, p] = ROOM_TINT[r]; return [c, p];
      }
      case 'floor': {
        if (side === 'ny') return [CEIL, PAT.plaster];
        if (side !== 'py') return [CEIL, PAT.plaster];
        const r = roomAt(px, py + 0.5, pz);
        if (r === 'bath') return [0xc9c4b8, PAT.tile];
        if (r === 'landing' || r === 'mina' || r === 'parents') return [0x8a5a3a, PAT.planks];
        return [0x8a5a3a, PAT.planks];
      }
      case 'peak': return side === 'ny' && cy < 6.0 ? [CEIL, PAT.plaster] : null;
      case 'stair': return side === 'py' ? [0x7a4e30, PAT.wood] : side === 'pz' ? [PAINT_W, PAT.paint] : [PAINT_W, PAT.paint];
      case 'brick': return [0x8a4636, PAT.brick];
      case 'mantel': return [WOOD_D, PAT.wood];
      case 'hearth': return side === 'py' ? [0x5d5955, PAT.tile] : [0x5d5955, PAT.paint];
      case 'door': return [0x6b4a33, PAT.wood];
      case 'table': case 'ktable': case 'chair': return [side === 'py' ? 0x7a5236 : 0x6a462c, PAT.wood];
      case 'shelf': case 'wardrobe': return [side === 'py' || side === 'ny' ? 0x5a3c26 : 0x5a3c26, PAT.wood];
      case 'cabinet': return [0x34443d, PAT.paint];
      case 'counter': return side === 'py' ? [0x2e2b29, PAT.paint] : [0xcfc9b8, PAT.paint];
      case 'fridge': return [0xd9d8d2, PAT.paint];
      case 'desk': case 'nightstand': return [PAINT_W, PAT.paint];
      case 'tub': case 'sink': return [0xe8e6e0, PAT.paint];
      default: return null;
    }
  };
  const special = new Set(['xtree', 'banister', 'glass', 'sofa', 'armchair', 'bed', 'dogbed']);
  for (const o of lv.map.obstacles as Obstacle[]) {
    if (o.kind !== 'box') continue;
    if (special.has(o.tag)) continue;
    const f = faceFor(o);
    if (Math.abs(o.yaw) < 1e-4) S.box(o.x - o.hw, o.x + o.hw, o.y0, o.h, o.z - o.hd, o.z + o.hd, 0xffffff, 0, f);
    else S.obox(o.x, o.z, o.hw * 2, o.hd * 2, o.y0, o.h, o.yaw, f('px', o.x, o.h, o.z)?.[0] ?? 0x888888);
  }

  // ---------------------------------------------------------------- ground floor, rugs, ceiling trim
  for (const r of lv.rooms) {
    if (r.y !== 0) continue;
    const x0 = Math.max(r.rect.x0, -6.85), x1 = Math.min(r.rect.x1, 6.85), z0 = Math.max(r.rect.z0, -4.85), z1 = Math.min(r.rect.z1, 4.85);
    S.quad([x0, 0, z1], [x1, 0, z1], [x1, 0, z0], [x0, 0, z0], [0, 1, 0], r.id === 'kitchen' ? 0xffffff : 0x8a5a3a, r.id === 'kitchen' ? PAT.checker : PAT.planks);
  }
  // rugs (a few mm proud of the boards, with a border)
  const rug = (x: number, z: number, w: number, d: number, y: number, c: number, b: number) => {
    S.box(x - w / 2, x + w / 2, y, y + 0.012, z - d / 2, z + d / 2, c, PAT.carpet, (s) => (s === 'ny' ? null : [c, PAT.carpet]));
    S.box(x - w / 2 + 0.12, x + w / 2 - 0.12, y + 0.012, y + 0.014, z - d / 2 + 0.12, z + d / 2 - 0.12, b, PAT.carpet, (s) => (s === 'py' ? [b, PAT.carpet] : null));
  };
  rug(-4.0, 0.2, 2.6, 3.0, 0, 0x6b2228, 0x8a3a30);
  rug(-3.6, -2.6, 1.6, 1.1, F, 0xb8a6c8, 0xd8c8e0);
  rug(2.25, -3.0, 1.4, 2.2, 0, 0x3a4a5a, 0x5a6a7a);

  // ---------------------------------------------------------------- stair rails
  const rail = (x0: number, z0: number, x1: number, z1: number, yb0: number, yb1: number, h: number) => {
    const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(2, Math.round(L / 0.14));
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t, yb = yb0 + (yb1 - yb0) * t;
      const post = i === 0 || i === n;
      S.box(x - (post ? 0.05 : 0.018), x + (post ? 0.05 : 0.018), yb, yb + h + (post ? 0.08 : 0), z - (post ? 0.05 : 0.018), z + (post ? 0.05 : 0.018), post ? WOOD_D : PAINT_W, post ? PAT.wood : PAT.paint);
    }
    // the hand rail
    const ax = x0, az = z0, bx = x1, bz = z1, ay = yb0 + h, by = yb1 + h;
    const mid = new THREE.Vector3((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2), len = Math.hypot(bx - ax, by - ay, bz - az);
    const m = new THREE.Matrix4().lookAt(new THREE.Vector3(ax, ay, az), new THREE.Vector3(bx, by, bz), new THREE.Vector3(0, 1, 0));
    m.multiply(new THREE.Matrix4().makeScale(0.07, 0.05, len)); m.setPosition(mid);
    S.geo(new THREE.BoxGeometry(1, 1, 1), m, WOOD_D, PAT.wood);
  };
  // ground floor: along the open side of the flight, following its slope
  rail(2.08, 3.85, 2.08, -0.45, 0.3, F, 0.9);
  rail(2.05, -0.5, 2.05, 4.72, F, F, 0.92);
  rail(2.12, 4.82, 3.4, 4.82, F, F, 0.92);

  // ---------------------------------------------------------------- upholstery and beds (rounded)
  const rb = (x: number, y: number, z: number, w: number, h: number, d: number, r: number, c: number, p: number, ry = 0) =>
    S.geo(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001)), T(x, y, z, ry), c, p);
  const SOFA = 0x7a2328;
  // sofa: seat, back, arms, cushions (faces the fire, -x)
  rb(-2.9, 0.22, 0, 0.95, 0.3, 2.3, 0.06, SOFA, PAT.fabric); rb(-2.5, 0.55, 0, 0.24, 0.85, 2.3, 0.08, SOFA, PAT.fabric);
  rb(-2.9, 0.4, -1.13, 0.95, 0.5, 0.2, 0.08, SOFA, PAT.fabric); rb(-2.9, 0.4, 1.13, 0.95, 0.5, 0.2, 0.08, SOFA, PAT.fabric);
  rb(-3.0, 0.43, -0.52, 0.75, 0.16, 1.0, 0.07, 0x8a2c30, PAT.fabric); rb(-3.0, 0.43, 0.52, 0.75, 0.16, 1.0, 0.07, 0x8a2c30, PAT.fabric);
  rb(-2.68, 0.72, -0.6, 0.18, 0.4, 0.42, 0.08, 0xd8c8a0, PAT.knit, 0.15); // a knitted cushion
  for (const z of [-1.1, 1.1]) for (const x of [-3.32, -2.48]) S.box(x - 0.03, x + 0.03, 0, 0.08, z - 0.03, z + 0.03, WOOD_D);
  // armchair
  rb(-4.3, 0.3, -3.75, 0.9, 0.3, 0.9, 0.06, 0x9a7a3a, PAT.fabric); rb(-4.3, 0.62, -4.12, 0.9, 0.7, 0.2, 0.08, 0x9a7a3a, PAT.fabric);
  rb(-4.72, 0.48, -3.75, 0.14, 0.38, 0.9, 0.06, 0x9a7a3a, PAT.fabric); rb(-3.88, 0.48, -3.75, 0.14, 0.38, 0.9, 0.06, 0x9a7a3a, PAT.fabric);
  // throw blanket over the armchair
  rb(-4.3, 0.47, -3.6, 0.8, 0.04, 0.5, 0.02, 0x2f4a3a, PAT.knit, 0.2);
  // Mina's bed: frame, mattress, quilt, pillow, footboard (the stocking hangs there)
  const bed = (x: number, z: number, w: number, L: number, quilt: number, head: number) => {
    S.box(x - w / 2, x + w / 2, F, F + 0.3, z - L / 2, z + L / 2, 0xe0d6c4, PAT.paint);
    rb(x, F + 0.38, z, w - 0.06, 0.18, L - 0.06, 0.05, 0xece6da, PAT.fabric);
    rb(x, F + 0.5, z + 0.2, w + 0.04, 0.08, L - 0.5, 0.04, quilt, PAT.knit);
    rb(x, F + 0.52, z - L / 2 + 0.28, w - 0.25, 0.12, 0.34, 0.06, 0xf2eee6, PAT.fabric);
    S.box(x - w / 2, x + w / 2, F, F + head, z - L / 2 - 0.05, z - L / 2 + 0.03, 0xe0d6c4, PAT.paint);
  };
  bed(-5.55, -3.75, 1.1, 2.0, 0xc85a6e, 1.05);
  S.box(-6.1, -5.0, F, F + 0.7, -2.78, -2.72, 0xe0d6c4, PAT.paint);   // footboard
  // parents' bed
  S.box(-5.9, -4.1, F, F + 0.3, 2.15, 4.25, 0x6a4a34, PAT.wood);
  rb(-5.0, F + 0.4, 3.2, 1.75, 0.2, 2.05, 0.05, 0xe6e0d4, PAT.fabric);
  rb(-5.0, F + 0.52, 3.35, 1.85, 0.08, 1.7, 0.04, 0x4a5a7a, PAT.knit);
  // dog bed: a ring cushion with a plaid middle
  S.geo(new THREE.TorusGeometry(0.4, 0.11, 8, 20), T(5.9, 0.1, 4.0, 0, 1, 1, 1, Math.PI / 2), 0x6a4030, PAT.fabric);
  S.geo(new THREE.CylinderGeometry(0.4, 0.4, 0.06, 20), T(5.9, 0.04, 4.0), 0x9a3a32, PAT.knit);
  S.geo(new THREE.CylinderGeometry(0.11, 0.09, 0.07, 14), T(5.2, 0.035, 4.4), 0xb03a2e, PAT.paint);  // bowl

  // ---------------------------------------------------------------- windows: frames, sills, curtains, glass
  for (const o of lv.map.obstacles) {
    if (o.kind !== 'box' || o.tag !== 'glass') continue;
    const x0 = o.x - o.hw, x1 = o.x + o.hw, y0 = o.y0, y1 = o.h, zf = o.z, s = Math.sign(o.z);   // panes sit in the north / south walls
    Gl.quad([x0, y0, zf], [x1, y0, zf], [x1, y1, zf], [x0, y1, zf], [0, 0, -s], 0xffffff);
    const fr = 0.05, zi = zf - s * 0.16;
    S.box(x0 - 0.06, x1 + 0.06, y0 - 0.05, y0, zi - 0.07, zf + 0.02, TRIM, PAT.paint);                    // sill
    S.box(x0, x1, y1 - fr, y1, zf - 0.03, zf + 0.03, 0xe8e2d6, PAT.paint);
    S.box(x0, x0 + fr, y0, y1, zf - 0.03, zf + 0.03, 0xe8e2d6, PAT.paint); S.box(x1 - fr, x1, y0, y1, zf - 0.03, zf + 0.03, 0xe8e2d6, PAT.paint);
    S.box((x0 + x1) / 2 - 0.02, (x0 + x1) / 2 + 0.02, y0, y1, zf - 0.025, zf + 0.025, 0xe8e2d6, PAT.paint);
    S.box(x0, x1, (y0 + y1) / 2 - 0.02, (y0 + y1) / 2 + 0.02, zf - 0.025, zf + 0.025, 0xe8e2d6, PAT.paint);
    // snow on the outside sill
    S.box(x0 - 0.04, x1 + 0.04, y0 - 0.02, y0 + 0.05, zf + s * 0.02, zf + s * 0.17, 0xe8eef8, PAT.snow);
    // curtains, drawn back to each side (inside only)
    const r = roomAt(o.x, y0, zi - s * 0.3);
    if (r && r !== 'bath') {
      const cc = r === 'mina' ? 0xe8c8d0 : r === 'kitchen' ? 0xd8d0b0 : r === 'living' ? 0x8a2a2a : 0xc8c0b0;
      for (const side of [-1, 1]) {
        const cx = side < 0 ? x0 - 0.05 : x1 + 0.05, w = 0.32;
        const g = new THREE.PlaneGeometry(w, y1 - y0 + 0.5, 8, 1);
        const P = g.attributes.position;
        for (let i = 0; i < P.count; i++) P.setZ(i, Math.sin(P.getX(i) / w * Math.PI * 4) * 0.035);
        g.computeVertexNormals();
        S.geo(g, T(cx, (y0 + y1) / 2 + 0.1, zi - s * 0.05, s > 0 ? Math.PI : 0), cc, PAT.fabric);
        S.geo(g, T(cx, (y0 + y1) / 2 + 0.1, zi - s * 0.05, s > 0 ? 0 : Math.PI), cc, PAT.fabric);
      }
      S.box(x0 - 0.3, x1 + 0.3, y1 + 0.2, y1 + 0.23, zi - s * 0.1, zi - s * 0.07, WOOD_D, PAT.wood);  // curtain rod
    }
  }
  // front door (south wall, hall) and back door glass light
  S.box(1.5, 2.6, 0, 2.15, 4.66, 4.7, 0x2c3e33, PAT.paint);
  S.box(1.6, 2.5, 1.2, 2.0, 4.64, 4.66, 0x23342b, PAT.paint);
  S.box(1.6, 2.5, 0.15, 1.05, 4.64, 4.66, 0x23342b, PAT.paint);
  S.geo(new THREE.SphereGeometry(0.035, 10, 8), T(2.45, 1.0, 4.62), 0xc8a040, PAT.paint);
  // the wreath on the front door inside
  S.geo(new THREE.TorusGeometry(0.2, 0.065, 8, 20), T(2.05, 1.7, 4.6), 0x1f3a24, PAT.knit);

  // ---------------------------------------------------------------- living room dressing
  // fireplace: embers in a grate (Santa comes down this way, so the fire is down to coals)
  S.box(-6.75, -6.05, 0.04, 0.98, -0.62, 0.62, 0x1a1514, PAT.brick, (s) => (s === 'px' ? null : [0x2a2220, PAT.brick]));
  S.box(-6.6, -6.1, 0.04, 0.12, -0.4, 0.4, 0x222222, PAT.paint);
  for (let i = 0; i < 14; i++) {
    const x = -6.5 + (i % 4) * 0.1 + Math.sin(i * 7.1) * 0.03, z = -0.32 + Math.floor(i / 4) * 0.2 + Math.cos(i * 3.3) * 0.04;
    Gl.twinkle(i * 1.7, 0.6).geo(new THREE.DodecahedronGeometry(0.05, 0), T(x, 0.14, z, i), new THREE.Color().setRGB(2.0, 0.45 + (i % 3) * 0.1, 0.08));
  }
  Gl.twinkle(0, 0);
  // mantel: garland with little bulbs, two stockings for the parents, a clock
  for (let i = 0; i <= 24; i++) {
    const t = i / 24, z = -1.2 + t * 2.4, y = 1.07 - Math.sin(t * Math.PI * 3) ** 2 * 0.1;
    S.geo(new THREE.IcosahedronGeometry(0.05, 0), T(-5.78, y, z, i), 0x1f3f26, PAT.knit);
    if (i % 2 === 0) {
      const c = [[1.8, 0.3, 0.15], [1.8, 1.2, 0.3], [0.3, 0.6, 1.8], [0.4, 1.6, 0.5]][i / 2 % 4];
      Gl.twinkle(i * 2.3, 0.5).geo(new THREE.SphereGeometry(0.018, 6, 5), T(-5.74, y - 0.05, z), new THREE.Color().setRGB(c[0], c[1], c[2]));
    }
  }
  Gl.twinkle(0, 0);
  for (const [z, c] of [[-1.0, 0x8a1e24], [1.0, 0x2a5a3a]] as [number, number][]) {
    S.box(-5.84, -5.76, 0.62, 1.0, z - 0.09, z + 0.09, c, PAT.knit);
    S.box(-5.84, -5.76, 0.58, 0.72, z - 0.09, z + 0.2, c, PAT.knit);
    S.box(-5.85, -5.75, 0.94, 1.04, z - 0.11, z + 0.11, 0xeeeeea, PAT.knit);
  }
  S.box(-5.98, -5.82, 1.12, 1.4, -0.12, 0.12, WOOD_D, PAT.wood);
  S.geo(new THREE.CylinderGeometry(0.09, 0.09, 0.01, 18), T(-5.815, 1.27, 0, 0, 1, 1, 1, 0, Math.PI / 2), 0xe8e0c8, PAT.paint);
  // a painting above the fireplace
  S.box(-6.04, -6.0, 1.75, 2.45, -0.55, 0.55, WOOD_D, PAT.wood);
  S.box(-6.0, -5.99, 1.82, 2.38, -0.48, 0.48, 0x2a3a4a, PAT.fabric);
  S.box(-5.995, -5.985, 1.9, 2.05, -0.4, 0.4, 0xd8dce8, PAT.snow);
  // coffee table: plate of cookies and a glass of milk (separate objects: they change)
  const cookies = new THREE.Group(), milk = new THREE.Group();
  {
    const P = new GB();
    P.geo(new THREE.CylinderGeometry(0.13, 0.1, 0.015, 20), T(0, 0.008, 0), 0xf0ece4, PAT.paint);
    for (let i = 0; i < 5; i++) P.geo(new THREE.CylinderGeometry(0.04, 0.04, 0.012, 12), T(Math.cos(i * 1.3) * 0.06, 0.02 + i * 0.004, Math.sin(i * 1.3) * 0.06, 0, 1, 1, 1, 0.1 * i, 0.08), 0xb07a40, PAT.carpet);
    const m = new THREE.Mesh(P.build(), mats.std); cookies.add(m); cookies.position.set(-4.5, 0.42, 0.18); m.castShadow = false;
    const Mg = new GB();
    Mg.geo(new THREE.CylinderGeometry(0.035, 0.03, 0.12, 14), T(0, 0.06, 0), 0xf4f4f0, PAT.paint);
    const mm = new THREE.Mesh(Mg.build(), mats.std); milk.add(mm); milk.position.set(-4.62, 0.42, -0.22);
    root.add(cookies, milk);
  }
  // bookshelf: rows of books
  for (let row = 0; row < 4; row++) {
    const y = 0.12 + row * 0.47;
    S.box(-2.3, -0.5, y - 0.02, y, -4.82, -4.42, 0x5a3c26, PAT.wood);
    let x = -2.25;
    while (x < -0.6) {
      const w = 0.03 + ((x * 97.13) % 1 + 1) % 1 * 0.04, h = 0.24 + ((x * 31.7) % 1 + 1) % 1 * 0.14;
      const c = [0x7a2a2a, 0x2a4a6a, 0x3a5a3a, 0x8a7a5a, 0x5a3a5a, 0xc8b890][Math.floor(Math.abs(x * 37.3)) % 6];
      S.box(x, x + w, y, y + h, -4.78, -4.5, c, PAT.paint);
      x += w + 0.004;
      if (((x * 53.1) % 1 + 1) % 1 < 0.08) x += 0.12;
    }
  }
  // cabinet top: a lamp (off) and photo frames
  S.geo(new THREE.CylinderGeometry(0.06, 0.09, 0.3, 12), T(0.25, 0.95, 3.9), 0x9a8a70, PAT.paint);
  S.geo(new THREE.CylinderGeometry(0.12, 0.2, 0.22, 14, 1, true), T(0.25, 1.2, 3.9), 0xe8dcc0, PAT.fabric);
  S.box(0.45, 0.6, 0.8, 0.98, 3.85, 3.87, WOOD_D, PAT.wood);
  // framed pictures
  const pic = (x: number, y: number, z: number, w: number, h: number, nx: number, nz: number, c: number) => {
    const ax = Math.abs(nx) > 0;
    const hw = ax ? 0.015 : w / 2, hd = ax ? w / 2 : 0.015;
    S.box(x - hw, x + hw, y - h / 2, y + h / 2, z - hd, z + hd, WOOD_D, PAT.wood);
    S.box(x - hw + (ax ? nx * 0.01 : 0.04), x + hw + (ax ? nx * 0.01 : -0.04), y - h / 2 + 0.04, y + h / 2 - 0.04, z - hd + (ax ? 0.04 : nz * 0.01), z + hd + (ax ? -0.04 : nz * 0.01), c, PAT.fabric);
  };
  pic(0.83, 1.7, -2.6, 0.5, 0.4, -1, 0, 0x6a7a5a); pic(0.83, 1.65, -1.9, 0.3, 0.4, -1, 0, 0x8a6a4a);
  pic(-1.5, 1.7, 4.83, 0.7, 0.5, 0, -1, 0x4a5a7a);
  pic(3.33, 1.6, 1.8, 0.4, 0.5, -1, 0, 0x7a4a3a);
  pic(0.83, F + 1.5, -3.2, 0.4, 0.5, -1, 0, 0xd8a0b0); pic(-1.0, F + 1.4, -4.83, 0.6, 0.4, 0, 1, 0x88a8c8);
  // ceiling pendants (off)
  for (const [x, z, y] of [[-3.5, 0, 2.8], [2.25, -2.6, 2.8], [5.0, -0.9, 2.8], [2.6, -2.5, 5.8], [-3.6, -2.4, 5.8]]) {
    S.box(x - 0.005, x + 0.005, y - 0.45, y, z - 0.005, z + 0.005, 0x222222);
    S.geo(new THREE.CylinderGeometry(0.08, 0.22, 0.18, 16, 1, true), T(x, y - 0.52, z), 0xd8d0b8, PAT.paint);
  }

  // ---------------------------------------------------------------- the tree
  const tree = new GB(), treeGlow = new GB();
  {
    const tx = -5.3, tz = 3.6;
    tree.geo(new THREE.CylinderGeometry(0.06, 0.08, 0.5, 8), T(tx, 0.25, tz), 0x4a3020, PAT.wood);
    tree.geo(new THREE.CylinderGeometry(0.26, 0.2, 0.28, 12), T(tx, 0.14, tz), 0x8a2a24, PAT.knit);   // pot
    const layers = 7;
    for (let i = 0; i < layers; i++) {
      const t = i / (layers - 1), r = 0.95 * (1 - t * 0.82), y = 0.45 + t * 1.95, h = 0.7 - t * 0.2;
      const g = new THREE.ConeGeometry(r, h, 18, 3, true);
      const P = g.attributes.position;
      for (let k = 0; k < P.count; k++) {
        const x = P.getX(k), yy = P.getY(k), z = P.getZ(k), a = Math.atan2(z, x);
        const jag = 1 + Math.sin(a * 9 + i * 1.7) * 0.08 + Math.sin(a * 23 + i) * 0.04;
        P.setXYZ(k, x * jag, yy - (yy < -h / 2 + 0.01 ? Math.abs(Math.sin(a * 9 + i)) * 0.06 : 0), z * jag);
      }
      g.computeVertexNormals();
      tree.geo(g, T(tx, y + h / 2, tz, i * 0.4), new THREE.Color(0x1e4a2c).multiplyScalar(0.8 + 0.25 * (i % 2)), PAT.knit);
      // bulbs round the layer's lower edge, and baubles
      const nb = Math.round(r * 16);
      for (let b = 0; b < nb; b++) {
        const a = (b / nb) * Math.PI * 2 + i, rr = r * 0.92;
        const c = [[1.9, 0.35, 0.2], [1.9, 1.3, 0.35], [0.35, 0.7, 1.9], [0.5, 1.7, 0.6], [1.9, 0.6, 1.2]][(b + i) % 5];
        treeGlow.twinkle(b * 2.1 + i, 0.55).geo(new THREE.SphereGeometry(0.024, 6, 5), T(tx + Math.cos(a) * rr, y + 0.05, tz + Math.sin(a) * rr), new THREE.Color().setRGB(c[0], c[1], c[2]));
        if (b % 3 === 1) tree.geo(new THREE.SphereGeometry(0.045, 10, 8), T(tx + Math.cos(a + 0.3) * rr * 0.85, y + 0.18, tz + Math.sin(a + 0.3) * rr * 0.85), [0xb02a2a, 0xc8a040, 0x2a4a8a, 0xe8e0d0][(b + i) % 4], PAT.paint);
      }
    }
    treeGlow.twinkle(0, 0.15).geo(new THREE.OctahedronGeometry(0.11, 0), T(tx, 2.95, tz, 0.3, 1, 1.3, 0.5), new THREE.Color().setRGB(2.2, 1.7, 0.6));
    // presents already under the tree
    const pres = (x: number, z: number, w: number, h: number, d: number, ry: number, c: number, rib: number) => {
      tree.geo(new RoundedBoxGeometry(w, h, d, 2, 0.012), T(x, h / 2, z, ry), c, PAT.paint);
      tree.geo(new THREE.BoxGeometry(w + 0.01, h + 0.01, 0.04), T(x, h / 2, z, ry), rib, PAT.fabric);
      tree.geo(new THREE.BoxGeometry(0.04, h + 0.01, d + 0.01), T(x, h / 2, z, ry), rib, PAT.fabric);
    };
    pres(-5.9, 3.1, 0.35, 0.25, 0.3, 0.4, 0x2a4a7a, 0xd8c8a0);
    pres(-4.75, 4.2, 0.28, 0.3, 0.28, -0.3, 0x3a6a3a, 0xb02a2a);
    pres(-5.85, 4.3, 0.24, 0.18, 0.4, 0.9, 0xd8c8b0, 0xb02a2a);
  }
  // our present (shows once it is left under the tree)
  const gift = new THREE.Group();
  {
    const P = new GB();
    P.geo(new RoundedBoxGeometry(0.5, 0.42, 0.42, 2, 0.02), T(0, 0.21, 0), 0x9a1a22, PAT.fabric);
    P.geo(new THREE.BoxGeometry(0.51, 0.43, 0.06), T(0, 0.21, 0), 0xc8a050, PAT.fabric);
    P.geo(new THREE.BoxGeometry(0.06, 0.43, 0.43), T(0, 0.21, 0), 0xc8a050, PAT.fabric);
    for (const s of [-1, 1]) P.geo(new THREE.TorusGeometry(0.06, 0.02, 6, 14), T(s * 0.06, 0.46, 0, 0, 1.4, 1, 0.5, 0, s * 0.5), 0xc8a050, PAT.fabric);
    gift.add(new THREE.Mesh(P.build(), mats.std)); gift.position.set(-4.85, 0, 3.25); gift.rotation.y = 0.25; gift.visible = false;
    root.add(gift);
  }
  // Mina's stocking on the footboard: empty, then full
  const stocking = new THREE.Group(), stockingFull = new THREE.Group();
  {
    const mk = (full: boolean) => {
      const P = new GB(), k = full ? 1.25 : 1;
      P.geo(new RoundedBoxGeometry(0.16 * k, 0.36, 0.12 * k, 2, 0.05), T(0, -0.18, 0), 0xb02a3a, PAT.knit);
      P.geo(new RoundedBoxGeometry(0.24, 0.12 * k, 0.12 * k, 2, 0.05), T(0.05, -0.38, 0), 0xb02a3a, PAT.knit);
      P.geo(new RoundedBoxGeometry(0.19 * k, 0.08, 0.14 * k, 2, 0.03), T(0, 0.02, 0), 0xf0ece4, PAT.knit);
      if (full) {
        P.geo(new THREE.CylinderGeometry(0.012, 0.012, 0.22, 8), T(-0.03, 0.12, 0, 0, 1, 1, 1, 0, 0.15), 0xe8e0e0, PAT.paint);   // candy cane
        P.geo(new THREE.TorusGeometry(0.035, 0.012, 6, 10, Math.PI), T(-0.05, 0.23, 0, 0, 1, 1, 1, 0, 0.15), 0xc02a2a, PAT.paint);
        P.geo(new RoundedBoxGeometry(0.08, 0.08, 0.08, 2, 0.01), T(0.04, 0.09, 0.01, 0.4), 0x3a6aa0, PAT.paint);
      }
      return new THREE.Mesh(P.build(), mats.std);
    };
    stocking.add(mk(false)); stockingFull.add(mk(true));
    for (const s of [stocking, stockingFull]) { s.position.set(-5.55, F + 0.66, -2.68); root.add(s); }
    stockingFull.visible = false;
  }

  // ---------------------------------------------------------------- Mina's room, kitchen, bathroom dressing
  // night light: a little glowing mushroom on the nightstand
  Gl.geo(new THREE.SphereGeometry(0.08, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), T(-6.62, F + 0.62, -1.1), new THREE.Color().setRGB(1.8, 1.1, 0.55));
  S.geo(new THREE.CylinderGeometry(0.03, 0.04, 0.12, 10), T(-6.62, F + 0.56, -1.1), 0xe8e0d0, PAT.paint);
  // desk: drawings, crayons, a lamp
  S.box(-1.3, -0.95, F + 0.745, F + 0.75, -4.5, -4.25, 0xf4f0e6, PAT.paint);
  S.box(-0.8, -0.5, F + 0.745, F + 0.75, -4.6, -4.35, 0xf4f0e6, PAT.paint);
  for (let i = 0; i < 6; i++) S.geo(new THREE.CylinderGeometry(0.006, 0.006, 0.09, 6), T(-0.7 + i * 0.03, F + 0.76, -4.3, 0, 1, 1, 1, Math.PI / 2, i * 0.3), [0xc03030, 0x3060c0, 0x30a050, 0xe0c030, 0x8040a0, 0xe08030][i], PAT.paint);
  // a letter to Santa pinned above the desk
  S.box(-1.1, -0.75, F + 1.15, F + 1.6, -4.84, -4.835, 0xf4f0e6, PAT.paint);
  // toy shelf + plush rabbit
  S.box(-2.4, -1.6, F, F + 0.9, -0.42, -0.15, 0xe8dcc8, PAT.paint);
  S.geo(new THREE.SphereGeometry(0.1, 12, 10), T(-2.0, F + 1.0, -0.3), 0xe8e0d6, PAT.knit);
  S.geo(new THREE.SphereGeometry(0.07, 12, 10), T(-2.0, F + 1.15, -0.3), 0xe8e0d6, PAT.knit);
  for (const s of [-1, 1]) S.geo(new THREE.CapsuleGeometry(0.02, 0.1, 3, 6), T(-2.0 + s * 0.03, F + 1.27, -0.3, 0, 1, 1, 1, 0, s * 0.2), 0xe8e0d6, PAT.knit);
  // kitchen: cabinet doors, sink, kettle, fridge handle + magnets, a calendar
  for (let z = -4.5; z < -0.6; z += 0.6) S.box(6.1, 6.11, 0.12, 0.8, z + 0.03, z + 0.57, 0xc4beac, PAT.paint);
  for (let x = 4.0; x < 6.0; x += 0.55) S.box(x + 0.03, x + 0.52, 0.12, 0.8, -4.21, -4.2, 0xc4beac, PAT.paint);
  S.box(6.12, 6.7, 1.45, 2.3, -4.7, -0.3, 0xc4beac, PAT.paint);   // wall cupboards
  S.box(6.6, 6.7, 0.92, 1.45, -4.7, -0.3, 0xdad6cc, PAT.tile);     // splashback
  S.box(5.95, 5.97, 0.92, 1.85, 1.08, 1.12, 0x9a9a9a, PAT.paint);  // fridge handle
  S.geo(new THREE.CylinderGeometry(0.1, 0.12, 0.2, 14), T(6.4, 1.02, -3.2), 0xb03028, PAT.paint);   // kettle
  S.box(3.67, 3.68, 1.3, 1.75, -3.0, -2.6, 0xe8e0d0, PAT.paint);  // calendar by the kitchen door
  // bathroom: mirror, towel
  S.box(4.15, 4.65, F + 1.1, F + 1.7, 4.68, 4.7, 0xb8c8d0, PAT.paint);
  S.box(6.66, 6.7, F + 0.9, F + 1.5, 1.0, 1.6, 0xd8a8a0, PAT.knit);
  // hall: coat hooks with coats and a scarf, boots by the door
  S.box(3.33, 3.35, 1.7, 1.78, 3.3, 4.4, WOOD_D, PAT.wood);
  rb(3.22, 1.25, 3.6, 0.18, 0.85, 0.45, 0.08, 0x3a3a4a, PAT.fabric); rb(3.22, 1.3, 4.15, 0.16, 0.75, 0.4, 0.08, 0x7a4a2a, PAT.fabric);
  S.geo(new THREE.CapsuleGeometry(0.05, 0.5, 3, 8), T(3.25, 1.5, 3.9), 0xb02a2a, PAT.knit);
  for (const z of [3.45, 3.62]) { S.box(3.0, 3.2, 0, 0.3, z - 0.05, z + 0.05, 0x2a2420); S.box(2.9, 3.2, 0, 0.1, z - 0.055, z + 0.055, 0x2a2420); }

  // ---------------------------------------------------------------- outside: roof, chimney stack, snow, neighbours, sky
  const Ext = new GB();
  {
    const ridge = 9.0, eave = 5.95, ov = 0.45;
    for (const s of [-1, 1]) {
      // roof plane from the eave (z = ±(5+ov)) to the ridge (z = 0)
      const a = [-7.4, eave - ov * 0.6, s * (5 + ov)], b = [7.4, eave - ov * 0.6, s * (5 + ov)], c = [7.4, ridge, 0], d = [-7.4, ridge, 0];
      const n = new THREE.Vector3(0, 5 + ov, s * (ridge - eave + ov * 0.6)).normalize();
      if (s > 0) Ext.quad(a, b, c, d, [n.x, n.y, n.z], 0x3a3438, PAT.shingle); else Ext.quad(b, a, d, c, [n.x, n.y, n.z], 0x3a3438, PAT.shingle);
      // snow lying on it (a little above, thinner at the eave)
      const up = 0.08;
      const as = [-7.35, a[1] + up + 0.15, s * (4.6 + ov * 0.6)], bs = [7.35, b[1] + up + 0.15, s * (4.6 + ov * 0.6)], cs = [7.35, ridge + up, 0], ds = [-7.35, ridge + up, 0];
      if (s > 0) Ext.quad(as, bs, cs, ds, [n.x, n.y, n.z], 0xe8eef8, PAT.snow); else Ext.quad(bs, as, ds, cs, [n.x, n.y, n.z], 0xe8eef8, PAT.snow);
    }
    // gable ends
    for (const x of [-7.0, 7.0]) {
      const g = new THREE.BufferGeometry();
      const v = new Float32Array([x, eave, -5, x, eave, 5, x, ridge - 0.1, 0]);
      g.setAttribute('position', new THREE.BufferAttribute(v, 3));
      g.setIndex(x < 0 ? [0, 1, 2] : [0, 2, 1]); g.computeVertexNormals();
      Ext.geo(g, null, SIDING, PAT.siding);
    }
    // chimney stack: from inside the breast up past the ridge
    Ext.box(-6.9, -5.9, eave, ridge + 0.9, -0.55, 0.55, 0x8a4636, PAT.brick);
    Ext.box(-6.98, -5.82, ridge + 0.9, ridge + 1.02, -0.63, 0.63, 0x6a3a2e, PAT.brick);
    Ext.box(-6.96, -5.84, ridge + 1.02, ridge + 1.1, -0.61, 0.61, 0xe8eef8, PAT.snow, (s) => (s === 'ny' ? null : [0xe8eef8, PAT.snow]));
    // the ground: snow, a path to the door, a fence, pines
    Ext.quad([-60, -0.02, 60], [60, -0.02, 60], [60, -0.02, -60], [-60, -0.02, -60], [0, 1, 0], 0xdce4f0, PAT.snow);
    for (let i = 0; i < 26; i++) {
      const a = i * 2.4, r = 16 + (i * 7.3) % 18, x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (Math.abs(x) < 9 && Math.abs(z) < 7) continue;
      const h = 3 + (i * 3.7) % 4;
      Ext.geo(new THREE.ConeGeometry(h * 0.3, h, 8), T(x, h / 2, z), 0x16301f, PAT.knit);
      Ext.geo(new THREE.ConeGeometry(h * 0.2, h * 0.35, 8), T(x, h * 0.82, z), 0xdce4f0, PAT.snow);
    }
  }
  // neighbours: dark houses with a few warm windows
  for (let i = 0; i < 7; i++) {
    const x = -34 + i * 11 + (i % 2) * 3, z = i % 2 ? -22 : 24, w = 7 + (i % 3), h = 4 + (i % 2) * 2.5;
    Ext.box(x - w / 2, x + w / 2, 0, h, z - 3, z + 3, 0x2a2a34, PAT.siding);
    Ext.geo(new THREE.ConeGeometry(w * 0.75, 2.6, 4, 1), T(x, h + 1.3, z, Math.PI / 4, 1, 1, 0.62), 0xdce4f0, PAT.snow);
    for (let k = 0; k < 4; k++) {
      if ((i * 5 + k * 3) % 4 === 0) continue;
      const wx = x - w / 2 + 1.2 + k * (w - 2.4) / 3, wy = 1.5 + (k % 2) * 2.2, wz = z + (z > 0 ? -3.02 : 3.02);
      Gl.quad([wx - 0.4, wy, wz], [wx + 0.4, wy, wz], [wx + 0.4, wy + 0.9, wz], [wx - 0.4, wy + 0.9, wz], [0, 0, z > 0 ? -1 : 1], new THREE.Color().setRGB(1.3, 0.75, 0.32));
    }
  }

  // ---------------------------------------------------------------- the house from outside: lit windows, eave lights, porch lamp
  for (const o of lv.map.obstacles) {
    if (o.kind !== 'box' || o.tag !== 'glass') continue;
    const s = Math.sign(o.z), zf = o.z - s * 0.03, x0 = o.x - o.hw, x1 = o.x + o.hw;
    const r = roomAt(o.x, o.y0, o.z - s * 0.6);
    const warm = r === 'living' ? [1.5, 0.7, 0.28] : r === 'mina' ? [0.9, 0.55, 0.3] : r === 'hall' ? [0.6, 0.35, 0.18] : [0.08, 0.1, 0.16];
    const c = new THREE.Color().setRGB(warm[0], warm[1], warm[2]);
    // faces out: seen from the garden, culled from inside
    if (s > 0) Gl.quad([x0, o.y0, zf], [x1, o.y0, zf], [x1, o.h, zf], [x0, o.h, zf], [0, 0, 1], c);
    else Gl.quad([x1, o.y0, zf], [x0, o.y0, zf], [x0, o.h, zf], [x1, o.h, zf], [0, 0, -1], c);
  }
  for (const s of [-1, 1]) {
    const n = 46;
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = -7.3 + t * 14.6, sag = Math.sin(((t * 8) % 1) * Math.PI) * 0.12;
      const c = [[1.9, 0.35, 0.2], [1.9, 1.3, 0.35], [0.35, 0.7, 1.9], [0.5, 1.7, 0.6]][i % 4];
      Gl.twinkle(i * 1.3, 0.35).geo(new THREE.SphereGeometry(0.045, 6, 5), T(x, 5.55 - sag, s * 5.5), new THREE.Color().setRGB(c[0], c[1], c[2]));
    }
  }
  Gl.twinkle(0, 0);
  // porch lamp by the front door
  S.box(2.97, 3.09, 2.25, 2.55, 4.85, 4.97, 0x1a1a1a, PAT.paint);
  Gl.geo(new THREE.BoxGeometry(0.09, 0.2, 0.09), T(3.03, 2.4, 5.03), new THREE.Color().setRGB(2.0, 1.3, 0.6));
  // doormat and a path dug through the snow
  S.box(1.55, 2.55, -0.005, 0.02, 4.85, 5.4, 0x4a3426, PAT.carpet);
  S.quad([1.4, 0.005, 12], [2.7, 0.005, 12], [2.7, 0.005, 5.0], [1.4, 0.005, 5.0], [0, 1, 0], 0x8a8f9a, PAT.tile);

  // ---------------------------------------------------------------- meshes
  const mk = (g: GB, m: THREE.Material, cast: boolean, recv: boolean) => {
    const mesh = new THREE.Mesh(g.build(), m); mesh.castShadow = cast; mesh.receiveShadow = recv; root.add(mesh); return mesh;
  };
  mk(S, mats.std, true, true);
  mk(tree, mats.std, true, true);
  mk(Ext, mats.std, true, true);
  mk(Gl, mats.glow, false, false);
  mk(treeGlow, mats.glow, false, false);
  const glass = mk(new GB(), mats.glass, false, false);  // (placeholder so the order is stable)
  root.remove(glass);
  // glass panes (drawn last)
  {
    const g = new GB();
    for (const o of lv.map.obstacles) if (o.kind === 'box' && o.tag === 'glass') g.box(o.x - o.hw, o.x + o.hw, o.y0, o.h, o.z - 0.01, o.z + 0.01, 0xffffff, 0, (s) => (s === 'pz' || s === 'nz' ? [0xffffff, 0] : null));
    const m = new THREE.Mesh(g.build(), mats.glass); m.renderOrder = 5; root.add(m);
  }

  // ---------------------------------------------------------------- toys on the floor (they squeak)
  const squeakers = new Map<string, THREE.Object3D>();
  for (const q of lv.squeakers) {
    const P = new GB();
    if (q.kind === 'duck') {
      P.geo(new THREE.SphereGeometry(0.075, 14, 10), T(0, 0.06, 0, 0, 1.2, 0.8, 1), 0xf0c020, PAT.paint);
      P.geo(new THREE.SphereGeometry(0.045, 12, 10), T(0.06, 0.13, 0), 0xf0c020, PAT.paint);
      P.geo(new THREE.ConeGeometry(0.018, 0.04, 8), T(0.11, 0.125, 0, 0, 1, 1, 1, 0, -Math.PI / 2), 0xe06a20, PAT.paint);
    } else if (q.kind === 'blocks') {
      const cs = [0xc03030, 0x3060c0, 0xe0b030, 0x30a050];
      for (let i = 0; i < 4; i++) P.geo(new RoundedBoxGeometry(0.08, 0.08, 0.08, 1, 0.008), T(Math.cos(i * 1.9) * 0.09, 0.04 + (i === 3 ? 0.08 : 0), Math.sin(i * 1.9) * 0.09, i * 0.7), cs[i], PAT.paint);
    } else {
      P.geo(new THREE.SphereGeometry(0.035, 12, 10), T(0, 0.035, 0), 0xd8b040, PAT.paint);
      P.geo(new THREE.TorusGeometry(0.025, 0.006, 6, 12), T(0.03, 0.035, 0, 0, 1, 1, 1, 0, 0), 0xb02a2a, PAT.fabric);
    }
    const m = new THREE.Mesh(P.build(), mats.std); m.castShadow = true;
    const o = new THREE.Group(); o.add(m); o.position.set(q.x, q.y + 0.002, q.z); o.rotation.y = q.x * 3.1;
    root.add(o); squeakers.set(q.id, o);
  }

  // ---------------------------------------------------------------- lights
  const hemi = new THREE.HemisphereLight(0x6a7ab0, 0x3a2c20, 1.25); root.add(hemi);
  const moon = new THREE.DirectionalLight(0xa8bcff, 2.2);
  moon.position.set(-2, 16, -18); moon.target.position.set(0, 0, 0); root.add(moon, moon.target);
  if (opts.shadows) {
    moon.castShadow = true;
    moon.shadow.mapSize.set(opts.mobile ? 1024 : 2048, opts.mobile ? 1024 : 2048);
    const c = moon.shadow.camera; c.left = -10; c.right = 10; c.top = 10; c.bottom = -10; c.near = 5; c.far = 45;
    moon.shadow.bias = -0.0008; moon.shadow.normalBias = 0.03;
  }
  const point = (l: Level['lights'][number], k: number, dist: number) => {
    const p = new THREE.PointLight(l.color, k, dist, 1.6); p.position.set(l.x, l.y, l.z); root.add(p); return p;
  };
  const byKind = (k: string) => lv.lights.filter((l) => l.kind === k);
  const treeL = point(byKind('tree')[0], 9, 7.5);
  const fireL = point(byKind('fire')[0], 2.2, 4.0); fireL.position.set(-6.1, 0.35, 0);
  const nightL = point(byKind('night')[0], 3.2, 4.2);
  const fridgeL = null;
  // halos
  const porch = new THREE.PointLight(0xffc080, 6, 9, 1.6); porch.position.set(3.0, 2.3, 5.4); root.add(porch);
  const h0 = halo(0xffc080, 1.2, 0.6); h0.position.set(3.03, 2.4, 5.08); root.add(h0);
  const h1 = halo(0xffb070, 1.6, 0.25); h1.position.set(-5.3, 1.6, 3.6); root.add(h1);
  const h2 = halo(0xffc090, 0.45, 0.7); h2.position.set(-6.62, F + 0.65, -1.1); root.add(h2);
  const h3 = halo(0xff6020, 0.9, 0.5); h3.position.set(-6.4, 0.2, 0); root.add(h3);
  const moonS = halo(0xdde6ff, 6, 0.9); moonS.position.set(-12, 30, -48); root.add(moonS);
  const moonDisc = new THREE.Mesh(new THREE.CircleGeometry(1.6, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(1.6, 1.6, 1.7), toneMapped: false }));
  moonDisc.position.copy(moonS.position); moonDisc.lookAt(0, 0, 0); root.add(moonDisc);
  // stars
  {
    const n = 600, p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, e = 0.12 + Math.random() * 1.3, r = 90;
      p[i * 3] = Math.cos(a) * Math.cos(e) * r; p[i * 3 + 1] = Math.sin(e) * r; p[i * 3 + 2] = Math.sin(a) * Math.cos(e) * r;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    root.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xc8d4ff, size: 1.6, sizeAttenuation: false, fog: false })));
  }
  // falling snow outside (a box of flakes around the house, never inside)
  const flakes = (() => {
    const n = opts.mobile ? 900 : 2200, p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      let x = 0, z = 0;
      do { x = (Math.random() - 0.5) * 40; z = (Math.random() - 0.5) * 34; } while (Math.abs(x) < 7.6 && Math.abs(z) < 5.6);
      p[i * 3] = x; p[i * 3 + 1] = Math.random() * 14; p[i * 3 + 2] = z;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const pts = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xe8eeff, size: 0.05, transparent: true, opacity: 0.85, depthWrite: false }));
    root.add(pts); return pts;
  })();

  return {
    root, time, moon,
    props: { gift, stocking, stockingFull, cookies, milk, squeakers },
    update(t: number, dt: number) {
      time.value = t;
      // the fire's coals breathe, the tree glow shimmers
      fireL.intensity = 2.0 + Math.sin(t * 7.3) * 0.3 + Math.sin(t * 13.1) * 0.2 + Math.sin(t * 2.1) * 0.25;
      h3.material.opacity = 0.4 + Math.sin(t * 5.7) * 0.08;
      treeL.intensity = 9 + Math.sin(t * 1.7) * 0.6;
      void nightL; void fridgeL;
      const P = flakes.geometry.attributes.position as THREE.BufferAttribute, a = P.array as Float32Array;
      for (let i = 0; i < P.count; i++) {
        a[i * 3 + 1] -= dt * (0.6 + (i % 7) * 0.08);
        a[i * 3] += Math.sin(t * 0.7 + i) * dt * 0.15;
        if (a[i * 3 + 1] < 0) a[i * 3 + 1] += 14;
      }
      P.needsUpdate = true;
    },
  };
}
