// 優勝の画面の紙吹雪。位置の計算は DOM を使わない（テストから確かめるため）。絵は図形だけで描く
import type { Pen } from "./icons";

const SPAWN_MS = 2000;
const MAX_FALL_MS = 4000;
/** 紙の数、降り始める時間の幅、落ちきるまでの時間。全部の紙が TOTAL_MS で降り終わる */
export const CONFETTI = { COUNT: 80, SPAWN_MS, MIN_FALL_MS: 2500, MAX_FALL_MS, TOTAL_MS: SPAWN_MS + MAX_FALL_MS } as const;

/** 優勝した人の色のほかに、まぜる色（白、金色） */
const EXTRA_COLORS = ["#ffffff", "#ffd166"];

export interface Piece {
  /** 横の位置（画面の幅に対する割合） */
  x: number;
  delayMs: number;
  fallMs: number;
  size: number;
  /** 左右にゆれる幅と、ゆれる周期 */
  sway: number;
  swayMs: number;
  /** 回る周期 */
  spinMs: number;
  phase: number;
  color: string;
}

/** 紙を作る。半分ほどを優勝した人の色にし、残りは白、金色、ほかの人の色からえらぶ */
export function makeConfetti(colors: { champion: string; others: readonly string[] }, rng: () => number): Piece[] {
  const rest = [...EXTRA_COLORS, ...colors.others];
  return Array.from({ length: CONFETTI.COUNT }, () => ({
    x: rng(),
    delayMs: rng() * CONFETTI.SPAWN_MS,
    fallMs: CONFETTI.MIN_FALL_MS + rng() * (CONFETTI.MAX_FALL_MS - CONFETTI.MIN_FALL_MS),
    size: 6 + rng() * 5,
    sway: 8 + rng() * 16,
    swayMs: 1200 + rng() * 1200,
    spinMs: 500 + rng() * 900,
    phase: rng() * Math.PI * 2,
    color: rng() < 0.5 ? colors.champion : rest[Math.floor(rng() * rest.length)],
  }));
}

/** 動きを減らす設定（prefers-reduced-motion）の人には降らせない（null） */
export function confettiFor(
  colors: { champion: string; others: readonly string[] },
  reducedMotion: boolean,
  rng: () => number,
): Piece[] | null {
  return reducedMotion ? null : makeConfetti(colors, rng);
}

/**
 * 始めてから tMs のときの紙の位置。降り始める前と、降り終わったあとは null。
 * 画面の上の外から出て、左右にゆれながら、下の外へ消える。flip は紙が裏返って見える細さ（-1〜1）
 */
export function pieceAt(p: Piece, tMs: number, w: number, h: number): { x: number; y: number; angle: number; flip: number } | null {
  const f = (tMs - p.delayMs) / p.fallMs;
  if (f < 0 || f > 1) return null;
  const sway = Math.min(p.sway, w / 2);
  return {
    x: sway + p.x * (w - sway * 2) + sway * Math.sin(p.phase + (2 * Math.PI * tMs) / p.swayMs),
    y: -p.size * 2 + f * (h + p.size * 4),
    angle: p.phase + (2 * Math.PI * tMs) / p.spinMs,
    flip: Math.cos(p.phase + (2 * Math.PI * tMs) / (p.spinMs * 1.7)),
  };
}

export function confettiDone(pieces: readonly Piece[], tMs: number): boolean {
  return pieces.every((p) => tMs >= p.delayMs + p.fallMs);
}

/** 降っている紙を、回した四角で描く */
export function drawConfetti(pen: Pen, pieces: readonly Piece[], tMs: number, w: number, h: number): void {
  for (const p of pieces) {
    const at = pieceAt(p, tMs, w, h);
    if (!at) continue;
    const hw = p.size / 2;
    const hh = p.size * 0.3 * Math.max(0.15, Math.abs(at.flip));
    const cos = Math.cos(at.angle);
    const sin = Math.sin(at.angle);
    const corner = (dx: number, dy: number): [number, number] => [at.x + dx * cos - dy * sin, at.y + dx * sin + dy * cos];
    pen.fillStyle = p.color;
    pen.beginPath();
    pen.moveTo(...corner(-hw, -hh));
    pen.lineTo(...corner(hw, -hh));
    pen.lineTo(...corner(hw, hh));
    pen.lineTo(...corner(-hw, hh));
    pen.closePath();
    pen.fill();
  }
}
