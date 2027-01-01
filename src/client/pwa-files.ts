// Service Worker が取っておくファイルを選ぶ。scripts/pwa.mjs が、public のファイルの一覧から使う

/** 選ばないもの: 入り口の HTML（いつもネットから取る）、Service Worker 自身、版の名前 */
const SKIP = new Set(["/index.html", "/sw.js", "/version.txt"]);

/** ホーム画面のアイコン。インストールのときにだけ使い、大きいので選ばない（公開のたびに全員が取り直すため） */
const HOME_ICON = /^\/(apple-touch-icon\.png|icons\/app-icon-[^/]+)$/;

/** public のファイル（"/app.js" の形）から、取っておくものを選んで並べる。音（容量を使うため）、隠しファイル、説明の md も選ばない */
export function pickPrecache(paths: readonly string[]): string[] {
  return paths
    .filter((p) => !SKIP.has(p) && !HOME_ICON.test(p) && !p.startsWith("/sounds/") && !p.endsWith(".md"))
    .filter((p) => !p.split("/").some((part) => part.startsWith(".")))
    .sort();
}
