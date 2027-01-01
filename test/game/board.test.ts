import { describe, expect, it } from "vitest";
import { createRound, pickItemKind } from "../../src/game/board";
import { mulberry32 } from "../../src/game/rng";
import type { RoundState } from "../../src/game/types";
import { CONFIG } from "../../src/shared/config";

const at = (s: RoundState, x: number, y: number) => s.tiles[y * s.width + x];
const never = () => 0.99; // ブロックもアイテムも置かない
const always = () => 0; // 置けるマスすべてにブロックと bomb のアイテム

describe("盤面の生成", () => {
  it("横15マス、縦13マスで、外周は壁", () => {
    const s = createRound(["a", "b"], never);
    expect([s.width, s.height, s.tiles.length]).toEqual([15, 13, 195]);
    for (let x = 0; x < 15; x++) expect([at(s, x, 0), at(s, x, 12)]).toEqual(["wall", "wall"]);
    for (let y = 0; y < 13; y++) expect([at(s, 0, y), at(s, 14, y)]).toEqual(["wall", "wall"]);
  });

  it("内側の偶数・偶数のマスは柱", () => {
    const s = createRound(["a", "b"], never);
    expect([at(s, 2, 2), at(s, 12, 10), at(s, 1, 1), at(s, 3, 2)]).toEqual(["wall", "wall", "floor", "floor"]);
  });

  it("4人は内側の四すみから始まり、最初の値を持つ", () => {
    const s = createRound(["a", "b", "c", "d"], never);
    expect(s.players.map((p) => [p.id, p.slot, p.x, p.y])).toEqual([
      ["a", 0, 1, 1], ["b", 1, 13, 1], ["c", 2, 1, 11], ["d", 3, 13, 11],
    ]);
    expect(s.players[0]).toMatchObject({ alive: true, move: null, maxBombs: 1, fire: 2, speedLevel: 0, wallPass: false, kick: false, punch: false, pierce: false, remote: false, facing: "down", pickups: 0, throwsLeft: 3, aim: null, curse: null });
  });

  it("2人でも四すみ全部のスタート位置と隣の2マスは空いている", () => {
    const s = createRound(["a", "b"], always);
    const safe = [[1, 1], [2, 1], [1, 2], [13, 1], [12, 1], [13, 2], [1, 11], [2, 11], [1, 10], [13, 11], [12, 11], [13, 10]];
    for (const [x, y] of safe) expect(at(s, x, y)).toBe("floor");
  });

  it("残りの床はブロックになり、ブロックの下にアイテムが隠れる", () => {
    const s = createRound(["a", "b"], always);
    expect(s.tiles.filter((t) => t === "block").length).toBe(101); // 内側143 - 柱30 - 空けるマス12
    expect(Object.keys(s.hiddenItems).length).toBe(101);
    expect(Object.values(s.hiddenItems).every((k) => k === "bomb")).toBe(true);
    expect(s.items).toEqual([]);
  });

  it("アイテムの種類は重みで選ぶ。最初からある3つは重み3、あとから足したものは重み1、貫通とリモコンは重み0.5", () => {
    const middles = [1.5, 4.5, 7.5, 9.5, 10.5, 11.5, 12.5, 13.5, 14.25, 14.75, 15.5].map((v) => v / 16);
    expect(middles.map(pickItemKind)).toEqual([
      "bomb", "fire", "speed", "fullFire", "speedDown", "wallPass", "kick", "punch", "pierce", "remote", "potion",
    ]);
    expect(CONFIG.ITEM_WEIGHTS).toEqual({
      bomb: 3, fire: 3, speed: 3, fullFire: 1, speedDown: 1, wallPass: 1, kick: 1, punch: 1, pierce: 0.5, remote: 0.5, potion: 1,
    });
  });

  it("盤面には11種類のアイテムが隠れる", () => {
    const kinds = new Set<string>();
    for (let seed = 1; seed <= 20; seed++) {
      for (const k of Object.values(createRound(["a", "b"], mulberry32(seed)).hiddenItems)) kinds.add(k);
    }
    expect([...kinds].sort()).toEqual([
      "bomb", "fire", "fullFire", "kick", "pierce", "potion", "punch", "remote", "speed", "speedDown", "wallPass",
    ]);
  });

  it("同じ種の乱数なら同じ盤面になる", () => {
    expect(createRound(["a", "b"], mulberry32(7)).tiles).toEqual(createRound(["a", "b"], mulberry32(7)).tiles);
  });
});
