import { describe, expect, it } from "vitest";
import { ENEMY_KINDS, setupEnemy, updateEnemies } from "../../src/game/enemies";
import { moveMsOf } from "../../src/game/movement";
import { tickRound } from "../../src/game/round";
import type { EnemyKind, PlayerInput, RoundState } from "../../src/game/types";
import { CONFIG } from "../../src/shared/config";
import { fromAscii, input } from "./helpers";

/** ストーリーの1回の更新と同じ順（盤面を進めてから、敵の特徴を進める）。人は p1 */
const step = (s: RoundState, inputs: Record<string, PlayerInput> = {}) => {
  tickRound(s, inputs);
  updateEnemies(s, ["p1"]);
};
const byId = (s: RoundState, id: string) => s.players.find((p) => p.id === id)!;
/** going が真の間、進める。試合が決着して盤面が止まっても終わるように、回数に上限をつける */
const stepWhile = (s: RoundState, going: () => boolean, max = 200) => {
  for (let i = 0; going(); i++) {
    if (i >= max) throw new Error("上限まで進めても終わらない");
    step(s);
  }
};

describe("敵の種類", () => {
  it("種類は、ふつう・ポイズン・サンダー・アイス・アーマーの5つ", () => {
    expect(ENEMY_KINDS).toEqual(["basic", "poison", "thunder", "ice", "armor"]);
  });

  it("サンダーは人より足が速い。ほかの種類は、人と同じ速さで始める", () => {
    for (const kind of ENEMY_KINDS) {
      const s = fromAscii(["#####", "#1.2#", "#####"]);
      setupEnemy(byId(s, "p2"), kind);
      const human = moveMsOf(byId(s, "p1"));
      if (kind === "thunder") expect(moveMsOf(byId(s, "p2"))).toBeLessThan(human);
      else expect(moveMsOf(byId(s, "p2"))).toBe(human);
    }
  });

  it("アーマーだけが、よろいを着て始める", () => {
    for (const kind of ENEMY_KINDS) {
      const s = fromAscii(["#####", "#1.2#", "#####"]);
      setupEnemy(byId(s, "p2"), kind);
      expect(byId(s, "p2").enemy).toEqual({ kind, armor: kind === "armor", guardMs: 0 });
    }
  });
});

describe("ポイズンの毒の床", () => {
  const withPoison = (kind: EnemyKind = "poison") => {
    const s = fromAscii(["#########", "#1.....2#", "#########"]);
    setupEnemy(byId(s, "p2"), kind);
    return s;
  };

  it("ポイズンが置いたボムには毒の印がつく。ほかの敵が置いたボムにはつかない", () => {
    for (const kind of ["poison", "basic"] as const) {
      const s = withPoison(kind);
      tickRound(s, { p2: input(null, true) });
      expect(s.bombs).toHaveLength(1);
      expect(!!s.bombs[0].poison).toBe(kind === "poison");
    }
  });

  it("毒の印のボムの爆風のマスにだけ、毒の印がつく", () => {
    const s = withPoison();
    s.bombs.push({ x: 3, y: 1, ownerId: "p2", fuseMs: 0, fire: 1, poison: true });
    s.bombs.push({ x: 5, y: 1, ownerId: "p1", fuseMs: 1000, fire: 1 });
    tickRound(s, {});
    // 連鎖はしない（5 のボムは、3 の爆風の外）
    expect(s.blasts.filter((b) => b.poison).map((b) => b.x).sort()).toEqual([2, 3, 4]);
  });

  it("毒の床は、ポイズンの爆風が消えてから3秒残り、そのあと消える", () => {
    const s = withPoison();
    s.bombs.push({ x: 4, y: 1, ownerId: "p2", fuseMs: 0, fire: 1, poison: true });
    step(s);
    expect(s.blasts.length).toBeGreaterThan(0);
    stepWhile(s, () => s.blasts.length > 0);
    const blastGone = s.elapsedMs;
    expect((s.poisonFloors ?? []).map((f) => f.x).sort()).toEqual([3, 4, 5]);
    stepWhile(s, () => (s.poisonFloors ?? []).length > 0);
    expect(s.elapsedMs - blastGone).toBeGreaterThanOrEqual(CONFIG.POISON_FLOOR_MS - CONFIG.TICK_MS);
    expect(s.elapsedMs - blastGone).toBeLessThanOrEqual(CONFIG.POISON_FLOOR_MS + CONFIG.TICK_MS);
  });

  it("毒の床にふれた人は、5秒ボムを置けない。敵はふれても平気", () => {
    const s = fromAscii(["#######", "#1.2..#", "#######"]);
    setupEnemy(byId(s, "p2"), "poison");
    s.poisonFloors = [
      { x: 1, y: 1, remainingMs: 3000 },
      { x: 3, y: 1, remainingMs: 3000 },
    ];
    step(s);
    expect(byId(s, "p1").curse).toEqual({ kind: "noBomb", remainingMs: CONFIG.POISON_CURSE_MS });
    expect(byId(s, "p2").curse).toBeNull();
    step(s, { p1: input(null, true) });
    expect(s.bombs.filter((b) => b.ownerId === "p1")).toHaveLength(0);
  });
});

describe("アイス", () => {
  it("アイスと同じマスに入った人は、5秒 足が遅くなる", () => {
    const s = fromAscii(["#####", "#1.2#", "#####"]);
    setupEnemy(byId(s, "p2"), "ice");
    byId(s, "p2").x = 1;
    step(s);
    expect(byId(s, "p1").curse).toEqual({ kind: "slowFeet", remainingMs: CONFIG.ICE_SLOW_MS });
    expect(moveMsOf(byId(s, "p1"))).toBe(CONFIG.SLOW_FEET_MOVE_MS);
  });

  it("となりのマスにいるだけでは遅くならない。ほかの種類の敵と同じマスでも遅くならない", () => {
    const near = fromAscii(["#####", "#12.#", "#####"]);
    setupEnemy(byId(near, "p2"), "ice");
    step(near);
    expect(byId(near, "p1").curse).toBeNull();
    const other = fromAscii(["#####", "#1.2#", "#####"]);
    setupEnemy(byId(other, "p2"), "basic");
    byId(other, "p2").x = 1;
    step(other);
    expect(byId(other, "p1").curse).toBeNull();
  });
});

describe("アーマー", () => {
  it("1回目の爆風では、よろいが取れるだけで、やられない。そのあと1秒は、爆風の上にいてもやられない", () => {
    const s = fromAscii(["#######", "#1...2#", "#######"]);
    setupEnemy(byId(s, "p2"), "armor");
    s.blasts.push({ x: 5, y: 1, remainingMs: CONFIG.BLAST_MS });
    step(s);
    const p2 = byId(s, "p2");
    expect(p2.alive).toBe(true);
    expect(p2.enemy!.armor).toBe(false);
    expect(p2.enemy!.guardMs).toBeGreaterThan(0);
    // 同じ爆風が残っている間も、やられない
    stepWhile(s, () => s.blasts.length > 0 && p2.alive);
    expect(p2.alive).toBe(true);
  });

  it("やられない時間が終わったあとの爆風では、やられる", () => {
    const s = fromAscii(["#######", "#1...2#", "#######"]);
    setupEnemy(byId(s, "p2"), "armor");
    s.blasts.push({ x: 5, y: 1, remainingMs: CONFIG.BLAST_MS });
    step(s);
    const p2 = byId(s, "p2");
    stepWhile(s, () => p2.enemy!.guardMs > 0);
    s.blasts.push({ x: 5, y: 1, remainingMs: CONFIG.BLAST_MS });
    step(s);
    expect(p2.alive).toBe(false);
  });

  it("よろいを着ていても、せまってきた壁ではやられる", () => {
    const s = fromAscii(["#######", "#1...2#", "#######"]);
    setupEnemy(byId(s, "p2"), "armor");
    s.tiles[1 * s.width + 5] = "wall";
    step(s);
    expect(byId(s, "p2").alive).toBe(false);
  });

  it("敵でない人は、今までどおり1回の爆風でやられる", () => {
    const s = fromAscii(["#######", "#1...2#", "#######"]);
    s.blasts.push({ x: 1, y: 1, remainingMs: CONFIG.BLAST_MS });
    step(s);
    expect(byId(s, "p1").alive).toBe(false);
  });
});
