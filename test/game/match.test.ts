import { describe, expect, it } from "vitest";
import { createMatch, removeFromMatch, tickMatch, type MatchState } from "../../src/game/match";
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

describe("試合の途中で抜けた人（へやを ぬける）", () => {
  const player = (m: MatchState, id: string) => m.round.players.find((p) => p.id === id)!;

  it("すぐにやられたことになり、試合の顔ぶれと点数から消える", () => {
    const m = createMatch(["a", "b", "c"], rng);
    removeFromMatch(m, "c");
    expect(player(m, "c")).toMatchObject({ alive: false, throwsLeft: 0, aim: null, curse: null });
    expect(m.playerIds).toEqual(["a", "b"]);
    expect(m.scores).toEqual({ a: 0, b: 0 });
  });

  it("生きている人が1人だけになれば、そのラウンドはその人の勝ち", () => {
    const m = createMatch(["a", "b", "c"], rng);
    kill(m, "b");
    removeFromMatch(m, "c");
    expect(tickMatch(m, {}, rng)).toEqual([{ type: "roundEnd", result: { kind: "win", winnerId: "a" }, scores: { a: 1, b: 0 } }]);
  });

  it("生きている人が2人以上なら、そのラウンドは続く", () => {
    const m = createMatch(["a", "b", "c"], rng);
    removeFromMatch(m, "c");
    expect(tickMatch(m, {}, rng)).toEqual([]);
    expect(m.phase).toBe("playing");
  });

  it("次のラウンドには出ない", () => {
    const m = createMatch(["a", "b", "c"], rng);
    removeFromMatch(m, "c");
    kill(m, "b");
    tickMatch(m, {}, rng);
    wait(m);
    expect(m.round.players.map((p) => p.id)).toEqual(["a", "b"]);
  });

  it("結果を出している間に抜けても、次のラウンドには出ない", () => {
    const m = createMatch(["a", "b", "c"], rng);
    kill(m, "c");
    kill(m, "b");
    tickMatch(m, {}, rng);
    expect(m.phase).toBe("roundResult");
    removeFromMatch(m, "b");
    wait(m);
    expect(m.round.players.map((p) => p.id)).toEqual(["a", "c"]);
  });

  it("置いていたリモコンボムは、時間で爆発するボムに戻る", () => {
    const m = createMatch(["a", "b", "c"], rng);
    m.round.bombs.push({ x: 3, y: 3, ownerId: "c", fuseMs: 999, fire: 2, remote: true });
    removeFromMatch(m, "c");
    expect(m.round.bombs[0]).toMatchObject({ remote: false, fuseMs: CONFIG.FUSE_MS });
  });

  it("試合にいない人を指定しても、何も変わらない", () => {
    const m = createMatch(["a", "b"], rng);
    const before = JSON.stringify(m);
    removeFromMatch(m, "zz");
    expect(JSON.stringify(m)).toBe(before);
  });
});
