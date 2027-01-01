import { describe, expect, it } from "vitest";
import { bombDrawPos, dirFromVector, playerDrawPos } from "../../src/client/dpad";
import type { Player } from "../../src/game/types";

describe("十字キーと描く位置", () => {
  it("十字キーは触った位置の向きを返し、真ん中は止まる", () => {
    expect([
      dirFromVector(30, 5, 12),
      dirFromVector(-3, -40, 12),
      dirFromVector(0, 20, 12),
      dirFromVector(-20, 20, 12),
      dirFromVector(5, 5, 12),
    ]).toEqual(["right", "up", "down", "left", null]);
  });

  it("止まっているボムはそのマスに、滑っているボムは進んだ割合の位置に描く", () => {
    expect(bombDrawPos({ x: 2, y: 1 })).toEqual({ x: 2, y: 1, lift: 0 });
    expect(bombDrawPos({ x: 2, y: 1, slide: { dir: "right", progressMs: 50 } })).toEqual({ x: 2.5, y: 1, lift: 0 });
  });

  it("飛んでいるボムは、出たマスから落ちるマスへ弧を描く。真ん中がいちばん高い", () => {
    const at = (progressMs: number) => bombDrawPos({ x: 5, y: 1, flight: { fromX: 2, fromY: 1, progressMs } });
    expect(at(0)).toEqual({ x: 2, y: 1, lift: 0 });
    expect(at(150).x).toBeCloseTo(3.5);
    expect(at(150).lift).toBeGreaterThan(0.5);
    expect(at(75).lift).toBeLessThan(at(150).lift);
  });

  it("動いている途中のキャラは、進んだ割合の位置に描く", () => {
    const p = { x: 2, y: 3, move: { dir: "right", progressMs: 125 }, speedLevel: 0 } as Player;
    expect(playerDrawPos(p)).toEqual({ x: 2.5, y: 3 });
    expect(playerDrawPos({ ...p, move: null })).toEqual({ x: 2, y: 3 });
  });
});
