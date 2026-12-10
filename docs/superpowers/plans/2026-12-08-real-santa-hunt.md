# 진짜 산타를 찾아라 — 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 봇 산타 20명 속에 숨은 진짜 산타(팀)와 소리로 그들을 찾는 꼬마(사람 + AI)의 5분 판을, Verse8 잼(2026-12-29 17:00 KST 마감)에 낼 수 있게 만든다.

**Architecture:** 규칙은 `src/hunt/`의 DOM 없는 순수 TS 시뮬레이션으로 만들고 node로 헤드리스 시험한다. AI 꼬마는 `PublicView`(정답 없는 화면 정보)와 소리 단서만 받는다. 온라인에서는 서버가 역할·판정을 쥐고(방법 B), 방장 컴퓨터가 봇과 AI 꼬마를 돌린다. 화면은 기존 마을 렌더러(`src/town/`)를 다시 쓴다.

**Tech Stack:** TypeScript, three.js 0.187, Vite 7, Verse8 게임 서버(`@agent8/gameserver` 2.0.1, `server/src/server.ts`), 시험: `node test/*.test.ts`(node 24 타입 제거 실행, `node:assert/strict`) + `cd server && bun run test`.

**Spec:** `docs/superpowers/specs/2026-12-08-real-santa-hunt-design.md`

## Global Constraints

- 마감 2026-12-29 17:00 KST 전에 Verse8에 게시. 범위는 줄이지 않는다.
- 배포: 소스(이 폴더) main → 배포 폴더 `too-many-santas-verse8\too-many-santas`로 복사 → `verse8_deploy`(@santa 계정). VARCO 생성은 jjm 계정, 1회 $0.60, 잔액 $5 이하면 사용자에게 충전 버튼을 눌러 달라고 알린다.
- AI 꼬마 모듈(`src/hunt/kid.ts`)은 역할·봇 여부를 담은 타입이나 모듈을 import하지 않는다.
- 웹 게임 메모리 누수 체크리스트를 따른다: BGM은 `<audio>` + `MediaElementAudioSourceNode`, 효과음만 AudioBuffer. 판마다 만든 메시·재질은 판 종료 때 dispose.
- 시작 수치(조정 가능): 판 300초, 봇 20, 매칭 상한 20초, 산타 = max(1, ceil(사람/4)), 꼬마 자리 = max(3 × 산타, 사람 − 산타).
- 화면 문구는 한국어.
- 기존 시험 스타일을 따른다: `const test = (name, fn) => …` + `assert`, `ONLY=` 필터.

## Review Focus

1. **진짜 산타가 가만히 봇처럼 서 있기만 할 때** AI 꼬마는 단서가 없으니 찾지 못해야 한다(무작위로 맞혀도 기대값 수준). → Task 6 `kid AI cannot find a silent santa`.
2. **소리가 한꺼번에 여러 개(봇의 가짜 임무 + 진짜 임무)** 날 때 AI 의심이 한 산타에 몰리지 않고 출처별로 나뉘어야 한다. → Task 6 `overlapping sounds split suspicion`.
3. **꼬마가 봇을 연달아 맞힐 때** 쿨다운 중 던지기는 무시되고 눈덩이도 줄지 않아야 한다. → Task 4 `throw during cooldown is ignored`.
4. **별 달기 도중 시간이 끝나면** 꼬마 승(별 달기 완료 전이면). → Task 3 `time out during star is a kid win`.
5. **마지막 자유 산타가 동료를 구출하는 도중 잡히면** 그 즉시 꼬마 승, 구출은 취소. → Task 5 `last free santa caught mid-rescue ends the round`.

---

## 단계 지도

이 문서는 전체 단계와 **단계 0·1의 상세 작업**을 담는다. 단계 2~6은 바로 앞 단계가 끝나고 시험판에서 배운 것을 반영해 같은 형식의 상세 계획(`docs/superpowers/plans/2026-12-xx-hunt-phase-N.md`)으로 쓴다. 각 단계는 끝나면 혼자서 돌려 볼 수 있는 결과를 낸다.

| 단계 | 결과 | 목표일 |
|---|---|---|
| 0 | 버리는 시험판: 혼자 산타, 봇 20, AI 꼬마 3, 소리 단서. 사용자가 직접 해 보고 느낌 확인 | 12/9 |
| 1 | `src/hunt/` 규칙 시뮬레이션 + 헤드리스 시험 + 밸런스 도구 | 12/11 |
| 2 | 혼자 하는 판을 화면으로: 마을 렌더러 위에 판 모드, 입력, HUD, 결과 화면 (합성음) | 12/15 |
| 3 | 서버: 매칭(20초), 판 방, 역할 비공개 배정, 덫·눈덩이·임무·감옥 판정, 퇴장 처리. 멀티 판 | 12/19 |
| 4 | 로비 개편(배달 제거, 새 점수로 모자·기록장·순위표) + 예전 눈싸움·잠입·배달 코드 삭제 | 12/21 |
| 5 | VARCO 효과음·환경음 생성, 잘라 붙이기, 적용, 믹스 | 12/24 |
| 6 | 밸런스 조정, 모바일 확인, 메모리 확인, 배포 | 12/27 |

---

## 단계 0: 버리는 시험판

시험판은 시험을 쓰지 않고 다듬지 않는다. 끝나면 지운다. 배운 것은 설계 문서에 반영한다.

**Files:** Create: `preview/hunt-spike.html`, `preview/hunt-spike.ts` (끝나면 삭제)

- [ ] **Step 1:** `src/town/world.ts`의 `makeTown()`과 `build.ts`, 산타 캐릭터(`buildPlushSanta`, `createAnimator`), `Player`를 써서 마을을 띄운다. 플레이어 = 진짜 산타.
- [ ] **Step 2:** 봇 산타 20명: 집 문 앞 사이를 걷고, 가끔 멈춰 3초간 "임무 흉내"(합성음 재생).
- [ ] **Step 3:** 임무 지점 7곳(집 문 앞·굴뚝·트리)에서 E 키 3초 유지 = 임무, 크기별 합성음. 게이지 표시.
- [ ] **Step 4:** AI 꼬마 3명: 소리 위치를 거리 비례 오차로만 받고, 의심 점수가 문턱을 넘은 산타에게 걸어가 눈덩이를 던진다. 진짜면 "잡혔다", 봇이면 3초 정지.
- [ ] **Step 5:** 화면 구석에 디버그 표시: 각 꼬마의 의심 상위 3명과 점수(사용자에게 AI가 무엇을 근거로 쫓는지 보여 주기 위해).
- [ ] **Step 6:** 이 소스 폴더의 Vite 개발 서버를 미리보기 창(`.claude/launch.json` + preview_start)으로 띄워 사용자에게 해 보게 한다. 물어볼 것: AI가 사람 같았나, 너무 잘/못 찾았나, 무엇이 재밌고 지루했나.
- [ ] **Step 7:** 배운 것을 설계 문서의 해당 절에 적고, 시험판 파일을 지운다.

---

## 단계 1: 규칙 시뮬레이션 (`src/hunt/`)

### 파일 구조

| 파일 | 책임 |
|---|---|
| `src/hunt/rules.ts` | 수치 상수, 인원 공식, 임무 표 |
| `src/hunt/sound.ts` | 소리 사건 타입, 듣기(오차 있는 단서) |
| `src/hunt/round.ts` | 판 상태(정답 포함): 산타 몸, 봇 일과, 임무, 게이지, 별, 시간, 승패 |
| `src/hunt/tools.ts` | 꼬마 도구: 눈덩이·덫·캐럴 판정 |
| `src/hunt/jail.ts` | 감옥 가두기·구출 |
| `src/hunt/view.ts` | `PublicView` 만들기(정답 제거) |
| `src/hunt/kid.ts` | AI 꼬마 두뇌 (`view.ts`, `sound.ts`, `rules.ts`만 import) |
| `tools/hunt-balance.ts` | 각본 산타 대 AI 꼬마 N판 자동 대결, 통계 출력 |
| `test/hunt.test.ts` | 단계 1 전체 시험 |

`package.json`의 `test` 스크립트 앞에 `node test/hunt.test.ts &&`를 붙인다(Task 1).

### Task 1: 수치와 인원 공식

**Files:** Create `src/hunt/rules.ts`, `test/hunt.test.ts` · Modify `package.json` (test 스크립트)

**Interfaces — Produces:**
```ts
export const ROUND_SEC = 300, BOTS = 20, MATCH_WAIT_SEC = 20;
export const SNOWBALLS = 3, TRAPS_PER_KID = 2, WRONG_HIT_COOLDOWN = 3, CAROL_COOLDOWN = 30, CAROL_RADIUS = 10;
export const RESCUE_SEC = 3, STAR_SEC = 5, METER_GOAL = 100;
export type MissionKind = 'list' | 'wrap' | 'stocking' | 'chimney' | 'sleigh' | 'reindeer' | 'tree';
export interface MissionDef { kind: MissionKind; name: string; sec: number; loud: number; points: number }
export const MISSIONS: Record<MissionKind, MissionDef>;
export function santaCount(humans: number): number;
export function kidSlots(humans: number): number;
```
임무 값(조정 가능): list 작음 loud 0.2 points 8 sec 3 · wrap 0.45/12/4 · stocking 0.5/12/4 · chimney 0.5/14/4 · sleigh 0.8/20/5 · reindeer 0.8/20/5 · tree 0.85/22/5. `name`은 설계 문서 표의 한국어 이름.

- [ ] **Step 1: 실패하는 시험**
```ts
test('santa count grows with people', () => {
  assert.deepEqual([1, 2, 4, 5, 8, 9].map(santaCount), [1, 1, 1, 2, 2, 3]);
});
test('kid slots fill with AI', () => {
  assert.equal(kidSlots(1), 3);  // 혼자: 산타 1, AI 꼬마 3
  assert.equal(kidSlots(4), 3);  // 산타 1, 사람 꼬마 3
  assert.equal(kidSlots(5), 6);  // 산타 2, 사람 3 + AI 3
});
test('louder missions pay more', () => {
  const m = Object.values(MISSIONS).sort((a, b) => a.loud - b.loud);
  for (let i = 1; i < m.length; i++) assert.ok(m[i].points >= m[i - 1].points);
});
```
- [ ] **Step 2:** `node test/hunt.test.ts` → FAIL (모듈 없음)
- [ ] **Step 3:** `rules.ts` 구현, `package.json` test 스크립트에 추가
- [ ] **Step 4:** `node test/hunt.test.ts` → `ok` 3줄
- [ ] **Step 5:** 커밋 `hunt: rules and head counts`

### Task 2: 소리와 듣기

**Files:** Create `src/hunt/sound.ts` · Test `test/hunt.test.ts`

**Interfaces:**
- Consumes: 없음 (`rng`는 `src/town/world.ts`의 `rng(seed)`)
- Produces:
```ts
export type SoundKind = MissionKind | 'step' | 'trap' | 'carolOff' | 'rescue' | 'star' | 'grumble';
export interface SoundEvent { kind: SoundKind; x: number; z: number; loud: number; t: number; src: number } // src = 산타 슬롯 번호(중립). 꼬마에게는 넘기지 않음
export interface Clue { kind: SoundKind; x: number; z: number; err: number; t: number }
export const HEAR_RANGE = 40;
/** 들리면 단서(위치에 오차), 너무 멀거나 작으면 null. 오차 반경 = 2 + dist * (1.2 - loud) * 0.5 */
export function hear(lx: number, lz: number, ev: SoundEvent, rand: () => number): Clue | null;
```
들리는 거리 = `HEAR_RANGE * loud`. 단서 위치는 실제 위치에서 오차 반경 안 무작위 점. `Clue`에는 `src`가 없다.

- [ ] **Step 1: 실패하는 시험**
```ts
test('quiet sounds die out sooner', () => {
  const r = rng(1);
  assert.equal(hear(0, 0, { kind: 'list', x: 20, z: 0, loud: 0.2, t: 0, src: 0 }, r), null);
  assert.ok(hear(0, 0, { kind: 'sleigh', x: 20, z: 0, loud: 0.8, t: 0, src: 0 }, r));
});
test('far clues are fuzzier and never carry the source', () => {
  const r = rng(2);
  const near = hear(0, 0, { kind: 'tree', x: 5, z: 0, loud: 0.85, t: 0, src: 7 }, r)!;
  const far = hear(0, 0, { kind: 'tree', x: 30, z: 0, loud: 0.85, t: 0, src: 7 }, r)!;
  assert.ok(far.err > near.err);
  assert.ok(!('src' in far));
  assert.ok(Math.hypot(far.x - 30, far.z) <= far.err);
});
```
- [ ] **Step 2:** 실행 → FAIL
- [ ] **Step 3:** 구현
- [ ] **Step 4:** 실행 → PASS
- [ ] **Step 5:** 커밋 `hunt: sound events and hearing`

### Task 3: 판 상태 — 산타 몸, 봇 일과, 임무, 게이지, 별, 승패

**Files:** Create `src/hunt/round.ts` · Test `test/hunt.test.ts`

**Interfaces:**
- Consumes: `rules.ts` 전부, `SoundEvent`, `Town`/`makeTown`/`rng` (`src/town/world.ts`)
- Produces:
```ts
export interface Body { slot: number; x: number; z: number; y: number; yaw: number; moving: boolean; busy: MissionKind | null; jailed: boolean }
export interface MissionSpot { id: number; kind: MissionKind; x: number; z: number; house: number | -1 }
export interface SantaInput { mx: number; mz: number; run: boolean; act: boolean } // act = 임무/구출/별 버튼 유지
export type Outcome = null | 'santas' | 'kids' | 'fled';
export class Round {
  constructor(town: Town, humanSantas: number, seed: number);
  readonly bodies: Body[];            // BOTS + 산타 수, 슬롯 순서는 섞임
  readonly santaSlots: number[];      // 정답. view/kid 쪽으로 새지 않게 할 것
  readonly spots: MissionSpot[];
  meter: number; starAt: number | null; time: number; outcome: Outcome;
  sounds: SoundEvent[];               // 이번 step에서 난 소리 (step 시작 때 비움)
  step(dt: number, santa: Map<number, SantaInput>): void;  // 봇은 내부 일과로 움직임
  leave(slot: number): void;          // 진짜 산타 퇴장
}
```
규칙: 임무 지점에서 `act`를 `MISSIONS[k].sec` 동안 유지하면 완료, `meter += points`, 그동안 매 1초 `SoundEvent{kind:k, loud}`. 봇도 일과 중 확률적으로 임무 지점에서 같은 시간 멈추고 같은 소리를 낸다(게이지에는 안 들어감). `meter >= METER_GOAL`이면 트리 지점에서 `STAR_SEC` 유지 → `outcome='santas'`, 소리 `star`. `time >= ROUND_SEC`이면 `outcome='kids'`. 모든 진짜 산타가 `leave`하면 `'fled'`. 걷기 0.7초마다 `step` 소리(loud 0.15, 뛰면 0.35).

- [ ] **Step 1: 실패하는 시험**
```ts
const town = makeTown();
test('round mixes santas among bots', () => {
  const r = new Round(town, 2, 1);
  assert.equal(r.bodies.length, BOTS + 2);
  assert.equal(r.santaSlots.length, 2);
  assert.notDeepEqual(r.santaSlots, [BOTS, BOTS + 1]); // 끝 번호로 몰리지 않음 (seed 1 기준)
});
test('holding a mission fills the meter and makes noise', () => {
  const r = new Round(town, 1, 1); const s = r.santaSlots[0]; const sp = r.spots.find(p => p.kind === 'sleigh')!;
  Object.assign(r.bodies[s], { x: sp.x, z: sp.z });
  let heard = 0;
  for (let t = 0; t < MISSIONS.sleigh.sec + 0.1; t += 1 / 30) { r.step(1 / 30, new Map([[s, { mx: 0, mz: 0, run: false, act: true }]])); heard += r.sounds.filter(e => e.kind === 'sleigh' && e.src === s).length; }
  assert.equal(r.meter, MISSIONS.sleigh.points);
  assert.ok(heard >= MISSIONS.sleigh.sec - 1);
});
test('bots fake missions without filling the meter', () => {
  const r = new Round(town, 1, 3); let fake = 0;
  for (let t = 0; t < 120; t += 1 / 10) { r.step(1 / 10, new Map()); fake += r.sounds.filter(e => !r.santaSlots.includes(e.src) && e.kind in MISSIONS).length; }
  assert.ok(fake > 0); assert.equal(r.meter, 0);
});
test('star after full meter wins for santas', () => { /* meter=METER_GOAL, 트리 지점에서 STAR_SEC 유지 → outcome 'santas' */ });
test('time out during star is a kid win', () => { /* meter 가득, 별 STAR_SEC-1초 유지 중 time=ROUND_SEC → 'kids' */ });
test('all santas leaving ends as fled', () => { /* 산타 2명 leave → 'fled' */ });
```
- [ ] **Step 2:** 실행 → FAIL
- [ ] **Step 3:** 구현. 봇 일과: 집 문 앞 지점들 사이 걷기(속도 2.2), 도착하면 1~4초 쉬기, 25% 확률로 가까운 임무 지점에서 임무 흉내. 진짜 산타 걷기 속도도 같다(뛰면 4).
- [ ] **Step 4:** 실행 → PASS
- [ ] **Step 5:** 커밋 `hunt: round, bot routines, missions, outcome`

### Task 4: 꼬마 도구 — 눈덩이, 방울 덫, 캐럴

**Files:** Create `src/hunt/tools.ts` · Test `test/hunt.test.ts`

**Interfaces:**
- Consumes: `Round`, `Body`, 상수
- Produces:
```ts
export interface Kid { id: number; x: number; z: number; balls: number; cooldown: number; traps: number; carolCd: number; human: boolean }
export const PILE_RADIUS = 2.5; // 감옥 옆 눈더미 (jail.ts의 JAIL 위치 옆)
export type HitResult = 'caught' | 'bot' | 'ignored';
export function throwAt(r: Round, kid: Kid, slot: number): HitResult;  // 사거리 12. 진짜면 jail(), 봇이면 cooldown=WRONG_HIT_COOLDOWN + 'grumble' 소리
export function refill(kid: Kid): void;                                // 눈더미 반경 안이면 balls=SNOWBALLS
export interface Trap { x: number; z: number; by: number }
export function placeTrap(r: Round, kid: Kid, traps: Trap[]): boolean;
export function checkTraps(r: Round, traps: Trap[]): void;             // 진짜 산타가 반경 1.2 안 → 'trap' 소리(loud 0.7), 덫 사라짐. 봇은 무반응
export interface Carol { x: number; z: number; t: number; beats: number[] } // beats = 박자 시각(판 시간), 4박
export function startCarol(r: Round, kid: Kid): Carol | null;
/** 범위 안 진짜 산타가 박자 ±0.15초 안에 act를 눌렀는지. 놓친 박자마다 'carolOff' 소리(loud 0.6) */
export function judgeCarol(r: Round, c: Carol, presses: Map<number, number[]>): number[]; // 들킨 슬롯들
```
- [ ] **Step 1: 실패하는 시험**
```ts
test('snowball on the real santa catches', () => { /* 가까이 세우고 throwAt → 'caught', body.jailed */ });
test('snowball on a bot costs a cooldown and makes it grumble', () => { /* 'bot', cooldown==WRONG_HIT_COOLDOWN, sounds에 'grumble' */ });
test('throw during cooldown is ignored', () => {
  /* 봇 맞힌 직후 다시 throwAt → 'ignored', balls 그대로 */
});
test('no snowballs, no throw; refill only at the pile', () => { /* balls=0 → 'ignored'; 멀리서 refill → 0; 눈더미에서 → SNOWBALLS */ });
test('traps ring only for the real santa', () => { /* 봇이 덫 위 지나감 → 소리 없음, 덫 남음; 진짜 → 'trap', 덫 사라짐 */ });
test('carol: bots always on beat, a santa who misses is heard', () => { /* presses 비우면 santa 슬롯 반환 + 'carolOff' 4번; 박자마다 누르면 [] */ });
```
- [ ] **Step 2:** 실행 → FAIL
- [ ] **Step 3:** 구현
- [ ] **Step 4:** 실행 → PASS
- [ ] **Step 5:** 커밋 `hunt: snowballs, bell traps, carols`

### Task 5: 눈사람 감옥과 구출

**Files:** Create `src/hunt/jail.ts` · Modify `src/hunt/round.ts` (잡히면 jail, 승패에 반영) · Test `test/hunt.test.ts`

**Interfaces — Produces:**
```ts
export function jailSpot(town: Town): { x: number; z: number };   // 광장 옆
export function jail(r: Round, slot: number): void;               // jailed=true, 감옥 위치로
/** 자유로운 진짜 산타가 감옥 반경 2 안에서 act를 RESCUE_SEC 유지 → 갇힌 동료 전원 풀림, 'rescue' 소리(loud 0.6) */
export function stepRescue(r: Round, dt: number, santa: Map<number, SantaInput>): void;
```
`Round.step`에서: 자유로운 진짜 산타가 0명이면 `outcome='kids'`. `stepRescue`는 `Round.step` 안에서 호출.

- [ ] **Step 1: 실패하는 시험**
```ts
test('a lone santa caught ends the round', () => { /* 산타 1명 jail → 다음 step에서 'kids' */ });
test('a teammate frees the jailed santa', () => { /* 산타 2, 하나 jail, 다른 하나 감옥 옆 act RESCUE_SEC → jailed=false, 'rescue' 소리 */ });
test('last free santa caught mid-rescue ends the round', () => { /* 구출 1초째에 남은 산타 jail → 'kids', 첫 산타 여전히 jailed */ });
```
- [ ] **Step 2~4:** 실행 FAIL → 구현 → PASS
- [ ] **Step 5:** 커밋 `hunt: snowman jail and rescue`

### Task 6: 정답 없는 화면 정보와 AI 꼬마

**Files:** Create `src/hunt/view.ts`, `src/hunt/kid.ts` · Test `test/hunt.test.ts`

**Interfaces:**
- Consumes: `Round`(view.ts만), `Clue`, `hear`, `Kid`, 상수
- Produces:
```ts
// view.ts
export interface SeenBody { slot: number; x: number; z: number; moving: boolean; running: boolean; busy: boolean; jailed: boolean } // 봇 여부 없음
export interface PublicView { time: number; bodies: SeenBody[]; carolOffSlots: number[]; meter: number }
export function viewOf(r: Round, carolOff: number[]): PublicView;
// kid.ts — import는 './view.ts', './sound.ts', './rules.ts', './tools.ts'(Kid 타입)만
export interface Knobs { hearMul: number; errMul: number; react: number; threshold: number }
export const KNOBS: Record<'easy' | 'normal' | 'hard', Knobs>;
export type KidIntent = { kind: 'walk'; x: number; z: number } | { kind: 'throw'; slot: number } | { kind: 'carol' } | { kind: 'trap' } | { kind: 'refill' };
export class KidBrain {
  constructor(me: Kid, knobs: Knobs, seed: number);
  suspicion: Map<number, number>;
  think(dt: number, view: PublicView, clues: Clue[]): KidIntent;
}
```
의심 규칙: 단서 하나는 오차 원 안의 몸들에게 `loud/(원 안 몸 수)`만큼 나눠 준다(혼자 있으면 많이, 무리 속이면 조금). 시야 12m 안에서 `running`이거나 단서 직후 그 자리에서 움직이기 시작한 몸 +0.3. `carolOffSlots`에 있으면 +3. 매초 의심 ×0.97 감쇠. 최고 의심이 `threshold` 넘으면 그 몸에게 걸어가 캐럴(쿨다운이면 던지기). 눈덩이 0이면 눈더미로. 단서 없으면 지도 순찰, 가끔 길목에 덫.

- [ ] **Step 1: 실패하는 시험**
```ts
test('kid module never sees the answer', () => {
  const src = readFileSync('src/hunt/kid.ts', 'utf8');
  assert.ok(!/from '\.\/round\.ts'|santaSlots|from '\.\/jail\.ts'/.test(src));
});
test('kid AI cannot find a silent santa', () => {
  /* 산타 act 안 함, 봇처럼 걷지도 않고 서 있기만(봇 옆), 300초. 꼬마 3 'normal'. 50판 중 잡힘 비율 <= 0.25 */
});
test('kid AI catches a careless santa', () => {
  /* 산타가 시끄러운 임무만 연달아, 뛰어다님. 50판 중 잡힘 비율 >= 0.6 */
});
test('overlapping sounds split suspicion', () => {
  /* 같은 시각 봇 5명 무리 한가운데 단서 1개 → 각 몸 의심 ≈ loud/5, 혼자 있는 몸 단서 → loud */
});
```
- [ ] **Step 2:** 실행 → FAIL
- [ ] **Step 3:** 구현. 시험용 판 돌리기 함수는 `tools/hunt-balance.ts`의 `playOut`(Task 7)과 공유하지 않고 시험 파일 안의 작은 루프로 둔다.
- [ ] **Step 4:** 실행 → PASS (확률 시험은 seed 고정)
- [ ] **Step 5:** 커밋 `hunt: public view and kid AI`

### Task 7: 밸런스 도구

**Files:** Create `tools/hunt-balance.ts`

**Interfaces — Produces:**
```ts
export type SantaStyle = 'careful' | 'careless';
export function playOut(seed: number, style: SantaStyle, level: 'easy' | 'normal' | 'hard', santas: number): { outcome: Outcome; caughtAt: number | null; meter: number };
```
`careful`: 조용한 임무 위주, 봇 무리 근처에서만 임무, 꼬마가 10m 안이면 멈추고 걷기, 캐럴 박자 90% 성공. `careless`: 가까운 임무 아무거나, 자주 뛰기, 캐럴 50% 성공.

- [ ] **Step 1:** `node tools/hunt-balance.ts 300` 실행 시 난이도 × 스타일별 `산타 승률, 평균 잡힌 시각, 평균 게이지` 표 출력.
- [ ] **Step 2:** 실행해서 표를 확인. 목표(보통): careful 생존 ≈ 70%, careless 잡힘 ≈ 70%. 벗어나면 `KNOBS`와 임무 `loud`를 조정하고 다시 실행.
- [ ] **Step 3:** 최종 표를 설계 문서 "공정한 AI 꼬마" 절에 붙인다.
- [ ] **Step 4:** `bun run typecheck` → 오류 없음, `node test/hunt.test.ts` → 전부 ok
- [ ] **Step 5:** 커밋 `hunt: balance tool and first tuning`

---

## 단계 2~6 개요 (상세 계획은 단계마다 따로)

- **단계 2 — 혼자 하는 판 화면:** `hunt.html` 진입점(vite input에 추가), `src/hunt/client/`에 판 모드: 마을 렌더(`buildTown`), 산타 몸 22개(`buildPlushSanta` + `optimizeSanta`), 내 산타 조작(`Player` 재사용), 임무 지점 표시와 진행 고리, 게이지·시간·`꼬마 N (사람 · AI)` HUD, 캐럴 박자 표시, 감옥·눈더미, AI 꼬마 3명 캐릭터와 눈덩이 연출, 결과 화면. 소리는 합성음 자리표시. 판 종료 때 dispose 확인.
- **단계 3 — 서버와 멀티:** 서버 메서드 `huntQueue()`(20초 매칭, 정원), 판 방 `hunt_N`, 역할 배정·보관과 `myRole()`(본인과 같은 편만 반환), `huntPos`(산타 위치 중계·보관), `huntThrow(slot)`, `huntTrap`, `huntAct`, 감옥, 승패, 퇴장(꼬마→AI, 산타 전원 퇴장→'fled'), 방장 교대(역할과 무관). 모든 산타 몸을 중립 번호 하나의 흐름으로. 같은 편 산타 머리 위 표시(산타 화면에만). 매칭 중 마을 이동 유지, 남은 시간·모인 수 표시. 서버 시험은 `server/test/server.test.ts` 형식(`simulateJoin`, `connect({account, roomId})`).
- **단계 4 — 로비와 정리:** 마을에서 배달·소원별·트리 목표 제거, 광장 "시작" 버튼과 매칭 대기 HUD, 새 점수(산타 승, 임무 수, 잡은 수)로 모자 해금·기록장·주간 순위표. pvp.html, stealth.html, `src/modes/`, `src/sim/`, `src/stealth/`, 관련 시험과 서버 대전 코드 삭제(먼저 import 그래프로 공용 코드 확인).
- **단계 5 — VARCO 사운드:** 설계 문서 사운드 목록 생성(jjm, 잔액 확인·충전 알림), `docs/music-review.html`로 사용자 검토, 채택본 잘라내기, `public/sfx/`에 넣고 거리 감쇠 3D 재생, BGM 후보 1 스트리밍, 마을·광장·실내 환경음.
- **단계 6 — 마무리와 배포:** 밸런스 재조정(사람 시험 반영), 모바일 조작, 메모리(판 10번 반복 후 `renderer.info.memory` 원래대로), 배포 폴더 동기화, `verse8_deploy` dryRun → 사용자 확인 → 게시.
