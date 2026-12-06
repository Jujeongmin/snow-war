// In-match HUD: score and clock, sack status (or the knock-out target), health / snow / cooldowns, crosshair with
// the packing ring, kill feed, big messages, sack markers, hurt flash, the knocked-out screen and the Tab scoreboard.
import * as THREE from 'three';
import { R, BALLS } from '../sim/rules.ts';
import type { Match, Player, Team } from '../sim/match.ts';

const $ = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E;
const esc = (s: string) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const TEAM_NAME = ['빨강', '초록'];

export class Hud {
  private msgT = 0; private hurtT = 0; private hitT = 0; private tipT = 0;
  private feedEl = $('feed'); private marks: HTMLElement[] = [];
  private lastHp = -1; private lastSnow = -1;
  private v = new THREE.Vector3();
  constructor() {
    $('hp').innerHTML = '<i></i>'.repeat(R.hp);
    $('snowbar').innerHTML = '<i></i>'.repeat(R.snowMax);
    for (let i = 0; i < 2; i++) { const m = document.createElement('div'); m.className = 'mk sh'; $('markers').appendChild(m); this.marks.push(m); }
  }
  msg(html: string, secs = 2) { const e = $('msg'); e.innerHTML = html; e.classList.add('on'); this.msgT = secs; }
  clearMsg() { $('msg').classList.remove('on'); this.msgT = 0; }
  /** a big message is up (first-play tips wait for it to go) */
  get msgOn() { return this.msgT > 0; }
  feed(html: string) {
    const d = document.createElement('div'); d.innerHTML = html; this.feedEl.prepend(d);
    while (this.feedEl.children.length > 5) this.feedEl.lastElementChild!.remove();
    setTimeout(() => d.remove(), 5000);
  }
  name(p: Player | undefined) { return p ? `<span class="${p.team ? 'g' : 'r'}">${esc(p.name)}</span>` : '?'; }
  hurt() { $('hurt').classList.add('on'); this.hurtT = 0.12; }
  /** a number (or word) popping out of a point in the world */
  pop(at: number[], text: string, cls: string, cam: THREE.Camera) {
    this.v.set(at[0], at[1], at[2]).project(cam); if (this.v.z > 1) return;
    const d = document.createElement('div'); d.className = 'pop ' + cls; d.textContent = text;
    d.style.left = (this.v.x * 0.5 + 0.5) * innerWidth + 'px'; d.style.top = (-this.v.y * 0.5 + 0.5) * innerHeight + 'px';
    document.body.appendChild(d); setTimeout(() => d.remove(), 800);
  }
  /** the line under the crosshair after my knock-outs */
  streak(html: string) { const e = $('streak'); e.innerHTML = html; e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); }
  /** a red arc on the side a hit came from (angle relative to where the camera looks, 0 = ahead) */
  private dirN = 0;
  hitFrom(angle: number) {
    const els = $('hitdir').children, e = els[this.dirN++ % els.length] as HTMLElement;
    e.style.transform = `rotate(${angle}rad)`; e.classList.remove('on'); void e.offsetWidth; e.classList.add('on');
  }
  hitMark(ko: boolean) { const c = $('cross'); c.classList.remove('hit', 'ko'); c.classList.add(ko ? 'ko' : 'hit'); this.hitT = ko ? 0.4 : 0.18; }
  private noSnowText = '눈이 없어요. R을 누르고 있으면 모읍니다';
  noSnow() { this.tip(this.noSnowText); }
  /** a snow wall was asked for where none fits */
  noWall() { this.tip('여기에는 눈벽을 세울 수 없어요'); }
  private tip(text: string) { const e = $('ammoTip'); e.textContent = text; e.classList.add('on'); this.tipT = 1.6; }
  setTouch(on: boolean) { this.noSnowText = on ? '눈이 없어요. 모으기 버튼을 누르고 있으면 모읍니다' : '눈이 없어요. R을 누르고 있으면 모읍니다'; }

  update(dt: number, m: Match, me: Player, cam: THREE.Camera, opts: { board: boolean; free?: boolean; clockText?: string; sub?: string }) {
    if (this.msgT > 0) { this.msgT -= dt; if (this.msgT <= 0) $('msg').classList.remove('on'); }
    if (this.hurtT > 0) { this.hurtT -= dt; if (this.hurtT <= 0) $('hurt').classList.remove('on'); }
    if (this.hitT > 0) { this.hitT -= dt; if (this.hitT <= 0) $('cross').classList.remove('hit', 'ko'); }
    if (this.tipT > 0) { this.tipT -= dt; if (this.tipT <= 0) $('ammoTip').classList.remove('on'); }

    // score and clock
    $('score').style.visibility = opts.free && !opts.clockText ? 'hidden' : '';
    $('sR').textContent = String(m.score[0]); $('sG').textContent = String(m.score[1]);
    $('sR').style.display = $('sG').style.display = opts.free ? 'none' : '';
    const t = Math.max(0, Math.ceil(m.timeLeft));
    $('clock').textContent = opts.clockText ?? `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
    const sacks = !opts.free && m.rule === 'sack';
    $('clockSub').textContent = opts.sub ?? (m.overtime ? '연장' : !opts.free && m.rule === 'tdm' ? `목표 ${m.toWin}` : '');

    // sacks
    $('sacks').style.display = sacks ? '' : 'none';
    if (sacks) {
      const mine = m.sacks[me.team], foe = m.sacks[(1 - me.team) as Team];
      const st = (s: typeof mine, own: boolean) => s.state === 'home' ? (own ? '우리 자루: 진영' : '상대 자루: 진영') :
        s.state === 'carried' ? (own ? '우리 자루를 빼앗겼어요' : (s.carrier === me.id ? '자루를 들고 있어요. 진영으로' : '우리 편이 자루를 들고 있어요')) :
        (own ? '우리 자루가 떨어져 있어요' : '상대 자루가 떨어져 있어요');
      $('sackMine').textContent = st(mine, true); $('sackMine').className = mine.state !== 'home' ? 'warn' : '';
      $('sackFoe').textContent = st(foe, false); $('sackFoe').className = '';
    }

    // me
    if (me.hp !== this.lastHp) { this.lastHp = me.hp; [...$('hp').children].forEach((e, i) => e.classList.toggle('off', i >= me.hp)); }
    if (me.snow !== this.lastSnow) { this.lastSnow = me.snow; [...$('snowbar').children].forEach((e, i) => e.classList.toggle('off', i >= me.snow)); }
    $('ballName').textContent = BALLS[me.ball].name;
    const dcd = Math.max(0, me.dashReady - m.t);
    $('dashCd').textContent = dcd > 0 ? `돌진 ${dcd.toFixed(0)}` : '돌진 준비'; $('dashCd').className = dcd > 0 ? 'cd' : '';
    $('wallCd').textContent = `눈벽 ${R.wallCost}`; $('wallCd').className = me.snow >= R.wallCost ? '' : 'cd';

    // packing ring
    const ring = document.querySelector<SVGCircleElement>('#cross .ring');
    const c = me.charge >= 0 ? Math.min(1, me.charge / R.chargeTime) : 0;
    ring.style.strokeDashoffset = String(113 * (1 - c)); ring.classList.toggle('full', c >= 1);

    // knocked out
    $('dead').classList.toggle('on', !me.alive && m.phase === 'play');
    if (!me.alive) $('deadT').textContent = `${Math.max(0, m.timeLeft >= 0 ? me.respawnAt - m.t : 0).toFixed(1)}초 뒤 진영에서 다시 시작`;

    // markers over the sacks (clamped to the screen edge when off screen)
    for (let i = 0; i < 2; i++) {
      const el = this.marks[i];
      if (!sacks || m.phase === 'countdown') { el.style.display = 'none'; continue; }
      const s = m.sacks[i], own = s.team === me.team;
      const carrier = s.carrier ? m.get(s.carrier) : null;
      if (carrier === me) { el.style.display = 'none'; continue; }
      this.v.set(s.x, (carrier ? carrier.y : s.y) + 2.1, s.z).project(cam);
      const behind = this.v.z > 1;
      let x = (this.v.x * 0.5 + 0.5) * innerWidth, y = (-this.v.y * 0.5 + 0.5) * innerHeight;
      if (behind) { x = innerWidth - x; y = innerHeight - 30; }
      const pad = 40, clamped = behind || x < pad || x > innerWidth - pad || y < pad + 50 || y > innerHeight - pad;
      x = Math.max(pad, Math.min(innerWidth - pad, x)); y = Math.max(pad + 50, Math.min(innerHeight - pad, y));
      const d = Math.round(Math.hypot(s.x - me.x, s.z - me.z));
      el.style.display = ''; el.style.left = x + 'px'; el.style.top = y + 'px';
      el.className = 'mk sh ' + (s.team ? 'g' : 'r');
      el.textContent = `${own ? '우리 자루' : '상대 자루'}${s.state === 'carried' ? (own ? ' 빼앗김' : '') : s.state === 'dropped' ? ' 떨어짐' : ''} ${d}m`;
      el.style.opacity = clamped ? '0.85' : '1';
    }

    // scoreboard
    $('board').classList.toggle('on', opts.board);
    if (opts.board) $('board').innerHTML = scoreTable(m, me.id);
  }
}

export function scoreTable(m: Match, meId: string): string {
  const rows = [...m.players].sort((a, b) => a.team - b.team || b.score - a.score), sacks = m.rule === 'sack';
  return `<table class="st"><tr><th>이름</th><th>점수</th><th>맞힘</th><th>쓰러뜨림</th><th>쓰러짐</th>${sacks ? '<th>자루</th>' : ''}</tr>` +
    rows.map((p) => `<tr class="${p.team ? 'g' : 'r'} ${p.id === meId ? 'me' : ''}"><td>${esc(p.name)}${p.bot ? ' <small style="opacity:.6">봇</small>' : ''}</td><td>${p.score}</td><td>${p.stats.hits}</td><td>${p.stats.kos}</td><td>${p.stats.downs}</td>${sacks ? `<td>${p.stats.captures}</td>` : ''}</tr>`).join('') + '</table>';
}
