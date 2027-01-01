import { describe, expect, it } from "vitest";
import { drawItemIcon, type Pen } from "../../src/client/icons";

type Call = { name: string; args: unknown[] };
const round1 = (v: unknown) => (typeof v === "number" ? Math.round(v * 10) / 10 : v);

/** 呼ばれたメソッドと引数を記録するペン */
function record(draw: (p: Pen) => void): Call[] {
  const calls: Call[] = [];
  const store: Record<string, unknown> = {};
  const pen = new Proxy(store, {
    get: (t, k) =>
      typeof k === "string" && k in t ? t[k] : (...args: unknown[]) => void calls.push({ name: String(k), args: args.map(round1) }),
    set: (t, k, v) => {
      t[String(k)] = v;
      calls.push({ name: `${String(k)}=`, args: [v] });
      return true;
    },
  });
  draw(pen as unknown as Pen);
  return calls;
}

/** 描いた座標（arc は中心と半径） */
function points(calls: Call[]): number[][] {
  const out: number[][] = [];
  for (const { name, args } of calls) {
    const a = args as number[];
    if (name === "moveTo" || name === "lineTo") out.push([a[0], a[1]]);
    if (name === "arcTo") out.push([a[0], a[1]], [a[2], a[3]]);
    if (name === "quadraticCurveTo") out.push([a[0], a[1]], [a[2], a[3]]);
    if (name === "fillRect") out.push([a[0], a[1]], [a[0] + a[2], a[1] + a[3]]);
    if (name === "arc") out.push([a[0], a[1], a[2]]);
  }
  return out;
}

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
});
