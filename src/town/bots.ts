// Bot Santas, so the town is never empty: with fewer than eight people in it, the room's host (the person with the
// smallest id; whoever is alone is his own host) flies bots to make up eight. They go for the same shared stars as
// everyone else, on sleighs, a bit slower than a person and now and then missing. Everyone else sees them like any
// other Santa: the host passes their state on in one message a few times a second (net.sendBots), and plays them
// here straight away (net.inject).
import type { Net, Pres } from './net.ts';
import type { Board } from './board.ts';
import type { Town } from './world.ts';

const TOTAL = 8;
const NAMES = ['루디', '눈꽃', '진저', '방울', '솜솜', '별똥', '호빵', '코코', '모카', '펭펭', '쿠키', '토리', '몽실', '두부'];
const SPEED = 9, NEAR_SPEED = 5.5, TURN = 1.4, G = 18;

interface Bot {
  id: string; name: string; suit: number;
  x: number; y: number; z: number; yaw: number; pitch: number; roll: number; speed: number; vy: number;
  target: number | null; wait: number; dropped: number; looks: [number, number];
  g: number[]; gs: number; ds: number; di: number; es: number; ek: number; score: number; n: number; cruise: number;
}

export class Bots {
  list: Bot[] = [];
  private net: Net; private board: Board; private town: Town;
  private sendT = 0; private injT = 0; private k = 0;

  constructor(net: Net, board: Board, town: Town) { this.net = net; this.board = board; this.town = town; }

  /** how many bots this client should fly now */
  private wanted(): number {
    if (!this.board.ready) return 0;
    const humans = [...this.net.others.keys()].filter((p) => !p.includes('~'));
    const me = this.net.selfId;
    if (me === null ? humans.length > 0 : humans.some((p) => p < me)) return 0; // someone else is the host
    return Math.max(0, TOTAL - 1 - humans.length);
  }

  private spawn(): Bot {
    const a = Math.random() * Math.PI * 2, r = 20 + Math.random() * 40, k = this.k++;
    const used = new Set(this.list.map((b) => b.name));
    const name = NAMES.find((n, i) => !used.has(n) && i >= (k * 5) % NAMES.length) ?? NAMES.find((n) => !used.has(n)) ?? '산타';
    let id = 0; while (this.list.some((b) => b.id === 'b' + id)) id++;
    return {
      id: 'b' + id, name, suit: Math.floor(Math.random() * 8),
      x: Math.cos(a) * r, y: 20 + Math.random() * 6, z: Math.sin(a) * r, yaw: Math.random() * 6.28, pitch: 0, roll: 0, speed: SPEED, vy: 0,
      target: null, wait: Math.random() * 3, dropped: 0, looks: [Math.random() < 0.6 ? 0 : 1 + Math.floor(Math.random() * 5), Math.random() < 0.4 ? 0 : 1 + Math.floor(Math.random() * 4)],
      g: [], gs: 0, ds: 0, di: 0, es: 0, ek: 0, score: 0, n: 0, cruise: 17 + Math.random() * 8,
    };
  }

  private peer(b: Bot) { return `${this.net.selfId ?? 'me'}~${b.id}`; }

  private retarget(b: Bot) {
    const taken = new Set(this.list.filter((o) => o !== b).map((o) => o.target));
    const opts = this.board.list.filter((i) => !taken.has(i) && this.town.houses[i])
      .map((i) => ({ i, d: Math.hypot(this.town.houses[i].chimney.x - b.x, this.town.houses[i].chimney.z - b.z) }))
      .sort((p, q) => p.d - q.d).slice(0, 2);
    b.target = opts.length ? opts[Math.floor(Math.random() * opts.length)].i : null;
  }

  update(dt: number) {
    const want = this.wanted();
    while (this.list.length < want) this.list.push(this.spawn());
    while (this.list.length > want) { const b = this.list.pop()!; this.net.drop(this.peer(b)); }
    for (const b of this.list) this.fly(b, dt);
    if (!this.list.length) return;
    this.injT -= dt; this.sendT -= dt;
    const now = Math.round(performance.now());
    if (this.injT <= 0) { this.injT = 0.1; for (const b of this.list) this.net.inject(this.peer(b), this.pres(b, now)); }
    if (this.sendT <= 0) { this.sendT = this.net.kind === 'verse' ? 0.2 : 0.1; this.net.sendBots(this.list.map((b) => ({ b: b.id, p: this.pres(b, now) }))); }
  }

  private fly(b: Bot, dt: number) {
    b.dropped = Math.max(0, b.dropped - dt);
    if (b.target !== null && !this.board.list.includes(b.target) && b.dropped <= 0) b.target = null; // someone beat us to it
    if (b.wait > 0) b.wait -= dt;
    else if (b.target === null) this.retarget(b);
    const h = b.target !== null && b.wait <= 0 ? this.town.houses[b.target] : null;
    let turn = 0.35, ty = b.cruise, sp = SPEED;
    if (h) {
      const c = h.chimney, dx = c.x - b.x, dz = c.z - b.z, d = Math.hypot(dx, dz);
      let a = Math.atan2(dx, dz) - b.yaw; a = Math.atan2(Math.sin(a), Math.cos(a));
      turn = Math.max(-TURN, Math.min(TURN, a * 2.5));
      if (d < 26) { ty = c.top + 4; sp = NEAR_SPEED; }
      if (d < 3.5 && b.y - c.top < 7 && b.dropped <= 0) this.drop(b, c.x, c.z, c.top, b.target!);
    }
    b.yaw += turn * dt;
    b.speed += (sp - b.speed) * Math.min(1, dt * 1.5);
    b.vy += (Math.max(-4, Math.min(4, (ty - b.y) * 0.8)) - b.vy) * Math.min(1, dt * 2);
    b.x += Math.sin(b.yaw) * b.speed * dt; b.z += Math.cos(b.yaw) * b.speed * dt; b.y += b.vy * dt;
    // keep inside the town
    const lim = this.town.half - 6;
    if (Math.abs(b.x) > lim || Math.abs(b.z) > lim) { let a = Math.atan2(-b.x, -b.z) - b.yaw; a = Math.atan2(Math.sin(a), Math.cos(a)); b.yaw += Math.sign(a) * TURN * dt; }
    b.pitch += (Math.atan2(b.vy, b.speed) - b.pitch) * Math.min(1, dt * 3);
    b.roll += (-turn * 0.35 - b.roll) * Math.min(1, dt * 3);
  }

  /** a present over the side: most go in, some miss by a couple of metres */
  private drop(b: Bot, cx: number, cz: number, top: number, i: number) {
    const hit = Math.random() < 0.65, off = hit ? 0 : 1.8 + Math.random() * 1.5, oa = Math.random() * 6.28;
    const ax = cx + Math.cos(oa) * off, az = cz + Math.sin(oa) * off;
    const gx = b.x, gy = b.y - 0.2, gz = b.z, vy = -1, dy = top + 0.05 - gy;
    const t = (vy + Math.sqrt(vy * vy - 2 * G * dy)) / G;
    b.gs++; b.g = [gx, gy, gz, (ax - gx) / t, vy, (az - gz) / t].map((v) => Math.round(v * 100) / 100);
    b.dropped = 1.2;
    if (!hit) { b.wait = 0.6; return; }
    setTimeout(() => {
      void this.board.claim(i, b.id, b.name).then((ok) => {
        if (!this.list.includes(b)) return;
        if (ok) {
          b.score += 200; b.n++; b.ds++; b.di = i;
          if (Math.random() < 0.2) { b.es++; b.ek = 1; }
        }
        b.target = null; b.wait = 3 + Math.random() * 4;
      });
    }, t * 1000);
  }

  private pres(b: Bot, ts: number): Pres {
    const R = (v: number) => Math.round(v * 100) / 100;
    return {
      ts, m: 1, x: R(b.x), y: R(b.y), z: R(b.z), r: R(b.yaw),
      vx: R(Math.sin(b.yaw) * b.speed), vy: R(b.vy), vz: R(Math.cos(b.yaw) * b.speed), f: 0,
      k: [b.x, b.y, b.z, b.yaw, b.pitch, b.roll, b.speed].map(R),
      e: [b.ek, b.es], g: [b.gs, ...b.g], d: [b.ds, b.di], c: b.suit, w: b.looks, s: b.score, n: b.n, nm: b.name,
    };
  }
}
