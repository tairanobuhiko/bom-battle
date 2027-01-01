import { describe, expect, it } from "vitest";
import { backoffMs, championText, formatTime, hudTimer, parseRoomPath, roundResultText } from "../../src/client/text";

describe("表示用の小さな関数", () => {
  it("残り時間は秒を切り上げて分:秒で出す", () => {
    expect([formatTime(83_000), formatTime(5_500), formatTime(0)]).toEqual(["1:23", "0:06", "0:00"]);
  });

  it("2分を過ぎたら「かべが せまる！」", () => {
    expect(hudTimer(37_000)).toBe("1:23");
    expect(hudTimer(120_000)).toBe("かべが せまる！");
  });

  it("結果の文", () => {
    expect(roundResultText({ kind: "win", winnerId: "a" }, { a: "たろう" })).toBe("たろう の かち！");
    expect(roundResultText({ kind: "draw" }, {})).toBe("ひきわけ");
    expect(championText("はなこ")).toBe("ゆうしょう はなこ");
  });

  it("参加用のアドレスから部屋番号を読む", () => {
    expect([parseRoomPath("/r/0123"), parseRoomPath("/r/12"), parseRoomPath("/")]).toEqual(["0123", null, null]);
  });

  it("つなぎ直しの間隔は 1、2、4、5 秒", () => {
    expect([0, 1, 2, 3, 9].map(backoffMs)).toEqual([1000, 2000, 4000, 5000, 5000]);
  });
});
