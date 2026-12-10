// A little 3D stage for the close-up missions (sleigh, reindeer, star). It draws its own scene with the game's one
// renderer, scissored into the mission window's board, so no second WebGL context is made. Warm key light from the
// lamp side, a cool fill from the night, a hemisphere for the snow bounce, and its own soft room reflections so metal
// and felt read well up close. dispose() frees everything it made; a material marked userData.shared (the sleigh's
// gold, shared with the town) is left alone; sprites, instanced meshes and a background texture are freed too.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const SZ = new THREE.Vector2();
/** the room reflections, baked once per renderer and shared by every close-up (kept for the page's life: baking them
 *  on each mission window cost a frame) */
const ENVS = new WeakMap<THREE.WebGLRenderer, THREE.WebGLRenderTarget>();
function roomEnv(renderer: THREE.WebGLRenderer) {
  let e = ENVS.get(renderer);
  if (!e) { const pm = new THREE.PMREMGenerator(renderer), room = new RoomEnvironment(); e = pm.fromScene(room, 0.04); pm.dispose(); room.dispose(); ENVS.set(renderer, e); }
  return e;
}

export class Closeup {
  readonly scene = new THREE.Scene();
  readonly cam = new THREE.PerspectiveCamera(32, 1, 0.05, 40);
  readonly key: THREE.DirectionalLight;
  private readonly renderer: THREE.WebGLRenderer;
  private el: HTMLElement | null = null;
  private readonly ray = new THREE.Raycaster(); private readonly ndc = new THREE.Vector2();

  constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
    this.scene.background = new THREE.Color(0x1c2735);
    this.scene.environment = roomEnv(renderer).texture; this.scene.environmentIntensity = 0.45;
    this.scene.add(new THREE.HemisphereLight(0xffe7c4, 0x3b2c22, 1.3));
    this.key = new THREE.DirectionalLight(0xffd7a3, 1.6); this.key.position.set(3, 5, 3);
    this.key.castShadow = true; this.key.shadow.mapSize.set(1024, 1024); this.key.shadow.normalBias = 0.02; this.key.shadow.bias = -0.0005;
    const sc = this.key.shadow.camera; sc.left = sc.bottom = -2.5; sc.right = sc.top = 2.5; sc.near = 0.5; sc.far = 14;
    this.scene.add(this.key, this.key.target);
    const fill = new THREE.DirectionalLight(0x9ec3ff, 0.7); fill.position.set(-4, 2, -3); this.scene.add(fill);
  }

  /** render into this element's box (the board) from now on */
  fit(el: HTMLElement) { this.el = el; }

  /** the element's layout aspect (not its on-screen box: the open animation scales the board) */
  get aspect() { return this.el && this.el.clientHeight ? this.el.clientWidth / this.el.clientHeight : 1; }

  render() {
    const el = this.el, r = this.renderer; if (!el) return;
    const c = r.domElement.getBoundingClientRect(), b = el.getBoundingClientRect();
    const x = b.left - c.left, y = c.bottom - b.bottom;
    if (Math.abs(this.cam.aspect - this.aspect) > 1e-4) { this.cam.aspect = this.aspect; this.cam.updateProjectionMatrix(); }
    r.setScissorTest(true); r.setScissor(x, y, b.width, b.height); r.setViewport(x, y, b.width, b.height);
    r.render(this.scene, this.cam);
    r.setScissorTest(false); r.getSize(SZ); r.setViewport(0, 0, SZ.x, SZ.y);
  }

  /** put the camera along dir from look, as close as keeps every point inside the frame (|ndc x| < mx, |ndc y| < my);
   *  returns where it put it */
  frame(pts: THREE.Vector3[], dir: THREE.Vector3, look: THREE.Vector3, mx = 0.86, my = 0.8) {
    const cam = this.cam, d0 = dir.clone().normalize(), v = new THREE.Vector3();
    cam.aspect = this.aspect; cam.updateProjectionMatrix();
    const fits = (d: number) => {
      cam.position.copy(d0).multiplyScalar(d).add(look); cam.lookAt(look); cam.updateMatrixWorld();
      return pts.every((p) => { v.copy(p).project(cam); return Math.abs(v.x) < mx && Math.abs(v.y) < my && v.z < 1; });
    };
    let lo = 0.3, hi = 30;
    for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (fits(m)) hi = m; else lo = m; }
    fits(hi);
    return cam.position.clone();
  }

  /** what is under this client point, if anything */
  pick(x: number, y: number): THREE.Intersection | null {
    if (!this.el) return null;
    const b = this.el.getBoundingClientRect();
    this.ndc.set(((x - b.left) / b.width) * 2 - 1, -((y - b.top) / b.height) * 2 + 1);
    this.ray.setFromCamera(this.ndc, this.cam);
    return this.ray.intersectObjects(this.scene.children, true)[0] ?? null;
  }

  /** a world point in the element's own layout px (0..clientWidth, 0..clientHeight) */
  toScreen(p: THREE.Vector3, out = new THREE.Vector2()) {
    const v = p.clone().project(this.cam), w = this.el?.clientWidth ?? 1, h = this.el?.clientHeight ?? 1;
    return out.set(((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h);
  }

  dispose() {
    const mats = new Set<THREE.Material>(), geos = new Set<THREE.BufferGeometry>();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.material) return; // meshes, sprites (a lamp's glow), points
      if (m.geometry && !(o as THREE.Sprite).isSprite) geos.add(m.geometry); // sprites share one built-in quad
      if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose();
      for (const mt of Array.isArray(m.material) ? m.material : [m.material]) mats.add(mt);
    });
    for (const g of geos) g.dispose();
    for (const m of mats) {
      if (m.userData.shared) continue;
      for (const v of Object.values(m)) if (v instanceof THREE.Texture && !v.userData.shared) v.dispose();
      m.dispose();
    }
    this.scene.traverse((o) => { if ((o as THREE.Light).isLight) (o as THREE.Light).dispose(); });
    if ((this.scene.background as THREE.Texture | null)?.isTexture) (this.scene.background as THREE.Texture).dispose();
    this.scene.clear(); this.el = null;
  }
}
