import { describe, expect, it } from "vitest";
import readme from "../../README.md?raw";
import { pickSoundFiles, SOUND_FILES } from "../../src/client/sound-files";

describe("差し替えの音のファイル", () => {
  it("音ごとにファイルの名前が1つ決まっていて、重ならない", () => {
    expect(Object.keys(SOUND_FILES).sort()).toEqual(
      ["bomb", "champion", "draw", "explode", "home", "hurry", "item", "join", "lobby", "match", "out", "tap", "wall", "warn", "win"],
    );
    expect(new Set(Object.values(SOUND_FILES)).size).toBe(15);
    expect([SOUND_FILES.tap, SOUND_FILES.home]).toEqual(["se-tap.mp3", "bgm-home.mp3"]);
  });

  it("置いたファイルのうち、決まった名前の mp3 だけを使い、ほかのファイルは知らせる（README.md、list.json、. で始まるファイルは除く）", () => {
    expect(
      pickSoundFiles(["se-bomb.mp3", "bgm-Lobby.mp3", "README.md", "list.json", "my.mp3", "bgm-match.mp3", ".DS_Store", "se-bomb.m4a"]),
    ).toEqual({
      use: ["bgm-match.mp3", "se-bomb.mp3"],
      unknown: ["bgm-Lobby.mp3", "my.mp3", "se-bomb.m4a"],
    });
  });

  it("README の表に、すべてのファイルの名前が書いてある", () => {
    for (const f of Object.values(SOUND_FILES)) expect(readme).toContain(`\`${f}\``);
  });
});
