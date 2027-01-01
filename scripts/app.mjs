// npm run dev と npm run deploy の中（build:client）で動き、画面の処理（src/client/main.ts）から public/app.js を作る。
// GA の測定 ID は、環境変数 GA_MEASUREMENT_ID から入れる（自動の公開では、GitHub の secret から渡す）。
// ないときや形が違うときは空にして、GA を使わない（手元で試すときのアクセスは、GA に送らない）
import { build } from "esbuild";
import { gaIdFrom } from "../src/client/analytics.ts";

const raw = process.env.GA_MEASUREMENT_ID;
if (raw && !gaIdFrom(raw)) console.warn("GA_MEASUREMENT_ID の形が違うので、GA を使わずに作ります（G- で始まる測定 ID を入れてください）");
await build({
  entryPoints: [new URL("../src/client/main.ts", import.meta.url).pathname],
  bundle: true,
  format: "esm",
  target: "es2022",
  outfile: new URL("../public/app.js", import.meta.url).pathname,
  define: { __GA_ID__: JSON.stringify(gaIdFrom(process.env.GA_MEASUREMENT_ID)) },
  logLevel: "warning",
});
console.log(`app.js: GA ${gaIdFrom(raw) ? "あり" : "なし"}`);
