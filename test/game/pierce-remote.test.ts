import { describe, expect, it } from "vitest";
import { hasRemoteBombs, placeBombs, updateBombs } from "../../src/game/bombs";
import { tickRound } from "../../src/game/round";
import type { RoundState } from "../../src/game/types";
import { CONFIG } from "../../src/shared/config";
import { fromAscii, input } from "./helpers";

const TAP = { p1: input(null, true) };
const BOOM = { p1: input(null, false, true) };
const bombAt = (s: RoundState) => s.bombs.map((b) => `${b.x},${b.y}`);
const blastAt = (s: RoundState) => s.blasts.map((b) => `${b.x},${b.y}`).sort();
const tileAt = (s: RoundState, x: number, y: number) => s.tiles[y * s.width + x];
/** 横1列の盤（上下は外枠）。1つ目のボムを貫通ボムにして、火力を fire にする */
const pierceRow = (row: string, fire: number) => {
  const s = fromAscii(["#".repeat(row.length), row, "#".repeat(row.length)]);
  Object.assign(s.bombs[0], { pierce: true, fire, fuseMs: CONFIG.TICK_MS });
  return s;
};

describe("貫通ボム", () => {
  it("爆風が、届く長さの中のブロックをすべて壊す。柱と外枠では止まる", () => {
    const s = pierceRow("#oBB.B#B#", 8);
    updateBombs(s);
    expect([2, 3, 5].map((x) => tileAt(s, x, 1))).toEqual(["floor", "floor", "floor"]);
    // 6 の柱で止まるので、その向こうのブロックは残る
    expect(tileAt(s, 7, 1)).toBe("block");
    expect(blastAt(s)).toEqual(["1,1", "2,1", "3,1", "4,1", "5,1"]);
  });

  it("壊したブロックに隠れていたアイテムは、すべて出てきて、その爆風では消えない", () => {
    const s = pierceRow("#oBB#", 3);
    s.hiddenItems[1 * 5 + 2] = "fire";
    s.hiddenItems[1 * 5 + 3] = "speed";
    updateBombs(s);
    expect(s.items).toEqual([
      { x: 2, y: 1, kind: "fire" },
      { x: 3, y: 1, kind: "speed" },
    ]);
  });

  it("ブロックの向こうのボムにも、連鎖して爆発させる", () => {
    const s = pierceRow("#oB.o#", 3);
    updateBombs(s);
    expect(s.bombs).toEqual([]);
  });

  it("貫通ボムを持っている人が置いたボムは、貫通ボムになる。持っていない人のボムはならない", () => {
    const s = fromAscii(["#####", "#1.2#", "#####"]);
    s.players[0].pierce = true;
    placeBombs(s, { p1: input(null, true), p2: input(null, true) });
    expect(s.bombs.map((b) => [b.ownerId, !!b.pierce])).toEqual([
      ["p1", true],
      ["p2", false],
    ]);
  });
});

describe("リモコンボム", () => {
  it("リモコンボムを持っている人が置いたボムは、時間では爆発しない", () => {
    const s = fromAscii(["#####", "#1.2#", "#####"]);
    s.players[0].remote = true;
    placeBombs(s, TAP);
    expect(s.bombs[0].remote).toBe(true);
    for (let i = 0; i < (CONFIG.FUSE_MS / CONFIG.TICK_MS) * 2; i++) updateBombs(s);
    expect(bombAt(s)).toEqual(["1,1"]);
    expect(s.blasts).toEqual([]);
  });

  it("爆発の操作で、自分のリモコンボムが全部いっしょに爆発する。ほかの人のリモコンボムと、普通のボムは爆発しない", () => {
    const s = fromAscii(["#######", "#o...o#", "#.....#", "#..1..#", "#.....#", "#o.2.o#", "#######"]);
    // 並びは (1,1) (5,1) (1,5) (5,5)
    Object.assign(s.bombs[0], { remote: true });
    Object.assign(s.bombs[1], { remote: true });
    Object.assign(s.bombs[2], { remote: true, ownerId: "p2" });
    tickRound(s, BOOM);
    expect(bombAt(s)).toEqual(["1,5", "5,5"]);
    expect(blastAt(s)).toContain("3,1");
  });

  it("ほかのボムの爆風に当たると、連鎖して爆発する", () => {
    const s = fromAscii(["#######", "#o.o..#", "#######"]);
    Object.assign(s.bombs[0], { fuseMs: CONFIG.TICK_MS });
    Object.assign(s.bombs[1], { remote: true, ownerId: "p2" });
    updateBombs(s);
    expect(s.bombs).toEqual([]);
  });

  it("置いた人がやられると、残ったリモコンボムは、その時から2.5秒（FUSE_MS）で爆発する", () => {
    const s = fromAscii(["#########", "#1.o...2#", "#.......#", "#......3#", "#########"]);
    Object.assign(s.bombs[0], { remote: true });
    s.blasts.push({ x: 1, y: 1, remainingMs: CONFIG.BLAST_MS });
    tickRound(s, {});
    expect(s.players[0].alive).toBe(false);
    expect(s.bombs[0].remote).toBeFalsy();
    expect(s.bombs[0].fuseMs).toBe(CONFIG.FUSE_MS);
    const ticks = CONFIG.FUSE_MS / CONFIG.TICK_MS;
    for (let i = 0; i < ticks - 1; i++) tickRound(s, {});
    expect(bombAt(s)).toEqual(["3,1"]);
    tickRound(s, {});
    expect(s.bombs).toEqual([]);
  });

  it("リモコンボムを置いてから貫通に入れ替わっても、置いてあるリモコンボムは爆発の操作で爆発する。そのあと置くボムは貫通ボム", () => {
    const s = fromAscii(["#########", "#1.t....#", "#.......#", "#......2#", "#########"]);
    Object.assign(s.players[0], { remote: true, maxBombs: 2 });
    tickRound(s, TAP);
    // 右へ歩いて貫通を取り、立ち止まる
    for (let i = 0; i < 20; i++) tickRound(s, { p1: input("right") });
    for (let i = 0; i < 10; i++) tickRound(s, {});
    const x = s.players[0].x;
    expect(x).toBeGreaterThanOrEqual(4);
    expect(s.players[0]).toMatchObject({ move: null, pierce: true, remote: false });
    expect(hasRemoteBombs(s.bombs, "p1")).toBe(true);
    tickRound(s, TAP);
    expect(s.bombs.map((b) => [`${b.x},${b.y}`, !!b.remote, !!b.pierce])).toEqual([
      ["1,1", true, false],
      [`${x},1`, false, true],
    ]);
    tickRound(s, BOOM);
    expect(bombAt(s)).toEqual([`${x},1`]);
  });

  it("爆発のボタンを出すかどうか: その人のリモコンボムが盤面にあるときだけ true", () => {
    const s = fromAscii(["#######", "#o.o..#", "#######"]);
    expect(hasRemoteBombs(s.bombs, "p1")).toBe(false);
    Object.assign(s.bombs[1], { remote: true });
    expect(hasRemoteBombs(s.bombs, "p1")).toBe(true);
    expect(hasRemoteBombs(s.bombs, "p2")).toBe(false);
  });
});
