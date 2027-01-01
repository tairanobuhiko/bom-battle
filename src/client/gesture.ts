// なぞって歩き、タップでボムを置く操作の判定（DOM は使わない）
import type { Dir } from "../game/types";
import { dirFromVector } from "./dpad";

/** dir は向きが変わったときだけ入る */
export type GestureOut = { dir?: Dir | null; bomb?: true };

/**
 * はじいたと見なす距離 = max(MIN_DEAD_ZONE_PX, なぞる場所の幅 × DEAD_ZONE_RATE)。
 * 起点を引き寄せる距離 = その FOLLOW_RATE 倍。スマホで試して変えるのはここだけ
 */
export const GESTURE = { DEAD_ZONE_RATE: 0.04, MIN_DEAD_ZONE_PX: 12, FOLLOW_RATE: 3 };

export interface Gesture {
  down(id: number, x: number, y: number): GestureOut;
  move(id: number, x: number, y: number): GestureOut;
  up(id: number): GestureOut;
  cancel(id: number): GestureOut;
  /** 画面が切り替わったときに呼ぶ。止まって、触っている指を忘れる */
  reset(): GestureOut;
  origin(): { x: number; y: number } | null;
}

export function createGesture(opts: { deadZonePx: number; followPx: number }): Gesture {
  /** 最初に触れた指。この指の動きで歩く */
  let primary: { id: number; ox: number; oy: number; moved: boolean } | null = null;
  let dir: Dir | null = null;
  const setDir = (d: Dir | null): GestureOut => {
    if (d === dir) return {};
    dir = d;
    return { dir: d };
  };

  return {
    down(id, x, y) {
      // 歩いている間に別の指が触れたら、その瞬間にボム
      if (primary) return id === primary.id ? {} : { bomb: true };
      primary = { id, ox: x, oy: y, moved: false };
      return {};
    },
    move(id, x, y) {
      if (!primary || id !== primary.id) return {};
      let dx = x - primary.ox;
      let dy = y - primary.oy;
      const dist = Math.hypot(dx, dy);
      if (dist >= opts.deadZonePx) primary.moved = true;
      // 指が遠く離れたら、起点を指の方へ引き寄せる（逆向きに変えるとき、指を大きく戻さなくてよいように）
      if (dist > opts.followPx) {
        const k = (dist - opts.followPx) / dist;
        primary.ox += dx * k;
        primary.oy += dy * k;
        dx = x - primary.ox;
        dy = y - primary.oy;
      }
      if (!primary.moved) return {};
      return setDir(dirFromVector(dx, dy, opts.deadZonePx));
    },
    up(id) {
      if (!primary || id !== primary.id) return {};
      const moved = primary.moved;
      primary = null;
      // 一度も距離を超えずに離したらボム
      return moved ? setDir(null) : { bomb: true };
    },
    cancel(id) {
      if (!primary || id !== primary.id) return {};
      primary = null;
      return setDir(null);
    },
    reset() {
      primary = null;
      return setDir(null);
    },
    origin() {
      return primary ? { x: primary.ox, y: primary.oy } : null;
    },
  };
}
