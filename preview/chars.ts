// Character preview: ?scene=teams|hats|sweaters|scarves|poses|plates|perf  (screenshots via Playwright, window.__ready)
import * as THREE from 'three';
import { scene, camera, env, renderer, loadMeshData } from './chars_base.ts';
import { buildPlushSanta } from '../src/santa/santa2.ts';
import { sdfBone, CUP, HEAD_DROP } from '../src/santa/sdfSanta.ts';
import { createAnimator, GROUND_Y } from '../src/santa/anim.ts';
import type { Animator } from '../src/santa/anim.ts';
import { DANCES } from '../src/hunt/dance.ts';
import { attachCosmetics, makeNameplate, makeHeldSnowball, attachToHand, makeSackOnBack, setTeam, optimizeSanta, furLod, makeStunStars, COSMETICS, CHAR_SCALE } from '../src/render/characters.ts';

const q = new URLSearchParams(location.search);
const SCENE = q.get('scene') || 'teams', STEP = +(q.get('step') || 0.02), SHELLS = +(q.get('shells') || 14);
const out: any = {};
const W = innerWidth, H = innerHeight;

function tiles(n: number, cols: number, draw: (i: number, cam: THREE.PerspectiveCamera) => void) {
  const rows = Math.ceil(n / cols), tw = Math.floor(W / cols), th = Math.floor(H / rows);
  const cam = new THREE.PerspectiveCamera(32, tw / th, 0.05, 200);
  renderer.setScissorTest(true); renderer.autoClear = true;
  for (let i = 0; i < n; i++) {
    const c = i % cols, r = Math.floor(i / cols);
    renderer.setViewport(c * tw, H - (r + 1) * th, tw, th); renderer.setScissor(c * tw, H - (r + 1) * th, tw, th);
    draw(i, cam);
    renderer.render(scene, cam);
  }
  renderer.setScissorTest(false);
}
function label(texts: string[], cols: number) {
  const rows = Math.ceil(texts.length / cols);
  texts.forEach((t, i) => {
    const d = document.createElement('div');
    d.textContent = t;
    Object.assign(d.style, { position: 'fixed', left: (i % cols) * (W / cols) + 8 + 'px', top: Math.floor(i / cols) * (H / rows) + 6 + 'px', color: '#fff', font: '14px sans-serif', textShadow: '0 1px 2px #000' });
    document.body.appendChild(d);
  });
}
function mk(data, team: 0 | 1 = 0, opt = true) {
  const s = buildPlushSanta(STEP, env, 'rest', data);
  if (opt) optimizeSanta(s);
  s.scale.setScalar(CHAR_SCALE); s.position.y = -GROUND_Y * CHAR_SCALE;
  s.userData.rig.base.castShadow = true;
  s.userData.rig.setShells(SHELLS);
  setTeam(s, team);
  scene.add(s);
  return s;
}
const frame = (cam: THREE.PerspectiveCamera, yaw: number, dist = 3.2, y = 0.75, ty = 0.68, cx = 0) => {
  cam.position.set(cx + Math.sin(yaw) * dist, y, Math.cos(yaw) * dist); cam.lookAt(cx, ty, 0);
};
function run(a: Animator, secs: number, dt = 1 / 60) { for (let t = 0; t < secs; t += dt) a.update(dt); }

(async () => {
  const t0 = performance.now();
  const data = await loadMeshData(STEP, 'rest');
  out.worker = Math.round(performance.now() - t0); out.stats = data.stats;

  if (SCENE === 'teams') {
    const a = mk(data, 0), b = mk(data, 1);
    a.position.x = -0.45; b.position.x = 0.45;
    const aa = createAnimator(a), ab = createAnimator(b); run(aa, 1); run(ab, 1);
    tiles(2, 2, (i, cam) => { frame(cam, i ? Math.PI : 0, 3.6, 0.9, 0.62); });
    label(['front: team 0 (red) / team 1 (green)', 'back'], 2);
  }
  if (SCENE === 'hats' || SCENE === 'sweaters' || SCENE === 'scarves') {
    const s = mk(data, (+(q.get('team') || 0)) as 0 | 1), a = createAnimator(s); run(a, 1);
    const kind = SCENE === 'hats' ? 'hat' : SCENE === 'sweaters' ? 'sweater' : 'scarf';
    const list = COSMETICS[kind], views = SCENE === 'hats' ? 3 : SCENE === 'scarves' ? 2 : 1;
    const n = list.length * views, cols = views === 3 ? 6 : views === 2 ? 4 : 3;
    const yaw = +(q.get('yaw') || 0.5);
    tiles(n, cols, (i, cam) => {
      const ci = Math.floor(i / views), v = i % views;
      attachCosmetics(s, { [kind]: ci });
      run(a, 0.05);
      frame(cam, v === 2 ? Math.PI / 2 : v ? Math.PI + 0.6 : yaw, +(q.get('dist') || (SCENE === 'hats' ? 2.5 : 2.6)), +(q.get('cy') || 0.9), +(q.get('ty') || (SCENE === 'hats' ? 0.86 : 0.62)));
    });
    label(Array.from({ length: n }, (_, i) => `${Math.floor(i / views)} ${list[Math.floor(i / views)].name}${views > 1 ? ['', ' (back)', ' (side)'][i % views] : ''}`), cols);
  }
  if (SCENE === 'dance') {
    // a baked dance through its clip: ?clip= index, ?view=front|side, 12 frames
    const clip = DANCES[+(q.get('clip') || 0)], s = mk(data, 0), a = createAnimator(s), n = 12;
    const yaw = q.get('view') === 'side' ? Math.PI / 2 : q.get('view') === 'back' ? Math.PI : 0.3;
    tiles(n, 6, (i, cam) => {
      a.reset(); run(a, 0.3); a.setDance(clip); run(a, 0.4 + (i / n) * clip.dur);
      frame(cam, yaw, 3.2, 0.9, 0.62);
    });
    label(Array.from({ length: n }, (_, i) => `${clip.id} ${(0.4 + (i / n) * clip.dur).toFixed(2)}s`), 6);
  }
  if (SCENE === 'live') {
    // one santa dancing live: pick a dance from the list (or with the arrow keys), ?pre= narrows the list
    const s = mk(data, 0), a = createAnimator(s), pre = q.get('pre') || '', list = DANCES.filter((c) => c.id.startsWith(pre));
    let cur = 0, yaw = 0.3;
    const side = document.createElement('div');
    Object.assign(side.style, { position: 'fixed', right: '0', top: '0', bottom: '0', width: '240px', overflow: 'auto', background: '#1c2333ee', font: '14px system-ui, sans-serif', color: '#eef', padding: '8px' });
    const pick = (i: number) => { cur = (i + list.length) % list.length; a.setDance(list[cur]); [...side.children].forEach((el, k) => ((el as HTMLElement).style.background = k === cur ? '#c8463c' : '')); };
    list.forEach((c, i) => { const b = document.createElement('div'); b.textContent = `${i + 1}. ${c.id.replace(/^mx-/, '')} (${c.dur.toFixed(1)}s)`; Object.assign(b.style, { padding: '5px 8px', borderRadius: '5px', cursor: 'pointer' }); b.onclick = () => pick(i); side.append(b); });
    document.body.append(side);
    addEventListener('keydown', (e) => { if (e.key === 'ArrowDown') pick(cur + 1); if (e.key === 'ArrowUp') pick(cur - 1); if (e.key === 'ArrowLeft') yaw -= 0.4; if (e.key === 'ArrowRight') yaw += 0.4; });
    a.reset(); run(a, 0.3); pick(0);
    renderer.setViewport(0, 0, innerWidth - 240, innerHeight); camera.aspect = (innerWidth - 240) / innerHeight; camera.updateProjectionMatrix();
    let last = performance.now();
    const loop = (now: number) => { const dt = Math.min(0.05, (now - last) / 1000); last = now; a.update(dt); yaw += dt * 0.15; frame(camera, yaw, 3.6, 1.1, 0.6); renderer.render(scene, camera); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }
  if (SCENE === 'dances') {
    // every dance at one moment (?t= seconds into it), one tile each, to compare them side by side
    // ?pre= only the clips whose id starts with it
    const t = +(q.get('t') || 0.5), s = mk(data, 0), a = createAnimator(s), cols = +(q.get('cols') || 5), pre = q.get('pre') || '';
    const yaw = q.get('view') === 'side' ? Math.PI / 2 : 0.3, list = DANCES.filter((c) => c.id.startsWith(pre));
    tiles(list.length, cols, (i, cam) => { a.reset(); run(a, 0.3); a.setDance(list[i]); run(a, 0.4 + t); frame(cam, yaw, 3.4, 1.0, 0.62); });
    label(list.map((c) => c.id.replace(/^mx-/, '')), cols);
  }
  if (SCENE === 'hatsmotion') {
    // hats in motion: run / throw / jump (front 3/4 and side), to check they follow the head without clipping
    const s = mk(data, 0), a = createAnimator(s);
    const hats = [1, 2, 3, 4, 5], poses: [string, () => void][] = [
      ['run', () => { a.setSpeed(2.7); run(a, 1.2); }],
      ['throw', () => { a.setCharge(1); run(a, 1); a.setCharge(0); a.throw(); run(a, 0.1); }],
      ['jump', () => { a.setSpeed(2.2); run(a, 0.6); a.jump(); run(a, 0.32); }],
      ['run (side)', () => { a.setSpeed(2.7); run(a, 1.35); }],
    ];
    tiles(hats.length * poses.length, hats.length, (i, cam) => {
      const h = hats[i % hats.length], pi = Math.floor(i / hats.length);
      attachCosmetics(s, { hat: h });
      a.reset(); a.setSpeed(0); a.setCharge(0); run(a, 0.01); a.reset();
      poses[pi][1]();
      frame(cam, pi === 3 ? Math.PI / 2 : pi === 1 ? -0.5 : 0.5, 2.6, 0.95, 0.72 + (pi === 2 ? 0.12 : 0));
    });
    label(Array.from({ length: hats.length * poses.length }, (_, i) => `${COSMETICS.hat[hats[i % hats.length]].name} / ${poses[Math.floor(i / hats.length)][0]}`), hats.length);
  }
  if (SCENE === 'sweatersdist') {
    // every sweater on both teams as seen in play: camera 2.1 m up, ?dist= metres away (default 10), ?back=1 from behind
    const dist = +(q.get('dist') || 10), back = q.get('back') === '1', n = COSMETICS.sweater.length;
    for (let i = 0; i < n * 2; i++) {
      const team = (i < n ? 0 : 1) as 0 | 1, s = mk(data, team);
      s.position.x = (i - (2 * n - 1) / 2) * 1.15 + (i < n ? -0.5 : 0.5); s.rotation.y = back ? Math.PI : 0;
      attachCosmetics(s, { sweater: i % n });
      const a = createAnimator(s); run(a, 0.6 + (i % 3) * 0.2);
      furLod(s, dist);
    }
    camera.fov = 60; camera.aspect = W / H; camera.updateProjectionMatrix();
    camera.position.set(0, 2.1, dist); camera.lookAt(0, 0.7, 0);
    renderer.render(scene, camera);
  }
  if (SCENE === 'poses') {
    const s = mk(data, +(q.get('team') || 0) as 0 | 1), a = createAnimator(s);
    attachCosmetics(s, { hat: +(q.get('hat') || 0), scarf: +(q.get('scarf') || 0), sweater: +(q.get('sweater') || 0) });
    const ball = makeHeldSnowball(); attachToHand(s, ball);
    const stars = makeStunStars(s);
    const view = q.get('view') || 'front';
    const yaw = view === 'front' ? 0.35 : view === 'side' ? -Math.PI / 2 : view === 'back' ? Math.PI - 0.5 : +view;
    type Shot = [string, () => void];
    const shots: Shot[] = [
      ['idle', () => run(a, 1)],
      ['charge 0.5', () => { a.setCharge(0.5); run(a, 1); }],
      ['charge 1', () => { a.setCharge(1); run(a, 1); }],
      ['throw +0.05', () => { a.setCharge(1); run(a, 1); a.setCharge(0); a.throw(); run(a, 0.05); }],
      ['throw +0.1', () => { a.setCharge(1); run(a, 1); a.setCharge(0); a.throw(); run(a, 0.1); }],
      ['throw +0.18', () => { a.setCharge(1); run(a, 1); a.setCharge(0); a.throw(); run(a, 0.18); }],
      ['throw +0.35', () => { a.setCharge(1); run(a, 1); a.setCharge(0); a.throw(); run(a, 0.35); }],
      ['quick throw +0.1', () => { run(a, 0.5); a.throw(); run(a, 0.1); }],
      ['charge 1 + run', () => { a.setSpeed(2.2); a.setCharge(1); run(a, 1.13); }],
      ['scoop', () => { a.setScoop(true); run(a, 1); }],
      ['scoop +0.4', () => { a.setScoop(true); run(a, 1.4); }],
      ['stun', () => { a.setStun(true); run(a, 1.2); }],
      ['stun +0.4', () => { a.setStun(true); run(a, 1.6); }],
      ['wave', () => { a.wave(true); run(a, 1.1); }],
      ['walk', () => { a.setSpeed(1); run(a, 1.2); }],
      ['run', () => { a.setSpeed(2.7); run(a, 1.2); }],
    ];
    const cols = 4;
    tiles(shots.length, cols, (i, cam) => {
      a.reset(); a.setSpeed(0); a.setCharge(0); a.setScoop(false); a.setStun(false); a.stopWave(); run(a, 0.01);
      a.reset();
      shots[i][1]();
      stars.update(0.016, a.state.stunS > 0.5);
      ball.visible = a.state.chargeS > 0.05 || (a.state.throwT >= 0 && a.state.throwT < 0.1);
      frame(cam, yaw, +(q.get('dist') || 2.3), 0.75, 0.55);
    });
    label(shots.map((s) => s[0] + ' / ' + view), cols);
  }
  if (SCENE === 'plates') {
    const dist = +(q.get('dist') || 20);
    const names = ['눈사람킬러', 'RudolphFan', '산타클로스123', '호호호'];
    const hp = [3, 2, 1, 0];
    for (let i = 0; i < 4; i++) {
      const root = new THREE.Group(); root.position.set((i - 1.5) * 2.2, 0, -dist + (i % 2) * 1.5); scene.add(root);
      const s = mk(data, (i % 2) as 0 | 1); s.position.y = -GROUND_Y * CHAR_SCALE; root.add(s);
      attachCosmetics(s, { hat: i + 1, scarf: i % 5 });
      const a = createAnimator(s); run(a, 0.5);
      const p = makeNameplate(); p.obj.position.y = 1.85; root.add(p.obj); p.set(names[i], (i % 2) as 0 | 1, hp[i], 3);
      furLod(s, dist);
    }
    camera.fov = 60; camera.aspect = W / H; camera.updateProjectionMatrix();
    camera.position.set(0, 2.2, 3); camera.lookAt(0, 1.2, -dist);
    renderer.render(scene, camera);
  }
  if (SCENE === 'carry') {
    const s1 = mk(data, 0), s2 = mk(data, 1);
    s1.position.x = -0.5; s2.position.x = 0.5;
    const sk1 = makeSackOnBack(1), sk2 = makeSackOnBack(0); s1.add(sk1); s2.add(sk2);
    const b2 = makeHeldSnowball(); attachToHand(s2, b2);
    const a1 = createAnimator(s1), a2 = createAnimator(s2);
    a1.setSpeed(2.2); a2.setCharge(1);
    run(a1, 1.1); run(a2, 1.1);
    tiles(3, 3, (i, cam) => { frame(cam, [0.5, Math.PI - 0.4, -Math.PI / 2][i], 3.6, 1.0, 0.62); });
    label(['carrying (red, run) / green charging', 'back', 'side'], 3);
  }
  if (SCENE === 'climb') {
    // ledge climb at a few points along the way, side and front 3/4 (?view=yaw for one more angle)
    const s = mk(data, 0), a = createAnimator(s);
    const ks = (q.get('ks') || '0,0.15,0.3,0.45,0.6,0.75,0.9,1').split(',').map(Number);
    const yaws = [-Math.PI / 2, +(q.get('view') || 0.6)];
    tiles(ks.length * 2, ks.length, (i, cam) => {
      a.reset(); run(a, 0.3);
      const k = ks[i % ks.length];
      a.setClimb(0); run(a, 0.25); for (let u = 0; u <= k; u += 1 / 40) { a.setClimb(u); a.update(1 / 60); }
      if (k >= 1) { a.setClimb(null); run(a, 0.05); }
      frame(cam, yaws[Math.floor(i / ks.length)], 3.4, 1.0, 0.7);
    });
    label(ks.flatMap((k) => [`k ${k}`]).concat(ks.map((k) => `k ${k} front`)), ks.length);
  }
  if (SCENE === 'perf') {
    const opt = q.get('opt') !== '0';
    const list: THREE.Group[] = [], anims: Animator[] = [];
    const tb = performance.now();
    for (let i = 0; i < 6; i++) {
      const s = mk(data, (i % 2) as 0 | 1, opt);
      s.position.set((i % 3 - 1) * 1.2, -GROUND_Y * CHAR_SCALE, Math.floor(i / 3) * -1.5);
      attachCosmetics(s, { hat: i, sweater: i, scarf: i % 5 });
      list.push(s); anims.push(createAnimator(s));
    }
    out.build6 = Math.round(performance.now() - tb);
    for (const a of anims) run(a, 0.3);
    camera.fov = 50; camera.aspect = W / H; camera.updateProjectionMatrix();
    camera.position.set(0, 1.6, 5); camera.lookAt(0, 0.6, -0.7);
    renderer.info.autoReset = false; renderer.info.reset();
    renderer.render(scene, camera);
    out.calls = renderer.info.render.calls; out.tris = renderer.info.render.triangles;
    // one Santa alone, no shadows: own draw calls
    const solo = list[0]; for (const s of list) s.visible = s === solo;
    renderer.shadowMap.enabled = false; scene.traverse((o) => { if ((o as THREE.Mesh).isMesh && !list.some((s) => s === o || s.getObjectById(o.id))) o.visible = false; });
    renderer.info.reset(); renderer.render(scene, camera);
    out.soloCalls = renderer.info.render.calls; out.soloTris = renderer.info.render.triangles;
    const geos = new Set(), mats = new Set();
    for (const s of list) s.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { geos.add(m.geometry); mats.add(m.material); } });
    out.uniqueGeos = geos.size; out.uniqueMats = mats.size;
    out.gpuGeos = renderer.info.memory.geometries;
    for (const s of list) s.visible = true;
    renderer.shadowMap.enabled = true;
  }
  if (SCENE === 'clear') {
    // arm clearance against the head (incl. hat, beard), the ear cups and the torso over the new poses
    const s = buildPlushSanta(STEP, env, 'rest', data); scene.add(s);
    const rig = s.userData.rig, B = rig.bones, Rp = rig.restPos, a = createAnimator(s);
    const V = (v: number[]) => new THREE.Vector3(v[0], v[1], v[2]);
    const samples: [string, THREE.Vector3, number][] = []; // [bone, bind point, radius]
    for (const sd of ['R', 'L']) {
      const sg = sd === 'L' ? 1 : -1;
      const sh = V(Rp['upperArm' + sd]), el = V(Rp['foreArm' + sd]), wr = V(Rp['hand' + sd]);
      for (let i = 0; i <= 3; i++) samples.push(['upperArm' + sd, sh.clone().lerp(el, 0.55 + i * 0.15), 0.245]);
      for (let i = 0; i <= 4; i++) samples.push(['foreArm' + sd, el.clone().lerp(wr, i / 4), 0.235]);
      for (let k = 0; k < 8; k++) { const an = k / 8 * Math.PI * 2; samples.push(['foreArm' + sd, wr.clone().add(new THREE.Vector3(0, Math.cos(an) * 0.2, Math.sin(an) * 0.2)), 0.12]); }
      samples.push(['hand' + sd, wr.clone().add(new THREE.Vector3(sg * 0.1, 0.03, 0.02)), 0.13]);
      samples.push(['hand' + sd, wr.clone().add(new THREE.Vector3(sg * 0.27, 0.0, 0.05)), 0.08]);
      if (sd === 'R') samples.push(['handR', wr.clone().add(new THREE.Vector3(-0.17, -0.2, 0.16)), 0.33]); // held snowball
    }
    const inv = new THREE.Matrix4(), w = new THREE.Vector3(), p = new THREE.Vector3();
    const CS = CUP.scale, CUPX = CUP.inner + 0.108 * CS;
    function check(tag: string) {
      s.updateMatrixWorld(true);
      const best: Record<string, { d: number; what: string }> = {};
      for (const [bone, bp, r] of samples) {
        if (tag.startsWith('wave') && bone.endsWith('L')) continue;
        w.copy(bp).sub(V(Rp[bone])).applyMatrix4(B[bone].matrixWorld);
        const isBall = r > 0.3;
        if (isBall && !tag.startsWith('charge')) continue;
        // head
        p.copy(w).applyMatrix4(inv.copy(B.head.matrixWorld).invert()).add(V(Rp.head));
        const dh = sdfBone('head', p.x, p.y, p.z) - r;
        // cups (neutral head frame)
        const nx = p.x, ny = p.y + HEAD_DROP, nz = p.z;
        let dc = 1e9;
        for (const sg of [-1, 1]) {
          const ax = sg * nx - (CUPX + 0.015), rad = Math.hypot(ny - CUP.y, nz - CUP.z);
          dc = Math.min(dc, Math.max(Math.abs(ax) - 0.16, rad - 0.345) - r);
        }
        // torso (spine frame) and hem (hips frame)
        p.copy(w).applyMatrix4(inv.copy(B.spine.matrixWorld).invert()).add(V(Rp.spine));
        const dt_ = sdfBone('torso', p.x, p.y, p.z) - r;
        p.copy(w).applyMatrix4(inv.copy(B.hips.matrixWorld).invert()).add(V(Rp.hips));
        const dhm = sdfBone('hips', p.x, p.y, p.z) - r;
        const shoulder = bone.startsWith('upperArm') && bp.distanceTo(V(Rp[bone])) < 0.12; // the sleeve root is part of the body
        for (const [d, what] of [[dh, 'head'], [dc, 'cup'], [shoulder ? 1e9 : dt_, 'torso'], [dhm, 'hem']] as [number, string][])
          if (!best[what] || d < best[what].d) best[what] = { d, what: `${bone}${isBall ? '(ball)' : ''}` };
      }
      return best;
    }
    const res: Record<string, string> = {};
    const worst = (tag: string, setup: () => void, dur: number, from = 0) => {
      a.reset(); setup(); run(a, from);
      const m: Record<string, { d: number; what: string; t: number }> = {};
      for (let t = 0; t <= dur; t += 1 / 60) { a.update(1 / 60); const c = check(tag); for (const k in c) if (!m[k] || c[k].d < m[k].d) m[k] = { ...c[k], t }; }
      res[tag] = Object.entries(m).map(([k, v]) => `${k} ${v.d.toFixed(3)} ${v.what}@${v.t.toFixed(2)}`).join(' | ');
    };
    worst('idle', () => {}, 1);
    worst('charge', () => a.setCharge(1), 1.2);
    worst('throw', () => { a.setCharge(1); run(a, 1); a.setCharge(0); a.throw(); }, 0.8);
    worst('quick throw', () => { a.throw(); }, 0.8);
    worst('charge+run', () => { a.setCharge(1); a.setSpeed(2.7); }, 2);
    worst('throw+run', () => { a.setSpeed(2.7); a.setCharge(1); run(a, 1); a.setCharge(0); a.throw(); }, 0.8);
    worst('scoop', () => a.setScoop(true), 2.5);
    worst('stun', () => a.setStun(true), 3);
    const climbRes: Record<string, { d: number; what: string; k: number }> = {};
    a.reset(); run(a, 0.3);
    for (let k = 0; k <= 1; k += 1 / 60) { a.setClimb(k); a.update(1 / 60); const c = check('climb'); for (const n in c) if (!climbRes[n] || c[n].d < climbRes[n].d) climbRes[n] = { ...c[n], k }; }
    res.climb = Object.entries(climbRes).map(([n, v]) => `${n} ${v.d.toFixed(3)} ${v.what}@k${v.k.toFixed(2)}`).join(' | ');
    worst('wave (ref)', () => a.wave(true), 2);
    worst('run (ref)', () => a.setSpeed(2.7), 2);
    out.clearance = res;
  }
  (window as any).__out = out; (window as any).__ready = true;
})();
