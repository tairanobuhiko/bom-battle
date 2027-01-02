// どの音を鳴らすかを、前の状態と新しい状態を比べて決める（DOM は使わない）
import type { MatchState } from "../game/match";
import type { PublicRound } from "../game/round";
import type { RoundResult } from "../game/types";
import { CONFIG } from "../shared/config";

/** 効果音 */
export type Se = "bomb" | "explode" | "item" | "out" | "warn" | "wall" | "join" | "tap";
/** くり返す曲 */
export type Bgm = "home" | "lobby" | "match" | "hurry";
/** 結果が出たときの短い曲 */
export type Jingle = "win" | "draw" | "champion";

const ORDER: Se[] = ["bomb", "explode", "item", "out", "warn", "wall"];
const key = (o: { x: number; y: number }) => `${o.x},${o.y}`;

/** 試合中の効果音。同じ音は1回まで、ORDER の順に並べる */
export function stateSounds(prev: PublicRound | null, next: PublicRound, selfId: string | null): Se[] {
  // 最初の1回（つなぎ直した直後も）と、次のラウンドに変わったときは比べない
  if (!prev || next.elapsedMs < prev.elapsedMs) return [];
  const out = new Set<Se>();

  const hadBomb = new Set(prev.bombs.map(key));
  if (selfId && next.bombs.some((b) => b.ownerId === selfId && !hadBomb.has(key(b)))) out.add("bomb");

  // 前より残り時間が長い爆風は、新しく出た（または爆発し直した）もの
  const blastBefore = new Map(prev.blasts.map((b) => [key(b), b.remainingMs]));
  if (next.blasts.some((b) => b.remainingMs > (blastBefore.get(key(b)) ?? -1))) out.add("explode");

  const meBefore = prev.players.find((p) => p.id === selfId);
  const meNow = next.players.find((p) => p.id === selfId);
  // 取った数が増えたら鳴らす。スピードダウンのように弱くなるアイテムでも鳴る
  if (meBefore && meNow && meNow.pickups > meBefore.pickups) out.add("item");

  const aliveBefore = new Set(prev.players.filter((p) => p.alive).map((p) => p.id));
  if (next.players.some((p) => !p.alive && aliveBefore.has(p.id))) out.add("out");

  const secondChanged = Math.floor(prev.elapsedMs / 1000) !== Math.floor(next.elapsedMs / 1000);
  if (next.warningRing !== null && (prev.warningRing === null || secondChanged)) out.add("warn");

  if (next.ringsClosed > prev.ringsClosed) out.add("wall");

  return ORDER.filter((s) => out.has(s));
}

/**
 * ラウンドの結果の短い曲。優勝が決まったラウンドでは鳴らさない
 * （サーバーは同じ瞬間に優勝も知らせるので、優勝の曲と重ならないように）
 */
export function jingleForRoundEnd(result: RoundResult, scores: Record<string, number>): Jingle | null {
  if (result.kind === "draw") return "draw";
  return (scores[result.winnerId] ?? 0) >= CONFIG.MATCH_WINS ? null : "win";
}

/** ストーリーのステージが終わったときの短い曲。クリアは優勝の曲、失敗は引き分けの曲 */
export function jingleForStoryEnd(cleared: boolean): Jingle {
  return cleared ? "champion" : "draw";
}

/** ロビーにつながっている人が増えたら鳴らす。最初の1回は鳴らさない */
export function joinSounds(prevConnected: number | null, nextConnected: number): Se[] {
  return prevConnected !== null && nextConnected > prevConnected ? ["join"] : [];
}

/** 今の画面と試合の進み具合で、流す BGM を選ぶ。null は流さない */
export function bgmFor(screen: string | null, phase: MatchState["phase"] | null, elapsedMs: number): Bgm | null {
  if (screen === "top" || screen === "name") return "home";
  if (screen === "lobby") return "lobby";
  if (screen === "game" && phase === "playing") return elapsedMs >= CONFIG.ROUND_MS ? "hurry" : "match";
  return null;
}

/** 「おと オン／オフ」を出す画面。BGM が流れる画面に出す（結果画面は短い曲だけなので出さない） */
export function soundButtonShown(screen: string): boolean {
  return screen === "top" || screen === "name" || screen === "lobby" || screen === "game";
}

/** ボタンを押したときの音。「ばくはつ」は爆発の音があるので鳴らさない */
export function tapSound(buttonId: string): Se | null {
  return buttonId === "detonate" ? null : "tap";
}
