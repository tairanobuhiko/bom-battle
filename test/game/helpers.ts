import { CONFIG } from "../../src/shared/config";
import type { Dir, ItemKind, Player, PlayerInput, RoundState, Tile } from "../../src/game/types";

const ITEM_CHARS: Record<string, ItemKind> = { b: "bomb", f: "fire", s: "speed", F: "fullFire", d: "speedDown", w: "wallPass", k: "kick", p: "punch", t: "pierce", r: "remote", P: "potion" };

/**
 * 文字の絵から状態を作る。
 * # 壁、B ブロック、. 床、1〜4 プレーヤー（id は p1〜p4、slot は 0〜3）、
 * o ボム（owner は p1）、b f s F d w k p t r P 床に出ているアイテム（bomb、fire、speed、fullFire、speedDown、wallPass、kick、punch、pierce、remote、potion）
 */
export function fromAscii(rows: string[]): RoundState {
  const height = rows.length;
  const width = rows[0].length;
  const tiles: Tile[] = [];
  const s: RoundState = {
    width, height, tiles, hiddenItems: {}, items: [], bombs: [], blasts: [], players: [],
    elapsedMs: 0, ringsClosed: 0, result: null,
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const c = rows[y][x];
      tiles.push(c === "#" ? "wall" : c === "B" ? "block" : "floor");
      if (c >= "1" && c <= "4") s.players.push(makePlayer(`p${c}`, Number(c) - 1, x, y));
      if (c === "o") s.bombs.push({ x, y, ownerId: "p1", fuseMs: CONFIG.FUSE_MS, fire: CONFIG.START_FIRE });
      if (ITEM_CHARS[c]) s.items.push({ x, y, kind: ITEM_CHARS[c] });
    }
  }
  s.players.sort((a, b) => a.slot - b.slot);
  return s;
}

function makePlayer(id: string, slot: number, x: number, y: number): Player {
  return { id, slot, x, y, move: null, alive: true, maxBombs: CONFIG.START_BOMBS, fire: CONFIG.START_FIRE, speedLevel: 0, wallPass: false, kick: false, punch: false, pierce: false, remote: false, facing: "down", pickups: 0, collected: [], throwsLeft: CONFIG.THROW_BOMBS, aim: null, curse: null };
}

export const input = (dir: Dir | null, bomb = false, detonate = false): PlayerInput => ({ dir, bomb, detonate, throwAt: null });
