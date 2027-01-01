import { describe, expect, it } from "vitest";
import { currentTile, moveMs, stepMovement } from "../../src/game/movement";
import type { Player, PlayerInput, RoundState } from "../../src/game/types";
import { fromAscii, input } from "./helpers";

const stepN = (s: RoundState, inputs: Record<string, PlayerInput>, n: number) => {
  for (let i = 0; i < n; i++) stepMovement(s, inputs);
};
const R = { p1: input("right") };

describe("1マスずつの移動", () => {
  it("右を押し続けると 250ms（5回の更新）ごとに1マス進む", () => {
    const s = fromAscii(["#######", "#1....#", "#######"]);
    stepN(s, R, 1);
    expect(s.players[0]).toMatchObject({ x: 1, move: { dir: "right", progressMs: 0 } });
    stepN(s, R, 5);
    expect(s.players[0].x).toBe(2);
    stepN(s, R, 5);
    expect(s.players[0].x).toBe(3);
  });

  it("くつ1つで 220ms になり、余りは次のマスに持ち越す", () => {
    const s = fromAscii(["#######", "#1....#", "#######"]);
    s.players[0].speedLevel = 1;
    stepN(s, R, 6);
    expect(s.players[0]).toMatchObject({ x: 2, move: { progressMs: 30 } });
    stepN(s, R, 4);
    expect(s.players[0].x).toBe(3);
  });

  it("moveMs は 250, 220, 190, 160。始めより1段階遅い（-1）と 280", () => {
    expect([0, 1, 2, 3].map(moveMs)).toEqual([250, 220, 190, 160]);
    expect(moveMs(-1)).toBe(280);
  });

  it("壁抜けを持っていると、ブロックには進めるが、壁とボムには進めない", () => {
    for (const [row, x] of [["#1B.#", 2], ["#1#.#", 1], ["#1o.#", 1]] as const) {
      const s = fromAscii(["#####", row, "#####"]);
      s.players[0].wallPass = true;
      stepN(s, R, 6);
      expect(s.players[0].x).toBe(x);
    }
  });

  it("壁、ブロック、ボムのマスには進み始めない", () => {
    for (const row of ["#1#", "#1B#", "#1o#"]) {
      const s = fromAscii(["####", row.padEnd(4, "#"), "####"]);
      stepN(s, R, 3);
      expect(s.players[0]).toMatchObject({ x: 1, move: null });
    }
  });

  it("自分のいるマスのボムからは出られるが、出たら戻れない", () => {
    const s = fromAscii(["####", "#1.#", "####"]); // x=2 の先は壁なので、着いたら止まる
    s.bombs.push({ x: 1, y: 1, ownerId: "p1", fuseMs: 2500, fire: 2 });
    stepN(s, R, 6);
    expect(s.players[0].x).toBe(2);
    stepN(s, { p1: input("left") }, 3);
    expect(s.players[0]).toMatchObject({ x: 2, move: null });
  });

  it("途中で向きを変えても、着いてから新しい向きに進む", () => {
    const s = fromAscii(["#####", "#1..#", "#...#", "#####"]);
    stepN(s, R, 3);
    stepN(s, { p1: input("down") }, 3);
    expect(s.players[0]).toMatchObject({ x: 2, y: 1, move: { dir: "down" } });
  });

  it("途中で離しても、そのマスに着くまで進む", () => {
    const s = fromAscii(["#####", "#1..#", "#####"]);
    stepN(s, R, 2);
    stepN(s, { p1: input(null) }, 4);
    expect(s.players[0]).toMatchObject({ x: 2, move: null });
  });

  it("半分を過ぎたら次のマスにいるとみなす", () => {
    const p = { x: 1, y: 1, move: { dir: "right" as const, progressMs: 124 }, speedLevel: 0 } as Player;
    expect(currentTile(p)).toEqual({ x: 1, y: 1 });
    p.move!.progressMs = 125;
    expect(currentTile(p)).toEqual({ x: 2, y: 1 });
  });

  it("やられたプレーヤーは動かない", () => {
    const s = fromAscii(["#####", "#1..#", "#####"]);
    s.players[0].alive = false;
    stepN(s, R, 6);
    expect(s.players[0]).toMatchObject({ x: 1, move: null });
  });
});
