import { describe, expect, it } from "vitest";
import { installOffer, isIos } from "../../src/client/install";
import { TEXT } from "../../src/client/text";

describe("ホーム画面の「ホームがめんに おく」", () => {
  it("ブラウザがインストールの画面を出せるとき（Android の Chrome など）は、ボタンを出す", () => {
    expect(installOffer({ installed: false, ios: false, canPrompt: true })).toBe("button");
  });

  it("iPhone と iPad では、ボタンの代わりに、共有メニューからの手順を出す", () => {
    expect(installOffer({ installed: false, ios: true, canPrompt: false })).toBe("ios");
  });

  it("インストール済み（ホーム画面のアイコンから開いた、またはインストールした直後）は、何も出さない", () => {
    expect(installOffer({ installed: true, ios: false, canPrompt: true })).toBeNull();
    expect(installOffer({ installed: true, ios: true, canPrompt: false })).toBeNull();
  });

  it("インストールの画面を出せないブラウザ（Firefox など）では、何も出さない", () => {
    expect(installOffer({ installed: false, ios: false, canPrompt: false })).toBeNull();
  });

  it("iPhone、iPad（パソコンのふりをする iPadOS も）を見分ける。Mac と Android は iPhone ではない", () => {
    const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
    const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
    const android = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36";
    expect(isIos(iphone, 5)).toBe(true);
    expect(isIos(mac, 5)).toBe(true);
    expect(isIos(mac, 0)).toBe(false);
    expect(isIos(android, 5)).toBe(false);
  });

  it("字は、ひらがなを多くして書く", () => {
    expect(TEXT.install).toBe("ホームがめんに おく");
    expect(TEXT.installIos).toBe("きょうゆう メニューの「ホームがめんに ついか」で ホームがめんに おけるよ");
  });
});
