import { CONFIG } from "../shared/config";
import { detonateBombs, moveBombs, placeBombs, releaseRemoteBombs, throwBombs, updateBombs } from "./bombs";
import { pickCurse, updateCurses } from "./curses";
import { currentTile, stepMovement } from "./movement";
import { closeDueRings, warningRing } from "./rings";
import { scatterItems } from "./scatter";
import type { Player, PlayerInput, RoundState } from "./types";

export type PublicRound = Omit<RoundState, "hiddenItems"> & { warningRing: number | null };

function pickupItems(s: RoundState, rng: () => number): void {
  for (const p of s.players) {
    if (!p.alive) continue;
    const { x, y } = currentTile(p);
    const i = s.items.findIndex((it) => it.x === x && it.y === y);
    if (i < 0) continue;
    const kind = s.items[i].kind;
    s.items.splice(i, 1);
    p.pickups += 1;
    p.collected.push(kind);
    if (kind === "bomb") p.maxBombs = Math.min(p.maxBombs + 1, CONFIG.MAX_BOMBS);
    if (kind === "fire") p.fire = Math.min(p.fire + 1, CONFIG.MAX_FIRE);
    if (kind === "speed") p.speedLevel = Math.min(p.speedLevel + 1, CONFIG.MAX_SPEED_LEVEL);
    if (kind === "fullFire") p.fire = CONFIG.MAX_FIRE;
    if (kind === "speedDown") p.speedLevel = Math.max(p.speedLevel - 1, CONFIG.MIN_SPEED_LEVEL);
    // 貫通とリモコンは、どちらか1つだけ持てる。あとで取ったほうに入れ替わる
    if (kind === "pierce") {
      p.pierce = true;
      p.remote = false;
    }
    if (kind === "remote") {
      p.remote = true;
      p.pierce = false;
    }
    if (kind === "wallPass") p.wallPass = true;
    if (kind === "kick") p.kick = true;
    if (kind === "punch") p.punch = true;
    // ふしぎな びん: 6つの状態のどれかを乱数で選ぶ。状態の間に取ったときも、選び直して時間を始めから数える
    if (kind === "potion") p.curse = { kind: pickCurse(rng()), remainingMs: CONFIG.CURSE_MS };
  }
}

/**
 * やられたことにする（爆風、せまってきた壁、ストーリーのボスのこうげき）。
 * ふしぎな びんの状態を消し、リモコンボムは時間で爆発するように戻し、取ったアイテムを床に散らばらせる
 */
export function knockOutPlayer(s: RoundState, p: Player, rng: () => number): void {
  p.alive = false;
  p.curse = null;
  releaseRemoteBombs(s, p.id);
  scatterItems(s, p, rng);
}

function knockOut(s: RoundState, rng: () => number): void {
  for (const p of s.players) {
    if (!p.alive) continue;
    const { x, y } = currentTile(p);
    const onBlast = s.blasts.some((b) => b.x === x && b.y === y);
    const onWall = s.tiles[y * s.width + x] === "wall";
    // ストーリーのボス: 爆風に当たると体力が1減り、少しの間は爆風でやられない。体力が0になるとやられる（壁では、すぐやられる）
    if (onBlast && !onWall && p.boss) {
      if (p.boss.guardMs > 0) continue;
      p.boss.hp -= 1;
      if (p.boss.hp > 0) {
        p.boss.guardMs = CONFIG.BOSS_GUARD_MS;
        continue;
      }
    }
    // ストーリーのアーマー: 爆風には、よろいで1回たえる。よろいが取れたあとの少しの間も、爆風ではやられない（壁ではやられる）
    if (onBlast && !onWall && p.enemy) {
      if (p.enemy.guardMs > 0) continue;
      if (p.enemy.armor) {
        p.enemy.armor = false;
        p.enemy.guardMs = CONFIG.ARMOR_GUARD_MS;
        continue;
      }
    }
    if (onBlast || onWall) knockOutPlayer(s, p, rng);
  }
}

function decide(s: RoundState): void {
  const alive = s.players.filter((p) => p.alive);
  if (alive.length === 1) s.result = { kind: "win", winnerId: alive[0].id };
  else if (alive.length === 0) s.result = { kind: "draw" };
  else if (s.elapsedMs >= CONFIG.DRAW_MS) s.result = { kind: "draw" };
}

/**
 * 自分で部屋を抜けた人を、すぐにやられたことにする。リモコンボムは時間で爆発するように戻し、
 * scatter なら、取ったアイテムを床に散らばらせる（ラウンドの途中のとき）
 */
export function retirePlayer(s: RoundState, playerId: string, rng: () => number, scatter: boolean): void {
  const p = s.players.find((x) => x.id === playerId);
  if (!p) return;
  p.alive = false;
  p.curse = null;
  p.throwsLeft = 0;
  p.aim = null;
  releaseRemoteBombs(s, playerId);
  if (scatter) scatterItems(s, p, rng);
}

/** 1回の更新。入力の出どころ（スマホか CPU か）は区別しない。rng は、ふしぎな びんの状態と、やられた人のアイテムを散らばらせる場所を選ぶのに使う（渡さないときは、いつも1つ目） */
export function tickRound(s: RoundState, inputs: Record<string, PlayerInput>, rng: () => number = () => 0): void {
  if (s.result) return;
  placeBombs(s, inputs);
  throwBombs(s, inputs);
  detonateBombs(s, inputs);
  stepMovement(s, inputs);
  moveBombs(s);
  updateCurses(s);
  pickupItems(s, rng);
  updateBombs(s);
  s.elapsedMs += CONFIG.TICK_MS;
  closeDueRings(s);
  knockOut(s, rng);
  decide(s);
}

/** スマホに送る状態。隠れたアイテムは入れない */
export function toPublicRound(s: RoundState): PublicRound {
  const { hiddenItems: _hidden, ...rest } = s;
  return { ...rest, warningRing: warningRing(s) };
}
