import { describe, expect, it } from "vitest";
import { addCpu, canStart, cpuMember, hostOf, joinLobby, normalizeName, type Member } from "../../src/server/lobby";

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

  it("CPU がいれば、人が1人でもスタートできる", () => {
    expect(canStart([m(0)], "p0", false, 1)).toBe(true);
    expect(canStart([m(0)], "p0", false, 0)).toBe(false);
  });

  it("入れる人数を決めたとき（ストーリーは2人）は、その人数までしか入れない。入り直す人は入れる", () => {
    expect(joinLobby([m(0)], [], { ...req("a"), max: 2 })).toMatchObject({ ok: true, member: { slot: 1 } });
    expect(joinLobby([m(0), m(1)], [], { ...req("a"), max: 2 })).toEqual({ ok: false, reason: "full" });
    expect(joinLobby([m(0)], [m(1)], { ...req("a"), max: 2 })).toEqual({ ok: false, reason: "full" });
    expect(joinLobby([m(0), m(1)], [], { ...req("t1"), max: 2 })).toMatchObject({ ok: true, rejoined: true });
  });

  it("スタートに要る人数を決めたとき（ストーリーは1人）は、その人数からスタートできる", () => {
    expect(canStart([m(0)], "p0", false, 0, 1)).toBe(true);
    expect(canStart([m(0)], "p1", false, 0, 1)).toBe(false);
    expect(canStart([m(0)], "p0", true, 0, 1)).toBe(false);
  });

  it("CPU は、人と CPU のどちらも座っていない一番小さい席に入る。4席うまっていたら入れない", () => {
    expect(addCpu([m(0), m(2)], [])).toEqual([{ slot: 1, level: "normal" }]);
    expect(addCpu([m(0)], [{ slot: 1, level: "hard" }])).toEqual([{ slot: 1, level: "hard" }, { slot: 2, level: "normal" }]);
    expect(addCpu([m(0), m(1)], [{ slot: 2, level: "easy" }, { slot: 3, level: "easy" }])).toBeNull();
  });

  it("CPU の席は、あとから入る人には埋まって見える。合言葉が空なので、人が CPU として入り直すことはない", () => {
    const cpu = cpuMember({ slot: 1, level: "hard" });
    expect(cpu).toMatchObject({ playerId: "cpu-1", name: "CPU2", slot: 1, token: "", cpu: "hard" });
    expect(joinLobby([m(0)], [cpu], req("a"))).toMatchObject({ rejoined: false, member: { slot: 2 } });
    expect(joinLobby([m(0), m(2)], [cpu, cpuMember({ slot: 3, level: "easy" })], req("a"))).toEqual({ ok: false, reason: "full" });
  });

  it("名前は前後の空白を除き6文字まで、空なら「ななし」", () => {
    expect(normalizeName("  たろう  ")).toBe("たろう");
    expect(normalizeName("あいうえおかき")).toBe("あいうえおか");
    expect(normalizeName("🍙🍙🍙🍙🍙🍙🍙")).toBe("🍙🍙🍙🍙🍙🍙");
    expect(normalizeName("   ")).toBe("ななし");
  });
});
