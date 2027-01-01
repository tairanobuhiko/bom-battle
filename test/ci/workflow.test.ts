import { describe, expect, it } from "vitest";
import workflow from "../../.github/workflows/ci.yml?raw";
import nvmrc from "../../.nvmrc?raw";

/** jobs の下の、1つの仕事（check か deploy）の部分だけを取り出す */
function job(name: string): string {
  const start = workflow.indexOf(`\n  ${name}:\n`);
  if (start < 0) return "";
  const rest = workflow.slice(start + 1);
  const next = rest.slice(1).search(/\n {2}[a-z-]+:\n/);
  return next < 0 ? rest : rest.slice(0, next + 1);
}
/** 書いてある順に並んでいるか（どれかがないときも false） */
const inOrder = (text: string, words: string[]) => {
  const at = words.map((w) => text.indexOf(w));
  return at.every((i, n) => i >= 0 && (n === 0 || i > at[n - 1]));
};

describe("GitHub Actions のワークフロー（.github/workflows/ci.yml）", () => {
  it("PR を作ったときと、main にプッシュ（マージ）したときに動く", () => {
    expect(workflow).toMatch(/\non:\n {2}pull_request:\n {2}push:\n {4}branches: \[main\]\n/);
  });

  it("チェックの仕事は、npm ci、型チェック、テスト、ビルドをこの順に流す", () => {
    expect(inOrder(job("check"), ["run: npm ci", "run: npm run typecheck", "run: npm test", "run: npm run build:client"])).toBe(true);
  });

  it("Node のバージョンは .nvmrc から読み、.nvmrc は手元と同じ 26", () => {
    expect(job("check")).toContain("node-version-file: .nvmrc");
    expect(job("deploy")).toContain("node-version-file: .nvmrc");
    expect(nvmrc.trim()).toBe("26");
  });

  it("公開の仕事は、チェックが通ったあとに、main へのプッシュのときだけ動く", () => {
    const deploy = job("deploy");
    expect(deploy).toContain("needs: check");
    expect(deploy).toContain("if: github.event_name == 'push' && github.ref == 'refs/heads/main'");
  });

  it("公開の仕事は、ビルドしてから wrangler deploy をし、トークンとアカウント ID は secret から渡す", () => {
    const deploy = job("deploy");
    expect(inOrder(deploy, ["run: npm ci", "run: npm run build:client", "run: npx wrangler deploy"])).toBe(true);
    expect(deploy).toContain("CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}");
    expect(deploy).toContain("CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}");
  });

  it("PR のときに動くチェックの仕事は secret を使わず、ワークフローの権限は読むだけ", () => {
    expect(job("check")).not.toContain("secrets.");
    expect(workflow).toMatch(/\npermissions:\n {2}contents: read\n/);
    // フォークからの PR に secret を渡してしまう書き方をしない
    expect(workflow).not.toContain("pull_request_target");
  });
});
