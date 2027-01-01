import { describe, expect, it } from "vitest";
import { bgmFor, jingleForRoundEnd, joinSounds, stateSounds } from "../../src/client/sound-events";
import { toPublicRound, type PublicRound } from "../../src/game/round";
import { CONFIG } from "../../src/shared/config";
import { fromAscii } from "../game/helpers";

const start = (): PublicRound => ({ ...toPublicRound(fromAscii(["#####", "#1.2#", "#####"])), elapsedMs: 1000 });
/** 1回分（50ms）進めて、change で書き換えた次の状態を作る */
function step(prev: PublicRound, change: (r: PublicRound) => void = () => {}): PublicRound {
  const r = structuredClone(prev);
  r.elapsedMs += CONFIG.TICK_MS;
  change(r);
  return r;
}
const bomb = (ownerId: string, x = 1) => ({ x, y: 1, ownerId, fuseMs: CONFIG.FUSE_MS, fire: 2 });

describe("試合中に鳴らす音", () => {
  it("前の状態がないときは、何も鳴らさない", () => {
    expect(stateSounds(null, start(), "p1")).toEqual([]);
  });

  it("経過が前より戻った（次のラウンド）ときは、何も鳴らさない", () => {
    const prev = start();
    const next = step(prev, (r) => {
      r.elapsedMs = 50;
      r.bombs.push(bomb("p1"));
      r.ringsClosed = 0;
    });
    expect(stateSounds(prev, next, "p1")).toEqual([]);
  });

  it("自分のボムが新しく置かれたら bomb。ほかの人のボムでは鳴らさない", () => {
    const prev = start();
    expect(stateSounds(prev, step(prev, (r) => r.bombs.push(bomb("p1"))), "p1")).toEqual(["bomb"]);
    expect(stateSounds(prev, step(prev, (r) => r.bombs.push(bomb("p2", 3))), "p1")).toEqual([]);
  });

  it("前からあるボムでは鳴らさない", () => {
    const prev = step(start(), (r) => r.bombs.push(bomb("p1")));
    expect(stateSounds(prev, step(prev, (r) => (r.bombs[0].fuseMs -= 50)), "p1")).toEqual([]);
  });

  it("新しい爆風が出たら explode。何マス出ても1回", () => {
    const prev = start();
    const next = step(prev, (r) => {
      for (let x = 0; x < 5; x++) r.blasts.push({ x, y: 1, remainingMs: CONFIG.BLAST_MS });
    });
    expect(stateSounds(prev, next, "p1")).toEqual(["explode"]);
  });

  it("残っている爆風が減っているだけなら鳴らさない", () => {
    const prev = step(start(), (r) => r.blasts.push({ x: 2, y: 1, remainingMs: 400 }));
    expect(stateSounds(prev, step(prev, (r) => (r.blasts[0].remainingMs = 350)), "p1")).toEqual([]);
  });

  it("自分のボムの数、火力、速さのどれかが増えたら item。ほかの人では鳴らさない", () => {
    const prev = start();
    expect(stateSounds(prev, step(prev, (r) => (r.players[0].maxBombs += 1)), "p1")).toEqual(["item"]);
    expect(stateSounds(prev, step(prev, (r) => (r.players[0].fire += 1)), "p1")).toEqual(["item"]);
    expect(stateSounds(prev, step(prev, (r) => (r.players[0].speedLevel += 1)), "p1")).toEqual(["item"]);
    expect(stateSounds(prev, step(prev, (r) => (r.players[1].maxBombs += 1)), "p1")).toEqual([]);
  });

  it("だれかがやられたら out。2人同時でも1回", () => {
    const prev = start();
    const next = step(prev, (r) => {
      r.players[0].alive = false;
      r.players[1].alive = false;
    });
    expect(stateSounds(prev, next, "p1")).toEqual(["out"]);
    expect(stateSounds(next, step(next), "p1")).toEqual([]);
  });

  it("次に壁になる場所が出たとき、と、その間の1秒ごとに warn", () => {
    const prev = start();
    const warned = step(prev, (r) => (r.warningRing = 1));
    expect(stateSounds(prev, warned, "p1")).toEqual(["warn"]);
    const at1950 = { ...warned, elapsedMs: 1950 };
    const at2000 = step(at1950);
    expect(stateSounds(at1950, at2000, "p1")).toEqual(["warn"]);
    expect(stateSounds(at2000, step(at2000), "p1")).toEqual([]);
  });

  it("外側が壁になったら wall", () => {
    const prev = start();
    expect(stateSounds(prev, step(prev, (r) => (r.ringsClosed = 1)), "p1")).toEqual(["wall"]);
  });

  it("いくつも同時に起きたら、決まった順に並べる", () => {
    const prev = start();
    const next = step(prev, (r) => {
      r.players[1].alive = false;
      r.blasts.push({ x: 3, y: 1, remainingMs: CONFIG.BLAST_MS });
      r.bombs.push(bomb("p1"));
    });
    expect(stateSounds(prev, next, "p1")).toEqual(["bomb", "explode", "out"]);
  });
});

describe("ラウンドの結果の短い曲", () => {
  it("勝ちとひきわけで曲を選び、優勝が決まったラウンドでは鳴らさない（優勝の曲と重ねない）", () => {
    expect(jingleForRoundEnd({ kind: "win", winnerId: "p1" }, { p1: 1, p2: 0 })).toBe("win");
    expect(jingleForRoundEnd({ kind: "draw" }, { p1: 2, p2: 2 })).toBe("draw");
    expect(jingleForRoundEnd({ kind: "win", winnerId: "p1" }, { p1: CONFIG.MATCH_WINS, p2: 1 })).toBeNull();
  });
});

describe("ロビーと BGM", () => {
  it("ロビーの人数が増えたら join。最初の1回と、減ったときは鳴らさない", () => {
    expect(joinSounds(null, 2)).toEqual([]);
    expect(joinSounds(1, 2)).toEqual(["join"]);
    expect(joinSounds(2, 2)).toEqual([]);
    expect(joinSounds(2, 1)).toEqual([]);
  });

  it("画面と試合の進み具合で BGM を選ぶ", () => {
    expect(bgmFor("lobby", null, 0)).toBe("lobby");
    expect(bgmFor("game", "playing", CONFIG.ROUND_MS - 1)).toBe("match");
    expect(bgmFor("game", "playing", CONFIG.ROUND_MS)).toBe("hurry");
    expect(bgmFor("game", "roundResult", 0)).toBeNull();
    expect(bgmFor("result", "finished", 0)).toBeNull();
    expect(bgmFor("top", null, 0)).toBeNull();
  });
});
