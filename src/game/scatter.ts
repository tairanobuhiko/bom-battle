import { currentTile } from "./movement";
import type { Player, RoundState } from "./types";

/**
 * やられた人が、そのラウンドで取ったアイテムを、空いている床にランダムに散らばらせ、持ち物を空にする。
 * 空いている床は、ボム、アイテム、爆風、生きている人のいない床。足りないときは、置けた分だけにする
 */
export function scatterItems(s: RoundState, p: Player, rng: () => number): void {
  const taken = new Set<number>();
  const mark = (x: number, y: number) => taken.add(y * s.width + x);
  for (const b of s.bombs) mark(b.x, b.y);
  for (const it of s.items) mark(it.x, it.y);
  for (const b of s.blasts) mark(b.x, b.y);
  for (const q of s.players) {
    if (!q.alive) continue;
    const { x, y } = currentTile(q);
    mark(x, y);
  }
  const free: number[] = [];
  s.tiles.forEach((tile, idx) => {
    if (tile === "floor" && !taken.has(idx)) free.push(idx);
  });
  for (const kind of p.collected) {
    if (free.length === 0) break;
    const [idx] = free.splice(Math.floor(rng() * free.length), 1);
    s.items.push({ x: idx % s.width, y: Math.floor(idx / s.width), kind });
  }
  p.collected = [];
}
