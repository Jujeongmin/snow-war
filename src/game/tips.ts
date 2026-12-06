// First-play hints: one short line at a time, each shown when it becomes useful and never again once done.
// The sack hints only come up in a sack match.
import type { Match, Player } from '../sim/match.ts';
import { R } from '../sim/rules.ts';

interface Tip { id: string; pc: string; touch: string; when: (m: Match, me: Player) => boolean; done: (m: Match, me: Player) => boolean }
const KEY = 'snowwar-tips-v1';

const TIPS: Tip[] = [
  { id: 'throw', pc: '클릭을 누르고 있으면 단단해지고, 떼면 던져요', touch: '던지기 버튼을 누른 채 끌어 조준하고, 떼면 던져요',
    when: (m) => m.phase === 'play', done: (_m, me) => me.stats.throws >= 2 },
  { id: 'scoop', pc: 'R을 누르고 있으면 눈을 모아요. 눈 더미 위에서는 두 배', touch: '모으기 버튼을 누르고 있으면 눈을 모아요',
    when: (_m, me) => me.snow <= 2, done: (_m, me) => me.snow >= 5 },
  { id: 'sack', pc: '상대 진영의 자루를 집어 우리 진영으로 가져오면 1점', touch: '상대 진영의 자루를 집어 우리 진영으로 가져오면 1점',
    when: (m) => m.rule === 'sack' && m.phase === 'play' && m.t > 25, done: (_m, me) => me.stats.pickups > 0 },
  { id: 'wall', pc: '우클릭으로 눈벽을 세워요 (눈 4개)', touch: '눈벽 버튼으로 앞에 벽을 세워요 (눈 4개)',
    when: (m, me) => m.phase === 'play' && me.snow >= R.wallCost + 2 && m.t > 40, done: (_m, me) => me.stats.walls > 0 },
  { id: 'dash', pc: 'Shift로 돌진하면 부딪힌 상대가 잠깐 멈춰요', touch: '돌진 버튼으로 부딪힌 상대를 잠깐 멈춰요',
    when: (m) => m.phase === 'play' && m.t > 60, done: (_m, me) => me.stats.tackles > 0 || me.dashReady > 0 },
  { id: 'carry', pc: '자루를 들면 느려져요. E로 동료에게 내려놓을 수 있어요', touch: '자루를 들면 느려져요. 내려놓기 버튼으로 동료에게 넘겨요',
    when: (m, me) => m.rule === 'sack' && me.carrying !== -1, done: (m, me) => me.carrying === -1 && m.t > 0 },
];

export function createTips(el: HTMLElement) {
  let seen: Record<string, 1> = {};
  try { seen = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { /* fresh */ }
  let cur: Tip | null = null, shownAt = 0, quietUntil = 0;
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(seen)); } catch { /* private mode */ } };
  return {
    reset() { cur = null; el.classList.remove('on'); quietUntil = 0; },
    /** `hold`: something else is on screen in that spot (a big message): the tip steps aside until it is gone */
    update(m: Match, me: Player | undefined, touch: boolean, enabled: boolean, hold = false) {
      if (!me || !enabled) { if (cur) { cur = null; el.classList.remove('on'); } return; }
      if (hold) { el.classList.remove('on'); if (cur) shownAt = m.t; else quietUntil = Math.max(quietUntil, m.t + 0.6); return; }
      if (cur) {
        el.classList.add('on');
        const finished = cur.done(m, me), stale = m.t - shownAt > 9;
        if (finished) { seen[cur.id] = 1; save(); }
        if (finished || stale) { cur = null; el.classList.remove('on'); quietUntil = m.t + 4; }
        return;
      }
      if (m.t < quietUntil || !me.alive) return;
      const next = TIPS.find((t) => !seen[t.id] && t.when(m, me));
      if (!next) return;
      if (next.done(m, me)) { seen[next.id] = 1; save(); return; }
      cur = next; shownAt = m.t; el.textContent = touch ? next.touch : next.pc; el.classList.add('on');
    },
  };
}
