// Operation Silent Night, mission 1. Flow: title (the house at night) -> briefing on the laptop, on the roof, in
// first person -> Santa climbs into the chimney (the one time we see him) -> the mission in first person ->
// caught (we cut out and see him, frozen) or out through the chimney (he pops out and waves) -> results.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { minaHouse, FLOOR2 } from './level.ts';
import { StealthSim, S } from './sim.ts';
import type { StealthInput, Ev } from './sim.ts';
import { segment } from '../sim/map.ts';
import { buildHouse } from './house.ts';
import { DogView, KidView } from './actors.ts';
import { FirstPerson } from './fp.ts';
import { Sfx } from './sfx.ts';
import { Input } from './input.ts';
import { LINES } from './script.ts';
import { Coach, type Skill } from './coach.ts';
import type { Line, LineId } from './script.ts';
import { rankRun, nickname, setNickname, online } from './rank.ts';
import { drawBriefing, drawMap } from './screen.ts';
import { loadSantaData } from '../game/actors.ts';
import { buildPlushSanta } from '../santa/santa2.ts';
import { createAnimator, GROUND_Y } from '../santa/anim.ts';
import type { Animator } from '../santa/anim.ts';
import { optimizeSanta, furLod } from '../render/characters.ts';

const CAP = new URLSearchParams(location.search).has('cap');
const MOBILE = matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad/i.test(navigator.userAgent);
const $ = (id: string) => document.getElementById(id)!;

// ------------------------------------------------------------------------------------------------ renderer
const canvas = $('c') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !MOBILE, powerPreference: 'high-performance', preserveDrawingBuffer: CAP });
renderer.setPixelRatio(Math.min(devicePixelRatio, MOBILE ? 1.5 : 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.3;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = MOBILE ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x070b16);
scene.fog = new THREE.Fog(0x0a1020, 30, 90);
const cam = new THREE.PerspectiveCamera(MOBILE ? 72 : 70, 1, 0.04, 200);
cam.rotation.order = 'YXZ';
scene.add(cam);
const env = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
function resize() { renderer.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

// ------------------------------------------------------------------------------------------------ world
const lv = minaHouse();
const house = buildHouse(lv, { mobile: MOBILE, shadows: true });
scene.add(house.root);
let sim = new StealthSim(lv);
const dog = new DogView(scene), kid = new KidView(scene, sim);
const fp = new FirstPerson(cam);
const sfx = new Sfx();
const input = new Input(canvas);
const coach = new Coach(input);

// the plush Santa for the cut scenes (meshed in a worker while the title is up)
const STEP = MOBILE ? 0.026 : 0.02, SCALE = 0.4;
let santa: { root: THREE.Group; body: THREE.Group; anim: Animator } | null = null;
void loadSantaData(STEP).then((data) => {
  const body = buildPlushSanta(STEP, env, 'rest', data);
  optimizeSanta(body); body.scale.setScalar(SCALE); body.position.y = -GROUND_Y * SCALE;
  const root = new THREE.Group(); root.add(body); root.visible = false; scene.add(root);
  santa = { root, body, anim: createAnimator(body) };
  // a second copy of the same plush Santa is the first-person body: his own arms and hands
  const own = buildPlushSanta(STEP, env, 'rest', data);
  optimizeSanta(own); own.scale.setScalar(SCALE);
  fp.attachSanta(own, createAnimator(own));
});

// ------------------------------------------------------------------------------------------------ radio
// Tinsel's face on the radio panel follows the line
const ALARM = new Set([LINES.caught.id, LINES.heard.id, LINES.awake.id, LINES.squeak.id]);
const SMILE = new Set([LINES.gift.id, LINES.stocking.id, LINES.done.id, LINES.asleep.id, LINES.cookies.id]);
class Radio {
  private q: Line[] = []; private busy = false; private said = new Map<string, number>(); private el = $('radio');
  private en = this.el.querySelector('.en') as HTMLElement; private ko = this.el.querySelector('.ko') as HTMLElement;
  private face = this.el.querySelector('.face') as HTMLElement;
  private token = 0;
  /** queue a line; `cool` seconds before the same line may play again (Infinity: once) */
  say(id: LineId, cool = Infinity, now = false) {
    const t = performance.now() / 1000, last = this.said.get(id);
    if (last !== undefined && t - last < cool) return;
    this.said.set(id, t);
    if (now) { this.q = []; this.token++; this.busy = false; }
    if (this.q.some((l) => l.id === LINES[id].id)) return;
    this.q.push(LINES[id]); this.pump();
  }
  clear() { this.q = []; this.token++; this.busy = false; this.el.classList.add('hide'); }
  reset() { this.clear(); this.said.clear(); }
  get talking() { return this.busy || this.q.length > 0; }
  private async pump() {
    if (this.busy || !this.q.length) return;
    this.busy = true; const tok = this.token;
    const l = this.q.shift()!;
    this.en.textContent = l.en; this.ko.textContent = l.ko; this.el.classList.remove('hide');
    const mood = ALARM.has(l.id) ? 'alarm' : SMILE.has(l.id) ? 'smile' : 'neutral';
    this.face.style.backgroundImage = `url(${import.meta.env.BASE_URL}ui/tinsel-${mood}.webp)`; this.el.classList.toggle('alarm', mood === 'alarm');
    if (sfx.ctx) await sfx.radio(l.id, l.dur); else await new Promise((r) => setTimeout(r, l.dur * 1000));
    if (tok !== this.token) return;
    this.el.classList.add('hide'); this.busy = false;
    setTimeout(() => this.pump(), 350);
  }
}
const radio = new Radio();

// ------------------------------------------------------------------------------------------------ state
type Mode = 'title' | 'brief' | 'enter' | 'play' | 'caught' | 'exit' | 'result' | 'pause';
let mode: Mode = 'title', modeT = 0, page = 0;
let wasMode: Mode = 'play';
const fade = $('fade');
const setFade = (on: boolean, ms = 600) => { fade.style.transition = `opacity ${ms}ms ease`; fade.style.opacity = on ? '1' : '0'; };
const show = (id: string, on: boolean) => $(id).classList.toggle('hide', !on);
const cine = (on: boolean) => document.body.classList.toggle('cine', on);
function caption(k: string | null, b = '') { const c = $('caption'); if (!k) { c.classList.add('hide'); return; } c.innerHTML = `${k}<b>${b}</b>`; c.classList.remove('hide'); }
function setMode(m: Mode) {
  mode = m; modeT = 0;
  show('hud', m === 'play'); show('title', m === 'title'); show('result', m === 'result'); show('pause', m === 'pause');
  show('tb', input.touch && m === 'play'); show('tPause', input.touch && m === 'play');
  document.body.classList.toggle('tplay', input.touch && m === 'play');
  show('tapnext', m === 'brief');
  input.lookWanted = m === 'play';
  if (m !== 'play' && m !== 'pause') input.unlock();
  cine(m === 'enter' || m === 'caught' || m === 'exit');
  if (m !== 'enter' && m !== 'caught' && m !== 'exit') caption(null);
}

// buttons
$('go').addEventListener('click', () => { sfx.start(); sfx.ui(); startBriefing(); });
$('again').addEventListener('click', () => { sfx.ui(); restart(true); });
$('resume').addEventListener('click', () => { sfx.ui(); resume(); });
$('restart').addEventListener('click', () => { sfx.ui(); restart(true); });
$('tPause').addEventListener('touchstart', (e) => { e.preventDefault(); pause(); }, { passive: false });
$('toTitle').addEventListener('click', () => { sfx.ui(); toTitle(); });
$('setBtn').addEventListener('click', () => { sfx.start(); sfx.ui(); openSettings(); });
$('pauseX').addEventListener('click', () => { sfx.ui(); if (mode === 'pause') resume(); else closeSettings(); });
document.body.classList.toggle('touch', input.touch);
// settings (kept between visits)
const SET = Object.assign({ sens: 1, vol: 0.9, sub: true, q: MOBILE ? 0 : 1 }, JSON.parse(localStorage.getItem('sn-set') || '{}') as object);
function applySettings() {
  input.sens = SET.sens; sfx.volume = SET.vol; if (sfx.ctx) sfx.master.gain.value = SET.vol;
  document.body.classList.toggle('nosub', !SET.sub);
  renderer.setPixelRatio(Math.min(devicePixelRatio, [1, MOBILE ? 1.5 : 1.5, 2][SET.q])); resize();
  ($('sSens') as HTMLInputElement).value = String(SET.sens); ($('sVol') as HTMLInputElement).value = String(SET.vol);
  $('sSub').classList.toggle('on', SET.sub);
  $('sQ').querySelectorAll('b').forEach((b) => b.classList.toggle('on', Number(b.dataset.q) === SET.q));
  localStorage.setItem('sn-set', JSON.stringify(SET));
}
$('sSens').addEventListener('input', (e) => { SET.sens = Number((e.target as HTMLInputElement).value); applySettings(); });
$('sVol').addEventListener('input', (e) => { SET.vol = Number((e.target as HTMLInputElement).value); applySettings(); });
$('sSub').addEventListener('click', () => { SET.sub = !SET.sub; applySettings(); });
$('sTut').addEventListener('click', (e) => { coach.forget(); (e.target as HTMLElement).textContent = '다음 판부터 다시 안내'; });
$('sQ').addEventListener('click', (e) => { const q = (e.target as HTMLElement).dataset.q; if (q) { SET.q = Number(q); applySettings(); } });
applySettings();
function openSettings() { $('pauseH').textContent = '설정'; show('pauseBtns', false); show('pause', true); show('title', false); }
function closeSettings() { show('pause', false); show('title', mode === 'title'); }
input.button($('tUse'), 'use'); input.button($('tAim'), 'aim'); input.button($('tCrouch'), 'crouch'); input.button($('tLap'), 'laptop');
document.addEventListener('pointerlockchange', () => { if (!input.locked && mode === 'play' && !CAP) pause(); });
canvas.addEventListener('click', () => { if (mode === 'brief') nextPage(); });
canvas.addEventListener('touchend', () => { if (mode === 'brief') nextPage(); });

function pause() { if (mode !== 'play') return; wasMode = mode; $('pauseH').textContent = '일시 정지'; show('pauseBtns', true); setMode('pause'); sfx.suspend(true); }
function toTitle() {
  radio.clear(); sfx.suspend(false);
  setFade(true, 300);
  setTimeout(() => {
    sim = new StealthSim(lv); resetProps(); sim.me.x = -6.32; sim.me.y = 0; sim.me.z = 0;
    if (santa) santa.root.visible = false;
    setMode('title'); titleCam(0); fp.root.visible = false; setFade(false, 600);
  }, 320);
}
function resume() { setMode(wasMode); sfx.suspend(false); input.lock(); }

// ------------------------------------------------------------------------------------------------ title / briefing
const ROOF_EYE = new THREE.Vector3(-4.6, 10.15, 0.9);
function startBriefing() {
  setFade(true, 400);
  setTimeout(() => {
    setMode('brief'); page = 0;
    cam.position.copy(ROOF_EYE); input.yaw = Math.PI * 0.62; input.pitch = -0.3;
    fp.lapWant = 1; fp.lapK = 0; fp.typing = true; fp.root.visible = true;
    drawBriefing(fp.screen, lv, 0, 0);
    $('tapnext').textContent = input.touch ? '화면을 눌러 다음' : '클릭해서 다음';
    setFade(false, 700);
    setTimeout(() => radio.say('intro'), 900);
  }, 420);
}
function nextPage() {
  if (modeT < 0.6) return;
  sfx.key(); sfx.key();
  if (page < 2) { page++; modeT = 0.3; drawBriefing(fp.screen, lv, page, 0); return; }
  // close the laptop, then the chimney
  fp.lapWant = 0; fp.typing = false; show('tapnext', false);
  setTimeout(() => startEnter(), 650);
}

// ------------------------------------------------------------------------------------------------ cut scenes
const CHIM = new THREE.Vector3(-6.4, 9.0, 0), CHIM_TOP = 10.1;
function startEnter() {
  setFade(true, 350);
  setTimeout(() => {
    setMode('enter'); caption('23:47 · 미나네 집', '지붕');
    if (santa) { santa.root.visible = true; santa.anim.reset(); santa.root.position.set(-4.4, 9.0, 0.25); santa.root.rotation.y = -Math.PI / 2; }
    fp.root.visible = false;
    radio.say('down');
    setFade(false, 600);
  }, 360);
}
function enterUpdate(dt: number) {
  const t = modeT;
  // camera: a slow push in on the chimney from the ridge
  const k = Math.min(1, t / 5.5);
  cam.position.set(-2.0 - k * 0.6, 10.9 - k * 0.25, 3.6 - k * 0.4);
  cam.lookAt(-5.6, 9.8, 0);
  if (santa) {
    const r = santa.root, a = santa.anim;
    if (t < 1.6) { r.position.x = -4.4 - t / 1.6 * 1.25; a.setSpeed(0.75); }
    else if (t < 1.75) { a.setSpeed(0); }
    else if (t < 2.4) { if (!r.userData.jumped) { r.userData.jumped = true; a.jump(); } const u = (t - 1.75) / 0.65; r.position.x = -5.65 + (CHIM.x + 5.65) * u; r.position.y = 9.0 + (CHIM_TOP - 9.0) * u + Math.sin(u * Math.PI) * 0.5; }
    else if (t < 3.3) { r.position.set(CHIM.x, CHIM_TOP, 0); a.setSpeed(0); if (t > 2.7 && !r.userData.waved) { r.userData.waved = true; a.wave(); } }
    else { r.position.y = CHIM_TOP - (t - 3.3) * 2.6; }
    a.update(dt); furLod(santa.body, cam.position.distanceTo(r.position), MOBILE);
  }
  if (t > (santa ? 4.0 : 2.5) && !enterDone) { enterDone = true; setFade(true, 400); setTimeout(() => { if (santa) { santa.root.visible = false; santa.root.userData = {}; } startPlay(); }, 450); }
}
let enterDone = false;

function startPlay() {
  sim = new StealthSim(lv);
  resetProps();
  setMode('play'); cine(false);
  fp.root.visible = true; fp.lapWant = 0; fp.lapK = 0;
  input.yaw = lv.spawn.yaw; input.pitch = -0.05;
  crouchToggle = false; lapOpen = false; caughtShown = false; exitShown = false; enterDone = false;
  ($('vign') as HTMLElement).style.background = '';
  setFade(false, 700);
  input.lock();
  coach.clear(); Object.assign(tut, { i: 0, w: 0, asked: false, dist: 0, yaw: 0, lastYaw: input.yaw, px: sim.me.x, pz: sim.me.z });
  tut.on = BEATS.some((b) => !coach.has(b.skill));
  if (!tut.on) {
    radio.say('inside', Infinity);
    setTimeout(() => { if (mode === 'play') radio.say('dog', Infinity); }, 7000);
  }
  objFlash = true;
}
function resetProps() {
  house.props.gift.visible = false; house.props.stocking.visible = true; house.props.stockingFull.visible = false;
  house.props.cookies.visible = true; house.props.milk.scale.y = 1;
}
function restart(fromChimney: boolean) {
  radio.clear(); show('result', false);
  setFade(true, 300);
  setTimeout(() => { if (fromChimney) radio.say('retry', 0); startPlay(); }, 320);
}

let caughtSide = new THREE.Vector3();
function startCaught(by: 'dog' | 'kid') {
  setMode('caught');
  radio.say('caught', 0, true);
  sfx.sting('bad'); if (by === 'dog') sfx.bark(); else sfx.gasp();
  fp.root.visible = false; fp.lapWant = 0;
  const m = sim.me, tx = by === 'dog' ? sim.dog.x : lv.kid.x, tz = by === 'dog' ? sim.dog.z : lv.kid.z;
  if (santa) {
    santa.root.visible = true; santa.anim.reset(); santa.root.position.set(m.x, m.y, m.z);
    santa.root.rotation.y = Math.atan2(tx - m.x, tz - m.z);
  }
  // the camera backs out of Santa's head, to the side away from whoever saw him (stopping at walls)
  const away = new THREE.Vector3(m.x - tx, 0, m.z - tz).normalize();
  const side = new THREE.Vector3(-away.z, 0, away.x);
  caughtSide.copy(away).multiplyScalar(1.6).add(side.multiplyScalar(1.1));
  caption(by === 'dog' ? 'COMPROMISED' : 'COMPROMISED', by === 'dog' ? '비스킷이 짖었다' : '미나가 깼다');
}
function caughtUpdate(dt: number) {
  const m = sim.me, t = modeT, k = Math.min(1, t / 1.1), e = 1 - (1 - k) ** 3;
  const head = new THREE.Vector3(m.x, m.y + 1.1, m.z);
  const want = head.clone().add(caughtSide.clone().multiplyScalar(e)).add(new THREE.Vector3(0, 0.5 * e, 0));
  const f = segment(lv.map.obstacles, head.x, head.y, head.z, want.x, want.y, want.z, 0.15);
  cam.position.copy(head).lerp(want, Math.min(1, f * 0.92));
  const by = sim.caughtBy;
  const tgt = by === 'dog' ? new THREE.Vector3(sim.dog.x, sim.dog.y + 0.4, sim.dog.z) : new THREE.Vector3(lv.kid.x, lv.kid.y + 0.4, lv.kid.z);
  const look = head.clone().lerp(tgt, 0.45).add(new THREE.Vector3(0, -0.2, 0));
  cam.lookAt(look);
  if (santa) { santa.anim.setSpeed(0); santa.anim.update(dt); furLod(santa.body, 2, MOBILE); }
  ($('vign') as HTMLElement).style.background = `radial-gradient(ellipse at center, transparent 50%, rgba(255,50,30,${0.35 * Math.min(1, t * 2)}) 100%)`;
  if (by === 'dog' && Math.floor(t / 0.7) !== Math.floor((t - dt) / 0.7) && t < 3) sfx.bark();
  if (t > 2.8 && !caughtShown) { caughtShown = true; showResult(false); }
}
let caughtShown = false;

function startExit() {
  setMode('exit'); fp.root.visible = false;
  setFade(true, 400);
  setTimeout(() => {
    if (santa) { santa.root.visible = true; santa.anim.reset(); santa.root.position.set(CHIM.x, CHIM_TOP - 1.2, 0); santa.root.rotation.y = Math.PI / 2 + 0.5; }
    caption('00:' + String(Math.floor(sim.t / 60) + 1).padStart(2, '0') + ' · 미나네 집', '작전 완료');
    sfx.sting('done');
    radio.say('done', 0, true);
    setFade(false, 600);
  }, 420);
}
function exitUpdate(dt: number) {
  const t = Math.max(0, modeT - 0.45);
  cam.position.set(-3.0, 10.6, 3.2); cam.lookAt(-6.2, 10.2, 0);
  if (santa) {
    const r = santa.root, a = santa.anim;
    r.position.y = Math.min(CHIM_TOP, CHIM_TOP - 1.2 + t * 2.4);
    if (t > 0.8 && !r.userData.waved) { r.userData.waved = true; a.wave(); }
    a.setSpeed(0); a.update(dt); furLod(santa.body, 5, MOBILE);
  }
  if (modeT > 5.5 && !exitShown) { exitShown = true; showResult(true); }
}
let exitShown = false;

function showResult(ok: boolean) {
  setMode('result');
  const r = $('result'); r.classList.toggle('fail', !ok);
  const s = sim.stats, tm = `${String(Math.floor(sim.t / 60)).padStart(2, '0')}:${String(Math.floor(sim.t % 60)).padStart(2, '0')}`;
  $('resK').textContent = ok ? 'MISSION COMPLETE' : 'MISSION FAILED';
  $('resH').textContent = ok ? '미나네 집' : '들켰다';
  $('resWhy').textContent = ok
    ? (s.kidWoke === 0 && s.spotted === 0 ? '아무도 깨지 않았다.' : s.kidWoke === 0 ? '미나는 끝까지 잤다.' : '선물은 두고 나왔다.')
    : sim.caughtBy === 'dog' ? '비스킷이 짖었다' : '미나가 깼다';
  const st = ok ? sim.stars() : 0;
  $('stars').querySelectorAll('i').forEach((el, i) => el.classList.toggle('on', i < st));
  const noise = s.squeaks + s.creaks, noiseT = noise === 0 ? '없음' : noise < 3 ? '낮음' : '높음';
  const rows: [string, string][] = [['시간', tm], ['들킨 횟수', String(s.spotted)], ['미나가 깬 횟수', String(s.kidWoke)], ['눈덩이', `${s.tossed}/3`], ['소음', noiseT]];
  $('stats').innerHTML = rows.map(([a, b]) => `<li><span>${a}</span><span>${b}</span></li>`).join('');
  const B = import.meta.env.BASE_URL + 'ui/';
  const badges: [string, string, boolean][] = [
    ['unseen', '안 들킴', s.spotted === 0], ['ghost', '유령', noise === 0], ['silent', '아무도 안 깸', s.kidWoke === 0], ['cookie', '쿠키 도둑', sim.done.has('cookies')],
  ];
  $('badges').innerHTML = badges.map(([k, t, on]) => `<div class="${on ? 'on' : ''}"><img src="${B}badges-${k}.webp" alt="">${t}</div>`).join('');
  const again = $('again'); again.textContent = ok ? '다시 하기' : '굴뚝부터 다시';
  again.className = ok ? 'btn' : 'btn danger';
  const next = $('next') as HTMLButtonElement; next.classList.toggle('hide', !ok); next.className = ok ? 'btn primary' : 'btn hide'; next.textContent = '다음 집'; next.title = '준비 중';
  ($('vign') as HTMLElement).style.background = '';
  if (santa && ok) santa.root.visible = false;
  // this week's board (Verse8): the run goes up once, the list comes back
  show('rank', false);
  if (ok && online()) {
    const nick = $('nick') as HTMLInputElement; nick.value = nickname();
    lastRun = { stars: st, secs: sim.t };
    void rankRun(st, sim.t).then(showRank);
  }
}
let lastRun: { stars: number; secs: number } | null = null;
function showRank(rows: Awaited<ReturnType<typeof rankRun>>) {
  if (!rows || !rows.length || mode !== 'result') return;
  const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const esc = (t: string) => t.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  $('rank').querySelector('ol')!.innerHTML = rows.map((r) => `<li class="${r.me ? 'me' : ''}"><b>${r.rank}</b><span>${esc(r.name)}</span><i>${'★'.repeat(r.stars)}</i><span>${mmss(r.secs)}</span></li>`).join('');
  show('rank', true);
}
$('nick').addEventListener('change', (e) => {
  const v = setNickname((e.target as HTMLInputElement).value);
  (e.target as HTMLInputElement).value = v || nickname();
  if (lastRun) void rankRun(lastRun.stars, lastRun.secs).then(showRank);
});
$('nick').addEventListener('keydown', (e) => e.stopPropagation());

// ------------------------------------------------------------------------------------------------ play
let crouchToggle = false, objFlash = false, lapOpen = false, mapT = 0;
const DT = 1 / 60;
let acc = 0;
const eyeS = { y: 0, bob: 0 };
const aimLine = (() => {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(40 * 3), 3));
  const l = new THREE.Line(g, new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 0.12, gapSize: 0.1, transparent: true, opacity: 0.7, depthTest: true }));
  l.frustumCulled = false; l.visible = false; scene.add(l);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.2, 24), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.visible = false; scene.add(ring);
  return { l, g, ring };
})();

function playStep(): StealthInput {
  input.poll();
  const pr = input.take();
  if (pr.has('crouch')) crouchToggle = !crouchToggle;
  if (pr.has('crouch')) coach.did('crouch');
  if (pr.has('laptop') || pr.has('map')) { lapOpen = !lapOpen; fp.lapWant = lapOpen ? 1 : 0; if (lapOpen) { radio.say('laptop'); coach.did('laptop'); } }
  if (pr.has('back') && input.touch) pause();
  const p = input.pad, yaw = input.yaw;
  const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -Math.cos(yaw), rz = Math.sin(yaw);
  let mx = rx * p.mx + fx * p.my, mz = rz * p.mx + fz * p.my;
  if (lapOpen) { mx *= 0.55; mz *= 0.55; }
  const tossing = pr.has('toss') && sim.snow > 0 && !lapOpen;
  if (tossing) { fp.toss(); coach.did('snow'); }
  if (p.run && !crouchToggle && Math.hypot(p.mx, p.my) > 0.5) coach.did('run');
  return { mx, mz, yaw, pitch: input.pitch, crouch: crouchToggle, run: p.run && !crouchToggle && !lapOpen, use: p.use && !lapOpen, toss: tossing, glow: fp.lapK > 0.6 ? 1 : 0 };
}

function onEvents(evs: Ev[]) {
  for (const e of evs) {
    switch (e.e) {
      case 'step': sfx.step(e.loud, e.creak); if (e.creak) radio.say('creak'); noisePulse(e.loud); break;
      case 'squeak': sfx.squeak(lv.squeakers.find((q) => q.id === e.id)?.kind ?? 'duck'); radio.say('squeak'); noisePulse(7); break;
      case 'toss': sfx.toss(); break;
      case 'splat': sfx.splat(Math.hypot(e.x - sim.me.x, e.z - sim.me.z)); break;
      case 'heard': if (e.who === 'dog') { radio.say('heard', 30); coach.need('crouch'); if (sim.stats.tossed === 0 && sim.snow > 0) setTimeout(() => { radio.say('snow'); if (mode === 'play' && sim.snow > 0) coach.need('snow', true); }, 2500); } break;
      case 'kidStir': sfx.rustle(); radio.say('stir', 20); break;
      case 'kidWake': sfx.rustle(); radio.say('awake', 10, true); break;
      case 'kidSleep': radio.say('asleep', 10); break;
      case 'crunch': sfx.crunch(); break;
      case 'useStart': if (e.id === 'cookies') radio.say('cookies'); break;
      case 'used':
        sfx.place(); coach.did('use');
        if (e.id === 'tree') { house.props.gift.visible = true; radio.say('gift'); sfx.sting('good'); objFlash = true; }
        if (e.id === 'stocking') {
          house.props.stocking.visible = false; house.props.stockingFull.visible = true; radio.say('stocking'); sfx.sting('good'); objFlash = true;
          if (!coach.has('run')) setTimeout(() => { if (mode === 'play' && sim.kid.state !== 'awake') { radio.say('tRun'); coach.need('run'); } }, 3500);
        }
        if (e.id === 'cookies') { house.props.cookies.visible = false; house.props.milk.scale.y = 0.15; }
        break;
      case 'caught': startCaught(e.by); break;
      case 'done': startExit(); break;
      default: break;
    }
  }
}
function noisePulse(loud: number) {
  const n = $('noise'); const k = Math.min(1, loud / 7.5);
  n.animate([{ transform: 'translate(-50%,-50%) scale(0.4)', opacity: 0.2 + k * 0.6 }, { transform: `translate(-50%,-50%) scale(${1 + k * 2.6})`, opacity: 0 }], { duration: 500 + k * 400, easing: 'ease-out' });
}

// HUD bits
const marks = $('marks');
const objMk = document.createElement('div'); objMk.className = 'mk'; objMk.innerHTML = '<span></span>'; marks.appendChild(objMk);
const edgeDog = document.createElement('div'); edgeDog.className = 'edge'; marks.appendChild(edgeDog);
const edgeKid = document.createElement('div'); edgeKid.className = 'edge'; marks.appendChild(edgeKid);
const _v = new THREE.Vector3();
function project(x: number, y: number, z: number) {
  _v.set(x, y, z).applyMatrix4(cam.matrixWorldInverse);
  const behind = _v.z > 0;
  _v.applyMatrix4(cam.projectionMatrix);
  return { x: (_v.x * 0.5 + 0.5) * innerWidth, y: (-_v.y * 0.5 + 0.5) * innerHeight, behind };
}
function edgeFor(el: HTMLElement, x: number, y: number, z: number, on: boolean, col: string) {
  if (!on) { el.style.display = 'none'; return; }
  const p = project(x, y, z);
  const inView = !p.behind && p.x > 30 && p.x < innerWidth - 30 && p.y > 30 && p.y < innerHeight - 30;
  if (inView) { el.style.display = 'none'; return; }
  let dx = p.x - innerWidth / 2, dy = p.y - innerHeight / 2; if (p.behind) { dx = -dx; dy = -dy; if (Math.abs(dy) < 1) dy = 1; }
  const a = Math.atan2(dy, dx), R = Math.min(innerWidth, innerHeight) * 0.36;
  el.style.display = 'block'; el.style.left = innerWidth / 2 + Math.cos(a) * R + 'px'; el.style.top = innerHeight / 2 + Math.sin(a) * R + 'px';
  el.style.transform = `rotate(${a + Math.PI / 2}rad)`; el.style.borderBottomColor = col;
}
function hud() {
  const nx = sim.next, req = lv.steps.filter((s) => !s.optional), i = req.findIndex((s) => s.id === nx?.id);
  $('objK').textContent = `OBJECTIVE ${Math.max(1, i + 1)}/${req.length}`;
  const t = $('objT'); if (nx && t.textContent !== nx.label) t.textContent = nx.label;
  if (objFlash) { objFlash = false; t.classList.remove('flash'); void t.offsetWidth; t.classList.add('flash'); }
  $('objO').textContent = sim.done.has('cookies') ? '' : '선택: 쿠키와 우유';
  // objective marker
  if (nx) {
    const p = project(nx.x, nx.y + 0.6, nx.z), sameFloor = Math.abs(nx.y - sim.me.y) < 1.5;
    const d = Math.hypot(nx.x - sim.me.x, nx.z - sim.me.z);
    const on = !p.behind && sameFloor && d > 1.2 && !lapOpen;
    objMk.style.display = on ? 'block' : 'none';
    if (on) { objMk.style.left = p.x + 'px'; objMk.style.top = p.y + 'px'; (objMk.firstElementChild as HTMLElement).textContent = d.toFixed(0) + 'm'; }
  }
  // visibility
  const vis = $('vis'); (vis.querySelector('b') as HTMLElement).style.width = Math.round(sim.vis * 100) + '%'; vis.classList.toggle('lit', sim.vis > 0.5);
  $('crouchTag').classList.toggle('on', crouchToggle);
  $('ballN').textContent = String(sim.snow); $('tBalls').textContent = String(sim.snow);
  if (input.touch) $('tCrouch').classList.toggle('sel', crouchToggle);
  // use prompt
  const u = sim.usable(), pr = $('prompt');
  if (u && !lapOpen) {
    pr.classList.remove('hide');
    const verb = u.id === 'tree' ? '선물 두기' : u.id === 'stocking' ? '양말 채우기' : u.id === 'cookies' ? '쿠키 먹기' : '굴뚝으로 나가기';
    $('promptT').textContent = coach.has('use') ? verb : verb + ' · 길게';
    const k = sim.using === u.id ? Math.min(1, sim.useT / u.hold) : 0;
    ($('ring') as unknown as SVGCircleElement).style.strokeDashoffset = String(69.1 * (1 - k));
  } else pr.classList.add('hide');
  if (input.touch) $('tUse').classList.toggle('lit', !!u);
  // who is onto us
  edgeFor(edgeDog, sim.dog.x, sim.dog.y + 0.5, sim.dog.z, sim.dog.sus > 0.05 || sim.dog.state === 'listen' || sim.dog.state === 'investigate', sim.dog.sus > 0.55 ? '#ff4a3d' : '#ffb020');
  edgeFor(edgeKid, lv.kid.x, lv.kid.y + 0.4, lv.kid.z, sim.kid.state === 'awake' && Math.abs(sim.me.y - FLOOR2) < 1, sim.kid.sus > 0.55 ? '#ff4a3d' : '#ffb020');
  // danger vignette
  const danger = Math.max(sim.dog.sus, sim.kid.sus);
  ($('vign') as HTMLElement).style.background = danger > 0.05 ? `radial-gradient(ellipse at center, transparent 55%, rgba(255,${120 - danger * 80},40,${danger * 0.3}) 100%)` : '';
}

function aimPreview(on: boolean) {
  aimLine.l.visible = on; aimLine.ring.visible = false;
  if (!on) return;
  const m = sim.me, y0 = sim.eyeY() - 0.15, c = Math.cos(input.pitch);
  const fx = Math.sin(input.yaw) * c, fz = Math.cos(input.yaw) * c, fy = Math.sin(input.pitch);
  let x = m.x + fx * 0.35, y = y0, z = m.z + fz * 0.35, vx = fx * S.ballSpeed, vy = fy * S.ballSpeed + 2.2, vz = fz * S.ballSpeed;
  const P = aimLine.g.attributes.position as THREE.BufferAttribute; let n = 0;
  for (let i = 0; i < 40; i++) {
    P.setXYZ(n++, x, y, z);
    const h = 0.03; vy -= S.ballG * h;
    const nx2 = x + vx * h, ny = y + vy * h, nz = z + vz * h;
    const t = segment(lv.map.obstacles, x, y, z, nx2, ny, nz, 0.05);
    if (t < 1 || ny < 0) {
      const hx = x + (nx2 - x) * Math.min(t, 1), hy = Math.max(0.01, y + (ny - y) * Math.min(t, 1)), hz = z + (nz - z) * Math.min(t, 1);
      P.setXYZ(n++, hx, hy, hz); aimLine.ring.visible = true; aimLine.ring.position.set(hx, hy + 0.02, hz); break;
    }
    x = nx2; y = ny; z = nz;
  }
  aimLine.g.setDrawRange(0, n); P.needsUpdate = true; aimLine.l.computeLineDistances();
}

// ------------------------------------------------------------------------------------------------ title camera
function titleCam(t: number) {
  // a slow drift across the front of the house, from the garden gate
  const a = 0.25 + Math.sin(t * 0.05) * 0.22;
  cam.position.set(4 + Math.sin(a) * 15, 2.2 + Math.sin(t * 0.1) * 0.15, 5 + Math.cos(a) * 15);
  cam.lookAt(-1.5, 4.2, 0);
  fp.root.visible = false;
}

// ------------------------------------------------------------------------------------------------ tutorial
// one control at a time, when the house first asks for it (coach.ts)
// The first night opens as a guided sequence: Tinsel asks for one thing, the card shows the control, and the next
// step waits until it is done. Doing a step early just skips it. Later lessons come with the story (snow: the dog
// hears you; use: the tree; run: the way back).
const BEATS: { skill: Skill; line: LineId; wait: number }[] = [
  { skill: 'look', line: 'tLook', wait: 0.8 },
  { skill: 'crouch', line: 'tCrouch', wait: 0.6 },
  { skill: 'move', line: 'tMove', wait: 0.5 },
  { skill: 'laptop', line: 'tMap', wait: 5 },
];
const tut = { on: false, i: 0, w: 0, asked: false, dist: 0, yaw: 0, lastYaw: 0, px: 0, pz: 0 };
function teach(dt: number) {
  const m = sim.me;
  tut.dist += Math.hypot(m.x - tut.px, m.z - tut.pz); tut.px = m.x; tut.pz = m.z;
  let dy = input.yaw - tut.lastYaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); tut.yaw += Math.abs(dy); tut.lastYaw = input.yaw;
  if (tut.dist > 1.5) coach.did('move');
  if (tut.yaw > 1.2) coach.did('look');
  if (!tut.on) return;
  const b = BEATS[tut.i];
  if (!b) { tut.on = false; return; }
  if (coach.has(b.skill)) { tut.i++; tut.w = 0; tut.asked = false; return; }
  tut.w += dt;
  if (!tut.asked && tut.w > b.wait && !radio.talking) { radio.say(b.line, 0); tut.asked = true; }
  if (tut.asked) coach.need(b.skill, false, true);
}

// ------------------------------------------------------------------------------------------------ loop
let last = performance.now(), T = 0;
function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  tick(dt);
  if (!CAP) requestAnimationFrame(frame);
}
function tick(dt: number) {
  T += dt; modeT += dt;
  house.update(T, dt);
  if (mode === 'title') titleCam(T);
  else if (mode === 'brief') {
    cam.position.copy(ROOF_EYE);
    cam.rotation.set(input.pitch, input.yaw + Math.PI, 0);
    input.yaw += (Math.PI * 0.62 - input.yaw) * dt; // settle
    if (Math.floor(T * 10) !== Math.floor((T - dt) * 10)) drawBriefing(fp.screen, lv, page, T);
    if (fp.typing && Math.random() < dt * 9) sfx.key();
    fp.update(dt, T, { speed: 0, crouch: 0, yaw: input.yaw, hasBall: false, using: 0, aiming: false });
    const pr = input.take(); if (pr.has('confirm')) nextPage();
  } else if (mode === 'enter') enterUpdate(dt);
  else if (mode === 'play') {
    acc += dt;
    while (acc >= DT) {
      acc -= DT;
      const inp = playStep();
      sim.step(DT, inp);
      onEvents(sim.drain());
      if (mode !== 'play') break;
    }
    if (mode === 'play') {
      const m = sim.me;
      const eye = sim.eyeY();
      eyeS.y += (eye - eyeS.y) * Math.min(1, dt * 14);
      const sp = Math.hypot(m.vx, m.vz); eyeS.bob += dt * sp * 3.4;
      cam.position.set(m.x, eyeS.y + Math.abs(Math.sin(eyeS.bob)) * 0.025 * Math.min(1, sp / 2), m.z);
      cam.rotation.set(input.pitch, input.yaw + Math.PI, Math.sin(eyeS.bob) * 0.004 * sp);
      fp.update(dt, T, { speed: sp, crouch: m.crouch, yaw: input.yaw, hasBall: sim.snow > 0, using: sim.using ? 1 : 0, aiming: input.pad.aim && sim.snow > 0 && !lapOpen });
      aimPreview(input.pad.aim && sim.snow > 0 && !lapOpen);
      if (fp.lapK > 0.5) { mapT -= dt; if (mapT <= 0) { mapT = 0.1; drawMap(fp.screen, sim, T); } }
      hud(); teach(dt);
      const fire = Math.max(0, 1 - Math.hypot(m.x + 6.3, m.z, m.y) / 4);
      sfx.update(dt, fire, Math.max(sim.dog.sus, sim.kid.sus, sim.kid.state === 'awake' ? 0.4 : 0));
      if (sim.dog.state === 'sniff' && Math.random() < dt * 2) sfx.sniff();
    }
  } else if (mode === 'caught') { caughtUpdate(dt); }
  else if (mode === 'exit') exitUpdate(dt);
  else if (mode === 'result') { if (sim.phase === 'done') exitUpdate(dt); }
  if (mode !== 'play') aimPreview(false);
  coach.update(dt, mode !== 'play' || lapOpen);
  if (mode !== 'enter' && mode !== 'caught' && mode !== 'exit' && mode !== 'result' && santa) santa.root.visible = false;
  // the dog and the girl keep living in every mode
  if (mode !== 'pause') {
    if (mode !== 'play' && mode !== 'caught') { /* idle sim for the title: the dog walks its rounds */ sim.step(dt, { mx: 0, mz: 0, yaw: 0, pitch: 0, crouch: true, run: false, use: false, toss: false }); sim.drain(); }
    dog.update(sim, dt, T); kid.update(sim, dt, T);
  }
  renderer.render(scene, cam);
}

setMode('title');
titleCam(0);
void house.ready.then(() => {
  setFade(false, 1200);
  const ld = $('loading'); ld.style.opacity = '0'; setTimeout(() => ld.remove(), 900);
});
requestAnimationFrame(frame);

// keep the title sim from catching a Santa who is not there
sim.me.x = -6.32; sim.me.y = 0; sim.me.z = 0;

// ------------------------------------------------------------------------------------------------ test hooks
declare global { interface Window { __s?: unknown } }
if (CAP) {
  window.__s = {
    sim: () => sim, mode: () => mode, cam, fp, scene, renderer, input,
    frame: (n = 1, dt = 1 / 30) => { for (let i = 0; i < n; i++) tick(dt); },
    play: () => { startPlay(); },
    brief: () => { startBriefing(); },
    enter: () => { startEnter(); },
    set: (x: number, y: number, z: number, yaw: number, pitch = 0) => { Object.assign(sim.me, { x, y, z }); input.yaw = yaw; input.pitch = pitch; eyeS.y = sim.eyeY(); },
    santaReady: () => !!santa,
    houseReady: () => !!house.baked,
    result: (ok: boolean) => showResult(ok),
    pause: () => pause(),
    settings: () => openSettings(),
    radio: (id: LineId) => radio.say(id, 0, true),
    lm: (k: number) => { if (house.baked) house.baked.uniforms.uLmScale.value = k; },
    house,
    page: (p: number) => { page = p; drawBriefing(fp.screen, lv, p, 0); },
    lap: (on: boolean) => { lapOpen = on; fp.lapWant = on ? 1 : 0; },
  };
}
