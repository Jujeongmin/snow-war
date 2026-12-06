// The sleigh and its team. Called with F: it swoops in from behind, Santa hops in, and it flies where you look
// (W faster, S slower). F again and Santa jumps out wherever he is. Gifts dropped from it keep the sleigh's speed.
import * as THREE from 'three';
import type { Town } from './world.ts';
import { floorAt } from './world.ts';

const felt = (c: number, sheen = 0.8) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.9, sheen, sheenRoughness: 0.5, sheenColor: new THREE.Color(0.5, 0.45, 0.4) });
const gold = new THREE.MeshStandardMaterial({ color: 0xd9a43a, metalness: 0.85, roughness: 0.3 });

function reindeer(nose: boolean) {
  const g = new THREE.Group();
  const fur = felt(0x8a5a36), light = felt(0xd8b98e), dark = felt(0x2a1a12, 0.3);
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.55, 4, 12).rotateX(Math.PI / 2), fur); body.position.y = 0.95; g.add(body);
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8), light); belly.scale.set(1, 0.8, 1.5); belly.position.set(0, 0.86, 0.05); g.add(belly);
  const neck = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.35, 4, 10), fur); neck.position.set(0, 1.25, 0.42); neck.rotation.x = 0.6; g.add(neck);
  const head = new THREE.Group(); head.position.set(0, 1.5, 0.56); g.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 10), fur); skull.scale.set(1, 0.95, 1.1); head.add(skull);
  const muzzle = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.12, 4, 10).rotateX(Math.PI / 2), light); muzzle.position.set(0, -0.05, 0.17); head.add(muzzle);
  const nm = nose ? new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.25, 0.2), toneMapped: false }) : dark;
  const n = new THREE.Mesh(new THREE.SphereGeometry(nose ? 0.065 : 0.045, 12, 8), nm); n.position.set(0, -0.03, 0.31); head.add(n);
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), dark); e.position.set(s * 0.09, 0.05, 0.13); head.add(e);
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), fur); ear.scale.set(0.6, 1.4, 0.4); ear.position.set(s * 0.16, 0.08, -0.02); ear.rotation.z = -s * 1.0; head.add(ear);
    // antlers: a curved tube with two tines
    const c = new THREE.CatmullRomCurve3([new THREE.Vector3(s * 0.08, 0.12, -0.02), new THREE.Vector3(s * 0.18, 0.32, -0.08), new THREE.Vector3(s * 0.3, 0.46, -0.02), new THREE.Vector3(s * 0.36, 0.58, 0.08)]);
    head.add(new THREE.Mesh(new THREE.TubeGeometry(c, 10, 0.025, 6), light));
    for (const [a, b] of [[0.4, 0.2], [0.7, 0.16]]) {
      const p = c.getPoint(a), q = p.clone().add(new THREE.Vector3(s * 0.04, b, 0.06));
      head.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(p, q), 2, 0.018, 5), light));
    }
  }
  const legs: THREE.Group[] = [];
  for (const [x, z] of [[-0.13, 0.32], [0.13, 0.32], [-0.13, -0.32], [0.13, -0.32]]) {
    const pv = new THREE.Group(); pv.position.set(x, 0.9, z); g.add(pv);
    const l = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.55, 3, 8), fur); l.position.y = -0.38; pv.add(l);
    const hoof = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.08, 8), dark); hoof.position.y = -0.72; pv.add(hoof);
    legs.push(pv);
  }
  const tail = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), light); tail.position.set(0, 1.08, -0.6); g.add(tail);
  // harness: a red band with a gold bell
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.04, 6, 16), felt(0xa8231f)); band.position.set(0, 0.97, 0.22); g.add(band);
  const bell = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), gold); bell.position.set(0, 0.68, 0.24); g.add(bell);
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  return { g, legs, head };
}

function sleighBody() {
  const g = new THREE.Group();
  const red = felt(0xb3201c, 0.5), trim = gold, seat = felt(0x5a1414, 1);
  // side profile: a tub with a curled front and a high back
  const sh = new THREE.Shape();
  sh.moveTo(-1.05, 0.25); sh.lineTo(0.75, 0.25); sh.bezierCurveTo(1.15, 0.25, 1.3, 0.7, 1.05, 0.95); sh.bezierCurveTo(0.9, 1.1, 0.7, 0.95, 0.85, 0.82);
  sh.bezierCurveTo(0.6, 0.6, 0.2, 0.6, -0.4, 0.75); sh.bezierCurveTo(-0.8, 0.9, -1.0, 1.25, -1.15, 1.2); sh.bezierCurveTo(-1.3, 1.1, -1.15, 0.5, -1.05, 0.25);
  const side = new THREE.ExtrudeGeometry(sh, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 2, curveSegments: 16 });
  for (const s of [-1, 1]) { const m = new THREE.Mesh(side, red); m.rotation.y = -Math.PI / 2; m.position.x = s * 0.55 + (s < 0 ? 0 : -0.1); m.position.x = s > 0 ? 0.55 : -0.45; g.add(m); }
  const floor = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.12, 1.9), red); floor.position.set(0, 0.32, -0.1); g.add(floor);
  const back = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.8, 0.12), red); back.position.set(0, 0.75, -1.0); back.rotation.x = 0.2; g.add(back);
  const cush = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.18, 0.7), seat); cush.position.set(0, 0.5, -0.6); g.add(cush);
  // runners: gold tubes curling up at the front
  for (const s of [-1, 1]) {
    const c = new THREE.CatmullRomCurve3([new THREE.Vector3(s * 0.5, 0.0, -1.2), new THREE.Vector3(s * 0.5, -0.05, 0.4), new THREE.Vector3(s * 0.5, 0.05, 1.2), new THREE.Vector3(s * 0.5, 0.45, 1.45), new THREE.Vector3(s * 0.5, 0.65, 1.2)]);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(c, 30, 0.035, 8), trim));
    for (const z of [-0.8, 0.0, 0.7]) { const post = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.3, 6), trim); post.position.set(s * 0.5, 0.15, z); g.add(post); }
  }
  // the sack of presents behind the seat
  const sack = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 10), felt(0x7a5232)); sack.scale.set(1, 1.1, 0.9); sack.position.set(0, 0.85, -0.95); g.add(sack);
  const cols = [0x2f7d3a, 0x2a5aa8, 0xd9a43a, 0xc8312b];
  for (let k = 0; k < 4; k++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.28), felt(cols[k])); b.position.set(-0.3 + k * 0.2, 1.15 + (k % 2) * 0.12, -1.0); b.rotation.set(0.2 * k, 0.6 * k, 0.1); g.add(b); }
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  return g;
}

export type SleighState = 'away' | 'coming' | 'flying' | 'leaving' | 'scripted';

export class Sleigh {
  root = new THREE.Group();
  /** where Santa sits (child of root) */
  seat = new THREE.Object3D();
  state: SleighState = 'away';
  x = 0; y = 0; z = 0; yaw = 0; pitch = 0; roll = 0; speed = 0;
  vx = 0; vy = 0; vz = 0;
  private team: ReturnType<typeof reindeer>[] = [];
  private t = 0; private from = new THREE.Vector3(); private to = new THREE.Vector3(); private ctrl = new THREE.Vector3();
  private trail: THREE.Points; private trailPos: Float32Array; private trailAge: Float32Array; private trailI = 0;
  private town: Town;
  constructor(scene: THREE.Scene, town: Town) {
    this.town = town;
    const body = sleighBody(); this.root.add(body);
    this.seat.position.set(0, 0.42, -0.45); this.root.add(this.seat);
    // harness reins from the sleigh to the front pair
    const pairs: [number, number][] = [[-0.45, 2.6], [0.45, 2.6], [-0.45, 4.2], [0.45, 4.2]];
    pairs.forEach(([x, z], i) => { const r = reindeer(i === 2); r.g.position.set(x, -0.2, z); r.g.scale.setScalar(0.85); this.root.add(r.g); this.team.push(r); });
    const reinGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.3, 0.6, 1.0), new THREE.Vector3(-0.45, 0.62, 4.2), new THREE.Vector3(0.3, 0.6, 1.0), new THREE.Vector3(0.45, 0.62, 4.2)]);
    this.root.add(new THREE.LineSegments(reinGeo, new THREE.LineBasicMaterial({ color: 0x3a1a10 })));
    this.root.visible = false; scene.add(this.root);
    // a trail of sparkles from the runners
    const N = 220; this.trailPos = new Float32Array(N * 3); this.trailAge = new Float32Array(N).fill(9);
    const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.BufferAttribute(this.trailPos, 3)); tg.setAttribute('age', new THREE.BufferAttribute(this.trailAge, 1));
    this.trail = new THREE.Points(tg, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute float age; varying float vA; void main(){ vA = age; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = clamp((1.0 - age) * 60.0 / -mv.z, 0.0, 14.0); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(vec3(1.0, 0.85, 0.5) * (1.0 - vA) * 1.6 * smoothstep(0.5, 0.0, d), 1.0); }',
    }));
    this.trail.frustumCulled = false; scene.add(this.trail);
  }

  /** swoop in to pick Santa up at (x, y, z) */
  call(x: number, y: number, z: number, camYaw: number) {
    const bx = -Math.sin(camYaw), bz = -Math.cos(camYaw);
    this.from.set(x + bx * 26, y + 14, z + bz * 26);
    this.to.set(x, y + 0.25, z);
    this.ctrl.set(x + bx * 6, y + 1.5, z + bz * 6);
    this.state = 'coming'; this.t = 0; this.root.visible = true;
    this.yaw = Math.atan2(-bx, -bz);
  }
  /** cut scenes place it by hand */
  pose(x: number, y: number, z: number, yaw: number, pitch: number, roll: number) {
    this.state = 'scripted'; this.root.visible = true;
    this.x = x; this.y = y; this.z = z; this.yaw = yaw; this.pitch = pitch; this.roll = roll;
  }
  /** Santa jumped off: fly on and away */
  leave() { this.state = 'leaving'; this.t = 0; }

  update(dt: number, time: number, ctl: { yaw: number; pitch: number; fast: boolean; slow: boolean }) {
    const P = new THREE.Vector3();
    if (this.state === 'coming') {
      this.t += dt / 1.25;
      const k = Math.min(1, this.t), u = 1 - k;
      P.copy(this.from).multiplyScalar(u * u).addScaledVector(this.ctrl, 2 * u * k).addScaledVector(this.to, k * k);
      const dxx = P.x - this.x, dzz = P.z - this.z;
      if (Math.hypot(dxx, dzz) > 0.01) this.yaw = Math.atan2(dxx, dzz);
      this.x = P.x; this.y = P.y; this.z = P.z; this.pitch = 0.2 * u;
      this.speed = 14;
    } else if (this.state === 'flying') {
      // steer towards where the camera looks; climb and dive with it
      let a = ctl.yaw - this.yaw; a = Math.atan2(Math.sin(a), Math.cos(a));
      const turn = Math.max(-1.6, Math.min(1.6, a * 2.2));
      this.yaw += turn * dt;
      this.roll += (-turn * 0.35 - this.roll) * Math.min(1, dt * 4);
      const tp = Math.max(-0.55, Math.min(0.6, -ctl.pitch * 1.2 - 0.12));
      this.pitch += (tp - this.pitch) * Math.min(1, dt * 2.5);
      const target = ctl.fast ? 24 : ctl.slow ? 8 : 15;
      this.speed += (target - this.speed) * Math.min(1, dt * 1.5);
      this.vx = Math.sin(this.yaw) * Math.cos(this.pitch) * this.speed;
      this.vz = Math.cos(this.yaw) * Math.cos(this.pitch) * this.speed;
      this.vy = Math.sin(this.pitch) * this.speed;
      this.x += this.vx * dt; this.y += this.vy * dt; this.z += this.vz * dt;
      // keep clear of roofs and the ground, and inside the sky over the town
      const fl = floorAt(this.town, this.x, this.z) + 2.2;
      if (this.y < fl) { this.y += (fl - this.y) * Math.min(1, dt * 8); this.pitch = Math.max(this.pitch, 0.1); }
      if (this.y > 48) { this.y = 48; this.pitch = Math.min(this.pitch, 0); }
      const lim = this.town.half + 40, r = Math.hypot(this.x, this.z);
      if (r > lim) { this.x *= lim / r; this.z *= lim / r; this.yaw += dt * 1.2; }
    } else if (this.state === 'leaving') {
      this.t += dt;
      this.pitch += (0.5 - this.pitch) * Math.min(1, dt * 2);
      this.speed += (22 - this.speed) * Math.min(1, dt);
      this.x += Math.sin(this.yaw) * this.speed * dt; this.z += Math.cos(this.yaw) * this.speed * dt; this.y += Math.sin(this.pitch) * this.speed * dt;
      if (this.t > 3.5) { this.state = 'away'; this.root.visible = false; }
    }
    if (this.state !== 'away') {
      this.root.position.set(this.x, this.y, this.z);
      this.root.rotation.set(0, 0, 0); this.root.rotateY(this.yaw); this.root.rotateX(-this.pitch); this.root.rotateZ(this.roll);
      // gallop through the air
      this.team.forEach((r, i) => {
        const ph = time * 9 + i * 0.7;
        r.legs.forEach((l, j) => { l.rotation.x = Math.sin(ph + (j < 2 ? 0 : Math.PI)) * 0.7; });
        r.g.position.y = -0.2 + Math.sin(ph * 2) * 0.05; r.head.rotation.x = Math.sin(ph) * 0.1;
      });
      // sparkles
      for (let k = 0; k < 3; k++) {
        const i = this.trailI++ % this.trailAge.length;
        const s = k % 2 ? 0.5 : -0.5, lx = s, ly = 0, lz = -1.1 + Math.random() * 0.3;
        const c = Math.cos(this.yaw), sn = Math.sin(this.yaw);
        this.trailPos[i * 3] = this.x + lx * c + lz * sn + (Math.random() - 0.5) * 0.2;
        this.trailPos[i * 3 + 1] = this.y + ly + (Math.random() - 0.5) * 0.2;
        this.trailPos[i * 3 + 2] = this.z - lx * sn + lz * c + (Math.random() - 0.5) * 0.2;
        this.trailAge[i] = 0;
      }
    }
    for (let i = 0; i < this.trailAge.length; i++) this.trailAge[i] = Math.min(9, this.trailAge[i] + dt / 1.1);
    (this.trail.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.trail.geometry.attributes.age as THREE.BufferAttribute).needsUpdate = true;
  }
  get arrived() { return this.state === 'coming' && this.t >= 1; }
}
