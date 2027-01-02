// 曲のデータ。このゲームのために作った短いメロディ（既にある曲には似せていない）。DOM は使わない
import type { Bgm, Jingle } from "./sound-events";

/** notes は "C5:1 E5:0.5 -:0.5" の形。- は休み、: のあとは拍の数 */
export interface Track {
  wave: "square" | "triangle" | "sawtooth";
  gain: number;
  notes: string;
}
export interface Tune {
  bpm: number;
  loop: boolean;
  tracks: Track[];
}

const SEMITONE: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export function parseNotes(s: string): { midi: number | null; beats: number }[] {
  return s.trim().split(/\s+/).map((token) => {
    const [pitch, beatText] = token.split(":");
    const beats = Number(beatText);
    if (pitch === "-") return { midi: null, beats };
    const m = /^([A-G])([#b]?)(-?\d)$/.exec(pitch);
    if (!m) throw new Error(`読めない音符: ${token}`);
    const shift = m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0;
    return { midi: 12 * (Number(m[3]) + 1) + SEMITONE[m[1]] + shift, beats };
  });
}

/** 69（ラ）を 440Hz とする */
export function midiToHz(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

/** 低い音と1つ上の音を、8分音符で count 回くり返す（ベースの刻み） */
const pulse = (low: string, high: string, count: number) => Array(count).fill(`${low}:0.5 ${high}:0.5`).join(" ");

const MATCH: Tune = {
  bpm: 140,
  loop: true,
  tracks: [
    {
      wave: "square",
      gain: 0.45,
      notes: [
        "A4:0.5 C5:0.5 E5:0.5 A5:0.5 G5:0.5 E5:0.5 D5:0.5 E5:0.5",
        "C5:0.5 D5:0.5 E5:1 -:0.5 E5:0.5 D5:0.5 C5:0.5",
        "B4:0.5 D5:0.5 G5:0.5 B5:0.5 A5:0.5 G5:0.5 F5:0.5 G5:0.5",
        "E5:1.5 D5:0.5 B4:2",
        "A4:0.5 C5:0.5 E5:0.5 A5:0.5 B5:0.5 A5:0.5 G5:0.5 A5:0.5",
        "F5:1 E5:0.5 D5:0.5 C5:1 D5:1",
        "E5:0.5 E5:0.5 -:0.5 E5:0.5 F5:0.5 E5:0.5 D5:0.5 C5:0.5",
        "A4:3 -:1",
      ].join(" "),
    },
    {
      wave: "triangle",
      gain: 0.6,
      notes: [
        pulse("A2", "A3", 4), pulse("F2", "F3", 4), pulse("G2", "G3", 4), pulse("E2", "E3", 4),
        pulse("A2", "A3", 4), `${pulse("F2", "F3", 2)} ${pulse("G2", "G3", 2)}`,
        `${pulse("C3", "C4", 2)} ${pulse("G2", "G3", 2)}`, pulse("A2", "A3", 4),
      ].join(" "),
    },
  ],
};

export const TUNES: Record<Bgm | Jingle, Tune> = {
  // ホーム画面と名前の画面の曲。待機画面の曲とは別の、はずむ曲
  home: {
    bpm: 116,
    loop: true,
    tracks: [
      {
        wave: "triangle",
        gain: 0.55,
        notes: [
          "G5:1 D5:0.5 G5:0.5 B5:1 A5:1", "G5:0.5 A5:0.5 B5:1 D6:2", "C6:1 B5:0.5 A5:0.5 G5:1 E5:1", "F#5:1 G5:0.5 A5:0.5 D5:2",
          "G5:1 D5:0.5 G5:0.5 B5:1 C6:1", "D6:1 E6:0.5 D6:0.5 B5:2", "C6:1 A5:0.5 B5:0.5 A5:1 F#5:1", "G5:3 -:1",
        ].join(" "),
      },
      {
        wave: "square",
        gain: 0.2,
        notes: [
          "G2:2 D3:2", "G2:2 D3:2", "C3:2 G2:2", "D3:2 A2:2",
          "G2:2 D3:2", "B2:2 D3:2", "C3:2 D3:2", "G2:2 D3:2",
        ].join(" "),
      },
    ],
  },
  lobby: {
    bpm: 100,
    loop: true,
    tracks: [
      {
        wave: "triangle",
        gain: 0.6,
        notes: [
          "E5:1 G5:1 A5:1 G5:1", "E5:1 D5:1 C5:2", "D5:1 E5:1 G5:1 E5:1", "D5:3 -:1",
          "E5:1 G5:1 A5:1 C6:1", "B5:1 A5:1 G5:2", "A5:1 G5:1 E5:1 D5:1", "C5:3 -:1",
        ].join(" "),
      },
      {
        wave: "square",
        gain: 0.2,
        notes: [
          "C3:2 G3:2", "A2:2 E3:2", "F2:2 C3:2", "G2:2 D3:2",
          "C3:2 G3:2", "E3:2 B2:2", "F2:2 G2:2", "C3:2 G2:2",
        ].join(" "),
      },
    ],
  },
  match: MATCH,
  // 壁が迫り始めたら、同じ曲をテンポだけ速くする
  hurry: { ...MATCH, bpm: Math.round(MATCH.bpm * 1.3) },
  win: {
    bpm: 160,
    loop: false,
    tracks: [
      { wave: "square", gain: 0.45, notes: "C5:0.5 E5:0.5 G5:0.5 C6:1.5 -:0.5 G5:0.5 C6:2" },
      { wave: "triangle", gain: 0.6, notes: "C3:2 G2:2 C3:2" },
    ],
  },
  draw: {
    bpm: 120,
    loop: false,
    tracks: [
      { wave: "triangle", gain: 0.6, notes: "E5:1 D5:1 C5:1 D5:2 -:1" },
      { wave: "square", gain: 0.2, notes: "A2:2 G2:2 F2:2" },
    ],
  },
  champion: {
    bpm: 150,
    loop: false,
    tracks: [
      {
        wave: "square",
        gain: 0.45,
        notes: "G4:0.5 C5:0.5 E5:0.5 G5:1 E5:0.5 G5:1 -:0.5 A5:0.5 G5:0.5 F5:0.5 E5:0.5 D5:0.5 E5:0.5 C6:2.5",
      },
      { wave: "triangle", gain: 0.6, notes: "C3:2 C3:2 F2:2 G2:1 G2:1 C3:2" },
    ],
  },
};
