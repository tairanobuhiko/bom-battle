import { describe, expect, it } from "vitest";
import { CONFETTI, confettiDone, confettiFor, drawConfetti, makeConfetti, pieceAt } from "../../src/client/confetti";
import { mulberry32 } from "../../src/game/rng";
import html from "../../public/index.html?raw";
import css from "../../public/style.css?raw";
import { points, record } from "./pen";

const colors = { champion: "#e5484d", others: ["#3e63dd", "#f5c400"] };
const W = 390;
const H = 640;

describe("紙吹雪（優勝の画面）", () => {
  it("決まった数の紙を作る。同じ種の乱数なら同じ並び", () => {
    const a = makeConfetti(colors, mulberry32(7));
    expect(a).toHaveLength(CONFETTI.COUNT);
    expect(CONFETTI.COUNT).toBeGreaterThanOrEqual(40);
    expect(CONFETTI.COUNT).toBeLessThanOrEqual(120);
    expect(makeConfetti(colors, mulberry32(7))).toEqual(a);
  });

  it("半分ほどが優勝した人の色で、残りは白、金色、ほかの人の色", () => {
    const pieces = makeConfetti(colors, mulberry32(1));
    const champ = pieces.filter((p) => p.color === colors.champion).length / pieces.length;
    expect(champ).toBeGreaterThan(0.4);
    expect(champ).toBeLessThan(0.65);
    const allowed = new Set([colors.champion, ...colors.others, "#ffffff", "#ffd166"]);
    expect(pieces.every((p) => allowed.has(p.color))).toBe(true);
  });

  it("降り始める前と降り終わったあとは出さない。降っている間は画面の横幅の中", () => {
    for (const p of makeConfetti(colors, mulberry32(3))) {
      expect(pieceAt(p, p.delayMs - 1, W, H)).toBeNull();
      expect(pieceAt(p, p.delayMs + p.fallMs + 1, W, H)).toBeNull();
      const mid = pieceAt(p, p.delayMs + p.fallMs / 2, W, H)!;
      expect(mid.x).toBeGreaterThanOrEqual(0);
      expect(mid.x).toBeLessThanOrEqual(W);
      expect(mid.y).toBeGreaterThan(0);
      expect(mid.y).toBeLessThan(H);
    }
  });

  it("上から下へ落ちる。画面の上の外から出て、下の外へ消える", () => {
    const [p] = makeConfetti(colors, mulberry32(4));
    const ys = [0.01, 0.3, 0.6, 0.99].map((f) => pieceAt(p, p.delayMs + p.fallMs * f, W, H)!.y);
    expect([...ys].sort((x, y) => x - y)).toEqual(ys);
    expect(ys[0]).toBeLessThan(0);
    expect(ys[3]).toBeGreaterThan(H);
  });

  it("全部の紙が、決まった時間（数秒）で降り終わり、そのあとは何も描かない", () => {
    const pieces = makeConfetti(colors, mulberry32(5));
    expect(CONFETTI.TOTAL_MS).toBeGreaterThanOrEqual(3000);
    expect(CONFETTI.TOTAL_MS).toBeLessThanOrEqual(8000);
    expect(confettiDone(pieces, 0)).toBe(false);
    expect(confettiDone(pieces, CONFETTI.TOTAL_MS)).toBe(true);
    expect(Math.max(...pieces.map((p) => p.delayMs + p.fallMs))).toBeLessThanOrEqual(CONFETTI.TOTAL_MS);
    expect(record((pen) => drawConfetti(pen, pieces, CONFETTI.TOTAL_MS + 1, W, H))).toEqual([]);
  });

  it("描くのは四角の図形だけで、字は書かない。降っている紙の数だけ塗る", () => {
    const pieces = makeConfetti(colors, mulberry32(6));
    const t = CONFETTI.SPAWN_MS;
    const falling = pieces.filter((p) => pieceAt(p, t, W, H) !== null).length;
    const calls = record((pen) => drawConfetti(pen, pieces, t, W, H));
    expect(falling).toBeGreaterThan(0);
    expect(calls.filter((c) => c.name === "fill")).toHaveLength(falling);
    expect(calls.some((c) => c.name.toLowerCase().includes("text"))).toBe(false);
    // 四角の角は、どれも紙の大きさの範囲に収まる
    const maxSize = Math.max(...pieces.map((p) => p.size));
    for (const [x, y] of points(calls)) {
      expect(x).toBeGreaterThan(-maxSize * 2);
      expect(x).toBeLessThan(W + maxSize * 2);
      expect(y).toBeGreaterThan(-maxSize * 2);
      expect(y).toBeLessThan(H + maxSize * 2);
    }
  });

  it("動きを減らす設定の人には降らせない", () => {
    expect(confettiFor(colors, true, mulberry32(1))).toBeNull();
    expect(confettiFor(colors, false, mulberry32(1))).toHaveLength(CONFETTI.COUNT);
  });

  it("結果画面に紙吹雪の Canvas があり、字とボタンの後ろで、押すのをじゃましない", () => {
    expect(html).toMatch(/<section id="screen-result"[^>]*>[\s\S]*<canvas id="confetti"[\s\S]*<\/section>/);
    const rule = css.match(/#confetti\s*\{[^}]*\}/)?.[0] ?? "";
    expect(rule).toContain("pointer-events: none");
    expect(rule).toContain("z-index: 0");
    expect(css).toMatch(/#screen-result > :not\(#confetti\)\s*\{[^}]*z-index: 1/);
  });
});
