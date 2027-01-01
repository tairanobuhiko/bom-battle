// 盤面の描画。絵の素材は使わず、Canvas の図形だけで描く
import { ringOf } from "../game/rings";
import type { PublicRound } from "../game/round";
import type { ItemKind } from "../game/types";
import { CONFIG } from "../shared/config";
import { playerDrawPos } from "./dpad";
import { TEXT } from "./text";

const COLOR = {
  floor: "#cfe3c4",
  floorLine: "#bdd4b1",
  wall: "#6b7385",
  wallEdge: "#4d5466",
  block: "#c58b4c",
  blockLine: "#8f5f2e",
  blastOuter: "#ffb703",
  blastInner: "#fff3b0",
  bomb: "#2b2d42",
  warn: "rgba(239, 71, 111, 0.55)",
};

const ITEM_LOOK: Record<ItemKind, { bg: string; label: string }> = {
  bomb: { bg: "#4a4e69", label: "ぼ" },
  fire: { bg: "#f77f00", label: "ほ" },
  speed: { bg: "#00a6d6", label: "く" },
};

export interface DrawOptions {
  selfId: string | null;
  tilePx: number;
  nowMs: number;
  /** 最後の状態が届いてからの時間。動いているキャラを少し先まで描いて、なめらかに見せる */
  sinceMs: number;
  /** playerId ごとの色（ロビーで決まった色） */
  colors: Record<string, string>;
}

export function drawRound(ctx: CanvasRenderingContext2D, round: PublicRound, o: DrawOptions): void {
  const t = o.tilePx;
  const blink = Math.floor(o.nowMs / 250) % 2 === 0;

  for (let y = 0; y < round.height; y++) {
    for (let x = 0; x < round.width; x++) {
      const tile = round.tiles[y * round.width + x];
      const px = x * t;
      const py = y * t;
      if (tile === "wall") {
        ctx.fillStyle = COLOR.wallEdge;
        ctx.fillRect(px, py, t, t);
        ctx.fillStyle = COLOR.wall;
        ctx.fillRect(px + 1, py + 1, t - 3, t - 3);
        continue;
      }
      ctx.fillStyle = (x + y) % 2 === 0 ? COLOR.floor : COLOR.floorLine;
      ctx.fillRect(px, py, t, t);
      if (tile === "block") {
        ctx.fillStyle = COLOR.block;
        ctx.fillRect(px + 2, py + 2, t - 4, t - 4);
        ctx.strokeStyle = COLOR.blockLine;
        ctx.lineWidth = Math.max(1, t / 14);
        ctx.strokeRect(px + 3, py + 3, t - 6, t - 6);
        ctx.beginPath();
        ctx.moveTo(px + 3, py + t / 2);
        ctx.lineTo(px + t - 3, py + t / 2);
        ctx.stroke();
      }
      // 時間切れで次に壁になる周を点滅させる
      if (round.warningRing !== null && blink && ringOf(x, y, round.width, round.height) === round.warningRing) {
        ctx.fillStyle = COLOR.warn;
        ctx.fillRect(px, py, t, t);
      }
    }
  }

  for (const it of round.items) drawItem(ctx, it.x * t, it.y * t, t, it.kind);

  for (const b of round.bombs) {
    const pulse = 1 + 0.06 * Math.sin(o.nowMs / 120);
    const cx = b.x * t + t / 2;
    const cy = b.y * t + t / 2;
    ctx.fillStyle = COLOR.bomb;
    ctx.beginPath();
    ctx.arc(cx, cy, t * 0.36 * pulse, 0, Math.PI * 2);
    ctx.fill();
    // 残り時間が短いほど赤くなる光
    ctx.fillStyle = b.fuseMs < 800 ? "#ef476f" : "#8d99ae";
    ctx.beginPath();
    ctx.arc(cx - t * 0.12, cy - t * 0.12, t * 0.08, 0, Math.PI * 2);
    ctx.fill();
  }

  for (const b of round.blasts) {
    ctx.fillStyle = COLOR.blastOuter;
    ctx.fillRect(b.x * t + 1, b.y * t + 1, t - 2, t - 2);
    ctx.fillStyle = COLOR.blastInner;
    ctx.fillRect(b.x * t + t * 0.25, b.y * t + t * 0.25, t * 0.5, t * 0.5);
  }

  const since = Math.min(o.sinceMs, CONFIG.TICK_MS);
  for (const p of round.players) {
    if (!p.alive) continue;
    const pos = playerDrawPos({ ...p, move: p.move && { ...p.move, progressMs: p.move.progressMs + since } });
    drawCharacter(ctx, pos.x * t + t / 2, pos.y * t + t / 2, t, o.colors[p.id] ?? "#ffffff", p.move?.dir ?? "down");
    if (p.id === o.selfId) drawSelfLabel(ctx, pos.x * t + t / 2, pos.y * t - t * 0.1, t);
  }
}

function drawItem(ctx: CanvasRenderingContext2D, px: number, py: number, t: number, kind: ItemKind): void {
  const look = ITEM_LOOK[kind];
  ctx.fillStyle = look.bg;
  roundRect(ctx, px + t * 0.12, py + t * 0.12, t * 0.76, t * 0.76, t * 0.18);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.font = `bold ${Math.round(t * 0.5)}px sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(look.label, px + t / 2, py + t / 2 + 1);
}

/** 丸い体に目をつけたキャラ。目は進む向きを見る */
function drawCharacter(ctx: CanvasRenderingContext2D, cx: number, cy: number, t: number, color: string, dir: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(cx, cy, t * 0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,0.35)";
  ctx.lineWidth = Math.max(1, t / 16);
  ctx.stroke();
  const look = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[dir] ?? [0, 1];
  for (const side of [-1, 1]) {
    const ex = cx + side * t * 0.14 + look[0] * t * 0.06;
    const ey = cy - t * 0.06 + look[1] * t * 0.06;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(ex, ey, t * 0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#1f2430";
    ctx.beginPath();
    ctx.arc(ex + look[0] * t * 0.04, ey + look[1] * t * 0.04, t * 0.05, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawSelfLabel(ctx: CanvasRenderingContext2D, cx: number, bottom: number, t: number): void {
  ctx.font = `bold ${Math.max(10, Math.round(t * 0.42))}px sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#1f2430";
  ctx.strokeText(TEXT.self, cx, bottom);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(TEXT.self, cx, bottom);
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
