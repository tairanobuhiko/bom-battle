import { CONFIG } from "../shared/config";
import type { Dir, Player, PlayerInput, RoundState } from "./types";

export const DIR_DELTA: Record<Dir, { dx: number; dy: number }> = {
  up: { dx: 0, dy: -1 },
  down: { dx: 0, dy: 1 },
  left: { dx: -1, dy: 0 },
  right: { dx: 1, dy: 0 },
};

/** 1マス進むのにかかる時間。くつ1つで MOVE_MS_STEP ずつ速くなり、スピードダウン1つで遅くなる */
export function moveMs(speedLevel: number): number {
  return CONFIG.MOVE_MS - CONFIG.MOVE_MS_STEP * speedLevel;
}

/** そのキャラが1マス進むのにかかる時間。「あしが おそい」「あしが はやい」の間は、くつに関係なく決まった速さ */
export function moveMsOf(p: Pick<Player, "speedLevel" | "curse">): number {
  if (p.curse?.kind === "slowFeet") return CONFIG.SLOW_FEET_MOVE_MS;
  if (p.curse?.kind === "fastFeet") return CONFIG.FAST_FEET_MOVE_MS;
  return moveMs(p.speedLevel);
}

/** 当たり判定で使うマス。半分を過ぎたら次のマスにいるとみなす */
export function currentTile(p: Player): { x: number; y: number } {
  if (p.move && p.move.progressMs * 2 >= moveMsOf(p)) {
    const d = DIR_DELTA[p.move.dir];
    return { x: p.x + d.dx, y: p.y + d.dy };
  }
  return { x: p.x, y: p.y };
}

/** 床で、ボムがないマスにだけ進み始められる。壁抜けを持っていれば、壊せるブロックにも進める */
export function canEnter(s: RoundState, x: number, y: number, wallPass = false): boolean {
  if (x < 0 || y < 0 || x >= s.width || y >= s.height) return false;
  const tile = s.tiles[y * s.width + x];
  if (tile !== "floor" && !(wallPass && tile === "block")) return false;
  return !s.bombs.some((b) => b.x === x && b.y === y);
}

/** キャラが x, y のマスにいる、または進んでいる途中 */
export function occupies(p: Player, x: number, y: number): boolean {
  if (p.x === x && p.y === y) return true;
  if (!p.move) return false;
  const d = DIR_DELTA[p.move.dir];
  return p.x + d.dx === x && p.y + d.dy === y;
}

/** 滑るボムが入れるマス: 床で、ほかのボムがなく、キャラがいない。アイテムは通り越す */
export function canBombEnter(s: RoundState, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= s.width || y >= s.height) return false;
  if (s.tiles[y * s.width + x] !== "floor") return false;
  if (s.bombs.some((b) => b.x === x && b.y === y)) return false;
  return !s.players.some((p) => p.alive && occupies(p, x, y));
}

export function stepMovement(s: RoundState, inputs: Record<string, PlayerInput>): void {
  for (const p of s.players) {
    if (!p.alive) continue;
    let carry = 0;
    if (p.move) {
      // 一度進み始めたら、離しても向きを変えても、そのマスに着くまで進む
      p.move.progressMs += CONFIG.TICK_MS;
      const ms = moveMsOf(p);
      if (p.move.progressMs < ms) continue;
      carry = p.move.progressMs - ms;
      const d = DIR_DELTA[p.move.dir];
      p.x += d.dx;
      p.y += d.dy;
      p.move = null;
    }
    const dir = inputs[p.id]?.dir ?? null;
    if (!dir) continue;
    // 止まっているときだけ向きを変える（ふさがれて進めなくても、押した方を向く）
    p.facing = dir;
    const d = DIR_DELTA[dir];
    const nx = p.x + d.dx;
    const ny = p.y + d.dy;
    if (canEnter(s, nx, ny, p.wallPass)) {
      p.move = { dir, progressMs: carry };
    } else if (p.kick) {
      // キック: ボムに向かって歩くと、ボムを滑らせる。自分はその場に残る
      const bomb = s.bombs.find((b) => b.x === nx && b.y === ny && !b.slide);
      if (bomb && canBombEnter(s, nx + d.dx, ny + d.dy)) bomb.slide = { dir, progressMs: 0 };
    }
  }
}
