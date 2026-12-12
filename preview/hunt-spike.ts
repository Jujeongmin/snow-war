// THROWAWAY SPIKE (phase 0 of docs/superpowers/plans/2026-12-08-real-santa-hunt.md): one real Santa (you) among 20
// bot Santas, 3 AI kids who only hear fuzzy sound clues and see what's in front of them. Delete when phase 0 is done.
import * as THREE from 'three';
import { makeTown, floorAt, filled, rng } from '../src/town/world.ts';
import { buildTown } from '../src/town/build.ts';
import { Player } from '../src/town/player.ts';
import { Input } from '../src/town/input.ts';
import { buildSky } from '../src/render/sky.ts';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { loadSantaData } from '../src/game/actors.ts';
import { buildPlushSanta, santaLift } from '../src/santa/santa2.ts';
import { createAnimator, GROUND_Y } from '../src/santa/anim.ts';
import type { Animator } from '../src/santa/anim.ts';
import { optimizeSanta, furLod } from '../src/render/characters.ts';
import { makeKid, preloadKids, KidAnim } from '../src/hunt/char/kid.ts';
import { attachSongbook } from '../src/hunt/char/songbook.ts';
import { FREEZE_COOLDOWN, FREEZE_GRACE, FREEZE_MAX, FREEZE_MIN, FREEZE_RADIUS, FREEZE_TELL_GAP, RESCUE_SEC, SNOWBALLS, THROW_RANGE, WRONG_HIT_COOLDOWN } from '../src/hunt/rules.ts';
import { jailSpot } from '../src/hunt/jail.ts';
import { joinHunt, type HuntNet, type Join, type MyRole, type Roles } from '../src/hunt/net.ts';
import { SANTA_GO_SEC, KID_GO_SEC } from '../src/hunt/rules.ts';
import { DANCES, URGE_FILL_SEC, URGE_FILL_VAR, DANCE_SEC, FORCED_SEC, DANCE_LOUD, FORCED_LOUD, KID_SEES_DANCE, DANCE_SUSPICION, DANCE_HEAR, DANCE_EVERY, DANCE_SWITCH, pickDance, airBits, airOf, danceOf, loudOf, songOf, pickSong, songFile, songTempo, DANCE_SONGS } from '../src/hunt/dance.ts';
import { joinHub, addWin, topWins, renameOnBoard, loadProfile, saveProfile, type Hub, type HubState } from '../src/hunt/hub.ts';
import { T as W, loudWord, applyLang, FONT, LANG, setLang, type Lang } from '../src/hunt/i18n.ts';
import { placeSleigh, placeReindeer, stepDeer, type Deer } from '../src/hunt/mission-props.ts';
import { TownTree } from '../src/town/tree.ts';
import { BOT_BEAT, BOT_SLIP, STEPS, stepResult, type StepState } from '../src/hunt/missions.ts';
import { MinigameHost } from '../src/hunt/minigame/host.ts';
import '../src/hunt/minigame/list.ts';
import '../src/hunt/minigame/wrap.ts';
import '../src/hunt/minigame/stocking.ts';
import '../src/hunt/minigame/sleigh.ts';
import '../src/hunt/minigame/reindeer.ts';
import '../src/hunt/minigame/chimney.ts';
import '../src/hunt/minigame/star.ts';
applyLang();

const $ = (id: string) => document.getElementById(id)!;
// the loading screen first, before the town is built: the picture, the name, what is being made, a tip every few seconds
const bootEl = $('boot'); let bootWhat: keyof typeof W.boot = 'santas', bootTip = Math.floor(Math.random() * 5);
function bootLabel() { (bootEl.querySelector('.what span') as HTMLElement).textContent = (W.boot[bootWhat] as string) + (bootWhat === 'ready' ? '' : '…'); }
function bootTipShow() { (bootEl.querySelector('.tip') as HTMLElement).innerHTML = W.boot.tips[bootTip % W.boot.tips.length]; }
function bootTitle() { const h = bootEl.querySelector('h1')!, [main, sub] = W.title.split(/:\s*/); h.textContent = main; if (sub) h.append(Object.assign(document.createElement('small'), { textContent: sub })); }
const bootTipT = setInterval(() => { bootTip++; bootTipShow(); }, 4500);
/** the loading bar: `bootTo(p, cap)` shows p% now and then creeps on towards cap while a long step runs, so a slow
 *  phone sees it move instead of a bar that looks stuck; it never goes back */
let bootShown = 0, bootCap = 0;
const bootBar = bootEl.querySelector('.bar i') as HTMLElement, bootPc = bootEl.querySelector('.pc') as HTMLElement;
function bootPaint(p: number) { p = Math.min(100, Math.max(bootShown, Math.round(p))); if (p === bootShown) return; bootShown = p; bootBar.style.width = `${p}%`; bootPc.textContent = `${p}%`; }
function bootTo(p: number, cap = p, what?: keyof typeof W.boot) { if (what) { bootWhat = what; bootLabel(); } bootCap = Math.min(99, cap); bootPaint(Math.min(99, p)); }
const bootCreep = setInterval(() => { if (bootShown < bootCap) bootPaint(bootShown + 1); }, 450);
/** let the page paint the bar before the next long step on the main thread */
const bootFrame = () => new Promise<void>((r) => { requestAnimationFrame(() => r()); setTimeout(r, 60); });
bootTitle(); bootLabel(); bootTipShow();
const rand = rng((Date.now() & 0xffff) + 7);
const R = (a: number, b: number) => a + (b - a) * rand();

// ------------------------------------------------------------------ renderer
const canvas = $('c') as HTMLCanvasElement;
/** phones and tablets (or ?mobile): no MSAA, fewer pixels, less snow, the coarse santa body sooner, and the pixel
 *  ratio steps down further while the frame rate stays low */
const MOBILE = new URLSearchParams(location.search).has('mobile') || matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad/i.test(navigator.userAgent);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !MOBILE, powerPreference: 'high-performance' });
const PR_MAX = Math.min(devicePixelRatio, MOBILE ? 1.25 : 1.5), PR_MIN = Math.min(PR_MAX, MOBILE ? 0.75 : 1);
let pixelRatio = PR_MAX; renderer.setPixelRatio(pixelRatio);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
renderer.shadowMap.enabled = true;
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x1a2748, 0.012);
const cam = new THREE.PerspectiveCamera(62, 1, 0.1, 900); cam.rotation.order = 'YXZ';
function resize() { renderer.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();
scene.add(new THREE.HemisphereLight(0x7f95cc, 0x2a2a3a, 1.6));
const moon = new THREE.DirectionalLight(0xbcd0ff, 1.5); moon.position.set(-30, 50, 30); scene.add(moon);
const sky = buildSky(scene, { snow: MOBILE ? 1200 : 3000 }); sky.setPixelRatio(pixelRatio);
const env = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const STEP = 0.02; let SCALE = 0.55;
// a coarse copy of the body for santas further than LOD_FAR: same bones and attributes, about a fifth of the
// triangles. At that distance a santa is a few dozen pixels tall and the two look the same.
const LO_STEP = 0.045, LOD_FAR = MOBILE ? 8 : 12;
// the santa's body is sculpted in two workers while this thread builds the kids and the town (it is the longest step)
const santaP = Promise.all([loadSantaData(STEP), loadSantaData(LO_STEP)]);
bootTo(2, 10, 'santas'); await bootFrame();
/** the body's base (non-shell) skinned mesh */
const baseOf = (body: THREE.Object3D) => {
  let m: THREE.SkinnedMesh | null = null;
  body.traverse((o) => { if (!m && (o as THREE.SkinnedMesh).isSkinnedMesh && !((o as THREE.Mesh).geometry as THREE.InstancedBufferGeometry).isInstancedBufferGeometry) m = o as THREE.SkinnedMesh; });
  if (!m) throw new Error('plush santa has no base mesh'); return m as THREE.SkinnedMesh;
};
santaLift.value = 0.35; // the santas as bright as the kids at night
/** the real plush Santa, the same for every body (bots and you), built once per body and reused across rounds */
const SANTA_LIFT = 1.6;
function plushSanta() {
  const body = buildPlushSanta(STEP, env, 'rest', santaData); optimizeSanta(body);
  const bb = new THREE.Box3().setFromObject(body); SCALE = 1.5 / Math.max(0.5, bb.max.y - bb.min.y);
  body.scale.setScalar(SCALE); body.position.y = -GROUND_Y * SCALE;
  body.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = false; });
  // the felt suit is painted deep (made for a lit studio); out in the night town it read far darker than the kids, who
  // carry their own glow. Lift the painted colours (set, not multiplied: some materials are shared between bodies)
  body.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshPhysicalMaterial | undefined; if (m && !Array.isArray(m) && m.vertexColors && m.color) m.color.setScalar(SANTA_LIFT); });
  const root = new THREE.Group(); root.add(body); scene.add(root);
  const base = baseOf(body);
  return { root, body, anim: createAnimator(body), base, hiGeo: base.geometry };
}
const plushPool: ReturnType<typeof plushSanta>[] = [];
preloadKids();
bootTo(10, 18, 'light'); await bootFrame();

// ------------------------------------------------------------------ town and roads
// the town tree stands in the middle of the play area's centre crossroads, where the roads (and the crowd) meet
const town = makeTown(1224, { x: -23, z: -23 });
const view = buildTown(town, { mobile: MOBILE });
scene.add(view.root);
bootTo(18, 40, 'santas'); await bootFrame();
const [santaData, santaLo] = await santaP;
// built once only to get its geometry (shared by every far santa, never disposed); the rest of this body is dropped
const loGeo = santaLo ? baseOf(buildPlushSanta(LO_STEP, env, 'rest', santaLo)).geometry : null;
bootTo(40, 42);
const LINES = [-69, -23, 23], N = LINES.length, LO = -69, HI = 23, FENCE_PAD = 14; // the north-west 2x2 blocks: denser crowd
const nodes: { x: number; z: number }[] = [];
for (const x of LINES) for (const z of LINES) nodes.push({ x, z });
const nodeAt = (i: number, j: number) => nodes[i * N + j];
function nearestNode(x: number, z: number) { let b = 0, bd = 1e9; nodes.forEach((n, k) => { const d = Math.hypot(n.x - x, n.z - z); if (d < bd) { bd = d; b = k; } }); return b; }
function neighbors(k: number) { const i = Math.floor(k / N), j = k % N, out: number[] = []; if (i > 0) out.push(k - N); if (i < N - 1) out.push(k + N); if (j > 0) out.push(k - 1); if (j < N - 1) out.push(k + 1); return out; }
function bfs(a: number, b: number) { const prev = new Map<number, number>([[a, -1]]), q = [a]; while (q.length) { const k = q.shift()!; if (k === b) break; for (const n of neighbors(k)) if (!prev.has(n)) { prev.set(n, k); q.push(n); } } const path: number[] = []; for (let k = b; k !== -1; k = prev.get(k)!) path.unshift(k); return path; }
/** closest point on a road centre line (inside the play area) and the two nodes of that segment */
function anchor(x: number, z: number) {
  let best = { x: 0, z: 0, d: 1e9, a: 0, b: 0 };
  for (const [li, c] of LINES.entries()) {
    const hx = Math.max(LO, Math.min(HI, x)); let d = Math.hypot(hx - x, c - z);
    if (d < best.d) { const j0 = LINES.findIndex((v, k) => k < N - 1 && hx >= v && hx <= LINES[k + 1]); const j = Math.max(0, j0); best = { x: hx, z: c, d, a: nodes.indexOf(nodeAt(j, li)), b: nodes.indexOf(nodeAt(j + 1, li)) }; }
    const vz = Math.max(LO, Math.min(HI, z)); d = Math.hypot(c - x, vz - z);
    if (d < best.d) { const j0 = LINES.findIndex((v, k) => k < N - 1 && vz >= v && vz <= LINES[k + 1]); const j = Math.max(0, j0); best = { x: c, z: vz, d, a: nodes.indexOf(nodeAt(li, j)), b: nodes.indexOf(nodeAt(li, j + 1)) }; }
  }
  return best;
}
function route(fx: number, fz: number, tx: number, tz: number, off: [number, number]) {
  const an = anchor(tx, tz), s = nearestNode(fx, fz);
  const ea = Math.hypot(nodes[an.a].x - fx, nodes[an.a].z - fz) < Math.hypot(nodes[an.b].x - fx, nodes[an.b].z - fz) ? an.a : an.b;
  const pts = bfs(s, ea).map((k) => ({ x: nodes[k].x + off[0], z: nodes[k].z + off[1] }));
  pts.push({ x: an.x + off[0] * 0.5, z: an.z + off[1] * 0.5 }, { x: tx, z: tz });
  return aroundTree(pts, fx, fz);
}
/** the tree on the crossroads: a waypoint that falls by it is pushed out to walk round it (keeping right, like a
 *  roundabout), so walkers pass close by the tree instead of bumping into its trunk */
function aroundTree(pts: { x: number; z: number }[], fx: number, fz: number) {
  const P = town.plaza, R0 = P.r + 1.0;
  return pts.map((q, i) => {
    const d = Math.hypot(q.x - P.x, q.z - P.z); if (d >= R0) return q;
    const a = i ? pts[i - 1] : { x: fx, z: fz }, b = pts[i + 1] ?? q;
    let dx = b.x - a.x, dz = b.z - a.z; const L = Math.hypot(dx, dz);
    if (L < 0.5) { dx = q.x - P.x; dz = q.z - P.z; const l = Math.hypot(dx, dz) || 1; return { x: P.x + (dx / l) * (R0 + 0.6), z: P.z + (dz / l) * (R0 + 0.6) }; }
    dx /= L; dz /= L; // walking along (dx, dz): pass on the right-hand side of the tree
    return { x: P.x - dz * (R0 + 0.6), z: P.z + dx * (R0 + 0.6) };
  });
}
/** where I start: the middle of a road, clear of the plaza ends, facing along it, so the camera behind me has open road
 *  (a start beside a house pushed the camera in and out over the first frames) */
function startPoint() {
  for (let i = 0; i < 40; i++) {
    const c = LINES[Math.floor(rand() * N)], t = R(LO + 6, HI - 6), alongX = rand() < 0.5;
    const x = alongX ? t : c, z = alongX ? c : t, yaw = alongX ? (rand() < 0.5 ? Math.PI / 2 : -Math.PI / 2) : (rand() < 0.5 ? 0 : Math.PI);
    const bx = x - Math.sin(yaw) * 4, bz = z - Math.cos(yaw) * 4;
    const room = [[0, 0], [1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5], [bx - x, bz - z]].every(([ox, oz]) => floorAt(town, x + ox, z + oz, 0) < 0.3 && !blocked(x + ox, z + oz, 0));
    if (room) return { x, z, yaw };
  }
  return { x: LINES[0], z: 0, yaw: 0 };
}
function roadPoint() { const c = LINES[Math.floor(rand() * N)], t = R(LO, HI); return rand() < 0.5 ? { x: t, z: c + R(-2.5, 2.5) } : { x: c + R(-2.5, 2.5), z: t }; }
const blocked = (x: number, z: number, y: number) => filled(town, x, z, y + 0.35, y + 1.3);
function los(ax: number, az: number, bx: number, bz: number) { const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d); for (let i = 1; i < n; i++) { const k = i / n; if (filled(town, ax + (bx - ax) * k, az + (bz - az) * k, 1.0, 1.6)) return false; } return true; }

// ------------------------------------------------------------------ missions
type MK = 'list' | 'wrap' | 'stocking' | 'chimney' | 'sleigh' | 'reindeer' | 'tree';
// names here; steps, loudness and points come from the shared table (src/hunt/missions.ts) the balance tool tunes.
// The page's meter keeps its own pace: half the rules' points (it always was)
const MIS: Record<MK, { name: string }> = Object.fromEntries((Object.keys(W.mission) as MK[]).map((k) => [k, { name: W.mission[k] }])) as Record<MK, { name: string }>;
const renameMissions = () => { for (const k of Object.keys(MIS) as MK[]) MIS[k].name = W.mission[k]; };
const PTS = (k: MK) => STEPS[k].points * 0.5;

interface Spot { kind: MK; x: number; y: number; z: number; ground: boolean; cool: number; mark: THREE.Object3D }
const spots: Spot[] = [];
const lrand = rng(20261208); // the layout: the same on every player's machine
const inner = town.houses.filter((h) => h.cx > LO + 6 && h.cx < HI - 6 && h.cz > LO + 6 && h.cz < HI - 6).sort(() => lrand() - 0.5);
function doorOf(h: typeof town.houses[number]) { const k = h.d / 2 + 1.6; return h.axis === 'x' ? { x: h.cx, z: h.cz + h.front * k } : { x: h.cx + h.front * k, z: h.cz }; }
const ringGeo = new THREE.RingGeometry(0.9, 1.25, 32).rotateX(-Math.PI / 2);
function labelSprite(text: string, color = '#ffd35a') {
  const font = `900 30px ${FONT}`, m = document.createElement('canvas').getContext('2d')!; m.font = font;
  const w = Math.max(128, Math.ceil(m.measureText(text).width) + 56); // width follows the text: no language overflows
  const c = document.createElement('canvas'); c.width = w; c.height = 64; const g = c.getContext('2d')!;
  g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = 'rgba(8,12,28,.75)'; g.beginPath(); g.roundRect(4, 6, w - 8, 52, 26); g.fill(); g.fillStyle = color; g.fillText(text, w / 2, 33);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true })); s.scale.set(w / 64 * 0.6, 0.6, 1); s.renderOrder = 30; return s;
}
/** the mark over a mission spot: the job's picture on a cream disc with a gold rim, its name on a small tag under it */
function spotBadge(kind: MK) {
  const font = `900 30px ${FONT}`, m = document.createElement('canvas').getContext('2d')!; m.font = font;
  const name = MIS[kind].name, w = Math.max(200, Math.ceil(m.measureText(name).width) + 48), h = 230;
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const draw = (img?: HTMLImageElement) => {
    g.clearRect(0, 0, w, h); const cx = w / 2, cy = 82, r = 74;
    g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.arc(cx, cy + 5, r, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#d8a84a'; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#fff4dc'; g.beginPath(); g.arc(cx, cy, r - 8, 0, Math.PI * 2); g.fill();
    if (img) g.drawImage(img, cx - 58, cy - 58, 116, 116);
    g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; const tw = g.measureText(name).width + 32;
    g.fillStyle = 'rgba(8,12,28,.8)'; g.beginPath(); g.roundRect(cx - tw / 2, 170, tw, 48, 24); g.fill(); g.fillStyle = '#ffd35a'; g.fillText(name, cx, 195);
    t.needsUpdate = true;
  };
  draw(); const img = new Image(); img.onload = () => draw(img); img.src = `ui/hunt/${kind === 'tree' ? 'm-star' : 'm-' + kind}.webp`;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true })); sp.scale.set((w / h) * 1.5, 1.5, 1); sp.userData.sx = (w / h) * 1.5; sp.renderOrder = 30; return sp;
}
function addSpot(kind: MK, x: number, z: number, y?: number) {
  const ground = y === undefined; const yy = y ?? floorAt(town, x, z, 1);
  const g = new THREE.Group(); const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffd35a, transparent: true, opacity: 0.8, depthWrite: false }));
  ring.position.y = 0.06; g.add(ring); const lab = spotBadge(kind); lab.position.y = 2.7; lab.name = 'badge'; g.add(lab); g.position.set(x, yy, z); scene.add(g);
  spots.push({ kind, x, y: yy, z, ground, cool: 0, mark: g });
}
/** a free spot on the ground beside the house, straight out from its middle past the chimney */
function underChimney(h: (typeof inner)[number]) {
  const c = h.chimney; let dx = c.x - h.cx, dz = c.z - h.cz; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
  for (let d = 0; d < 16; d += 0.25) {
    const x = c.x + dx * d, z = c.z + dz * d;
    if (floorAt(town, x, z) < 0.3 && !blocked(x, z, 0) && !blocked(x + dx * 0.9, z + dz * 0.9, 0)) return { x: x + dx * 0.9, z: z + dz * 0.9 };
  }
  return doorOf(h);
}
/** houses with a fire lit inside (the stocking and chimney houses): heard muffled through the wall up close */
const hearths: { x: number; z: number }[] = [];
{
  const hs = inner.filter((h) => { const d = doorOf(h); return !blocked(d.x, d.z, 0); });
  for (const i of [1, 4, 5, 6]) if (hs[i]) hearths.push({ x: hs[i].cx, z: hs[i].cz });
  let d = doorOf(hs[0]); addSpot('list', d.x, d.z);
  d = doorOf(hs[1]); addSpot('stocking', d.x, d.z);
  d = doorOf(hs[2]); addSpot('wrap', d.x, d.z);
  d = doorOf(hs[3]); addSpot('list', d.x, d.z);
  d = doorOf(hs[4]); addSpot('stocking', d.x, d.z);
  // the chimney jobs: on the snow by the wall under the chimney (no one climbs roofs)
  for (const h of [hs[5], hs[6]]) { const g = underChimney(h); addSpot('chimney', g.x, g.z); }
  addSpot('sleigh', LINES[1] + 2, 10); addSpot('sleigh', -50, LINES[2] - 2);
  addSpot('reindeer', LINES[2] - 2, -40); addSpot('reindeer', -45, LINES[1] + 2);
  const p = town.plaza; addSpot('tree', p.x + p.r + 1.2, p.z);
}
const treeSpot = spots.find((s) => s.kind === 'tree')!;
// this round's tasks: five jobs of different kinds, dealt from the spots. Only these count (and show a ring, a name and
// an arrow at the screen edge); all five done fills the meter and opens the star at the town tree
const TASKS = 5;
let tasks: Spot[] = []; const taskDone = new Set<Spot>();
const openTask = (s: Spot) => s.kind === 'tree' ? meter >= 100 : tasks.includes(s) && !taskDone.has(s);
function dealTasks() {
  const kinds = (['list', 'wrap', 'stocking', 'chimney', 'sleigh', 'reindeer'] as MK[]).sort(() => rand() - 0.5).slice(0, TASKS);
  tasks = kinds.map((k) => { const c = spots.filter((q) => q.kind === k); return c[Math.floor(rand() * c.length)]; });
  taskDone.clear(); renderTasks();
}
/** the task list on screen: an icon and a name per task, crossed off with a tick when done; the star last */
function renderTasks() {
  const el = $('tasks'), rows = tasks.map((t) => `<li class="${taskDone.has(t) ? 'done' : ''}"><img src="ui/hunt/m-${t.kind}.webp" alt=""><span>${MIS[t.kind].name}</span></li>`);
  if (meter >= 100 && tasks.length) rows.push(`<li class="star"><img src="ui/hunt/m-star.webp" alt=""><span>${W.starTask}</span></li>`);
  el.innerHTML = `<b>${W.tasks}</b><ul>${rows.join('')}</ul>`;
}
// an arrow on the screen's edge for each open task out of sight, pointing the way, with the task's icon
const arrowEls: { el: HTMLElement; tip: HTMLElement; img: HTMLImageElement; k: string }[] = [], ARV = new THREE.Vector3();
function taskArrows() {
  const open = outcome || mg.isOpen ? [] : spots.filter(openTask), w = innerWidth, h = innerHeight, pad = innerHeight <= 520 ? 28 : 40;
  // an arrow on the left edge would sit on the task list: it goes just right of the list instead
  const tl = open.length ? $('tasks').getBoundingClientRect() : null;
  open.forEach((s, i) => {
    let a = arrowEls[i];
    if (!a) { const el = document.createElement('div'); el.className = 'tarrow'; el.innerHTML = '<i></i><img alt="">'; $('arrows').append(el); a = { el, tip: el.firstElementChild as HTMLElement, img: el.lastElementChild as HTMLImageElement, k: '' }; arrowEls.push(a); }
    ARV.set(s.x, s.y + 1.6, s.z).project(cam);
    const behind = ARV.z > 1; let x = ARV.x, y = ARV.y; if (behind) { x = -x; y = -y; if (Math.abs(y) < 0.3) y = -1; }
    if (!behind && Math.abs(x) < 0.94 && Math.abs(y) < 0.9) { a.el.style.display = 'none'; return; } // in sight: its ring and name say it
    const sx = (x * w) / 2, sy = (-y * h) / 2, k = Math.min((w / 2 - pad) / Math.max(1e-6, Math.abs(sx)), (h / 2 - pad) / Math.max(1e-6, Math.abs(sy)));
    let px = w / 2 + sx * k; const py = h / 2 + sy * k;
    if (tl && tl.width && py > tl.top - pad && py < tl.bottom + pad && px < tl.right + pad) px = tl.right + pad;
    a.el.style.display = ''; a.el.style.transform = `translate(${px.toFixed(1)}px,${py.toFixed(1)}px)`;
    a.tip.style.transform = `rotate(${Math.atan2(sy, sx).toFixed(3)}rad)`;
    const kind = s.kind === 'tree' ? 'm-star' : 'm-' + s.kind; if (a.k !== kind) { a.k = kind; a.img.src = `ui/hunt/${kind}.webp`; }
  });
  for (let i = open.length; i < arrowEls.length; i++) arrowEls[i].el.style.display = 'none';
}
// the things at the sleigh and reindeer jobs, parked at the kerb on the far side of the ring from the road's middle
const deer: Deer[] = [];
for (const s of spots) {
  if (s.kind !== 'sleigh' && s.kind !== 'reindeer') continue;
  const vx = LINES.find((c) => Math.abs(s.x - c) <= 4), hz = LINES.find((c) => Math.abs(s.z - c) <= 4);
  const [ox, oz] = vx !== undefined ? [Math.sign(s.x - vx) || 1, 0] : [0, Math.sign(s.z - (hz ?? s.z)) || 1];
  if (s.kind === 'sleigh') placeSleigh(scene, town, s.x, s.z, ox, oz);
  else deer.push(placeReindeer(scene, town, s.x, s.z, ox, oz, deer.length === 0));
}
// the town tree in the plaza: its lights and baubles grow with the gift meter, the star lights up when it is hung
const tree = new TownTree(scene, town.plaza.x, town.plaza.z); tree.starLit = false;
let treeAt = -1;
function treeShow(up = false) { tree.set({ lv: Math.floor(meter / 20), n: meter % 20, goal: 20 }, up); treeAt = meter; }
const botSpots = spots.filter((s) => s.ground && s.kind !== 'tree');

// ------------------------------------------------------------------ characters
const M = {
  red: new THREE.MeshStandardMaterial({ color: 0xc8352a, roughness: 0.85 }), white: new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.9 }),
  skin: new THREE.MeshStandardMaterial({ color: 0xf2c4a4, roughness: 0.8 }), black: new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.7 }),
};
const KID_COL = [0x3a8ee6, 0x2fbf71, 0xb45ce0];
/** clay kids, one per look, built once and reused across rounds */
const kidPool: { root: THREE.Group; anim: KidAnim }[] = [];
function kidMesh(i: number) {
  let k = kidPool[i];
  if (!k) { const rig = makeKid(i % 3); k = kidPool[i] = { root: rig.root, anim: new KidAnim(rig) }; k.anim.book = attachSongbook(rig); }
  k.anim.reset(); scene.add(k.root); return k;
}

// ------------------------------------------------------------------ sound (synth, positional)
let ac: AudioContext | null = null; let master: GainNode;
/** everything but the freeze sounds and my own goes through town: ducked to 25% while I am frozen (only the wind is left) */
let townBus: GainNode;
/** VARCO samples: the whistle, the release peeps, a boot in snow, and each mission's work and slip sound.
 *  A sound is played by its kind: 'wrap' plays wrap-work, 'slip-wrap' plays wrap-slip. Until a file is in (or if it
 *  fails to load) the synth below plays instead */
const KINDS = ['list', 'wrap', 'stocking', 'chimney', 'sleigh', 'reindeer', 'tree'] as const;
/** every sound in the game is a VARCO clip (V8 sfx_generate, cut by tools/sfx-trim.py): no synth */
const CUES = ['snow-1', 'snow-2', 'snow-3', 'snow-4', 'kstep', 'throw', 'grumble', 'caught', 'star', 'last', 'scrub-chimney', 'cap-chimney', 'brush-reindeer', 'hay-reindeer', 'tick-sleigh', 'seat-star', 'plug-star'];
const SAMPLES = ['whistle', 'whistle-end', 'crunch', 'bells-far', 'bells-near', ...CUES, ...KINDS.flatMap((k) => [`${k}-work`, `${k}-slip`])];
/** a santa's step is a boot in the snow: one of four crunches, never the same one twice running */
let lastSnow = 0;
const snowStep = () => { let n = 1 + Math.floor(Math.random() * 3); if (n >= lastSnow) n++; lastSnow = n; return 'snow-' + n; };
const sampleOf = (kind: string) => kind === 'step' ? snowStep() : kind.startsWith('slip-') ? kind.slice(5) + '-slip' : (KINDS as readonly string[]).includes(kind) ? kind + '-work' : kind;
/** the files are all cut to the same peak: a work sound sits well under a slip */
const GAIN: Record<string, number> = { 'snow-1': 0.4, 'snow-2': 0.4, 'snow-3': 0.46, 'snow-4': 0.42, kstep: 0.3, throw: 0.6, grumble: 0.8, 'scrub-chimney': 0.5, 'brush-reindeer': 0.6, 'hay-reindeer': 0.6, 'tick-sleigh': 0.5, 'seat-star': 0.7, 'plug-star': 0.6 };
const sampleGain = (name: string) => GAIN[name] ?? (name.endsWith('-work') ? 0.45 : 1);
const sampleBuf: Record<string, AudioBuffer> = {};
/** made and woken on any gesture (iOS: touchend and click count, touchstart may not; after a call or alarm the
 *  context is 'interrupted', not 'suspended', so anything but running is resumed) */
const bgm = new Audio(); let bgmGain: GainNode; const BGM_VOL = 0.32;
/** every sound ships as Ogg Vorbis and as AAC (tools/m4a.py): Safari before 18.4 (iOS too) cannot decode Vorbis */
const AX = bgm.canPlayType('audio/ogg; codecs="vorbis"') ? 'ogg' : 'm4a';
// the music starts buffering with the page (crossOrigin before src), not at the first tap
bgm.crossOrigin = 'anonymous'; bgm.loop = true; bgm.preload = 'auto'; bgm.src = `music/hunt-bgm.${AX}`;
/** sound files fetched while the first card shows: decoding needs the AudioContext (a tap), the download does not.
 *  Each file's bytes are handed out once (decodeAudioData detaches them) */
const fetched = new Map<string, Promise<ArrayBuffer>>();
const bytes = (url: string) => { const p = fetched.get(url) ?? fetch(url).then((r) => r.arrayBuffer()); fetched.delete(url); return p; };
/** the settings card's two sliders, 0..1, kept in this browser. Music has its own bus straight to the speakers, so the
 *  effects slider (master) never touches it; a freeze ducks both */
const volOf = (k: string) => { try { const v = localStorage.getItem(k); return v === null ? 1 : Math.min(1, Math.max(0, +v || 0)); } catch { return 1; } };
const vol = { music: volOf('hunt-vol-music'), sfx: volOf('hunt-vol-sfx') };
let musicBus: GainNode, musicDuck: GainNode;
function setVol(k: 'music' | 'sfx', v: number) {
  vol[k] = v; try { localStorage.setItem('hunt-vol-' + k, String(v)); } catch { /* private mode */ }
  if (!ac) return; const g = (k === 'music' ? musicBus : master).gain, t = ac.currentTime;
  g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(k === 'music' ? v : 0.9 * v, t + 0.05);
}
/** the music under the end card: softer */
function bgmLevel(v: number) { if (!ac) return; const t = ac.currentTime, g = bgmGain.gain; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(v, t + 1); }
function audio() {
  if (ac) { if (ac.state !== 'running' && !document.hidden) ac.resume().catch(() => {}); if (bgm.paused && !document.hidden) bgm.play().catch(() => {}); return; }
  try { (navigator as unknown as { audioSession?: { type: string } }).audioSession!.type = 'playback'; } catch { /* not Safari 16.4+ */ }
  ac = new AudioContext(); master = ac.createGain(); master.gain.value = 0.9 * vol.sfx; master.connect(ac.destination); townBus = ac.createGain(); townBus.connect(master);
  for (const n of SAMPLES) bytes(`sfx/hunt/${n}.${AX}`).then((a) => ac!.decodeAudioData(a)).then((b) => { sampleBuf[n] = b; }).catch(() => {});
  // town wind: a short VARCO loop held in memory, straight to master (it is what is left in a freeze)
  bytes(`sfx/hunt/town-amb.${AX}`).then((a) => ac!.decodeAudioData(a)).then((b) => {
    const s = ac!.createBufferSource(), g = ac!.createGain(); s.buffer = b; s.loop = true; g.gain.value = 0.55; s.connect(g); g.connect(master); s.start(); }).catch(() => {});
  // fires: one short crackle loop, each hearth at its own speed and start so they never tick together
  bytes(`sfx/hunt/fire.${AX}`).then((a) => ac!.decodeAudioData(a)).then((b) => {
    for (const h of hearths) {
      const c = ac!, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createPanner();
      s.buffer = b; s.loop = true; s.playbackRate.value = 0.9 + Math.random() * 0.2; f.type = 'lowpass'; f.frequency.value = 2400; g.gain.value = 0.7;
      p.panningModel = 'equalpower'; p.distanceModel = 'linear'; p.refDistance = 3; p.maxDistance = 16; p.positionX.value = h.x; p.positionY.value = 1; p.positionZ.value = h.z;
      s.connect(f); f.connect(g); g.connect(p); p.connect(townBus); s.start(0, Math.random() * b.duration);
    }
  }).catch(() => {});
  // music: a two-minute VARCO track streamed (decoded it would be ~45 MB), through town so a freeze ducks it too.
  // Its level is a GainNode: iOS ignores <audio>.volume
  bgmGain = ac.createGain(); bgmGain.gain.value = BGM_VOL; musicDuck = ac.createGain(); musicBus = ac.createGain(); musicBus.gain.value = vol.music; musicBus.connect(ac.destination);
  ac.createMediaElementSource(bgm).connect(bgmGain).connect(musicDuck).connect(musicBus);
  bgm.play().catch(() => {});
}
for (const ev of ['pointerdown', 'touchend', 'click', 'keydown']) addEventListener(ev, audio, { passive: true });
document.addEventListener('visibilitychange', () => { if (!ac) return; if (document.hidden) { bgm.pause(); ac.suspend().catch(() => {}); } else { ac.resume().catch(() => {}); bgm.play().catch(() => {}); } });
/** a sleigh somewhere out in the night: bells from a random side every 14 to 32 s (scenery: the kids do not hear it) */
let bellsAt = 8;
function townBells() {
  if (!ac || ac.currentTime < bellsAt) return; bellsAt = ac.currentTime + 14 + Math.random() * 18;
  const far = Math.random() < 0.7, b = sampleBuf[far ? 'bells-far' : 'bells-near']; if (!b) return;
  const a = Math.random() * Math.PI * 2, d = far ? 30 : 18, c = ac, s = c.createBufferSource(), g = c.createGain(), p = c.createPanner();
  p.panningModel = 'equalpower'; p.refDistance = 10; p.positionX.value = cam.position.x + Math.cos(a) * d; p.positionY.value = 2; p.positionZ.value = cam.position.z + Math.sin(a) * d;
  s.buffer = b; g.gain.value = far ? 0.5 : 0.3; s.connect(g); g.connect(p); p.connect(townBus); s.onended = () => { s.disconnect(); g.disconnect(); p.disconnect(); }; s.start();
}
function panner(x: number, y: number, z: number, out: AudioNode) { const p = ac!.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 3; p.rolloffFactor = 1.2; p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; p.connect(out); return p; }
/** own: my santa's sound (not ducked in a freeze: it is the one I must hear) */
/** how many times each sound was asked for (read by tests through __h) */
const sfxCount: Record<string, number> = {};
function play(kind: string, x: number, y: number, z: number, loud: number, own = false) {
  sfxCount[kind] = (sfxCount[kind] ?? 0) + 1;
  if (!ac) return; const name = sampleOf(kind), sample = sampleBuf[name], freeze = name === 'whistle' || name === 'whistle-end' || name === 'crunch';
  if (!sample) return; // still loading (or failed): silence, never a made-up sound
  const v = 0.25 + loud * 0.75, s = ac.createBufferSource(), g = ac.createGain(); s.buffer = sample; g.gain.value = v * sampleGain(name); s.connect(g);
  // steps: each a little higher or lower (a crowd of the same four crunches would tick), my own a touch nearer
  if (kind === 'step' || kind === 'kstep') { s.playbackRate.value = 0.9 + Math.random() * 0.2; if (own) g.gain.value *= 1.5; }
  // caught: the round's end, heard flat, not from a place
  const p = name === 'caught' ? null : panner(x, y + 1, z, own || freeze ? master : townBus); g.connect(p ?? master);
  s.onended = () => { s.disconnect(); g.disconnect(); p?.disconnect(); }; s.start();
}

/** the dance song: the dancer's song (its number comes with the dance) looped from each dancing body for as long as it
 *  dances. A sneak dance's is heard by others only within DANCE_HEAR metres, a forced one's across the street (louder);
 *  my own always. Mine goes straight out, the others' through the town (ducked in a freeze).
 *  Songs are fetched and decoded when first danced to, not with the rest (decoded, each is ~1.5 MB: a phone keeps at
 *  most SONG_KEEP of them, dropping the longest unused one not playing) */
const songs = new Map<THREE.Object3D, { s: AudioBufferSourceNode; g: GainNode; p: PannerNode; loud: boolean; mine: boolean; song: number; seen: number }>();
const songBuf = new Map<number, AudioBuffer>(), songLoading = new Set<number>(), songUsed = new Map<number, number>(), SONG_KEEP = 4;
let songFrame = 0;
function songGet(n: number): AudioBuffer | undefined {
  songUsed.set(n, performance.now());
  const b = songBuf.get(n); if (b || songLoading.has(n) || !ac) return b;
  songLoading.add(n);
  fetch(`sfx/hunt/${songFile(n)}.${AX}`).then((r) => r.arrayBuffer()).then((a) => ac!.decodeAudioData(a)).then((buf) => {
    songBuf.set(n, buf);
    const playing = new Set([...songs.values()].map((o) => o.song));
    while (songBuf.size > SONG_KEEP) {
      const old = [...songBuf.keys()].filter((k) => !playing.has(k) && k !== n).sort((p, q) => (songUsed.get(p) ?? 0) - (songUsed.get(q) ?? 0))[0];
      if (old === undefined) break; songBuf.delete(old);
    }
  }).catch(() => {}).finally(() => songLoading.delete(n));
  return undefined;
}
/** a song whose body was not seen this frame (gone, hidden, left the game) stops: nothing plays on with no one there */
function songsSweep() { for (const [k, o] of songs) if (o.seen !== songFrame) songStop(k); songFrame++; }
function songStop(key: THREE.Object3D) {
  const o = songs.get(key); if (!o || !ac) return; songs.delete(key);
  const t = ac.currentTime; o.g.gain.cancelScheduledValues(t); o.g.gain.setValueAtTime(o.g.gain.value, t); o.g.gain.linearRampToValueAtTime(0, t + 0.25);
  o.s.stop(t + 0.3); o.s.onended = () => { o.s.disconnect(); o.g.disconnect(); o.p.disconnect(); };
}
function danceSong(key: THREE.Object3D, dancing: boolean, loud: boolean, mine: boolean, song: number, x: number, y: number, z: number) {
  let o = songs.get(key);
  if (o && (!dancing || o.loud !== loud || o.mine !== mine || o.song !== song)) { songStop(key); o = undefined; }
  if (!dancing || !ac) return;
  if (!o) {
    const b = songGet(song % DANCE_SONGS); if (!b) return; // still coming: it starts once in
    const s = ac.createBufferSource(), g = ac.createGain(), p = panner(x, y + 1, z, mine ? master : townBus);
    s.buffer = b; s.loop = true; g.gain.value = 0; s.connect(g); g.connect(p); s.start();
    o = { s, g, p, loud, mine, song, seen: songFrame }; songs.set(key, o);
  }
  o.seen = songFrame;
  o.p.positionX.value = x; o.p.positionY.value = y + 1; o.p.positionZ.value = z;
  const d = Math.hypot(x - cam.position.x, z - cam.position.z), far = !mine && !loud ? Math.min(1, Math.max(0, (DANCE_HEAR - d) / 3)) : 1;
  o.g.gain.value = (mine ? 0.65 : 0.55) * (loud ? 1.3 : 0.85) * far; // the loops are cut to the same peak
}
function songsStop() { for (const k of [...songs.keys()]) songStop(k); }

// ------------------------------------------------------------------ bodies
interface Body { slot: number; real: boolean; x: number; y: number; z: number; yaw: number; speed: number; mesh: THREE.Group; body: THREE.Group; anim: Animator; tag: THREE.Sprite;
  path: { x: number; z: number }[]; wait: number; fake: { s: Spot; beat: number; st: StepState } | null; off: [number, number]; stepT: number; stuck: number; px: number; pz: number;
  /** own walking pace, a pause in the middle of a walk */
  pace: number; pause: number;
  /** a bot's own dash (seconds left) and hop (height off the ground, upward speed): people run and jump too */
  sprint: number; hop: number; vy: number;
  /** online: driven by my own player (mine), by the network (remote: pose in t), in the snowman jail; a mark over it */
  mine: boolean; remote: boolean; jailed: boolean; air: number; t: Pose | null; mark: THREE.Sprite | null }
/** a pose heard over the network: the body eases towards it */
interface Pose { x: number; y: number; z: number; yaw: number; spd: number; air: number }
const BOTS = 30;
const bodies: Body[] = [];
const input = new Input(canvas);
const player = new Player(town);
// no climbing onto roofs and walls, and a jump about as high as a bot's hop: nothing a player can do that a bot never does
player.climb = false; player.jumpV = 6.8;
let realSlot = 0;
let T = 0, meter = 0, outcome: '' | 'caught' | 'win' | 'timeout' | 'fled' = '';
interface Ev { kind: string; x: number; y: number; z: number; loud: number; src: number }
const events: Ev[] = [];
/** a sound event the kids hear (kind) and the sound it makes (sfx: a slip sounds like its own mission's slip) */
function emit(kind: string, b: Body, loud: number, sfx = kind) {
  events.push({ kind, x: b.x, y: b.y, z: b.z, loud, src: b.slot }); heard(sfx, b.x, b.y, b.z, loud, b.slot);
  if (net && isHost) netEv.push(['s', sfx, r2(b.x), r2(b.y), r2(b.z), r2(loud), b.slot]);
}
/** a sound in the town as I hear it: footsteps only from close by (my own always) */
function heard(sfx: string, x: number, y: number, z: number, loud: number, src: number) {
  const mine = src >= 0 && src === realSlot, d = Math.hypot(x - cam.position.x, z - cam.position.z);
  if (!sfx) return; // a sound only the kids hear (a dance: its song plays from the dancer, danceSongs)
  if (sfx !== 'step' || d < (mine ? 99 : 12)) play(sfx, x, y, z, loud, mine);
}
/** a sound that is not a santa's (a whistle, a throw, the catch): played here and, online, sent to everyone */
function noise(name: string, x: number, y: number, z: number, loud: number) { play(name, x, y, z, loud); if (net && isHost) netEv.push(['s', name, r2(x), r2(y), r2(z), r2(loud), -1]); }
/** a sound my own santa makes: the host hears it in the sim; a guest plays it and tells the host */
function mySound(kind: string, loud: number, sfx = kind) {
  const b = bodies[realSlot]; if (!b) return;
  if (isHost) { emit(kind, b, loud, sfx); return; }
  heard(sfx, b.x, b.y, b.z, loud, b.slot); net!.send('act', { k: 'snd', kind, loud: r2(loud), sfx });
}

// ------------------------------------------------------------------ kids
interface Kid { i: number; x: number; y: number; z: number; yaw: number; mesh: THREE.Group; anim: KidAnim; spd: number; path: { x: number; z: number }[]; susp: Map<number, number>; stun: number; cd: number; balls: number;
  clue: { x: number; z: number; w: number; t: number } | null; think: number; target: number; stuck: number; bubble: THREE.Sprite | null; bubbleT: number; ring: THREE.Mesh;
  freezeCd: number; froze: Set<number>;
  /** out of the round: every snowball thrown (3 a round, none come back) */
  out: boolean;
  /** a person plays this kid (no AI); mine: me; t: its pose from the network */
  human: boolean; mine: boolean; t: Pose | null }
const kids: Kid[] = [];
/** kids are quicker than santas: an AI kid strolls at KID_WALK and chases at KID_CHASE (a santa walks 4.4, runs 6.6);
 *  a person playing a kid walks and runs faster than a santa too */
const KID_WALK = 3.4, KID_CHASE = 5.2;
const SANTA_RUN = { walk: 4.4, sprint: 6.6 }, KID_RUN = { walk: 5.2, sprint: 8.2 };
let TH = 2.2;
const KNOB = { hear: 1, err: 1 };
/** a snowball flying straight: where it is, its velocity, how much further it may go */
interface Ball { m: THREE.Mesh; x: number; y: number; z: number; vx: number; vy: number; vz: number; left: number; by: Kid; /** seen only: the host judges the hit */ vis?: boolean }
/** a throw flies straight at this speed (12 m in about half a second: a walking santa must be led) */
const BALL_SPEED = 22;
const balls: Ball[] = [];
const ballGeo = new THREE.SphereGeometry(0.16, 10, 8);

// ------------------------------------------------------------------ freeze whistle
// A kid blows its whistle: every santa within FREEZE_RADIUS freezes until the double peep (2 to 3 s, not known ahead).
// Bots stop dead in their pose and go silent. I am safe standing still; moving after the grace is a crunch in the snow
// where I stand, a sound the kids hear (and any sound made inside a freeze counts double for them).
interface Freeze { by: Kid; x: number; z: number; t: number; end: number }
const freezes: Freeze[] = [];
const inFreeze = (b: { x: number; z: number }, f: Freeze) => Math.hypot(b.x - f.x, b.z - f.z) <= FREEZE_RADIUS;
/** is this point inside any freeze going on now (two overlapping freezes hold until the later release) */
const frozen = (b: { x: number; z: number }) => freezes.some((f) => inFreeze(b, f));
/** a bot hears the whistle and stops a moment later, like a person would (0.35 to 0.65 s, its own each) */
const botReact = (b: Body) => 0.35 + ((Math.sin(b.slot * 91.7 + 13.1) * 43758.5453) % 1 + 1) % 1 * 0.3;
const botFrozen = (b: Body) => freezes.some((f) => inFreeze(b, f) && T >= f.t + botReact(b));
/** the freeze I am in, if any */
const myFreeze = () => { const me = bodies[realSlot]; return me && !me.jailed ? freezes.find((f) => inFreeze(me, f)) : undefined; };
function startFreeze(k: Kid) {
  k.freezeCd = FREEZE_COOLDOWN; k.path.length = 0; say(k, 'whistleSay');
  freezes.push({ by: k, x: k.x, z: k.z, t: T, end: T + FREEZE_MIN + rand() * (FREEZE_MAX - FREEZE_MIN) });
  noise('whistle', k.x, k.y, k.z, 0.9);
}
/** when my santa was last heard moving in a freeze (one clock for all freezes: two at once still tell once a second) */
let myTold = -99;
/** my santa in a freeze: trying to move or jump after the grace is heard, at most once per FREEZE_TELL_GAP. Judged on
 *  what I do, not on the body: a santa who lets go within the grace is safe even while it slides to a stop */
function watchMe(trying: boolean) {
  if (!trying || T - myTold < FREEZE_TELL_GAP) return;
  const me = bodies[realSlot]; if (!me || me.jailed) return;
  if (freezes.some((f) => inFreeze(me, f) && T >= f.t + FREEZE_GRACE)) { myTold = T; mySound('freezeMove', 0.8, 'crunch'); }
}
// ------------------------------------------------------------------ the urge to dance (src/hunt/dance.ts)
let urge = 0, urgeRate = 100 / URGE_FILL_SEC, lastClip = -1, forcedAt = -99, danced = false;
let myDance: { t: number; clip: number; forced: boolean; heardAt: number; song: number } | null = null;
let lastSong = -1;
/** my santa dances: one I let out (G / the button; it goes on until I move or press again) or one I could not hold in
 *  (a full gauge: FORCED_SEC, held in place, and loud). The kids hear it now and again while it lasts (the song itself
 *  plays from the body: danceSongs) */
function startDance(forced: boolean) {
  const me = bodies[realSlot];
  if (!forced && myDance && !myDance.forced) { myDance = null; return; } // pressed again: stop
  if (!me || me.jailed || myDance || outcome || phase !== 'play' || myRole !== 'santa' || T < SANTA_GO_SEC || !DANCES.length) return;
  if (mg.isOpen) { if (!forced) return; mg.close(); }
  const clip = pickDance(lastClip); lastClip = clip;
  lastSong = pickSong(lastSong); myDance = { t: 0, clip, forced, heardAt: 0, song: lastSong }; if (!forced) danced = true;
  if (forced) forcedAt = T;
  mySound('dance', forced ? FORCED_LOUD : DANCE_LOUD, ''); // the kids' ears only: the song is the body's own
}
/** the gauge fills through the round; a dance empties it as it goes (a forced one all of it, over its length) */
function urgeStep(dt: number, moving: boolean) {
  const me = bodies[realSlot];
  if (!me || myRole !== 'santa' || outcome || phase !== 'play') { myDance = null; return; }
  if (me.jailed) { myDance = null; return; }
  if (myDance && !myDance.forced && moving) myDance = null; // I walked (or jumped) off: the dance is over
  if (myDance) {
    const d = myDance; d.t += dt;
    urge = Math.max(0, urge - (100 / (d.forced ? FORCED_SEC : DANCE_SEC)) * dt);
    if (d.t - d.heardAt >= DANCE_EVERY) { d.heardAt = d.t; mySound('dance', d.forced ? FORCED_LOUD : DANCE_LOUD, ''); }
    if (d.t >= (Math.floor((d.t - dt) / DANCE_SWITCH) + 1) * DANCE_SWITCH) { d.clip = pickDance(d.clip); lastClip = d.clip; } // on to another one, on the bar
    if (d.forced && d.t >= FORCED_SEC) { myDance = null; urge = 0; }
  } else if (T >= SANTA_GO_SEC) { urge = Math.min(100, urge + urgeRate * dt); if (urge >= 100) startDance(true); }
}
function stepFreezes() {
  for (let n = freezes.length - 1; n >= 0; n--) {
    const f = freezes[n]; if (T < f.end) continue;
    freezes.splice(n, 1);
    // the release peeps only when nothing overlapping still holds: a peep is the only cue to move
    if (!freezes.some((g) => Math.hypot(g.x - f.x, g.z - f.z) <= FREEZE_RADIUS * 2)) noise('whistle-end', f.x, 0, f.z, 0.8);
  }
}
/** my ears in a freeze: the town goes quiet and the screen frosts over */
let quiet = false;
function freezeScreen() {
  const on = !outcome && !!myFreeze(); if (on === quiet) return; quiet = on;
  document.body.classList.toggle('frozen', on);
  if (ac) for (const g of [townBus.gain, musicDuck.gain]) { const t = ac.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(on ? 0.25 : 1, t + 0.25); }
}

/** a mark over a body (a fellow santa during the round, the real santas at the end): freed with the round */
function markBody(b: Body, text: string, color: string) { dropMark(b); b.mark = labelSprite(text, color); scene.add(b.mark); }
function dropMark(b: Body) { if (!b.mark) return; scene.remove(b.mark); const m = b.mark.material as THREE.SpriteMaterial; m.map?.dispose(); m.dispose(); b.mark = null; }

function reset() {
  spectEnd();
  for (const b of bodies) { scene.remove(b.tag); dropMark(b); }
  for (const k of kids) { scene.remove(k.mesh); scene.remove(k.ring); k.ring.geometry.dispose(); (k.ring.material as THREE.Material).dispose(); if (k.bubble) scene.remove(k.bubble); } // rings are made per round
  for (const b of balls) scene.remove(b.m);
  songsStop(); lobbyDance = -1;
  bodies.length = 0; kids.length = 0; balls.length = 0; events.length = 0; freezes.length = 0; myTold = -99; freezeScreen();
  urge = 0; myDance = null; forcedAt = -99; urgeRate = 100 / (URGE_FILL_SEC + (rand() * 2 - 1) * URGE_FILL_VAR);
  bgmLevel(BGM_VOL); T = 0; meter = 0; doneTotal = 0; lastGiven = false; lastShown = false; alertKey = ''; rankSent = false; bgm.playbackRate = 1; tree.starLit = false; treeShow(); outcome = ''; mg.clear(); for (const s of spots) s.cool = 0;
  netEv.length = 0; wasJailed = false; rescueT = 0; lastSnapAt = performance.now(); claiming = false;
  if (myRole === 'santa') dealTasks(); else { tasks = []; taskDone.clear(); kidPanel = ''; }
  $('end').classList.remove('show'); document.body.classList.remove('ended');
  // the real santas: alone, one body at random is mine; online the server dealt them (the host knows all, a guest
  // only its own)
  const reals = roles ? Object.values(roles.santa) : [];
  if (!net) { realSlot = Math.floor(rand() * nBodies); reals.push(realSlot); }
  nSantas = net ? (roles ? reals.length : 1) : 1;
  for (let s = 0; s < Math.max(nBodies, plushPool.length); s++) {
    if (s >= nBodies) { plushPool[s].root.visible = false; continue; }
    const p = roadPoint(), pl = plushPool[s] ?? (plushPool[s] = plushSanta()), tag = labelSprite('#' + s, '#cfe'); scene.add(tag); pl.root.visible = true; pl.anim.reset(); pl.body.position.y = -GROUND_Y * SCALE; pl.body.rotation.set(0, 0, 0);
    const mine = s === realSlot, real = isHost ? reals.includes(s) || mine : mine;
    bodies.push({ slot: s, real, x: p.x, y: 0, z: p.z, yaw: 0, speed: 0, mesh: pl.root, body: pl.body, anim: pl.anim, tag, path: [], wait: R(0, 3), fake: null, off: [R(-2.2, 2.2), R(-2.2, 2.2)], stepT: R(0, 0.6), stuck: 0, px: p.x, pz: p.z, pace: R(1.9, 2.6), pause: 0, sprint: 0, hop: 0, vy: 0,
      mine, remote: !mine && (isHost ? accOfSlot.has(s) : true), jailed: false, air: 0, t: null, mark: null });
  }
  for (const m of mates) if (bodies[m]) markBody(bodies[m], W.mate, '#9ff0a8');
  for (let i = 0; i < nKids; i++) {
    const p = roadPoint(); const ring = new THREE.Mesh(new THREE.RingGeometry(0.7, 0.85, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: KID_COL[i % KID_COL.length], depthWrite: false }));
    scene.add(ring); const mine = i === myKid, human = mine || accOfKid.has(i);
    kids.push({ i, x: p.x, y: 0, z: p.z, yaw: 0, mesh: kidMesh(i).root, anim: kidPool[i].anim, spd: 0, path: [], susp: new Map(), stun: 0, cd: 0, balls: SNOWBALLS, clue: null, think: R(0, 0.3), target: -1, stuck: 0, bubble: null, bubbleT: 0, ring, freezeCd: human ? 10 : R(8, 16), froze: new Set(), out: false,
      human, mine, t: null });
  }
  const av = bodies[realSlot] ?? kids[myKid];
  if (av) { const sp = startPoint(); av.x = sp.x; av.z = sp.z; av.yaw = sp.yaw; if ('px' in av) { av.px = sp.x; av.pz = sp.z; } player.place(sp.x, sp.z, sp.yaw); input.yaw = sp.yaw; input.pitch = -0.12; }
}

function walkTo(o: { x: number; y: number; z: number; yaw: number; path: { x: number; z: number }[]; stuck: number }, sp: number, dt: number) {
  const w = o.path[0]; if (!w) return 0;
  const dx = w.x - o.x, dz = w.z - o.z, d = Math.hypot(dx, dz);
  if (d < 0.6) { o.path.shift(); return sp; }
  let nx = o.x + dx / d * sp * dt, nz = o.z + dz / d * sp * dt;
  if (blocked(nx, nz, o.y) && !blocked(o.x, o.z, o.y)) { // slide along (a body already inside something walks straight out)
    const sx = o.x + Math.sign(dx) * sp * dt; const sz = o.z + Math.sign(dz) * sp * dt;
    if (!blocked(sx, o.z, o.y)) { nx = sx; nz = o.z; } else if (!blocked(o.x, sz, o.y)) { nx = o.x; nz = sz; } else { o.stuck += dt; if (o.stuck > 1.5) { o.path.length = 0; o.stuck = 0; } return 0; }
  }
  o.x = nx; o.z = nz; o.y = floorAt(town, nx, nz, o.y + 0.5); o.yaw = Math.atan2(dx, dz); return sp;
}

/** a straight walk on open ground from here: 4 to 15 m, roughly towards `dir` if given (radians, 0 = +z), never
 *  through a wall, onto a step up or out of the play area. Null when nothing fits in a few tries */
function freeLeg(b: { x: number; z: number }, dir?: number, far = 18): { x: number; z: number }[] | null {
  for (let n = 0; n < 10; n++) {
    const a = dir === undefined ? R(0, Math.PI * 2) : dir + R(-0.8, 0.8), d = R(4, far);
    const tx = b.x + Math.sin(a) * d, tz = b.z + Math.cos(a) * d;
    if (tx < LO - 5 || tx > HI + 5 || tz < LO - 5 || tz > HI + 5) continue;
    if (clearWay(b.x, b.z, tx, tz)) return [{ x: tx, z: tz }];
  }
  return null;
}
/** a straight walk from a to b on open ground: nothing in the way, nothing to climb */
function clearWay(ax: number, az: number, bx: number, bz: number) {
  const d = Math.hypot(bx - ax, bz - az);
  for (let k = 1, m = Math.ceil(d / 0.5); k <= m; k++) {
    const x = ax + (bx - ax) * k / m, z = az + (bz - az) * k / m;
    if (blocked(x, z, 0) || floorAt(town, x, z, 0.4) >= 0.4) return false;
  }
  return true;
}
/** to a point: straight there when the way is open (between houses, across yards), else by the roads */
const goTo = (o: { x: number; z: number }, x: number, z: number) => (clearWay(o.x, o.z, x, z) ? [{ x, z }] : route(o.x, o.z, x, z, [0, 0]));

function stepBot(b: Body, dt: number) {
  // a hop: up and down again, a thump on landing (heard like the player's; silent in a freeze, which it lands into)
  if (b.hop > 0 || b.vy > 0) { b.vy -= 12 * dt; b.hop += b.vy * dt; if (b.hop <= 0) { b.hop = 0; b.vy = 0; if (!frozen(b)) emit('step', b, 0.3); } }
  if (botFrozen(b)) { b.speed = 0; b.sprint = 0; return; } // stop: no steps, the faked mission waits
  if (b.fake) { // a mission faked step by step at a person's pace, slipping now and then like one
    const f = b.fake; b.speed = 0; f.beat -= dt;
    if (f.beat <= 0) {
      f.beat = R(...BOT_BEAT);
      const r = stepResult(f.st, rand() >= BOT_SLIP), k = f.s.kind;
      emit(r.sound === 'slip' ? 'slip' : k, b, r.loud, r.sound === 'slip' ? 'slip-' + k : k);
      if (r.finished) { b.fake = null; b.wait = R(0.5, 2); }
    }
    return;
  }
  if (!b.fake && !b.hop && rand() < dt * (b.path.length ? 0.05 : 0.012)) b.vy = R(4.2, 5.2); // a hop now and then, more often on the move
  // standing still a bot keeps facing the way it was going: a player's santa only turns by walking, so turning on the
  // spot would give a bot away
  if (b.pause > 0) { b.pause -= dt; b.speed = 0; return; } // stopped mid-walk
  if (b.path.length) {
    b.sprint = Math.max(0, b.sprint - dt);
    if (!b.sprint && rand() < dt * 0.035) b.sprint = R(1.5, 3.5); // a dash for a bit, at the player's running pace
    b.speed = walkTo(b, b.sprint ? R(5.6, 6.4) : b.pace, dt);
    if (b.speed > 0) {
      b.stepT -= dt; if (b.stepT <= 0) { b.stepT = b.sprint ? 0.34 : 0.6; emit('step', b, b.sprint ? 0.22 : 0.12); }
      // people on a walk stop for a look now and then, or change their mind and head back the way they came
      if (rand() < dt * 0.07) { b.pause = R(0.6, 2.4); }
      else if (rand() < dt * 0.025) { const back = freeLeg(b, b.yaw + Math.PI); if (back) b.path = back; }
    }
    if (!b.path.length) {
      const s = botSpots.find((s) => Math.hypot(s.x - b.x, s.z - b.z) < 1.2);
      if (s && rand() < 0.8) b.fake = { s, beat: R(...BOT_BEAT), st: { kind: s.kind, done: 0 } };
      else b.wait = R(0.8, 4);
    }
    return;
  }
  b.speed = 0; b.wait -= dt;
  if (b.wait > 0) return;
  // next walk: a short stroll anywhere open (yards, kerbs, the plaza), a job spot nearby, or across town by the roads
  b.pace = THREE.MathUtils.clamp(b.pace * R(0.92, 1.08), 1.8, 2.7);
  const r = rand();
  if (r < 0.1) { // over to the tree on the crossroads for a look at it (everyone goes by the tree, not only the real santa)
    const a = rand() * Math.PI * 2, d = R(5.5, 9), P = town.plaza, x = P.x + Math.cos(a) * d, z = P.z + Math.sin(a) * d;
    if (!blocked(x, z, 0)) { b.path = route(b.x, b.z, x, z, b.off); return; }
  }
  if (r < 0.25) { const near4 = [...botSpots].sort((p, q) => Math.hypot(p.x - b.x, p.z - b.z) - Math.hypot(q.x - b.x, q.z - b.z)).slice(0, 4); const t = near4[Math.floor(rand() * 4)]; b.path = route(b.x, b.z, t.x, t.z, b.off); return; }
  const leg = r < 0.93 ? freeLeg(b) : null; // a cross-town walk takes as long as many strolls, so keep it rare
  if (leg) { b.path = leg; return; }
  const t = roadPoint(); b.path = route(b.x, b.z, t.x, t.z, b.off);
}

function hear(k: Kid, e: Ev) {
  if (e.src === -1) return;
  const d = Math.hypot(e.x - k.x, e.z - k.z), range = 40 * e.loud * KNOB.hear;
  if (d > range) return;
  const err = (2 + d * (1.2 - e.loud) * 0.5) * KNOB.err, a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * err;
  const cx = e.x + Math.cos(a) * r, cz = e.z + Math.sin(a) * r;
  const near = bodies.filter((b) => !b.jailed && Math.hypot(b.x - cx, b.z - cz) <= err);
  if (!near.length) return;
  const w = (e.kind === 'step' ? 0.15 : 1) * e.loud * 2 * (frozen(e) ? 2 : 1); // in a freeze every sound stands out
  for (const b of near) k.susp.set(b.slot, (k.susp.get(b.slot) ?? 0) + w / near.length);
  if (e.kind !== 'step' && (!k.clue || w > k.clue.w * 0.7 || T - k.clue.t > 8)) k.clue = { x: cx, z: cz, w, t: T };
}

function stepKid(k: Kid, dt: number) {
  k.cd -= dt; k.freezeCd -= dt;
  for (const [s, v] of k.susp) k.susp.set(s, v * Math.pow(0.97, dt));
  if (k.out || k.balls <= 0) { k.spd = 0; k.path = []; return; } // every snowball gone: out of the round
  if (k.stun > 0) { k.stun -= dt; return; }
  if (freezes.some((f) => f.by === k)) { k.spd = 0; return; } // whistling: stand and listen
  // eyes: running Santas and Santas up on roofs stand out
  for (const b of bodies) {
    const d = Math.hypot(b.x - k.x, b.z - k.z); if (b.jailed) continue;
    // a dancing santa is a real one (bots never dance)
    if (danceOf(b.air) >= 0 && d < KID_SEES_DANCE && los(k.x, k.z, b.x, b.z)) k.susp.set(b.slot, (k.susp.get(b.slot) ?? 0) + DANCE_SUSPICION * dt);
    if (d > 16) continue;
    let s = 0; if (b.speed > 5.5) s += 0.8; if (b.y + b.hop > 1.0) s += 1.2;
    if (s && los(k.x, k.z, b.x, b.z)) k.susp.set(b.slot, (k.susp.get(b.slot) ?? 0) + s * dt);
  }
  k.think -= dt;
  if (k.think <= 0) {
    k.think = 0.3;
    let top = -1, tv = 0; for (const [s, v] of k.susp) if (v > tv) { tv = v; top = s; }
    k.target = tv > TH * 0.5 && !bodies[top]?.jailed ? top : -1; // half sure: go look. The whistle settles it; sure: throw
    if (k.target >= 0) {
      const b = bodies[k.target], d = Math.hypot(b.x - k.x, b.z - k.z);
      if (d < 7 && k.freezeCd <= 0 && !k.froze.has(b.slot) && tv < TH * 1.6) { k.froze.add(b.slot); startFreeze(k); }
      else if (tv > TH && d < 9 && k.cd <= 0 && k.balls > 0 && los(k.x, k.z, b.x, b.z)) { throwBall(k, b); }
      else if (!k.path.length || Math.hypot(k.path[k.path.length - 1].x - b.x, k.path[k.path.length - 1].z - b.z) > 3) k.path = d < 12 ? [{ x: b.x, z: b.z }] : goTo(k, b.x, b.z);
    } else if (k.clue && T - k.clue.t < 20) {
      if (!k.path.length) k.path = goTo(k, k.clue.x, k.clue.z);
      if (Math.hypot(k.clue.x - k.x, k.clue.z - k.z) < 2) k.clue = null;
    } else if (!k.path.length) { // patrol: mostly free walks anywhere open (yards, between houses); sometimes across town by road
      const leg = rand() < 0.75 ? freeLeg(k, undefined, 24) : null;
      if (leg) k.path = leg; else { const p = roadPoint(); k.path = route(k.x, k.z, p.x, p.z, [0, 0]); }
    }
  }
  k.spd = walkTo(k, k.target >= 0 ? KID_CHASE : KID_WALK, dt);
}

/** an AI kid's throw: at where the santa will be in half a second (stopping or turning dodges it) */
function throwBall(k: Kid, b: Body) { const d = Math.hypot(b.x - k.x, b.z - k.z), lead = d / BALL_SPEED + 0.05; throwTo(k, b.x + Math.sin(b.yaw) * b.speed * lead, b.y + 1, b.z + Math.cos(b.yaw) * b.speed * lead); }
/** a snowball from the kid's hand straight at (tx, ty, tz) and on, THROW_RANGE at most; snowballs never run out, a
 *  throw waits THROW_CD */
function throwTo(k: Kid, tx: number, ty: number, tz: number) {
  k.cd = THROW_CD;
  const x0 = k.x, y0 = k.y + 1.25, z0 = k.z;
  let dx = tx - x0, dy = ty - y0, dz = tz - z0; const l = Math.hypot(dx, dy, dz);
  if (l < 0.3) { dx = Math.sin(k.yaw); dy = 0; dz = Math.cos(k.yaw); } else { dx /= l; dy /= l; dz /= l; }
  k.yaw = Math.atan2(dx, dz);
  ballFly(k, x0, y0, z0, dx, dy, dz, false); noise('throw', k.x, k.y, k.z, 0.5);
  if (net && isHost) netEv.push(['b', k.i, r2(x0), r2(y0), r2(z0), r2(dx * 1000) / 1000, r2(dy * 1000) / 1000, r2(dz * 1000) / 1000]);
}
/** a snowball in the air (vis: only seen; the host judges what it hits) */
function ballFly(k: Kid, x: number, y: number, z: number, dx: number, dy: number, dz: number, vis: boolean) {
  k.anim.throw(); const m = new THREE.Mesh(ballGeo, M.white); m.position.set(x, y, z); scene.add(m);
  balls.push({ m, x, y, z, vx: dx * BALL_SPEED, vy: dy * BALL_SPEED, vz: dz * BALL_SPEED, left: THROW_RANGE, by: k, vis });
}
/** the santa a ball at (x, y, z) touches (a standing cylinder, radius 0.55 + the ball, 0 to 1.9 m) */
const ballHits = (x: number, y: number, z: number) => bodies.find((o) => !o.jailed && Math.hypot(o.x - x, o.z - z) < 0.7 && y > o.y + o.hop - 0.1 && y < o.y + o.hop + 1.95);
type SayKey = 'whistleSay' | 'missed' | 'found' | 'wasBot';
/** a kid's speech bubble; online it is sent along so everyone sees it */
function say(k: Kid, key: SayKey) { sayLocal(k, key); if (net && isHost) netEv.push(['y', k.i, key]); }
const bubbleTex = new Map<string, THREE.Sprite>();
function sayLocal(k: Kid, key: SayKey) {
  if (k.bubble) scene.remove(k.bubble);
  let sp = bubbleTex.get(key); if (!sp) { sp = labelSprite(W[key], '#fff'); bubbleTex.set(key, sp); } // one sprite per line, reused (the material and texture stay)
  k.bubble = sp.clone(); scene.add(k.bubble); k.bubbleT = 2;
}
function stepBalls(dt: number) {
  for (let i = balls.length - 1; i >= 0; i--) {
    const b = balls[i];
    // straight on in short steps (a fast ball would hop over a santa in one frame): stop at the first santa, a wall,
    // the ground, or the end of the range
    const n = Math.max(1, Math.ceil(BALL_SPEED * dt / 0.2)), h = dt / n; let hit: Body | undefined, stop = false;
    for (let j = 0; j < n && !stop; j++) {
      b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h; b.left -= BALL_SPEED * h;
      hit = ballHits(b.x, b.y, b.z);
      stop = !!hit || b.left <= 0 || b.y < floorAt(town, b.x, b.z, b.y + 0.3) || filled(town, b.x, b.z, b.y - 0.08, b.y + 0.08);
    }
    b.m.position.set(b.x, b.y, b.z);
    if (!stop) continue;
    scene.remove(b.m); balls.splice(i, 1);
    if (b.vis) continue;
    if (!hit) { say(b.by, 'missed'); continue; }
    if (hit.real) { // caught: the round ends with the last free santa; until then the santa goes to the snowman jail
      say(b.by, 'found'); noise('caught', hit.x, hit.y, hit.z, 1);
      if (bodies.some((o) => o.real && !o.jailed && o !== hit)) jailBody(hit); else outcome = 'caught';
    } else { emit('grumble', hit, 0.4); b.by.stun = WRONG_HIT_COOLDOWN; b.by.susp.set(hit.slot, -4); say(b.by, 'wasBot'); }
  }
}

// ------------------------------------------------------------------ mission window
// E (touch: the mission button) at a free spot opens that mission's minigame over the whole screen. Every step it
// reports is a sound where my santa stands: the quiet work sound, or the loud slip. All steps done = meter (the star:
// the win). Walking off keeps the steps for 20 s (the host keeps them per spot).
const mg = new MinigameHost(W.close);
let mgSpot: Spot | null = null, mgDoneAt = -1;
mg.onClose = () => { mgSpot = null; mgDoneAt = -1; document.body.classList.remove('mg'); };
/** the free mission spot my santa stands at, if any (the tree only once the meter is full) */
function spotHere(): Spot | undefined {
  const me = bodies[realSlot]; if (!me || me.jailed) return undefined;
  return spots.find((s) => s.cool <= 0 && openTask(s) && Math.hypot(s.x - me.x, s.z - me.z) < (s.kind === 'tree' ? 2 : 1.8) && Math.abs(s.y - me.y) < 1.5);
}
function openMission() {
  const s = spotHere(); if (!s || mg.isOpen || outcome || T < SANTA_GO_SEC) return false;
  mgSpot = s; document.body.classList.add('mg'); if (document.pointerLockElement) document.exitPointerLock();
  mg.open(s.kind, spots.indexOf(s), { renderer, step: (ok) => missionStep(s, ok), cue: (n) => { const me = bodies[realSlot]; play(n, me.x, me.y, me.z, 0.2, true); } });
  return true;
}
function missionStep(s: Spot, ok: boolean) {
  const k = s.kind;
  if (!ok) { mySound('slip', STEPS[k].slip, 'slip-' + k); return; }
  mySound(k === 'tree' ? 'tree' : k, STEPS[k].work);
  if (!mg.finished) return;
  if (k === 'tree') doAct({ k: 'star' });
  else { taskDone.add(s); s.cool = 20; missionsDone++; renderTasks(); doAct({ k: 'done' }); }
  mgDoneAt = T; // the window stays a moment so the last tick is seen
}

// ------------------------------------------------------------------ online
// Alone, this page runs everything. Online, one player's page is the host: it runs the bots, the AI kids, the
// snowballs, the freezes and the meter, and sends a snapshot 8 times a second. Every other page drives its own santa
// or kid, sends its pose 10 times a second and its actions (a mission sound, a task done, the star, a throw, a
// whistle, a rescue), and draws everyone else from the snapshots. The server dealt the roles: a guest knows only its
// own (a santa also its fellow santas). If the host goes quiet a guest takes over from the last snapshot.
let net: HuntNet | null = null, isHost = true, phase: 'menu' | 'lobby' | 'play' = 'menu';
let myRole: 'santa' | 'kid' = 'santa', myKid = -1, nBodies = BOTS + 1, nKids = 3, nSantas = 1, mates: number[] = [];
/** host only: every role, and which body / kid each other person drives */
let roles: Roles | null = null; const accOfSlot = new Map<number, string>(), accOfKid = new Map<number, string>();
/** sounds, throws and bubbles since the last snapshot */
const netEv: unknown[] = [];
let doneTotal = 0, snapT = 0, lastSnapAt = 0, claiming = false, starting = false, wasJailed = false, rescueT = 0, kidPanel = '';
let kidThrew = false, kidWhistled = false;
const r2 = (v: number) => Math.round(v * 100) / 100;
const JAIL = jailSpot(town);
// the snowman jail: a big snowman with a twig fence round a ring of trampled snow
{
  const snow = new THREE.MeshStandardMaterial({ color: 0xf4f7fc, roughness: 0.85 }), twig = new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: 0.9 });
  const g = new THREE.Group(); g.position.set(JAIL.x, floorAt(town, JAIL.x, JAIL.z), JAIL.z);
  for (const [r, y] of [[0.7, 0.6], [0.5, 1.55], [0.36, 2.2]] as const) { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 28, 18), snow); m.position.set(0, y, -1.9); g.add(m); }
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.32, 12), new THREE.MeshStandardMaterial({ color: 0xe87a1f })); nose.rotation.x = Math.PI / 2; nose.position.set(0, 2.2, -1.5); g.add(nose);
  for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2, p = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.1, 6), twig); p.position.set(Math.cos(a) * 2.1, 0.55, Math.sin(a) * 2.1); p.rotation.z = Math.sin(i * 7.1) * 0.12; g.add(p); }
  g.traverse((o) => { o.castShadow = o.receiveShadow = true; }); scene.add(g);
}
function jailBody(b: Body) {
  const n = bodies.filter((o) => o.jailed).length; b.jailed = true; b.path = []; b.t = null; b.speed = 0;
  b.x = JAIL.x + Math.cos(n * 2.1) * 1.1; b.z = JAIL.z + Math.sin(n * 2.1) * 1.1; b.y = floorAt(town, b.x, b.z);
}
function freeJail() { let i = 0; for (const b of bodies) if (b.jailed) { b.jailed = false; b.x = JAIL.x + 2.6 + i * 0.8; b.z = JAIL.z + 1.5; i++; } }
/** what I do: the host does it straight away, a guest asks the host */
function doAct(a: { k: string; [x: string]: unknown }) { if (isHost) hostAct(net?.account ?? 'me', a); else net!.send('act', a); }
const slotOf = (acc: string) => acc === (net?.account ?? 'me') ? realSlot : [...accOfSlot].find(([, v]) => v === acc)?.[0] ?? -1;
const kidOf = (acc: string) => acc === (net?.account ?? 'me') ? myKid : [...accOfKid].find(([, v]) => v === acc)?.[0] ?? -1;
/** the host does a person's action, if the rules allow it */
function hostAct(acc: string, a: any) {
  if (outcome || phase !== 'play') return;
  const slot = slotOf(acc), b = slot >= 0 ? bodies[slot] : null, ki = kidOf(acc), k = ki >= 0 ? kids[ki] : null;
  if (a.k === 'snd' && b && !b.jailed && typeof a.kind === 'string' && typeof a.sfx === 'string') emit(a.kind.slice(0, 20), b, Math.max(0, Math.min(1, Number(a.loud) || 0)), a.sfx.slice(0, 24));
  else if (a.k === 'done' && b && !b.jailed) { doneTotal++; meter = Math.min(100, Math.round((doneTotal / (nSantas * TASKS)) * 100)); }
  else if (a.k === 'star' && b && !b.jailed && meter >= 100 && Math.hypot(b.x - treeSpot.x, b.z - treeSpot.z) < 3.5) {
    outcome = 'win'; noise('star', b.x, b.y + 3, b.z, 1); starUp();
  } else if (a.k === 'free' && b && !b.jailed && Math.hypot(b.x - JAIL.x, b.z - JAIL.z) < 3) freeJail();
  else if (a.k === 'throw' && k?.human && T >= KID_GO_SEC && !k.out && k.balls > 0 && k.cd <= 0 && k.stun <= 0) {
    const x = Number(a.x), y = Number(a.y), z = Number(a.z); if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) throwTo(k, x, y, z);
  } else if (a.k === 'whistle' && k?.human && T >= KID_GO_SEC && !k.out && k.freezeCd <= 0 && k.stun <= 0) startFreeze(k);
}
function starUp() { tree.starLit = true; tree.set({ lv: 6, n: 0, goal: 20 }, true); }
/** a person's kid on the host: its clocks */
function stepHumanKid(k: Kid, dt: number) { k.cd -= dt; k.freezeCd -= dt; if (k.stun > 0) k.stun -= dt; }
/** a kid whose last snowball has landed is out of the round; with every kid out the santas win */
let lastGiven = false;
function kidsOut() {
  for (const k of kids) if (!k.out && k.balls <= 0 && !balls.some((b) => b.by === k)) { k.out = true; k.path = []; k.spd = 0; k.target = -1; }
  const inK = kids.filter((k) => !k.out); if (!lastGiven && kids.length > 1 && inK.length === 1) { lastGiven = true; inK[0].balls++; } // the last kid: one more snowball
  if (!outcome && kids.length && kids.every((k) => k.out)) outcome = 'out';
}
/** ease a body or a kid towards its pose from the network (a jump of more than 8 m is a teleport) */
function follow(o: { x: number; y: number; z: number; yaw: number; t: Pose | null }, dt: number) {
  const t = o.t; if (!t) return;
  if (Math.hypot(t.x - o.x, t.z - o.z) > 8) { o.x = t.x; o.y = t.y; o.z = t.z; o.yaw = t.yaw; return; }
  const a = 1 - Math.exp(-dt * 12); o.x += (t.x - o.x) * a; o.y += (t.y - o.y) * a; o.z += (t.z - o.z) * a;
  o.yaw += Math.atan2(Math.sin(t.yaw - o.yaw), Math.cos(t.yaw - o.yaw)) * a;
}
function sendSnap() {
  const b: number[] = [], k: number[] = [];
  for (const o of bodies) b.push(r2(o.x), r2(o.y + o.hop), r2(o.z), r2(o.yaw), r2(o.speed), airBits(o.hop > 0 || airOf(o.air), danceOf(o.air), loudOf(o.air), songOf(o.air)));
  for (const o of kids) k.push(r2(o.x), r2(o.y), r2(o.z), r2(o.yaw), r2(o.spd), r2(Math.max(0, o.stun)), o.balls, r2(Math.max(0, o.freezeCd)), r2(Math.max(0, o.cd)), o.out ? 1 : 0);
  net!.send('snap', { T: r2(T), m: meter, o: outcome, b, k, f: freezes.map((f) => [r2(f.x), r2(f.z), r2(f.t), r2(f.end), f.by.i]), j: bodies.filter((o) => o.jailed).map((o) => o.slot), e: netEv.splice(0),
    r: outcome || kids.some((o) => o.out && o.human) ? bodies.filter((o) => o.real).map((o) => o.slot) : undefined });
}
function onSnap(s: any) {
  if (isHost || phase !== 'play' || !s || !Array.isArray(s.b)) return;
  lastSnapAt = performance.now(); snapT = s.T; meter = s.m;
  bodies.forEach((o, i) => { o.jailed = s.j.includes(o.slot); if (o.mine) return; const q = i * 6; o.t = { x: s.b[q], y: s.b[q + 1], z: s.b[q + 2], yaw: s.b[q + 3], spd: s.b[q + 4], air: s.b[q + 5] }; o.speed = s.b[q + 4]; o.air = s.b[q + 5]; o.hop = 0; });
  kids.forEach((o, i) => { const q = i * 10; o.out = !!s.k[q + 9]; o.stun = s.k[q + 5]; o.balls = s.k[q + 6]; o.freezeCd = s.k[q + 7]; o.cd = s.k[q + 8]; if (o.mine) return; o.t = { x: s.k[q], y: s.k[q + 1], z: s.k[q + 2], yaw: s.k[q + 3], spd: s.k[q + 4], air: 0 }; o.spd = s.k[q + 4]; });
  freezes.length = 0; for (const f of s.f) freezes.push({ by: kids[f[4]] ?? kids[0], x: f[0], z: f[1], t: f[2], end: f[3] });
  for (const e of s.e as any[]) {
    if (e[0] === 's') { if (realSlot >= 0 && e[6] === realSlot) continue; heard(e[1], e[2], e[3], e[4], e[5], e[6]); }
    else if (e[0] === 'b') { const k = kids[e[1]]; if (k) ballFly(k, e[2], e[3], e[4], e[5], e[6], e[7], true); }
    else if (e[0] === 'y') { const k = kids[e[1]]; if (k && ['whistleSay', 'missed', 'found', 'wasBot'].includes(e[2])) sayLocal(k, e[2]); }
  }
  if (Array.isArray(s.r)) realSeen = s.r;
  if (s.o && !outcome) { outcome = s.o; if (outcome === 'win') starUp(); reveal(s.r ?? []); mg.close(); showEnd(); }
}
function onSt(m: { a: string; s: number[] }) {
  if (!isHost || phase !== 'play' || !net || m.a === net.account || !Array.isArray(m.s)) return;
  const s = m.s.map(Number), pose: Pose = { x: s[2], y: s[3], z: s[4], yaw: s[5], spd: s[6], air: s[7] };
  if (s.some((v) => !Number.isFinite(v))) return;
  if (s[0] === 0) { const b = bodies[s[1]]; if (b && accOfSlot.get(s[1]) === m.a && !b.jailed) { b.t = pose; b.speed = pose.spd; b.air = pose.air; } }
  else if (s[0] === 1) { const k = kids[s[1]]; if (k && accOfKid.get(s[1]) === m.a) { k.t = pose; k.spd = pose.spd; } }
}
/** the end of an online round: the real santas get a gold tag */
// a kid who is out watches the rest of the round from a free camera, with the real santas marked
let spect = false, realSeen: number[] = []; const specPos = new THREE.Vector3();
function spectStep(dt: number) {
  const myK = kids[myKid];
  if (!spect && myK?.out && !outcome) { spect = true; specPos.copy(cam.position); document.body.classList.add('spect'); input.pitch = Math.min(input.pitch, -0.35); }
  if (!spect) return;
  const real = isHost ? bodies.filter((b) => b.real).map((b) => b.slot) : realSeen;
  for (const n of real) { const b = bodies[n]; if (b && !b.mark) markBody(b, W.reveal, '#ffd35a'); }
  // fly: move along where I look, Space up, C down (touch: the stick, the jump button up)
  const fx = Math.sin(input.yaw), fz = Math.cos(input.yaw), sp = (input.sprint ? 26 : 14) * dt;
  specPos.x += (fx * input.my + fz * input.mx * -1) * sp; specPos.z += (fz * input.my - fx * input.mx * -1) * sp;
  specPos.y += ((input.jumpHeld ? 1 : 0) - (input.downHeld ? 1 : 0)) * sp;
  specPos.x = Math.max(LO - 30, Math.min(HI + 30, specPos.x)); specPos.z = Math.max(LO - 30, Math.min(HI + 30, specPos.z)); specPos.y = Math.max(1.5, Math.min(45, specPos.y));
  cam.position.lerp(specPos, 1 - Math.exp(-dt * 10)); cam.rotation.set(input.pitch, input.yaw + Math.PI, 0);
}
// the big line in the middle: the last kid
const alertEl = $('alert'), alertBig = alertEl.querySelector('b') as HTMLElement, alertSmall = alertEl.querySelector(':scope > span') as HTMLElement, alertImg = alertEl.querySelector('img') as HTMLImageElement;
let alertKey = '', lastShown = false, lastAt = -99;
function alerts() {
  const inK = kids.filter((k) => !k.out), kid = myRole === 'kid', play_ = phase === 'play' && !outcome;
  if (play_ && !lastShown && kids.length > 1 && inK.length === 1) { lastShown = true; lastAt = T; play('last', cam.position.x, cam.position.y, cam.position.z, 1, true); }
  let key = '', big = '', small = '', icon = '';
  if (!play_) key = '';
  else if (myRole === 'santa' && T - forcedAt < 2.6) { key = 'dance'; icon = 'role-santa'; big = W.dance.forced; small = ''; }
  else if (lastShown && T - lastAt < 4) { key = 'last'; icon = kid ? 't-snowball' : 'role-kid'; big = W.alert.last; small = kid && inK[0] === kids[myKid] ? W.alert.lastMe : W.alert.lastOther; }
  if (key !== alertKey) {
    alertKey = key; alertEl.classList.toggle('show', !!key);
    if (key) { alertBig.textContent = big; alertSmall.innerHTML = small; centreInk(alertBig); const src = `ui/hunt/${icon}.webp`; if (!alertImg.src.endsWith(src)) alertImg.src = src; } // small: our own words
  }
  const fast = play_ && lastShown ? 1.12 : 1; if (bgm.playbackRate !== fast) bgm.playbackRate = fast; // the music hurries
}
function spectEnd() { spect = false; realSeen = []; document.body.classList.remove('spect'); }
function reveal(slots: number[]) { if (net) for (const n of slots) if (bodies[n] && n !== realSlot) markBody(bodies[n], W.reveal, '#ffd35a'); }
/** someone left in the middle: their santa becomes a bot, their kid an AI kid; no santa left: the kids win */
function personLeft(acc: string) {
  for (const [slot, a] of accOfSlot) if (a === acc) { accOfSlot.delete(slot); const b = bodies[slot]; b.real = false; b.remote = false; b.t = null; b.air = 0; b.path = []; if (b.jailed) { b.jailed = false; b.x = JAIL.x + 3; } }
  for (const [i, a] of accOfKid) if (a === acc) { accOfKid.delete(i); const k = kids[i]; k.human = false; k.t = null; k.path = []; }
  if (!outcome && !bodies.some((b) => b.real)) outcome = 'fled';
}
function applyAll(all: Roles) {
  roles = all; accOfSlot.clear(); accOfKid.clear();
  for (const [a, slot] of Object.entries(all.santa)) if (a !== net?.account) accOfSlot.set(slot, a);
  for (const [a, i] of Object.entries(all.kid)) if (a !== net?.account) accOfKid.set(i, a);
}
/** the host went quiet or left: this page runs the round from here, from the last snapshot */
async function becomeHost() {
  if (!net || isHost) return;
  try {
    const r = await net.role(); if (!r.all) return;
    applyAll(r.all); isHost = true; const reals = Object.values(r.all.santa); nSantas = reals.length;
    doneTotal = Math.round((meter / 100) * nSantas * TASKS);
    for (const b of bodies) { b.real = reals.includes(b.slot); b.remote = accOfSlot.has(b.slot); if (!b.mine && !b.remote) { b.t = null; b.path = []; b.fake = null; } }
    for (const k of kids) { k.human = k.mine || accOfKid.has(k.i); if (!k.human) { k.t = null; k.path = []; } }
  } catch (e) { console.warn('hunt: could not take over', e); }
}

// ------------------------------------------------------------------ input extras
const keys = new Set<string>(); let dbg = false; // G toggles the developer overlay (AI suspicion, slot tags); players never see it
let touchAct = false; // touch: the 임무 button is held
let moved = 0; // seconds the player has walked (the move tip is done after a little walk)
input.stickEl = $('stick'); input.knobEl = $('stick').firstElementChild as HTMLElement;
document.body.classList.toggle('touch', input.touch);
const endEl = $('end'), againBtn = endEl.querySelector('button')!;
againBtn.addEventListener('click', () => again());
/** again: alone, a new round; online, back into a new hunt room */
async function again() {
  const n = net;
  if (n?.code) { // a friends' room: the same room again, the same people say hello
    try { await n.again(); const h = await n.hello(myName); if (net !== n) return; lobbyStartAt = h.startAt; isHost = h.host === n.account; enterLobby(); return; }
    catch { /* gone: back to the start card */ }
    leaveNet(); enterHub(); return;
  }
  leaveNet(); startOnline();
}
/** the end card: banner words, the picture of how it ended, one line */
function showEnd() {
  if (!rankSent && phase === 'play' && outcome) { rankSent = true; // a round won: one more on this week's board
    if (myRole === 'kid' ? ['caught', 'timeout', 'fled'].includes(outcome) : ['win', 'out'].includes(outcome)) addWin(myName); }
  const E = myRole === 'kid' ? W.endKid : W.end;
  const [title, sub] = outcome === 'fled' ? W.fled : outcome === 'caught' ? E.caught(Math.floor(Math.max(0, T - SANTA_GO_SEC))) : outcome === 'win' ? E.win : outcome === 'out' ? E.out : E.timeout;
  const ban = endEl.querySelector('.banner span') as HTMLElement; ban.textContent = title; centreInk(ban); (endEl.querySelector('.sub') as HTMLElement).textContent = sub;
  (endEl.querySelector('.pic') as HTMLImageElement).src = `ui/hunt/${outcome === 'win' || outcome === 'out' ? 'end-santa' : outcome === 'timeout' ? 'end-time' : 'end-kid'}.webp`;
  bgmLevel(BGM_VOL * 0.4); endEl.classList.add('show'); document.body.classList.add('ended'); if (document.pointerLockElement) document.exitPointerLock();
}
input.button($('tJump'), 'jump', 'jumpHeld');
{
  const b = $('tAct'), on = (e: TouchEvent) => { e.preventDefault(); touchAct = true; b.classList.add('on'); if (outcome || phase !== 'play') return; if (myRole === 'kid') kidThrow(); else openMission(); }, off = (e: TouchEvent) => { e.preventDefault(); touchAct = false; b.classList.remove('on'); };
  b.addEventListener('touchstart', on, { passive: false }); b.addEventListener('touchend', off); b.addEventListener('touchcancel', off);
  const w = $('tWhistle'), won = (e: TouchEvent) => { e.preventDefault(); w.classList.add('on'); kidWhistle(); }, woff = (e: TouchEvent) => { e.preventDefault(); w.classList.remove('on'); };
  w.addEventListener('touchstart', won, { passive: false }); w.addEventListener('touchend', woff); w.addEventListener('touchcancel', woff);
  input.button($('tDance'), 'dance');
}
addEventListener('keydown', (e) => {
  if (setEl.classList.contains('show')) return; // the settings card owns the keys (Escape closes it)
  if (e.code === 'Enter' && !e.repeat && chatLine() && phase !== 'menu' && !mg.isOpen) { e.preventDefault(); chatOpen(true); return; }
  keys.add(e.code); audio();
  // Tab locks or frees the mouse, in the gathering and in a round (not in a mission window or on the end card)
  if (e.code === 'Tab' && !e.repeat && phase !== 'menu' && !mg.isOpen && !outcome) { if (document.pointerLockElement) input.unlock(); else input.lock(); }
  if (e.code === 'KeyF' && !e.repeat && hubMode && phase === 'lobby') hubWave();
  if (e.code === 'Escape' && rankEl.classList.contains('show')) rankEl.classList.remove('show');
  if (phase !== 'play') return;
  if (e.code === 'KeyE' && !e.repeat && !outcome && myRole === 'santa') openMission();
  if ((e.code === 'KeyF') && !e.repeat) kidThrow();
  if (e.code === 'KeyQ' && !e.repeat) kidWhistle();
  if (e.code === 'Backquote' && !net) dbg = !dbg;
  if (e.code === 'BracketLeft') TH = Math.max(0.5, TH - 0.2);
  if (e.code === 'BracketRight') TH += 0.2;
  if (e.code === 'KeyR' && (!net || outcome)) again();
  if (mg.isOpen && e.code !== 'Escape') keys.delete(e.code); // the window owns the keys
});
addEventListener('keyup', (e) => keys.delete(e.code));
// the mouse is never locked by a click (only Tab); without the lock, dragging looks around
input.dragLook = true;
canvas.addEventListener('click', () => { audio(); if (phase !== 'play' || mg.isOpen || myRole !== 'kid' || input.dragged > 6) return; kidThrow(); }); // a click throws at the crosshair
// phones: the throw button throws (a tap on the town only looks around)

// ------------------------------------------------------------------ a kid's hands: aim, throw, whistle
/** what the crosshair (the middle of the screen) is on: the first santa the line through it meets past my kid, else the
 *  snow it comes down on, else a point well out along it. The ball flies straight from the kid's hand at that point */
let aimSlot = -1; const AO = new THREE.Vector3(), AD = new THREE.Vector3(), AP = { x: 0, y: 0, z: 0, ok: false };
const xhairEl = $('xhair'); let xhairReady = true;
function aimPoint() {
  const k = kids[myKid]; AP.ok = false; if (!k) return AP;
  cam.getWorldPosition(AO); cam.getWorldDirection(AD);
  // nothing between the camera and the kid counts (the camera sits behind, over its head)
  const hz2 = AD.x * AD.x + AD.z * AD.z, t0 = hz2 > 1e-6 ? Math.max(0, ((k.x - AO.x) * AD.x + (k.z - AO.z) * AD.z) / hz2) : 0;
  let best = AD.y < -1e-3 ? (floorAt(town, k.x, k.z, k.y + 0.5) - AO.y) / AD.y : Infinity;
  if (best < t0) best = Infinity;
  for (const b of bodies) {
    if (b.jailed) continue;
    const ox = AO.x - b.x, oz = AO.z - b.z, B = 2 * (ox * AD.x + oz * AD.z), C = ox * ox + oz * oz - 0.55 * 0.55, D = B * B - 4 * hz2 * C;
    if (D < 0 || hz2 < 1e-6) continue;
    const t = (-B - Math.sqrt(D)) / (2 * hz2); if (t < t0 || t >= best) continue;
    const y = AO.y + AD.y * t - (b.y + b.hop); if (y < 0 || y > 1.9) continue;
    best = t + 0.3; // a hand's width into the santa, so the ball from the kid's hand meets it too
  }
  if (best === Infinity) best = t0 + THROW_RANGE + 2;
  AP.x = AO.x + AD.x * best; AP.y = AO.y + AD.y * best; AP.z = AO.z + AD.z * best; AP.ok = true; return AP;
}
function aim() {
  const k = kids[myKid]; if (!k || outcome || k.out) return;
  const ready = k.cd <= 0 && k.stun <= 0 && T >= KID_GO_SEC;
  if (ready !== xhairReady) { xhairReady = ready; xhairEl.classList.toggle('wait', !ready); }
}
function kidThrow() {
  const k = kids[myKid]; if (myRole !== 'kid' || !k || outcome || phase !== 'play' || T < KID_GO_SEC || k.out || k.cd > 0 || k.stun > 0) return;
  const p = aimPoint(); if (!p.ok) return;
  kidThrew = true; doAct({ k: 'throw', x: r2(p.x), y: r2(p.y), z: r2(p.z) });
}
function kidWhistle() {
  const k = kids[myKid]; if (myRole !== 'kid' || !k || outcome || phase !== 'play' || T < KID_GO_SEC || k.out || k.freezeCd > 0 || k.stun > 0) return;
  kidWhistled = true; doAct({ k: 'whistle' });
}
/** a santa freeing the jail: hold the mission key next to it for RESCUE_SEC */
function rescueHold(dt: number) {
  const me = bodies[realSlot];
  const can = !!me && !me.jailed && bodies.some((b) => b.jailed) && Math.hypot(me.x - JAIL.x, me.z - JAIL.z) < 2.8;
  if (!can || !(keys.has('KeyE') || touchAct)) { rescueT = 0; return; }
  rescueT += dt; if (rescueT >= RESCUE_SEC) { rescueT = 0; doAct({ k: 'free' }); }
}

// ------------------------------------------------------------------ coach: learn by doing (no key list)
// the gathering card sits under the tip tag: how far down the tag reaches, kept as the tag changes words or the window size
new ResizeObserver(() => { const r = $('coach').getBoundingClientRect(); document.body.style.setProperty('--coachB', `${r.height ? Math.ceil(r.bottom) : 0}px`); }).observe($('coach'));
// One felt tag at the top. What you can do right where you stand comes first (a mission spot, the star); otherwise
// the next first-time tip, shown when it matters and gone once you have done it. Tips seen are kept between rounds.
const KEY = (k: string) => `<kbd>${k}</kbd>`;
const ACT = () => W.act(input.touch, KEY);
const seenTips = new Set<string>(JSON.parse(localStorage.getItem('hunt-tips') ?? '[]'));
interface Tip { id: string; icon?: string; show: () => boolean; text: () => string; done: () => boolean; sec?: number }
let roofSpot: Spot | undefined, missionsDone = 0, kidNear = false;
const TIPS: Tip[] = [
  // first time frozen: comes before whatever tip is up (the only words a freeze ever shows, and only once)
  { id: 'freeze', icon: 't-whistle', show: () => !!myFreeze(), sec: 5, done: () => !myFreeze(),
    text: () => W.tip.freeze },
  { id: 'goal', icon: 'role-santa', show: () => true, sec: 6, done: () => false,
    text: () => W.tip.goal },
  { id: 'move', show: () => true, done: () => moved > 1.5,
    text: () => W.tip.move(input.touch, KEY) },
  { id: 'find', icon: 'm-list', show: () => true, done: () => missionsDone > 0,
    text: () => W.tip.find },
  { id: 'loud', icon: 'm-sleigh', show: () => missionsDone > 0, sec: 7, done: () => false,
    text: () => W.tip.loud },
  { id: 'kid', icon: 'role-kid', show: () => kidNear, sec: 6, done: () => false,
    text: () => W.tip.kid },
  { id: 'dance', icon: 'role-santa', show: () => urge > 30, sec: 9, done: () => danced, text: () => W.dance.tip },
  { id: 'run', show: () => T > 40, sec: 7, done: () => false,
    text: () => W.tip.run(input.touch, KEY) },
  { id: 'jump', icon: 'm-chimney', show: () => !!roofSpot, sec: 7, done: () => false,
    text: () => W.tip.jump(input.touch, KEY) },
];
let tipOn: Tip | null = null, tipT = 0, coachHtml = '';
/** wrap each sentence so a line breaks between sentences, not in the middle of one (the second goes down whole) */
const sentences = (h: string) => h.replace(/(.+?[.!?。！？])(\s+|$)/g, '<span class="s">$1</span> ');
/** a kid's tips: what to do, then throwing and whistling until done once; dazed, or out of snowballs */
const KTIPS: Tip[] = [
  { id: 'kgoal', icon: 'role-kid', show: () => true, sec: 6, done: () => false, text: () => W.kid.tipGoal },
  { id: 'kthrow', icon: 't-snowball', show: () => true, done: () => kidThrew, text: () => W.kid.tipThrow(input.touch, KEY) },
  { id: 'kwhistle', icon: 't-whistle', show: () => T > 15, done: () => kidWhistled, text: () => W.kid.tipWhistle(input.touch, KEY) },
];
function kidCoach(dt: number): [string, string] {
  const k = kids[myKid]; if (!k || outcome) return ['', ''];
  if (k.stun > 0) return ['t-snowball', W.kid.stunned];
  if (k.balls <= 0) return ['t-snowball', W.kid.pile];
  if (tipOn && !KTIPS.includes(tipOn)) tipOn = null;
  if (tipOn && (tipOn.done() || (tipOn.sec && (tipT += dt) > tipOn.sec))) { seenTips.add(tipOn.id); localStorage.setItem('hunt-tips', JSON.stringify([...seenTips])); tipOn = null; }
  if (!tipOn) { tipOn = KTIPS.find((t) => !seenTips.has(t.id) && t.show() && !t.done()) ?? null; tipT = 0; }
  return tipOn ? [tipOn.icon ?? '', tipOn.text()] : ['', ''];
}
function coach(dt: number, spot: Spot | undefined, near: Spot | undefined) {
  const me = bodies[realSlot];
  let html = '', icon = '';
  if (myRole === 'kid') [icon, html] = kidCoach(dt);
  else if (outcome || spot) html = ''; // the mission window and the result take the screen
  else if (me.jailed) { icon = 'jail'; html = W.jail.in; }
  else if (rescueT > 0) { icon = 'jail'; html = W.jail.freeing; }
  else if (bodies.some((b) => b.jailed) && Math.hypot(me.x - JAIL.x, me.z - JAIL.z) < 2.8) { icon = 'jail'; html = W.jail.free(ACT()); }
  else if (meter >= 100) { icon = 'm-star'; html = W.meterFull(ACT()); }
  else if (near) { icon = 'm-' + near.kind; html = `${W.near(ACT(), MIS[near.kind].name)} <small>${W.meta(loudWord(STEPS[near.kind].work), Math.round(100 / TASKS))}</small>`; }
  else {
    kidNear = kids.some((k) => Math.hypot(k.x - me.x, k.z - me.z) < 12);
    roofSpot = spots.find((s) => s.y > 0.5 && openTask(s) && Math.hypot(s.x - me.x, s.z - me.z) < 5 && me.y < s.y - 0.5);
    if (tipOn && (tipOn.done() || (tipOn.sec && (tipT += dt) > tipOn.sec))) { seenTips.add(tipOn.id); localStorage.setItem('hunt-tips', JSON.stringify([...seenTips])); tipOn = null; }
    const first = TIPS[0]; if (tipOn !== first && !seenTips.has(first.id) && first.show()) { tipOn = first; tipT = 0; }
    const lobbyTip = (t: Tip) => phase !== 'lobby' || t.id === 'move'; // in the gathering only walking: no jobs there yet
    if (tipOn && !lobbyTip(tipOn)) tipOn = null;
    if (!tipOn) { tipOn = TIPS.find((t) => lobbyTip(t) && !seenTips.has(t.id) && t.show() && !t.done()) ?? null; tipT = 0; }
    if (tipOn) { icon = tipOn.icon ?? ''; html = tipOn.text(); }
  }
  const key = icon + '|' + html; if (key === coachHtml) return; coachHtml = key; // touch the DOM only on change
  const el = $('coach'); el.classList.toggle('show', !!html);
  el.innerHTML = html ? (icon ? `<img src="ui/hunt/${icon}.webp" alt="" onerror="this.onerror=null;this.src='ui/hunt/t-carol.webp'">` : '') + `<span>${sentences(html)}</span>` : '';
  el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
}

// kids' boots: heard within 14 m; with the mission window open (no eyes on the town) they get louder as they come,
// +0.5 dB a metre inside 10 m
const kidStepT = new Map<Kid, number>();
function kidSteps(dt: number) {
  const me = cam.position;
  for (const k of kids) {
    if (k.out || k.spd < 0.5) continue;
    const t = (kidStepT.get(k) ?? 0) - dt; if (t > 0) { kidStepT.set(k, t); continue; }
    kidStepT.set(k, k.spd > 3.3 ? 0.36 : 0.44);
    const d = Math.hypot(k.x - me.x, k.z - me.z); if (d > 14) continue;
    const boost = mg.isOpen ? Math.pow(10, (0.5 * Math.max(0, 10 - d)) / 20) : 1;
    play('kstep', k.x, k.y, k.z, Math.min(1, 0.35 * boost));
  }
}

// ------------------------------------------------------------------ HUD (the watch and the stocking; DOM touched only on change)
// A label's CSS left/top is the point its ink must be centred on (the watch face, the stocking channel, the ribbon).
// Hand-lettered digits sit unevenly in their line box (Gaegu's dip below the baseline), so the ink is measured and the
// label moved by it: centred on the letters you see, the same in every browser.
const inkCtx = document.createElement('canvas').getContext('2d')!;
function centreInk(el: HTMLElement) {
  const cs = getComputedStyle(el); inkCtx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  const m = inkCtx.measureText(el.textContent ?? ''), lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize);
  const base = (lh - (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent)) / 2 + m.fontBoundingBoxAscent; // baseline, from the box top
  const cx = parseFloat(cs.paddingLeft) + (m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2, cy = parseFloat(cs.paddingTop) + base - (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2; // (a tag's padding moves its letters in)
  el.style.transform = `translate(${-cx.toFixed(2)}px, ${-cy.toFixed(2)}px)`;
}
const hudEl = $('hud'), clockEl = hudEl.querySelector('.clock') as HTMLElement, clockTxt = clockEl.firstElementChild as HTMLElement;
const fillEl = hudEl.querySelector('.meter i') as HTMLElement, meterTxt = hudEl.querySelector('.meter span') as HTMLElement;
const urgeEl = hudEl.querySelector('.urge') as HTMLElement, urgeFill = urgeEl.querySelector('i') as HTMLElement, urgeTxt = urgeEl.querySelector('span') as HTMLElement;
let urgeKey = '';
/** the dance gauge under the meter (santas only) */
function urgeShow() {
  if (myRole !== 'santa') return;
  const u = Math.round(urge), key = `${LANG}|${u}|${input.touch}|${!!myDance}`; if (key === urgeKey) return; urgeKey = key;
  urgeFill.style.width = `${u}%`; urgeEl.classList.toggle('hot', u >= 75 && !myDance);
  urgeTxt.innerHTML = `${W.dance.bar} ${u}%${input.touch ? '' : ' <kbd>G</kbd>'}`;
}
let hudSec = -1, hudMeter = -1;
// the face arrives after the first draw (and the phone layout changes the size): measure again then
const reInk = () => { hudSec = hudMeter = -1; if (endEl.classList.contains('show')) centreInk(endEl.querySelector('.banner span') as HTMLElement); };
document.fonts?.ready.then(reInk); document.fonts?.addEventListener('loadingdone', reInk); addEventListener('resize', reInk);
const THROW_CD = 3; // seconds between a kid's throws
// the kid's skills, always on screen: a bar at the bottom (mouse and keyboard), cooldowns on the round buttons (touch)
const skEl = $('skills'), skThrow = skEl.querySelector('.throw') as HTMLElement, skWhistle = skEl.querySelector('.whistle') as HTMLElement;
let skKey = '';
function tbtnLayer(b: HTMLElement) { // the cooldown sweep and the counter on a round button (its words are reset on a language change)
  if (!b.querySelector('.cd')) b.insertAdjacentHTML('beforeend', '<i class="cd"></i><span class="cdt"></span><span class="cnt"></span>');
  return { cd: b.querySelector('.cd') as HTMLElement, t: b.querySelector('.cdt') as HTMLElement, n: b.querySelector('.cnt') as HTMLElement };
}
function skillsShow(k: Kid) {
  const stun = Math.max(0, k.stun), tcd = Math.max(0, k.cd), wcd = Math.max(0, k.freezeCd);
  const tWait = stun > 0 ? stun : tcd, wWait = Math.max(stun, wcd);
  const key = `${LANG}|${k.balls}|${Math.ceil(stun)}|${tWait.toFixed(1)}|${wWait.toFixed(1)}|${input.touch}`;
  if (key === skKey) return; skKey = key;
  const tFrac = stun > 0 ? Math.min(1, stun / WRONG_HIT_COOLDOWN) : Math.min(1, tcd / THROW_CD), wFrac = stun > 0 ? Math.min(1, stun / WRONG_HIT_COOLDOWN) : Math.min(1, wcd / FREEZE_COOLDOWN);
  const out = k.balls <= 0;
  if (!input.touch) {
    skEl.classList.toggle('stun', stun > 0);
    skThrow.querySelector('b')!.innerHTML = `${W.sk.throw}<kbd>F</kbd>`;
    const ts = skThrow.querySelector('small')!; ts.textContent = stun > 0 ? W.sk.stun(Math.ceil(stun)) : out ? W.sk.refill : W.sk.throwDesc; ts.classList.toggle('warn', stun > 0 || out);
    skThrow.querySelector('.pips')!.innerHTML = ''; // snowballs never run out: no count
    skThrow.classList.toggle('wait', tWait > 0.05 || out); (skThrow.querySelector('.cd') as HTMLElement).style.width = `${(out && !stun ? 1 : tFrac) * 100}%`;
    (skThrow.querySelector('.cdt') as HTMLElement).textContent = out && !stun ? '' : tWait > 0.05 ? String(Math.ceil(tWait)) : '';
    skWhistle.querySelector('b')!.innerHTML = `${W.sk.whistle}<kbd>Q</kbd>`;
    const ws = skWhistle.querySelector('small')!; ws.textContent = stun > 0 ? W.sk.stun(Math.ceil(stun)) : W.sk.whistleDesc; ws.classList.toggle('warn', stun > 0);
    skWhistle.classList.toggle('wait', wWait > 0.05); (skWhistle.querySelector('.cd') as HTMLElement).style.width = `${wFrac * 100}%`;
    (skWhistle.querySelector('.cdt') as HTMLElement).textContent = wWait > 0.05 ? String(Math.ceil(wWait)) : '';
    return;
  }
  const a = tbtnLayer($('tAct')), w = tbtnLayer($('tWhistle'));
  a.cd.style.setProperty('--cd', String(out && !stun ? 1 : tFrac)); a.t.textContent = !out && tWait > 0.05 ? String(Math.ceil(tWait)) : ''; a.n.style.display = 'none';
  w.cd.style.setProperty('--cd', String(wFrac)); w.t.textContent = wWait > 0.05 ? String(Math.ceil(wWait)) : ''; w.n.style.display = 'none';
}
let countKey = '';
const countSanta = $('count').querySelector('.santa') as HTMLElement, countKid = $('count').querySelector('.kid') as HTMLElement;
/** the head count at the top centre, for everyone: the real santas (bodies past the bots; a guest is not told who)
 *  still free and how many sit in the jail, and the kids */
function countShow() {
  const total = Math.max(1, nBodies - BOTS), caught = bodies.filter((b) => b.jailed).length, kidsIn = kids.length ? kids.filter((k) => !k.out).length : nKids, key = `${LANG}|${total}|${caught}|${kidsIn}`;
  if (key === countKey) return; countKey = key;
  countSanta.innerHTML = W.count.santa(total - caught, caught).replace(/(\d+)/, '<b>$1</b>'); countKid.innerHTML = W.count.kid(kidsIn).replace(/(\d+)/, '<b>$1</b>');
}
function hudShow(left: number) {
  countShow(); urgeShow();
  const sec = Math.min(300, Math.ceil(left)); // T starts a hair below 0 while the round settles
  if (sec !== hudSec) { hudSec = sec; clockTxt.textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`; centreInk(clockTxt); clockEl.classList.toggle('low', sec <= 30 && sec > 0); }
  if (myRole === 'kid') { const k = kids[myKid]; if (k) {
    skillsShow(k);
    const key = `${LANG}|${Math.ceil(Math.max(0, k.cd, k.stun))}|${Math.ceil(Math.max(0, k.freezeCd))}`;
    if (key !== kidPanel) { kidPanel = key; const wait = Math.ceil(Math.max(0, k.freezeCd)), tw = Math.ceil(Math.max(0, k.cd, k.stun));
      $('tasks').innerHTML = `<ul><li class="${tw ? 'wait' : 'ready'}"><img src="ui/hunt/t-snowball.webp" alt=""><span>${tw ? `${W.kid.balls} ${tw}` : W.kid.balls}</span></li><li class="${wait ? 'wait' : 'ready'}"><img src="ui/hunt/t-whistle.webp" alt=""><span>${wait ? W.kid.wait(wait) : W.kid.ready}</span></li></ul>`; } } }
  if (meter !== hudMeter) { if (myRole === 'santa' && (meter >= 100) !== (hudMeter >= 100)) renderTasks(); hudMeter = meter; fillEl.style.width = `${meter / 100 * 68.5}%`; meterTxt.textContent = `${Math.round(meter)}%`; centreInk(meterTxt); hudEl.setAttribute('aria-label', W.hud(Math.floor(sec / 60), String(sec % 60).padStart(2, '0'), meter)); }
}

// ------------------------------------------------------------------ start: alone or together
const startEl = $('start'), lobbyEl = $('lobby'), roleEl = $('role');
// ------------------------------------------------------------------ settings: language and the two volume sliders
const setEl = $('settings'), gearEl = $('gear');
// a new language takes effect at once, anywhere (menu, gathering, a round): the lines made every frame read W anew,
// and relabel() rewrites what was written once
for (const b of setEl.querySelectorAll<HTMLButtonElement>('.seg button')) b.addEventListener('click', () => {
  if (b.dataset.l === LANG) return; setLang(b.dataset.l as Lang); saveProfile({ lang: LANG });
  if (new URLSearchParams(location.search).has('lang')) { const u = new URL(location.href); u.searchParams.delete('lang'); history.replaceState(null, '', u.href); }
  relabel();
});
for (const [k, id] of [['music', 'vMusic'], ['sfx', 'vSfx']] as const) {
  const r = $(id) as HTMLInputElement, out = r.parentElement!.querySelector('b')!;
  r.value = String(Math.round(vol[k] * 100)); out.textContent = r.value;
  r.addEventListener('input', () => { out.textContent = r.value; audio(); setVol(k, +r.value / 100); saveProfile({ [k]: vol[k] }); });
}
// mouse sensitivity: 20..250 %, kept in this browser and on the server
const sensEl = $('vSens') as HTMLInputElement;
function setSens(n: number) { n = Math.round(Math.min(250, Math.max(20, n))); sensEl.value = String(n); input.sens = n / 100; sensEl.parentElement!.querySelector('b')!.textContent = `${n}%`; try { localStorage.setItem('hunt-sens', String(n)); } catch { /* private mode */ } }
{ let v = 100; try { v = +(localStorage.getItem('hunt-sens') ?? 100) || 100; } catch { /* private mode */ }
  setSens(v); sensEl.addEventListener('input', () => { setSens(+sensEl.value); saveProfile({ sens: +sensEl.value }); }); }
// the controls card: a keyboard's keys, or a phone's touches
const keysEl = $('keys');
function showKeys() {
  const t = keysEl.querySelector('table')!; t.replaceChildren();
  for (const [k, d] of document.body.classList.contains('touch') ? W.keys.touch : W.keys.pc) {
    const tr = document.createElement('tr'), a = document.createElement('td'), b = document.createElement('td');
    for (const part of k.split(' / ')) { if (a.childNodes.length) a.append(' '); a.append(Object.assign(document.createElement('kbd'), { textContent: part })); }
    b.textContent = d; tr.append(a, b); t.append(tr);
  }
  keysEl.classList.add('show'); if (document.pointerLockElement) document.exitPointerLock();
}
setEl.querySelector('.keysBtn')!.addEventListener('click', () => { settings(false); showKeys(); });
setEl.querySelector('.quit')!.addEventListener('click', () => { settings(false); input.unlock(); leaveNet(); enterHub(); });
keysEl.querySelector('.ok')!.addEventListener('click', () => keysEl.classList.remove('show'));
keysEl.addEventListener('click', (e) => { if (e.target === keysEl) keysEl.classList.remove('show'); });
addEventListener('keydown', (e) => { if (e.code === 'Escape' && keysEl.classList.contains('show')) keysEl.classList.remove('show'); });
function settings(on: boolean) {
  setEl.classList.toggle('show', on); setEl.classList.toggle('inGame', phase === 'play' || (phase === 'lobby' && !hubMode)); // a round or its gathering: a way out to the lobby
  if (!on) return; if (document.pointerLockElement) document.exitPointerLock(); keys.clear(); input.mx = input.my = 0;
}
gearEl.addEventListener('click', (e) => { e.stopPropagation(); audio(); settings(!setEl.classList.contains('show')); });
setEl.querySelector('.ok')!.addEventListener('click', () => settings(false));
setEl.addEventListener('click', (e) => { if (e.target === setEl) settings(false); });
addEventListener('keydown', (e) => { if (e.code === 'Escape' && setEl.classList.contains('show')) { e.preventDefault(); settings(false); } });
$('bPlay').addEventListener('click', () => { audio(); startOnline(); });
// friends: make a room (and get its code), or type a friend's code
const friendEl = startEl.querySelector('.friend') as HTMLElement, codeIn = $('code') as HTMLInputElement, friendMsg = friendEl.querySelector('.msg') as HTMLElement;
$('bFriend').addEventListener('click', () => { audio(); startEl.classList.add('friends'); friendMsg.textContent = ''; });
friendEl.querySelector('.back')!.addEventListener('click', () => { startEl.classList.remove('friends'); if (hubMode) startEl.classList.remove('show'); });
friendEl.querySelector('.make')!.addEventListener('click', () => startOnline({ make: true }));
const joinCode = () => { const c = codeIn.value.trim().toUpperCase(); if (c.length === 4) startOnline({ code: c }); else { friendMsg.textContent = W.menu.noRoom; codeIn.focus(); } };
friendEl.querySelector('.go')!.addEventListener('click', joinCode);
// room codes are A-Z and 0-9: a Korean keyboard types the letters its keys carry (ㅂ is Q, 가 is RK), so the code
// comes out in English whatever the keyboard is set to
const JA = 'r R rt s sw sg e E f fr fa fq ft fx fv fg a q Q qt t T d w W c z x v g k o i O j p u P h hk ho hl y n nj np nl b m ml l'.split(' ');
const L0 = 'r R s e E f a q Q t T d w W c z x v g'.split(' '), T0 = ['', ...'r R rt s sw sg e f fr fa fq ft fx fv fg a q qt t T d w c z x v g'.split(' ')];
function qwerty(v: string) {
  let o = '';
  for (const ch of v) {
    const c = ch.charCodeAt(0);
    if (c >= 0xac00 && c <= 0xd7a3) { const i = c - 0xac00; o += L0[Math.floor(i / 588)] + JA[19 + Math.floor((i % 588) / 28) + 11] + T0[i % 28]; }
    else if (c >= 0x3131 && c <= 0x3163) o += JA[c - 0x3131]; else o += ch;
  }
  return o.toUpperCase().replace(/[^A-Z0-9]/g, '');
}
codeIn.addEventListener('input', (e) => { if ((e as InputEvent).isComposing) return; codeIn.value = qwerty(codeIn.value).slice(0, 4); friendMsg.textContent = ''; });
$('leave').addEventListener('click', () => { leaveNet(); enterHub(); });
codeIn.addEventListener('compositionend', () => { codeIn.value = qwerty(codeIn.value).slice(0, 4); });
codeIn.addEventListener('keydown', (e) => {
  e.stopPropagation(); if (e.key === 'Enter') { joinCode(); return; }
  // a physical letter or digit key: put its own letter in, past any Korean input method
  const m = /^(?:Key([A-Z])|Digit([0-9]))$/.exec(e.code);
  if (m && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); if (codeIn.value.length < 4) codeIn.value += m[1] ?? m[2]; friendMsg.textContent = ''; }
});
const leaveBtn = lobbyEl.querySelector('.leave') as HTMLElement;
leaveBtn.addEventListener('click', () => { input.unlock(); leaveNet(); enterHub(); });
const nowBtn = lobbyEl.querySelector('.now') as HTMLElement;
let startNow = false; // the host pressed start
nowBtn.addEventListener('click', () => { if (isHost && phase === 'lobby') startNow = true; });
let lobbyNames = 1, lobbyStartAt = 0, lobbyKey = '', roleT = 0;
/** in the gathering: which body each other waiting person walks (mine is 0) */
const lobbySlot = new Map<string, number>(); const LOBBY_MAX = 8;
// ---------------------------------------------------------------- the lobby everyone walks in (src/hunt/hub.ts)
// Loaded, the game opens here: every person online walks the town by the tree together (a town room, up to 24),
// each with a name over the head, and waves (F, or the button). Buttons along the top: a round with whoever is
// waiting, a friends' room, a round alone, the weekly board. The end card's lobby button comes back here.
const HUB_MAX = 24;
let hubJoining: Promise<void> | null = null;
let hubMode = false, hub: Hub | null = null, hubGen = 0, myWaves = 0, hubKey = '', rankSent = false;
const hubSeen = new Map<string, { t: number; n: string; w: number }>();
const nameIn = $('hName') as HTMLInputElement, hubMeEl = $('hubMe'), rankEl = $('rank'), lobbyEndBtn = endEl.querySelector('.lobby') as HTMLButtonElement;
let myName = (localStorage.getItem('hunt-name') ?? '').trim().slice(0, 12);
if (!myName) { myName = `${W.hub.defName}${Math.floor(1000 + Math.random() * 9000)}`; localStorage.setItem('hunt-name', myName); }
nameIn.value = myName;
const myTag = () => { const me = bodies[realSlot]; if (me) dropMark(me); }; // my own name is on the tag up in the corner, not over my head
nameIn.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' || e.key === 'Escape') nameIn.blur(); });
nameIn.addEventListener('keyup', (e) => e.stopPropagation());
nameIn.addEventListener('focus', () => { keys.clear(); input.keys.clear(); if (document.pointerLockElement) input.unlock(); hubMeEl.classList.add('editing'); });
nameIn.addEventListener('blur', () => hubMeEl.classList.remove('editing'));
nameIn.addEventListener('change', () => {
  const v = nameIn.value.trim().slice(0, 12);
  if (v && v !== myName) { myName = v; localStorage.setItem('hunt-name', v); renameOnBoard(v); saveProfile({ name: v }); hubMeEl.classList.remove('saved'); void hubMeEl.offsetWidth; hubMeEl.classList.add('saved'); }
  nameIn.value = myName; myTag();
});
// the profile saved on the server wins over this browser's copy (the same person on another phone); a first visit
// saves what this browser has
loadProfile().then((p) => {
  if (!p) { saveProfile({ name: myName, music: vol.music, sfx: vol.sfx, sens: Math.round(input.sens * 100), lang: LANG }); return; }
  if (p.name && p.name !== myName && document.activeElement !== nameIn) { myName = p.name; localStorage.setItem('hunt-name', myName); nameIn.value = myName; myTag(); }
  for (const k of ['music', 'sfx'] as const) { const v = p[k]; if (typeof v === 'number') { const r = $(k === 'music' ? 'vMusic' : 'vSfx') as HTMLInputElement; r.value = String(Math.round(v * 100)); r.parentElement!.querySelector('b')!.textContent = r.value; setVol(k, v); } }
  if (typeof p.sens === 'number') setSens(p.sens);
  if (p.lang && p.lang !== LANG && !new URLSearchParams(location.search).has('lang')) { setLang(p.lang); relabel(); }
}).catch(() => {});
// the pencil: start editing (all of the name selected); while editing it is a tick that saves
const penEl = hubMeEl.querySelector('.pen') as HTMLButtonElement;
penEl.addEventListener('mousedown', (e) => e.preventDefault()); // keep the focus where it is, so the click decides
penEl.addEventListener('click', () => { audio(); if (document.activeElement === nameIn) nameIn.blur(); else { nameIn.focus(); nameIn.select(); } });
/** into the lobby (from loading, the end card, a leave button): the town by the tree, then the room in the background */
async function enterHub() {
  leaveNet(); rankEl.classList.remove('show'); startEl.classList.remove('friends', 'show');
  spectEnd(); mg.close(); endEl.classList.remove('show'); roleEl.classList.remove('show'); $('tasks').innerHTML = ''; // from a round: its windows and cards away
  document.body.classList.remove('kid', 'ended', 'frozen', 'spect'); bgmLevel(BGM_VOL); bgm.playbackRate = 1;
  hubMode = true; hubSeen.clear(); myWaves = 0; hubKey = '';
  enterLobby(HUB_MAX); myTag();
  const gen = ++hubGen;
  if (hubJoining) await hubJoining; // one join at a time
  if (hub || gen !== hubGen || !hubMode) return;
  const job = (async () => {
    const h = await joinHub();
    if (gen !== hubGen || !hubMode) { await h?.close(); return; } // left the lobby while joining: out again, before any round's room is joined
    hub = h; h?.on(onHubP); h?.onSay(chatShow); document.body.classList.toggle('talk', !!h);
  })();
  hubJoining = job; try { await job; } finally { if (hubJoining === job) hubJoining = null; }
}
/** out of the lobby (into a round): the others vanish, the room is left */
async function leaveHub(): Promise<void> {
  hubMode = false; hubGen++;
  for (const a of [...hubSeen.keys()]) lobbyGone(a); hubSeen.clear(); document.body.classList.remove('hub');
  // a join still on its way finishes and leaves by itself first: the server holds one room at a time, and a late
  // leaveRoom would otherwise take us out of the round's room joined after it
  if (hubJoining) await hubJoining;
  const h = hub; hub = null; document.body.classList.remove('talk'); if (!net) { chatLog.replaceChildren(); chatOpen(false); } if (h) await h.close();
}
function onHubP(a: string, p: HubState) {
  if (!hubMode || phase !== 'lobby' || !hub || a === hub.account) return;
  let slot = lobbySlot.get(a);
  if (slot === undefined) { const used = new Set(lobbySlot.values()); for (let i = 0; i < nBodies; i++) if (!used.has(i) && i !== realSlot) { slot = i; break; } if (slot === undefined) return; lobbySlot.set(a, slot); }
  const b = bodies[slot]; if (!b) return; const v = p.s;
  b.t = { x: v[0], y: v[1], z: v[2], yaw: v[3], spd: v[4], air: v[5] }; b.speed = v[4]; b.air = v[5]; b.mesh.visible = true;
  const seen = hubSeen.get(a) ?? { t: 0, n: '', w: p.w }; seen.t = performance.now(); hubSeen.set(a, seen);
  if (p.w > seen.w) b.anim.wave(); seen.w = p.w;
  const name = p.n || W.hub.defName;
  if (seen.n !== name) { seen.n = name; markBody(b, name, '#fff4d8'); }
}
/** a frame in the lobby: drop whoever went quiet, wave labels back to names, how many are here */
function hubTick(dt: number) {
  const now = performance.now();
  for (const [a, s] of hubSeen) if (now - s.t > 5000) { lobbyGone(a); hubSeen.delete(a); }
  const key = `${hubSeen.size + 1}`; if (key !== hubKey) { hubKey = key; hubMeEl.querySelector('small')!.textContent = W.hub.here(hubSeen.size + 1); }
}
function hubWave() { if (!hubMode || phase !== 'lobby') return; const me = bodies[realSlot]; if (!me) return; me.anim.wave(); myWaves++; }
/** a friends' room did not work out: back in the lobby with the friends card open and why */
function friendFail(msg: string, fromHub: boolean) { if (fromHub) { enterHub(); startEl.classList.add('show', 'friends'); } friendMsg.textContent = msg; }
$('hStart').addEventListener('click', () => { audio(); if (!startBusy && hubMode) startOnline(); });
$('hFriend').addEventListener('click', () => { audio(); friendMsg.textContent = ''; codeIn.value = ''; startEl.classList.add('show', 'friends'); });
$('hSolo').addEventListener('click', () => { audio(); if (startBusy) return; leaveHub(); startSolo(); });
$('hRank').addEventListener('click', () => { audio(); showRank(); });
$('hWave').addEventListener('click', () => { audio(); hubWave(); });
input.button($('hDance'), 'dance'); $('hDance').addEventListener('click', () => { audio(); input.press('dance'); }); // touch: the press; mouse: the click
// follow the maker: the Verse8 page opens its own follow dialog for a message from the game frame (no like: the page
// takes no message for that). Shown only inside the Verse8 page, and not again once its dialog says I follow.
if (window.parent !== window && localStorage.getItem('hunt-followed') !== '1') document.body.classList.add('v8');
$('hFollow').addEventListener('click', () => { audio(); try { window.parent.postMessage({ type: 'OPEN_FOLLOW_DIALOG', payload: {} }, '*'); } catch { /* no page around us */ } });
addEventListener('message', (e) => {
  const d = e.data as { type?: string; payload?: { isFollowing?: boolean } } | null;
  if (e.source !== window.parent || !d || d.type !== 'FOLLOW_DIALOG_CLOSED' || !d.payload?.isFollowing) return;
  try { localStorage.setItem('hunt-followed', '1'); } catch { /* private mode */ }
  document.body.classList.add('followed');
});
lobbyEndBtn.addEventListener('click', () => { leaveNet(); enterHub(); });
rankEl.querySelector('.x')!.addEventListener('click', () => rankEl.classList.remove('show'));
rankEl.addEventListener('click', (e) => { if (e.target === rankEl) rankEl.classList.remove('show'); });
/** the weekly board on ruled paper: the top 20 (medals for three), my own place under them if lower */
async function showRank() {
  const ol = rankEl.querySelector('ol')!, note = (t: string) => { const m = document.createElement('p'); m.className = 'msg'; m.textContent = t; ol.replaceChildren(m); };
  rankEl.classList.add('show'); note('…');
  const rows = await topWins(); if (!rankEl.classList.contains('show')) return;
  if (!rows) { note(W.hub.rankOff); return; } if (!rows.length) { note(W.hub.rankEmpty); return; }
  ol.replaceChildren();
  // as many as the window holds (a row is 40 px; the title, the margins and my own row below take the rest), at most 10
  const fit = Math.max(3, Math.min(10, Math.floor((innerHeight * 0.9 - 150) / 40) - 1));
  const meAt = rows.findIndex((r) => r.me), shown = rows.slice(0, fit);
  if (meAt >= fit) shown.push(rows[meAt]);
  shown.forEach((r, i) => {
    if (i === fit) { const g = document.createElement('li'); g.className = 'gap'; ol.append(g); }
    const li = document.createElement('li'); li.classList.toggle('me', r.me);
    const n = r.rank <= 3 ? Object.assign(document.createElement('img'), { src: `ui/town/icon-medal-${r.rank}.webp`, alt: String(r.rank) }) : Object.assign(document.createElement('span'), { className: 'n', textContent: String(r.rank) });
    const nm = Object.assign(document.createElement('span'), { className: 'nm', textContent: r.name }), w = Object.assign(document.createElement('span'), { className: 'w', textContent: W.hub.wins(r.wins) });
    li.append(n, nm, w); ol.append(li);
  });
}
function toMenu() {
  spectEnd();
  phase = 'menu'; mg.close(); document.body.classList.add('menu'); document.body.classList.remove('kid', 'ended', 'frozen', 'lobby');
  lobbyEl.classList.remove('show'); // the loading screen covers this; loaded, the lobby takes over $('lockTip').classList.remove('show'); lockKey = ''; roleEl.classList.remove('show'); endEl.classList.remove('show');
  $('tasks').innerHTML = ''; setStartBusy(false);
}
// ---------------------------------------------------------------- chat with the people in the room
// It rides the 'act' relay ({ k: 'chat', t, o, n }), so the server needs nothing new: in a round's room, or in the
// lobby (the town room everyone walks in before a round). Each line shows the speaker's
// nickname (the one they joined the room with; P1..P8 in the order people came in until it is known). A kid who is out sees the real santas,
// so what the out say reaches only the others who are out until the round ends.
const chatEl = $('chat'), chatLog = chatEl.querySelector('.log') as HTMLElement, chatIn = $('chatIn') as HTMLInputElement;
const CHAT_COLORS = ['#ffd35a', '#8fd3ff', '#ff9f8f', '#b6f08a', '#e2a8ff', '#ffc58a', '#8af0d8', '#f0f08a'];
let roomOrder: string[] = [], chatAt = 0, roomNick: Record<string, string> = {};
const chatWho = (acc: string) => { let i = roomOrder.indexOf(acc); if (i < 0) i = roomOrder.push(acc) - 1; return i; };
const amOut = () => myRole === 'kid' && !!kids[myKid]?.out;
/** no room (the dev server, or ?chat in the address): the chat still works, on this screen only, and a few made-up
 *  people answer, so it can be tried without a server */
const LOCAL_CHAT = import.meta.env.DEV || new URLSearchParams(location.search).has('chat');
if (LOCAL_CHAT) document.body.classList.add('localchat');
const DUMMY_NAMES = ['루돌프', '눈사람', 'Elf42', '진저쿠키'], DUMMY_LINES = ['ㅋㅋㅋ', '나 진짜 산타 아님', '저기 춤추는 거 누구야?', '메리 크리스마스!', '굴뚝 청소 중 ㅎㅎ', 'ho ho ho', '봤다 너 산타지'];
function dummyReply() {
  const i = Math.floor(Math.random() * DUMMY_NAMES.length);
  setTimeout(() => chatShow({ k: 'chat', a: 'dummy-' + i, n: DUMMY_NAMES[i], t: DUMMY_LINES[Math.floor(Math.random() * DUMMY_LINES.length)] }), 700 + Math.random() * 1500);
}
/** where a chat line goes: the round's room, else the lobby's, else (LOCAL_CHAT) this screen */
const chatLine = () => net ? { acc: net.account, send: (m: object) => net!.send('act', m) } : hub && hubMode ? { acc: hub.account, send: (m: object) => hub!.say(m as { k: 'chat'; t: string; n: string }) }
  : LOCAL_CHAT && phase !== 'menu' ? { acc: 'local-me', send: (m: object) => { chatShow({ ...m, a: 'local-me' }); dummyReply(); } } : null;
function chatShow(m: any) {
  const line = chatLine(); if (!line || typeof m?.t !== 'string' || typeof m.a !== 'string') return;
  const t = m.t.slice(0, 60).trim(); if (!t) return;
  const ghost = !!m.o && !!net, mine = m.a === line.acc;
  if (ghost && !mine && phase === 'play' && !outcome && !amOut()) return;
  const i = chatWho(m.a), ln = document.createElement('div'), who = document.createElement('b'); ln.className = 'ln';
  who.textContent = roomNick[m.a] || (typeof m.n === 'string' && m.n.trim().slice(0, 12)) || `P${i + 1}`; who.style.color = CHAT_COLORS[i % CHAT_COLORS.length]; ln.append(who);
  if (ghost) { const g = document.createElement('i'); g.textContent = W.chat.out; ln.append(g); }
  ln.append(t); chatLog.append(ln);
  while (chatLog.children.length > 8) chatLog.firstElementChild!.remove();
  setTimeout(() => ln.classList.add('old'), 10000);
}
function chatOpen(on: boolean) {
  if (on && !chatLine()) return;
  chatEl.classList.toggle('open', on);
  if (on) { keys.clear(); input.keys.clear(); if (document.pointerLockElement) input.unlock(); chatIn.focus(); }
  else { chatIn.value = ''; chatIn.blur(); }
}
function chatSend() {
  const t = chatIn.value.trim().slice(0, 60); chatOpen(false);
  const line = chatLine(); if (!t || !line || performance.now() - chatAt < 800) return;
  chatAt = performance.now(); line.send({ k: 'chat', t, o: amOut() ? 1 : 0, n: myName });
}
function chatReset() { roomOrder = []; roomNick = {}; chatLog.replaceChildren(); chatOpen(false); document.body.classList.remove('net'); }
chatIn.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.isComposing) return; if (e.key === 'Enter') { e.preventDefault(); chatSend(); } else if (e.key === 'Escape') chatOpen(false); });
chatIn.addEventListener('keyup', (e) => e.stopPropagation());
$('chatGo').addEventListener('pointerdown', (e) => e.preventDefault()); // the box keeps the focus (and the phone its keyboard)
$('chatGo').addEventListener('click', () => chatSend());
$('chatBtn').addEventListener('click', () => { if (chatEl.classList.contains('open')) chatSend(); else chatOpen(true); });
function leaveNet() {
  chatReset();
  net?.close(); net = null; isHost = true; roles = null; accOfSlot.clear(); accOfKid.clear(); mates = []; starting = false; myKid = -1; lobbySlot.clear();
}
/** a round alone: me as the one real santa among the bots, three AI kids */
function startSolo() {
  leaveNet(); myRole = 'santa'; nBodies = BOTS + 1; nKids = 3; mates = []; begin(); showRole();
}
/** the role card: up while I stand still (a santa SANTA_GO_SEC, a kid KID_GO_SEC), then I set off */
function showRole() {
  (roleEl.querySelector('img') as HTMLImageElement).src = `ui/hunt/${myRole === 'kid' ? 'role-kid' : 'role-santa'}.webp`;
  roleWords(); roleEl.classList.add('show'); roleT = 1;
}
/** set the round going: the town, my role's buttons and panel */
function begin() {
  phase = 'play'; document.body.classList.remove('menu', 'lobby'); document.body.classList.toggle('kid', myRole === 'kid');
  startEl.classList.remove('show'); lobbyEl.classList.remove('show');
  $('tAct').textContent = myRole === 'kid' ? W.kid.throw : W.btn.act; $('tWhistle').textContent = W.kid.whistle; $('tDance').textContent = W.dance.btn;
  const run = myRole === 'kid' ? KID_RUN : SANTA_RUN; player.walkV = run.walk; player.sprintV = run.sprint;
  coachHtml = ''; tipOn = null; reset();
}
function setStartBusy(on: boolean) { startBusy = on; for (const b of startEl.querySelectorAll('button')) (b as HTMLButtonElement).disabled = on || !loaded; }
let startBusy = false, loaded = false;
let menuA = 0, menuT = 0, loadedAt = 0; // the first card's turning town (drawMenu)
/** start: into a gathering room, walking the town while others join; quick play with no server: a round alone.
 * A friends' room: make one (its code to share) or join one by code */
async function startOnline(how: Join = { quick: true }) {
  setStartBusy(true); friendMsg.textContent = '';
  const fromHub = hubMode; if (fromHub) await leaveHub(); // one room at a time
  const n = await joinHunt(how); setStartBusy(false);
  if (n === 'nope') { friendFail(W.menu.noRoom, fromHub); return; }
  if (!n) { if ('quick' in how) startSolo(); else friendFail(W.menu.offline, fromHub); return; }
  net = n; isHost = false; starting = false;
  n.on('st', (m: any) => { if (phase === 'lobby') onLobbySt(m); else onSt(m); }); n.on('snap', onSnap);
  document.body.classList.add('net');
  n.on('act', (m: any) => { if (m?.k === 'chat') { chatShow(m); return; } if (isHost && phase === 'play' && m?.a !== n.account) hostAct(m.a, m); });
  n.on('go', () => { if (net === n && phase === 'lobby' && !starting) { starting = true; n.role().then(goRole).catch(() => { startSolo(); }); } });
  n.on('host', (m: any) => { if (net !== n) return; const me = m?.host === n.account; if (phase !== 'play') { isHost = me; return; } if (me && !isHost) becomeHost(); else if (!me) isHost = false; });
  n.on('left', (m: any) => { if (net !== n) return; if (phase === 'lobby') lobbyGone(m?.a); else if (isHost && phase === 'play') personLeft(m?.a); });
  // room news in the gathering, and on the end card too (a friends' room fills again while people read it)
  n.onRoom((r) => { if (net === n) { roomNick = { ...roomNick, ...r.names }; for (const a of Object.keys(r.names)) chatWho(a); }
    if (net !== n || (phase === 'play' && !outcome)) return; lobbyNames = Math.max(1, Object.keys(r.names).length); lobbyStartAt = r.startAt; isHost = r.host === n.account;
    for (const a of [...lobbySlot.keys()]) if (!(a in r.names)) lobbyGone(a); });
  try {
    const h = await n.hello(myName); lobbyStartAt = h.startAt; isHost = h.host === n.account;
  } catch { if (net !== n) return; if (n.code) { leaveNet(); friendFail(W.menu.noRoom, fromHub); } else startSolo(); return; }
  enterLobby();
}
/** the gathering: my santa walks the town near the tree; the other waiting people show up as they move */
function enterLobby(max = LOBBY_MAX) {
  if (!hubMode && (hub || hubJoining)) leaveHub();
  phase = 'lobby'; lobbyKey = ''; starting = false; startNow = false; mg.close(); startEl.classList.remove('friends'); endEl.classList.remove('show'); roleEl.classList.remove('show'); startEl.classList.remove('show'); lobbyEl.classList.add('show');
  document.body.classList.remove('ended', 'kid', 'menu'); document.body.classList.add('lobby'); document.body.classList.toggle('hub', hubMode);
  myRole = 'santa'; nBodies = max; nKids = 0; realSlot = 0; myKid = -1; roles = null; accOfSlot.clear(); accOfKid.clear(); mates = []; lobbySlot.clear();
  reset(); tasks = []; taskDone.clear(); $('tasks').innerHTML = '';
  for (const b of bodies) if (!b.mine) { b.remote = true; b.real = false; b.mesh.visible = false; }
  // a free spot 6-9 m from the tree, facing it
  let x = treeSpot.x, z = treeSpot.z + 7;
  for (let i = 0; i < 40; i++) { const an = R(0, Math.PI * 2), r = R(6, 9), tx = treeSpot.x + Math.sin(an) * r, tz = treeSpot.z + Math.cos(an) * r;
    const fy = floorAt(town, tx, tz); // on the street (not a stall roof), with room around
    // and open snow 5 m behind me, where the camera sits
    const bx = tx - (treeSpot.x - tx) / r * 5, bz = tz - (treeSpot.z - tz) / r * 5;
    if (fy < 0.3 && ![[0, 0], [1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2]].some(([ox, oz]) => blocked(tx + ox, tz + oz, fy)) && los(tx, tz, treeSpot.x, treeSpot.z) && los(tx, tz, bx, bz) && floorAt(town, bx, bz) < 0.3) { x = tx; z = tz; break; } }
  const face = Math.atan2(treeSpot.x - x, treeSpot.z - z); player.place(x, z, face); input.yaw = face; input.pitch = -0.15;
}
function onLobbySt(m: { a: string; s: number[] }) {
  if (!net || m.a === net.account || !Array.isArray(m.s) || m.s[0] !== 2) return;
  const v = m.s.map(Number); if (v.some((x) => !Number.isFinite(x))) return;
  let slot = lobbySlot.get(m.a);
  if (slot === undefined) { const used = new Set(lobbySlot.values()); for (let i = 0; i < nBodies; i++) if (!used.has(i) && i !== realSlot) { slot = i; break; } if (slot === undefined) return; lobbySlot.set(m.a, slot); }
  const b = bodies[slot]; if (!b) return;
  b.t = { x: v[1], y: v[2], z: v[3], yaw: v[4], spd: v[5], air: v[6] }; b.speed = v[5]; b.air = v[6]; b.mesh.visible = true;
}
function lobbyGone(acc: string) { const slot = lobbySlot.get(acc); if (slot === undefined) return; lobbySlot.delete(acc); const b = bodies[slot]; if (b) { b.mesh.visible = false; b.t = null; b.air = 0; dropMark(b); } }
/** a frame of the gathering: walk, ease the others, send my pose */
/** keep the camera out of walls and roofs: walk from the head towards where the camera wants to be and stop short of
 * the first solid thing (otherwise the screen goes black inside a house) */
/** how far (0..1) from the head towards (dx, dy, dz) the way is clear */
function camRay(hx: number, hy: number, hz: number, dx: number, dy: number, dz: number) {
  let ok = 0;
  for (let i = 1; i <= 24; i++) { const k = i / 24, x = hx + dx * k, y = hy + dy * k, z = hz + dz * k;
    if (filled(town, x, z, y - 0.25, y + 0.25) || y < floorAt(town, x, z) + 0.25) break; ok = k; }
  return Math.max(0, ok - 0.6 / Math.max(0.6, Math.hypot(dx, dy, dz)));
}
let camRaised = false;
function camClear(hx: number, hy: number, hz: number) {
  camRaised = false; let dx = camPos.x - hx, dy = camPos.y - hy, dz = camPos.z - hz;
  let k = camRay(hx, hy, hz, dx, dy, dz);
  if (k * Math.hypot(dx, dy, dz) < 2.6) { // a wall right behind: look down from above the head instead of from inside the hat
    const ux = dx * 0.5, uy = Math.max(dy, 0) + 1.3, uz = dz * 0.5, ku = camRay(hx, hy, hz, ux, uy, uz);
    if (ku * Math.hypot(ux, uy, uz) > k * Math.hypot(dx, dy, dz)) { dx = ux; dy = uy; dz = uz; k = ku; camRaised = true; }
  }
  camPos.set(hx + dx * k, hy + dy * k, hz + dz * k);
  if (k < 0.999) cam.position.lerp(camPos, 0.5); // pulled in: no slow easing through the wall
}
/** the small mouse-lock hint in the corner: mouse and keyboard only, not over a mission window or the end card */
let lockKey = '';
function lockHint() {
  const locked = !!document.pointerLockElement, on = !input.touch && !mg.isOpen && !outcome, key = `${on}|${locked}`;
  if (key === lockKey) return; lockKey = key; const el = $('lockTip');
  el.classList.toggle('show', on); el.innerHTML = locked ? W.lockOff(KEY) : W.lockOn(KEY);
}
let myStepT = 0; const myStepLog: [number, number][] = []; // [time, loudness] of my last steps (test hook)
/** my santa's footsteps, on the bots' clock and at their loudness (a walk 0.12 every 0.6 s, a run 0.22 every 0.34 s),
 *  so a real santa never sounds different from the crowd. Returns the loudness of a step taken now, or 0 */
function mySteps(dt: number, me: Body) {
  if (!player.ground || me.speed < 0.5) { myStepT = Math.min(myStepT, 0.2); return 0; }
  const run = me.speed > 5.2;
  if ((myStepT -= dt) > 0) return 0;
  myStepT = run ? 0.34 : 0.6; const l = run ? 0.22 : 0.12; myStepLog.push([performance.now(), l]); if (myStepLog.length > 40) myStepLog.shift(); return l;
}
let myKStepT = 0;
/** a landing thumps like a bot's (0.3), except inside a freeze where bots land silently too */
const landed = (me: Body) => (player.events.some((e) => e.e === 'land') && !frozen(me) ? 0.3 : 0);
/** the town's edge: a little past the outer streets and no further (the snow field beyond is scenery) */
const FENCE_LO = LO - FENCE_PAD, FENCE_HI = HI + FENCE_PAD;
function fence() {
  if (player.x < FENCE_LO) { player.x = FENCE_LO; player.vx = Math.max(0, player.vx); } else if (player.x > FENCE_HI) { player.x = FENCE_HI; player.vx = Math.min(0, player.vx); }
  if (player.z < FENCE_LO) { player.z = FENCE_LO; player.vz = Math.max(0, player.vz); } else if (player.z > FENCE_HI) { player.z = FENCE_HI; player.vz = Math.min(0, player.vz); }
}
/** my dance in the lobby (a clip index, -1 none): just for fun, it goes on until I move or press it again */
let lobbyDance = -1, lobbyDanceT = 0, lobbySong = 0;
function lobbyWalk(dt: number, pr: Set<string>, me: Body | null) {
  const moving = Math.abs(input.mx) + Math.abs(input.my) > 0.05 || pr.has('jump');
  if (moving) moved += dt;
  if (pr.has('dance') && DANCES.length) { if (lobbyDance >= 0) lobbyDance = -1; else { lobbyDance = pickDance(lastClip); lastClip = lobbyDance; lobbyDanceT = 0; lobbySong = lastSong = pickSong(lastSong); } }
  else if (moving) lobbyDance = -1;
  else if (lobbyDance >= 0 && (lobbyDanceT += dt) >= DANCE_SWITCH) { lobbyDanceT -= DANCE_SWITCH; lobbyDance = pickDance(lobbyDance); lastClip = lobbyDance; } // another one, on the bar
  player.step(dt, input.mx, input.my, input.yaw, input.sprint, pr.has('jump')); fence();
  if (me) {
    me.speed = Math.hypot(me.x - player.x, me.z - player.z) / dt; me.x = player.x; me.y = player.y; me.z = player.z; me.yaw = player.yaw; me.air = airBits(!player.ground, lobbyDance, false, lobbySong);
    const loud = landed(me) || mySteps(dt, me); if (loud) heard('step', me.x, me.y, me.z, loud, me.slot);
  }
  player.events.length = 0;
  for (const b of bodies) if (!b.mine) follow(b, dt);
  if (me && performance.now() - lobbySentAt > 100) { lobbySentAt = performance.now();
    if (hubMode) hub?.send({ s: [r2(me.x), r2(me.y), r2(me.z), r2(me.yaw), r2(me.speed), me.air], n: myName, w: myWaves });
    else net?.send('st', [2, r2(me.x), r2(me.y), r2(me.z), r2(me.yaw), r2(me.speed), me.air]); }
}
let lobbySentAt = 0;
/** the gathering banner: how many are here and the seconds left; the host starts the round when time is up (or the room
 * is full). Nobody came: a round alone */
function lobbyTick() {
  const code = net?.code ?? '', left = code ? 99 : Math.max(0, Math.ceil((lobbyStartAt - Date.now()) / 1000)), key = `${lobbyNames}|${left}|${isHost}|${code}`;
  if (key !== lobbyKey) { lobbyKey = key;
    lobbyEl.querySelector('.t1')!.textContent = code ? W.lobby.friendTitle : W.lobby.title;
    (lobbyEl.querySelector('.n') as HTMLElement).textContent = W.lobby.count(lobbyNames);
    (lobbyEl.querySelector('.t') as HTMLElement).textContent = code ? W.lobby.code(code) : W.lobby.sec(left);
    (lobbyEl.querySelector('.alone') as HTMLElement).textContent = !code ? W.lobby.alone : lobbyNames <= 1 ? W.lobby.tell : isHost ? W.lobby.tell : W.lobby.waitHost;
    nowBtn.textContent = code ? W.lobby.start : W.lobby.now;
    lobbyEl.classList.toggle('friends', !!code); lobbyEl.classList.toggle('solo', lobbyNames <= 1);
    lobbyEl.classList.toggle('host', isHost && (!code || lobbyNames >= 2)); } // a friends' room starts with two or more
  // quick play starts when time is up or the room is full; a friends' room when the host says (two or more)
  if (code && lobbyNames <= 1) startNow = false;
  if (isHost && net && !starting && (startNow || (!code && (left <= 0 || lobbyNames >= LOBBY_MAX)))) {
    if (lobbyNames <= 1) { startSolo(); return; }
    starting = true; const n = net;
    n.start().then((all) => { if (net !== n) return; const me = n.account; goRole({ role: me in all.santa ? 'santa' : 'kid', slot: me in all.santa ? all.santa[me] : all.kid[me] ?? 0, mates: me in all.santa ? Object.values(all.santa).filter((v) => v !== all.santa[me]) : [], bodies: all.bodies, kids: all.kids, all }); })
      .catch(() => { starting = false; });
  }
}
/** my role from the server: set up the round and show the role card */
function goRole(r: MyRole) {
  if (!net || r.role === 'none') { leaveNet(); enterHub(); return; }
  myRole = r.role; nBodies = r.bodies; nKids = r.kids; mates = r.role === 'santa' ? r.mates : [];
  realSlot = r.role === 'santa' ? r.slot : -1; myKid = r.role === 'kid' ? r.slot : -1;
  if (r.all) applyAll(r.all); else { roles = null; accOfSlot.clear(); accOfKid.clear(); }
  begin();
  showRole();
}
/** the role card's words (again when the language changes while it shows) */
function roleWords() {
  const [title, line] = myRole === 'kid' ? W.role.kid : W.role.santa;
  roleEl.querySelector('h2')!.textContent = title; (roleEl.querySelector('.l1') as HTMLElement).textContent = line;
  const l2 = roleEl.querySelector('.l2') as HTMLElement;
  if (myRole === 'kid') l2.innerHTML = `<span class="skl"><img src="ui/hunt/t-snowball.webp" alt="" /><b>${W.sk.throw}</b> ${W.sk.throwDesc.split(' · ')[0]}</span><span class="skl"><img src="ui/hunt/t-whistle.webp" alt="" /><b>${W.sk.whistle}</b> ${W.sk.whistleDesc}</span>`;
  else l2.textContent = mates.length ? W.role.santaTeam(mates.length + 1) : '';
}

// ------------------------------------------------------------------ loop
// ------------------------------------------------------------------ loading, behind the first card
// Everything a round needs is made before the buttons wake: every santa and kid body, their shaders, each mission
// window once (its scene, textures and shaders), the pictures of every card, and the sound files. Nothing is built or
// compiled for the first time in a round
const PICS = ['ai-badge', 'end-banner', 'end-card', 'end-kid', 'end-santa', 'end-time', 'hud-clock', 'hud-meter-fill', 'hud-meter', 'human-badge', 'jail', 'mg-kraft', 'role-kid', 'role-santa', 't-snowball', 't-whistle', ...KINDS.map((k) => 'm-' + k)];
const MAX_BODIES = BOTS + 2, MAX_KIDS = 6; // the server's most: 20 bots + 2 santas (8 people), 6 kids
/** a window frees its materials on close, and three drops a shader program once no material uses it: the next open
 *  would compile it all again (13 to 17 programs, a fifth of a second). Every program alive now is held for the page's
 *  life instead (three's own use count: one more user that never leaves) */
const kept = new Set<object>();
function keepPrograms() { for (const p of renderer.info.programs ?? []) if (!kept.has(p)) { kept.add(p); (p as unknown as { usedTimes: number }).usedTimes++; } }
async function preload() {
  // 40..100: the bodies (each quick), the shaders (long: the town's first, then the bodies'), the mission windows
  const steps = MAX_BODIES + MAX_KIDS + KINDS.length + 4; let done = 0;
  const at = (n: number) => 40 + n / steps * 60;
  const tick = async (what: keyof typeof W.boot, ahead = 1) => { done++; bootTo(at(done), at(done + ahead), what); await bootFrame(); };
  for (const n of [...SAMPLES, 'town-amb', 'fire']) { const u = `sfx/hunt/${n}.${AX}`; fetched.set(u, fetch(u).then((r) => r.arrayBuffer())); }
  const pics = Promise.all(PICS.map((n) => { const im = new Image(); im.src = `ui/hunt/${n}.webp`; return im.decode().catch(() => {}); }));
  for (let s = 0; s < MAX_BODIES; s++) { const pl = plushPool[s] ?? (plushPool[s] = plushSanta()); pl.root.visible = false; await tick('santas'); }
  for (let i = 0; i < MAX_KIDS; i++) { const k = kidMesh(i); scene.remove(k.root); await tick('kids'); }
  // shaders: show every body (and a far santa's coarse body) far out of sight for one compile, then hide them again
  const shown: THREE.Object3D[] = [];
  for (const pl of plushPool) { pl.root.visible = true; pl.root.position.set(0, -200, 0); shown.push(pl.root); }
  for (const k of kidPool) { k.root.visible = true; k.root.position.set(0, -200, 0); scene.add(k.root); shown.push(k.root); }
  if (loGeo && plushPool[0]) plushPool[0].base.geometry = loGeo;
  // the town's shaders first, then the bodies' (two steps, so the bar moves between them)
  await tick('light');
  for (const o of shown) o.visible = false;
  try { await renderer.compileAsync(scene, cam); } catch { renderer.compile(scene, cam); }
  renderer.render(scene, cam); await tick('light');
  for (const o of shown) o.visible = true;
  try { await renderer.compileAsync(scene, cam); } catch { renderer.compile(scene, cam); }
  renderer.render(scene, cam); keepPrograms(); // and upload: textures and buffers go to the GPU on a draw
  drawMenu(performance.now(), 0);
  if (loGeo && plushPool[0]) plushPool[0].base.geometry = plushPool[0].hiGeo;
  for (const o of shown) o.visible = false;
  for (const k of kidPool) { scene.remove(k.root); k.root.visible = true; } // out of the scene is out of sight; a round adds them back as they are
  await tick('light');
  // each mission window once, unseen (it draws with the game's renderer, so it compiles and uploads here)
  document.body.classList.add('warm');
  for (const [i, k] of KINDS.entries()) {
    try { mg.open(k, -100 - i, { renderer, step: () => {}, cue: () => {} }); for (let f = 0; f < 2; f++) { mg.update(1 / 60); drawMenu(performance.now(), 0); await new Promise((r) => requestAnimationFrame(() => r(null))); } } catch { /* a window that fails here fails in the round too: not this loader's job */ }
    keepPrograms(); mg.close(); await tick('gifts');
  }
  mg.clear(); document.body.classList.remove('warm');
  await pics; await tick('pics');
  bootWhat = 'ready'; bootLabel(); clearInterval(bootTipT); clearInterval(bootCreep); bootPaint(100); setTimeout(() => bootEl.classList.add('done'), 250);
  loaded = true; startEl.classList.add('ready'); setStartBusy(startBusy);
  if (phase === 'menu') enterHub(); // loaded: into the lobby
}
toMenu();
preload();
/** every word written once into the page (buttons, cards, the gear, the mission tags) in the current language */
function relabel() {
  $('tJump').textContent = W.btn.jump; $('tAct').textContent = myRole === 'kid' ? W.kid.throw : W.btn.act; $('tWhistle').textContent = W.kid.whistle;
  againBtn.innerHTML = `${W.btn.again}<kbd>R</kbd>`; lobbyEndBtn.textContent = W.hub.lobby;
  for (const [id, t] of [['hStart', W.hub.start], ['hFriend', W.hub.friend], ['hSolo', W.hub.solo], ['hRank', W.hub.rank]] as const) $(id).querySelector('span')!.textContent = t;
  $('hWave').querySelector('span')!.textContent = W.hub.wave; $('hDance').querySelector('span')!.textContent = W.dance.btn; $('hFollow').querySelector('span')!.textContent = W.hub.follow; nameIn.placeholder = W.hub.name; hubKey = '';
  penEl.title = W.hub.rename; penEl.setAttribute('aria-label', W.hub.rename);
  rankEl.querySelector('h2')!.textContent = W.hub.rankTitle; rankEl.querySelector('.sub')!.textContent = W.hub.rankSub; rankEl.querySelector('.x')!.textContent = W.hub.close;
  gearEl.setAttribute('aria-label', W.set.open); mg.label(W.close);
  setEl.querySelector('h2')!.textContent = W.set.title; setEl.querySelector('.lLang')!.textContent = W.set.lang;
  setEl.querySelector('.lMusic')!.textContent = W.set.music; setEl.querySelector('.lSfx')!.textContent = W.set.sfx;
  setEl.querySelector('.ok')!.textContent = W.set.done; setEl.querySelector('.lSens')!.textContent = W.set.sens; setEl.querySelector('.keysBtn')!.textContent = W.set.keys; setEl.querySelector('.quit')!.textContent = W.set.quit;
  keysEl.querySelector('h2')!.textContent = W.keys.title; keysEl.querySelector('.ok')!.textContent = W.set.done; if (keysEl.classList.contains('show')) showKeys();
  for (const b of setEl.querySelectorAll<HTMLButtonElement>('.seg button')) b.classList.toggle('on', b.dataset.l === LANG);
  { const [main, sub] = W.title.split(/:\s*/); const h = startEl.querySelector('h1')!; h.textContent = main; if (sub) { const sp = document.createElement('small'); sp.textContent = sub; h.append(sp); } }
  bootTitle(); bootLabel(); bootTipShow();
  for (const [id, t, sub] of [['bPlay', W.menu.play, W.menu.playSub], ['bFriend', W.menu.friend, W.menu.friendSub]] as const) { const b = $(id); b.querySelector('b')!.textContent = t; b.querySelector('small')!.textContent = sub; }
  (friendEl.querySelector('.make') as HTMLElement).textContent = W.menu.make; (friendEl.querySelector('.go') as HTMLElement).textContent = W.menu.join;
  (friendEl.querySelector('.back') as HTMLElement).textContent = W.menu.back; codeIn.placeholder = W.menu.codeHint;
  (lobbyEl.querySelector('.alone') as HTMLElement).textContent = W.lobby.alone; leaveBtn.textContent = W.lobby.leave; $('leave').textContent = W.lobby.leave; $('chatBtn').textContent = W.chat.btn; $('chatGo').textContent = W.chat.send; chatIn.placeholder = W.chat.ph; friendMsg.textContent = '';
  // lines kept until they change: forget them so the next frame writes them in the new language
  lobbyKey = ''; lockKey = ''; coachHtml = ''; kidPanel = ''; hudSec = -1; hudMeter = -1;
  if (roleEl.classList.contains('show')) roleWords();
  // the tags over teammates and revealed santas (a canvas each)
  for (const b of bodies) if (b.mark) markBody(b, mates.includes(b.slot) ? W.mate : W.reveal, mates.includes(b.slot) ? '#9ff0a8' : '#ffd35a');
  // mission names: the task list and the tags over the spots (a canvas each: drawn again, the old one freed)
  renameMissions(); renderTasks();
  for (const s of spots) { const old = s.mark.getObjectByName('badge') as THREE.Sprite | undefined; if (!old) continue;
    const lab = spotBadge(s.kind); lab.position.copy(old.position); lab.name = 'badge'; lab.visible = old.visible; s.mark.remove(old); old.material.map?.dispose(); old.material.dispose(); s.mark.add(lab); }
  // an open mission window draws its own words: close it (its steps are kept), the end card is written again
  if (mg.isOpen) mg.close();
  if (endEl.classList.contains('show')) showEnd();
}
relabel();
(window as any).__h = { get tasks() { return tasks; }, JAIL, myStepLog, openMission, kidThrow, kidWhistle, cam, aimPoint, santaLift, bodies, kids, spots, player, freeLeg, blocked, floorAt: (x: number, z: number, y: number) => floorAt(town, x, z, y), keys, renderer, tree, mg, freezes, startFreeze, sfxCount, input, get audio() { return { state: ac?.state, loaded: Object.keys(sampleBuf).sort(), bgm: { playing: !bgm.paused, at: bgm.currentTime, town: townBus?.gain.value, level: bgmGain?.gain.value }, hearths, bellsAt, t: ac?.currentTime }; }, finish: (o: typeof outcome) => { outcome = o; showEnd(); mg.close(); }, get meter() { return meter; }, set meter(v: number) { meter = v; }, get T() { return T; }, treeSpot, hubWave, showRank,
  hubPing: () => { const me = bodies[realSlot]; if (me) hub?.send({ s: [r2(me.x), r2(me.y), r2(me.z), r2(me.yaw), 0, 0], n: myName, w: myWaves }); }, // a background tab draws no frames: tests send by hand
  startSolo, startOnline, hostAct, startDance, get urge() { return urge; }, set urge(v: number) { urge = v; }, get myDance() { return myDance; }, get songs() { return [...songs.values()].map((o) => ({ loud: o.loud, mine: o.mine, song: o.song, gain: o.g.gain.value })); }, get songBuf() { return [...songBuf.keys()]; }, AX, get lobbyDance() { return lobbyDance; },
  /** dev only: a round alone as kid 0 (one real santa among the bots, played by nobody), to try the throwing */
  startSoloKid: import.meta.env.DEV ? () => { leaveNet(); myRole = 'kid'; nBodies = BOTS + 1; nKids = 3; mates = []; myKid = 0; begin(); const k = kids[0]; realSlot = -1; player.place(k.x, k.z, 0); showRole(); } : undefined, get net() { return { on: !!net, account: net?.account, isHost, phase, myRole, realSlot, myKid, nBodies, nKids, aimSlot, accOfSlot: [...accOfSlot], accOfKid: [...accOfKid], outcome, lobbyNames }; } };
let last = performance.now(); let fps = 60;
/** the town behind the first card. While loading it holds still (the loader's heavy steps would make a turning
 *  camera and falling snow jump); once loaded it starts turning, easing in over 1.5 s */
function drawMenu(now: number, dt: number) {
  if (loaded) { if (!loadedAt) loadedAt = now; const ease = Math.min(1, (now - loadedAt) / 1500); menuA += dt / 14 * ease * ease; menuT += dt; }
  const p = town.plaza;
  cam.position.set(p.x + Math.cos(menuA) * 34, 15, p.z + Math.sin(menuA) * 34); cam.lookAt(p.x, 2, p.z);
  tree.update(loaded ? dt : 0, menuT, cam); sky.update(menuT, cam); view.update(menuT, cam); renderer.render(scene, cam);
}
/** a slow device: below 42 fps for 2 s steps the pixel ratio down (to PR_MIN), above 57 for 6 s steps it back up.
 *  Only in a round with the page in front (a hidden page or the menu says nothing about the game's frame rate) */
let resAt = 0;
function scaleRes(now: number) {
  if (phase !== 'play' || document.hidden || mg.isOpen) { resAt = now; return; }
  const low = fps < 42, high = fps > 57 && pixelRatio < PR_MAX;
  if (!low && !high) { resAt = now; return; }
  if (now - resAt < (low ? 2000 : 6000)) return; resAt = now;
  const next = Math.round(Math.min(PR_MAX, Math.max(PR_MIN, pixelRatio + (low ? -0.15 : 0.15))) * 100) / 100;
  if (next !== pixelRatio) { pixelRatio = next; renderer.setPixelRatio(next); sky.setPixelRatio(next); resize(); }
}
const camPos = new THREE.Vector3();
let stAt = 0, snapAt = 0;
function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now; fps = fps * 0.95 + (1 / Math.max(0.001, dt)) * 0.05;
  scaleRes(now);
  if (setEl.classList.contains('show') || keysEl.classList.contains('show')) { input.keys.clear(); input.take(); input.mx = input.my = 0; } else input.poll();
  const pr = input.take();
  if (phase === 'menu') { drawMenu(now, dt); return; }
  if (roleT > 0 && phase === 'play' && T >= (myRole === 'kid' ? KID_GO_SEC : SANTA_GO_SEC)) { roleT = 0; roleEl.classList.remove('show'); } // the card goes as I may set off (a kid: after the santas' head start)
  lockHint();
  const me = bodies[realSlot] ?? null, myK = kids[myKid] ?? null;
  if (phase === 'lobby') { if (hubMode) hubTick(dt); else lobbyTick(); if (phase === 'lobby') lobbyWalk(dt, pr, me); }
  else if (!outcome) {
    if (isHost) T += dt; else T = Math.min(snapT + (performance.now() - lastSnapAt) / 1000, snapT + 0.5);
    // my santa caught (or freed): into the jail (out of it)
    if (me && me.jailed !== wasJailed) { wasJailed = me.jailed; if (me.jailed) { mg.close(); player.place(me.x, me.z, player.yaw); } else player.place(JAIL.x + 2.6, JAIL.z + 1.5, player.yaw); }
    const held = T < (myRole === 'kid' ? KID_GO_SEC : SANTA_GO_SEC); // the start: the role card, then the kids' head start for the santas
    if (pr.has('dance')) startDance(false);
    const open = mg.isOpen, lock = held || open || !!me?.jailed || !!myDance?.forced || !!(myK && (myK.stun > 0 || myK.out)); // the start, the mission window, the jail or a daze holds me in place
    if (!lock && Math.abs(input.mx) + Math.abs(input.my) > 0) moved += dt;
    player.step(dt, lock ? 0 : input.mx, lock ? 0 : input.my, input.yaw, !lock && input.sprint, !lock && pr.has('jump')); fence();
    if (me) {
      if (me.jailed) player.place(me.x, me.z, player.yaw);
      urgeStep(dt, !lock && (Math.abs(input.mx) + Math.abs(input.my) > 0.05 || pr.has('jump')));
      me.speed = Math.hypot(me.x - player.x, me.z - player.z) / dt; me.x = player.x; me.y = player.y; me.z = player.z; me.yaw = player.yaw; me.air = airBits(!player.ground, myDance ? myDance.clip : -1, !!myDance?.forced, myDance?.song ?? 0);
      const loud = landed(me) || mySteps(dt, me); if (loud) mySound('step', loud);
      watchMe(!!myDance || (!open && (Math.abs(input.mx) + Math.abs(input.my) > 0 || pr.has('jump')))); // a dance in a freeze is moving
    } else if (myK) {
      myK.spd = Math.hypot(myK.x - player.x, myK.z - player.z) / dt; myK.x = player.x; myK.y = player.y; myK.z = player.z; myK.yaw = player.yaw;
      // my own kid's boots in the snow, heard only here (the kids' steps the santas hear are the AI's and the host's)
      if (!player.ground || myK.spd < 0.5) myKStepT = Math.min(myKStepT, 0.15);
      else if ((myKStepT -= dt) <= 0) { myKStepT = myK.spd > 5.2 ? 0.3 : 0.48; play('kstep', myK.x, myK.y, myK.z, 0.3, true); }
    }
    player.events.length = 0;
    if (open && mgDoneAt >= 0 && T - mgDoneAt > 0.6) mg.close();
    for (const s of spots) s.cool -= dt;
    rescueHold(dt);
    if (isHost) {
      for (const b of bodies) { if (b.mine) continue; if (b.remote) { if (!b.jailed) follow(b, dt); } else if (!b.real && T >= SANTA_GO_SEC) stepBot(b, dt); }
      for (const e of events) for (const k of kids) if (!k.human) hear(k, e);
      events.length = 0;
      for (const k of kids) { if (k.human) { if (!k.mine) follow(k, dt); stepHumanKid(k, dt); } else if (T >= KID_GO_SEC) stepKid(k, dt); }
      stepFreezes();
      stepBalls(dt); kidsOut();
      if (T >= 300 + SANTA_GO_SEC && !outcome) outcome = 'timeout'; // five minutes from the off
      if (outcome) { if (outcome === 'win') starUp(); reveal(bodies.filter((b) => b.real).map((b) => b.slot)); mg.close(); showEnd(); }
    } else {
      for (const b of bodies) if (!b.mine) follow(b, dt);
      for (const k of kids) if (!k.mine) follow(k, dt);
      stepBalls(dt); events.length = 0;
      // the host went quiet: take over
      if (net && !claiming && performance.now() - lastSnapAt > 4000) { claiming = true; const n = net; n.claim().then(() => { if (net === n) return becomeHost(); }).catch(() => {}).finally(() => { claiming = false; lastSnapAt = performance.now(); }); }
    }
  } else stepBalls(dt);
  if (net && phase === 'play') {
    if (isHost) { if (now - snapAt > 125) { snapAt = now; sendSnap(); } }
    else if (!outcome && now - stAt > 100) { stAt = now;
      if (me) net.send('st', [0, realSlot, r2(me.x), r2(me.y), r2(me.z), r2(me.yaw), r2(me.speed), me.air]);
      else if (myK) net.send('st', [1, myKid, r2(myK.x), r2(myK.y), r2(myK.z), r2(myK.yaw), r2(myK.spd), player.ground ? 0 : 1]); }
  }
  // visuals
  for (const b of bodies) {
    b.mesh.position.set(b.x, b.y + b.hop, b.z); b.mesh.rotation.y = b.yaw; b.tag.visible = dbg; b.tag.position.set(b.x, b.y + 2.5, b.z);
    if (b.mark) b.mark.position.set(b.x, b.y + b.hop + 2.3, b.z);
    const d = cam.position.distanceTo(b.mesh.position);
    if (b.mine) { b.anim.setSpeed(player.ground ? Math.hypot(player.vx, player.vz) / SCALE * 0.42 : 0); b.anim.setAir(!player.ground && !player.mantle, player.vy); b.anim.setSlide(player.sliding); b.anim.setClimb(player.mantle ? Math.min(1, player.mantle.t / 0.65) : null); }
    const dc = danceOf(b.air);
    b.anim.setDance(dc >= 0 && DANCES.length ? DANCES[dc % DANCES.length] : null);
    if (dc >= 0) b.anim.setDanceTempo(songTempo(songOf(b.air)));
    danceSong(b.mesh, dc >= 0 && b.mesh.visible, loudOf(b.air), b.mine, songOf(b.air), b.x, b.y, b.z);
    const hold = !b.mine && dc < 0 && frozen(b) && b.speed < 0.3; // a frozen santa standing still holds its pose: the animation stops too
    if (!b.mine && !hold) { const air = b.hop > 0 || (b.remote && airOf(b.air)); b.anim.setSpeed(air || dc >= 0 ? 0 : b.speed / SCALE * 0.42); b.anim.setAir(air, b.remote ? 1 : b.vy); }
    // fur: full on my own santa (always close to the camera), lighter on the others and off once they are far
    if (!hold) b.anim.update(dt);
    furLod(b.body, b.mine ? d : Math.max(d, 4.5), !b.mine || input.touch || MOBILE);
    if (loGeo) { const pl = plushPool[b.slot], far = d > LOD_FAR, g = far ? loGeo : pl.hiGeo; if (pl.base.geometry !== g) pl.base.geometry = g; if (far) pl.body.userData.rig.shells.visible = false; }
  }
  songsSweep();
  if (meter !== treeAt) treeShow(Math.floor(meter / 20) > Math.floor(Math.max(0, treeAt) / 20));
  tree.update(dt, T, cam); for (const d of deer) stepDeer(d, dt);
  freezeScreen();
  for (const k of kids) {
    k.mesh.visible = !k.out; k.mesh.position.set(k.x, k.y, k.z); k.mesh.rotation.y = k.yaw; k.anim.update(dt, k.stun > 0 ? 0 : k.spd, k.stun > 0);
    k.bubbleT -= dt; if (k.bubble && k.bubbleT <= 0) { scene.remove(k.bubble); k.bubble = null; }
    if (k.bubble) k.bubble.position.set(k.x, k.y + 1.8, k.z);
    const t = k.target >= 0 ? bodies[k.target] : null; k.ring.visible = dbg && !!t; if (t) k.ring.position.set(t.x, t.y + 0.05 + k.i * 0.02, t.z);
  }
  const spot = mgSpot ?? undefined;
  const near = me && !me.jailed ? spots.find((s) => openTask(s) && Math.hypot(s.x - me.x, s.z - me.z) < 1.8 && Math.abs(s.y - me.y) < 1.5) : undefined;
  // the window: frosted at the edges when a kid is within 6 m (a freeze keeps it open and working: a step is heard)
  const av = me ?? myK!;
  const kidD = me ? Math.min(99, ...kids.filter((k) => !k.out).map((k) => Math.hypot(k.x - me.x, k.z - me.z))) : 99;
  mg.frost = Math.max(0, Math.min(1, (6 - kidD) / 3)); mg.update(dt);
  // the round ended outside this frame's own checks (the star hung in the window, or a person's action or leaving that the
  // host heard over the network): the end card, once
  if (outcome && phase === 'play' && !endEl.classList.contains('show')) { if (outcome === 'win') starUp(); if (isHost) reveal(bodies.filter((b) => b.real).map((b) => b.slot)); mg.close(); showEnd(); }
  kidSteps(dt);
  alerts();
  for (const s of spots) { s.mark.visible = openTask(s); const lab = s.mark.children[1]; if (!lab) continue;
    // near (within 15 m) the badge keeps its size; further off it grows (4x by 30 m) so a far mission stays easy to spot; it rises as it grows
    const k = Math.min(4, 1 + Math.max(0, Math.hypot(cam.position.x - s.x, cam.position.z - s.z) - 15) / 5); lab.scale.set((lab.userData.sx ?? 1.5) * k, 1.5 * k, 1);
    lab.position.y = 2.7 + 0.75 * (k - 1) + Math.sin(now / 420 + s.x) * 0.08; }
  taskArrows();
  if (myRole === 'kid' && !spect) aim();
  const left = Math.max(0, 300 - Math.max(0, T - SANTA_GO_SEC));
  hudShow(left);
  coach(dt, spot, near);
  $('dbg').textContent = dbg ? `${fps.toFixed(0)} fps   나 = #${realSlot}   의심 문턱 ${TH.toFixed(1)}\n[G] 디버그 끄기   [ ] 의심 문턱   [R] 다시\n` + kids.map((k) => {
    const top = [...k.susp].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([s, v]) => `#${s}${s === realSlot ? '★' : ''} ${v.toFixed(1)}`).join('  ');
    return `꼬마${k.i + 1} ${k.stun > 0 ? '(멍)' : k.target >= 0 ? '(추적)' : k.clue ? '(소리 확인)' : '(순찰)'}: ${top}`;
  }).join('\n') : '';
  // camera
  const fx = Math.sin(input.yaw), fz = Math.cos(input.yaw);
  spectStep(dt);
  if (!spect) {
    camPos.set(av.x - fx * 6 * Math.cos(input.pitch), av.y + 2.2 - Math.sin(input.pitch) * 6, av.z - fz * 6 * Math.cos(input.pitch));
    camClear(av.x, av.y + 1.6, av.z);
    cam.position.lerp(camPos, 1 - Math.exp(-dt * 12));
    if (camRaised) cam.lookAt(av.x + fx * 4, av.y + 1.2, av.z + fz * 4); else cam.rotation.set(input.pitch, input.yaw + Math.PI, 0);
  }
  townBells();
  if (ac) { const l = ac.listener; l.positionX.value = cam.position.x; l.positionY.value = cam.position.y; l.positionZ.value = cam.position.z; l.forwardX.value = fx; l.forwardY.value = 0; l.forwardZ.value = fz; }
  sky.update(T, cam); view.update(T, cam);
  if (!mg.isOpen) renderer.render(scene, cam); // the window covers the town (a 3D minigame draws its own scene)
}
requestAnimationFrame(frame);
