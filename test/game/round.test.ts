import { describe, expect, it } from "vitest";
import { createRound } from "../../src/game/board";
import { tickRound, toPublicRound } from "../../src/game/round";
import type { RoundState } from "../../src/game/types";
import { CONFIG } from "../../src/shared/config";
import { fromAscii, input } from "./helpers";

const center = (s: RoundState) => {
  Object.assign(s.players[0], { x: 7, y: 6 });
  Object.assign(s.players[1], { x: 7, y: 6 });
};

describe("ラウンドの進行", () => {
  it("爆風のマスにいるとやられ、残った1人が勝つ", () => {
    const s = fromAscii(["#######", "#1.2..#", "#######"]);
    s.blasts.push({ x: 3, y: 1, remainingMs: 500 });
    tickRound(s, {});
    expect(s.players.map((p) => p.alive)).toEqual([true, false]);
    expect(s.result).toEqual({ kind: "win", winnerId: "p1" });
  });

  it("残った全員が同じ更新でやられたら引き分け", () => {
    const s = fromAscii(["#####", "#1.2#", "#####"]);
    s.blasts.push({ x: 1, y: 1, remainingMs: 500 }, { x: 3, y: 1, remainingMs: 500 });
    tickRound(s, {});
    expect(s.result).toEqual({ kind: "draw" });
  });

  it("アイテムを取ると強くなり、上限を超えない", () => {
    const s = fromAscii(["#######", "#1ffbs#", "#.....#", "#2....#", "#######"]);
    s.players[0].fire = 5;
    for (let i = 0; i < 30; i++) tickRound(s, { p1: input("right") });
    expect(s.players[0]).toMatchObject({ fire: 6, maxBombs: 2, speedLevel: 1 });
    expect(s.items).toEqual([]);
  });

  it("フルファイアーを取ると、火力がすぐ最大になる", () => {
    const s = fromAscii(["#####", "#1F.#", "#2..#", "#####"]);
    for (let i = 0; i < 10; i++) tickRound(s, { p1: input("right") });
    expect(s.players[0].fire).toBe(CONFIG.MAX_FIRE);
  });

  it("スピードダウンを取るたびに1段階遅くなり、始めより1段階遅いところで止まる", () => {
    const s = fromAscii(["#######", "#1ddd.#", "#2....#", "#######"]);
    s.players[0].speedLevel = 1;
    for (let i = 0; i < 40; i++) tickRound(s, { p1: input("right") });
    expect(s.items).toEqual([]);
    expect(CONFIG.MIN_SPEED_LEVEL).toBe(-1);
    expect(s.players[0].speedLevel).toBe(-1);
  });

  it("壁抜けを取ると、そのラウンドの間、壊せるブロックを通り抜けられる", () => {
    const s = fromAscii(["#######", "#1wBB.#", "#2....#", "#######"]);
    for (let i = 0; i < 40; i++) tickRound(s, { p1: input("right") });
    expect(s.players[0]).toMatchObject({ wallPass: true, x: 5 });
  });

  it("キックとパンチを取ると、そのラウンドの間使える", () => {
    const s = fromAscii(["######", "#1kp.#", "#2...#", "######"]);
    for (let i = 0; i < 20; i++) tickRound(s, { p1: input("right") });
    expect(s.players[0]).toMatchObject({ kick: true, punch: true, pickups: 2 });
  });

  it("貫通ボムとリモコンボムは、どちらか1つだけ持てる。貫通のあとにリモコンを取ると、リモコンに入れ替わる", () => {
    const s = fromAscii(["######", "#1tr.#", "#2...#", "######"]);
    for (let i = 0; i < 6; i++) tickRound(s, { p1: input("right") });
    expect(s.players[0]).toMatchObject({ pierce: true, remote: false, pickups: 1 });
    for (let i = 0; i < 14; i++) tickRound(s, { p1: input("right") });
    expect(s.players[0]).toMatchObject({ pierce: false, remote: true, pickups: 2 });
  });

  it("リモコンのあとに貫通を取ると、貫通に入れ替わる", () => {
    const s = fromAscii(["######", "#1rt.#", "#2...#", "######"]);
    for (let i = 0; i < 20; i++) tickRound(s, { p1: input("right") });
    expect(s.players[0]).toMatchObject({ pierce: true, remote: false, pickups: 2 });
  });

  it("どのアイテムを取っても、取った数（pickups）が1ずつ増える", () => {
    const s = fromAscii(["########", "#1bfsFd#", "#2.....#", "########"]);
    for (let i = 0; i < 60; i++) tickRound(s, { p1: input("right") });
    expect(s.items).toEqual([]);
    expect(s.players[0].pickups).toBe(5);
  });

  it("壁抜けでブロックの中にいても、そのブロックに爆風が届けばやられる", () => {
    const s = fromAscii(["#######", "#o.1..#", "#2....#", "#######"]);
    s.tiles[1 * 7 + 3] = "block";
    s.players[0].wallPass = true;
    s.bombs[0].fuseMs = CONFIG.TICK_MS;
    tickRound(s, {});
    expect(s.players[0].alive).toBe(false);
  });

  it("2分で外側1周が壁になる", () => {
    const s = createRound(["a", "b"], () => 0.99);
    center(s);
    s.elapsedMs = CONFIG.ROUND_MS - CONFIG.TICK_MS;
    tickRound(s, {});
    expect(s.ringsClosed).toBe(1);
    expect(s.tiles[1 * 15 + 1]).toBe("wall");
    expect(s.result).toBeNull();
  });

  it("閉じた周にいた人はやられる", () => {
    const s = createRound(["a", "b"], () => 0.99);
    Object.assign(s.players[1], { x: 7, y: 6 });
    s.elapsedMs = CONFIG.ROUND_MS - CONFIG.TICK_MS;
    tickRound(s, {});
    expect(s.result).toEqual({ kind: "win", winnerId: "b" });
  });

  it("3分たっても決まらなければ引き分け", () => {
    const s = createRound(["a", "b"], () => 0.99);
    center(s);
    s.elapsedMs = CONFIG.DRAW_MS - CONFIG.TICK_MS;
    tickRound(s, {});
    expect(s.ringsClosed).toBe(5);
    expect(s.result).toEqual({ kind: "draw" });
  });

  it("結果が決まったら、それ以上進めない", () => {
    const s = fromAscii(["#####", "#1.2#", "#####"]);
    s.result = { kind: "draw" };
    tickRound(s, { p1: input("right") });
    expect(s.players[0].move).toBeNull();
  });

  it("送る状態には隠れたアイテムを入れず、点滅する周を入れる", () => {
    const s = createRound(["a", "b"], () => 0);
    const pub = toPublicRound(s);
    expect("hiddenItems" in pub).toBe(false);
    expect(pub.warningRing).toBeNull();
  });
});
