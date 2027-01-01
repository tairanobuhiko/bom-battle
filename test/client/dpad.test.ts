import { describe, expect, it } from "vitest";
import { dirFromVector, playerDrawPos } from "../../src/client/dpad";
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

  it("動いている途中のキャラは、進んだ割合の位置に描く", () => {
    const p = { x: 2, y: 3, move: { dir: "right", progressMs: 125 }, speedLevel: 0 } as Player;
    expect(playerDrawPos(p)).toEqual({ x: 2.5, y: 3 });
    expect(playerDrawPos({ ...p, move: null })).toEqual({ x: 2, y: 3 });
  });
});
