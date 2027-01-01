// 指を動かした向きと、キャラとボムを描く位置の計算。DOM は使わない（テストから読み込むため）
import { DIR_DELTA, moveMsOf } from "../game/movement";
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
export function playerDrawPos(p: Pick<Player, "x" | "y" | "move" | "speedLevel" | "curse">): { x: number; y: number } {
  if (!p.move) return { x: p.x, y: p.y };
  const d = DIR_DELTA[p.move.dir];
  const f = Math.min(1, p.move.progressMs / moveMsOf(p));
  return { x: p.x + d.dx * f, y: p.y + d.dy * f };
}

/**
 * 盤の外の座標を、反対側の端からの位置に直す。マスの半分を越えたら反対側に描くので、
 * 端から半分出たところで、反対側の端から半分入ってくるように見える。n がなければそのまま
 */
function wrapEdge(v: number, n?: number): number {
  if (n === undefined) return v;
  const w = ((v % n) + n) % n;
  return w > n - 0.5 ? w - n : w;
}

/**
 * ボムを描く位置（マス単位）。lift は、パンチで飛んでいるときの高さ。sinceMs は最後の盤面からの経過。
 * width、height は盤の大きさで、外枠を越えて飛ぶボムを反対側から入るように描くのに使う
 */
export function bombDrawPos(
  b: Pick<Bomb, "x" | "y" | "slide" | "flight">,
  sinceMs = 0,
  width?: number,
  height?: number,
): { x: number; y: number; lift: number } {
  if (b.flight) {
    const f = Math.min(1, (b.flight.progressMs + sinceMs) / CONFIG.FLY_MS);
    return {
      x: wrapEdge(b.flight.fromX + (b.flight.toX - b.flight.fromX) * f, width),
      y: wrapEdge(b.flight.fromY + (b.flight.toY - b.flight.fromY) * f, height),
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
