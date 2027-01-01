import { describe, expect, it } from "vitest";
import { pickPrecache } from "../../src/client/pwa-files";

describe("Service Worker が取っておくファイルの一覧", () => {
  it("画面のファイル（JS、CSS、画像、ファビコン、マニフェスト、つながっていないときの画面）を選び、並べて返す", () => {
    const files = [
      "/style.css", "/app.js", "/index.html", "/offline.html", "/manifest.webmanifest", "/favicon.ico", "/apple-touch-icon.png",
      "/icons/favicon-32.png", "/icons/app-icon-192.png", "/images/title-logo.webp", "/sw.js", "/version.txt",
      "/sounds/list.json", "/sounds/bomb.mp3", "/sounds/README.md", "/.DS_Store", "/images/.DS_Store",
    ];
    expect(pickPrecache(files)).toEqual([
      "/app.js", "/favicon.ico", "/icons/favicon-32.png", "/images/title-logo.webp",
      "/manifest.webmanifest", "/offline.html", "/style.css",
    ]);
  });

  it("入り口の HTML（いつもネットから取る）、Service Worker 自身、版の名前、音（容量を使うため）、インストールのときだけ使うアイコンは取っておかない", () => {
    const out = pickPrecache([
      "/index.html", "/sw.js", "/version.txt", "/sounds/bgm-lobby.mp3", "/sounds/list.json",
      "/apple-touch-icon.png", "/icons/app-icon-512.png", "/icons/app-icon-maskable-192.png",
    ]);
    expect(out).toEqual([]);
  });

  it("今の public のファイルから選ぶと、つながっていないときの画面とロゴが入り、ホーム画面のアイコンは入らない", () => {
    const files = Object.keys(import.meta.glob("/public/**/*")).map((p) => p.replace(/^\/public/, ""));
    const out = pickPrecache(files);
    expect(out).toContain("/offline.html");
    expect(out.filter((p) => /app-icon|apple-touch/.test(p))).toEqual([]);
    expect(out).toContain("/images/title-logo.webp");
    expect(out).not.toContain("/index.html");
  });
});
