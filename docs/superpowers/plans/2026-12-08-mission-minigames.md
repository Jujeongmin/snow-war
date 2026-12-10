# Mission Minigames Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace "hold E in the ring" with seven full-screen minigames whose slips make loud sounds the kids hear, while bots fake the same steps and slips.

**Architecture:** One shared mission table and a pure step rule live in `src/hunt/missions.ts`; the headless rules (`src/hunt/round.ts`, tests, balance tool) and the shipped page (`preview/hunt-spike.ts`) both import it, so tuned numbers carry over. The page gets a minigame host (`src/hunt/minigame/host.ts`) that opens a full-screen kraft-paper window over the game; 2D minigames draw on a canvas, 3D ones render a small close-up scene with the game's renderer. Each minigame reports `ok`/`slip` per step; the host turns that into sound events at the santa's spot.

**Tech Stack:** TypeScript, three.js, Canvas 2D, WebAudio, Bun (typecheck), Node test runner style (`node test/*.test.ts`).

**Spec:** `docs/superpowers/specs/2026-12-08-mission-minigames-design.md`

## Global Constraints

- Window covers the whole screen; mission opens with ONE press of E / touch '임무' button (no holding).
- Each minigame 5~10 s. Work sound per successful step 0.2~0.4 loud, slip sound 0.8~0.95; star work sound stays 0.95.
- A slip never blocks finishing; its only cost is sound. Star slip does not reset progress.
- Bots fake every non-tree mission with the same steps, at 1.2~2.5 s per step, slipping with `BOT_SLIP` (start 0.15). Bots never do the star.
- Fairness: kid AI gets only sound events (kind, place, loudness) and the public view. No "slip ⇒ real" logic anywhere in kid code.
- While open: movement/jump ignored; caught / snowball hit / round end / Esc close it. Half-done steps stay 20 s per spot; done spot cools 20 s.
- Carol while open: carol beat bar shows over the window, minigame paused (input ignored, time frozen), resumes after the carol.
- Danger while open: kid footsteps louder as kids approach; kid within 6 m → frost at screen edges, no direction.
- No instruction text in minigames: first open of each kind shows a hand-gesture hint animation only.
- Look: kraft paper / felt like the coach tag; follow the 9-slice seam checklist; margins on all sides, never full-bleed overflow. Mobile 375×812 fits; drag targets ≥ 44 px.
- 3D close-ups: smooth shading, no visible triangles (weld before `computeVertexNormals`, enough segments).
- Memory checklist: close-up scenes and minigame canvases are disposed on close; shared materials/textures are cached and never disposed per open.
- Sounds: synth placeholders first; 14 VARCO sounds (step + slip per mission) need a credit top-up ($8.40, balance ≈ $7.60).

## Review Focus

1. Caught (or snowball hit) while a window is open → window closes, input returns to the town, no stuck pointer lock or held key.
2. Carol starts while a window is open → beat bar visible above the window, minigame frozen, resumes on the same step afterwards.
3. Esc then reopen within 20 s → same step; after 20 s → from the start; reopening a cooled spot does nothing.
4. Phone rotated / window resized while open → canvas and close-up camera re-fit, nothing off screen.
5. Round reset (R / '다시') while open → window closed; `renderer.info.memory` returns to its value before the open.

Each line has a check in the task that owns it (Tasks 3, 3, 3, 3, 6).

---

### Task 1: Shared mission steps and the rules

**Files:**
- Create: `src/hunt/missions.ts`
- Modify: `src/hunt/rules.ts` (MissionDef), `src/hunt/sound.ts` (SoundKind), `src/hunt/round.ts` (doWork, stepBot, SantaInput), `src/hunt/kid.ts` (weight)
- Test: `test/hunt.test.ts`

**Interfaces:**
- Produces:
  - `export interface MissionSteps { steps: number; work: number; slip: number; points: number }`
  - `export const STEPS: Record<MissionKind, MissionSteps>` with values: list {3, 0.2, 0.8, 16}, wrap {3, 0.3, 0.85, 24}, stocking {3, 0.3, 0.85, 24}, chimney {2, 0.35, 0.9, 28}, sleigh {3, 0.35, 0.9, 40}, reindeer {2, 0.35, 0.9, 40}, tree {3, 0.95, 0.95, 0}
  - `export const BOT_SLIP = 0.15, BOT_BEAT: [number, number] = [1.2, 2.5], KEEP_SEC = 20`
  - `export interface StepState { kind: MissionKind; done: number }` and `export function stepResult(s: StepState, ok: boolean): { sound: 'work' | 'slip'; loud: number; finished: boolean }` — ok advances `done`, slip does not; `finished` when `done === steps`.
  - `SoundKind` gains `'slip'`. A slip event is `{ kind: 'slip', … loud: STEPS[k].slip }`.
  - `SantaInput` gains `step?: 'ok' | 'slip'` (one minigame step result this tick, only used while `act` is held at a spot).
- `MissionDef` loses `sec` and `loud` (points move to `STEPS`); `MISSIONS` keeps `kind` and `name` only.

- [ ] **Step 1: Write the failing tests** (in `test/hunt.test.ts`; replace 'louder missions pay more', 'holding a mission fills the meter and makes noise', 'letting go of a mission early gives nothing', 'bots fake missions without filling the meter')

```ts
test('louder work pays more', () => {
  const m = Object.entries(STEPS).filter(([k]) => k !== 'tree').sort((a, b) => a[1].work - b[1].work);
  for (let i = 1; i < m.length; i++) assert.ok(m[i][1].points >= m[i - 1][1].points);
  for (const [, s] of m) assert.ok(s.slip >= 0.8 && s.work <= 0.4);
});
test('a slip is loud and does not advance, an ok step does', () => {
  const s = { kind: 'sleigh' as const, done: 0 };
  assert.deepEqual(stepResult(s, false), { sound: 'slip', loud: STEPS.sleigh.slip, finished: false }); assert.equal(s.done, 0);
  stepResult(s, true); stepResult(s, true); assert.equal(stepResult(s, true).finished, true);
});
test('finishing every step fills the meter, slips only add noise', () => {
  // santa at a sleigh spot, act held, steps: ok, slip, ok, ok → meter += 40, one 'slip' event, three 'sleigh' events
});
test('walking off mid-mission keeps the step for 20 s at that spot', () => {
  // two ok steps, release act for 19 s, come back: one more ok finishes; then repeat with 21 s: needs all three again
});
test('bots fake the same steps and sometimes slip', () => {
  // 600 s with seed 3: bots make both <kind> and 'slip' events, meter stays 0, slip share of bot mission sounds within 0.08..0.25
});
test('a kid hearing a slip suspects whoever stands there, bot or not', () => {
  // KidBrain hears { kind: 'slip', loud: 0.9 } at a bot's spot → that bot's suspicion > 0.5
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `node test/hunt.test.ts`
Expected: FAIL — `STEPS` / `stepResult` not exported.

- [ ] **Step 3: Implement** `src/hunt/missions.ts` (table + `stepResult`), then switch `round.ts`: real santa work advances only on `inp.step` (emits `<kind>` at `work` loudness on ok, `'slip'` on slip); bots emit one step per `BOT_BEAT` interval with `BOT_SLIP` chance of slip; half-done work kept per `(slot, spot)` for `KEEP_SEC`. Star: three ok/slip steps at 0.95 replace `STAR_SEC` holding. `kid.ts` `weight`: missions → `STEPS[k].work`, `slip: 1`.

- [ ] **Step 4: Run tests**

Run: `node test/hunt.test.ts` then `bun run typecheck`
Expected: all pass, `tsc --noEmit` clean.

- [ ] **Step 5: Commit** `hunt: missions are steps; slips are loud; bots slip too`

### Task 2: Balance with slips

**Files:**
- Modify: `tools/hunt-balance.ts`, `src/hunt/missions.ts` (`BOT_SLIP`), `src/hunt/round.ts` (`FAKE_CHANCE`)

**Interfaces:**
- Consumes: `STEPS`, `BOT_SLIP`, `BOT_BEAT`, `SantaInput.step` from Task 1.

- [ ] **Step 1:** Script santas send one `step` per 1.5 s at a spot: careful slips 5 %, careless 35 % (write this assumption in the header comment, next to the carol one).
- [ ] **Step 2:** Run `node tools/hunt-balance.ts 100` for `BOT_SLIP` ∈ {0.1, 0.15, 0.2} and `FAKE_CHANCE` ∈ {0.2, 0.25, 0.3}. Expected target at normal: careful survival ≈ 70 %, careless caught ≈ 70 %, wrong throws per round not above today's.
- [ ] **Step 3:** Set the chosen values; paste the normal-level table into the commit message.
- [ ] **Step 4:** `node test/hunt.test.ts` passes.
- [ ] **Step 5: Commit** `hunt: balance BOT_SLIP and FAKE_CHANCE for step missions`

### Task 3: Minigame host on the page, with the nice-list minigame

**Files:**
- Create: `src/hunt/minigame/host.ts`, `src/hunt/minigame/judge.ts`, `src/hunt/minigame/list.ts`, `test/minigame.test.ts`
- Modify: `preview/hunt-spike.ts` (use `STEPS`/`stepResult`, open/close, bots fake steps, carol pause, frost, movement block), `preview/hunt-spike.html` (`#mg` window markup + CSS), `src/hunt/i18n.ts` (no new sentences; only `aria-label` close word)

**Interfaces:**
- Produces (`host.ts`):
  - `export interface Minigame { readonly kind: MissionKind; mount(el: HTMLElement): void; resume(done: number): void; update(dt: number): void; resize(): void; dispose(): void }`
  - A minigame calls `ctx.step(ok: boolean)` for each step result; `ctx` given at construction: `export interface MgCtx { step(ok: boolean): void; renderer: THREE.WebGLRenderer }`
  - `export class MinigameHost { open(kind: MissionKind, spotId: number, ctx: MgCtx): void; close(): void; get isOpen(): boolean; paused: boolean; frost: number /* 0..1 */; update(dt: number): void }`
  - `export const MAKERS: Partial<Record<MissionKind, (ctx: MgCtx) => Minigame>>` — each minigame file registers itself.
- Produces (`judge.ts`, pure, no DOM): `pickName(wanted: readonly string[], picked: string): boolean`, `cutOff(distPx: number, panelPx: number): boolean` (slip when > 3.5 % of panel width), `boltState(turned: number, target: number): 'more' | 'ok' | 'slip'` (ok within ±0.18 rad on release, slip once past target + 0.4), `brushOk(strokeAngle: number, grainAngle: number): 'ok' | 'slip' | 'none'` (<45° ok, >135° slip), `scrubSlip(pxPerSec: number, panelPx: number): boolean` (> 2.2 panel widths / s), `starOff(offset: number): boolean` (|offset| > 0.12 of the spike gap), `inMouth(x: number, y: number, mouth: { x: number; y: number; w: number; h: number; tilt: number }): boolean`.

- [ ] **Step 1: Write failing tests** in `test/minigame.test.ts` for every `judge.ts` function, one ok case and one slip case each, with the thresholds above as exact numbers.
- [ ] **Step 2:** `node test/minigame.test.ts` → FAIL (module missing).
- [ ] **Step 3:** Implement `judge.ts`; tests pass.
- [ ] **Step 4:** Implement `host.ts`: full-screen `#mg` with kraft-paper 9-slice frame (seam underlay per checklist), close button (≥ 44 px), Esc closes; per-spot `done` kept 20 s; `paused` freezes `update` and ignores pointer input; `frost` drives an edge vignette (CSS radial mask, no direction).
- [ ] **Step 5:** Implement `list.ts` (2D canvas): a scroll of 14 names (from i18n-free name pool per language, drawn), a note with 3 wanted names; drag to scroll, tap a name to tick; wrong tick = `step(false)` + scroll unrolls animation; 3 right ticks finish. First-open hand hint: a drawn mitten drags then taps.
- [ ] **Step 6:** Wire into `hunt-spike.ts`: E / '임무' tap at a free spot opens the host (no holding); while open no movement/jump; `ctx.step` → `stepResult` → `emit(kind | 'slip', me, loud)` and meter on finish; caught / hit / outcome / reset close it; when `myCarol()` the host is `paused` and the carol bar (`#carol`) is raised above `#mg` (z-index); frost = clamp((6 − nearest kid m) / 3, 0, 1); kid footsteps gain +0.5 dB per metre under 10 m while open. Bots: replace `fake.sec` loop with `BOT_BEAT` steps and `BOT_SLIP` slips. My santa's body and faking bots play the same work pose (the one the hold used today). The page's meter keeps today's pace: page points = `STEPS[k].points * 0.5` (today's `MIS.pts` are exactly half the rules' points). Placeholder synth for `list` step (pen tick) and slip (paper unroll).
- [ ] **Step 7: Verify in the browser** (`preview_start` the hunt page): open list at desktop and 375×812; finish with one slip (debug overlay G shows kid suspicion jump at my slot); Esc at step 2, reopen within 20 s → step 2; wait 21 s → step 0; get caught while open → closed and WASD works; start a carol near me while open → bar on top, minigame frozen, resumes; press R while open → closed; `renderer.info.memory` before open == after close.
- [ ] **Step 8:** `node test/hunt.test.ts && node test/minigame.test.ts && bun run typecheck`
- [ ] **Step 9: Commit** `hunt: full-screen minigame window; nice list`

### Task 4: Wrap-a-gift (2D)

**Files:** Create `src/hunt/minigame/wrap.ts`; modify `preview/hunt-spike.ts` (synth sounds)
**Interfaces:** Consumes `Minigame`, `MgCtx`, `MAKERS`, `cutOff` from Task 3.

- [ ] **Step 1:** Implement: step 1 cut along a dashed curve (drag; `cutOff` → slip = tear animation, the cut continues), step 2 fold three flaps (tap each in order shown by the creases), step 3 draw a loop round the knot (closed path around the bow centre). Hand hint on first open.
- [ ] **Step 2:** Synth: scissors snip (work), paper rip (slip).
- [ ] **Step 3: Verify in browser** desktop + 375×812: clean finish ≈ 6–8 s; a deliberate off-line cut gives one slip event and the cut still finishes.
- [ ] **Step 4:** typecheck + both test files pass.
- [ ] **Step 5: Commit** `hunt: wrap-a-gift minigame`

### Task 5: Fill-a-stocking (2D)

**Files:** Create `src/hunt/minigame/stocking.ts`; modify `preview/hunt-spike.ts`
**Interfaces:** Consumes `inMouth` and the Task 3 host interfaces.

- [ ] **Step 1:** Implement: three gifts on a mantel shelf, drag each into a swaying stocking mouth (`inMouth` with current tilt); drop outside = gift falls with bounce animation + `step(false)`, gift returns to shelf.
- [ ] **Step 2:** Synth: soft thump into felt (work), toy squeak + floor clunk (slip).
- [ ] **Step 3: Verify in browser** desktop + mobile: touch drag works, targets ≥ 44 px.
- [ ] **Step 4:** typecheck + tests.
- [ ] **Step 5: Commit** `hunt: fill-a-stocking minigame`

### Task 6: Close-up 3D harness and sleigh repair

**Files:** Create `src/hunt/minigame/closeup.ts`, `src/hunt/minigame/sleigh.ts`; modify `preview/hunt-spike.ts` (skip the town render while a 3D minigame is open), `src/town/sleigh.ts` (smooth runner/bolt close-up parts if needed)
**Interfaces:**
- Produces `export class Closeup { scene: THREE.Scene; cam: THREE.PerspectiveCamera; constructor(renderer: THREE.WebGLRenderer); fit(el: HTMLElement): void; render(): void; pick(x: number, y: number): THREE.Intersection | null; dispose(): void }` — warm key + cool fill + hemisphere light, own environment, scissor/viewport into the window's inner rect.
- Consumes `boltState` (Task 3), `sleighBody` (exported from `src/town/sleigh.ts`).

- [ ] **Step 1:** Implement `Closeup` (disposes its own geometries/materials it created, never the shared sleigh template materials).
- [ ] **Step 2:** Implement sleigh minigame: runner close-up with three bolts; drag in a circle round a bolt to turn it; release in the ok band → tight (`step(true)`); turning past `target + 0.4` → bolt springs out with a little bounce, `step(false)`, bolt resets to loose.
- [ ] **Step 3:** Synth: ratchet clicks (work), metal ping + clatter (slip).
- [ ] **Step 4: Verify in browser:** close-up has no visible facets; 5 open/close cycles → `renderer.info.memory.geometries/textures` back to the start value; R while open closes it.
- [ ] **Step 5:** typecheck + tests.
- [ ] **Step 6: Commit** `hunt: 3D close-up harness; sleigh repair minigame`

### Task 7: Reindeer care (3D)

**Files:** Create `src/hunt/minigame/reindeer.ts`
**Interfaces:** Consumes `Closeup`, `brushOk`, `reindeer()` from `src/town/sleigh.ts`.

- [ ] **Step 1:** Implement: flank close-up with fur grain arrows painted faintly; step 1 brush three strokes along the grain (`brushOk`; against = reindeer snorts and stamps, `step(false)`); step 2 drag the scoop from the bale to the trough.
- [ ] **Step 2:** Synth: brush swish (work), snort + hoof stamp (slip).
- [ ] **Step 3: Verify in browser** (desktop + mobile), smoothness close-up.
- [ ] **Step 4:** typecheck + tests.
- [ ] **Step 5: Commit** `hunt: reindeer care minigame`

### Task 8: Chimney check (3D)

**Files:** Create `src/hunt/minigame/chimney.ts`
**Interfaces:** Consumes `Closeup`, `scrubSlip`.

- [ ] **Step 1:** Implement: looking down into the chimney top (brick lathe, smooth); step 1 lift the cap (drag up); step 2 scrub the soot ring with the brush until a gauge fills; scrubbing faster than `scrubSlip` drops a soot clump down the flue, `step(false)`, gauge keeps its value.
- [ ] **Step 2:** Synth: bristle scrub (work), soot avalanche rumble (slip).
- [ ] **Step 3: Verify in browser** on a roof spot (jump up), desktop + mobile.
- [ ] **Step 4:** typecheck + tests.
- [ ] **Step 5: Commit** `hunt: chimney check minigame`

### Task 9: Hang the star (3D, win path)

**Files:** Create `src/hunt/minigame/star.ts`; modify `preview/hunt-spike.ts` (star opens the host instead of the 5 s hold)
**Interfaces:** Consumes `Closeup`, `starOff`, `TownTree` star geometry (reuse its shape: export a `starGeometry()` from `src/town/tree.ts`).

- [ ] **Step 1:** Implement: tree top close-up; step 1 the star swings on a string, tap to drop it onto the spike (`starOff` → slip: star slides, baubles clatter, retry); step 2 push it down (drag); step 3 plug the bulb wire (drag plug to socket). Finish → `outcome = 'win'`, tree star lit as today.
- [ ] **Step 2:** Synth: soft click (work, 0.95), sliding star + baubles crash (slip).
- [ ] **Step 3: Verify in browser:** win path end to end (debug: set meter 100), carol during star still pauses it.
- [ ] **Step 4:** typecheck + tests.
- [ ] **Step 5: Commit** `hunt: hang-the-star minigame`

### Task 10: VARCO sounds

**Files:** Create `public/sfx/hunt/raw/<kind>-work.ogg`, `<kind>-slip.ogg` (14); modify `preview/sound-check.html` (add the 14 with auto trims), `preview/hunt-spike.ts` (AudioBuffer playback replaces synth)
**Interfaces:** none new.

- [ ] **Step 1:** Ask the user to top up VARCO credits (need $8.40); wait for the yes.
- [ ] **Step 2:** Generate 14 with `sfx_generate` (one prompt each, the slip descriptions from the spec table).
- [ ] **Step 3:** Add them to `sound-check.html`; hand the page to the user; wait for the verdicts.
- [ ] **Step 4:** Trim, convert, load as AudioBuffers (web-game-audio skill: GainNode volume, unlock on gesture); synth stays as fallback when a file fails to load.
- [ ] **Step 5: Verify in browser:** every minigame plays its own work/slip sound; volume follows distance.
- [ ] **Step 6: Commit** `hunt: VARCO sounds for every minigame`
