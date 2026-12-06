// Loose things on the maps: hay bales, a cart, wells, the stage, the pavilion roof, hedges, the big snowman, boats
// frozen into the ice, woodpiles, sleighs, benches, the bonfire, barrels and posts. Each model fills its collision
// shape (local frame: x in [-hw, hw], z in [-hd, hd], y in [0, h]) so that what looks solid is solid.
import * as THREE from 'three';
import { T, G, P, MAT, lerpC, hdr, torus, strand, BULBS, STAR } from './arenakit.ts';
import type { Ctx, Kit } from './arenakit.ts';

const GIFTS = [0xc4161c, 0x1f7a45, 0x2a5aa8, 0xd9a42a, 0x7a3a8a];

function hay(ctx: Ctx, K: Kit, hw: number, hd: number, h: number) {
  const n = Math.max(1, Math.round(h / 0.8)), bh = h / n, KH = K.w({ mat: MAT.hay });
  for (let i = 0; i < n; i++) {
    KH.rbox('std', 0, i * bh + bh / 2, 0, hw * 2 - 0.02, bh - 0.02, hd * 2 - 0.02, 0.07, i % 2 ? 0xc79c3c : 0xd2aa48, 0, 0, 0, 2);
    for (const s of [-0.45, 0.45]) K.box('std', s * hw, i * bh + bh / 2, 0, 0.05, bh - 0.01, hd * 2 + 0.005, 0x6a4a22);
  }
  K.rbox('snow', hw * 0.1, h + 0.02, -hd * 0.08, hw * 1.6, 0.09, hd * 1.6, 0.04, P.snow);
}

function cart(ctx: Ctx, K: Kit, hw: number, hd: number, h: number) {
  const bed = 0.5, wz = hd - 0.07;
  // wheels inside the footprint, the bed between them
  for (const sx of [-0.55, 0.55]) for (const sz of [-1, 1]) {
    K.g('std', G.cyl12, T(sx * hw, 0.42, sz * wz, 0, 0.42, 0.09, 0.42, Math.PI / 2), P.woodDark);
    K.g('std', G.cyl8, T(sx * hw, 0.42, sz * (wz + 0.02), 0, 0.1, 0.1, 0.1, Math.PI / 2), P.iron);
    for (let i = 0; i < 4; i++) K.box('std', sx * hw, 0.42, sz * (wz + 0.035), 0.74, 0.05, 0.02, P.wood, 0, 0, (i * Math.PI) / 4);
  }
  const KP = K.w({ mat: MAT.planks });
  K.box('std', 0, bed, 0, hw * 2, 0.1, hd * 2 - 0.34, P.woodDark);
  for (const sz of [-1, 1]) KP.box('std', 0, bed + 0.28, sz * (hd - 0.2), hw * 2, 0.5, 0.06, P.wood);
  for (const sx of [-1, 1]) KP.box('std', sx * (hw - 0.03), bed + 0.28, 0, 0.06, 0.5, hd * 2 - 0.36, P.wood);
  // loaded with sacks and gifts up to the top
  const R = ctx.R;
  for (let i = 0; i < 5; i++) {
    const x = -hw + 0.35 + i * ((hw * 2 - 0.7) / 4), s = R.range(0.34, 0.44);
    K.rbox('std', x, bed + 0.05 + (h - bed - 0.08) / 2, R.range(-0.12, 0.12), s, h - bed - 0.1, hd * 2 - 0.5, 0.08, i % 2 ? 0xb89a6a : R.pick(GIFTS), R.range(-0.15, 0.15));
  }
  K.rbox('snow', 0, h - 0.01, 0, hw * 2 - 0.3, 0.1, hd * 2 - 0.6, 0.045, P.snow);
  // the shafts rest on the ground inside the footprint
  K.box('std', 0, 0.2, 0, hw * 2 - 0.1, 0.06, 0.08, P.woodDark);
}

function well(ctx: Ctx, K: Kit, r: number, h: number) {
  K.w({ mat: MAT.stone }).cyl('std', G.cyl20, 0, -0.2, 0, h - 0.14, r, 0x7f7b84);
  K.cyl('std', G.cyl20, 0, h - 0.14, 0, h - 0.08, r + 0.02, 0x5d5964);
  K.w({ mat: MAT.floor }).cyl('std', G.cyl20, 0, h - 0.08, 0, h, r - 0.06, P.wood);
  K.box('std', 0, h + 0.005, 0, 0.09, 0.03, r * 1.7, P.iron); K.box('std', 0, h + 0.005, 0, r * 1.7, 0.03, 0.09, P.iron);
  K.g('snow', G.sph, T(r * 0.15, h, -r * 0.1, 0, r * 0.72, 0.12, r * 0.66), P.snow);
  K.g('gloss', torus(0.13, 0.03, 6, 12), T(-r * 0.5, h + 0.04, r * 0.45, 0, 1, 1, 1, Math.PI / 2), P.iron);
}

function stage(ctx: Ctx, K: Kit, hw: number, hd: number, h: number) {
  const skirt = { c: 0x8c1d22, mat: MAT.planks };
  K.faces('std', -hw, hw, -0.2, h, -hd, hd, { px: skirt, nx: skirt, pz: skirt, nz: skirt, py: { c: 0x9a7248, mat: MAT.snowyFloor } });
  // gold trim under the lip and a row of bulbs round the edge
  for (const s of [-1, 1]) { K.box('gloss', 0, h - 0.07, s * (hd + 0.012), hw * 2 + 0.04, 0.08, 0.025, P.gold); K.box('gloss', s * (hw + 0.012), h - 0.07, 0, 0.025, 0.08, hd * 2 + 0.04, P.gold); }
  for (const s of [-1, 1]) {
    strand(ctx, K.pt(-hw, h - 0.2, s * (hd + 0.04)), K.pt(hw, h - 0.2, s * (hd + 0.04)), 0.12, 0.3, BULBS, 0.04, 0.6);
    strand(ctx, K.pt(s * (hw + 0.04), h - 0.2, -hd), K.pt(s * (hw + 0.04), h - 0.2, hd), 0.12, 0.3, BULBS, 0.04, 0.6);
  }
  // a painted star on the boards
  K.g('gloss', STAR, T(0, h + 0.004, 0, 0, 0.9, 0.9, 0.02, -Math.PI / 2), P.gold);
  ctx.pools.push([K.pt(0, 0, 0).x, K.pt(0, 0, 0).z, 4.2, 0.5]);
}

function canopy(ctx: Ctx, K: Kit, hw: number, hd: number, y0: number, h: number) {
  const beam = { c: P.woodDark }, under = { c: 0x8c6a44, mat: MAT.floor, lit: 0.35 };
  K.faces('std', -hw, hw, y0, h, -hd, hd, { px: beam, nx: beam, pz: beam, nz: beam, ny: under });
  K.faces('snow', -hw, hw, y0, h, -hd, hd, { py: { c: P.snow } });
  K.rbox('snow', 0, h + 0.04, 0, hw * 2 - 0.3, 0.12, hd * 2 - 0.3, 0.06, P.snow);
  // a scalloped valance and bulbs under the edge, a lantern in the middle
  const n = 9;
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
    const u = -hw + ((i + 0.5) * hw * 2) / n, c = i % 2 ? 0xf3ead8 : 0xb3212a;
    K.g('std', G.halfDisc, T(u, y0, s * (hd - 0.02), 0, hw / n, 0.22, 0.03), c);
    K.g('std', G.halfDisc, T(s * (hw - 0.02), y0, u, Math.PI / 2, hd / n, 0.22, 0.03), c);
  }
  for (const s of [-1, 1]) {
    strand(ctx, K.pt(-hw + 0.1, y0 - 0.05, s * (hd - 0.15)), K.pt(hw - 0.1, y0 - 0.05, s * (hd - 0.15)), 0.18, 0.3, null, 0.04, 0.5);
    strand(ctx, K.pt(s * (hw - 0.15), y0 - 0.05, -hd + 0.1), K.pt(s * (hw - 0.15), y0 - 0.05, hd - 0.1), 0.18, 0.3, null, 0.04, 0.5);
  }
  K.bx('std', -0.012, 0.012, y0 - 0.3, y0, -0.012, 0.012, P.iron);
  K.cyl('glow', G.cyl6, 0, y0 - 0.5, 0, y0 - 0.3, 0.1, hdr(1.7, 1.1, 0.5));
  ctx.halos.push({ p: K.pt(0, y0 - 0.4, 0), size: 1.8, c: hdr(1.0, 0.62, 0.28) });
  ctx.pools.push([K.pt(0, 0, 0).x, K.pt(0, 0, 0).z, 3.6, 0.9]);
  ctx.lampLights.push({ p: K.pt(0, y0 - 0.5, 0), prio: 6, color: 0xffb468, intensity: 8, dist: 9 });
}

function hedge(ctx: Ctx, K: Kit, hw: number, hd: number, h: number) {
  const KL = K.w({ mat: MAT.leaf });
  KL.rbox('std', 0, h / 2 - 0.1, 0, hw * 2, h + 0.2, hd * 2, 0.12, 0x1f4a2c, 0, 0, 0, 2);
  K.rbox('snow', 0, h + 0.015, 0, hw * 2 - 0.06, 0.12, hd * 2 - 0.06, 0.055, P.snow);
  // berries of light
  const n = Math.round(hw * 2 / 0.5);
  for (let i = 0; i < n; i++) for (const s of [-1, 1]) K.ball('glow', G.oct, -hw + ((i + 0.5) * hw * 2) / n, h * (0.45 + 0.3 * ((i * 7) % 3) / 2), s * (hd + 0.01), 0.035, BULBS[(i + (s > 0 ? 0 : 3)) % BULBS.length], 0.6);
}

function bigSnowman(ctx: Ctx, K: Kit, hw: number, h: number) {
  const r0 = Math.min(hw, 0.92), r1 = r0 * 0.58, y1 = r0 * 1.42 + r1 * 0.55;
  K.g('snow', G.ico2, T(0, r0 * 0.68, 0, 0, r0, r0 * 0.9, r0), P.snow);
  K.ball('snow', G.ico2, 0, y1, 0, r1, P.snow);
  K.g('std', G.cone8, T(0, y1, r1 + 0.14, 0, 0.08, 0.36, 0.08, Math.PI / 2), 0xe07a1e);
  for (const s of [-1, 1]) K.ball('std', G.ico0, s * r1 * 0.36, y1 + r1 * 0.3, r1 * 0.86, 0.055, 0x111111);
  for (let i = 0; i < 5; i++) { const a = (i - 2) * 0.28; K.ball('std', G.ico0, Math.sin(a) * r1 * 0.5, y1 - r1 * 0.32 - Math.cos(a) * 0.04 + 0.04, r1 * 0.84, 0.035, 0x111111); }
  for (let i = 0; i < 3; i++) K.ball('std', G.ico0, 0, r0 * 0.75 + i * 0.26, r0 * (0.99 - i * 0.07), 0.06, 0x111111);
  K.g('std', torus(r1 * 0.82, 0.11, 6, 18), T(0, y1 - r1 * 0.72, 0, 0, 1, 1, 1, Math.PI / 2), 0xb3212a);
  K.box('std', r1 * 0.5, y1 - r1 * 0.72 - 0.3, r1 * 0.78, 0.2, 0.55, 0.06, 0xb3212a, 0, 0.15, 0.12);
  K.cyl('std', G.cyl12, 0, y1 + r1 * 0.72, 0, y1 + r1 * 0.72 + 0.04, r1 * 0.95, 0x18181c);
  K.cyl('std', G.cyl12, 0, y1 + r1 * 0.72 + 0.04, 0, y1 + r1 * 0.72 + 0.46, r1 * 0.62, 0x18181c);
  K.cyl('std', G.cyl12, 0, y1 + r1 * 0.72 + 0.05, 0, y1 + r1 * 0.72 + 0.15, r1 * 0.635, 0xc4161c);
  void h;
}

function boat(ctx: Ctx, K: Kit, hw: number, hd: number, h: number) {
  // a hull with a blunt stern and a raked bow, decked over with a tarpaulin (so its top really is a place to stand)
  const s = new THREE.Shape(), bow = hw * 0.42;
  s.moveTo(-hw, -hd * 0.82); s.lineTo(hw - bow, -hd); s.quadraticCurveTo(hw - bow * 0.3, -hd * 0.7, hw, 0);
  s.quadraticCurveTo(hw - bow * 0.3, hd * 0.7, hw - bow, hd); s.lineTo(-hw, hd * 0.82); s.closePath();
  const hull = new THREE.ExtrudeGeometry(s, { depth: h - 0.16, bevelEnabled: false, curveSegments: 6 });
  hull.rotateX(-Math.PI / 2); hull.scale(1, 1, -1); // shape y -> world z
  const idx = hull.index; if (idx) { const a = idx.array as Uint16Array; for (let i = 0; i < a.length; i += 3) { const q = a[i + 1]; a[i + 1] = a[i + 2]; a[i + 2] = q; } } else { const p = hull.attributes.position.array as Float32Array; for (let i = 0; i < p.length; i += 9) for (let k = 0; k < 3; k++) { const q = p[i + 3 + k]; p[i + 3 + k] = p[i + 6 + k]; p[i + 6 + k] = q; } }
  hull.deleteAttribute('normal'); hull.deleteAttribute('uv'); hull.computeVertexNormals();
  K.w({ mat: MAT.siding }).g('std', hull, T(0, -0.1, 0), 0x2f5d7a);
  // gunwale strake, tarpaulin and snow
  const top = new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: false, curveSegments: 6 });
  top.rotateX(-Math.PI / 2); top.scale(1.012, 1, -1.02);
  { const p = top.attributes.position.array as Float32Array; for (let i = 0; i < p.length; i += 9) for (let k = 0; k < 3; k++) { const q = p[i + 3 + k]; p[i + 3 + k] = p[i + 6 + k]; p[i + 6 + k] = q; } }
  top.deleteAttribute('normal'); top.deleteAttribute('uv'); top.computeVertexNormals();
  K.g('std', top, T(0, h - 0.27, 0), 0xe6dcc6);
  const cover = new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: false, curveSegments: 6 });
  cover.rotateX(-Math.PI / 2); cover.scale(0.97, 1, -0.95);
  { const p = cover.attributes.position.array as Float32Array; for (let i = 0; i < p.length; i += 9) for (let k = 0; k < 3; k++) { const q = p[i + 3 + k]; p[i + 3 + k] = p[i + 6 + k]; p[i + 6 + k] = q; } }
  cover.deleteAttribute('normal'); cover.deleteAttribute('uv'); cover.computeVertexNormals();
  K.g('std', cover, T(0, h - 0.17, 0), 0x6a7a54);
  K.g('snow', cover, T(-hw * 0.04, h - 0.09, 0, 0, 0.9, 1, 0.86), P.snow);
  // rope lashings over the tarpaulin
  for (const u of [-0.55, -0.1, 0.35]) K.box('std', u * hw, h - 0.115, 0, 0.05, 0.1, hd * 1.93, 0x9a8a6a);
}

function woodpile(ctx: Ctx, K: Kit, hw: number, hd: number, h: number) {
  const R = ctx.R, rows = Math.max(2, Math.round((h - 0.06) / 0.27)), rr = (h - 0.06) / rows / 2, n = Math.max(3, Math.round((hw * 2 - 0.2) / (rr * 2)));
  const step = (hw * 2 - 0.2) / n;
  for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) {
    const x = -hw + 0.1 + (i + 0.5) * step, y = rr + j * rr * 2, c = lerpC(0x7a5232, 0x5a3c26, R.next());
    K.g('std', G.cyl8, T(x, y, R.range(-0.03, 0.03), 0, rr * 0.98, hd * 2 - 0.08, rr * 0.98, Math.PI / 2, 0), c);
    for (const s of [-1, 1]) K.g('std', ctx.mobile ? G.cyl6 : G.cyl8, T(x, y, s * (hd - 0.035 + R.range(-0.03, 0)), 0, rr * 0.8, 0.012, rr * 0.8, Math.PI / 2, 0), 0xc9a878);
  }
  for (const s of [-1, 1]) K.box('std', s * (hw - 0.05), h / 2, 0, 0.1, h, 0.12, P.woodDark);
  K.rbox('snow', 0, h + 0.01, 0, hw * 2 - 0.04, 0.12, hd * 2 - 0.02, 0.055, P.snow);
}

function sleigh(ctx: Ctx, K: Kit, hw: number, hd: number, h: number) {
  const R = ctx.R, red = 0xa81c22;
  // runners
  for (const s of [-1, 1]) {
    K.box('gloss', 0, 0.04, s * (hd - 0.08), hw * 2 - 0.3, 0.06, 0.07, P.gold);
    K.g('gloss', torus(0.28, 0.035, 5, 12, ), T(hw - 0.42, 0.3, s * (hd - 0.08), 0, 1, 1, 1), P.gold);
    for (const u of [-0.5, 0.25]) K.box('gloss', u * hw, 0.2, s * (hd - 0.08), 0.05, 0.3, 0.05, P.gold);
  }
  // body: a tub with a high back and a curled dash
  K.rbox('std', -0.05, 0.62, 0, hw * 2 - 0.5, 0.56, hd * 2 - 0.12, 0.1, red, 0, 0, 0, 2);
  K.rbox('std', -hw + 0.3, 0.86, 0, 0.3, 0.68, hd * 2 - 0.12, 0.1, red, 0, 0, 0, 2);
  K.rbox('std', hw - 0.42, 0.78, 0, 0.26, 0.5, hd * 2 - 0.16, 0.1, red, 0, 0, -0.25, 2);
  for (const s of [-1, 1]) K.box('gloss', -0.05, 0.86, s * (hd - 0.055), hw * 2 - 0.6, 0.05, 0.02, P.gold);
  // the load: gifts and a sack, heaped to the top, snow over it
  for (let i = 0; i < 5; i++) {
    const x = -hw + 0.75 + i * ((hw * 2 - 1.5) / 4), sz = R.range(0.42, 0.56), c = R.pick(GIFTS);
    K.rbox('std', x, 0.9 + (h - 0.96) / 2, R.range(-0.2, 0.2), sz, h - 0.96, sz, 0.04, c, R.range(-0.4, 0.4));
    K.box('gloss', x, 0.9 + (h - 0.96) / 2, 0, 0.09, h - 0.95, hd * 1.0, P.gold);
  }
  K.rbox('snow', -0.05, h - 0.02, 0, hw * 2 - 1.1, 0.1, hd * 2 - 0.5, 0.045, P.snow);
}

function bench(ctx: Ctx, K: Kit, hw: number, hd: number, h: number) {
  for (const s of [-0.7, 0.7]) K.w({ mat: MAT.logs }).box('std', s * hw, (h - 0.14) / 2 - 0.1, 0, 0.22, h - 0.14 + 0.2, hd * 2 - 0.06, P.woodDark);
  K.w({ mat: MAT.floor }).box('std', 0, h - 0.07, 0, hw * 2, 0.14, hd * 2, P.wood);
  K.rbox('snow', hw * 0.2, h + 0.02, 0, hw * 1.2, 0.07, hd * 1.6, 0.03, P.snow);
}

function bonfire(ctx: Ctx, K: Kit, r: number, h: number) {
  const R = ctx.R;
  K.w({ mat: MAT.stone }).cyl('std', G.cyl12, 0, -0.2, 0, h * 0.7, r, 0x6f6b74);
  K.cyl('std', G.cyl12, 0, h * 0.7, 0, h * 0.72, r - 0.16, 0x1c1a1c);
  for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; K.g('std', G.ico0, T(Math.cos(a) * (r - 0.13), h * 0.78, Math.sin(a) * (r - 0.13), a, 0.17, 0.14, 0.17), lerpC(0x6f6b74, 0x8a8690, R.next())); }
  for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; K.g('std', G.cyl6, T(Math.cos(a) * 0.2, h * 0.7 + 0.3, Math.sin(a) * 0.2, -a + Math.PI / 2, 0.07, 0.8, 0.07, 0, 0.75), 0x3a2618); }
  K.ball('glow', G.ico1, 0, h * 0.82, 0, 0.26, hdr(1.5, 0.5, 0.1));
  const p = K.pt(0, h * 0.7, 0);
  ctx.fires.push(p);
  ctx.halos.push({ p: K.pt(0, h + 0.5, 0), size: 5, c: hdr(1.0, 0.45, 0.12) });
  ctx.pools.push([p.x, p.z, 5.5, 1.5]);
  ctx.lampLights.push({ p: K.pt(0, h + 0.8, 0), prio: 90, color: 0xff9040, intensity: 30, dist: 20 });
}

function barrel(K: Kit, r: number, h: number) {
  K.w({ mat: MAT.planks }).cyl('std', G.cyl12, 0, -0.1, 0, h, r, P.plank);
  for (const y of [0.15, 0.5, 0.85]) K.cyl('std', G.cyl12, 0, h * y - 0.03, 0, h * y + 0.03, r + 0.012, P.iron);
  K.cyl('snow', G.cyl12, 0, h, 0, h + 0.06, r * 0.93, P.snow);
}

function post(K: Kit, r: number, h: number) {
  K.w({ mat: MAT.planks }).cyl('std', G.cyl8, 0, -0.2, 0, h, r, 0x5e4129);
  K.cyl('std', G.cyl8, 0, -0.2, 0, 0.22, r + 0.05, 0x5d5964);
  K.cyl('std', G.cyl8, 0, h - 0.1, 0, h, r + 0.04, P.woodDark);
  K.g('snow', G.cone8, T(0, 0.27, 0, 0, r + 0.07, 0.1, r + 0.07), P.snow);
}

/** draws the prop for a tag; false if the tag is not one of these */
export function buildProp(ctx: Ctx, K: Kit, tag: string, o: { hw: number; hd: number; h: number; y0: number; r: number }): boolean {
  switch (tag) {
    case 'hay': hay(ctx, K, o.hw, o.hd, o.h); return true;
    case 'cart': cart(ctx, K, o.hw, o.hd, o.h); return true;
    case 'well': well(ctx, K, o.r, o.h); return true;
    case 'stage': stage(ctx, K, o.hw, o.hd, o.h); return true;
    case 'canopy': canopy(ctx, K, o.hw, o.hd, o.y0, o.h); return true;
    case 'hedge': hedge(ctx, K, o.hw, o.hd, o.h); return true;
    case 'snowman': bigSnowman(ctx, K, Math.min(o.hw, o.hd), o.h); return true;
    case 'boat': boat(ctx, K, o.hw, o.hd, o.h); return true;
    case 'woodpile': woodpile(ctx, K, o.hw, o.hd, o.h); return true;
    case 'sleigh': sleigh(ctx, K, o.hw, o.hd, o.h); return true;
    case 'bench': bench(ctx, K, o.hw, o.hd, o.h); return true;
    case 'bonfire': bonfire(ctx, K, o.r, o.h); return true;
    case 'barrel': barrel(K, o.r || Math.min(o.hw, o.hd), o.h); return true;
    case 'post': post(K, o.r || Math.min(o.hw, o.hd), o.h); return true;
  }
  return false;
}
