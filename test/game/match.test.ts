import { describe, expect, it } from "vitest";
import { createMatch, tickMatch, type MatchState } from "../../src/game/match";
import { CONFIG } from "../../src/shared/config";

const rng = () => 0.99;
const kill = (m: MatchState, id: string) => {
  m.round.players.find((p) => p.id === id)!.alive = false;
};
const wait = (m: MatchState) => {
  for (let i = 0; i < CONFIG.ROUND_RESULT_MS / CONFIG.TICK_MS; i++) tickMatch(m, {}, rng);
};

describe("3勝で優勝までの進行", () => {
  it("最初は全員0点で1ラウンド目", () => {
    expect(createMatch(["a", "b"], rng)).toMatchObject({ scores: { a: 0, b: 0 }, roundNo: 1, phase: "playing" });
  });

  it("ラウンドに勝つと1点。3秒後に次のラウンドが始まる", () => {
    const m = createMatch(["a", "b"], rng);
    kill(m, "b");
    expect(tickMatch(m, {}, rng)).toEqual([
      { type: "roundEnd", result: { kind: "win", winnerId: "a" }, scores: { a: 1, b: 0 } },
    ]);
    expect(m.phase).toBe("roundResult");
    wait(m);
    expect(m).toMatchObject({ phase: "playing", roundNo: 2 });
    expect(m.round.players.every((p) => p.alive)).toBe(true);
  });

  it("引き分けは誰にも点が入らない", () => {
    const m = createMatch(["a", "b"], rng);
    kill(m, "a");
    kill(m, "b");
    expect(tickMatch(m, {}, rng)[0]).toMatchObject({ result: { kind: "draw" }, scores: { a: 0, b: 0 } });
  });

  it("先に3勝した人が優勝し、それ以上は進まない", () => {
    const m = createMatch(["a", "b"], rng);
    m.scores.a = 2;
    kill(m, "b");
    const events = tickMatch(m, {}, rng);
    expect(events[1]).toEqual({ type: "matchEnd", championId: "a", scores: { a: 3, b: 0 } });
    expect(m.phase).toBe("finished");
    expect(tickMatch(m, {}, rng)).toEqual([]);
  });
});
