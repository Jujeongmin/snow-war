// The other Santas on screen: a plush Santa in each one's suit colour with a name tag, his sleigh and team when he
// rides, his waves and dances with a speech bubble, the presents he throws and the sparkle where one goes in.
// Only the nearest few get a full body (they are not cheap); the rest show as a name tag until someone leaves.
import * as THREE from 'three';
import { buildPlushSanta } from '../santa/santa2.ts';
import type { SantaRig } from '../santa/santa2.ts';
import type { SantaMeshData } from '../santa/sdfSanta.ts';
import { createAnimator, GROUND_Y } from '../santa/anim.ts';
import type { Animator } from '../santa/anim.ts';
import { optimizeSanta, furLod, attachCosmetics } from '../render/characters.ts';
import { CLOTH_RED } from '../santa/santa2.ts';
import { Sleigh } from './sleigh.ts';
import type { Town } from './world.ts';
import { P } from './player.ts';
import type { Net, Other, Pres } from './net.ts';

/** suit colours: linear for the cloth shader, CSS for the UI */
export const SUITS: { lin: THREE.Color; css: string; ko: string }[] = [
  { lin: CLOTH_RED.clone(), css: '#e0402f', ko: '빨강' },
  { lin: new THREE.Color(0.012, 0.15, 0.04), css: '#2f9a55', ko: '초록' },
  { lin: new THREE.Color(0.02, 0.06, 0.38), css: '#3a63d6', ko: '파랑' },
  { lin: new THREE.Color(0.2, 0.03, 0.33), css: '#9a4ad0', ko: '보라' },
  { lin: new THREE.Color(0.62, 0.24, 0.015), css: '#f08a24', ko: '주황' },
  { lin: new THREE.Color(0.01, 0.2, 0.22), css: '#21a3a3', ko: '청록' },
  { lin: new THREE.Color(0.62, 0.07, 0.2), css: '#e5508a', ko: '분홍' },
  { lin: new THREE.Color(0.035, 0.035, 0.045), css: '#4a4d58', ko: '먹색' },
];
export const EMOTES = ['wave', 'ho', 'dance'] as const;
export type EmoteK = typeof EMOTES[number];
export const EMOTE_TXT: Record<EmoteK, string> = { wave: '메리 크리스마스!', ho: '호호호!', dance: '랄랄라~' };

export interface CrowdHooks {
  /** a present someone else threw: it flies, but only counts for them (it can still knock us off balance) */
  gift(x: number, y: number, z: number, vx: number, vy: number, vz: number, by: string): void;
  /** someone else was hit by a present thrown by `by` */
  hit(o: Other, by: string): void;
  /** someone else got one down house `i` */
  delivered(o: Other, i: number): void;
  /** someone else waved, ho-ho-ed or danced */
  emote(o: Other, k: EmoteK): void;
}

/** a name tag that keeps its size on screen and shows through roofs */
function makeTag() {
  const W = 384, H = 88, c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d')!;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false });
  const sp = new THREE.Sprite(mat); sp.center.set(0.5, 0); sp.renderOrder = 20;
  const WM = 1.8, HM = WM * H / W, wp = new THREE.Vector3();
  sp.scale.set(WM, HM, 1);
  sp.onBeforeRender = (_r, _s, cam) => {
    sp.getWorldPosition(wp);
    const d = wp.distanceTo(cam.position), k = Math.max(1, d / 7);
    sp.scale.set(WM * k, HM * k, 1); sp.updateMatrixWorld();
    mat.opacity = d > 70 ? 0.55 : 1;
  };
  let key = '';
  function set(name: string, css: string) {
    if (key === name + css) return; key = name + css;
    ctx.clearRect(0, 0, W, H);
    ctx.font = '900 40px "Pretendard", "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif';
    let fs = 40; while (ctx.measureText(name).width > W - 90 && fs > 22) { fs -= 2; ctx.font = ctx.font.replace(/\d+px/, fs + 'px'); }
    const tw = Math.min(W - 8, ctx.measureText(name).width + 74), x0 = (W - tw) / 2;
    ctx.beginPath(); ctx.roundRect(x0, 10, tw, 68, 34); ctx.fillStyle = 'rgba(10,16,34,0.78)'; ctx.fill();
    ctx.beginPath(); ctx.arc(x0 + 34, 44, 13, 0, Math.PI * 2); ctx.fillStyle = css; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.stroke();
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#f4f1ea';
    ctx.fillText(name, x0 + 58, 46);
    tex.needsUpdate = true;
  }
  return { obj: sp, set };
}

interface Body { body: THREE.Group; rig: SantaRig; anim: Animator; /** hat and scarf it wears now, "h,s" */ looks?: string }

class Avatar {
  root = new THREE.Group();
  tag = makeTag();
  b: Body | null = null;
  sleigh: Sleigh | null = null;
  bubble: HTMLDivElement;
  bubbleT = 0;
  emote: { k: EmoteK; t: number } | null = null;
  /** seconds since this Santa started climbing over an eave (-1: not climbing) */
  climbT = -1;
  seen: { e: number; g: number; d: number; h: number } | null = null;
  x = 0; y = 0; z = 0; yaw = 0; riding = false; vis = false; dist = 1e9;
  constructor(scene: THREE.Scene, layer: HTMLElement) {
    this.tag.obj.position.y = 1.95; this.root.add(this.tag.obj); scene.add(this.root);
    this.bubble = document.createElement('div'); this.bubble.className = 'rb hide'; layer.appendChild(this.bubble);
  }
}

export class Crowd {
  private av = new Map<string, Avatar>();
  private pool: Body[] = [];
  private built = 0;
  private scene: THREE.Scene; private town: Town; private net: Net; private hooks: CrowdHooks;
  private make: () => Body;
  private maxBodies: number;
  private mobile: boolean;
  private layer: HTMLElement;
  private sortT = 0;
  private _v = new THREE.Vector3();

  constructor(o: { scene: THREE.Scene; town: Town; net: Net; hooks: CrowdHooks; env: THREE.Texture; step: number; data: SantaMeshData | null; scale: number; mobile: boolean; layer: HTMLElement }) {
    this.scene = o.scene; this.town = o.town; this.net = o.net; this.hooks = o.hooks; this.mobile = o.mobile; this.layer = o.layer;
    this.maxBodies = o.mobile ? 4 : 10;
    this.make = () => {
      const body = buildPlushSanta(o.step, o.env, 'rest', o.data);
      optimizeSanta(body);
      body.scale.setScalar(o.scale); body.position.y = -GROUND_Y * o.scale;
      const rig = body.userData.rig as SantaRig;
      rig.base.castShadow = true; // fur shells in the shadow pass cost too much for someone else's Santa
      return { body, rig, anim: createAnimator(body) };
    };
    o.net.onLeave = (p) => this.remove(p.peer);
  }

  get count() { return this.av.size; }
  avatar(peer: string) { return this.av.get(peer) ?? null; }

  private remove(peer: string) {
    const a = this.av.get(peer);
    if (!a) return;
    if (a.b) { a.root.remove(a.b.body); this.pool.push(a.b); a.b = null; }
    if (a.sleigh) { a.sleigh.root.visible = false; a.sleigh.state = 'away'; }
    this.scene.remove(a.root); a.bubble.remove();
    this.av.delete(peer);
  }

  /** a full body for the nearest ones: at most one new build per frame */
  private assign(px: number, pz: number) {
    const list = [...this.av.values()].filter((a) => a.vis);
    for (const a of list) a.dist = Math.hypot(a.x - px, a.z - pz);
    list.sort((p, q) => p.dist - q.dist);
    const keep = new Set(list.slice(0, this.maxBodies));
    for (const a of this.av.values()) if (a.b && !keep.has(a)) { a.root.remove(a.b.body); this.pool.push(a.b); a.b = null; }
    let builtNow = false;
    for (const a of keep) {
      if (a.b) continue;
      if (this.pool.length) a.b = this.pool.pop()!;
      else if (!builtNow && this.built < this.maxBodies) { a.b = this.make(); this.built++; builtNow = true; }
      else continue;
      a.b.anim.reset(); a.root.add(a.b.body);
    }
  }

  update(dt: number, T: number, cam: THREE.Camera, px: number, pz: number) {
    const now = performance.now();
    for (const o of this.net.others.values()) {
      let a = this.av.get(o.peer);
      if (!a) { a = new Avatar(this.scene, this.layer); this.av.set(o.peer, a); }
      const s = this.net.sample(o, now);
      this.net.trim(o, now);
      if (!s) { a.root.visible = false; a.vis = false; continue; }
      const p = s.p, q = s.lerp, k = s.k;
      a.vis = p.m !== 2;
      a.root.visible = a.vis;
      const suit = SUITS[(p.c | 0) % SUITS.length] ?? SUITS[0];
      a.tag.set(o.name, suit.css);
      // moments: only the ones that happen after we first saw him
      const latest = o.snaps[o.snaps.length - 1].p;
      const e = latest.e?.[1] ?? 0, g = latest.g?.[0] ?? 0, d = latest.d?.[0] ?? 0, h = latest.h?.[0] ?? 0;
      if (!a.seen) a.seen = { e, g, d, h };
      if (e !== a.seen.e) { a.seen.e = e; this.onEmote(a, o, EMOTES[(latest.e![0] | 0) % 3]); }
      if (g !== a.seen.g) { a.seen.g = g; const v = latest.g!; this.hooks.gift(v[1], v[2], v[3], v[4], v[5], v[6], o.peer); a.b?.anim.throw(); }
      if (h !== a.seen.h) { a.seen.h = h; if (typeof latest.h?.[1] === 'string') this.hooks.hit(o, latest.h[1]); }
      if (d !== a.seen.d) { a.seen.d = d; this.hooks.delivered(o, latest.d![1] | 0); }
      if (!a.vis) { if (a.sleigh) a.sleigh.root.visible = false; continue; }
      this.place(a, p, q, k, dt, T);
    }
    for (const peer of [...this.av.keys()]) if (!this.net.others.has(peer)) this.remove(peer);
    this.sortT -= dt;
    if (this.sortT <= 0) { this.sortT = 0.5; this.assign(px, pz); }
    // fur by distance, bubbles over heads
    for (const a of this.av.values()) {
      if (a.b) furLod(a.b.body, cam.position.distanceTo(a.root.position), this.mobile);
      if (a.bubbleT > 0) {
        a.bubbleT -= dt;
        this._v.set(a.root.position.x, a.root.position.y + 2.8, a.root.position.z).project(cam);
        const on = a.bubbleT > 0 && a.vis && this._v.z < 1 && Math.abs(this._v.x) < 1.1 && Math.abs(this._v.y) < 1.1;
        a.bubble.classList.toggle('hide', !on);
        if (on) { a.bubble.style.left = ((this._v.x * 0.5 + 0.5) * innerWidth) + 'px'; a.bubble.style.top = ((-this._v.y * 0.5 + 0.5) * innerHeight) + 'px'; }
      }
    }
  }

  private onEmote(a: Avatar, o: Other, k: EmoteK) {
    a.emote = { k, t: 0 };
    if (k === 'wave') a.b?.anim.wave();
    a.bubble.textContent = EMOTE_TXT[k];
    a.bubble.classList.remove('hide'); a.bubble.classList.remove('in'); void a.bubble.offsetWidth; a.bubble.classList.add('in');
    a.bubbleT = 2.2;
    this.hooks.emote(o, k);
  }

  private place(a: Avatar, p: Pres, q: Pres | null, k: number, dt: number, T: number) {
    const L = (u: number, v: number) => u + (v - u) * k;
    const A = (u: number, v: number) => { let d = v - u; d = Math.atan2(Math.sin(d), Math.cos(d)); return u + d * k; };
    let x, y, z, yaw;
    if (q) { x = L(p.x, q.x); y = L(p.y, q.y); z = L(p.z, q.z); yaw = A(p.r, q.r); }
    else { x = p.x + p.vx * k; y = p.y + p.vy * k; z = p.z + p.vz * k; yaw = p.r; }
    const cur = q ?? p;
    // the sleigh, while it is out
    const ks = q && p.k && q.k ? p.k.map((v, i) => (i >= 3 && i <= 5 ? A(v, q.k![i]) : L(v, q.k![i]))) : (cur.k ?? null);
    if (ks && ks.length >= 7) {
      if (!a.sleigh) a.sleigh = new Sleigh(this.scene, this.town);
      const sl = a.sleigh;
      sl.pose(ks[0], ks[1], ks[2], ks[3], ks[4], ks[5]); sl.speed = ks[6];
      sl.update(dt, T, { yaw: 0, pitch: 0, fast: false, slow: false });
    } else if (a.sleigh && a.sleigh.root.visible) { a.sleigh.root.visible = false; a.sleigh.state = 'away'; }
    a.riding = cur.m === 1 && !!a.sleigh && a.sleigh.root.visible;
    const r = a.root, b = a.b;
    if (a.riding) {
      const sl = a.sleigh!;
      sl.root.updateMatrixWorld(true);
      sl.seat.getWorldPosition(r.position); r.rotation.set(0, 0, 0); r.rotation.y = sl.yaw; r.rotateX(-sl.pitch * 0.6);
    } else {
      r.position.set(x, y, z); r.rotation.set(0, yaw, 0);
    }
    a.x = r.position.x; a.y = r.position.y; a.z = r.position.z; a.yaw = yaw;
    // knocked off balance by a present: a quick wobble
    if (!a.riding && cur.f & 8) { r.rotateZ(Math.sin(T * 19) * 0.28); r.rotateX(-0.15); }
    if (a.emote) {
      a.emote.t += dt; const t = a.emote.t;
      if (t > 2.4) a.emote = null;
      else if (!a.riding) {
        const fade = Math.min(1, t / 0.15) * Math.min(1, (2.4 - t) / 0.3);
        if (a.emote.k === 'ho') { r.position.y += Math.abs(Math.sin(t * 13)) * 0.05 * fade; r.rotateX(-0.12 * fade); }
        if (a.emote.k === 'dance') { r.rotation.y += t * 5.2 * fade; r.position.y += Math.abs(Math.sin(t * 8)) * 0.22 * fade; r.rotateZ(Math.sin(t * 8) * 0.12 * fade); }
      }
    }
    if (!b) return;
    const lk = `${cur.w?.[0] | 0},${cur.w?.[1] | 0}`;
    if (b.looks !== lk) { b.looks = lk; attachCosmetics(b.body, { hat: cur.w?.[0] | 0, scarf: cur.w?.[1] | 0 }); }
    b.rig.setCloth(SUITS[(cur.c | 0) % SUITS.length].lin);
    const an = b.anim, ground = (cur.f & 1) !== 0;
    if (a.riding) { an.setSpeed(0); an.setAir(false); an.setSlide(true); an.setClimb(null); a.climbT = -1; }
    else {
      const hv = Math.hypot(cur.vx, cur.vz), sc = b.body.scale.x;
      an.setSpeed(ground ? hv / sc * 0.42 : 0);
      an.setAir(!ground && !(cur.f & 4), cur.vy);
      an.setSlide((cur.f & 2) !== 0);
      // (only the on / off flag comes over the wire: the climb plays here from when it turned on)
      if (cur.f & 4) { a.climbT = a.climbT < 0 ? 0 : a.climbT + dt; an.setClimb(Math.min(1, a.climbT / P.mantleT)); } else { a.climbT = -1; an.setClimb(null); }
    }
    an.update(dt);
  }

  /** others within `r` metres of (x, y, z), for greetings */
  near(x: number, y: number, z: number, r: number) {
    const out: { peer: string; d: number }[] = [];
    for (const [peer, a] of this.av) if (a.vis) { const d = Math.hypot(a.x - x, a.y - y, a.z - z); if (d < r) out.push({ peer, d }); }
    return out;
  }
}
