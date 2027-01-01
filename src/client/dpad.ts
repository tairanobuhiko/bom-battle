// 指を動かした向きと、キャラとボムを描く位置の計算。DOM は使わない（テストから読み込むため）
import { DIR_DELTA, moveMs } from "../game/movement";
import type { Bomb, Dir, Player } from "../game/types";
import { CONFIG } from "../shared/config";

/** パンチで飛んだボムが、いちばん高く上がる高さ（マス単位） */
const FLY_LIFT = 0.6;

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

/** ボムを描く位置（マス単位）。lift は、パンチで飛んでいるときの高さ。sinceMs は最後の盤面からの経過 */
export function bombDrawPos(b: Pick<Bomb, "x" | "y" | "slide" | "flight">, sinceMs = 0): { x: number; y: number; lift: number } {
  if (b.flight) {
    const f = Math.min(1, (b.flight.progressMs + sinceMs) / CONFIG.FLY_MS);
    return {
      x: b.flight.fromX + (b.x - b.flight.fromX) * f,
      y: b.flight.fromY + (b.y - b.flight.fromY) * f,
      lift: Math.sin(Math.PI * f) * FLY_LIFT,
    };
  }
  if (b.slide) {
    const d = DIR_DELTA[b.slide.dir];
    const f = Math.min(1, (b.slide.progressMs + sinceMs) / CONFIG.SLIDE_MS);
    return { x: b.x + d.dx * f, y: b.y + d.dy * f, lift: 0 };
  }
  return { x: b.x, y: b.y, lift: 0 };
}
