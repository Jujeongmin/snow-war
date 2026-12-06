// The arena: a snowy Christmas plaza (or a frozen lake in the pines) built from the map data. Every obstacle in
// map.obstacles gets a model that fills its collision shape; outside the playable bounds a fence, a snowbank and a
// ring of village houses / forest make the arena read as a place. Static geometry is merged per material (and per
// region, so the village can be culled), lights are few, and everything is procedural (no downloads, no text).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { MapDef, Box, Cyl, Obstacle } from '../sim/map.ts';
import {
  rng, T, mul, hdr, col, lerpC, seqIndex, flat, smooth, vnoise3, G, torus, rbox, PRISM, STAR, P, FACADES, BULBS, WARM_BULB, warmGlass, CURTAINS,
  Batch, Kit, strand, MAT, catenary,
} from './arenakit.ts';
import type { Rng, BK, Ctx } from './arenakit.ts';
import { makeTerrain } from './terrain.ts';
import { buildStructures } from './buildings.ts';
import type { HouseInfo } from './buildings.ts';
import { buildProp } from './props.ts';
import { buildMountains } from './backdrop.ts';
import { setSnowCover } from './sky.ts';

export interface Arena {
  group: THREE.Group;
  sacks: [THREE.Object3D, THREE.Object3D];   // gift sack meshes (red team, green team), origin at the sack's base
  makeWall(): THREE.Object3D;                // snow wall 3 m wide (local x), 0.6 m thick (local z), 1.25 m high, origin bottom centre
  setWallDamage(o: THREE.Object3D, hp01: number): void; // 1 = fresh, 0 = about to break
  update(dt: number, t: number): void;       // ambient animation
  dispose(): void;
  /**
   * Call every frame with the local player's feet position and the camera position: whatever stands between the two
   * (walls, floors, roofs, trees) is dissolved round the player, and the roof or upper floor of the building the
   * player is in is lifted off when the camera looks down through it. Pass null to switch it off (menus, spectating).
   */
  setView(player: { x: number; y: number; z: number } | null, cam: THREE.Vector3): void;
  /** height of the drawn ground at (x, z): equals the simulation's groundAt inside the bounds */
  heightAt(x: number, z: number): number;
  /** the walk-in buildings (footprint, heights) for cameras, minimaps and debugging */
  houses: HouseInfo[];
}
export type { HouseInfo } from './buildings.ts';

export const TEAM_HEX: [number, number] = [0xc4161c, 0x1f8a4c];
export const FOG_HEX = 0x141b3a;


// ------------------------------------------------------------------------------------------------------------------
// obstacle models (all in the obstacle's local frame: x in [-hw, hw], z in [-hd, hd], y in [0, h])
// ------------------------------------------------------------------------------------------------------------------

/** pick which local face (+z, -z, +x, -x) looks most towards the arena centre; returns a yaw to turn local +z there */
function faceToCentre(o: { x: number; z: number }, yaw: number, allowSides: boolean) {
  const cands = allowSides ? [0, Math.PI, Math.PI / 2, -Math.PI / 2] : [0, Math.PI];
  let best = 0, bd = -1e9;
  const len = Math.hypot(o.x, o.z) || 1, tx = -o.x / len, tz = -o.z / len;
  for (const a of cands) { const d = Math.sin(yaw + a) * tx + Math.cos(yaw + a) * tz; if (d > bd + 1e-6) { bd = d; best = a; } }
  return best;
}

const AWNINGS = [[0xc4161c, 0xf6efe0], [0x1f7a45, 0xf6efe0], [0x2a4f9a, 0xf6efe0], [0xd08a1c, 0x7a2416]];

function stall(ctx: Ctx, K: Kit, hw: number, hd: number, h: number, style: number) {
  const R = ctx.R, w = hw * 2, d = hd * 2;
  const [aw1, aw2] = AWNINGS[style % AWNINGS.length];
  // floor and back wall of vertical planks
  K.box('std', 0, 0.06, 0, w, 0.12, d, P.woodDark);
  const np = Math.max(4, Math.round(w / 0.32));
  for (let i = 0; i < np; i++) {
    const x = -hw + (i + 0.5) * (w / np);
    K.box('std', x, (h - 0.3) / 2, -hd + 0.06, w / np - 0.015, h - 0.3, 0.1, i % 2 ? P.plank : lerpC(P.plank, P.woodDark, 0.25));
  }
  // the back, seen from the square: a fir swag with bows along the top, a painted sign, a lashed canvas tarp
  {
    const zb = -hd - 0.012, top = h - 0.36;
    const n = Math.max(10, Math.round(w / 0.11));
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = -hw + 0.08 + t * (w - 0.16), y = top - Math.sin(t * Math.PI * 2) ** 2 * 0.16 - 0.04;
      K.g('std', G.cone6, T(x, y, zb - 0.04, i * 1.7, 0.09, 0.2, 0.06, Math.PI / 2 + 0.3, (i % 2 ? 0.5 : -0.5)), i % 2 ? P.needle : P.needleTip);
    }
    for (const t of [0, 0.5, 1]) {
      const x = -hw + 0.08 + t * (w - 0.16);
      K.box('std', x - 0.06, top - 0.02, zb - 0.07, 0.12, 0.08, 0.03, 0xc4161c, 0, 0, 0.5);
      K.box('std', x + 0.06, top - 0.02, zb - 0.07, 0.12, 0.08, 0.03, 0xc4161c, 0, 0, -0.5);
      K.box('std', x, top - 0.14, zb - 0.07, 0.05, 0.2, 0.025, 0xa01218, 0, 0, 0.15);
    }
    const sw = Math.min(1.5, w * 0.5);
    K.box('std', 0, top - 0.42, zb - 0.02, sw, 0.36, 0.03, lerpC(aw1, 0x000000, 0.15));
    K.box('std', 0, top - 0.42, zb - 0.036, sw - 0.08, 0.28, 0.006, aw2);
    K.g('std', STAR, T(0, top - 0.42, zb - 0.045, 0, 0.1, 0.1, 0.08), P.gold);
    for (const sx of [-0.32, 0.32]) K.g('std', G.ico0, T(sx * sw, top - 0.42, zb - 0.045, 0, 0.05, 0.05, 0.02), P.gold);
    // tarp over one side of the lower back, tied with rope
    const tx = (style % 2 ? 1 : -1) * hw * 0.45, tw = w * 0.42;
    K.box('std', tx, 0.62, zb - 0.015, tw, 1.0, 0.02, [0x56624a, 0x6a5a44, 0x4a5a66][style % 3], 0, 0.02, 0.015);
    K.box('std', tx, 1.08, zb - 0.03, tw + 0.04, 0.06, 0.03, lerpC([0x56624a, 0x6a5a44, 0x4a5a66][style % 3], 0x000000, 0.3));
    for (const s of [-1, 1]) K.box('std', tx + s * (tw / 2 - 0.08), 0.62, zb - 0.03, 0.025, 1.04, 0.02, 0xb89a68);
    K.rbox('snow', tx, 1.13, zb - 0.02, tw, 0.04, 0.05, 0.018, P.snow);
  }
  // side panels (lower) and corner posts
  for (const s of [-1, 1]) {
    K.box('std', s * (hw - 0.045), 0.55, 0, 0.09, 1.1, d - 0.1, P.wood);
    K.box('std', s * (hw - 0.045), 1.1 + (h - 1.45) / 2, -0.12, 0.07, h - 1.45, d - 0.34, lerpC(P.plank, P.woodDark, 0.2));
    K.box('std', s * (hw - 0.06), (h - 0.3) / 2, hd - 0.06, 0.12, h - 0.3, 0.12, P.woodDark);
    K.box('std', s * (hw - 0.06), (h - 0.3) / 2, -hd + 0.06, 0.12, h - 0.3, 0.12, P.woodDark);
  }
  // counter: painted front with a contrasting band, a wooden top
  K.box('std', 0, 0.52, hd - 0.07, w - 0.02, 1.04, 0.12, lerpC(aw1, 0x000000, 0.25));
  K.box('std', 0, 0.82, hd - 0.005, w - 0.1, 0.1, 0.02, aw2);
  K.box('std', 0, 0.3, hd - 0.005, w - 0.1, 0.06, 0.02, P.gold);
  K.box('std', 0, 1.07, hd - 0.27, w + 0.02, 0.06, 0.56, P.woodLight);
  // shelf on the back wall with jars, and a warm glow behind (the stall is lit inside)
  K.box('glow', 0, 1.55, -hd + 0.12, w - 0.4, 0.75, 0.01, hdr(0.5, 0.28, 0.1));
  K.box('std', 0, 1.3, -hd + 0.25, w - 0.25, 0.05, 0.28, P.woodLight);
  for (let x = -hw + 0.35; x < hw - 0.3; x += R.range(0.22, 0.34)) {
    const jh = R.range(0.12, 0.24), c = R.pick([0xc23a2a, 0xe0a030, 0x6a9a4a, 0xf0e0c0, 0x8a4a2a]);
    K.cyl('std', G.cyl8, x, 1.33, -hd + 0.25, 1.33 + jh, R.range(0.05, 0.08), c);
  }
  // goods on the counter
  for (let x = -hw + 0.3; x < hw - 0.25; x += R.range(0.25, 0.4)) {
    const z = hd - 0.27 + R.range(-0.12, 0.1), k = R.int(0, 3);
    if (k === 0) { const s = R.range(0.14, 0.24); K.box('std', x, 1.1 + s / 2, z, s, s, s, R.pick([0xc4161c, 0x1f7a45, 0x2a5aa8, 0xe0b040, 0xf3e6c8]), R.range(-0.5, 0.5)); K.box('gloss', x, 1.1 + s / 2, z, s + 0.01, s + 0.01, 0.04, P.gold, 0); }
    else if (k === 1) K.ball('gloss', G.ico1, x, 1.18, z, R.range(0.07, 0.1), R.pick([0xd42a2a, 0xe8b830, 0x3a7ad4, 0xd0d8e0]));
    else if (k === 2) K.cyl('std', G.cyl12, x, 1.1, z, 1.14, R.range(0.1, 0.14), 0x9a5a2a);
    else { K.cyl('std', G.cyl8, x, 1.1, z, 1.3, 0.035, 0xf3e6c8); K.ball('glow', G.oct, x, 1.34, z, 0.025, hdr(1.6, 0.9, 0.3), 0.3); }
  }
  // striped awning sloping down to the front, a scalloped valance, snow on top
  const drop = 0.42, a = Math.atan2(drop, d), sl = Math.hypot(d, drop) + 0.06, ns = 8;
  for (let i = 0; i < ns; i++) {
    const x = -hw - 0.04 + (i + 0.5) * ((w + 0.08) / ns), c = i % 2 ? aw2 : aw1;
    K.box('std', x, h - drop / 2 - 0.02, 0.0, (w + 0.08) / ns + 0.002, 0.05, sl, c, 0, a);
    K.g('std', G.halfDisc, T(x, h - drop - 0.04, hd + 0.02, 0, (w + 0.08) / ns / 2, (w + 0.08) / ns / 2 * 0.8, 0.03), c);
  }
  K.rbox('snow', 0, h - drop / 2 + 0.07, -0.03, w + 0.02, 0.14, sl - 0.1, 0.06, P.snow, 0, a);
  // a little gold star on the ridge and string lights along the front
  K.g('glow', STAR, T(0, h + 0.17, -hd + 0.15, 0, 0.16), hdr(1.6, 1.15, 0.35));
  strand(ctx, K.pt(-hw, h - drop - 0.06, hd + 0.03), K.pt(hw, h - drop - 0.06, hd + 0.03), 0.08, 0.24, BULBS, 0.035, 0.6);
  const lp = K.pt(0, h - 0.75, 0.1);
  K.ball('glow', G.ico1, 0, h - 0.75, 0.1, 0.09, hdr(1.5, 0.95, 0.4));
  ctx.halos.push({ p: lp, size: 1.1, c: hdr(1.0, 0.6, 0.25) });
  ctx.pools.push([lp.x, lp.z, 2.6, 0.55]);
}

interface HouseOpts {
  storeys: number; facade: number; trim: number; roof: number; door: number; shutter: number;
  lit: number; detail: number; lights: boolean; style: 'plain' | 'timber' | 'log'; roofH?: number; step?: boolean; shop?: boolean; ov?: number;
  faces?: 'all' | 'noback' | 'front';
}

function windowAt(ctx: Ctx, F: Kit, ww: number, wh: number, lit: boolean, o: HouseOpts, glass: THREE.Color) {
  // the frame: a flat plate on phones (it is only ever seen from 10 m and more)
  if (ctx.mobile && o.detail <= 1) F.quad('std', 0, 0, 0.04, ww + 0.14, wh + 0.14, o.trim);
  else F.box('std', 0, 0, 0.025, ww + 0.14, wh + 0.14, 0.07, o.trim);
  if (lit) F.quad('glow', 0, 0, 0.062, ww, wh, glass);
  else F.quad('std', 0, 0, 0.062, ww, wh, 0x1a2234);
  if (o.detail >= 1) {
    if (lit) {
      const cc = CURTAINS[Math.floor(Math.abs(glass.g * 977)) % CURTAINS.length];
      for (const s of [-1, 1]) F.quad('std', s * ww * 0.39, -wh * 0.04, 0.066, ww * 0.22, wh * 0.92, cc);
      F.quad('std', 0, wh * 0.42, 0.067, ww, wh * 0.16, cc);
    }
    F.quad('std', 0, 0, 0.07, 0.045, wh, 0x2a1d14);
    F.quad('std', 0, wh * 0.12, 0.071, ww, 0.045, 0x2a1d14);
  }
  // on phones the far rows keep the frame and the glass only, the near row drops the trim under the snowy sill
  if (o.detail < 0) return;
  if (o.detail >= 2 || !ctx.mobile) F.box('std', 0, -wh / 2 - 0.08, 0.07, ww + 0.3, 0.07, 0.17, o.trim);
  F.box('snow', 0, -wh / 2 - 0.02, 0.08, ww + 0.24, 0.06, 0.15, P.snow);
  if (o.detail >= 2) for (const s of [-1, 1]) F.box('std', s * (ww / 2 + 0.07 + ww * 0.24), 0, 0.04, ww * 0.46, wh + 0.12, 0.04, o.shutter);
  else if (o.detail >= 1 && ctx.mobile) for (const s of [-1, 1]) F.quad('std', s * (ww / 2 + 0.07 + ww * 0.24), 0, 0.045, ww * 0.46, wh + 0.12, o.shutter);
}

/** a house in its local frame: footprint w x d centred, walls to H, front face at +z, ridge along x */
function house(ctx: Ctx, K: Kit, w: number, d: number, H: number, o: HouseOpts) {
  const R = ctx.R, sh = H / o.storeys;
  K.box('std', 0, H / 2, 0, w, H, d, o.facade);
  K.box('std', 0, 0.17, 0, w + 0.06, 0.34, d + 0.06, P.stoneDark);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) K.box('std', sx * (w / 2 - 0.06), H / 2, sz * (d / 2 - 0.06), 0.16, H, 0.16, o.trim);
  for (let s = 1; s < o.storeys; s++) K.box('std', 0, s * sh, 0, w + 0.05, 0.1, d + 0.05, o.trim);
  if (o.style === 'log') for (let y = 0.45; y < H - 0.1; y += 0.3) K.box('std', 0, y, 0, w + 0.03, 0.035, d + 0.03, lerpC(o.facade, 0x000000, 0.45));
  if (o.style === 'timber' && o.storeys > 1) {
    const dark = 0x3a2618;
    for (const sz of o.faces === 'front' ? [1] : [-1, 1]) for (let s = 1; s < o.storeys; s++) {
      const n = Math.max(2, Math.round(w / 1.3));
      for (let i = 0; i <= n; i++) K.box('std', -w / 2 + (i * w) / n, s * sh + sh / 2, sz * (d / 2 + 0.012), 0.1, sh, 0.03, dark);
      K.box('std', 0, (s + 1) * sh - 0.06, sz * (d / 2 + 0.012), w, 0.08, 0.03, dark);
    }
  }
  // windows on all four faces (front ground floor keeps room for the door)
  const winH = Math.min(1.1, sh * 0.44), winW = winH * 0.74;
  const faces = [{ nx: 0, nz: 1, len: w, off: d / 2, front: true }, { nx: 0, nz: -1, len: w, off: d / 2, front: false }, { nx: 1, nz: 0, len: d, off: w / 2, front: false }, { nx: -1, nz: 0, len: d, off: w / 2, front: false }];
  const doorU = o.shop ? w * 0.3 : 0;
  for (const f of faces) {
    const fm = o.faces ?? 'all';
    if ((fm === 'front' && !f.front) || (fm === 'noback' && f.nz === -1)) continue;
    const count = Math.max(1, Math.floor((f.len - 0.6) / 1.45));
    const ry = Math.atan2(f.nx, f.nz);
    for (let s = 0; s < o.storeys; s++) {
      if (f.front && s === 0 && o.shop) {
        // shop front: a wide glowing window under a striped awning
        const F = K.sub(T(f.nx * f.off + f.nz * -w * 0.12, sh * 0.48, f.nz * f.off, ry));
        const sw = w * 0.5, swh = sh * 0.55;
        F.box('std', 0, 0, 0.03, sw + 0.16, swh + 0.16, 0.08, o.trim);
        F.box('glow', 0, 0, 0.07, sw, swh, 0.01, hdr(1.1, 0.7, 0.35));
        for (let i = 0; i < 4; i++) F.box('std', -sw / 2 + (i + 0.5) * (sw / 4), -swh / 2 + 0.12, 0.09, sw / 4 - 0.08, 0.16, 0.04, R.pick([0xc4161c, 0x2a6a3a, 0xe0b040]));
        const [a1, a2] = R.pick(AWNINGS);
        for (let i = 0; i < 6; i++) F.box('std', -sw / 2 - 0.1 + (i + 0.5) * ((sw + 0.2) / 6), swh / 2 + 0.25, 0.35, (sw + 0.2) / 6, 0.04, 0.75, i % 2 ? a2 : a1, 0, 0.45);
        continue;
      }
      for (let k = 0; k < count; k++) {
        const u = (k - (count - 1) / 2) * (f.len / count);
        if (f.front && s === 0 && Math.abs(u - doorU) < 0.85) continue;
        const tx = f.nz, tz = -f.nx;
        const F = K.sub(T(f.nx * f.off + tx * u, s * sh + sh * 0.55, f.nz * f.off + tz * u, ry));
        windowAt(ctx, F, winW, winH, R.chance(o.lit), o, warmGlass(R));
      }
    }
  }
  // the door with a wreath and a little lamp
  {
    const F = K.sub(T(doorU, 0, d / 2, 0));
    const dh = Math.min(1.75, sh - 0.22);
    F.box('std', 0, dh / 2 + 0.02, 0.02, 1.08, dh + 0.12, 0.06, o.trim);
    F.box('std', 0, dh / 2, 0.05, 0.86, dh, 0.05, o.door);
    F.ball('gloss', G.ico0, 0.3, dh * 0.5, 0.09, 0.035, P.gold);
    if (o.detail >= 1) {
      F.g('std', torus(0.17, 0.055, 5, 14), T(0, dh * 0.72, 0.1), P.needle);
      F.box('std', 0, dh * 0.72 - 0.17, 0.15, 0.1, 0.07, 0.03, 0xc4161c);
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; F.ball('std', G.ico0, Math.cos(a) * 0.17, dh * 0.72 + Math.sin(a) * 0.17, 0.15, 0.025, 0xd42020); }
    }
    if (sh > 2.1) { F.ball('glow', G.ico1, 0, dh + 0.3, 0.16, 0.08, hdr(1.5, 0.95, 0.45)); ctx.halos.push({ p: F.pt(0, dh + 0.3, 0.2), size: 0.9, c: hdr(1, 0.6, 0.25) }); }
    if (o.step) F.box('std', 0, 0.08, 0.28, 1.3, 0.16, 0.5, P.stone);
  }
  // gable roof: two slabs, snow on both, a ridge roll, gable ends, icicles, string lights
  const rh = o.roofH ?? d * 0.45, ov = o.ov ?? 0.3, a = Math.atan2(rh, d / 2), slope = Math.hypot(d / 2, rh) + ov, th = 0.14;
  for (const side of [1, -1]) {
    const dir = new THREE.Vector3(0, -Math.sin(a), side * Math.cos(a)), nrm = new THREE.Vector3(0, Math.cos(a), side * Math.sin(a));
    const c = new THREE.Vector3(0, H + rh, 0).addScaledVector(dir, slope / 2).addScaledVector(nrm, th / 2);
    K.box('std', c.x, c.y, c.z, w + ov * 2, th, slope, o.roof, 0, side * a);
    const sc = c.clone().addScaledVector(nrm, th / 2 + 0.07);
    if (ctx.mobile) K.box('snow', sc.x, sc.y, sc.z, w + ov * 2 - 0.04, 0.17, slope - 0.02, P.snow, 0, side * a);
    else K.rbox('snow', sc.x, sc.y, sc.z, w + ov * 2 - 0.04, 0.17, slope - 0.02, 0.08, P.snow, 0, side * a);
    const e = new THREE.Vector3(0, H + rh, 0).addScaledVector(dir, slope).addScaledVector(nrm, th + 0.05);
    K.g('snow', G.cyl8, T(e.x, e.y, e.z, 0, 0.1, w + ov * 2 - 0.02, 0.1, 0, Math.PI / 2), P.snow);
    if (side === 1 && o.detail >= 1) {
      // icicles along the front eave
      if (!ctx.mobile || o.detail >= 2) for (let x = -w / 2 - ov + 0.12; x < w / 2 + ov - 0.1; x += 0.2) {
        if (!R.chance(0.7)) continue;
        const L = R.range(0.08, 0.32);
        K.g('gloss', G.cone6, T(x, e.y - 0.1 - L / 2, e.z - 0.04, 0, 0.03, L, 0.03, Math.PI), P.icicle);
      }
      if (o.lights) strand(ctx, K.pt(-w / 2 - ov + 0.1, e.y - 0.14, e.z), K.pt(w / 2 + ov - 0.1, e.y - 0.14, e.z), 0.22, 0.32, R.chance(0.5) ? BULBS : null, 0.045);
    }
  }
  K.g('snow', G.cyl8, T(0, H + rh + th + 0.02, 0, 0, 0.13, w + ov * 2, 0.13, 0, Math.PI / 2), P.snow);
  K.g('std', PRISM, T(0, H, 0, 0, w, rh, d), o.facade);
  if (o.detail >= (ctx.mobile ? 2 : 1)) for (const sx of [-1, 1]) {
    // round attic window on each gable
    K.g('std', G.cyl12, T(sx * (w / 2 + 0.03), H + rh * 0.38, 0, 0, Math.min(0.3, rh * 0.22), 0.06, Math.min(0.3, rh * 0.22), 0, Math.PI / 2), o.trim);
    K.g(R.chance(o.lit) ? 'glow' : 'std', G.cyl12, T(sx * (w / 2 + 0.05), H + rh * 0.38, 0, 0, Math.min(0.22, rh * 0.16), 0.04, Math.min(0.22, rh * 0.16), 0, Math.PI / 2), R.chance(o.lit) ? warmGlass(R) : col(0x1a2234));
  }
  // chimney
  {
    const cx = (R.chance(0.5) ? 1 : -1) * w * 0.28, cz = -d * 0.18, cy0 = H + rh * 0.3, cy1 = H + rh + 0.55;
    K.box('std', cx, (cy0 + cy1) / 2, cz, 0.5, cy1 - cy0, 0.5, P.brick);
    K.box('std', cx, cy1 + 0.04, cz, 0.6, 0.08, 0.6, P.stoneDark);
    if (ctx.mobile) K.box('snow', cx, cy1 + 0.12, cz, 0.58, 0.12, 0.58, P.snow);
    else K.rbox('snow', cx, cy1 + 0.12, cz, 0.58, 0.12, 0.58, 0.05, P.snow);
  }
  // snow drifted against the walls
  if (o.detail >= (ctx.mobile ? 2 : 1)) for (const sz of [-1, 1]) K.rbox('snow', 0, 0.06, sz * (d / 2 + 0.04), w + 0.1, 0.2, 0.16, 0.07, P.snowBlue);
}

function crate(ctx: Ctx, K: Kit, hw: number, hd: number, h: number, gift: boolean, cap = true) {
  const R = ctx.R, w = hw * 2, d = hd * 2;
  if (gift) {
    const c = R.pick([0xc4161c, 0x1f7a45, 0x2a5aa8, 0xd9a42a, 0x7a3a8a]);
    const rib = c === 0xd9a42a ? 0xc4161c : R.pick([P.gold, 0xf3efe6]);
    K.rbox('std', 0, h / 2, 0, w, h, d, 0.05, c);
    K.box('gloss', 0, h / 2, 0, w + 0.012, h + 0.012, Math.min(0.16, d * 0.18), rib);
    K.box('gloss', 0, h / 2, 0, Math.min(0.16, w * 0.18), h + 0.012, d + 0.012, rib);
    for (const s of [-1, 1]) K.g('gloss', torus(0.13, 0.04, 6, 14), T(s * 0.11, h + 0.07, 0, 0, 1, 1, 0.6, 0, s * 0.5), rib);
    K.rbox('snow', w * 0.12, h + 0.01, -d * 0.1, w * 0.6, 0.06, d * 0.6, 0.03, P.snow);
    return;
  }
  K.box('std', 0, h / 2, 0, w - 0.04, h - 0.04, d - 0.04, P.plank);
  // planks
  for (let y = h / 4; y < h - 0.05; y += h / 4) K.box('std', 0, y, 0, w - 0.02, 0.02, d - 0.02, P.woodDark);
  // edge frame
  const t = 0.1, dk = P.woodDark;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) K.box('std', sx * (hw - t / 2), h / 2, sz * (hd - t / 2), t, h, t, dk);
  for (const sy of [t / 2, h - t / 2]) for (const s of [-1, 1]) {
    K.box('std', 0, sy, s * (hd - t / 2), w, t, t, dk);
    K.box('std', s * (hw - t / 2), sy, 0, t, t, d, dk);
  }
  // diagonal braces on the two long faces
  const diagX = Math.atan2(h - t * 2, w - t * 2);
  for (const s of [-1, 1]) K.box('std', 0, h / 2, s * (hd - 0.01), Math.hypot(w - t * 2, h - t * 2), 0.09, 0.04, lerpC(P.woodDark, P.plank, 0.4), 0, 0, s * diagX);
  if (cap) K.rbox('snow', 0, h + 0.03, 0, w - 0.02, 0.1, d - 0.02, 0.045, P.snow);
}

/** snow bricks laid along local x (length len, thickness th, height H); returns brick boxes in the local frame */
function brickLayout(len: number, th: number, H: number, R: Rng) {
  const rows = Math.max(2, Math.round(H / 0.32)), rh = H / rows, bl0 = 0.62;
  const out: { x: number; y: number; z: number; w: number; h: number; d: number; ry: number; rz: number; r: number }[] = [];
  for (let r = 0; r < rows; r++) {
    const off = r % 2 ? bl0 / 2 : 0;
    const edges = [-len / 2];
    for (let x = -len / 2 + bl0 - off; x < len / 2 - 0.2; x += bl0) edges.push(x);
    edges.push(len / 2);
    for (let i = 0; i < edges.length - 1; i++) {
      const x0 = edges[i], x1 = edges[i + 1], top = r === rows - 1;
      out.push({ x: (x0 + x1) / 2 + R.range(-0.01, 0.01), y: r * rh + rh / 2, z: R.range(-0.015, 0.015), w: x1 - x0 - 0.02, h: rh - 0.018 + (top ? R.range(0, 0.04) : 0), d: th - R.range(0, 0.04), ry: R.range(-0.04, 0.04), rz: R.range(-0.025, 0.025), r: R.next() });
    }
  }
  return out;
}

function snowWallInto(K: Kit, len: number, th: number, H: number, R: Rng) {
  K.box('snow', 0, (H - 0.06) / 2, 0, len - 0.1, H - 0.06, th - 0.16, P.snowShade);
  for (const b of brickLayout(len, th, H, R)) K.rbox('snow', b.x, b.y, b.z, b.w, b.h, b.d, 0.085, lerpC(P.snow, P.snowBlue, b.r * 0.5), b.ry, 0, b.rz);
}

function lampPost(ctx: Ctx, K: Kit, h: number, prio: number, garland: boolean) {
  const iron = P.iron;
  K.cyl('std', G.cyl8, 0, 0, 0, 0.36, 0.17, iron);
  K.cyl('std', G.cyl8, 0, 0.36, 0, 0.44, 0.12, iron);
  K.cyl('std', G.cyl8, 0, 0.44, 0, h - 0.48, 0.055, iron);
  K.cyl('gloss', G.cyl8, 0, 1.05, 0, 1.13, 0.08, P.gold);
  K.cyl('std', G.cyl8, 0, h - 0.5, 0, h - 0.44, 0.15, iron);
  K.cyl('glow', G.cyl6, 0, h - 0.44, 0, h - 0.12, 0.12, hdr(1.6, 1.05, 0.5));
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + Math.PI / 6; K.box('std', Math.cos(a) * 0.125, h - 0.28, Math.sin(a) * 0.125, 0.025, 0.34, 0.025, iron, -a); }
  K.g('std', G.cone6, T(0, h - 0.05, 0, 0, 0.19, 0.16, 0.19), iron);
  K.g('snow', G.cone6, T(0, h - 0.01, 0, 0, 0.17, 0.12, 0.17), P.snow);
  K.ball('gloss', G.ico0, 0, h + 0.07, 0, 0.035, P.gold);
  if (garland) {
    const ng = ctx.mobile ? 5 : 16;
    for (let i = 0; i < ng; i++) { const t = i / (ng - 1), a = t * Math.PI * 5, y = 0.55 + t * (h - 1.2); K.ball('std', G.ico0, Math.cos(a) * 0.08, y, Math.sin(a) * 0.08, 0.07, i % 2 ? P.needle : P.needleTip); if (i % 3 === 0) K.ball('glow', G.oct, Math.cos(a) * 0.13, y, Math.sin(a) * 0.13, 0.025, BULBS[i % BULBS.length], 0.6); }
    for (const s of [-1, 1]) K.g('std', torus(0.06, 0.025, 5, 10), T(s * 0.06, h - 0.62, 0.07, 0, 1, 1, 0.5, 0, s * 0.4), 0xc4161c);
    for (const s of [-1, 1]) K.box('std', s * 0.04, h - 0.75, 0.08, 0.035, 0.16, 0.01, 0xc4161c, 0, 0, s * 0.3);
  }
  const p = K.pt(0, h - 0.28, 0);
  ctx.halos.push({ p, size: 1.5, c: hdr(1.0, 0.62, 0.28) });
  ctx.pools.push([p.x, p.z, 3.4, 0.9]);
  ctx.lampLights.push({ p, prio, color: 0xffb468, intensity: 9, dist: 11 });
}

function treeProfile() {
  const tiers: { yb: number; H: number; R: number }[] = [];
  for (let i = 0; i < 7; i++) tiers.push({ yb: 0.72 + i * 1.0, H: 1.9 - i * 0.08, R: 1.92 - i * 0.235 });
  const r = (y: number) => { let m = 0; for (const t of tiers) if (y >= t.yb - 0.1 && y <= t.yb + t.H) m = Math.max(m, t.R * (1 - (y - t.yb) / t.H)); return m; };
  return { tiers, r, top: tiers[6].yb + tiers[6].H };
}

/** a drooping, scalloped foliage tier: cone of radius Rr and height Hh with its base at y = 0 */
function tierGeo(Rr: number, Hh: number, segs: number, seed: number, snowAmt: number, dark: number, tip: number) {
  const g = new THREE.ConeGeometry(Rr, Hh, segs, 3);
  g.translate(0, Hh / 2, 0);
  const pos = g.attributes.position as THREE.BufferAttribute, n = pos.count;
  const cols = new Float32Array(n * 3), cD = col(dark), cT = col(tip), cS = col(P.snow);
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), rr = Math.hypot(x, z), ang = Math.atan2(z, x);
    let ny = y;
    if (y < 0.001) {
      if (rr < 1e-4) ny = Hh * 0.3; // concave underside
      else { ny = -0.16 * Rr * (0.5 + 0.5 * Math.cos(ang * Math.round(segs / 2))) - 0.05 * Rr; }
    }
    const jit = 1 + (vnoise3(Math.cos(ang) * 3 + seed, y * 2, Math.sin(ang) * 3) - 0.5) * 0.18;
    pos.setXYZ(i, x * jit, ny, z * jit);
    const f = rr / Rr, sn = vnoise3(x * 2.2 + seed, y * 2.2, z * 2.2);
    const c = cD.clone().lerp(cT, Math.min(1, f * 0.9 + sn * 0.3));
    if (y > 0.001 && sn > 1 - snowAmt) c.lerp(cS, Math.min(1, (sn - (1 - snowAmt)) * 4));
    cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  g.deleteAttribute('uv'); g.deleteAttribute('normal');
  return smooth(g);
}

function bigTree(ctx: Ctx, K: Kit) {
  const R = ctx.R, pr = treeProfile();
  // planter: wooden barrel ring with a gold band, snow on the rim
  K.cyl('std', G.cyl20, 0, 0, 0, 0.55, 1.72, P.woodDark);
  for (let i = 0; i < 28; i++) { const a = (i / 28) * Math.PI * 2; K.box('std', Math.cos(a) * 1.69, 0.28, Math.sin(a) * 1.69, 0.08, 0.52, 0.34, i % 2 ? P.wood : P.plank, -a); }
  K.cyl('gloss', G.cyl20, 0, 0.36, 0, 0.42, 1.76, P.gold);
  K.g('snow', torus(1.6, 0.14, 5, 36), T(0, 0.58, 0, 0, 1, 1, 1, Math.PI / 2), P.snow);
  K.cyl('snow', G.cyl20, 0, 0.5, 0, 0.62, 1.55, P.snowBlue);
  K.cyl('std', G.cyl8, 0, 0.5, 0, 1.2, 0.3, 0x3a2a1e);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.3, s = R.range(0.22, 0.32);
    K.box('std', Math.cos(a) * 1.35, 0.62 + s / 2, Math.sin(a) * 1.35, s, s, s, R.pick([0xc4161c, 0x1f7a45, 0x2a5aa8, 0xd9a42a]), a);
    K.box('gloss', Math.cos(a) * 1.35, 0.62 + s / 2, Math.sin(a) * 1.35, s + 0.01, s + 0.01, 0.05, P.gold, a);
  }
  // layered foliage
  pr.tiers.forEach((t, i) => K.g('std', tierGeo(t.R, t.H, (ctx.mobile ? 20 : 30) - i * 2, i * 7.1, 0.38, P.needleDark, P.needleTip), T(0, t.yb, 0, i * 0.7), 0xffffff));
  // gold tinsel garland spiralling up
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 240; i++) { const t = i / 240, y = 1.0 + t * (pr.top - 1.6), a = t * Math.PI * 2 * 4.5; const rr = pr.r(y) * 0.92 + 0.06; pts.push(new THREE.Vector3(Math.cos(a) * rr, y, Math.sin(a) * rr)); }
  K.g('gloss', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), ctx.mobile ? 220 : 360, 0.045, ctx.mobile ? 4 : 5, false), new THREE.Matrix4(), P.gold);
  // baubles near the tier edges
  const BAUB = [0xd42020, 0xe8b830, 0xd8dee8, 0x2a62d0, 0xb02a8a, 0xd42020, 0xe8b830];
  const nb = ctx.mobile ? 46 : 80;
  for (let i = 0; i < nb; i++) {
    const t = pr.tiers[Math.min(6, Math.floor(Math.pow(R.next(), 1.3) * 7))];
    const y = t.yb + R.range(0.05, 0.55) * t.H * 0.6, a = R.range(0, Math.PI * 2), rr = t.R * (1 - (y - t.yb) / t.H) + 0.02;
    const s = R.range(0.09, 0.15) * (t.R / 2.15 * 0.5 + 0.5);
    K.ball('gloss', ctx.mobile ? G.ico0 : G.ico1, Math.cos(a) * rr, y - s, Math.sin(a) * rr, s, BAUB[i % BAUB.length]);
  }
  // string lights: two interleaved spirals of bulbs
  for (let sp = 0; sp < 2; sp++) {
    const nl = ctx.mobile ? 90 : 130;
    for (let i = 0; i < nl; i++) {
      const t = i / nl, y = 0.9 + t * (pr.top - 1.4), a = t * Math.PI * 2 * 6 + sp * Math.PI;
      const rr = pr.r(y) * 0.95 + 0.05;
      K.ball('glow', G.oct, Math.cos(a) * rr, y - 0.05, Math.sin(a) * rr, 0.055, sp ? WARM_BULB : BULBS[i % BULBS.length], 0.7);
    }
  }
  // the star
  const sy = pr.top + 0.42;
  K.g('glow', STAR, T(0, sy, 0, 0, 0.5), hdr(2.0, 1.5, 0.45));
  K.g('glow', STAR, T(0, sy, 0, Math.PI / 2, 0.5), hdr(2.0, 1.5, 0.45));
  ctx.halos.push({ p: K.pt(0, sy, 0), size: 6.0, c: hdr(1.2, 0.9, 0.35) });
  ctx.halos.push({ p: K.pt(0, 4, 0), size: 14, c: hdr(0.25, 0.16, 0.06) });
  ctx.pools.push([K.pt(0, 0, 0).x, K.pt(0, 0, 0).z, 6.5, 0.6]);
  ctx.lampLights.push({ p: K.pt(0, 4.2, 0), prio: 100, color: 0xffc078, intensity: 40, dist: 22 });
}

const pineTiers = new Map<string, THREE.BufferGeometry>();
/** a low half sphere (radius 1, flat side down at y 0): a snow cap that reads round with few triangles */
const DOME = new THREE.SphereGeometry(1, 8, 3, 0, Math.PI * 2, 0, Math.PI / 2);
function pine(ctx: Ctx, K: Kit, h: number, rad: number, segs: number, seed: number, low = 0.16, taper = 0.62) {
  K.cyl('std', G.cyl6, 0, 0, 0, h * 0.25, rad * 0.14, 0x3a2a1e);
  const n = h > 3.5 ? 4 : 3;
  for (let i = 0; i < n; i++) {
    const t = i / n, R0 = rad * (1 - t * taper), Hh = h * 0.42 * (1 - t * 0.25), yb = h * low + t * h * (0.82 - low);
    const v = Math.abs(Math.floor(seed * 7 + i * 3)) % 6, key = segs + '|' + v;
    let g = pineTiers.get(key);
    if (!g) { g = tierGeo(1, 1, segs, v * 5.3, 0.52, P.needleDark, P.needleTip); pineTiers.set(key, g); }
    K.g('std', g, T(0, yb, 0, seed + i, R0, Hh, R0), 0xffffff);
  }
}

function boulder(K: Kit, hw: number, hd: number, h: number, seed: number) {
  const g = new THREE.BoxGeometry(1, 1, 1, 4, 3, 4);
  const pos = g.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3();
  const half = new THREE.Vector3(hw * 1.04, h / 2 + 0.06, hd * 1.04), rr = Math.min(hw, hd, h / 2) * 0.55;
  const inner = half.clone().subScalar(rr);
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).multiply(half).multiplyScalar(2);
    const c = new THREE.Vector3(THREE.MathUtils.clamp(v.x, -inner.x, inner.x), THREE.MathUtils.clamp(v.y, -inner.y, inner.y), THREE.MathUtils.clamp(v.z, -inner.z, inner.z));
    const dv = v.clone().sub(c); if (dv.lengthSq() > 1e-9) dv.setLength(rr);
    const p = c.add(dv), nn = 1 + (vnoise3(p.x * 1.6 + seed, p.y * 1.6, p.z * 1.6) - 0.5) * 0.22;
    pos.setXYZ(i, p.x * nn, p.y * nn + h / 2 - 0.06, p.z * nn);
  }
  g.deleteAttribute('uv'); g.deleteAttribute('normal');
  const f = flat(smooth(g));
  const p2 = f.attributes.position as THREE.BufferAttribute, nrm = f.attributes.normal as THREE.BufferAttribute, cs = new Float32Array(p2.count * 3);
  const rock = col(0x5d5a66), rock2 = col(0x77737e), snow = col(P.snow), c = new THREE.Color();
  for (let i = 0; i < p2.count; i++) {
    const n = vnoise3(p2.getX(i) * 3 + seed, p2.getY(i) * 3, p2.getZ(i) * 3);
    c.copy(rock).lerp(rock2, n);
    if (nrm.getY(i) > 0.55 && p2.getY(i) > h * 0.45) c.copy(snow);
    cs[i * 3] = c.r; cs[i * 3 + 1] = c.g; cs[i * 3 + 2] = c.b;
  }
  f.setAttribute('color', new THREE.BufferAttribute(cs, 3));
  K.g('std', f, new THREE.Matrix4(), 0xffffff);
}

/**
 * rock outcrops on the flanks of the high hills. The hills are smooth in the simulation and nothing stands on them,
 * so every outcrop is a slab sunk into the slope: no vertex rises more than a hand's width above the simulated
 * ground, so feet never visibly sink into rock. Snow lies on the flatter facets.
 */
function outcrops(ctx: Ctx, avoid: (x: number, z: number, r: number) => boolean, rockAt: (x: number, z: number) => number) {
  const { map, B } = ctx, gy = ctx.ground, R = rng(4711);
  const rockA = col(0x4a4955), rockB = col(0x7d7a86), snow = col(P.snow), c = new THREE.Color();
  const placed: number[][] = [];
  for (const h of map.hills) {
    if (h.h < 1.4) continue;
    const cy = Math.cos(h.yaw ?? 0), sy = Math.sin(h.yaw ?? 0);
    const big = h.h >= 3, want = Math.round((h.rx * h.rz) / (big ? 3 : 5)), f = h.flat ?? 0;
    for (let tries = 0, n = 0; tries < want * 20 && n < want; tries++) {
      const a = R.range(0, Math.PI * 2), d = R.range(f + 0.12, 0.9), lx = Math.cos(a) * d * h.rx, lz = Math.sin(a) * d * h.rz;
      const x = h.x + lx * cy + lz * sy, z = h.z - lx * sy + lz * cy;
      // only where the ground shows bare rock
      if (rockAt(x, z) < (big ? 0.42 : 0.55)) continue;
      const L = R.range(0.8, 1.7) * (big ? 1.45 : 1), W = R.range(0.7, 1.2) * (big ? 1.2 : 1);
      if (Math.abs(Math.abs(x) - map.hx) < 1.6 + L / 2 || Math.abs(Math.abs(z) - map.hz) < 1.6 + L / 2) continue; // the boundary fence
      if (avoid(x, z, L / 2 + 0.6) || placed.some(([px, pz, pr]) => Math.hypot(px - x, pz - z) < pr + L / 2 + 0.3)) continue;
      // the slope here: the slab lies along the contour
      const e = 0.4, gx = (gy(x + e, z) - gy(x - e, z)) / (2 * e), gz = (gy(x, z + e) - gy(x, z - e)) / (2 * e);
      if (Math.hypot(gx, gz) < 0.18) continue;
      const yaw = Math.atan2(gx, gz) + Math.PI / 2;
      const geo = new THREE.IcosahedronGeometry(1, ctx.mobile ? 1 : 2);
      geo.deleteAttribute('uv'); geo.deleteAttribute('normal');
      const pos = geo.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3(), seed = R.range(0, 100);
      const M = T(x, gy(x, z) - 0.25, z, yaw, L / 2, 0.9, W / 2);
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        const k = 1 + (vnoise3(v.x * 2.1 + seed, v.y * 2.1, v.z * 2.1) - 0.5) * 0.5;
        v.multiplyScalar(k).applyMatrix4(M);
        // a bumpy cap just above the ground, never higher than lift
        const lift = 0.04 + 0.15 * vnoise3(v.x * 1.9 + seed, 0.3, v.z * 1.9);
        v.y = Math.min(v.y, gy(v.x, v.z) + lift);
        pos.setXYZ(i, v.x, v.y, v.z);
      }
      const fg = flat(smooth(geo)); geo.dispose();
      const p2 = fg.attributes.position as THREE.BufferAttribute, nrm = fg.attributes.normal as THREE.BufferAttribute, cs = new Float32Array(p2.count * 3);
      for (let i = 0; i < p2.count; i += 3) {
        const ny = nrm.getY(i), mx = (p2.getX(i) + p2.getX(i + 1) + p2.getX(i + 2)) / 3, mz = (p2.getZ(i) + p2.getZ(i + 1) + p2.getZ(i + 2)) / 3;
        const t = vnoise3(mx * 2.3 + seed, p2.getY(i) * 2.3, mz * 2.3);
        c.copy(rockA).lerp(rockB, t);
        if (ny > 0.86 && t > 0.4) c.copy(snow);
        for (let j = 0; j < 3; j++) { cs[(i + j) * 3] = c.r; cs[(i + j) * 3 + 1] = c.g; cs[(i + j) * 3 + 2] = c.b; }
      }
      fg.setAttribute('color', new THREE.BufferAttribute(cs, 3));
      B.add('std', fg, null, 0xffffff, 0, { cone: 1, mat: MAT.rock });
      fg.dispose();
      placed.push([x, z, L / 2]); n++;
    }
  }
}

/** a block of lake ice cut with a saw: pale, a little turned inside its collision box, layered, cracked, snow on top */
function iceBlock(K0: Kit, hw: number, hd: number, h: number, seed: number) {
  const R = rng(Math.abs(Math.round(seed * 97)) + 3), rot = R.range(-0.07, 0.07);
  // shrink so the turned block stays inside the box it collides as
  const c = Math.cos(Math.abs(rot)), sn = Math.sin(Math.abs(rot)), k = Math.min(hw / (hw * c + hd * sn), hd / (hd * c + hw * sn));
  const w = hw * k, d = hd * k, K = K0.sub(T(0, 0, 0, rot));
  K.rbox('gloss', 0, h / 2, 0, w * 2, h, d * 2, 0.06, lerpC(0x8fbfd6, 0xa9d2e3, R.next()), 0, 0, 0, 2);
  // saw layers: pale seams round the block
  for (let y = R.range(0.28, 0.4); y < h - 0.15; y += R.range(0.32, 0.45)) K.box('gloss', 0, y, 0, w * 2 + 0.008, 0.018, d * 2 + 0.008, 0xd4e9f2);
  // cracks on the four faces
  for (const [fx, fz, len] of [[0, 1, w], [0, -1, w], [1, 0, d], [-1, 0, d]] as const) {
    for (let i = 0; i < 2; i++) {
      const u = R.range(-len * 0.6, len * 0.6), y = R.range(h * 0.25, h * 0.75), L = R.range(0.25, 0.5) * Math.min(1, h + 0.3), a = R.range(-1.1, 1.1);
      const x = fx ? fx * (w + 0.004) : u, z = fz ? fz * (d + 0.004) : u;
      K.box('gloss', x, y, z, fx ? 0.004 : L, 0.012, fz ? 0.004 : L, 0xeaf6fb, 0, fx ? a : 0, fz ? a : 0);
    }
  }
  // snow dusting over the top, softening the edges, with a small drift on one side
  K.rbox('snow', 0, h + 0.012, 0, w * 2 + 0.02, 0.07, d * 2 + 0.02, 0.034, P.snow);
  K.rbox('snow', R.range(-w, w) * 0.3, h + 0.05, R.range(-d, d) * 0.3, w * 1.1, 0.07, d * 1.0, 0.034, P.snow, R.range(0, 3));
}

function snowman(ctx: Ctx, K: Kit, team: number | null) {
  const R = ctx.R;
  K.ball('snow', G.ico2, 0, 0.42, 0, 0.48, P.snow);
  K.ball('snow', G.ico2, 0, 1.05, 0, 0.34, P.snow);
  K.ball('snow', G.ico2, 0, 1.52, 0, 0.24, P.snow);
  K.g('std', G.cone8, T(0, 1.53, 0.3, 0, 0.045, 0.22, 0.045, Math.PI / 2), 0xe07a1e);
  for (const s of [-1, 1]) K.ball('std', G.ico0, s * 0.08, 1.6, 0.21, 0.03, 0x111111);
  for (let i = 0; i < 3; i++) K.ball('std', G.ico0, 0, 0.95 + i * 0.13, 0.32 - i * 0.02, 0.035, 0x111111);
  const sc = team === null ? R.pick([0xc4161c, 0x1f7a45, 0x2a5aa8]) : TEAM_HEX[team];
  K.g('std', torus(0.22, 0.06, 6, 16), T(0, 1.3, 0, 0, 1, 1, 1, Math.PI / 2), sc);
  K.box('std', 0.12, 1.12, 0.22, 0.09, 0.3, 0.04, sc, 0, 0.2, 0.15);
  K.cyl('std', G.cyl12, 0, 1.7, 0, 1.72, 0.26, 0x18181c);
  K.cyl('std', G.cyl12, 0, 1.72, 0, 1.98, 0.17, 0x18181c);
  K.cyl('std', G.cyl12, 0, 1.73, 0, 1.79, 0.175, 0xc4161c);
  for (const s of [-1, 1]) K.box('std', s * 0.5, 1.15, 0, 0.5, 0.035, 0.035, 0x4a3020, 0, 0, s * 0.5);
}

// ------------------------------------------------------------------------------------------------------------------
// ground, decals, ice
// ------------------------------------------------------------------------------------------------------------------

const NOISE_GLSL = `
float ah(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float an(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(ah(i), ah(i + vec2(1.0, 0.0)), f.x), mix(ah(i + vec2(0.0, 1.0)), ah(i + vec2(1.0, 1.0)), f.x), f.y); }
vec2 ah2(vec2 p){ return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
// distance to the nearest voronoi edge (cracks, cobbles)
float avor(vec2 x){ vec2 n = floor(x), f = fract(x); vec2 mr; float md = 8.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = vec2(float(i), float(j)); vec2 o = ah2(n + g); vec2 r = g + o - f; float d = dot(r, r); if (d < md) { md = d; mr = r; } }
  md = 8.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = vec2(float(i), float(j)); vec2 o = ah2(n + g); vec2 r = g + o - f; if (dot(mr - r, mr - r) > 0.0001) md = min(md, dot(0.5 * (mr + r), normalize(r - mr))); }
  return md; }
`;

const NPATH = 12, NSUM = 6;
function groundMaterial(map: MapDef, pools: number[][], plaza: boolean, tree: { x: number; z: number } | null, rock: number, paths: number[][], summits: number[][]) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.93, metalness: 0 });
  const NP = 32;
  const arr = Array.from({ length: NP }, (_, i) => new THREE.Vector4(...((pools[i] ?? [1e4, 1e4, 1, 0]) as [number, number, number, number])));
  const parr = Array.from({ length: NPATH }, (_, i) => new THREE.Vector4(...((paths[i] ?? [1e4, 1e4, 1e4, 1e4]).slice(0, 4) as [number, number, number, number])));
  const pk = Array.from({ length: NPATH }, (_, i) => paths[i]?.[4] ?? 0);
  const sarr = Array.from({ length: NSUM }, (_, i) => new THREE.Vector4(...((summits[i] ?? [1e4, 1e4, 1, 0.1]) as [number, number, number, number])));
  const uniforms = {
    uPools: { value: arr }, uHalf: { value: new THREE.Vector2(map.hx, map.hz) }, uPlaza: { value: plaza ? 1 : 0 },
    uTree: { value: new THREE.Vector3(tree?.x ?? 0, tree?.z ?? 0, tree ? 1 : 0) }, uRock: { value: rock }, uPaths: { value: parr }, uPathK: { value: pk }, uSummits: { value: sarr },
  };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGW; varying vec3 vGN; attribute float aRock; varying float vRock;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvGW = (modelMatrix * vec4(transformed, 1.0)).xyz; vGN = normal; vRock = aRock;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vGW; varying vec3 vGN; varying float vRock; uniform vec4 uPools[${NP}]; uniform vec4 uPaths[${NPATH}]; uniform float uPathK[${NPATH}]; uniform vec4 uSummits[${NSUM}]; uniform vec2 uHalf; uniform float uPlaza; uniform vec3 uTree; uniform float uRock;
${NOISE_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  vec2 p = vGW.xz;
  float n1 = an(p * 0.07), n2 = an(p * 0.31 + 7.0), n3 = an(p * 1.3 + 3.0), n4 = an(p * 5.0);
  vec3 snow = vec3(0.84, 0.88, 0.96), shade = vec3(0.6, 0.68, 0.86);
  vec3 c = mix(snow, shade, smoothstep(0.35, 0.85, n2) * 0.45 + smoothstep(0.5, 0.9, n1) * 0.2);
  c *= 0.95 + 0.05 * n4;
  vec2 ap = abs(p) - uHalf;
  float inside = 1.0 - smoothstep(-0.5, 0.5, max(ap.x, ap.y));
  // trampled, packed snow where people run: inside the arena, patchy, and along the trails
  float tramp = inside * smoothstep(0.45, 0.75, an(p * 0.18 + 21.0) * 0.7 + n3 * 0.3);
  float pd = 1e3, pk = 0.0;
  for (int i = 0; i < ${NPATH}; i++) { vec4 s = uPaths[i]; vec2 pa = p - s.xy, ba = s.zw - s.xy; float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-4), 0.0, 1.0); float d = length(pa - ba * h); if (d < pd) { pd = d; pk = uPathK[i]; } }
  // the summits: a ring of snow trodden flat round the standing spot, where people turn to look and throw
  for (int i = 0; i < ${NSUM}; i++) { vec4 s = uSummits[i]; pd = min(pd, max(0.0, abs(length(p - s.xy) - s.z) - s.w)); }
  float trail = 1.0 - smoothstep(0.35, 1.15, pd + (n3 - 0.5) * 0.9);
  c = mix(c, c * vec3(0.86, 0.88, 0.94), tramp * 0.6);
  // the trails: packed, foot-trodden snow, clearly darker than the drifts either side, with a scuffed edge
  float tcore = 1.0 - smoothstep(0.25, 0.85, pd + (n3 - 0.5) * 0.7 + (n4 - 0.5) * 0.25);
  // (a much-climbed trail, the mountain's, is worn deeper: darker and a little wider)
  tcore = max(tcore, pk * (1.0 - smoothstep(0.35, 1.05, pd + (n3 - 0.5) * 0.7 + (n4 - 0.5) * 0.25)));
  c = mix(c, c * mix(vec3(0.7, 0.73, 0.83), vec3(0.5, 0.55, 0.7), pk), tcore * 0.9);
  // (snow kicked up either side of the trail: a brighter berm)
  c = mix(c, c * vec3(1.06, 1.06, 1.04) * (1.0 + 0.1 * pk), (trail - tcore) * 0.6);
  // footprints: little ovals in cells
  vec2 fc = floor(p * 2.2), ff = fract(p * 2.2) - 0.5;
  float fp = step(0.72 - trail * 0.3, ah(fc)) * (1.0 - smoothstep(0.12, 0.2, length(ff * vec2(1.0, 0.55))));
  c *= 1.0 - fp * (0.12 + 0.2 * pk * trail) * inside;
  if (uPlaza > 0.5) {
    // cobbles show through in cleared patches round the tree and along the street outside
    vec2 tp = p - uTree.xy;
    float r = length(tp);
    float ring = (smoothstep(1.7, 2.0, r) * (1.0 - smoothstep(5.8, 6.4, r))) * uTree.z;
    float street = smoothstep(0.6, 1.0, max(ap.x, ap.y)) * (1.0 - smoothstep(4.6, 5.2, max(ap.x, ap.y)));
    float clear = max(ring * smoothstep(0.42, 0.62, n3 * 0.6 + n2 * 0.4), street * smoothstep(0.5, 0.7, n3 * 0.5 + n2 * 0.5));
    vec2 cp = ring > 0.01 ? vec2(atan(tp.y, tp.x) * 6.0, r * 2.4) : p * 2.6;
    float e = avor(cp);
    vec3 stone = mix(vec3(0.33, 0.31, 0.33), vec3(0.45, 0.42, 0.42), ah(floor(cp * 1.0)));
    stone = mix(vec3(0.12, 0.12, 0.14), stone, smoothstep(0.02, 0.08, e));
    c = mix(c, stone, clear * 0.92);
    // a darker stone border ring round the plaza circle
    c = mix(c, vec3(0.25, 0.24, 0.27), (1.0 - smoothstep(0.08, 0.2, abs(r - 6.2))) * 0.85 * uTree.z);
  }
  if (vRock > 0.002) {
    // bare rock on the flanks of the high hills (the patches are baked per vertex, see terrain.ts): broken slabs with
    // dark cracks, a dusting of snow, and snow lying on the ledges
    float tone = an(p * 1.3 + vGW.y * 0.7) * 0.55 + n3 * 0.45;
    vec3 rc = mix(vec3(0.16, 0.165, 0.2), vec3(0.38, 0.38, 0.43), tone);
    // cracks: thin dark lines where two noise fields cross their middle value
    vec2 wp = p * 0.7 + vec2(an(p * 2.1), an(p * 2.1 + 9.0)) * 1.6 + vec2(vGW.y * 0.8, 0.0);
    float cr = abs(an(wp) - 0.5);
    rc *= 0.68 + 0.32 * smoothstep(0.0, 0.03, cr);
    float ledge = smoothstep(0.62, 0.8, an(vec2(vGW.y * 3.4 + n2 * 1.2, p.x * 0.31 + p.y * 0.27)));
    float dust = smoothstep(0.55, 0.85, n4 * 0.5 + an(p * 2.7) * 0.5);
    rc = mix(rc, c, max(ledge * 0.75, dust * 0.3));
    // ragged edge: the snow line bites into the rock with the fine noise
    float edge = smoothstep(0.25, 0.55, vRock + (n3 - 0.5) * 0.35 + (n4 - 0.5) * 0.15);
    c = mix(c, rc, edge * 0.95);
  }
  diffuseColor.rgb *= c;
}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{
  vec2 p = vGW.xz;
  vec3 warm = vec3(1.0, 0.55, 0.22);
  float pool = 0.0;
  for (int i = 0; i < ${NP}; i++) { vec4 L = uPools[i]; vec2 d = p - L.xy; pool += L.w * exp(-dot(d, d) / (L.z * L.z)); }
  totalEmissiveRadiance += warm * pool * 0.22 * diffuseColor.rgb;
  // glitter: tiny cells that catch the light when the view lines up
  vec2 gc = p * 11.0; vec2 gi = floor(gc); float sp = ah(gi);
  vec3 vd = normalize(cameraPosition - vGW);
  float ang = fract(sp * 7.13 + vd.x * 1.7 + vd.z * 2.3);
  float gl = step(0.94, sp) * smoothstep(0.08, 0.0, abs(ang - 0.5)) * smoothstep(0.22, 0.0, length(fract(gc) - 0.5));
  totalEmissiveRadiance += vec3(0.75, 0.85, 1.0) * gl * 0.9;
}`);
  };
  m.customProgramCacheKey = () => 'arena-ground-2';
  return m;
}

// ------------------------------------------------------------------------------------------------------------------
// per-vertex effects shared by the batched materials: the cut-away, baked interior light, surface patterns
// ------------------------------------------------------------------------------------------------------------------

export const CUT_SLOTS = 32;
interface FxUniforms { uCut: { value: Float32Array }; uCutP: { value: THREE.Vector4 } }

const FX_VERT_DECL = `attribute vec4 aFx; uniform float uCut[${CUT_SLOTS}]; varying vec4 vFx; varying vec3 vFW; varying vec3 vFN;`;
const FX_VERT = 'vFx = vec4(uCut[int(aFx.x + 0.5)], aFx.yzw); vFW = (modelMatrix * vec4(transformed, 1.0)).xyz; vFN = normalize(mat3(modelMatrix) * normal);';
const FX_FRAG_DECL = `varying vec4 vFx; varying vec3 vFW; varying vec3 vFN; uniform vec4 uCutP;
float fxIgn(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
void fxCut(){
  float hide = vFx.x;
  if (uCutP.w > 0.003 && vFx.y > 0.5) {
    vec3 v = uCutP.xyz - cameraPosition; float L = max(length(v), 0.001); vec3 d = v / L;
    vec3 rel = vFW - cameraPosition; float t = dot(rel, d);
    float perp = length(rel - d * t);
    float front = smoothstep(L - 0.3, L - 0.75, t) * step(0.0, t);
    float above = smoothstep(uCutP.y - 0.8, uCutP.y - 0.55, vFW.y);
    float rad = 0.95;
    hide = max(hide, (1.0 - smoothstep(rad * 0.6, rad, perp)) * front * above * uCutP.w);
  }
  if (hide > 0.003 && hide > fxIgn(gl_FragCoord.xy) * 0.97 + 0.02) discard;
}`;
const MAT_GLSL = `
float fh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float fn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(fh(i), fh(i + vec2(1.0, 0.0)), f.x), mix(fh(i + vec2(0.0, 1.0)), fh(i + vec2(1.0, 1.0)), f.x), f.y); }
vec3 matPattern(vec3 c){
  float id = floor(vFx.w + 0.5); if (id < 0.5) return c;
  vec3 n = normalize(vFN); vec3 w = vFW;
  float up = step(0.7, abs(n.y));
  vec2 tg = normalize(vec2(-n.z, n.x) + vec2(1e-5, 0.0));
  float u = mix(dot(w.xz, tg), w.x, up), v = mix(w.y, w.z, up);
  float k = 1.0, mean = 0.9;
  if (id < 1.5) { // upright planks
    float q = u / 0.21, f = fract(q), t = fh(vec2(floor(q), 3.0));
    k = (0.8 + 0.3 * t) * (0.5 + 0.5 * smoothstep(0.0, 0.08, f) * smoothstep(1.0, 0.92, f)) * (0.92 + 0.08 * fn(vec2(u * 30.0, v * 2.5)));
  } else if (id < 2.5) { // logs
    float q = v / 0.3, f = fract(q), t = fh(vec2(floor(q), 5.0));
    k = (0.85 + 0.22 * t) * (0.3 + 0.85 * sin(f * 3.14159)) * (0.9 + 0.1 * fn(vec2(u * 3.0, v * 40.0))); mean = 0.82;
  } else if (id < 3.5 || (id > 6.5 && id < 7.5)) { // stone blocks, bricks
    vec2 sz = id < 3.5 ? vec2(0.62, 0.32) : vec2(0.25, 0.09);
    float row = floor(v / sz.y), q = u / sz.x + 0.5 * mod(row, 2.0); vec2 f = vec2(fract(q), fract(v / sz.y));
    float t = fh(vec2(floor(q), row));
    float m = smoothstep(0.0, 0.05, f.x) * smoothstep(1.0, 0.95, f.x) * smoothstep(0.0, 0.1, f.y) * smoothstep(1.0, 0.9, f.y);
    k = (0.76 + 0.36 * t) * (0.45 + 0.55 * m) * (0.9 + 0.1 * fn(vec2(u, v) * 9.0));
  } else if (id < 4.5) { // plaster
    k = 0.86 + 0.14 * fn(vec2(u, v) * 1.3) + 0.06 * fn(vec2(u, v) * 7.0); mean = 0.96;
  } else if (id < 5.5 || (id > 10.5 && id < 11.5)) { // floor boards
    float q = v / 0.24, f = fract(q), t = fh(vec2(floor(q), 7.0)), e = fract(u / 1.9 + t * 3.0);
    k = (0.82 + 0.28 * t) * (0.55 + 0.45 * smoothstep(0.0, 0.07, f) * smoothstep(1.0, 0.93, f)) * (0.7 + 0.3 * smoothstep(0.0, 0.012, e)) * (0.93 + 0.07 * fn(vec2(u * 2.5, v * 30.0)));
  } else if (id < 6.5) { // shingles (rows down the slope)
    float sl = max(0.2, length(n.xz)), ur = dot(w.xz, normalize(vec2(-n.z, n.x) + vec2(1e-5, 0.0))), vr = w.y / sl;
    float q = vr / 0.26, row = floor(q), uu = ur / 0.34 + 0.5 * mod(row, 2.0);
    k = (0.74 + 0.4 * fh(vec2(floor(uu), row))) * (0.5 + 0.5 * smoothstep(0.0, 0.3, fract(q))) * (0.6 + 0.4 * smoothstep(0.0, 0.07, fract(uu)));
    u = ur; v = vr; mean = 0.8;
  } else if (id < 8.5) { // leaves
    k = 0.62 + 0.75 * fn(vec2(u, v) * 13.0 + w.y * 7.0) * (0.5 + 0.5 * fn(vec2(u, v) * 4.0 + 3.0)); mean = 0.85;
  } else if (id < 9.5) { // straw
    k = 0.78 + 0.34 * fn(vec2(u * 5.0, v * 70.0 + w.z * 40.0 * up)); mean = 0.95;
  } else if (id < 10.5) { // clapboard
    float q = v / 0.17, f = fract(q);
    k = (0.9 + 0.14 * fh(vec2(floor(q), 2.0))) * (0.55 + 0.45 * smoothstep(0.0, 0.22, f)) * (0.95 + 0.05 * fn(vec2(u * 3.0, v * 30.0))); mean = 0.88;
  } else if (id > 11.5) { // rock
    k = 0.7 + 0.5 * fn(vec2(u, v) * 2.3) * (0.6 + 0.4 * fn(vec2(u, v) * 9.0)); mean = 0.9;
  }
  float aa = clamp(1.0 - (fwidth(u) + fwidth(v)) * 4.0, 0.0, 1.0);
  c *= mix(mean, k, aa);
  if (id > 10.5 && id < 11.5) {
    // snowy boards: snow lies over most of the deck; where it has worn through, it is along single boards (the noise
    // runs along the board and is cut at its seams), about one board-length in seven, and the wood shows frosted grey
    float row = floor(w.z / 0.24);
    float bare = smoothstep(0.64, 0.72, fn(vec2(w.x * 0.45 + row * 3.7, row * 1.31)) * 0.8 + fn(w.xz * 2.2) * 0.2);
    c = mix(c, vec3(0.8, 0.85, 0.94), (1.0 - bare) * 0.95 * up);
    c = mix(c, vec3(0.62, 0.62, 0.66), bare * 0.5 * up);
  }
  return c;
}`;

function addFx(sh: { uniforms: Record<string, unknown>; vertexShader: string; fragmentShader: string }, U: FxUniforms, pattern: boolean, lit: number) {
  sh.uniforms.uCut = U.uCut; sh.uniforms.uCutP = U.uCutP;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + FX_VERT_DECL)
    .replace('#include <project_vertex>', '#include <project_vertex>\n' + FX_VERT);
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + FX_FRAG_DECL + (pattern ? MAT_GLSL : ''))
    .replace('void main() {', 'void main() {\nfxCut();');
  if (pattern) sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = matPattern(diffuseColor.rgb);');
  if (lit > 0) sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.64, 0.34) * vFx.z * ${lit.toFixed(3)};`);
}

/** warm light bounced from the lit plaza onto every face that looks towards the middle (cheap, no lights) */
function addBounce(sh: { vertexShader: string; fragmentShader: string }, k: number) {
  sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{ vec2 toC = -vFW.xz; float dC = max(length(toC), 0.001);
  float face = max(0.0, dot(vFN.xz, toC / dC)) + 0.25 * max(0.0, vFN.y);
  float fall = 1.0 - smoothstep(14.0, 60.0, dC);
  totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.68, 0.42) * face * fall * (1.0 - vFx.z) * ${k.toFixed(3)}; }`);
}

function stdMaterial(extra: THREE.MeshStandardMaterialParameters, key: string, bounce: number, U: FxUniforms) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0, ...extra });
  m.onBeforeCompile = (sh) => { addFx(sh, U, true, 1.0); addBounce(sh, bounce); };
  m.customProgramCacheKey = () => key;
  return m;
}

function snowMaterial(U: FxUniforms) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    addFx(sh, U, false, 0);
    addBounce(sh, 0.1);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nfloat sh3(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{ vec3 gc = vFW * 14.0; float sp = sh3(floor(gc)); vec3 vd = normalize(cameraPosition - vFW);
  float ang = fract(sp * 5.3 + vd.x * 2.1 + vd.y * 1.3 + vd.z * 1.7);
  totalEmissiveRadiance += vec3(0.8, 0.88, 1.0) * step(0.93, sp) * smoothstep(0.1, 0.0, abs(ang - 0.5)) * smoothstep(0.3, 0.0, length(fract(gc) - 0.5)) * 0.8;
  totalEmissiveRadiance += diffuseColor.rgb * vec3(0.09, 0.1, 0.14);
  diffuseColor.rgb *= 0.95 + 0.05 * sh3(floor(vFW * 3.0)); }`);
  };
  m.customProgramCacheKey = () => 'arena-snow';
  return m;
}

function glowMaterial(uTime: { value: number }, U: FxUniforms) {
  const m = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime;
    addFx(sh, U, false, 0);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aTw; uniform float uTime; varying float vTw;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTw = 1.0 - aTw.y * (0.5 + 0.5 * sin(uTime * (1.1 + fract(aTw.x * 3.71) * 2.6) + aTw.x * 5.0));');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vTw;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vTw;');
  };
  m.customProgramCacheKey = () => 'arena-glow';
  return m;
}

/** a canvas night-sky panorama used as a reflection map by glossy things (ice, baubles, ribbons) */
function makeEnvTexture(moonR = 26) {
  const W = 512, H = 256, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d')!;
  const gr = g.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, '#03050f'); gr.addColorStop(0.35, '#0c1330'); gr.addColorStop(0.49, '#2b3566'); gr.addColorStop(0.52, '#5a5f80'); gr.addColorStop(0.6, '#3a4260'); gr.addColorStop(1, '#2a3048');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  const R = rng(5);
  for (let i = 0; i < 140; i++) {
    const x = R.range(0, W), y = R.range(H * 0.44, H * 0.5), w = R.range(1, 3), h = R.range(1, 2.5);
    g.fillStyle = `rgba(255,${R.int(150, 200)},${R.int(70, 120)},${R.range(0.6, 1)})`; g.fillRect(x, y, w, h);
  }
  const mx = 0.813 * W, my = (1 - 0.638) * H;
  const mg = g.createRadialGradient(mx, my, 0, mx, my, moonR); mg.addColorStop(0, 'rgba(255,250,235,1)'); mg.addColorStop(0.15, 'rgba(230,235,255,0.9)'); mg.addColorStop(1, 'rgba(120,140,220,0)');
  g.fillStyle = mg; g.fillRect(mx - moonR - 4, my - moonR - 4, moonR * 2 + 8, moonR * 2 + 8);
  const t = new THREE.CanvasTexture(cv);
  t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function iceMaterial(env: THREE.Texture, canal = false) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.17, metalness: 0.0, envMap: env, envMapIntensity: 1.2 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aShore; varying vec3 vIW; varying float vShore;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvIW = (modelMatrix * vec4(transformed, 1.0)).xyz; vShore = aShore;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vIW; varying float vShore;
${NOISE_GLSL}
float iceFrost(vec2 q){ float n = an(q * 0.9 + 4.0) * 0.6 + an(q * 3.0) * 0.4;
#ifdef CANAL
  // the canal: a narrow rim of frost against the quay and the odd small patch, so the strip stays clearly ice
  return max(1.0 - smoothstep(0.04, 0.4, vShore + (n - 0.5) * 0.25), smoothstep(0.8, 0.92, an(q * 0.35 + 11.0) * 0.8 + n * 0.25) * 0.5);
#else
  return max(1.0 - smoothstep(0.1, 1.5, vShore + (n - 0.5) * 1.2), smoothstep(0.7, 0.85, an(q * 0.35 + 11.0) * 0.8 + n * 0.25) * 0.8);
#endif
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float iceDrift = 0.0;
{
  vec2 q = vIW.xz;
  float n = an(q * 0.22), n2 = an(q * 0.9 + 2.0);
  vec3 deep = vec3(0.1, 0.24, 0.42), light = vec3(0.42, 0.62, 0.82);
  vec3 c = mix(deep, light, 0.3 + 0.5 * n + 0.15 * n2);
  // dark clear ice where the wind has swept it bare, in a few big soft patches
  float clear = smoothstep(0.58, 0.78, an(q * 0.07 + 31.0) * 0.75 + an(q * 0.31 + 5.0) * 0.25);
  c = mix(c, vec3(0.05, 0.13, 0.27), clear * 0.7);
  // the cell cracks survive only in patches and with uneven weight: most edges fade out
  float cr = avor(q * 0.55 + vec2(n2 * 0.6));
  float keep = smoothstep(0.62, 0.88, an(q * 0.16 + 17.0)) * (0.35 + 0.65 * an(q * 1.3 + 3.0));
  float cr2 = avor(q * 1.7 + 9.0);
  c = mix(c, vec3(0.85, 0.93, 1.0), (1.0 - smoothstep(0.0, 0.02 + 0.02 * n2, cr)) * 0.6 * keep + (1.0 - smoothstep(0.0, 0.012, cr2)) * 0.18 * keep * n);
  // a few long pressure cracks across the sheet: wandering, a white core in a darker trough, widening and fading
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    float ang = 0.35 + fk * 1.15, ca = cos(ang), sa = sin(ang);
    vec2 o = vec2(-6.0 + fk * 7.0, 3.5 - fk * 4.0);
    vec2 r = q - o; float along = dot(r, vec2(ca, sa)), across = dot(r, vec2(-sa, ca));
    across += (an(vec2(along * 0.18, fk * 7.0)) - 0.5) * 3.2 + (an(vec2(along * 0.9, fk * 3.0 + 1.0)) - 0.5) * 0.5;
    float len = 9.0 + fk * 3.0, fade = 1.0 - smoothstep(len * 0.6, len, abs(along));
    float w = 0.012 + 0.03 * an(vec2(along * 0.35, fk));
    float core = 1.0 - smoothstep(w * 0.4, w, abs(across)), trough = 1.0 - smoothstep(w, w * 6.0, abs(across));
    c = mix(c, c * 0.55, trough * fade * 0.6);
    c = mix(c, vec3(0.9, 0.96, 1.0), core * fade * (0.55 + 0.4 * an(vec2(along * 0.6, 3.0 + fk))));
  }
  // wind-blown snow lying in long streaks over the ice (the wind blows along +x)
  float drift = smoothstep(0.6, 0.85, an(vec2(q.x * 0.09, q.y * 0.45) + 51.0) * 0.7 + an(q * 0.8 + 9.0) * 0.3);
#ifdef CANAL
  // (on the canal the streaks would run the whole length of the strip and turn it to snow: only faint wisps)
  drift *= 0.22;
#endif
  c = mix(c, vec3(0.8, 0.86, 0.95), drift * 0.85);
  iceDrift = drift;
  // skate scratches: long arcs
  float s1 = abs(sin(length(q - vec2(3.0, -5.0)) * 1.3 + n * 2.0));
  c += vec3(0.25) * (1.0 - smoothstep(0.0, 0.02, s1)) * step(0.45, n2);
  // trapped bubbles
  vec2 bc = floor(q * 6.0); float bb = step(0.97, ah(bc)) * (1.0 - smoothstep(0.08, 0.16, length(fract(q * 6.0) - 0.5)));
  c = mix(c, vec3(0.9, 0.96, 1.0), bb * 0.6);
  c = mix(c, vec3(0.86, 0.9, 0.97), iceFrost(q));
#ifdef CANAL
  // against the quay: a hair-line of white rime at the stone, then a band of darker ice in the kerb's shadow
  c = mix(c, c * 0.62, (1.0 - smoothstep(0.08, 0.32, vShore)) * smoothstep(0.03, 0.07, vShore) * 0.6);
  c = mix(c, vec3(0.92, 0.95, 1.0), 1.0 - smoothstep(0.015, 0.04, vShore));
#endif
  diffuseColor.rgb = c;
}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.24, 0.85, max(iceFrost(vIW.xz), iceDrift));');
    // the moon's glint on the ice stays a glint: the direct highlight and the reflected env moon are both capped
    // under the bloom threshold, or they blow out into a soft white disc at low angles
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular = min(reflectedLight.directSpecular * 0.12, vec3(0.14));\nreflectedLight.indirectSpecular = min(reflectedLight.indirectSpecular, vec3(0.32, 0.34, 0.4));');
  };
  if (canal) m.defines = { CANAL: '' };
  m.customProgramCacheKey = () => (canal ? 'arena-ice-canal' : 'arena-ice-2');
  return m;
}

/** flat ground decals with per-vertex RGBA (rings for the home zones and the snow piles) */
class Decals {
  geos: THREE.BufferGeometry[] = [];
  gy: (x: number, z: number) => number;
  constructor(gy: (x: number, z: number) => number) { this.gy = gy; }
  ring(x: number, z: number, r0: number, r1: number, cIn: THREE.Color, aIn: number, cOut: THREE.Color, aOut: number, segs = 64, a0 = 0, al = Math.PI * 2, lift = 0.03) {
    const g = new THREE.RingGeometry(Math.max(0.001, r0), r1, segs, r1 - r0 > 0.8 ? 4 : 1, a0, al);
    g.rotateX(-Math.PI / 2); g.translate(x, 0, z);
    const pos = g.attributes.position as THREE.BufferAttribute, n = pos.count, c = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const rr = Math.hypot(pos.getX(i) - x, pos.getZ(i) - z), t = r1 > r0 ? (rr - r0) / (r1 - r0) : 0;
      const cc = cIn.clone().lerp(cOut, t);
      c[i * 4] = cc.r; c[i * 4 + 1] = cc.g; c[i * 4 + 2] = cc.b; c[i * 4 + 3] = aIn + (aOut - aIn) * t;
      pos.setY(i, this.gy(pos.getX(i), pos.getZ(i)) + lift);
    }
    g.deleteAttribute('uv'); g.deleteAttribute('normal');
    g.setAttribute('color', new THREE.BufferAttribute(c, 4));
    this.geos.push(g);
  }
  dashes(x: number, z: number, r0: number, r1: number, n: number, fill: number, c: THREE.Color, a: number, rot = 0) {
    for (let i = 0; i < n; i++) this.ring(x, z, r0, r1, c, a, c, a, 4, rot + (i / n) * Math.PI * 2, (Math.PI * 2 * fill) / n);
  }
}

/** lift every vertex by the ground under it */
function conform(g: THREE.BufferGeometry, gy: (x: number, z: number) => number) {
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) pos.setY(i, pos.getY(i) + gy(pos.getX(i), pos.getZ(i)));
  g.computeVertexNormals();
  return g;
}

/** a soft snow mound (the refill piles), base at y = 0 */
function moundGeo(r: number, h: number, seed: number, lo = false) {
  const rings = lo ? 4 : 6, segs = lo ? 20 : 30, P2: number[] = [], I: number[] = [];
  P2.push(0, h, 0);
  for (let k = 1; k <= rings; k++) {
    const t = k / rings;
    for (let s = 0; s < segs; s++) {
      const a = (s / segs) * Math.PI * 2, wob = 1 + (vnoise3(Math.cos(a) * 2 + seed, Math.sin(a) * 2, t * 2) - 0.5) * 0.25;
      const rr = r * t * wob, y = h * Math.pow(Math.max(0, 1 - t * t), 1.3) + (k < rings ? (vnoise3(Math.cos(a) * 4, t * 4 + seed, Math.sin(a) * 4) - 0.5) * 0.06 : -0.02);
      P2.push(Math.cos(a) * rr, y, Math.sin(a) * rr);
    }
  }
  for (let s = 0; s < segs; s++) I.push(0, 1 + ((s + 1) % segs), 1 + s);
  for (let k = 1; k < rings; k++) for (let s = 0; s < segs; s++) {
    const a = 1 + (k - 1) * segs + s, b = 1 + (k - 1) * segs + ((s + 1) % segs), c = a + segs, d = b + segs;
    I.push(a, b, d, a, d, c);
  }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.Float32BufferAttribute(P2, 3)); out.setIndex(I); out.computeVertexNormals();
  return out;
}

/** a long lumpy snowbank from a to b (in xz), with a semi-elliptic cross-section */
function bankGeo(ax: number, az: number, bx: number, bz: number, width: number, height: number, seed: number, lean = false) {
  const len = Math.hypot(bx - ax, bz - az), n = Math.max(2, Math.ceil(len / (lean ? 1.1 : 0.6))), m = lean ? 5 : 7;
  const dx = (bx - ax) / len, dz = (bz - az) / len, px = -dz, pz = dx;
  const P2: number[] = [], I: number[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, cx = ax + (bx - ax) * t, cz = az + (bz - az) * t;
    const hh = height * (0.75 + 0.5 * vnoise3(cx * 0.35 + seed, 0, cz * 0.35)), ww = width * (0.85 + 0.3 * vnoise3(cx * 0.2, seed, cz * 0.2));
    for (let j = 0; j <= m; j++) {
      const a = (j / m) * Math.PI, s = -Math.cos(a), y = Math.sin(a) * hh;
      P2.push(cx + px * s * ww / 2, j === 0 || j === m ? -0.02 : y, cz + pz * s * ww / 2);
    }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
    const a = i * (m + 1) + j, b = a + 1, c = a + m + 1, d = c + 1;
    I.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P2, 3)); g.setIndex(I); g.computeVertexNormals();
  return g;
}

// ------------------------------------------------------------------------------------------------------------------
// flags and banners (one merged, waving mesh) and the team emblems
// ------------------------------------------------------------------------------------------------------------------

function makeFlagTexture() {
  const S = 256, cv = document.createElement('canvas'); cv.width = S * 2; cv.height = S;
  const g = cv.getContext('2d')!;
  const css = ['#c4161c', '#1f8a4c'], dark = ['#7e0d12', '#0f5530'];
  for (let t = 0; t < 2; t++) {
    const x0 = t * S;
    const gr = g.createLinearGradient(x0, 0, x0 + S, S); gr.addColorStop(0, css[t]); gr.addColorStop(1, dark[t]);
    g.fillStyle = gr; g.fillRect(x0, 0, S, S);
    // fabric weave
    g.globalAlpha = 0.06; g.fillStyle = '#000';
    for (let y = 0; y < S; y += 4) g.fillRect(x0, y, S, 2);
    g.globalAlpha = 1;
    // gold border with dots
    g.strokeStyle = '#e8c050'; g.lineWidth = 12; g.strokeRect(x0 + 14, 14, S - 28, S - 28);
    g.fillStyle = '#f6e6b0';
    for (let i = 0; i < 16; i++) { const u = 22 + (i * (S - 44)) / 15; for (const [px, py] of [[u, 30], [u, S - 30], [30, u], [S - 30, u]]) { g.beginPath(); g.arc(x0 + px, py, 2.6, 0, Math.PI * 2); g.fill(); } }
    const cx = x0 + S / 2, cy = S / 2;
    g.fillStyle = '#fbf6ec'; g.strokeStyle = '#fbf6ec'; g.lineCap = 'round';
    if (t === 0) {
      // snowflake
      g.lineWidth = 11;
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3, ex = Math.cos(a), ey = Math.sin(a);
        g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + ex * 72, cy + ey * 72); g.stroke();
        for (const [d, l] of [[34, 22], [56, 15]]) for (const s of [-1, 1]) {
          const b = a + s * 0.75; g.beginPath(); g.moveTo(cx + ex * d, cy + ey * d); g.lineTo(cx + ex * d + Math.cos(b) * l, cy + ey * d + Math.sin(b) * l); g.stroke();
        }
      }
      g.beginPath(); g.arc(cx, cy, 13, 0, Math.PI * 2); g.fill();
    } else {
      // fir tree with a star
      g.beginPath();
      for (let k = 0; k < 3; k++) { const y0 = cy - 52 + k * 34, hw = 32 + k * 16; g.moveTo(cx, y0); g.lineTo(cx + hw, y0 + 44); g.lineTo(cx - hw, y0 + 44); g.closePath(); }
      g.fill(); g.fillRect(cx - 9, cy + 58, 18, 20);
      g.fillStyle = '#f2c640'; g.beginPath();
      for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 7 : 17; const px = cx + Math.cos(a) * r, py = cy - 64 + Math.sin(a) * r; if (i) g.lineTo(px, py); else g.moveTo(px, py); }
      g.closePath(); g.fill();
    }
  }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return tex;
}

/** a cloth panel; kind 'flag' hangs from a pole at its left edge (x = 0, top at y = 0), 'banner' from its top edge */
function addCloth(ctx: Ctx, M: THREE.Matrix4, w: number, h: number, team: number, kind: 'flag' | 'banner' | 'pennant', amp: number) {
  const g = new THREE.PlaneGeometry(w, h, kind === 'pennant' ? 6 : 10, kind === 'pennant' ? 2 : 6);
  g.translate(kind === 'banner' ? 0 : w / 2, -h / 2, 0);
  const pos = g.attributes.position as THREE.BufferAttribute, uv = g.attributes.uv as THREE.BufferAttribute, n = pos.count;
  const flex = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i), y = pos.getY(i);
    if (kind === 'pennant') { const t = x / w; pos.setY(i, -h / 2 + (y + h / 2) * (1 - t)); }
    flex[i] = kind === 'banner' ? Math.pow(-y / h, 1.3) : Math.pow(x / w, 1.2);
    let u = uv.getX(i), v = uv.getY(i);
    if (kind === 'pennant') { u = 0.15 + u * 0.7; v = 0.13 + v * 0.07; }
    uv.setXY(i, team * 0.5 + u * 0.5, v);
  }
  g.applyMatrix4(M);
  const nrm = new THREE.Vector3(0, 0, 1).transformDirection(M), wave = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { wave[i * 3] = nrm.x * amp * flex[i]; wave[i * 3 + 1] = nrm.y * amp * flex[i] * 0.3; wave[i * 3 + 2] = nrm.z * amp * flex[i]; }
  g.setAttribute('aWave', new THREE.BufferAttribute(wave, 3));
  ctx.flags.push(g);
}

function flagMaterial(tex: THREE.Texture, uTime: { value: number }) {
  const m = new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.85, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.22 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aWave; uniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
float ph = dot(position.xz, vec2(1.3, 1.7)) * 1.6 + position.y * 1.1;
transformed += aWave * (sin(ph - uTime * 3.4) * 0.7 + sin(ph * 2.3 - uTime * 5.1) * 0.3);`);
  };
  m.customProgramCacheKey = () => 'arena-flag';
  return m;
}

// ------------------------------------------------------------------------------------------------------------------
// gift sacks
// ------------------------------------------------------------------------------------------------------------------

function makeSack(team: number, env: THREE.Texture, uTime: { value: number }) {
  const R = rng(77 + team * 13);
  const root = new THREE.Group(); root.name = team ? 'sack-green' : 'sack-red';
  const prof: [number, number][] = [[0.001, 0], [0.26, 0.0], [0.42, 0.06], [0.52, 0.2], [0.56, 0.38], [0.53, 0.56], [0.44, 0.7], [0.3, 0.8], [0.17, 0.87], [0.13, 0.91], [0.16, 0.95], [0.25, 1.02], [0.3, 1.08], [0.27, 1.12], [0.2, 1.1]];
  const lathe = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 36);
  const pos = lathe.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), a = Math.atan2(z, x), r = Math.hypot(x, z);
    if (r < 0.01) continue;
    let k = 1;
    if (y < 0.85) k += (vnoise3(Math.cos(a) * 2.2 + team, y * 3.2, Math.sin(a) * 2.2) - 0.5) * 0.22 * Math.sin(Math.min(1, y / 0.85) * Math.PI); // lumpy gifts inside
    if (y > 0.92) k += Math.sin(a * 11) * 0.09; // gathered ruffle
    else if (y > 0.6) k += Math.sin(a * 9 + y * 6) * 0.025 * (y - 0.6) * 4; // folds into the neck
    pos.setXYZ(i, x * k, y, z * k);
  }
  lathe.deleteAttribute('uv'); lathe.deleteAttribute('normal');
  const bodyGeo = smooth(lathe);
  const tc = new THREE.Color(TEAM_HEX[team]);
  const bodyMat = new THREE.MeshPhysicalMaterial({ color: tc, roughness: 0.78, sheen: 1, sheenRoughness: 0.45, sheenColor: tc.clone().lerp(new THREE.Color(0xffffff), 0.25), emissive: tc, emissiveIntensity: 0.22 });
  const body = new THREE.Mesh(bodyGeo, bodyMat); body.castShadow = true; body.receiveShadow = true; root.add(body);
  // accessories: fur cuff, gold rope, bow, presents peeking out, a gold star patch
  const acc: THREE.BufferGeometry[] = [];
  const addA = (g: THREE.BufferGeometry, m: THREE.Matrix4, c: THREE.ColorRepresentation) => {
    const x = g.clone(); for (const k of Object.keys(x.attributes)) if (k !== 'position' && k !== 'normal') x.deleteAttribute(k);
    x.applyMatrix4(m); const cc = new THREE.Color(c), n = x.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = cc.r; a[i * 3 + 1] = cc.g; a[i * 3 + 2] = cc.b; }
    x.setAttribute('color', new THREE.BufferAttribute(a, 3)); if (!x.index) seqIndex(x); acc.push(x);
  };
  const gold = 0xe8b840, fur = 0xf7f3ea;
  addA(torus(0.27, 0.075, 8, 28), T(0, 1.06, 0, 0, 1, 1, 1, Math.PI / 2), fur);
  addA(torus(0.15, 0.035, 6, 22), T(0, 0.89, 0, 0, 1, 1, 1, Math.PI / 2), gold);
  for (const s of [-1, 1]) {
    addA(torus(0.09, 0.03, 6, 14), T(s * 0.1, 0.92, 0.17, s * 0.35, 1, 0.7, 1, 0, s * 0.3), gold);
    addA(G.box, T(s * 0.06, 0.74, 0.2, 0, 0.05, 0.26, 0.012, -0.35, s * 0.35), gold);
  }
  addA(G.ico1, T(0, 0.9, 0.165, 0, 0.045), gold);
  addA(G.box, T(-0.07, 1.12, 0.02, 0.4, 0.2, 0.2, 0.2, 0.25, 0.1), team ? 0xc4161c : 0x2a5aa8);
  addA(G.box, T(-0.07, 1.12, 0.02, 0.4, 0.21, 0.21, 0.05, 0.25, 0.1), gold);
  addA(G.box, T(0.09, 1.1, -0.06, -0.3, 0.17, 0.2, 0.17, -0.2, -0.15), 0xe8c040);
  addA(G.box, T(0.09, 1.1, -0.06, -0.3, 0.05, 0.21, 0.18, -0.2, -0.15), 0xc4161c);
  addA(STAR, T(0, 0.42, 0.57, 0, 0.13, 0.13, 0.08), gold);
  addA(STAR, T(0, 0.42, -0.57, Math.PI, 0.13, 0.13, 0.08), gold);
  const accMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.35, envMap: env, envMapIntensity: 1.2, emissive: 0x2a1a05 });
  const accMesh = new THREE.Mesh(mergeGeometries(acc), accMat); accMesh.castShadow = true; root.add(accMesh);
  for (const g of acc) g.dispose();
  // a soft pillar of light and a glow on the ground, so the sack can be found from anywhere
  const pillarMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    uniforms: { uTime, uC: { value: tc.clone().lerp(new THREE.Color(0xffffff), 0.15) } },
    vertexShader: `varying vec2 vUv; varying float vNear; void main(){ vUv = uv; vec3 o = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        vNear = smoothstep(2.5, 9.0, length(cameraPosition.xz - o.xz)); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec2 vUv; varying float vNear; uniform float uTime; uniform vec3 uC;
      void main(){ float y = vUv.y; float a = pow(1.0 - y, 1.6) * (0.55 + 0.45 * sin(y * 26.0 - uTime * 3.0)) * smoothstep(0.0, 0.04, y);
        float edge = 0.6 + 0.4 * abs(sin(vUv.x * 3.14159 * 6.0 + uTime * 0.6));
        gl_FragColor = vec4(uC * a * edge * 0.75 * vNear, 1.0); }`,
  });
  const pg = new THREE.CylinderGeometry(0.42, 0.62, 9, 24, 1, true); pg.translate(0, 4.5, 0);
  const pillar = new THREE.Mesh(pg, pillarMat); pillar.renderOrder = 3; root.add(pillar);
  const glowMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { uTime, uC: { value: tc.clone() } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vUv; uniform float uTime; uniform vec3 uC;
      void main(){ float r = length(vUv - 0.5) * 2.0; float a = exp(-r * r * 3.0) * (1.0 - r) * (0.85 + 0.15 * sin(uTime * 2.5));
        gl_FragColor = vec4(uC * a * 1.4, 1.0); }`,
  });
  const gg = new THREE.PlaneGeometry(2.4, 2.4); gg.rotateX(-Math.PI / 2); gg.translate(0, 0.035, 0);
  const glow = new THREE.Mesh(gg, glowMat); glow.renderOrder = 2; root.add(glow);
  root.userData = { team, body, accessories: accMesh, pillar, glow };
  root.rotation.y = team ? -Math.PI / 2 : Math.PI / 2; // the star patch faces the middle
  return root;
}

// ------------------------------------------------------------------------------------------------------------------
// snow walls built by players (shared geometry, damage in the shader)
// ------------------------------------------------------------------------------------------------------------------

const WALL_VERT = `
{
  float k = 1.0 - uHp;
  float score = 0.1 + aR * 0.55 + (1.0 - aC.y / 1.25) * 0.35;
  float gone = step(score, k * 0.78);
  vec3 off = transformed - aC;
  float wob = k * (aR - 0.5);
  float cs = cos(wob * 0.6), sn = sin(wob * 0.6);
  off.xy = mat2(cs, -sn, sn, cs) * off.xy;
  transformed = aC + off * (1.0 - gone) * (1.0 - k * 0.06);
  transformed.x += wob * 0.1;
  transformed.z += (aR - 0.5) * k * 0.08;
  transformed.y -= k * (0.05 + 0.12 * aC.y / 1.25) + gone * 3.0;
}`;

function wallMaterials(uHp: { value: number }) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uHp = uHp;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aC; attribute float aR; uniform float uHp; varying vec3 vWL; varying float vWR;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + WALL_VERT + '\nvWL = position; vWR = aR;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
uniform float uHp; varying vec3 vWL; varying float vWR;
${NOISE_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  float k = 1.0 - uHp;
  vec2 q = vec2(vWL.x + vWL.z * 0.8, vWL.y) * vec2(1.3, 1.6) + vWR * 13.0;
  float mask = an(q * 0.9 + 3.0);
  float e = avor(q);
  float crack = (1.0 - smoothstep(0.0, 0.012 + 0.025 * k, e)) * step(1.0 - k * 1.1, mask);
  float e2 = avor(q * 2.6 + 5.0);
  crack = max(crack, (1.0 - smoothstep(0.0, 0.015, e2)) * step(1.0 - k * 0.8, mask) * 0.7);
  diffuseColor.rgb *= 1.0 - crack * (0.4 + 0.3 * k);
  // scuffs and dirty grey snow as it takes hits
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.8, 0.86, 0.98), k * (0.3 + 0.4 * an(q * 3.0)));
}`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vec3(0.09, 0.1, 0.14);');
  };
  m.customProgramCacheKey = () => 'arena-wall';
  const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  dm.onBeforeCompile = (sh) => {
    sh.uniforms.uHp = uHp;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aC; attribute float aR; uniform float uHp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + WALL_VERT);
  };
  dm.customProgramCacheKey = () => 'arena-wall-depth';
  return { m, dm };
}

function buildWallGeometry(seed: number) {
  const R = rng(seed), parts: THREE.BufferGeometry[] = [];
  const push = (g: THREE.BufferGeometry, m: THREE.Matrix4, c: THREE.Color, cen: THREE.Vector3, r: number) => {
    const x = g.clone(); for (const k of Object.keys(x.attributes)) if (k !== 'position' && k !== 'normal') x.deleteAttribute(k);
    x.applyMatrix4(m); const n = x.attributes.position.count;
    const cs = new Float32Array(n * 3), ce = new Float32Array(n * 3), rr = new Float32Array(n);
    for (let i = 0; i < n; i++) { cs.set([c.r, c.g, c.b], i * 3); ce.set([cen.x, cen.y, cen.z], i * 3); rr[i] = r; }
    x.setAttribute('color', new THREE.BufferAttribute(cs, 3)); x.setAttribute('aC', new THREE.BufferAttribute(ce, 3)); x.setAttribute('aR', new THREE.BufferAttribute(rr, 1));
    if (!x.index) seqIndex(x); parts.push(x);
  };
  const L = 3, D = 0.6, H = 1.25;
  // core (fills the gaps between bricks; it slumps with the wall but never vanishes)
  push(G.box, T(0, (H - 0.1) / 2, 0, 0, L - 0.12, H - 0.1, D - 0.18), col(P.snowShade), new THREE.Vector3(0, 0.2, 0), 0.5);
  for (const b of brickLayout(L, D, H, R)) {
    push(rbox(b.w, b.h, b.d, 0.085, 1), T(b.x, b.y, b.z, b.ry, 1, 1, 1, 0, b.rz), lerpC(P.snow, P.snowBlue, b.r * 0.7), new THREE.Vector3(b.x, b.y, b.z), b.r);
  }
  // a cap of loose snow on top
  push(rbox(L - 0.2, 0.12, D - 0.12, 0.06, 1), T(0, H - 0.02, 0, 0, 1, 1, 1), col(P.snow), new THREE.Vector3(0, H, 0), 0.5);
  const g = mergeGeometries(parts); for (const p of parts) p.dispose();
  g.computeBoundingSphere();
  return g;
}

// ------------------------------------------------------------------------------------------------------------------
// halos (soft additive glow sprites round every light, one draw call)
// ------------------------------------------------------------------------------------------------------------------

function makeHalos(list: { p: THREE.Vector3; size: number; c: THREE.Color }[], uTime: { value: number }, fogDensity: number) {
  const n = list.length, pos = new Float32Array(n * 3), size = new Float32Array(n), cs = new Float32Array(n * 3);
  list.forEach((h, i) => { pos.set([h.p.x, h.p.y, h.p.z], i * 3); size[i] = h.size; cs.set([h.c.r, h.c.g, h.c.b], i * 3); });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aSize', new THREE.BufferAttribute(size, 1)); g.setAttribute('aCol', new THREE.BufferAttribute(cs, 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { uScale: { value: 400 }, uTime, uFog: { value: fogDensity } },
    vertexShader: `attribute float aSize; attribute vec3 aCol; uniform float uScale; uniform float uTime; uniform float uFog; varying vec3 vC;
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; float d = max(0.3, -mv.z);
        gl_PointSize = min(aSize * uScale / d, 380.0); float fd = d * uFog;
        vC = aCol * exp(-fd * fd) * (0.9 + 0.1 * sin(uTime * 2.3 + position.x * 3.1 + position.z * 1.7)) * smoothstep(0.8, 4.5, d); }`,
    fragmentShader: `varying vec3 vC; void main(){ vec2 c = gl_PointCoord - 0.5; float r = length(c) * 2.0; if (r > 1.0) discard;
      float a = exp(-r * r * 5.0) * (1.0 - r); gl_FragColor = vec4(vC * a, 1.0); }`,
  });
  const pts = new THREE.Points(g, mat); pts.frustumCulled = false; pts.renderOrder = 4;
  const v2 = new THREE.Vector2();
  pts.onBeforeRender = (renderer, _s, camera) => {
    renderer.getDrawingBufferSize(v2);
    mat.uniforms.uScale.value = v2.y * 0.5 * (camera as THREE.PerspectiveCamera).projectionMatrix.elements[5];
  };
  return pts;
}

function makeFlames(fires: THREE.Vector3[], uTime: { value: number }) {
  const geos: THREE.BufferGeometry[] = [];
  for (const f of fires) for (let k = 0; k < 3; k++) {
    const g = new THREE.PlaneGeometry(1.1, 1.8); g.translate(0, 0.9, 0); g.rotateY((k * Math.PI) / 3); g.translate(f.x, f.y, f.z);
    const s = new Float32Array(g.attributes.position.count).fill(k + f.x); g.setAttribute('aS', new THREE.BufferAttribute(s, 1));
    geos.push(g);
  }
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    uniforms: { uTime },
    vertexShader: 'attribute float aS; varying vec2 vUv; varying float vS; void main(){ vUv = uv; vS = aS; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vUv; varying float vS; uniform float uTime;
      void main(){ float t = uTime + vS * 1.7; vec2 p = vUv - vec2(0.5, 0.05);
        float w = 0.32 * (1.0 - vUv.y) + 0.04 * sin(vUv.y * 13.0 - t * 9.0);
        float a = smoothstep(w, w * 0.2, abs(p.x + 0.06 * sin(vUv.y * 7.0 + t * 6.0) * vUv.y)) * smoothstep(1.0, 0.25, vUv.y) * smoothstep(0.0, 0.08, vUv.y);
        vec3 c = mix(vec3(1.0, 0.35, 0.05), vec3(1.0, 0.85, 0.4), smoothstep(0.6, 0.0, vUv.y) * smoothstep(0.0, 0.2, w - abs(p.x)));
        gl_FragColor = vec4(c * a * 1.3, 1.0); }`,
  });
  const m = new THREE.Mesh(mergeGeometries(geos), mat); m.renderOrder = 3;
  for (const g of geos) g.dispose();
  return m;
}

// ------------------------------------------------------------------------------------------------------------------
// surroundings
// ------------------------------------------------------------------------------------------------------------------

/**
 * The canal's quay (plaza): a dark granite kerb along every edge of the ice with a pale stone coping on top, proud of
 * the kerb on the ice side so it throws a thin shadow line, snow lying in patches on the coping. It stands no higher
 * than the snow bank the terrain already raises along the shore (about 0.09 m), so it needs no collision; it is there
 * so the edge of the slippery lane reads from across the square. The coping is kept swept: no snow lies on it.
 */
function canalQuay(ctx: Ctx) {
  const { map, B } = ctx, R = rng(4417), K = new Kit(B, new THREE.Matrix4()), KS = K.w({ mat: MAT.stone });
  const hit = (x0: number, x1: number, z0: number, z1: number) => map.obstacles.some((o) => o.y0 < 0.3 && (o.kind === 'cyl'
    ? Math.hypot(Math.max(x0 - o.x, 0, o.x - x1), Math.max(z0 - o.z, 0, o.z - z1)) < o.r + 0.03
    : Math.abs(o.x - (x0 + x1) / 2) < o.hw + (x1 - x0) / 2 + 0.03 && Math.abs(o.z - (z0 + z1) / 2) < o.hd + (z1 - z0) / 2 + 0.03));
  const W = 0.42, top = 0.09;
  for (const r of map.ice) {
    // (x0, z0) -> (x1, z1) along the edge, (nx, nz) pointing away from the ice; the long sides run past the corners
    const edges: [number, number, number, number, number, number][] = [
      [r.x0 - W, r.z0, r.x1 + W, r.z0, 0, -1], [r.x0 - W, r.z1, r.x1 + W, r.z1, 0, 1],
      [r.x0, r.z0, r.x0, r.z1, -1, 0], [r.x1, r.z0, r.x1, r.z1, 1, 0],
    ];
    for (const [ax, az, bx, bz, nx, nz] of edges) {
      const len = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / len, dz = (bz - az) / len;
      let u = 0;
      while (u < len - 0.05) {
        const L = Math.min(len - u, R.range(0.75, 1.15)), m = u + L / 2;
        u += L;
        const cx = ax + dx * m + nx * W / 2, cz = az + dz * m + nz * W / 2;
        const hx = Math.abs(dx) * L / 2 + Math.abs(nx) * W / 2, hz = Math.abs(dz) * L / 2 + Math.abs(nz) * W / 2;
        // nothing under a stair, a wall or a boat, and none on a hill (the coping would float or sink)
        if (hit(cx - hx, cx + hx, cz - hz, cz + hz) || Math.abs(ctx.ground(cx, cz)) > 0.02 || Math.abs(cx) > map.hx - 0.3 || Math.abs(cz) > map.hz - 0.3) continue;
        const ry = Math.atan2(dx, dz);
        // the kerb: dark wet granite, its face 0.03 m back from the edge of the ice
        const kx = cx - nx * 0.015, kz = cz - nz * 0.015;
        KS.box('std', kx, (top - 0.025 - 0.12) / 2, kz, W - 0.03, top - 0.025 + 0.12, L - 0.012, lerpC(0x34333b, 0x45434c, R.next()), ry);
        // the coping: pale stone slabs, 0.04 m proud of the kerb over the ice, a hair apart so the joints read
        const pc = lerpC(0xb9b4bd, 0xcdc8cf, R.next());
        KS.box('std', cx - nx * 0.02, top - 0.0125, cz - nz * 0.02, W + 0.04, 0.025, L - 0.02, pc, ry);
      }
    }
  }
}

function fenceAndBanks(ctx: Ctx) {
  const { map, B } = ctx, hx = map.hx, hz = map.hz, off = 0.18, gy = ctx.ground;
  const K = new Kit(B, new THREE.Matrix4());
  const plaza = ctx.plaza;
  const post = plaza ? 0x2d3a30 : P.woodDark, rail = plaza ? 0x2d3a30 : P.wood;
  const sides: [number, number, number, number][] = [
    [-hx - off, -hz - off, hx + off, -hz - off], [hx + off, -hz - off, hx + off, hz + off], [hx + off, hz + off, -hx - off, hz + off], [-hx - off, hz + off, -hx - off, -hz - off],
  ];
  for (const [ax, az, bx, bz] of sides) {
    const len = Math.hypot(bx - ax, bz - az), n = Math.round(len / 2.4), dx = (bx - ax) / len, dz = (bz - az) / len, ry = Math.atan2(dx, dz), seg = len / n;
    for (let i = 0; i <= n; i++) {
      const x = ax + (bx - ax) * (i / n), z = az + (bz - az) * (i / n), y = gy(x, z);
      if (plaza) {
        K.box('std', x, y + 0.45, z, 0.11, 1.3, 0.11, post);
        // a gilt knob with a cap of snow (on phones the cap alone: a low dome that still reads round)
        if (ctx.mobile) K.g('snow', DOME, T(x, y + 1.1, z, 0, 0.075, 0.1, 0.075), P.snow);
        else { K.ball('gloss', G.ico0, x, y + 1.16, z, 0.07, P.gold); K.ball('snow', G.ico1, x, y + 1.23, z, 0.07, P.snow); }
      }
      else { K.cyl('std', G.cyl6, x, y - 0.2, z, y + 1.05, 0.09, post); K.g('snow', G.cone6, T(x, y + 1.1, z, 0, 0.1, 0.1, 0.1), P.snow); }
      if (i === n) break;
      // rails to the next post, following the ground
      const x2 = ax + (bx - ax) * ((i + 1) / n), z2 = az + (bz - az) * ((i + 1) / n), y2 = gy(x2, z2);
      const mx = (x + x2) / 2, mz = (z + z2) / 2, my = (y + y2) / 2, L = Math.hypot(seg, y2 - y), pitch = -Math.asin((y2 - y) / L);
      for (const h of [0.45, 0.9]) {
        if (plaza) K.box('std', mx, my + h, mz, 0.05, 0.07, L, rail, ry, pitch);
        else K.g('std', G.cyl6, T(mx, my + h, mz, ry, 0.055, L, 0.055, Math.PI / 2 + pitch), rail);
      }
      K.box('snow', mx, my + 0.96, mz, 0.06, 0.05, L, P.snow, ry, pitch);
      const pk = ctx.mobile ? 2 : 6;
      if (plaza) for (let k = 1; k < pk; k++) { const t = k / pk; K.box('std', x + (x2 - x) * t, y + (y2 - y) * t + 0.67, z + (z2 - z) * t, 0.03, 0.45, 0.03, post, ry); }
    }
    // snowbank outside the fence
    const mx = (ax + bx) / 2, mz = (az + bz) / 2, nx = -dz, nz = dx;
    const sgn = (nx * mx + nz * mz) > 0 ? 1 : -1;
    const o = 1.0 * sgn;
    B.add('snow', conform(bankGeo(ax + nx * o - dx * 1.2, az + nz * o - dz * 1.2, bx + nx * o + dx * 1.2, bz + nz * o + dz * 1.2, 1.8, 0.55, ax + az, ctx.mobile), gy), null, P.snowBlue);
  }
}

function teamDressing(ctx: Ctx) {
  const { map, B } = ctx, hx = map.hx, gy = ctx.ground;
  const K = new Kit(B, new THREE.Matrix4());
  for (let team = 0; team < 2; team++) {
    const sx = team ? 1 : -1, home = map.home[team];
    // two flagpoles behind the base, outside the fence
    for (const pz of [-3.4, 3.4]) {
      const px = sx * (hx + 1.6), z = home.z + pz, y = gy(px, z);
      K.cyl('std', G.cyl8, px, y - 0.2, z, y + 0.3, 0.14, P.stoneDark);
      K.cyl('gloss', G.cyl8, px, y + 0.3, z, y + 5.6, 0.05, 0xd8d8e0);
      K.ball('gloss', G.ico1, px, y + 5.68, z, 0.1, P.gold);
      addCloth(ctx, T(px, y + 5.5, z, -Math.PI / 2 + sx * 0.2), 1.5, 1.0, team, 'flag', 0.14);
    }
    // a banner gate: two posts with a hanging banner between, behind the sack
    const gx = sx * (hx + 1.0), g0 = gy(gx, home.z);
    for (const pz of [-1.6, 1.6]) { K.box('std', gx, g0 + 1.5, home.z + pz, 0.16, 3.4, 0.16, P.woodDark); K.rbox('snow', gx, g0 + 3.24, home.z + pz, 0.22, 0.1, 0.22, 0.04, P.snow); }
    K.box('std', gx, g0 + 3.05, home.z, 0.1, 0.1, 3.5, P.woodDark);
    K.g('snow', G.cyl8, T(gx, g0 + 3.12, home.z, 0, 0.06, 3.4, 0.06, Math.PI / 2, 0), P.snow);
    addCloth(ctx, T(gx, g0 + 3.0, home.z, sx > 0 ? -Math.PI / 2 : Math.PI / 2), 2.4, 1.7, team, 'banner', 0.07);
    // banners hanging on the end fence either side
    for (const pz of [-9.6, -6.6, 6.6, 9.6]) {
      const z = home.z + pz; if (Math.abs(z) > map.hz - 0.5) continue;
      addCloth(ctx, T(sx * (map.hx + 0.25), gy(sx * map.hx, z) + 0.98, z, sx > 0 ? -Math.PI / 2 : Math.PI / 2), 0.9, 0.85, team, 'banner', 0.03);
    }
    // team-coloured string lights along the end fence
    const tcol = team ? [hdr(0.25, 1.4, 0.45), hdr(1.5, 1.05, 0.5)] : [hdr(1.6, 0.18, 0.12), hdr(1.5, 1.05, 0.5)];
    const n = Math.round((map.hz * 2 + 0.36) / 2.4), seg = (map.hz * 2 + 0.36) / n, fx = sx * (map.hx + 0.18);
    for (let i = 0; i < n; i++) {
      const z0 = -map.hz - 0.18 + i * seg, z1 = z0 + seg;
      strand(ctx, new THREE.Vector3(fx, gy(fx, z0) + 1.05, z0), new THREE.Vector3(fx, gy(fx, z1) + 1.05, z1), 0.2, 0.3, tcol, 0.04, 0.5);
    }
  }
}

function placeHouseRow(ctx: Ctx, nx: number, nz: number, off: number, from: number, to: number, row: number, skip?: (u: number) => boolean) {
  const R = ctx.R, K0 = new Kit(ctx.B, new THREE.Matrix4());
  const tx = nz, tz = -nx;
  let u = from + R.range(0, 1.5);
  while (u < to) {
    const w = R.range(5, 8.5), d = R.range(5.5, 7.5);
    if (u + w > to) break;
    const uc = u + w / 2;
    if (skip && skip(uc)) { u += w + R.range(0.5, 2); continue; }
    const storeys = row === 0 ? (R.chance(0.7) ? 2 : 3) : 3, sh = row === 0 ? 2.5 : 2.6;
    const cx = nx * (off + d / 2 + R.range(-0.4, 0.4)) + tx * uc, cz = nz * (off + d / 2) + tz * uc;
    const ry = Math.atan2(-nx, -nz);
    const fac = R.pick(FACADES);
    const o: HouseOpts = {
      storeys, facade: fac, trim: R.pick([0xf0e6d2, 0xe8dcc0, 0x3a2a20, 0xf6f0e4]), roof: R.pick([0x5a2a22, 0x3a3e4a, 0x4a3a30, 0x6a2e28]),
      door: R.pick([0x7a1e1e, 0x1e4a2e, 0x2a3a5a, 0x5a3a22]), shutter: R.pick([0x2a5a3a, 0x7a2222, 0x2a3e6a, 0x5a4030]),
      // phones: the rows behind the two bases (seen at every respawn) keep shutters, curtains and eave lights
      lit: row === 0 ? 0.75 : 0.5, detail: ctx.mobile ? (row === 0 ? (nx !== 0 ? 1 : 0) : -1) : row === 0 ? 2 : 0, lights: row === 0 && R.chance(ctx.mobile ? (nx !== 0 ? 0.85 : 0.35) : 0.7),
      style: R.chance(0.35) ? 'timber' : 'plain', step: row === 0, shop: row === 0 && storeys >= 2 && R.chance(0.3), roofH: R.range(0.38, 0.6) * d,
      faces: row === 0 && !ctx.mobile ? 'all' : 'front',
    };
    house(ctx, K0.sub(T(cx, ctx.ground(cx, cz) - 0.05, cz, ry)), w, d, storeys * sh, o);
    // something in the gap: a small pine or a lamp
    const gap = R.range(0.4, 2.6);
    if (row === 0 && gap > 1.6 && R.chance(ctx.mobile && nx === 0 ? 0.25 : 0.6)) {
      const pu = u + w + gap / 2;
      pine(ctx, K0.sub(T(nx * (off + 1.5) + tx * pu, ctx.ground(nx * (off + 1.5) + tx * pu, nz * (off + 1.5) + tz * pu), nz * (off + 1.5) + tz * pu, R.range(0, 6))), R.range(3, 4.5), R.range(0.9, 1.2), 9, R.range(0, 100));
    }
    u += w + gap;
  }
}

function plazaSurroundings(ctx: Ctx) {
  const { map, R, B } = ctx, hx = map.hx, hz = map.hz, street = 5.5;
  const K0 = new Kit(B, new THREE.Matrix4());
  // first row facing the arena
  placeHouseRow(ctx, 0, 1, hz + street, -hx - 9, hx + 9, 0);
  placeHouseRow(ctx, 0, -1, hz + street, -hx - 9, hx + 9, 0);
  placeHouseRow(ctx, 1, 0, hx + street, -hz - 2, hz + 2, 0);
  placeHouseRow(ctx, -1, 0, hx + street, -hz - 2, hz + 2, 0);
  // the second row (taller, simpler), with a church on the +z side
  const back = street + 12;
  // (phones: one back row, round the church, which pays for the richer row facing each base)
  placeHouseRow(ctx, 0, 1, hz + back, -hx - (ctx.mobile ? -2 : 16), hx + (ctx.mobile ? -2 : 16), 1, (u) => Math.abs(u) < 8);
  if (!ctx.mobile) placeHouseRow(ctx, 0, -1, hz + back, -hx - 16, hx + 16, 1);
  if (!ctx.mobile) {
    placeHouseRow(ctx, 1, 0, hx + back, -hz - 8, hz + 8, 1);
    placeHouseRow(ctx, -1, 0, hx + back, -hz - 8, hz + 8, 1);
  }
  // church
  {
    const K = K0.sub(T(0, 0, hz + back + 7, Math.PI));
    house(ctx, K, 9, 13, 7.5, { storeys: 2, facade: 0xd8ccb4, trim: 0xb8a888, roof: 0x3a3e4a, door: 0x5a2a1a, shutter: 0x333333, lit: 0.9, detail: 1, lights: false, style: 'plain', roofH: 5 });
    const tw = K.sub(T(0, 0, 7.5, 0));
    tw.box('std', 0, 7.5, 0, 3.6, 15, 3.6, 0xcfc2a8);
    tw.box('std', 0, 15.1, 0, 3.9, 0.3, 3.9, 0xb8a888);
    for (const [fx, fz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const F = tw.sub(T(fx * 1.81, 12.6, fz * 1.81, Math.atan2(fx, fz)));
      F.g('std', G.cyl20, T(0, 0, 0.03, 0, 0.95, 0.06, 0.95, Math.PI / 2), 0xb8a888);
      F.g('glow', G.cyl20, T(0, 0, 0.07, 0, 0.82, 0.04, 0.82, Math.PI / 2), hdr(1.3, 1.05, 0.65));
      F.box('std', 0, 0.25, 0.1, 0.06, 0.55, 0.02, 0x222222);
      F.box('std', 0.18, 0, 0.1, 0.4, 0.06, 0.02, 0x222222, 0, 0, 0.3);
      F.box('glow', 0, -3.0, 0.03, 0.6, 1.5, 0.02, warmGlass(R));
      F.g('glow', G.cyl12, T(0, -2.25, 0.03, 0, 0.3, 0.02, 0.3, Math.PI / 2), warmGlass(R));
    }
    tw.g('std', G.cone8, T(0, 15.25 + 4.5, 0, Math.PI / 8, 2.4, 9, 2.4), 0x2e4a44);
    tw.g('gloss', G.ico1, T(0, 24.4, 0, 0, 0.25), P.gold);
    ctx.halos.push({ p: tw.pt(0, 12.6, 2.4), size: 4, c: hdr(0.5, 0.4, 0.25) });
  }
  // street lamps round the plaza (outside the fence) and snowmen
  const lamps: [number, number][] = [];
  for (let x = -hx + 4; x <= hx - 4 + 0.1; x += (hx * 2 - 8) / 5) lamps.push([x, hz + 2.6], [x, -hz - 2.6]);
  for (const z of [-hz + 3, hz - 3]) lamps.push([hx + 2.6, z], [-hx - 2.6, z]);
  for (const [x, z] of lamps) lampPost(ctx, K0.sub(T(x, ctx.ground(x, z), z)), 3.4, 1, false);
  // light strings from the tree top out to the houses
  const tree = map.obstacles.find((o) => o.tag === 'tree');
  if (tree && map.id === 'square') {
    const top = new THREE.Vector3(tree.x, 7.7, tree.z), ns = ctx.mobile ? 8 : 12;
    for (let i = 0; i < ns; i++) {
      const a = (i / ns) * Math.PI * 2 + 0.2;
      const ex = Math.cos(a), ez = Math.sin(a);
      const k = Math.min((hx + street + 0.3) / Math.abs(ex || 1e-6), (hz + street + 0.3) / Math.abs(ez || 1e-6));
      const end = new THREE.Vector3(ex * k, 6.2, ez * k);
      strand(ctx, top.clone().add(new THREE.Vector3(ex * 0.6, 0, ez * 0.6)), end, 1.2, 0.85, i % 2 ? null : BULBS, 0.07, 0.6);
    }
  }
  for (const [x, z, t] of [[-hx - 3.2, -hz + 7, 0], [hx + 3.2, hz - 7, 1], [-8, hz + 3.4, null], [9, -hz - 3.4, null]] as [number, number, number | null][]) {
    snowman(ctx, K0.sub(T(x, ctx.ground(x, z), z, Math.atan2(-x, -z))), t);
  }
}

/**
 * Light strings from the top of the plaza tree out to the town: the parapets of the houses round the square, the
 * pavilion roof and the lamp posts. A string is only hung if nothing built stands in its way.
 */
function plazaFestoons(ctx: Ctx) {
  const { map } = ctx, tree = map.obstacles.find((o) => o.tag === 'tree');
  if (!tree) return;
  const ends: { p: THREE.Vector3; own: Obstacle[] }[] = [];
  // buildings: the middle of each face that looks towards the tree, at the top of the wall (or the parapet)
  const groups = new Map<string, Box[]>();
  for (const o of map.obstacles) if (o.kind === 'box' && o.grp && o.grp.startsWith('house')) { let l = groups.get(o.grp); if (!l) groups.set(o.grp, (l = [])); l.push(o); }
  for (const l of groups.values()) {
    const walls = l.filter((b) => b.tag !== 'floor' && b.tag !== 'roof' && b.tag !== 'peak' && b.tag !== 'parapet');
    if (!walls.length) continue;
    const x0 = Math.min(...walls.map((b) => b.x - b.hw)), x1 = Math.max(...walls.map((b) => b.x + b.hw)), z0 = Math.min(...walls.map((b) => b.z - b.hd)), z1 = Math.max(...walls.map((b) => b.z + b.hd));
    const H = Math.max(...walls.map((b) => b.h)), par = l.filter((b) => b.tag === 'parapet'), y = par.length ? Math.max(...par.map((b) => b.h)) : H + 0.2;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, dx = tree.x - cx, dz = tree.z - cz;
    if (Math.hypot(dx, dz) > 30) continue;
    const p = Math.abs(dx) * (z1 - z0) > Math.abs(dz) * (x1 - x0)
      ? new THREE.Vector3(dx > 0 ? x1 + 0.05 : x0 - 0.05, y, THREE.MathUtils.clamp(tree.z, z0 + 0.8, z1 - 0.8))
      : new THREE.Vector3(THREE.MathUtils.clamp(tree.x, x0 + 0.8, x1 - 0.8), y, dz > 0 ? z1 + 0.05 : z0 - 0.05);
    ends.push({ p, own: l });
  }
  for (const o of map.obstacles) {
    const d = Math.hypot(o.x - tree.x, o.z - tree.z);
    if (o.tag === 'lamp' && d < 16) ends.push({ p: new THREE.Vector3(o.x, o.h + 0.1, o.z), own: [o] });
    if (o.tag === 'canopy' && o.kind === 'box' && d < 25) {
      const cx = THREE.MathUtils.clamp(tree.x, o.x - o.hw + 0.2, o.x + o.hw - 0.2), cz = THREE.MathUtils.clamp(tree.z, o.z - o.hd + 0.2, o.z + o.hd - 0.2);
      ends.push({ p: new THREE.Vector3(cx, o.h, cz), own: [o] });
    }
  }
  const hit = (p: THREE.Vector3, skip: Obstacle[]) => map.obstacles.some((o) => {
    if (o === tree || skip.includes(o) || p.y < o.y0 - 0.1 || p.y > o.h + 0.15) return false;
    return o.kind === 'cyl' ? Math.hypot(p.x - o.x, p.z - o.z) < o.r + 0.1 : Math.abs(p.x - o.x) < o.hw + 0.1 && Math.abs(p.z - o.z) < o.hd + 0.1;
  });
  // at most six strings, well spread round the tree, each tied into the boughs at 60 to 80 % of the height (not at
  // the tip, which reads as a maypole) and hanging in a visible curve
  const base = (tree as { base?: number }).base ?? 0, th = tree.h - base;
  const picked: number[] = [];
  let n = 0;
  ends.sort((p, q) => Math.hypot(p.p.x - tree.x, p.p.z - tree.z) - Math.hypot(q.p.x - tree.x, q.p.z - tree.z));
  for (const e of ends) {
    if (n >= 6) break;
    const az = Math.atan2(e.p.z - tree.z, e.p.x - tree.x);
    if (picked.some((b) => Math.abs(Math.atan2(Math.sin(az - b), Math.cos(az - b))) < Math.PI / 4.2)) continue;
    const k = 0.6 + 0.2 * ((n * 0.618) % 1), ay = base + th * k, ar = (tree as Cyl).r * (1 - k) * 1.15 + 0.12;
    const a = new THREE.Vector3(tree.x + Math.cos(az) * ar, ay, tree.z + Math.sin(az) * ar), L = a.distanceTo(e.p), sag = THREE.MathUtils.clamp(L * 0.07, 0.6, 1.0);
    const pts = catenary(a, e.p, sag, 0.5);
    // the string must stay over heads and clear of anything built (but its own anchor)
    if (pts.some((p, i) => p.y < 2.6 || (i < pts.length - 2 && hit(p, e.own)))) continue;
    strand(ctx, a, e.p, sag, 0.8, n++ % 2 ? null : BULBS, 0.065, 0.6);
    picked.push(az);
  }
}

function lakeSurroundings(ctx: Ctx) {
  const { map, R, B } = ctx, hx = map.hx, hz = map.hz;
  const K0 = new Kit(B, new THREE.Matrix4());
  // cabins on the shore
  const cabins: [number, number, number][] = [[-14, hz + 9, 0], [13, hz + 10, 0], [-2, -hz - 9.5, 1], [-hx - 10, 11, 2], [hx + 10, -12, 3], [24, hz + 12, 0], [-27, -hz - 11, 1]];
  const occupied: [number, number, number][] = [];
  for (const [x, z] of cabins) {
    const ry = Math.atan2(-x, -z);
    house(ctx, K0.sub(T(x, ctx.ground(x, z) - 0.25, z, ry)), R.range(5.5, 7), R.range(4.5, 5.5), 3.25, {
      storeys: 1, facade: 0x6a4428, trim: 0x3a2818, roof: 0x3a2e28, door: 0x5a2a1a, shutter: 0x2a4a2a, lit: 0.9, detail: ctx.mobile ? 1 : 2, lights: true, style: 'log', roofH: 2.2, step: true, ov: 0.45,
    });
    occupied.push([x, z, 6]);
  }
  // bonfires behind each base
  for (let team = 0; team < 2; team++) {
    const sx = team ? 1 : -1, fx = sx * (hx + 4.4), fz = map.home[team].z + 1.5, f0 = ctx.ground(fx, fz);
    const K = K0.sub(T(fx, f0, fz));
    for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; K.g('std', G.ico0, T(Math.cos(a) * 0.75, 0.1, Math.sin(a) * 0.75, a, 0.2, 0.15, 0.2), P.stone); }
    for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI; K.g('std', G.cyl6, T(0, 0.18, 0, a, 0.09, 1.1, 0.09, 1.2), P.woodDark); }
    K.ball('glow', G.ico1, 0, 0.18, 0, 0.3, hdr(1.4, 0.45, 0.08));
    ctx.fires.push(new THREE.Vector3(fx, f0 + 0.15, fz));
    ctx.halos.push({ p: new THREE.Vector3(fx, f0 + 0.8, fz), size: 5, c: hdr(1.0, 0.45, 0.12) });
    ctx.pools.push([fx, fz, 5, 1.4]);
    ctx.lampLights.push({ p: new THREE.Vector3(fx, f0 + 1.2, fz), prio: 3, color: 0xff9040, intensity: 26, dist: 18 });
    // log benches round the fire
    for (const a of [Math.PI / 2, -Math.PI / 2]) K.g('std', G.cyl8, T(Math.cos(a) * 2.0, 0.22, Math.sin(a) * 2.0, a, 0.22, 1.6, 0.22, 0, Math.PI / 2), P.wood);
    occupied.push([fx, fz, 4]);
  }
  // lantern posts along the long sides with ropes of warm bulbs between them
  for (const sz of [-1, 1]) {
    let prev: THREE.Vector3 | null = null;
    for (let x = -hx + 2; x <= hx - 2 + 0.01; x += (hx * 2 - 4) / 5) {
      const K = K0.sub(T(x, ctx.ground(x, sz * (hz + 1.4)), sz * (hz + 1.4)));
      K.cyl('std', G.cyl6, 0, 0, 0, 2.6, 0.09, P.woodDark);
      K.box('std', 0, 2.5, sz * -0.25, 0.06, 0.06, 0.55, P.woodDark);
      K.cyl('glow', G.cyl6, 0, 2.12, sz * -0.45, 2.38, 0.09, hdr(1.6, 0.95, 0.4));
      K.g('std', G.cone6, T(0, 2.44, sz * -0.45, 0, 0.13, 0.12, 0.13), P.iron);
      const p = K.pt(0, 2.25, sz * -0.45);
      ctx.halos.push({ p, size: 1.4, c: hdr(1, 0.6, 0.25) }); ctx.pools.push([p.x, p.z, 3.2, 0.8]);
      ctx.lampLights.push({ p, prio: 1 + (Math.abs(x) < 6 ? 2 : 0), color: 0xffb060, intensity: 8, dist: 11 });
      const top = K.pt(0, 2.55, 0);
      if (prev) strand(ctx, prev, top, 0.5, 0.5, null, 0.05, 0.4);
      prev = top;
    }
  }
  // the forest: pines in a band round the lake, denser further out, clear of the cabins and fires
  const placed: [number, number, number][] = [];
  const tries = ctx.mobile ? 400 : 1800;
  for (let i = 0; i < tries; i++) {
    const a = R.range(0, Math.PI * 2), dist = 3 + Math.pow(R.next(), 0.8) * (ctx.mobile ? 22 : 34);
    const ex = Math.cos(a), ez = Math.sin(a);
    const k = Math.min((hx + 0.2) / Math.abs(ex || 1e-6), (hz + 0.2) / Math.abs(ez || 1e-6));
    const x = ex * k + ex * dist, z = ez * k + ez * dist;
    const s = R.range(0.75, 1.35) * (dist > 12 ? 1.3 : 1);
    if (occupied.some(([ox, oz, or]) => Math.hypot(x - ox, z - oz) < or + 1.5)) continue;
    if (placed.some(([px, pz, ps]) => Math.hypot(x - px, z - pz) < (ps + s) * 1.25)) continue;
    if (Math.abs(x) < hx + 3 && Math.abs(z) < hz + 3) continue;
    placed.push([x, z, s]);
  }
  for (const [x, z, s] of placed) pine(ctx, K0.sub(T(x, ctx.ground(x, z) - 0.15, z, R.range(0, 6))), 4.2 * s * R.range(0.9, 1.3), 1.25 * s, 8, R.range(0, 100));
  // rocks along the shore
  for (let i = 0; i < 14; i++) {
    const a = R.range(0, Math.PI * 2), k = Math.min((hx + 3) / Math.abs(Math.cos(a)), (hz + 3) / Math.abs(Math.sin(a)));
    const x = Math.cos(a) * k, z = Math.sin(a) * k;
    if (occupied.some(([ox, oz, or]) => Math.hypot(x - ox, z - oz) < or + 1)) continue;
    boulder(K0.sub(T(x, ctx.ground(x, z), z, R.range(0, 6))), R.range(0.4, 0.9), R.range(0.35, 0.7), R.range(0.4, 0.8), i * 3.1);
  }
  for (const [x, z, t] of [[-hx - 3, -6, 0], [hx + 3, 6, 1], [6, hz + 3.5, null]] as [number, number, number | null][]) snowman(ctx, K0.sub(T(x, ctx.ground(x, z), z, Math.atan2(-x, -z))), t);
}

/**
 * A summit worth climbing gets a marker that reads from across the map (a stone cairn and a lantern on a pole with a
 * pale pennant, off the standing spot on the far side of the top) and wooden snow poles with red bands along the trail
 * up. Poles and lantern pole are a few centimetres thick and stand clear of the paths, so they are left without collision.
 */
function summitMarks(ctx: Ctx, h: MapDef['hills'][number], ux: number, uz: number, r: number) {
  const gy = ctx.ground, K0 = new Kit(ctx.B, new THREE.Matrix4()), R = rng(Math.round(h.x * 13 + h.z));
  const clear = (x: number, z: number, rad: number) => !ctx.map.obstacles.some((o) => o.kind === 'cyl' ? Math.hypot(o.x - x, o.z - z) < o.r + rad : Math.abs(o.x - x) < o.hw + rad && Math.abs(o.z - z) < o.hd + rad);
  // the marker, to one side of the top (behind it is where the camera of a player looking out from the summit sits)
  const px = -uz, pz = ux;
  // (if the map gives the cairn a collision cylinder, tagged 'cairn', it stands there instead)
  const cairn = ctx.map.obstacles.find((o) => o.tag === 'cairn' && Math.hypot(o.x - h.x, o.z - h.z) < Math.max(h.rx, h.rz));
  const mx = cairn ? cairn.x : h.x + px * 1.75 - ux * 0.4, mz = cairn ? cairn.z : h.z + pz * 1.75 - uz * 0.4, K = K0.sub(T(mx, gy(mx, mz) - 0.05, mz, Math.atan2(-ux, -uz)));
  let y = 0;
  for (const [sr, sh] of [[0.36, 0.22], [0.3, 0.2], [0.24, 0.18], [0.17, 0.15]]) {
    K.g('std', G.ico1, T(R.range(-0.03, 0.03), y + sh / 2, R.range(-0.03, 0.03), R.range(0, 6), sr, sh / 1.6, sr * 0.9), lerpC(0x55535e, 0x6e6b77, R.next()));
    y += sh * 0.82;
  }
  K.rbox('snow', 0, y + 0.02, 0, 0.26, 0.06, 0.22, 0.025, P.snow);
  K.cyl('std', G.cyl6, 0.22, -0.2, 0.05, 2.7, 0.04, P.woodDark);
  K.box('std', 0.22, 2.42, -0.12, 0.04, 0.04, 0.36, P.woodDark);
  K.cyl('std', G.cyl6, 0.22, 2.35, -0.28, 2.42, 0.012, P.iron);
  K.cyl('glow', G.cyl6, 0.22, 2.12, -0.28, 2.3, 0.06, hdr(1.35, 0.85, 0.38));
  K.g('std', G.cone6, T(0.22, 2.36, -0.28, 0, 0.11, 0.09, 0.11), P.iron);
  const lp = K.pt(0.22, 2.2, -0.28);
  ctx.halos.push({ p: lp, size: 2.0, c: hdr(0.9, 0.6, 0.27) });
  ctx.pools.push([lp.x, lp.z, 2.4, 0.5]);
  K.box('std', 0.22, 2.6, 0.24, 0.012, 0.22, 0.42, 0xe8e2d0, 0, 0, 0);
  K.box('std', 0.22, 2.6, 0.24, 0.014, 0.05, 0.42, 0xc8a040);
  // snow poles along the trail, alternately left and right of it
  for (let i = 0; i < 5; i++) {
    const t = 0.18 + i * 0.17, along = r * (1.1 - t), side = i % 2 ? 1 : -1;
    const x = h.x + ux * along + px * side * 1.0, z = h.z + uz * along + pz * side * 1.0;
    if (!clear(x, z, 0.4)) continue;
    const KP = K0.sub(T(x, gy(x, z), z, R.range(0, 6), 1, 1, 1, R.range(-0.05, 0.05), R.range(-0.05, 0.05)));
    KP.cyl('std', G.cyl6, 0, -0.2, 0, 1.45, 0.035, 0x8a6a46);
    for (const by of [1.05, 1.3]) KP.cyl('std', G.cyl6, 0, by, 0, by + 0.12, 0.038, 0xc4161c);
    KP.g('snow', G.cone6, T(0, 1.48, 0, 0, 0.045, 0.06, 0.045), P.snow);
    KP.rbox('snow', 0, 0.03, 0, 0.3, 0.08, 0.26, 0.035, P.snowBlue, R.range(0, 3));
  }
}

// ------------------------------------------------------------------------------------------------------------------
// the arena
// ------------------------------------------------------------------------------------------------------------------

export function buildArena(scene: THREE.Scene, map: MapDef, opts: { mobile: boolean }): Arena {
  const mobile = !!opts.mobile;
  const plaza = map.id !== 'lake' && (map.id === 'plaza' || map.id === 'square' || map.obstacles.some((o) => o.tag === 'tree' || o.tag === 'stall'));
  const group = new THREE.Group(); group.name = 'arena'; scene.add(group);
  const terrain = makeTerrain(map, { mobile, rolling: plaza ? 0 : 1, rock: plaza ? 0.55 : 1, smoothIce: !plaza });
  const gy = terrain.heightAt;
  const B = new Batch(map.hx, map.hz);
  const ctx: Ctx = { B, R: rng(map.id === 'lake' ? 2024 : 1225), map, mobile, plaza, ground: gy, wires: [], halos: [], pools: [], lampLights: [], flags: [], fires: [] };
  const uTime = { value: 0 };
  const env = makeEnvTexture();
  const disposables: { dispose(): void }[] = [env, terrain.ground];
  const own = <T extends { dispose(): void }>(x: T) => { disposables.push(x); return x; };
  const fxU: FxUniforms = { uCut: { value: new Float32Array(CUT_SLOTS) }, uCutP: { value: new THREE.Vector4(0, 0, 0, 0) } };

  // ---------------- buildings, stairs, bridges, fences ----------------
  const prof: [string, number][] = []; const mark = (k: string) => prof.push([k, B.tris]);
  const structures = buildStructures(ctx); mark('structures');

  // ---------------- loose obstacles ----------------
  let stallN = 0, crateN = 0;
  const CUT: { cone: number } = { cone: 1 };
  // trees may collide as a stack of cylinders (wide trunk-and-boughs part, narrower top): draw the tree once, from the
  // lowest piece, as tall as the whole stack
  const treeTags = new Set(['pine', 'tree', 'pine-top', 'tree-top']);
  const treeStack = new Map<string, Cyl>(), treeTop = new Map<Cyl, number>();
  for (const o of map.obstacles) {
    if (o.kind !== 'cyl' || !treeTags.has(o.tag)) continue;
    const k = o.x.toFixed(2) + ',' + o.z.toFixed(2), cur = treeStack.get(k);
    if (!cur || o.y0 < cur.y0) { treeStack.set(k, o); treeTop.set(o, Math.max(o.h, cur ? treeTop.get(cur)! : 0)); if (cur) treeTop.delete(cur); }
    else treeTop.set(cur, Math.max(treeTop.get(cur)!, o.h));
  }
  const byTag = new Map<string, number>();
  let lastTag = '', lastT = 0;
  for (const o of map.obstacles) {
    if (structures.handled.has(o)) continue;
    if (lastTag) byTag.set(lastTag, (byTag.get(lastTag) ?? 0) + B.tris - lastT);
    lastTag = o.tag; lastT = B.tris;
    if (o.kind === 'cyl' && treeTags.has(o.tag) && !treeTop.has(o)) continue;
    if (o.tag === 'cairn') continue; // drawn with the summit marker
    const base = (o as { base?: number }).base ?? 0, h = (treeTop.get(o as Cyl) ?? o.h) - base;
    if (o.kind === 'box') {
      const b = o as Box;
      const M = T(b.x, base, b.z, b.yaw);
      const K = new Kit(B, M, CUT);
      switch (b.tag) {
        case 'stall': stall(ctx, new Kit(B, mul(M, T(0, 0, 0, faceToCentre(b, b.yaw, false))), CUT), b.hw, b.hd, h, stallN++); break;
        case 'house': {
          // the old solid house of the small square
          const turn = faceToCentre(b, b.yaw, true), side = Math.abs(Math.sin(turn)) > 0.5;
          const w = side ? b.hd * 2 : b.hw * 2, d = side ? b.hw * 2 : b.hd * 2;
          house(ctx, new Kit(B, mul(M, T(0, 0, 0, turn)), CUT), w, d, h, {
            storeys: 2, facade: [0xa1452f, 0x3f6a6a, 0xc98e4c, 0x6c4a6e][Math.abs(Math.round(b.x * 3 + b.z)) % 4], trim: 0xf3ead8, roof: 0x5a2a22, door: 0x2a4a2e, shutter: 0x2a5a3a,
            lit: 0.85, detail: 2, lights: true, style: b.x > 0 ? 'timber' : 'plain', roofH: 1.35, ov: 0.22,
          });
          break;
        }
        case 'fort': {
          const along = b.hd > b.hw;
          const KF = new Kit(B, mul(M, T(0, 0, 0, along ? Math.PI / 2 : 0)), CUT);
          const len = (along ? b.hd : b.hw) * 2, th = (along ? b.hw : b.hd) * 2;
          snowWallInto(KF, len, th, h, ctx.R);
          // a pennant in the colour of the nearer base at the outer end
          const team = Math.hypot(b.x - map.home[0].x, b.z - map.home[0].z) < Math.hypot(b.x - map.home[1].x, b.z - map.home[1].z) ? 0 : 1;
          const endSign = (along ? -Math.sign(b.z - map.home[team].z) : 1) || 1;
          const sx = endSign * (len / 2 - 0.18);
          KF.cyl('std', G.cyl6, sx, h - 0.1, 0, h + 0.95, 0.025, P.woodDark);
          addCloth(ctx, mul(KF.M, T(sx, h + 0.92, 0, team ? 0 : Math.PI)), 0.6, 0.36, team, 'pennant', 0.06);
          for (let i = 0; i < 3; i++) KF.ball('snow', G.ico1, -sx + (i - 1) * 0.2, h + 0.1, 0, 0.11, P.snow);
          KF.ball('snow', G.ico1, -sx, h + 0.27, 0, 0.11, P.snow);
          break;
        }
        case 'rock': boulder(new Kit(B, T(b.x, base - 0.25, b.z, b.yaw), CUT), b.hw, b.hd, h + 0.25, b.x * 1.7 + b.z); break;
        case 'ice': iceBlock(K, b.hw, b.hd, h, b.x * 1.3 + b.z); break;
        case 'snowman': buildProp(ctx, new Kit(B, mul(M, T(0, 0, 0, faceToCentre(b, b.yaw, true))), CUT), b.tag, { hw: b.hw, hd: b.hd, h, y0: b.y0, r: 0 }); break;
        default: {
          if (buildProp(ctx, K, b.tag, { hw: b.hw, hd: b.hd, h, y0: b.y0, r: 0 })) break;
          // crates: tall ones are a stack
          const n = Math.max(1, Math.round(h / 0.9)), ch = h / n;
          for (let i = 0; i < n; i++) {
            const gift = plaza && b.tag === 'crate' && n === 1 && crateN++ % 3 !== 1;
            const KC = new Kit(B, mul(M, T(0, i * ch, 0, i ? (i % 2 ? 0.06 : -0.05) : 0, i ? 0.97 : 1, 1, i ? 0.97 : 1)), CUT);
            if (b.hd > b.hw * 1.6 || b.hw > b.hd * 1.6) {
              const along = b.hd > b.hw, L = (along ? b.hd : b.hw), hw2 = along ? b.hw : L / 2, hd2 = along ? L / 2 : b.hd;
              for (const s of [-1, 1]) crate(ctx, KC.sub(T(along ? 0 : s * L / 2, 0, along ? s * L / 2 : 0)), hw2, hd2, ch * (s > 0 ? 1 : 0.97), false, i === n - 1);
            } else crate(ctx, KC, b.hw, b.hd, ch, gift, i === n - 1);
          }
        }
      }
    } else {
      const c = o as Cyl;
      const K = new Kit(B, T(c.x, base, c.z), CUT);
      switch (c.tag) {
        case 'lamp': lampPost(ctx, K, h, 10 - Math.abs(c.z) * 0.1 + Math.abs(c.x) * 0.2, true); break;
        case 'tree': case 'tree-top': bigTree(ctx, K); break;
        case 'pine': case 'pine-top': {
          const ph = h * 1.12, rad = c.r * 1.25; // the lowest boughs reach a hand's width past the trunk's collision, never a body's
          const low = 0.09;
          pine(ctx, K.sub(T(0, -0.2, 0)), ph + 0.2, rad, 14, c.x * 3.3 + c.z, low, 0.5);
          for (let i = 0; i < (mobile ? 20 : 46); i++) {
            const t = i / (mobile ? 20 : 46), y = ph * 0.14 + t * ph * 0.76, a = t * Math.PI * 2 * 4 + c.x;
            const tier = Math.max(0, Math.min(3, Math.floor(((y - ph * low) / (ph * (0.82 - low))) * 4))), tt = tier / 4, yb = ph * low + tt * ph * (0.82 - low), Hh = ph * 0.42 * (1 - tt * 0.25), R0 = rad * (1 - tt * 0.5);
            const rr = Math.max(0.2, R0 * (1 - (y - yb) / Hh)) + 0.06;
            K.ball('glow', G.oct, Math.cos(a) * rr, y - 0.05, Math.sin(a) * rr, 0.05, i % 3 ? WARM_BULB : BULBS[(i / 3) % BULBS.length | 0], 0.5);
          }
          ctx.halos.push({ p: K.pt(0, ph * 0.5, 0), size: 6, c: hdr(0.12, 0.08, 0.03) });
          break;
        }
        default: buildProp(ctx, K, c.tag, { hw: c.r, hd: c.r, h, y0: c.y0, r: c.r }) || buildProp(ctx, K, 'barrel', { hw: c.r, hd: c.r, h, y0: 0, r: c.r });
      }
    }
  }

  if (lastTag) byTag.set(lastTag, (byTag.get(lastTag) ?? 0) + B.tris - lastT);
  mark('obstacles');
  // ---------------- piles, home zones, summits ----------------
  const decals = new Decals(gy);
  const pileC = hdr(0.45, 0.95, 1.3), pileFill = hdr(0.6, 0.85, 1.0);
  map.piles.forEach((p, i) => {
    const mg = moundGeo(p.r * 0.86, 0.24, i * 2.7, mobile); mg.translate(p.x, 0, p.z);
    B.add('snow', conform(mg, gy), null, P.snow);
    const R = rng(300 + i);
    // packed snowballs on the mound: round on every device (the pile is the first thing a player looks at), fewer on phones
    const nb = mobile ? 5 : 7;
    for (let k = 0; k < nb; k++) {
      const a = (k / nb) * Math.PI * 2 + R.range(0, 0.6), rr = k ? p.r * R.range(0.18, 0.45) : 0, sr = R.range(0.1, 0.14);
      const y = 0.24 * Math.pow(Math.max(0, 1 - (rr / (p.r * 0.86)) ** 2), 1.3), x = p.x + Math.cos(a) * rr, z = p.z + Math.sin(a) * rr;
      B.add('snow', G.ico1, T(x, gy(x, z) + y + sr * 0.35, z, 0, sr), 0xffffff);
    }
    decals.ring(p.x, p.z, p.r * 0.55, p.r, pileFill, 0.0, pileFill, 0.28, 48);
    decals.ring(p.x, p.z, p.r - 0.06, p.r + 0.08, pileC, 0.95, pileC, 0.95, 48);
    decals.dashes(p.x, p.z, p.r + 0.22, p.r + 0.3, 14, 0.5, pileC, 0.6, i);
  });
  for (let team = 0; team < 2; team++) {
    const h = map.home[team], tc = new THREE.Color(TEAM_HEX[team]), bright = tc.clone().multiplyScalar(2.2);
    decals.ring(h.x, h.z, 0, 2.45, tc, 0.12, tc, 0.32, 64);
    decals.ring(h.x, h.z, 2.42, 2.6, bright, 0.95, bright, 0.95, 72);
    decals.dashes(h.x, h.z, 2.78, 2.9, 24, 0.55, bright, 0.7);
    decals.ring(h.x, h.z, 0.95, 1.05, hdr(1.6, 1.25, 0.6), 0.55, hdr(1.6, 1.25, 0.6), 0.55, 48);
  }
  // trails up the hills worth climbing (drawn by the ground shader) and a ring of trodden snow on each summit
  const paths: number[][] = [], summits: number[][] = [];
  for (const h of map.hills) {
    if (h.h < 1.4) continue;
    const d = Math.hypot(h.x, h.z) || 1, ux = -h.x / d, uz = -h.z / d, r = Math.min(h.rx, h.rz);
    paths.push([h.x + ux * r * 1.1, h.z + uz * r * 1.1, h.x + ux * r * 0.1, h.z + uz * r * 0.1, h.h >= 3 ? 1 : 0]);
    summits.push([h.x, h.z, 1.15, 0.35]);
    if (h.h >= 3) summitMarks(ctx, h, ux, uz, r);
  }
  for (let team = 0; team < 2; team++) {
    const h = map.home[team];
    const near = map.lanes.slice().sort((a, b) => Math.hypot(a[0] - h.x, a[1] - h.z) - Math.hypot(b[0] - h.x, b[1] - h.z)).slice(0, 2);
    for (const l of near) paths.push([h.x, h.z, l[0], l[1]]);
  }

  if (!plaza) {
    const nearSeg = (x: number, z: number, s: number[]) => { const dx = s[2] - s[0], dz = s[3] - s[1], L2 = dx * dx + dz * dz || 1, t = THREE.MathUtils.clamp(((x - s[0]) * dx + (z - s[1]) * dz) / L2, 0, 1); return Math.hypot(x - s[0] - dx * t, z - s[1] - dz * t); };
    outcrops(ctx, (x, z, r) => map.obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < r + (o.kind === 'cyl' ? o.r : Math.hypot(o.hw, o.hd)) + 0.4)
      || map.piles.some((p) => Math.hypot(p.x - x, p.z - z) < r + p.r + 0.5) || paths.some((s) => nearSeg(x, z, s) < r + 1.0)
      || map.home.some((h) => Math.hypot(h.x - x, h.z - z) < r + 3.5) || map.hills.some((h) => h.h >= 1.4 && Math.hypot(h.x - x, h.z - z) < r + 2.2), terrain.rockAt);
  }
  // dead reeds in clumps along the lake shore (thin enough to walk through), clear of everything else
  if (!plaza && map.ice.length) {
    const R = rng(77), K0 = new Kit(B, new THREE.Matrix4());
    let n = 0;
    for (let i = 0; i < 1400 && n < (mobile ? 14 : 40); i++) {
      const x = R.range(-map.hx + 1, map.hx - 1), z = R.range(-map.hz + 1, map.hz - 1), s = terrain.shore(x, z);
      if (s > -0.25 || s < -1.1) continue;
      if (map.obstacles.some((o) => o.kind === 'cyl' ? Math.hypot(o.x - x, o.z - z) < o.r + 0.6 : Math.abs(o.x - x) < o.hw + 0.6 && Math.abs(o.z - z) < o.hd + 0.6)) continue;
      if (map.piles.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + 0.8) || map.home.some((h) => Math.hypot(h.x - x, h.z - z) < 4)) continue;
      n++;
      const K = K0.sub(T(x, gy(x, z) - 0.03, z, R.range(0, 6)));
      const m = R.int(5, 9);
      for (let k = 0; k < m; k++) {
        const a = R.range(0, Math.PI * 2), rr = R.range(0, 0.22), h = R.range(0.35, 0.8);
        K.g('std', G.cone6, T(Math.cos(a) * rr, h / 2, Math.sin(a) * rr, a, 0.018, h, 0.018, R.range(-0.18, 0.18), R.range(-0.18, 0.18)), R.chance(0.3) ? 0x8a7348 : 0x6a5634);
        if (R.chance(0.4)) K.g('std', G.cyl6, T(Math.cos(a) * rr * 1.1, h * 0.8, Math.sin(a) * rr * 1.1, 0, 0.026, 0.1, 0.026), 0x4a3422);
      }
      // a little drifted snow at the foot of the clump: flattened lumps sunk into the bank, each set on the ground
      // under its own centre so none of them floats on the low side of the slope
      const nl = R.int(2, 3);
      for (let k = 0; k < nl; k++) {
        const a = R.range(0, Math.PI * 2), rr = R.range(0.05, 0.2), lx = x + Math.cos(a) * rr, lz = z + Math.sin(a) * rr, sr = R.range(0.16, 0.26);
        B.add('snow', G.ico1, T(lx, gy(lx, lz) - sr * 0.25 * 0.6, lz, R.range(0, 6), sr, sr * 0.25, sr * R.range(0.7, 1)), P.snow);
      }
    }
  }

  mark('piles-reeds');
  // ---------------- surroundings ----------------
  fenceAndBanks(ctx); mark('fence-banks');
  if (plaza && map.ice.length) { canalQuay(ctx); mark('quay'); }
  teamDressing(ctx); mark('team');
  if (plaza) plazaSurroundings(ctx); else lakeSurroundings(ctx);
  mark('surroundings');
  if (map.id === 'plaza') plazaFestoons(ctx);
  mark('festoons');
  if ((globalThis as { __arenaProfile?: boolean }).__arenaProfile) console.log('arena-profile ' + prof.map(([k, v], i) => k + ' ' + Math.round(v - (i ? prof[i - 1][1] : 0))).join(', ') + ' | ' + [...byTag].map(([k, v]) => k + ' ' + v).join(', '));

  // ---------------- merge batches into meshes ----------------
  const mats: Record<BK, THREE.Material> = {
    std: own(stdMaterial({}, 'arena-std', 0.16, fxU)),
    snow: own(snowMaterial(fxU)),
    gloss: own(stdMaterial({ roughness: 0.22, metalness: 0.45, envMap: env, envMapIntensity: 1.3 }, 'arena-gloss', 0.1, fxU)),
    glow: own(glowMaterial(uTime, fxU)),
  };
  for (const [key, list] of B.parts) {
    const [bk, region] = key.split('|') as [BK, string];
    const g = mergeGeometries(list); for (const x of list) x.dispose();
    if (!g) continue;
    g.computeBoundingSphere(); g.computeBoundingBox();
    const mesh = new THREE.Mesh(own(g), mats[bk]);
    mesh.name = key;
    // on phones only the main bucket casts: snow caps and metal trim add triangles to the shadow pass, not silhouette
    mesh.castShadow = region === 'in' && (mobile ? bk === 'std' : bk !== 'glow');
    mesh.receiveShadow = bk !== 'glow';
    group.add(mesh);
  }

  // ground
  const tree = map.obstacles.find((o) => o.tag === 'tree') ?? null;
  const inB = (p: number[]) => (Math.abs(p[0]) < map.hx && Math.abs(p[1]) < map.hz ? 0 : 1000);
  const ground = new THREE.Mesh(terrain.ground, own(groundMaterial(map, ctx.pools.filter((p) => p[3] > 0).sort((a, b) => inB(a) + Math.hypot(a[0], a[1]) - inB(b) - Math.hypot(b[0], b[1])), plaza, tree, plaza ? 0.35 : 1, paths, summits)));
  ground.receiveShadow = true; ground.castShadow = !mobile && map.hills.length > 0; ground.name = 'ground'; group.add(ground);
  // frozen water
  if (terrain.ice) {
    // the ice reflects a sky with a moon its real size: the big soft moon of the shared env map (it gives the baubles
    // their glint) would spread into a white disc on a surface this smooth
    const iceEnv = own(makeEnvTexture(5));
    const m = new THREE.Mesh(own(terrain.ice), own(iceMaterial(iceEnv, plaza))); m.receiveShadow = true; m.name = 'ice'; group.add(m);
  }

  // decals
  if (decals.geos.length) {
    const g = own(mergeGeometries(decals.geos)); for (const x of decals.geos) x.dispose();
    const m = new THREE.Mesh(g, own(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })));
    m.renderOrder = 1; m.name = 'decals'; group.add(m);
  }
  // wires of the string lights
  if (ctx.wires.length) {
    const g = own(new THREE.BufferGeometry().setFromPoints(ctx.wires));
    const l = new THREE.LineSegments(g, own(new THREE.LineBasicMaterial({ color: 0x0d0f14 }))); l.name = 'wires'; group.add(l);
  }
  // flags
  const flagTex = own(makeFlagTexture());
  if (ctx.flags.length) {
    const g = own(mergeGeometries(ctx.flags)); for (const x of ctx.flags) x.dispose();
    const m = new THREE.Mesh(g, own(flagMaterial(flagTex, uTime))); m.castShadow = false; m.receiveShadow = true; m.name = 'flags'; group.add(m);
  }
  // halos and fire
  const fogDensity = mobile ? 0.0125 : 0.0115;
  const halos = makeHalos(ctx.halos, uTime, fogDensity); own(halos.geometry); own(halos.material as THREE.Material); group.add(halos);
  if (ctx.fires.length) { const f = makeFlames(ctx.fires, uTime); own(f.geometry); own(f.material as THREE.Material); group.add(f); }

  // ---------------- lights ----------------
  const hemi = new THREE.HemisphereLight(0x7f95d6, 0x4a4f78, 0.85); // the ground colour is moonlight thrown back up by the snow
  const moonDir = new THREE.Vector3(-0.35, 0.42, 0.84).normalize();
  const moon = new THREE.DirectionalLight(0xb4c8ff, 1.35);
  moon.position.copy(moonDir).multiplyScalar(80);
  moon.target.position.set(0, 0, 0);
  moon.castShadow = true;
  const sm = mobile ? 1024 : 2048;
  moon.shadow.mapSize.set(sm, sm);
  {
    // fit the orthographic shadow camera round the arena as seen from the moon
    const up = new THREE.Vector3(0, 1, 0), r = new THREE.Vector3().crossVectors(up, moonDir).normalize(), u = new THREE.Vector3().crossVectors(moonDir, r);
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, d0 = 1e9, d1 = -1e9;
    const ex = map.hx + 2, ez = map.hz + 2;
    for (const cx of [-ex, ex]) for (const cy of [-0.5, 12]) for (const cz of [-ez, ez]) {
      const p = new THREE.Vector3(cx, cy, cz);
      x0 = Math.min(x0, p.dot(r)); x1 = Math.max(x1, p.dot(r)); y0 = Math.min(y0, p.dot(u)); y1 = Math.max(y1, p.dot(u));
      const dd = 80 - p.dot(moonDir); d0 = Math.min(d0, dd); d1 = Math.max(d1, dd);
    }
    Object.assign(moon.shadow.camera, { left: x0, right: x1, bottom: y0, top: y1, near: Math.max(0.5, d0 - 5), far: d1 + 5 });
    moon.shadow.camera.updateProjectionMatrix();
  }
  moon.shadow.bias = -0.0004; moon.shadow.normalBias = 0.045;
  group.add(hemi, moon, moon.target);
  // the mountain backdrop (its own haze instead of the scene fog)
  const mtn = buildMountains({ mobile, seed: map.id === 'lake' ? 31 : map.id === 'plaza' ? 17 : 5, moon: moonDir, fog: FOG_HEX });
  own(mtn.geometry); own(mtn.material as THREE.Material); group.add(mtn);
  // point lights: the most important lamps only
  const maxPoint = mobile ? 2 : 5;
  const sorted = ctx.lampLights.slice().sort((a, b) => b.prio - a.prio);
  let nPoint = Math.min(maxPoint, sorted.length);
  while (nPoint > 0 && nPoint < sorted.length && Math.abs(sorted[nPoint].prio - sorted[nPoint - 1].prio) < 1e-6) nPoint--; // keep mirrored pairs together
  const chosen = sorted.slice(0, nPoint);
  const points = chosen.map((l) => {
    const pl = new THREE.PointLight(l.color, l.intensity * (mobile ? 1.2 : 1), l.dist, 2);
    pl.position.copy(l.p); group.add(pl);
    return { pl, base: pl.intensity, fire: l.prio === 90 };
  });
  // one more light lives in whichever building the local player is in (see setView)
  const room = new THREE.PointLight(0xffb070, 0, 9, 0); room.name = 'room-light'; group.add(room);
  let roomTarget = 0;
  const ROOM_LIGHT = 1.9;

  // ---------------- fog ----------------
  const prevFog = scene.fog, prevBg = scene.background;
  scene.fog = new THREE.FogExp2(FOG_HEX, fogDensity);
  if (!scene.background) scene.background = new THREE.Color(FOG_HEX);

  // ---------------- sacks ----------------
  const sacks = [0, 1].map((t) => {
    const s = makeSack(t, env, uTime);
    s.position.set(map.home[t].x, gy(map.home[t].x, map.home[t].z), map.home[t].z);
    group.add(s);
    return s;
  }) as unknown as [THREE.Object3D, THREE.Object3D];

  // ---------------- player snow walls ----------------
  const wallGeos: THREE.BufferGeometry[] = [];
  const wallMats = new Map<number, { m: THREE.Material; dm: THREE.Material }>();
  let wallN = 0;
  const matForHp = (hp: number) => {
    const q = Math.round(THREE.MathUtils.clamp(hp, 0, 1) * 16);
    let e = wallMats.get(q);
    if (!e) { e = wallMaterials({ value: q / 16 }); wallMats.set(q, e); }
    return e;
  };
  const makeWall = () => {
    const v = wallN++ % 3;
    if (!wallGeos[v]) wallGeos[v] = buildWallGeometry(900 + v * 17);
    const e = matForHp(1);
    const mesh = new THREE.Mesh(wallGeos[v], e.m);
    mesh.customDepthMaterial = e.dm as THREE.MeshDepthMaterial;
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.name = 'snow-wall';
    mesh.userData.hp = 1;
    return mesh;
  };
  const setWallDamage = (o: THREE.Object3D, hp01: number) => {
    o.traverse((c) => {
      if (c.name !== 'snow-wall') return;
      const e = matForHp(hp01);
      (c as THREE.Mesh).material = e.m; (c as THREE.Mesh).customDepthMaterial = e.dm as THREE.MeshDepthMaterial;
      c.userData.hp = hp01;
    });
  };

  // ---------------- the cut-away ----------------
  const cutTarget = new Float32Array(CUT_SLOTS);
  let cutSnap = true, coneTarget = 0;
  // the see-through cone only opens when something built stands between the camera and the player
  const coneBoxes = [...structures.handled].filter((o): o is Box => o.kind === 'box');
  const occluded = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => {
    const dx = bx - ax, dy = by - ay, dz = bz - az, L = Math.hypot(dx, dy, dz);
    if (L < 0.6) return false;
    const tEnd = 1 - 0.45 / L;
    for (const b of coneBoxes) {
      let t0 = 0, t1 = tEnd;
      const slab = (p: number, d: number, lo: number, hi: number) => {
        if (Math.abs(d) < 1e-6) { if (p < lo || p > hi) t1 = -1; return; }
        const u = (lo - p) / d, v = (hi - p) / d; t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v));
      };
      slab(ax, dx, b.x - b.hw, b.x + b.hw); if (t1 < t0) continue;
      slab(ay, dy, b.y0, b.h); if (t1 < t0) continue;
      slab(az, dz, b.z - b.hd, b.z + b.hd); if (t1 < t0) continue;
      return true;
    }
    return false;
  };
  /** does the segment from a to (bx, by, bz) pass through the axis-aligned box? */
  const segBox = (a: THREE.Vector3, bx: number, by: number, bz: number, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => {
    let t0 = 0, t1 = 1;
    for (const [p, q, lo, hi] of [[a.x, bx, x0, x1], [a.y, by, y0, y1], [a.z, bz, z0, z1]]) {
      const d = q - p;
      if (Math.abs(d) < 1e-6) { if (p < lo || p > hi) return false; continue; }
      const u = (lo - p) / d, v = (hi - p) / d; t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v));
      if (t1 < t0) return false;
    }
    return true;
  };
  const setView = (player: { x: number; y: number; z: number } | null, cam: THREE.Vector3) => {
    cutTarget.fill(0); roomTarget = 0; coneTarget = 0;
    if (!player) { fxU.uCutP.value.w = 0; return; }
    const cy = player.y + 0.95;
    fxU.uCutP.value.set(player.x, cy, player.z, fxU.uCutP.value.w);
    if (occluded(cam.x, cam.y, cam.z, player.x, cy, player.z)) coneTarget = 1;
    for (const h of structures.houses) {
      if (player.x < h.x0 || player.x > h.x1 || player.z < h.z0 || player.z > h.z1 || player.y > h.H - 0.3) continue;
      // does the line from the camera to the player pass down through a horizontal slab at height y, within the rect?
      const through = (y: number, x0: number, x1: number, z0: number, z1: number, m: number) => {
        if (cam.y <= y || cy >= y) return false;
        const t = (cam.y - y) / (cam.y - cy), x = cam.x + (player.x - cam.x) * t, z = cam.z + (player.z - cam.z) * t;
        return x > x0 - m && x < x1 + m && z > z0 - m && z < z1 + m;
      };
      const underFloor = !!h.floorRect && player.y < h.floorY - 0.4 && player.x > h.floorRect.x0 && player.x < h.floorRect.x1 && player.z > h.floorRect.z0 && player.z < h.floorRect.z1;
      // the roof goes when the line of sight crosses its drawn volume (a pitched roof stands well above its slab)
      if (h.roof !== 'none' && (through(h.H, h.x0, h.x1, h.z0, h.z1, h.eaves + 0.05) || segBox(cam, player.x, cy, player.z, h.x0 - h.eaves, h.x1 + h.eaves, h.H, h.roofTop, h.z0 - h.eaves, h.z1 + h.eaves))) cutTarget[h.roofSlot] = 1;
      if (h.floorRect && through(h.floorY, h.floorRect.x0, h.floorRect.x1, h.floorRect.z0, h.floorRect.z1, 0.05)) cutTarget[h.floorSlot] = 1;
      // park the room light at this building's lantern (the upper one when the player is upstairs or beside a loft)
      const upper = !underFloor && !!h.lampUp && (h.floorY === Infinity || player.y > h.floorY - 0.4 || !h.floorRect);
      const lp = upper ? h.lampUp! : h.lamp;
      if (roomTarget === 0 || room.position.distanceToSquared(lp) > 0.01) { if (room.intensity < 0.05) room.position.copy(lp); else room.position.lerp(lp, 0.2); }
      room.distance = upper ? h.reachUp : h.reach;
      roomTarget = ROOM_LIGHT;
    }
    cutTarget[0] = 0;
    if (cutSnap) { fxU.uCut.value.set(cutTarget); fxU.uCutP.value.w = coneTarget; room.intensity = roomTarget; cutSnap = false; }
  };

  // ---------------- animation ----------------
  const update = (dt: number, t: number) => {
    uTime.value = t;
    if (!covered) covered = setSnowCover(scene, cover);
    for (const p of points) {
      if (p.fire) p.pl.intensity = p.base * (0.8 + 0.12 * Math.sin(t * 13.1) + 0.08 * Math.sin(t * 23.7 + 1.3));
      else p.pl.intensity = p.base * (0.97 + 0.03 * Math.sin(t * 2.1 + p.pl.position.x));
    }
    const k = Math.min(1, dt * 9), cut = fxU.uCut.value;
    for (let i = 1; i < CUT_SLOTS; i++) { const d = cutTarget[i] - cut[i]; cut[i] = Math.abs(d) < 0.01 ? cutTarget[i] : cut[i] + d * k; }
    room.intensity += (roomTarget - room.intensity) * Math.min(1, dt * 6);
    const cw = fxU.uCutP.value; cw.w += (coneTarget - cw.w) * Math.min(1, dt * 10); if (Math.abs(coneTarget - cw.w) < 0.01) cw.w = coneTarget;
  };

  // ---------------- no snowfall indoors ----------------
  // every roofed building (and the pitched roof's eaves), up to the top of its roof; the sky may be built after the
  // arena, so this is retried from update until the snowfall exists
  const cover = structures.houses.filter((h) => h.roof !== 'none').map((h) => ({ x0: h.x0 - h.eaves, z0: h.z0 - h.eaves, x1: h.x1 + h.eaves, z1: h.z1 + h.eaves, y: h.roof === 'flat' ? h.H + 0.3 : h.roofTop }));
  let covered = setSnowCover(scene, cover);

  const dispose = () => {
    setSnowCover(scene, []);
    scene.remove(group);
    for (const d of disposables) d.dispose();
    for (const s of sacks) s.traverse((c) => {
      const m = c as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      if (m.material) (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => x.dispose());
    });
    for (const g of wallGeos) g?.dispose();
    for (const e of wallMats.values()) { e.m.dispose(); e.dm.dispose(); }
    moon.shadow.map?.dispose();
    if (scene.fog && scene.fog instanceof THREE.FogExp2 && scene.fog.color.getHex() === FOG_HEX) scene.fog = prevFog;
    if (scene.background instanceof THREE.Color && scene.background.getHex() === FOG_HEX) scene.background = prevBg;
  };

  return { group, sacks, makeWall, setWallDamage, update, dispose, setView, heightAt: gy, houses: structures.houses };
}
