// Mina's house on screen. The house itself (walls, furniture, the tree, the yard, the neighbours) is modelled and
// lit in Blender (tools/house) and arrives baked: see baked.ts. Built here: what changes during the mission (the gift,
// Mina's stocking, cookies and milk, the squeaky toys), the bulbs and lit windows, glass, sky, falling snow, and the
// realtime lights that only the moving things (Santa, the dog, Mina) are lit by.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Level } from './level.ts';
import { FLOOR2 } from './level.ts';
import { GB, PAT, T, patterned, glowMat, halo } from './gb.ts';
import { loadBaked, glowGeometry, type Baked } from './baked.ts';

const F = FLOOR2;

export interface HouseView {
  root: THREE.Group;
  time: { value: number };
  /** things that change during the mission */
  props: { gift: THREE.Object3D; stocking: THREE.Object3D; stockingFull: THREE.Object3D; cookies: THREE.Object3D; milk: THREE.Object3D; squeakers: Map<string, THREE.Object3D> };
  /** where the moon light comes from */
  moon: THREE.DirectionalLight;
  /** resolves once the baked house is in */
  ready: Promise<void>;
  baked: Baked | null;
  update(t: number, dt: number): void;
}

export function buildHouse(lv: Level, opts: { mobile: boolean; shadows: boolean }): HouseView {
  const root = new THREE.Group();
  const time = { value: 0 };
  const creak = { r: lv.creaky.map((c) => new THREE.Vector4(c.x0, c.z0, c.x1, c.z1)), y: lv.creaky.map((c) => c.y) };
  while (creak.r.length < 3) { creak.r.push(new THREE.Vector4()); creak.y.push(-99); }
  const mats = {
    std: patterned({}, creak),
    glass: new THREE.MeshStandardMaterial({ color: 0x6f8fb8, transparent: true, opacity: 0.12, roughness: 0.05, metalness: 0.2, depthWrite: false }),
    glow: glowMat(time),
  };

  let baked: Baked | null = null;
  const view = {} as HouseView;
  const ready = loadBaked(import.meta.env.BASE_URL + 'house/', { mobile: opts.mobile, creak }).then((b) => {
    baked = b; view.baked = b;
    root.add(b.group);
    const g = new GB(); glowGeometry(b.meta, g);
    const m = new THREE.Mesh(g.build(), mats.glow); m.name = 'bulbs'; root.add(m);
  });

  // coffee table: plate of cookies and a glass of milk (separate objects: they change)
  const cookies = new THREE.Group(), milk = new THREE.Group();
  {
    const P = new GB();
    P.geo(new THREE.CylinderGeometry(0.13, 0.1, 0.015, 20), T(0, 0.008, 0), 0xf0ece4, PAT.paint);
    for (let i = 0; i < 5; i++) P.geo(new THREE.CylinderGeometry(0.04, 0.04, 0.012, 12), T(Math.cos(i * 1.3) * 0.06, 0.02 + i * 0.004, Math.sin(i * 1.3) * 0.06, 0, 1, 1, 1, 0.1 * i, 0.08), 0xb07a40, PAT.carpet);
    const m = new THREE.Mesh(P.build(), mats.std); cookies.add(m); cookies.position.set(-4.5, 0.42, 0.18); m.castShadow = false;
    const Mg = new GB();
    Mg.geo(new THREE.CylinderGeometry(0.035, 0.03, 0.12, 14), T(0, 0.06, 0), 0xf4f4f0, PAT.paint);
    const mm = new THREE.Mesh(Mg.build(), mats.std); milk.add(mm); milk.position.set(-4.62, 0.42, -0.22);
    root.add(cookies, milk);
  }
  // our present (shows once it is left under the tree)
  const gift = new THREE.Group();
  {
    const P = new GB();
    P.geo(new RoundedBoxGeometry(0.5, 0.42, 0.42, 2, 0.02), T(0, 0.21, 0), 0x9a1a22, PAT.fabric);
    P.geo(new THREE.BoxGeometry(0.51, 0.43, 0.06), T(0, 0.21, 0), 0xc8a050, PAT.fabric);
    P.geo(new THREE.BoxGeometry(0.06, 0.43, 0.43), T(0, 0.21, 0), 0xc8a050, PAT.fabric);
    for (const s of [-1, 1]) P.geo(new THREE.TorusGeometry(0.06, 0.02, 6, 14), T(s * 0.06, 0.46, 0, 0, 1.4, 1, 0.5, 0, s * 0.5), 0xc8a050, PAT.fabric);
    gift.add(new THREE.Mesh(P.build(), mats.std)); gift.position.set(-4.85, 0, 3.25); gift.rotation.y = 0.25; gift.visible = false;
    root.add(gift);
  }
  // Mina's stocking on the footboard: empty, then full
  const stocking = new THREE.Group(), stockingFull = new THREE.Group();
  {
    const mk = (full: boolean) => {
      const P = new GB(), k = full ? 1.25 : 1;
      P.geo(new RoundedBoxGeometry(0.16 * k, 0.36, 0.12 * k, 2, 0.05), T(0, -0.18, 0), 0xb02a3a, PAT.knit);
      P.geo(new RoundedBoxGeometry(0.24, 0.12 * k, 0.12 * k, 2, 0.05), T(0.05, -0.38, 0), 0xb02a3a, PAT.knit);
      P.geo(new RoundedBoxGeometry(0.19 * k, 0.08, 0.14 * k, 2, 0.03), T(0, 0.02, 0), 0xf0ece4, PAT.knit);
      if (full) {
        P.geo(new THREE.CylinderGeometry(0.012, 0.012, 0.22, 8), T(-0.03, 0.12, 0, 0, 1, 1, 1, 0, 0.15), 0xe8e0e0, PAT.paint);   // candy cane
        P.geo(new THREE.TorusGeometry(0.035, 0.012, 6, 10, Math.PI), T(-0.05, 0.23, 0, 0, 1, 1, 1, 0, 0.15), 0xc02a2a, PAT.paint);
        P.geo(new RoundedBoxGeometry(0.08, 0.08, 0.08, 2, 0.01), T(0.04, 0.09, 0.01, 0.4), 0x3a6aa0, PAT.paint);
      }
      return new THREE.Mesh(P.build(), mats.std);
    };
    stocking.add(mk(false)); stockingFull.add(mk(true));
    for (const s of [stocking, stockingFull]) { s.position.set(-5.55, F + 0.66, -2.68); root.add(s); }
    stockingFull.visible = false;
  }

  // glass panes (drawn last)
  {
    const g = new GB();
    for (const o of lv.map.obstacles) if (o.kind === 'box' && o.tag === 'glass') g.box(o.x - o.hw, o.x + o.hw, o.y0, o.h, o.z - 0.01, o.z + 0.01, 0xffffff, 0, (s) => (s === 'pz' || s === 'nz' ? [0xffffff, 0] : null));
    const m = new THREE.Mesh(g.build(), mats.glass); m.renderOrder = 5; root.add(m);
  }

  // ---------------------------------------------------------------- toys on the floor (they squeak)
  const squeakers = new Map<string, THREE.Object3D>();
  for (const q of lv.squeakers) {
    const P = new GB();
    if (q.kind === 'duck') {
      P.geo(new THREE.SphereGeometry(0.075, 14, 10), T(0, 0.06, 0, 0, 1.2, 0.8, 1), 0xf0c020, PAT.paint);
      P.geo(new THREE.SphereGeometry(0.045, 12, 10), T(0.06, 0.13, 0), 0xf0c020, PAT.paint);
      P.geo(new THREE.ConeGeometry(0.018, 0.04, 8), T(0.11, 0.125, 0, 0, 1, 1, 1, 0, -Math.PI / 2), 0xe06a20, PAT.paint);
    } else if (q.kind === 'blocks') {
      const cs = [0xc03030, 0x3060c0, 0xe0b030, 0x30a050];
      for (let i = 0; i < 4; i++) P.geo(new RoundedBoxGeometry(0.08, 0.08, 0.08, 1, 0.008), T(Math.cos(i * 1.9) * 0.09, 0.04 + (i === 3 ? 0.08 : 0), Math.sin(i * 1.9) * 0.09, i * 0.7), cs[i], PAT.paint);
    } else {
      P.geo(new THREE.SphereGeometry(0.035, 12, 10), T(0, 0.035, 0), 0xd8b040, PAT.paint);
      P.geo(new THREE.TorusGeometry(0.025, 0.006, 6, 12), T(0.03, 0.035, 0, 0, 1, 1, 1, 0, 0), 0xb02a2a, PAT.fabric);
    }
    const m = new THREE.Mesh(P.build(), mats.std); m.castShadow = true;
    const o = new THREE.Group(); o.add(m); o.position.set(q.x, q.y + 0.002, q.z); o.rotation.y = q.x * 3.1;
    root.add(o); squeakers.set(q.id, o);
  }

  // ---------------------------------------------------------------- lights
  const hemi = new THREE.HemisphereLight(0x6a7ab0, 0x3a2c20, 1.25); root.add(hemi);
  const moon = new THREE.DirectionalLight(0xa8bcff, 2.2);
  moon.position.set(-2, 16, -18); moon.target.position.set(0, 0, 0); root.add(moon, moon.target);
  void opts.shadows;   // the house's shadows are in the bake; actors get blob shadows
  const point = (l: Level['lights'][number], k: number, dist: number) => {
    const p = new THREE.PointLight(l.color, k, dist, 1.6); p.position.set(l.x, l.y, l.z); root.add(p); return p;
  };
  const byKind = (k: string) => lv.lights.filter((l) => l.kind === k);
  const treeL = point(byKind('tree')[0], 9, 7.5);
  const fireL = point(byKind('fire')[0], 2.2, 4.0); fireL.position.set(-6.1, 0.35, 0);
  const nightL = point(byKind('night')[0], 3.2, 4.2);
  const fridgeL = null;
  // halos
  const porch = new THREE.PointLight(0xffc080, 6, 9, 1.6); porch.position.set(2.36, 1.95, 5.4); root.add(porch);
  const h0 = halo(0xffc080, 1.2, 0.6); h0.position.set(2.36, 1.95, 5.2); root.add(h0);
  const h1 = halo(0xffb070, 1.6, 0.25); h1.position.set(-5.3, 1.5, 3.6); root.add(h1);
  const h2 = halo(0xffc090, 0.45, 0.7); h2.position.set(-6.56, F + 0.62, -1.1); root.add(h2);
  const h3 = halo(0xff6020, 0.9, 0.5); h3.position.set(-6.4, 0.2, 0); root.add(h3);
  const moonS = halo(0xdde6ff, 6, 0.9); moonS.position.set(-12, 30, -48); root.add(moonS);
  const moonDisc = new THREE.Mesh(new THREE.CircleGeometry(1.6, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(1.6, 1.6, 1.7), toneMapped: false }));
  moonDisc.position.copy(moonS.position); moonDisc.lookAt(0, 0, 0); root.add(moonDisc);
  // stars
  {
    const n = 600, p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, e = 0.12 + Math.random() * 1.3, r = 90;
      p[i * 3] = Math.cos(a) * Math.cos(e) * r; p[i * 3 + 1] = Math.sin(e) * r; p[i * 3 + 2] = Math.sin(a) * Math.cos(e) * r;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    root.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xc8d4ff, size: 1.6, sizeAttenuation: false, fog: false })));
  }
  // falling snow outside (a box of flakes around the house, never inside)
  const flakes = (() => {
    const n = opts.mobile ? 900 : 2200, p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      let x = 0, z = 0;
      do { x = (Math.random() - 0.5) * 40; z = (Math.random() - 0.5) * 34; } while (Math.abs(x) < 7.6 && Math.abs(z) < 5.6);
      p[i * 3] = x; p[i * 3 + 1] = Math.random() * 14; p[i * 3 + 2] = z;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const pts = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xe8eeff, size: 0.05, transparent: true, opacity: 0.85, depthWrite: false }));
    root.add(pts); return pts;
  })();

  return Object.assign(view, {
    root, time, moon, ready, baked,
    props: { gift, stocking, stockingFull, cookies, milk, squeakers },
    update(t: number, dt: number) {
      time.value = t;
      if (baked) baked.uniforms.uFire.value.w = Math.sin(t * 7.3) * 0.09 + Math.sin(t * 13.1) * 0.06 + Math.sin(t * 2.1) * 0.08;
      // the fire's coals breathe, the tree glow shimmers
      fireL.intensity = 2.0 + Math.sin(t * 7.3) * 0.3 + Math.sin(t * 13.1) * 0.2 + Math.sin(t * 2.1) * 0.25;
      h3.material.opacity = 0.4 + Math.sin(t * 5.7) * 0.08;
      treeL.intensity = 9 + Math.sin(t * 1.7) * 0.6;
      void nightL; void fridgeL;
      const P = flakes.geometry.attributes.position as THREE.BufferAttribute, a = P.array as Float32Array;
      for (let i = 0; i < P.count; i++) {
        a[i * 3 + 1] -= dt * (0.6 + (i % 7) * 0.08);
        a[i * 3] += Math.sin(t * 0.7 + i) * dt * 0.15;
        if (a[i * 3 + 1] < 0) a[i * 3 + 1] += 14;
      }
      P.needsUpdate = true;
    },
  });
}
