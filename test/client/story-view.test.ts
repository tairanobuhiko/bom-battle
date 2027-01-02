import { describe, expect, it } from "vitest";
import html from "../../public/index.html?raw";
import css from "../../public/style.css?raw";
import mainSrc from "../../src/client/main.ts?raw";
import screensSrc from "../../src/client/screens.ts?raw";
import {
  enemiesLeft, eraseStory, maxUnlocked, readCleared, recordClear, stageLabel, STORY_KEY, storyStageButtons, storyStageToSend,
} from "../../src/client/story-view";
import { enemiesLeftText, TEXT } from "../../src/client/text";
import { STORY_STAGES } from "../../src/game/story";

const store = (init: Record<string, string> = {}) => {
  const map = new Map(Object.entries(init));
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
};
const lobby = (more: Partial<{ hostId: string | null; playing: boolean; storyStage: number }> = {}) => ({
  hostId: "あき",
  playing: false,
  storyStage: 0,
  ...more,
});

describe("ストーリーの記録（スマホに覚える）", () => {
  it("記録がないときや、読めない記録は、まだ1つもクリアしていないことにする", () => {
    expect(readCleared(store())).toBe(0);
    expect(["abc", "-1", "1.5", ""].map((v) => readCleared(store({ [STORY_KEY]: v })))).toEqual([0, 0, 0, 0]);
    expect(readCleared(store({ [STORY_KEY]: "2" }))).toBe(2);
    expect(readCleared(store({ [STORY_KEY]: "99" }))).toBe(STORY_STAGES.length);
  });

  it("クリアすると、クリアしたステージの次まで進んだことにする。前より進んでいれば、戻さない", () => {
    const s = store();
    recordClear(s, 0);
    expect(s.map.get(STORY_KEY)).toBe("1");
    recordClear(s, 0);
    expect(s.map.get(STORY_KEY)).toBe("1");
    s.setItem(STORY_KEY, "3");
    recordClear(s, 1);
    expect(s.map.get(STORY_KEY)).toBe("3");
  });

  it("きろくを けすと、ストーリーの記録だけが消える（名前と音の設定は残る）", () => {
    const s = store({ [STORY_KEY]: "2", "bom-battle:name": "あき", "bom-battle:muted": "1" });
    eraseStory(s);
    expect([...s.map.keys()]).toEqual(["bom-battle:name", "bom-battle:muted"]);
  });

  it("選べるのは、クリアしたステージの次まで。全部クリアしたら、最後のステージまで", () => {
    expect([0, 1, 2, 3].map(maxUnlocked)).toEqual([0, 1, 2, STORY_STAGES.length - 1]);
  });
});

describe("ストーリーの待機画面のステージのボタン", () => {
  it("ボタンの名前は、島の番号とステージの番号。島の名前は、ひらがな", () => {
    expect(STORY_STAGES.map((_, i) => stageLabel(i))).toEqual(["1-1", "1-2", "1-3"]);
    expect(TEXT.islands.forest).toBe("もりの しま");
  });

  it("ホストは、自分のスマホでクリアしたステージの次まで押せる。その先は押せない", () => {
    const buttons = storyStageButtons(lobby(), "あき", 1);
    expect(buttons.map((b) => [b.stage, b.label, b.disabled])).toEqual([
      [0, "1-1", false],
      [1, "1-2", false],
      [2, "1-3", true],
    ]);
  });

  it("選んであるステージに印をつける。ホスト以外と、試合中は、どれも押せない", () => {
    expect(storyStageButtons(lobby({ storyStage: 1 }), "あき", 3).map((b) => b.selected)).toEqual([false, true, false]);
    expect(storyStageButtons(lobby(), "ぶん", 3).every((b) => b.disabled)).toBe(true);
    expect(storyStageButtons(lobby(), null, 3).every((b) => b.disabled)).toBe(true);
    expect(storyStageButtons(lobby({ playing: true }), "あき", 3).every((b) => b.disabled)).toBe(true);
  });
});

describe("ホストのスマホが部屋のサーバーに送るステージ", () => {
  it("部屋を作った直後は、クリアしたステージの次を送る（全部クリアしていたら最後）。もう選んであれば送らない", () => {
    expect(storyStageToSend(0, 1, true)).toBe(1);
    expect(storyStageToSend(0, 3, true)).toBe(STORY_STAGES.length - 1);
    expect(storyStageToSend(0, 0, true)).toBeNull();
  });

  it("そのあとは、選んであるステージが自分の記録より先のときだけ、記録の次に戻す（ホストが代わったときや、記録を消したとき）", () => {
    expect(storyStageToSend(2, 1, false)).toBe(1);
    expect(storyStageToSend(2, 0, false)).toBe(0);
    expect(storyStageToSend(1, 1, false)).toBeNull();
    expect(storyStageToSend(0, 3, false)).toBeNull();
  });
});

describe("ゲーム画面の残りの敵", () => {
  it("生きている敵の数を数え、「てき のこり」で出す", () => {
    const players = [
      { id: "enemy-0", alive: true },
      { id: "enemy-1", alive: false },
      { id: "あき", alive: true },
    ];
    expect(enemiesLeft({ players })).toBe(1);
    expect(enemiesLeftText(1)).toBe("てき のこり 1");
  });
});

describe("ストーリーの画面のつなぎ方", () => {
  it("ホーム画面の「へやに はいる」の下に、「ストーリー」ボタンがある", () => {
    const top = html.slice(html.indexOf('<section id="screen-top"'), html.indexOf('<section id="screen-name"'));
    expect(top).toMatch(/<button id="btn-story" class="big" data-text="story"><\/button>/);
    expect(top.indexOf('id="btn-join"')).toBeLessThan(top.indexOf('id="btn-story"'));
    expect(TEXT.story).toBe("ストーリー");
  });

  it("待機画面の下に「きろくを けす」があり、押すと確かめる画面を出す（「やめる」を目立たせる）", () => {
    const lobbyHtml = html.slice(html.indexOf('<section id="screen-lobby"'), html.indexOf('<section id="screen-game"'));
    expect(lobbyHtml).toMatch(/<button id="btn-story-reset" class="tiny" data-text="storyReset" hidden><\/button>/);
    expect(html).toMatch(/<div id="reset-dialog" class="dialog" hidden>/);
    expect(html).toMatch(/<button id="btn-reset-no" class="small stay" data-text="leaveNo"><\/button>/);
    expect(html).toMatch(/<button id="btn-reset-yes" class="small" data-text="storyResetYes"><\/button>/);
    expect([TEXT.storyReset, TEXT.storyResetAsk, TEXT.storyResetYes]).toEqual(["きろくを けす", "ストーリーの きろくを けす？", "けす"]);
    expect(mainSrc).toMatch(/\$\("btn-reset-yes"\)\.onclick = \(\) => \{[\s\S]*?eraseStory\(localStorage\)/);
  });

  it("ストーリーの待機画面は、地図の絵を背景に敷く", () => {
    expect(screensSrc).toMatch(/\$\("screen-lobby"\)\.classList\.toggle\("story", story\)/);
    expect(css).toMatch(/body:has\(#screen-lobby\.story:not\(\[hidden\]\)\)\s*\{[^}]*url\("\/images\/story-map\.webp"\)/);
  });

  it("ステージのボタンを押すと部屋のサーバーに送り、クリアが届いたらスマホに記録する", () => {
    expect(mainSrc).toMatch(/app\.conn\?\.send\(\{ t: "storyStage", stage \}\)/);
    expect(mainSrc).toMatch(/case "storyEnd":[\s\S]*?if \(m\.cleared\) recordClear\(localStorage, m\.stage\)/);
  });

  it("クリアと失敗の字", () => {
    expect([TEXT.storyClear, TEXT.storyFail]).toEqual(["クリア！", "ざんねん…"]);
  });
});
