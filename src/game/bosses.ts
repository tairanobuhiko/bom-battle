// ストーリーのボス。体力と、種類ごとのこうげき。DOM は使わない（部屋のサーバーとテストから使う）
// 爆風で体力が減るのは round.ts の knockOut で扱う。ボムを置いて人を追いかけるのは、ふつうの敵と同じ CPU の頭を使う
import { CONFIG } from "../shared/config";
import { currentTile, occupies } from "./movement";
import { knockOutPlayer } from "./round";
import type { BossAttack, BossKind, Player, RoundState } from "./types";

/** ボスの種類。島の順（森、氷、クリスタルの どうくつ、溶岩の 城）に並べる */
export const BOSS_KINDS = ["golem", "fortress", "crystal", "magma"] as const satisfies readonly BossKind[];

/** こうげきの間かく。フォートレスは、こうげきしない（体力が多いだけ） */
const SKILL_MS: Partial<Record<BossKind, number>> = {
  golem: CONFIG.GOLEM_SKILL_MS,
  crystal: CONFIG.CRYSTAL_SKILL_MS,
  magma: CONFIG.MAGMA_SKILL_MS,
};
/** 予告のあと、こうげきが続く時間。ゴーレムの岩は、予告が終わったときにブロックになるので 0 */
const LAST_MS: Partial<Record<BossKind, number>> = { crystal: CONFIG.CRYSTAL_MS, magma: CONFIG.MAGMA_HOT_MS };

/** ボスにする。体力を決め、最初のこうげきまでの時間を数え始める */
export function setupBoss(p: Player, kind: BossKind): void {
  const hp = CONFIG.BOSS_HP[kind];
  p.boss = { kind, hp, maxHp: hp, guardMs: 0, skillMs: SKILL_MS[kind] ?? 0 };
}

/**
 * 盤面を1回進めたあとに呼ぶ。やられない時間、こうげきの予告と始まったこうげきを進め、新しいこうげきの予告を出す。
 * 始まったこうげき（クリスタルと熱い床）のマスにいる人はやられる（ボスとほかの敵は平気）
 */
export function updateBosses(s: RoundState, humanIds: readonly string[], rng: () => number): void {
  const bosses = s.players.filter((p) => p.alive && p.boss);
  if (bosses.length === 0) {
    // ボスがやられたら、残っていた予告とこうげきも消す
    if (s.bossAttacks) s.bossAttacks = [];
    return;
  }

  const next: BossAttack[] = [];
  for (const a of s.bossAttacks ?? []) {
    if (s.tiles[a.y * s.width + a.x] === "wall") continue;
    if (a.warnMs > 0) {
      a.warnMs -= CONFIG.TICK_MS;
      if (a.warnMs > 0) next.push(a);
      else if (a.kind === "golem") placeRock(s, a.x, a.y);
      else next.push(a);
      continue;
    }
    a.remainingMs -= CONFIG.TICK_MS;
    if (a.remainingMs > 0) next.push(a);
  }

  for (const b of bosses) {
    const boss = b.boss!;
    boss.guardMs = Math.max(0, boss.guardMs - CONFIG.TICK_MS);
    const every = SKILL_MS[boss.kind];
    if (!every) continue;
    boss.skillMs -= CONFIG.TICK_MS;
    if (boss.skillMs > 0) continue;
    boss.skillMs = every;
    for (const t of targets(s, b, humanIds, rng)) {
      if (next.some((a) => a.x === t.x && a.y === t.y)) continue;
      next.push({ ...t, kind: boss.kind, warnMs: CONFIG.BOSS_WARN_MS, remainingMs: LAST_MS[boss.kind] ?? 0 });
    }
  }
  s.bossAttacks = next;

  for (const h of s.players) {
    if (!h.alive || !humanIds.includes(h.id)) continue;
    const { x, y } = currentTile(h);
    if (next.some((a) => a.warnMs <= 0 && a.x === x && a.y === y)) knockOutPlayer(s, h, rng);
  }
}

const isFloor = (s: RoundState, x: number, y: number) => s.tiles[y * s.width + x] === "floor";

/** こうげきのマス */
function targets(s: RoundState, boss: Player, humanIds: readonly string[], rng: () => number): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  const me = currentTile(boss);
  switch (boss.boss!.kind) {
    case "golem": {
      // 人を1人選び、その人から少し離れた床に出す（すぐ隣には出さない。とじこめないように）
      const humans = s.players.filter((p) => p.alive && humanIds.includes(p.id));
      if (humans.length === 0) return out;
      const h = currentTile(humans[Math.floor(rng() * humans.length)]);
      const spots: { x: number; y: number }[] = [];
      for (let y = 0; y < s.height; y++) {
        for (let x = 0; x < s.width; x++) {
          const d = Math.abs(x - h.x) + Math.abs(y - h.y);
          if (d >= CONFIG.GOLEM_ROCK_NEAR && d <= CONFIG.GOLEM_ROCK_FAR && canRock(s, x, y)) spots.push({ x, y });
        }
      }
      for (let i = 0; i < CONFIG.GOLEM_ROCKS && spots.length > 0; i++) out.push(spots.splice(Math.floor(rng() * spots.length), 1)[0]);
      return out;
    }
    case "crystal":
      // ボスのいる行と列の床ぜんぶ
      for (let x = 0; x < s.width; x++) if (isFloor(s, x, me.y)) out.push({ x, y: me.y });
      for (let y = 0; y < s.height; y++) if (y !== me.y && isFloor(s, me.x, y)) out.push({ x: me.x, y });
      return out;
    case "magma":
      // ボスのまわり MAGMA_RANGE マス（ななめに数えない）の床
      for (let y = me.y - CONFIG.MAGMA_RANGE; y <= me.y + CONFIG.MAGMA_RANGE; y++) {
        for (let x = me.x - CONFIG.MAGMA_RANGE; x <= me.x + CONFIG.MAGMA_RANGE; x++) {
          if (x < 0 || y < 0 || x >= s.width || y >= s.height) continue;
          if (Math.abs(x - me.x) + Math.abs(y - me.y) <= CONFIG.MAGMA_RANGE && isFloor(s, x, y)) out.push({ x, y });
        }
      }
      return out;
    case "fortress":
      return out;
  }
}

/** 岩を置けるマス: 床で、ボムとアイテムがなく、キャラがいない（進んでいる途中もふくむ） */
function canRock(s: RoundState, x: number, y: number): boolean {
  if (!isFloor(s, x, y)) return false;
  if (s.bombs.some((b) => b.x === x && b.y === y)) return false;
  if (s.items.some((it) => it.x === x && it.y === y)) return false;
  return !s.players.some((p) => p.alive && occupies(p, x, y));
}

/** 予告が終わった岩を、こわせるブロックにする。そのときキャラやボムがあるマスには置かない */
function placeRock(s: RoundState, x: number, y: number): void {
  if (canRock(s, x, y)) s.tiles[y * s.width + x] = "block";
}
