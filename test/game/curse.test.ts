import { describe, expect, it } from "vitest";
import { createRound } from "../../src/game/board";
import { CURSES, pickCurse } from "../../src/game/curses";
import { moveMs, moveMsOf } from "../../src/game/movement";
import { mulberry32 } from "../../src/game/rng";
import { tickRound } from "../../src/game/round";
import type { Curse, RoundState } from "../../src/game/types";
import { CONFIG } from "../../src/shared/config";
import { fromAscii, input } from "./helpers";

/** いつも同じ数を返す乱数 */
const fixed = (r: number) => () => r;
/** その状態が選ばれる乱数の値 */
const rFor = (kind: Curse) => (CURSES.indexOf(kind) + 0.5) / CURSES.length;
const p1 = (s: RoundState) => s.players[0];
/** p1 を、その状態にする（残りは CURSE_MS） */
function cursed(rows: string[], kind: Curse): RoundState {
  const s = fromAscii(rows);
  s.players[0].curse = { kind, remainingMs: CONFIG.CURSE_MS };
  return s;
}
const ROWS = ["##########", "#1.......#", "#.#.#.#.##", "#.......2#", "##########"];
/** p1 の足元に、ふしぎな びんを置いて、1回進める */
function drink(s: RoundState, rng: () => number): void {
  s.items.push({ x: p1(s).x, y: p1(s).y, kind: "potion" });
  tickRound(s, {}, rng);
}

describe("ふしぎな びん: 取ると、6つの状態のどれか1つになる", () => {
  it("6つの状態を、0以上1未満の数から同じ割合で選ぶ", () => {
    expect(CURSES).toEqual(["bombRush", "noBomb", "quickFuse", "slowFuse", "slowFeet", "fastFeet"]);
    expect(CURSES.map((_, i) => pickCurse((i + 0.5) / 6))).toEqual(CURSES);
    expect(pickCurse(0)).toBe("bombRush");
    expect(pickCurse(0.9999)).toBe("fastFeet");
  });

  it("取ると、乱数で選んだ状態に、CURSE_MS の間なる。アイテムは消え、取った数が1つふえる", () => {
    const s = fromAscii(ROWS);
    drink(s, fixed(rFor("slowFuse")));
    expect(p1(s).curse).toEqual({ kind: "slowFuse", remainingMs: CONFIG.CURSE_MS });
    expect(s.items).toEqual([]);
    expect(p1(s).pickups).toBe(1);
  });

  it("同じ種の乱数なら、同じ状態の並びになる（テストで再現できる）。いろいろな種で、6つとも出る", () => {
    const kinds = (seed: number) => {
      const rng = mulberry32(seed);
      const s = fromAscii(ROWS);
      return Array.from({ length: 12 }, () => (drink(s, rng), p1(s).curse?.kind));
    };
    expect(kinds(42)).toEqual(kinds(42));
    const seen = new Set<string | undefined>();
    for (let seed = 1; seed <= 10; seed++) for (const k of kinds(seed)) seen.add(k);
    expect([...seen].sort()).toEqual([...CURSES].sort());
  });

  it("状態の間にもう一度取ると、選び直し、時間も始めから数える", () => {
    const s = fromAscii(ROWS);
    p1(s).curse = { kind: "noBomb", remainingMs: 1000 };
    drink(s, fixed(rFor("fastFeet")));
    expect(p1(s).curse).toEqual({ kind: "fastFeet", remainingMs: CONFIG.CURSE_MS });
  });

  it("時間がたつと元に戻る", () => {
    const s = cursed(ROWS, "noBomb");
    for (let i = 0; i < CONFIG.CURSE_MS / CONFIG.TICK_MS - 1; i++) tickRound(s, {});
    expect(p1(s).curse?.kind).toBe("noBomb");
    tickRound(s, {});
    expect(p1(s).curse).toBeNull();
  });

  it("ラウンドが終わると元に戻る（次のラウンドは、だれも状態なしで始まる）", () => {
    expect(createRound(["a", "b", "c"], mulberry32(3)).players.map((p) => p.curse)).toEqual([null, null, null]);
  });

  it("やられると、状態は消える", () => {
    const s = cursed(ROWS, "slowFeet");
    s.blasts.push({ x: 1, y: 1, remainingMs: CONFIG.BLAST_MS });
    tickRound(s, {});
    expect(p1(s).alive).toBe(false);
    expect(p1(s).curse).toBeNull();
  });
});

describe("ボムが とまらない（bombRush）", () => {
  it("ボムボタンを押さなくても、置けるときはすぐボムを置く", () => {
    const s = cursed(ROWS, "bombRush");
    tickRound(s, {});
    expect(s.bombs.map((b) => [b.x, b.y, b.ownerId])).toEqual([[1, 1, "p1"]]);
  });

  it("置ける数の上限を守る。歩くと、足あとのように上限まで並ぶ", () => {
    const s = cursed(ROWS, "bombRush");
    p1(s).maxBombs = 3;
    for (let i = 0; i < 26; i++) tickRound(s, { p1: input("right") });
    expect(p1(s).x).toBeGreaterThanOrEqual(5);
    expect(s.bombs.map((b) => [b.x, b.y]).sort()).toEqual([[1, 1], [2, 1], [3, 1]]);
  });

  it("パンチを持っていても、勝手にはパンチしない（足元にボムを置くだけ）", () => {
    const s = cursed(ROWS, "bombRush");
    Object.assign(p1(s), { punch: true, facing: "right" });
    s.bombs.push({ x: 2, y: 1, ownerId: "p2", fuseMs: 99_999, fire: 2 });
    tickRound(s, {});
    expect(s.bombs.map((b) => [b.x, b.y, !!b.flight]).sort()).toEqual([[1, 1, false], [2, 1, false]]);
  });
});

describe("ボムが おけない（noBomb）", () => {
  it("ボムボタンを押しても置けない", () => {
    const s = cursed(ROWS, "noBomb");
    tickRound(s, { p1: input(null, true) });
    expect(s.bombs).toEqual([]);
  });

  it("パンチは、今までどおり使える（置くのではなく、飛ばすため）", () => {
    const s = cursed(ROWS, "noBomb");
    Object.assign(p1(s), { punch: true, facing: "right" });
    s.bombs.push({ x: 2, y: 1, ownerId: "p2", fuseMs: 99_999, fire: 2 });
    tickRound(s, { p1: input(null, true) });
    expect(s.bombs).toHaveLength(1);
    expect(s.bombs[0].flight).toBeDefined();
  });
});

describe("ボムが すぐ ばくはつ（quickFuse）、ボムが ゆっくり ばくはつ（slowFuse）", () => {
  it("その間に置いたボムは、爆発までが QUICK_FUSE_MS、SLOW_FUSE_MS になる", () => {
    for (const [kind, fuse] of [["quickFuse", CONFIG.QUICK_FUSE_MS], ["slowFuse", CONFIG.SLOW_FUSE_MS]] as const) {
      const s = cursed(ROWS, kind);
      tickRound(s, { p1: input(null, true) });
      expect(s.bombs[0].fuseMs, kind).toBe(fuse - CONFIG.TICK_MS);
    }
  });

  it("状態になる前に置いたボムは、変わらない。状態が終わったあとに置くボムは、普通に戻る", () => {
    const s = fromAscii(["##########", "#o1......#", "#.#.#.#.##", "#.......2#", "##########"]);
    p1(s).curse = { kind: "quickFuse", remainingMs: CONFIG.TICK_MS };
    p1(s).maxBombs = 2;
    tickRound(s, {});
    expect(p1(s).curse).toBeNull();
    tickRound(s, { p1: input(null, true) });
    expect(s.bombs.map((b) => b.fuseMs)).toEqual([CONFIG.FUSE_MS - 2 * CONFIG.TICK_MS, CONFIG.FUSE_MS - CONFIG.TICK_MS]);
  });
});

describe("あしが おそい（slowFeet）、あしが はやい（fastFeet）", () => {
  it("その間は、くつやスピードダウンに関係なく、決まった速さになる。ほかの状態や、状態なしのときは、今までの速さ", () => {
    const c = (kind: Curse) => ({ kind, remainingMs: 1000 });
    expect(moveMsOf({ speedLevel: 3, curse: c("slowFeet") })).toBe(CONFIG.SLOW_FEET_MOVE_MS);
    expect(moveMsOf({ speedLevel: -1, curse: c("fastFeet") })).toBe(CONFIG.FAST_FEET_MOVE_MS);
    expect(moveMsOf({ speedLevel: 2, curse: c("noBomb") })).toBe(moveMs(2));
    expect(moveMsOf({ speedLevel: 1, curse: null })).toBe(moveMs(1));
  });

  it("動きの処理も、その速さを使う（1マス進むまでの回数が変わる）", () => {
    const ticksToNextTile = (kind: Curse | null) => {
      const s = fromAscii(ROWS);
      p1(s).speedLevel = -1;
      p1(s).curse = kind && { kind, remainingMs: CONFIG.CURSE_MS };
      let n = 0;
      while (p1(s).x === 1 && n < 50) (tickRound(s, { p1: input("right") }), n++);
      return n;
    };
    expect(ticksToNextTile("fastFeet")).toBe(1 + Math.ceil(CONFIG.FAST_FEET_MOVE_MS / CONFIG.TICK_MS));
    expect(ticksToNextTile(null)).toBe(1 + Math.ceil(moveMs(-1) / CONFIG.TICK_MS));
    expect(ticksToNextTile("slowFeet")).toBe(1 + Math.ceil(CONFIG.SLOW_FEET_MOVE_MS / CONFIG.TICK_MS));
  });
});

describe("数値", () => {
  it("続く時間10秒、すぐ ばくはつ1.2秒、ゆっくり ばくはつ5秒、おそい1マス0.4秒、はやい1マス0.13秒。出やすさは重み1", () => {
    expect([CONFIG.CURSE_MS, CONFIG.QUICK_FUSE_MS, CONFIG.SLOW_FUSE_MS, CONFIG.SLOW_FEET_MOVE_MS, CONFIG.FAST_FEET_MOVE_MS]).toEqual([
      10_000, 1_200, 5_000, 400, 130,
    ]);
    expect(CONFIG.ITEM_WEIGHTS.potion).toBe(1);
  });
});
