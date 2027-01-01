import { CONFIG } from "../shared/config";
import { canBombEnter, currentTile, DIR_DELTA } from "./movement";
import type { Bomb, Dir, PlayerInput, RoundState } from "./types";

const idxOf = (s: RoundState, x: number, y: number) => y * s.width + x;

/** ボムボタンを押した人が、今いるマスにボムを置く。パンチを持っていて、向いている方の隣にボムがあれば、置かずに飛ばす */
export function placeBombs(s: RoundState, inputs: Record<string, PlayerInput>): void {
  for (const p of s.players) {
    if (!p.alive || !inputs[p.id]?.bomb) continue;
    const { x, y } = currentTile(p);
    if (p.punch) {
      const d = DIR_DELTA[p.facing];
      const target = s.bombs.find((b) => b.x === x + d.dx && b.y === y + d.dy);
      if (target) {
        punchBomb(s, target, p.facing);
        continue;
      }
    }
    // 壁抜けでブロックの中にいるときは置けない
    if (s.tiles[idxOf(s, x, y)] === "block") continue;
    const mine = s.bombs.filter((b) => b.ownerId === p.id).length;
    if (mine >= p.maxBombs) continue;
    if (s.bombs.some((b) => b.x === x && b.y === y)) continue;
    // 火力、貫通、リモコンは、置いたときの値を使う
    const bomb: Bomb = { x, y, ownerId: p.id, fuseMs: CONFIG.FUSE_MS, fire: p.fire };
    if (p.pierce) bomb.pierce = true;
    if (p.remote) bomb.remote = true;
    s.bombs.push(bomb);
  }
}

/** その人のリモコンボムが盤面にあるか（爆発のボタンを出すかどうか） */
export function hasRemoteBombs(bombs: Bomb[], playerId: string): boolean {
  return bombs.some((b) => b.ownerId === playerId && b.remote);
}

/** 爆発の操作をした人のリモコンボムを、全部いっしょに、この更新で爆発させる */
export function detonateBombs(s: RoundState, inputs: Record<string, PlayerInput>): void {
  for (const p of s.players) {
    if (!p.alive || !inputs[p.id]?.detonate) continue;
    for (const b of s.bombs) if (b.ownerId === p.id && b.remote) b.fuseMs = 0;
  }
}

/** やられた人が投げ込んだボムが、盤面にあるか（あるうちは、次を投げ込めない） */
export function hasThrownBomb(bombs: Bomb[], playerId: string): boolean {
  return bombs.some((b) => b.ownerId === playerId && b.thrown);
}

/**
 * やられた人が、選んだマスにボムを投げ込む。投げ込めるのは、床でボムのないマス（キャラのいるマスにも投げられる）。
 * それ以外のマスを選んだときは、投げたことにしない。投げ込んだボムが爆発するまでは、次を投げ込めない。
 * 火力は始めの火力。画面では、やられた場所から飛んでくる（パンチと同じ描き方）
 */
export function throwBombs(s: RoundState, inputs: Record<string, PlayerInput>): void {
  for (const p of s.players) {
    const at = inputs[p.id]?.throwAt;
    if (p.alive || !at || hasThrownBomb(s.bombs, p.id)) continue;
    const { x, y } = at;
    if (x < 0 || y < 0 || x >= s.width || y >= s.height) continue;
    if (s.tiles[idxOf(s, x, y)] !== "floor" || s.bombs.some((b) => b.x === x && b.y === y)) continue;
    s.bombs.push({
      x, y, ownerId: p.id, fuseMs: CONFIG.FUSE_MS, fire: CONFIG.START_FIRE, thrown: true,
      flight: { fromX: p.x, fromY: p.y, toX: x, toY: y, progressMs: 0 },
    });
  }
}

/** 置いた人がやられたら、残ったリモコンボムは普通のボムに戻り、その時から FUSE_MS で爆発する */
export function releaseRemoteBombs(s: RoundState, ownerId: string): void {
  for (const b of s.bombs) {
    if (b.ownerId !== ownerId || !b.remote) continue;
    b.remote = false;
    b.fuseMs = CONFIG.FUSE_MS;
  }
}

const wrap = (v: number, n: number) => ((v % n) + n) % n;

/**
 * PUNCH_TILES マス先に落とす。そこが床でなければ、床が出るまで先へ。
 * 外枠の外に出たら、反対側の端から数える。ひと回りしても床がなければ動かさない
 */
function punchBomb(s: RoundState, b: Bomb, dir: Dir): void {
  const d = DIR_DELTA[dir];
  const lap = d.dx !== 0 ? s.width : s.height;
  for (let i = CONFIG.PUNCH_TILES; i < CONFIG.PUNCH_TILES + lap; i++) {
    const toX = b.x + d.dx * i;
    const toY = b.y + d.dy * i;
    const x = wrap(toX, s.width);
    const y = wrap(toY, s.height);
    if (s.tiles[idxOf(s, x, y)] !== "floor" || s.bombs.some((o) => o.x === x && o.y === y)) continue;
    b.flight = { fromX: b.x, fromY: b.y, toX, toY, progressMs: 0 };
    b.slide = undefined;
    b.x = x;
    b.y = y;
    return;
  }
}

/** キックで滑るボムと、パンチで飛んだボムを、1回の更新ぶん動かす */
export function moveBombs(s: RoundState): void {
  for (const b of s.bombs) {
    if (b.flight) {
      b.flight.progressMs += CONFIG.TICK_MS;
      if (b.flight.progressMs >= CONFIG.FLY_MS) b.flight = undefined;
    }
    if (!b.slide) continue;
    b.slide.progressMs += CONFIG.TICK_MS;
    if (b.slide.progressMs < CONFIG.SLIDE_MS) continue;
    const d = DIR_DELTA[b.slide.dir];
    // 滑っている間にほかのものが入ってきたら、その手前で止まる
    if (!canBombEnter(s, b.x + d.dx, b.y + d.dy)) {
      b.slide = undefined;
      continue;
    }
    b.x += d.dx;
    b.y += d.dy;
    b.slide.progressMs -= CONFIG.SLIDE_MS;
    if (!canBombEnter(s, b.x + d.dx, b.y + d.dy)) b.slide = undefined;
  }
}

/** 爆風を減らし、導火線を進め、爆発（連鎖を含む）を1回の更新ぶん処理する */
export function updateBombs(s: RoundState): void {
  // 1. 残っている爆風を減らし、0以下を消す
  for (const b of s.blasts) b.remainingMs -= CONFIG.TICK_MS;
  s.blasts = s.blasts.filter((b) => b.remainingMs > 0);

  // 2. 導火線を進める（リモコンボムは時間では進まない）
  for (const b of s.bombs) if (!b.remote) b.fuseMs -= CONFIG.TICK_MS;

  // 3. 爆発させるボム: 導火線が尽きたものと、残っている爆風の上にあるもの
  const lingering = new Set(s.blasts.map((b) => idxOf(s, b.x, b.y)));
  const queue: Bomb[] = s.bombs.filter((b) => b.fuseMs <= 0 || lingering.has(idxOf(s, b.x, b.y)));
  if (queue.length === 0) return;

  const exploded = new Set<Bomb>();
  const blastTiles = new Set<number>();
  const hitBlocks = new Set<number>();
  while (queue.length > 0) {
    const bomb = queue.shift()!;
    if (exploded.has(bomb)) continue;
    exploded.add(bomb);
    blastTiles.add(idxOf(s, bomb.x, bomb.y));
    for (const { dx, dy } of Object.values(DIR_DELTA)) {
      for (let i = 1; i <= bomb.fire; i++) {
        const x = bomb.x + dx * i;
        const y = bomb.y + dy * i;
        const idx = idxOf(s, x, y);
        // 4. 止まるかどうかは、この更新を始めたときのブロックで決める
        const tile = s.tiles[idx];
        if (tile === undefined || tile === "wall") break;
        blastTiles.add(idx);
        if (tile === "block") {
          hitBlocks.add(idx);
          // 貫通ボムの爆風は、ブロックを壊しながら先へ進む
          if (!bomb.pierce) break;
          continue;
        }
        // 連鎖: 爆風の上のまだ爆発していないボムも、同じ更新で爆発させる
        for (const other of s.bombs) if (other.x === x && other.y === y && !exploded.has(other)) queue.push(other);
      }
    }
  }
  s.bombs = s.bombs.filter((b) => !exploded.has(b));

  // 5. もとから床に出ていたアイテムは消す（このあと出るアイテムは消さない）
  s.items = s.items.filter((it) => !blastTiles.has(idxOf(s, it.x, it.y)));

  // 4. 当たったブロックを床にし、隠れていたアイテムを出す
  for (const idx of hitBlocks) {
    s.tiles[idx] = "floor";
    const kind = s.hiddenItems[idx];
    if (kind) {
      s.items.push({ x: idx % s.width, y: Math.floor(idx / s.width), kind });
      delete s.hiddenItems[idx];
    }
  }

  // 6. 爆風を置く。すでにあるマスは BLAST_MS に戻す
  for (const idx of blastTiles) {
    const x = idx % s.width;
    const y = Math.floor(idx / s.width);
    const existing = s.blasts.find((b) => b.x === x && b.y === y);
    if (existing) existing.remainingMs = CONFIG.BLAST_MS;
    else s.blasts.push({ x, y, remainingMs: CONFIG.BLAST_MS });
  }
}
