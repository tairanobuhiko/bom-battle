import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import html from "../../public/index.html?raw";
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
      icons: { src: string; sizes: string; type: string }[];
    };
    expect(m).toMatchObject({ name: "ボムバトル", short_name: "ボムバトル", start_url: "/", display: "standalone", orientation: "portrait" });
    expect(m.icons.map((i) => i.sizes).sort()).toEqual(["192x192", "512x512"]);
    for (const icon of m.icons) {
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

  it("元の大きな絵と、使わない闘技場の絵は、public に置かない", () => {
    const files = Object.keys(import.meta.glob("../../public/**/*.{png,webp,ico}"));
    expect(files.filter((f) => /master|1024|arena/.test(f))).toEqual([]);
  });
});
