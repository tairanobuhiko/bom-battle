import { describe, expect, it } from "vitest";
import { AIM, BADGE, drawRound, type BoardPen } from "../../src/client/render";
import { ENEMY_COLOR } from "../../src/client/text";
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

describe("やられた人が投げる予定のマス", () => {
  const drawAim = (aim: { x: number; y: number } | null) => {
    const s = fromAscii(["#####", "#1..#", "#...#", "#..2#", "#####"]);
    s.players[0].alive = false;
    s.players[0].aim = aim;
    return record((p) => drawRound(p as BoardPen, toPublicRound(s), { selfId: "p2", tilePx: T, nowMs: 0, sinceMs: 0, colors: {} }));
  };
  /** そのメソッドを呼んだときに、直前に設定されていた色 */
  const styleAt = (calls: ReturnType<typeof drawAim>, i: number, prop: string) =>
    calls.slice(0, i).reverse().find((c) => c.name === `${prop}=`)?.args[0];

  it("投げる予定のマスを赤くぬり、赤い枠で囲む（生きている人の画面にも出す）", () => {
    const calls = drawAim({ x: 2, y: 2 });
    const fill = calls.findIndex((c) => c.name === "fillRect" && c.args.join() === [2 * T, 2 * T, T, T].join() && styleAt(calls, calls.indexOf(c), "fillStyle") === AIM.fill);
    expect(fill).toBeGreaterThanOrEqual(0);
    const frame = calls.findIndex((c) => c.name === "strokeRect" && styleAt(calls, calls.indexOf(c), "strokeStyle") === AIM.line);
    expect(frame).toBeGreaterThanOrEqual(0);
    const [x, y, w, h] = calls[frame].args as number[];
    expect(x).toBeGreaterThanOrEqual(2 * T);
    expect(y).toBeGreaterThanOrEqual(2 * T);
    expect(x + w).toBeLessThanOrEqual(3 * T);
    expect(y + h).toBeLessThanOrEqual(3 * T);
  });

  it("投げる予定のマスがないときは、赤くぬらない", () => {
    const calls = drawAim(null);
    expect(calls.some((c) => c.name === "fillStyle=" && c.args[0] === AIM.fill)).toBe(false);
  });
});

describe("ふしぎな びんの状態のキャラ", () => {
  const drawWith = (alive: boolean, curse: { kind: "fastFeet"; remainingMs: number } | null) => {
    const s = fromAscii(["#####", "#1..#", "#...#", "#..2#", "#####"]);
    s.players[0].alive = alive;
    s.players[0].curse = curse;
    return record((p) => drawRound(p as BoardPen, toPublicRound(s), { selfId: "p2", tilePx: T, nowMs: 0, sinceMs: 0, colors: {} }));
  };
  /** 状態の絵の白い丸（BADGE.fill でぬった丸）の中心と半径 */
  const badges = (calls: ReturnType<typeof drawWith>) =>
    calls.flatMap((c, i) => {
      if (c.name !== "arc") return [];
      const fill = calls.slice(0, i).reverse().find((x) => x.name === "fillStyle=")?.args[0];
      return fill === BADGE.fill ? [c.args as number[]] : [];
    });

  it("状態のキャラには、頭の上に状態の絵を描く（ほかの人の画面にも出す）", () => {
    const found = badges(drawWith(true, { kind: "fastFeet", remainingMs: 5000 }));
    expect(found).toHaveLength(1);
    const [x, y] = found[0];
    expect(x).toBeCloseTo(1 * T + T / 2);
    expect(y).toBeLessThan(1 * T + T / 2 - T * 0.4);
  });

  it("状態でないキャラと、やられたキャラには、描かない", () => {
    expect(badges(drawWith(true, null))).toEqual([]);
    expect(badges(drawWith(false, { kind: "fastFeet", remainingMs: 5000 }))).toEqual([]);
  });
});


describe("ストーリーの敵", () => {
  const drawEnemy = () => {
    const s = fromAscii(["#####", "#1..#", "#...#", "#..2#", "#####"]);
    s.players[1].id = "enemy-0";
    return record((p) => drawRound(p as BoardPen, toPublicRound(s), { selfId: "p1", tilePx: T, nowMs: 0, sinceMs: 0, colors: { p1: "#e5484d" } }));
  };
  /** そのマスの中に引いた線の数（まゆげ） */
  const linesIn = (calls: ReturnType<typeof drawEnemy>, tx: number, ty: number) =>
    calls.filter((c) => {
      if (c.name !== "moveTo" && c.name !== "lineTo") return false;
      const [x, y] = c.args as number[];
      return x >= tx * T && x <= (tx + 1) * T && y >= ty * T && y <= (ty + 1) * T;
    }).length;

  it("敵は、敵の色の丸い体で描く（待機画面の色の一覧にはいないため）", () => {
    const calls = drawEnemy();
    const body = calls.findIndex((c) => c.name === "arc" && (c.args as number[])[2] === Math.round(T * 0.4 * 10) / 10 && (c.args as number[])[0] === 3 * T + T / 2);
    expect(body).toBeGreaterThanOrEqual(0);
    expect(calls.slice(0, body).reverse().find((c) => c.name === "fillStyle=")?.args[0]).toBe(ENEMY_COLOR);
  });

  it("敵にだけ、こわい目つきのまゆげを描く", () => {
    const calls = drawEnemy();
    expect(linesIn(calls, 3, 3)).toBeGreaterThanOrEqual(4);
    expect(linesIn(calls, 1, 1)).toBe(0);
  });
});
