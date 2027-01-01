// Service Worker の入り口。npm run build:client（scripts/pwa.mjs）が、版の名前と取っておくファイルの一覧を入れて public/sw.js を作る。
// 決まりは sw-core.ts に書く
import { createWorker } from "./sw-core";

declare const __SW_VERSION__: string;
declare const __SW_PRECACHE__: string[];

// 画面の型（DOM）と Service Worker の型は一緒に使えないので、使うところだけを書く
type ExtendableEvent = Event & { waitUntil(p: Promise<unknown>): void };
type FetchEvent = ExtendableEvent & { request: Request; clientId: string; resultingClientId: string; respondWith(r: Promise<Response>): void };
const sw = globalThis as unknown as {
  location: Location;
  skipWaiting(): Promise<void>;
  clients: { claim(): Promise<void> };
  addEventListener(type: "install" | "activate", fn: (e: ExtendableEvent) => void): void;
  addEventListener(type: "fetch", fn: (e: FetchEvent) => void): void;
};

const worker = createWorker({
  version: __SW_VERSION__,
  precache: __SW_PRECACHE__,
  origin: sw.location.origin,
  fetch: (input, init) => fetch(input, init),
  caches,
});

// 新しい版は、取っておくファイルをしまい終えたら、すぐに前の版と入れ替わる
sw.addEventListener("install", (e) => e.waitUntil(worker.install().then(() => sw.skipWaiting())));
sw.addEventListener("activate", (e) => e.waitUntil(worker.activate().then(() => sw.clients.claim())));
sw.addEventListener("fetch", (e) => {
  const res = worker.respond({ request: e.request, mode: e.request.mode, clientId: e.clientId, resultingClientId: e.resultingClientId });
  if (res) e.respondWith(res);
});
