// ストーリーモードのステージと、クリアと失敗の決まり。DOM は使わない（部屋のサーバーとテストから使う）
import { CONFIG } from "../shared/config";
import { createRound } from "./board";
import type { CpuLevel } from "./cpu";
import { setupEnemy, updateEnemies } from "./enemies";
import { tickRound } from "./round";
import type { StageId } from "./stages";
import type { EnemyKind, PlayerInput, RoundState } from "./types";

/** ストーリーの島。並べた順にめぐる */
export const ISLANDS = ["forest"] as const;
export type IslandId = (typeof ISLANDS)[number];

export interface StoryStage {
  island: IslandId;
  /** 盤面の作り方。バトルのステージと同じもの */
  board: StageId;
  /** 出てくる敵の種類と強さ。並べた順に、右上、右下、まん中から始める */
  enemies: { kind: EnemyKind; level: CpuLevel }[];
}

/** ストーリーのステージ。遊んでみて変えるときは、ここだけ直す */
export const STORY_STAGES: readonly StoryStage[] = [
  {
    island: "forest",
    board: "normal",
    enemies: [
      { kind: "basic", level: "easy" },
      { kind: "basic", level: "easy" },
    ],
  },
  {
    island: "forest",
    board: "normal",
    enemies: [
      { kind: "poison", level: "easy" },
      { kind: "basic", level: "easy" },
      { kind: "basic", level: "easy" },
    ],
  },
  {
    island: "forest",
    board: "hard",
    enemies: [
      { kind: "poison", level: "easy" },
      { kind: "basic", level: "easy" },
      { kind: "poison", level: "easy" },
    ],
  },
];

/** ステージの番号（STORY_STAGES の添字）として使えるか */
export function isStoryStage(v: unknown): v is number {
  return typeof v === "number" && Number.isInteger(v) && v >= 0 && v < STORY_STAGES.length;
}

const ENEMY_PREFIX = "enemy-";
export const enemyId = (i: number) => `${ENEMY_PREFIX}${i}`;
/** 敵か。人の id は部屋のサーバーが作る UUID、CPU と対戦する（#34）の CPU は cpu- で始まる */
export const isEnemyId = (id: string) => id.startsWith(ENEMY_PREFIX);

/** スタート地点。人は左上と左下、敵は右上、右下、まん中 */
function storyStarts(humans: number, enemies: number): { x: number; y: number }[] {
  const w = CONFIG.BOARD_W;
  const h = CONFIG.BOARD_H;
  const human = [
    { x: 1, y: 1 },
    { x: 1, y: h - 2 },
  ];
  const enemy = [
    { x: w - 2, y: 1 },
    { x: w - 2, y: h - 2 },
    { x: (w - 1) / 2, y: (h - 1) / 2 },
  ];
  return [...human.slice(0, humans), ...enemy.slice(0, enemies)];
}

export interface StoryState {
  stage: number;
  /** 遊んでいる人（途中で抜けた人も、やられたこととして残す） */
  humanIds: string[];
  round: RoundState;
  /** result は、結果の字を出している間。盤面は動かさない */
  phase: "playing" | "result";
  resultMs: number;
  /** クリアしたら true、失敗したら false。決まるまでは null */
  cleared: boolean | null;
}

/** end はクリアか失敗が決まったとき（1回だけ）、done は結果を出し終えて待機画面に戻るとき */
export type StoryEvent = { type: "end"; cleared: boolean } | { type: "done" };

/** そのステージを始める。人は humanIds の順に左上、左下から始める */
export function createStory(stage: number, humanIds: string[], rng: () => number): StoryState {
  const def = STORY_STAGES[stage];
  const enemies = def.enemies.map((_, i) => enemyId(i));
  const round = createRound([...humanIds, ...enemies], rng, def.board, storyStarts(humanIds.length, enemies.length));
  def.enemies.forEach((e, i) => setupEnemy(round.players.find((p) => p.id === enemies[i])!, e.kind));
  return { stage, humanIds, round, phase: "playing", resultMs: 0, cleared: null };
}

/**
 * クリアか失敗か。人が全員やられたら失敗（敵と同時でも）。敵を全部たおしたらクリア。
 * どちらも残ったまま時間切れ（引き分け）になったら失敗。まだ決まらなければ null
 */
export function storyOutcome(round: RoundState, humanIds: string[]): boolean | null {
  const alive = round.players.filter((p) => p.alive);
  if (!alive.some((p) => humanIds.includes(p.id))) return false;
  if (!alive.some((p) => isEnemyId(p.id))) return true;
  return round.result ? false : null;
}

/** 1回の更新 */
export function tickStory(s: StoryState, inputs: Record<string, PlayerInput>, rng: () => number): StoryEvent[] {
  if (s.phase === "result") {
    s.resultMs += CONFIG.TICK_MS;
    return s.resultMs >= CONFIG.ROUND_RESULT_MS ? [{ type: "done" }] : [];
  }
  tickRound(s.round, inputs, rng);
  updateEnemies(s.round, s.humanIds);
  const cleared = storyOutcome(s.round, s.humanIds);
  if (cleared === null) return [];
  s.cleared = cleared;
  s.phase = "result";
  s.resultMs = 0;
  return [{ type: "end", cleared }];
}
