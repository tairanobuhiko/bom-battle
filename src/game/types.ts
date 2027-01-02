export type Dir = "up" | "down" | "left" | "right";
export type Tile = "wall" | "block" | "floor";
export type ItemKind =
  | "bomb" | "fire" | "speed" | "fullFire" | "speedDown" | "wallPass" | "kick" | "punch" | "pierce" | "remote" | "potion";

/**
 * ふしぎな びんの状態。bombRush は勝手にボムを置く、noBomb はボムを置けない、quickFuse と slowFuse は置いたボムが早く・遅く爆発する、
 * slowFeet と fastFeet は動きがとても遅く・速くなる
 */
export type Curse = "bombRush" | "noBomb" | "quickFuse" | "slowFuse" | "slowFeet" | "fastFeet";

/** ストーリーの敵の種類。ふつう、ポイズン（毒の床を残す）、サンダー（足が速い）、アイス（ぶつかると足が遅くなる）、アーマー（爆風に1回たえる） */
export type EnemyKind = "basic" | "poison" | "thunder" | "ice" | "armor";

/**
 * ストーリーの島の最後に出るボスの種類。ゴーレム（人の近くに岩を出す）、フォートレス（かたい）、
 * クリスタル（ボスのいる行と列にクリスタルを落とす）、マグマ（まわりの床を熱くする）
 */
export type BossKind = "golem" | "fortress" | "crystal" | "magma";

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
  /** ボムキック。ボムに向かって歩くと、ボムを滑らせる */
  kick: boolean;
  /** ボムパンチ。向いている方の隣にボムがあるとき、ボムを置く入力でボムを飛ばす */
  punch: boolean;
  /** 貫通ボム。置いたボムの爆風が、ブロックで止まらずに通り抜ける。リモコンとは、どちらか1つだけ持てる */
  pierce: boolean;
  /** リモコンボム。置いたボムが時間では爆発せず、爆発の操作で爆発する。貫通とは、どちらか1つだけ持てる */
  remote: boolean;
  /** 最後に押した向き。止まっていても覚えている（パンチの向きと、目の向き） */
  facing: Dir;
  /** そのラウンドで取ったアイテムの数。取ったときの音を鳴らすのに使う */
  pickups: number;
  /** そのラウンドで取ったアイテム（取った順）。やられると、盤面の床に散らばらせて空にする */
  collected: ItemKind[];
  /** やられたあとに、このラウンドで投げ込めるボムの残り */
  throwsLeft: number;
  /** やられた人が、投げる予定のマス（1回目にタップしたマス）。全員の画面で赤く見せる */
  aim: { x: number; y: number } | null;
  /** ふしぎな びんの状態と、残り時間。全員の画面で、頭の上に絵を出す */
  curse: { kind: Curse; remainingMs: number } | null;
  /**
   * ストーリーの敵だけが持つ。armor はアーマーのよろいが残っているか、guardMs はよろいが取れたあとの、やられない残り時間。
   * バトルの人と CPU は持たない
   */
  enemy?: { kind: EnemyKind; armor: boolean; guardMs: number };
  /**
   * ストーリーのボスだけが持つ。hp は残りの体力（爆風に当たると1減る）、guardMs は当たったあとの、やられない残り時間、
   * skillMs は次のこうげきまでの時間
   */
  boss?: { kind: BossKind; hp: number; maxHp: number; guardMs: number; skillMs: number };
}

export interface Bomb {
  x: number;
  y: number;
  ownerId: string;
  fuseMs: number;
  fire: number;
  /** 貫通ボム。置いたときに貫通ボムを持っていたら true */
  pierce?: boolean;
  /** リモコンボム。置いたときにリモコンボムを持っていたら true。置いた人がやられると false に戻り、時間で爆発する */
  remote?: boolean;
  /** やられた人が投げ込んだボム。これが盤面にある間は、その人は次を投げ込めない */
  thrown?: boolean;
  /** ストーリーのポイズンが置いたボム。爆風のあとに毒の床を残す */
  poison?: boolean;
  /** キックで滑っている途中。progressMs は、次のマスへ向かって進んだ時間 */
  slide?: { dir: Dir; progressMs: number };
  /**
   * パンチで飛んでいる途中。画面で弧を描くためのもので、ゲームの中ではもう落ちる先のマスにある。
   * toX、toY は、外枠を越えて反対側に落ちるときは盤の外の座標になる（端から出て反対側から入るように描くため）
   */
  flight?: { fromX: number; fromY: number; toX: number; toY: number; progressMs: number };
}

export interface Blast {
  x: number;
  y: number;
  remainingMs: number;
  /** ポイズンのボムの爆風。消えたあとに毒の床を残す */
  poison?: boolean;
}

export interface Item {
  x: number;
  y: number;
  kind: ItemKind;
}

/**
 * ボスのこうげきを受けるマス。warnMs の間は予告（マスが光るだけ）。0 になったら始まり、remainingMs の間、人がふれるとやられる。
 * ゴーレムの岩だけは、予告が終わったときにブロックになって消える
 */
export interface BossAttack {
  x: number;
  y: number;
  kind: BossKind;
  warnMs: number;
  remainingMs: number;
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
  /** ストーリーで、ポイズンの爆風のあとに残る毒の床。バトルでは使わない */
  poisonFloors?: { x: number; y: number; remainingMs: number }[];
  /** ストーリーの、ボスのこうげきの予告と、始まったこうげき。バトルでは使わない */
  bossAttacks?: BossAttack[];
}

/** 入力の出どころ（スマホか、将来の CPU か）は区別しない */
export interface PlayerInput {
  dir: Dir | null;
  bomb: boolean;
  /** リモコンボムを爆発させる操作 */
  detonate: boolean;
  /** やられた人が、ボムを投げ込むマス */
  throwAt: { x: number; y: number } | null;
}
