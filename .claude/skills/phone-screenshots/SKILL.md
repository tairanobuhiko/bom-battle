---
name: phone-screenshots
description: ボムバトルを手元で動かし（wrangler dev とヘッドレス Chrome）、スマホの幅（360、390）で画面写真を撮って、ボタンの状態・要素の高さ・部屋のサーバーに送ったメッセージを JSON に記録する。画面の見た目や、待機画面・ゲーム画面の動きを変えたあとに画面で確かめるとき、PR の「確認したこと」に載せる数字を集めるときに使う。
---

# スマホの幅で画面を撮る

## 手順

1. 画面のファイルを組み立てる: `npm run build:client`（public/app.js は git に入っていないので、コードを変えたら毎回）
2. 使うポートが空いているかを調べる: `lsof -nP -iTCP:8787 -iTCP:9333 -sTCP:LISTEN`
   - 何かが使っていたら、それは止めない。別のポートで起動し、`SHOOT_BASE=http://localhost:<番号>` と `SHOOT_CDP=http://127.0.0.1:<番号>` を付けて手順5を流す
3. 次の2つを、Bash の run_in_background で起動し、タスク ID を控える。起きるのを待たなくてよい（手順5のスクリプトが最大60秒待つ）
   ```
   npx wrangler dev --port 8787 > <スクラッチパッド>/dev.log 2>&1
   "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --remote-debugging-port=9333 --user-data-dir=<スクラッチパッド>/chrome-profile --no-first-run --no-default-browser-check about:blank > <スクラッチパッド>/chrome.log 2>&1
   ```
4. シナリオを書く: `scripts/example-scenario.mjs` を `<スクラッチパッド>/preview<Issue番号>/scenario.mjs` に写し、Issue で変えた画面を撮るように書きかえる。シナリオはリポジトリに置かない
5. 流す:
   ```
   node .claude/skills/phone-screenshots/scripts/shoot.mjs <シナリオ> <スクラッチパッド>/preview<Issue番号>
   ```
   見えた内容は、標準出力と、出力のフォルダの report.json に出る。途中で失敗しても、そこまでの内容は出る
6. 画面写真を Read で開いて見る。文字のはみ出し、重なり、色、ボタンが押せるかを、変えた画面ごとに確かめる
7. 起動した2つを、控えたタスク ID で TaskStop して止める。ほかのプロセスは止めない
8. report の数字（中身の高さ、ボタンの状態、かかった秒など）を、テストの記録と PR の「確認したこと」に書く。画面写真は git に入れない

## シナリオで使えるもの

shoot.mjs は、シナリオの `export default async function (api)` に次を渡す。

| 名前 | すること |
|---|---|
| makePage({ width, height, touch }) | スマホを1台開く。台ごとに localStorage と sessionStorage が分かれる。画面写真は2倍の大きさになる |
| createRoom(page, { name, button, storage }) | ホームから部屋を作り、待機画面の部屋の番号を返す。button は `"#btn-create"` か `"#btn-story"`。storage は、先に localStorage に入れる値（記録があるスマホを作るとき） |
| joinRoom(page, code, { name }) | 番号のアドレスを開いて入り、入ったあとの画面（lobby、game、入れなければ top）を返す |
| report | 見えた内容を入れるオブジェクト。キーは「幅 何を見たか」の日本語にする |
| sleep(ms) | 待つ |

page で使える操作は、go、click、type、text、texts、hidden、disabled、box、fit、screen、waitFor、evaluate、center、tap、swipe、take、last、shot、resize。引数と返す値は shoot.mjs のコメントに書いてある。

盤面の中身（敵の種類、毒の床など）を見るときは、`page.last("state")` で最後に届いた状態を読む。ページの中で待つときは、`page.waitFor("window.__last.state?.round....")` のように書ける。

ゲームを操作するときは `makePage({ touch: true })` で開き、`#pad`（盤面の下の広い場所）の `center` を起点に、`swipe` で歩き、`tap` でボムを置く。

## 気をつけること

- 動きのある画面（ダイアログ、画面の切り替え、部屋のサーバーから届く待機画面）は、sleep ではなく waitFor で、見たい状態になるまで待つ
- ホストの人の一覧（`#lobby-members`）の最後の行は「CPU を いれる」になる。人を数えるときは、行の数ではなく名前で数える
- 幅 500px より狭い画面も、この方法（Emulation.setDeviceMetricsOverride）でそのまま作れる。iframe に入れなくてよい
- 試合やステージを最後まで進めるシナリオは、最大で3分かかる。Bash の timeout を伸ばす
- Chrome のログに出る Rosetta や CVDisplayLink のエラーは、撮るのに関係ない
- 人の名前は架空のもの（あき、ぶん、しの、ちい）を使う
- アクセス解析（google）への通信は止めてあるので、手元の確認は数に入らない
