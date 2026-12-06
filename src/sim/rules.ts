// Every number that shapes a match, in one place (metres, seconds).

export type BallType = 'normal' | 'ice' | 'big' | 'glitter';
export interface BallDef {
  name: string; desc: string;
  speed: [number, number];   // quick throw, full charge
  g: number;                 // gravity on the ball
  r: number;                 // radius
  dmg: [number, number];     // quick, full charge
  cost: number;              // snow used
  life: number;              // seconds before it melts in the air
  splash?: number;           // area radius on impact
  breaksWall?: boolean;
  level: number;             // player level that unlocks it
}
export const BALLS: Record<BallType, BallDef> = {
  normal: { name: '보통 눈덩이', desc: '기준이 되는 눈덩이. 꽉 뭉치면 2칸', speed: [21, 28], g: 25, r: 0.13, dmg: [1, 2], cost: 1, life: 2.5, level: 1 },
  ice: { name: '얼음 덩이', desc: '빠르고 곧게 날아가지만 늘 1칸', speed: [32, 36], g: 12, r: 0.1, dmg: [1, 1], cost: 1, life: 1.2, level: 3 },
  big: { name: '왕눈덩이', desc: '느리고 무겁다. 늘 2칸, 눈벽을 한 방에 부순다. 눈 2 소모', speed: [15, 17.5], g: 25, r: 0.26, dmg: [2, 2], cost: 2, life: 2.5, breaksWall: true, level: 5 },
  glitter: { name: '반짝이 폭탄', desc: '떨어진 곳 둘레 2.5m에 1칸', speed: [19, 25], g: 25, r: 0.15, dmg: [1, 1], cost: 1, life: 2.5, splash: 2.5, level: 8 },
};

export const R = {
  // body
  radius: 0.36, height: 1.35, hand: 1.05, eye: 1.15,
  // movement
  run: 5.8, carryMul: 0.85, chargeMul: 0.8, scoopSpeed: 2.2, accel: 42, airAccel: 12, iceAccel: 6, iceFric: 0.6,
  jumpV: 6.6, g: 21,
  dashSpeed: 13, dashTime: 0.55, dashCool: 6, dashIceMul: 2, stunTime: 1.0, dashHitR: 0.95,
  // health
  hp: 3, regenDelay: 3, regenEvery: 1, respawn: 4, spawnShield: 1.5,
  knock: 5.5,
  // snow
  snowMax: 10, snowStart: 6, scoopEvery: 0.3, scoopPile: 0.15, scoopWall: 0.2,
  chargeTime: 0.8, throwCool: 0.32,
  // snow walls (wallH: above the ground beside it. A standing jump lands on tops up to about 1.28 m above the feet,
  // the apex of 0.98 m plus the 0.3 m a falling body still lands on: a wall is not climbed)
  wallCost: 4, wallHp: 4, wallLife: 25, wallW: 3, wallD: 0.6, wallH: 1.35, wallDist: 1.8, wallMax: 2, wallCool: 0.8,
  // sacks
  pickR: 1.25, captureR: 2.6, sackReturn: 15, dropLock: 1.0,
  // match
  overtime: 60, countdown: 3,
};

/** the two ways to win a match: carry the enemy's gift sack home, or knock the other team out more often */
export type Rule = 'sack' | 'tdm';
/**
 * time: length of the match; toWin: the score that ends it early; respawn: seconds out after a knock-out (longer
 * with sacks: everyone comes back next to their own sack, so an attack needs time to get away with it)
 */
export interface RuleDef { name: string; time: number; toWin: number; respawn: number }
/** players on a team (every arena has six spawn points a side) */
export const TEAM = 3;
export const RULES: Record<Rule, RuleDef> = {
  // (10 s: a knocked-out defence stays out long enough for an attack to get the sack away. At 7 s, hard bots on
  // the lake still ended about half their sack matches 0:0, against one in seven at 10 s)
  sack: { name: '선물 쟁탈', time: 300, toWin: 3, respawn: 10 },
  // 50 knock-outs at three a side: bot matches end at the target after about five minutes. More players knock each
  // other out faster, so the target grows with the team
  tdm: { name: '팀 데스매치', time: 360, toWin: Math.round(TEAM * 50 / 3), respawn: 4 },
};

/** points for the personal score that picks the MVP and feeds experience */
export const PTS = { hit: 10, ko: 25, pickup: 10, ret: 20, capture: 100, wallBlock: 5, tackle: 15 };

/**
 * launch velocity that carries a ball from o to p at speed v under gravity g (the flatter of the two arcs);
 * when p is out of reach the ball flies at 40 degrees, the longest throw.
 */
export function launch(o: number[], p: number[], v: number, g: number): [number, number, number] {
  const dx = p[0] - o[0], dz = p[2] - o[2], dy = p[1] - o[1], d = Math.hypot(dx, dz);
  let th: number;
  if (d < 0.05) th = dy >= 0 ? Math.PI / 2 : -Math.PI / 2;
  else {
    const disc = v ** 4 - g * (g * d * d + 2 * dy * v * v);
    th = disc >= 0 ? Math.atan((v * v - Math.sqrt(disc)) / (g * d)) : 0.7;
  }
  const hx = d > 0.05 ? dx / d : 0, hz = d > 0.05 ? dz / d : 0;
  return [hx * v * Math.cos(th), v * Math.sin(th), hz * v * Math.cos(th)];
}

/** time a launched ball takes to cover the horizontal distance d */
export function flightTime(d: number, v: number, g: number, dy = 0): number {
  const disc = v ** 4 - g * (g * d * d + 2 * dy * v * v);
  const th = disc >= 0 && d > 0.05 ? Math.atan((v * v - Math.sqrt(disc)) / (g * d)) : 0.7;
  return d / Math.max(1, v * Math.cos(th));
}
