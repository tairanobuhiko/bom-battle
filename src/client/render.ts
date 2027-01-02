// 盤面の描画。絵の素材は使わず、Canvas の図形だけで描く。DOM の型は使わない（テストから読み込むため）
import { ringOf } from "../game/rings";
import type { PublicRound } from "../game/round";
import { isEnemyId } from "../game/story";
import { CONFIG } from "../shared/config";
import { bombDrawPos, playerDrawPos } from "./dpad";
import { drawBombBody, drawCurseBadge, drawItemIcon, type Pen } from "./icons";
import { ENEMY_COLOR, TEXT } from "./text";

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

/** やられた人が投げる予定のマス。点滅する壁の予告と見分けられるように、点滅させずに濃い赤の枠で囲む */
export const AIM = { fill: "rgba(230, 57, 70, 0.45)", line: "#d00000" };

export { BADGE } from "./icons";

/** 盤面を描くのに使う Canvas の機能だけ。CanvasRenderingContext2D をそのまま渡せる */
export interface BoardPen extends Pen {
  font: string;
  textAlign: unknown;
  textBaseline: unknown;
  strokeRect(x: number, y: number, w: number, h: number): void;
  fillText(text: string, x: number, y: number): void;
  strokeText(text: string, x: number, y: number): void;
}

export interface DrawOptions {
  selfId: string | null;
  tilePx: number;
  nowMs: number;
  /** 最後の状態が届いてからの時間。動いているキャラを少し先まで描いて、なめらかに見せる */
  sinceMs: number;
  /** playerId ごとの色（ロビーで決まった色）。ストーリーの敵は、ここになくても敵の色で描く */
  colors: Record<string, string>;
}

export function drawRound(ctx: BoardPen, round: PublicRound, o: DrawOptions): void {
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

  // やられた人が投げる予定のマス。全員の画面に出す（生きている人が逃げられるように）
  for (const p of round.players) {
    if (!p.aim) continue;
    ctx.fillStyle = AIM.fill;
    ctx.fillRect(p.aim.x * t, p.aim.y * t, t, t);
    ctx.strokeStyle = AIM.line;
    ctx.lineWidth = 3;
    ctx.strokeRect(p.aim.x * t + 1.5, p.aim.y * t + 1.5, t - 3, t - 3);
  }

  for (const it of round.items) drawItemIcon(ctx, it.x * t, it.y * t, t, it.kind);

  const since = Math.min(o.sinceMs, CONFIG.TICK_MS);
  for (const b of round.bombs) {
    const pulse = 1 + 0.06 * Math.sin(o.nowMs / 120);
    const pos = bombDrawPos(b, since, round.width, round.height);
    const cx = pos.x * t + t / 2;
    const cy = (pos.y - pos.lift) * t + t / 2;
    if (pos.lift > 0) {
      // 飛んでいるときは、下に影を描く
      ctx.fillStyle = "rgba(0, 0, 0, 0.2)";
      ctx.beginPath();
      ctx.arc(cx, pos.y * t + t / 2, t * 0.22, 0, Math.PI * 2);
      ctx.fill();
    }
    // 貫通ボムは、トゲトゲのボムにする（普通のボムと見分けられるように）
    drawBombBody(ctx, cx, cy, t * 0.36 * pulse, COLOR.bomb, !!b.pierce);
    // 残り時間が短いほど赤くなる光
    ctx.fillStyle = b.fuseMs < 800 ? "#ef476f" : "#8d99ae";
    ctx.beginPath();
    ctx.arc(cx - t * 0.12, cy - t * 0.12, t * 0.08, 0, Math.PI * 2);
    ctx.fill();
    // リモコンボムは、アンテナと、点滅する緑の光をつける（時間では爆発しないことが分かるように）
    if (b.remote) {
      ctx.strokeStyle = COLOR.bomb;
      ctx.lineWidth = t * 0.06;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(cx + t * 0.14, cy - t * 0.26);
      ctx.lineTo(cx + t * 0.24, cy - t * 0.46);
      ctx.stroke();
      ctx.fillStyle = Math.floor(o.nowMs / 300) % 2 === 0 ? "#06d6a0" : "#1b4332";
      ctx.beginPath();
      ctx.arc(cx + t * 0.24, cy - t * 0.46, t * 0.08, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  for (const b of round.blasts) {
    ctx.fillStyle = COLOR.blastOuter;
    ctx.fillRect(b.x * t + 1, b.y * t + 1, t - 2, t - 2);
    ctx.fillStyle = COLOR.blastInner;
    ctx.fillRect(b.x * t + t * 0.25, b.y * t + t * 0.25, t * 0.5, t * 0.5);
  }

  for (const p of round.players) {
    if (!p.alive) continue;
    const pos = playerDrawPos({ ...p, move: p.move && { ...p.move, progressMs: p.move.progressMs + since } });
    const enemy = isEnemyId(p.id);
    const color = o.colors[p.id] ?? (enemy ? ENEMY_COLOR : "#ffffff");
    drawCharacter(ctx, pos.x * t + t / 2, pos.y * t + t / 2, t, color, p.move?.dir ?? p.facing, enemy);
    // ふしぎな びんの状態は、頭の上に絵を出す（全員の画面）。「じぶん」の字は、その上にずらす
    if (p.curse) drawCurseBadge(ctx, pos.x * t + t / 2, pos.y * t + t / 2 - t * 0.6, t * 0.36, p.curse.kind);
    if (p.id === o.selfId) drawSelfLabel(ctx, pos.x * t + t / 2, pos.y * t - t * (p.curse ? 0.48 : 0.1), t);
  }
}

/** 丸い体に目をつけたキャラ。目は進む向きを見る。angry なら（ストーリーの敵）、目の上に、内側が下がったまゆげを描く */
function drawCharacter(ctx: BoardPen, cx: number, cy: number, t: number, color: string, dir: string, angry = false): void {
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
    if (angry) {
      ctx.strokeStyle = "#1f2430";
      ctx.lineWidth = Math.max(1.5, t / 12);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(ex + side * t * 0.12, ey - t * 0.15);
      ctx.lineTo(ex - side * t * 0.08, ey - t * 0.08);
      ctx.stroke();
    }
  }
}

function drawSelfLabel(ctx: BoardPen, cx: number, bottom: number, t: number): void {
  ctx.font = `bold ${Math.max(10, Math.round(t * 0.42))}px sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#1f2430";
  ctx.strokeText(TEXT.self, cx, bottom);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(TEXT.self, cx, bottom);
}
