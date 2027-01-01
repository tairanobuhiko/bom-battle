import { describe, expect, it } from "vitest";
import { toPublicRound, tickRound } from "../../src/game/round";
import type { PlayerInput, RoundState } from "../../src/game/types";
import { CONFIG } from "../../src/shared/config";
import { fromAscii, input } from "./helpers";

const throwAt = (x: number, y: number): PlayerInput => ({ ...input(null), throwAt: { x, y } });

/** 3人。p1 はやられている（2人だと、1人がやられた瞬間にラウンドが終わるため） */
function board(rows = ["#########", "#1......#", "#.#.#.#.#", "#...2...#", "#.#.#.#.#", "#......3#", "#########"]): RoundState {
  const s = fromAscii(rows);
  s.players[0].alive = false;
  return s;
}
const p1 = (s: RoundState) => s.players[0];
const thrown = (s: RoundState) => s.bombs.filter((b) => b.thrown);
/** やられた p1 が、マスを1回タップする */
const tap = (s: RoundState, x: number, y: number) => tickRound(s, { p1: throwAt(x, y) });
/** 同じマスを2回タップして、投げる */
const throwTo = (s: RoundState, x: number, y: number) => {
  tap(s, x, y);
  tap(s, x, y);
};
/** 投げ込んだボムが爆発するまで進める */
function untilThrownExplodes(s: RoundState): void {
  for (let i = 0; i < 200 && thrown(s).length > 0; i++) tickRound(s, {});
}

describe("やられたキャラのボムの投げ込み: 2回のタップ", () => {
  it("1回目のタップでは投げず、そのマスが投げる予定のマスになる（全員に送る状態にも入る）", () => {
    const s = board();
    tap(s, 1, 5);
    expect(s.bombs).toEqual([]);
    expect(p1(s).aim).toEqual({ x: 1, y: 5 });
    expect(toPublicRound(s).players[0].aim).toEqual({ x: 1, y: 5 });
  });

  it("同じマスをもう一度タップすると投げる（始めの火力、普通の導火線、やられた場所から飛ぶ）。投げる予定のマスは消え、残りが1つ減る", () => {
    const s = board();
    s.players[0].fire = 5;
    throwTo(s, 1, 5);
    expect(s.bombs).toHaveLength(1);
    expect(s.bombs[0]).toMatchObject({ x: 1, y: 5, ownerId: "p1", fire: CONFIG.START_FIRE, thrown: true, fuseMs: CONFIG.FUSE_MS - CONFIG.TICK_MS });
    expect(s.bombs[0].flight).toMatchObject({ fromX: 1, fromY: 1, toX: 1, toY: 5 });
    expect(s.bombs[0].pierce).toBeUndefined();
    expect(s.bombs[0].remote).toBeUndefined();
    expect(p1(s).aim).toBeNull();
    expect(p1(s).throwsLeft).toBe(CONFIG.THROW_BOMBS - 1);
  });

  it("別のマスをタップすると、投げる予定のマスが移り、まだ投げない", () => {
    const s = board();
    tap(s, 1, 5);
    tap(s, 3, 1);
    expect(s.bombs).toEqual([]);
    expect(p1(s).aim).toEqual({ x: 3, y: 1 });
    tap(s, 3, 1);
    expect(thrown(s).map((b) => [b.x, b.y])).toEqual([[3, 1]]);
  });

  it("生きているキャラのタップは使わない", () => {
    const s = board();
    tickRound(s, { p2: throwAt(1, 5) });
    tickRound(s, { p2: throwAt(1, 5) });
    expect(s.bombs).toEqual([]);
    expect(s.players.every((p) => p.aim === null)).toBe(true);
  });
});

describe("やられたキャラのボムの投げ込み: 数と、投げられるマス", () => {
  it("投げ込んだボムが盤面にある間は、タップしても投げる予定にならない。爆発したら、また投げられる", () => {
    const s = board();
    throwTo(s, 1, 5);
    tap(s, 3, 1);
    expect(p1(s).aim).toBeNull();
    expect(s.bombs.map((b) => [b.x, b.y])).toEqual([[1, 5]]);
    untilThrownExplodes(s);
    expect(s.result).toBeNull();
    throwTo(s, 3, 1);
    expect(s.bombs.map((b) => [b.x, b.y, b.thrown])).toEqual([[3, 1, true]]);
  });

  it("1ラウンドに投げられるのは3個まで。4個目は、投げる予定にもならない", () => {
    const s = board();
    for (const [x, y] of [[1, 5], [3, 1], [1, 3]]) {
      throwTo(s, x, y);
      untilThrownExplodes(s);
    }
    expect(s.result).toBeNull();
    expect(p1(s).throwsLeft).toBe(0);
    throwTo(s, 5, 1);
    expect(p1(s).aim).toBeNull();
    expect(s.bombs).toEqual([]);
  });

  it("壁、ブロック、ボムのあるマス、盤の外は、投げる予定にならない", () => {
    const s = board(["#########", "#1.B.o..#", "#.#.#.#.#", "#...2...#", "#.#.#.#.#", "#......3#", "#########"]);
    s.bombs[0].fuseMs = 99_999;
    for (const [x, y] of [[2, 2], [3, 1], [5, 1], [-1, 0], [99, 3]]) {
      tap(s, x, y);
      expect(p1(s).aim, `${x},${y}`).toBeNull();
    }
    throwTo(s, 2, 1);
    expect(thrown(s).map((b) => [b.x, b.y])).toEqual([[2, 1]]);
  });

  it("投げる予定のマスにボムが来たら、投げる予定は消える", () => {
    const s = board();
    tap(s, 3, 1);
    s.bombs.push({ x: 3, y: 1, ownerId: "p2", fuseMs: 99_999, fire: 2 });
    tickRound(s, {});
    expect(p1(s).aim).toBeNull();
  });

  it("やられる前に置いたボムが残っていても、投げられる（数えるのは投げ込んだボムだけ）", () => {
    const s = board(["#########", "#o......#", "#.#.#.#.#", "#...2...#", "#.#.#.#.#", "#1.....3#", "#########"]);
    s.bombs[0].fuseMs = 99_999;
    throwTo(s, 3, 1);
    expect(s.bombs.map((b) => [b.x, b.y, !!b.thrown])).toEqual([[1, 1, false], [3, 1, true]]);
  });

  it("キャラのいるマスにも投げられる", () => {
    const s = board();
    throwTo(s, 4, 3);
    expect(thrown(s).map((b) => [b.x, b.y])).toEqual([[4, 3]]);
  });
});

describe("やられたキャラのボムの投げ込み: 爆発と勝ち負け", () => {
  it("投げ込んだボムは、普通のボムと連鎖して爆発する", () => {
    const s = board(["#########", "#1......#", "#.#.#.#.#", "#...2...#", "#.#.#.#.#", "#..o....#", "#######3#"]);
    s.bombs[0].fuseMs = 99_999;
    throwTo(s, 1, 5);
    untilThrownExplodes(s);
    expect(s.bombs).toEqual([]);
    expect(s.blasts.some((b) => b.x === 5 && b.y === 5)).toBe(true);
  });

  it("投げ込んだボムで残りの人がやられても、投げた人は勝ちにならない", () => {
    const s = board();
    throwTo(s, 6, 5);
    untilThrownExplodes(s);
    expect(s.players.find((p) => p.id === "p3")?.alive).toBe(false);
    expect(s.result).toEqual({ kind: "win", winnerId: "p2" });
  });
});
