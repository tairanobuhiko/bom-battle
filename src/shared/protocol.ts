import type { CpuLevel } from "../game/cpu";
import type { MatchState } from "../game/match";
import type { PublicRound } from "../game/round";
import type { StageChoice } from "../game/stages";
import type { BossKind, Dir, RoundResult } from "../game/types";

/** 部屋の種類。ふつうの対戦（battle）か、ストーリー（story） */
export type RoomMode = "battle" | "story";

/** スマホから部屋サーバーへ */
export type ClientMessage =
  /** mode は、部屋を作る人と、入ったことのある部屋につなぎ直す人が送る。人がいる部屋では使わない */
  | { t: "join"; token: string; name: string; mode?: RoomMode }
  | { t: "input"; dir: Dir | null }
  | { t: "bomb" }
  /** リモコンボムを爆発させる */
  | { t: "detonate" }
  /** やられた人が、ボムを投げ込むマス */
  | { t: "throw"; x: number; y: number }
  | { t: "start" }
  /** ホストが待機画面でステージを選ぶ。試合中は受け付けない */
  | { t: "stage"; stage: StageChoice }
  /** ホストが待機画面で、空いている一番小さい席に CPU を入れる。試合中は受け付けない（下の2つも同じ） */
  | { t: "cpuAdd" }
  /** ホストが、その席の CPU の強さを変える */
  | { t: "cpuLevel"; slot: number; level: CpuLevel }
  /** ホストが、その席の CPU をはずす */
  | { t: "cpuRemove"; slot: number }
  /** ストーリーの部屋で、ホストが待機画面でステージを選ぶ（STORY_STAGES の添字）。試合中は受け付けない */
  | { t: "storyStage"; stage: number }
  /** 自分で部屋を抜ける。電波が弱くて切れただけのときは送らない（席を取っておく） */
  | { t: "leave" };

export interface LobbyMember {
  playerId: string;
  name: string;
  slot: number;
  connected: boolean;
  waiting: boolean;
  /** CPU の強さ。人のときはない */
  cpu?: CpuLevel;
}

/** 部屋サーバーからスマホへ */
export type ServerMessage =
  | { t: "welcome"; playerId: string }
  | {
      t: "lobby";
      code: string;
      hostId: string | null;
      members: LobbyMember[];
      playing: boolean;
      stage: StageChoice;
      mode: RoomMode;
      /** ストーリーの部屋で選んであるステージ */
      storyStage: number;
    }
  | { t: "state"; round: PublicRound; scores: Record<string, number>; phase: MatchState["phase"] }
  | { t: "roundEnd"; result: RoundResult; scores: Record<string, number> }
  | { t: "matchEnd"; championId: string; scores: Record<string, number> }
  /** ストーリーのステージが終わった。遊んでいた人にだけ送る */
  | { t: "storyEnd"; stage: number; cleared: boolean }
  /** ボスのステージを始めた。ボス登場の画面を出す。遊んでいる人にだけ送る */
  | { t: "bossIntro"; boss: BossKind }
  | { t: "error"; reason: "full" | "bad_message" };
