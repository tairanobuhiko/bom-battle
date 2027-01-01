export type Dir = "up" | "down" | "left" | "right";
export type Tile = "wall" | "block" | "floor";
export type ItemKind = "bomb" | "fire" | "speed" | "fullFire" | "speedDown" | "wallPass";

export interface Player {
  id: string;
  slot: number;
  /** 立っているマス。動いている途中なら、出発したマス */
  x: number;
  y: number;
  move: { dir: Dir; progressMs: number } | null;
  alive: boolean;
  maxBombs: number;
  fire: number;
  /** くつで上がり、スピードダウンで下がる。MIN_SPEED_LEVEL〜MAX_SPEED_LEVEL */
  speedLevel: number;
  /** 壁抜け。そのラウンドの間、壊せるブロックを通り抜けられる */
  wallPass: boolean;
  /** そのラウンドで取ったアイテムの数。取ったときの音を鳴らすのに使う */
  pickups: number;
}

export interface Bomb {
  x: number;
  y: number;
  ownerId: string;
  fuseMs: number;
  fire: number;
}

export interface Blast {
  x: number;
  y: number;
  remainingMs: number;
}

export interface Item {
  x: number;
  y: number;
  kind: ItemKind;
}

export type RoundResult = { kind: "win"; winnerId: string } | { kind: "draw" };

export interface RoundState {
  width: number;
  height: number;
  /** 添字は y * width + x */
  tiles: Tile[];
  /** ブロックの下に隠れたアイテム。添字は y * width + x */
  hiddenItems: Record<number, ItemKind>;
  items: Item[];
  bombs: Bomb[];
  blasts: Blast[];
  players: Player[];
  elapsedMs: number;
  ringsClosed: number;
  result: RoundResult | null;
}

/** 入力の出どころ（スマホか、将来の CPU か）は区別しない */
export interface PlayerInput {
  dir: Dir | null;
  bomb: boolean;
}
