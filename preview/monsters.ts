// Krampus + imp preview: ?scene=krampus|imps|lineup
import * as THREE from 'three';
import { scene, renderer } from './chars_base.ts';
import { makeGiantKrampus, makeImp } from '../src/render/krampus.ts';
const q = new URLSearchParams(location.search), SCENE = q.get('scene') || 'krampus';
const W = innerWidth, H = innerHeight, out: any = {};
function tiles(n: number, cols: number, draw: (i: number, cam: THREE.PerspectiveCamera) => void) {
  const rows = Math.ceil(n / cols), tw = Math.floor(W / cols), th = Math.floor(H / rows);
  const cam = new THREE.PerspectiveCamera(35, tw / th, 0.05, 200);
  renderer.setScissorTest(true);
  for (let i = 0; i < n; i++) {
    const c = i % cols, r = Math.floor(i / cols);
    renderer.setViewport(c * tw, H - (r + 1) * th, tw, th); renderer.setScissor(c * tw, H - (r + 1) * th, tw, th);
    draw(i, cam); renderer.render(scene, cam);
  }
  renderer.setScissorTest(false);
}
function label(texts: string[], cols: number) {
  const rows = Math.ceil(texts.length / cols);
  texts.forEach((t, i) => { const d = document.createElement('div'); d.textContent = t; Object.assign(d.style, { position: 'fixed', left: (i % cols) * (W / cols) + 8 + 'px', top: Math.floor(i / cols) * (H / rows) + 6 + 'px', color: '#fff', font: '14px sans-serif', textShadow: '0 1px 2px #000' }); document.body.appendChild(d); });
}
const frame = (cam: THREE.PerspectiveCamera, yaw: number, dist: number, y: number, ty: number) => { cam.position.set(Math.sin(yaw) * dist, y, Math.cos(yaw) * dist); cam.lookAt(0, ty, 0); };
if (SCENE === 'krampus') {
  const tk = performance.now(); const k = makeGiantKrampus(); scene.add(k.group); out.buildMs = Math.round(performance.now() - tk);
  type St = { moving: number; throwing: number; hurt: number; down: number };
  const Z: St = { moving: 0, throwing: 0, hurt: 0, down: 0 };
  const sim = (secs: number, f: (t: number) => Partial<St>) => { for (let t = 0; t < secs; t += 1 / 60) k.update(1 / 60, t, { ...Z, ...f(t) }); };
  const shots: [string, () => void, number][] = [
    ['idle', () => sim(1, () => ({})), 0.5],
    ['back (sack)', () => sim(1, () => ({})), Math.PI - 0.5],
    ['walk', () => sim(1.3, () => ({ moving: 1 })), 0.9],
    ['walk side', () => sim(2.4, () => ({ moving: 1 })), Math.PI / 2],
    ['throw 0.1', () => sim(0.07, (t) => ({ throwing: t / 0.7 })), 1.2],
    ['throw 0.2', () => sim(0.14, (t) => ({ throwing: t / 0.7 })), 1.2],
    ['throw 0.35', () => sim(0.245, (t) => ({ throwing: t / 0.7 })), 1.2],
    ['hurt +0.08', () => { sim(0.5, () => ({})); sim(0.08, () => ({ hurt: 1 })); }, 0.5],
    ['down 0.3', () => sim(0.36, (t) => ({ down: t / 1.2 })), 0.7],
    ['down 0.6', () => sim(0.72, (t) => ({ down: t / 1.2 })), 0.7],
    ['down 1', () => sim(1.5, (t) => ({ down: Math.min(1, t / 1.2) })), 0.7],
    ['down 1 back', () => sim(1.5, (t) => ({ down: Math.min(1, t / 1.2) })), Math.PI - 0.6],
  ];
  const cols = 4;
  tiles(shots.length, cols, (i, cam) => { shots[i][1](); frame(cam, shots[i][2], 9.5, 2.6, 2.0); });
  label(shots.map((s) => s[0]), cols);
  out.calls = renderer.info.render.calls; out.tris = renderer.info.render.triangles;
  const mats = new Set(); k.group.traverse((o: any) => { if (o.isMesh || o.isSprite) mats.add(o.uuid); }); out.objects = mats.size;
}
if (SCENE === 'khero') {
  // close-ups: 3/4 front hero, face, side, back 3/4. ?pose=idle|walk|down|throw|hurt
  const k = makeGiantKrampus(); scene.add(k.group);
  const pose = q.get('pose') || 'idle', Z = { moving: 0, throwing: 0, hurt: 0, down: 0 };
  const dur = +(q.get('t') || 1);
  for (let t = 0; t < dur; t += 1 / 60) k.update(1 / 60, t, { ...Z, moving: pose === 'walk' ? 1 : 0, down: pose === 'down' ? Math.min(1, t / 1.2) : 0, throwing: pose === 'throw' ? t / 0.7 : 0, hurt: pose === 'hurt' && t > dur - 0.1 ? 1 : 0 });
  const views: [number, number, number, number][] = [[0.6, 8.6, 2.4, 2.1], [0.45, 4.2, 2.9, 2.85], [Math.PI / 2, 9, 2.2, 2.0], [Math.PI - 0.6, 9, 2.6, 2.1]];
  tiles(4, 2, (i, cam) => frame(cam, ...views[i]));
  label(['hero 3/4', 'face', 'side', 'back 3/4'], 2);
  out.calls = renderer.info.render.calls; out.tris = renderer.info.render.triangles;
}
if (SCENE === 'imps') {
  const imps = [0, 1, 2, 3].map(() => makeImp());
  imps.forEach((m, i) => { m.group.position.x = (i - 1.5) * 1.1; scene.add(m.group); });
  const states = [{ moving: 0, carrying: false, hurt: 0 }, { moving: 1, carrying: false, hurt: 0 }, { moving: 1, carrying: true, hurt: 0 }, { moving: 0, carrying: false, hurt: 1 }];
  for (let t = 0; t < 1; t += 1 / 60) imps.forEach((m, i) => m.update(1 / 60, t, i === 3 ? { ...states[i], hurt: t > 0.92 ? 1 : 0 } : states[i]));
  tiles(2, 1, (i, cam) => { frame(cam, i ? Math.PI - 0.5 : 0.35, 3.7, 0.9, 0.5); });
  label(['imps: idle / run / carrying / hurt', 'back'], 1);
  out.calls = renderer.info.render.calls; out.tris = renderer.info.render.triangles;
}
if (SCENE === 'mperf') {
  const count = (o: THREE.Object3D) => { let tris = 0, calls = 0; o.traverse((m: any) => { if ((m.isMesh || m.isSprite) && m.visible) { calls++; const g = m.geometry; if (m.isMesh) tris += ((g.index ? g.index.count : g.attributes.position.count) / 3) * (g.instanceCount || 1); } }); return { calls, tris }; };
  const k = makeGiantKrampus(); scene.add(k.group); out.krampus = count(k.group);
  const im = makeImp(); im.group.position.x = 3; scene.add(im.group); out.imp = count(im.group);
  const cam = new THREE.PerspectiveCamera(40, W / H, 0.1, 100); cam.position.set(2, 2.4, 10); cam.lookAt(1, 1.8, 0);
  renderer.render(scene, cam); out.frame = { calls: renderer.info.render.calls, tris: renderer.info.render.triangles };
  const t0 = performance.now(); for (let i = 0; i < 200; i++) k.update(1 / 60, i / 60, { moving: 1, throwing: 0, hurt: 0, down: 0 }); out.updateMs = (performance.now() - t0) / 200;
}
if (SCENE === 'lineup') {
  // scale check: Krampus, imps (normal + big) and a 1.34 m reference post (the Santa height)
  const k = makeGiantKrampus(); k.group.position.x = -1.5; scene.add(k.group);
  for (let t = 0; t < 1; t += 1 / 60) k.update(1 / 60, t, { moving: 0, throwing: 0, hurt: 0, down: 0 });
  const a = makeImp(), b = makeImp(); a.group.position.set(1.2, 0, 0.5); b.group.position.set(2.4, 0, 0.5); b.group.scale.setScalar(1.45); scene.add(a.group, b.group);
  a.update(0.016, 0, { moving: 0, carrying: true, hurt: 0 }); for (let t = 0; t < 1; t += 1 / 60) { a.update(1 / 60, t, { moving: 0, carrying: true, hurt: 0 }); b.update(1 / 60, t, { moving: 0, carrying: false, hurt: 0 }); }
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.34), new THREE.MeshStandardMaterial({ color: 0xff3030 })); post.position.set(0.4, 0.67, 0.5); scene.add(post);
  const cam = new THREE.PerspectiveCamera(40, W / H, 0.1, 100); cam.position.set(0.5, 2.2, 9); cam.lookAt(0.5, 1.8, 0);
  renderer.render(scene, cam);
}
(window as any).__out = out; (window as any).__ready = true;
