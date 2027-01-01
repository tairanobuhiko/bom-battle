import { describe, expect, it } from "vitest";
import { tickRound } from "../../src/game/round";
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
const thrown = (s: RoundState) => s.bombs.filter((b) => b.thrown);
/** 投げ込んだボムが爆発するまで進める */
function untilThrownExplodes(s: RoundState): void {
  for (let i = 0; i < 200 && thrown(s).length > 0; i++) tickRound(s, {});
}

describe("やられたキャラのボムの投げ込み", () => {
  it("やられたキャラは、タップしたマスにボムを投げ込める（始めの火力、普通の導火線、やられた場所から飛ぶ）", () => {
    const s = board();
    s.players[0].fire = 5;
    tickRound(s, { p1: throwAt(1, 5) });
    expect(s.bombs).toHaveLength(1);
    expect(s.bombs[0]).toMatchObject({ x: 1, y: 5, ownerId: "p1", fire: CONFIG.START_FIRE, thrown: true, fuseMs: CONFIG.FUSE_MS - CONFIG.TICK_MS });
    expect(s.bombs[0].flight).toMatchObject({ fromX: 1, fromY: 1, toX: 1, toY: 5 });
    expect(s.bombs[0].pierce).toBeUndefined();
    expect(s.bombs[0].remote).toBeUndefined();
  });

  it("生きているキャラの投げ込みは使わない", () => {
    const s = board();
    tickRound(s, { p2: throwAt(1, 5) });
    expect(s.bombs).toEqual([]);
  });

  it("投げ込んだボムが盤面にある間は、次を投げ込めない。爆発したら、また投げ込める", () => {
    const s = board();
    tickRound(s, { p1: throwAt(1, 5) });
    tickRound(s, { p1: throwAt(3, 1) });
    expect(s.bombs.map((b) => [b.x, b.y])).toEqual([[1, 5]]);
    untilThrownExplodes(s);
    expect(s.result).toBeNull();
    tickRound(s, { p1: throwAt(3, 1) });
    expect(s.bombs.map((b) => [b.x, b.y, b.thrown])).toEqual([[3, 1, true]]);
  });

  it("壁、ブロック、ボムのあるマス、盤の外には投げ込まず、投げたことにもならない", () => {
    const s = board(["#########", "#1.B.o..#", "#.#.#.#.#", "#...2...#", "#.#.#.#.#", "#......3#", "#########"]);
    s.bombs[0].fuseMs = 99_999;
    for (const [x, y] of [[2, 2], [3, 1], [5, 1], [-1, 0], [99, 3]]) tickRound(s, { p1: throwAt(x, y) });
    expect(thrown(s)).toEqual([]);
    tickRound(s, { p1: throwAt(2, 1) });
    expect(thrown(s).map((b) => [b.x, b.y])).toEqual([[2, 1]]);
  });

  it("やられる前に置いたボムが残っていても、投げ込める（数えるのは投げ込んだボムだけ）", () => {
    const s = board(["#########", "#o......#", "#.#.#.#.#", "#...2...#", "#.#.#.#.#", "#1.....3#", "#########"]);
    s.bombs[0].fuseMs = 99_999;
    tickRound(s, { p1: throwAt(3, 1) });
    expect(s.bombs.map((b) => [b.x, b.y, !!b.thrown])).toEqual([[1, 1, false], [3, 1, true]]);
  });

  it("キャラのいるマスにも投げ込める", () => {
    const s = board();
    tickRound(s, { p1: throwAt(4, 3) });
    expect(thrown(s).map((b) => [b.x, b.y])).toEqual([[4, 3]]);
  });

  it("投げ込んだボムは、普通のボムと連鎖して爆発する", () => {
    const s = board(["#########", "#1......#", "#.#.#.#.#", "#...2...#", "#.#.#.#.#", "#..o....#", "#######3#"]);
    s.bombs[0].fuseMs = 99_999;
    tickRound(s, { p1: throwAt(1, 5) });
    untilThrownExplodes(s);
    expect(s.bombs).toEqual([]);
    expect(s.blasts.some((b) => b.x === 5 && b.y === 5)).toBe(true);
  });

  it("投げ込んだボムで残りの人がやられても、投げた人は勝ちにならない", () => {
    const s = board();
    tickRound(s, { p1: throwAt(6, 5) });
    untilThrownExplodes(s);
    expect(s.players.find((p) => p.id === "p3")?.alive).toBe(false);
    expect(s.result).toEqual({ kind: "win", winnerId: "p2" });
  });
});
