// ストーリーの待機画面のステージのボタンと、スマホに覚える記録。DOM は使わない（テストから読み込むため）
import { isEnemyId, ISLANDS, STORY_STAGES } from "../game/story";

/** スマホ（localStorage）に、いくつめのステージまでクリアしたかを覚える場所 */
export const STORY_KEY = "bom-battle:story";

export interface Store {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** クリアしたステージの数（1-1 から順に）。記録がないときや、読めないときは 0 */
export function readCleared(store: Pick<Store, "getItem">): number {
  const v = store.getItem(STORY_KEY);
  if (v === null || !/^\d+$/.test(v)) return 0;
  return Math.min(Number(v), STORY_STAGES.length);
}

/** クリアしたら、そのステージの次まで進んだことにする。前の記録のほうが進んでいれば、そのまま */
export function recordClear(store: Pick<Store, "getItem" | "setItem">, stage: number): void {
  store.setItem(STORY_KEY, String(Math.max(readCleared(store), stage + 1)));
}

/** ストーリーの記録だけを消す（名前と音の設定は残す） */
export function eraseStory(store: Pick<Store, "removeItem">): void {
  store.removeItem(STORY_KEY);
}

/** 選べるいちばん先のステージ。クリアしたステージの次。全部クリアしたら最後のステージ */
export function maxUnlocked(cleared: number): number {
  return Math.min(cleared, STORY_STAGES.length - 1);
}

/** ボタンの名前。島の番号とステージの番号（1-1 など） */
export function stageLabel(stage: number): string {
  const island = STORY_STAGES[stage].island;
  const inIsland = STORY_STAGES.slice(0, stage).filter((s) => s.island === island).length;
  return `${ISLANDS.indexOf(island) + 1}-${inIsland + 1}`;
}

export interface StoryStageButton {
  stage: number;
  label: string;
  selected: boolean;
  /** ホストだけが、試合をしていない間に、自分のスマホでクリアしたステージの次まで押せる */
  disabled: boolean;
}

export function storyStageButtons(
  l: { hostId: string | null; playing: boolean; storyStage: number },
  selfId: string | null,
  cleared: number,
): StoryStageButton[] {
  const canChoose = selfId !== null && l.hostId === selfId && !l.playing;
  const max = maxUnlocked(cleared);
  return STORY_STAGES.map((_, stage) => ({ stage, label: stageLabel(stage), selected: stage === l.storyStage, disabled: !canChoose || stage > max }));
}

/**
 * ホストのスマホが部屋のサーバーに送るステージ。送らなくてよいときは null。
 * 部屋を作った直後（fresh）は、クリアしたステージの次を選ぶ。そのあとは、選んであるステージが自分の記録より先のときだけ戻す
 * （ホストが代わったときや、記録を消したとき）
 */
export function storyStageToSend(current: number, cleared: number, fresh: boolean): number | null {
  const max = maxUnlocked(cleared);
  if (fresh) return current === max ? null : max;
  return current > max ? max : null;
}

/**
 * ゲーム画面の上に並べるボスのハート。ボスの体力の数だけ並べ、残っている分を true にする（やられたら全部 false）。
 * ボスがいないステージは null
 */
export function bossHearts(round: { players: readonly { alive: boolean; boss?: { hp: number; maxHp: number } }[] }): boolean[] | null {
  const p = round.players.find((q) => q.boss);
  if (!p?.boss) return null;
  const left = p.alive ? p.boss.hp : 0;
  return Array.from({ length: p.boss.maxHp }, (_, i) => i < left);
}

/** 生きている敵の数 */
export function enemiesLeft(round: { players: readonly { id: string; alive: boolean }[] }): number {
  return round.players.filter((p) => p.alive && isEnemyId(p.id)).length;
}
