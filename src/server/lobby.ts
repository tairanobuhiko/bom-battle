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
}

export type JoinResult = { ok: true; member: Member; rejoined: boolean } | { ok: false; reason: "full" };

/**
 * connected: いまつながっている人。reserved: 試合に出ていて、いまは切れている人。
 */
export function joinLobby(
  connected: Member[],
  reserved: Member[],
  req: { token: string; name: string; newPlayerId: string; now: number; matchRunning: boolean },
): JoinResult {
  const occupied = [...connected, ...reserved];
  const same = occupied.find((m) => m.token === req.token);
  if (same) return { ok: true, member: same, rejoined: true };
  if (occupied.length >= CONFIG.MAX_PLAYERS) return { ok: false, reason: "full" };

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

export function canStart(connected: Member[], requesterId: string, matchRunning: boolean): boolean {
  return !matchRunning && connected.length >= CONFIG.MIN_PLAYERS && hostOf(connected) === requesterId;
}

/** 前後の空白を除き、6文字（コードポイント）まで。空なら「ななし」 */
export function normalizeName(raw: string): string {
  const name = Array.from(raw.trim()).slice(0, CONFIG.NAME_MAX).join("");
  return name === "" ? "ななし" : name;
}
