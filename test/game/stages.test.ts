import { describe, expect, it } from "vitest";
import { createRound } from "../../src/game/board";
import { createMatch, tickMatch } from "../../src/game/match";
import { mulberry32 } from "../../src/game/rng";
import { isStageChoice, pickStage, STAGE_CHOICES } from "../../src/game/stages";
import type { RoundState } from "../../src/game/types";
import { CONFIG } from "../../src/shared/config";

const at = (s: RoundState, x: number, y: number) => s.tiles[y * s.width + x];
/** スタート位置と、その隣の2マス */
const SAFE = [[1, 1], [2, 1], [1, 2], [13, 1], [12, 1], [13, 2], [1, 11], [2, 11], [1, 10], [13, 11], [12, 11], [13, 10]];
/** 外周と柱（いつもの盤面の、こわれない壁） */
const isFrame = (x: number, y: number) => x === 0 || y === 0 || x === 14 || y === 12 || (x % 2 === 0 && y % 2 === 0);
const SEEDS = Array.from({ length: 30 }, (_, i) => i + 1);
const STAT_ITEMS = ["bomb", "fire", "speed", "fullFire"];

/** 壁でないマスが、どこからでも全部行き来できるか */
function allConnected(s: RoundState): boolean {
  const open = s.tiles.map((t, i) => (t === "wall" ? -1 : i)).filter((i) => i >= 0);
  const seen = new Set([open[0]]);
  const queue = [open[0]];
  while (queue.length > 0) {
    const i = queue.pop()!;
    for (const n of [i - 1, i + 1, i - s.width, i + s.width]) {
      if (s.tiles[n] !== "wall" && !seen.has(n)) {
        seen.add(n);
        queue.push(n);
      }
    }
  }
  return seen.size === open.length;
}

const extraWalls = (s: RoundState) => s.tiles.filter((t, i) => t === "wall" && !isFrame(i % s.width, Math.floor(i / s.width))).length;

describe("ステージの選び方", () => {
  it("選べるのは、いつもの・かたい ブロック・ひろば・みんな さいきょう・おまかせの5つ", () => {
    expect(STAGE_CHOICES).toEqual(["normal", "hard", "open", "max", "random"]);
    expect(STAGE_CHOICES.every(isStageChoice)).toBe(true);
    expect([isStageChoice("x"), isStageChoice(undefined), isStageChoice(1), isStageChoice("toString")]).toEqual([false, false, false, false]);
  });

  it("おまかせでなければ、選んだステージのまま", () => {
    expect((["normal", "hard", "open", "max"] as const).map((id) => pickStage(id, () => 0.5))).toEqual(["normal", "hard", "open", "max"]);
  });

  it("おまかせなら、乱数で4つのどれかになる", () => {
    expect([0, 0.3, 0.6, 0.99].map((r) => pickStage("random", () => r))).toEqual(["normal", "hard", "open", "max"]);
  });
});

describe("いつもの", () => {
  it("ステージを指定しないときと同じ盤面になる", () => {
    expect(createRound(["a", "b"], mulberry32(7), "normal")).toEqual(createRound(["a", "b"], mulberry32(7)));
  });
});

describe("かたい ブロック", () => {
  it("外周と柱のほかにも、こわれない壁がある", () => {
    for (const seed of SEEDS) {
      const n = extraWalls(createRound(["a", "b"], mulberry32(seed), "hard"));
      expect(n).toBeGreaterThan(0);
      expect(n).toBeLessThanOrEqual(CONFIG.HARD_WALL_GROUPS * 4);
    }
  });

  it("こわれない壁は、左右と上下が対称", () => {
    for (const seed of SEEDS) {
      const s = createRound(["a", "b"], mulberry32(seed), "hard");
      for (let y = 0; y < 13; y++) {
        for (let x = 0; x < 15; x++) {
          const wall = at(s, x, y) === "wall";
          expect([at(s, 14 - x, y) === "wall", at(s, x, 12 - y) === "wall"]).toEqual([wall, wall]);
        }
      }
    }
  });

  it("スタート位置と隣の2マスには置かない", () => {
    for (const seed of SEEDS) {
      const s = createRound(["a", "b"], mulberry32(seed), "hard");
      for (const [x, y] of SAFE) expect(at(s, x, y)).toBe("floor");
    }
  });

  it("壁でないマスは、全部つながっている（とじこめられる場所がない）", () => {
    for (const seed of SEEDS) expect(allConnected(createRound(["a", "b"], mulberry32(seed), "hard"))).toBe(true);
  });

  it("置き場所は、ラウンドごとに変わる", () => {
    const layouts = new Set(SEEDS.map((seed) => createRound(["a", "b"], mulberry32(seed), "hard").tiles.map((t) => (t === "wall" ? "#" : ".")).join("")));
    expect(layouts.size).toBeGreaterThan(20);
  });

  it("こわれるブロックと、その下のアイテムは、今までどおり入る", () => {
    const s = createRound(["a", "b"], mulberry32(1), "hard");
    expect(s.tiles.filter((t) => t === "block").length).toBeGreaterThan(30);
    expect(Object.keys(s.hiddenItems).length).toBeGreaterThan(0);
  });
});

describe("ひろば", () => {
  it("こわれるブロックがなく、柱は残る", () => {
    const s = createRound(["a", "b"], mulberry32(3), "open");
    expect(s.tiles.includes("block")).toBe(false);
    for (let y = 0; y < 13; y++) for (let x = 0; x < 15; x++) expect(at(s, x, y) === "wall").toBe(isFrame(x, y));
  });

  it("はじめから、アイテムが床に置いてある。スタート位置と隣の2マスには置かない", () => {
    for (const seed of SEEDS) {
      const s = createRound(["a", "b"], mulberry32(seed), "open");
      expect(s.items.length).toBe(CONFIG.OPEN_ITEMS);
      expect(new Set(s.items.map((it) => `${it.x},${it.y}`)).size).toBe(CONFIG.OPEN_ITEMS);
      for (const it of s.items) {
        expect(at(s, it.x, it.y)).toBe("floor");
        expect(SAFE.some(([x, y]) => x === it.x && y === it.y)).toBe(false);
      }
      expect(s.hiddenItems).toEqual({});
    }
  });
});

describe("みんな さいきょう", () => {
  it("全員が、はじめから火力・スピード・ボムの数が上限", () => {
    const s = createRound(["a", "b", "c", "d"], mulberry32(1), "max");
    for (const p of s.players) {
      expect(p).toMatchObject({ maxBombs: CONFIG.MAX_BOMBS, fire: CONFIG.MAX_FIRE, speedLevel: CONFIG.MAX_SPEED_LEVEL });
    }
  });

  it("ブロックの下に、強さのアイテム（ボム・炎・くつ・大きな炎）はかくれていない", () => {
    const kinds = SEEDS.flatMap((seed) => Object.values(createRound(["a", "b"], mulberry32(seed), "max").hiddenItems));
    expect(kinds.length).toBeGreaterThan(100);
    expect(kinds.filter((k) => STAT_ITEMS.includes(k))).toEqual([]);
    expect(new Set(kinds)).toEqual(new Set(["speedDown", "wallPass", "kick", "punch", "pierce", "remote", "potion"]));
  });

  it("盤面は、いつもと同じ作り（柱とこわれるブロック）", () => {
    const s = createRound(["a", "b"], mulberry32(1), "max");
    expect(extraWalls(s)).toBe(0);
    expect(s.tiles.filter((t) => t === "block").length).toBeGreaterThan(30);
  });
});

describe("試合とステージ", () => {
  const nextRound = (m: ReturnType<typeof createMatch>, rng: () => number) => {
    m.round.players[1].alive = false;
    tickMatch(m, {}, rng);
    for (let i = 0; i < CONFIG.ROUND_RESULT_MS / CONFIG.TICK_MS; i++) tickMatch(m, {}, rng);
  };

  it("選んだステージで、どのラウンドも作る", () => {
    const rng = mulberry32(5);
    const m = createMatch(["a", "b"], rng, "open");
    expect(m.round.tiles.includes("block")).toBe(false);
    nextRound(m, rng);
    expect(m.roundNo).toBe(2);
    expect(m.round.tiles.includes("block")).toBe(false);
  });

  it("おまかせなら、ラウンドごとに乱数で選び直す", () => {
    let r = 0;
    const rng = () => r;
    const m = createMatch(["a", "b"], rng, "random");
    expect(m.round.players[0].fire).toBe(CONFIG.START_FIRE); // 0 なら いつもの
    r = 0.99;
    nextRound(m, rng);
    expect(m.round.players[0].fire).toBe(CONFIG.MAX_FIRE); // 0.99 なら みんな さいきょう
  });

  it("ステージを指定しないときは、いつもの", () => {
    const m = createMatch(["a", "b"], mulberry32(7));
    expect(m.round).toEqual(createRound(["a", "b"], mulberry32(7)));
  });
});
