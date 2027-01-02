import { describe, expect, it } from "vitest";
import { CPU_LEVELS, cpuInput, newCpuMemory, type CpuMemory } from "../../src/game/cpu";
import { BOSS_KINDS } from "../../src/game/bosses";
import { ENEMY_KINDS } from "../../src/game/enemies";
import { mulberry32 } from "../../src/game/rng";
import { createStory, enemyId, foeLevels, isEnemyId, isStoryStage, ISLANDS, STORY_STAGES, storyOutcome, tickStory, type StoryState } from "../../src/game/story";
import { STAGE_IDS } from "../../src/game/stages";
import type { PlayerInput, RoundState } from "../../src/game/types";
import { CONFIG } from "../../src/shared/config";

const W = CONFIG.BOARD_W;
const H = CONFIG.BOARD_H;
const idle = (): PlayerInput => ({ dir: null, bomb: false, detonate: false, throwAt: null });
const ticks = (ms: number) => Math.round(ms / CONFIG.TICK_MS);
const at = (s: RoundState, id: string) => {
  const p = s.players.find((q) => q.id === id)!;
  return { x: p.x, y: p.y };
};

/** スタート地点から、壁でないマスを2歩までたどったマス */
function near(s: RoundState, x: number, y: number): number[] {
  const seen = new Set([y * W + x]);
  let frontier = [y * W + x];
  for (let step = 0; step < 2; step++) {
    const next: number[] = [];
    for (const i of frontier) {
      for (const n of [i - 1, i + 1, i - W, i + W]) {
        if (s.tiles[n] !== "wall" && !seen.has(n)) {
          seen.add(n);
          next.push(n);
        }
      }
    }
    frontier = next;
  }
  return [...seen];
}

describe("ストーリーのステージ", () => {
  it("森の島に、ふつうのステージが3つある。どれも今の盤面の作り方を使い、敵は1〜3人", () => {
    const normal = STORY_STAGES.filter((st) => !st.boss);
    expect(normal).toHaveLength(3);
    for (const st of normal) {
      expect(st.island).toBe("forest");
      expect(STAGE_IDS).toContain(st.board);
      expect(st.enemies.length).toBeGreaterThanOrEqual(1);
      expect(st.enemies.length).toBeLessThanOrEqual(3);
      for (const e of st.enemies) {
        expect(CPU_LEVELS).toContain(e.level);
        expect(ENEMY_KINDS).toContain(e.kind);
      }
    }
  });

  it("1-1 はふつうの敵だけ。1-2 でポイズンが1人、1-3 でポイズンが2人まざる", () => {
    const kinds = STORY_STAGES.map((st) => st.enemies.map((e) => e.kind));
    expect(kinds[0].every((k) => k === "basic")).toBe(true);
    expect(kinds[1].filter((k) => k === "poison")).toHaveLength(1);
    expect(kinds[2].filter((k) => k === "poison")).toHaveLength(2);
    expect(kinds.flat().every((k) => k === "basic" || k === "poison")).toBe(true);
  });

  it("森の島の4つめ（1-4）は、ボスのエンシェントゴーレムだけが出る", () => {
    expect(STORY_STAGES).toHaveLength(4);
    expect(STORY_STAGES[3]).toMatchObject({ island: "forest", enemies: [], boss: { kind: "golem" } });
    expect(CPU_LEVELS).toContain(STORY_STAGES[3].boss!.level);
    expect(STAGE_IDS).toContain(STORY_STAGES[3].board);
  });

  it("ボスは、島の最後のステージにだけ、1体出る。ボスのステージのほかの敵は2人まで（まん中はボスが使う）", () => {
    for (const island of ISLANDS) {
      const mine = STORY_STAGES.filter((st) => st.island === island);
      expect(mine.map((st) => !!st.boss), island).toEqual(mine.map((_, i) => i === mine.length - 1));
    }
    for (const st of STORY_STAGES.filter((x) => x.boss)) {
      expect(BOSS_KINDS).toContain(st.boss!.kind);
      expect(st.enemies.length).toBeLessThanOrEqual(2);
    }
  });

  it("ステージの敵の強さは、ふつうの敵の順に並べ、ボスがいれば最後に足す（敵の id の順と同じ）", () => {
    expect(foeLevels(STORY_STAGES[0])).toEqual(STORY_STAGES[0].enemies.map((e) => e.level));
    expect(foeLevels(STORY_STAGES[3])).toEqual([STORY_STAGES[3].boss!.level]);
  });

  it("ステージの番号として使えるのは、0 から ステージの数 - 1 までの整数だけ", () => {
    const n = STORY_STAGES.length;
    expect([0, 1, n - 1].map(isStoryStage)).toEqual([true, true, true]);
    expect([-1, n, 1.5, "1", null].map(isStoryStage)).toEqual([false, false, false, false, false]);
  });

  it("敵の id は enemy- で始まり、人や CPU と対戦する（#34）の CPU と見分けられる", () => {
    expect(enemyId(0)).toBe("enemy-0");
    expect([isEnemyId("enemy-2"), isEnemyId("cpu-1"), isEnemyId("3f2a")]).toEqual([true, false, false]);
  });
});

describe("ボスのステージ", () => {
  const BOSS = STORY_STAGES.findIndex((st) => st.boss);
  /** 登場の画面が終わるまで進める */
  const skipIntro = (s: StoryState) => {
    for (let i = 0; i < ticks(CONFIG.BOSS_INTRO_MS); i++) tickStory(s, { あき: idle() }, mulberry32(3));
  };

  it("ボスは盤面のまん中から始まり、決めた体力を持つ。ふつうの敵の特徴はつかない", () => {
    const s = createStory(BOSS, ["あき"], mulberry32(1));
    expect(s.round.players.map((p) => p.id)).toEqual(["あき", "enemy-0"]);
    const boss = s.round.players[1];
    expect(at(s.round, "enemy-0")).toEqual({ x: (W - 1) / 2, y: (H - 1) / 2 });
    expect(boss.boss).toMatchObject({ kind: "golem", hp: CONFIG.BOSS_HP.golem, maxHp: CONFIG.BOSS_HP.golem });
    expect(boss.enemy).toBeUndefined();
  });

  it("始めてから登場の画面の間は、盤面を動かさない（押しても動かない）。最初の更新で、ボスの登場を知らせる", () => {
    const s = createStory(BOSS, ["あき"], mulberry32(1));
    expect(s.phase).toBe("intro");
    const start = at(s.round, "あき");
    const right = { ...idle(), dir: "right" as const };
    expect(tickStory(s, { あき: right }, mulberry32(2))).toEqual([{ type: "intro", boss: "golem" }]);
    for (let i = 1; i < ticks(CONFIG.BOSS_INTRO_MS); i++) expect(tickStory(s, { あき: right }, mulberry32(2))).toEqual([]);
    expect(s.phase).toBe("playing");
    expect(s.round.elapsedMs).toBe(0);
    expect(at(s.round, "あき")).toEqual(start);
    tickStory(s, { あき: right }, mulberry32(2));
    expect(s.round.elapsedMs).toBe(CONFIG.TICK_MS);
  });

  it("ふつうのステージには、登場の画面がない（すぐに盤面が動く）", () => {
    const s = createStory(0, ["あき"], mulberry32(1));
    expect(s.phase).toBe("playing");
    expect(tickStory(s, { あき: idle() }, mulberry32(2))).toEqual([]);
    expect(s.round.elapsedMs).toBe(CONFIG.TICK_MS);
  });

  it("ストーリーの更新では、ボスのこうげきも進む（ゴーレムが岩の予告を出す）", () => {
    const s = createStory(BOSS, ["あき"], mulberry32(1));
    skipIntro(s);
    for (let i = 0; i < ticks(CONFIG.GOLEM_SKILL_MS); i++) tickStory(s, { あき: idle() }, mulberry32(3));
    expect(s.round.bossAttacks?.filter((a) => a.kind === "golem")).toHaveLength(CONFIG.GOLEM_ROCKS);
  });

  it("ボスをたおすとクリア", () => {
    const s = createStory(BOSS, ["あき"], mulberry32(1));
    skipIntro(s);
    s.round.players[1].alive = false;
    expect(tickStory(s, { あき: idle() }, mulberry32(2))).toEqual([{ type: "end", cleared: true }]);
  });
});

describe("ストーリーのステージを始める", () => {
  it("敵には、ステージで決めた種類がつく。人にはつかない", () => {
    const s = createStory(2, ["あき"], mulberry32(1));
    const kinds = STORY_STAGES[2].enemies.map((e) => e.kind);
    expect(s.round.players.filter((p) => isEnemyId(p.id)).map((p) => p.enemy?.kind)).toEqual(kinds);
    expect(s.round.players.find((p) => p.id === "あき")!.enemy).toBeUndefined();
  });

  it("ストーリーの更新では、敵の特徴も進む（毒の床にふれた人は、ボムを置けなくなる）", () => {
    const s = createStory(1, ["あき"], mulberry32(1));
    const me = at(s.round, "あき");
    s.round.poisonFloors = [{ ...me, remainingMs: 3000 }];
    tickStory(s, { あき: idle() }, mulberry32(2));
    expect(s.round.players.find((p) => p.id === "あき")!.curse?.kind).toBe("noBomb");
  });

  it("1人のとき: 人は左上、敵は右上と右下から始める", () => {
    const s = createStory(0, ["あき"], mulberry32(1));
    expect(s.round.players.map((p) => p.id)).toEqual(["あき", "enemy-0", "enemy-1"]);
    expect(at(s.round, "あき")).toEqual({ x: 1, y: 1 });
    expect(at(s.round, "enemy-0")).toEqual({ x: W - 2, y: 1 });
    expect(at(s.round, "enemy-1")).toEqual({ x: W - 2, y: H - 2 });
    expect(s).toMatchObject({ stage: 0, humanIds: ["あき"], phase: "playing", cleared: null });
  });

  it("2人のとき: 人は左上と左下、3人目の敵はまん中から始める", () => {
    const three = STORY_STAGES.findIndex((st) => st.enemies.length === 3);
    const s = createStory(three, ["あき", "ぶん"], mulberry32(2));
    expect(s.round.players.map((p) => at(s.round, p.id))).toEqual([
      { x: 1, y: 1 },
      { x: 1, y: H - 2 },
      { x: W - 2, y: 1 },
      { x: W - 2, y: H - 2 },
      { x: 7, y: 6 },
    ]);
  });

  it("どのステージでも、スタート地点から2歩までのマスには、こわせるブロックを置かない（最初のボムから逃げられる）", () => {
    for (let stage = 0; stage < STORY_STAGES.length; stage++) {
      for (let seed = 1; seed <= 20; seed++) {
        const s = createStory(stage, ["あき", "ぶん"], mulberry32(seed));
        for (const p of s.round.players) {
          for (const i of near(s.round, p.x, p.y)) expect(s.round.tiles[i], `stage ${stage} seed ${seed} ${p.id}`).toBe("floor");
        }
      }
    }
  });

  it("どのステージでも、壁でないマスは1つにつながっている（とじこめられる場所がない）", () => {
    for (let stage = 0; stage < STORY_STAGES.length; stage++) {
      for (let seed = 1; seed <= 20; seed++) {
        const { round } = createStory(stage, ["あき"], mulberry32(seed));
        const open = round.tiles.flatMap((t, i) => (t === "wall" ? [] : [i]));
        const seen = new Set([open[0]]);
        const stack = [open[0]];
        while (stack.length > 0) {
          const i = stack.pop()!;
          for (const n of [i - 1, i + 1, i - W, i + W]) {
            if (round.tiles[n] !== "wall" && !seen.has(n)) {
              seen.add(n);
              stack.push(n);
            }
          }
        }
        expect(seen.size, `stage ${stage} seed ${seed}`).toBe(open.length);
      }
    }
  });
});

describe("クリアと失敗", () => {
  const story = () => createStory(0, ["あき", "ぶん"], mulberry32(3));
  const kill = (s: StoryState, ...ids: string[]) => {
    for (const p of s.round.players) if (ids.includes(p.id)) p.alive = false;
  };

  it("敵が残っていて、人も生きていれば、まだ決まらない", () => {
    const s = story();
    kill(s, "enemy-0", "あき");
    expect(storyOutcome(s.round, s.humanIds)).toBeNull();
  });

  it("敵を全部たおして、人が1人でも生きていればクリア", () => {
    const s = story();
    kill(s, "enemy-0", "enemy-1", "あき");
    expect(storyOutcome(s.round, s.humanIds)).toBe(true);
  });

  it("人が全員やられたら失敗。敵と同時にやられたときも失敗", () => {
    const s = story();
    kill(s, "あき", "ぶん");
    expect(storyOutcome(s.round, s.humanIds)).toBe(false);
    kill(s, "enemy-0", "enemy-1");
    expect(storyOutcome(s.round, s.humanIds)).toBe(false);
  });

  it("3分たって時間切れになったら失敗", () => {
    const s = story();
    s.round.elapsedMs = CONFIG.DRAW_MS - CONFIG.TICK_MS;
    // 全員を盤面のまん中に置き、壁が迫る周はもう全部閉じたことにする（壁に押しつぶされないように）
    const inputs = Object.fromEntries(s.round.players.map((p) => [p.id, idle()]));
    for (const p of s.round.players) {
      p.x = 7;
      p.y = 5;
    }
    s.round.ringsClosed = CONFIG.RING_COUNT;
    const events = tickStory(s, inputs, () => 0);
    expect(events).toEqual([{ type: "end", cleared: false }]);
  });

  it("決まったら「おわり」を1回だけ知らせ、結果を出す時間のあとに「かえる」を知らせる。その間は盤面を動かさない", () => {
    const s = story();
    kill(s, "enemy-0", "enemy-1");
    const inputs = Object.fromEntries(s.round.players.map((p) => [p.id, idle()]));
    expect(tickStory(s, inputs, () => 0)).toEqual([{ type: "end", cleared: true }]);
    expect(s).toMatchObject({ phase: "result", cleared: true });
    const elapsed = s.round.elapsedMs;
    const later: string[] = [];
    for (let t = CONFIG.TICK_MS; t < CONFIG.ROUND_RESULT_MS; t += CONFIG.TICK_MS) later.push(...tickStory(s, inputs, () => 0).map((e) => e.type));
    expect(later).toEqual([]);
    expect(tickStory(s, inputs, () => 0)).toEqual([{ type: "done" }]);
    expect(s.round.elapsedMs).toBe(elapsed);
  });
});

describe("遊んでみる（CPU に人の代わりをさせる）", () => {
  /** 人の代わりの「つよい」CPU 1人で、そのステージを最後まで遊ぶ。敵は人だけを、人は敵だけをねらう */
  function play(stage: number, seed: number): boolean {
    const rng = mulberry32(seed);
    const s = createStory(stage, ["あき"], rng);
    const enemies = new Set(s.round.players.filter((p) => isEnemyId(p.id)).map((p) => p.id));
    const humans = new Set(["あき"]);
    const mem: Record<string, CpuMemory> = Object.fromEntries(s.round.players.map((p) => [p.id, newCpuMemory()]));
    const levels = Object.fromEntries(foeLevels(STORY_STAGES[stage]).map((level, i) => [enemyId(i), level]));
    for (let t = 0; t < (CONFIG.BOSS_INTRO_MS + CONFIG.DRAW_MS) / CONFIG.TICK_MS + 10; t++) {
      const inputs: Record<string, PlayerInput> = {};
      for (const p of s.round.players) {
        inputs[p.id] = enemies.has(p.id)
          ? cpuInput(s.round, p.id, levels[p.id], rng, mem[p.id], humans)
          : cpuInput(s.round, p.id, "hard", rng, mem[p.id], enemies);
      }
      const end = tickStory(s, inputs, rng).find((e) => e.type === "end");
      if (end && end.type === "end") return end.cleared;
    }
    throw new Error("決まらなかった");
  }

  // 8回だけだと、乱数の使い方が少し変わっただけで結果がぶれるので、32回遊ばせる。
  // 手元で約3秒、CI ではテストの時間切れの初期値（5秒）を超えるので、CPU どうしで遊ばせるテストと同じく上限を延ばす
  it("どのステージも、3分までに必ずクリアか失敗が決まり、つよい CPU なら半分以上クリアできる", () => {
    const games = 32;
    for (let stage = 0; stage < STORY_STAGES.length; stage++) {
      let cleared = 0;
      for (let seed = 1; seed <= games; seed++) if (play(stage, seed)) cleared++;
      expect(cleared, `stage ${stage}`).toBeGreaterThanOrEqual(games / 2);
    }
  }, 60_000);
});
