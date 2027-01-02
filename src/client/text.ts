// 画面の文言と、表示用の小さな関数。DOM は使わない（テストから読み込むため）
import type { CpuLevel } from "../game/cpu";
import type { StageChoice } from "../game/stages";
import type { IslandId } from "../game/story";
import type { BossKind, EnemyKind } from "../game/types";
import type { Curse, ItemKind, RoundResult } from "../game/types";
import type { Rarity } from "./items-guide";
import { CONFIG } from "../shared/config";

/** 待機画面のステージの名前。小学生が読めるように、ひらがなとカタカナで書く */
const STAGE_TEXT: Record<StageChoice, string> = {
  normal: "いつもの",
  hard: "かたい ブロック",
  open: "ひろば",
  max: "みんな さいきょう",
  random: "おまかせ",
};

/** CPU の強さの名前 */
const CPU_LEVEL_TEXT: Record<CpuLevel, string> = { easy: "やさしい", normal: "ふつう", hard: "つよい" };

/** ストーリーの島の名前。島を足したら、ここに書かないと型チェックで分かる */
const ISLAND_TEXT: Record<IslandId, string> = { forest: "もりの しま" };

/** ストーリーの敵の名前と、アイテムの説明に出す一言。「こうなる」のあとに、頭の上に出る絵を並べる */
const ENEMY_TEXT: Record<EnemyKind, { name: string; text: string }> = {
  basic: { name: "ふつうの てき", text: "ボムを おいて おいかけて くる" },
  poison: { name: "ポイズン", text: "どくの ゆかを のこす。ふれると こうなる" },
  thunder: { name: "サンダー", text: "あしが はやい" },
  ice: { name: "アイス", text: "ぶつかると こうなる" },
  armor: { name: "アーマー", text: "ばくふうに 1かい たえる" },
};

/** ストーリーのボスの名前と、登場の画面に出す一言（用意した絵の名前と特徴の案に合わせる） */
export const BOSS_TEXT: Record<BossKind, { name: string; text: string }> = {
  golem: { name: "エンシェントゴーレム", text: "いわを だして みちを ふさぐ" },
  fortress: { name: "アイアンフォートレス", text: "とても かたい" },
  crystal: { name: "クリスタルキング", text: "たてと よこに クリスタルを おとす" },
  magma: { name: "マグマ", text: "まわりの ゆかを あつく する" },
};

/** 待機画面のアイテムの説明。小学生が読めるように、漢字を使わず短くする。アイテムを足したら、ここに書かないと型チェックで分かる */
const ITEM_TEXT: Record<ItemKind, string> = {
  bomb: "おける ボムが 1こ ふえる",
  fire: "ばくふうが 1マス ながく なる",
  speed: "あしが はやく なる",
  fullFire: "ばくふうが すぐに いちばん ながく なる",
  speedDown: "あしが おそく なる",
  wallPass: "ちゃいろの ブロックを とおりぬけられる",
  kick: "ボムを けって すべらせる",
  punch: "となりの ボムを タップで とばす",
  pierce: "ばくふうが ブロックを つきぬける",
  remote: "ボタンで ボムを ばくはつ させる",
  potion: "10びょう、したの どれかに なる",
};

/** アイテムの出やすさ */
const RARITY_TEXT: Record<Rarity, string> = { often: "よく でる", sometimes: "ときどき でる", rare: "あまり でない" };

export const TEXT = {
  create: "へやを つくる",
  join: "へやに はいる",
  start: "スタート",
  namePrompt: "なまえ",
  codePrompt: "へやの ばんごう",
  full: "へやが いっぱいです",
  notFound: "その ばんごうの へやは ありません",
  waiting: "つぎの しあいから さんか",
  portrait: "たてむきに してね",
  self: "じぶん",
  out: "やられた！",
  throwReady: "うえの マスを タップしてね",
  throwAimed: "あかい マスを もういちど タップ",
  throwWait: "ばくはつしたら また なげられるよ",
  throwEmpty: "もう なげられないよ",
  draw: "ひきわけ",
  wall: "かべが せまる！",
  offline: "いまは つながりません。あとで ためしてね",
  retrying: "つなぎなおしています",
  replaced: "ほかの がめんで つながっています",
  back: "へやに もどる",
  cancel: "もどる",
  padHint: "なぞって うごく ・ タップで ボム",
  detonate: "ばくはつ",
  soundOn: "おと オン",
  soundOff: "おと オフ",
  install: "ホームがめんに おく",
  about: "このゲームについて",
  leave: "へやを ぬける",
  leaveShort: "ぬける",
  leaveAsk: "ほんとうに へやを ぬける？",
  leaveYes: "ぬける",
  leaveNo: "やめる",
  stageLabel: "ステージ",
  stages: STAGE_TEXT,
  cpuAdd: "CPU を いれる",
  cpuRemove: "はずす",
  cpuLevels: CPU_LEVEL_TEXT,
  itemsOpen: "アイテムの せつめい",
  itemsTitle: "アイテムの せつめい",
  itemBad: "とると そん",
  close: "とじる",
  items: ITEM_TEXT,
  rarity: RARITY_TEXT,
  /** ふしぎな びんの状態の名前 */
  curses: {
    bombRush: "ボムが とまらない",
    noBomb: "ボムが おけない",
    quickFuse: "ボムが すぐ ばくはつ",
    slowFuse: "ボムが ゆっくり ばくはつ",
    slowFeet: "あしが おそい",
    fastFeet: "あしが はやい",
  },
  installIos: "きょうゆう メニューの「ホームがめんに ついか」で ホームがめんに おけるよ",
  story: "ストーリー",
  storyGo: "はじめる",
  islands: ISLAND_TEXT,
  storyClear: "クリア！",
  storyFail: "ざんねん…",
  storyReset: "きろくを けす",
  storyResetAsk: "ストーリーの きろくを けす？",
  storyResetYes: "けす",
  enemies: ENEMY_TEXT,
  guideEnemies: "てき",
  guideItems: "アイテム",
  boss: "ボス",
  bossAppear: "が あらわれた！",
} as const;

/** slot 0〜3 の色（あか、あお、きいろ、みどり） */
export const SLOT_COLORS = ["#e5484d", "#3e63dd", "#f5c400", "#30a46c"] as const;

/** ストーリーの敵の体の色。ふつうの敵は、人の4色と見分けられる、むらさき。ほかは用意した絵の色に合わせる */
export const ENEMY_COLORS: Record<EnemyKind, string> = {
  basic: "#7b4fb8",
  poison: "#8ccf2e",
  thunder: "#f0ad1c",
  ice: "#3cc6e0",
  armor: "#8e949c",
};

/** ストーリーのボスの体の色。用意した絵の色に合わせ、敵の色とも見分けられるようにする */
export const BOSS_COLORS: Record<BossKind, string> = {
  golem: "#6f8f4e",
  fortress: "#3e5c8f",
  crystal: "#5e2d91",
  magma: "#6b2a22",
};

/** 秒を切り上げて「分:秒」 */
export function formatTime(ms: number): string {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
}

/** 2分までは残り時間、そのあとは「かべが せまる！」 */
export function hudTimer(elapsedMs: number): string {
  return elapsedMs < CONFIG.ROUND_MS ? formatTime(CONFIG.ROUND_MS - elapsedMs) : TEXT.wall;
}

export function roundResultText(result: RoundResult, names: Record<string, string>): string {
  return result.kind === "draw" ? TEXT.draw : `${names[result.winnerId] ?? ""} の かち！`;
}

export function championText(name: string): string {
  return `ゆうしょう ${name}`;
}

/** 参加用のアドレス /r/1234 から部屋番号を読む */
export function parseRoomPath(path: string): string | null {
  const m = path.match(/^\/r\/(\d{4})\/?$/);
  return m ? m[1] : null;
}

/** つなぎ直しの間隔。1、2、4 秒、そのあとは 5 秒 */
export function backoffMs(attempt: number): number {
  return Math.min(1000 * 2 ** attempt, 5000);
}

/** やられた人が、このラウンドで投げ込めるボムの残り */
export const throwLeftText = (n: number) => `のこり ${n}こ`;

/** 自分の状態の字。1行目に名前、2行目に残りの秒 */
export const curseText = (kind: Curse, seconds: number) => `${TEXT.curses[kind]}\nのこり ${seconds}びょう`;

/** ストーリーの、生きている敵の数 */
export const enemiesLeftText = (n: number) => `てき のこり ${n}`;
