// Google アナリティクス（GA4）。どれくらい遊ばれているかを見るために使う。DOM は使わない（テストから読み込むため）。
//
// 測定 ID はビルドのときに入れる（自動の公開では GitHub の secret から）。手元で試すときと、コピーした人の公開では空なので、何も送らない
// 送るのは、ページを開いたことと、下の3つの出来事だけ。プレイヤーの名前と部屋の番号は送らない

export type AnalyticsEvent = "room_create" | "match_start" | "match_end";
/** 送る出来事: 部屋を作った、試合を始めた、優勝が決まった */
export const ANALYTICS_EVENTS: readonly AnalyticsEvent[] = ["room_create", "match_start", "match_end"];

const GA_ID = /^G-[A-Z0-9]{4,20}$/;

/** G- で始まる測定 ID だけを使う。ないときや形が違うときは空（GA を使わない） */
export function gaIdFrom(raw: string | undefined): string {
  const id = (raw ?? "").trim();
  return GA_ID.test(id) ? id : "";
}

/** GA に送るアドレス。部屋の番号は /r/ にまとめ、? と # のうしろは送らない */
export function publicLocation(href: string): string {
  const url = new URL(href);
  const path = /^\/r\/\d+\/?$/.test(url.pathname) ? "/r/" : url.pathname;
  return `${url.origin}${path}`;
}

export interface AnalyticsEnv {
  href: string;
  dataLayer: unknown[];
  addScript(src: string): void;
}

/**
 * GA をはじめ、出来事を送る関数を返す。Google の手順（Google タグの設置）と同じく、gtag.js を読み込み、dataLayer に命令を積む。
 * gtag.js が読み込めないとき（広告ブロッカーなど）は、積んだ命令が使われないだけで、ゲームはそのまま動く
 */
export function startAnalytics(id: string, env: AnalyticsEnv): (event: AnalyticsEvent) => void {
  if (!id) return () => {};
  env.addScript(`https://www.googletagmanager.com/gtag/js?id=${id}`);
  // gtag.js は、積まれた arguments を命令として読む（配列では読まないので、Google の手順のとおり arguments を積む）
  function gtag(..._args: unknown[]): void {
    env.dataLayer.push(arguments);
  }
  gtag("js", new Date());
  gtag("config", id, { page_location: publicLocation(env.href) });
  return (event) => gtag("event", event);
}
