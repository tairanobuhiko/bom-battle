import { describe, expect, it } from "vitest";
import { BOSS_KINDS, setupBoss, updateBosses } from "../../src/game/bosses";
import { setupEnemy } from "../../src/game/enemies";
import { mulberry32 } from "../../src/game/rng";
import { tickRound } from "../../src/game/round";
import type { BossAttack, BossKind, RoundState } from "../../src/game/types";
import { CONFIG } from "../../src/shared/config";
import { fromAscii } from "./helpers";

const ticks = (ms: number) => Math.round(ms / CONFIG.TICK_MS);
const byId = (s: RoundState, id: string) => s.players.find((p) => p.id === id)!;
/** ストーリーの1回の更新と同じ順（盤面を進めてから、ボスを進める）。人は p1 と p3 */
const step = (s: RoundState, rng: () => number = () => 0) => {
  tickRound(s, {}, rng);
  updateBosses(s, ["p1", "p3"], rng);
};
const stepN = (s: RoundState, n: number, rng?: () => number) => {
  for (let i = 0; i < n; i++) step(s, rng);
};
/** going が真の間、進める。試合が決着して盤面が止まっても終わるように、回数に上限をつける */
const stepWhile = (s: RoundState, going: () => boolean, max = 400) => {
  for (let i = 0; going(); i++) {
    if (i >= max) throw new Error("上限まで進めても終わらない");
    step(s);
  }
};
const warnings = (s: RoundState) => (s.bossAttacks ?? []).filter((a) => a.warnMs > 0);
const active = (s: RoundState) => (s.bossAttacks ?? []).filter((a) => a.warnMs <= 0);
const tilesOf = (list: BossAttack[]) => list.map((a) => `${a.x},${a.y}`).sort();

/** 広い床の盤面。人 p1 は左上、ボス p2 はまん中（4,3） */
const arena = (kind: BossKind, rows?: string[]) => {
  const s = fromAscii(
    rows ?? ["#########", "#1......#", "#.......#", "#...2...#", "#.......#", "#.......#", "#########"],
  );
  setupBoss(byId(s, "p2"), kind);
  return s;
};
/** スキルを1回使うところまで進める（予告が出た更新で止まる） */
const untilSkill = (s: RoundState, skillMs: number, rng?: () => number) => stepN(s, ticks(skillMs), rng);

describe("ボスの種類と体力", () => {
  it("ボスは、ゴーレム・フォートレス・クリスタル・マグマの4体", () => {
    expect(BOSS_KINDS).toEqual(["golem", "fortress", "crystal", "magma"]);
  });

  it("体力は決めた回数で始まる。フォートレスは「かたい」ので、いちばん多い", () => {
    expect(CONFIG.BOSS_HP).toEqual({ golem: 3, fortress: 6, crystal: 4, magma: 5 });
    for (const kind of BOSS_KINDS) {
      const s = arena(kind);
      expect(byId(s, "p2").boss, kind).toMatchObject({ kind, hp: CONFIG.BOSS_HP[kind], maxHp: CONFIG.BOSS_HP[kind], guardMs: 0 });
      if (kind !== "fortress") expect(CONFIG.BOSS_HP[kind]).toBeLessThan(CONFIG.BOSS_HP.fortress);
    }
  });
});

describe("ボスと爆風", () => {
  it("爆風に1回当たると体力が1減り、やられない時間の間は減らない（同じ爆風で続けて減らない）", () => {
    const s = arena("fortress");
    const boss = byId(s, "p2");
    s.blasts.push({ x: 4, y: 3, remainingMs: CONFIG.BLAST_MS });
    step(s);
    expect(boss.alive).toBe(true);
    expect(boss.boss).toMatchObject({ hp: CONFIG.BOSS_HP.fortress - 1 });
    expect(boss.boss!.guardMs).toBeGreaterThan(0);
    stepWhile(s, () => s.blasts.length > 0);
    expect(boss.boss!.hp).toBe(CONFIG.BOSS_HP.fortress - 1);
  });

  it("やられない時間が終わってから当たると、また1減る。体力が0になると、やられる", () => {
    const s = arena("golem");
    const boss = byId(s, "p2");
    for (let hit = 1; hit <= CONFIG.BOSS_HP.golem; hit++) {
      s.blasts.push({ x: 4, y: 3, remainingMs: CONFIG.BLAST_MS });
      step(s);
      if (hit < CONFIG.BOSS_HP.golem) {
        expect(boss.alive, `${hit}回目`).toBe(true);
        expect(boss.boss!.hp).toBe(CONFIG.BOSS_HP.golem - hit);
        stepWhile(s, () => s.blasts.length > 0 || boss.boss!.guardMs > 0);
      }
    }
    expect(boss.alive).toBe(false);
  });

  it("せまってきた壁では、体力が残っていてもやられる", () => {
    const s = arena("fortress");
    s.tiles[3 * s.width + 4] = "wall";
    step(s);
    expect(byId(s, "p2").alive).toBe(false);
  });
});

describe("ゴーレム", () => {
  it("決めた間かくごとに、人の近くの床に、岩の予告を3つ出す。キャラのいるマスには出さない", () => {
    for (let seed = 1; seed <= 5; seed++) {
      const rng = mulberry32(seed);
      const s = arena("golem");
      stepN(s, ticks(CONFIG.GOLEM_SKILL_MS) - 1, rng);
      expect(s.bossAttacks ?? []).toEqual([]);
      step(s, rng);
      const list = warnings(s);
      expect(list.length, `seed ${seed}`).toBe(CONFIG.GOLEM_ROCKS);
      for (const a of list) {
        const d = Math.abs(a.x - 1) + Math.abs(a.y - 1);
        expect(d).toBeGreaterThanOrEqual(CONFIG.GOLEM_ROCK_NEAR);
        expect(d).toBeLessThanOrEqual(CONFIG.GOLEM_ROCK_FAR);
        expect(s.tiles[a.y * s.width + a.x]).toBe("floor");
        expect(s.players.some((p) => p.x === a.x && p.y === a.y)).toBe(false);
      }
    }
  });

  it("予告が終わると、岩（こわせるブロック）になる。そのとき人がいるマスは、岩にしない", () => {
    const s = arena("golem");
    untilSkill(s, CONFIG.GOLEM_SKILL_MS);
    const [first, ...rest] = warnings(s);
    const human = byId(s, "p1");
    human.x = first.x;
    human.y = first.y;
    stepN(s, ticks(CONFIG.BOSS_WARN_MS) - 1);
    expect(rest.every((a) => s.tiles[a.y * s.width + a.x] === "floor")).toBe(true);
    step(s);
    expect(rest.map((a) => s.tiles[a.y * s.width + a.x])).toEqual(rest.map(() => "block"));
    expect(s.tiles[first.y * s.width + first.x]).toBe("floor");
    expect(human.alive).toBe(true);
    expect(s.bossAttacks).toEqual([]);
  });
});

describe("クリスタルキング", () => {
  // ボスのいる行（y = 3）に、こわせるブロックを1つ置く
  const rows = ["#########", "#1......#", "#.......#", "#.B.2...#", "#.......#", "#.......#", "#########"];

  it("決めた間かくごとに、ボスのいる行と列の床ぜんぶに、クリスタルの予告を出す（ブロックと壁には出さない）", () => {
    const s = arena("crystal", rows);
    stepN(s, ticks(CONFIG.CRYSTAL_SKILL_MS) - 1);
    expect(s.bossAttacks ?? []).toEqual([]);
    step(s);
    const expected: string[] = [];
    for (let y = 1; y <= 5; y++) for (let x = 1; x <= 7; x++) if ((x === 4 || y === 3) && !(x === 2 && y === 3)) expected.push(`${x},${y}`);
    expect(tilesOf(warnings(s))).toEqual(expected.sort());
  });

  it("予告の間は、その上にいてもやられない。予告が終わると、クリスタルのマスの人はやられ、外の人は助かる。ボスとほかの敵はやられない", () => {
    const s = arena("crystal", ["#########", "#...1...#", "#.......#", "#...2..4#", "#.......#", "#3......#", "#########"]);
    setupEnemy(byId(s, "p4"), "basic");
    untilSkill(s, CONFIG.CRYSTAL_SKILL_MS);
    stepN(s, ticks(CONFIG.BOSS_WARN_MS) - 1);
    expect(byId(s, "p1").alive).toBe(true);
    step(s);
    expect(active(s).length).toBeGreaterThan(0);
    expect(byId(s, "p1").alive).toBe(false);
    expect(byId(s, "p3").alive).toBe(true);
    expect(byId(s, "p2").alive).toBe(true);
    expect(byId(s, "p4").alive).toBe(true);
  });

  it("クリスタルは決めた時間ささっていて、その間に入った人もやられる。そのあとは消える", () => {
    const s = arena("crystal");
    untilSkill(s, CONFIG.CRYSTAL_SKILL_MS);
    stepN(s, ticks(CONFIG.BOSS_WARN_MS));
    expect(active(s).length).toBeGreaterThan(0);
    stepN(s, ticks(CONFIG.CRYSTAL_MS) - 2);
    const human = byId(s, "p1");
    human.x = 4;
    step(s);
    expect(human.alive).toBe(false);
    step(s);
    expect(s.bossAttacks).toEqual([]);
  });

  it("こうげきでやられた人は、爆風と同じく、ふしぎな びんの状態が消え、取ったアイテムを床に散らばらせる", () => {
    const s = arena("crystal", ["#########", "#...1...#", "#.......#", "#...2...#", "#.......#", "#.......#", "#########"]);
    const human = byId(s, "p1");
    human.collected = ["fire", "bomb"];
    untilSkill(s, CONFIG.CRYSTAL_SKILL_MS);
    human.curse = { kind: "noBomb", remainingMs: 5_000 };
    stepN(s, ticks(CONFIG.BOSS_WARN_MS));
    expect(human.alive).toBe(false);
    expect(human.curse).toBeNull();
    expect(s.items.length).toBe(2);
  });
});

describe("マグマ", () => {
  it("決めた間かくごとに、ボスのまわり2マス（ななめに数えない）の床に、熱い床の予告を出す", () => {
    const s = arena("magma");
    stepN(s, ticks(CONFIG.MAGMA_SKILL_MS) - 1);
    expect(s.bossAttacks ?? []).toEqual([]);
    step(s);
    const expected: string[] = [];
    for (let y = 1; y <= 5; y++) for (let x = 1; x <= 7; x++) if (Math.abs(x - 4) + Math.abs(y - 3) <= CONFIG.MAGMA_RANGE) expected.push(`${x},${y}`);
    expect(tilesOf(warnings(s))).toEqual(expected.sort());
  });

  it("熱い床は決めた時間続き、その間に入った人はやられる。終わったあとに入っても平気", () => {
    const hot = (leftTicks: number) => {
      const s = arena("magma");
      untilSkill(s, CONFIG.MAGMA_SKILL_MS);
      // 予告が終わった更新から、熱い床の最後の更新の1つ前まで進める（leftTicks が -1 なら、最後の更新まで）
      stepN(s, ticks(CONFIG.BOSS_WARN_MS) + ticks(CONFIG.MAGMA_HOT_MS) - 2 - leftTicks);
      const human = byId(s, "p1");
      human.x = 4;
      human.y = 2;
      step(s);
      return human.alive;
    };
    // 熱い床の最後の更新に入るとやられる。熱い床が消えた次の更新に入ると平気
    expect(hot(0)).toBe(false);
    expect(hot(-1)).toBe(true);
  });
});

describe("フォートレス", () => {
  it("こうげきはしない（体力が多いだけ）", () => {
    const s = arena("fortress");
    stepN(s, ticks(30_000));
    expect(s.bossAttacks ?? []).toEqual([]);
  });
});

describe("ボスがやられたあと", () => {
  it("残っていた予告とこうげきは消える", () => {
    const s = arena("crystal", ["#########", "#1......#", "#.......#", "#...2...#", "#.......#", "#......3#", "#########"]);
    untilSkill(s, CONFIG.CRYSTAL_SKILL_MS);
    expect(warnings(s).length).toBeGreaterThan(0);
    byId(s, "p2").alive = false;
    step(s);
    expect(s.bossAttacks).toEqual([]);
  });
});
