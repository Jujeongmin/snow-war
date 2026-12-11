/**
 * Snowball war game server (Agent8 GameServer SDK 2.x).
 *
 * Weekly leaderboards, one collection per board and week ("wins_2026w50"), one item per player keyed by account:
 *   wins   - match points added up over the week (win in an online match 3, bot match 1..2)
 *   target - best target challenge score of the week
 *   raid   - best Krampus raid wave of the week
 *   hunt   - "Too Many Santas: the hunt": rounds won this week (as a santa or a kid), one at a time
 *   stealth - best run of "Operation Silent Night" this week: stars * 10000 + (9999 - seconds), so more stars win
 *            and, with the same stars, the faster run
 *
 * Online rooms of two teams (TEAM people a side). One player's client is the host: it runs the match rules and the
 * bots and sends snapshots; the others send their own movement and actions. The server seats players, picks the
 * host (and a new one when the host leaves), relays messages and keeps a lobby list so quick match finds open rooms.
 *   room state:  { host, seats: { [account]: Seat }, open }
 *   messages:    'st' (movement), 'act' (throw, wall, drop, tackle), 'snap' (host snapshot), 'host' (new host)
 *
 * Town rooms ("town1", "town2", ...) for "Too Many Santas": up to TOWN_MAX Santas share a village. Each client
 * relays its own state ('tp') and the room's host client relays its bot Santas ('bots'). The wish stars are shared:
 * the room state keeps one list of house indices, and the first Santa (or bot) to claim one gets it; a new star
 * lights at once somewhere else ('wish' message). The night never ends; every delivery counts toward the town's
 * goal, and each goal reached hangs more on the town tree (kept in global state, so it is still there tomorrow).
 *   town room state:   { houses, wishes: number[], log: [by, name, time][] (the last ten minutes) }
 *   global state:      { tree_<roomId>: { lv, n, goal } }
 *   user global state: { townTotal } - every delivery ever, which unlocks hats and scarves
 *   weekly board 'town': deliveries this week (counted here on each claim, never sent by the client)
 */

type BoardId = 'wins' | 'target' | 'raid' | 'stealth' | 'town' | 'hunt';
const BOARDS: BoardId[] = ['wins', 'target', 'raid', 'stealth', 'town', 'hunt'];
const LIMITS: Record<BoardId, number> = { wins: 3, target: 20000, raid: 50, stealth: 39999, town: 0, hunt: 1 }; // most a single game can add / score

interface Entry { account: string; nickname: string; value: number; updatedAt: number }

/** ISO-like week id in UTC, e.g. "2026w50" (weeks start on Monday) */
export function weekId(now: number): string {
  const d = new Date(now);
  const day = (d.getUTCDay() + 6) % 7; // Monday = 0
  const monday = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day);
  const jan1 = Date.UTC(new Date(monday).getUTCFullYear(), 0, 1);
  const week = Math.floor((monday - jan1) / (7 * 86400000)) + 1;
  return `${new Date(monday).getUTCFullYear()}w${week}`;
}
const coll = (board: BoardId, week = weekId(Date.now())) => `${board}_${week}`;

function checkBoard(board: unknown): BoardId {
  if (typeof board !== 'string' || !BOARDS.includes(board as BoardId)) throw new Error('Unknown board.');
  return board as BoardId;
}
/** a person's own settings, saved on the server (huntProfile, huntSaveProfile) */
interface Profile { name?: string; music?: number; sfx?: number; sens?: number; lang?: 'ko' | 'en' | 'ja' }
function checkName(nickname: unknown): string {
  const name = typeof nickname === 'string' ? nickname.trim() : '';
  if (name.length < 1 || name.length > 12) throw new Error('Nickname must be 1 to 12 characters.');
  return name;
}

export interface Seat { team: 0 | 1; name: string; ball: string; looks: number[]; at: number }
const TEAM = 3;             // players a side: the same number as TEAM in the client's sim/rules.ts
const ROOM_MAX = TEAM * 2;
const BALL_TYPES = ['normal', 'ice', 'big', 'glitter'];
const lobbyKey = (roomId: string) => `lobby_${roomId}`;
const TOWN_MAX = 24;
const isTown = (roomId: string) => /^town\d+$/.test(roomId);
/** stars lit at once: nine, and one more for each extra Santa, up to sixteen */
const wishWant = (users: number) => Math.max(9, Math.min(16, 8 + users));
/** pick `n` house indices out of `houses` that are not in `taken` */
function pickHouses(houses: number, taken: number[], n: number): number[] {
  const out: number[] = [];
  for (let tries = 0; out.length < n && tries < n * 40; tries++) {
    const i = Math.floor(Math.random() * houses);
    if (!taken.includes(i) && !out.includes(i)) out.push(i);
  }
  return out;
}
/** deliveries the town needs for the next tree level: more Santas (bots fill to eight), a bigger goal */
export const goalFor = (users: number) => Math.max(40, Math.min(100, 36 + 4 * users));
export interface Tree { lv: number; n: number; goal: number }
const treeKey = (roomId: string) => `tree_${roomId}`;
const LOG_MS = 10 * 60 * 1000;
function townIn(): string {
  const roomId = inRoom();
  if (!isTown(roomId)) throw new Error('Not in a town.');
  return roomId;
}

// ---------------- the hunt ("진짜 산타를 찾아라") ----------------
// Hunt rooms ("hunt…"): people gather for up to HUNT_WAIT_MS (or until HUNT_MAX), then the host client starts the
// round. The server deals the roles in secret: santas = max(1, ceil(n / 4)), the rest are kids. Each santa gets a body
// slot among the bots' (so nobody can tell it apart). Roles are kept in global state under a key no client reads,
// and each person learns only their own (a santa also learns the other santas' slots); the host learns all, since its
// client runs the bots, the AI kids and the hits. Movement, actions and snapshots go through the relays below.
//   hunt room state:  { host, names: { [account]: name }, open, startAt, started, seed }
//   global state:     { hl_<roomId>: { open, at } } (the hunt lobby), { hr_<roomId>: Roles }
//   messages:         'go' (the round starts), 'host' (new host), 'left' (someone left mid-round)
export const HUNT_MAX = 8, HUNT_WAIT_MS = 20000, HUNT_BOTS = 30;
/** a late joiner in quick play gets at least this long before the start; a room this far past its start time with
 * nobody starting it is dead and not matched */
export const HUNT_JOIN_MS = 8000, HUNT_DEAD_MS = 5000;
export const isHunt = (roomId: string) => /^hunt[a-z0-9]+$/.test(roomId);
/** a friends' room: "huntf" + a 4-letter code people type in; never picked by quick play, no timer (the host starts) */
export const isFriendRoom = (roomId: string) => /^huntf[a-z0-9]{4}$/.test(roomId);
const CODE_ABC = 'abcdefghjkmnpqrstuvwxyz23456789';
export const huntSantas = (humans: number) => Math.max(1, Math.ceil(humans / 4));
export const huntKidSlots = (humans: number) => { const s = huntSantas(humans); return Math.max(3 * s, humans - s); };
export interface Roles { santa: Record<string, number>; kid: Record<string, number>; bodies: number; kids: number }
const hlKey = (roomId: string) => `hl_${roomId}`, hrKey = (roomId: string) => `hr_${roomId}`;
function shuffle<T>(a: T[]): T[] { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
/** deal roles to these people: who is a santa (and which body), who is a kid (and which kid) */
export function dealRoles(users: string[]): Roles {
  const order = shuffle([...users]), s = huntSantas(order.length), bodies = HUNT_BOTS + s;
  const slots = shuffle(Array.from({ length: bodies }, (_, i) => i)).slice(0, s);
  const santa: Record<string, number> = {}, kid: Record<string, number> = {};
  order.forEach((a, i) => { if (i < s) santa[a] = slots[i]; else kid[a] = i - s; });
  return { santa, kid, bodies, kids: huntKidSlots(order.length) };
}

function inRoom(): string {
  if ($sender.roomId === '__no_room__') throw new Error('Not in a room.');
  return $sender.roomId;
}
async function roomInfo(): Promise<{ host: string | null; seats: Record<string, Seat>; users: string[]; open: boolean }> {
  const s: any = await $room.getRoomState();
  return { host: s.host ?? null, seats: s.seats ?? {}, users: s.$users ?? [], open: s.open !== false };
}

export class Server {
  // ---------------- quick match ----------------
  /** an open room with a free seat, or a new room id */
  async findMatch(): Promise<string> {
    const ids = await $global.getAllRoomIds();
    if (ids.length) {
      const g: any = await $global.getGlobalState(ids.map(lobbyKey));
      for (const id of ids) {
        const l = g[lobbyKey(id)];
        if (!l || !l.open) continue;
        if ((await $global.countRoomUsers(id)) < ROOM_MAX) return id;
      }
    }
    return 'snow' + Math.random().toString(36).slice(2, 10);
  }

  // ---------------- the town ----------------
  /** the first town that still has room (so Santas end up together), or the next new one */
  async townRoom(): Promise<string> {
    const ids = new Set((await $global.getAllRoomIds()).filter(isTown));
    for (let k = 1; k <= ids.size + 1; k++) {
      const id = `town${k}`;
      if (!ids.has(id) || (await $global.countRoomUsers(id)) < TOWN_MAX) return id;
    }
    return `town${ids.size + 1}`;
  }
  /** a Santa's own state, passed on to everyone in the town */
  async tp(p: unknown): Promise<void> {
    const roomId = inRoom();
    if (!isTown(roomId) || !p || typeof p !== 'object' || Array.isArray(p) || JSON.stringify(p).length > 1500) return;
    await $room.broadcastToRoom('tp', { a: $sender.account, p });
  }

  /** the host client's bot Santas, all in one message */
  async bots(list: unknown): Promise<void> {
    const roomId = inRoom();
    if (!isTown(roomId) || !Array.isArray(list) || list.length > 16 || JSON.stringify(list).length > 12000) return;
    const l = list.filter((b: any) => b && typeof b.b === 'string' && /^b\d{1,2}$/.test(b.b) && b.p && typeof b.p === 'object');
    await $room.broadcastToRoom('bots', { a: $sender.account, l });
  }

  /** the town's stars (lit the first time someone asks); `houses` is how many houses the town has */
  async townWishes(houses: unknown): Promise<number[]> {
    const roomId = townIn();
    return $lock(`town:${roomId}`, async () => {
      const s: any = await $room.getRoomState();
      let n = Number(s.houses);
      if (!(n >= 10 && n <= 400)) { n = Math.floor(Number(houses)); if (!(n >= 10 && n <= 400)) throw new Error('Bad town.'); }
      let w: number[] = Array.isArray(s.wishes) ? s.wishes.filter((i: number) => i >= 0 && i < n) : [];
      const want = wishWant((s.$users ?? []).length);
      if (w.length < want) w = w.concat(pickHouses(n, w, want - w.length));
      if (w.length !== s.wishes?.length || n !== s.houses) await $room.updateRoomState({ houses: n, wishes: w });
      return w;
    });
  }

  /** a present went down chimney `i`: the first one gets it. `bot` is set when the host's bot delivered it. */
  async claim(i: unknown, bot?: unknown, name?: unknown): Promise<boolean> {
    const roomId = townIn();
    const h = Number(i);
    if (!Number.isInteger(h)) return false;
    const by = typeof bot === 'string' && /^b\d{1,2}$/.test(bot) ? `${$sender.account}~${bot}` : $sender.account;
    const nm = typeof name === 'string' ? name.slice(0, 12) : '';
    return $lock(`town:${roomId}`, async () => {
      const s: any = await $room.getRoomState();
      const w: number[] = Array.isArray(s.wishes) ? s.wishes : [];
      if (!w.includes(h) || !(s.houses >= 10)) return false;
      let next = w.filter((v) => v !== h);
      const users: string[] = s.$users ?? [];
      const want = wishWant(users.length);
      if (next.length < want) next = next.concat(pickHouses(s.houses, [...next, h], want - next.length));
      const now = Date.now();
      const log = (Array.isArray(s.log) ? s.log : []).filter((e: any) => Array.isArray(e) && now - e[2] < LOG_MS).slice(-299);
      log.push([by, nm, now]);
      // the town goal: when it is reached the tree gets its next level and a new goal starts
      const t = await this.tree(roomId);
      let up = false;
      t.n++;
      if (t.n >= t.goal) { t.lv++; t.n = 0; t.goal = goalFor(Math.max(users.length, 1)); up = true; }
      await $global.updateGlobalState({ [treeKey(roomId)]: t });
      await $room.updateRoomState({ wishes: next, log });
      await $room.broadcastToRoom('wish', { w: next, i: h, by, nm, g: t, up });
      if (by === $sender.account) await this.counted(nm);
      return true;
    });
  }

  /** the town tree: level, deliveries toward the goal, the goal */
  async tree(roomId: string): Promise<Tree> {
    const g: any = await $global.getGlobalState([treeKey(roomId)]);
    const t = g[treeKey(roomId)];
    return t && t.goal > 0 ? { lv: t.lv | 0, n: t.n | 0, goal: t.goal | 0 } : { lv: 0, n: 0, goal: goalFor(1) };
  }

  /** a person's delivery: their total ever and this week's board */
  async counted(name: string): Promise<void> {
    const me: any = await $global.getMyState(['townTotal']);
    await $global.updateMyState({ townTotal: (Number(me.townTotal) || 0) + 1 }, { returnState: false });
    const c = coll('town');
    await $lock(`board:${c}:${$sender.account}`, async () => {
      const mine = await this.myEntry(c);
      const nick = name.trim().slice(0, 12) || mine?.nickname || '산타';
      await $global.addCollectionItem(c, { account: $sender.account, nickname: nick, value: (mine?.value ?? 0) + 1, updatedAt: Date.now() }, { id: $sender.account });
    });
  }

  /** what the town ledger shows: the tree, who delivered in the last ten minutes, my total ever */
  async townInfo(): Promise<{ tree: Tree; log: [string, string, number][]; total: number }> {
    const roomId = townIn(), now = Date.now();
    const s: any = await $room.getRoomState(['log']);
    const log = (Array.isArray(s.log) ? s.log : []).filter((e: any) => Array.isArray(e) && now - e[2] < LOG_MS);
    const me: any = await $global.getMyState(['townTotal']);
    return { tree: await this.tree(roomId), log, total: Number(me.townTotal) || 0 };
  }

  async onRoomCreate(roomId: string) {
    if (isTown(roomId)) return;
    if (isHunt(roomId)) {
      const friends = isFriendRoom(roomId);
      const startAt = friends ? 0 : Date.now() + HUNT_WAIT_MS;
      await $room.updateRoomState({ host: null, names: {}, open: true, started: false, startAt });
      await $global.updateGlobalState({ [hlKey(roomId)]: { open: !friends, at: Date.now(), startAt } });
      return;
    }
    await $room.updateRoomState({ host: null, seats: {}, open: true, createdAt: Date.now() });
    await $global.updateGlobalState({ [lobbyKey(roomId)]: { open: true, at: Date.now() } });
  }
  async onRoomJoin(_roomId: string, account: string) {
    if (isTown(_roomId) || isHunt(_roomId)) return;
    await $lock(`room:${_roomId}`, async () => {
      const r = await roomInfo();
      if (!r.host || !r.users.includes(r.host)) await $room.updateRoomState({ host: account });
    });
  }
  async onRoomLeave(roomId: string, account: string) { if (isTown(roomId)) return; if (isHunt(roomId)) return this.huntGone(roomId, account); await this.unseat(roomId, account); }
  async onRoomDestroy(roomId: string) {
    if (isTown(roomId)) return;
    if (isHunt(roomId)) { await $global.clearGlobalState([hlKey(roomId), hrKey(roomId)]); return; }
    await $global.clearGlobalState([lobbyKey(roomId)]);
  }

  // ---------------- the hunt ----------------
  /** a hunt room still gathering people with a free place, or a new one */
  async huntRoom(): Promise<string> {
    const ids = (await $global.getAllRoomIds()).filter((id) => isHunt(id) && !isFriendRoom(id));
    if (ids.length) {
      const g: any = await $global.getGlobalState(ids.map(hlKey));
      for (const id of ids) {
        const l = g[hlKey(id)];
        if (!l?.open || (typeof l.startAt === 'number' && Date.now() > l.startAt + HUNT_DEAD_MS)) continue; // over, or dead
        if ((await $global.countRoomUsers(id)) < HUNT_MAX) return id;
      }
    }
    return 'huntq' + Math.random().toString(36).slice(2, 10);
  }
  /** a new friends' room: a code no open room uses */
  async huntFriendNew(): Promise<string> {
    const ids = new Set(await $global.getAllRoomIds());
    for (let i = 0; i < 40; i++) {
      let c = ''; for (let k = 0; k < 4; k++) c += CODE_ABC[Math.floor(Math.random() * CODE_ABC.length)];
      if (!ids.has('huntf' + c)) return 'huntf' + c;
    }
    throw new Error('No free code.');
  }
  /** a friends' room by its code, if it is there, not playing and not full */
  async huntFriendFind(code: unknown): Promise<string> {
    const c = typeof code === 'string' ? code.trim().toLowerCase() : '', id = 'huntf' + c;
    if (!isFriendRoom(id)) throw new Error('Bad code.');
    if (!(await $global.getAllRoomIds()).includes(id)) throw new Error('No such room.');
    if ((await $global.countRoomUsers(id)) >= HUNT_MAX) throw new Error('Full.');
    return id;
  }
  /** after a round in a friends' room: open it again for the next round (the same people say hello again) */
  async huntAgain(): Promise<void> {
    const roomId = inRoom(); if (!isFriendRoom(roomId)) throw new Error('Not a friends room.');
    await $lock(`room:${roomId}`, async () => {
      const s: any = await $room.getRoomState(['started', 'host']);
      if (!s.started) return;
      await $room.updateRoomState({ started: false, names: {}, seed: 0 });
      await $global.clearGlobalState([hrKey(roomId)]);
    });
  }
  /** say hello in a hunt room: my name, and who the host is; the room's start time */
  async huntHello(name: unknown): Promise<{ host: string; startAt: number; started: boolean }> {
    const roomId = inRoom(); if (!isHunt(roomId)) throw new Error('Not a hunt room.');
    const nick = typeof name === 'string' && name.trim() ? name.trim().slice(0, 12) : '산타';
    return $lock(`room:${roomId}`, async () => {
      const s: any = await $room.getRoomState(), users: string[] = s.$users ?? [];
      if (s.started) throw new Error('Already started.');
      const host = s.host && users.includes(s.host) ? s.host : $sender.account;
      let startAt = typeof s.startAt === 'number' ? s.startAt : Date.now();
      const fresh = !(s.names ?? {})[$sender.account];
      if (fresh && startAt > 0 && startAt < Date.now() + HUNT_JOIN_MS) { // quick play, late: a few seconds for everyone
        startAt = Date.now() + HUNT_JOIN_MS;
        await $global.updateGlobalState({ [hlKey(roomId)]: { open: true, at: Date.now(), startAt } });
      }
      await $room.updateRoomState({ names: { ...(s.names ?? {}), [$sender.account]: nick }, host, startAt });
      return { host, startAt, started: !!s.started };
    });
  }
  /** the host starts the round (once): the room closes and the roles are dealt. Returns every role (host only) */
  async huntStart(): Promise<Roles & { seed: number }> {
    const roomId = inRoom();
    return $lock(`room:${roomId}`, async () => {
      const s: any = await $room.getRoomState();
      if (s.host !== $sender.account) throw new Error('Only the host starts.');
      if (s.started) { const g: any = await $global.getGlobalState([hrKey(roomId)]); return { ...g[hrKey(roomId)], seed: s.seed }; }
      const users: string[] = (s.$users ?? []).filter((a: string) => s.names?.[a]);
      if (!users.includes($sender.account)) users.push($sender.account);
      const roles = dealRoles(users), seed = Math.floor(Math.random() * 1e9);
      await $global.updateGlobalState({ [hrKey(roomId)]: roles, [hlKey(roomId)]: { open: false, at: Date.now() } });
      await $room.updateRoomState({ started: true, open: false, seed });
      await $room.broadcastToRoom('go', { seed, bodies: roles.bodies, kids: roles.kids, n: users.length });
      return { ...roles, seed };
    });
  }
  /** my role, and nothing about anyone else's (but a santa knows its fellow santas' bodies); the host gets all */
  async huntRole(): Promise<{ role: 'santa' | 'kid' | 'none'; slot: number; mates: number[]; bodies: number; kids: number; all?: Roles }> {
    const roomId = inRoom();
    const g: any = await $global.getGlobalState([hrKey(roomId)]), r: Roles | undefined = g[hrKey(roomId)];
    if (!r) throw new Error('Not started.');
    const me = $sender.account, s: any = await $room.getRoomState(['host']);
    const all = s.host === me ? r : undefined;
    if (me in r.santa) return { role: 'santa', slot: r.santa[me], mates: Object.values(r.santa).filter((v) => v !== r.santa[me]), bodies: r.bodies, kids: r.kids, all };
    if (me in r.kid) return { role: 'kid', slot: r.kid[me], mates: [], bodies: r.bodies, kids: r.kids, all };
    return { role: 'none', slot: -1, mates: [], bodies: r.bodies, kids: r.kids, all };
  }
  /** a guest stopped hearing the host: it takes over */
  async huntClaim(): Promise<string> {
    const roomId = inRoom();
    return $lock(`room:${roomId}`, async () => {
      const s: any = await $room.getRoomState(['host', 'names']);
      if (!s.names?.[$sender.account]) throw new Error('Not in this hunt.');
      await $room.updateRoomState({ host: $sender.account });
      await $room.broadcastToRoom('host', { host: $sender.account });
      return $sender.account;
    });
  }
  async huntGone(roomId: string, account: string) {
    await $lock(`room:${roomId}`, async () => {
      const s: any = await $room.getRoomState(), users: string[] = (s.$users ?? []).filter((a: string) => a !== account);
      const names = { ...(s.names ?? {}) }; delete names[account];
      const host = s.host === account || !s.host ? (users.find((a) => names[a]) ?? null) : s.host;
      await $room.updateRoomState({ names, host });
      if (host !== s.host) await $room.broadcastToRoom('host', { host });
      if (s.started) await $room.broadcastToRoom('left', { a: account });
    });
  }

  /** take a seat: the team with fewer people (the host's bots fill the rest) */
  async hello(name: string, ball: string, looks: number[]): Promise<{ team: 0 | 1; host: string | null }> {
    const roomId = inRoom(), nick = checkName(name);
    const b = BALL_TYPES.includes(ball) ? ball : 'normal';
    const lk = Array.isArray(looks) ? looks.slice(0, 3).map((v) => Math.max(0, Math.min(15, Math.floor(Number(v) || 0)))) : [0, 0, 0];
    return $lock(`room:${roomId}`, async () => {
      const r = await roomInfo();
      const me = $sender.account;
      let team: 0 | 1;
      if (r.seats[me]) team = r.seats[me].team;
      else {
        const n = [0, 0];
        for (const [acc, seat] of Object.entries(r.seats)) if (r.users.includes(acc)) n[seat.team]++;
        if (n[0] + n[1] >= ROOM_MAX) throw new Error('Room is full.');
        team = n[0] <= n[1] ? 0 : 1;
      }
      const seats = { ...r.seats, [me]: { team, name: nick, ball: b, looks: lk, at: Date.now() } };
      // seats of people who are gone are dropped
      for (const acc of Object.keys(seats)) if (!r.users.includes(acc) && acc !== me) delete seats[acc];
      const host = r.host && r.users.includes(r.host) ? r.host : me;
      await $room.updateRoomState({ seats, host });
      return { team, host };
    });
  }

  /** a deliberate leave (before leaveRoom), so the seat and the host move at once */
  async bye(): Promise<void> { await this.unseat(inRoom(), $sender.account); }

  async unseat(roomId: string, account: string) {
    await $lock(`room:${roomId}`, async () => {
      const r = await roomInfo();
      const seats = { ...r.seats }; delete seats[account];
      const left = r.users.filter((a) => a !== account && seats[a]);
      const host = r.host === account || !r.host ? (left[0] ?? null) : r.host;
      await $room.updateRoomState({ seats, host });
      if (host !== r.host) await $room.broadcastToRoom('host', { host });
    });
  }

  /** a guest stopped getting snapshots: it takes over as host */
  async claimHost(): Promise<string> {
    const roomId = inRoom();
    return $lock(`room:${roomId}`, async () => {
      const r = await roomInfo();
      if (!r.seats[$sender.account]) throw new Error('No seat.');
      await $room.updateRoomState({ host: $sender.account });
      await $room.broadcastToRoom('host', { host: $sender.account });
      return $sender.account;
    });
  }

  // ---------------- relays ----------------
  /** own movement, throttled on the client */
  async st(s: number[]): Promise<void> {
    inRoom();
    if (!Array.isArray(s) || s.length > 16) return;
    await $room.broadcastToRoom('st', { a: $sender.account, s });
  }
  /** an action the host has to know about, and others have to see (a throw) */
  async act(a: { k: string }): Promise<void> {
    inRoom();
    if (!a || typeof a.k !== 'string' || JSON.stringify(a).length > 2000) return;
    await $room.broadcastToRoom('act', { ...a, a: $sender.account });
  }
  /** the host's snapshot */
  async snap(s: any): Promise<void> {
    inRoom();
    const r: any = await $room.getRoomState(['host']);
    if (r.host !== $sender.account) return;
    await $room.broadcastToRoom('snap', s);
  }
  /** the host says whether the room still takes people (not after the first minute and a half or once over) */
  async setOpen(open: boolean): Promise<void> {
    const roomId = inRoom();
    const r: any = await $room.getRoomState(['host', 'open']);
    if (r.host !== $sender.account || r.open === !!open) return;
    await $room.updateRoomState({ open: !!open });
    await $global.updateGlobalState({ [lobbyKey(roomId)]: { open: !!open, at: Date.now() } });
  }

  /** the caller's saved profile (nickname and settings), or null before the first save. Kept in the account's own
   *  state, so it follows the person to another device */
  async huntProfile(): Promise<Profile | null> {
    const me: any = await $global.getMyState(['profile']);
    return me.profile && typeof me.profile === 'object' ? me.profile as Profile : null;
  }

  /** save some of the profile: only the fields given change; each is checked (a bad nickname is refused, a number is
   *  held to its range, anything else is dropped) */
  async huntSaveProfile(p: unknown): Promise<Profile> {
    if (!p || typeof p !== 'object') throw new Error('Invalid profile.');
    const q = p as Record<string, unknown>, next: Profile = {};
    if ('name' in q) next.name = checkName(q.name);
    const num = (k: 'music' | 'sfx' | 'sens', lo: number, hi: number) => {
      const v = q[k]; if (typeof v === 'number' && Number.isFinite(v)) next[k] = Math.min(hi, Math.max(lo, v));
    };
    num('music', 0, 1); num('sfx', 0, 1); num('sens', 20, 250);
    if (q.lang === 'ko' || q.lang === 'en' || q.lang === 'ja') next.lang = q.lang;
    return $lock(`profile:${$sender.account}`, async () => {
      const me: any = await $global.getMyState(['profile']);
      const profile = { ...(me.profile && typeof me.profile === 'object' ? me.profile : {}), ...next } as Profile;
      await $global.updateMyState({ profile }, { returnState: false });
      return profile;
    });
  }

  /** add a game's result: wins add up, the other boards keep the best */
  async submitScore(board: BoardId, value: number, nickname: string): Promise<{ updated: boolean; entry: Entry }> {
    const b = checkBoard(board), name = checkName(nickname);
    if (b === 'town') throw new Error('The town board counts deliveries by itself.');
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > LIMITS[b]) throw new Error('Invalid value.');
    const v = Math.round(value);
    const c = coll(b);
    return $lock(`board:${c}:${$sender.account}`, async () => {
      const mine = await this.myEntry(c);
      let next: number, updated = true;
      if (b === 'wins' || b === 'hunt') next = (mine?.value ?? 0) + v; // wins add up (the hunt: a round won, as a santa or a kid)
      else if (mine && mine.value >= v) { next = mine.value; updated = false; }
      else next = v;
      const entry = await $global.addCollectionItem(c, { account: $sender.account, nickname: name, value: next, updatedAt: Date.now() }, { id: $sender.account });
      return { updated, entry: entry as unknown as Entry };
    });
  }

  /** this week's top 20 of a board */
  async getTop(board: BoardId): Promise<Entry[]> {
    const rows = await $global.getCollectionItems(coll(checkBoard(board)), { orderBy: [{ field: 'value', direction: 'desc' }], limit: 20 });
    return rows as unknown as Entry[];
  }

  /** the caller's entry and rank this week (ties share a rank) */
  async getMyRank(board: BoardId): Promise<{ entry: Entry | null; rank: number | null }> {
    const c = coll(checkBoard(board));
    const entry = await this.myEntry(c);
    if (!entry) return { entry: null, rank: null };
    const higher = await $global.countCollectionItems(c, { filters: [{ field: 'value', operator: '>', value: entry.value }] });
    return { entry, rank: higher + 1 };
  }

  async myEntry(c: string): Promise<Entry | null> {
    const [e] = await $global.getCollectionItems(c, { filters: [{ field: 'account', operator: '==', value: $sender.account }] });
    return (e as unknown as Entry) ?? null;
  }
}
