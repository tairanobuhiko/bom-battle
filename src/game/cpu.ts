import { fuseOf } from "./bombs";
import { canEnter, currentTile, DIR_DELTA, moveMsOf } from "./movement";
import { closeAtMs, ringOf, warningRing } from "./rings";
import type { Bomb, Dir, ItemKind, Player, PlayerInput, RoundState } from "./types";

/** CPU の強さ。やさしい（easy）、ふつう（normal）、つよい（hard） */
export const CPU_LEVELS = ["easy", "normal", "hard"] as const;
export type CpuLevel = (typeof CPU_LEVELS)[number];

export function isCpuLevel(v: unknown): v is CpuLevel {
  return CPU_LEVELS.includes(v as CpuLevel);
}

/** CPU ごとに、更新をまたいで覚えておくこと */
export interface CpuMemory {
  /** 次に考えるまでの更新の回数 */
  wait: number;
  /** 考えない間も押し続ける向き */
  dir: Dir | null;
}

export const newCpuMemory = (): CpuMemory => ({ wait: 0, dir: null });

interface LevelRule {
  /** 何回の更新に1回考えるか。間は前の向きのまま（考えるのが遅いほど、逃げ遅れる） */
  thinkTicks: number;
  /** ほかのキャラに爆風が届くマスを、どれだけ優先して目指すか（マスの数） */
  huntBonus: number;
  /** することがあっても、寄り道する確率 */
  wander: number;
  /** ボムを置けるときに、置かずに見送る確率 */
  skipBomb: number;
  /** 取りにいかず、上も通らないアイテム */
  avoid: ItemKind[];
}

const LEVELS: Record<CpuLevel, LevelRule> = {
  easy: { thinkTicks: 6, huntBonus: 0, wander: 0.25, skipBomb: 0.5, avoid: [] },
  normal: { thinkTicks: 3, huntBonus: 2, wander: 0.05, skipBomb: 0, avoid: ["speedDown"] },
  hard: { thinkTicks: 1, huntBonus: 6, wander: 0, skipBomb: 0, avoid: ["speedDown", "potion"] },
};

/** アイテムを、ボムを置くマスよりどれだけ優先して目指すか（マスの数） */
const ITEM_BONUS = 3;
const DIRS = Object.keys(DIR_DELTA) as Dir[];
const idle = (): PlayerInput => ({ dir: null, bomb: false, detonate: false, throwAt: null });

/**
 * CPU の入力。スマホから届く入力と同じ形なので、ゲームの決まりは人と CPU を区別しない。
 * 考えるのは強さごとに決まった回数に1回で、間は前の向きを押し続ける。
 * foes は、ねらう相手の id（ストーリーの敵は人だけをねらう）。渡さないときは、自分以外の全員をねらう
 */
export function cpuInput(s: RoundState, id: string, level: CpuLevel, rng: () => number, mem: CpuMemory, foes?: ReadonlySet<string>): PlayerInput {
  const p = s.players.find((q) => q.id === id);
  if (!p || !p.alive || s.result) {
    mem.wait = 0;
    mem.dir = null;
    return idle();
  }
  if (mem.wait > 0) {
    mem.wait -= 1;
    return { ...idle(), dir: mem.dir };
  }
  const rule = LEVELS[level];
  mem.wait = rule.thinkTicks - 1;
  const out = think(s, p, rule, rng, foes);
  mem.dir = out.dir;
  return out;
}

/** ボムが爆発したときに爆風が届くマス（ボムのマスをふくむ）。壁で止まり、ブロックはそのマスまで（貫通なら先へ） */
function blastTiles(s: RoundState, x: number, y: number, fire: number, pierce: boolean): number[] {
  const out = [y * s.width + x];
  for (const { dx, dy } of Object.values(DIR_DELTA)) {
    for (let i = 1; i <= fire; i++) {
      const nx = x + dx * i;
      const ny = y + dy * i;
      if (nx < 0 || ny < 0 || nx >= s.width || ny >= s.height) break;
      const idx = ny * s.width + nx;
      const tile = s.tiles[idx];
      if (tile === "wall") break;
      out.push(idx);
      if (tile === "block" && !pierce) break;
    }
  }
  return out;
}

/**
 * 危ないマスと、爆風が来るまでの時間（ミリ秒）。0 はもう燃えている。
 * ほかの人のリモコンボムは、いつ爆発するか分からないので 0。自分のリモコンボムは、自分で爆発させるので Infinity（立っていると危ないが、通るのはよい）。
 * 連鎖で早く爆発するボムは、早いほうの時間にする。壁が迫る周（点滅しているマス）も、閉じるまでの時間で入れる
 */
function dangerMap(s: RoundState, meId: string, extra?: Bomb): Map<number, number> {
  const bombs = extra ? [...s.bombs, extra] : s.bombs;
  const time = bombs.map((b) => (b.remote ? (b.ownerId === meId ? Infinity : 0) : Math.max(0, b.fuseMs)));
  const zones = bombs.map((b) => blastTiles(s, b.x, b.y, b.fire, !!b.pierce));
  for (let changed = true; changed; ) {
    changed = false;
    bombs.forEach((_, i) => {
      bombs.forEach((other, j) => {
        if (time[j] > time[i] && zones[i].includes(other.y * s.width + other.x)) {
          time[j] = time[i];
          changed = true;
        }
      });
    });
  }
  const danger = new Map<number, number>();
  const put = (idx: number, t: number) => danger.set(idx, Math.min(danger.get(idx) ?? Infinity, t));
  zones.forEach((zone, i) => zone.forEach((idx) => put(idx, time[i])));
  for (const b of s.blasts) put(b.y * s.width + b.x, 0);
  const ring = warningRing(s);
  if (ring !== null) {
    const t = Math.max(0, closeAtMs(ring) - s.elapsedMs);
    for (let idx = 0; idx < s.tiles.length; idx++) {
      if (ringOf(idx % s.width, Math.floor(idx / s.width), s.width, s.height) === ring) put(idx, t);
    }
  }
  return danger;
}

/**
 * from から歩いて行けるマスと、そこまでのマスの数、最初に進む向き。
 * 通る前に爆風が来るマスと、避けるアイテムのマスは通らない。startMs は from に着くまでの時間
 */
function explore(s: RoundState, p: Player, from: number, startMs: number, danger: Map<number, number>, avoid: Set<number>) {
  const ms = moveMsOf(p);
  const dist = new Map<number, number>([[from, 0]]);
  const first = new Map<number, Dir>();
  const queue = [from];
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q];
    const d = dist.get(i)!;
    const x = i % s.width;
    const y = (i - x) / s.width;
    for (const dir of DIRS) {
      const nx = x + DIR_DELTA[dir].dx;
      const ny = y + DIR_DELTA[dir].dy;
      const n = ny * s.width + nx;
      if (dist.has(n) || avoid.has(n) || !canEnter(s, nx, ny, p.wallPass)) continue;
      // 着いてから、次のマスへ抜けるまでに爆風が来るなら通らない
      if ((danger.get(n) ?? Infinity) <= startMs + (d + 2) * ms) continue;
      dist.set(n, d + 1);
      first.set(n, d === 0 ? dir : first.get(i)!);
      queue.push(n);
    }
  }
  return { order: queue, dist, first };
}

/** ボムを置いたときに、ブロックとほかのキャラに爆風が届くか */
function hits(s: RoundState, idx: number, p: Player, enemies: Set<number>): { block: boolean; enemy: boolean } {
  let block = false;
  let enemy = false;
  for (const t of blastTiles(s, idx % s.width, Math.floor(idx / s.width), p.fire, p.pierce)) {
    if (s.tiles[t] === "block") block = true;
    if (enemies.has(t)) enemy = true;
  }
  return { block, enemy };
}

/** 今いるマスに、ボムを置けるか（置く決まりは placeBombs と同じ） */
function canPlace(s: RoundState, p: Player, idx: number): boolean {
  if (p.curse?.kind === "noBomb" || s.tiles[idx] !== "floor") return false;
  if (s.bombs.filter((b) => b.ownerId === p.id).length >= p.maxBombs) return false;
  if (s.bombs.some((b) => b.y * s.width + b.x === idx)) return false;
  // パンチを持っていて、向いている方の隣にボムがあると、置かずに飛ばしてしまう
  const d = DIR_DELTA[p.facing];
  return !(p.punch && s.bombs.some((b) => b.x === p.x + d.dx && b.y === p.y + d.dy));
}

function think(s: RoundState, p: Player, rule: LevelRule, rng: () => number, foes?: ReadonlySet<string>): PlayerInput {
  const w = s.width;
  const out = idle();
  // 向きが使われるのは、マスに着いたとき。歩いている途中なら、着くマスから考える
  const ms = moveMsOf(p);
  const fx = p.move ? p.x + DIR_DELTA[p.move.dir].dx : p.x;
  const fy = p.move ? p.y + DIR_DELTA[p.move.dir].dy : p.y;
  const here = fy * w + fx;
  const startMs = p.move ? Math.max(0, ms - p.move.progressMs) : 0;
  const now = currentTile(p);
  const enemies = new Set(
    s.players.filter((q) => q.alive && q.id !== p.id && (!foes || foes.has(q.id))).map((q) => currentTile(q)).map((t) => t.y * w + t.x),
  );
  const avoid = new Set(s.items.filter((it) => rule.avoid.includes(it.kind)).map((it) => it.y * w + it.x));
  const danger = dangerMap(s, p.id);
  const isSafe = (idx: number) => !danger.has(idx) && s.tiles[idx] === "floor";

  // リモコンボム: 自分が爆風（連鎖して爆発するボムの爆風もふくむ）の外にいれば、爆発させる
  const mine = s.bombs.filter((b) => b.ownerId === p.id && b.remote);
  if (mine.length > 0) {
    const zone = new Set(mine.flatMap((b) => blastTiles(s, b.x, b.y, b.fire, !!b.pierce)));
    for (const b of s.bombs) {
      if (!mine.includes(b) && zone.has(b.y * w + b.x)) blastTiles(s, b.x, b.y, b.fire, !!b.pierce).forEach((t) => zone.add(t));
    }
    out.detonate = !zone.has(here) && !zone.has(now.y * w + now.x);
  }

  // 1. 危ないマスにいたら、いちばん近い安全なマスへ逃げる
  if (danger.has(here)) {
    const map = explore(s, p, here, startMs, danger, avoid);
    const safe = map.order.find((i) => i !== here && isSafe(i));
    out.dir = safe !== undefined ? map.first.get(safe)! : null;
    return out;
  }

  // 2. ブロックかほかのキャラに爆風が届き、置いたあとに逃げ道があれば、ボムを置いて逃げはじめる。
  //    歩いている途中なら、向きを離して、着いたマスで止まる（止まってから置く。押し続けると、着いた更新で次の1歩が始まってしまう）
  const canBomb = canPlace(s, p, here);
  if (canBomb) {
    const hit = hits(s, here, p, enemies);
    if ((hit.block || hit.enemy) && rng() >= rule.skipBomb) {
      const bomb: Bomb = { x: fx, y: fy, ownerId: p.id, fuseMs: fuseOf(p), fire: p.fire, pierce: p.pierce, remote: p.remote };
      const after = dangerMap(s, p.id, bomb);
      const map = explore(s, p, here, 0, after, avoid);
      const escape = map.order.find((i) => i !== here && !after.has(i) && s.tiles[i] === "floor");
      if (escape !== undefined) {
        if (!p.move) {
          out.bomb = true;
          out.dir = map.first.get(escape)!;
        }
        return out;
      }
    }
  }

  // 3. 目指すマスを選ぶ: ほしいアイテム、ボムを置くとほかのキャラに届くマス、ブロックに届くマス
  const map = explore(s, p, here, startMs, danger, avoid);
  let best: number | null = null;
  let bestScore = Infinity;
  for (const i of map.order) {
    const d = map.dist.get(i)!;
    if (d === 0 || !isSafe(i)) continue;
    const item = s.items.find((it) => it.y * w + it.x === i);
    let score = Infinity;
    if (item) score = d - ITEM_BONUS;
    else if (canBomb || s.bombs.filter((b) => b.ownerId === p.id).length < p.maxBombs) {
      const hit = hits(s, i, p, enemies);
      if (hit.enemy) score = d - rule.huntBonus;
      else if (hit.block) score = d;
    }
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  }
  if (best !== null && rng() >= rule.wander) {
    out.dir = map.first.get(best)!;
    return out;
  }

  // 4. することがなければ、いちばん近いキャラに近づく。それもなければ、安全な隣のマスへ寄り道する
  const gap = (i: number) => Math.min(...[...enemies].map((e) => Math.abs((e % w) - (i % w)) + Math.abs(Math.floor(e / w) - Math.floor(i / w))));
  const near = map.order.filter((i) => i !== here && isSafe(i));
  if (best === null && enemies.size > 0 && near.length > 0) {
    const target = near.reduce((a, b) => (gap(b) < gap(a) ? b : a));
    if (gap(target) < gap(here)) {
      out.dir = map.first.get(target)!;
      return out;
    }
  }
  const steps = near.filter((i) => map.dist.get(i) === 1);
  out.dir = steps.length > 0 ? map.first.get(steps[Math.floor(rng() * steps.length)])! : null;
  return out;
}
