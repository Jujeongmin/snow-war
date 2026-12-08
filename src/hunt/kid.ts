// The AI kid. It knows only what a human kid knows: the public view (bodies, no bot flag) and the clues it hears.
// Imports are limited to view, sound, rules, missions (loudness only) and the Kid type on purpose (a test checks this file's imports).
//
// Suspicion: a clue's loudness is split over the bodies inside its fuzzy circle (alone = all of it, in a crowd = a
// little each). Seen running within 12 m: +0.3 a second. Started moving right after a clue near it: +0.3. A move
// heard inside a freeze is a loud clue (1.5), so a kid works out who could not stand still. Everything fades ×0.97 a second. After a wrong throw the kid wants more proof for a while. Over the threshold, the kid walks up, blows the freeze whistle
// to make sure (if it can), then throws. With no snowballs it goes to the pile; with nothing to go on it wanders the crowd and
// now and then leaves a bell trap.
import { THROW_RANGE } from './rules.ts';
import { STEPS } from './missions.ts';
import type { Clue, SoundKind } from './sound.ts';
import type { Kid } from './tools.ts';
import type { PublicView, SeenBody } from './view.ts';

export interface Knobs { hearMul: number; errMul: number; react: number; threshold: number }
export const KNOBS: Record<'easy' | 'normal' | 'hard', Knobs> = {
  easy: { hearMul: 0.7, errMul: 1.4, react: 0.8, threshold: 3.6 },
  normal: { hearMul: 1, errMul: 1, react: 0.5, threshold: 3.1 },
  hard: { hearMul: 1.2, errMul: 0.8, react: 0.3, threshold: 2.4 },
};
export type KidIntent = { kind: 'walk'; x: number; z: number } | { kind: 'throw'; slot: number } | { kind: 'freeze' } | { kind: 'trap' } | { kind: 'refill' };

const SEE = 12, RUN_SUS = 0.3, START_SUS = 0.3, FADE = 0.95, TRAP_EVERY = 45;
/** how much a sound says "real santa" (grumble is a bot telling off a kid: says nothing) */
function weight(k: SoundKind): number {
  if (k in STEPS) return STEPS[k as keyof typeof STEPS].work;
  return ({ step: 0.15, trap: 2.5, freezeMove: 1.5, rescue: 0.6, star: 1, grumble: 0, slip: 1 } as Record<string, number>)[k] ?? 0;
}

export class KidBrain {
  suspicion = new Map<number, number>();
  private readonly me: Kid; private readonly k: Knobs; private readonly rand: () => number;
  private wait = 0; private last: KidIntent = { kind: 'walk', x: 0, z: 0 };
  private wasMoving = new Map<number, boolean>();
  private recent: { x: number; z: number; r: number; t: number }[] = [];
  private lead: { x: number; z: number; t: number } | null = null;
  private roam: { x: number; z: number } | null = null;
  private trapT = TRAP_EVERY * 0.5; private froze = new Set<number>(); private threw: { slot: number; t: number } | null = null;
  /** burned by a wrong throw: wants more proof for a while (+0.6 of the threshold per miss, fading over ~25 s) */
  private doubt = 0;

  constructor(me: Kid, knobs: Knobs, seed: number) {
    this.me = me; this.k = knobs;
    let s = seed >>> 0; this.rand = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }

  think(dt: number, view: PublicView, clues: Clue[]): KidIntent {
    const now = view.time, me = this.me, free = view.bodies.filter((b) => !b.jailed);
    const f = Math.pow(FADE, dt);
    for (const [s, v] of this.suspicion) this.suspicion.set(s, v * f);
    const add = (s: number, v: number) => this.suspicion.set(s, (this.suspicion.get(s) ?? 0) + v);
    // clues
    for (const c of clues) {
      if (c.kind === 'grumble') { if (this.threw && now - this.threw.t < 3) { this.suspicion.set(this.threw.slot, -2); this.doubt += 0.6; this.threw = null; } continue; } // that one was a bot
      const w = weight(c.kind) * this.k.hearMul; if (w <= 0) continue;
      const r = c.err * this.k.errMul, inside = free.filter((b) => Math.hypot(b.x - c.x, b.z - c.z) <= r);
      for (const b of inside) add(b.slot, w / inside.length);
      this.recent.push({ x: c.x, z: c.z, r: r + 2, t: now });
      if (c.kind !== 'step' && (!this.lead || w >= 0.4)) this.lead = { x: c.x, z: c.z, t: now };
    }
    this.recent = this.recent.filter((c) => now - c.t < 3);
    // eyes
    for (const b of free) {
      const near = Math.hypot(b.x - me.x, b.z - me.z) <= SEE;
      if (near && b.running) add(b.slot, RUN_SUS * dt);
      if (near && b.moving && this.wasMoving.get(b.slot) === false && this.recent.some((c) => Math.hypot(b.x - c.x, b.z - c.z) <= c.r)) add(b.slot, START_SUS);
      this.wasMoving.set(b.slot, b.moving);
    }
    this.trapT -= dt; this.doubt = Math.max(0, this.doubt - dt / 25);
    // decide (a person needs a moment to react)
    this.wait -= dt;
    if (this.wait > 0) return this.last;
    this.wait = this.k.react;
    return (this.last = this.decide(view, free));
  }

  private decide(view: PublicView, free: SeenBody[]): KidIntent {
    const me = this.me;
    if (me.balls <= 0) return { kind: 'refill' };
    const need = this.k.threshold * (1 + this.doubt);
    let top: SeenBody | null = null, best = need;
    for (const b of free) { const v = this.suspicion.get(b.slot) ?? 0; if (v > best) { best = v; top = b; } }
    if (top) {
      const d = Math.hypot(top.x - me.x, top.z - me.z);
      if (d > THROW_RANGE - 2) return { kind: 'walk', x: top.x, z: top.z };
      // not sure yet: a freeze tells (bots always stand still)
      if (best < need * 1.6 && me.freezeCd <= 0 && !this.froze.has(top.slot) && d < 8) { this.froze.add(top.slot); return { kind: 'freeze' }; }
      if (me.cooldown <= 0) { this.threw = { slot: top.slot, t: view.time }; return { kind: 'throw', slot: top.slot }; }
      return { kind: 'walk', x: top.x, z: top.z };
    }
    if (this.lead && view.time - this.lead.t < 12) {
      if (Math.hypot(this.lead.x - me.x, this.lead.z - me.z) > 3) return { kind: 'walk', x: this.lead.x, z: this.lead.z };
      this.lead = null;
    }
    if (this.trapT <= 0 && me.traps > 0) { this.trapT = TRAP_EVERY; return { kind: 'trap' }; }
    if (!this.roam || Math.hypot(this.roam.x - me.x, this.roam.z - me.z) < 2) {
      const b = free[Math.floor(this.rand() * free.length)];
      this.roam = b ? { x: b.x + (this.rand() - 0.5) * 8, z: b.z + (this.rand() - 0.5) * 8 } : { x: me.x, z: me.z };
    }
    return { kind: 'walk', x: this.roam.x, z: this.roam.z };
  }
}
