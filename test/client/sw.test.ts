import { describe, expect, it } from "vitest";
import { CACHE_PREFIX, createWorker, OFFLINE_PAGE, VERSION_PATH } from "../../src/client/sw-core";

const ORIGIN = "https://bom.test";
const PRECACHE = ["/app.js", "/images/title-logo.webp", OFFLINE_PAGE, "/style.css"];

/** Cache API の代わり。しまう場所の名前ごとに、パス → 中身の文字列 を持つ */
function fakeCaches(initial: Record<string, Record<string, string>> = {}) {
  const store = new Map(Object.entries(initial).map(([k, v]) => [k, new Map(Object.entries(v))]));
  const redirectedPuts: string[] = [];
  return {
    store,
    redirectedPuts,
    async open(name: string) {
      if (!store.has(name)) store.set(name, new Map());
      const m = store.get(name)!;
      return {
        match: async (p: string) => (m.has(p) ? new Response(m.get(p)) : undefined),
        put: async (p: string, res: Response) => {
          if (res.redirected) redirectedPuts.push(p);
          m.set(p, await res.text());
        },
      };
    },
    keys: async () => [...store.keys()],
    delete: async (name: string) => store.delete(name),
  };
}

/** ネットの代わり。サーバーにあるファイルを返し、頼まれたパスと cache の指定を覚える。online = false のときは失敗する */
function fakeNet(files: Record<string, string>) {
  const net = { online: true, asked: [] as string[], cacheModes: {} as Record<string, string | undefined>, files, redirect: new Set<string>() };
  const fetch = async (input: string | Request, init?: { cache?: "reload" | "no-store" }) => {
    const path = typeof input === "string" ? input : new URL(input.url).pathname;
    net.asked.push(path);
    net.cacheModes[path] = init?.cache;
    if (!net.online) throw new TypeError("Failed to fetch");
    const res = path in net.files ? new Response(net.files[path]) : new Response("<html>spa</html>", { status: 200 });
    if (net.redirect.has(path)) Object.defineProperty(res, "redirected", { value: true });
    return res;
  };
  return { net, fetch };
}

const SERVER_V2 = {
  "/": "<html>new</html>",
  [VERSION_PATH]: "v2\n",
  "/app.js": "app v2",
  "/style.css": "css v2",
  "/images/title-logo.webp": "logo",
  [OFFLINE_PAGE]: "<html>offline</html>",
};

function setup(version = "v2", server: Record<string, string> = SERVER_V2, cached: Record<string, Record<string, string>> = {}) {
  const caches = fakeCaches(cached);
  const { net, fetch } = fakeNet({ ...server });
  const w = createWorker({ version, precache: PRECACHE, origin: ORIGIN, fetch, caches });
  const req = (path: string, init?: RequestInit) => new Request(`${ORIGIN}${path}`, init);
  /** 画面を開く（ページの読み込み） */
  const navigate = (path = "/", client = "page-1") => w.respond({ request: req(path), mode: "navigate", clientId: "", resultingClientId: client });
  /** 開いた画面が、ファイルを頼む */
  const asset = (path: string, client = "page-1") => w.respond({ request: req(path), mode: "no-cors", clientId: client, resultingClientId: "" });
  return { w, net, caches, navigate, asset, req };
}

/** v2 のファイルを取っておいた状態（ネットとは中身を変えて、どちらから来たかを見分ける） */
const CACHED_V2 = { [`${CACHE_PREFIX}v2`]: { "/app.js": "app v2 (cached)", "/style.css": "css v2 (cached)", [OFFLINE_PAGE]: "<html>offline</html>", "/images/title-logo.webp": "logo (cached)" } };

describe("Service Worker のインストールと入れ替え", () => {
  it("インストールのとき、取っておくファイルを全部ネットから取り、版の名前のついた場所にしまう（HTTP のキャッシュは使わない）", async () => {
    const { w, net, caches } = setup();
    await w.install();
    expect([...caches.store.get(`${CACHE_PREFIX}v2`)!.entries()].sort()).toEqual(
      PRECACHE.map((p) => [p, SERVER_V2[p as keyof typeof SERVER_V2]]).sort(),
    );
    for (const p of PRECACHE) expect(net.cacheModes[p], p).toBe("reload");
  });

  it("取っておくファイルが1つでも取れなければ、インストールは失敗する（前の版がそのまま動く）", async () => {
    const { w, net } = setup();
    net.online = false;
    await expect(w.install()).rejects.toThrow();
  });

  it("サーバーが転送した（redirected）ページは、転送のしるしを消してからしまう（ブラウザが画面に使えるように）", async () => {
    const { w, net, caches } = setup();
    net.redirect.add(OFFLINE_PAGE);
    await w.install();
    expect(caches.redirectedPuts).toEqual([]);
    expect(caches.store.get(`${CACHE_PREFIX}v2`)!.get(OFFLINE_PAGE)).toBe("<html>offline</html>");
  });

  it("入れ替わったとき、前の版の場所を消す。今の版と、ほかのアプリの場所は残す", async () => {
    const { w, caches } = setup("v2", SERVER_V2, { [`${CACHE_PREFIX}v1`]: {}, [`${CACHE_PREFIX}v2`]: {}, "other-app": {} });
    await w.activate();
    expect([...caches.store.keys()].sort()).toEqual([`${CACHE_PREFIX}v2`, "other-app"]);
  });
});

describe("画面を開くとき（ページの読み込み）", () => {
  it("つながっているときは、いつもネットから取る。同時に、公開している版の名前（version.txt）を HTTP のキャッシュを使わずに聞く", async () => {
    const { navigate, net } = setup("v2", SERVER_V2, CACHED_V2);
    expect(await (await navigate())!.text()).toBe("<html>new</html>");
    expect(net.asked).toContain(VERSION_PATH);
    expect(net.cacheModes[VERSION_PATH]).toBe("no-store");
  });

  it("つながっていないときは、取っておいた「つながっていません」の画面を出す（/r/1234 で開いても同じ）", async () => {
    const { navigate, net } = setup("v2", SERVER_V2, CACHED_V2);
    net.online = false;
    expect(await (await navigate("/r/1234"))!.text()).toBe("<html>offline</html>");
  });
});

describe("開いた画面が頼むファイル（app.js、CSS、画像）", () => {
  it("公開している版が、取っておいた版と同じなら、取っておいたものを使い、ネットには聞かない（2回目から速く開く）", async () => {
    const { navigate, asset, net } = setup("v2", SERVER_V2, CACHED_V2);
    await navigate();
    net.asked = [];
    expect(await (await asset("/app.js"))!.text()).toBe("app v2 (cached)");
    expect(await (await asset("/style.css"))!.text()).toBe("css v2 (cached)");
    expect(net.asked).toEqual([]);
  });

  it("公開し直して版が変わっていたら、その画面ではネットから取る（古い画面が出ない）", async () => {
    const { navigate, asset } = setup("v2", { ...SERVER_V2, [VERSION_PATH]: "v3\n", "/app.js": "app v3" }, CACHED_V2);
    await navigate();
    expect(await (await asset("/app.js"))!.text()).toBe("app v3");
  });

  it("版の名前が読めないとき（version.txt がなく、部屋の画面の HTML が返る）は、ネットから取る", async () => {
    const server: Record<string, string> = { ...SERVER_V2 };
    delete server[VERSION_PATH];
    const { navigate, asset } = setup("v2", server, CACHED_V2);
    await navigate();
    expect(await (await asset("/app.js"))!.text()).toBe("app v2");
  });

  it("ほかのタブの版の確かめは使わない。開き方を知らない画面は、ネットから取る", async () => {
    const { navigate, asset } = setup("v2", SERVER_V2, CACHED_V2);
    await navigate("/", "page-1");
    expect(await (await asset("/app.js", "page-2"))!.text()).toBe("app v2");
  });

  it("ネットから取れないときは、取っておいたものを使う（「つながっていません」の画面のロゴ）", async () => {
    const { navigate, asset, net } = setup("v2", SERVER_V2, CACHED_V2);
    net.online = false;
    await navigate("/", "offline-page");
    expect(await (await asset("/images/title-logo.webp", "offline-page"))!.text()).toBe("logo (cached)");
  });

  it("版が同じでも、取っておいた場所にないファイルは、ネットから取る", async () => {
    const { navigate, asset } = setup("v2", SERVER_V2, { [`${CACHE_PREFIX}v2`]: { [OFFLINE_PAGE]: "x" } });
    await navigate();
    expect(await (await asset("/app.js"))!.text()).toBe("app v2");
  });
});

describe("Service Worker が手を出さないもの（ブラウザがそのままネットに聞く）", () => {
  it("部屋のやりとり（/api/）、取っておかないファイル（音）、GET 以外、ほかのサイト", () => {
    const { w, req } = setup();
    const ask = (request: Request, mode = "cors") => w.respond({ request, mode, clientId: "page-1", resultingClientId: "" });
    expect(ask(req("/api/rooms"))).toBeNull();
    expect(ask(req("/api/rooms/1234/ws"))).toBeNull();
    expect(ask(req("/api/rooms", { method: "POST" }))).toBeNull();
    expect(ask(req("/sounds/list.json"))).toBeNull();
    expect(ask(req("/sounds/bomb.mp3"))).toBeNull();
    expect(ask(new Request("https://example.com/app.js"))).toBeNull();
    expect(w.respond({ request: req("/api/rooms/1234"), mode: "navigate", clientId: "", resultingClientId: "p" })).toBeNull();
  });
});
