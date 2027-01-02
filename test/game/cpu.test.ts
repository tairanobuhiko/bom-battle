import { describe, expect, it } from "vitest";
import { createRound } from "../../src/game/board";
import { cpuInput, isCpuLevel, newCpuMemory, type CpuLevel } from "../../src/game/cpu";
import { mulberry32 } from "../../src/game/rng";
import { tickRound } from "../../src/game/round";
import type { StageId } from "../../src/game/stages";
import type { PlayerInput, RoundState } from "../../src/game/types";
import { CONFIG } from "../../src/shared/config";
import { fromAscii } from "./helpers";

/** 乱数を使う所（やさしいの寄り道など）を起こさない */
const calm = () => 0.99;
const think = (s: RoundState, level: CpuLevel = "hard", id = "p1") => cpuInput(s, id, level, calm, newCpuMemory());
const bombAt = (s: RoundState, x: number, y: number, more: Partial<RoundState["bombs"][number]> = {}) =>
  s.bombs.push({ x, y, ownerId: "p9", fuseMs: CONFIG.FUSE_MS, fire: CONFIG.START_FIRE, ...more });

describe("CPU の強さ", () => {
  it("強さは、やさしい・ふつう・つよいの3つ", () => {
    expect((["easy", "normal", "hard"] as const).every(isCpuLevel)).toBe(true);
    expect([isCpuLevel("x"), isCpuLevel(undefined), isCpuLevel(2)]).toEqual([false, false, false]);
  });
});

describe("CPU の動き: 逃げる", () => {
  it("爆風が来るマスにいたら、届かないマスへ逃げる", () => {
    const s = fromAscii(["#######", "#.1...#", "#######"]);
    bombAt(s, 1, 1);
    expect(think(s).dir).toBe("right");
  });

  it("逃げるときは、先に爆発するボムの爆風を通らない", () => {
    // 足もとのボムから、左下 (3,2) か右下 (5,2) の曲がり角へ逃げる。ふだんは左（先に見つかるほう）
    const make = () => fromAscii(["#########", "#...1...#", "###.#.###", "###.#.###", "#########"]);
    const usual = make();
    bombAt(usual, 4, 1);
    expect(think(usual).dir).toBe("left");
    // 左の通り道 (3,1) に、すぐ爆発するボム（左はし）の爆風が届くときは、右へ逃げる
    const hurry = make();
    bombAt(hurry, 4, 1);
    bombAt(hurry, 1, 1, { fuseMs: 100 });
    expect(think(hurry).dir).toBe("right");
  });

  it("壁が迫る周（点滅しているマス）にいたら、内側へ逃げる", () => {
    const s = createRound(["p1", "p2"], () => 0.99);
    s.elapsedMs = CONFIG.ROUND_MS - 1000; // 1周目が点滅している
    expect(["right", "down"]).toContain(think(s).dir);
  });
});

describe("CPU の動き: ボムを置く", () => {
  it("ブロックの隣で、逃げ道があれば、ボムを置いて逃げはじめる", () => {
    // 火力1なら、下の (1,3) まで逃げられる
    const s = fromAscii(["#####", "#1B##", "#.###", "#.###", "#####"]);
    s.players[0].fire = 1;
    expect(think(s)).toMatchObject({ bomb: true, dir: "down" });
  });

  it("逃げ道がないところでは、ボムを置かない", () => {
    // 火力2だと、下の行き止まりまで爆風が届く
    const s = fromAscii(["#####", "#1B##", "#.###", "#.###", "#####"]);
    expect(think(s).bomb).toBe(false);
  });

  it("ほかのキャラに爆風が届き、逃げ道があれば、ボムを置く", () => {
    const s = fromAscii(["#######", "#1.2###", "#.#####", "#.#####", "#.#####", "#######"]);
    expect(think(s)).toMatchObject({ bomb: true, dir: "down" });
  });

  it("ねらう相手を決めたときは、その相手に届くときだけボムを置く（ストーリーの敵は、ほかの敵をねらわない）", () => {
    const s = fromAscii(["#######", "#1.2###", "#.#####", "#.#####", "#.#####", "#######"]);
    expect(cpuInput(s, "p1", "hard", calm, newCpuMemory(), new Set(["p9"])).bomb).toBe(false);
    expect(cpuInput(s, "p1", "hard", calm, newCpuMemory(), new Set(["p2"])).bomb).toBe(true);
  });

  it("ねらう相手を決めたときは、ほかのキャラが近くても、ねらう相手のほうへ近づく", () => {
    // 左の4マス先に p2、右の5マス先に p3。どちらも今は爆風が届かない。壊せるブロックもアイテムもない
    const s = fromAscii(["############", "#2...1....3#", "############"]);
    expect(cpuInput(s, "p1", "hard", calm, newCpuMemory(), new Set(["p3"])).dir).toBe("right");
    expect(cpuInput(s, "p1", "hard", calm, newCpuMemory(), new Set(["p2"])).dir).toBe("left");
  });

  it("置けるボムを使い切っていたら、置かない", () => {
    const s = fromAscii(["#####", "#1B##", "#.###", "#.###", "#####"]);
    s.players[0].fire = 1;
    s.bombs.push({ x: 3, y: 3, ownerId: "p1", fuseMs: 9999, fire: 1 });
    expect(think(s).bomb).toBe(false);
  });
});

describe("CPU の動き: 歩く", () => {
  it("安全なときも、燃えているマスには入らない", () => {
    const s = fromAscii(["######", "#1.f.#", "######"]);
    s.blasts.push({ x: 2, y: 1, remainingMs: 400 });
    expect(think(s).dir).not.toBe("right");
  });

  it("アイテムを取りにいく", () => {
    const s = fromAscii(["######", "#1..f#", "######"]);
    expect(think(s).dir).toBe("right");
  });

  it("つよい CPU は、取ると損なアイテム（かたつむり）を取りにいかない。やさしい CPU は、近いほうを取りにいく", () => {
    const s = fromAscii(["#####", "#1d.#", "#...#", "#f..#", "#####"]);
    expect(think(s, "hard").dir).toBe("down");
    expect(think(s, "easy").dir).toBe("right");
  });

  it("壊せるブロックの近くへ向かう", () => {
    const s = fromAscii(["#######", "#1...B#", "#######"]);
    expect(think(s).dir).toBe("right");
  });
});

describe("CPU の動き: リモコンボム", () => {
  it("自分のリモコンボムの爆風が届かないところまで離れたら、爆発させる", () => {
    const s = fromAscii(["########", "#....1.#", "########"]);
    s.bombs.push({ x: 1, y: 1, ownerId: "p1", fuseMs: CONFIG.FUSE_MS, fire: 2, remote: true });
    expect(think(s).detonate).toBe(true);
  });

  it("爆風が届くところにいる間は、爆発させない", () => {
    const s = fromAscii(["########", "#..1...#", "########"]);
    s.bombs.push({ x: 1, y: 1, ownerId: "p1", fuseMs: CONFIG.FUSE_MS, fire: 2, remote: true });
    expect(think(s).detonate).toBe(false);
  });
});

describe("CPU の考える間隔", () => {
  it("やられた CPU は、何もしない", () => {
    const s = fromAscii(["#######", "#.1...#", "#######"]);
    s.players[0].alive = false;
    expect(think(s)).toEqual({ dir: null, bomb: false, detonate: false, throwAt: null });
  });

  it("考えるのは、やさしいは6回に1回、ふつうは3回に1回、つよいは毎回。間は前の向きのまま", () => {
    const answers = (level: CpuLevel) => {
      const s = fromAscii(["#######", "#..1..#", "#######"]);
      bombAt(s, 1, 1); // 左にボム → 右へ逃げる
      const mem = newCpuMemory();
      const dirs: (string | null)[] = [cpuInput(s, "p1", level, calm, mem).dir];
      s.bombs = [];
      bombAt(s, 5, 1); // 右にボム → 左へ逃げる
      for (let i = 0; i < 6; i++) dirs.push(cpuInput(s, "p1", level, calm, mem).dir);
      return dirs;
    };
    expect(answers("hard")).toEqual(["right", "left", "left", "left", "left", "left", "left"]);
    expect(answers("normal")).toEqual(["right", "right", "right", "left", "left", "left", "left"]);
    expect(answers("easy")).toEqual(["right", "right", "right", "right", "right", "right", "left"]);
  });
});

/** CPU だけでラウンドを進める。決着したら止める */
function play(ids: string[], levels: CpuLevel[], seed: number, ticks: number, stage: StageId = "normal"): RoundState {
  const rng = mulberry32(seed);
  const s = createRound(ids, rng, stage);
  const mems = ids.map(() => newCpuMemory());
  for (let t = 0; t < ticks && !s.result; t++) {
    const inputs: Record<string, PlayerInput> = {};
    ids.forEach((id, i) => (inputs[id] = cpuInput(s, id, levels[i], rng, mems[i])));
    tickRound(s, inputs, rng);
  }
  return s;
}

const blocksOf = (s: RoundState) => s.tiles.filter((t) => t === "block").length;
const TEN_SECONDS = 10_000 / CONFIG.TICK_MS;

describe("CPU どうしで遊ばせる", () => {
  it("最初の10秒は、ほとんどの CPU が生き残る（自分のボムで毎回やられたりしない）", () => {
    let alive = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const s = play(["a", "b", "c", "d"], ["normal", "normal", "normal", "normal"], seed, TEN_SECONDS);
      alive += s.players.filter((p) => p.alive).length;
    }
    expect(alive).toBeGreaterThanOrEqual(64); // 80人のうち8割
  }, 60_000);

  it("壁をこわしながら動き回る（20秒で、2人あわせて平均12こ以上、どの盤面でも8こ以上こわす）", () => {
    // はじめは同時に置けるボムが1こで、2.5秒で爆発するので、1人が20秒で置けるのは多くて8こ
    const broken = [];
    for (let seed = 1; seed <= 10; seed++) {
      const before = blocksOf(createRound(["a", "b"], mulberry32(seed)));
      broken.push(before - blocksOf(play(["a", "b"], ["normal", "normal"], seed, TEN_SECONDS * 2)));
    }
    expect(Math.min(...broken)).toBeGreaterThanOrEqual(8);
    expect(broken.reduce((a, b) => a + b, 0) / broken.length).toBeGreaterThanOrEqual(12);
  }, 60_000);

  it("つよい CPU は、やさしい CPU より多く勝つ", () => {
    let hard = 0;
    let easy = 0;
    for (let seed = 1; seed <= 20; seed++) {
      // スタート位置の有利・不利が出ないように、半分は入れかえる
      const swap = seed % 2 === 0;
      const s = play(swap ? ["e", "h"] : ["h", "e"], swap ? ["easy", "hard"] : ["hard", "easy"], seed, CONFIG.DRAW_MS / CONFIG.TICK_MS);
      if (s.result?.kind === "win") (s.result.winnerId === "h" ? hard++ : easy++);
    }
    expect(hard).toBeGreaterThan(easy * 2);
  }, 120_000);

  it("どのステージでも、CPU どうしの試合が最後まで進み、多くは決着する", () => {
    let wins = 0;
    let rounds = 0;
    for (const stage of ["normal", "hard", "open", "max"] as const) {
      for (let seed = 1; seed <= 5; seed++) {
        const s = play(["a", "b", "c"], ["normal", "hard", "easy"], seed, CONFIG.DRAW_MS / CONFIG.TICK_MS, stage);
        rounds++;
        expect(s.result).not.toBeNull();
        if (s.result?.kind === "win") wins++;
      }
    }
    expect(wins).toBeGreaterThanOrEqual(rounds * 0.6);
  }, 120_000);
});
