// 差し替えの音のファイルの名前。public/sounds/ にこの名前の mp3 を置くと、作った音の代わりに鳴る。
// scripts/sound-list.mjs からも Node で直接読むので、実行時の import は持たない（import type だけ）
import type { Bgm, Jingle, Se } from "./sound-events";

export type SoundName = Se | Bgm | Jingle;

export const SOUND_FILES: Record<SoundName, string> = {
  bomb: "se-bomb.mp3",
  explode: "se-explode.mp3",
  item: "se-item.mp3",
  out: "se-out.mp3",
  warn: "se-warn.mp3",
  wall: "se-wall.mp3",
  join: "se-join.mp3",
  lobby: "bgm-lobby.mp3",
  match: "bgm-match.mp3",
  hurry: "bgm-hurry.mp3",
  win: "jingle-win.mp3",
  draw: "jingle-draw.mp3",
  champion: "jingle-champion.mp3",
};

/** 置いたファイルを、使うもの（決まった名前）と、知らせるもの（それ以外の mp3）に分ける。mp3 でないものは無視する */
export function pickSoundFiles(entries: string[]): { use: string[]; unknown: string[] } {
  const known = new Set(Object.values(SOUND_FILES));
  return {
    use: entries.filter((e) => known.has(e)).sort(),
    unknown: entries.filter((e) => /\.mp3$/i.test(e) && !known.has(e)).sort(),
  };
}
