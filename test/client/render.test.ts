import { describe, expect, it } from "vitest";
import { drawRound, type BoardPen } from "../../src/client/render";
import { toPublicRound } from "../../src/game/round";
import type { Bomb } from "../../src/game/types";
import { fromAscii } from "../game/helpers";
import { points, record, spikeTips } from "./pen";

const T = 24;
/** (2,1) にボムが1つある盤面を描いて、呼ばれたメソッドを返す */
const drawn = (bomb: Partial<Bomb>, nowMs = 0) => {
  const s = fromAscii(["#####", "#1o.#", "#...#", "#..2#", "#####"]);
  Object.assign(s.bombs[0], bomb);
  return record((p) =>
    drawRound(p as BoardPen, toPublicRound(s), { selfId: "p1", tilePx: T, nowMs, sinceMs: 0, colors: {} }),
  );
};

describe("盤面のボム", () => {
  it("貫通ボムだけに、トゲを8本描く。普通のボムとリモコンボムには描かない", () => {
    expect(spikeTips(drawn({ pierce: true }))).toBe(8);
    expect(spikeTips(drawn({}))).toBe(0);
    expect(spikeTips(drawn({ remote: true }))).toBe(0);
  });

  it("滑っているときも、飛んでいるときも、トゲを描く", () => {
    expect(spikeTips(drawn({ pierce: true, slide: { dir: "right", progressMs: 50 } }))).toBe(8);
    expect(spikeTips(drawn({ pierce: true, flight: { fromX: 1, fromY: 1, toX: 2, toY: 1, progressMs: 150 } }))).toBe(8);
  });

  it("トゲは、ボムがいちばんふくらんだときも、マスの中に収まる", () => {
    // ふくらみは 1 + 0.06 * sin(nowMs / 120)。nowMs = 60π で、いちばん大きい
    const calls = drawn({ pierce: true }, 60 * Math.PI);
    const cx = 2 * T + T / 2;
    const cy = 1 * T + T / 2;
    const mine = points(calls).filter(([x, y]) => Math.hypot(x - cx, y - cy) <= T * 0.6);
    expect(mine.length).toBeGreaterThan(8);
    for (const [x, y, r = 0] of mine) {
      expect(x - r).toBeGreaterThanOrEqual(2 * T);
      expect(x + r).toBeLessThanOrEqual(3 * T);
      expect(y - r).toBeGreaterThanOrEqual(1 * T);
      expect(y + r).toBeLessThanOrEqual(2 * T);
    }
  });
});
