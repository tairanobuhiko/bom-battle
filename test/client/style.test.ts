import { describe, expect, it } from "vitest";
import css from "../../public/style.css?raw";

describe("画面の CSS", () => {
  it("hidden の付いた要素は、display を指定したクラスより優先して隠す", () => {
    expect(css).toMatch(/\[hidden\]\s*\{\s*display:\s*none\s*!important;?\s*\}/);
  });
});

describe("背景の絵（#27）", () => {
  it("名前を入れる画面、待機画面、結果画面が出ている間は、ホーム画面の絵に薄い黒を重ねて、画面全体に敷く", () => {
    const rule = css.match(/body:has\(([^{]+)\)\s*\{([^}]*)\}/);
    expect(rule, "body:has(...) の指定がない").not.toBeNull();
    const [, selectors, body] = rule!;
    for (const s of ["#screen-name:not([hidden])", "#screen-lobby:not([hidden])", "#screen-result:not([hidden])"]) expect(selectors).toContain(s);
    expect(body).toMatch(/linear-gradient\(rgba\(0, 0, 0, 0\.\d+\), rgba\(0, 0, 0, 0\.\d+\)\)/);
    expect(body).toContain('url("/images/home-background.webp")');
    expect(body).toMatch(/center bottom \/ cover no-repeat/);
  });
});
