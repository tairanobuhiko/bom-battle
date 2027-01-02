import { CONFIG } from "../shared/config";
import type { RoundState } from "./types";

/** 外周の壁は 0、内側の一番外が 1、内に入るほど大きくなる */
export function ringOf(x: number, y: number, width: number, height: number): number {
  return Math.max(0, Math.min(x - 1, width - 2 - x, y - 1, height - 2 - y) + 1);
}

/** 次に閉じる周の閉じる時刻 */
export function closeAtMs(ring: number): number {
  return CONFIG.ROUND_MS + (ring - 1) * CONFIG.RING_INTERVAL_MS;
}

/** 点滅させる周。次に閉じる周を、閉じる RING_WARN_MS 前から返す */
export function warningRing(s: RoundState): number | null {
  const next = s.ringsClosed + 1;
  if (next > CONFIG.RING_COUNT) return null;
  return s.elapsedMs >= closeAtMs(next) - CONFIG.RING_WARN_MS ? next : null;
}

/** 時刻が来た周を壁にし、そこのボム、アイテム、隠れたアイテム、爆風を消す */
export function closeDueRings(s: RoundState): void {
  while (s.ringsClosed < CONFIG.RING_COUNT && s.elapsedMs >= closeAtMs(s.ringsClosed + 1)) {
    const ring = s.ringsClosed + 1;
    const inRing = (x: number, y: number) => ringOf(x, y, s.width, s.height) === ring;
    for (let y = 0; y < s.height; y++) {
      for (let x = 0; x < s.width; x++) {
        if (!inRing(x, y)) continue;
        const idx = y * s.width + x;
        s.tiles[idx] = "wall";
        delete s.hiddenItems[idx];
      }
    }
    s.bombs = s.bombs.filter((b) => !inRing(b.x, b.y));
    s.items = s.items.filter((it) => !inRing(it.x, it.y));
    s.blasts = s.blasts.filter((b) => !inRing(b.x, b.y));
    s.ringsClosed = ring;
  }
}
