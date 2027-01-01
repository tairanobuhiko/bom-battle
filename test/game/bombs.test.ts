import { describe, expect, it } from "vitest";
import { placeBombs, updateBombs } from "../../src/game/bombs";
import type { RoundState } from "../../src/game/types";
import { fromAscii, input } from "./helpers";

const OPEN = ["#######", "#.....#", "#.....#", "#..o..#", "#.....#", "#.....#", "#######"];
const tiles = (s: RoundState) => s.blasts.map((b) => `${b.x},${b.y}`).sort();
const updateN = (s: RoundState, n: number) => {
  for (let i = 0; i < n; i++) updateBombs(s);
};

describe("ボムと爆発", () => {
  it("壁抜けでブロックの中にいるときは、ボムを置けない", () => {
    const s = fromAscii(["#####", "#1..#", "#####"]);
    s.tiles[1 * 5 + 1] = "block";
    s.players[0].wallPass = true;
    placeBombs(s, { p1: input(null, true) });
    expect(s.bombs).toEqual([]);
  });

  it("2.5秒（50回目の更新）で爆発し、火力2なら十字に9マス", () => {
    const s = fromAscii(OPEN);
    updateN(s, 49);
    expect(s.blasts).toEqual([]);
    updateN(s, 1);
    expect(tiles(s)).toEqual(["1,3", "2,3", "3,1", "3,2", "3,3", "3,4", "3,5", "4,3", "5,3"].sort());
    expect(s.bombs).toEqual([]);
  });

  it("爆風は壁で止まり、ブロックは壊してそこで止まる", () => {
    const s = fromAscii(["#######", "#o.B..#", "#######"]);
    s.bombs[0].fire = 4;
    updateN(s, 50);
    expect(tiles(s)).toEqual(["1,1", "2,1", "3,1"]);
    expect(s.tiles[1 * 7 + 3]).toBe("floor");
  });

  it("壊したブロックの下のアイテムが出て、その爆風では消えない", () => {
    const s = fromAscii(["######", "#o.B.#", "######"]);
    s.hiddenItems[1 * 6 + 3] = "fire";
    updateN(s, 50);
    expect(s.items).toEqual([{ x: 3, y: 1, kind: "fire" }]);
    expect(s.hiddenItems).toEqual({});
  });

  it("床に出ているアイテムは爆風で消え、爆風はその先へ伸びる", () => {
    const s = fromAscii(["######", "#o.f.#", "######"]);
    s.bombs[0].fire = 3;
    updateN(s, 50);
    expect(s.items).toEqual([]);
    expect(tiles(s)).toEqual(["1,1", "2,1", "3,1", "4,1"]);
  });

  it("爆風が別のボムに当たると、同じ更新で爆発する", () => {
    const s = fromAscii(["#######", "#o.o..#", "#######"]);
    s.bombs[1].fuseMs = 9999;
    updateN(s, 50);
    expect(s.bombs).toEqual([]);
    expect(tiles(s)).toContain("5,1");
  });

  it("爆風は 0.5秒残り、10回目の更新で消える", () => {
    const s = fromAscii(OPEN);
    updateN(s, 50);
    updateN(s, 9);
    expect(s.blasts.length).toBe(9);
    updateN(s, 1);
    expect(s.blasts).toEqual([]);
  });

  it("残っている爆風の上に置いたボムは、次の更新で爆発する", () => {
    const s = fromAscii(OPEN);
    updateN(s, 50);
    s.bombs.push({ x: 3, y: 1, ownerId: "p1", fuseMs: 2500, fire: 1 });
    updateN(s, 1);
    expect(s.bombs).toEqual([]);
  });

  it("置ける数は maxBombs まで。同じマスには1個だけ", () => {
    const s = fromAscii(["#####", "#1..#", "#####"]);
    placeBombs(s, { p1: input(null, true) });
    placeBombs(s, { p1: input(null, true) });
    expect(s.bombs.length).toBe(1);
    s.players[0].maxBombs = 2;
    placeBombs(s, { p1: input(null, true) });
    expect(s.bombs.length).toBe(1);
  });

  it("火力は置いたときの値を使う", () => {
    const s = fromAscii(["#######", "#1....#", "#######"]);
    placeBombs(s, { p1: input(null, true) });
    s.players[0].fire = 5;
    updateN(s, 50);
    expect(tiles(s)).toEqual(["1,1", "2,1", "3,1"]);
  });

  it("爆発したら、また置ける", () => {
    const s = fromAscii(["#####", "#1..#", "#####"]);
    placeBombs(s, { p1: input(null, true) });
    updateN(s, 60);
    placeBombs(s, { p1: input(null, true) });
    expect(s.bombs.length).toBe(1);
  });
});
