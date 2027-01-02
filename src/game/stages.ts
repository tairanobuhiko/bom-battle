/** ステージ。いつもの（normal）、かたい ブロック（hard）、ひろば（open）、みんな さいきょう（max） */
export const STAGE_IDS = ["normal", "hard", "open", "max"] as const;
export type StageId = (typeof STAGE_IDS)[number];
/** ホストが待機画面で選べるもの。おまかせ（random）は、ラウンドごとに4つから乱数で選ぶ */
export type StageChoice = StageId | "random";
export const STAGE_CHOICES: readonly StageChoice[] = [...STAGE_IDS, "random"];

export function isStageChoice(v: unknown): v is StageChoice {
  return STAGE_CHOICES.includes(v as StageChoice);
}

/** そのラウンドのステージ。おまかせのときだけ乱数を使う */
export function pickStage(choice: StageChoice, rng: () => number): StageId {
  return choice === "random" ? STAGE_IDS[Math.floor(rng() * STAGE_IDS.length)] : choice;
}
