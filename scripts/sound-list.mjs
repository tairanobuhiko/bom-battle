// npm run dev と npm run deploy の中（build:client）で動く。
// public/sounds/ に置いた mp3 の一覧を list.json に書く。画面はこの一覧にあるファイルだけを読む
// （置いていないファイルを頼むと、404 ではなく index.html が返り、無料枠で数えるサーバーの処理も動くため）
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { pickSoundFiles } from "../src/client/sound-files.ts";

const dir = new URL("../public/sounds/", import.meta.url);
mkdirSync(dir, { recursive: true });
const { use, unknown } = pickSoundFiles(readdirSync(dir));
writeFileSync(new URL("list.json", dir), `${JSON.stringify(use)}\n`);
for (const f of unknown) {
  console.warn(`このファイルは使われません: ${f}（mp3 にして、README の「音を差し替える」の表の名前にしてください）`);
}
if (use.length > 0) console.log(`差し替えの音: ${use.join(", ")}`);
