// 待機画面の CPU の行と「CPU を いれる」ボタン。DOM は使わない（テストから読み込むため）
import { CPU_LEVELS, type CpuLevel } from "../game/cpu";
import { CONFIG } from "../shared/config";
import type { LobbyMember, RoomMode } from "../shared/protocol";
import { TEXT } from "./text";

type LobbyView = { hostId: string | null; playing: boolean; members: LobbyMember[]; mode: RoomMode };

/** 待機画面で CPU を変えたときに、部屋のサーバーへ送る */
export interface CpuActions {
  add(): void;
  level(slot: number, level: CpuLevel): void;
  remove(slot: number): void;
}

/** ホストだけが、試合をしていない間に変えられる */
const canEdit = (l: LobbyView, selfId: string | null) => selfId !== null && l.hostId === selfId && !l.playing;

/** 強さのボタンを押したときの次の強さ。いちばん強いの次は、いちばんやさしいに戻る */
export function nextCpuLevel(level: CpuLevel): CpuLevel {
  return CPU_LEVELS[(CPU_LEVELS.indexOf(level) + 1) % CPU_LEVELS.length];
}

/** CPU の行に出す強さのボタン。人の行なら null */
export function cpuControls(m: LobbyMember, l: LobbyView, selfId: string | null): { slot: number; label: string; next: CpuLevel; editable: boolean } | null {
  if (!m.cpu) return null;
  return { slot: m.slot, label: TEXT.cpuLevels[m.cpu], next: nextCpuLevel(m.cpu), editable: canEdit(l, selfId) };
}

/** 「CPU を いれる」は、ホストにだけ、席が空いているときに出す。ストーリーの部屋では出さない（敵はステージで決まる） */
export function cpuAddButton(l: LobbyView, selfId: string | null): { shown: boolean; disabled: boolean } {
  const shown = selfId !== null && l.hostId === selfId && l.mode === "battle" && l.members.length < CONFIG.MAX_PLAYERS;
  return { shown, disabled: !canEdit(l, selfId) };
}
