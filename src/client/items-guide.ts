// 待機画面のアイテムの説明の中身。DOM は使わない（テストから読み込むため）
import { CURSES } from "../game/curses";
import { ENEMY_CURSES, ENEMY_KINDS } from "../game/enemies";
import type { Curse, EnemyKind, ItemKind } from "../game/types";
import { CONFIG } from "../shared/config";
import { TEXT } from "./text";

export type Rarity = "often" | "sometimes" | "rare";

export interface GuideRow {
  kind: ItemKind;
  text: string;
  rarity: Rarity;
  /** 取ると損なアイテム */
  bad: boolean;
  /** ふしぎな びんの6つの状態（ほかのアイテムは空） */
  curses: readonly Curse[];
}

/** 取ると損なアイテム */
const BAD: ReadonlySet<ItemKind> = new Set(["speedDown"]);

/** 出やすさ。全部のアイテムの中で出る割合が 10% 以上なら「よく でる」、5% 以上なら「ときどき でる」、それより少なければ「あまり でない」 */
export function rarityOf(kind: ItemKind, weights: Record<ItemKind, number> = CONFIG.ITEM_WEIGHTS): Rarity {
  const total = Object.values(weights).reduce((a, b) => a + b, 0);
  const share = weights[kind] / total;
  return share >= 0.1 ? "often" : share >= 0.05 ? "sometimes" : "rare";
}

/** 出るアイテムを、出やすさの設定と同じ順に並べる */
export function itemGuide(): GuideRow[] {
  return (Object.keys(CONFIG.ITEM_WEIGHTS) as ItemKind[]).map((kind) => ({
    kind,
    text: TEXT.items[kind],
    rarity: rarityOf(kind),
    bad: BAD.has(kind),
    curses: kind === "potion" ? CURSES : [],
  }));
}

export interface EnemyGuideRow {
  kind: EnemyKind;
  name: string;
  text: string;
  /** ふれると、頭の上に出る状態の絵（ポイズンとアイスだけ） */
  curses: readonly Curse[];
}

/** ストーリーの部屋で、アイテムの前に並べる敵の説明 */
export function enemyGuide(): EnemyGuideRow[] {
  return ENEMY_KINDS.map((kind) => {
    const curse = ENEMY_CURSES[kind];
    return { kind, ...TEXT.enemies[kind], curses: curse ? [curse] : [] };
  });
}
