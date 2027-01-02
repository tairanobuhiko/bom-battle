import type { CpuLevel } from "../game/cpu";
import { CONFIG } from "../shared/config";

export interface Member {
  playerId: string;
  /** スマホが保存しておく合言葉。つなぎ直したときに同じ人だと分かるようにする */
  token: string;
  name: string;
  slot: number;
  joinedAt: number;
  /** 試合中に入ってきて、次の試合を待っている */
  waiting: boolean;
  /** CPU の強さ。人のときはない */
  cpu?: CpuLevel;
}

/** ホストが待機画面で空いた席に入れた CPU */
export interface CpuSeat {
  slot: number;
  level: CpuLevel;
}

/**
 * CPU を、部屋の参加者と同じ形にする。名前は席の番号（色がちがう CPU を見分けるため）。
 * 合言葉は空にする。スマホからは空の合言葉を送れないので、人が CPU として入り直すことはない
 */
export function cpuMember(seat: CpuSeat): Member {
  return { playerId: `cpu-${seat.slot}`, token: "", name: `CPU${seat.slot + 1}`, slot: seat.slot, joinedAt: 0, waiting: false, cpu: seat.level };
}

/** 人も CPU も座っていない一番小さい席に、「ふつう」の CPU を入れる。席が埋まっていたら null */
export function addCpu(humans: Member[], cpus: CpuSeat[]): CpuSeat[] | null {
  const used = new Set([...humans.map((m) => m.slot), ...cpus.map((c) => c.slot)]);
  if (used.size >= CONFIG.MAX_PLAYERS) return null;
  let slot = 0;
  while (used.has(slot)) slot++;
  return [...cpus, { slot, level: "normal" }];
}

export type JoinResult = { ok: true; member: Member; rejoined: boolean } | { ok: false; reason: "full" };

/**
 * connected: いまつながっている人。reserved: 試合に出ていて、いまは切れている人と、CPU。
 * max は入れる人数（ストーリーの部屋は2人）。渡さないときは4人
 */
export function joinLobby(
  connected: Member[],
  reserved: Member[],
  req: { token: string; name: string; newPlayerId: string; now: number; matchRunning: boolean; max?: number },
): JoinResult {
  const occupied = [...connected, ...reserved];
  const same = occupied.find((m) => m.token === req.token);
  if (same) return { ok: true, member: same, rejoined: true };
  if (occupied.length >= (req.max ?? CONFIG.MAX_PLAYERS)) return { ok: false, reason: "full" };

  const used = new Set(occupied.map((m) => m.slot));
  let slot = 0;
  while (used.has(slot)) slot++;
  return {
    ok: true,
    rejoined: false,
    member: { playerId: req.newPlayerId, token: req.token, name: req.name, slot, joinedAt: req.now, waiting: req.matchRunning },
  };
}

/** ホストは、つながっている人の中で一番早く入った人 */
export function hostOf(connected: Member[]): string | null {
  if (connected.length === 0) return null;
  const first = [...connected].sort((a, b) => a.joinedAt - b.joinedAt || a.slot - b.slot)[0];
  return first.playerId;
}

/** cpus は、待機画面に入っている CPU の数。min はスタートに要る人数（ストーリーは1人） */
export function canStart(connected: Member[], requesterId: string, matchRunning: boolean, cpus = 0, min: number = CONFIG.MIN_PLAYERS): boolean {
  return !matchRunning && connected.length + cpus >= min && hostOf(connected) === requesterId;
}

/** 前後の空白を除き、6文字（コードポイント）まで。空なら「ななし」 */
export function normalizeName(raw: string): string {
  const name = Array.from(raw.trim()).slice(0, CONFIG.NAME_MAX).join("");
  return name === "" ? "ななし" : name;
}
