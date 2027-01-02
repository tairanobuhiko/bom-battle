import { describe, expect, it } from "vitest";
import { createRound } from "../../src/game/board";
import { createMatch, removeFromMatch, tickMatch } from "../../src/game/match";
import { tickRound } from "../../src/game/round";
import type { RoundState } from "../../src/game/types";
import { CONFIG } from "../../src/shared/config";
import { fromAscii, input } from "./helpers";

const blastOn = (s: RoundState, x: number, y: number) => s.blasts.push({ x, y, remainingMs: 500 });
const at = (s: RoundState) => s.items.map((it) => `${it.x},${it.y},${it.kind}`).sort();

describe("取ったアイテムの記録", () => {
  it("取ったアイテムを、取った順に覚える。上限で強さが変わらないときと、取ると損なアイテムも覚える", () => {
    const s = fromAscii(["#######", "#1fdP.#", "#.....#", "#2....#", "#######"]);
    s.players[0].fire = CONFIG.MAX_FIRE;
    for (let i = 0; i < 40; i++) tickRound(s, { p1: input("right") });
    expect(s.players[0].collected).toEqual(["fire", "speedDown", "potion"]);
  });

  it("ラウンドの始めは、だれも何も持っていない（次のラウンドに持ち越さない）", () => {
    const s = createRound(["a", "b", "c"], () => 0.5);
    expect(s.players.map((p) => p.collected)).toEqual([[], [], []]);
  });
});

describe("やられたキャラのアイテムを散らばらせる", () => {
  it("やられると、取ったアイテムが全部、床に出て、持ち物は空になる", () => {
    const s = fromAscii(["#######", "#1....#", "#.....#", "#....2#", "#######"]);
    s.players[0].collected = ["bomb", "fullFire", "speedDown", "potion"];
    blastOn(s, 1, 1);
    tickRound(s, {});
    expect(s.players[0].alive).toBe(false);
    expect(s.items.map((it) => it.kind).sort()).toEqual(["bomb", "fullFire", "potion", "speedDown"]);
    expect(s.players[0].collected).toEqual([]);
  });

  it("出すのは空いている床だけ。足りないときは、置けた分だけにする", () => {
    // 空いている床は (1,2) だけ。ほかは壁、ブロック、ボム、アイテム、生きている人、爆風
    const s = fromAscii(["#######", "#1Bof2#", "#.#.###", "#######"]);
    s.players[0].collected = ["bomb", "speed", "kick"];
    blastOn(s, 1, 1);
    blastOn(s, 3, 2);
    tickRound(s, {});
    expect(at(s)).toEqual(["1,2,bomb", "4,1,fire"]);
  });

  it("場所は乱数で決まる。同じ乱数なら、同じ場所に出る", () => {
    const make = () => {
      const s = fromAscii(["#######", "#1....#", "#.....#", "#....2#", "#######"]);
      s.players[0].collected = ["bomb", "fire"];
      blastOn(s, 1, 1);
      return s;
    };
    // 空いている床は、左上から順に (2,1) … (4,3) の13マス
    const low = make();
    tickRound(low, {}, () => 0);
    expect(at(low)).toEqual(["2,1,bomb", "3,1,fire"]);
    const high = make();
    tickRound(high, {}, () => 0.99);
    expect(at(high)).toEqual(["3,3,fire", "4,3,bomb"]);
    const again = make();
    tickRound(again, {}, () => 0.99);
    expect(at(again)).toEqual(at(high));
  });

  it("同じ更新で2人やられたら、2人分とも、ちがうマスに出る", () => {
    const s = fromAscii(["#######", "#1...2#", "#.....#", "#3....#", "#######"]);
    s.players[0].collected = ["bomb", "fire"];
    s.players[1].collected = ["kick", "punch"];
    blastOn(s, 1, 1);
    blastOn(s, 5, 1);
    tickRound(s, {});
    expect(s.items.map((it) => it.kind).sort()).toEqual(["bomb", "fire", "kick", "punch"]);
    expect(new Set(s.items.map((it) => `${it.x},${it.y}`)).size).toBe(4);
  });

  it("生き残っている人が、散らばったアイテムを取れる", () => {
    // 空いている床は (3,1) だけ。2 が左へ歩いて取る（3 がいるので、ラウンドは続く）
    const s = fromAscii(["#######", "#1B.2B#", "#####3#"]);
    s.players[0].collected = ["fire"];
    blastOn(s, 1, 1);
    tickRound(s, {});
    expect(at(s)).toEqual(["3,1,fire"]);
    for (let i = 0; i < 20; i++) tickRound(s, { p2: input("left") });
    expect(s.players[1]).toMatchObject({ fire: CONFIG.START_FIRE + 1, pickups: 1, collected: ["fire"] });
  });
});

describe("試合の途中で抜けた人のアイテム", () => {
  // 0.99 ならブロックのない盤面になる
  const rng = () => 0.99;

  it("ラウンドの途中で抜けると、取ったアイテムが床に出る", () => {
    const m = createMatch(["a", "b", "c"], rng);
    m.round.players[2].collected = ["kick", "remote"];
    removeFromMatch(m, "c", rng);
    expect(m.round.items.map((it) => it.kind).sort()).toEqual(["kick", "remote"]);
    expect(m.round.players[2].collected).toEqual([]);
  });

  it("結果を出している間に抜けたときは、出さない", () => {
    const m = createMatch(["a", "b", "c"], rng);
    m.round.players[1].alive = false;
    m.round.players[2].alive = false;
    tickMatch(m, {}, rng);
    expect(m.phase).toBe("roundResult");
    m.round.players[0].collected = ["kick"];
    removeFromMatch(m, "a", rng);
    expect(m.round.items).toEqual([]);
  });
});
