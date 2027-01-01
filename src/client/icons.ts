// アイテムの絵。絵の素材は使わず、図形だけで描く。DOM の型は使わない（テストから読み込むため）
import type { Curse, ItemKind } from "../game/types";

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
  fullFire: "#9d0208",
  speedDown: "#7b2cbf",
  wallPass: "#40916c",
  kick: "#ff70a6",
  punch: "#ffd60a",
  pierce: "#8d5524",
  remote: "#b8c0cc",
  potion: "#101014",
};

/** ふしぎな びんの状態の、頭の上の絵の丸。白に近いうすむらさきで、キャラの目の白と見分ける */
export const BADGE = { fill: "#f3e8ff", ring: "#9d4edd" };

export function roundRect(pen: Pen, x: number, y: number, w: number, h: number, r: number): void {
  pen.beginPath();
  pen.moveTo(x + r, y);
  pen.arcTo(x + w, y, x + w, y + h, r);
  pen.arcTo(x + w, y + h, x, y + h, r);
  pen.arcTo(x, y + h, x, y, r);
  pen.arcTo(x, y, x + w, y, r);
  pen.closePath();
}

/** トゲトゲのボム（貫通ボム）の形。どれも、ふつうのボムの丸の半径 r に対する割合。HALF_ANGLE はトゲの根元の半分の角度 */
export const SPIKE = { COUNT: 8, BODY: 0.82, TIP: 1.3, BASE: 0.72, HALF_ANGLE: 0.24 };

/**
 * ボムの丸を (cx, cy) に描く。r は、ふつうのボムの丸の半径。
 * spiky なら、丸を少し小さくして、まわりに同じ色のトゲを8本つける（貫通ボム）。トゲの先は r の SPIKE.TIP 倍まで
 */
export function drawBombBody(pen: Pen, cx: number, cy: number, r: number, color: string, spiky: boolean): void {
  pen.fillStyle = color;
  if (spiky) {
    const at = (angle: number, k: number): [number, number] => [cx + Math.cos(angle) * r * k, cy + Math.sin(angle) * r * k];
    pen.beginPath();
    for (let i = 0; i < SPIKE.COUNT; i++) {
      const a = (i / SPIKE.COUNT) * Math.PI * 2;
      pen.moveTo(...at(a - SPIKE.HALF_ANGLE, SPIKE.BASE));
      pen.lineTo(...at(a, SPIKE.TIP));
      pen.lineTo(...at(a + SPIKE.HALF_ANGLE, SPIKE.BASE));
      pen.closePath();
    }
    pen.fill();
  }
  pen.beginPath();
  pen.arc(cx, cy, spiky ? r * SPIKE.BODY : r, 0, Math.PI * 2);
  pen.fill();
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
  else if (kind === "speed") drawShoe(pen, X, Y, t);
  else if (kind === "fullFire") drawFullFire(pen, X, Y, t);
  else if (kind === "speedDown") drawSnail(pen, X, Y, t);
  else if (kind === "wallPass") drawGhost(pen, X, Y, t);
  else if (kind === "kick") drawKick(pen, X, Y, t);
  else if (kind === "punch") drawGlove(pen, X, Y, t);
  else if (kind === "pierce") drawPierce(pen, X, Y, t);
  else if (kind === "potion") drawPotion(pen, X, Y, t);
  else drawRemote(pen, X, Y, t);
}

/** ふしぎな びん: むらさきの丸いびんに、白い「？」（文字ではなく図形で描く） */
function drawPotion(pen: Pen, X: At, Y: At, t: number): void {
  // せん（コルク）と首
  pen.fillStyle = "#a0522d";
  roundRect(pen, X(0.41), Y(0.16), t * 0.18, t * 0.1, t * 0.03);
  pen.fill();
  pen.fillStyle = "#c77dff";
  pen.fillRect(X(0.44), Y(0.25), t * 0.12, t * 0.16);
  // 丸い体
  pen.beginPath();
  pen.arc(X(0.5), Y(0.6), t * 0.23, 0, Math.PI * 2);
  pen.fill();
  pen.fillStyle = "rgba(255, 255, 255, 0.35)";
  pen.beginPath();
  pen.arc(X(0.4), Y(0.52), t * 0.05, 0, Math.PI * 2);
  pen.fill();
  // 「？」: 上のかぎと、下の点
  pen.strokeStyle = "#ffffff";
  pen.lineWidth = t * 0.055;
  pen.lineCap = "round";
  pen.beginPath();
  pen.arc(X(0.5), Y(0.56), t * 0.075, Math.PI, Math.PI * 2.4);
  pen.lineTo(X(0.5), Y(0.67));
  pen.stroke();
  pen.fillStyle = "#ffffff";
  pen.beginPath();
  pen.arc(X(0.5), Y(0.75), t * 0.03, 0, Math.PI * 2);
  pen.fill();
}

/** 小さいボム。fuse なら導火線と火花もつける */
function miniBomb(pen: Pen, x: number, y: number, rr: number, fuse: boolean): void {
  if (fuse) {
    pen.strokeStyle = "#8d6e63";
    pen.lineWidth = rr * 0.25;
    pen.lineCap = "round";
    pen.beginPath();
    pen.moveTo(x + rr * 0.5, y - rr * 0.7);
    pen.lineTo(x + rr * 0.85, y - rr * 1.05);
    pen.stroke();
    pen.fillStyle = "#ffb703";
    pen.beginPath();
    pen.arc(x + rr * 0.9, y - rr * 1.1, rr * 0.25, 0, Math.PI * 2);
    pen.fill();
  }
  pen.fillStyle = "#1b1d2b";
  pen.beginPath();
  pen.arc(x, y, rr, 0, Math.PI * 2);
  pen.fill();
}

/** 折れ線を、その色と太さで引く */
function polyline(pen: Pen, color: string, width: number, pts: [number, number][]): void {
  pen.strokeStyle = color;
  pen.lineWidth = width;
  pen.lineCap = "round";
  pen.lineJoin = "round";
  pen.beginPath();
  pts.forEach(([x, y], i) => (i === 0 ? pen.moveTo(x, y) : pen.lineTo(x, y)));
  pen.stroke();
}

/**
 * ふしぎな びんの状態の絵。(cx, cy) を中心に、半径 r の丸の中に描く。
 * ボムが2つ（とまらない）、ボムに赤い斜線（おけない）、ボムといなずま（すぐ ばくはつ）、ボムと「z」（ゆっくり ばくはつ）、
 * かたつむり（あしが おそい）、二重の矢じるし（あしが はやい）
 */
export function drawCurseBadge(pen: Pen, cx: number, cy: number, r: number, kind: Curse): void {
  pen.fillStyle = BADGE.fill;
  pen.strokeStyle = BADGE.ring;
  pen.lineWidth = r * 0.14;
  pen.beginPath();
  pen.arc(cx, cy, r * 0.92, 0, Math.PI * 2);
  pen.fill();
  pen.stroke();
  const P = (fx: number, fy: number): [number, number] => [cx + r * fx, cy + r * fy];
  if (kind === "bombRush") {
    miniBomb(pen, cx - r * 0.25, cy + r * 0.12, r * 0.3, true);
    miniBomb(pen, cx + r * 0.22, cy + r * 0.2, r * 0.3, true);
  } else if (kind === "noBomb") {
    miniBomb(pen, cx, cy + r * 0.08, r * 0.38, false);
    polyline(pen, "#e63946", r * 0.14, [P(-0.5, -0.5), P(0.5, 0.5)]);
  } else if (kind === "quickFuse") {
    miniBomb(pen, cx - r * 0.18, cy + r * 0.15, r * 0.35, false);
    polyline(pen, "#ffb703", r * 0.12, [P(0.42, -0.6), P(0.22, -0.12), P(0.45, -0.12), P(0.25, 0.4)]);
  } else if (kind === "slowFuse") {
    miniBomb(pen, cx - r * 0.18, cy + r * 0.15, r * 0.35, false);
    polyline(pen, "#3a86ff", r * 0.11, [P(0.2, -0.55), P(0.5, -0.55), P(0.2, -0.25), P(0.5, -0.25)]);
  } else if (kind === "slowFeet") {
    polyline(pen, "#f6d186", r * 0.18, [P(-0.5, 0.35), P(0.45, 0.35)]);
    pen.fillStyle = "#f6d186";
    pen.beginPath();
    pen.arc(cx - r * 0.5, cy + r * 0.2, r * 0.13, 0, Math.PI * 2);
    pen.fill();
    pen.fillStyle = "#e76f51";
    pen.beginPath();
    pen.arc(cx + r * 0.1, cy - r * 0.05, r * 0.35, 0, Math.PI * 2);
    pen.fill();
    pen.strokeStyle = "#6a2c1a";
    pen.lineWidth = r * 0.08;
    pen.beginPath();
    pen.arc(cx + r * 0.1, cy - r * 0.05, r * 0.17, 0, Math.PI * 1.6);
    pen.stroke();
  } else {
    polyline(pen, "#00a6d6", r * 0.16, [P(-0.45, -0.4), P(-0.05, 0), P(-0.45, 0.4)]);
    polyline(pen, "#00a6d6", r * 0.16, [P(0, -0.4), P(0.4, 0), P(0, 0.4)]);
  }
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

/** 炎の形。cx は真ん中、top と bottom は上と下、hw は半分の幅（どれもマスの中の割合） */
function flamePath(pen: Pen, X: At, Y: At, cx: number, top: number, bottom: number, hw: number): void {
  const h = bottom - top;
  pen.beginPath();
  pen.moveTo(X(cx), Y(top));
  pen.quadraticCurveTo(X(cx + hw * 1.1), Y(top + h * 0.45), X(cx + hw), Y(top + h * 0.72));
  pen.quadraticCurveTo(X(cx + hw * 0.8), Y(bottom), X(cx), Y(bottom));
  pen.quadraticCurveTo(X(cx - hw * 0.8), Y(bottom), X(cx - hw), Y(top + h * 0.72));
  pen.quadraticCurveTo(X(cx - hw * 1.1), Y(top + h * 0.45), X(cx), Y(top));
  pen.closePath();
}

/** 爆風が伸びる: 赤と黄色の2重の炎 */
function drawFlame(pen: Pen, X: At, Y: At): void {
  const flame = (cx: number, top: number, bottom: number, hw: number) => flamePath(pen, X, Y, cx, top, bottom, hw);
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

/** 爆風がいちばん長くなる: 大きな黄色の炎と、上向きの矢印 */
function drawFullFire(pen: Pen, X: At, Y: At, t: number): void {
  pen.fillStyle = "#ffba08";
  pen.strokeStyle = "#ffffff";
  pen.lineWidth = 1;
  flamePath(pen, X, Y, 0.44, 0.18, 0.84, 0.25);
  pen.fill();
  pen.stroke();
  pen.fillStyle = "#fff3b0";
  flamePath(pen, X, Y, 0.44, 0.44, 0.8, 0.13);
  pen.fill();
  // 上向きの矢印
  pen.fillStyle = "#ffffff";
  pen.beginPath();
  pen.moveTo(X(0.78), Y(0.14));
  pen.lineTo(X(0.88), Y(0.3));
  pen.lineTo(X(0.68), Y(0.3));
  pen.closePath();
  pen.fill();
  pen.fillRect(X(0.75), Y(0.3), t * 0.06, t * 0.2);
}

/** 遅くなる: 左へ進むかたつむり */
function drawSnail(pen: Pen, X: At, Y: At, t: number): void {
  // 体と頭
  pen.fillStyle = "#f6d186";
  roundRect(pen, X(0.16), Y(0.62), t * 0.68, t * 0.14, t * 0.07);
  pen.fill();
  pen.beginPath();
  pen.arc(X(0.25), Y(0.57), t * 0.08, 0, Math.PI * 2);
  pen.fill();
  // つの
  pen.strokeStyle = "#f6d186";
  pen.lineWidth = t * 0.035;
  pen.lineCap = "round";
  for (const [x0, x1] of [[0.22, 0.17], [0.28, 0.31]]) {
    pen.beginPath();
    pen.moveTo(X(x0), Y(0.52));
    pen.lineTo(X(x1), Y(0.36));
    pen.stroke();
  }
  // 目
  pen.fillStyle = "#1b1d2b";
  pen.beginPath();
  pen.arc(X(0.22), Y(0.56), t * 0.02, 0, Math.PI * 2);
  pen.fill();
  // からと、うずまき
  pen.fillStyle = "#e76f51";
  pen.beginPath();
  pen.arc(X(0.58), Y(0.44), t * 0.2, 0, Math.PI * 2);
  pen.fill();
  pen.strokeStyle = "#6a2c1a";
  pen.lineWidth = t * 0.035;
  for (const r of [0.12, 0.05]) {
    pen.beginPath();
    pen.arc(X(0.58), Y(0.44), t * r, 0, Math.PI * 1.5);
    pen.stroke();
  }
}

/** ブロックを通り抜ける: 茶色のブロックに重なるおばけ */
function drawGhost(pen: Pen, X: At, Y: At, t: number): void {
  // ブロック（盤面のブロックと同じ色）
  pen.fillStyle = "#c58b4c";
  pen.fillRect(X(0.5), Y(0.22), t * 0.36, t * 0.56);
  pen.strokeStyle = "#8f5f2e";
  pen.lineWidth = t * 0.03;
  for (const [x0, y0, x1, y1] of [
    [0.5, 0.41, 0.86, 0.41],
    [0.5, 0.6, 0.86, 0.6],
    [0.68, 0.22, 0.68, 0.41],
    [0.77, 0.41, 0.77, 0.6],
    [0.68, 0.6, 0.68, 0.78],
  ]) {
    pen.beginPath();
    pen.moveTo(X(x0), Y(y0));
    pen.lineTo(X(x1), Y(y1));
    pen.stroke();
  }
  // おばけ: 丸い頭と、ぎざぎざのすそ
  pen.fillStyle = "rgba(255, 255, 255, 0.92)";
  pen.beginPath();
  pen.moveTo(X(0.2), Y(0.46));
  pen.arc(X(0.4), Y(0.46), t * 0.2, Math.PI, 0);
  pen.lineTo(X(0.6), Y(0.78));
  for (const [x, y] of [[0.533, 0.7], [0.467, 0.78], [0.4, 0.7], [0.333, 0.78], [0.267, 0.7], [0.2, 0.78]]) pen.lineTo(X(x), Y(y));
  pen.closePath();
  pen.fill();
  // 目
  pen.fillStyle = "#1b1d2b";
  for (const x of [0.33, 0.47]) {
    pen.beginPath();
    pen.arc(X(x), Y(0.44), t * 0.035, 0, Math.PI * 2);
    pen.fill();
  }
}

/** ボムを蹴る: 白いくつと、蹴られたボム */
function drawKick(pen: Pen, X: At, Y: At, t: number): void {
  // ボムと導火線
  pen.strokeStyle = "#f1e3c8";
  pen.lineWidth = t * 0.04;
  pen.lineCap = "round";
  pen.beginPath();
  pen.moveTo(X(0.7), Y(0.42));
  pen.lineTo(X(0.76), Y(0.28));
  pen.stroke();
  pen.fillStyle = "#1b1d2b";
  pen.beginPath();
  pen.arc(X(0.66), Y(0.56), t * 0.18, 0, Math.PI * 2);
  pen.fill();
  // くつ（足首から下。つま先がボムに当たっている）
  pen.fillStyle = "#ffffff";
  pen.lineJoin = "round";
  pen.beginPath();
  pen.moveTo(X(0.16), Y(0.26));
  pen.lineTo(X(0.3), Y(0.26));
  pen.lineTo(X(0.3), Y(0.5));
  pen.quadraticCurveTo(X(0.47), Y(0.52), X(0.47), Y(0.64));
  pen.lineTo(X(0.47), Y(0.72));
  pen.lineTo(X(0.16), Y(0.72));
  pen.closePath();
  pen.fill();
  pen.fillStyle = "#ef476f";
  pen.fillRect(X(0.16), Y(0.67), t * 0.31, t * 0.05);
  // ぶつかった印
  pen.strokeStyle = "#ffffff";
  pen.lineWidth = t * 0.04;
  for (const [x0, y0, x1, y1] of [
    [0.44, 0.34, 0.47, 0.42],
    [0.52, 0.28, 0.53, 0.37],
  ]) {
    pen.beginPath();
    pen.moveTo(X(x0), Y(y0));
    pen.lineTo(X(x1), Y(y1));
    pen.stroke();
  }
}

/** ボムを飛ばす: 前へ突き出した赤いグローブ */
function drawGlove(pen: Pen, X: At, Y: At, t: number): void {
  // 手首の白い部分
  pen.fillStyle = "#ffffff";
  roundRect(pen, X(0.14), Y(0.36), t * 0.17, t * 0.3, t * 0.04);
  pen.fill();
  // こぶしと、下のふくらみ（親指）
  pen.fillStyle = "#e63946";
  roundRect(pen, X(0.28), Y(0.24), t * 0.46, t * 0.46, t * 0.18);
  pen.fill();
  pen.beginPath();
  pen.arc(X(0.46), Y(0.68), t * 0.1, 0, Math.PI * 2);
  pen.fill();
  // 指の線
  pen.strokeStyle = "#9d0208";
  pen.lineWidth = t * 0.03;
  pen.lineCap = "round";
  for (const y of [0.38, 0.5]) {
    pen.beginPath();
    pen.moveTo(X(0.58), Y(y));
    pen.lineTo(X(0.7), Y(y));
    pen.stroke();
  }
  // 前へ飛ぶ線
  pen.strokeStyle = "#1b1d2b";
  pen.lineWidth = t * 0.04;
  for (const y of [0.34, 0.47, 0.6]) {
    pen.beginPath();
    pen.moveTo(X(0.79), Y(y));
    pen.lineTo(X(0.88), Y(y));
    pen.stroke();
  }
}

/** 貫通ボム: トゲトゲのボム（置いた貫通ボムと同じ形） */
function drawPierce(pen: Pen, X: At, Y: At, t: number): void {
  // 導火線と火花（ボムが増える絵と同じ）
  pen.strokeStyle = "#f1e3c8";
  pen.lineWidth = t * 0.045;
  pen.lineCap = "round";
  pen.beginPath();
  pen.moveTo(X(0.56), Y(0.36));
  pen.quadraticCurveTo(X(0.64), Y(0.26), X(0.7), Y(0.2));
  pen.stroke();
  pen.fillStyle = "#ffd166";
  pen.beginPath();
  pen.arc(X(0.71), Y(0.19), t * 0.05, 0, Math.PI * 2);
  pen.fill();
  drawBombBody(pen, X(0.46), Y(0.56), t * 0.26, "#1b1d2b", true);
  pen.fillStyle = "rgba(255, 255, 255, 0.7)";
  pen.beginPath();
  pen.arc(X(0.4), Y(0.5), t * 0.045, 0, Math.PI * 2);
  pen.fill();
}

/** リモコンボム: アンテナのついた黒いリモコンと、赤いボタン */
function drawRemote(pen: Pen, X: At, Y: At, t: number): void {
  // アンテナと、先の緑の光
  pen.strokeStyle = "#1b1d2b";
  pen.lineWidth = t * 0.045;
  pen.lineCap = "round";
  pen.beginPath();
  pen.moveTo(X(0.56), Y(0.34));
  pen.lineTo(X(0.66), Y(0.16));
  pen.stroke();
  pen.fillStyle = "#06d6a0";
  pen.beginPath();
  pen.arc(X(0.66), Y(0.16), t * 0.06, 0, Math.PI * 2);
  pen.fill();
  // 電波
  pen.strokeStyle = "#ffffff";
  pen.lineWidth = t * 0.03;
  pen.beginPath();
  pen.arc(X(0.66), Y(0.16), t * 0.13, -Math.PI * 0.35, Math.PI * 0.15);
  pen.stroke();
  // 本体
  pen.fillStyle = "#2b2d42";
  roundRect(pen, X(0.32), Y(0.32), t * 0.32, t * 0.52, t * 0.07);
  pen.fill();
  // 赤い大きなボタンと、小さな白いボタン
  pen.fillStyle = "#ef476f";
  pen.beginPath();
  pen.arc(X(0.48), Y(0.48), t * 0.09, 0, Math.PI * 2);
  pen.fill();
  pen.fillStyle = "#f4f4f4";
  for (const x of [0.41, 0.55]) {
    pen.beginPath();
    pen.arc(X(x), Y(0.7), t * 0.035, 0, Math.PI * 2);
    pen.fill();
  }
}
