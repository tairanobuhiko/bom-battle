import { describe, expect, it } from "vitest";
import css from "../../public/style.css?raw";

describe("画面の CSS", () => {
  it("hidden の付いた要素は、display を指定したクラスより優先して隠す", () => {
    expect(css).toMatch(/\[hidden\]\s*\{\s*display:\s*none\s*!important;?\s*\}/);
  });
});
