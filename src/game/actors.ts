// Turns simulated players into plush Santas on screen: one Santa mesh is generated once (in a worker), every
// player gets an instance in the team colour with their looks, a nameplate, a snowball in hand while packing and
// the sack on the back while carrying. Animation follows the simulated movement.
import * as THREE from 'three';
import { buildPlushSanta } from '../santa/santa2.ts';
import type { SantaRig } from '../santa/santa2.ts';
import { createAnimator, GROUND_Y } from '../santa/anim.ts';
import type { Animator } from '../santa/anim.ts';
import type { SantaMeshData } from '../santa/sdfSanta.ts';
import { attachCosmetics, makeNameplate, makeHeldSnowball, attachToHand, makeSackOnBack, optimizeSanta, setTeam, furLod, makeStunStars } from '../render/characters.ts';
import type { Looks } from './profile.ts';
import { R } from '../sim/rules.ts';
import type { Player } from '../sim/match.ts';

export const S = 0.4; // model scale: about 1.34 m tall
// world speed (m/s) -> the rig's locomotion speed (1 = walk, 2.7 = run)
const gait = (sp: number) => (sp <= 2.4 ? sp / 2.4 : 1 + (sp - 2.4) / (R.run - 2.4) * 1.5);

const meshData = new Map<number, Promise<SantaMeshData | null>>();
/** the plush Santa's mesh at a sampling step (smaller = finer), made once per step in a worker */
export function loadSantaData(step: number): Promise<SantaMeshData | null> {
  let p = meshData.get(step);
  if (!p) {
    p = new Promise((resolve) => {
      let w: Worker;
      try { w = new Worker(new URL('../santa/santaWorker.ts', import.meta.url), { type: 'module' }); } catch { resolve(null); return; }
      w.onmessage = (e) => { w.terminate(); resolve(e.data); };
      w.onerror = () => { w.terminate(); resolve(null); };
      w.postMessage({ step, pose: 'rest' });
    });
    meshData.set(step, p);
  }
  return p;
}

export class Actor {
  root = new THREE.Group(); body: THREE.Group; anim: Animator; rig: SantaRig;
  plate: ReturnType<typeof makeNameplate>; held: THREE.Object3D; sack: [THREE.Object3D, THREE.Object3D];
  private wasAlive = true; private fall = 0; private wasCharge = false; private face = 0;
  private squash = 0;
  private plateKey = ''; private mobile: boolean; private stars: ReturnType<typeof makeStunStars>;
  constructor(scene: THREE.Scene, data: SantaMeshData | null, step: number, env: THREE.Texture, team: 0 | 1, looks: Looks, mobile: boolean) {
    this.mobile = mobile;
    this.body = buildPlushSanta(step, env, 'rest', data);
    this.rig = this.body.userData.rig;
    optimizeSanta(this.body);
    this.body.scale.setScalar(S);
    this.body.position.y = -GROUND_Y * S;
    setTeam(this.body, team);
    // only the body casts a shadow: fur shells in the shadow pass cost a lot
    this.rig.base.castShadow = true;
    attachCosmetics(this.body, looks);
    this.stars = makeStunStars(this.body);
    this.anim = createAnimator(this.body);
    this.root.add(this.body);
    this.plate = makeNameplate(); this.plate.obj.position.y = 1.85; this.root.add(this.plate.obj);
    this.held = makeHeldSnowball(); attachToHand(this.body, this.held); this.held.visible = false;
    this.sack = [makeSackOnBack(0), makeSackOnBack(1)];
    for (const s of this.sack) { s.visible = false; this.body.add(s); }
    scene.add(this.root);
  }

  /** follow a player; `alpha` blends from the previous to the current sim state */
  update(p: Player, dt: number, t: number, me: boolean, showPlate: boolean, camDist = 8) {
    this.root.position.set(p.x, p.y, p.z);
    let d = p.face - this.face; d = Math.atan2(Math.sin(d), Math.cos(d)); this.face += d * Math.min(1, dt * 18);
    this.root.rotation.y = this.face;
    // knocked out: tip over and fade, then reappear at the spawn
    if (!p.alive) { this.fall = Math.min(1, this.fall + dt * 3); }
    else if (!this.wasAlive) { this.fall = 0; this.anim.reset(); }
    this.wasAlive = p.alive;
    this.body.rotation.x = -this.fall * 1.45; this.body.position.y = -GROUND_Y * S - this.fall * 0.15;
    this.root.visible = p.alive || this.fall < 1 || false;
    if (!p.alive && this.fall >= 1) this.root.visible = false;
    // spawn shield: blink
    const shielded = p.alive && t < p.shieldUntil;
    this.body.visible = !shielded || Math.floor(t * 12) % 2 === 0;

    const sp = Math.hypot(p.vx, p.vz);
    const stunned = t < p.stunUntil;
    const a = this.anim as Animator & { setCharge?(c: number): void; throw?(): void; setScoop?(on: boolean): void; setStun?(on: boolean): void };
    a.setSpeed(p.alive && !stunned ? gait(sp) : 0);
    a.setAir(!p.ground, p.vy / S);
    a.setTurn(Math.max(-8, Math.min(8, d / Math.max(dt, 1e-3) * 0.15)));
    a.setSlide?.(t < p.dashUntil);
    const charging = p.charge >= 0;
    a.setCharge?.(charging ? Math.min(1, p.charge / R.chargeTime) : 0);
    if (this.wasCharge && !charging && t - p.throwAt < 0.1) a.throw?.();
    this.wasCharge = charging;
    a.setScoop?.(p.scooping);
    a.setStun?.(stunned);
    this.anim.update(dt);
    // squash when hit
    if (this.squash > 0) { this.squash = Math.max(0, this.squash - dt * 6); const k = Math.sin(this.squash * Math.PI) * 0.22; this.body.scale.set(S * (1 + k), S * (1 - k * 0.8), S * (1 + k)); }
    this.stars.update(dt, stunned && p.alive);
    furLod(this.body, camDist, this.mobile);
    this.held.visible = charging;
    this.sack[0].visible = p.carrying === 0; this.sack[1].visible = p.carrying === 1;
    // nameplate (not over your own head)
    this.plate.obj.visible = showPlate && !me && p.alive;
    const key = `${p.name}|${p.team}|${p.hp}`;
    if (key !== this.plateKey) { this.plateKey = key; this.plate.set(p.name, p.team, p.hp, R.hp); }
  }
  /** a snowball landed on this one */
  hit(full: boolean) { this.squash = full ? 1 : 0.7; }
  dispose(scene: THREE.Scene) { scene.remove(this.root); }
}
