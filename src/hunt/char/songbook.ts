// The carol songbook a kid opens to start a carol: red felt covers, cream pages with a hand-drawn staff, a gold ribbon
// and a sprig of holly. Built once; every kid gets a clone (geometry, materials and the page texture are shared, so
// they are never disposed per kid). Sizes are in the kid body's own units (the body is scaled to KID_HEIGHT).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { KidRig } from './kid.ts';

let tpl: THREE.Group | null = null;

function pageTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 320;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f6ecd4'; g.fillRect(0, 0, 256, 320);
  // paper speckle so the page is not flat plastic
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(150,110,60,${Math.random() * 0.06})`; g.fillRect(Math.random() * 256, Math.random() * 320, 2, 2); }
  g.strokeStyle = '#6b4a2e'; g.lineWidth = 3; g.lineCap = 'round';
  for (let s = 0; s < 3; s++) for (let l = 0; l < 5; l++) { const y = 50 + s * 95 + l * 10; g.beginPath(); g.moveTo(22, y + Math.sin(l) * 1.5); g.lineTo(234, y - Math.sin(l + 1) * 1.5); g.stroke(); }
  g.fillStyle = '#4a2f1c';
  for (let s = 0; s < 3; s++) for (let n = 0; n < 5; n++) {
    const x = 45 + n * 40, y = 50 + s * 95 + ((n * 7 + s * 3) % 5) * 7;
    g.beginPath(); g.ellipse(x, y + 4, 8, 6, -0.4, 0, Math.PI * 2); g.fill();
    g.fillRect(x + 6, y - 26, 3, 30);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

function build(): THREE.Group {
  const felt = new THREE.MeshStandardMaterial({ color: 0xc23a2e, roughness: 0.95 });
  const pageSide = new THREE.MeshStandardMaterial({ color: 0xf1e4c6, roughness: 0.9 });
  const page = new THREE.MeshStandardMaterial({ map: pageTexture(), roughness: 0.85 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xe0b245, roughness: 0.35, metalness: 0.6 });
  const leaf = new THREE.MeshStandardMaterial({ color: 0x2f7a3a, roughness: 0.8 });
  const berry = new THREE.MeshStandardMaterial({ color: 0xd8262a, roughness: 0.3 });
  const W = 0.24, H = 0.32, cover = new RoundedBoxGeometry(W, H, 0.03, 2, 0.012), stack = new RoundedBoxGeometry(W - 0.02, H - 0.025, 0.035, 2, 0.008);
  const face = new THREE.PlaneGeometry(W - 0.03, H - 0.035);
  const g = new THREE.Group(); g.name = 'songbook';
  for (const k of [-1, 1]) { // two halves open in a shallow V, spine along y
    const half = new THREE.Group(); half.rotation.y = k * 0.22;
    const c = new THREE.Mesh(cover, felt); c.position.set(k * W / 2, 0, 0); half.add(c);
    const p = new THREE.Mesh(stack, pageSide); p.position.set(k * (W / 2 - 0.004), 0, 0.03); half.add(p);
    const f = new THREE.Mesh(face, page); f.position.set(k * (W / 2 - 0.004), 0, 0.0485); half.add(f);
    g.add(half);
  }
  const ribbon = new THREE.Mesh(new RoundedBoxGeometry(0.03, 0.2, 0.006, 1, 0.002), gold); ribbon.position.set(0.01, -0.22, 0.04); ribbon.rotation.z = 0.15; g.add(ribbon);
  // holly on the top corner of the cover
  const lg = new THREE.SphereGeometry(0.04, 10, 6).scale(1, 0.5, 0.3);
  for (const a of [-0.6, 0.7]) { const l = new THREE.Mesh(lg, leaf); l.position.set(-0.17 + Math.cos(a) * 0.035, 0.13 + Math.sin(a) * 0.02, 0.06); l.rotation.z = a; g.add(l); }
  const bg = new THREE.SphereGeometry(0.018, 10, 8);
  for (const [x, y] of [[-0.175, 0.14], [-0.155, 0.125], [-0.185, 0.12]]) { const b = new THREE.Mesh(bg, berry); b.position.set(x, y, 0.07); g.add(b); }
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = false; });
  return g;
}

/** add a (hidden) songbook in front of the kid's chest; show it while the kid sings */
export function attachSongbook(rig: KidRig): THREE.Object3D {
  if (!tpl) tpl = build();
  const b = tpl.clone(true);
  b.position.set(0.36, 0.6, 0.52); b.rotation.set(-0.65, -0.4, 0.1); b.scale.setScalar(1.6); // in the left mitt, pages turned up toward the face
  b.visible = false; rig.body.add(b);
  return b;
}
