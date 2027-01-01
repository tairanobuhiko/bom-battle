// やられた人が、盤面のマスをタップして、ボムを投げ込む（DOM を使わないので、テストで確かめられる）
import { hasThrownBomb } from "../game/bombs";
import type { MatchState } from "../game/match";
import type { Bomb, Player } from "../game/types";
import { CONFIG } from "../shared/config";

/** タップした位置（画面の座標）から、盤面のマスを出す。盤面の外なら null */
export function tileAt(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
): { x: number; y: number } | null {
  const x = Math.floor(((clientX - rect.left) / rect.width) * CONFIG.BOARD_W);
  const y = Math.floor(((clientY - rect.top) / rect.height) * CONFIG.BOARD_H);
  if (x < 0 || y < 0 || x >= CONFIG.BOARD_W || y >= CONFIG.BOARD_H) return null;
  return { x, y };
}

/** やられた人の画面の案内。ready は投げ込める、wait は投げ込んだボムの爆発待ち。案内を出さないときは null */
export function throwHint(
  round: { players: Pick<Player, "id" | "alive">[]; bombs: Bomb[] },
  selfId: string | null,
  phase: MatchState["phase"],
): "ready" | "wait" | null {
  const me = round.players.find((p) => p.id === selfId);
  if (!me || me.alive || phase !== "playing") return null;
  return hasThrownBomb(round.bombs, me.id) ? "wait" : "ready";
}
