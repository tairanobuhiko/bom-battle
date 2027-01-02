import { CONFIG } from "../shared/config";
import { canBombEnter, currentTile, DIR_DELTA } from "./movement";
import type { Bomb, Dir, Player, PlayerInput, RoundState } from "./types";

const idxOf = (s: RoundState, x: number, y: number) => y * s.width + x;

/** ふしぎな びんの状態で変わる、置いたボムが爆発するまでの時間 */
export function fuseOf(p: Pick<Player, "curse">): number {
  if (p.curse?.kind === "quickFuse") return CONFIG.QUICK_FUSE_MS;
  if (p.curse?.kind === "slowFuse") return CONFIG.SLOW_FUSE_MS;
  return CONFIG.FUSE_MS;
}

/**
 * ボムボタンを押した人が、今いるマスにボムを置く。パンチを持っていて、向いている方の隣にボムがあれば、置かずに飛ばす。
 * 「ボムが とまらない」の人は、押さなくても置けるときに置く（パンチはしない）。「ボムが おけない」の人は置けない（パンチはできる）
 */
export function placeBombs(s: RoundState, inputs: Record<string, PlayerInput>): void {
  for (const p of s.players) {
    const pressed = !!inputs[p.id]?.bomb;
    if (!p.alive || (!pressed && p.curse?.kind !== "bombRush")) continue;
    const { x, y } = currentTile(p);
    if (pressed && p.punch) {
      const d = DIR_DELTA[p.facing];
      const target = s.bombs.find((b) => b.x === x + d.dx && b.y === y + d.dy);
      if (target) {
        punchBomb(s, target, p.facing);
        continue;
      }
    }
    if (p.curse?.kind === "noBomb") continue;
    // 壁抜けでブロックの中にいるときは置けない
    if (s.tiles[idxOf(s, x, y)] === "block") continue;
    const mine = s.bombs.filter((b) => b.ownerId === p.id).length;
    if (mine >= p.maxBombs) continue;
    if (s.bombs.some((b) => b.x === x && b.y === y)) continue;
    // 火力、貫通、リモコン、爆発までの時間は、置いたときの値を使う
    const bomb: Bomb = { x, y, ownerId: p.id, fuseMs: fuseOf(p), fire: p.fire };
    if (p.pierce) bomb.pierce = true;
    if (p.remote) bomb.remote = true;
    if (p.enemy?.kind === "poison") bomb.poison = true;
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

/** 投げ込めるマスか: 盤の中の、床でボムのないマス（キャラのいるマスにも投げられる） */
function canThrowTo(s: RoundState, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= s.width || y >= s.height) return false;
  return s.tiles[idxOf(s, x, y)] === "floor" && !s.bombs.some((b) => b.x === x && b.y === y);
}

/**
 * やられた人のボムの投げ込み。1回目のタップで、そのマスが投げる予定のマスになり、同じマスをもう一度タップすると投げる。
 * 別のマスをタップすると、投げる予定のマスが移る。投げ込めないマスのタップは使わない。
 * 投げ込んだボムが爆発するまでは次を投げられず、1ラウンドに THROW_BOMBS 個まで。
 * 火力は始めの火力。画面では、やられた場所から飛んでくる（パンチと同じ描き方）
 */
export function throwBombs(s: RoundState, inputs: Record<string, PlayerInput>): void {
  for (const p of s.players) {
    // 投げる予定のマスに、ボムが来たり壁になったりしたら、投げる予定を消す
    if (p.aim && !canThrowTo(s, p.aim.x, p.aim.y)) p.aim = null;
    const at = inputs[p.id]?.throwAt;
    if (p.alive || !at || p.throwsLeft <= 0 || hasThrownBomb(s.bombs, p.id) || !canThrowTo(s, at.x, at.y)) continue;
    if (p.aim?.x !== at.x || p.aim?.y !== at.y) {
      p.aim = { x: at.x, y: at.y };
      continue;
    }
    p.aim = null;
    p.throwsLeft -= 1;
    s.bombs.push({
      x: at.x, y: at.y, ownerId: p.id, fuseMs: CONFIG.FUSE_MS, fire: CONFIG.START_FIRE, thrown: true,
      flight: { fromX: p.x, fromY: p.y, toX: at.x, toY: at.y, progressMs: 0 },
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
  // ポイズンのボムの爆風のマス（消えたあとに毒の床を残す）
  const poisonTiles = new Set<number>();
  const hitBlocks = new Set<number>();
  while (queue.length > 0) {
    const bomb = queue.shift()!;
    if (exploded.has(bomb)) continue;
    exploded.add(bomb);
    const add = (idx: number) => {
      blastTiles.add(idx);
      if (bomb.poison) poisonTiles.add(idx);
    };
    add(idxOf(s, bomb.x, bomb.y));
    for (const { dx, dy } of Object.values(DIR_DELTA)) {
      for (let i = 1; i <= bomb.fire; i++) {
        const x = bomb.x + dx * i;
        const y = bomb.y + dy * i;
        const idx = idxOf(s, x, y);
        // 4. 止まるかどうかは、この更新を始めたときのブロックで決める
        const tile = s.tiles[idx];
        if (tile === undefined || tile === "wall") break;
        add(idx);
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
    const blast = existing ?? { x, y, remainingMs: CONFIG.BLAST_MS };
    blast.remainingMs = CONFIG.BLAST_MS;
    if (poisonTiles.has(idx)) blast.poison = true;
    if (!existing) s.blasts.push(blast);
  }
}
