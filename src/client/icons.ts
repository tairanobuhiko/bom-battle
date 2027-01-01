// アイテムの絵。絵の素材は使わず、図形だけで描く。DOM の型は使わない（テストから読み込むため）
import type { ItemKind } from "../game/types";

/** 絵を描くのに使う Canvas の機能だけ。CanvasRenderingContext2D をそのまま渡せる */
export interface Pen {
  fillStyle: unknown;
  strokeStyle: unknown;
  lineWidth: number;
  lineCap: unknown;
  lineJoin: unknown;
  beginPath(): void;
  closePath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  arc(x: number, y: number, r: number, start: number, end: number): void;
  arcTo(x1: number, y1: number, x2: number, y2: number, r: number): void;
  quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void;
  fill(): void;
  stroke(): void;
  fillRect(x: number, y: number, w: number, h: number): void;
}

const ITEM_BG: Record<ItemKind, string> = {
  bomb: "#4a4e69",
  fire: "#f77f00",
  speed: "#00a6d6",
};

export function roundRect(pen: Pen, x: number, y: number, w: number, h: number, r: number): void {
  pen.beginPath();
  pen.moveTo(x + r, y);
  pen.arcTo(x + w, y, x + w, y + h, r);
  pen.arcTo(x + w, y + h, x, y + h, r);
  pen.arcTo(x, y + h, x, y, r);
  pen.arcTo(x, y, x + w, y, r);
  pen.closePath();
}

/** 色つきの角丸の四角と、アイテムの種類の絵を描く。(px, py) はマスの左上、t はマスの大きさ */
export function drawItemIcon(pen: Pen, px: number, py: number, t: number, kind: ItemKind): void {
  pen.fillStyle = ITEM_BG[kind];
  roundRect(pen, px + t * 0.08, py + t * 0.08, t * 0.84, t * 0.84, t * 0.18);
  pen.fill();
  // マスの中の割合 (0〜1) で座標を書く
  const X = (f: number) => px + t * f;
  const Y = (f: number) => py + t * f;
  if (kind === "bomb") drawBombPlus(pen, X, Y, t);
  else if (kind === "fire") drawFlame(pen, X, Y);
  else drawShoe(pen, X, Y, t);
}

type At = (f: number) => number;

/** ボムが増える: 小さいボムと「+」 */
function drawBombPlus(pen: Pen, X: At, Y: At, t: number): void {
  // 導火線と火花
  pen.strokeStyle = "#f1e3c8";
  pen.lineWidth = t * 0.045;
  pen.lineCap = "round";
  pen.beginPath();
  pen.moveTo(X(0.52), Y(0.4));
  pen.quadraticCurveTo(X(0.6), Y(0.3), X(0.68), Y(0.24));
  pen.stroke();
  pen.fillStyle = "#ffd166";
  pen.beginPath();
  pen.arc(X(0.69), Y(0.23), t * 0.05, 0, Math.PI * 2);
  pen.fill();
  // 体（白いふちで、暗い背景でも見えるように）
  pen.fillStyle = "#1b1d2b";
  pen.strokeStyle = "#ffffff";
  pen.lineWidth = t * 0.035;
  pen.beginPath();
  pen.arc(X(0.42), Y(0.55), t * 0.19, 0, Math.PI * 2);
  pen.fill();
  pen.stroke();
  pen.fillStyle = "rgba(255, 255, 255, 0.7)";
  pen.beginPath();
  pen.arc(X(0.36), Y(0.49), t * 0.05, 0, Math.PI * 2);
  pen.fill();
  // 「+」
  pen.fillStyle = "#ffd166";
  pen.fillRect(X(0.62), Y(0.665), t * 0.22, t * 0.07);
  pen.fillRect(X(0.695), Y(0.59), t * 0.07, t * 0.22);
}

/** 爆風が伸びる: 赤と黄色の2重の炎 */
function drawFlame(pen: Pen, X: At, Y: At): void {
  const flame = (cx: number, top: number, bottom: number, hw: number) => {
    const h = bottom - top;
    pen.beginPath();
    pen.moveTo(X(cx), Y(top));
    pen.quadraticCurveTo(X(cx + hw * 1.1), Y(top + h * 0.45), X(cx + hw), Y(top + h * 0.72));
    pen.quadraticCurveTo(X(cx + hw * 0.8), Y(bottom), X(cx), Y(bottom));
    pen.quadraticCurveTo(X(cx - hw * 0.8), Y(bottom), X(cx - hw), Y(top + h * 0.72));
    pen.quadraticCurveTo(X(cx - hw * 1.1), Y(top + h * 0.45), X(cx), Y(top));
    pen.closePath();
  };
  pen.fillStyle = "#d00000";
  pen.strokeStyle = "#fff3b0";
  pen.lineWidth = 1;
  flame(0.5, 0.16, 0.84, 0.24);
  pen.fill();
  pen.stroke();
  pen.fillStyle = "#ffd166";
  flame(0.5, 0.42, 0.8, 0.13);
  pen.fill();
}

/** 速くなる: 横向きの靴と、後ろの風の線 */
function drawShoe(pen: Pen, X: At, Y: At, t: number): void {
  pen.strokeStyle = "rgba(255, 255, 255, 0.85)";
  pen.lineWidth = t * 0.045;
  pen.lineCap = "round";
  for (const [x0, x1, y] of [
    [0.14, 0.28, 0.42],
    [0.12, 0.27, 0.54],
    [0.16, 0.28, 0.66],
  ]) {
    pen.beginPath();
    pen.moveTo(X(x0), Y(y));
    pen.lineTo(X(x1), Y(y));
    pen.stroke();
  }
  pen.fillStyle = "#ffffff";
  pen.lineJoin = "round";
  pen.beginPath();
  pen.moveTo(X(0.38), Y(0.3));
  pen.lineTo(X(0.54), Y(0.3));
  pen.lineTo(X(0.58), Y(0.46));
  pen.quadraticCurveTo(X(0.82), Y(0.5), X(0.84), Y(0.66));
  pen.lineTo(X(0.84), Y(0.72));
  pen.lineTo(X(0.34), Y(0.72));
  pen.closePath();
  pen.fill();
  // 赤い靴底
  pen.fillStyle = "#ef476f";
  pen.fillRect(X(0.34), Y(0.66), t * 0.5, t * 0.06);
}
