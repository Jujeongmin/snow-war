// The opening: the village asleep under snow; the sleigh comes in over the hills, bells first; a word with Tinsel on
// the radio; a low pass over the rooftops and Santa jumps off onto a roof, and the night is yours.
import * as THREE from 'three';
import type { Town } from './world.ts';
import { floorAt } from './world.ts';
import type { Sleigh } from './sleigh.ts';
import type { Sound } from './sound.ts';
import type { Animator } from '../santa/anim.ts';

interface Deps {
  scene: THREE.Scene; cam: THREE.PerspectiveCamera; town: Town; sleigh: Sleigh; sound: Sound;
  getSanta: () => { root: THREE.Group; anim: Animator } | null;
  caption: (small: string | null, big?: string) => void;
  sub: (who: string | null, text?: string) => void;
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const ease = (k: number) => k * k * (3 - 2 * k);
const clamp01 = (k: number) => Math.max(0, Math.min(1, k));

export class Intro {
  t = 0; done = false;
  private d: Deps;
  private path!: THREE.CatmullRomCurve3;
  private land = V(0, 0, 0); private landYaw = 0;
  private jumpFrom = V(0, 0, 0); private jumped = false; private landed = false;
  private said = new Set<string>();
  private lastBell = -1;
  private passCam = V(0, 0, 0);
  constructor(d: Deps) { this.d = d; }

  start() {
    this.t = 0; this.done = false; this.jumped = false; this.landed = false; this.said.clear();
    // land on the ridge of the house nearest the middle of the village
    const t = this.d.town;
    const h = [...t.houses].sort((a, b) => Math.hypot(a.cx, a.cz + 8) - Math.hypot(b.cx, b.cz + 8))[0];
    const lx = h.cx - h.w * 0.2, lz = h.cz;
    this.land.set(lx, floorAt(t, lx, lz), lz);
    // the sleigh comes in from the north-west hills, sweeps round over the roofs and climbs away east
    const L = this.land;
    this.path = new THREE.CatmullRomCurve3([
      V(-120, 40, -110), V(-75, 28, -72), V(-40, 17, -42), V(-20, 12, -22),
      V(L.x - 14, L.y + 4.5, L.z - 3), V(L.x, L.y + 2.6, L.z), V(L.x + 14, L.y + 5, L.z + 2), V(L.x + 40, L.y + 16, L.z + 10), V(L.x + 90, L.y + 34, L.z + 20),
    ], false, 'centripetal');
    this.landYaw = Math.PI / 2; // facing east along the ridge, as the sleigh flies
    // shot 2 watches from a rooftop as the sleigh passes close overhead
    const q = this.path.getPointAt(0.15), qt = this.path.getTangentAt(0.15);
    this.passCam.set(q.x + qt.z * 9, Math.max(6, q.y - 7), q.z - qt.x * 9);
    this.d.sleigh.root.visible = false;
  }
  skip() { if (this.t > 0.5) this.t = Math.max(this.t, 999); }
  /** where play starts */
  landing() { return { x: this.land.x, z: this.land.z, y: this.land.y, yaw: this.landYaw }; }
  focus(cam: THREE.Camera) { return this.t < 5 ? cam.position.clone().setY(0) : new THREE.Vector3(this.d.sleigh.x, this.d.sleigh.y, this.d.sleigh.z); }

  private say(id: string, who: string, text: string, at: number, dur: number) {
    if (this.t >= at && this.t < at + dur) { if (!this.said.has(id)) { this.said.add(id); this.d.sub(who, text); } }
    else if (this.said.has(id) && this.t >= at + dur && !this.said.has(id + '-') ) { this.said.add(id + '-'); this.d.sub(null); }
  }

  update(dt: number, time: number) {
    this.t += dt;
    const { cam, sleigh, caption } = this.d;
    const santa = this.d.getSanta();
    const T = this.t;
    if (T >= 999) { this.finish(); return; }
    // sleigh along its path: u(t) from 4 s to 20 s, slower over the roofs
    const u = clamp01((T - 4.0) / 16.0), uu = u < 0.55 ? u * (0.5 / 0.55) : 0.5 + (u - 0.55) * (0.5 / 0.45);
    const p = this.path.getPointAt(uu), tan = this.path.getTangentAt(uu);
    const yaw = Math.atan2(tan.x, tan.z), pitch = Math.asin(Math.max(-1, Math.min(1, tan.y)));
    const p2 = this.path.getTangentAt(Math.min(1, uu + 0.02)), turn = Math.atan2(p2.x, p2.z) - yaw;
    if (T > 4.0) { sleigh.pose(p.x, p.y, p.z, yaw, pitch, -Math.atan2(Math.sin(turn), Math.cos(turn)) * 4); sleigh.update(dt, time, { yaw: 0, pitch: 0, fast: false, slow: false }); }
    if (T > 4.0 && Math.floor(T * 2.2) !== this.lastBell && T < 18) { this.lastBell = Math.floor(T * 2.2); this.d.sound.jingle(Math.max(0.15, 1 - p.distanceTo(cam.position) / 90)); }

    // Santa: in the seat until he jumps off at the low pass
    const JUMP = 12.6, AIR = 0.95;
    if (santa) {
      const r = santa.root, a = santa.anim;
      r.visible = T > 4.0;
      if (T < JUMP) {
        sleigh.seat.updateWorldMatrix(true, false); sleigh.seat.getWorldPosition(r.position);
        r.rotation.set(0, sleigh.yaw, 0); a.setSlide(true); a.setSpeed(0);
        if (T > 8.2 && T < 8.3) a.wave();
      } else if (T < JUMP + AIR) {
        if (!this.jumped) { this.jumped = true; this.jumpFrom.copy(r.position); a.setSlide(false); this.d.sound.jump(); }
        const k = (T - JUMP) / AIR;
        r.position.lerpVectors(this.jumpFrom, this.land, k); r.position.y += Math.sin(k * Math.PI) * 1.6;
        r.rotation.set(0, this.landYaw, 0);
        a.setAir(true, (1 - 2 * k) * 6);
      } else {
        if (!this.landed) { this.landed = true; a.setAir(false); a.land(1.2); this.d.sound.thud(); }
        r.position.copy(this.land); r.rotation.set(0, this.landYaw + Math.min(1, (T - JUMP - AIR) / 0.6) * 0.0, 0);
        if (T > JUMP + AIR + 0.9 && T < JUMP + AIR + 1.0) a.wave();
      }
      a.update(dt);
    }

    // ------------------------------------------------ shots
    if (T < 4.6) {
      // 1: the village from the hill, a slow crane down
      const k = ease(T / 4.6);
      cam.position.set(-70 + k * 12, 34 - k * 10, 95 - k * 18); cam.lookAt(0, 4 - k * 2, -10);
      caption(T > 0.6 ? '12월 24일 밤 11시' : null, '눈꽃마을');
    } else if (T < 8.0) {
      // 2: from a rooftop, the sleigh sweeps past overhead
      caption(null);
      const k = ease((T - 4.6) / 3.4);
      cam.position.copy(this.passCam); cam.position.y += k * 1.5;
      cam.lookAt(sleigh.x, sleigh.y + 0.5, sleigh.z);
    } else if (T < 12.2) {
      // 3: alongside the sleigh, Santa in his seat
      const k = (T - 8.0) / 4.2;
      const s = Math.sin(sleigh.yaw), c = Math.cos(sleigh.yaw);
      const side = 3.2 - k * 0.6, back = -2.5 + k * 1.2;
      cam.position.set(sleigh.x + c * side + s * back, sleigh.y + 1.3, sleigh.z - s * side + c * back);
      cam.lookAt(sleigh.x + s * 0.6, sleigh.y + 0.9, sleigh.z + c * 0.6);
    } else if (T < JUMP + AIR + 2.4) {
      // 4: low over the roofs; he jumps; the sleigh climbs away
      const L = this.land;
      const k = ease(clamp01((T - 12.2) / 3.5));
      cam.position.set(L.x - 4 + k * 1.5, L.y + 2.2 - k * 0.4, L.z + 6.5 - k * 1.5);
      const look = santa ? santa.root.position : L;
      cam.lookAt(look.x, look.y + 0.9, look.z);
    } else {
      // 5: swing round behind him into the play camera
      const L = this.land;
      const k = ease(clamp01((T - (JUMP + AIR + 2.4)) / 1.4));
      const from = V(L.x - 2.5, L.y + 1.8, L.z + 5.0);
      const to = V(L.x - Math.sin(this.landYaw) * 4.2, L.y + 1.55 + 1.2, L.z - Math.cos(this.landYaw) * 4.2);
      cam.position.lerpVectors(from, to, k);
      cam.lookAt(L.x, L.y + 1.2, L.z);
      if (k >= 1) this.finish();
    }
    // radio
    this.say('t1', '틴슬', '빅 레드, 들려요? 오늘 밤 이 마을 소원은 아홉 개예요.', 8.4, 2.6);
    this.say('s1', '산타', '호호. 새벽 오기 전에 다 돌지.', 11.0, 1.6);
    this.say('t2', '틴슬', '별이 뜬 굴뚝이 소원이 있는 집이에요. 썰매는 언제든 부르세요.', 14.0, 3.2);
  }
  private finish() {
    if (this.done) return;
    this.done = true;
    this.d.caption(null); this.d.sub(null);
    const santa = this.d.getSanta();
    if (santa) { santa.anim.setSlide(false); santa.anim.setAir(false); santa.root.position.copy(this.land); }
    this.d.sleigh.leave();
  }
}
