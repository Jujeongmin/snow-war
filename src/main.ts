// Snowball war: renderer, menus, the fixed-step game loop, and the glue between the simulation and the screen.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { buildSky } from './render/sky.ts';
import { createFx } from './render/fx.ts';
import { buildArena } from './render/arena.ts';
import type { Arena } from './render/arena.ts';
import { createAudio } from './audio.ts';
import { createInput } from './game/input.ts';
import { ShoulderCam } from './game/camera.ts';
import { AimLock } from './game/aimlock.ts';
import { Actor, loadSantaData } from './game/actors.ts';
import { loadProfile, saveProfile, applyGame, levelOf, missionText, ballUnlocked, unlockedLooks } from './game/profile.ts';
import type { Tally } from './game/profile.ts';
import { Hud, scoreTable } from './ui/hud.ts';
import { createTips } from './game/tips.ts';
import { R, BALLS, RULES, TEAM, launch } from './sim/rules.ts';
import type { BallType, Rule } from './sim/rules.ts';
import { segment, groundAt, floorAt, STEP as RISE } from './sim/map.ts';
import { ALL_MAPS } from './sim/arenas.ts';
import { idleInput } from './sim/match.ts';
import type { GameEvent, Player, PlayerInput, Wall } from './sim/match.ts';
import type { Session, ModeKind } from './modes/session.ts';
import { Versus } from './modes/versus.ts';
import type { Skill } from './sim/bot.ts';
import { COSMETICS } from './render/characters.ts';

declare global { interface Window { [hook: `__${string}`]: any } }
const $ = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E;
const MOBILE = matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad/i.test(navigator.userAgent);
const CAP = new URLSearchParams(location.search).has('cap'); // capture mode for automated screenshots

// ---------------- profile & settings ----------------
const profile = loadProfile();
const quality = () => (profile.settings.quality === 'auto' ? (MOBILE ? 'low' : 'high') : profile.settings.quality);

// ---------------- renderer ----------------
const renderer = new THREE.WebGLRenderer({ antialias: !MOBILE, powerPreference: 'high-performance', preserveDrawingBuffer: CAP });
const pixelRatio = () => Math.min(devicePixelRatio, quality() === 'low' ? 1.25 : 2);
renderer.setPixelRatio(pixelRatio());
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
$('app').appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(64, innerWidth / innerHeight, 0.1, 1200);
const env = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.45, 0.45, 1.0);
composer.addPass(bloom); composer.addPass(new OutputPass());
const sky = buildSky(scene, { snow: MOBILE ? 2500 : 6000 });
sky.setPixelRatio(renderer.getPixelRatio());
const fx = createFx(scene); fx.setPixelRatio(renderer.getPixelRatio());
const audio = createAudio();
const cam = new ShoulderCam(camera);
const input = createInput(renderer.domElement, cam);
const hud = new Hud();
const lock = new AimLock();
if (MOBILE) { cam.dist = 3.9; cam.fovBase = 70; }

function applySettings() {
  const s = profile.settings;
  cam.sens = 0.0024 * s.sens; input.sens.invert = s.invert;
  audio.setVolume(s.vol); audio.setMusicVol(s.music);
}
applySettings();

// ---------------- scene objects shared by every mode ----------------
let arena: Arena | null = null, arenaMap = '';
function useArena(mapId: string) {
  if (arena && arenaMap === mapId) return;
  if (arena) { arena.dispose(); scene.remove(arena.group); }
  arena = buildArena(scene, ALL_MAPS[mapId](), { mobile: quality() === 'low' });
  arenaMap = mapId;
}

// snowballs: one instanced mesh, coloured per type
const BALL_COL: Record<BallType, THREE.Color> = { normal: new THREE.Color(1.1, 1.12, 1.18), ice: new THREE.Color(0.7, 0.95, 1.5), big: new THREE.Color(1.05, 1.05, 1.1), glitter: new THREE.Color(1.8, 1.4, 0.6) };
const ballMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, emissive: 0x30384a }), 160);
ballMesh.castShadow = true; ballMesh.frustumCulled = false; ballMesh.count = 0; scene.add(ballMesh);
const m4 = new THREE.Matrix4(), q0 = new THREE.Quaternion(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3();

// aim arc while packing
const ARC_N = 36;
const arcGeo = new THREE.BufferGeometry(); arcGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ARC_N * 3), 3));
const arc = new THREE.Points(arcGeo, new THREE.PointsMaterial({ color: 0xf2ede4, size: 0.07, transparent: true, opacity: 0.75, depthWrite: false }));
arc.frustumCulled = false; arc.visible = false; scene.add(arc);
const landRing = new THREE.Mesh(new THREE.RingGeometry(0.35, 0.45, 32), new THREE.MeshBasicMaterial({ color: 0xf2ede4, transparent: true, opacity: 0.7, depthWrite: false }));
landRing.visible = false; scene.add(landRing);
const Z_AXIS = new THREE.Vector3(0, 0, 1);

// ---------------- characters ----------------
const STEP = MOBILE ? 0.026 : 0.02;
const santaData = loadSantaData(STEP);
const actors = new Map<string, Actor>();
const tips = createTips(document.getElementById('tip')!);
const walls = new Map<number, THREE.Object3D>();

// ---------------- game state ----------------
let session: Session | null = null;
let mode: 'menu' | 'play' | 'result' = 'menu';
let paused = false, acc = 0, lastKind: ModeKind = 'bots';
let lastSetup: { kind: ModeKind; map: string; skill: Skill; rule: Rule } = { kind: 'bots', map: 'plaza', skill: 'normal', rule: 'tdm' };
let tally: Tally | null = null;
let boardHeld = false;
addEventListener('keydown', (e) => { if (e.code === 'Tab') boardHeld = true; });
addEventListener('keyup', (e) => { if (e.code === 'Tab') boardHeld = false; });

async function startSession(make: () => Session, kind: ModeKind, mapId: string) {
  endSession();
  useArena(mapId);
  session = make(); lastKind = kind;
  const data = await santaData;
  for (const p of session.match.players) addActor(p, data);
  const me = session.match.get(session.meId)!;
  cam.land = session.match.map; cam.snap(me, me.yaw);
  tally = { hitsFull: 0, returns: 0, captures: 0, kos: 0, walls: 0, tackles: 0, win: false, raidWave: 0, target: 0, score: 0 };
  mode = 'play'; paused = false; acc = 0; tips.reset();
  showScreen(null); document.body.classList.add('playing');
  hud.setTouch(input.read(0).touch);
  $('keys').textContent = KEYS + (teamMatch(session) && session.match.rule === 'sack' ? ' · E 자루' : '') + ' · Tab 점수';
  if (!MOBILE) input.lock();
  audio.start(); audio.music(true);
  window.__session = session;
}
function addActor(p: Player, data: Awaited<typeof santaData>) {
  if (actors.has(p.id)) return;
  const looks = p.id === session?.meId ? profile.looks : p.looks ? { hat: p.looks[0], sweater: p.looks[1], scarf: p.looks[2] } : { hat: p.skin % 4, sweater: 0, scarf: (p.skin * 3) % 4 };
  actors.set(p.id, new Actor(scene, data, STEP, env, p.team, looks, MOBILE || quality() === 'low'));
}
function endSession() {
  if (session) session.dispose();
  session = null;
  for (const a of actors.values()) a.dispose(scene);
  actors.clear();
  for (const w of walls.values()) scene.remove(w);
  walls.clear();
  ballMesh.count = 0; arc.visible = false; landRing.visible = false;
  document.body.classList.remove('playing');
}

/** a team match under one of the two rules (not the raid or the range) */
const teamMatch = (s: Session) => s.kind === 'bots' || s.kind === 'quick';
const KEYS = 'WASD 이동 · 클릭 던지기(누르면 뭉치기) · R 모으기 · 우클릭 눈벽 · Shift 돌진';
/** what a rule asks of the players, in one line */
const goalText = (rule: Rule, toWin: number) => rule === 'tdm' ? `먼저 ${toWin}번 쓰러뜨리는 팀이 이겨요` : `상대 선물 자루를 ${toWin}번 가져오면 이겨요`;

// ---------------- input -> PlayerInput ----------------
let pendingEdges = { wall: false, dash: false, jump: false, drop: false };
function myInput(): PlayerInput {
  const s = session!, m = s.match, me = m.get(s.meId)!;
  const c = input.read(1 / 60);
  for (const k of ['wall', 'dash', 'jump', 'drop'] as const) if (c[k]) pendingEdges[k] = true;
  const [mx, mz] = cam.moveDir(c.x, c.y);
  const aim = cam.aim(m.obstacles(), m.players, me);
  // touch: hop up a knee-high ledge by walking into it (stairs need no jump)
  if (c.touch && me.ground && Math.hypot(mx, mz) > 0.5 && !pendingEdges.jump) {
    const l = Math.hypot(mx, mz), ahead = floorAt(m.obstacles(), me.x + mx / l * 0.6, me.z + mz / l * 0.6, me.y + 1.0 - RISE, 0.1);
    if (ahead > me.y + RISE && ahead < me.y + 1.0) pendingEdges.jump = true;
  }
  const inp: PlayerInput = { mx, mz, yaw: cam.yaw, aim: lock.lead(me) ?? aim.point, fire: c.fire, scoop: c.scoop, ...pendingEdges };
  return inp;
}

// ---------------- events -> sound, effects, HUD ----------------
let chargeRang = false;
/** my knock-outs: n since I last went down, chain = in quick succession */
const streak = { n: 0, chain: 0, last: -99 };
const esc = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const SNOW: number[][] = [[0.95, 0.97, 1.0], [0.85, 0.9, 1.0], [1, 1, 1]];
function onEvents(evs: GameEvent[]) {
  const s = session!, m = s.match, me = m.get(s.meId)!;
  for (const e of evs) {
    switch (e.e) {
      case 'throw': if (e.id === me.id) { audio.throw(); cam.kick = 1; } else if (near(e.ball, 14)) audio.throw(); break;
      case 'hit': {
        fx.burst([e.x, e.y, e.z], e.full ? 40 : 22, SNOW, e.full ? 6 : 4, 0.6, 9, 0.12);
        actors.get(e.id)?.hit(e.full);
        if (e.id === me.id) {
          hud.hurt(); cam.shake = e.full ? 0.9 : 0.5; audio.hit();
          const by = m.get(e.by); if (by) { let a = Math.atan2(by.x - me.x, by.z - me.z) - cam.yaw; a = Math.atan2(Math.sin(a), Math.cos(a)); hud.hitFrom(-a); }
        }
        else if (e.by === me.id) {
          hud.hitMark(false); audio.ring(e.full ? 3 : 1); if (e.full && tally) tally.hitsFull++;
          hud.pop([e.x, e.y + 0.3, e.z], String(e.dmg), e.full ? 'big' : '', camera);
          if (s.kind !== 'quick') acc -= e.full ? 0.07 : 0.035; // a short freeze sells the hit (not online)
        }
        else if (near(e, 16)) audio.hit();
        break;
      }
      case 'ko': {
        const v = m.get(e.id), by = m.get(e.by);
        if (v) fx.burst([v.x, v.y + 0.8, v.z], 60, SNOW, 7, 0.9, 7, 0.16);
        hud.feed(`${hud.name(by)} <span style="opacity:.6">쓰러뜨림</span> ${hud.name(v)}`);
        if (e.by === me.id && e.id !== me.id) {
          hud.hitMark(true); audio.boom(0.4); cam.punch = 1;
          if (v) hud.pop([v.x, v.y + 1.7, v.z], '쓰러뜨림', 'ko', camera);
          streak.n++; streak.chain = m.t - streak.last < 5 ? streak.chain + 1 : 1; streak.last = m.t;
          const chainWord = ['', '', '2연속', '3연속', '4연속', '싹쓸이'][Math.min(5, streak.chain)];
          hud.streak(streak.chain >= 2 ? `<b>${chainWord}</b> 쓰러뜨림` : streak.n >= 3 ? `연속 <b>${streak.n}</b>명 쓰러뜨림` : `${esc(v?.name ?? '')} 쓰러뜨림`);
          if (streak.chain >= 2) audio.fanfare();
        }
        if (e.id === me.id) { audio.fail(); streak.n = 0; streak.chain = 0; }
        break;
      }
      case 'splat': if (near(e, 25)) { fx.burst([e.x, e.y + 0.05, e.z], e.type === 'glitter' ? 50 : 10, e.type === 'glitter' ? [[2, 1.6, 0.6], [1.6, 0.6, 1.4], [0.8, 1.6, 2]] : SNOW, e.type === 'glitter' ? 6 : 2.5, 0.5, 8, 0.09); if (near(e, 12)) audio.splat(); } break;
      case 'wall': audio.wallUp(dist01(e.wall, 22)); fx.burst([e.wall.x, e.wall.y + 0.4, e.wall.z], 30, SNOW, 3, 0.6, 6, 0.14); break;
      case 'wallHit': break;
      case 'wallBreak': fx.burst([e.wall.x, e.wall.y + 0.6, e.wall.z], 50, SNOW, 4, 0.9, 8, 0.15); audio.wallBreak(dist01(e.wall, 24)); break;
      case 'pickup': {
        const p = m.get(e.id); hud.feed(`${hud.name(p)} <span style="opacity:.6">자루를 집음</span>`);
        if (e.team === me.team) { hud.msg('우리 자루를 빼앗겼어요<small>되찾으세요</small>', 2); audio.bell(330, 0.4); }
        else { hud.msg(e.id === me.id ? '자루를 들었어요<small>우리 진영으로 가져가세요</small>' : '우리 편이 자루를 들었어요', 2); audio.pickup(); }
        break;
      }
      case 'drop': hud.feed(`${hud.name(m.get(e.id))} <span style="opacity:.6">자루를 떨어뜨림</span>`); break;
      case 'return': if (e.team === me.team) { hud.msg('우리 자루를 되찾았어요', 1.6); audio.bell(660, 0.4); } else hud.feed('상대가 자루를 되찾음'); break;
      case 'capture': {
        const ours = e.team === me.team, home = m.map.home[e.team];
        hud.msg(ours ? '득점' : '실점', 2.4); if (ours) audio.capture(); else audio.fail();
        for (let i = 0; i < 4; i++) setTimeout(() => fx.firework([home.x + (Math.random() - 0.5) * 6, 6 + Math.random() * 4, home.z + (Math.random() - 0.5) * 6]), i * 180);
        hud.feed(`${hud.name(m.get(e.id))} <span style="opacity:.6">득점</span>`);
        break;
      }
      case 'tackle': if (e.id === me.id || e.by === me.id) { cam.shake = 0.7; audio.boom(0.3); } { const v = m.get(e.id)!; fx.burst([v.x, v.y + 0.6, v.z], 25, SNOW, 4, 0.6, 8, 0.12); } break;
      case 'dash': if (e.id === me.id) audio.dash(); break;
      case 'jump': if (e.id === me.id) audio.jump(); break;
      case 'land': if (e.id === me.id) audio.land(e.v); break;
      case 'scoop': if (e.id === me.id) { audio.scoop(); const p = me; fx.burst([p.x + Math.sin(p.face) * 0.4, p.y + 0.1, p.z + Math.cos(p.face) * 0.4], 4, SNOW, 1.2, 0.4, 5, 0.08); } break;
      case 'respawn': if (e.id === me.id) { const p = me; cam.snap(p, p.yaw); } break;
      case 'empty': if (e.id === me.id) hud.noSnow(); break;
      case 'wallNo': if (e.id === me.id) { hud.noWall(); audio.land(3); } break;
      case 'overtime': hud.msg(`연장전<small>먼저 ${m.rule === 'tdm' ? '쓰러뜨리는' : '득점하는'} 팀이 이겨요</small>`, 2.5); audio.bell(520, 0.5); break;
      case 'phase': if (e.phase === 'play') { hud.msg(teamMatch(s) ? `시작<small>${goalText(m.rule, m.toWin)}</small>` : '시작', teamMatch(s) ? 2.2 : 1); audio.bell(880, 0.5); } else if (e.phase === 'over') {
        const w = m.winner; hud.msg(w === -1 ? '무승부' : w === me.team ? '승리' : '패배', 3); if (w === me.team) audio.fanfare();
      } break;
    }
  }
}
const near = (p: { x: number; z: number }, r: number) => { const me = session && session.match.get(session.meId); return !me || Math.hypot(p.x - me.x, p.z - me.z) < r; };
// distance from the local player as 0 (here) .. 1 (r away or more), for sounds that fade with distance
const dist01 = (p: { x: number; z: number }, r: number) => { const me = session && session.match.get(session.meId); return me ? Math.min(1, Math.hypot(p.x - me.x, p.z - me.z) / r) : 0; };

// ---------------- the frame ----------------
const DT = 1 / 60;
let lastT = performance.now(), tSec = 0, lastCount = -1;
function frame(now?: number) {
  const realDt = Math.min(0.1, ((now ?? performance.now()) - lastT) / 1000); lastT = now ?? performance.now();
  tSec += realDt;
  if (!CAP) requestAnimationFrame(frame);
  // an online match keeps going behind the pause menu
  if (session && mode === 'play' && (!paused || session.kind === 'quick')) {
    acc += realDt;
    let steps = 0;
    while (acc >= DT && steps < 6) {
      const me = session.match.get(session.meId)!;
      const inp = paused ? { ...idleInput(), yaw: me.yaw } : myInput();
      session.step(DT, inp);
      pendingEdges = { wall: false, dash: false, jump: false, drop: false };
      onEvents(session.match.drain());
      acc -= DT; steps++;
    }
    if (steps >= 6) acc = 0;
    if (session.done()) showResults();
  }
  draw(realDt);
}

function draw(dt: number) {
  if (session) {
    const m = session.match, me = m.get(session.meId)!;
    // countdown
    if (m.phase === 'countdown' && m.phaseT <= R.countdown) { const n = Math.ceil(m.phaseT); if (n !== lastCount) { lastCount = n; hud.msg(String(n), 1.1); audio.bell(440, 0.3); } } else lastCount = -1;
    for (const p of m.players) {
      let a = actors.get(p.id);
      if (!a) { santaData.then((d) => addActor(p, d)); continue; }
      a.update(p, dt, m.t, p.id === me.id, true, camera.position.distanceTo(a.root.position));
    }
    for (const [id, a] of actors) if (!m.get(id)) { a.dispose(scene); actors.delete(id); }
    // camera
    const c = input.read(0);
    const helped = c.touch || c.pad;
    lock.update(helped && mode === 'play', cam, me, m.players, m.obstacles());
    if (helped) lock.steer(cam, me, dt, me.charge >= 0, c.pad ? 1 : 0.9);
    if (c.touch && me.alive && me.charge < 0) { const [mx, mz] = cam.moveDir(c.x, c.y); cam.follow(dt, mx, mz, c.idleLook); }
    if (me.charge >= R.chargeTime && !chargeRang) { chargeRang = true; audio.ring(2); } else if (me.charge < 0) chargeRang = false;
    cam.update(dt, me, m.obstacles(), me.charge >= 0);
    arena?.setView(me.alive ? me : null, camera.position);
    lock.draw(camera, me, mode === 'play' && m.phase === 'play');
    // balls
    let n = 0;
    for (const b of m.balls) {
      if (n >= ballMesh.instanceMatrix.count) break;
      s3.setScalar(b.r); m4.compose(v3.set(b.x, b.y, b.z), q0, s3); ballMesh.setMatrixAt(n, m4); ballMesh.setColorAt(n, BALL_COL[b.type]); n++;
      if (b.type === 'glitter' || b.type === 'ice') fx.trail([b.x, b.y, b.z], b.type === 'ice' ? [0.6, 0.9, 1.6] : [1.8, 1.3, 0.5], 1, 0.08);
    }
    ballMesh.count = n; ballMesh.instanceMatrix.needsUpdate = true; if (ballMesh.instanceColor) ballMesh.instanceColor.needsUpdate = true;
    // snow walls
    syncWalls(m.walls, m.t);
    // sacks on the ground (carried ones ride on the carrier's back)
    if (arena) for (let i = 0; i < 2; i++) {
      const s = m.sacks[i], o = arena.sacks[i];
      o.visible = !session.hud().free && m.rule === 'sack' && s.state !== 'carried';
      o.position.set(s.x, s.y, s.z);
    }
    drawArc(me, m);
    session.render?.(dt, m.t);
    // (only while playing: the results screen has the HUD put away)
    if (mode === 'play') {
      tips.update(m, me, input.read(0).touch, session.kind === 'bots' || session.kind === 'quick', hud.msgOn);
      hud.update(dt, m, me, camera, { board: boardHeld || m.phase === 'over', ...session.hud() });
    }
    input.setCarry(me.carrying !== -1);
    $('net').textContent = session.status ? session.status() : '';
  } else {
    // menu backdrop: a slow orbit over the arena
    if (!arena) useArena('plaza');
    const a = tSec * 0.05; camera.position.set(Math.sin(a) * 30, 14, Math.cos(a) * 30); camera.lookAt(0, 1.5, 0);
    arena?.setView(null, camera.position);
  }
  arena?.update(dt, tSec);
  sky.update(tSec, camera, 0);
  const meP = session ? session.match.get(session.meId) : null;
  fxP.pos = meP ? [meP.x, meP.y, meP.z] : [0, -50, 0]; fxP.vel = meP ? [meP.vx, meP.vy, meP.vz] : [0, 0, 0];
  fxP.ground = !!meP?.ground; fxP.sliding = !!meP && session.match.t < meP.dashUntil;
  fx.update(dt, tSec, fxP, fxInfo); fxInfo.events.length = 0;
  audio.update(0, false, false, 0);
  composer.render();
}

const fxP = { pos: [0, -50, 0], vel: [0, 0, 0], ground: false, sliding: false, ice: false, climb: false, grapple: null };
const fxInfo = { events: [] as unknown[], onStep: () => audio.step(5, false) };
/** the height arena.makeWall() models a snow wall at (it is stretched to the wall's real height) */
const WALL_MESH_H = 1.25;
function syncWalls(list: Wall[], t: number) {
  const live = new Set<number>();
  for (const w of list) {
    live.add(w.id);
    let o = walls.get(w.id);
    if (!o && arena) { o = arena.makeWall(); o.position.set(w.x, w.y, w.z); o.rotation.y = w.yaw; scene.add(o); walls.set(w.id, o); }
    if (!o || !arena) continue;
    const grow = Math.min(1, (t - w.born) / 0.18), melt = Math.min(1, Math.max(0, (w.until - t) / 2));
    o.scale.set(1, Math.max(0.05, grow * melt) * (w.o.h - w.y) / WALL_MESH_H, 1); // on a slope the wall is taller at its low end
    arena.setWallDamage(o, w.hp / R.wallHp);
  }
  for (const [id, o] of walls) if (!live.has(id)) { scene.remove(o); walls.delete(id); }
}

function drawArc(me: Player, m: typeof session.match) {
  if (me.charge < 0 || !me.alive) { arc.visible = false; landRing.visible = false; return; }
  const def = BALLS[me.ball], c = Math.min(1, me.charge / R.chargeTime);
  const v = def.speed[0] + (def.speed[1] - def.speed[0]) * c;
  const fx0 = Math.sin(me.yaw), fz0 = Math.cos(me.yaw);
  const o = [me.x + fx0 * 0.45 - fz0 * 0.25, me.y + R.hand, me.z + fz0 * 0.45 + fx0 * 0.25];
  const aim = lock.lead(me) ?? cam.aim(m.obstacles(), m.players, me).point;
  const vel = launch(o, aim, v, def.g);
  const pos = arcGeo.attributes.position as THREE.BufferAttribute;
  let x = o[0], y = o[1], z = o[2], vx = vel[0], vy = vel[1], vz = vel[2], last = 0;
  const obs = m.obstacles();
  for (let i = 0; i < ARC_N; i++) {
    pos.setXYZ(i, x, y, z); last = i;
    const h = 0.035; const nx = x + vx * h, ny = y + vy * h, nz = z + vz * h; vy -= def.g * h;
    const g = groundAt(m.map, nx, nz);
    if (ny <= g || segment(obs, x, y, z, nx, ny, nz) < 1) { x = nx; y = Math.max(g, ny); z = nz; break; }
    x = nx; y = ny; z = nz;
  }
  for (let i = last + 1; i < ARC_N; i++) pos.setXYZ(i, x, y, z);
  pos.needsUpdate = true; arc.visible = true;
  // the ring lies on whatever the ball lands on: flat on a top, tilted with the slope on a hill
  const e = 0.3, g0 = groundAt(m.map, x, z), onHill = y - g0 < 0.02;
  v3.set(onHill ? groundAt(m.map, x - e, z) - groundAt(m.map, x + e, z) : 0, 2 * e, onHill ? groundAt(m.map, x, z - e) - groundAt(m.map, x, z + e) : 0).normalize();
  landRing.quaternion.setFromUnitVectors(Z_AXIS, v3);
  landRing.position.set(x, y, z).addScaledVector(v3, 0.03); landRing.visible = true;
  (landRing.material as THREE.MeshBasicMaterial).color.set(c >= 1 ? 0xe0b44a : 0xf2ede4);
}

// ---------------- screens ----------------
const SCREENS = ['scrTitle', 'scrSetup', 'scrPause', 'scrResult', 'scrSet', 'scrStyle', 'scrRank'];
let settingsFrom = 'scrTitle';
function showScreen(id: string | null) { for (const s of SCREENS) $(s).classList.toggle('on', s === id); }
function refreshTitle() {
  const lv = levelOf(profile.xp);
  $('tLevel').textContent = `레벨 ${lv.level}`; $('tXp').style.width = `${(lv.into / lv.need) * 100}%`;
  $('missions').innerHTML = profile.missions.map((m) => { const d = missionText(m); return `<div class="${m.done ? 'done' : ''}"><span>${d.text}</span><span>${Math.min(m.have, d.need)}/${d.need}</span></div>`; }).join('');
}
function toTitle() { endSession(); mode = 'menu'; input.unlock(); audio.music(false); refreshTitle(); showScreen('scrTitle'); }

// match setup
const SKILLS: [Skill, string][] = [['easy', '쉬움'], ['normal', '보통'], ['hard', '어려움']];
const MAP_LIST: [string, string][] = [['plaza', '트리 광장'], ['lake', '얼음 호수']];
const RULE_LIST: [Rule, string][] = [['tdm', RULES.tdm.name], ['sack', RULES.sack.name]];
const clock = (sec: number) => `${Math.floor(sec / 60)}분${sec % 60 ? ` ${sec % 60}초` : ''}`;
let setupKind: ModeKind = 'bots';
function opts(el: HTMLElement, list: [string, string, boolean?][], sel: string, on: (v: string) => void) {
  el.innerHTML = list.map(([v, t, dis]) => `<button class="opt ${v === sel ? 'sel' : ''}" data-v="${v}" ${dis ? 'disabled' : ''}>${t}</button>`).join('');
  el.querySelectorAll<HTMLButtonElement>('.opt').forEach((b) => b.onclick = () => { on(b.dataset.v); });
}
function openSetup(kind: ModeKind) {
  setupKind = kind;
  $('setupTitle').textContent = { bots: '봇 대전', quick: '빠른 대전', raid: '크람푸스 습격', target: '사격 도전' }[kind];
  $<HTMLInputElement>('nameIn').value = profile.name;
  $('setupSkill').style.display = kind === 'bots' || kind === 'raid' ? '' : 'none';
  $('setupMap').style.display = kind === 'bots' ? '' : 'none';
  $('setupRule').style.display = kind === 'bots' || kind === 'quick' ? '' : 'none';
  $('goStart').textContent = kind === 'quick' ? '상대 찾기' : '시작';
  const draw = () => {
    // online rooms all play one rule for now; against bots the player picks
    const rule = kind === 'quick' ? 'tdm' : lastSetup.rule;
    // (one rule only: no choice to show, just what it is)
    $('optRule').style.display = kind === 'quick' ? 'none' : '';
    if (kind !== 'quick') opts($('optRule'), RULE_LIST, rule, (v) => { lastSetup.rule = v as Rule; draw(); });
    $('ruleDesc').textContent = `${kind === 'quick' ? RULES[rule].name + ' · ' : ''}${goalText(rule, RULES[rule].toWin)} · ${clock(RULES[rule].time)}`;
    opts($('optSkill'), SKILLS, lastSetup.skill, (v) => { lastSetup.skill = v as Skill; draw(); });
    opts($('optMap'), MAP_LIST, lastSetup.map, (v) => { lastSetup.map = v; draw(); });
    const lv = levelOf(profile.xp).level;
    opts($('optBall'), (Object.keys(BALLS) as BallType[]).map((b) => [b, ballUnlocked(b, lv) ? BALLS[b].name : `레벨 ${BALLS[b].level}`, !ballUnlocked(b, lv)]), profile.ball, (v) => { profile.ball = v as BallType; saveProfile(profile); draw(); });
    $('ballDesc').textContent = BALLS[profile.ball].desc;
  };
  draw();
  showScreen('scrSetup');
}
function launchSetup() {
  const name = $<HTMLInputElement>('nameIn').value.trim().slice(0, 10) || profile.name;
  profile.name = name; saveProfile(profile);
  lastSetup.kind = setupKind;
  runMode(setupKind);
}
let joining = false;
function runMode(kind: ModeKind) {
  const { map, skill, rule } = lastSetup;
  if (kind === 'quick') {
    if (joining) return;
    joining = true; const btn = $<HTMLButtonElement>('goStart'), was = btn.textContent;
    btn.textContent = '방 찾는 중'; btn.disabled = true;
    const l = profile.looks;
    import('./net/room.ts').then(({ joinQuick }) => joinQuick(profile.name, profile.ball, [l.hat, l.sweater, l.scarf])).catch(() => null).then((got) => {
      joining = false; btn.textContent = was; btn.disabled = false;
      if (got) startSession(() => got.session, 'quick', got.mapId);
      else {
        startSession(() => new Versus({ map, rule: 'tdm', skill: 'normal', name: profile.name, ball: profile.ball }), 'bots', map);
        hud.msg('서버에 연결하지 못했어요<small>봇과 대전합니다</small>', 3);
      }
    });
  } else if (kind === 'bots') {
    startSession(() => new Versus({ map, rule, skill, name: profile.name, ball: profile.ball }), kind, map);
  } else if (kind === 'raid') {
    import('./modes/raid.ts').then(({ Raid }) => startSession(() => new Raid({ skill, name: profile.name, ball: profile.ball, scene, fx, audio, hud }), 'raid', 'square'));
  } else if (kind === 'target') {
    import('./modes/target.ts').then(({ Target }) => startSession(() => new Target({ name: profile.name, ball: profile.ball, scene, fx, audio, hud }), 'target', 'square'));
  }
}

function showResults() {
  if (!session || mode !== 'play') return;
  const r = session.result(), m = session.match;
  mode = 'result'; input.unlock();
  // the in-game HUD (table, scores, bars, markers, tips, messages) is not left standing behind the results
  document.body.classList.remove('playing'); $('board').classList.remove('on'); hud.clearMsg(); tips.reset();
  const t = { ...r.tally, hitsFull: tally?.hitsFull || 0 };
  const reward = applyGame(profile, t);
  import('./game/board.ts').then(({ board }) => {
    if (session.kind === 'target') board.submit('target', t.target, profile.name);
    else if (session.kind === 'raid') board.submit('raid', t.raidWave, profile.name);
    else if (t.win) board.submit('wins', session.kind === 'quick' ? 3 : lastSetup.skill === 'hard' ? 2 : lastSetup.skill === 'normal' ? 1 : 0, profile.name);
  });
  $('resHead').textContent = r.head;
  const mvp = m.mvp();
  $('resMvp').innerHTML = (r.sub ? `<div>${r.sub}</div>` : '') + (r.table && mvp ? `MVP ${mvp.name} · ${mvp.score}점` : '');
  $('resTable').outerHTML = r.table ? scoreTable(m, session.meId).replace('<table class="st">', '<table class="st" id="resTable">') : '<table class="st" id="resTable"></table>';
  const lv = levelOf(profile.xp);
  $('resLevel').textContent = `레벨 ${lv.level}`; $('resXp').style.width = `${(lv.into / lv.need) * 100}%`; $('resGain').textContent = `+${reward.xp}`;
  const un = reward.unlocks.map((u) => u.kind === 'ball' ? BALLS[u.ball].name : `${{ hat: '모자', sweater: '스웨터', scarf: '목도리' }[u.kind]} ${COSMETICS[u.kind][u.index]?.name ?? ''}`);
  $('resUnlock').textContent = [reward.to > reward.from ? `레벨 ${reward.to} 달성` : '', un.length ? `새로 열림: ${un.join(', ')}` : '', reward.missions.length ? `임무 완료: ${reward.missions.join(', ')}` : ''].filter(Boolean).join(' · ');
  showScreen('scrResult');
}

function openPause() { if (mode !== 'play') return; paused = true; input.unlock(); showScreen('scrPause'); }
function resume() { paused = false; showScreen(null); if (!MOBILE) input.lock(); }
input.onMenu = () => { if (mode === 'play') { if (paused) resume(); else openPause(); } };
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && mode === 'play' && !paused && !MOBILE) openPause(); });
renderer.domElement.addEventListener('click', () => { if (mode === 'play' && !paused && !MOBILE) input.lock(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { openPause(); audio.suspend(true); } else audio.suspend(false); });

$('mBots').onclick = () => openSetup('bots');
$('mQuick').onclick = () => openSetup('quick');
$('mRaid').onclick = () => openSetup('raid');
$('mTarget').onclick = () => openSetup('target');
$('goStart').onclick = launchSetup;
$('goBack').onclick = () => showScreen('scrTitle');
$('pResume').onclick = resume;
$('pQuit').onclick = toTitle;
$('pSet').onclick = () => { settingsFrom = 'scrPause'; openSettings(); };
$('mSet').onclick = () => { settingsFrom = 'scrTitle'; openSettings(); };
$('resAgain').onclick = () => runMode(lastKind);
$('resMenu').onclick = toTitle;
$('setBack').onclick = () => showScreen(settingsFrom);
$('mStyle').onclick = openStyle;
$('styleBack').onclick = () => { refreshTitle(); showScreen('scrTitle'); };
$('mRank').onclick = openRank;
$('rankBack').onclick = () => showScreen('scrTitle');

function openSettings() {
  const s = profile.settings;
  const sens = $<HTMLInputElement>('sSens'), vol = $<HTMLInputElement>('sVol'), mus = $<HTMLInputElement>('sMus');
  sens.value = String(s.sens); vol.value = String(s.vol); mus.value = String(s.music);
  sens.oninput = () => { s.sens = +sens.value; applySettings(); saveProfile(profile); };
  vol.oninput = () => { s.vol = +vol.value; applySettings(); saveProfile(profile); };
  mus.oninput = () => { s.music = +mus.value; applySettings(); saveProfile(profile); };
  const inv = $('sInv'); const drawInv = () => { inv.textContent = s.invert ? '상하 반전 켬' : '상하 반전 끔'; inv.classList.toggle('sel', s.invert); };
  inv.onclick = () => { s.invert = !s.invert; drawInv(); applySettings(); saveProfile(profile); }; drawInv();
  const q = () => opts($('optQual'), [['auto', '자동'], ['high', '높음'], ['low', '낮음']], s.quality, (v) => { s.quality = v as typeof s.quality; saveProfile(profile); q(); $('optQual').insertAdjacentHTML('afterend', ''); });
  q();
  showScreen('scrSet');
}
function openStyle() {
  const lv = levelOf(profile.xp).level;
  const kinds: ['hat' | 'sweater' | 'scarf', string][] = [['hat', '모자'], ['sweater', '스웨터'], ['scarf', '목도리']];
  const draw = () => {
    $('styleBody').innerHTML = kinds.map(([k, t]) => `<div class="lab">${t}</div><div class="row" id="st_${k}"></div>`).join('') + `<div class="note">레벨이 오르면 하나씩 열려요. 지금 레벨 ${lv}</div>`;
    for (const [k] of kinds) {
      const open = unlockedLooks(lv, k);
      opts($('st_' + k), COSMETICS[k].map((c: { name: string }, i: number): [string, string, boolean] => [String(i), open.includes(i) ? c.name : '잠김', !open.includes(i)]), String(profile.looks[k]), (v) => { profile.looks[k] = +v; saveProfile(profile); draw(); });
    }
  };
  draw(); showScreen('scrStyle');
}
async function openRank() {
  showScreen('scrRank');
  const { board } = await import('./game/board.ts');
  const tabs: [string, string][] = [['wins', '대전 승점'], ['target', '사격 도전'], ['raid', '크람푸스 습격']];
  let sel = 'wins';
  const draw = async () => {
    opts($('optBoard'), tabs, sel, (v) => { sel = v; draw(); });
    $('rankTable').innerHTML = '<tr><td>불러오는 중</td></tr>';
    const { rows, online } = await board.top(sel as 'wins' | 'target' | 'raid', profile);
    $('rankTable').innerHTML = rows.length ? rows.map((r) => `<tr class="${r.me ? 'me' : ''}"><td>${r.rank}. ${r.name.replace(/[<>&]/g, '')}</td><td>${r.value}</td></tr>`).join('') : '<tr><td>아직 기록이 없어요</td></tr>';
    $('rankNote').textContent = online ? '이번 주 순위' : '서버에 연결하지 못해 이 기기 기록만 보여요';
  };
  draw();
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight);
});

// boot: the arena is ready at once; Santas arrive from the worker
$('tSub').textContent = `${TEAM}대${TEAM} 눈싸움. ${RULES.tdm.name}와 ${RULES.sack.name}.`;
$('mQuickSub').textContent = `온라인 ${RULES.tdm.name}, 빈자리는 봇`;
useArena('plaza');
refreshTitle();
santaData.then(() => $('loading').classList.add('off'));
window.__start = (kind: ModeKind = 'bots', map = 'plaza', skill: Skill = 'normal', rule: Rule = 'tdm') => { lastSetup = { kind, map, skill, rule }; runMode(kind); };
window.__frame = (n = 1, dt = 1 / 60) => { for (let i = 0; i < n; i++) { const now = performance.now(); lastT = now - dt * 1000; frame(now); } };
window.__cam = cam; window.__lock = lock; window.__results = showResults; window.__input = input; window.__renderer = renderer; window.__scene = scene;
if (!CAP) requestAnimationFrame(frame);
