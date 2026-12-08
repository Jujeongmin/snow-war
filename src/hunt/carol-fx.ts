// What a carol looks like: every santa in range does a "ho ho" (lean back, belly bounce, sway to the beat side) and a
// music note floats up from its head. A real santa who misses the beat does it late and small, and its note comes out
// sour: blue-grey, crooked, with a wobble. Notes come from a fixed pool (textures shared, one material per pooled
// sprite for its own fade), so a carol allocates nothing.
import * as THREE from 'three';

const HOHO_SEC = 0.5;
export interface Hoho { t: number; side: number; sour: boolean }

/** start a ho-ho on a santa. side = -1 / 1 (alternate per beat), sour = off the beat */
export function hoho(side: number, sour: boolean): Hoho { return { t: 0, side, sour }; }

/** advance one ho-ho and pose the santa's body group on top of its rest pose (baseY). Returns false once finished
 *  (the body is back at rest). Runs after the bone animator: it only moves the body group, never the bones. */
export function poseHoho(h: Hoho, body: THREE.Object3D, baseY: number, dt: number): boolean {
  h.t += dt / HOHO_SEC;
  const u = Math.min(1, h.t), k = h.sour ? 0.45 : 1;
  const hump = Math.sin(u * Math.PI), bob = Math.abs(Math.sin(u * Math.PI * 2)); // two little "ho"s inside one beat
  body.position.y = baseY + (0.05 * hump + 0.035 * bob) * k;
  body.rotation.x = -0.22 * hump * k; // lean back, belly out
  body.rotation.z = h.side * 0.13 * hump * k + (h.sour ? 0.12 * Math.sin(u * Math.PI * 3) * hump : 0);
  if (u >= 1) { body.position.y = baseY; body.rotation.x = 0; body.rotation.z = 0; return false; }
  return true;
}

function noteTexture(sour: boolean) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.translate(64, 64); if (sour) g.rotate(-0.35);
  const fill = sour ? '#8aa0c8' : '#ffd35a', edge = sour ? '#2b3550' : '#5a3a10';
  g.font = '900 104px "Segoe UI Symbol", "Apple Symbols", serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineJoin = 'round'; g.lineWidth = 12; g.strokeStyle = edge; g.strokeText(sour ? '♪' : '♫', 0, 4);
  g.fillStyle = fill; g.fillText(sour ? '♪' : '♫', 0, 4);
  if (sour) { g.font = '900 44px sans-serif'; g.lineWidth = 8; g.strokeText('?', 34, -34); g.fillStyle = '#dfe6f5'; g.fillText('?', 34, -34); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

interface Note { s: THREE.Sprite; m: THREE.SpriteMaterial; t: number; x: number; y: number; z: number; drift: number; sour: boolean }

/** floating notes over singing santas */
export class Notes {
  private readonly pool: Note[] = [];
  private readonly tex: [THREE.Texture, THREE.Texture];
  constructor(scene: THREE.Scene, size = 40) {
    this.tex = [noteTexture(false), noteTexture(true)];
    for (let i = 0; i < size; i++) {
      const m = new THREE.SpriteMaterial({ map: this.tex[0], transparent: true, depthWrite: false }), s = new THREE.Sprite(m);
      s.visible = false; s.renderOrder = 5; scene.add(s);
      this.pool.push({ s, m, t: 1, x: 0, y: 0, z: 0, drift: 0, sour: false });
    }
  }
  /** a note pops out at (x, y, z) (head height) */
  spawn(x: number, y: number, z: number, sour: boolean) {
    const n = this.pool.find((p) => p.t >= 1) ?? this.pool.reduce((a, b) => (a.t > b.t ? a : b));
    n.t = 0; n.x = x; n.y = y; n.z = z; n.drift = (Math.random() - 0.5) * 0.6; n.sour = sour;
    n.m.map = this.tex[sour ? 1 : 0]; n.m.needsUpdate = true; n.s.visible = true;
  }
  update(dt: number) {
    for (const n of this.pool) {
      if (n.t >= 1) continue;
      n.t = Math.min(1, n.t + dt / (n.sour ? 1.3 : 1.0));
      const t = n.t, pop = Math.min(1, t / 0.12);
      const sz = 0.55 * (0.4 + 0.6 * pop) * (n.sour ? 1 + 0.08 * Math.sin(t * 30) : 1);
      n.s.scale.set(sz, sz, 1);
      n.s.position.set(n.x + n.drift * t + (n.sour ? Math.sin(t * 14) * 0.08 : 0), n.y + (n.sour ? 0.6 : 1.1) * t, n.z);
      n.m.opacity = t < 0.7 ? 1 : (1 - t) / 0.3;
      if (t >= 1) n.s.visible = false;
    }
  }
  /** hide everything (new round) */
  clear() { for (const n of this.pool) { n.t = 1; n.s.visible = false; } }
}
