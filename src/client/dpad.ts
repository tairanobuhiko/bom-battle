// 指を動かした向きと、キャラを描く位置の計算。DOM は使わない（テストから読み込むため）
import { DIR_DELTA, moveMs } from "../game/movement";
import type { Dir, Player } from "../game/types";

/** 中心からの位置で向きを決める。真ん中（deadZonePx 未満）は止まる */
export function dirFromVector(dx: number, dy: number, deadZonePx: number): Dir | null {
  if (Math.hypot(dx, dy) < deadZonePx) return null;
  if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? "right" : "left";
  return dy > 0 ? "down" : "up";
}

/** 動いている途中なら、進んだ割合の位置（マス単位） */
export function playerDrawPos(p: Pick<Player, "x" | "y" | "move" | "speedLevel">): { x: number; y: number } {
  if (!p.move) return { x: p.x, y: p.y };
  const d = DIR_DELTA[p.move.dir];
  const f = Math.min(1, p.move.progressMs / moveMs(p.speedLevel));
  return { x: p.x + d.dx * f, y: p.y + d.dy * f };
}
