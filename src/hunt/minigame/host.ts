// The full-screen mission window. Opening a mission covers the town with a kraft-paper board and mounts that mission's
// minigame on it; the town simulation keeps running underneath. Each minigame reports one result per step through
// ctx.step(ok); the host keeps the steps done per spot for KEEP_SEC so a santa who walks off can pick it up again.
// While paused the minigame neither updates nor takes input (the page no longer pauses it: a freeze keeps it working). frost (0..1) frosts the edges
// when a kid is close, without saying from where.
import type * as THREE from 'three';
import type { MissionKind } from '../rules.ts';
import { KEEP_SEC, STEPS, stepResult, type StepState } from '../missions.ts';

/** cue: a small sound for the santa's own ears only (a ratchet click), not heard by the kids */
export interface MgCtx { step(ok: boolean): void; renderer: THREE.WebGLRenderer; cue?(name: string): void }
export interface Minigame { readonly kind: MissionKind; mount(el: HTMLElement): void; resume(done: number): void; update(dt: number): void; resize(): void; dispose(): void }
/** each minigame file registers its maker here */
export const MAKERS: Partial<Record<MissionKind, (ctx: MgCtx) => Minigame>> = {};

const CSS = `
#mg { position: fixed; inset: 0; z-index: 20; display: none; background: radial-gradient(ellipse at 50% 40%, #24372c, #101a15 75%); touch-action: none; user-select: none; -webkit-user-select: none; }
#mg.show { display: block; }
#mg .board { position: absolute; inset: max(12px, env(safe-area-inset-top)) max(12px, env(safe-area-inset-right)) max(12px, env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left));
  border-radius: 18px; background: #c18a4f url(ui/hunt/mg-kraft.webp) center / cover; overflow: hidden;
  box-shadow: inset 0 0 0 2px rgba(255,236,200,.25), inset 0 0 28px rgba(70,40,15,.55), 0 10px 30px rgba(0,0,0,.55); }
#mg.show .board { animation: mgIn .22s cubic-bezier(.25,1.4,.5,1); transform-origin: 50% 60%; }
@keyframes mgIn { from { transform: scale(.92) rotate(-1.2deg); opacity: 0; } }
#mg .stage { position: absolute; inset: 0; }
/* a 3D close-up draws into the game canvas under the board: see-through board, a kraft frame, the rest covered */
#mg.three { background: transparent; }
#mg.three .board { background: transparent; box-shadow: inset 0 0 0 9px #b8864f, inset 0 0 0 11px rgba(70,40,15,.55), inset 0 0 26px 12px rgba(20,14,8,.45), 0 0 0 100vmax #101a15; }
#mg.paused .stage { pointer-events: none; filter: saturate(.6) brightness(.85); }
#mg .close { position: absolute; right: 10px; top: 10px; width: 52px; height: 52px; border: 0; padding: 0; cursor: pointer; z-index: 2;
  background: url(ui/town/felt-red.webp) center / contain no-repeat; filter: drop-shadow(0 3px 2px rgba(0,0,0,.4)); }
#mg .close::before, #mg .close::after { content: ''; position: absolute; left: 50%; top: 50%; width: 20px; height: 4px; margin: -2px 0 0 -10px; border-radius: 2px; background: #fff4e6; transform: rotate(45deg); }
#mg .close::after { transform: rotate(-45deg); }
#mg .close { transition: transform .16s cubic-bezier(.3,1.6,.5,1), filter .16s; }
#mg .close:active { transform: translateY(2px) scale(.96); transition-duration: .05s; }
#mg .stepbtn { width: 88px; height: 88px; cursor: pointer; background: center / contain no-repeat; filter: drop-shadow(0 4px 3px rgba(0,0,0,.4)); transition: transform .16s cubic-bezier(.3,1.6,.5,1), filter .16s; }
#mg .stepbtn:active { transform: translateY(3px) scale(.95); transition-duration: .05s; }
@media (hover: hover) {
  #mg .close:hover { transform: scale(1.1) rotate(8deg); filter: drop-shadow(0 5px 4px rgba(0,0,0,.45)) brightness(1.1); }
  #mg .close:hover:active { transform: translateY(2px) scale(.96); }
  #mg .stepbtn:hover { transform: translateY(-3px) scale(1.06); filter: drop-shadow(0 7px 5px rgba(0,0,0,.45)) brightness(1.08); }
  #mg .stepbtn:hover:active { transform: translateY(3px) scale(.95); }
}
#mg .frost { position: absolute; inset: 0; pointer-events: none; opacity: 0; border-radius: 18px;
  background: radial-gradient(ellipse at center, transparent 52%, rgba(214,236,255,.55) 80%, rgba(240,250,255,.92) 100%);
  box-shadow: inset 0 0 40px 12px rgba(235,248,255,.7); transition: opacity .3s; }
`;

export class MinigameHost {
  paused = false;
  frost = 0;
  private readonly el: HTMLElement; private readonly board: HTMLElement; private readonly stage: HTMLElement; private readonly frostEl: HTMLElement;
  private game: Minigame | null = null; private spotId = -1; private state: StepState | null = null;
  private time = 0;
  /** steps done per spot when its window was closed, and when */
  private readonly held = new Map<number, { done: number; at: number }>();
  /** called when the window closes for any reason */
  onClose: (() => void) | null = null;

  constructor(closeLabel: string) {
    if (!document.getElementById('mg-css')) { const s = document.createElement('style'); s.id = 'mg-css'; s.textContent = CSS; document.head.append(s); }
    this.el = document.createElement('div'); this.el.id = 'mg';
    this.el.innerHTML = `<div class="board"><div class="stage"></div><div class="frost"></div><button class="close" type="button"></button></div>`;
    document.body.append(this.el);
    this.board = this.el.querySelector('.board')!; this.stage = this.el.querySelector('.stage')!; this.frostEl = this.el.querySelector('.frost')!;
    const close = this.el.querySelector('.close') as HTMLButtonElement; close.setAttribute('aria-label', closeLabel);
    close.addEventListener('click', () => this.close());
    addEventListener('keydown', (e) => { if (e.code === 'Escape' && this.isOpen) { e.preventDefault(); this.close(); } });
    addEventListener('resize', () => this.game?.resize());
  }

  /** the close button's spoken name, again (the language changed) */
  label(closeLabel: string) { this.el.querySelector('.close')!.setAttribute('aria-label', closeLabel); }

  get isOpen() { return !!this.game; }
  get kind() { return this.state?.kind ?? null; }
  /** steps done in the open mission */
  get done() { return this.state?.done ?? 0; }
  /** every step of the open mission is done */
  get finished() { return !!this.state && this.state.done >= STEPS[this.state.kind].steps; }

  open(kind: MissionKind, spotId: number, ctx: MgCtx) {
    if (this.game) this.close();
    const h = this.held.get(spotId), done = h && this.time - h.at <= KEEP_SEC ? h.done : 0;
    this.held.delete(spotId);
    const state: StepState = { kind, done };
    // the minigame's step goes through the shared rule first, so done / finished are known when the page hears it
    const inner: MgCtx = { renderer: ctx.renderer, cue: (n) => { if (!this.paused && this.state === state) ctx.cue?.(n); }, step: (ok) => { if (this.paused || this.state !== state) return; stepResult(state, ok); ctx.step(ok); } };
    const make = MAKERS[kind] ?? placeholder(kind);
    this.state = state; this.spotId = spotId; this.game = make(inner);
    this.el.classList.add('show'); this.game.mount(this.stage); this.game.resume(done);
  }

  close() {
    if (!this.game) return;
    if (this.state && !this.finished) this.held.set(this.spotId, { done: this.state.done, at: this.time });
    this.game.dispose(); this.stage.replaceChildren();
    this.game = null; this.state = null; this.spotId = -1; this.paused = false;
    this.el.classList.remove('show', 'paused', 'three');
    this.onClose?.();
  }

  /** forget every half-done mission (a new round) */
  clear() { this.close(); this.held.clear(); }

  update(dt: number) {
    this.time += dt;
    for (const [id, h] of this.held) if (this.time - h.at > KEEP_SEC) this.held.delete(id);
    if (!this.game) return;
    this.el.classList.toggle('paused', this.paused);
    this.frostEl.style.opacity = this.frost.toFixed(2);
    if (!this.paused) this.game.update(dt);
  }

  /** the board's layout size, for minigames that size to it (not getBoundingClientRect: the open animation scales it) */
  get size() { return { w: this.board.clientWidth, h: this.board.clientHeight }; }
}

/** a stand-in until a mission's own minigame lands: one big felt button per step */
function placeholder(kind: MissionKind) {
  return (ctx: MgCtx): Minigame => {
    let el: HTMLElement | null = null, done = 0;
    return {
      kind,
      mount(root) {
        el = document.createElement('div');
        el.style.cssText = 'position:absolute;inset:0;display:flex;align-items:center;justify-content:center;gap:18px';
        root.append(el);
      },
      resume(d) {
        done = d; if (!el) return; el.replaceChildren();
        for (let i = 0; i < STEPS[kind].steps; i++) {
          const b = document.createElement('div');
          b.className = 'stepbtn'; b.style.backgroundImage = `url(ui/town/felt-${i < done ? 'green' : 'cream'}.webp)`;
          b.addEventListener('pointerdown', () => { if (i !== done) return; ctx.step(true); this.resume(done + 1); });
          el.append(b);
        }
      },
      update() {}, resize() {}, dispose() { el = null; },
    };
  };
}
