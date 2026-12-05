// Krampus raid session: wraps RaidSim with the player and two bot helpers, and draws the imps, Krampus, coal and
// the gift pile around the great tree.
import * as THREE from 'three';
import { RaidSim, PILE, WAVES, GIFTS } from '../sim/raid.ts';
import type { PlayerInput } from '../sim/match.ts';
import type { BallType } from '../sim/rules.ts';
import type { Skill } from '../sim/bot.ts';
import { botName } from '../sim/bot.ts';
import { emptyTally } from '../game/profile.ts';
import type { Session, ResultInfo } from './session.ts';
import type { Hud } from '../ui/hud.ts';
import { makeImp, makeGiantKrampus } from '../render/krampus.ts';

export interface RaidOptions { skill: Skill; name: string; ball: BallType; scene: THREE.Scene; fx: any; audio: any; hud: Hud; helpers?: number }
type ImpView = ReturnType<typeof makeImp>;

export class Raid implements Session {
  kind: 'raid' = 'raid';
  sim: RaidSim; meId = 'me'; private o: RaidOptions; private group = new THREE.Group();
  private impViews = new Map<number, ImpView>(); private kView: ReturnType<typeof makeGiantKrampus> | null = null;
  private coalMesh: THREE.InstancedMesh; private gifts: THREE.InstancedMesh; private overAt = -1;
  private lastBreak = -1;
  get match() { return this.sim.match; }
  constructor(o: RaidOptions) {
    this.o = o;
    this.sim = new RaidSim(o.skill, Math.floor(Math.random() * 1e6));
    this.sim.addPlayer('me', o.name, o.ball, false);
    const helpers = o.helpers ?? 2;
    for (let i = 0; i < helpers; i++) this.sim.addPlayer('ally' + i, botName(i + 3), i ? 'ice' : 'normal', true).skin = i + 1;
    o.scene.add(this.group);
    // coal lumps
    this.coalMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.32, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 0.8, 0.2), toneMapped: false }), 24);
    this.coalMesh.count = 0; this.coalMesh.frustumCulled = false; this.group.add(this.coalMesh);
    // the gift pile: boxes in a ring around the tree
    const box = new THREE.BoxGeometry(0.55, 0.45, 0.55);
    this.gifts = new THREE.InstancedMesh(box, new THREE.MeshStandardMaterial({ roughness: 0.6 }), GIFTS);
    const cols = [0xc4161c, 0x1f8a4c, 0xe0b44a, 0x2c5aa0, 0xf2ede4];
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    for (let i = 0; i < GIFTS; i++) {
      const a = (i / GIFTS) * Math.PI * 2 * 1.6, r = 2.1 + (i % 3) * 0.45, y = 0.22 + (i % 5 === 4 ? 0.45 : 0);
      e.set(0, a * 2.3, 0); q.setFromEuler(e);
      m4.compose(new THREE.Vector3(PILE.x + Math.cos(a) * r, y, PILE.z + Math.sin(a) * r), q, new THREE.Vector3(1, 1, 1).multiplyScalar(0.8 + (i % 4) * 0.12));
      this.gifts.setMatrixAt(i, m4); this.gifts.setColorAt(i, new THREE.Color(cols[i % cols.length]));
    }
    this.gifts.castShadow = true; this.group.add(this.gifts);
  }

  step(dt: number, mine: PlayerInput) {
    const inputs = new Map([[this.meId, mine]]);
    this.sim.step(dt, inputs);
    const h = this.o.hud, a = this.o.audio, fx = this.o.fx, me = this.match.get(this.meId)!;
    for (const e of this.sim.drain()) {
      switch (e.e) {
        case 'wave': h.msg(e.boss ? `${e.n}파<small>크람푸스가 온다. 등 뒤 자루를 노리세요</small>` : `${e.n}파`, 2.6); a.bell(e.boss ? 220 : 520, 0.6); if (e.boss) a.laugh(); break;
        case 'cleared': h.msg(`${e.n}파 막음`, 1.8); a.jingle(); break;
        case 'impHit': fx.burst([e.x, e.y, e.z], e.kill ? 30 : 14, [[0.95, 0.97, 1], [0.5, 0.3, 0.6]], 4, 0.6, 8, 0.12); if (e.by === this.meId) { h.hitMark(e.kill); a.ring(e.kill ? 2 : 1); } else a.splat(); if (e.kill) a.imp(); break;
        case 'giftBack': h.feed('선물을 되찾음'); a.pickup(); fx.burst([e.x, 0.6, e.z], 20, [[1.8, 1.3, 0.5]], 3, 0.7, 4, 0.1); break;
        case 'giftLost': h.feed('<span class="r">선물을 빼앗김</span>'); break;
        case 'grab': a.bell(300, 0.25); break;
        case 'kHit': fx.burst([e.x, e.y, e.z], e.weak ? 34 : 12, e.weak ? [[2, 1.5, 0.5], [1.8, 1.8, 1.8]] : [[0.95, 0.97, 1]], 5, 0.6, 8, 0.12); if (e.weak) { h.hitMark(true); a.ring(4); } else a.hit(); break;
        case 'kDown': h.msg('크람푸스를 쓰러뜨렸어요', 2.4); a.fanfare(); for (let i = 0; i < 5; i++) setTimeout(() => fx.firework([PILE.x + (Math.random() - 0.5) * 10, 7, PILE.z + (Math.random() - 0.5) * 10]), i * 160); break;
        case 'kThrow': a.boom(0.2); break;
        case 'kSteal': h.feed('<span class="r">크람푸스가 선물을 가져감</span>'); break;
        case 'coal': fx.burst([e.x, 0.3, e.z], 30, [[2.4, 0.8, 0.2], [0.2, 0.15, 0.15]], 5, 0.7, 7, 0.14); if (Math.hypot(e.x - me.x, e.z - me.z) < 10) { a.boom(0.35); } break;
        case 'lost': h.msg('선물을 모두 빼앗겼어요', 3); a.fail(); this.overAt = this.match.t; break;
        case 'won': h.msg('마을을 지켰어요', 3); a.fanfare(); this.overAt = this.match.t; break;
      }
    }
    // break countdown between waves
    if (this.sim.state === 'break' && this.sim.wave > 0) { const n = Math.ceil(this.sim.breakT); if (n !== this.lastBreak && n <= 3) { this.lastBreak = n; h.msg(String(n), 0.9); } }
  }

  render(dt: number, t: number) {
    const sim = this.sim;
    // imps
    for (const i of sim.imps) {
      let v = this.impViews.get(i.id);
      if (i.state === 'dead') { if (v) { this.group.remove(v.group); this.impViews.delete(i.id); } continue; }
      if (!v) { v = makeImp(); if (i.big) v.group.scale.setScalar(1.45); this.group.add(v.group); this.impViews.set(i.id, v); }
      v.group.position.set(i.x, 0, i.z); v.group.rotation.y = i.face;
      v.update(dt, t, { moving: i.state === 'grab' ? 0 : 1, carrying: i.gift, hurt: i.hurtT > 0 ? 1 : 0 });
    }
    // Krampus
    const k = sim.krampus;
    if (k && !this.kView) { this.kView = makeGiantKrampus(); this.group.add(this.kView.group); }
    if (!k && this.kView) { this.group.remove(this.kView.group); this.kView = null; }
    if (k && this.kView) {
      this.kView.group.position.set(k.x, 0, k.z); this.kView.group.rotation.y = k.face;
      this.kView.update(dt, t, { moving: k.moving, throwing: k.state === 'throw' ? Math.min(1, k.t / 0.7) : 0, hurt: k.hurtT > 0 ? 1 : 0, down: k.state === 'down' ? Math.min(1, k.t / 1.2) : 0 });
    }
    // coal
    const m4 = new THREE.Matrix4(); let n = 0;
    for (const c of sim.coal) { if (n >= 24) break; m4.makeTranslation(c.x, c.y, c.z); this.coalMesh.setMatrixAt(n++, m4); this.o.fx.trail([c.x, c.y, c.z], [2.4, 0.9, 0.3], 1, 0.15); }
    this.coalMesh.count = n; this.coalMesh.instanceMatrix.needsUpdate = true;
    this.gifts.count = Math.max(0, Math.min(GIFTS, sim.gifts));
  }
  hud() {
    const sim = this.sim, k = sim.krampus;
    return { free: true, clockText: sim.wave ? `${sim.wave}/${WAVES}파` : '준비', sub: `선물 ${sim.gifts}${k ? ` · 크람푸스 ${Math.ceil((k.hp / k.max) * 100)}%` : sim.state === 'break' && sim.wave ? ` · 다음 파 ${Math.ceil(sim.breakT)}초` : ''}` };
  }
  done() { return this.overAt >= 0 && this.match.t - this.overAt > 3; }
  result(): ResultInfo {
    const sim = this.sim, me = this.match.get(this.meId)!;
    const cleared = sim.state === 'won' ? WAVES : Math.max(0, sim.wave - 1);
    const tally = emptyTally(); tally.raidWave = cleared; tally.score = me.score + cleared * 30; tally.win = sim.state === 'won'; tally.kos = me.stats.kos; tally.walls = me.stats.walls;
    return { head: sim.state === 'won' ? '마을을 지켰어요' : `${cleared}파까지 막음`, sub: `점수 ${sim.points} · 쓰러뜨림 ${me.stats.kos}`, tally, table: false };
  }
  dispose() { this.o.scene.remove(this.group); }
}
