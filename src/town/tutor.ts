// The first delivery, taught on the job. Tinsel talks Santa through it on the radio, one thing at a time, and each
// step only moves on once he has done it: find your feet, cross to the house next door, hand a present down the
// chimney, lob one across the street, call the sleigh, fly, drop one from the air. Then the night starts for real.
import type { House, Town } from './world.ts';

export type TutEv = 'hand' | 'toss' | 'air' | 'miss' | 'ride' | 'fall' | 'emote';
type Key = { k: string; t: string; tk?: string; btn?: string };
interface Beat {
  id: string; line: string; keys?: Key[];
  /** the house whose star this step lights */
  wish?: 'a' | 'b' | 'c';
  done: (c: Ctx) => boolean;
  /** a nudge if it takes a while or goes wrong */
  hint?: { line: string; keys?: Key[]; when: (c: Ctx) => boolean };
  /** give up and move on (some things take practice) */
  bail?: { line: string; when: (c: Ctx) => boolean };
}
export interface Ctx {
  t: number; moved: number; looked: number; misses: number; ev: Set<TutEv>; got: Set<House>;
  riding: boolean; px: number; py: number; pz: number; near: House | null; houses: Record<'a' | 'b' | 'c', House>;
}

export interface TutDeps {
  say: (who: string | null, text?: string, dur?: number) => void;
  card: (keys: Key[] | null) => void;
  light: (h: House | null) => void;
  finish: () => void;
}

const near2 = (h: House, x: number, z: number) => Math.hypot(h.chimney.x - x, h.chimney.z - z);

const BEATS: Beat[] = [
  { id: 'feet', line: '착지 좋았어요. 지붕은 미끄러우니까 먼저 감부터 잡아요.',
    keys: [{ k: 'WASD', t: '이동', tk: '왼쪽 스틱', btn: '' }, { k: '마우스', t: '둘러보기', tk: '오른쪽 드래그' }],
    done: (c) => c.moved > 5 && c.looked > 0.8 },
  { id: 'cross', wish: 'a', line: '옆집 굴뚝에 별 떴죠? 첫 번째예요. 건너가요.',
    keys: [{ k: 'Space', t: '점프', tk: '점프', btn: 'tJump' }, { k: 'Shift', t: '달리기', tk: '스틱 끝까지' }],
    done: (c) => c.near === c.houses.a || c.got.has(c.houses.a),
    hint: { line: '떨어져도 괜찮아요. 처마를 향해 뛰면 매달려서 올라가요.', keys: [{ k: 'Space', t: '처마 쪽으로 점프', tk: '점프', btn: 'tJump' }], when: (c) => c.ev.has('fall') } },
  { id: 'hand', line: '굴뚝 앞이에요. 하나 넣어 줘요.',
    keys: [{ k: 'E', t: '굴뚝에 넣기', tk: '넣기', btn: 'tUse' }],
    done: (c) => c.got.has(c.houses.a) },
  { id: 'toss', wish: 'b', line: '다음 집은 걸어가긴 멀어요. 여기서 던져 넣어요.',
    keys: [{ k: '클릭', t: '선물 던지기', tk: '선물', btn: 'tGift' }, { k: '마우스', t: '별 쪽으로 조준', tk: '오른쪽 드래그' }],
    done: (c) => c.got.has(c.houses.b),
    hint: { line: '별 쪽을 똑바로 보고 던지면 알아서 휘어 들어가요.', when: (c) => c.misses >= 2 },
    bail: { line: '이건 하다 보면 늘어요. 일단 넘어가요.', when: (c) => c.misses >= 6 || c.t > 50 } },
  { id: 'call', line: '나머지는 멀리 흩어져 있어요. 썰매 불러요.',
    keys: [{ k: 'F', t: '썰매 부르기', tk: '썰매', btn: 'tSleigh' }],
    done: (c) => c.riding },
  { id: 'fly', wish: 'c', line: '보는 쪽으로 날아가요. 별 뜬 집까지 가요.',
    keys: [{ k: '마우스', t: '방향', tk: '드래그' }, { k: 'W / S', t: '빠르게 / 천천히', tk: '스틱 위 / 아래' }, { k: 'Space / C', t: '위 / 아래', tk: '점프 누르고 있기', btn: 'tJump' }],
    done: (c) => c.got.has(c.houses.c) || c.riding && near2(c.houses.c, c.px, c.pz) < 30 },
  { id: 'drop', line: '바닥에 동그라미 보이죠? 그게 금색이 되면 떨어뜨려요.',
    keys: [{ k: '클릭', t: '선물 떨어뜨리기', tk: '선물', btn: 'tGift' }],
    done: (c) => c.got.has(c.houses.c),
    hint: { line: '낮고 느리게 지나가면 잘 들어가요.', keys: [{ k: 'S', t: '천천히', tk: '스틱 아래' }], when: (c) => c.misses >= 2 },
    bail: { line: '연습은 여기까지. 실전에서 맞히면 점수가 제일 커요.', when: (c) => c.misses >= 7 || c.t > 60 } },
  { id: 'greet', line: '참, 오늘 밤 안 자고 기다리는 애들이 있어요. 창가에 보이면 인사해 줘요.',
    keys: [{ k: '1', t: '인사', tk: '인사', btn: 'eWave' }, { k: '2', t: '호호호', tk: '호호', btn: 'eHo' }, { k: '3', t: '춤', tk: '춤', btn: 'eDance' }],
    done: (c) => c.ev.has('emote') || c.t > 14 },
];

export class Tutor {
  active = false; beat = -1;
  private d: TutDeps;
  private c: Ctx;
  private hinted = false; private wait = 0;
  constructor(d: TutDeps) {
    this.d = d;
    this.c = { t: 0, moved: 0, looked: 0, misses: 0, ev: new Set(), got: new Set(), riding: false, px: 0, py: 0, pz: 0, near: null, houses: {} as Ctx['houses'] };
  }
  static learnt() { try { return localStorage.getItem('town-tut') === '1'; } catch { return false; } }
  static forget() { try { localStorage.removeItem('town-tut'); } catch { /* private mode */ } }

  /** start from the roof Santa landed on */
  begin(town: Town, x: number, z: number) {
    const hs = town.houses;
    const start = [...hs].sort((p, q) => near2(p, x, z) - near2(q, x, z))[0];
    const by = (from: House, lo: number, hi: number, not: House[]) => {
      const pool = hs.filter((h) => !not.includes(h));
      const mid = (lo + hi) / 2, d = (h: House) => near2(h, from.chimney.x, from.chimney.z);
      const inside = pool.filter((h) => d(h) >= lo && d(h) <= hi);
      if (inside.length) return inside.sort((p, q) => Math.abs(d(p) - mid) - Math.abs(d(q) - mid))[0];
      return pool.sort((p, q) => Math.abs(d(p) - mid) - Math.abs(d(q) - mid))[0];
    };
    const a = by(start, 6, 16, [start]);
    const b = by(a, 8, 22, [start, a]);
    const c = by(a, 45, 70, [start, a, b]);
    this.c.houses = { a, b, c };
    this.active = true; this.beat = -1; this.wait = 1.2; this.c.got.clear(); this.c.moved = this.c.looked = 0;
    this.d.light(null);
  }
  /** something happened in the world */
  on(e: TutEv, h?: House) { if (this.active) { this.c.ev.add(e); if (h) this.c.got.add(h); if (e === 'miss') this.c.misses++; } }
  /** the houses the tutorial is using (for the toss assist and the like) */
  get houses() { return this.c.houses; }

  update(dt: number, s: { moved: number; looked: number; riding: boolean; x: number; y: number; z: number; near: House | null }) {
    if (!this.active) return;
    const c = this.c;
    c.moved += s.moved; c.looked += s.looked; c.riding = s.riding; c.px = s.x; c.py = s.y; c.pz = s.z; c.near = s.near;
    if (this.wait > 0) { this.wait -= dt; if (this.wait <= 0) this.next(); return; }
    const b = BEATS[this.beat];
    c.t += dt;
    if (b.done(c)) { this.d.card(null); this.wait = b.id === 'cross' ? 0.01 : 0.9; return; }
    if (b.bail && b.bail.when(c)) { this.d.say('틴슬', b.bail.line, 3); this.d.card(null); this.d.light(null); this.wait = 2.6; return; }
    if (b.hint && !this.hinted && b.hint.when(c)) { this.hinted = true; this.d.say('틴슬', b.hint.line, 4); if (b.hint.keys) this.d.card(b.hint.keys); }
  }
  private next() {
    this.beat++;
    const c = this.c; c.t = 0; c.misses = 0; c.ev.clear(); this.hinted = false;
    if (this.beat >= BEATS.length) { this.end(); return; }
    const b = BEATS[this.beat];
    this.d.say('틴슬', b.line, 5);
    this.d.card(b.keys ?? null);
    if (b.wish) this.d.light(c.houses[b.wish]);
  }
  end() {
    if (!this.active) return;
    this.active = false; this.d.card(null);
    try { localStorage.setItem('town-tut', '1'); } catch { /* private mode */ }
    this.d.say('틴슬', '좋아요, 빅 레드. 이제 진짜예요. 해 뜨기 전에 전부!', 4);
    this.d.finish();
  }
}
