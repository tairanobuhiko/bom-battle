// 盤面の描画。絵の素材は使わず、Canvas の図形だけで描く。DOM の型は使わない（テストから読み込むため）
import { ringOf } from "../game/rings";
import type { PublicRound } from "../game/round";
import { isEnemyId } from "../game/story";
import type { BossKind, EnemyKind, Player } from "../game/types";
import { CONFIG } from "../shared/config";
import { bombDrawPos, playerDrawPos } from "./dpad";
import { drawBombBody, drawCurseBadge, drawItemIcon, type Pen } from "./icons";
import { BOSS_COLORS, ENEMY_COLORS, TEXT } from "./text";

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

/** ストーリーのポイズンが残す毒の床。むらさきのマスに、黄緑のあわ */
export const POISON = { fill: "rgba(142, 68, 173, 0.5)", bubble: "#a6e04a" };

/** ボスは当たり判定を1マスのまま、絵だけ大きく描く。体の半径は、ふつうのキャラの BOSS_SCALE 倍（約1.5マス） */
export const BOSS_SCALE = 1.8;

/** ボスの頭の上の、残りの体力のゲージ */
export const GAUGE = { back: "rgba(31, 36, 48, 0.8)", fill: "#ef476f" };

/** ボスのこうげきの予告。点滅する壁の予告（赤）と見分けられるように、種類ごとの色にする */
export const BOSS_WARN: Record<Exclude<BossKind, "fortress">, string> = {
  golem: "rgba(139, 94, 52, 0.6)",
  crystal: "rgba(170, 110, 255, 0.6)",
  magma: "rgba(255, 140, 30, 0.6)",
};

/** マグマの熱い床。赤いマスに、黄色いひび */
export const HEAT = { fill: "rgba(230, 74, 25, 0.75)", crack: "#ffd166" };

/** クリスタルキングが落とすクリスタル */
const CRYSTAL = { fill: "#d9bfff", line: "#6a35a8" };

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

  // ストーリーの毒の床（ふれると、しばらくボムを置けない）
  for (const f of round.poisonFloors ?? []) {
    ctx.fillStyle = POISON.fill;
    ctx.fillRect(f.x * t, f.y * t, t, t);
    ctx.fillStyle = POISON.bubble;
    for (const [bx, by, br] of [[0.3, 0.34, 0.09], [0.66, 0.6, 0.12], [0.32, 0.74, 0.06]]) {
      ctx.beginPath();
      ctx.arc(f.x * t + bx * t, f.y * t + by * t, br * t, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // ストーリーのボスのこうげき。予告はマスを点滅させ、始まったら種類ごとの形で描く
  const warnOn = Math.floor(o.nowMs / 150) % 2 === 0;
  for (const a of round.bossAttacks ?? []) {
    const px = a.x * t;
    const py = a.y * t;
    if (a.warnMs > 0) {
      if (warnOn && a.kind !== "fortress") {
        ctx.fillStyle = BOSS_WARN[a.kind];
        ctx.fillRect(px, py, t, t);
      }
      continue;
    }
    if (a.kind === "magma") drawHeat(ctx, px, py, t);
    if (a.kind === "crystal") drawCrystals(ctx, px, py, t);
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

  // ボスは大きく描くので、ほかのキャラより先に描く（隣のマスのキャラが隠れないように）
  const players = [...round.players.filter((p) => p.boss), ...round.players.filter((p) => !p.boss)];
  for (const p of players) {
    if (!p.alive) continue;
    const pos = playerDrawPos({ ...p, move: p.move && { ...p.move, progressMs: p.move.progressMs + since } });
    const cx = pos.x * t + t / 2;
    const cy = pos.y * t + t / 2;
    const dir = p.move?.dir ?? p.facing;
    if (p.boss) {
      drawBoss(ctx, cx, cy, t, p.boss, dir, o.nowMs);
      continue;
    }
    const enemy: Pick<NonNullable<Player["enemy"]>, "kind" | "armor"> | null = p.enemy ?? (isEnemyId(p.id) ? { kind: "basic", armor: false } : null);
    // よろいが取れて、やられない間のアーマーは点滅する（消えている間は描かない）
    const blinkOff = (p.enemy?.guardMs ?? 0) > 0 && Math.floor(o.nowMs / 100) % 2 === 1;
    if (enemy && !blinkOff) drawCharacter(ctx, cx, cy, t, ENEMY_COLORS[enemy.kind], dir, enemy);
    if (!enemy) drawCharacter(ctx, cx, cy, t, o.colors[p.id] ?? "#ffffff", dir);
    // ふしぎな びんの状態は、頭の上に絵を出す（全員の画面）。「じぶん」の字は、その上にずらす
    if (p.curse) drawCurseBadge(ctx, pos.x * t + t / 2, pos.y * t + t / 2 - t * 0.6, t * 0.36, p.curse.kind);
    if (p.id === o.selfId) drawSelfLabel(ctx, pos.x * t + t / 2, pos.y * t - t * (p.curse ? 0.48 : 0.1), t);
  }
}

/** 敵の見た目を決めるもの。種類と、アーマーのよろいが残っているか。ボスは種類だけを使う */
type EnemyLook = { kind: EnemyKind | BossKind; armor: boolean };

/** マグマの熱い床。マスを赤くぬり、黄色いひびを描く */
function drawHeat(ctx: Pen, px: number, py: number, t: number): void {
  ctx.fillStyle = HEAT.fill;
  ctx.fillRect(px, py, t, t);
  ctx.strokeStyle = HEAT.crack;
  ctx.lineWidth = Math.max(1, t / 14);
  ctx.lineCap = "round";
  for (const line of [[[0.2, 0.25], [0.42, 0.45], [0.36, 0.7]], [[0.62, 0.2], [0.58, 0.48], [0.82, 0.66]]]) {
    ctx.beginPath();
    line.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(px + x * t, py + y * t) : ctx.lineTo(px + x * t, py + y * t)));
    ctx.stroke();
  }
}

/** ささったクリスタル。とがった形を3つ（まん中がいちばん高い） */
function drawCrystals(ctx: Pen, px: number, py: number, t: number): void {
  ctx.fillStyle = CRYSTAL.fill;
  ctx.strokeStyle = CRYSTAL.line;
  ctx.lineWidth = Math.max(1, t / 18);
  for (const [x, top, half] of [[0.27, 0.42, 0.11], [0.5, 0.12, 0.13], [0.74, 0.36, 0.11]]) {
    ctx.beginPath();
    ctx.moveTo(px + (x - half) * t, py + 0.88 * t);
    ctx.lineTo(px + x * t, py + top * t);
    ctx.lineTo(px + (x + half) * t, py + 0.88 * t);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}

/**
 * ボス。丸い体に目をつけたキャラを大きく描き、頭の上に残りの体力のゲージを出す。
 * 爆風に当たってやられない間は点滅する（消えている間も、ゲージは出す）
 */
function drawBoss(ctx: Pen, cx: number, cy: number, t: number, boss: NonNullable<Player["boss"]>, dir: string, nowMs: number): void {
  const blinkOff = boss.guardMs > 0 && Math.floor(nowMs / 100) % 2 === 1;
  if (!blinkOff) drawCharacter(ctx, cx, cy, t * BOSS_SCALE, BOSS_COLORS[boss.kind], dir, { kind: boss.kind, armor: false });
  const w = t * 1.2;
  const h = Math.max(3, t * 0.16);
  const x = cx - w / 2;
  const y = cy - t * 0.4 * BOSS_SCALE - t * 0.5 - h;
  ctx.fillStyle = GAUGE.back;
  ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
  if (boss.hp > 0) {
    ctx.fillStyle = GAUGE.fill;
    ctx.fillRect(x, y, (w * boss.hp) / boss.maxHp, h);
  }
}

/** アイテムの説明に出す敵の絵。盤面と同じ描き方で、正面を向かせる */
export function drawEnemyIcon(pen: Pen, cx: number, cy: number, t: number, kind: EnemyKind): void {
  drawCharacter(pen, cx, cy, t, ENEMY_COLORS[kind], "down", { kind, armor: kind === "armor" });
}

/**
 * 丸い体に目をつけたキャラ。目は進む向きを見る。
 * enemy なら（ストーリーの敵）、種類ごとの飾りと、内側が下がったまゆげを描く
 */
function drawCharacter(ctx: Pen, cx: number, cy: number, t: number, color: string, dir: string, enemy?: EnemyLook): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(cx, cy, t * 0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,0.35)";
  ctx.lineWidth = Math.max(1, t / 16);
  ctx.stroke();
  if (enemy) drawEnemyMarks(ctx, cx, cy, t, enemy);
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
    if (enemy) {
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

/** 種類ごとの飾り。1マスはスマホで約24px なので、用意した絵の色と形の特ちょうだけを、目にかからない所に描く */
function drawEnemyMarks(ctx: Pen, cx: number, cy: number, t: number, enemy: EnemyLook): void {
  const dot = (x: number, y: number, r: number) => {
    ctx.beginPath();
    ctx.arc(cx + x * t, cy + y * t, r * t, 0, Math.PI * 2);
    ctx.fill();
  };
  const shape = (pts: number[][]) => {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(cx + x * t, cy + y * t) : ctx.lineTo(cx + x * t, cy + y * t)));
    ctx.closePath();
  };
  switch (enemy.kind) {
    case "poison":
      // こい緑のまだら
      ctx.fillStyle = "#5c9a1c";
      dot(-0.2, 0.17, 0.08);
      dot(0.19, 0.22, 0.06);
      dot(0.02, 0.31, 0.045);
      dot(-0.06, -0.3, 0.05);
      return;
    case "thunder":
      // 口のあたりに、白っぽい いなずま
      ctx.fillStyle = "#fff6b8";
      shape([[0.07, 0.06], [-0.1, 0.22], [0.0, 0.22], [-0.07, 0.37], [0.13, 0.16], [0.03, 0.16]]);
      ctx.fill();
      return;
    case "ice":
      // 頭の上に、氷のかけらを3つ（まん中がいちばん高い）
      ctx.fillStyle = "#e3f8ff";
      ctx.strokeStyle = "#7fcfe3";
      ctx.lineWidth = Math.max(1, t / 20);
      for (const [x, h] of [[-0.17, 0.15], [0.17, 0.15], [0, 0.24]]) {
        shape([[x - 0.07, -0.33], [x, -0.33 - h], [x + 0.07, -0.33]]);
        ctx.fill();
        ctx.stroke();
      }
      return;
    case "armor":
      if (!enemy.armor) return;
      // よろい: 体のふちの濃い輪と、口のあたりの板に、びょうを2つ
      ctx.strokeStyle = "#5c626b";
      ctx.lineWidth = Math.max(1.5, t / 9);
      ctx.beginPath();
      ctx.arc(cx, cy, t * 0.34, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "#5c626b";
      ctx.fillRect(cx - t * 0.3, cy + t * 0.12, t * 0.6, t * 0.12);
      ctx.fillStyle = "#d3d7dd";
      dot(-0.18, 0.18, 0.035);
      dot(0.18, 0.18, 0.035);
      return;
    case "basic":
      return;
    case "golem":
      // こけの生えた岩: 灰色の石の板を4まい、こい緑のこけ、頭の上に2まいの葉
      ctx.fillStyle = "#a3a8a0";
      ctx.strokeStyle = "#6d726a";
      ctx.lineWidth = Math.max(1, t / 24);
      for (const [x, y] of [[-0.24, -0.22], [0.24, -0.24], [-0.2, 0.22], [0.2, 0.22]]) {
        shape([[x - 0.09, y - 0.04], [x - 0.03, y - 0.09], [x + 0.08, y - 0.06], [x + 0.09, y + 0.05], [x + 0.02, y + 0.09], [x - 0.08, y + 0.06]]);
        ctx.fill();
        ctx.stroke();
      }
      ctx.fillStyle = "#4f7a2a";
      dot(-0.02, 0.27, 0.05);
      dot(0.33, 0.02, 0.04);
      dot(-0.33, 0.04, 0.04);
      ctx.fillStyle = "#7cc24a";
      shape([[0, -0.4], [-0.16, -0.5], [-0.05, -0.56]]);
      ctx.fill();
      shape([[0, -0.4], [0.16, -0.52], [0.05, -0.57]]);
      ctx.fill();
      return;
    case "fortress":
      // よろいの とりで: 頭の上に城のでこぼこ、体の下の方に金属の帯と、びょう
      ctx.fillStyle = "#a7adb5";
      ctx.fillRect(cx - t * 0.26, cy - t * 0.42, t * 0.52, t * 0.1);
      for (const x of [-0.26, -0.06, 0.14]) ctx.fillRect(cx + x * t, cy - t * 0.5, t * 0.12, t * 0.1);
      ctx.fillRect(cx - t * 0.37, cy + t * 0.12, t * 0.74, t * 0.12);
      ctx.fillStyle = "#e1e4e8";
      for (const x of [-0.26, 0, 0.26]) dot(x, 0.18, 0.028);
      return;
    case "crystal":
      // むらさきのクリスタルと、金の冠
      ctx.fillStyle = "#b57bff";
      ctx.strokeStyle = "#7a3fc4";
      ctx.lineWidth = Math.max(1, t / 24);
      for (const [x, h] of [[-0.2, 0.16], [0.2, 0.16], [0, 0.26]]) {
        shape([[x - 0.08, -0.3], [x, -0.3 - h], [x + 0.08, -0.3]]);
        ctx.fill();
        ctx.stroke();
      }
      ctx.fillStyle = "#e0a93b";
      shape([[-0.32, -0.24], [-0.3, -0.33], [-0.12, -0.28], [0, -0.36], [0.12, -0.28], [0.3, -0.33], [0.32, -0.24]]);
      ctx.fill();
      ctx.fillStyle = "#b57bff";
      shape([[-0.3, 0.14], [-0.24, 0.06], [-0.2, 0.16], [-0.25, 0.24]]);
      ctx.fill();
      return;
    case "magma":
      // ひびわれた溶岩: 体に光るひびを描く（目にかからない所）
      ctx.strokeStyle = "#ff8a1f";
      ctx.lineWidth = Math.max(1.5, t / 18);
      ctx.lineCap = "round";
      for (const line of [[[-0.34, -0.14], [-0.2, -0.2], [-0.12, -0.32]], [[0.3, -0.24], [0.2, -0.18], [0.3, -0.04]], [[-0.3, 0.16], [-0.12, 0.22], [-0.04, 0.35]], [[0.08, 0.24], [0.22, 0.2], [0.33, 0.12]]]) {
        ctx.beginPath();
        line.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(cx + x * t, cy + y * t) : ctx.lineTo(cx + x * t, cy + y * t)));
        ctx.stroke();
      }
      return;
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
