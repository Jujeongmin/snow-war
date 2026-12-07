// Other Santas in the same town. Everyone who has the page open shares one live room; each Santa publishes where he
// is and what he is doing as presence (about ten times a second), and everyone else plays it back a little behind
// real time so it moves smoothly. Nothing is stored: a Santa who closes the page is gone.
//
// On claude.ai this rides the artifact's `room` capability (names come from `user`). With ?local it uses a
// BroadcastChannel instead, so two tabs of one browser can be tested without the platform.

/** what one Santa tells the others (short keys: it goes out ten times a second) */
export interface Pres {
  /** sender clock, ms */
  ts: number;
  /** 0 on foot, 1 in the sleigh, 2 not in town (title, intro, results) */
  m: 0 | 1 | 2;
  x: number; y: number; z: number; r: number;
  vx: number; vy: number; vz: number;
  /** flags: 1 on the ground, 2 sliding, 4 hanging off an eave */
  f: number;
  /** the sleigh, while it is out: x y z yaw pitch roll speed */
  k?: number[] | null;
  /** last emote: kind (0 wave, 1 ho, 2 dance), sequence number */
  e?: number[];
  /** last present thrown: seq, x y z vx vy vz */
  g?: number[];
  /** last delivery: seq, house index */
  d?: number[];
  /** suit colour index */
  c: number;
  /** score and deliveries tonight */
  s: number; n: number;
}

export interface Snap { at: number; p: Pres }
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
  /** 'room' on claude.ai, 'local' for the tab test, 'off' alone */
  kind: 'room' | 'local' | 'off' = 'off';
  private room: RoomNS | null = null;
  private user: UserNS | null = null;
  private bc: BroadcastChannel | null = null;
  private localId = Math.random().toString(36).slice(2, 10);
  private lastSend = 0;
  private names = new Map<string, string>();
  private nameAsk = 0;
  onJoin: ((o: Other) => void) | null = null;
  onLeave: ((o: Other) => void) | null = null;

  async start() {
    if (new URLSearchParams(location.search).has('local') && 'BroadcastChannel' in window) { this.startLocal(); return; }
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

  private startLocal() {
    this.kind = 'local'; this.online = true;
    const bc = new BroadcastChannel('town-room'); this.bc = bc;
    bc.onmessage = (e) => {
      const d = e.data as { peer: string; p?: Pres; bye?: boolean };
      if (!d || d.peer === this.localId) return;
      if (d.bye) { this.drop(d.peer); return; }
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
    // latency floor: drop straight to a quicker sample, creep up to slower ones
    const off = t - p.ts;
    o.off = off < o.off ? off : o.off + (off - o.off) * 0.02;
    o.snaps.push({ at: t, p });
    if (o.snaps.length > 30) o.snaps.splice(0, o.snaps.length - 30);
  }

  private drop(peer: string) {
    const o = this.others.get(peer);
    if (!o) return;
    this.others.delete(peer);
    this.onLeave?.(o);
  }

  /** publish our state (throttled to ~10 Hz unless `now` is set, for one-off moments) */
  send(p: Omit<Pres, 'ts'>, force = false) {
    if (this.kind === 'off') return;
    const t = now();
    if (!force && t - this.lastSend < 95) return;
    this.lastSend = t;
    const out: Pres = { ...p, ts: Math.round(t) } as Pres;
    if (this.kind === 'local') { this.bc!.postMessage({ peer: this.localId, p: out }); return; }
    this.room?.presence(out as unknown as Record<string, unknown>).catch(() => { /* dropped: next one carries it all */ });
  }

  /** local tabs vanish without a goodbye sometimes; and room peers that stop talking for a long while are stale */
  sweep() {
    const t = now();
    for (const o of [...this.others.values()]) {
      const last = o.snaps[o.snaps.length - 1];
      const quiet = last ? t - last.at : t - o.joined;
      if (this.kind === 'local' ? quiet > 4000 : quiet > 60000) this.drop(o.peer);
    }
    // names: resolve the ids we are about to draw (cached by the platform; ask again every few seconds)
    if (this.user && t - this.nameAsk > 4000) {
      this.nameAsk = t;
      const ids = [...this.others.values()].map((o) => o.by).filter((b): b is string => !!b);
      if (ids.length) this.user.profiles(ids).then((ps) => { for (const id of ids) this.names.set(id, ps[id]?.name || ''); }).catch(() => { /* keep old */ });
    }
    for (const o of this.others.values()) o.name = (o.by && this.names.get(o.by)) || fallbackName(o.peer);
  }

  /** the state of `o` at local time `t`, interpolated (or briefly extrapolated); null if we have nothing */
  sample(o: Other, t: number, delay = 140): { p: Pres; lerp: Pres | null; k: number } | null {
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
