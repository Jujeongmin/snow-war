// The hunt's link to the other players. Online it is the Verse8 game server (server/src/server.ts: huntRoom, huntHello,
// huntStart, huntRole, huntClaim and the st / act / snap relays). In a local dev build, where there is no game server,
// the same calls run between browser tabs of this machine (localStorage holds the room, a BroadcastChannel carries the
// messages), so two tabs can play a round against each other. Nothing here knows the rules.
import { server, VERSE } from '../net/gs.ts';
import { santaCount, kidSlots, BOTS } from './rules.ts';

export interface Roles { santa: Record<string, number>; kid: Record<string, number>; bodies: number; kids: number }
export interface MyRole { role: 'santa' | 'kid' | 'none'; slot: number; mates: number[]; bodies: number; kids: number; all?: Roles }
export interface RoomView { host: string | null; names: Record<string, string>; startAt: number; started: boolean }
export interface HuntNet {
  readonly account: string; readonly roomId: string; readonly local: boolean;
  hello(name: string): Promise<{ host: string; startAt: number }>;
  start(): Promise<Roles & { seed: number }>;
  role(): Promise<MyRole>;
  claim(): Promise<string>;
  /** fire and forget: 'st' (my movement), 'act' (an action for the host), 'snap' (host only) */
  send(fn: 'st' | 'act' | 'snap', arg: unknown): void;
  on(type: 'st' | 'act' | 'snap' | 'go' | 'host' | 'left', cb: (m: any) => void): void;
  onRoom(cb: (r: RoomView) => void): void;
  close(): void;
}

const timeout = <T>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<never>((_, no) => setTimeout(() => no(new Error('timeout')), ms))]);

/** can this build play online at all (a game server, or the local tab stand-in in a dev build) */
export const canOnline = () => !!VERSE || import.meta.env.DEV;

/** find a hunt room and join it; null when there is no way online right now */
export async function joinHunt(): Promise<HuntNet | null> {
  if (!VERSE) return import.meta.env.DEV ? new LocalNet() : null;
  const gs = await server(); if (!gs) return null;
  let joined = false;
  try {
    const roomId: string = await timeout(gs.remoteFunction('huntRoom', []), 8000);
    await timeout(gs.joinRoom(roomId), 10000); joined = true;
    const call = <T>(fn: string, args: unknown[] = []) => timeout(gs.remoteFunction(fn, args) as Promise<T>, 8000);
    return {
      account: gs.account, roomId, local: false,
      hello: (name) => call('huntHello', [name]),
      start: () => call('huntStart'),
      role: () => call('huntRole'),
      claim: () => call('huntClaim'),
      send: (fn, arg) => { gs.remoteFunction(fn, [arg], { needResponse: false }).catch(() => { /* the next one goes out soon */ }); },
      on: (type, cb) => gs.onRoomMessage(roomId, type, cb),
      onRoom: (cb) => gs.subscribeRoomState(roomId, (s: any) => cb({ host: s.host ?? null, names: s.names ?? {}, startAt: Number(s.startAt) || Date.now(), started: !!s.started })),
      close: () => { try { gs.leaveRoom(); } catch { /* already gone */ } },
    };
  } catch (e) {
    console.warn('hunt: could not join', e);
    if (joined) { try { gs.leaveRoom(); } catch { /* ignore */ } }
    return null;
  }
}

// ------------------------------------------------------------------ the local stand-in (dev builds only)
// One room, 'huntlocal'. The room lives in localStorage (every tab reads and writes it), each tab beats a heartbeat so
// a tab that closed drops out, and messages go over a BroadcastChannel (which does not echo to the sender, so a tab
// hands its own broadcasts to itself, as the real server does).
const KEY = 'hunt-local-room', BEAT = 'hunt-local-beat-', WAIT = 20000, MAX = 8;
interface LocalRoom extends RoomView { roles: Roles | null; seed: number }
class LocalNet implements HuntNet {
  readonly account = 'local-' + Math.random().toString(36).slice(2, 8); readonly roomId = 'huntlocal'; readonly local = true;
  private ch = new BroadcastChannel('hunt-local');
  private subs = new Map<string, ((m: any) => void)[]>();
  private roomSubs: ((r: RoomView) => void)[] = [];
  private beat: number;
  constructor() {
    this.ch.onmessage = (e) => this.deliver(e.data.type, e.data.m);
    const tick = () => { localStorage.setItem(BEAT + this.account, String(Date.now())); this.sweep(); };
    tick(); this.beat = window.setInterval(tick, 1000);
    addEventListener('storage', (e) => { if (e.key === KEY) this.pushRoom(); });
    addEventListener('pagehide', () => this.close());
  }
  private users() {
    const out: string[] = [], now = Date.now();
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i)!; if (k.startsWith(BEAT) && now - Number(localStorage.getItem(k)) < 3500) out.push(k.slice(BEAT.length)); }
    return out;
  }
  private read(): LocalRoom {
    const users = this.users();
    let r: LocalRoom | null = null; try { r = JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { /* broken: a new room */ }
    // a room nobody is in any more (or that already played) starts fresh for the next people
    if (!r || !Object.keys(r.names).some((a) => users.includes(a)) && (r.started || Date.now() > r.startAt + 60000))
      r = { host: null, names: {}, startAt: Date.now() + WAIT, started: false, roles: null, seed: 0 };
    return r;
  }
  private write(r: LocalRoom) { localStorage.setItem(KEY, JSON.stringify(r)); this.pushRoom(); }
  private pushRoom() { const r = this.read(); for (const cb of this.roomSubs) cb({ host: r.host, names: r.names, startAt: r.startAt, started: r.started }); }
  private deliver(type: string, m: unknown) { for (const cb of this.subs.get(type) ?? []) cb(m); }
  private broadcast(type: string, m: unknown) { this.ch.postMessage({ type, m }); queueMicrotask(() => this.deliver(type, m)); }
  /** people whose tab went away: out of the room, and a new host if it was the host */
  private sweep() {
    const r = this.read(), users = this.users(), gone = Object.keys(r.names).filter((a) => !users.includes(a));
    if (!gone.length || r.host !== this.account && users.includes(r.host ?? '')) return;
    for (const a of gone) { delete r.names[a]; if (r.started) this.broadcast('left', { a }); }
    if (!r.host || !users.includes(r.host)) { r.host = Object.keys(r.names).sort()[0] ?? null; this.broadcast('host', { host: r.host }); }
    this.write(r);
  }
  async hello(name: string) {
    const r = this.read(); if (r.started) throw new Error('Already started.');
    if (Object.keys(r.names).length >= MAX) throw new Error('Full.');
    r.names[this.account] = name; if (!r.host || !this.users().includes(r.host)) r.host = this.account;
    this.write(r); return { host: r.host!, startAt: r.startAt };
  }
  async start() {
    const r = this.read(); if (r.host !== this.account) throw new Error('Only the host starts.');
    if (r.started && r.roles) return { ...r.roles, seed: r.seed };
    const users = Object.keys(r.names).sort(() => Math.random() - 0.5), s = santaCount(users.length), bodies = BOTS + s;
    const slots = Array.from({ length: bodies }, (_, i) => i).sort(() => Math.random() - 0.5).slice(0, s);
    const roles: Roles = { santa: {}, kid: {}, bodies, kids: kidSlots(users.length) };
    users.forEach((a, i) => { if (i < s) roles.santa[a] = slots[i]; else roles.kid[a] = i - s; });
    r.started = true; r.roles = roles; r.seed = Math.floor(Math.random() * 1e9); this.write(r);
    this.broadcast('go', { seed: r.seed, bodies, kids: roles.kids, n: users.length });
    return { ...roles, seed: r.seed };
  }
  async role(): Promise<MyRole> {
    const r = this.read(), ro = r.roles; if (!ro) throw new Error('Not started.');
    const me = this.account, all = r.host === me ? ro : undefined;
    if (me in ro.santa) return { role: 'santa', slot: ro.santa[me], mates: Object.values(ro.santa).filter((v) => v !== ro.santa[me]), bodies: ro.bodies, kids: ro.kids, all };
    if (me in ro.kid) return { role: 'kid', slot: ro.kid[me], mates: [], bodies: ro.bodies, kids: ro.kids, all };
    return { role: 'none', slot: -1, mates: [], bodies: ro.bodies, kids: ro.kids, all };
  }
  async claim() { const r = this.read(); r.host = this.account; this.write(r); this.broadcast('host', { host: this.account }); return this.account; }
  send(fn: 'st' | 'act' | 'snap', arg: unknown) {
    if (fn === 'snap') this.broadcast('snap', arg);
    else if (fn === 'st') this.broadcast('st', { a: this.account, s: arg });
    else this.broadcast('act', { ...(arg as object), a: this.account });
  }
  on(type: string, cb: (m: any) => void) { const l = this.subs.get(type) ?? []; l.push(cb); this.subs.set(type, l); }
  onRoom(cb: (r: RoomView) => void) { this.roomSubs.push(cb); queueMicrotask(() => this.pushRoom()); }
  close() {
    clearInterval(this.beat); localStorage.removeItem(BEAT + this.account);
    const r = this.read(); if (r.names[this.account]) { delete r.names[this.account]; if (r.started) this.broadcast('left', { a: this.account });
      if (r.host === this.account) { r.host = Object.keys(r.names).sort()[0] ?? null; this.broadcast('host', { host: r.host }); } this.write(r); }
    this.ch.close(); this.subs.clear(); this.roomSubs.length = 0;
  }
}
