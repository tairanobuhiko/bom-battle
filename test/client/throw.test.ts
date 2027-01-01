import { describe, expect, it } from "vitest";
import { throwHint, tileAt } from "../../src/client/throw";
import type { Bomb, Player } from "../../src/game/types";
import { CONFIG } from "../../src/shared/config";

const rect = { left: 10, top: 100, width: 24 * CONFIG.BOARD_W, height: 24 * CONFIG.BOARD_H };
const me = (alive: boolean) => ({ id: "me", alive }) as Player;
const bomb = (ownerId: string, thrown?: boolean): Bomb => ({ x: 1, y: 1, ownerId, fuseMs: 1000, fire: 2, ...(thrown ? { thrown } : {}) });

describe("盤面のタップで、ボムを投げ込むマスを決める", () => {
  it("タップした位置から、盤面のマスを出す（1マス24px）", () => {
    expect(tileAt(10, 100, rect)).toEqual({ x: 0, y: 0 });
    expect(tileAt(10 + 24 * 3 + 5, 100 + 24 * 2 + 23, rect)).toEqual({ x: 3, y: 2 });
    expect(tileAt(10 + rect.width - 1, 100 + rect.height - 1, rect)).toEqual({ x: CONFIG.BOARD_W - 1, y: CONFIG.BOARD_H - 1 });
  });

  it("盤面の外をタップしたときは、マスを出さない", () => {
    expect(tileAt(9, 100, rect)).toBeNull();
    expect(tileAt(10 + rect.width, 100, rect)).toBeNull();
    expect(tileAt(10, 100 + rect.height, rect)).toBeNull();
  });
});

describe("やられた人の画面の案内", () => {
  it("試合中にやられていて、投げ込んだボムが盤面にないときは「なげられる」", () => {
    expect(throwHint({ players: [me(false)], bombs: [bomb("me")] }, "me", "playing")).toBe("ready");
  });

  it("投げ込んだボムが盤面にあるときは「ばくはつを まつ」", () => {
    expect(throwHint({ players: [me(false)], bombs: [bomb("me", true)] }, "me", "playing")).toBe("wait");
  });

  it("生きているとき、試合中でないとき、自分がいないときは、案内を出さない", () => {
    expect(throwHint({ players: [me(true)], bombs: [] }, "me", "playing")).toBeNull();
    expect(throwHint({ players: [me(false)], bombs: [] }, "me", "roundResult")).toBeNull();
    expect(throwHint({ players: [me(false)], bombs: [] }, "other", "playing")).toBeNull();
  });

  it("案内の字は、ひらがなを多くして書く", async () => {
    const { TEXT } = await import("../../src/client/text");
    expect(TEXT.throwReady).toBe("うえの マスを タップして ボムを なげよう");
    expect(TEXT.throwWait).toBe("ボムが ばくはつしたら また なげられるよ");
  });
});
