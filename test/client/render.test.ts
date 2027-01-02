import { describe, expect, it } from "vitest";
import { AIM, BADGE, BOSS_SCALE, BOSS_WARN, drawRound, GAUGE, HEAT, POISON, type BoardPen } from "../../src/client/render";
import { BOSS_COLORS, ENEMY_COLORS } from "../../src/client/text";
import { BOSS_KINDS, setupBoss } from "../../src/game/bosses";
import { ENEMY_KINDS, setupEnemy } from "../../src/game/enemies";
import { toPublicRound } from "../../src/game/round";
import type { Bomb, BossKind, EnemyKind, RoundState } from "../../src/game/types";
import { fromAscii } from "../game/helpers";
import { points, record, spikeTips } from "./pen";

const T = 24;
/** (2,1) にボムが1つある盤面を描いて、呼ばれたメソッドを返す */
const drawn = (bomb: Partial<Bomb>, nowMs = 0) => {
  const s = fromAscii(["#####", "#1o.#", "#...#", "#..2#", "#####"]);
  Object.assign(s.bombs[0], bomb);
  return record((p) =>
    drawRound(p as BoardPen, toPublicRound(s), { selfId: "p1", tilePx: T, nowMs, sinceMs: 0, colors: {} }),
  );
};

describe("盤面のボム", () => {
  it("貫通ボムだけに、トゲを8本描く。普通のボムとリモコンボムには描かない", () => {
    expect(spikeTips(drawn({ pierce: true }))).toBe(8);
    expect(spikeTips(drawn({}))).toBe(0);
    expect(spikeTips(drawn({ remote: true }))).toBe(0);
  });

  it("滑っているときも、飛んでいるときも、トゲを描く", () => {
    expect(spikeTips(drawn({ pierce: true, slide: { dir: "right", progressMs: 50 } }))).toBe(8);
    expect(spikeTips(drawn({ pierce: true, flight: { fromX: 1, fromY: 1, toX: 2, toY: 1, progressMs: 150 } }))).toBe(8);
  });

  it("トゲは、ボムがいちばんふくらんだときも、マスの中に収まる", () => {
    // ふくらみは 1 + 0.06 * sin(nowMs / 120)。nowMs = 60π で、いちばん大きい
    const calls = drawn({ pierce: true }, 60 * Math.PI);
    const cx = 2 * T + T / 2;
    const cy = 1 * T + T / 2;
    const mine = points(calls).filter(([x, y]) => Math.hypot(x - cx, y - cy) <= T * 0.6);
    expect(mine.length).toBeGreaterThan(8);
    for (const [x, y, r = 0] of mine) {
      expect(x - r).toBeGreaterThanOrEqual(2 * T);
      expect(x + r).toBeLessThanOrEqual(3 * T);
      expect(y - r).toBeGreaterThanOrEqual(1 * T);
      expect(y + r).toBeLessThanOrEqual(2 * T);
    }
  });
});

describe("やられた人が投げる予定のマス", () => {
  const drawAim = (aim: { x: number; y: number } | null) => {
    const s = fromAscii(["#####", "#1..#", "#...#", "#..2#", "#####"]);
    s.players[0].alive = false;
    s.players[0].aim = aim;
    return record((p) => drawRound(p as BoardPen, toPublicRound(s), { selfId: "p2", tilePx: T, nowMs: 0, sinceMs: 0, colors: {} }));
  };
  /** そのメソッドを呼んだときに、直前に設定されていた色 */
  const styleAt = (calls: ReturnType<typeof drawAim>, i: number, prop: string) =>
    calls.slice(0, i).reverse().find((c) => c.name === `${prop}=`)?.args[0];

  it("投げる予定のマスを赤くぬり、赤い枠で囲む（生きている人の画面にも出す）", () => {
    const calls = drawAim({ x: 2, y: 2 });
    const fill = calls.findIndex((c) => c.name === "fillRect" && c.args.join() === [2 * T, 2 * T, T, T].join() && styleAt(calls, calls.indexOf(c), "fillStyle") === AIM.fill);
    expect(fill).toBeGreaterThanOrEqual(0);
    const frame = calls.findIndex((c) => c.name === "strokeRect" && styleAt(calls, calls.indexOf(c), "strokeStyle") === AIM.line);
    expect(frame).toBeGreaterThanOrEqual(0);
    const [x, y, w, h] = calls[frame].args as number[];
    expect(x).toBeGreaterThanOrEqual(2 * T);
    expect(y).toBeGreaterThanOrEqual(2 * T);
    expect(x + w).toBeLessThanOrEqual(3 * T);
    expect(y + h).toBeLessThanOrEqual(3 * T);
  });

  it("投げる予定のマスがないときは、赤くぬらない", () => {
    const calls = drawAim(null);
    expect(calls.some((c) => c.name === "fillStyle=" && c.args[0] === AIM.fill)).toBe(false);
  });
});

describe("ふしぎな びんの状態のキャラ", () => {
  const drawWith = (alive: boolean, curse: { kind: "fastFeet"; remainingMs: number } | null) => {
    const s = fromAscii(["#####", "#1..#", "#...#", "#..2#", "#####"]);
    s.players[0].alive = alive;
    s.players[0].curse = curse;
    return record((p) => drawRound(p as BoardPen, toPublicRound(s), { selfId: "p2", tilePx: T, nowMs: 0, sinceMs: 0, colors: {} }));
  };
  /** 状態の絵の白い丸（BADGE.fill でぬった丸）の中心と半径 */
  const badges = (calls: ReturnType<typeof drawWith>) =>
    calls.flatMap((c, i) => {
      if (c.name !== "arc") return [];
      const fill = calls.slice(0, i).reverse().find((x) => x.name === "fillStyle=")?.args[0];
      return fill === BADGE.fill ? [c.args as number[]] : [];
    });

  it("状態のキャラには、頭の上に状態の絵を描く（ほかの人の画面にも出す）", () => {
    const found = badges(drawWith(true, { kind: "fastFeet", remainingMs: 5000 }));
    expect(found).toHaveLength(1);
    const [x, y] = found[0];
    expect(x).toBeCloseTo(1 * T + T / 2);
    expect(y).toBeLessThan(1 * T + T / 2 - T * 0.4);
  });

  it("状態でないキャラと、やられたキャラには、描かない", () => {
    expect(badges(drawWith(true, null))).toEqual([]);
    expect(badges(drawWith(false, { kind: "fastFeet", remainingMs: 5000 }))).toEqual([]);
  });
});


describe("ストーリーの敵", () => {
  /** 敵（3, 3 のマス）を描く。change で、描く前の盤面を変えられる */
  const drawEnemy = (kind: EnemyKind = "basic", change: (s: RoundState) => void = () => {}, nowMs = 0) => {
    const s = fromAscii(["#####", "#1..#", "#...#", "#..2#", "#####"]);
    s.players[1].id = "enemy-0";
    setupEnemy(s.players[1], kind);
    change(s);
    return record((p) => drawRound(p as BoardPen, toPublicRound(s), { selfId: "p1", tilePx: T, nowMs, sinceMs: 0, colors: { p1: "#e5484d" } }));
  };
  const bodyAt = (calls: ReturnType<typeof drawEnemy>, tx: number) =>
    calls.findIndex((c) => c.name === "arc" && (c.args as number[])[2] === Math.round(T * 0.4 * 10) / 10 && (c.args as number[])[0] === tx * T + T / 2);
  /** そのマスの中に引いた線の数（まゆげ） */
  const linesIn = (calls: ReturnType<typeof drawEnemy>, tx: number, ty: number) =>
    calls.filter((c) => {
      if (c.name !== "moveTo" && c.name !== "lineTo") return false;
      const [x, y] = c.args as number[];
      return x >= tx * T && x <= (tx + 1) * T && y >= ty * T && y <= (ty + 1) * T;
    }).length;

  it("敵は、種類ごとの色の丸い体で描く（待機画面の色の一覧にはいないため）", () => {
    for (const kind of ENEMY_KINDS) {
      const calls = drawEnemy(kind);
      const body = bodyAt(calls, 3);
      expect(body, kind).toBeGreaterThanOrEqual(0);
      expect(calls.slice(0, body).reverse().find((c) => c.name === "fillStyle=")?.args[0], kind).toBe(ENEMY_COLORS[kind]);
    }
    expect(new Set(Object.values(ENEMY_COLORS)).size).toBe(ENEMY_KINDS.length);
  });

  it("アイスだけ、頭の上に氷のかけらを描く（体より上に点がある）", () => {
    const cy = 3 * T + T / 2;
    // 線（moveTo と lineTo）で描いた点だけを数える（床のマスの四角の角は数えない）
    const above = (kind: EnemyKind) =>
      drawEnemy(kind)
        .filter((c) => c.name === "moveTo" || c.name === "lineTo")
        .map((c) => c.args as number[])
        .filter(([x, y]) => Math.abs(x - (3 * T + T / 2)) <= T * 0.5 && y < cy - T * 0.42 && y > 2 * T).length;
    expect(above("ice")).toBeGreaterThan(0);
    expect(above("basic")).toBe(0);
  });

  it("毒の床のマスを、毒の色でぬる。毒の床がなければ、毒の色は使わない", () => {
    /** そのマスいっぱいの四角を、毒の色でぬったか（床の色は、その前にぬる） */
    const poisoned = (calls: ReturnType<typeof drawEnemy>, tx: number, ty: number) =>
      calls.some(
        (c, i) =>
          c.name === "fillRect" &&
          c.args.join() === [tx * T, ty * T, T, T].join() &&
          calls.slice(0, i).reverse().find((d) => d.name === "fillStyle=")?.args[0] === POISON.fill,
      );
    expect(poisoned(drawEnemy("poison", (s) => (s.poisonFloors = [{ x: 2, y: 2, remainingMs: 1000 }])), 2, 2)).toBe(true);
    expect(poisoned(drawEnemy("poison"), 2, 2)).toBe(false);
  });

  it("よろいが取れてやられない間のアーマーは、点滅する（消えているときは体を描かない）", () => {
    const guarded = (nowMs: number) => drawEnemy("armor", (s) => (s.players[1].enemy = { kind: "armor", armor: false, guardMs: 500 }), nowMs);
    const shown = [0, 100, 200, 300].map((ms) => bodyAt(guarded(ms), 3) >= 0);
    expect(shown).toContain(true);
    expect(shown).toContain(false);
    expect(bodyAt(drawEnemy("armor", () => {}, 100), 3)).toBeGreaterThanOrEqual(0);
  });

  it("敵にだけ、こわい目つきのまゆげを描く", () => {
    const calls = drawEnemy();
    expect(linesIn(calls, 3, 3)).toBeGreaterThanOrEqual(4);
    expect(linesIn(calls, 1, 1)).toBe(0);
  });
});

describe("ストーリーのボス", () => {
  /** ボス（4, 3 のマス）を描く。change で、描く前の盤面を変えられる */
  const drawBoss = (kind: BossKind = "golem", change: (s: RoundState) => void = () => {}, nowMs = 0) => {
    const s = fromAscii(["#######", "#1....#", "#.....#", "#...2.#", "#.....#", "#######"]);
    s.players[1].id = "enemy-0";
    setupBoss(s.players[1], kind);
    change(s);
    return record((p) => drawRound(p as BoardPen, toPublicRound(s), { selfId: "p1", tilePx: T, nowMs, sinceMs: 0, colors: { p1: "#e5484d" } }));
  };
  type Calls = ReturnType<typeof drawBoss>;
  const R = Math.round(T * 0.4 * BOSS_SCALE * 10) / 10;
  const CX = 4 * T + T / 2;
  const CY = 3 * T + T / 2;
  const bodyAt = (calls: Calls) => calls.findIndex((c) => c.name === "arc" && (c.args as number[])[2] === R && (c.args as number[])[0] === CX);
  const styleAt = (calls: Calls, i: number) => calls.slice(0, i).reverse().find((c) => c.name === "fillStyle=")?.args[0];
  /** その色でぬった四角（fillRect）の引数 */
  const rectsOf = (calls: Calls, color: string) =>
    calls.flatMap((c, i) => (c.name === "fillRect" && styleAt(calls, i) === color ? [c.args as number[]] : []));

  it("ボスは、ふつうのキャラより大きい丸（1マスからはみ出す）で、種類ごとの色で描く", () => {
    expect(T * 0.4 * BOSS_SCALE).toBeGreaterThan(T / 2);
    for (const kind of BOSS_KINDS) {
      const calls = drawBoss(kind);
      const body = bodyAt(calls);
      expect(body, kind).toBeGreaterThanOrEqual(0);
      expect(styleAt(calls, body), kind).toBe(BOSS_COLORS[kind]);
    }
    const colors = [...Object.values(BOSS_COLORS), ...Object.values(ENEMY_COLORS)];
    expect(new Set(colors).size).toBe(colors.length);
  });

  it("頭の上に、残りの体力のゲージを描く。減った分だけ短くなる", () => {
    const [full] = rectsOf(drawBoss("golem"), GAUGE.fill);
    const [one] = rectsOf(drawBoss("golem", (s) => (s.players[1].boss!.hp = 1)), GAUGE.fill);
    expect(full[1] + full[3]).toBeLessThan(CY - R);
    expect(one[2]).toBeCloseTo(full[2] / 3, 1);
    expect(rectsOf(drawBoss("golem", (s) => (s.players[1].boss!.hp = 0)), GAUGE.fill)).toEqual([]);
  });

  it("爆風に当たってやられない間は、点滅する（消えているときも、ゲージは出す）", () => {
    const guarded = (nowMs: number) => drawBoss("golem", (s) => (s.players[1].boss!.guardMs = 500), nowMs);
    const shown = [0, 100, 200, 300].map((ms) => bodyAt(guarded(ms)) >= 0);
    expect(shown).toContain(true);
    expect(shown).toContain(false);
    for (const ms of [0, 100]) expect(rectsOf(guarded(ms), GAUGE.fill).length).toBe(1);
    expect(bodyAt(drawBoss("golem", () => {}, 100))).toBeGreaterThanOrEqual(0);
  });

  it("こうげきの予告は、そのマスを種類ごとの色で光らせる（点滅する）", () => {
    for (const kind of ["golem", "crystal", "magma"] as const) {
      const warn = (nowMs: number) =>
        drawBoss(kind, (s) => (s.bossAttacks = [{ x: 2, y: 2, kind, warnMs: 1000, remainingMs: 500 }]), nowMs);
      const lit = [0, 150, 300, 450].map((ms) => rectsOf(warn(ms), BOSS_WARN[kind]).some((r) => r.join() === [2 * T, 2 * T, T, T].join()));
      expect(lit, kind).toContain(true);
      expect(lit, kind).toContain(false);
    }
    expect(new Set(Object.values(BOSS_WARN)).size).toBe(Object.keys(BOSS_WARN).length);
  });

  it("始まったこうげきは、マグマは熱い色でぬり、クリスタルはマスの中にとがった形を描く", () => {
    const hit = (kind: "crystal" | "magma", warnMs: number) =>
      drawBoss(kind, (s) => (s.bossAttacks = [{ x: 2, y: 2, kind, warnMs, remainingMs: 500 }]));
    const inTile = (calls: Calls) =>
      calls.filter((c) => (c.name === "moveTo" || c.name === "lineTo") && (c.args as number[])[0] >= 2 * T && (c.args as number[])[0] <= 3 * T && (c.args as number[])[1] >= 2 * T && (c.args as number[])[1] <= 3 * T).length;
    expect(rectsOf(hit("magma", 0), HEAT.fill).some((r) => r.join() === [2 * T, 2 * T, T, T].join())).toBe(true);
    expect(rectsOf(hit("magma", 1000), HEAT.fill)).toEqual([]);
    expect(inTile(hit("crystal", 0))).toBeGreaterThan(0);
    expect(inTile(hit("crystal", 1000))).toBe(0);
  });
});
