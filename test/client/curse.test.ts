import { describe, expect, it } from "vitest";
import { curseHint } from "../../src/client/curse";
import { curseText, TEXT } from "../../src/client/text";
import type { Player } from "../../src/game/types";
import html from "../../public/index.html?raw";

const me = (alive: boolean, curse: Player["curse"]) => ({ id: "me", alive, curse }) as Player;

describe("自分の状態の字（なぞる場所の下の方に出す）", () => {
  it("生きていて状態のときは、状態と残りの秒（切り上げ）を返す", () => {
    expect(curseHint({ players: [me(true, { kind: "slowFeet", remainingMs: 7001 })] }, "me", "playing")).toEqual({ kind: "slowFeet", seconds: 8 });
    expect(curseHint({ players: [me(true, { kind: "slowFeet", remainingMs: 50 })] }, "me", "playing")).toEqual({ kind: "slowFeet", seconds: 1 });
  });

  it("状態でないとき、やられたとき、試合中でないとき、自分がいないときは、出さない", () => {
    expect(curseHint({ players: [me(true, null)] }, "me", "playing")).toBeNull();
    expect(curseHint({ players: [me(false, { kind: "noBomb", remainingMs: 5000 })] }, "me", "playing")).toBeNull();
    expect(curseHint({ players: [me(true, { kind: "noBomb", remainingMs: 5000 })] }, "me", "roundResult")).toBeNull();
    expect(curseHint({ players: [me(true, { kind: "noBomb", remainingMs: 5000 })] }, "other", "playing")).toBeNull();
  });

  it("状態の名前は、小学生にも分かるひらがなにする。字は「名前」と「のこり ○びょう」の2行", () => {
    expect(TEXT.curses).toEqual({
      bombRush: "ボムが とまらない",
      noBomb: "ボムが おけない",
      quickFuse: "ボムが すぐ ばくはつ",
      slowFuse: "ボムが ゆっくり ばくはつ",
      slowFeet: "あしが おそい",
      fastFeet: "あしが はやい",
    });
    expect(curseText("fastFeet", 8)).toBe("あしが はやい\nのこり 8びょう");
  });

  it("なぞる場所に、状態の字の場所があり、始めは隠れている", () => {
    const controls = html.match(/<div id="controls">[\s\S]*?<\/div>\s*<div id="outmsg"/)?.[0] ?? "";
    expect(controls).toMatch(/<div id="cursemsg" hidden><\/div>/);
  });
});
