import { describe, expect, it } from "vitest";
import { midiToHz, parseNotes, TUNES } from "../../src/client/music";

const beats = (notes: string) => parseNotes(notes).reduce((sum, n) => sum + n.beats, 0);

describe("曲のデータ", () => {
  it("音符を読める", () => {
    const notes = parseNotes("C4:1 -:0.5 A4:2 F#3:1 Bb4:1");
    expect(notes.map((n) => n.midi)).toEqual([60, null, 69, 54, 70]);
    expect(notes.map((n) => n.beats)).toEqual([1, 0.5, 2, 1, 1]);
  });

  it("音の高さを周波数にする", () => {
    expect(midiToHz(69)).toBe(440);
    expect(midiToHz(81)).toBe(880);
  });

  it("どの曲も、全トラックの拍の合計が同じ（くり返したときにずれない）", () => {
    for (const [name, tune] of Object.entries(TUNES)) {
      const sums = tune.tracks.map((t) => beats(t.notes));
      expect(new Set(sums).size, name).toBe(1);
    }
  });

  it("どの曲の音符も読めて、拍は0より大きい", () => {
    for (const tune of Object.values(TUNES)) {
      for (const t of tune.tracks) {
        for (const n of parseNotes(t.notes)) {
          expect(n.beats).toBeGreaterThan(0);
          if (n.midi !== null) expect(Number.isInteger(n.midi)).toBe(true);
        }
      }
    }
  });

  it("BGM の4曲はくり返し、短い曲の3曲はくり返さない", () => {
    expect([TUNES.home.loop, TUNES.lobby.loop, TUNES.match.loop, TUNES.hurry.loop]).toEqual([true, true, true, true]);
    expect([TUNES.win.loop, TUNES.draw.loop, TUNES.champion.loop]).toEqual([false, false, false]);
  });

  it("ホームの曲は、待機画面の曲とは別の曲（#30）", () => {
    expect(TUNES.home.tracks).not.toEqual(TUNES.lobby.tracks);
  });

  it("速い版は、試合の曲と同じ音で、テンポだけ速い", () => {
    expect(TUNES.hurry.tracks).toEqual(TUNES.match.tracks);
    expect(TUNES.hurry.bpm).toBeGreaterThan(TUNES.match.bpm);
  });
});
