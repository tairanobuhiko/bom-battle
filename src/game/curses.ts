// ふしぎな びん（作業用の呼び名はドクロ）の6つの状態。取ると、決まった時間だけ、どれか1つになる
import { CONFIG } from "../shared/config";
import type { Curse, RoundState } from "./types";

/** 6つの状態。pickCurse はこの順に同じ割合で選ぶ */
export const CURSES: readonly Curse[] = ["bombRush", "noBomb", "quickFuse", "slowFuse", "slowFeet", "fastFeet"];

/** 0以上1未満の数から、状態を1つ選ぶ */
export function pickCurse(r: number): Curse {
  return CURSES[Math.min(CURSES.length - 1, Math.floor(r * CURSES.length))];
}

/** 状態の残り時間を減らし、なくなったら元に戻す */
export function updateCurses(s: RoundState): void {
  for (const p of s.players) {
    if (!p.curse) continue;
    p.curse.remainingMs -= CONFIG.TICK_MS;
    if (p.curse.remainingMs <= 0) p.curse = null;
  }
}
