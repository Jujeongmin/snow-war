// One round of Real Santa Hunt, with the answer: who is a real santa. Bots walk their routine and now and then fake a
// mission step by step (same sounds, slips included, no points); real santas move by input, hold `act` at a spot and
// send each minigame step's result (`step`) to do missions and hang the star, and hold `act` at the jail to rescue.
// Movement here is flat and collision free: the game sets bodies from its own controller, this keeps the rules.
// Nothing in here may reach the AI kid (src/hunt/kid.ts reads only view.ts and sound.ts).
import { BOTS, METER_GOAL, ROUND_SEC, type MissionKind } from './rules.ts';
import { BOT_BEAT, BOT_SLIP, KEEP_SEC, STEPS, stepResult, type StepState } from './missions.ts';
import type { SoundEvent } from './sound.ts';
import { stepRescue } from './jail.ts';
import { floorAt, rng, type House, type Town } from '../town/world.ts';

export interface Body { slot: number; x: number; z: number; y: number; yaw: number; moving: boolean; running: boolean; busy: MissionKind | null; jailed: boolean }
export interface MissionSpot { id: number; kind: MissionKind; x: number; z: number; y: number; house: number | -1 }
/** act = the mission window is open / the rescue button is held. step = one minigame step's result this tick (only
 *  counts while act is held at a free spot) */
export interface SantaInput { mx: number; mz: number; run: boolean; act: boolean; step?: 'ok' | 'slip' }
export type Outcome = null | 'santas' | 'kids' | 'fled';

export const WALK = 2.2, RUN = 4, REACH = 1.8, SPOT_COOL = 20;
const STEP_EVERY = 0.7, STEP_LOUD = 0.15, RUN_LOUD = 0.35, FAKE_CHANCE = 0.25;

/** a half-done mission: steps done and when its santa last stood at it */
interface Held extends StepState { at: number }
interface BotMind { to: { x: number; z: number } | null; rest: number; fake: MissionSpot | null; beat: number; steps: StepState | null }

export function doorOf(h: House) { const k = h.d / 2 + 1.6; return h.axis === 'x' ? { x: h.cx, z: h.cz + h.front * k } : { x: h.cx + h.front * k, z: h.cz }; }

export class Round {
  readonly bodies: Body[] = [];
  /** the answer. Must not leak toward the view or the kid */
  readonly santaSlots: number[] = [];
  readonly spots: MissionSpot[] = [];
  meter = 0; time = 0; outcome: Outcome = null;
  /** sounds made during the last step (cleared at the start of each step) */
  sounds: SoundEvent[] = [];
  /** per spot: seconds until it can be done again */
  readonly cool = new Map<number, number>();
  protected readonly rand: () => number;
  readonly town: Town;
  private readonly doors: { x: number; z: number }[];
  /** half-done missions per `${slot}:${spot}`, kept KEEP_SEC after their santa walks off */
  private readonly held = new Map<string, Held>();
  private readonly mind = new Map<number, BotMind>();
  private readonly stepT = new Map<number, number>();
  private readonly gone = new Set<number>();

  /** humanSantas = real santas in this round (santaCount(people) from the matchmaker) */
  constructor(town: Town, humanSantas: number, seed: number) {
    this.town = town; this.rand = rng(seed);
    this.doors = town.houses.map(doorOf);
    this.makeSpots();
    const n = BOTS + humanSantas, slots = [...Array(n).keys()];
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(this.rand() * (i + 1)); [slots[i], slots[j]] = [slots[j], slots[i]]; }
    this.santaSlots.push(...slots.slice(0, humanSantas).sort((a, b) => a - b));
    for (let s = 0; s < n; s++) {
      const p = this.pick(this.doors);
      this.bodies.push({ slot: s, x: p.x + this.r(-2, 2), z: p.z + this.r(-2, 2), y: 0, yaw: this.rand() * Math.PI * 2, moving: false, running: false, busy: null, jailed: false });
      this.stepT.set(s, this.rand() * STEP_EVERY);
      if (!this.isSanta(s)) this.mind.set(s, { to: null, rest: this.r(0, 3), fake: null, beat: 0, steps: null });
    }
  }

  isSanta(slot: number) { return this.santaSlots.includes(slot); }
  /** real santas still in the round (not left) */
  get santasIn() { return this.santaSlots.filter((s) => !this.gone.has(s)); }

  leave(slot: number) { if (this.isSanta(slot)) this.gone.add(slot); }

  step(dt: number, santa: Map<number, SantaInput>) {
    this.sounds = [];
    if (this.outcome) return;
    this.time += dt;
    for (const [id, c] of this.cool) this.cool.set(id, c - dt);
    if (this.santasIn.length === 0) { this.outcome = 'fled'; return; }
    if (this.time >= ROUND_SEC) { this.outcome = 'kids'; return; }
    if (this.santasIn.every((n) => this.bodies[n].jailed)) { this.outcome = 'kids'; return; } // every real santa caught
    for (const b of this.bodies) {
      b.running = false;
      if (b.jailed || this.gone.has(b.slot)) { b.moving = false; continue; }
      if (this.isSanta(b.slot)) this.stepSanta(b, santa.get(b.slot) ?? { mx: 0, mz: 0, run: false, act: false }, dt);
      else this.stepBot(b, dt);
    }
    stepRescue(this, dt, santa);
  }

  /** the spot within reach of a body, if any is free */
  spotAt(b: Body): MissionSpot | null {
    let best: MissionSpot | null = null, bd = REACH;
    for (const s of this.spots) {
      const d = Math.hypot(s.x - b.x, s.z - b.z);
      if (d < bd && Math.abs(s.y - b.y) < 1.5) { best = s; bd = d; }
    }
    return best;
  }

  emit(kind: SoundEvent['kind'], b: Body, loud: number) { this.sounds.push({ kind, x: b.x, z: b.z, loud, t: this.time, src: b.slot }); }

  private stepSanta(b: Body, inp: SantaInput, dt: number) {
    if (inp.act) {
      b.moving = false;
      const sp = this.spotAt(b);
      const open = sp && (this.cool.get(sp.id) ?? 0) <= 0 && (sp.kind !== 'tree' || this.meter >= METER_GOAL);
      if (!sp || !open) { b.busy = null; return; }
      b.busy = sp.kind;
      const w = this.heldAt(b.slot, sp);
      if (!inp.step) return;
      const r = this.tryStep(b, sp, w, inp.step === 'ok');
      if (!r) return;
      this.held.delete(`${b.slot}:${sp.id}`); b.busy = null;
      if (sp.kind === 'tree') { this.outcome = 'santas'; this.emit('star', b, 1); return; }
      this.meter = Math.min(METER_GOAL, this.meter + STEPS[sp.kind].points); this.cool.set(sp.id, SPOT_COOL);
      return;
    }
    b.busy = null;
    const l = Math.hypot(inp.mx, inp.mz);
    if (l < 0.05) { b.moving = false; return; }
    const sp = inp.run ? RUN : WALK;
    b.running = inp.run;
    b.x += (inp.mx / l) * sp * dt; b.z += (inp.mz / l) * sp * dt; b.yaw = Math.atan2(inp.mx, inp.mz);
    this.walkSound(b, dt, inp.run);
  }

  /** this santa's half-done work at a spot: fresh if never started or left alone longer than KEEP_SEC. Standing at it
   *  keeps it fresh */
  private heldAt(slot: number, sp: MissionSpot): Held {
    const key = `${slot}:${sp.id}`;
    let w = this.held.get(key);
    if (!w || this.time - w.at > KEEP_SEC) { w = { kind: sp.kind, done: 0, at: this.time }; this.held.set(key, w); }
    w.at = this.time;
    return w;
  }

  /** one step tried at a spot: the work sound (the star's own at the tree) or a slip. true when the last step is done */
  private tryStep(b: Body, sp: MissionSpot, s: StepState, ok: boolean): boolean {
    const r = stepResult(s, ok);
    this.emit(r.sound === 'slip' ? 'slip' : sp.kind === 'tree' ? 'star' : sp.kind, b, r.loud);
    return r.finished;
  }

  private stepBot(b: Body, dt: number) {
    const m = this.mind.get(b.slot)!;
    if (m.fake && !m.to) { // faking a mission in place: a step every beat, slipping now and then like a person
      b.moving = false; b.busy = m.fake.kind;
      m.steps ??= { kind: m.fake.kind, done: 0 };
      if ((m.beat -= dt) > 0) return;
      m.beat = this.r(...BOT_BEAT);
      if (this.tryStep(b, m.fake, m.steps, this.rand() >= BOT_SLIP)) { m.fake = null; m.steps = null; b.busy = null; m.rest = this.r(1, 3); }
      return;
    }
    if (!m.to) {
      if (m.rest > 0) { m.rest -= dt; b.moving = false; return; }
      if (this.rand() < FAKE_CHANCE) {
        const ground = this.spots.filter((s) => s.y < 0.5 && s.kind !== 'tree');
        let best = ground[0], bd = Infinity;
        for (const s of ground) { const d = Math.hypot(s.x - b.x, s.z - b.z); if (d < bd) { bd = d; best = s; } }
        m.fake = best; m.beat = this.r(...BOT_BEAT); m.to = { x: best.x + this.r(-0.6, 0.6), z: best.z + this.r(-0.6, 0.6) };
      } else { const p = this.pick(this.doors); m.to = { x: p.x + this.r(-2, 2), z: p.z + this.r(-2, 2) }; }
    }
    const dx = m.to.x - b.x, dz = m.to.z - b.z, d = Math.hypot(dx, dz);
    if (d < 0.3) { m.to = null; if (!m.fake) m.rest = this.r(1, 4); b.moving = false; return; }
    const k = Math.min(d, WALK * dt) / d;
    b.x += dx * k; b.z += dz * k; b.yaw = Math.atan2(dx, dz);
    this.walkSound(b, dt, false);
  }

  private walkSound(b: Body, dt: number, run: boolean) {
    b.moving = true;
    const t = (this.stepT.get(b.slot) ?? 0) - dt * (run ? 1.6 : 1); // running steps come quicker
    if (t <= 0) { this.emit('step', b, run ? RUN_LOUD : STEP_LOUD); this.stepT.set(b.slot, t + STEP_EVERY); } else this.stepT.set(b.slot, t);
  }

  private makeSpots() {
    const t = this.town, hs = [...t.houses].sort(() => this.rand() - 0.5);
    const add = (kind: MissionKind, x: number, z: number, y = 0, house: number | -1 = -1) => this.spots.push({ id: this.spots.length, kind, x, z, y, house });
    const kinds: MissionKind[] = ['list', 'list', 'stocking', 'stocking', 'wrap', 'wrap'];
    kinds.forEach((k, i) => { const d = doorOf(hs[i]); add(k, d.x, d.z, 0, hs[i].i); });
    for (const h of hs.slice(6, 8)) { const x = h.chimney.x + 0.9, z = h.chimney.z; add('chimney', x, z, floorAt(t, x, z), h.i); }
    for (const k of ['sleigh', 'sleigh', 'reindeer', 'reindeer'] as MissionKind[]) {
      const rd = this.pick(t.roads); add(k, this.r(rd.x0, rd.x1), this.r(rd.z0, rd.z1));
    }
    add('tree', t.plaza.x + t.plaza.r + 1.2, t.plaza.z);
  }

  private r(a: number, b: number) { return a + this.rand() * (b - a); }
  private pick<T>(a: T[]): T { return a[Math.floor(this.rand() * a.length)]; }
}
