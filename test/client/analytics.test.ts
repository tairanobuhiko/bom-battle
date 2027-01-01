import { describe, expect, it } from "vitest";
import { ANALYTICS_EVENTS, gaIdFrom, publicLocation, startAnalytics } from "../../src/client/analytics";
import main from "../../src/client/main.ts?raw";
import html from "../../public/index.html?raw";
import appBuild from "../../scripts/app.mjs?raw";
import workflow from "../../.github/workflows/ci.yml?raw";
import pkg from "../../package.json";

const ID = "G-TEST12345";
function fakeEnv(href: string) {
  const scripts: string[] = [];
  const dataLayer: unknown[] = [];
  return { scripts, dataLayer, env: { href, dataLayer, addScript: (src: string) => void scripts.push(src) } };
}
/** gtag.js は arguments の形で受け取るので、比べるときは配列にする */
const commands = (dataLayer: unknown[]) => dataLayer.map((a) => Array.from(a as ArrayLike<unknown>));

describe("測定 ID", () => {
  it("G- で始まる形だけを使う。前後の空白は除き、ないときや形が違うときは空（GA を使わない）", () => {
    expect(gaIdFrom("G-ABC123XYZ9")).toBe("G-ABC123XYZ9");
    expect(gaIdFrom("  G-ABC123XYZ9\n")).toBe("G-ABC123XYZ9");
    expect(gaIdFrom(undefined)).toBe("");
    expect(gaIdFrom("")).toBe("");
    expect(gaIdFrom("UA-12345-1")).toBe("");
    expect(gaIdFrom('G-ABC"+alert(1)+"')).toBe("");
  });
});

describe("GA に送るアドレス", () => {
  it("部屋の番号は送らず、/r/ にまとめる", () => {
    expect(publicLocation("https://game.example.workers.dev/r/1234")).toBe("https://game.example.workers.dev/r/");
    expect(publicLocation("https://game.example.workers.dev/r/1234/")).toBe("https://game.example.workers.dev/r/");
  });

  it("ほかのアドレスはそのまま。? と # のうしろは送らない", () => {
    expect(publicLocation("https://game.example.workers.dev/")).toBe("https://game.example.workers.dev/");
    expect(publicLocation("https://game.example.workers.dev/?a=1#b")).toBe("https://game.example.workers.dev/");
    expect(publicLocation("https://game.example.workers.dev/r/1234?x=1")).toBe("https://game.example.workers.dev/r/");
  });
});

describe("GA をはじめる", () => {
  it("測定 ID がないときは、何も読み込まず、出来事も送らない（手元で試すときと、コピーした人の公開）", () => {
    const f = fakeEnv("http://localhost:8787/");
    const track = startAnalytics("", f.env);
    track("room_create");
    expect(f.scripts).toEqual([]);
    expect(f.dataLayer).toEqual([]);
  });

  it("測定 ID があるときは、Google の手順の形で gtag.js を読み込み、部屋の番号を消したアドレスで設定する", () => {
    const f = fakeEnv("https://game.example.workers.dev/r/5678");
    startAnalytics(ID, f.env);
    expect(f.scripts).toEqual([`https://www.googletagmanager.com/gtag/js?id=${ID}`]);
    const c = commands(f.dataLayer);
    expect(c[0][0]).toBe("js");
    expect(c[0][1]).toBeInstanceOf(Date);
    expect(c[1]).toEqual(["config", ID, { page_location: "https://game.example.workers.dev/r/" }]);
    expect(Array.isArray(f.dataLayer[0])).toBe(false);
  });

  it("出来事は、出来事の名前だけを送る（プレイヤーの名前や部屋の番号は送らない）", () => {
    const f = fakeEnv("https://game.example.workers.dev/");
    const track = startAnalytics(ID, f.env);
    for (const e of ANALYTICS_EVENTS) track(e);
    expect(commands(f.dataLayer).slice(2)).toEqual([["event", "room_create"], ["event", "match_start"], ["event", "match_end"]]);
  });

  it("出来事の名前は、小文字の英字で始まる英数字と _ だけで、40文字まで", () => {
    expect(ANALYTICS_EVENTS).toEqual(["room_create", "match_start", "match_end"]);
    for (const e of ANALYTICS_EVENTS) expect(e).toMatch(/^[a-z][a-z0-9_]{0,39}$/);
  });
});

describe("ゲームの画面とビルドとのつなぎ", () => {
  it("画面は、ビルドで入れた測定 ID で GA をはじめ、3つの出来事を送る", () => {
    expect(main).toMatch(/startAnalytics\(__GA_ID__,/);
    for (const e of ANALYTICS_EVENTS) expect(main).toContain(`track("${e}")`);
  });

  it("app.js は scripts/app.mjs で作り、測定 ID は環境変数 GA_MEASUREMENT_ID から、形を確かめて入れる", () => {
    const build = pkg.scripts["build:client"];
    expect(build).toContain("node scripts/app.mjs");
    expect(build.indexOf("node scripts/pwa.mjs")).toBeGreaterThan(build.indexOf("node scripts/app.mjs"));
    expect(appBuild).toMatch(/__GA_ID__: JSON\.stringify\(gaIdFrom\(process\.env\.GA_MEASUREMENT_ID\)\)/);
  });

  it("自動の公開のビルドだけに、GitHub の secret の測定 ID を渡す（PR のテストのビルドには渡さない）", () => {
    const [check, deploy] = workflow.split(/^  deploy:$/m);
    expect(deploy).toMatch(/GA_MEASUREMENT_ID: \$\{\{ secrets\.GA_MEASUREMENT_ID \}\}/);
    expect(check).not.toContain("GA_MEASUREMENT_ID");
  });

  it("ホーム画面に「このゲームについて」のリンクがある", () => {
    expect(html).toMatch(/<section id="screen-top"[\s\S]*?href="\/about"[\s\S]*?<\/section>/);
  });
});
