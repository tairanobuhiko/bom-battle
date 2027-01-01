// ゲームの数値はすべてここに置く（設計書6章）。遊んでみて変えるときはここだけ直す
export const CONFIG = {
  TICK_MS: 50,
  BOARD_W: 15,
  BOARD_H: 13,
  SOFT_BLOCK_RATE: 0.6,
  ITEM_RATE: 0.3,
  /**
   * アイテムの種類ごとの出やすさ（重み）。最初からある3つは3、あとから足したものは1、貫通とリモコンは0.5。
   * 今は bomb が20%、重み1のものが約6.7%、貫通とリモコンが約3.3%
   */
  ITEM_WEIGHTS: { bomb: 3, fire: 3, speed: 3, fullFire: 1, speedDown: 1, wallPass: 1, kick: 1, punch: 1, pierce: 0.5, remote: 0.5 },
  FUSE_MS: 2500,
  /** やられた人が、1ラウンドに投げ込めるボムの数 */
  THROW_BOMBS: 3,
  /** キックしたボムが1マス滑る時間 */
  SLIDE_MS: 100,
  /** パンチでボムを飛ばすマス数と、飛んで見える時間（ゲームの中では一瞬で落ちる） */
  PUNCH_TILES: 3,
  FLY_MS: 300,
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
