# "얼음!" 호루라기 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the kid's carol tool with a freeze whistle: everyone in range freezes, bots go silent, and any sound a real santa makes before the release whistle is a loud clue.

**Architecture:** The rules model (`src/hunt/`) gets a `Freeze` in place of `Carol` (start, who is inside, judging a move), the kid brain hears `freezeMove`; the page (`preview/hunt-spike.ts`), which runs its own copy of the round, swaps its carol code for freeze code (bots stop, my moves are watched, frost and quiet on screen). Whistle, release and crunch sounds are generated with Verse8 (VARCO model) and played as samples.

**Tech Stack:** TypeScript, three.js, WebAudio, node test runner (`node test/*.test.ts`), Verse8 `sfx_generate`.

**Spec:** `docs/superpowers/specs/2026-12-08-freeze-whistle-design.md`

## Global Constraints

- Whistle cooldown 30 s, radius 10 (the carol's values, renamed `FREEZE_COOLDOWN`, `FREEZE_RADIUS`).
- Freeze length random 2.0–3.0 s; grace 0.35 s after the whistle; one `freezeMove` event per santa per 1 s at most; `freezeMove` loud 0.8.
- Bots: frozen in pose, no mission or step sounds while frozen.
- A sound event from inside an active freeze zone counts ×2 for page kids (spec: "의심을 크게").
- No words on screen for the freeze (frost + quiet only). No voice samples.
- Names: `freeze`, `startFreeze`, `freezeMove`, `t-whistle`, `Freeze`, `freezeCd`.
- Every user-facing text in ko, en, ja.

## Review Focus

- Whistle while my mission window is open: window stays, no beat bar; a step made during the freeze is heard with ×2 weight.
- Two kids whistle over each other: a santa inside both is frozen until the later release.
- A jailed santa inside the zone: never judged.
- Freeze ends by round reset (R) mid-freeze: no frost or quiet left over.
- Touch: the old 호호 button is gone; the act button only opens missions.

---

### Task 1: Rules model — Freeze replaces Carol

**Files:**
- Modify: `src/hunt/rules.ts`, `src/hunt/tools.ts`, `src/hunt/sound.ts`, `src/hunt/kid.ts`, `src/hunt/view.ts` (comment), `tools/hunt-balance.ts`
- Test: `test/hunt.test.ts`

**Interfaces:**
- Produces (`rules.ts`): `FREEZE_COOLDOWN = 30`, `FREEZE_RADIUS = 10`, `FREEZE_MIN = 2`, `FREEZE_MAX = 3`, `FREEZE_GRACE = 0.35`, `FREEZE_TELL_GAP = 1`. `CAROL_*` removed.
- Produces (`tools.ts`): `Kid.freezeCd` (was `carolCd`); `interface Freeze { x: number; z: number; t: number; end: number; told: Map<number, number> }`; `startFreeze(r: Round, kid: Kid, rand: () => number): Freeze | null`; `inFreeze(f: Freeze, x: number, z: number, t: number): boolean` (inside radius and `f.t <= t < f.end`); `freezeMove(r: Round, f: Freeze, slot: number, t: number): boolean` — true and pushes `{ kind: 'freezeMove', loud: 0.8 }` at the santa when the santa is free, inside, past the grace and not told within `FREEZE_TELL_GAP`. `judgeCarol`, `startCarol`, `BEAT_SLACK` removed.
- Produces (`sound.ts`): `SoundKind` has `'freezeMove'`, not `'carolOff'`.
- Produces (`kid.ts`): intent `{ kind: 'freeze' }` (was `carol`), weight `freezeMove: 1.5`; brain field `sang` renamed `froze`.

- [ ] **Step 1: Replace the two carol tests and the kid-hearing test** with:

```ts
test('freeze: a santa who moves after the grace is heard once a second', () => {
  const r = new Round(town, 1, 10); const s = r.bodies[r.santaSlots[0]]; const k = kidAt(s.x + 2, s.z);
  const f = startFreeze(r, k, () => 0.5)!; assert.ok(f); assert.equal(k.freezeCd, FREEZE_COOLDOWN);
  assert.equal(f.end - f.t, 2.5); assert.equal(startFreeze(r, k, () => 0.5), null);
  r.sounds = [];
  assert.equal(freezeMove(r, f, s.slot, f.t + 0.2), false); // still in the grace
  assert.equal(freezeMove(r, f, s.slot, f.t + 0.5), true);
  assert.equal(freezeMove(r, f, s.slot, f.t + 0.9), false); // told less than a second ago
  assert.equal(freezeMove(r, f, s.slot, f.t + 1.6), true);
  assert.equal(freezeMove(r, f, s.slot, f.end + 0.1), false); // released
  assert.deepEqual(r.sounds.map((e) => [e.kind, e.loud]), [['freezeMove', 0.8], ['freezeMove', 0.8]]);
});
test('freeze does not reach a santa out of range or in jail', () => {
  const r = new Round(town, 1, 10); const s = r.bodies[r.santaSlots[0]];
  const f = startFreeze(r, kidAt(s.x + FREEZE_RADIUS + 5, s.z), () => 0)!;
  assert.equal(freezeMove(r, f, s.slot, f.t + 1), false);
  const g = startFreeze(r, kidAt(s.x + 1, s.z), () => 0)!; s.jailed = true;
  assert.equal(freezeMove(r, g, s.slot, g.t + 1), false);
});
test('a kid hearing a move in a freeze suspects the santa standing there', () => {
  // same body as the old carol test, with one event: { kind: 'freezeMove', x: 0.5, z: 0, err: 2.5, t: 1 }
  // asserts: suspicion of slot 0 >= KNOBS.normal.threshold; slots 1 and 2 stay 0
});
```

Keep `'the view never says who missed a carol beat'` but rename it `'the view never says who moved in a freeze'` (same assertion). Update `kidAt` to `freezeCd: 0`, the imports, and the scripted-santa loop at the bottom: a careful santa never moves in a freeze; a careless one is judged with `freezeMove` at the 0.5 s mark of each freeze.

- [ ] **Step 2: Run** `node test/hunt.test.ts` — Expected: FAIL (`startFreeze` is not exported).
- [ ] **Step 3: Implement** the Interfaces above. `startFreeze`: `end = t + FREEZE_MIN + rand() * (FREEZE_MAX - FREEZE_MIN)`. Kid brain: replace the carol branch (`best < need * 1.6 && freezeCd <= 0 && !froze.has(top.slot) && d < 8`). In `tools/hunt-balance.ts`, careful santas move in 5% of freezes, careless in 50%, a mover is judged once at `t + 0.5`.
- [ ] **Step 4: Run** `node test/hunt.test.ts && node test/minigame.test.ts && bun run typecheck` — Expected: all pass. Run `node tools/hunt-balance.ts` and ledger the normal-level numbers (no target change; the playtest judges).
- [ ] **Step 5: Commit** `hunt rules: freeze whistle replaces the carol`

### Task 2: Whistle, release and crunch sounds (VARCO)

**Files:**
- Create: `public/sfx/hunt/whistle.ogg`, `public/sfx/hunt/whistle-end.ogg`, `public/sfx/hunt/crunch.ogg`
- Modify: `preview/sound-check.html` (carol / ho-ho entries and the carol scene out; whistle, release, crunch entries and a "freeze scene" in)

- [ ] **Step 1:** Generate with `mcp__verse8__sfx_generate` (duration 2/2/1): one long sharp referee whistle blast with a little frosty air; two short quick whistle peeps; one boot crunching into fresh snow. Keep the best of up to 3 takes each; trim with ffmpeg `atrim` + 10 ms/80 ms fades; peak −3 dB.
- [ ] **Step 2:** Sound-check "freeze scene": whistle → 0.4 s town ambience ducks to 25% → 2.5 s quiet → one crunch at 1.4 s (the "miss" version) → release peeps → ambience back.
- [ ] **Step 3: Verify** each file with ffprobe (length, peak) and the page loads without console errors.
- [ ] **Step 4: Commit** `sound: freeze whistle, release and snow crunch (VARCO)`

### Task 3: Page — freeze in play

**Files:**
- Modify: `preview/hunt-spike.ts`, `preview/hunt-spike.html`, `src/hunt/i18n.ts`, `src/hunt/minigame/host.ts` (comment only: no carol)
- Delete: `src/hunt/carol-fx.ts`

**Interfaces:**
- Consumes: Task 1 constants (`FREEZE_*`); Task 2 sample files.
- Produces: page `freezes: { by: Kid; x: number; z: number; t: number; end: number; told: number }[]`, `frozen(b) : boolean` (inside any active freeze), `myFreeze()`.

- [ ] **Step 1:** Remove the carol: `carols`, `startCarol`, `carolPress`, `stepCarols`, `carolUi`, `#carol` DOM and CSS, `body.carol` rules, `carolStart`/`carolOff` synth cases, `hoho`/`Notes` import, `W.carolSay`/`W.carolBar`, `beatHit`/`beatMiss` CSS vars. E and the touch act button only open missions.
- [ ] **Step 2:** Add the freeze: page kids start one where they used to sing (same condition), play `whistle` at the kid; at `end` play `whistle-end`. A bot with `frozen(b)`: speed 0, keeps its pose, its fake mission beat does not tick. My santa: after the grace, `speed > 0.3` or a jump inside a freeze emits `freezeMove` (sfx `crunch`, 1 per second). Mission steps during a freeze emit as usual. `hear()`: weight ×2 when the event is inside an active freeze.
- [ ] **Step 3:** Screen while I am inside a freeze: frost vignette (reuse the mission window's frost look on a full-screen `#freeze` layer, fade 0.3 s), ambience and music bus ducked to 25% with a 0.25 s ramp, back on release. The mission window stays open; `mg.paused` is never set (remove the field's carol use; keep the field for the host's tests if any).
- [ ] **Step 4:** i18n: `whistleSay` ko '얼음!' en 'Freeze!' ja 'こおり！' (the kid's speech bubble); tutorial tip when first frozen, ko '얼음! 땡 소리가 날 때까지 가만히 있어요.', en 'Freeze! Stay still until the double whistle.', ja 'こおり！ピピッと鳴るまで動かないで。'. Kid tool icon `t-whistle` with fallback to `t-carol.webp` until the Codex image lands.
- [ ] **Step 5: Verify in browser** (desktop + 375×812): a kid whistle freezes bots in range (positions unchanged for 2 s); walking after 0.35 s plays crunch and raises that kid's suspicion of me (`__h` kid susp); standing still raises nothing; whistle with the mission window open keeps it open; R mid-freeze leaves no frost; console clean.
- [ ] **Step 6:** `node test/hunt.test.ts && node test/minigame.test.ts && bun run typecheck` pass.
- [ ] **Step 7: Commit** `hunt: freeze whistle in play; carol removed`
