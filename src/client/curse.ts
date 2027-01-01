// 自分の状態（ふしぎな びん）の字を出すかどうか。DOM は使わない（テストから読み込むため）
import type { Curse, Player } from "../game/types";
import type { MatchState } from "../game/match";

/** 生きていて状態のときは、状態と残りの秒（切り上げ）。字を出さないときは null */
export function curseHint(
  round: { players: Pick<Player, "id" | "alive" | "curse">[] },
  selfId: string | null,
  phase: MatchState["phase"],
): { kind: Curse; seconds: number } | null {
  const me = round.players.find((p) => p.id === selfId);
  if (!me || !me.alive || !me.curse || phase !== "playing") return null;
  return { kind: me.curse.kind, seconds: Math.ceil(me.curse.remainingMs / 1000) };
}
