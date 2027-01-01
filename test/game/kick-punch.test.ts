import { describe, expect, it } from "vitest";
import { moveBombs, placeBombs } from "../../src/game/bombs";
import { stepMovement } from "../../src/game/movement";
import { tickRound } from "../../src/game/round";
import type { PlayerInput, RoundState } from "../../src/game/types";
import { CONFIG } from "../../src/shared/config";
import { fromAscii, input } from "./helpers";

/** 移動とボムの動きだけを n 回進める */
const run = (s: RoundState, inputs: Record<string, PlayerInput>, n: number) => {
  for (let i = 0; i < n; i++) {
    stepMovement(s, inputs);
    moveBombs(s);
  }
};
const R = { p1: input("right") };
const TAP = { p1: input(null, true) };
const bombAt = (s: RoundState) => s.bombs.map((b) => `${b.x},${b.y}`);
/** キックを持たせて、右のボムを1回蹴る */
const kicked = (row: string) => {
  const s = fromAscii(["#".repeat(row.length), row, "#".repeat(row.length)]);
  s.players[0].kick = true;
  run(s, R, 1);
  return s;
};

describe("ボムキック", () => {
  it("キックを持ってボムに向かって歩くと、ボムが滑り出し、自分はその場に残る", () => {
    const s = kicked("#1o...#");
    expect(s.bombs[0].slide?.dir).toBe("right");
    expect(s.players[0]).toMatchObject({ x: 1, move: null });
  });

  it("滑るボムは 100ms（SLIDE_MS）で1マス進み、壁の手前で止まる", () => {
    expect(CONFIG.SLIDE_MS).toBe(100);
    const s = kicked("#1o...#");
    run(s, {}, 1);
    expect(bombAt(s)).toEqual(["3,1"]);
    run(s, {}, 2);
    expect(bombAt(s)).toEqual(["4,1"]);
    run(s, {}, 10);
    expect(bombAt(s)).toEqual(["5,1"]);
    expect(s.bombs[0].slide).toBeUndefined();
  });

  it("ブロック、ほかのボム、キャラの手前で止まる", () => {
    for (const [row, x] of [["#1o..B#", 4], ["#1o.o.#", 3], ["#1o..2#", 4]] as const) {
      const s = kicked(row);
      run(s, {}, 20);
      expect(s.bombs[0].x).toBe(x);
      expect(s.bombs[0].slide).toBeUndefined();
    }
  });

  it("アイテムの上を通り越し、アイテムは残る", () => {
    const s = kicked("#1o.b.#");
    run(s, {}, 20);
    expect(bombAt(s)).toEqual(["5,1"]);
    expect(s.items).toEqual([{ x: 4, y: 1, kind: "bomb" }]);
  });

  it("ボムの向こうがふさがっていると、蹴っても動かない", () => {
    const s = kicked("#1oB..#");
    run(s, {}, 5);
    expect(s.bombs[0].x).toBe(2);
    expect(s.bombs[0].slide).toBeUndefined();
  });

  it("キックを持っていない人は、ボムを動かせず、ボムのマスにも入れない", () => {
    const s = fromAscii(["#######", "#1o...#", "#######"]);
    run(s, R, 5);
    expect(s.bombs[0].x).toBe(2);
    expect(s.bombs[0].slide).toBeUndefined();
    expect(s.players[0]).toMatchObject({ x: 1, move: null });
  });

  it("滑っている間も導火線は進み、尽きればその場で爆発する", () => {
    const s = fromAscii(["#########", "#1o.....#", "#2......#", "#########"]);
    Object.assign(s.players[0], { kick: true });
    Object.assign(s.bombs[0], { fuseMs: CONFIG.TICK_MS * 3, fire: 1 });
    tickRound(s, R);
    tickRound(s, {});
    tickRound(s, {});
    expect(s.bombs).toEqual([]);
    // 3,1 で爆発した火力1の爆風（滑らずに 2,1 で爆発すると 1,1 にも出る）
    expect(s.blasts.map((b) => `${b.x},${b.y}`).sort()).toEqual(["2,1", "3,1", "3,2", "4,1"]);
  });

  it("滑って爆風の残るマスに入ると、連鎖して爆発する", () => {
    const s = fromAscii(["#########", "#1o.....#", "#2......#", "#########"]);
    s.players[0].kick = true;
    s.blasts.push({ x: 4, y: 1, remainingMs: 500 });
    tickRound(s, R);
    for (let i = 0; i < 3; i++) tickRound(s, {});
    expect(s.bombs).toEqual([]);
  });
});

describe("ボムパンチ", () => {
  const punchReady = (row: string) => {
    const s = fromAscii(["#".repeat(row.length), row, "#".repeat(row.length)]);
    // 置けるボムを2個にして、パンチのつもりのタップで足元にボムを置いてしまったら分かるようにする
    Object.assign(s.players[0], { punch: true, facing: "right", maxBombs: 2 });
    return s;
  };

  it("パンチを持ち、向いている方の隣にボムがあると、タップでボムが3マス先へ飛ぶ。ボムは置かない", () => {
    expect(CONFIG.PUNCH_TILES).toBe(3);
    const s = punchReady("#1o.....#");
    placeBombs(s, TAP);
    expect(bombAt(s)).toEqual(["5,1"]);
    expect(s.bombs[0].flight).toEqual({ fromX: 2, fromY: 1, toX: 5, toY: 1, progressMs: 0 });
  });

  it("落ちる先がブロック、柱、ほかのボムなら、床が出るまで1マスずつ先へ進む", () => {
    for (const [row, x] of [["#1oBBBo.B.#", 7], ["#1o..#..#", 6]] as const) {
      const s = punchReady(row);
      placeBombs(s, TAP);
      expect(s.bombs[0]).toMatchObject({ x, y: 1 });
    }
  });

  it("外枠の向こうへ飛ぶと、反対側の端から出てくる。画面用の行き先（toX）は盤の外の座標になる", () => {
    const s = punchReady("#....1o.#");
    placeBombs(s, TAP);
    expect(bombAt(s)).toEqual(["1,1"]);
    expect(s.bombs[0].flight).toEqual({ fromX: 6, fromY: 1, toX: 10, toY: 1, progressMs: 0 });
  });

  it("上下も同じで、下の外枠を越えると上の端から出てくる", () => {
    const s = fromAscii(["###", "#.#", "#.#", "#1#", "#o#", "###"]);
    Object.assign(s.players[0], { punch: true, facing: "down", maxBombs: 2 });
    placeBombs(s, TAP);
    expect(bombAt(s)).toEqual(["1,1"]);
    expect(s.bombs[0].flight).toMatchObject({ toX: 1, toY: 7 });
  });

  it("ひと回りしても床がなければ、パンチできない。ボムは動かず、置きもしない", () => {
    // 壁抜けでブロックの中にいて、同じ列に床がない
    const s = punchReady("#1oB#");
    Object.assign(s.players[0], { wallPass: true });
    s.tiles[1 * 5 + 1] = "block";
    placeBombs(s, TAP);
    expect(bombAt(s)).toEqual(["2,1"]);
    expect(s.bombs[0].flight).toBeUndefined();
  });

  it("前にボムがないときのタップは、今までどおり足元にボムを置く", () => {
    const s = punchReady("#1.....#");
    placeBombs(s, TAP);
    expect(bombAt(s)).toEqual(["1,1"]);
  });

  it("パンチを持っていない人は、前にボムがあっても足元にボムを置く", () => {
    const s = punchReady("#1o....#");
    s.players[0].punch = false;
    placeBombs(s, TAP);
    expect(bombAt(s).sort()).toEqual(["1,1", "2,1"]);
  });

  it("飛んだボムは 300ms（FLY_MS）のあいだ flight を持ち、そのあと普通のボムに戻る。導火線は進み続ける", () => {
    expect(CONFIG.FLY_MS).toBe(300);
    const s = fromAscii(["#########", "#1o.....#", "#2......#", "#########"]);
    Object.assign(s.players[0], { punch: true, facing: "right" });
    placeBombs(s, TAP);
    for (let i = 0; i < 5; i++) tickRound(s, {});
    expect(s.bombs[0].flight?.progressMs).toBe(250);
    tickRound(s, {});
    expect(s.bombs[0].flight).toBeUndefined();
    expect(s.bombs[0].fuseMs).toBe(CONFIG.FUSE_MS - 6 * CONFIG.TICK_MS);
  });
});

describe("キャラの向き", () => {
  it("止まっていても最後に押した向きを覚える。ふさがれて進めないときも、押した方を向く", () => {
    const s = fromAscii(["#####", "#1..#", "#####"]);
    expect(s.players[0].facing).toBe("down");
    run(s, { p1: input("up") }, 1);
    expect(s.players[0]).toMatchObject({ facing: "up", move: null });
    run(s, R, 1);
    expect(s.players[0].facing).toBe("right");
  });

  it("動いている途中に別の向きを押しても、次のマスに着くまでは向きを変えない", () => {
    const s = fromAscii(["#####", "#1..#", "#####"]);
    run(s, R, 1);
    run(s, { p1: input("up") }, 2);
    expect(s.players[0].facing).toBe("right");
  });
});
