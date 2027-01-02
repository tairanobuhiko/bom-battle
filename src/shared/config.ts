// ゲームの数値はすべてここに置く（設計書6章）。遊んでみて変えるときはここだけ直す
export const CONFIG = {
  TICK_MS: 50,
  BOARD_W: 15,
  BOARD_H: 13,
  SOFT_BLOCK_RATE: 0.6,
  ITEM_RATE: 0.3,
  /**
   * アイテムの種類ごとの出やすさ（重み）。最初からある3つは3、あとから足したものは1、貫通とリモコンは0.5。
   * 今は bomb が約19%、重み1のもの（ふしぎな びんも）が約6.3%、貫通とリモコンが約3.1%
   */
  ITEM_WEIGHTS: { bomb: 3, fire: 3, speed: 3, fullFire: 1, speedDown: 1, wallPass: 1, kick: 1, punch: 1, pierce: 0.5, remote: 0.5, potion: 1 },
  /** かたい ブロックのステージで置く、こわれない壁の組の数。1組は上下左右に対称な4マス（まん中の行と列では2マスか1マス） */
  HARD_WALL_GROUPS: 6,
  /** ひろばのステージで、はじめから床に置いておくアイテムの数 */
  OPEN_ITEMS: 12,
  FUSE_MS: 2500,
  /** ふしぎな びんの状態が続く時間 */
  CURSE_MS: 10_000,
  /** 「ボムが すぐ ばくはつ」「ボムが ゆっくり ばくはつ」の間に置いたボムが、爆発するまでの時間 */
  QUICK_FUSE_MS: 1_200,
  SLOW_FUSE_MS: 5_000,
  /** 「あしが おそい」「あしが はやい」の間の、1マス進む時間（くつやスピードダウンに関係なく、この速さ） */
  SLOW_FEET_MOVE_MS: 400,
  FAST_FEET_MOVE_MS: 130,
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
  /** ストーリーの部屋に入れる人の数（1人でも遊べる） */
  STORY_MAX_PLAYERS: 2,
  /** ポイズンの毒の床が、爆風が消えてから残る時間 */
  POISON_FLOOR_MS: 3_000,
  /** 毒の床にふれた人が、ボムを置けない時間 */
  POISON_CURSE_MS: 5_000,
  /** アイスにぶつかった人の、足が遅くなる時間（速さは SLOW_FEET_MOVE_MS） */
  ICE_SLOW_MS: 5_000,
  /** サンダーの、はじめの速さの段階（くつ2つぶん。人は 0 から始める） */
  THUNDER_SPEED_LEVEL: 2,
  /** アーマーのよろいが取れたあと、やられない時間（同じ爆風で続けてやられないように、爆風が残る時間より長くする） */
  ARMOR_GUARD_MS: 1_000,
  /** ボスの体力（爆風に何回当たるとたおれるか）。フォートレスは「かたい」ので、いちばん多い */
  BOSS_HP: { golem: 3, fortress: 6, crystal: 4, magma: 5 },
  /** ボスが爆風に当たったあと、やられない時間（同じ爆風で続けて減らないように、爆風が残る時間より長くする） */
  BOSS_GUARD_MS: 1_000,
  /** ボスのこうげきの予告（マスが光る）の時間 */
  BOSS_WARN_MS: 1_500,
  /** ボスのステージを始めたときに、ボス登場の画面を出す時間。この間は盤面を動かさない */
  BOSS_INTRO_MS: 3_000,
  /** ゴーレムが岩を出す間かくと、1回に出す数。岩は、人から GOLEM_ROCK_NEAR〜GOLEM_ROCK_FAR マス（ななめに数えない）の床に出す */
  GOLEM_SKILL_MS: 8_000,
  GOLEM_ROCKS: 3,
  GOLEM_ROCK_NEAR: 2,
  GOLEM_ROCK_FAR: 3,
  /** クリスタルキングがクリスタルを落とす間かくと、ささっている時間（この間にふれてもやられる） */
  CRYSTAL_SKILL_MS: 10_000,
  CRYSTAL_MS: 500,
  /** マグマが床を熱くする間かくと、熱くする広さ（ボスから何マスまで。ななめに数えない）と、熱い時間 */
  MAGMA_SKILL_MS: 8_000,
  MAGMA_RANGE: 2,
  MAGMA_HOT_MS: 3_000,
  NAME_MAX: 6,
} as const;

/** slot 0〜3 の色の名前 */
export const SLOT_NAMES = ["あか", "あお", "きいろ", "みどり"] as const;
