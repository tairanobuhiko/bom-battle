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

/** 当たり判定で使うマス。半分を過ぎたら次のマスにいるとみなす */
export function currentTile(p: Player): { x: number; y: number } {
  if (p.move && p.move.progressMs * 2 >= moveMs(p.speedLevel)) {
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

export function stepMovement(s: RoundState, inputs: Record<string, PlayerInput>): void {
  for (const p of s.players) {
    if (!p.alive) continue;
    let carry = 0;
    if (p.move) {
      // 一度進み始めたら、離しても向きを変えても、そのマスに着くまで進む
      p.move.progressMs += CONFIG.TICK_MS;
      const ms = moveMs(p.speedLevel);
      if (p.move.progressMs < ms) continue;
      carry = p.move.progressMs - ms;
      const d = DIR_DELTA[p.move.dir];
      p.x += d.dx;
      p.y += d.dy;
      p.move = null;
    }
    const dir = inputs[p.id]?.dir ?? null;
    if (!dir) continue;
    const d = DIR_DELTA[dir];
    if (canEnter(s, p.x + d.dx, p.y + d.dy, p.wallPass)) p.move = { dir, progressMs: carry };
  }
}
