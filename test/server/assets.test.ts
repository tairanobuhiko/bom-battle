import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import html from "../../public/index.html?raw";
import offline from "../../public/offline.html?raw";
import css from "../../public/style.css?raw";

const get = (path: string) => SELF.fetch(`https://bom.test${path}`);
/** index.html と CSS が指している、画像とマニフェストの場所 */
const referenced = () =>
  [...`${html}\n${css}`.matchAll(/(?:href|src)="(\/[^"]+\.(?:png|ico|webp|webmanifest))"|url\("(\/[^"]+\.(?:png|webp))"\)/g)].map(
    (m) => m[1] ?? m[2],
  );

describe("画像と、ホーム画面に追加したときのアイコン", () => {
  it("index.html は、ファビコン、iPhone のアイコン、マニフェスト、テーマの色を指定する", () => {
    expect(html).toMatch(/<link rel="icon"[^>]*href="\/favicon\.ico"/);
    expect(html).toMatch(/<link rel="icon"[^>]*type="image\/png"[^>]*href="\/icons\/favicon-32\.png"/);
    expect(html).toMatch(/<link rel="apple-touch-icon"[^>]*href="\/apple-touch-icon\.png"/);
    expect(html).toMatch(/<link rel="manifest"[^>]*href="\/manifest\.webmanifest"/);
    expect(html).toMatch(/<meta name="theme-color" content="#1f2430">/);
  });

  it("index.html と CSS が指す画像は、どれも画像として配られる（部屋の画面の HTML が返ってこない）", async () => {
    const paths = referenced();
    expect(paths.length).toBeGreaterThanOrEqual(6);
    for (const path of paths) {
      const res = await get(path);
      expect(res.status, path).toBe(200);
      expect(res.headers.get("content-type"), path).toMatch(path.endsWith(".webmanifest") ? /json/ : /^image\//);
      await res.arrayBuffer();
    }
  });

  it("マニフェストには、名前、縦向き、192px と 512px のアイコンが書いてあり、アイコンは配られる", async () => {
    const m = (await (await get("/manifest.webmanifest")).json()) as {
      name: string;
      short_name: string;
      start_url: string;
      display: string;
      orientation: string;
      icons: { src: string; sizes: string; type: string; purpose?: string }[];
    };
    expect(m).toMatchObject({ name: "ボムバトル", short_name: "ボムバトル", start_url: "/", display: "standalone", orientation: "portrait" });
    const anyIcons = m.icons.filter((i) => !("purpose" in i));
    expect(anyIcons.map((i) => i.sizes).sort()).toEqual(["192x192", "512x512"]);
    for (const icon of anyIcons) {
      const res = await get(icon.src);
      expect(res.headers.get("content-type"), icon.src).toBe("image/png");
      await res.arrayBuffer();
    }
  });

  it("ホーム画面のタイトルはロゴの画像で、読み込めないときは「ボムバトル」と出る", () => {
    const img = html.match(/<img[^>]*src="\/images\/title-logo\.webp"[^>]*>/)?.[0] ?? "";
    expect(img).toContain('alt="ボムバトル"');
  });

  it("ホーム画面の背景は home-background.webp", () => {
    expect(css).toMatch(/#screen-top\s*\{[^}]*url\("\/images\/home-background\.webp"\)/);
  });

  it("ホーム画面の背景とロゴは、合わせて 600 KB 以下（スマホで最初に開くときに読み込む量）", async () => {
    let total = 0;
    for (const path of ["/images/home-background.webp", "/images/title-logo.webp"]) {
      const res = await get(path);
      expect(res.headers.get("content-type"), path).toBe("image/webp");
      total += (await res.arrayBuffer()).byteLength;
    }
    expect(total).toBeLessThanOrEqual(600 * 1024);
  });

  it("ストーリーの地図の絵は webp で、200 KB 以下", async () => {
    const res = await get("/images/story-map.webp");
    expect(res.headers.get("content-type")).toBe("image/webp");
    expect((await res.arrayBuffer()).byteLength).toBeLessThanOrEqual(200 * 1024);
  });

  it("ボス登場の絵は webp で、200 KB 以下", async () => {
    const res = await get("/images/boss-encounter.webp");
    expect(res.headers.get("content-type")).toBe("image/webp");
    expect((await res.arrayBuffer()).byteLength).toBeLessThanOrEqual(200 * 1024);
  });

  it("元の大きな絵と、使わない闘技場の絵は、public に置かない", () => {
    const files = Object.keys(import.meta.glob("../../public/**/*.{png,webp,ico}"));
    expect(files.filter((f) => /master|1024|arena/.test(f))).toEqual([]);
  });
});

/** PNG の幅と高さ（IHDR の16〜23バイト目） */
const pngSize = (buf: ArrayBuffer) => {
  const v = new DataView(buf);
  return `${v.getUint32(16)}x${v.getUint32(20)}`;
};

describe("PWA（アプリとしてインストールする）", () => {
  it("マニフェストに、Android 用の切り抜けるアイコン（maskable）が 192px と 512px であり、書いた大きさの PNG として配られる", async () => {
    const m = (await (await get("/manifest.webmanifest")).json()) as { icons: { src: string; sizes: string; type: string; purpose?: string }[] };
    const maskable = m.icons.filter((i) => i.purpose === "maskable");
    expect(maskable.map((i) => i.sizes).sort()).toEqual(["192x192", "512x512"]);
    for (const icon of maskable) {
      const res = await get(icon.src);
      expect(res.headers.get("content-type"), icon.src).toBe("image/png");
      expect(pngSize(await res.arrayBuffer()), icon.src).toBe(icon.sizes);
    }
  });

  it("「つながっていません」の画面は、ほかのファイルがなくても出せるように、CSS を中に書き、JS のファイルを読まない", () => {
    expect(offline).toContain("インターネットに つながって いません");
    expect(offline).toMatch(/<style>[\s\S]+<\/style>/);
    expect(offline).not.toMatch(/<link rel="stylesheet"/);
    expect(offline).not.toMatch(/<script[^>]*src=/);
    expect(offline).toMatch(/<button[^>]*onclick="location\.reload\(\)"[^>]*>もういちど<\/button>/);
  });

  it("「つながっていません」の画面は、HTML として配られる", async () => {
    const res = await get("/offline.html");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/text\/html/);
    expect(await res.text()).toContain("インターネットに つながって いません");
  });

  it("ホーム画面に「ホームがめんに おく」ボタンと、iPhone 用の手順の場所があり、始めは隠れている", () => {
    const top = html.match(/<section id="screen-top"[\s\S]*?<\/section>/)?.[0] ?? "";
    expect(top).toMatch(/<button id="btn-install"[^>]*data-text="install"[^>]*hidden/);
    expect(top).toMatch(/<p id="install-howto"[^>]*data-text="installIos"[^>]*hidden/);
  });
});

describe("このゲームについて（GA を使うことの説明）", () => {
  it("/about で開け、GA を使うこと、Cookie、集めるもの、送らないもの、止め方を書いている", async () => {
    const res = await SELF.fetch("https://bom.test/about");
    expect(res.status).toBe(200);
    const text = await res.text();
    for (const words of ["Google アナリティクス", "Cookie", "送りません", "なまえ", "へやの ばんごう"]) expect(text).toContain(words);
    expect(text).toContain("https://policies.google.com/technologies/partner-sites");
    expect(text).toContain("https://tools.google.com/dlpage/gaoptout");
    expect(text).toMatch(/href="\/"/);
  });
});
