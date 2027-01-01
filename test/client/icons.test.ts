import { describe, expect, it } from "vitest";
import { drawBombBody, drawItemIcon, SPIKE } from "../../src/client/icons";
import { points, record, spikeTips } from "./pen";

const KINDS = ["bomb", "fire", "speed", "fullFire", "speedDown", "wallPass", "kick", "punch", "pierce", "remote"] as const;

describe("アイテムの絵", () => {
  it("10のアイテムは、それぞれ違う絵と違う色になり、文字は書かない", () => {
    const drawn = KINDS.map((k) => record((p) => drawItemIcon(p, 0, 0, 32, k)));
    expect(new Set(drawn.map((c) => JSON.stringify(c))).size).toBe(10);
    expect(new Set(drawn.map((c) => c[0].args[0])).size).toBe(10);
    for (const c of drawn) expect(c.some((x) => x.name === "fillText" || x.name === "strokeText")).toBe(false);
  });

  it("絵は、そのマスの中に収まる", () => {
    for (const k of KINDS) {
      const pts = points(record((p) => drawItemIcon(p, 64, 32, 32, k)));
      expect(pts.length).toBeGreaterThan(0);
      for (const [x, y, r = 0] of pts) {
        expect(x - r).toBeGreaterThanOrEqual(64);
        expect(x + r).toBeLessThanOrEqual(96);
        expect(y - r).toBeGreaterThanOrEqual(32);
        expect(y + r).toBeLessThanOrEqual(64);
      }
    }
  });

  it("ボムの丸: トゲなしは丸だけ。トゲありは、まわりに8本のトゲがつき、先は半径（r）の1.3倍まで", () => {
    const plain = record((p) => drawBombBody(p, 50, 50, 10, "#000", false));
    expect(plain.filter((c) => c.name === "moveTo" || c.name === "lineTo")).toEqual([]);
    const spiky = record((p) => drawBombBody(p, 50, 50, 10, "#000", true));
    expect(spikeTips(spiky)).toBe(8);
    const far = Math.max(...points(spiky).map(([x, y, r = 0]) => Math.hypot(x - 50, y - 50) + r));
    expect(far).toBeGreaterThan(12.5);
    expect(far).toBeLessThanOrEqual(13.1);
    expect(SPIKE.TIP).toBe(1.3);
  });

  it("貫通ボムのアイテムの絵は、トゲトゲのボム", () => {
    expect(spikeTips(record((p) => drawItemIcon(p, 0, 0, 32, "pierce")))).toBe(8);
  });
});
