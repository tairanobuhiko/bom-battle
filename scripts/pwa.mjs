// npm run dev と npm run deploy の中（build:client）で、app.js を作ったあとに動く。
// public のファイルから Service Worker が取っておくものを選び、その中身から版の名前を作って、
// public/version.txt と public/sw.js を書く。中身が1つでも変わると版の名前が変わり、スマホの Service Worker が入れ替わる
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { build } from "esbuild";
import { pickPrecache } from "../src/client/pwa-files.ts";

const pub = new URL("../public/", import.meta.url);
const files = readdirSync(pub, { recursive: true })
  .map((f) => `/${String(f).split("\\").join("/")}`)
  .filter((p) => statSync(new URL(`.${p}`, pub)).isFile());
const precache = pickPrecache(files);

const hash = createHash("sha256");
for (const p of precache) hash.update(p).update("\0").update(readFileSync(new URL(`.${p}`, pub))).update("\0");
const version = hash.digest("hex").slice(0, 12);

writeFileSync(new URL("version.txt", pub), `${version}\n`);
await build({
  entryPoints: [new URL("../src/client/sw.ts", import.meta.url).pathname],
  bundle: true,
  format: "iife",
  target: "es2022",
  outfile: new URL("sw.js", pub).pathname,
  define: { __SW_VERSION__: JSON.stringify(version), __SW_PRECACHE__: JSON.stringify(precache) },
  logLevel: "warning",
});
console.log(`Service Worker: 版 ${version}、取っておくファイル ${precache.length} 個`);
