// 待機画面のステージのボタン。DOM は使わない（テストから読み込むため）
import { STAGE_CHOICES, type StageChoice } from "../game/stages";
import { TEXT } from "./text";

export interface StageButton {
  stage: StageChoice;
  label: string;
  selected: boolean;
  /** ホストだけが、試合をしていない間に押せる */
  disabled: boolean;
}

export function stageButtons(l: { hostId: string | null; playing: boolean; stage: StageChoice }, selfId: string | null): StageButton[] {
  const canChoose = selfId !== null && l.hostId === selfId && !l.playing;
  return STAGE_CHOICES.map((stage) => ({ stage, label: TEXT.stages[stage], selected: stage === l.stage, disabled: !canChoose }));
}
