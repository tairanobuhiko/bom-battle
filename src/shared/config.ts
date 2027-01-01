// ゲームの数値はすべてここに置く（設計書6章）。遊んでみて変えるときはここだけ直す
export const CONFIG = {
  TICK_MS: 50,
  BOARD_W: 15,
  BOARD_H: 13,
  SOFT_BLOCK_RATE: 0.6,
  ITEM_RATE: 0.3,
  /** アイテムの種類ごとの出やすさ（重み）。3:3:3:1:1:1 で、bomb は 25%、wallPass は約8% */
  ITEM_WEIGHTS: { bomb: 3, fire: 3, speed: 3, fullFire: 1, speedDown: 1, wallPass: 1 },
  FUSE_MS: 2500,
  BLAST_MS: 500,
  START_BOMBS: 1,
  START_FIRE: 2,
  MAX_BOMBS: 5,
  MAX_FIRE: 6,
  MAX_SPEED_LEVEL: 3,
  /** スピードダウンで下がるのは、始めより1段階遅いところまで */
  MIN_SPEED_LEVEL: -1,
  MOVE_MS: 250,
  MOVE_MS_STEP: 30,
  ROUND_MS: 120_000,
  RING_INTERVAL_MS: 10_000,
  RING_WARN_MS: 3_000,
  RING_COUNT: 5,
  DRAW_MS: 180_000,
  ROUND_RESULT_MS: 3_000,
  MATCH_WINS: 3,
  MIN_PLAYERS: 2,
  MAX_PLAYERS: 4,
  NAME_MAX: 6,
} as const;

/** slot 0〜3 の色の名前 */
export const SLOT_NAMES = ["あか", "あお", "きいろ", "みどり"] as const;
