import { CONFIG } from "../shared/config";
import type { ItemKind, Player, RoundState, Tile } from "./types";

/** 種類が足りないと型のエラーになる */
const ITEM_WEIGHTS: Record<ItemKind, number> = CONFIG.ITEM_WEIGHTS;

/** 0以上1未満の数から、重み（CONFIG.ITEM_WEIGHTS）に合わせてアイテムの種類を選ぶ */
export function pickItemKind(r: number): ItemKind {
  const entries = Object.entries(ITEM_WEIGHTS) as [ItemKind, number][];
  let left = r * entries.reduce((sum, [, w]) => sum + w, 0);
  for (const [kind, w] of entries) {
    if (left < w) return kind;
    left -= w;
  }
  return entries[entries.length - 1][0];
}

/** 内側の四すみ（slot 0〜3 のスタート位置） */
function startPositions(w: number, h: number): { x: number; y: number }[] {
  return [
    { x: 1, y: 1 },
    { x: w - 2, y: 1 },
    { x: 1, y: h - 2 },
    { x: w - 2, y: h - 2 },
  ];
}

/** スタート位置と、その内側の隣2マス。最初のボムから逃げられるように空けておく */
function safeTiles(w: number, h: number): Set<number> {
  const safe = new Set<number>();
  for (const { x, y } of startPositions(w, h)) {
    const dx = x === 1 ? 1 : -1;
    const dy = y === 1 ? 1 : -1;
    for (const [sx, sy] of [[x, y], [x + dx, y], [x, y + dy]]) safe.add(sy * w + sx);
  }
  return safe;
}

export function createRound(playerIds: string[], rng: () => number): RoundState {
  const w = CONFIG.BOARD_W;
  const h = CONFIG.BOARD_H;
  const safe = safeTiles(w, h);
  const tiles: Tile[] = [];
  const hiddenItems: Record<number, ItemKind> = {};

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const outer = x === 0 || y === 0 || x === w - 1 || y === h - 1;
      const pillar = x % 2 === 0 && y % 2 === 0;
      if (outer || pillar) {
        tiles.push("wall");
        continue;
      }
      const idx = y * w + x;
      if (!safe.has(idx) && rng() < CONFIG.SOFT_BLOCK_RATE) {
        tiles.push("block");
        if (rng() < CONFIG.ITEM_RATE) hiddenItems[idx] = pickItemKind(rng());
      } else {
        tiles.push("floor");
      }
    }
  }

  const starts = startPositions(w, h);
  const players: Player[] = playerIds.map((id, slot) => ({
    id,
    slot,
    x: starts[slot].x,
    y: starts[slot].y,
    move: null,
    alive: true,
    maxBombs: CONFIG.START_BOMBS,
    fire: CONFIG.START_FIRE,
    speedLevel: 0,
    wallPass: false,
    kick: false,
    punch: false,
    pierce: false,
    remote: false,
    facing: "down",
    pickups: 0,
    collected: [],
    throwsLeft: CONFIG.THROW_BOMBS,
    aim: null,
    curse: null,
  }));

  return { width: w, height: h, tiles, hiddenItems, items: [], bombs: [], blasts: [], players, elapsedMs: 0, ringsClosed: 0, result: null };
}
