import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [cloudflareTest(async () => ({ wrangler: { configPath: "./wrangler.jsonc" } }))],
  // 画面の CSS をテストで読むため（既定では CSS は空の文字列になる）
  test: { css: { include: [/public\/style\.css/] } },
});
