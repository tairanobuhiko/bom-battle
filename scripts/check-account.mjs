// npm run deploy の前に動く。account_id がないまま、ほかのアカウント（oizumi-clovers）に公開しないため
import { readFileSync } from "node:fs";
import { findAccountId } from "./account-id.ts";

const config = readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8");
if (!findAccountId(config)) {
  console.error("wrangler.jsonc に account_id がありません。README の「手順4」を見て書いてから、もう一度 npm run deploy をしてください。");
  process.exit(1);
}
