// Rooftop Santa: one night over a snowed-in village. Wish stars light up over chimneys; run the roofs or take the
// sleigh and get a present down each one before dawn. Hand it in at the chimney, lob it in from a roof, or drop it
// from the sleigh: the harder the shot, the more it is worth, and quick deliveries chain into a combo.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { makeTown, floorAt, filled, rng } from './world.ts';
import type { House } from './world.ts';
import { buildTown } from './build.ts';
import { Player, P } from './player.ts';
import { Sleigh } from './sleigh.ts';
import { Input } from './input.ts';
import { buildSky } from '../render/sky.ts';
import { loadSantaData } from '../game/actors.ts';
import { buildPlushSanta } from '../santa/santa2.ts';
import { createAnimator, GROUND_Y } from '../santa/anim.ts';
import type { Animator } from '../santa/anim.ts';
import { optimizeSanta, furLod, attachCosmetics, COSMETICS } from '../render/characters.ts';
import { Intro } from './intro.ts';
import { Sound } from './sound.ts';
import { Tutor } from './tutor.ts';
import { Kids } from './kids.ts';
import { Net, cleanName } from './net.ts';
import type { Other } from './net.ts';
import { Crowd, SUITS, EMOTES, EMOTE_TXT } from './others.ts';
import type { EmoteK } from './others.ts';
import { Board } from './board.ts';
import type { Ledger } from './board.ts';
import { TownTree } from './tree.ts';
import type { Tree } from './net.ts';
import { Bots } from './bots.ts';

declare global { interface Window { __t: any } }
const CAP = new URLSearchParams(location.search).has('cap');
const MOBILE = new URLSearchParams(location.search).has('mobile') || matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad/i.test(navigator.userAgent);
const $ = (id: string) => document.getElementById(id)!;

// ------------------------------------------------------------------------------------------------ renderer
const canvas = $('c') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !MOBILE, powerPreference: 'high-performance', preserveDrawingBuffer: CAP });
renderer.setPixelRatio(Math.min(devicePixelRatio, MOBILE ? 1.5 : 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = MOBILE ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x1a2748, 0.0105);
const cam = new THREE.PerspectiveCamera(62, 1, 0.1, 900);
cam.rotation.order = 'YXZ';
const env = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const composer = MOBILE ? null : new EffectComposer(renderer);
let bloom: UnrealBloomPass | null = null;
if (composer) { composer.addPass(new RenderPass(scene, cam)); bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.5, 0.92); composer.addPass(bloom); composer.addPass(new OutputPass()); }
function resize() {
  renderer.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix();
  composer?.setSize(innerWidth, innerHeight);
}
addEventListener('resize', resize); resize();

// moonlight (the one shadowing light, following the player) and a cold sky fill
const hemi = new THREE.HemisphereLight(0x7f95cc, 0x2a2a3a, 1.35); scene.add(hemi);
const moon = new THREE.DirectionalLight(0xbcd0ff, 1.6);
moon.castShadow = true; moon.shadow.mapSize.set(MOBILE ? 1024 : 2048, MOBILE ? 1024 : 2048);
const sc = moon.shadow.camera; sc.left = -34; sc.right = 34; sc.top = 34; sc.bottom = -34; sc.near = 1; sc.far = 140; moon.shadow.bias = -0.0008; moon.shadow.normalBias = 0.04;
scene.add(moon, moon.target);
const MOON_DIR = new THREE.Vector3(-0.45, 0.75, 0.48).normalize();
// a warm fill that follows Santa so he reads against the blue snow
const warm = new THREE.PointLight(0xffb070, 6, 9, 1.6); scene.add(warm);

const sky = buildSky(scene, { snow: MOBILE ? 2500 : 6000 });
sky.setPixelRatio(renderer.getPixelRatio());

// ------------------------------------------------------------------------------------------------ world
const town = makeTown();
const view = buildTown(town, { mobile: MOBILE });
const kids = new Kids(scene, view.windows);
scene.add(view.root);
const input = new Input(canvas);
input.stickEl = $('stick'); input.knobEl = $('stick').firstElementChild as HTMLElement;
document.body.classList.toggle('touch', input.touch);
input.button($('tJump'), 'jump', 'jumpHeld'); input.button($('tGift'), 'drop', 'fire'); input.button($('tSleigh'), 'sleigh'); input.button($('tUse'), 'use');
input.button($('eWave'), 'e1'); input.button($('eHo'), 'e2'); input.button($('eDance'), 'e3');
const player = new Player(town);
const sleigh = new Sleigh(scene, town);
const sound = new Sound();

// ------------------------------------------------------------------------------------------------ Santa
const STEP = MOBILE ? 0.026 : 0.02;
let SCALE = 0.55;
let santa: { root: THREE.Group; body: THREE.Group; anim: Animator } | null = null;
const santaReady = loadSantaData(STEP).then((data) => {
  const body = buildPlushSanta(STEP, env, 'rest', data);
  optimizeSanta(body);
  const bb = new THREE.Box3().setFromObject(body); const h = bb.max.y - bb.min.y;
  SCALE = 1.5 / Math.max(0.5, h);
  body.scale.setScalar(SCALE); body.position.y = -GROUND_Y * SCALE;
  body.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; } });
  const root = new THREE.Group(); root.add(body); scene.add(root);
  santa = { root, body, anim: createAnimator(body) };
  setSuit(suit); wear();
  crowd = new Crowd({ scene, town, net, env, step: STEP, data, scale: SCALE, mobile: MOBILE, layer: $('hud'), hooks: {
    gift: (x, y, z, vx, vy, vz, by) => launchGift(x, y, z, vx, vy, vz, 'toss', true, by),
    hit: (o, by) => { if (by === net.selfId) hitLanded(o); },
    delivered: (_o, i) => { const h = town.houses[i]; if (h) puff(h.chimney.x, h.chimney.top + 0.3, h.chimney.z); },
    emote: (o, k) => heardEmote(o, k),
  } });
});

// ------------------------------------------------------------------------------------------------ other Santas
const net = new Net();
const netReady = net.start();
let crowd: Crowd | null = null;
let suit = Math.max(0, Math.min(SUITS.length - 1, Number(localStorage.getItem('town-suit')) || 0));
function setSuit(i: number) {
  suit = i; try { localStorage.setItem('town-suit', String(i)); } catch { /* private mode */ }
  (santa?.body.userData.rig as { setCloth(c: THREE.Color): void } | undefined)?.setCloth(SUITS[i].lin);
  document.querySelectorAll('#suits button').forEach((b, k) => b.classList.toggle('on', k === i));
}
{
  const row = $('suits');
  SUITS.forEach((s, i) => {
    const b = document.createElement('button'); b.style.background = s.css; b.title = s.ko; b.setAttribute('aria-label', s.ko + ' 옷');
    b.addEventListener('click', () => setSuit(i)); row.appendChild(b);
  });
  setSuit(suit);
  const nick = $('nick') as HTMLInputElement;
  nick.value = cleanName(localStorage.getItem('town-name'));
  nick.addEventListener('input', () => { try { localStorage.setItem('town-name', cleanName(nick.value)); } catch { /* private mode */ } });
  nick.addEventListener('keydown', (e) => e.stopPropagation());
}
const myName = () => cleanName(($('nick') as HTMLInputElement).value);
// hats and scarves open up with deliveries over all time (board.total: the server's count on Verse8)
export const HAT_AT = [0, 10, 30, 60, 100, 200], SCARF_AT = [0, 5, 20, 45, 150];
let looks = { hat: Number(localStorage.getItem('town-hat')) || 0, scarf: Number(localStorage.getItem('town-scarf')) || 0 };
function wear() {
  const tot = board.total;
  if (HAT_AT[looks.hat] === undefined || HAT_AT[looks.hat] > tot) looks.hat = 0;
  if (SCARF_AT[looks.scarf] === undefined || SCARF_AT[looks.scarf] > tot) looks.scarf = 0;
  if (santa) attachCosmetics(santa.body, { hat: looks.hat, scarf: looks.scarf });
  try { localStorage.setItem('town-hat', String(looks.hat)); localStorage.setItem('town-scarf', String(looks.scarf)); } catch { /* private mode */ }
  lookRows();
}
function lookRows() {
  const tot = board.total;
  for (const [id, list, at, key] of [['hats', COSMETICS.hat, HAT_AT, 'hat'], ['scarves', COSMETICS.scarf, SCARF_AT, 'scarf']] as const) {
    const row = $(id);
    if (!row.children.length) list.forEach((c, i) => {
      if (at[i] === undefined) return;
      const b = document.createElement('button'); b.type = 'button';
      b.addEventListener('click', () => { if (at[i] <= board.total) { looks[key] = i; wear(); } });
      row.appendChild(b);
    });
    [...row.children].forEach((b, i) => {
      const open = at[i] <= tot, el = b as HTMLButtonElement;
      el.textContent = open ? list[i].name : `배달 ${at[i]}`;
      el.title = open ? list[i].name : `${list[i].name}: 배달 ${at[i]}번이면 열려요`;
      el.classList.toggle('lock', !open); el.classList.toggle('on', looks[key] === i);
    });
  }
}
/** a hat or scarf just opened up */
function unlocked(before: number, now: number) {
  const names: string[] = [];
  HAT_AT.forEach((n, i) => { if (n > before && n <= now) names.push(COSMETICS.hat[i].name); });
  SCARF_AT.forEach((n, i) => { if (n > before && n <= now) names.push(COSMETICS.scarf[i].name); });
  for (const n of names) toast(`새 꾸미기: ${n}`);
  if (names.length) lookRows();
}
// moments the others should see: each goes out with a new sequence number
let emoteSeq = 0, emoteK = 0, giftSeq = 0, giftV: number[] = [], delivSeq = 0, delivI = 0;
const R2 = (v: number) => Math.round(v * 100) / 100;
function publish(force = false) {
  if (net.kind === 'off') return;
  const inTown = mode === 'play';
  const out = sleigh.state !== 'away' && inTown ? [sleigh.x, sleigh.y, sleigh.z, sleigh.yaw, sleigh.pitch, sleigh.roll, sleigh.speed].map(R2) : null;
  const rx = riding ? sleigh.x : player.x, ry = riding ? sleigh.y : player.y, rz = riding ? sleigh.z : player.z;
  net.send({
    m: !inTown ? 2 : riding ? 1 : 0,
    x: R2(rx), y: R2(ry), z: R2(rz), r: R2(riding ? sleigh.yaw : player.yaw),
    vx: R2(riding ? sleigh.vx : player.vx), vy: R2(riding ? sleigh.vy : player.vy), vz: R2(riding ? sleigh.vz : player.vz),
    f: (player.ground ? 1 : 0) | (player.sliding ? 2 : 0) | (player.mantle ? 4 : 0) | (stunT > 0 ? 8 : 0),
    k: out, e: [emoteK, emoteSeq], g: [giftSeq, ...giftV], d: [delivSeq, delivI], h: hitBy ? [hitSeq, hitBy] : undefined, c: suit, w: [looks.hat, looks.scarf], s: score, n: delivered, nm: myName() || undefined,
  }, force);
}
// greetings between Santas: wave near someone who waved at you (or wave first and have them answer) and you both
// get a bonus, once per Santa per night
const heard = new Map<string, number>(); // peer -> T of his last emote near us
const metPeers = new Set<string>();
let lastEmoteT = -99;
function heardEmote(o: Other, k: EmoteK) {
  if (mode !== 'play' || !crowd) return;
  const me = riding ? sleigh : player;
  const a = crowd.avatar(o.peer); if (!a) return;
  const d = Math.hypot(a.x - me.x, a.y - me.y, a.z - me.z);
  if (d > 20) return;
  heard.set(o.peer, T);
  if (T - lastEmoteT < 8) meet(o.peer);
  else if (!metPeers.has(o.peer)) toast(`${o.name} 님이 ${k === 'dance' ? '춤을 춰요' : '인사해요'}`);
}
function meet(peer: string) {
  if (metPeers.has(peer)) return;
  metPeers.add(peer);
  const o = net.others.get(peer);
  score += 100;
  setTimeout(() => { popup('+100', `${o?.name ?? '산타'} 님과 인사`); sound.deliver(2); hud(true); }, 400);
}
function toast(text: string) {
  const el = document.createElement('div'); el.className = 'toast'; el.textContent = text;
  $('toasts').appendChild(el); setTimeout(() => el.remove(), 3200);
  while ($('toasts').children.length > 3) $('toasts').firstElementChild!.remove();
}
// who else is in town, best first
let crewT = 0;
function crew(dt: number) {
  crewT -= dt; if (crewT > 0) return; crewT = 0.5;
  const el = $('crew');
  const list = [...net.others.values()].map((o) => ({ name: o.name, s: o.snaps.at(-1)?.p.s ?? 0, c: o.snaps.at(-1)?.p.c ?? 0, me: false, out: o.snaps.at(-1)?.p.m === 2 }));
  if (!list.length || mode !== 'play') { el.classList.add('hide'); return; }
  list.push({ name: '나', s: score, c: suit, me: true, out: false });
  list.sort((a, b) => b.s - a.s);
  el.classList.remove('hide');
  el.innerHTML = '';
  const h = document.createElement('h3'); h.textContent = `마을의 산타 ${list.length}명`; el.appendChild(h);
  const top = list.slice(0, 5); if (!top.some((it) => it.me)) top[4] = list.find((it) => it.me)!;
  for (const it of top) {
    const row = document.createElement('div'); if (it.me) row.className = 'me'; if (it.out) row.classList.add('out');
    const dot = document.createElement('i'); dot.style.background = SUITS[(it.c | 0) % SUITS.length].css;
    const nm = document.createElement('span'); nm.textContent = it.name;
    const sc = document.createElement('b'); sc.textContent = it.s.toLocaleString();
    row.append(dot, nm, sc); el.appendChild(row);
  }
}

// ------------------------------------------------------------------------------------------------ gifts
const GIFT_COLS = [[0xc8312b, 0xf2d06b], [0x2a5aa8, 0xf4f1ea], [0x2f7d3a, 0xd94a3a], [0xd9a43a, 0x8a2a8a], [0xf4f1ea, 0xc8312b]];
function giftMesh(k: number) {
  const g = new THREE.Group();
  const [a, b] = GIFT_COLS[k % GIFT_COLS.length];
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.36, 0.42), new THREE.MeshStandardMaterial({ color: a, roughness: 0.6 })); g.add(box);
  const rm = new THREE.MeshStandardMaterial({ color: b, roughness: 0.4, metalness: 0.2 });
  g.add(new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.38, 0.08), rm), new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.38, 0.44), rm));
  for (const s of [-1, 1]) { const bow = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.03, 6, 12), rm); bow.position.set(s * 0.07, 0.22, 0); bow.rotation.y = Math.PI / 2; bow.rotation.z = s * 0.5; g.add(bow); }
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  return g;
}
interface Gift { m: THREE.Group; x: number; y: number; z: number; vx: number; vy: number; vz: number; how: 'toss' | 'air'; dead: number; spin: THREE.Vector3; ghost: boolean; by?: string }
const gifts: Gift[] = [];
let giftN = 0;
function launchGift(x: number, y: number, z: number, vx: number, vy: number, vz: number, how: Gift['how'], ghost = false, by?: string) {
  if (ghost && gifts.length > 40) return;
  const m = giftMesh(giftN++); m.position.set(x, y, z); scene.add(m);
  gifts.push({ m, x, y, z, vx, vy, vz, how, dead: -1, spin: new THREE.Vector3(Math.random() * 6 - 3, Math.random() * 6 - 3, Math.random() * 6 - 3), ghost, by });
  if (!ghost) { sound.whoosh(); giftSeq++; giftV = [x, y, z, vx, vy, vz].map(R2); publish(true); }
  else if (Math.hypot(x - cam.position.x, z - cam.position.z) < 25) sound.whoosh();
}
function updateGifts(dt: number) {
  for (let i = gifts.length - 1; i >= 0; i--) {
    const g = gifts[i];
    if (g.dead >= 0) { g.dead += dt; g.m.scale.setScalar(Math.max(0.01, 1 - Math.max(0, g.dead - 1.2) * 2)); if (g.dead > 1.7) { scene.remove(g.m); gifts.splice(i, 1); } continue; }
    const py = g.y;
    g.vy -= 18 * dt; g.x += g.vx * dt; g.y += g.vy * dt; g.z += g.vz * dt;
    g.m.position.set(g.x, g.y, g.z); g.m.rotation.x += g.spin.x * dt; g.m.rotation.y += g.spin.y * dt; g.m.rotation.z += g.spin.z * dt;
    // down a chimney?
    let done = false;
    if (!g.ghost) for (const h of wishes) {
      const c = h.chimney, top = c.top + 0.25;
      if (py >= top && g.y < top && Math.hypot(g.x - c.x, g.z - c.z) < c.r + 0.32) { deliver(h, g.how); scene.remove(g.m); gifts.splice(i, 1); done = true; break; }
    }
    if (!g.ghost && !tutor.active) for (const [hi, at] of takenAt) {
      if (T - at > 3) { takenAt.delete(hi); continue; }
      const h = town.houses[hi], c = h.chimney, top = c.top + 0.25;
      if (!wishes.includes(h) && py >= top && g.y < top && Math.hypot(g.x - c.x, g.z - c.z) < c.r + 0.32) { takenAt.delete(hi); late(h, true); scene.remove(g.m); gifts.splice(i, 1); done = true; break; }
    }
    if (done) continue;
    // someone else's present hits us
    if (g.ghost && g.by && hitsMe(g)) { gotHit(g); g.dead = 0; g.vx *= -0.2; g.vz *= -0.2; continue; }
    const fl = floorAt(town, g.x, g.z, g.y + 0.3);
    if (g.y - 0.18 <= fl || filled(town, g.x, g.z, g.y - 0.15, g.y + 0.15)) {
      g.y = Math.max(fl + 0.18, g.y); g.m.position.y = g.y; g.dead = 0; g.m.rotation.set(0, g.m.rotation.y, 0);
      if (!g.ghost) { sound.thud(); popup('빗나감', '', true); tutor.on('miss'); }
    }
  }
}

// ------------------------------------------------------------------------------------------------ bumps
// Someone else's present that hits us knocks us off balance for a second (no points lost); in the sleigh it rocks the
// sleigh instead. The one who was hit decides, so nobody has to trust anyone's aim. The same Santa cannot knock us
// again for a few seconds, and a Santa who is waving or dancing cannot be hit. Sleighs that meet bounce apart.
const STUN = 1.0, IMMUNE = 5;
let stunT = 0, hitSeq = 0, hitBy = '', bumpT = 0;
const immuneUntil = new Map<string, number>();
function hitsMe(g: Gift) {
  if (mode !== 'play' || tutor.active || emote || (immuneUntil.get(g.by!) ?? -1) > T) return false;
  if (riding) return Math.hypot(g.x - sleigh.x, g.z - sleigh.z) < 1.5 && g.y > sleigh.y - 0.3 && g.y < sleigh.y + 1.8;
  return Math.hypot(g.x - player.x, g.z - player.z) < 0.6 && g.y > player.y + 0.1 && g.y < player.y + 1.7;
}
function gotHit(g: Gift) {
  immuneUntil.set(g.by!, T + IMMUNE);
  const name = net.others.get(g.by!)?.name ?? '산타';
  const hv = Math.hypot(g.vx, g.vz) || 1;
  if (riding) {
    sleigh.roll += (Math.random() < 0.5 ? -1 : 1) * 0.7; sleigh.speed *= 0.75;
  } else {
    stunT = STUN;
    player.vx += (g.vx / hv) * 3.2; player.vz += (g.vz / hv) * 3.2;
    if (player.ground) { player.vy = Math.max(player.vy, 3.5); player.ground = false; }
    santa?.anim.land(1.2);
  }
  sound.thud(); popup('앗!', `${name} 님 선물에 맞았어요`, true);
  hitSeq++; hitBy = g.by!; publish(true);
}
/** our present knocked someone over */
function hitLanded(o: Other) { popup('명중!', `${o.name} 님이 휘청`); sound.deliver(1); }
/** two sleighs too close: push ours away (the other side does the same) */
function sleighBumps(dt: number) {
  bumpT = Math.max(0, bumpT - dt);
  if (!riding || !crowd || bumpT > 0) return;
  for (const n of crowd.near(sleigh.x, sleigh.y, sleigh.z, 2.8)) {
    const a = crowd.avatar(n.peer);
    if (!a || !a.riding) continue;
    let dx = sleigh.x - a.x, dz = sleigh.z - a.z; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
    sleigh.x += dx * 1.6; sleigh.z += dz * 1.6; sleigh.y += (sleigh.y >= a.y ? 0.6 : -0.6);
    const side = Math.sign(dx * Math.cos(sleigh.yaw) - dz * Math.sin(sleigh.yaw)) || 1;
    sleigh.roll += side * 0.6; sleigh.speed *= 0.8;
    sound.thud(); bumpT = 0.8; publish(true);
    break;
  }
}

// aim assist: a present thrown roughly at a star curves in; one dropped from the sleigh near enough is nudged onto it
function assistToss(x: number, y: number, z: number, fx: number, fz: number): [number, number, number] | null {
  const fl = Math.hypot(fx, fz) || 1;
  let best: [number, number, number] | null = null, bestA = 0.38;
  for (const h of wishes) {
    const c = h.chimney, dx = c.x - x, dz = c.z - z, d = Math.hypot(dx, dz);
    if (d < 2.5 || d > 24) continue;
    const a = Math.acos(Math.max(-1, Math.min(1, (dx * fx + dz * fz) / (d * fl))));
    if (a > bestA) continue;
    bestA = a;
    const tt = 0.45 + d * 0.055, dy = c.top + 0.05 - y;
    best = [dx / tt, (dy + 9 * tt * tt) / tt, dz / tt];
  }
  return best;
}
function assistDrop(x: number, y: number, z: number, vx: number, vy: number, vz: number): [number, number] | null {
  const R = tutor.active ? 9 : 6;
  let best: [number, number] | null = null, bestE = R;
  for (const h of wishes) {
    const c = h.chimney, dy = c.top + 0.05 - y;
    if (dy > -0.5) continue;
    const t = (vy + Math.sqrt(vy * vy - 36 * dy)) / 18; // 18 m/s² on presents
    const ex = c.x - (x + vx * t), ez = c.z - (z + vz * t), e = Math.hypot(ex, ez);
    if (e < bestE) { bestE = e; best = [vx + ex / t, vz + ez / t]; }
  }
  return best;
}

// where a present dropped now would land: a ring on the snow, gold and snug on the chimney when it would go in
const mark = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.75, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false, toneMapped: false, fog: false }));
mark.renderOrder = 3; mark.visible = false; scene.add(mark);
function aimMark() {
  mark.visible = riding;
  if (!riding) return;
  const gx = sleigh.x, gy = sleigh.y - 0.2, gz = sleigh.z, vy = sleigh.vy * 0.5 - 1;
  const vx = sleigh.vx * 0.92, vz = sleigh.vz * 0.92;
  const as = assistDrop(gx, gy, gz, vx, vy, vz);
  const mm = mark.material as THREE.MeshBasicMaterial;
  if (as) {
    // the chimney the assisted present is headed for: sit the ring on its top
    let best = wishes[0], bd = 1e9;
    for (const w of wishes) { const dy = w.chimney.top + 0.05 - gy; if (dy > -0.5) continue; const t = (vy + Math.sqrt(vy * vy - 36 * dy)) / 18; const d = Math.hypot(gx + as[0] * t - w.chimney.x, gz + as[1] * t - w.chimney.z); if (d < bd) { bd = d; best = w; } }
    mark.position.set(best.chimney.x, best.chimney.top + 0.3, best.chimney.z);
    mm.color.setRGB(2.0, 1.5, 0.4); mm.opacity = 0.95; mark.scale.setScalar(1 + Math.sin(T * 10) * 0.08);
    return;
  }
  let x = gx, y = gy, z = gz, v = vy;
  for (let i = 0; i < 90; i++) {
    const st = 0.05; v -= 18 * st; x += vx * st; y += v * st; z += vz * st;
    const fl = floorAt(town, x, z, y + 0.5);
    if (y <= fl) { y = fl; break; }
  }
  mark.position.set(x, y + 0.08, z); mm.color.setRGB(1, 1, 1); mm.opacity = 0.5; mark.scale.setScalar(1.4);
}

// ------------------------------------------------------------------------------------------------ wishes, score
let wishes: House[] = [];
let score = 0, delivered = 0, combo = 0, comboT = 0, best = { air: 0, toss: 0, hand: 0 };
const Rw = rng(Date.now() & 0xffff);
/** a house for a new star when this client keeps the list: away from Santa, not already lit */
function pickHouse(taken: number[], avoid: number): number | null {
  const free = town.houses.filter((h) => !taken.includes(h.i) && h.i !== avoid);
  const far = free.filter((h) => Math.hypot(h.cx - player.x, h.cz - player.z) > 22);
  const pool = far.length ? far : free;
  return pool.length ? pool[Math.floor(Rw() * pool.length)].i : null;
}
// the stars are shared by the whole town (board.ts) and raced for by bots (bots.ts) when there are few people
const board = new Board(net, town.houses.length, pickHouse);
const bots = new Bots(net, board, town);
/** houses someone else just took, for "too late" on a present already in the air */
const takenAt = new Map<number, number>();
function showBoard() {
  if (tutor.active) return;
  const next = board.list.map((i) => town.houses[i]).filter(Boolean);
  for (const w of wishes) if (!next.includes(w)) view.setWish(w.i, false);
  for (const w of next) if (!wishes.includes(w)) view.setWish(w.i, true);
  wishes = next; hud();
}
// the town tree: every delivery here counts toward the town's goal; reaching it puts the tree up a level
const tree = new TownTree(scene, town.plaza.x, town.plaza.z);
board.onTree = (t, up) => {
  tree.set(t, up);
  goalHud(t); lookRows();
  if (up) celebrate(t);
};
tree.set(board.tree); goalHud(board.tree); lookRows();
function celebrate(t: Tree) {
  for (let k = 0; k < 7; k++) setTimeout(() => firework(town.plaza.x + (Math.random() - 0.5) * 10, tree.top + 4 + Math.random() * 7, town.plaza.z + (Math.random() - 0.5) * 10), k * 380);
  sound.jingle(1); setTimeout(() => sound.deliver(4), 300);
  if (mode === 'play' && !tutor.active) { say('틴슬', `마을 트리가 ${t.lv}단이 됐어요!`, 3.5); popup(`트리 ${t.lv}단`, '마을 소원 달성', false, true); }
}
board.onChange = (i, by, nm) => {
  showBoard();
  if (i === null || by === board.me) return;
  takenAt.set(i, T);
  const h = town.houses[i], me = riding ? sleigh : player;
  if (mode === 'play' && !tutor.active && h && Math.hypot(h.cx - me.x, h.cz - me.z) < 30) toast(`${nm || net.others.get(by)?.name || '산타'} 님이 먼저 넣었어요`);
};
void netReady.then(() => board.sync());
function deliver(h: House, how: 'hand' | 'toss' | 'air') {
  if (!wishes.includes(h)) return;
  wishes = wishes.filter((w) => w !== h); view.setWish(h.i, false);
  puff(h.chimney.x, h.chimney.top + 0.3, h.chimney.z);
  if (tutor.active) { award(h, how); return; }
  const before = board.total;
  void board.claim(h.i, undefined, myName()).then((ok) => { if (ok) { award(h, how); unlocked(before, board.total); } else late(h); });
}
/** a present that went in, but someone else got that star first */
function late(h: House, sparkle = false) {
  showBoard();
  score += 20; popup('+20', '한발 늦었어요', true); sound.thud(); hud();
  if (sparkle) puff(h.chimney.x, h.chimney.top + 0.3, h.chimney.z);
}
function award(h: House, how: 'hand' | 'toss' | 'air') {
  combo = comboT > 0 ? combo + 1 : 1; comboT = 14;
  const mult = Math.min(4, 1 + (combo - 1) * 0.5), base = how === 'air' ? 200 : how === 'toss' ? 150 : 100;
  const pts = Math.round(base * mult);
  score += pts; delivered++; best[how]++;
  popup(`+${pts}`, how === 'air' ? '썰매에서 명중' : how === 'toss' ? '지붕에서 골인' : '굴뚝 배달', false, true);
  sound.deliver(combo);
  delivSeq++; delivI = h.i; publish(true);
  if (tutor.active) tutor.on(how, h);
  hud(true);
}
function popup(big: string, small: string, miss = false, stamp = false) {
  const el = document.createElement('div'); el.className = 'pp' + (miss ? ' miss' : '') + (stamp ? ' stamp' : '');
  el.textContent = big; if (small) { const s = document.createElement('small'); s.textContent = small; el.appendChild(s); }
  $('pops').appendChild(el); setTimeout(() => el.remove(), 1500);
}
// a burst of gold sparkles where a present went down
const puffs: { p: THREE.Points; t: number; v: Float32Array; life?: number; drag?: number }[] = [];
function puff(x: number, y: number, z: number) {
  const n = 60, pos = new Float32Array(n * 3), v = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z; const a = Math.random() * 6.28, u = Math.random() * 2 - 1, s = 2 + Math.random() * 3; v[i * 3] = Math.cos(a) * Math.sqrt(1 - u * u) * s; v[i * 3 + 1] = Math.abs(u) * s + 2; v[i * 3 + 2] = Math.sin(a) * Math.sqrt(1 - u * u) * s; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const p = new THREE.Points(g, new THREE.PointsMaterial({ color: new THREE.Color(2.2, 1.6, 0.6), size: 0.22, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  scene.add(p); puffs.push({ p, t: 0, v });
}
const FIRE_COLS = [[2.4, 0.6, 0.5], [0.6, 1.6, 2.6], [2.4, 2.0, 0.6], [0.8, 2.4, 1.0], [2.2, 1.0, 2.2]];
/** a firework over the town tree: a ball of coloured sparks that falls and fades */
function firework(x: number, y: number, z: number) {
  const n = 110, pos = new Float32Array(n * 3), v = new Float32Array(n * 3), col = FIRE_COLS[Math.floor(Math.random() * FIRE_COLS.length)];
  for (let i = 0; i < n; i++) { pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z; const a = Math.random() * 6.28, u = Math.random() * 2 - 1, s = 7 + Math.random() * 2; v[i * 3] = Math.cos(a) * Math.sqrt(1 - u * u) * s; v[i * 3 + 1] = u * s + 2; v[i * 3 + 2] = Math.sin(a) * Math.sqrt(1 - u * u) * s; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const p = new THREE.Points(g, new THREE.PointsMaterial({ color: new THREE.Color(col[0], col[1], col[2]), size: 0.45, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  scene.add(p); puffs.push({ p, t: 0, v, life: 1.8, drag: 1.6 });
}
function updatePuffs(dt: number) {
  for (let i = puffs.length - 1; i >= 0; i--) {
    const f = puffs[i]; f.t += dt;
    const a = f.p.geometry.attributes.position as THREE.BufferAttribute;
    const life = f.life ?? 1.2, dr = Math.exp(-(f.drag ?? 0) * dt);
    for (let k = 0; k < a.count; k++) { f.v[k * 3] *= dr; f.v[k * 3 + 1] = f.v[k * 3 + 1] * dr - 6 * dt; f.v[k * 3 + 2] *= dr; a.setXYZ(k, a.getX(k) + f.v[k * 3] * dt, a.getY(k) + f.v[k * 3 + 1] * dt, a.getZ(k) + f.v[k * 3 + 2] * dt); }
    a.needsUpdate = true; (f.p.material as THREE.PointsMaterial).opacity = Math.max(0, 1 - f.t / life);
    if (f.t > life) { scene.remove(f.p); f.p.geometry.dispose(); (f.p.material as THREE.Material).dispose(); puffs.splice(i, 1); }
  }
}

// ------------------------------------------------------------------------------------------------ HUD
const marks = $('marks');
const STAR = '<svg viewBox="0 0 24 24"><path d="M12 1.5l3.1 6.6 7.2.9-5.3 5 1.4 7.1L12 17.6l-6.4 3.5 1.4-7.1-5.3-5 7.2-.9z"/></svg>';
const markEls: HTMLElement[] = [];
const _v = new THREE.Vector3();
function hud(bump = false) {
  $('scoreN').textContent = score.toLocaleString();
  $('delivN').textContent = `배달 ${delivered}`;
  const cb = $('combo'); const mult = Math.min(4, 1 + (combo - 1) * 0.5);
  cb.classList.toggle('hide', combo < 2 || comboT <= 0); cb.textContent = `콤보 x${mult % 1 ? mult.toFixed(1) : mult}`;
  if (bump) { cb.classList.remove('pop'); void cb.offsetWidth; cb.classList.add('pop'); }
  $('wishN').textContent = String(wishes.length);
  show('clock', !tutor.active); show('gifts', !tutor.active);
}
function goalHud(t: Tree) {
  $('clockT').textContent = `트리 ${t.lv}단`;
  ($('clockB') as HTMLElement).style.width = (Math.min(1, t.n / Math.max(1, t.goal)) * 100).toFixed(1) + '%';
  $('clockN').textContent = `${t.n} / ${t.goal}`;
}
function wishMarks() {
  // the three nearest wishes get a star on screen (or at the edge, pointing the way)
  const px = mode === 'play' && player ? (riding ? sleigh.x : player.x) : cam.position.x, pz = riding ? sleigh.z : player.z;
  const list = wishes.map((h) => ({ h, d: Math.hypot(h.chimney.x - px, h.chimney.z - pz) })).sort((a, b) => a.d - b.d).slice(0, 3);
  while (markEls.length < 3) { const e = document.createElement('div'); e.className = 'wish'; e.innerHTML = '<i></i>' + STAR + '<span></span>'; marks.appendChild(e); markEls.push(e); }
  markEls.forEach((el, i) => {
    const it = list[i]; if (!it) { el.style.display = 'none'; return; }
    el.style.display = 'block';
    _v.set(it.h.chimney.x, it.h.chimney.top + 2.2, it.h.chimney.z).applyMatrix4(cam.matrixWorldInverse);
    const behind = _v.z > 0; _v.applyMatrix4(cam.projectionMatrix);
    let x = (_v.x * 0.5 + 0.5) * innerWidth, y = (-_v.y * 0.5 + 0.5) * innerHeight;
    const M = 40, onScreen = !behind && x > M && x < innerWidth - M && y > M && y < innerHeight - M;
    if (!onScreen) {
      let dx = x - innerWidth / 2, dy = y - innerHeight / 2; if (behind) { dx = -dx; dy = -dy; }
      const a = Math.atan2(dy, dx), R = Math.min(innerWidth, innerHeight) * 0.42;
      x = innerWidth / 2 + Math.cos(a) * R * (innerWidth / Math.min(innerWidth, innerHeight)) * 0.9; y = innerHeight / 2 + Math.sin(a) * R;
      x = Math.max(M, Math.min(innerWidth - M, x)); y = Math.max(M, Math.min(innerHeight - M, y));
    }
    el.classList.toggle('edge', !onScreen);
    el.style.left = x + 'px'; el.style.top = y + 'px';
    (el.lastElementChild as HTMLElement).textContent = `${Math.round(it.d)}m`;
  });
}

// ------------------------------------------------------------------------------------------------ camera
let camDist = 4.6;
const tgt = new THREE.Vector3(), camSm = new THREE.Vector3();
function placeCamera(dt: number, x: number, y: number, z: number, want: number, lift: number) {
  tgt.set(x, y + lift, z);
  const cp = Math.cos(input.pitch), fx = Math.sin(input.yaw) * cp, fy = Math.sin(input.pitch), fz = Math.cos(input.yaw) * cp;
  // pull in where a roof or a wall is in the way
  let d = want;
  for (let i = 1; i <= 24; i++) {
    const s = (want * i) / 24, px = tgt.x - fx * s, py = tgt.y - fy * s, pz = tgt.z - fz * s;
    if (py < floorAt(town, px, pz, py + 0.3) + 0.25 || filled(town, px, pz, py - 0.25, py + 0.25)) { d = Math.max(0.6, (want * (i - 1)) / 24); break; }
  }
  camDist = d < camDist ? d : camDist + (d - camDist) * Math.min(1, dt * 2.5);
  camSm.set(tgt.x - fx * camDist, tgt.y - fy * camDist, tgt.z - fz * camDist);
  cam.position.copy(camSm);
  cam.rotation.set(input.pitch, input.yaw + Math.PI, 0);
}

// ------------------------------------------------------------------------------------------------ modes
type Mode = 'load' | 'title' | 'intro' | 'play';
let mode: Mode = 'load';
let riding = false;
const show = (id: string, on: boolean) => $(id).classList.toggle('hide', !on);
const intro = new Intro({ scene, cam, town, sleigh, sound, getSanta: () => santa, caption: (a, b) => caption(a, b), sub: (w, s) => subtitle(w, s) });
function caption(small: string | null, big = '') { const c = $('caption'); if (!small) { c.classList.add('hide'); return; } c.innerHTML = `<small></small><b></b>`; (c.firstChild as HTMLElement).textContent = small; (c.lastChild as HTMLElement).textContent = big; c.classList.remove('hide'); }
function subtitle(who: string | null, text = '') { const c = $('sub'); if (!who) { c.classList.add('hide'); return; } c.innerHTML = '<em></em><span></span>'; (c.firstChild as HTMLElement).textContent = who; (c.lastChild as HTMLElement).textContent = text; c.classList.remove('hide'); }

// radio lines during play fade on their own
let subT = 0;
function say(who: string | null, text = '', dur = 4) { subtitle(who, text); subT = who ? dur : 0; }
function card(keys: { k: string; t: string; tk?: string; btn?: string }[] | null) {
  const el = $('card');
  document.querySelectorAll('.tbtn.teach').forEach((b) => b.classList.remove('teach'));
  if (!keys) { el.classList.add('hide'); return; }
  el.innerHTML = '';
  for (const k of keys) {
    if (input.touch && k.tk === '') continue; // a keyboard-only control
    const row = document.createElement('div');
    const kb = document.createElement('kbd'); kb.textContent = input.touch ? (k.tk ?? k.k) : k.k;
    const tx = document.createElement('span'); tx.textContent = k.t;
    row.append(kb, tx); el.appendChild(row);
    if (input.touch && k.btn) $(k.btn).classList.add('teach');
  }
  el.classList.remove('hide'); el.classList.remove('in'); void el.offsetWidth; el.classList.add('in');
}
const tutor = new Tutor({
  say: (w, t, d) => say(w, t, d), card,
  light: (h) => { for (const w of wishes) view.setWish(w.i, false); wishes = h ? [h] : []; if (h) view.setWish(h.i, true); },
  finish: () => { for (const w of wishes) view.setWish(w.i, false); wishes = []; showBoard(); hud(true); goalHud(board.tree); },
});

function setMode(m: Mode) {
  mode = m;
  show('hud', m === 'play'); show('title', m === 'title'); if (m !== 'play') ledger(false); show('tb', m === 'play' && input.touch); show('stick', m === 'play' && input.touch); show('emo', m === 'play' && input.touch);
  show('skip', m === 'intro');
  document.body.classList.toggle('cine', m === 'intro');
  input.lookWanted = m === 'play';
  if (m !== 'play') input.unlock();
  if (m !== 'intro') { caption(null); subtitle(null); }
  if (m !== 'play') card(null);
}
$('go').addEventListener('click', () => { sound.start(); startIntro(); });
canvas.addEventListener('click', () => { if (mode === 'intro') intro.skip(); });
addEventListener('keydown', (e) => { if (mode === 'intro' && (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape')) intro.skip(); });

function startIntro() {
  const f = $('fade'); f.style.opacity = '1';
  setTimeout(() => { setMode('intro'); intro.start(); f.style.opacity = '0'; }, 500);
}
function startPlay(from?: { x: number; z: number; y?: number; yaw: number }, teach = false) {
  const s = from ?? { x: town.spawn.x, z: town.spawn.z, yaw: town.spawn.yaw };
  player.place(s.x, s.z, s.yaw); if (from?.y !== undefined) player.y = from.y;
  input.yaw = s.yaw; input.pitch = -0.28;
  for (const h of wishes) view.setWish(h.i, false);
  wishes = []; score = 0; delivered = 0; combo = 0; comboT = 0; best = { air: 0, toss: 0, hand: 0 };
  stunT = 0; bumpT = 0; immuneUntil.clear();
  kids.reset(); greetedAny = false; emote = null; bubble(null); metPeers.clear(); heard.clear();
  if (teach) tutor.begin(town, player.x, player.z);
  else { tutor.active = false; showBoard(); }
  lastP.x = player.x; lastP.z = player.z; lastP.yaw = input.yaw; lastP.pitch = input.pitch;
  riding = false; sleigh.state = 'away'; sleigh.root.visible = false;
  if (santa) { santa.anim.reset(); santa.root.visible = true; }
  setMode('play'); hud(); input.lock();
}
// ------------------------------------------------------------------------------------------------ ledger
// Tab (or the ledger button) opens Santa's delivery ledger over the game, which keeps going underneath: this visit,
// all-time deliveries and the next hat or scarf, the town tree, the town's last ten minutes and this week's board.
let ledgerOn = false, ledgerAsk = 0;
function ledger(on = !ledgerOn) {
  ledgerOn = on; show('end', on);
  if (!on) return;
  const ask = ++ledgerAsk;
  fillLedger(null);
  void board.ledger((by, nm) => by === board.me ? '나' : nm || net.others.get(by)?.name || '산타').then((l) => { if (ask === ledgerAsk && ledgerOn) fillLedger(l); });
}
function fillLedger(l: Ledger | null) {
  $('endScore').textContent = score.toLocaleString();
  const tot = l?.total ?? board.total, t = l?.tree ?? board.tree;
  const next = [...HAT_AT.map((n, i) => [n, COSMETICS.hat[i].name] as const), ...SCARF_AT.map((n, i) => [n, COSMETICS.scarf[i].name] as const)].filter(([n]) => n > tot).sort((a, b) => a[0] - b[0])[0];
  const sec = (title: string, rows: [string, string, boolean?][], empty = '') => {
    const h = document.createElement('h3'); h.textContent = title;
    const ul = document.createElement('ul');
    if (!rows.length && empty) { const li = document.createElement('li'); li.className = 'dim'; li.textContent = empty; ul.appendChild(li); }
    for (const [a, b, me] of rows) {
      const li = document.createElement('li'); if (me) li.className = 'me';
      // the top three of a board wear a rosette in place of their number
      const m = /^([123])\. (.*)$/.exec(a);
      const sp = document.createElement('span'); sp.textContent = m ? m[2] : a;
      if (m) li.classList.add(`m${m[1]}`);
      const bb = document.createElement('b'); bb.textContent = b; li.append(sp, bb); ul.appendChild(li);
    }
    return [h, ul];
  };
  const box = $('endList'); box.innerHTML = '';
  box.append(...sec('이번 배달', [['배달', String(delivered)], ['썰매에서 명중', String(best.air)], ['지붕에서 골인', String(best.toss)], ['굴뚝에 직접', String(best.hand)]]));
  box.append(...sec('지금까지', [['누적 배달', String(tot)], ...(next ? [[`다음: ${next[1]}`, `${next[0] - tot}개 남음`] as [string, string]] : []), ['마을 트리', `${t.lv}단 · ${t.n}/${t.goal}`]]));
  if (!l) return;
  box.append(...sec('마을 최근 10분', l.recent.slice(0, 5).map((r, i) => [`${i + 1}. ${r.name}`, `${r.n}`, r.me]), '아직 배달이 없어요'));
  if (l.week) {
    const rows: [string, string, boolean][] = l.week.top.slice(0, 5).map((r, i) => [`${i + 1}. ${r.name}`, `${r.n}`, r.me]);
    if (l.week.rank && l.week.rank > 5) rows.push([`${l.week.rank}. 나`, `${l.week.mine}`, true]);
    box.append(...sec('이번 주 순위', rows, '이번 주 첫 배달을 해 봐요'));
  }
}
$('endClose').addEventListener('click', () => ledger(false));
$('ledgerBtn').addEventListener('click', () => ledger());

// ------------------------------------------------------------------------------------------------ play
function nearChimney(): House | null {
  for (const h of wishes) {
    const c = h.chimney;
    if (Math.hypot(player.x - c.x, player.z - c.z) < c.r + 1.7 && player.y > c.top - 3.2 && player.y < c.top + 1.5) return h;
  }
  return null;
}
// ------------------------------------------------------------------------------------------------ emotes
// 1 wave, 2 ho ho ho, 3 a little dance. Children at the windows answer them.
type Emote = EmoteK;
let emote: { k: Emote; t: number } | null = null;
let greetedAny = false;
function doEmote(k: Emote) {
  if (emote && emote.t < 0.6) return;
  emote = { k, t: 0 };
  if (k === 'wave') santa?.anim.wave();
  if (k === 'ho') sound.hoho(); else sound.jingle(0.7);
  bubble(EMOTE_TXT[k]);
  tutor.on('emote');
  emoteSeq++; emoteK = EMOTES.indexOf(k); publish(true);
  lastEmoteT = T;
  if (crowd) {
    const me = riding ? sleigh : player;
    for (const n of crowd.near(me.x, me.y, me.z, 20)) if (T - (heard.get(n.peer) ?? -99) < 8) meet(n.peer);
  }
  const fresh = riding ? kids.greet(sleigh.x, sleigh.y, sleigh.z) : kids.greet(player.x, player.y, player.z);
  if (fresh.length) {
    const pts = 50 * fresh.length; score += pts;
    setTimeout(() => { popup(`+${pts}`, fresh.length > 1 ? `아이들 ${fresh.length}명` : '아이가 손을 흔들어요'); sound.deliver(1); hud(true); }, 500);
    if (!greetedAny) { greetedAny = true; if (!tutor.active) setTimeout(() => say('틴슬', '좋아하네요!', 2.5), 1600); }
  }
}
let bubbleT = 0;
function bubble(text: string | null) {
  const b = $('bubble');
  if (!text) { b.classList.add('hide'); bubbleT = 0; return; }
  b.textContent = text; b.classList.remove('hide'); b.classList.remove('in'); void b.offsetWidth; b.classList.add('in'); bubbleT = 1.9;
}
function placeBubble(dt: number) {
  if (bubbleT <= 0) return;
  bubbleT -= dt; if (bubbleT <= 0) { bubble(null); return; }
  const r = santa?.root; if (!r) return;
  _v.set(r.position.x, r.position.y + 1.95, r.position.z).project(cam);
  const b = $('bubble'); b.style.left = ((_v.x * 0.5 + 0.5) * innerWidth) + 'px'; b.style.top = ((-_v.y * 0.5 + 0.5) * innerHeight) + 'px';
}

let landK = 0;
function playStep(dt: number) {
  input.poll();
  const pr = input.take();
  if (pr.has('e1')) doEmote('wave'); else if (pr.has('e2')) doEmote('ho'); else if (pr.has('e3')) doEmote('dance');
  if (emote) { emote.t += dt; if (emote.t > 2.4) emote = null; }
  if (pr.has('map') && !tutor.active) ledger();
  if (pr.has('back') && ledgerOn) ledger(false);
  comboT = Math.max(0, comboT - dt); if (comboT <= 0) combo = 0;
  if (riding) {
    // A/D (stick left/right) swing the view and so the sleigh; W/S (stick up/down, Space/C too) climb and dive;
    // Shift speeds up. Left alone, the view drifts back behind the sleigh.
    input.idle += dt;
    input.yaw -= input.mx * 1.8 * dt;
    if (input.idle > 0.9 && Math.abs(input.mx) < 0.1) {
      let a = sleigh.yaw - input.yaw; a = Math.atan2(Math.sin(a), Math.cos(a)); input.yaw += a * Math.min(1, dt * 1.6);
      input.pitch += (-0.3 - sleigh.pitch * 0.5 - input.pitch) * Math.min(1, dt * 1.2);
    }
    const climb = Math.max(-1, Math.min(1, input.my + (input.jumpHeld ? 1 : 0) - (input.downHeld ? 1 : 0)));
    sleigh.update(dt, T, { yaw: input.yaw, pitch: input.pitch, fast: !input.touch && input.sprint, slow: false, climb });
    sleighBumps(dt);
    if (pr.has('drop')) {
      const gx = sleigh.x, gy = sleigh.y - 0.2, gz = sleigh.z, vy = sleigh.vy * 0.5 - 1;
      const as = assistDrop(gx, gy, gz, sleigh.vx * 0.92, vy, sleigh.vz * 0.92);
      launchGift(gx, gy, gz, as ? as[0] : sleigh.vx * 0.92, vy, as ? as[1] : sleigh.vz * 0.92, 'air');
    }
    if (pr.has('sleigh') || pr.has('use')) {
      // hop out, keeping some of the sleigh's speed
      riding = false; sleigh.leave();
      player.x = sleigh.x; player.z = sleigh.z; player.y = sleigh.y; player.vx = sleigh.vx * 0.35; player.vz = sleigh.vz * 0.35; player.vy = 5; player.ground = false; player.yaw = sleigh.yaw;
      santa?.anim.setSlide(false); sound.jump();
    }
  } else {
    if (emote && emote.k !== 'wave' && emote.t > 0.3 && Math.hypot(input.mx, input.my) > 0.3) emote = null;
    // knocked off balance: no control for a moment
    const stunned = stunT > 0; stunT = Math.max(0, stunT - dt);
    if (stunned && stunT === 0) publish(true);
    player.step(dt, stunned ? 0 : input.mx, stunned ? 0 : input.my, input.yaw, !stunned && input.sprint, !stunned && pr.has('jump'));
    for (const e of player.events) {
      if (e.e === 'jump') { sound.jump(); }
      if (e.e === 'land') { landK = Math.min(1.4, e.v / 9); santa?.anim.land(landK); if (e.v > 6) sound.thud(); }
      if (e.e === 'mantle') sound.grab();
      if (e.e === 'step') sound.step(e.loud);
      if (e.e === 'slide') sound.slide(e.on);
    }
    player.events.length = 0;
    const near = nearChimney();
    if (pr.has('use') && near) { deliver(near, 'hand'); santa?.anim.throw(); }
    else if (pr.has('drop')) {
      // lob a present where the camera looks
      const cp = Math.cos(input.pitch), fx = Math.sin(input.yaw) * cp, fz = Math.cos(input.yaw) * cp, fy = Math.sin(input.pitch);
      const v = 10.5, gx = player.x + fx * 0.5, gy = player.y + 1.4, gz = player.z + fz * 0.5;
      const as = assistToss(gx, gy, gz, fx, fz);
      if (as) launchGift(gx, gy, gz, as[0], as[1], as[2], 'toss');
      else launchGift(gx, gy, gz, fx * v + player.vx * 0.5, fy * v + 5.2, fz * v + player.vz * 0.5, 'toss');
      santa?.anim.throw(); player.yaw = input.yaw;
    }
    if (pr.has('sleigh') && sleigh.state === 'away') { sleigh.call(player.x, player.y, player.z, input.yaw); sound.bells(true); }
    if (sleigh.state === 'coming') {
      sleigh.update(dt, T, { yaw: input.yaw, pitch: input.pitch, fast: false, slow: false });
      // it comes to where Santa is now
      if (sleigh.arrived) { riding = true; sleigh.state = 'flying'; sleigh.speed = 12; sleigh.pitch = 0.35; sleigh.yaw = input.yaw; input.pitch = -0.3; santa?.anim.setSlide(true); }
    } else if (sleigh.state === 'leaving') sleigh.update(dt, T, { yaw: 0, pitch: 0, fast: false, slow: false });
  }
  updateGifts(dt); updatePuffs(dt);
  aimMark();
  // prompt
  const near = !riding && nearChimney();
  const kid = !near && !emote ? kids.watching() : null;
  const answer = !near && !kid && !emote ? waiting() : null;
  show('prompt', !!near || !!kid || !!answer);
  if (answer) { $('promptK').textContent = input.touch ? '인사' : '1'; $('promptT').textContent = `${answer} 님에게 인사`; }
  if (near) { $('promptK').textContent = input.touch ? '넣기' : 'E'; $('promptT').textContent = '선물 넣기'; }
  else if (kid) { $('promptK').textContent = input.touch ? '인사' : '1'; $('promptT').textContent = '아이에게 인사'; }
  if (tutor.active) {
    const fx = riding ? sleigh.x : player.x, fy = riding ? sleigh.y : player.y, fz = riding ? sleigh.z : player.z;
    const moved = riding ? 0 : Math.hypot(player.x - lastP.x, player.z - lastP.z);
    const looked = Math.abs(input.yaw - lastP.yaw) + Math.abs(input.pitch - lastP.pitch);
    if (!riding && player.ground && player.y < 0.3) tutor.on('fall');
    tutor.update(dt, { moved, looked, riding, x: fx, y: fy, z: fz, near: near || null });
  }
  lastP.x = player.x; lastP.z = player.z; lastP.yaw = input.yaw; lastP.pitch = input.pitch;
  hud();
}
const lastP = { x: 0, z: 0, yaw: 0, pitch: 0 };
/** someone nearby greeted us and we have not answered yet: his name */
function waiting(): string | null {
  if (!crowd) return null;
  const me = riding ? sleigh : player;
  for (const n of crowd.near(me.x, me.y, me.z, 20)) if (!metPeers.has(n.peer) && T - (heard.get(n.peer) ?? -99) < 8) return net.others.get(n.peer)?.name ?? null;
  return null;
}
function poseSanta(dt: number) {
  if (!santa) return;
  const r = santa.root, a = santa.anim;
  if (riding || sleigh.state === 'coming' && sleigh.arrived) {
    sleigh.seat.updateWorldMatrix(true, false);
    sleigh.seat.getWorldPosition(r.position); r.rotation.set(0, 0, 0); r.rotation.y = sleigh.yaw; r.rotateX(-sleigh.pitch * 0.6);
    a.setSpeed(0); a.setAir(false); a.setSlide(true); a.setClimb(null);
  } else {
    r.position.set(player.x, player.y, player.z); r.rotation.set(0, player.yaw, 0);
    const hv = Math.hypot(player.vx, player.vz);
    a.setSpeed(player.ground ? hv / SCALE * 0.42 : 0);
    a.setAir(!player.ground && !player.mantle, player.vy);
    a.setSlide(player.sliding);
    a.setClimb(player.mantle ? Math.min(1, player.mantle.t / P.mantleT) : null);
  }
  if (stunT > 0 && !riding) { const w = stunT / STUN; r.rotateZ(Math.sin(T * 19) * 0.28 * w); r.rotateX(-0.15 * w); }
  if (emote && !riding) {
    const t = emote.t, fade = Math.min(1, t / 0.15) * Math.min(1, (2.4 - t) / 0.3);
    if (emote.k === 'ho') { r.position.y += Math.abs(Math.sin(t * 13)) * 0.05 * fade; r.rotateX(-0.12 * fade); }
    if (emote.k === 'dance') { r.rotation.y += t * 5.2 * fade; r.position.y += Math.abs(Math.sin(t * 8)) * 0.22 * fade; r.rotateZ(Math.sin(t * 8) * 0.12 * fade); }
  }
  a.update(dt);
  furLod(santa.body, cam.position.distanceTo(r.position), MOBILE);
}

// ------------------------------------------------------------------------------------------------ loop
let T = 0, last = performance.now(), acc = 0;
const DT = 1 / 60;
function tick(dt: number) {
  T += dt;
  if (mode === 'title') titleCam(T);
  else if (mode === 'intro') { intro.update(dt, T); if (intro.done) { const s = intro.landing(); startPlay(s, !Tutor.learnt()); } }
  else if (mode === 'play') {
    acc += dt;
    while (acc >= DT) { acc -= DT; playStep(DT); if (mode !== 'play') break; }
    const fov = riding ? 62 + Math.max(0, sleigh.speed - 9) * 0.75 : 62;
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 3); cam.updateProjectionMatrix(); }
    if (riding || sleigh.state === 'coming' && sleigh.arrived) placeCamera(dt, sleigh.x, sleigh.y, sleigh.z, 10, 2.0);
    else placeCamera(dt, player.x, player.y, player.z, 4.6, 1.55);
    poseSanta(dt);
    wishMarks();
    if (riding) kids.update(dt, T, sleigh.x, sleigh.y, sleigh.z); else kids.update(dt, T, player.x, player.y, player.z);
    placeBubble(dt);
    if (subT > 0) { subT -= dt; if (subT <= 0) subtitle(null); }
  }
  if (crowd) { const fx = mode === 'play' ? (riding ? sleigh.x : player.x) : cam.position.x, fz = mode === 'play' ? (riding ? sleigh.z : player.z) : cam.position.z; crowd.update(dt, T, cam, fx, fz); }
  bots.update(dt); net.sweep(); publish(); crew(dt);
  if (mode !== 'play' && mode !== 'intro' && santa) santa.root.visible = false;
  if (mode === 'play' && santa) santa.root.visible = true;
  // light rig follows whatever we look at
  const focus = mode === 'play' ? (riding ? new THREE.Vector3(sleigh.x, sleigh.y, sleigh.z) : new THREE.Vector3(player.x, player.y, player.z)) : intro.focus(cam);
  moon.position.copy(focus).addScaledVector(MOON_DIR, 70); moon.target.position.copy(focus); moon.target.updateMatrixWorld();
  warm.position.set(focus.x, focus.y + 2.2, focus.z); warm.intensity = mode === 'play' && !riding ? 6 : 0;
  view.update(T, cam); sky.update(T, cam, 0); tree.update(dt, T, cam);
  sound.update(dt, mode === 'play' && riding ? sleigh.speed : 0);
  if (composer) composer.render(); else renderer.render(scene, cam);
}
function titleCam(t: number) {
  // a slow drift over the rooftops
  const a = t * 0.04;
  cam.position.set(Math.sin(a) * 60, 26 + Math.sin(t * 0.13) * 2, Math.cos(a) * 60);
  cam.lookAt(0, 2, 0);
}
function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  tick(dt);
  if (!CAP) requestAnimationFrame(frame);
}
void santaReady.then(() => {
  $('loading').remove();
  setMode('title'); ($('fade') as HTMLElement).style.opacity = '0';
});
requestAnimationFrame(frame);

window.__t = {
  frame: (n = 1, dt = 1 / 30) => { for (let i = 0; i < n; i++) tick(dt); },
  play: (x?: number, z?: number, yaw = 0) => startPlay(x !== undefined ? { x, z: z!, yaw } : undefined),
  intro: () => startIntro(),
  teach: (x?: number, z?: number, yaw = 0) => startPlay(x !== undefined ? { x, z: z!, yaw } : undefined, true),
  tutor: () => tutor,
  wishes: () => wishes, board, bots, tree, ledger: (on?: boolean) => ledger(on), firework,
  kids: () => kids,
  player, sleigh, town, input, cam, renderer, scene,
  ready: () => !!santa,
  ride: () => { sleigh.call(player.x, player.y, player.z, input.yaw); },
  mode: () => mode,
  info: () => renderer.info.render,
  net, crowd: () => crowd, emote: (k: Emote) => doEmote(k), score: () => score, suit: (i: number) => setSuit(i),
};
