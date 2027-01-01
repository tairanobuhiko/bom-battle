// ホーム画面の「ホームがめんに おく」。DOM は使わない（テストから読み込むため）

/**
 * 何を出すか。button はインストールの画面を出すボタン（Android の Chrome など、beforeinstallprompt が来たとき）、
 * ios は共有メニューからの手順（iPhone と iPad はボタンを出せないため）、null は何も出さない
 */
export function installOffer(o: { installed: boolean; ios: boolean; canPrompt: boolean }): "button" | "ios" | null {
  if (o.installed) return null;
  if (o.canPrompt) return "button";
  return o.ios ? "ios" : null;
}

/** iPhone、iPad か。iPadOS の Safari はパソコンの Mac のふりをするので、指で触れるかでも見分ける */
export function isIos(userAgent: string, maxTouchPoints: number): boolean {
  return /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
}
