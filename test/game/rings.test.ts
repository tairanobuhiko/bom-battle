import { describe, expect, it } from "vitest";
import { createRound } from "../../src/game/board";
import { ringOf, warningRing } from "../../src/game/rings";
import { CONFIG } from "../../src/shared/config";

describe("時間切れで外側から壁にする周", () => {
  it("一番外の内側が1周目、5周閉じると横3×縦1が残る", () => {
    expect([ringOf(1, 1, 15, 13), ringOf(7, 6, 15, 13), ringOf(0, 0, 15, 13)]).toEqual([1, 6, 0]);
    let left = 0;
    for (let y = 1; y < 12; y++) for (let x = 1; x < 14; x++) if (ringOf(x, y, 15, 13) > 5) left++;
    expect(left).toBe(3);
  });

  it("閉じる3秒前から点滅する周を返す", () => {
    const s = createRound(["a", "b"], () => 0.99);
    s.elapsedMs = CONFIG.ROUND_MS - CONFIG.RING_WARN_MS - CONFIG.TICK_MS;
    expect(warningRing(s)).toBeNull();
    s.elapsedMs = CONFIG.ROUND_MS - CONFIG.RING_WARN_MS;
    expect(warningRing(s)).toBe(1);
    s.ringsClosed = 5;
    s.elapsedMs = 170_000;
    expect(warningRing(s)).toBeNull();
  });
});
