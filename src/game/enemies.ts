// ストーリーの敵の、種類ごとの特徴。DOM は使わない（部屋のサーバーとテストから使う）
// 爆風にたえるアーマーは round.ts の knockOut、ポイズンのボムの印は bombs.ts で扱う
import { CONFIG } from "../shared/config";
import { currentTile } from "./movement";
import type { Curse, EnemyKind, Player, RoundState } from "./types";

/** 敵の種類。アイテムの説明にも、この順に並べる */
export const ENEMY_KINDS = ["basic", "poison", "thunder", "ice", "armor"] as const satisfies readonly EnemyKind[];

/** 人がふれると、ふしぎな びんと同じ状態になる敵（ポイズンは毒の床、アイスは体）。アイテムの説明にも同じ絵を出す */
export const ENEMY_CURSES: Partial<Record<EnemyKind, Curse>> = { poison: "noBomb", ice: "slowFeet" };

/** 敵の種類を決める。サンダーは足を速くし、アーマーはよろいを着せる */
export function setupEnemy(p: Player, kind: EnemyKind): void {
  p.enemy = { kind, armor: kind === "armor", guardMs: 0 };
  if (kind === "thunder") p.speedLevel = CONFIG.THUNDER_SPEED_LEVEL;
}

/** 盤面を1回進めたあとに呼ぶ。アーマーのやられない時間、毒の床、人への特徴（毒の床とアイス）を進める */
export function updateEnemies(s: RoundState, humanIds: readonly string[]): void {
  for (const p of s.players) if (p.enemy && p.enemy.guardMs > 0) p.enemy.guardMs = Math.max(0, p.enemy.guardMs - CONFIG.TICK_MS);

  // 毒の床: ポイズンの爆風のマスは、爆風が消えてから POISON_FLOOR_MS 残るようにする
  const floors = (s.poisonFloors ?? [])
    .map((f) => ({ ...f, remainingMs: f.remainingMs - CONFIG.TICK_MS }))
    .filter((f) => f.remainingMs > 0 && s.tiles[f.y * s.width + f.x] !== "wall");
  for (const b of s.blasts) {
    if (!b.poison) continue;
    const until = b.remainingMs + CONFIG.POISON_FLOOR_MS;
    const f = floors.find((g) => g.x === b.x && g.y === b.y);
    if (f) f.remainingMs = Math.max(f.remainingMs, until);
    else floors.push({ x: b.x, y: b.y, remainingMs: until });
  }
  s.poisonFloors = floors;

  // 人だけが、毒の床とアイスで困る（敵は平気）
  const ices = s.players.filter((p) => p.alive && p.enemy?.kind === "ice").map((p) => currentTile(p));
  for (const h of s.players) {
    if (!h.alive || !humanIds.includes(h.id)) continue;
    const { x, y } = currentTile(h);
    if (floors.some((f) => f.x === x && f.y === y)) h.curse = { kind: ENEMY_CURSES.poison!, remainingMs: CONFIG.POISON_CURSE_MS };
    if (ices.some((t) => t.x === x && t.y === y)) h.curse = { kind: ENEMY_CURSES.ice!, remainingMs: CONFIG.ICE_SLOW_MS };
  }
}
