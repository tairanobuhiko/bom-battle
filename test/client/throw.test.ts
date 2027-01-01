import { describe, expect, it } from "vitest";
import { TEXT, throwLeftText } from "../../src/client/text";
import { canTapToThrow, throwHint, tileAt } from "../../src/client/throw";
import type { Bomb, Player } from "../../src/game/types";
import { CONFIG } from "../../src/shared/config";

const rect = { left: 10, top: 100, width: 24 * CONFIG.BOARD_W, height: 24 * CONFIG.BOARD_H };
const me = (alive: boolean, more: Partial<Player> = {}) => ({ id: "me", alive, throwsLeft: 3, aim: null, ...more }) as Player;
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
  it("投げる予定のマスがないときは「マスを タップ」、あるときは「もう いちど タップ」。残りの数もつける", () => {
    expect(throwHint({ players: [me(false)], bombs: [bomb("me")] }, "me", "playing")).toEqual({ kind: "ready", left: 3 });
    expect(throwHint({ players: [me(false, { aim: { x: 1, y: 2 } })], bombs: [] }, "me", "playing")).toEqual({ kind: "aimed", left: 3 });
  });

  it("投げ込んだボムが盤面にあるときは「ばくはつを まつ」", () => {
    expect(throwHint({ players: [me(false, { throwsLeft: 2 })], bombs: [bomb("me", true)] }, "me", "playing")).toEqual({ kind: "wait", left: 2 });
  });

  it("3個投げ終わったら「もう なげられない」（最後のボムが盤面にあっても）", () => {
    expect(throwHint({ players: [me(false, { throwsLeft: 0 })], bombs: [] }, "me", "playing")).toEqual({ kind: "empty", left: 0 });
    expect(throwHint({ players: [me(false, { throwsLeft: 0 })], bombs: [bomb("me", true)] }, "me", "playing")).toEqual({ kind: "empty", left: 0 });
  });

  it("生きているとき、試合中でないとき、自分がいないときは、案内を出さない", () => {
    expect(throwHint({ players: [me(true)], bombs: [] }, "me", "playing")).toBeNull();
    expect(throwHint({ players: [me(false)], bombs: [] }, "me", "roundResult")).toBeNull();
    expect(throwHint({ players: [me(false)], bombs: [] }, "other", "playing")).toBeNull();
  });

  it("マスのタップを送るのは、マスを選べるときと、投げる予定のマスがあるときだけ", () => {
    expect([canTapToThrow({ kind: "ready", left: 3 }), canTapToThrow({ kind: "aimed", left: 1 })]).toEqual([true, true]);
    expect([canTapToThrow({ kind: "wait", left: 2 }), canTapToThrow({ kind: "empty", left: 0 }), canTapToThrow(null)]).toEqual([false, false, false]);
  });

  it("案内の字は、ひらがなを多くして書く", () => {
    expect(TEXT.throwReady).toBe("うえの マスを タップしてね");
    expect(TEXT.throwAimed).toBe("あかい マスを もういちど タップ");
    expect(TEXT.throwWait).toBe("ばくはつしたら また なげられるよ");
    expect(TEXT.throwEmpty).toBe("もう なげられないよ");
    expect(throwLeftText(3)).toBe("のこり 3こ");
  });
});
