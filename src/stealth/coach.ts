// Teaching by doing: each control is shown once, at the moment the house first asks for it, and goes away as soon as
// the player has done it. What has been learnt is kept between visits; the settings panel can forget it.
import type { Input } from './input.ts';

export type Skill = 'move' | 'look' | 'crouch' | 'laptop' | 'snow' | 'run' | 'use';

interface Card { keys: string[]; touch: string; text: string; touchText: string; btn?: string }
const CARDS: Record<Skill, Card> = {
  move: { keys: ['W', 'A', 'S', 'D'], touch: 'stick', text: '이동', touchText: '왼쪽 엄지로 이동' },
  look: { keys: ['마우스'], touch: 'drag', text: '둘러보기', touchText: '오른쪽을 끌어 둘러보기' },
  crouch: { keys: ['C'], touch: 'tCrouch', text: '웅크리기 · 발소리가 작아진다', touchText: '웅크리기 · 발소리가 작아진다', btn: 'tCrouch' },
  laptop: { keys: ['Tab'], touch: 'tLap', text: '도면 보기', touchText: '도면 보기', btn: 'tLap' },
  snow: { keys: ['좌클릭'], touch: 'tAim', text: '누르고 조준, 놓으면 던지기', touchText: '누르고 조준, 놓으면 던지기', btn: 'tAim' },
  run: { keys: ['Shift'], touch: 'stick', text: '달리기 · 발소리가 커진다', touchText: '스틱을 끝까지 밀면 달리기' },
  use: { keys: ['E'], touch: 'tUse', text: '길게 눌러 사용', touchText: '길게 눌러 사용', btn: 'tUse' },
};
const KEY = 'sn-learn';

export class Coach {
  learnt: Set<Skill>;
  private want: Skill | null = null;
  private shown: Skill | null = null;
  private t = 0;
  private now = 0;
  private snooze = new Map<Skill, number>();
  private hold = false;
  private el: HTMLElement;
  private input: Input;
  constructor(input: Input) {
    this.input = input;
    let s: Skill[] = [];
    try { s = JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { /* private mode */ }
    this.learnt = new Set(s);
    this.el = document.getElementById('coach')!;
  }
  /** ask for a card; a card already on screen keeps its place unless this one is urgent */
  need(s: Skill, urgent = false, hold = false) {
    if (this.learnt.has(s) || this.want === s || (this.snooze.get(s) ?? 0) > this.now) return;
    if (!this.want || urgent) { this.want = s; this.t = 0; this.hold = hold; }
  }
  has(s: Skill) { return this.learnt.has(s); }
  did(s: Skill) {
    if (this.learnt.has(s)) return;
    this.learnt.add(s);
    try { localStorage.setItem(KEY, JSON.stringify([...this.learnt])); } catch { /* ignore */ }
    if (this.want === s) this.want = null;
  }
  forget() { this.learnt.clear(); try { localStorage.removeItem(KEY); } catch { /* ignore */ } }
  clear() { this.want = null; this.snooze.clear(); this.render(null); }
  /** hidden while something else owns the screen (laptop open, cut scene) */
  update(dt: number, blocked: boolean) {
    this.t += dt; this.now += dt;
    // a card left alone steps aside for a while and comes back later
    if (this.want && !this.hold && this.t > 14) { this.snooze.set(this.want, this.now + 30); this.want = null; }
    const s = blocked || this.t < 0.4 ? null : this.want;
    if (s !== this.shown) this.render(s);
  }
  private render(s: Skill | null) {
    const was = this.shown;
    this.shown = s;
    if (was) { const b = CARDS[was].btn; if (b) document.getElementById(b)?.classList.remove('teach'); }
    document.getElementById('stick')?.classList.remove('teach');
    if (!s) { this.el.classList.remove('on'); return; }
    const c = CARDS[s], touch = this.input.touch;
    const keys = touch ? '' : c.keys.map((k) => `<kbd${k.length > 2 ? ' class="w"' : ''}>${k}</kbd>`).join('');
    this.el.innerHTML = `${keys}<span></span>`;
    (this.el.lastElementChild as HTMLElement).textContent = touch ? c.touchText : c.text;
    this.el.classList.remove('on'); void this.el.offsetWidth; this.el.classList.add('on');
    if (touch) {
      if (c.btn) document.getElementById(c.btn)?.classList.add('teach');
      if (c.touch === 'stick') document.getElementById('stick')?.classList.add('teach');
    }
  }
}
