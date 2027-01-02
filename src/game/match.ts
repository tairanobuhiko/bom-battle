import { CONFIG } from "../shared/config";
import { releaseRemoteBombs } from "./bombs";
import { createRound } from "./board";
import { tickRound } from "./round";
import { scatterItems } from "./scatter";
import { pickStage, type StageChoice } from "./stages";
import type { PlayerInput, RoundResult, RoundState } from "./types";

export interface MatchState {
  playerIds: string[];
  /** ホストが待機画面で選んだステージ */
  stage: StageChoice;
  scores: Record<string, number>;
  round: RoundState;
  roundNo: number;
  phase: "playing" | "roundResult" | "finished";
  resultMs: number;
  championId: string | null;
}

export type MatchEvent =
  | { type: "roundEnd"; result: RoundResult; scores: Record<string, number> }
  | { type: "matchEnd"; championId: string; scores: Record<string, number> };

/** 試合を作る。ステージは、どのラウンドも stage で作る（おまかせなら、ラウンドごとに選ぶ） */
export function createMatch(playerIds: string[], rng: () => number, stage: StageChoice = "normal"): MatchState {
  return {
    playerIds,
    stage,
    scores: Object.fromEntries(playerIds.map((id) => [id, 0])),
    round: createRound(playerIds, rng, pickStage(stage, rng)),
    roundNo: 1,
    phase: "playing",
    resultMs: 0,
    championId: null,
  };
}

export function tickMatch(m: MatchState, inputs: Record<string, PlayerInput>, rng: () => number): MatchEvent[] {
  if (m.phase === "finished") return [];

  if (m.phase === "roundResult") {
    // 結果を出している間はラウンドを進めない
    m.resultMs += CONFIG.TICK_MS;
    if (m.resultMs >= CONFIG.ROUND_RESULT_MS) {
      m.round = createRound(m.playerIds, rng, pickStage(m.stage, rng));
      m.roundNo += 1;
      m.phase = "playing";
      m.resultMs = 0;
    }
    return [];
  }

  tickRound(m.round, inputs, rng);
  const result = m.round.result;
  if (!result) return [];

  if (result.kind === "win") m.scores[result.winnerId] += 1;
  const events: MatchEvent[] = [{ type: "roundEnd", result, scores: { ...m.scores } }];
  const champion = m.playerIds.find((id) => m.scores[id] >= CONFIG.MATCH_WINS);
  if (champion) {
    m.championId = champion;
    m.phase = "finished";
    events.push({ type: "matchEnd", championId: champion, scores: { ...m.scores } });
  } else {
    m.phase = "roundResult";
    m.resultMs = 0;
  }
  return events;
}

/**
 * 試合の途中で、自分で部屋を抜けた人。今のラウンドではすぐにやられたことにし、次のラウンドからは出さない。
 * 生きている人が1人になれば、次の更新でそのラウンドは決着する。ラウンドの途中なら、取ったアイテムを床に散らばらせる
 */
export function removeFromMatch(m: MatchState, playerId: string, rng: () => number = () => 0): void {
  if (!m.playerIds.includes(playerId)) return;
  m.playerIds = m.playerIds.filter((id) => id !== playerId);
  delete m.scores[playerId];
  const p = m.round.players.find((x) => x.id === playerId);
  if (!p) return;
  p.alive = false;
  p.curse = null;
  p.throwsLeft = 0;
  p.aim = null;
  releaseRemoteBombs(m.round, playerId);
  if (m.phase === "playing") scatterItems(m.round, p, rng);
}
