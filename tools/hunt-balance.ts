// Balance check for Real Santa Hunt: scripted santas against AI kids, many rounds, headless.
//   node tools/hunt-balance.ts [rounds per cell = 100] [santas = 1]
// Prints, per kid level and santa style: santa win rate, survival (never caught), mean time caught, mean meter and
// how many bots the kids hit by mistake per round (a human-like kid should not spam wrong throws).
// Assumption, not play: a careful santa keeps a whole carol 90% of the time, a careless one 50% (a slip = one missed beat).
// Missions: a scripted santa at a spot does one minigame step every 1.5 s; a careful one slips 5% of steps, a careless one 35%.
//   BOT_SLIP=<n> FAKE_CHANCE=<n> override the two tuned values for a sweep.
import { Round, type Outcome, type SantaInput } from '../src/hunt/round.ts';
import { METER_GOAL, ROUND_SEC, kidSlots } from '../src/hunt/rules.ts';
import { hear, type Clue } from '../src/hunt/sound.ts';
import { viewOf } from '../src/hunt/view.ts';
import { KNOBS, KidBrain } from '../src/hunt/kid.ts';
import { checkTraps, judgeCarol, newKid, placeTrap, refill, startCarol, throwAt, tickKid, type Carol, type Trap } from '../src/hunt/tools.ts';
import { jailSpot, pileSpot } from '../src/hunt/jail.ts';
import { makeTown, rng } from '../src/town/world.ts';

export type SantaStyle = 'careful' | 'careless';
type Level = 'easy' | 'normal' | 'hard';
const town = makeTown(), DT = 1 / 10, KID_SPEED = 3, STEP_SEC = 1.5;
const QUIET = new Set(['list', 'wrap', 'stocking']), GROUND = (y: number) => y < 0.5;

export function playOut(seed: number, style: SantaStyle, level: Level, santas: number) {
  const r = new Round(town, santas, seed), rand = rng(seed * 31 + 7), p = pileSpot(town), jl = jailSpot(town);
  const kids = Array.from({ length: kidSlots(4 * santas) }, (_, i) => {
    const k = newKid(i, p.x + (i % 3) * 2 - 2, p.z + 4 + Math.floor(i / 3) * 2, false);
    return { k, brain: new KidBrain(k, KNOBS[level], seed * 17 + i) };
  });
  const traps: Trap[] = [], carols: Carol[] = []; 
  let late: typeof r.sounds = []; // sounds made after the step (a bot grumbling at a throw) reach the kids next tick
  const goals = new Map<number, { x: number; z: number; id: number; rest: number }>();
  const beatOk = style === 'careful' ? 0.9 : 0.5, slipP = style === 'careful' ? 0.05 : 0.35;
  const beat = new Map<number, number>();
  let caughtAt: number | null = null, wrong = 0;
  const pickGoal = (n: number) => {
    const me = r.bodies[n];
    if (r.meter >= METER_GOAL) { const t = r.spots.find((s) => s.kind === 'tree')!; return { x: t.x, z: t.z, id: t.id, rest: 0 }; }
    let cands = r.spots.filter((s) => GROUND(s.y) && s.kind !== 'tree' && (r.cool.get(s.id) ?? 0) <= 0);
    if (style === 'careful') {
      const quiet = cands.filter((s) => QUIET.has(s.kind));
      const covered = quiet.filter((s) => r.bodies.filter((b) => !r.isSanta(b.slot) && Math.hypot(b.x - s.x, b.z - s.z) < 8).length >= 2);
      cands = covered.length ? covered : quiet;
    }
    cands.sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z));
    const s = style === 'careless' ? cands[0] : cands[Math.floor(rand() * Math.min(3, cands.length))];
    return s ? { x: s.x, z: s.z, id: s.id, rest: style === 'careful' ? 1 + rand() * 3 : 0 } : null;
  };
  for (let t = 0; t < ROUND_SEC + 1 && !r.outcome; t += DT) {
    const inputs = new Map<number, SantaInput>();
    const jailed = r.santasIn.filter((n) => r.bodies[n].jailed);
    for (const n of r.santasIn) {
      const me = r.bodies[n]; if (me.jailed) continue;
      // a free teammate goes to the jail when someone is caught
      let g = jailed.length ? { x: jl.x + 1, z: jl.z, id: -1, rest: 0 } : goals.get(n);
      if (!g || (g.id >= 0 && (r.cool.get(g.id) ?? 0) > 0)) { g = pickGoal(n) ?? undefined; if (g) goals.set(n, g); }
      if (!g) { inputs.set(n, { mx: 0, mz: 0, run: false, act: false }); continue; }
      const kidNear = kids.some(({ k }) => Math.hypot(k.x - me.x, k.z - me.z) < 10);
      const dx = g.x - me.x, dz = g.z - me.z, d = Math.hypot(dx, dz);
      if (d > 1) {
        if (g.rest > 0 && style === 'careful') { g.rest -= DT; inputs.set(n, { mx: 0, mz: 0, run: false, act: false }); continue; } // dawdle like a bot
        inputs.set(n, { mx: dx, mz: dz, run: style === 'careless' && rand() < 0.7, act: false });
      } else {
        const act = !(style === 'careful' && kidNear && g.id >= 0), inp: SantaInput = { mx: 0, mz: 0, run: false, act };
        const b = (beat.get(n) ?? STEP_SEC) - DT;
        if (act && g.id >= 0 && b <= 0) { inp.step = rand() < slipP ? 'slip' : 'ok'; beat.set(n, STEP_SEC); } else beat.set(n, act ? b : STEP_SEC);
        inputs.set(n, inp);
      }
    }
    r.step(DT, inputs);
    if (caughtAt === null && r.santaSlots.some((n) => r.bodies[n].jailed)) caughtAt = r.time;
    checkTraps(r, traps);
    for (let i = carols.length - 1; i >= 0; i--) if (r.time > carols[i].t + 3) {
      const c = carols[i], presses = new Map<number, number[]>();
      for (const n of r.santasIn) { const ok = rand() < beatOk; presses.set(n, c.beats.filter((_, i) => ok || i !== 2)); } // a slip misses one beat
      judgeCarol(r, c, presses); carols.splice(i, 1);
    }
    const view = viewOf(r), heardNow = [...r.sounds, ...late]; late = [];
    const before = r.sounds.length;
    for (const { k, brain } of kids) {
      tickKid(k, DT);
      const clues = heardNow.map((e) => hear(k.x, k.z, e, rand)).filter((c): c is Clue => !!c);
      const it = brain.think(DT, view, clues);
      const go = (x: number, z: number) => { const dx = x - k.x, dz = z - k.z, l = Math.hypot(dx, dz); if (l > 0.1) { const m = Math.min(l, KID_SPEED * DT) / l; k.x += dx * m; k.z += dz * m; } };
      if (it.kind === 'walk') go(it.x, it.z);
      else if (it.kind === 'throw') { if (throwAt(r, k, it.slot) === 'bot') wrong++; }
      else if (it.kind === 'carol') { const c = startCarol(r, k); if (c) carols.push(c); }
      else if (it.kind === 'trap') placeTrap(r, k, traps);
      else if (it.kind === 'refill') { go(p.x, p.z); refill(r, k); }
    }
    late = r.sounds.slice(before);
  }
  return { outcome: r.outcome as Outcome, caughtAt, meter: r.meter, wrong };
}

if (import.meta.main) {
  const N = Number(process.argv[2] ?? 100), S = Number(process.argv[3] ?? 1);
  console.log(`${N} rounds per row, ${S} santa(s), ${kidSlots(4 * S)} AI kids\n`);
  console.log('level   style     santa win  survive  caught at  meter  wrong hits');
  for (const level of ['easy', 'normal', 'hard'] as Level[]) for (const style of ['careful', 'careless'] as SantaStyle[]) {
    let win = 0, live = 0, at = 0, nat = 0, meter = 0, wrong = 0;
    for (let i = 0; i < N; i++) {
      const o = playOut(1000 + i, style, level, S);
      if (o.outcome === 'santas') win++;
      if (o.caughtAt === null) live++; else { at += o.caughtAt; nat++; }
      meter += o.meter; wrong += o.wrong;
    }
    const pc = (v: number) => `${Math.round((v / N) * 100)}%`.padStart(4);
    console.log(`${level.padEnd(7)} ${style.padEnd(9)} ${pc(win).padStart(9)} ${pc(live).padStart(8)} ${(nat ? `${Math.round(at / nat)}s` : '-').padStart(9)} ${String(Math.round(meter / N)).padStart(6)} ${(wrong / N).toFixed(1).padStart(10)}`);
  }
}
