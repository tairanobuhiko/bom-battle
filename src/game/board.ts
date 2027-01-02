import { CONFIG } from "../shared/config";
import type { StageId } from "./stages";
import type { Item, ItemKind, Player, RoundState, Tile } from "./types";

/** 種類が足りないと型のエラーになる */
const ITEM_WEIGHTS: Record<ItemKind, number> = CONFIG.ITEM_WEIGHTS;
/** みんな さいきょうでは、強さのアイテム（はじめから上限なので、取っても変わらない）を出さない */
const MAX_STAGE_WEIGHTS: Record<ItemKind, number> = { ...ITEM_WEIGHTS, bomb: 0, fire: 0, speed: 0, fullFire: 0 };

/** 0以上1未満の数から、重み（CONFIG.ITEM_WEIGHTS）に合わせてアイテムの種類を選ぶ */
export function pickItemKind(r: number): ItemKind {
  return pickWeighted(r, ITEM_WEIGHTS);
}

/** 0以上1未満の数から、重みに合わせてアイテムの種類を選ぶ。重みが0の種類は選ばない */
function pickWeighted(r: number, weights: Record<ItemKind, number>): ItemKind {
  const entries = (Object.entries(weights) as [ItemKind, number][]).filter(([, w]) => w > 0);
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

/**
 * かたい ブロック: 左上の4分の1から乱数で選んだマスと、それを左右・上下に映したマスを、こわれない壁にする。
 * 壁でないマスが2つ以上に分かれる（とじこめられる場所ができる）置き方は、取り消して次を試す
 */
function placeHardWalls(tiles: Tile[], w: number, h: number, safe: Set<number>, rng: () => number): void {
  const mirrors = (x: number, y: number) => [...new Set([y * w + x, y * w + (w - 1 - x), (h - 1 - y) * w + x, (h - 1 - y) * w + (w - 1 - x)])];
  const candidates: number[][] = [];
  for (let y = 1; y <= (h - 1) / 2; y++) {
    for (let x = 1; x <= (w - 1) / 2; x++) {
      const group = mirrors(x, y);
      if (group.every((idx) => tiles[idx] === "floor" && !safe.has(idx))) candidates.push(group);
    }
  }
  let placed = 0;
  while (placed < CONFIG.HARD_WALL_GROUPS && candidates.length > 0) {
    const [group] = candidates.splice(Math.floor(rng() * candidates.length), 1);
    for (const idx of group) tiles[idx] = "wall";
    if (allOpenConnected(tiles, w)) placed += 1;
    else for (const idx of group) tiles[idx] = "floor";
  }
}

/** 壁でないマスが、1つにつながっているか */
function allOpenConnected(tiles: Tile[], w: number): boolean {
  const start = tiles.findIndex((t) => t !== "wall");
  const seen = new Set([start]);
  const stack = [start];
  while (stack.length > 0) {
    const i = stack.pop()!;
    for (const n of [i - 1, i + 1, i - w, i + w]) {
      if (tiles[n] !== undefined && tiles[n] !== "wall" && !seen.has(n)) {
        seen.add(n);
        stack.push(n);
      }
    }
  }
  return seen.size === tiles.filter((t) => t !== "wall").length;
}

/** スタート地点から、壁でないマスを2歩までたどったマス。最初のボムから逃げられるように空けておく */
function nearTiles(tiles: Tile[], w: number, starts: { x: number; y: number }[]): Set<number> {
  const safe = new Set<number>();
  for (const { x, y } of starts) {
    let frontier = [y * w + x];
    safe.add(frontier[0]);
    for (let step = 0; step < 2; step++) {
      const next: number[] = [];
      for (const i of frontier) {
        for (const n of [i - 1, i + 1, i - w, i + w]) {
          if (tiles[n] !== undefined && tiles[n] !== "wall" && !safe.has(n)) {
            safe.add(n);
            next.push(n);
          }
        }
      }
      frontier = next;
    }
  }
  return safe;
}

/**
 * ラウンドの盤面とキャラを作る。ステージを指定しないときは、いつもの。
 * starts を渡すと、キャラはその順にそこから始め（ストーリー）、まわり2歩までを空ける。渡さないときは4すみ
 */
export function createRound(playerIds: string[], rng: () => number, stage: StageId = "normal", starts?: { x: number; y: number }[]): RoundState {
  const w = CONFIG.BOARD_W;
  const h = CONFIG.BOARD_H;
  const tiles: Tile[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const outer = x === 0 || y === 0 || x === w - 1 || y === h - 1;
      const pillar = x % 2 === 0 && y % 2 === 0;
      tiles.push(outer || pillar ? "wall" : "floor");
    }
  }
  const safe = starts ? nearTiles(tiles, w, starts) : safeTiles(w, h);
  if (stage === "hard") placeHardWalls(tiles, w, h, safe, rng);

  const hiddenItems: Record<number, ItemKind> = {};
  const items: Item[] = [];
  if (stage === "open") {
    // ひろば: こわれるブロックは置かず、アイテムをはじめから床に置く
    const free = tiles.flatMap((tile, idx) => (tile === "floor" && !safe.has(idx) ? [idx] : []));
    for (let i = 0; i < CONFIG.OPEN_ITEMS && free.length > 0; i++) {
      const [idx] = free.splice(Math.floor(rng() * free.length), 1);
      items.push({ x: idx % w, y: Math.floor(idx / w), kind: pickItemKind(rng()) });
    }
  } else {
    const weights = stage === "max" ? MAX_STAGE_WEIGHTS : ITEM_WEIGHTS;
    for (let idx = 0; idx < tiles.length; idx++) {
      if (tiles[idx] === "floor" && !safe.has(idx) && rng() < CONFIG.SOFT_BLOCK_RATE) {
        tiles[idx] = "block";
        if (rng() < CONFIG.ITEM_RATE) hiddenItems[idx] = pickWeighted(rng(), weights);
      }
    }
  }

  // みんな さいきょう: はじめから、ボムの数・火力・スピードが上限
  const strong = stage === "max";
  const at = starts ?? startPositions(w, h);
  const players: Player[] = playerIds.map((id, slot) => ({
    id,
    slot,
    x: at[slot].x,
    y: at[slot].y,
    move: null,
    alive: true,
    maxBombs: strong ? CONFIG.MAX_BOMBS : CONFIG.START_BOMBS,
    fire: strong ? CONFIG.MAX_FIRE : CONFIG.START_FIRE,
    speedLevel: strong ? CONFIG.MAX_SPEED_LEVEL : 0,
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

  return { width: w, height: h, tiles, hiddenItems, items, bombs: [], blasts: [], players, elapsedMs: 0, ringsClosed: 0, result: null };
}
