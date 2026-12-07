// Other Santas in the same town. Everyone who has the page open shares one live room; each Santa publishes where he
// is and what he is doing as presence (about ten times a second), and everyone else plays it back a little behind
// real time so it moves smoothly. Nothing is stored: a Santa who closes the page is gone.
//
// Published on Verse8 it goes through the Verse8 game server (town rooms of up to 24, see server/src/server.ts). On
// claude.ai it rides the artifact's `room` capability (names come from `user`). With ?local it uses a
// BroadcastChannel instead, so two tabs of one browser can be tested without either.
import { server, VERSE } from '../net/gs.ts';
import type { GameServer } from '../net/gs.ts';

/** what one Santa tells the others (short keys: it goes out ten times a second) */
export interface Pres {
  /** sender clock, ms */
  ts: number;
  /** 0 on foot, 1 in the sleigh, 2 not in town (title, intro, results) */
  m: 0 | 1 | 2;
  x: number; y: number; z: number; r: number;
  vx: number; vy: number; vz: number;
  /** flags: 1 on the ground, 2 sliding, 4 climbing over an eave, 8 knocked off balance */
  f: number;
  /** the sleigh, while it is out: x y z yaw pitch roll speed */
  k?: number[] | null;
  /** last emote: kind (0 wave, 1 ho, 2 dance), sequence number */
  e?: number[];
  /** last present thrown: seq, x y z vx vy vz */
  g?: number[];
  /** last time a present hit us: seq, and the id of the Santa who threw it */
  h?: [number, string];
  /** last delivery: seq, house index */
  d?: number[];
  /** suit colour index */
  c: number;
  /** hat and scarf (COSMETICS indices; unlocked by deliveries over all time) */
  w?: [number, number];
  /** score and deliveries since he came in */
  s: number; n: number;
  /** the name he gave (where the platform does not tell us his name) */
  nm?: string;
}

export interface Snap { at: number; p: Pres }
/** the town tree: level, deliveries toward the goal, the goal */
export interface Tree { lv: number; n: number; goal: number }
/** a star was claimed: the new list, which house, by whom; the tree after it, and whether that went up a level */
export interface WishMsg { w: number[]; i: number; by: string; nm: string; g?: Tree; up?: boolean }
export interface Other {
  peer: string; by: string | null; me: boolean;
  snaps: Snap[];
  /** estimated (local now - sender ts) */
  off: number;
  name: string;
  joined: number;
}

type RoomNS = {
  presence(p: Record<string, unknown>): Promise<void>;
  onPeers(fn: (c: { peers: readonly any[]; joined: readonly any[]; left: readonly any[]; updated: readonly any[] }) => void, err?: (e: any) => void): () => void;
  onConnection(fn: (c: boolean) => void, err?: (e: any) => void): () => void;
  connected(): boolean;
};
type UserNS = { profiles(ids: string[]): Promise<Record<string, { name: string }>> };

const now = () => performance.now();

export class Net {
  others = new Map<string, Other>();
  online = false;
  /** 'verse' on Verse8, 'room' on claude.ai, 'local' for the tab test, 'off' alone */
  kind: 'verse' | 'room' | 'local' | 'off' = 'off';
  private gs: GameServer | null = null;
  private lastOut = '';
  private room: RoomNS | null = null;
  private user: UserNS | null = null;
  private bc: BroadcastChannel | null = null;
  private localId = Math.random().toString(36).slice(2, 10);
  private lastSend = 0;
  private names = new Map<string, string>();
  private nameAsk = 0;
  onJoin: ((o: Other) => void) | null = null;
  onLeave: ((o: Other) => void) | null = null;
  /** the town's stars changed on the server: the new list, and who claimed which house */
  onWish: ((m: WishMsg) => void) | null = null;
  private roomId = '';

  async start() {
    if (new URLSearchParams(location.search).has('local') && 'BroadcastChannel' in window) { this.startLocal(); return; }
    if (VERSE && await this.startVerse()) return;
    const c = (window as any).claude;
    if (!c || typeof c.use !== 'function') return;
    let room: RoomNS | null = null;
    try { room = await c.use('room'); } catch { room = null; }
    if (!room) return;
    try { this.user = await c.use('user'); } catch { this.user = null; }
    this.room = room; this.kind = 'room';
    room.onConnection((on) => { this.online = on; }, () => { this.online = false; });
    room.onPeers((ch) => {
      for (const p of ch.left) this.drop(p.peer);
      for (const p of [...ch.joined, ...ch.updated]) {
        if (p.sameTab || p.kind !== 'viewer') continue;
        this.hear(p.peer, p.by ?? null, !!p.isMe, p.presence);
      }
    }, () => { this.online = false; });
  }

  /** our own id as the others see it (null where the platform does not tell us) */
  get selfId(): string | null {
    if (this.kind === 'verse') return this.gs?.account ?? null;
    if (this.kind === 'local') return this.localId;
    return null;
  }

  private async startVerse(): Promise<boolean> {
    const gs = await server();
    if (!gs) return false;
    const timeout = <T>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<never>((_, no) => setTimeout(() => no(new Error('timeout')), ms))]);
    try {
      const id: string = await timeout(gs.remoteFunction('townRoom', []), 8000);
      await timeout(gs.joinRoom(id), 10000);
      this.gs = gs; this.kind = 'verse'; this.online = true;
      this.roomId = id;
      gs.onRoomMessage(id, 'tp', (m: { a: string; p: unknown }) => { if (m && m.a !== gs.account) this.hear(m.a, null, false, m.p); });
      // another client's bot Santas (ours are played straight from Bots, not round the server)
      gs.onRoomMessage(id, 'bots', (m: { a: string; l: { b: string; p: unknown }[] }) => {
        if (!m || m.a === gs.account || !Array.isArray(m.l)) return;
        for (const b of m.l) if (b && typeof b.b === 'string') this.hear(`${m.a}~${b.b}`, null, false, b.p);
      });
      gs.onRoomMessage(id, 'wish', (m: WishMsg) => { if (m && Array.isArray(m.w)) this.onWish?.(m); });
      gs.onRoomUserLeave(id, (a: string) => { this.drop(a); for (const k of [...this.others.keys()]) if (k.startsWith(a + '~')) this.drop(k); });
      addEventListener('pagehide', () => { try { gs.leaveRoom(); } catch { /* gone */ } });
      return true;
    } catch (e) {
      console.warn('town room failed', e);
      return false;
    }
  }

  private startLocal() {
    this.kind = 'local'; this.online = true;
    const bc = new BroadcastChannel('town-room'); this.bc = bc;
    bc.onmessage = (e) => {
      const d = e.data as { peer: string; p?: Pres; bye?: boolean };
      if (!d || d.peer === this.localId) return;
      if (d.bye) { this.drop(d.peer); for (const k of [...this.others.keys()]) if (k.startsWith(d.peer + '~')) this.drop(k); return; }
      if (d.p) this.hear(d.peer, null, false, d.p);
    };
    addEventListener('pagehide', () => bc.postMessage({ peer: this.localId, bye: true }));
  }

  private hear(peer: string, by: string | null, me: boolean, raw: unknown) {
    const p = raw as Pres;
    if (!p || typeof p !== 'object' || typeof p.ts !== 'number' || !isFinite(p.x) || !isFinite(p.y) || !isFinite(p.z)) return;
    let o = this.others.get(peer);
    const t = now();
    if (!o) {
      o = { peer, by, me, snaps: [], off: t - p.ts, name: '', joined: t };
      this.others.set(peer, o);
      this.onJoin?.(o);
    }
    o.by = by;
    const last = o.snaps[o.snaps.length - 1];
    if (last && last.p.ts >= p.ts) { last.p = p; return; }
    // he stood still and went quiet: hold the old pose until just before this one instead of crawling across the gap
    if (last && p.ts - last.p.ts > 400) o.snaps.push({ at: t, p: { ...last.p, ts: p.ts - 150 } });
    // latency floor: drop straight to a quicker sample, creep up to slower ones
    const off = t - p.ts;
    o.off = off < o.off ? off : o.off + (off - o.off) * 0.02;
    o.snaps.push({ at: t, p });
    if (o.snaps.length > 30) o.snaps.splice(0, o.snaps.length - 30);
  }

  /** a server method in the town room (Verse8 only) */
  call<T>(name: string, args: unknown[]): Promise<T> {
    if (!this.gs) return Promise.reject(new Error('offline'));
    return this.gs.remoteFunction(name, args) as Promise<T>;
  }
  /** play one of our own bots here (no round trip), as if it were someone else */
  inject(peer: string, p: Pres) { this.hear(peer, null, false, p); }
  /** pass our bots on to everyone else: one message for all of them */
  sendBots(list: { b: string; p: Pres }[]) {
    if (this.kind === 'local') { for (const it of list) this.bc!.postMessage({ peer: `${this.localId}~${it.b}`, p: it.p }); return; }
    if (this.kind === 'verse' && this.roomId) this.gs?.remoteFunction('bots', [list], { needResponse: false }).catch(() => { /* next one */ });
  }

  drop(peer: string) {
    const o = this.others.get(peer);
    if (!o) return;
    this.others.delete(peer);
    this.onLeave?.(o);
  }

  /** publish our state (throttled to ~10 Hz unless `now` is set, for one-off moments) */
  send(p: Omit<Pres, 'ts'>, force = false) {
    if (this.kind === 'off') return;
    const t = now();
    if (!force && t - this.lastSend < (this.kind === 'verse' ? 140 : 95)) return;
    // standing still: a heartbeat a second is enough
    const key = JSON.stringify(p);
    if (!force && key === this.lastOut && t - this.lastSend < 1000) return;
    this.lastOut = key; this.lastSend = t;
    const out: Pres = { ...p, ts: Math.round(t) } as Pres;
    if (this.kind === 'local') { this.bc!.postMessage({ peer: this.localId, p: out }); return; }
    if (this.kind === 'verse') { this.gs?.remoteFunction('tp', [out], { needResponse: false }).catch(() => { /* next one carries it all */ }); return; }
    this.room?.presence(out as unknown as Record<string, unknown>).catch(() => { /* dropped: next one carries it all */ });
  }

  /** local tabs vanish without a goodbye sometimes; and room peers that stop talking for a long while are stale */
  sweep() {
    const t = now();
    for (const o of [...this.others.values()]) {
      const last = o.snaps[o.snaps.length - 1];
      const quiet = last ? t - last.at : t - o.joined;
      if (this.kind === 'room' ? quiet > 60000 : quiet > 6000) this.drop(o.peer);
    }
    // names: resolve the ids we are about to draw (cached by the platform; ask again every few seconds)
    if (this.user && t - this.nameAsk > 4000) {
      this.nameAsk = t;
      const ids = [...this.others.values()].map((o) => o.by).filter((b): b is string => !!b);
      if (ids.length) this.user.profiles(ids).then((ps) => { for (const id of ids) this.names.set(id, ps[id]?.name || ''); }).catch(() => { /* keep old */ });
    }
    for (const o of this.others.values()) o.name = (o.by && this.names.get(o.by)) || cleanName(o.snaps.at(-1)?.p.nm) || fallbackName(o.peer);
  }

  /** the state of `o` at local time `t`, interpolated (or briefly extrapolated); null if we have nothing */
  sample(o: Other, t: number, delay = this.kind === 'verse' ? 220 : 140): { p: Pres; lerp: Pres | null; k: number } | null {
    const s = o.snaps;
    if (!s.length) return null;
    const st = t - o.off - delay; // in the sender's clock
    let i = s.length - 1;
    while (i > 0 && s[i - 1].p.ts > st) i--;
    // s[i] is the first snapshot after st (or the newest)
    if (i === 0 || s[i].p.ts <= st) {
      const p = s[s.length - 1].p;
      return { p, lerp: null, k: Math.min(0.25, Math.max(0, (st - p.ts) / 1000)) };
    }
    const a = s[i - 1].p, b = s[i].p;
    return { p: a, lerp: b, k: Math.max(0, Math.min(1, (st - a.ts) / Math.max(1, b.ts - a.ts))) };
  }

  /** drop old snapshots we can no longer play */
  trim(o: Other, t: number) {
    const st = t - o.off - 600;
    while (o.snaps.length > 2 && o.snaps[1].p.ts < st) o.snaps.shift();
  }
}

const ADJ = ['빨간 코', '눈송이', '굴뚝', '방울', '호호', '썰매', '별빛', '진저', '솜사탕', '반짝'];
export function fallbackName(peer: string) {
  let h = 0; for (let i = 0; i < peer.length; i++) h = (h * 31 + peer.charCodeAt(i)) >>> 0;
  return `${ADJ[h % ADJ.length]} 산타`;
}

/** a name someone typed: one line, no control or invisible characters, at most 12 characters */
export function cleanName(v: unknown): string {
  if (typeof v !== 'string') return '';
  return [...v.replace(/[\u0000-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, '').trim()].slice(0, 12).join('');
}
