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
import { buildPlushSanta } from '../src/santa/santa2.ts';
import { createAnimator, GROUND_Y } from '../src/santa/anim.ts';
import type { Animator } from '../src/santa/anim.ts';
import { optimizeSanta, furLod } from '../src/render/characters.ts';
import { makeKid, preloadKids, KidAnim } from '../src/hunt/char/kid.ts';
import { attachSongbook } from '../src/hunt/char/songbook.ts';
import { hoho, poseHoho, Notes, type Hoho } from '../src/hunt/carol-fx.ts';
import { T as W, loudWord, applyLang, FONT } from '../src/hunt/i18n.ts';
import { placeSleigh, placeReindeer, stepDeer, type Deer } from '../src/hunt/mission-props.ts';
import { TownTree } from '../src/town/tree.ts';
applyLang();

const $ = (id: string) => document.getElementById(id)!;
const rand = rng((Date.now() & 0xffff) + 7);
const R = (a: number, b: number) => a + (b - a) * rand();

// ------------------------------------------------------------------ renderer
const canvas = $('c') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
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
const sky = buildSky(scene, { snow: 3000 });
const env = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const STEP = 0.02; let SCALE = 0.55;
// a coarse copy of the body for santas further than LOD_FAR: same bones and attributes, about a fifth of the
// triangles. At that distance a santa is a few dozen pixels tall and the two look the same.
const LO_STEP = 0.045, LOD_FAR = 12;
const [santaData, santaLo] = await Promise.all([loadSantaData(STEP), loadSantaData(LO_STEP)]);
/** the body's base (non-shell) skinned mesh */
const baseOf = (body: THREE.Object3D) => {
  let m: THREE.SkinnedMesh | null = null;
  body.traverse((o) => { if (!m && (o as THREE.SkinnedMesh).isSkinnedMesh && !((o as THREE.Mesh).geometry as THREE.InstancedBufferGeometry).isInstancedBufferGeometry) m = o as THREE.SkinnedMesh; });
  if (!m) throw new Error('plush santa has no base mesh'); return m as THREE.SkinnedMesh;
};
// built once only to get its geometry (shared by every far santa, never disposed); the rest of this body is dropped
const loGeo = santaLo ? baseOf(buildPlushSanta(LO_STEP, env, 'rest', santaLo)).geometry : null;
/** the real plush Santa, the same for every body (bots and you), built once per body and reused across rounds */
function plushSanta() {
  const body = buildPlushSanta(STEP, env, 'rest', santaData); optimizeSanta(body);
  const bb = new THREE.Box3().setFromObject(body); SCALE = 1.5 / Math.max(0.5, bb.max.y - bb.min.y);
  body.scale.setScalar(SCALE); body.position.y = -GROUND_Y * SCALE;
  body.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = false; });
  const root = new THREE.Group(); root.add(body); scene.add(root);
  const base = baseOf(body);
  return { root, body, anim: createAnimator(body), base, hiGeo: base.geometry };
}
const plushPool: ReturnType<typeof plushSanta>[] = [];
preloadKids();

// ------------------------------------------------------------------ town and roads
const town = makeTown();
const view = buildTown(town, { mobile: false });
scene.add(view.root);
const LINES = [-69, -23, 23], N = LINES.length, LO = -69, HI = 23; // the north-west 2x2 blocks: denser crowd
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
  return pts;
}
function roadPoint() { const c = LINES[Math.floor(rand() * N)], t = R(LO, HI); return rand() < 0.5 ? { x: t, z: c + R(-2.5, 2.5) } : { x: c + R(-2.5, 2.5), z: t }; }
const blocked = (x: number, z: number, y: number) => filled(town, x, z, y + 0.35, y + 1.3);
function los(ax: number, az: number, bx: number, bz: number) { const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d); for (let i = 1; i < n; i++) { const k = i / n; if (filled(town, ax + (bx - ax) * k, az + (bz - az) * k, 1.0, 1.6)) return false; } return true; }

// ------------------------------------------------------------------ missions
type MK = 'list' | 'wrap' | 'stocking' | 'chimney' | 'sleigh' | 'reindeer' | 'tree';
const MIS: Record<MK, { name: string; sec: number; loud: number; pts: number }> = {
  list: { name: W.mission.list, sec: 3, loud: 0.2, pts: 8 }, wrap: { name: W.mission.wrap, sec: 4, loud: 0.45, pts: 12 },
  stocking: { name: W.mission.stocking, sec: 4, loud: 0.5, pts: 12 }, chimney: { name: W.mission.chimney, sec: 4, loud: 0.5, pts: 14 },
  sleigh: { name: W.mission.sleigh, sec: 5, loud: 0.8, pts: 20 }, reindeer: { name: W.mission.reindeer, sec: 5, loud: 0.8, pts: 20 }, tree: { name: W.mission.tree, sec: 5, loud: 0.85, pts: 22 },
};

interface Spot { kind: MK; x: number; y: number; z: number; ground: boolean; cool: number; mark: THREE.Object3D }
const spots: Spot[] = [];
const inner = town.houses.filter((h) => h.cx > LO + 6 && h.cx < HI - 6 && h.cz > LO + 6 && h.cz < HI - 6).sort(() => rand() - 0.5);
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
function addSpot(kind: MK, x: number, z: number, y?: number) {
  const ground = y === undefined; const yy = y ?? floorAt(town, x, z, 1);
  const g = new THREE.Group(); const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffd35a, transparent: true, opacity: 0.8, depthWrite: false }));
  ring.position.y = 0.06; g.add(ring); const lab = labelSprite(MIS[kind].name); lab.position.y = 2.4; g.add(lab); g.position.set(x, yy, z); scene.add(g);
  spots.push({ kind, x, y: yy, z, ground, cool: 0, mark: g });
}
{
  const hs = inner.filter((h) => { const d = doorOf(h); return !blocked(d.x, d.z, 0); });
  let d = doorOf(hs[0]); addSpot('list', d.x, d.z);
  d = doorOf(hs[1]); addSpot('stocking', d.x, d.z);
  d = doorOf(hs[2]); addSpot('wrap', d.x, d.z);
  d = doorOf(hs[3]); addSpot('list', d.x, d.z);
  d = doorOf(hs[4]); addSpot('stocking', d.x, d.z);
  const ch = hs[5].chimney; addSpot('chimney', ch.x + 0.9, ch.z, floorAt(town, ch.x + 0.9, ch.z));
  const ch2 = hs[6].chimney; addSpot('chimney', ch2.x + 0.9, ch2.z, floorAt(town, ch2.x + 0.9, ch2.z));
  addSpot('sleigh', LINES[1] + 2, 10); addSpot('sleigh', -50, LINES[2] - 2);
  addSpot('reindeer', LINES[2] - 2, -40); addSpot('reindeer', -45, LINES[1] + 2);
  const p = town.plaza; addSpot('tree', p.x + p.r + 1.2, p.z);
}
const treeSpot = spots.find((s) => s.kind === 'tree')!;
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
  if (!k) { const rig = makeKid(i); k = kidPool[i] = { root: rig.root, anim: new KidAnim(rig) }; k.anim.book = attachSongbook(rig); }
  k.anim.reset(); scene.add(k.root); return k;
}

// ------------------------------------------------------------------ sound (synth, positional)
let ac: AudioContext | null = null; let master: GainNode;
let noiseBuf: AudioBuffer;
function audio() {
  if (ac) return; ac = new AudioContext(); master = ac.createGain(); master.gain.value = 0.9; master.connect(ac.destination);
  noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
function panner(x: number, y: number, z: number) { const p = ac!.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 3; p.rolloffFactor = 1.2; p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; p.connect(master); return p; }
function noise(dest: AudioNode, f: number, q: number, vol: number, dur: number, at = 0) { const c = ac!, s = c.createBufferSource(); s.buffer = noiseBuf; const fl = c.createBiquadFilter(); fl.type = 'bandpass'; fl.frequency.value = f; fl.Q.value = q; const g = c.createGain(); s.connect(fl); fl.connect(g); g.connect(dest); const t = c.currentTime + at; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05); }
function tone(dest: AudioNode, f: number, type: OscillatorType, vol: number, dur: number, at = 0, f2?: number) { const c = ac!, o = c.createOscillator(); o.type = type; const t = c.currentTime + at; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur); const g = c.createGain(); o.connect(g); g.connect(dest); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.start(t); o.stop(t + dur + 0.05); }
function play(kind: string, x: number, y: number, z: number, loud: number) {
  if (!ac) return; const p = panner(x, y + 1, z), v = 0.25 + loud * 0.75;
  switch (kind) {
    case 'step': noise(p, 900, 1.2, 0.12 * v, 0.08); break;
    case 'list': for (let i = 0; i < 3; i++) noise(p, 3200, 3, 0.15 * v, 0.07, i * 0.12); break;
    case 'wrap': for (let i = 0; i < 4; i++) noise(p, 1600 + Math.random() * 800, 1.5, 0.25 * v, 0.1, i * 0.09); break;
    case 'stocking': noise(p, 700, 1, 0.3 * v, 0.25); tone(p, 2600, 'sine', 0.08 * v, 0.4, 0.1); break;
    case 'chimney': for (let i = 0; i < 3; i++) noise(p, 450, 1, 0.35 * v, 0.18, i * 0.2); break;
    case 'sleigh': for (let i = 0; i < 2; i++) { tone(p, 180, 'square', 0.2 * v, 0.12, i * 0.35); noise(p, 2500, 4, 0.25 * v, 0.15, i * 0.35); } for (let i = 0; i < 4; i++) tone(p, 2400 + Math.random() * 600, 'sine', 0.07 * v, 0.6, 0.1 + i * 0.04); break;
    case 'reindeer': noise(p, 220, 0.8, 0.5 * v, 0.45); noise(p, 160, 0.7, 0.35 * v, 0.35, 0.5); break;
    case 'tree': for (let i = 0; i < 3; i++) tone(p, 1700 + Math.random() * 700, 'sine', 0.12 * v, 0.7, i * 0.15); break;
    case 'star': [523, 659, 784, 1047].forEach((f, i) => tone(p, f, 'sine', 0.2, 1.2, i * 0.08)); break;
    case 'grumble': tone(p, 220, 'sawtooth', 0.15, 0.4, 0, 120); break;
    case 'throw': noise(p, 1200, 2, 0.15, 0.25); break;
    case 'carolStart': [784, 659, 698, 784, 880].forEach((f, i) => { tone(p, f, 'triangle', 0.16, 0.32, i * 0.16); tone(p, f * 2, 'sine', 0.04, 0.3, i * 0.16); }); break;
    case 'beat': noise(p, 6500, 5, 0.18 * v, 0.18); tone(p, 2800, 'sine', 0.06 * v, 0.35); break;
    case 'hoho': for (let i = 0; i < 2; i++) { tone(p, 150, 'sawtooth', 0.09 * v, 0.16, i * 0.17, 120); tone(p, 300, 'triangle', 0.08 * v, 0.16, i * 0.17, 250); noise(p, 600, 1.5, 0.1 * v, 0.1, i * 0.17); } break;
    case 'carolOff': tone(p, 165, 'sawtooth', 0.16 * v, 0.2, 0.0, 190); tone(p, 140, 'sawtooth', 0.16 * v, 0.35, 0.22, 95); tone(p, 311, 'triangle', 0.1 * v, 0.4, 0.22, 200); break;
    case 'caught': [392, 330, 262].forEach((f, i) => tone(master, f, 'triangle', 0.25, 0.5, i * 0.18)); break;
  }
}

// ------------------------------------------------------------------ bodies
interface Body { slot: number; real: boolean; x: number; y: number; z: number; yaw: number; speed: number; mesh: THREE.Group; body: THREE.Group; anim: Animator; tag: THREE.Sprite;
  path: { x: number; z: number }[]; wait: number; fake: { s: Spot; t: number; tick: number } | null; off: [number, number]; stepT: number; stuck: number; px: number; pz: number; hoho: Hoho | null }
const BOTS = 20;
const bodies: Body[] = [];
const input = new Input(canvas);
const player = new Player(town);
let realSlot = 0;
let T = 0, meter = 0, outcome: '' | 'caught' | 'win' | 'timeout' = '', act: { s: Spot; t: number; tick: number } | null = null, starT = 0;
interface Ev { kind: string; x: number; y: number; z: number; loud: number; src: number }
const events: Ev[] = [];
function emit(kind: string, b: Body, loud: number) { events.push({ kind, x: b.x, y: b.y, z: b.z, loud, src: b.slot }); const d = Math.hypot(b.x - cam.position.x, b.z - cam.position.z); if (kind !== 'step' || d < (b.real ? 99 : 12)) play(kind, b.x, b.y, b.z, loud); }

// ------------------------------------------------------------------ kids
interface Kid { i: number; x: number; y: number; z: number; yaw: number; mesh: THREE.Group; anim: KidAnim; spd: number; path: { x: number; z: number }[]; susp: Map<number, number>; stun: number; cd: number;
  clue: { x: number; z: number; w: number; t: number } | null; think: number; target: number; stuck: number; bubble: THREE.Sprite | null; bubbleT: number; ring: THREE.Mesh;
  carolCd: number; sang: Set<number> }
const kids: Kid[] = [];
let TH = 2.2;
const KNOB = { hear: 1, err: 1 };
interface Ball { m: THREE.Mesh; x0: number; z0: number; x1: number; z1: number; t: number; by: Kid }
const balls: Ball[] = [];
const ballGeo = new THREE.SphereGeometry(0.16, 10, 8);

// ------------------------------------------------------------------ carol
// A kid sings; every santa within CAROL_R joins in on four beats. Bots never miss. You press E (touch: the 호호 button)
// on each beat; a miss or a stray press is a sour "ho ho" heard where you stand (a sound clue like any other).
const CAROL_R = 10, CAROL_CD = 30, BEATS = [1, 1.6, 2.2, 2.8], SLACK = 0.18, CAROL_SEC = 3.3;
interface Carol { by: Kid; x: number; z: number; t0: number; next: number; hit: boolean[]; done: boolean[]; side: number }
const carols: Carol[] = [];
const notes = new Notes(scene);
const inCarol = (b: { x: number; z: number }, c: Carol) => Math.hypot(b.x - c.x, b.z - c.z) <= CAROL_R;
/** the carol you are in, if any */
const myCarol = () => carols.find((c) => inCarol(bodies[realSlot], c));
function startCarol(k: Kid) {
  k.carolCd = CAROL_CD; k.path.length = 0; k.anim.setSinging(true); say(k, W.carolSay);
  carols.push({ by: k, x: k.x, z: k.z, t0: T, next: 0, hit: BEATS.map(() => false), done: BEATS.map(() => false), side: 1 });
  play('carolStart', k.x, k.y, k.z, 0.8);
}
function sing(b: Body, sour: boolean, side: number) { b.hoho = hoho(side, sour); notes.spawn(b.x, b.y + 1.75, b.z, sour); }
/** you pressed the carol button */
function carolPress() {
  const c = myCarol(), me = bodies[realSlot]; if (!c) return false;
  const i = BEATS.findIndex((d, j) => !c.done[j] && Math.abs(T - (c.t0 + d)) <= SLACK);
  if (i >= 0) { c.hit[i] = c.done[i] = true; sing(me, false, i % 2 ? -1 : 1); }
  else { emit('carolOff', me, 0.6); sing(me, true, 1); } // a stray press is heard too
  return true;
}
function stepCarols() {
  for (let n = carols.length - 1; n >= 0; n--) {
    const c = carols[n], me = bodies[realSlot];
    while (c.next < BEATS.length && T >= c.t0 + BEATS[c.next]) { // a beat: the kid conducts, every bot in range ho-hos
      const i = c.next++, side = i % 2 ? -1 : 1;
      c.by.anim.beat(); play('beat', c.x, 1, c.z, 0.7); play('hoho', c.x, 1, c.z, 0.9);
      for (const b of bodies) if (!b.real && inCarol(b, c)) sing(b, false, side);
    }
    BEATS.forEach((d, i) => { // your beat passed unpressed: a late, sour ho-ho where you stand
      if (c.done[i] || T < c.t0 + d + SLACK) return;
      c.done[i] = true; if (inCarol(me, c)) { emit('carolOff', me, 0.6); sing(me, true, i % 2 ? -1 : 1); }
    });
    if (T >= c.t0 + CAROL_SEC) { c.by.anim.setSinging(false); carols.splice(n, 1); }
  }
}

function reset() {
  for (const b of bodies) { scene.remove(b.tag); }
  for (const k of kids) { scene.remove(k.mesh); scene.remove(k.ring); if (k.bubble) scene.remove(k.bubble); }
  for (const b of balls) scene.remove(b.m);
  for (const c of carols) c.by.anim.setSinging(false);
  bodies.length = 0; kids.length = 0; balls.length = 0; events.length = 0; carols.length = 0; notes.clear();
  T = 0; meter = 0; tree.starLit = false; treeShow(); outcome = ''; act = null; starT = 0; $('msg').textContent = ''; $('tAgain').classList.remove('show');
  realSlot = Math.floor(rand() * (BOTS + 1));
  for (let s = 0; s <= BOTS; s++) {
    const p = roadPoint(), pl = plushPool[s] ?? (plushPool[s] = plushSanta()), tag = labelSprite('#' + s, '#cfe'); scene.add(tag); pl.anim.reset(); pl.body.position.y = -GROUND_Y * SCALE; pl.body.rotation.set(0, 0, 0);
    bodies.push({ slot: s, real: s === realSlot, x: p.x, y: 0, z: p.z, yaw: 0, speed: 0, mesh: pl.root, body: pl.body, anim: pl.anim, tag, path: [], wait: R(0, 3), fake: null, off: [R(-2.2, 2.2), R(-2.2, 2.2)], stepT: R(0, 0.6), stuck: 0, px: p.x, pz: p.z, hoho: null });
  }
  const me = bodies[realSlot]; player.place(me.x, me.z, 0);
  for (let i = 0; i < 3; i++) {
    const p = roadPoint(); const ring = new THREE.Mesh(new THREE.RingGeometry(0.7, 0.85, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: KID_COL[i], depthWrite: false }));
    scene.add(ring);
    kids.push({ i, x: p.x, y: 0, z: p.z, yaw: 0, mesh: kidMesh(i).root, anim: kidPool[i].anim, spd: 0, path: [], susp: new Map(), stun: 0, cd: 0, clue: null, think: R(0, 0.3), target: -1, stuck: 0, bubble: null, bubbleT: 0, ring, carolCd: R(8, 16), sang: new Set() });
  }
}

function walkTo(o: { x: number; y: number; z: number; yaw: number; path: { x: number; z: number }[]; stuck: number }, sp: number, dt: number) {
  const w = o.path[0]; if (!w) return 0;
  const dx = w.x - o.x, dz = w.z - o.z, d = Math.hypot(dx, dz);
  if (d < 0.6) { o.path.shift(); return sp; }
  let nx = o.x + dx / d * sp * dt, nz = o.z + dz / d * sp * dt;
  if (blocked(nx, nz, o.y)) { // slide along
    const sx = o.x + Math.sign(dx) * sp * dt; const sz = o.z + Math.sign(dz) * sp * dt;
    if (!blocked(sx, o.z, o.y)) { nx = sx; nz = o.z; } else if (!blocked(o.x, sz, o.y)) { nx = o.x; nz = sz; } else { o.stuck += dt; if (o.stuck > 1.5) { o.path.length = 0; o.stuck = 0; } return 0; }
  }
  o.x = nx; o.z = nz; o.y = floorAt(town, nx, nz, o.y + 0.5); o.yaw = Math.atan2(dx, dz); return sp;
}

function stepBot(b: Body, dt: number) {
  const c = carols.find((c) => inCarol(b, c));
  if (c) { b.speed = 0; b.yaw = Math.atan2(c.x - b.x, c.z - b.z); return; } // stop and sing along, facing the kid
  if (b.fake) {
    b.fake.t += dt; b.fake.tick -= dt; b.speed = 0;
    if (b.fake.tick <= 0) { b.fake.tick = 1; emit(b.fake.s.kind, b, MIS[b.fake.s.kind].loud); }
    if (b.fake.t >= MIS[b.fake.s.kind].sec) { b.fake = null; b.wait = R(0.5, 2); }
    return;
  }
  if (b.path.length) {
    b.speed = walkTo(b, 2.3, dt);
    if (b.speed > 0) { b.stepT -= dt; if (b.stepT <= 0) { b.stepT = 0.6; emit('step', b, 0.12); } }
    if (!b.path.length) { const s = botSpots.find((s) => Math.hypot(s.x - b.x, s.z - b.z) < 1.2); if (s && rand() < 0.8) b.fake = { s, t: 0, tick: 0 }; else b.wait = R(1, 4); }
    return;
  }
  b.speed = 0; b.wait -= dt;
  if (b.wait <= 0) { const near4 = [...botSpots].sort((p, q) => Math.hypot(p.x - b.x, p.z - b.z) - Math.hypot(q.x - b.x, q.z - b.z)).slice(0, 4); const tgt = rand() < 0.5 ? near4[Math.floor(rand() * 4)] : roadPoint(); b.path = route(b.x, b.z, tgt.x, tgt.z, b.off); }
}

function hear(k: Kid, e: Ev) {
  if (e.src === -1) return;
  const d = Math.hypot(e.x - k.x, e.z - k.z), range = 40 * e.loud * KNOB.hear;
  if (d > range) return;
  const err = (2 + d * (1.2 - e.loud) * 0.5) * KNOB.err, a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * err;
  const cx = e.x + Math.cos(a) * r, cz = e.z + Math.sin(a) * r;
  const near = bodies.filter((b) => Math.hypot(b.x - cx, b.z - cz) <= err);
  if (!near.length) return;
  const w = (e.kind === 'step' ? 0.15 : 1) * e.loud * 2;
  for (const b of near) k.susp.set(b.slot, (k.susp.get(b.slot) ?? 0) + w / near.length);
  if (e.kind !== 'step' && (!k.clue || w > k.clue.w * 0.7 || T - k.clue.t > 8)) k.clue = { x: cx, z: cz, w, t: T };
}

function stepKid(k: Kid, dt: number) {
  k.cd -= dt; k.carolCd -= dt; k.bubbleT -= dt;
  if (k.bubble && k.bubbleT <= 0) { scene.remove(k.bubble); k.bubble = null; }
  for (const [s, v] of k.susp) k.susp.set(s, v * Math.pow(0.97, dt));
  if (k.stun > 0) { k.stun -= dt; return; }
  if (carols.some((c) => c.by === k)) { k.spd = 0; return; } // singing: stand still
  // eyes: running Santas and Santas up on roofs stand out
  for (const b of bodies) {
    const d = Math.hypot(b.x - k.x, b.z - k.z); if (d > 16) continue;
    let s = 0; if (b.speed > 5.5) s += 0.8; if (b.y > 1.0) s += 1.2;
    if (s && los(k.x, k.z, b.x, b.z)) k.susp.set(b.slot, (k.susp.get(b.slot) ?? 0) + s * dt);
  }
  k.think -= dt;
  if (k.think <= 0) {
    k.think = 0.3;
    let top = -1, tv = 0; for (const [s, v] of k.susp) if (v > tv) { tv = v; top = s; }
    k.target = tv > TH * 0.5 ? top : -1; // half sure: go look. A carol settles it; sure: throw
    if (k.target >= 0) {
      const b = bodies[k.target], d = Math.hypot(b.x - k.x, b.z - k.z);
      if (d < 7 && k.carolCd <= 0 && !k.sang.has(b.slot) && tv < TH * 1.6) { k.sang.add(b.slot); startCarol(k); }
      else if (tv > TH && d < 9 && k.cd <= 0 && los(k.x, k.z, b.x, b.z)) { throwBall(k, b); }
      else if (!k.path.length || Math.hypot(k.path[k.path.length - 1].x - b.x, k.path[k.path.length - 1].z - b.z) > 3) k.path = d < 12 ? [{ x: b.x, z: b.z }] : route(k.x, k.z, b.x, b.z, [0, 0]);
    } else if (k.clue && T - k.clue.t < 20) {
      if (!k.path.length) k.path = route(k.x, k.z, k.clue.x, k.clue.z, [0, 0]);
      if (Math.hypot(k.clue.x - k.x, k.clue.z - k.z) < 2) k.clue = null;
    } else if (!k.path.length) { const p = roadPoint(); k.path = route(k.x, k.z, p.x, p.z, [0, 0]); }
  }
  k.spd = walkTo(k, k.target >= 0 ? 3.6 : 3.0, dt);
}

function throwBall(k: Kid, b: Body) {
  k.cd = 2.2; k.anim.throw(); const m = new THREE.Mesh(ballGeo, M.white); scene.add(m);
  balls.push({ m, x0: k.x, z0: k.z, x1: b.x + Math.sin(b.yaw) * b.speed * 0.5, z1: b.z + Math.cos(b.yaw) * b.speed * 0.5, t: 0, by: k });
  play('throw', k.x, k.y, k.z, 0.5);
}
function say(k: Kid, text: string) { if (k.bubble) scene.remove(k.bubble); k.bubble = labelSprite(text, '#fff'); scene.add(k.bubble); k.bubbleT = 2; }
function stepBalls(dt: number) {
  for (let i = balls.length - 1; i >= 0; i--) {
    const b = balls[i]; b.t += dt / 0.55; const t = Math.min(1, b.t);
    b.m.position.set(b.x0 + (b.x1 - b.x0) * t, 1.2 + Math.sin(t * Math.PI) * 2, b.z0 + (b.z1 - b.z0) * t);
    if (t < 1) continue;
    scene.remove(b.m); balls.splice(i, 1);
    const hit = bodies.filter((o) => Math.hypot(o.x - b.x1, o.z - b.z1) < 1.1 && Math.abs(o.y - 0.5) < 2).sort((p, q) => Math.hypot(p.x - b.x1, p.z - b.z1) - Math.hypot(q.x - b.x1, q.z - b.z1))[0];
    if (!hit) { say(b.by, W.missed); continue; }
    if (hit.real) { outcome = 'caught'; play('caught', 0, 0, 0, 1); say(b.by, W.found); }
    else { emit('grumble', hit, 0.4); b.by.stun = 3; b.by.susp.set(hit.slot, -4); say(b.by, W.wasBot); }
  }
}

// ------------------------------------------------------------------ input extras
const keys = new Set<string>(); let dbg = false; // G toggles the developer overlay (AI suspicion, slot tags); players never see it
let touchAct = false; // touch: the 임무 button is held
let moved = 0; // seconds the player has walked (the move tip is done after a little walk)
input.stickEl = $('stick'); input.knobEl = $('stick').firstElementChild as HTMLElement;
document.body.classList.toggle('touch', input.touch);
($('carol').querySelector('.say') as HTMLElement).innerHTML = W.carolBar(input.touch, (k) => `<kbd>${k}</kbd>`);
$('carol').style.setProperty('--hit', JSON.stringify(W.beatHit)); $('carol').style.setProperty('--miss', JSON.stringify(W.beatMiss));
$('tJump').textContent = W.btn.jump; $('tAct').textContent = W.btn.act; $('tAgain').textContent = W.btn.again;
input.button($('tJump'), 'jump', 'jumpHeld');
{
  const b = $('tAct'), on = (e: TouchEvent) => { e.preventDefault(); touchAct = true; b.classList.add('on'); if (!outcome) carolPress(); }, off = (e: TouchEvent) => { e.preventDefault(); touchAct = false; b.classList.remove('on'); };
  b.addEventListener('touchstart', on, { passive: false }); b.addEventListener('touchend', off); b.addEventListener('touchcancel', off);
  $('tAgain').addEventListener('touchstart', (e) => { e.preventDefault(); reset(); }, { passive: false });
}
addEventListener('keydown', (e) => {
  keys.add(e.code); audio();
  if (e.code === 'KeyE' && !e.repeat && !outcome) carolPress();
  if (e.code === 'KeyG') dbg = !dbg;
  if (e.code === 'BracketLeft') TH = Math.max(0.5, TH - 0.2);
  if (e.code === 'BracketRight') TH += 0.2;
  if (e.code === 'KeyR') reset();
});
addEventListener('keyup', (e) => keys.delete(e.code));
canvas.addEventListener('click', () => { audio(); input.lock(); });

// ------------------------------------------------------------------ carol beat bar (only when you are in a carol)
const beatEls = [...$('carol').querySelectorAll<HTMLElement>('.beat')];
function carolUi() {
  const c = outcome ? undefined : myCarol(); $('carol').classList.toggle('show', !!c);
  $('tAct').textContent = c ? W.btn.hoho : W.btn.act;
  if (!c) return;
  BEATS.forEach((d, i) => {
    const el = beatEls[i], left = c.t0 + d - T;
    el.classList.toggle('hit', c.hit[i]); el.classList.toggle('miss', c.done[i] && !c.hit[i]);
    el.classList.toggle('now', !c.done[i] && Math.abs(left) <= SLACK);
    const ring = el.firstElementChild as HTMLElement, next = c.done.indexOf(false) === i; // only the coming beat has a closing ring
    ring.style.opacity = next ? '1' : '0'; ring.style.transform = `scale(${1 + Math.max(0, Math.min(0.8, left / 0.6 * 0.8))})`;
  });
}

// ------------------------------------------------------------------ coach: learn by doing (no key list)
// One felt tag at the top. What you can do right where you stand comes first (a mission spot, the star); otherwise
// the next first-time tip, shown when it matters and gone once you have done it. Tips seen are kept between rounds.
const KEY = (k: string) => `<kbd>${k}</kbd>`;
const ACT = () => W.act(input.touch, KEY);
const seenTips = new Set<string>(JSON.parse(localStorage.getItem('hunt-tips') ?? '[]'));
interface Tip { id: string; icon?: string; show: () => boolean; text: () => string; done: () => boolean; sec?: number }
let roofSpot: Spot | undefined, missionsDone = 0, kidNear = false;
const TIPS: Tip[] = [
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
  { id: 'run', show: () => T > 40, sec: 7, done: () => false,
    text: () => W.tip.run(input.touch, KEY) },
  { id: 'jump', icon: 'm-chimney', show: () => !!roofSpot, sec: 7, done: () => false,
    text: () => W.tip.jump(input.touch, KEY) },
];
let tipOn: Tip | null = null, tipT = 0, coachHtml = '';
function coach(dt: number, spot: Spot | undefined, near: Spot | undefined) {
  const me = bodies[realSlot];
  kidNear = kids.some((k) => Math.hypot(k.x - me.x, k.z - me.z) < 12);
  roofSpot = spots.find((s) => s.y > 0.5 && s.cool <= 0 && Math.hypot(s.x - me.x, s.z - me.z) < 5 && me.y < s.y - 0.5);
  let html = '', icon = '';
  if (outcome || myCarol()) html = ''; // the carol bar and the result take the screen
  else if (spot) { icon = 'm-' + spot.kind; html = W.doing(MIS[spot.kind].name, loudWord(MIS[spot.kind].loud)); }
  else if (starT > 0) { icon = 'm-star'; html = W.star; }
  else if (meter >= 100) { icon = 'm-star'; html = W.meterFull(ACT()); }
  else if (near) { icon = 'm-' + near.kind; html = `${W.near(ACT(), MIS[near.kind].name)} <small>${W.meta(loudWord(MIS[near.kind].loud), MIS[near.kind].pts)}</small>`; }
  else {
    if (tipOn && (tipOn.done() || (tipOn.sec && (tipT += dt) > tipOn.sec))) { seenTips.add(tipOn.id); localStorage.setItem('hunt-tips', JSON.stringify([...seenTips])); tipOn = null; }
    if (!tipOn) { tipOn = TIPS.find((t) => !seenTips.has(t.id) && t.show() && !t.done()) ?? null; tipT = 0; }
    if (tipOn) { icon = tipOn.icon ?? ''; html = tipOn.text(); }
  }
  const key = icon + '|' + html; if (key === coachHtml) return; coachHtml = key; // touch the DOM only on change
  const el = $('coach'); el.classList.toggle('show', !!html);
  el.innerHTML = html ? (icon ? `<img src="/ui/hunt/${icon}.webp" alt="">` : '') + `<span>${html}</span>` : '';
  el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
}

// ------------------------------------------------------------------ loop
reset();
(window as any).__h = { bodies, kids, spots, player, keys, get meter() { return meter; }, get T() { return T; } };
let last = performance.now(); let fps = 60;
const camPos = new THREE.Vector3();
function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now; fps += (1 / Math.max(1e-3, (now - (last - dt * 1000) || 16) / 1000) - fps) * 0; fps = fps * 0.95 + (1 / Math.max(0.001, dt)) * 0.05;
  input.poll();
  const pr = input.take();
  const me = bodies[realSlot];
  if (!outcome) {
    T += dt;
    // you
    const holding = (keys.has('KeyE') || touchAct) && !myCarol(); // in a carol E is the ho-ho button
    if (Math.abs(input.mx) + Math.abs(input.my) > 0) moved += dt;
    player.step(dt, act ? 0 : input.mx, act ? 0 : input.my, input.yaw, input.sprint, pr.has('jump'));
    me.speed = Math.hypot(me.x - player.x, me.z - player.z) / dt; me.x = player.x; me.y = player.y; me.z = player.z; me.yaw = player.yaw;
    for (const e of player.events) if (e.e === 'step') emit('step', me, 0.12 + e.loud * 0.25);
    player.events.length = 0;
    const near = spots.find((s) => s.cool <= 0 && Math.hypot(s.x - me.x, s.z - me.z) < 1.8 && Math.abs(s.y - me.y) < 1.5 && (s.kind !== 'tree' || meter < 100));
    if (holding && near && (!act || act.s !== near)) act = { s: near, t: 0, tick: 0 };
    if (!holding || !near) act = null;
    if (act) {
      act.t += dt; act.tick -= dt;
      if (act.tick <= 0) { act.tick = 1; emit(act.s.kind, me, MIS[act.s.kind].loud); }
      if (act.t >= MIS[act.s.kind].sec) { meter = Math.min(100, meter + MIS[act.s.kind].pts); act.s.cool = 20; act = null; missionsDone++; }
    }
    const atTree = meter >= 100 && holding && Math.hypot(treeSpot.x - me.x, treeSpot.z - me.z) < 2;
    if (atTree) { starT += dt; if (Math.floor(starT) !== Math.floor(starT - dt)) emit('tree', me, 0.95); if (starT >= 5) { outcome = 'win'; play('star', me.x, me.y + 3, me.z, 1); tree.starLit = true; tree.set({ lv: 6, n: 0, goal: 20 }, true); } } else starT = 0;
    for (const s of spots) s.cool -= dt;
    for (const b of bodies) if (!b.real) stepBot(b, dt);
    for (const e of events) for (const k of kids) hear(k, e);
    events.length = 0;
    for (const k of kids) stepKid(k, dt);
    stepCarols();
    stepBalls(dt);
    if (T >= 300 && !outcome) outcome = 'timeout';
    if (outcome) { $('msg').textContent = (outcome === 'caught' ? W.caught(Math.floor(T)) : outcome === 'win' ? W.win : W.timeout) + (input.touch ? '' : '\n' + W.againKey); $('tAgain').classList.add('show'); }
  }
  // visuals
  for (const b of bodies) {
    b.mesh.position.set(b.x, b.y, b.z); b.mesh.rotation.y = b.yaw; b.tag.visible = dbg; b.tag.position.set(b.x, b.y + 2.5, b.z);
    const d = cam.position.distanceTo(b.mesh.position);
    if (b.real) { b.anim.setSpeed(player.ground ? Math.hypot(player.vx, player.vz) / SCALE * 0.42 : 0); b.anim.setAir(!player.ground && !player.mantle, player.vy); b.anim.setSlide(player.sliding); b.anim.setClimb(player.mantle ? Math.min(1, player.mantle.t / 0.65) : null); }
    else b.anim.setSpeed(b.speed / SCALE * 0.42);
    // fur: full on my own santa (always close to the camera), lighter on the others and off once they are far
    b.anim.update(dt); furLod(b.body, b.real ? d : Math.max(d, 4.5), !b.real || input.touch);
    if (loGeo) { const pl = plushPool[b.slot], far = d > LOD_FAR, g = far ? loGeo : pl.hiGeo; if (pl.base.geometry !== g) pl.base.geometry = g; if (far) pl.body.userData.rig.shells.visible = false; }
    if (b.hoho && !poseHoho(b.hoho, b.body, -GROUND_Y * SCALE, dt)) b.hoho = null;
  }
  notes.update(dt);
  if (meter !== treeAt) treeShow(Math.floor(meter / 20) > Math.floor(Math.max(0, treeAt) / 20));
  tree.update(dt, T, cam); for (const d of deer) stepDeer(d, dt);
  carolUi();
  for (const k of kids) {
    k.mesh.position.set(k.x, k.y, k.z); k.mesh.rotation.y = k.yaw; k.anim.update(dt, k.stun > 0 ? 0 : k.spd, k.stun > 0);
    if (k.bubble) k.bubble.position.set(k.x, k.y + 1.8, k.z);
    const t = k.target >= 0 ? bodies[k.target] : null; k.ring.visible = dbg && !!t; if (t) k.ring.position.set(t.x, t.y + 0.05 + k.i * 0.02, t.z);
  }
  const spot = act?.s; $('bar').style.display = act || starT > 0 ? 'block' : 'none';
  ($('bar').firstElementChild as HTMLElement).style.width = (act ? act.t / MIS[act.s.kind].sec : starT / 5) * 100 + '%';
  const near = spots.find((s) => s.cool <= 0 && Math.hypot(s.x - me.x, s.z - me.z) < 1.8 && Math.abs(s.y - me.y) < 1.5);
  for (const s of spots) s.mark.visible = s.cool <= 0 && (s.kind !== 'tree' || meter >= 100);
  const left = Math.max(0, 300 - T);
  $('hud').textContent = W.hud(Math.floor(left / 60), String(Math.floor(left % 60)).padStart(2, '0'), meter);
  coach(dt, spot, near);
  $('dbg').textContent = dbg ? `${fps.toFixed(0)} fps   나 = #${realSlot}   의심 문턱 ${TH.toFixed(1)}\n[G] 디버그 끄기   [ ] 의심 문턱   [R] 다시\n` + kids.map((k) => {
    const top = [...k.susp].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([s, v]) => `#${s}${s === realSlot ? '★' : ''} ${v.toFixed(1)}`).join('  ');
    return `꼬마${k.i + 1} ${k.stun > 0 ? '(멍)' : k.target >= 0 ? '(추적)' : k.clue ? '(소리 확인)' : '(순찰)'}: ${top}`;
  }).join('\n') : '';
  // camera
  const fx = Math.sin(input.yaw), fz = Math.cos(input.yaw);
  camPos.set(me.x - fx * 6 * Math.cos(input.pitch), me.y + 2.2 - Math.sin(input.pitch) * 6, me.z - fz * 6 * Math.cos(input.pitch));
  cam.position.lerp(camPos, 1 - Math.exp(-dt * 12)); cam.rotation.set(input.pitch, input.yaw + Math.PI, 0);
  if (ac) { const l = ac.listener; l.positionX.value = cam.position.x; l.positionY.value = cam.position.y; l.positionZ.value = cam.position.z; l.forwardX.value = fx; l.forwardY.value = 0; l.forwardZ.value = fz; }
  sky.update(T, cam); view.update(T, cam);
  renderer.render(scene, cam);
}
requestAnimationFrame(frame);
