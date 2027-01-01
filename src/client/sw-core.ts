// Service Worker の決まり。ブラウザの機能は外から渡す（テストから、にせのネットとキャッシュで動かすため）。
// - 入り口の HTML は、いつもネットから取る。取れないときだけ「つながっていません」の画面を出す
// - 画面のファイル（app.js、CSS、画像）は、公開している版（version.txt）が取っておいた版と同じときだけ、取っておいたものを使う。
//   版が違う、読めない、分からないときはネットから取るので、公開し直したあとに古い画面が出ない
// - 部屋のやりとり（/api/）と、取っておかないファイル（音）には手を出さない

/** しまう場所の名前の頭。後ろに版の名前をつける */
export const CACHE_PREFIX = "bom-battle-";
/** つながっていないときの画面 */
export const OFFLINE_PAGE = "/offline.html";
/** 公開している版の名前。npm run build:client が作る */
export const VERSION_PATH = "/version.txt";

type FetchLike = (input: string | Request, init?: { cache?: "reload" | "no-store" }) => Promise<Response>;
type CacheLike = { match(path: string): Promise<Response | undefined>; put(path: string, res: Response): Promise<void> };
type CacheStorageLike = { open(name: string): Promise<CacheLike>; keys(): Promise<string[]>; delete(name: string): Promise<boolean> };

/** Service Worker に届いた、ファイルの頼み。mode は request.mode（navigate はページの読み込み） */
export type FetchInfo = { request: Request; mode: string; clientId: string; resultingClientId: string };

export function createWorker(o: { version: string; precache: readonly string[]; origin: string; fetch: FetchLike; caches: CacheStorageLike }) {
  const cacheName = CACHE_PREFIX + o.version;
  /** 開いた画面ごとの「公開している版が、取っておいた版と同じか」 */
  const sameVersion = new Map<string, Promise<boolean>>();

  async function navigate(e: FetchInfo): Promise<Response> {
    const version = o.fetch(VERSION_PATH, { cache: "no-store" }).then(
      async (r) => r.ok && (await r.text()).trim() === o.version,
      () => false,
    );
    if (e.resultingClientId) {
      if (sameVersion.size > 20) sameVersion.clear();
      sameVersion.set(e.resultingClientId, version);
    }
    try {
      return await o.fetch(e.request);
    } catch {
      return (await (await o.caches.open(cacheName)).match(OFFLINE_PAGE)) ?? Response.error();
    }
  }

  async function asset(path: string, e: FetchInfo): Promise<Response> {
    const cache = await o.caches.open(cacheName);
    if (await (sameVersion.get(e.clientId) ?? false)) {
      const hit = await cache.match(path);
      if (hit) return hit;
    }
    try {
      return await o.fetch(e.request);
    } catch {
      return (await cache.match(path)) ?? Response.error();
    }
  }

  return {
    /** 取っておくファイルを全部ネットから取ってしまう。1つでも取れなければ失敗し、前の版がそのまま動く */
    async install(): Promise<void> {
      const cache = await o.caches.open(cacheName);
      await Promise.all(
        o.precache.map(async (path) => {
          const res = await o.fetch(path, { cache: "reload" });
          if (!res.ok) throw new Error(`${path}: ${res.status}`);
          // 転送されたページは、そのままだとブラウザが画面に使わないので、転送のしるしのない形にしてしまう
          await cache.put(path, res.redirected ? new Response(await res.blob(), { status: res.status, headers: res.headers }) : res);
        }),
      );
    },

    /** 前の版のしまう場所を消す */
    async activate(): Promise<void> {
      for (const name of await o.caches.keys()) {
        if (name.startsWith(CACHE_PREFIX) && name !== cacheName) await o.caches.delete(name);
      }
    },

    /** 返すもの。null のときは手を出さず、ブラウザがそのままネットに聞く */
    respond(e: FetchInfo): Promise<Response> | null {
      const url = new URL(e.request.url);
      if (e.request.method !== "GET" || url.origin !== o.origin || url.pathname.startsWith("/api/")) return null;
      if (e.mode === "navigate") return navigate(e);
      return o.precache.includes(url.pathname) ? asset(url.pathname, e) : null;
    },
  };
}
