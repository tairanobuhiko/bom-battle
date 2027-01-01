import { describe, expect, it } from "vitest";
import { canStart, hostOf, joinLobby, normalizeName, type Member } from "../../src/server/lobby";

const m = (slot: number, joinedAt = slot, token = `t${slot}`): Member => ({
  playerId: `p${slot}`, token, name: "x", slot, joinedAt, waiting: false,
});
const req = (token: string, matchRunning = false) => ({ token, name: "たろう", newPlayerId: "new", now: 100, matchRunning });

describe("ロビーの決まり", () => {
  it("入った順に、空いている一番小さい色を割り当てる", () => {
    expect(joinLobby([], [], req("a"))).toEqual({
      ok: true, rejoined: false,
      member: { playerId: "new", token: "a", name: "たろう", slot: 0, joinedAt: 100, waiting: false },
    });
    expect(joinLobby([m(0), m(2)], [], req("a"))).toMatchObject({ member: { slot: 1 } });
  });

  it("4人いたら5人目は入れない。切れている試合の参加者も数える", () => {
    expect(joinLobby([m(0), m(1), m(2), m(3)], [], req("a"))).toEqual({ ok: false, reason: "full" });
    expect(joinLobby([m(0), m(1), m(2)], [m(3)], req("a"))).toEqual({ ok: false, reason: "full" });
  });

  it("同じ合言葉なら同じ人として戻る", () => {
    expect(joinLobby([m(0)], [m(1)], req("t1"))).toEqual({ ok: true, rejoined: true, member: m(1) });
    expect(joinLobby([m(0)], [], req("t0"))).toMatchObject({ rejoined: true, member: { playerId: "p0" } });
  });

  it("試合中に入った人は待つ", () => {
    expect(joinLobby([m(0), m(1)], [], req("a", true))).toMatchObject({ member: { waiting: true } });
  });

  it("ホストは一番早く入った人。抜けたら次の人", () => {
    expect(hostOf([m(1, 5), m(0, 9)])).toBe("p1");
    expect(hostOf([m(0, 9)])).toBe("p0");
    expect(hostOf([])).toBeNull();
  });

  it("スタートできるのは、試合中でなく2人以上いて、ホストが押したときだけ", () => {
    expect(canStart([m(0), m(1)], "p0", false)).toBe(true);
    expect(canStart([m(0), m(1)], "p1", false)).toBe(false);
    expect(canStart([m(0)], "p0", false)).toBe(false);
    expect(canStart([m(0), m(1)], "p0", true)).toBe(false);
  });

  it("名前は前後の空白を除き6文字まで、空なら「ななし」", () => {
    expect(normalizeName("  たろう  ")).toBe("たろう");
    expect(normalizeName("あいうえおかき")).toBe("あいうえおか");
    expect(normalizeName("🍙🍙🍙🍙🍙🍙🍙")).toBe("🍙🍙🍙🍙🍙🍙");
    expect(normalizeName("   ")).toBe("ななし");
  });
});
