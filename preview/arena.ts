// Arena preview: ?map=plaza|lake|square  &view=<name>  &mobile=1  &debug=1 (collision boxes)  &bloom=0
// window.__views lists every camera preset; window.__setView(name) switches; window.__info has renderer numbers.
// Views with a player (the capsule) use the game's shoulder camera and call arena.setView, so the cut-away shows.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ALL_MAPS } from '../src/sim/arenas.ts';
import { segment, floorAt, groundAt } from '../src/sim/map.ts';
import { buildArena } from '../src/render/arena.ts';
import { buildSky } from '../src/render/sky.ts';

const q = new URLSearchParams(location.search);
const mapId = q.get('map') ?? 'plaza';
const mobile = q.get('mobile') === '1';
const useBloom = q.get('bloom') !== '0';
const map = (ALL_MAPS[mapId] ?? ALL_MAPS.plaza)();

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(1);
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(64, innerWidth / innerHeight, 0.1, 1200);
const sky = buildSky(scene, { snow: mobile ? 2500 : 6000 });
const tb = performance.now();
(globalThis as any).__arenaProfile = q.get('profile') === '1';
const arena = buildArena(scene, map, { mobile });
const buildMs = Math.round(performance.now() - tb);

// the stand-in player: a capsule the size of a character
const capGeo = new THREE.CapsuleGeometry(0.36, 1.35 - 0.72, 6, 12); capGeo.translate(0, 0.675, 0);
const me = new THREE.Mesh(capGeo, new THREE.MeshStandardMaterial({ color: 0xd02a2a, roughness: 0.6 }));
me.castShadow = true; me.receiveShadow = true; me.visible = false; scene.add(me);
const walls: THREE.Object3D[] = [];
if (q.get('walls') === '1') [[-12, 3, 1.4, 1], [-12, -2.5, 1.2, 0.5]].forEach(([x, z, yaw, hp]) => {
  const w = arena.makeWall(); w.position.set(x, arena.heightAt(x, z), z); w.rotation.y = yaw; scene.add(w); arena.setWallDamage(w, hp); walls.push(w);
});

if (q.get('debug') === '1') {
  const wm = new THREE.MeshBasicMaterial({ color: 0xff00ff, wireframe: true, depthTest: false, transparent: true, opacity: 0.55 });
  for (const o of map.obstacles) {
    const g = o.kind === 'box' ? new THREE.BoxGeometry(o.hw * 2, o.h - o.y0, o.hd * 2) : new THREE.CylinderGeometry(o.r, o.r, o.h - o.y0, 16);
    const m = new THREE.Mesh(g, wm); m.position.set(o.x, (o.h + o.y0) / 2, o.z); if (o.kind === 'box') m.rotation.y = o.yaw; m.renderOrder = 10; scene.add(m);
  }
}
let composer: EffectComposer | null = null;
if (useBloom) {
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.45, 0.45, 1.0));
  composer.addPass(new OutputPass());
}

// ---------------- views ----------------
type V3 = [number, number, number];
interface View { cam?: V3; look?: V3; player?: V3; yaw?: number; pitch?: number; fixed?: boolean }
const hx = map.hx, hz = map.hz;
const VIEWS: Record<string, View> = {};
const stand = (x: number, z: number, y?: number): V3 => [x, y ?? Math.max(groundAt(map, x, z), floorAt(map.obstacles, x, z, groundAt(map, x, z) + 0.2)), z];
const h0 = map.home[0], h1 = map.home[1];
/** the game's shoulder camera (src/game/camera.ts) for a player standing at p, without the smoothing */
function shoulder(p: V3, yaw: number, pitch: number) {
  const c = Math.cos(pitch), pivot = new THREE.Vector3(p[0], p[1] + 1.25, p[2]);
  const f = new THREE.Vector3(Math.sin(yaw) * c, Math.sin(pitch), Math.cos(yaw) * c);
  const rx = -Math.cos(yaw), rz = Math.sin(yaw);
  const want = new THREE.Vector3(pivot.x - f.x * 3.4 + rx * 0.7, pivot.y - f.y * 3.4 + 0.15, pivot.z - f.z * 3.4 + rz * 0.7);
  if (want.y < 0.35) want.y = 0.35;
  const gy = arena.heightAt(want.x, want.z) + 0.3; if (want.y < gy) want.y = gy;
  const t = segment(map.obstacles, pivot.x, pivot.y, pivot.z, want.x, want.y, want.z, 0.25);
  if (t < 1) want.lerpVectors(pivot, want, Math.max(0.15, t - 0.05));
  return { f, want, dist: want.distanceTo(pivot) };
}
/** a clear place to stand near (x, z) looking at (tx, tz): on the ground, with room for the camera behind */
function facing(x: number, z: number, tx: number, tz: number, pitch = 0.08): View {
  for (const r of [0, 0.8, 1.6, 2.4, 3.2]) for (let k = 0; k < (r ? 8 : 1); k++) {
    const px = x + Math.cos((k * Math.PI) / 4) * r, pz = z + Math.sin((k * Math.PI) / 4) * r, g = groundAt(map, px, pz);
    if (Math.abs(px) > hx - 1 || Math.abs(pz) > hz - 1 || floorAt(map.obstacles, px, pz, g + 0.2) > g + 0.05) continue;
    const yaw = Math.atan2(tx - px, tz - pz);
    if (shoulder([px, g, pz], yaw, pitch).dist >= 3.0) return { player: [px, g, pz], yaw, pitch, fixed: true };
  }
  return { player: stand(x, z), yaw: Math.atan2(tx - x, tz - z), pitch };
}
VIEWS.over = { cam: [0, 44, hz + 30], look: [0, 0, 3] };
VIEWS.over2 = { cam: [-hx - 16, 26, -hz - 14], look: [0, 0, 0] };
VIEWS.over3 = { cam: [hx + 16, 26, hz + 14], look: [0, 0, 0] };
VIEWS.top = { cam: [0.01, 70, 0.5], look: [0, 0, 0] };
VIEWS.red = facing(h0.x - Math.sign(h0.x) * 3.2, h0.z + 1.2, h0.x, h0.z);
VIEWS.redout = { player: stand(h0.x + 1.5, h0.z), yaw: Math.atan2(-h0.x, -h0.z) };
VIEWS.green = facing(h1.x - Math.sign(h1.x) * 3.2, h1.z + 1.2, h1.x, h1.z);
VIEWS.greenout = { player: stand(h1.x - 1.5, h1.z), yaw: Math.atan2(-h1.x, -h1.z) };
arena.houses.forEach((h, i) => {
  const n = `${h.tag}${i}`, cx = (h.x0 + h.x1) / 2, cz = (h.z0 + h.z1) / 2, w = h.x1 - h.x0, d = h.z1 - h.z0, r = Math.max(w, d);
  // three outside views from the corners that have the most room inside the fence
  const corners = [[1, 1], [-1, -1], [1, -1], [-1, 1]].map(([sx, sz]) => {
    const x = THREE.MathUtils.clamp(cx + sx * (w / 2 + r * 0.75), -hx + 1.2, hx - 1.2), z = THREE.MathUtils.clamp(cz + sz * (d / 2 + r * 0.9), -hz + 1.2, hz - 1.2);
    return { x, z, dist: Math.max(Math.abs(x - cx) - w / 2, Math.abs(z - cz) - d / 2) };
  }).sort((a, b) => b.dist - a.dist);
  VIEWS[n + '-ext1'] = { cam: [corners[0].x, h.H * 0.55 + 2.2, corners[0].z], look: [cx, h.H * 0.5, cz] };
  VIEWS[n + '-ext2'] = { cam: [corners[1].x, h.H * 0.55 + 2.2, corners[1].z], look: [cx, h.H * 0.5, cz] };
  VIEWS[n + '-ext3'] = { cam: [corners[2].x, h.H + 6.5, corners[2].z], look: [cx, h.H * 0.6, cz] };
  // inside, at shoulder-camera height
  const lx = h.lamp.x, lz = h.lamp.z;
  VIEWS[n + '-in1'] = { player: [lx, 0, lz], yaw: 0, fixed: true };
  VIEWS[n + '-in2'] = { player: [lx, 0, lz], yaw: Math.PI / 2, fixed: true };
  VIEWS[n + '-in3'] = { player: [lx, 0, lz], yaw: Math.PI, fixed: true };
  VIEWS[n + '-in4'] = { player: [lx, 0, lz], yaw: -Math.PI / 2, fixed: true };
  // looked at from above with the player inside: the roof (and floor) lift off
  VIEWS[n + '-cut'] = { cam: [cx + w * 0.45, h.roofTop + 4.5, cz + d * 0.75 + 1.5], look: [cx, 0.8, cz], player: [lx, 0, lz] };
  // from outside at eye height through the wall: the see-through cone
  VIEWS[n + '-cone'] = { cam: h.x1 + 4 < hx - 1 ? [h.x1 + 4, 2.2, cz + 1.5] : [h.x0 - 4, 2.2, cz + 1.5], look: [lx, 1, lz], player: [lx, 0, lz] };
  if (h.floorRect) {
    // a standing spot on the upper floor
    let best: V3 | null = null, bd = 1e9;
    const fy = h.floorY + 0.2;
    for (let a = 0.5; a < w - 0.4; a += 0.5) for (let b = 0.5; b < d - 0.4; b += 0.5) {
      const x = h.x0 + a, z = h.z0 + b;
      if (Math.abs(floorAt(map.obstacles, x, z, fy + 0.3, 0.6) - fy) > 0.01) continue;
      if ([[0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]].some(([ex, ez]) => Math.abs(floorAt(map.obstacles, x + ex, z + ez, fy + 0.3) - fy) > 0.01)) continue;
      const dd = Math.hypot(x - (h.floorRect.x0 + h.floorRect.x1) / 2, z - (h.floorRect.z0 + h.floorRect.z1) / 2);
      if (dd < bd) { bd = dd; best = [x, fy, z]; }
    }
    if (best) {
      VIEWS[n + '-up1'] = { player: best, yaw: 0, fixed: true }; VIEWS[n + '-up2'] = { player: best, yaw: Math.PI / 2, fixed: true };
      VIEWS[n + '-up3'] = { player: best, yaw: Math.PI, fixed: true }; VIEWS[n + '-up4'] = { player: best, yaw: -Math.PI / 2, fixed: true };
      VIEWS[n + '-upcut'] = { cam: [cx - w * 0.45, h.roofTop + 4.5, cz + d * 0.75 + 1.5], look: [cx, h.floorY, cz], player: best };
    }
  }
  if (h.roof === 'flat') {
    VIEWS[n + '-roof1'] = { player: [cx, h.H + 0.25, cz], yaw: Math.atan2(-cx, -cz) };
    VIEWS[n + '-roof2'] = { player: [cx, h.H + 0.25, cz], yaw: Math.atan2(-cx, -cz) + Math.PI * 0.75 };
  }
  // grazing look along two walls
  VIEWS[n + '-graze1'] = { cam: [h.x0 - 0.5, 1.5, h.z1 + 0.25], look: [h.x1, 1.3, h.z1 + 0.05] };
  VIEWS[n + '-graze2'] = { cam: [h.x1 + h.eaves + 0.3, h.H + 0.6, h.z0 - h.eaves - 0.6], look: [h.x1 + 0.02, h.H * 0.5, h.z1] };
});
const EXTRA: Record<string, Record<string, View>> = {
  plaza: {
    tree: facing(-4.5, 9.5, 0, 0, 0.22),
    treeclose: { cam: [6.5, 2.2, 2.5], look: [2, 3.2, -2] },
    stalls: { cam: [-1.5, 2.2, 9.5], look: [-5, 1.1, 4.5] },
    stage: { cam: [14.5, 2.6, 11.5], look: [9, 0.8, 5.5] },
    stagetop: { player: [9, 0.9, 5], yaw: -2.2 },
    pavilion: { cam: [-10.5, 2.2, -1.5], look: [-16, 1.6, -6] },
    pavin: { player: stand(-16, -5.5), yaw: 1.2 },
    canal: { cam: [-23, 2.4, 13.8], look: [5, 0.4, 18.5] },
    canalice: { player: stand(4.5, 18.2), yaw: Math.PI / 2 },
    bridge: { cam: [7.5, 3.2, 12.5], look: [-0.5, 1.4, 18] },
    bridgetop: { player: [-0.5, 2.2, 18.5], yaw: Math.PI },
    bridgeunder: { player: stand(-6, 18.3), yaw: Math.PI / 2 },
    bridgestair: { cam: [3.2, 1.5, 10.2], look: [-0.5, 1.0, 13] },
    street: { player: stand(-2, -13), yaw: Math.PI, pitch: 0.2 },
    roofs: { cam: [-3, 9.5, -8.5], look: [-3, 3, -21] },
    roofbridge: { player: [-10, 3.25, -21], yaw: Math.PI / 2 },
    roofbridge2: { cam: [-10, 4.6, -18.2], look: [-10, 3.2, -21] },
    bakerystair: { cam: [-24.5, 2.2, -15.5], look: [-21.6, 1.6, -19.5] },
    innstair: { player: [-5.6, 0.9, -23.6], yaw: Math.PI / 2 },
    farm: { cam: [-22, 6.5, 8], look: [-31, 1.5, 17] },
    hay: { cam: [-23.5, 2.4, 22.5], look: [-26.8, 1.2, 19.5] },
    cart: { cam: [-23.2, 1.9, 7.2], look: [-25.6, 0.7, 10] },
    fence: { cam: [-20.5, 1.6, -2.2], look: [-30, 0.8, -1] },
    shedcrates: { cam: [-25, 2.6, -8.5], look: [-29, 1.3, -11.5] },
    hillnw: { cam: [-20, 4.5, -14], look: [-29.5, 2, -22] },
    hillnwtop: { player: stand(-29.5, -21.5), yaw: Math.atan2(29.5, 21.5), pitch: -0.1 },
    hillse: { cam: [22.5, 3.5, 15.5], look: [33, 2, 9.5] },
    hillsetop: { player: stand(33, 9.5), yaw: Math.atan2(-33, -9.5), pitch: -0.12 },
    knoll: { cam: [-10.5, 2.5, 6], look: [-17, 0.9, 11] },
    churchyard: { cam: [20, 3.2, -8], look: [30, 2.5, -19] },
    sleigh: { cam: [21.2, 1.9, -0.2], look: [24.5, 0.7, -2.5] },
    snowman: { cam: [13, 2.0, 4.5], look: [16.5, 1.1, 2] },
    boats: { cam: [6.5, 2.2, 15], look: [11, 0.4, 18] },
    boatstair: { cam: [-13.5, 2.8, 15.5], look: [-18.2, 1.6, 20] },
    woodpile: { cam: [16.5, 1.8, -18.5], look: [19.5, 0.6, -21.5] },
    edge: { cam: [4, 2.0, hz - 2.5], look: [14, 2.5, hz + 8] },
    well: { cam: [-14.5, 1.9, 6.8], look: [-17, 0.6, 5] },
  },
  lake: {
    lake: { player: stand(-12, 0), yaw: Math.PI / 2, pitch: 0.05 },
    lake2: { cam: [16, 3, 10], look: [-5, 0.5, -3] },
    jetty: { cam: [-20, 2.4, 9], look: [-22, 0.4, 4] },
    jettytop: { player: [-21, 0.6, 4], yaw: Math.PI / 2 },
    balcony: { cam: [-23.5, 4.2, 1.5], look: [-29, 2.4, -3.5] },
    balconytop: { player: [-28.75, 2.6, -2], yaw: Math.PI / 2 },
    balconystair: { cam: [-25, 2.2, -10.5], look: [-28.75, 1.3, -6.5] },
    bonfire: { cam: [-21.5, 2.0, 15.5], look: [-25, 0.6, 12.6] },
    huts: { cam: [-1, 3.2, 1.5], look: [-7, 1.2, -4.5] },
    hut2: { cam: [12.5, 2.4, 10], look: [8, 1.2, 5.5] },
    boat: { cam: [4.5, 1.8, -0.5], look: [1.5, 0.5, -4] },
    iceblocks: { cam: [10.2, 1.8, 9.6], look: [7.6, 0.8, 7.4] },
    mountain: { cam: [12, 3.5, 6], look: [27, 3, 22] },
    mountain2: { cam: [hx + 6, 9, 4], look: [27, 2.5, 22] },
    climb: { player: stand(20.5, 15.5), yaw: Math.atan2(6.5, 6.5), pitch: -0.2 },
    summit: { player: stand(26.6, 21.5), yaw: Math.atan2(-27, -22), pitch: -0.14 },
    summitrock: { cam: [26, 6.6, 26.5], look: [31, 3.6, 22] },
    ridge: { cam: [-6, 3.5, -13], look: [3, 1.5, -23] },
    ridgetop: { player: stand(3, -23), yaw: 0, pitch: -0.1 },
    rocks: { cam: [-17, 3.2, 17], look: [-12.5, 1.2, 22.3] },
    rockstop: { cam: [-9.5, 4.6, 19.5], look: [-12.6, 1.0, 22.6] },
    knoll: { cam: [-22, 3, 14], look: [-30, 1, 20] },
    tower: { cam: [26, 4.5, 0.5], look: [33, 2.2, -6] },
    tower2: { cam: [39, 5.5, -13.5], look: [34, 2.4, -6.5] },
    towertop: { player: [36.2, 4.0, -6.8], yaw: -Math.PI / 2, pitch: -0.15 },
    towerstair: { player: [30.6, 1.2, -4.5], yaw: Math.PI },
    towerunder: { player: stand(36.2, -6.8), yaw: -Math.PI / 2 },
    cabinstair: { cam: [-5.5, 2.4, -19.5], look: [-8.45, 1.6, -24.5] },
    boatstair: { cam: [33.5, 2.6, -18.5], look: [29.55, 1.6, -23.5] },
    forest: { player: stand(-20, -19), yaw: Math.PI / 2 },
    sleigh: { cam: [20.8, 1.9, -7.5], look: [24, 0.7, -10] },
    woodpile: { cam: [-33, 1.8, 15.5], look: [-36.5, 0.6, 18] },
    edge: { cam: [4, 2.0, hz - 2.5], look: [14, 2.5, hz + 8] },
  },
  square: {
    tree: { cam: [-8.5, 2.0, 1.8], look: [0, 3.6, 0] },
    stall: { cam: [3.5, 1.7, -1.5], look: [7, 1.2, -6] },
    house: { cam: [5, 2.5, -6], look: [11.5, 2.5, -12.2] },
    side: { cam: [0, 2.5, -hz - 6], look: [0, 1.5, 0] },
    edge: { cam: [4, 2.0, hz - 2.5], look: [12, 2.5, hz + 8] },
    mid: { player: stand(-6, 3), yaw: Math.atan2(6, -3), pitch: 0.12 },
    lane: { player: stand(-14, -8), yaw: Math.PI / 2 },
    lane2: { player: stand(12, 9), yaw: -Math.PI / 2 },
    fort: { cam: [h0.x + 7, 2.6, h0.z + 5], look: [h0.x, 0.8, h0.z] },
    fort2: { cam: [h1.x - 7, 2.6, h1.z - 5], look: [h1.x, 0.8, h1.z] },
    gifts: { cam: [3.5, 1.5, 4.5], look: [0, 0.8, 0] },
    corner: { cam: [-hx + 3, 2.2, -hz + 3], look: [0, 1.5, 0] },
    corner2: { cam: [hx - 3, 2.2, hz - 3], look: [0, 1.5, 0] },
    fencegraze: { cam: [-hx + 0.6, 1.2, -hz + 4], look: [-hx + 0.3, 0.9, hz] },
    low: { cam: [0.5, 0.6, hz - 2.5], look: [0, 2.2, 0] },
  },
};
Object.assign(VIEWS, EXTRA[mapId] ?? {});
if (mapId === 'square') { VIEWS.over = { cam: [0, 30, 30], look: [0, 0, 1] }; }
(window as any).__views = Object.keys(VIEWS);

let view = q.get('view') ?? 'over';
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
function applyView() {
  const v = VIEWS[view] ?? VIEWS.over;
  me.visible = !!v.player;
  if (v.player) me.position.set(v.player[0], v.player[1], v.player[2]);
  if (v.cam && v.look) { camPos.fromArray(v.cam); camLook.fromArray(v.look); }
  else if (v.player) {
    // the game's shoulder camera (src/game/camera.ts), without the smoothing
    // a preset whose camera ends up in the player's neck turns until there is room behind (as a player would)
    const pitch = v.pitch ?? 0.08;
    let best = shoulder(v.player, v.yaw ?? 0, pitch);
    if (!v.fixed) for (const dy of [0.5, -0.5, 1, -1, 1.5, -1.5, 2, -2, 2.6, -2.6, Math.PI]) {
      if (best.dist >= 2.6) break;
      const o = shoulder(v.player, (v.yaw ?? 0) + dy, pitch); if (o.dist > best.dist + 0.3) best = o;
    }
    const { f, want } = best;
    camPos.copy(want); camLook.copy(want).addScaledVector(f, 10);
  }
  camera.position.copy(camPos); camera.lookAt(camLook);
  arena.setView(v.player ? { x: v.player[0], y: v.player[1], z: v.player[2] } : null, camera.position);
  arena.update(1, t); // snap the fades
}
/** a named preset, or an ad-hoc one: "cam:x,y,z,lookX,lookY,lookZ" or "pl:x,y,z,yaw[,pitch]" (player with the shoulder camera) */
function setView(v: string) {
  if (!VIEWS[v] && /^(cam|pl):/.test(v)) {
    const a = v.slice(v.indexOf(':') + 1).split(',').map(Number);
    VIEWS[v] = v.startsWith('cam:') ? { cam: [a[0], a[1], a[2]], look: [a[3], a[4], a[5]] } : { player: [a[0], a[1], a[2]], yaw: a[3], pitch: a[4] ?? 0.08, fixed: true };
  }
  view = v; applyView(); settle = 0;
}
(window as any).__setView = setView;
addEventListener('keydown', (e) => {
  const names = Object.keys(VIEWS), i = names.indexOf(view);
  if (e.key === ']') setView(names[(i + 1) % names.length]);
  if (e.key === '[') setView(names[(i + names.length - 1) % names.length]);
  if (e.key === 'm') location.search = `?map=${mapId === 'plaza' ? 'lake' : mapId === 'lake' ? 'square' : 'plaza'}`;
});
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); composer?.setSize(innerWidth, innerHeight); });

const hud = document.getElementById('hud')!;
if (q.get('hud') === '0') hud.style.display = 'none';
const clock = new THREE.Clock();
let frames = 0, t = 0, settle = 0;
const info: any = {};
(window as any).__info = info;
info.buildMs = buildMs;
(window as any).__dispose = () => {
  const before = { ...renderer.info.memory };
  arena.dispose(); walls.forEach((w) => scene.remove(w));
  renderer.render(scene, camera);
  return { before, after: { ...renderer.info.memory }, children: scene.children.length, fog: !!scene.fog };
};
/** renderer numbers for the arena alone in the current view (shadow pass included) */
function measure() {
  const hidden = scene.children.filter((c) => c !== arena.group && c.visible && !(c as any).isLight);
  hidden.forEach((c) => (c.visible = false));
  renderer.info.reset(); renderer.render(scene, camera);
  info.arenaCalls = renderer.info.render.calls; info.arenaTris = renderer.info.render.triangles;
  hidden.forEach((c) => (c.visible = true));
  renderer.info.reset(); if (composer) composer.render(); else renderer.render(scene, camera);
  info.totalCalls = renderer.info.render.calls; info.totalTris = renderer.info.render.triangles;
  info.programs = renderer.info.programs?.length; info.geometries = renderer.info.memory.geometries; info.textures = renderer.info.memory.textures;
  let meshes = 0, tris = 0; const per: any = {};
  arena.group.traverse((o: any) => { if (o.isMesh || o.isPoints || o.isLineSegments) { meshes++; const g = o.geometry; const n = (g.index ? g.index.count : g.attributes.position.count) / 3; tris += n; per[o.name || o.parent?.name || '?'] = Math.round(n); } });
  info.per = per; info.arenaMeshes = meshes; info.arenaTrisAll = Math.round(tris);
  hud.textContent = `${mapId} ${view} ${mobile ? 'mobile' : 'desktop'}  build ${buildMs} ms\narena (this view, shadow pass included): ${info.arenaCalls} calls, ${info.arenaTris} tris\nframe total: ${info.totalCalls} calls\narena objects ${meshes}, tris ${info.arenaTrisAll}`;
  return info;
}
(window as any).__measure = measure;
(window as any).__scene = scene;
renderer.info.autoReset = false;
applyView();
function frame() {
  const dt = Math.min(0.05, clock.getDelta()); t += dt;
  arena.update(dt, t);
  sky.update(t, camera);
  renderer.info.reset();
  if (composer) composer.render(); else renderer.render(scene, camera);
  if (frames === 6 || (frames % 120 === 60 && q.get('shots') !== '1')) measure();
  frames++; settle++;
  (window as any).__settled = settle;
  if (frames > 8) (window as any).__ready = true;
  requestAnimationFrame(frame);
}
frame();
