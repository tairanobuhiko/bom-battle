import { describe, expect, it } from "vitest";
import mainSrc from "../../src/client/main.ts?raw";
import { bgmFor, jingleForRoundEnd, jingleForStoryEnd, joinSounds, soundButtonShown, stateSounds, tapSound } from "../../src/client/sound-events";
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

  it("自分がアイテムを取ったら（取った数が増えたら）item。弱くなるアイテムでも鳴る。ほかの人では鳴らさない", () => {
    const prev = start();
    expect(stateSounds(prev, step(prev, (r) => (r.players[0].pickups += 1)), "p1")).toEqual(["item"]);
    const slower = step(prev, (r) => {
      r.players[0].pickups += 1;
      r.players[0].speedLevel -= 1;
    });
    expect(stateSounds(prev, slower, "p1")).toEqual(["item"]);
    expect(stateSounds(prev, step(prev, (r) => (r.players[1].pickups += 1)), "p1")).toEqual([]);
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
  });

  it("ホーム画面と名前の画面では、ホームの曲を流す。待機画面に入ると待機画面の曲に変わる（#30）", () => {
    expect(bgmFor("top", null, 0)).toBe("home");
    expect(bgmFor("name", null, 0)).toBe("home");
    expect(bgmFor("lobby", null, 0)).toBe("lobby");
  });

  it("「おと オン／オフ」は、ホーム、名前、待機、ゲームの画面に出す。結果画面には出さない（#30）", () => {
    expect(["top", "name", "lobby", "game", "result"].map(soundButtonShown)).toEqual([true, true, true, true, false]);
  });
});

describe("ボタンの音（#29）", () => {
  it("「ばくはつ」以外のボタンでは、ボタン用の音（tap）を鳴らす", () => {
    for (const id of ["btn-create", "btn-join", "btn-go", "btn-cancel", "btn-start", "btn-items", "btn-leave-game", "leave-yes", "btn-sound", "btn-back", ""]) {
      expect(tapSound(id), id).toBe("tap");
    }
  });

  it("「ばくはつ」は爆発の音があるので、ボタンの音は鳴らさない", () => {
    expect(tapSound("detonate")).toBeNull();
  });

  it("画面では、ボタンを押したとき（click）に鳴らす。押せないボタンは click が起きないので鳴らない", () => {
    expect(mainSrc).toMatch(/document\.addEventListener\("click"[\s\S]{0,200}closest\("button"\)[\s\S]{0,200}tapSound\(/);
  });
});

describe("ストーリーのクリアと失敗の短い曲", () => {
  it("クリアは優勝の曲、失敗は引き分けの曲", () => {
    expect([jingleForStoryEnd(true), jingleForStoryEnd(false)]).toEqual(["champion", "draw"]);
  });
});
