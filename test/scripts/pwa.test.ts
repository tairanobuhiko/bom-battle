import { describe, expect, it } from "vitest";
import gitignore from "../../.gitignore?raw";
import main from "../../src/client/main.ts?raw";
import pkg from "../../package.json";

describe("Service Worker を作って配るしくみ", () => {
  it("build:client は、app.js を作ったあとに Service Worker と版の名前を作る（版の名前に app.js の中身を入れるため）", () => {
    const build = pkg.scripts["build:client"];
    expect(build.indexOf("node scripts/pwa.mjs")).toBeGreaterThan(build.indexOf("--outfile=public/app.js"));
  });

  it("作った Service Worker と版の名前は、GitHub に上げない（公開のたびに作る）", () => {
    expect(gitignore).toMatch(/^public\/sw\.js$/m);
    expect(gitignore).toMatch(/^public\/version\.txt$/m);
  });

  it("画面は、開いたときに /sw.js を Service Worker として登録する", () => {
    expect(main).toMatch(/navigator\.serviceWorker\s*\.register\("\/sw\.js"\)/);
  });
});
