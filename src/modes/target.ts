// Target challenge: 60 seconds in the plaza, targets pop up at different distances, some slide sideways, a small
// gold one is worth more. Consecutive hits build a combo; snow refills on its own so it is all about aim.
import * as THREE from 'three';
import { Match } from '../sim/match.ts';
import type { PlayerInput, Ball } from '../sim/match.ts';
import { squareMap } from '../sim/map.ts';
import type { BallType } from '../sim/rules.ts';
import { R } from '../sim/rules.ts';
import { emptyTally } from '../game/profile.ts';
import type { Session, ResultInfo } from './session.ts';
import type { Hud } from '../ui/hud.ts';

interface Tgt { x: number; y: number; z: number; r: number; gold: boolean; vx: number; born: number; life: number; up: number; hit: number; obj: THREE.Group; base: number }
export interface TargetOptions { name: string; ball: BallType; scene: THREE.Scene; fx: any; audio: any; hud: Hud }
const TIME = 60;

function boardTexture(gold: boolean) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const rings = gold ? ['#e0b44a', '#fff3c4', '#e0b44a', '#fff3c4', '#c4161c'] : ['#c4161c', '#f2ede4', '#c4161c', '#f2ede4', '#c4161c'];
  rings.forEach((col, i) => { g.fillStyle = col; g.beginPath(); g.arc(64, 64, 62 - i * 12.4, 0, Math.PI * 2); g.fill(); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export class Target implements Session {
  kind: 'target' = 'target';
  match: Match; meId = 'me';
  private tg: Tgt[] = []; private o: TargetOptions; private spawnT = 0.5; private group = new THREE.Group();
  private texN: THREE.Texture; private texG: THREE.Texture; private postMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2e, roughness: 0.8 });
  score = 0; combo = 0; hits = 0; shots = 0; private overAt = -1; private refill = 0;
  constructor(o: TargetOptions) {
    this.o = o;
    const map = squareMap();
    map.spawns = [[[-20, 0]], [[20, 0]]];
    this.match = new Match({ map, free: true, hitExtra: (b) => this.hitBall(b) });
    const me = this.match.addPlayer('me', o.name, 0, false, o.ball);
    me.snow = R.snowMax;
    this.match.timeLeft = TIME;
    this.texN = boardTexture(false); this.texG = boardTexture(true);
    o.scene.add(this.group);
  }

  private spawnTarget() {
    const m = this.match, me = m.get(this.meId)!;
    const gold = Math.random() < 0.14;
    // somewhere ahead of the player, 8..34 m away, clear of obstacles
    for (let tries = 0; tries < 20; tries++) {
      const d = 8 + Math.random() * 26, a = (Math.random() - 0.5) * 1.6;
      const x = me.x + Math.sin(me.yaw + a) * d, z = me.z + Math.cos(me.yaw + a) * d;
      if (Math.abs(x) > m.map.hx - 1.5 || Math.abs(z) > m.map.hz - 1.5) continue;
      if (m.map.obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < (o.kind === 'cyl' ? o.r : Math.max(o.hw, o.hd)) + 1.2)) continue;
      const moving = Math.random() < Math.min(0.6, 0.15 + (TIME - m.timeLeft) / 80);
      const r = gold ? 0.32 : 0.55;
      const obj = new THREE.Group();
      const face = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.08, 32), [this.postMat, new THREE.MeshStandardMaterial({ map: gold ? this.texG : this.texN, roughness: 0.6, emissive: gold ? 0x3a2a08 : 0x1a0808 }), this.postMat]);
      face.rotation.x = Math.PI / 2; face.position.y = 1.1; obj.add(face);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.1, 8), this.postMat); post.position.y = 0.55; obj.add(post);
      obj.position.set(x, 0, z); obj.lookAt(me.x, 0, me.z); obj.scale.y = 0.01;
      this.group.add(obj);
      this.tg.push({ x, y: 1.1, z, r, gold, vx: moving ? (Math.random() < 0.5 ? -1 : 1) * (1.5 + Math.random() * 1.5) : 0, born: m.t, life: gold ? 2.6 : 3.6 + Math.random(), up: 0, hit: -1, obj, base: x });
      return;
    }
  }

  private hitBall(b: Ball): boolean {
    for (const t of this.tg) {
      if (t.hit >= 0) continue;
      if (Math.hypot(b.x - t.x, b.y - t.y, b.z - t.z) < t.r + b.r) {
        const me = this.match.get(this.meId)!;
        const d = Math.hypot(t.x - me.x, t.z - me.z);
        this.combo++;
        const pts = Math.round(((t.gold ? 300 : 100) + d * 4 + (t.vx ? 50 : 0)) * (b.full ? 1.5 : 1) * (1 + Math.min(this.combo - 1, 9) * 0.1));
        this.score += pts; this.hits++; t.hit = this.match.t;
        this.o.hud.hitMark(t.gold); this.o.audio.ring(t.gold ? 4 : 2);
        this.o.fx.burst([t.x, t.y, t.z], t.gold ? 50 : 24, t.gold ? [[2, 1.6, 0.6], [2, 2, 1.6]] : [[1.6, 0.4, 0.4], [1.8, 1.8, 1.8]], 5, 0.7, 6, 0.1);
        this.o.hud.feed(`+${pts}${this.combo > 1 ? ` <span style="opacity:.6">연속 ${this.combo}</span>` : ''}`);
        return true;
      }
    }
    return false;
  }

  step(dt: number, mine: PlayerInput) {
    const m = this.match;
    const me = m.get(this.meId)!;
    const thrown = m.balls.length;
    m.step(dt, new Map([[this.meId, mine]]));
    if (m.balls.length > thrown) this.shots++;
    // a throw that lands without hitting anything breaks the combo
    for (const e of m.events) if (e.e === 'splat' && e.r > 0) this.combo = 0;
    if (m.phase !== 'play') return;
    m.timeLeft -= dt;
    this.refill += dt; if (this.refill > 0.45) { this.refill = 0; me.snow = Math.min(R.snowMax, me.snow + 1); }
    this.spawnT -= dt;
    const active = this.tg.filter((t) => t.hit < 0).length;
    if (this.spawnT <= 0 && active < 4 && m.timeLeft > 1) { this.spawnTarget(); this.spawnT = 0.5 + Math.random() * 0.7; }
    for (const t of this.tg) {
      if (t.vx) { t.x += t.vx * dt; if (Math.abs(t.x - t.base) > 3) t.vx = -t.vx; }
      if (t.hit < 0 && m.t - t.born > t.life) t.hit = m.t + 100; // expired
    }
    if (m.timeLeft <= 0) { m.timeLeft = 0; m.end(0); this.overAt = m.t; this.o.hud.msg(`${this.score}점`, 3); }
  }

  render(dt: number, t: number) {
    const m = this.match;
    for (const g of this.tg) {
      const gone = g.hit >= 0;
      g.up += ((gone ? 0 : 1) - g.up) * Math.min(1, dt * (gone ? 9 : 12));
      g.obj.scale.y = Math.max(0.01, g.up); g.obj.position.x = g.x;
      if (gone) g.obj.rotation.z = (1 - g.up) * 1.2;
    }
    const keep: Tgt[] = [];
    for (const g of this.tg) { if (g.hit >= 0 && g.up < 0.03) { this.group.remove(g.obj); g.obj.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); } else keep.push(g); }
    this.tg = keep; void t; void m;
  }
  hud() { const t = Math.ceil(this.match.timeLeft); return { free: true, clockText: `${t}초`, sub: `${this.score}점${this.combo > 1 ? ` · 연속 ${this.combo}` : ''}` }; }
  done() { return this.overAt >= 0 && this.match.t - this.overAt > 2.5; }
  result(): ResultInfo {
    const tally = emptyTally(); tally.target = this.score; tally.score = Math.round(this.score / 6);
    const acc = this.shots ? Math.round((this.hits / this.shots) * 100) : 0;
    return { head: `${this.score}점`, sub: `맞힘 ${this.hits} · 던짐 ${this.shots} · 명중률 ${acc}%`, tally, table: false };
  }
  dispose() { this.o.scene.remove(this.group); this.texN.dispose(); this.texG.dispose(); }
}
