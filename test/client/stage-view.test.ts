import { describe, expect, it } from "vitest";
import html from "../../public/index.html?raw";
import css from "../../public/style.css?raw";
import mainSrc from "../../src/client/main.ts?raw";
import screensSrc from "../../src/client/screens.ts?raw";
import { stageButtons } from "../../src/client/stage-view";
import { TEXT } from "../../src/client/text";

const lobby = (more: Partial<{ hostId: string | null; playing: boolean; stage: "normal" | "hard" | "open" | "max" | "random" }> = {}) => ({
  hostId: "あき",
  playing: false,
  stage: "normal" as const,
  ...more,
});

describe("待機画面のステージのボタン", () => {
  it("5つのステージを、ひらがなの名前で並べる", () => {
    expect(stageButtons(lobby(), "あき").map((b) => [b.stage, b.label])).toEqual([
      ["normal", "いつもの"],
      ["hard", "かたい ブロック"],
      ["open", "ひろば"],
      ["max", "みんな さいきょう"],
      ["random", "おまかせ"],
    ]);
  });

  it("選んであるステージに印をつける", () => {
    expect(stageButtons(lobby({ stage: "open" }), "あき").map((b) => b.selected)).toEqual([false, false, true, false, false]);
  });

  it("ホストだけが押せる。ホスト以外は、選んであるステージを見るだけ", () => {
    expect(stageButtons(lobby(), "あき").every((b) => !b.disabled)).toBe(true);
    expect(stageButtons(lobby(), "ぶん").every((b) => b.disabled)).toBe(true);
    expect(stageButtons(lobby(), null).every((b) => b.disabled)).toBe(true);
  });

  it("試合中は、ホストも押せない", () => {
    expect(stageButtons(lobby({ playing: true }), "あき").every((b) => b.disabled)).toBe(true);
  });

  it("待機画面の、人の一覧とスタートの間に、ステージのボタンを置く場所がある", () => {
    const lobbyHtml = html.slice(html.indexOf('<section id="screen-lobby"'), html.indexOf('<section id="screen-game"'));
    expect(lobbyHtml).toMatch(/<div id="stage-choices" class="row-buttons"><\/div>/);
    expect(lobbyHtml.indexOf('id="lobby-members"')).toBeLessThan(lobbyHtml.indexOf('id="stage-choices"'));
    expect(lobbyHtml.indexOf('id="stage-choices"')).toBeLessThan(lobbyHtml.indexOf('id="btn-start"'));
  });

  it("「ステージ」の文字は、ボタンの並びの先頭に置く（4人いるときに、待機画面の高さを増やしすぎない）", () => {
    expect(TEXT.stageLabel).toBe("ステージ");
    expect(screensSrc).toMatch(/\$\("stage-choices"\)\.replaceChildren\(\s*label,/);
    expect(css).toMatch(/#screen-lobby #stage-choices button\s*\{[^}]*font-size: 15px/);
  });

  it("選んであるボタンは、押せないときも薄くしない（ホスト以外にも、どれが選ばれているか見える）", () => {
    expect(css).toMatch(/#stage-choices button\.selected\s*\{[^}]*background: #ffd166/);
    expect(css).toMatch(/#stage-choices button\.selected:disabled\s*\{[^}]*opacity: 1/);
  });

  it("ボタンを押すと、部屋のサーバーに選んだステージを送る", () => {
    expect(mainSrc).toMatch(/renderLobby\([\s\S]*?\(stage\) => app\.conn\?\.send\(\{ t: "stage", stage \}\)/);
  });
});
