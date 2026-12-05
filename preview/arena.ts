// Arena preview: ?map=plaza|lake  ?view=player|over|orbit|tree|stall|walls|green|edge  ?mobile=1  ?bloom=0
// Keys: 1-8 switch views, M toggles the map. window.__setView(name) / window.__info for scripted screenshots.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { MAPS } from '../src/sim/map.ts';
import { buildArena } from '../src/render/arena.ts';
import { buildSky } from '../src/render/sky.ts';

const q = new URLSearchParams(location.search);
const mapId = q.get('map') ?? 'plaza';
const mobile = q.get('mobile') === '1';
const useBloom = q.get('bloom') !== '0';
const map = MAPS[mapId]();

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(1);
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.1, 2600);
const sky = buildSky(scene, { snow: mobile ? 2500 : 6000 });
const tb = performance.now();
const arena = buildArena(scene, map, { mobile });
const buildMs = Math.round(performance.now() - tb);

// placeholder players (capsules, 1.35 m tall, r 0.36) at the spawns, plus a couple of snow walls
const capGeo = new THREE.CapsuleGeometry(0.36, 1.35 - 0.72, 6, 12); capGeo.translate(0, 0.675, 0);
for (let t = 0; t < 2; t++) {
  const mat = new THREE.MeshStandardMaterial({ color: t ? 0x2aa05a : 0xd02a2a, roughness: 0.6 });
  map.spawns[t].slice(0, 3).forEach(([x, z], i) => {
    const m = new THREE.Mesh(capGeo, mat); m.position.set(x * (i === 0 ? 0.55 : 1), 0, z); m.castShadow = true; m.receiveShadow = true; scene.add(m);
  });
}
const walls: THREE.Object3D[] = [];
(mapId === 'lake' ? [[-7.5, 11, 0, 1], [-3.75, 11, 0, 0.75], [0, 11, 0, 0.5], [3.75, 11, 0, 0.25]] : [[-12, 3, 1.4, 1], [-12, -2.5, 1.2, 0.75], [-9, 7.5, 0.9, 0.5], [-8.5, -8, 1.7, 0.25]]).forEach(([x, z, yaw, hp]) => {
  const w = arena.makeWall(); w.position.set(x, 0, z); w.rotation.y = yaw; scene.add(w); arena.setWallDamage(w, hp); walls.push(w);
});
// carry one sack test: leave both at home

if (q.get('debug') === '1') {
  const wm = new THREE.MeshBasicMaterial({ color: 0xff00ff, wireframe: true, depthTest: false, transparent: true, opacity: 0.8 });
  for (const o of map.obstacles) {
    const g = o.kind === 'box' ? new THREE.BoxGeometry(o.hw * 2, o.h, o.hd * 2) : new THREE.CylinderGeometry(o.r, o.r, o.h, 16);
    const m = new THREE.Mesh(g, wm); m.position.set(o.x, o.h / 2, o.z); if (o.kind === 'box') m.rotation.y = o.yaw; m.renderOrder = 10; scene.add(m);
  }
}
let composer: EffectComposer | null = null;
if (useBloom) {
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.45, 0.45, 1.0));
  composer.addPass(new OutputPass());
}

const hx = map.hx, hz = map.hz;
const VIEWS: Record<string, [number[], number[]]> = {
  player: [[-hx + 1.8, 1.7, 1.6], [0, 1.4, 0]],
  green: [[hx - 1.8, 1.7, -1.6], [0, 1.4, 0]],
  over: [[0, 46, 40], [0, 0, 2]],
  high: [[-hx - 12, 22, -hz - 14], [0, 0, 0]],
  top: [[0.01, 60, 0], [0, 0, 0]],
  side: [[0, 2.5, -hz - 6], [0, 1.5, 0]],
  tree: [[-8.5, 2.0, 1.8], [0, 3.6, 0]],
  damage: mapId === 'lake' ? [[-1.9, 2.0, 5.0], [-1.9, 0.6, 11]] : [[-12.5, 1.8, 3.2], [-8.8, 0.6, 7.5]],
  stall: [[3.5, 1.7, -1.5], [7, 1.2, -6]],
  walls: [[-15.5, 2.2, 1], [-10, 0.6, 0]],
  edge: [[4, 2.0, hz - 2.5], [12, 2.5, hz + 8]],
  base: [[-hx + 8, 2.4, 6], [-hx, 0.8, 0]],
};
let view = q.get('view') ?? 'orbit';
function setView(v: string) { view = v; }
(window as any).__setView = setView;
const keys = ['player', 'over', 'orbit', 'tree', 'stall', 'walls', 'green', 'edge', 'base', 'high', 'damage', 'top', 'side'];
addEventListener('keydown', (e) => {
  const k = parseInt(e.key, 10); if (k >= 1 && k <= keys.length) setView(keys[k - 1]);
  if (e.key === 'm') location.search = `?map=${mapId === 'plaza' ? 'lake' : 'plaza'}&view=${view}`;
});
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); composer?.setSize(innerWidth, innerHeight); });

const hud = document.getElementById('hud')!;
const clock = new THREE.Clock();
let frames = 0, t = 0;
const info: any = {};
(window as any).__info = info;
info.buildMs = buildMs;
(window as any).__dispose = () => {
  const before = { ...renderer.info.memory };
  arena.dispose(); walls.forEach((w) => scene.remove(w));
  renderer.render(scene, camera);
  return { before, after: { ...renderer.info.memory }, children: scene.children.length, fog: !!scene.fog };
};
function frame() {
  const dt = Math.min(0.05, clock.getDelta()); t += dt;
  if (view === 'orbit') { const a = t * 0.12; camera.position.set(Math.cos(a) * 38, 16, Math.sin(a) * 30); camera.lookAt(0, 1, 0); }
  else { const [p, l] = VIEWS[view] ?? VIEWS.over; camera.position.fromArray(p); camera.lookAt(new THREE.Vector3().fromArray(l)); }
  arena.update(dt, t);
  sky.update(t, camera);
  renderer.info.autoReset = false; renderer.info.reset();
  if (composer) composer.render(); else renderer.render(scene, camera);
  // measure the arena alone (no sky / snow / capsules / bloom passes) once in a while
  if (frames % 30 === 5 || frames === 11) {
    const hidden = scene.children.filter((c) => c !== arena.group && c.visible && !(c as any).isLight);
    hidden.forEach((c) => (c.visible = false));
    renderer.info.reset(); renderer.render(scene, camera);
    info.arenaCalls = renderer.info.render.calls; info.arenaTris = renderer.info.render.triangles;
    hidden.forEach((c) => (c.visible = true));
    renderer.info.reset(); if (composer) composer.render(); else renderer.render(scene, camera);
    info.totalCalls = renderer.info.render.calls; info.totalTris = renderer.info.render.triangles;
    info.programs = renderer.info.programs?.length; info.geometries = renderer.info.memory.geometries; info.textures = renderer.info.memory.textures;
    let meshes = 0, tris = 0; const per: any = {}; arena.group.traverse((o: any) => { if (o.isMesh) { meshes++; const g = o.geometry; const n = (g.index ? g.index.count : g.attributes.position.count) / 3; tris += n; per[o.name || o.parent?.name || '?'] = Math.round(n); } });
    info.per = per;
    info.arenaMeshes = meshes; info.arenaTrisAll = Math.round(tris);
    hud.textContent = `${mapId} ${view} ${mobile ? 'mobile' : 'desktop'}\narena (this view, incl. shadow pass): ${info.arenaCalls} calls, ${info.arenaTris} tris\nframe total: ${info.totalCalls} calls\narena meshes ${meshes}, tris ${info.arenaTrisAll}`;
  }
  frames++;
  if (frames > 12) (window as any).__ready = true;
  requestAnimationFrame(frame);
}
frame();
void walls;
