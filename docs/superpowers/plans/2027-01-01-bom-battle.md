# ボムバトル 実装手順書

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 家族4人がそれぞれ自分のスマホで遊ぶ、オリジナルのボム対戦ゲームを、Cloudflare の無料枠だけで動かす。

**Architecture:** スマホのブラウザで動く画面を、Workers の static assets で配る。部屋ごとに Durable Objects（`Room`）を1つ動かし、当たり判定と勝ち負けはすべてそこで決める。ゲームのルールは入出力を持たない関数にまとめ、部屋サーバーは1秒20回それを呼ぶだけにする。

**Tech Stack:** TypeScript、Cloudflare Workers と Durable Objects（Hibernation WebSocket API）、wrangler 4、vitest 4、@cloudflare/vitest-plugin 1（oizumi-clovers と同じ道具）、esbuild（画面の JS をまとめる）、qrcode 1.5.4

**Spec:** `docs/superpowers/specs/2026-12-31-bom-battle-design.md`

## Global Constraints

- 対象: iPhone の Safari と Android の Chrome。縦向きだけ
- 1部屋2〜4人。スタートできるのは2人以上で、ホストだけ
- Cloudflare の無料プランで使えるものだけを使う。Durable Objects は SQLite 型（`new_sqlite_classes`）で作る
- SQLite には何も書かない。ロビーの参加者は `serializeAttachment()`、試合の状態はメモリに持つ
- WebSocket は `ctx.acceptWebSocket()`（Hibernation API）で受ける。`setInterval` は試合中だけ動かす
- 数値はすべて `src/shared/config.ts` の1か所に置く（設計書6章の値）
- 画面の字はひらがなを多くする。決まった文言は `src/client/text.ts` の1か所に置く
- 絵の素材は使わず、Canvas で図形を描く。キャラは丸い体に目をつけた形で、色ちがいの4人。既にある特定のゲームの名前やキャラに似せない
- 画面のフレームワークは使わない
- 公開は oizumi-clovers とは別の Cloudflare アカウントの `workers.dev`。`wrangler.jsonc` に `account_id` を書く。独自ドメインとログイン機能は作らない
- 作らないもの: CPU 対戦、知らない人との対戦、ランキング、アカウント登録、観戦、チャット、BGM と効果音、横向き、PWA
- ゲームのルールは、入力がスマホから来たか CPU から来たかを区別しない（将来の CPU 対戦のため）
- テストの内容と結果は `~/.claude/test_result/41187ed0_bom-battle_test_cases.md` と `~/.claude/test_result/41187ed0_bom-battle_test_result.txt` にも保存する
- コミットは、実行するときのユーザーの指示に従う（Claude が打つか、コマンドを示すだけか）。各タスクのコミットでは、そのタスクの Files に書いたファイルだけを `git add` する
- `src/client/text.ts` と `src/client/dpad.ts` は DOM を使わない（Worker 用の型設定のテストからも読み込むため）

## Review Focus

1. 間違った部屋番号で「へやに はいる」を押す → 「その ばんごうの へやは ありません」と出る。1人きりの部屋はできない（Task 7）
2. 読み込み直しなどで、同じ合言葉の接続が2本になる → 古い接続を閉じ、同じキャラで続ける。キャラは2人に増えない（Task 7）
3. 部屋から全員がいなくなる → 試合の繰り返しが止まり、稼働時間を使い続けない（Task 7）
4. 試合中にホストのスマホが切れる → 次に早く入った人がホストになり、試合は止まらない（Task 6、Task 7）
5. 名前が空白だけ、7文字以上、絵文字入り → 前後の空白を除いて6文字まで。空なら「ななし」（Task 6）

---

## ファイルの分け方

```
package.json / tsconfig.json / tsconfig.client.json / vitest.config.ts / wrangler.jsonc / .gitignore / README.md
src/shared/config.ts      数値と色の名前（サーバーと画面の両方で使う）
src/shared/protocol.ts    スマホと部屋サーバーのメッセージの型
src/game/types.ts         ラウンドの状態の型
src/game/rng.ts           種つきの乱数
src/game/board.ts         盤面とプレーヤーの初期配置
src/game/movement.ts      1マスずつの移動
src/game/bombs.ts         ボムの設置、爆発、連鎖
src/game/rings.ts         時間切れで外側から壁にする
src/game/round.ts         1回の更新の順番、アイテム、やられる判定、勝ち負け
src/game/match.ts         3勝で優勝までの進行
src/server/env.ts         Env の型
src/server/lobby.ts       ロビーの決まり（入る、満員、ホスト、名前）
src/server/room.ts        部屋サーバー（Durable Objects）
src/server/index.ts       Worker の入口
src/client/text.ts        文言と表示用の小さな関数
src/client/dpad.ts        十字キーの向きの計算（DOM を使わない）
src/client/net.ts         WebSocket の接続とつなぎ直し
src/client/screens.ts     トップ、名前、ロビー、結果の画面
src/client/render.ts      盤面の描画
src/client/controls.ts    十字キー、ボムボタン、キーボード
src/client/main.ts        画面の切り替え
public/index.html / public/style.css   （public/app.js は esbuild が作る。git に入れない）
test/game/helpers.ts      文字の絵から状態を作る道具
test/game/*.test.ts / test/server/*.test.ts / test/client/*.test.ts
```

---

### Task 1: 土台、数値、盤面の生成

**Files:**
- Create: `package.json`, `tsconfig.json`, `vitest.config.ts`, `wrangler.jsonc`, `.gitignore`, `src/server/index.ts`（仮の入口）
- Create: `src/shared/config.ts`, `src/game/types.ts`, `src/game/rng.ts`, `src/game/board.ts`
- Test: `test/game/helpers.ts`, `test/game/board.test.ts`

**Interfaces:**
- Produces:
  - `CONFIG`（下の値）と `SLOT_NAMES = ["あか", "あお", "きいろ", "みどり"] as const`
  - `type Dir = "up" | "down" | "left" | "right"`、`type Tile = "wall" | "block" | "floor"`、`type ItemKind = "bomb" | "fire" | "speed"`
  - `interface Player { id: string; slot: number; x: number; y: number; move: { dir: Dir; progressMs: number } | null; alive: boolean; maxBombs: number; fire: number; speedLevel: number }`
  - `interface Bomb { x: number; y: number; ownerId: string; fuseMs: number; fire: number }`
  - `interface Blast { x: number; y: number; remainingMs: number }`、`interface Item { x: number; y: number; kind: ItemKind }`
  - `type RoundResult = { kind: "win"; winnerId: string } | { kind: "draw" }`
  - `interface RoundState { width: number; height: number; tiles: Tile[]; hiddenItems: Record<number, ItemKind>; items: Item[]; bombs: Bomb[]; blasts: Blast[]; players: Player[]; elapsedMs: number; ringsClosed: number; result: RoundResult | null }`（`tiles` と `hiddenItems` の添字は `y * width + x`）
  - `interface PlayerInput { dir: Dir | null; bomb: boolean }`
  - `mulberry32(seed: number): () => number`
  - `createRound(playerIds: string[], rng: () => number): RoundState`
  - テスト用 `fromAscii(rows: string[]): RoundState`、`input(dir: Dir | null, bomb?: boolean): PlayerInput`

`CONFIG` の値（設計書6章のとおり）:

```ts
export const CONFIG = {
  TICK_MS: 50, BOARD_W: 15, BOARD_H: 13,
  SOFT_BLOCK_RATE: 0.6, ITEM_RATE: 0.3,
  FUSE_MS: 2500, BLAST_MS: 500,
  START_BOMBS: 1, START_FIRE: 2, MAX_BOMBS: 5, MAX_FIRE: 6, MAX_SPEED_LEVEL: 3,
  MOVE_MS: 250, MOVE_MS_STEP: 30,
  ROUND_MS: 120_000, RING_INTERVAL_MS: 10_000, RING_WARN_MS: 3_000, RING_COUNT: 5, DRAW_MS: 180_000,
  ROUND_RESULT_MS: 3_000, MATCH_WINS: 3,
  MIN_PLAYERS: 2, MAX_PLAYERS: 4, NAME_MAX: 6,
} as const;
```

- [ ] **Step 1: 土台を作る**

`npm init -y` のあと、`package.json` を `"type": "module"`、`"private": true` にする。`npm install -D wrangler@^4 vitest@^4 @cloudflare/vitest-plugin@^1 @cloudflare/workers-types typescript@^5 esbuild` を流す。scripts は `"test": "vitest run"` と `"typecheck": "tsc --noEmit"` にする（ほかは Task 7〜10 で足す）。

- `tsconfig.json`: oizumi-clovers と同じ設定（target ES2022、module ESNext、moduleResolution bundler、strict、noEmit、types に `@cloudflare/workers-types` と `@cloudflare/vitest-plugin/types`）から jsx を除き、`include` を `["src/server/**/*", "src/game/**/*", "src/shared/**/*", "test/**/*", "vitest.config.ts"]` にする
- `vitest.config.ts`: `cloudflareTest(async () => ({ wrangler: { configPath: "./wrangler.jsonc" } }))` を plugins に入れる
- `wrangler.jsonc`: `name: "bom-battle"`、`main: "src/server/index.ts"`、`compatibility_date: "2026-12-01"`
- `src/server/index.ts`: どのリクエストにも 404 を返す仮の入口
- `.gitignore`: `node_modules/`、`.wrangler/`、`public/app.js`、`.DS_Store`

- [ ] **Step 2: テスト用の道具を書く**

`test/game/helpers.ts` の `fromAscii(rows)` は、文字の絵から `RoundState` を作る。記号は `#` 壁、`B` ブロック、`.` 床、`1`〜`4` プレーヤー（id は `"p1"`〜`"p4"`、slot は 0〜3、床の上）、`o` ボム（owner `"p1"`、`fuseMs: CONFIG.FUSE_MS`、`fire: CONFIG.START_FIRE`、床の上）、`b` `f` `s` 床に出ているアイテム（bomb、fire、speed）。プレーヤーの初期値は `CONFIG.START_BOMBS`、`CONFIG.START_FIRE`、`speedLevel: 0`、`alive: true`、`move: null`。`elapsedMs: 0`、`ringsClosed: 0`、`result: null`、`hiddenItems: {}`。

- [ ] **Step 3: 盤面のテストを書く**

```ts
const at = (s: RoundState, x: number, y: number) => s.tiles[y * s.width + x];
const never = () => 0.99;   // ブロックもアイテムも置かない
const always = () => 0;     // 置けるマスすべてにブロックと bomb のアイテム

it("横15マス、縦13マスで、外周は壁", () => {
  const s = createRound(["a", "b"], never);
  expect([s.width, s.height, s.tiles.length]).toEqual([15, 13, 195]);
  for (let x = 0; x < 15; x++) expect([at(s, x, 0), at(s, x, 12)]).toEqual(["wall", "wall"]);
  for (let y = 0; y < 13; y++) expect([at(s, 0, y), at(s, 14, y)]).toEqual(["wall", "wall"]);
});
it("内側の偶数・偶数のマスは柱", () => {
  const s = createRound(["a", "b"], never);
  expect([at(s, 2, 2), at(s, 12, 10), at(s, 1, 1), at(s, 3, 2)]).toEqual(["wall", "wall", "floor", "floor"]);
});
it("4人は内側の四すみから始まり、最初の値を持つ", () => {
  const s = createRound(["a", "b", "c", "d"], never);
  expect(s.players.map((p) => [p.id, p.slot, p.x, p.y])).toEqual([["a", 0, 1, 1], ["b", 1, 13, 1], ["c", 2, 1, 11], ["d", 3, 13, 11]]);
  expect(s.players[0]).toMatchObject({ alive: true, move: null, maxBombs: 1, fire: 2, speedLevel: 0 });
});
it("2人でも四すみ全部のスタート位置と隣の2マスは空いている", () => {
  const s = createRound(["a", "b"], always);
  const safe = [[1,1],[2,1],[1,2],[13,1],[12,1],[13,2],[1,11],[2,11],[1,10],[13,11],[12,11],[13,10]];
  for (const [x, y] of safe) expect(at(s, x, y)).toBe("floor");
});
it("残りの床はブロックになり、ブロックの下にアイテムが隠れる", () => {
  const s = createRound(["a", "b"], always);
  expect(s.tiles.filter((t) => t === "block").length).toBe(101); // 内側143 - 柱30 - 空けるマス12
  expect(Object.keys(s.hiddenItems).length).toBe(101);
  expect(Object.values(s.hiddenItems).every((k) => k === "bomb")).toBe(true);
  expect(s.items).toEqual([]);
});
it("同じ種の乱数なら同じ盤面になる", () => {
  expect(createRound(["a", "b"], mulberry32(7)).tiles).toEqual(createRound(["a", "b"], mulberry32(7)).tiles);
});
```

- [ ] **Step 4: テストが落ちることを確かめる**

Run: `npx vitest run test/game/board.test.ts`
Expected: FAIL（`createRound` がない）

- [ ] **Step 5: `src/shared/config.ts`、`src/game/types.ts`、`src/game/rng.ts`、`createRound` を書く**

ブロックは、空けるマス以外の床ごとに `rng() < SOFT_BLOCK_RATE` で置く。置いたら続けて `rng() < ITEM_RATE` でアイテムを隠し、種類は `["bomb", "fire", "speed"][Math.floor(rng() * 3)]` にする。

- [ ] **Step 6: テストが通ることを確かめる**

Run: `npx vitest run test/game/board.test.ts && npm run typecheck`
Expected: PASS、型エラーなし

- [ ] **Step 7: コミット**

```bash
git add package.json package-lock.json tsconfig.json vitest.config.ts wrangler.jsonc .gitignore src test
git commit -m "feat: プロジェクトの土台と盤面の生成を追加"
```

---

### Task 2: 1マスずつの移動

**Files:**
- Create: `src/game/movement.ts`
- Test: `test/game/movement.test.ts`

**Interfaces:**
- Consumes: Task 1 の型、`CONFIG`、`fromAscii`、`input`
- Produces:
  - `moveMs(speedLevel: number): number`（`MOVE_MS - MOVE_MS_STEP * speedLevel`）
  - `currentTile(p: Player): { x: number; y: number }`（進んだ量の2倍が `moveMs` 以上なら次のマス）
  - `canEnter(s: RoundState, x: number, y: number): boolean`（床で、ボムがない）
  - `stepMovement(s: RoundState, inputs: Record<string, PlayerInput>): void`
  - `DIR_DELTA: Record<Dir, { dx: number; dy: number }>`

`stepMovement` の決まり（生きているプレーヤーごと）:
1. 動いている途中なら `progressMs += TICK_MS`。`moveMs` 以上になったら次のマスに着き、余り（`progressMs - moveMs`）を持ち越す
2. 止まっているか、いま着いたときに、入力の向きがあって `canEnter` なら、`move = { dir, progressMs: 持ち越し（なければ 0） }` で進み始める
3. 一度進み始めたら、入力を離しても向きを変えても、そのマスに着くまで進む。今いるマスにボムがあっても出られる

- [ ] **Step 1: 移動のテストを書く**

```ts
const stepN = (s: RoundState, inputs: Record<string, PlayerInput>, n: number) => { for (let i = 0; i < n; i++) stepMovement(s, inputs); };
const R = { p1: input("right") };

it("右を押し続けると 250ms（5回の更新）ごとに1マス進む", () => {
  const s = fromAscii(["#######", "#1....#", "#######"]);
  stepN(s, R, 1); expect(s.players[0]).toMatchObject({ x: 1, move: { dir: "right", progressMs: 0 } });
  stepN(s, R, 5); expect(s.players[0].x).toBe(2);
  stepN(s, R, 5); expect(s.players[0].x).toBe(3);
});
it("くつ1つで 220ms になり、余りは次のマスに持ち越す", () => {
  const s = fromAscii(["#######", "#1....#", "#######"]); s.players[0].speedLevel = 1;
  stepN(s, R, 6); expect(s.players[0]).toMatchObject({ x: 2, move: { progressMs: 30 } });
  stepN(s, R, 4); expect(s.players[0].x).toBe(3);
});
it("moveMs は 250, 220, 190, 160", () => { expect([0, 1, 2, 3].map(moveMs)).toEqual([250, 220, 190, 160]); });
it("壁、ブロック、ボムのマスには進み始めない", () => {
  for (const row of ["#1#", "#1B#", "#1o#"]) {
    const s = fromAscii(["####", row.padEnd(4, "#"), "####"]); stepN(s, R, 3);
    expect(s.players[0]).toMatchObject({ x: 1, move: null });
  }
});
it("自分のいるマスのボムからは出られるが、出たら戻れない", () => {
  const s = fromAscii(["#####", "#1..#", "#####"]); s.bombs.push({ x: 1, y: 1, ownerId: "p1", fuseMs: 2500, fire: 2 });
  stepN(s, R, 6); expect(s.players[0].x).toBe(2);
  stepN(s, { p1: input("left") }, 3); expect(s.players[0]).toMatchObject({ x: 2, move: null });
});
it("途中で向きを変えても、着いてから新しい向きに進む", () => {
  const s = fromAscii(["#####", "#1..#", "#...#", "#####"]);
  stepN(s, R, 3); stepN(s, { p1: input("down") }, 3);
  expect(s.players[0]).toMatchObject({ x: 2, y: 1, move: { dir: "down" } });
});
it("途中で離しても、そのマスに着くまで進む", () => {
  const s = fromAscii(["#####", "#1..#", "#####"]);
  stepN(s, R, 2); stepN(s, { p1: input(null) }, 4);
  expect(s.players[0]).toMatchObject({ x: 2, move: null });
});
it("半分を過ぎたら次のマスにいるとみなす", () => {
  const p = { x: 1, y: 1, move: { dir: "right" as const, progressMs: 124 }, speedLevel: 0 } as Player;
  expect(currentTile(p)).toEqual({ x: 1, y: 1 });
  p.move!.progressMs = 125; expect(currentTile(p)).toEqual({ x: 2, y: 1 });
});
it("やられたプレーヤーは動かない", () => {
  const s = fromAscii(["#####", "#1..#", "#####"]); s.players[0].alive = false;
  stepN(s, R, 6); expect(s.players[0]).toMatchObject({ x: 1, move: null });
});
```

- [ ] **Step 2: 落ちることを確かめる** — Run: `npx vitest run test/game/movement.test.ts` / Expected: FAIL
- [ ] **Step 3: `src/game/movement.ts` を書く**
- [ ] **Step 4: 通ることを確かめる** — Run: `npx vitest run test/game && npm run typecheck` / Expected: PASS
- [ ] **Step 5: コミット** — `git commit -m "feat: 1マスずつの移動を追加"`（`src/game/movement.ts` と `test/game/movement.test.ts`）

---

### Task 3: ボムと爆発

**Files:**
- Create: `src/game/bombs.ts`
- Test: `test/game/bombs.test.ts`

**Interfaces:**
- Consumes: Task 1 の型、`currentTile`（Task 2）
- Produces:
  - `placeBombs(s: RoundState, inputs: Record<string, PlayerInput>): void`
  - `updateBombs(s: RoundState): void`

`placeBombs`: `bomb: true` の生きているプレーヤーが、自分の置いたボムの数が `maxBombs` より少なく、`currentTile` にボムがないとき、そのマスに `{ fuseMs: FUSE_MS, fire: 置いた人の今の fire }` で置く。

`updateBombs` の順番:
1. 残っている爆風の `remainingMs` を `TICK_MS` 減らし、0以下を消す
2. ボムの `fuseMs` を `TICK_MS` 減らす
3. `fuseMs <= 0` のボムと、残っている爆風の上のボムを爆発させる。爆風は中心と上下左右に `fire` マス。壁で止まり（壁のマスは含めない）、ブロックはそのマスを含めて止まる。アイテムでは止まらない。爆風の上のまだ爆発していないボムも、同じ更新の中で爆発させる（連鎖）
4. 止まるかどうかは、この更新を始めたときのブロックで決める。爆発をすべて計算してから、当たったブロックを床にし、隠れていたアイテムを出す
5. この更新の爆風に重なる、もとから床に出ていたアイテムを消す（手順4で出たアイテムは消さない）
6. 爆風のマスに `remainingMs: BLAST_MS` の爆風を置く。すでにあるマスは `BLAST_MS` に戻す

- [ ] **Step 1: テストを書く**

```ts
const OPEN = ["#######", "#.....#", "#.....#", "#..o..#", "#.....#", "#.....#", "#######"];
const tiles = (s: RoundState) => s.blasts.map((b) => `${b.x},${b.y}`).sort();
const updateN = (s: RoundState, n: number) => { for (let i = 0; i < n; i++) updateBombs(s); };

it("2.5秒（50回目の更新）で爆発し、火力2なら十字に9マス", () => {
  const s = fromAscii(OPEN);
  updateN(s, 49); expect(s.blasts).toEqual([]);
  updateN(s, 1);
  expect(tiles(s)).toEqual(["1,3", "2,3", "3,1", "3,2", "3,3", "3,4", "3,5", "4,3", "5,3"].sort());
  expect(s.bombs).toEqual([]);
});
it("爆風は壁で止まり、ブロックは壊してそこで止まる", () => {
  const s = fromAscii(["#######", "#o.B..#", "#######"]); s.bombs[0].fire = 4;
  updateN(s, 50);
  expect(tiles(s)).toEqual(["1,1", "2,1", "3,1"]);
  expect(s.tiles[1 * 7 + 3]).toBe("floor");
});
it("壊したブロックの下のアイテムが出て、その爆風では消えない", () => {
  const s = fromAscii(["######", "#o.B.#", "######"]); s.hiddenItems[1 * 6 + 3] = "fire";
  updateN(s, 50);
  expect(s.items).toEqual([{ x: 3, y: 1, kind: "fire" }]);
  expect(s.hiddenItems).toEqual({});
});
it("床に出ているアイテムは爆風で消え、爆風はその先へ伸びる", () => {
  const s = fromAscii(["######", "#o.f.#", "######"]); s.bombs[0].fire = 3;
  updateN(s, 50);
  expect(s.items).toEqual([]); expect(tiles(s)).toEqual(["1,1", "2,1", "3,1", "4,1"]);
});
it("爆風が別のボムに当たると、同じ更新で爆発する", () => {
  const s = fromAscii(["#######", "#o.o..#", "#######"]); s.bombs[1].fuseMs = 9999;
  updateN(s, 50);
  expect(s.bombs).toEqual([]); expect(tiles(s)).toContain("5,1");
});
it("爆風は 0.5秒残り、10回目の更新で消える", () => {
  const s = fromAscii(OPEN); updateN(s, 50);
  updateN(s, 9); expect(s.blasts.length).toBe(9);
  updateN(s, 1); expect(s.blasts).toEqual([]);
});
it("残っている爆風の上に置いたボムは、次の更新で爆発する", () => {
  const s = fromAscii(OPEN); updateN(s, 50);
  s.bombs.push({ x: 3, y: 1, ownerId: "p1", fuseMs: 2500, fire: 1 });
  updateN(s, 1); expect(s.bombs).toEqual([]);
});
it("置ける数は maxBombs まで。同じマスには1個だけ", () => {
  const s = fromAscii(["#####", "#1..#", "#####"]);
  placeBombs(s, { p1: input(null, true) }); placeBombs(s, { p1: input(null, true) });
  expect(s.bombs.length).toBe(1);
  s.players[0].maxBombs = 2; placeBombs(s, { p1: input(null, true) });
  expect(s.bombs.length).toBe(1);
});
it("火力は置いたときの値を使う", () => {
  const s = fromAscii(["#######", "#1....#", "#######"]);
  placeBombs(s, { p1: input(null, true) }); s.players[0].fire = 5;
  updateN(s, 50); expect(tiles(s)).toEqual(["1,1", "2,1", "3,1"]);
});
it("爆発したら、また置ける", () => {
  const s = fromAscii(["#####", "#1..#", "#####"]);
  placeBombs(s, { p1: input(null, true) }); updateN(s, 60);
  placeBombs(s, { p1: input(null, true) }); expect(s.bombs.length).toBe(1);
});
```

- [ ] **Step 2: 落ちることを確かめる** — Run: `npx vitest run test/game/bombs.test.ts` / Expected: FAIL
- [ ] **Step 3: `src/game/bombs.ts` を書く**（連鎖は待ち行列で処理する）
- [ ] **Step 4: 通ることを確かめる** — Run: `npx vitest run test/game && npm run typecheck` / Expected: PASS
- [ ] **Step 5: コミット** — `git commit -m "feat: ボムの設置と爆発、連鎖を追加"`

---

### Task 4: ラウンドの進行と時間切れ

**Files:**
- Create: `src/game/rings.ts`, `src/game/round.ts`
- Test: `test/game/rings.test.ts`, `test/game/round.test.ts`

**Interfaces:**
- Consumes: `stepMovement`、`currentTile`（Task 2）、`placeBombs`、`updateBombs`（Task 3）
- Produces:
  - `ringOf(x: number, y: number, width: number, height: number): number`（外周の壁は 0、内側の一番外が 1。`min(x - 1, width - 2 - x, y - 1, height - 2 - y) + 1`）
  - `warningRing(s: RoundState): number | null`（次に閉じる周の番号。閉じる時刻の `RING_WARN_MS` 前から返す）
  - `tickRound(s: RoundState, inputs: Record<string, PlayerInput>): void`
  - `type PublicRound = Omit<RoundState, "hiddenItems"> & { warningRing: number | null }`
  - `toPublicRound(s: RoundState): PublicRound`

`tickRound` の順番（`result` が決まっていたら何もしない）:
1. `placeBombs` → 2. `stepMovement` → 3. アイテムを取る（`currentTile` にあるアイテム。bomb は `maxBombs` +1、fire は `fire` +1、speed は `speedLevel` +1、それぞれ上限 5、6、3 を超えない。取ったアイテムは消える）→ 4. `updateBombs` → 5. `elapsedMs += TICK_MS` → 6. `ringsClosed < RING_COUNT` で `elapsedMs >= ROUND_MS + ringsClosed * RING_INTERVAL_MS` のあいだ、次の周を閉じる（その周のマスを壁にし、そこのボム、アイテム、隠れたアイテム、爆風を消す）→ 7. 生きているプレーヤーの `currentTile` に爆風があるか壁なら、やられる → 8. 生きている人が1人なら `{ kind: "win" }`、0人なら `{ kind: "draw" }`、`elapsedMs >= DRAW_MS` なら `{ kind: "draw" }`

- [ ] **Step 1: テストを書く**

```ts
// rings.test.ts
it("一番外の内側が1周目、5周閉じると横3×縦1が残る", () => {
  expect([ringOf(1, 1, 15, 13), ringOf(7, 6, 15, 13), ringOf(0, 0, 15, 13)]).toEqual([1, 6, 0]);
  let left = 0; for (let y = 1; y < 12; y++) for (let x = 1; x < 14; x++) if (ringOf(x, y, 15, 13) > 5) left++;
  expect(left).toBe(3);
});
it("閉じる3秒前から点滅する周を返す", () => {
  const s = createRound(["a", "b"], () => 0.99);
  s.elapsedMs = CONFIG.ROUND_MS - CONFIG.RING_WARN_MS - CONFIG.TICK_MS; expect(warningRing(s)).toBeNull();
  s.elapsedMs = CONFIG.ROUND_MS - CONFIG.RING_WARN_MS; expect(warningRing(s)).toBe(1);
  s.ringsClosed = 5; s.elapsedMs = 170_000; expect(warningRing(s)).toBeNull();
});

// round.test.ts
const center = (s: RoundState) => { Object.assign(s.players[0], { x: 7, y: 6 }); Object.assign(s.players[1], { x: 7, y: 6 }); };
it("爆風のマスにいるとやられ、残った1人が勝つ", () => {
  const s = fromAscii(["#######", "#1.2..#", "#######"]);
  s.blasts.push({ x: 3, y: 1, remainingMs: 500 });
  tickRound(s, {});
  expect(s.players.map((p) => p.alive)).toEqual([true, false]);
  expect(s.result).toEqual({ kind: "win", winnerId: "p1" });
});
it("残った全員が同じ更新でやられたら引き分け", () => {
  const s = fromAscii(["#####", "#1.2#", "#####"]);
  s.blasts.push({ x: 1, y: 1, remainingMs: 500 }, { x: 3, y: 1, remainingMs: 500 });
  tickRound(s, {}); expect(s.result).toEqual({ kind: "draw" });
});
it("アイテムを取ると強くなり、上限を超えない", () => {
  const s = fromAscii(["#######", "#1ffbs#", "#.....#", "#2....#", "#######"]);
  s.players[0].fire = 5;
  for (let i = 0; i < 30; i++) tickRound(s, { p1: input("right") });
  expect(s.players[0]).toMatchObject({ fire: 6, maxBombs: 2, speedLevel: 1 });
  expect(s.items).toEqual([]);
});
it("2分で外側1周が壁になる", () => {
  const s = createRound(["a", "b"], () => 0.99); center(s);
  s.elapsedMs = CONFIG.ROUND_MS - CONFIG.TICK_MS; tickRound(s, {});
  expect(s.ringsClosed).toBe(1); expect(s.tiles[1 * 15 + 1]).toBe("wall"); expect(s.result).toBeNull();
});
it("閉じた周にいた人はやられる", () => {
  const s = createRound(["a", "b"], () => 0.99); Object.assign(s.players[1], { x: 7, y: 6 });
  s.elapsedMs = CONFIG.ROUND_MS - CONFIG.TICK_MS; tickRound(s, {});
  expect(s.result).toEqual({ kind: "win", winnerId: "b" });
});
it("3分たっても決まらなければ引き分け", () => {
  const s = createRound(["a", "b"], () => 0.99); center(s);
  s.elapsedMs = CONFIG.DRAW_MS - CONFIG.TICK_MS; tickRound(s, {});
  expect(s.ringsClosed).toBe(5); expect(s.result).toEqual({ kind: "draw" });
});
it("結果が決まったら、それ以上進めない", () => {
  const s = fromAscii(["#####", "#1.2#", "#####"]); s.result = { kind: "draw" };
  tickRound(s, { p1: input("right") }); expect(s.players[0].move).toBeNull();
});
it("送る状態には隠れたアイテムを入れず、点滅する周を入れる", () => {
  const s = createRound(["a", "b"], () => 0); const pub = toPublicRound(s);
  expect("hiddenItems" in pub).toBe(false); expect(pub.warningRing).toBeNull();
});
```

注: 5周閉じたあとの横3×縦1のうち、(6,6) と (8,6) は柱なので、床は (7,6) の1マスだけになる。設計書どおりにしておき、遊んでみて `RING_COUNT` を変える。

- [ ] **Step 2: 落ちることを確かめる** — Run: `npx vitest run test/game/rings.test.ts test/game/round.test.ts` / Expected: FAIL
- [ ] **Step 3: `src/game/rings.ts` と `src/game/round.ts` を書く**
- [ ] **Step 4: 通ることを確かめる** — Run: `npx vitest run test/game && npm run typecheck` / Expected: PASS
- [ ] **Step 5: コミット** — `git commit -m "feat: ラウンドの進行、アイテム、時間切れを追加"`

---

### Task 5: 3勝で優勝までの進行

**Files:**
- Create: `src/game/match.ts`
- Test: `test/game/match.test.ts`

**Interfaces:**
- Consumes: `createRound`（Task 1）、`tickRound`（Task 4）
- Produces:
  - `interface MatchState { playerIds: string[]; scores: Record<string, number>; round: RoundState; roundNo: number; phase: "playing" | "roundResult" | "finished"; resultMs: number; championId: string | null }`
  - `type MatchEvent = { type: "roundEnd"; result: RoundResult; scores: Record<string, number> } | { type: "matchEnd"; championId: string; scores: Record<string, number> }`
  - `createMatch(playerIds: string[], rng: () => number): MatchState`
  - `tickMatch(m: MatchState, inputs: Record<string, PlayerInput>, rng: () => number): MatchEvent[]`

`tickMatch`: `playing` なら `tickRound` を呼ぶ。結果が出たら、勝った人の点を1足して `roundEnd` を返し、`roundResult` にする。誰かが `MATCH_WINS` に届いたら、`roundEnd` に続けて `matchEnd` を返し、`finished` にする。`roundResult` の間はラウンドを進めず、`resultMs` に `TICK_MS` を足す。`ROUND_RESULT_MS` に届いたら、新しいラウンドを作って `roundNo` を1足し、`playing` に戻す。`finished` では何もしない。

- [ ] **Step 1: テストを書く**

```ts
const rng = () => 0.99;
const kill = (m: MatchState, id: string) => { m.round.players.find((p) => p.id === id)!.alive = false; };
const wait = (m: MatchState) => { for (let i = 0; i < CONFIG.ROUND_RESULT_MS / CONFIG.TICK_MS; i++) tickMatch(m, {}, rng); };

it("最初は全員0点で1ラウンド目", () => {
  expect(createMatch(["a", "b"], rng)).toMatchObject({ scores: { a: 0, b: 0 }, roundNo: 1, phase: "playing" });
});
it("ラウンドに勝つと1点。3秒後に次のラウンドが始まる", () => {
  const m = createMatch(["a", "b"], rng); kill(m, "b");
  expect(tickMatch(m, {}, rng)).toEqual([{ type: "roundEnd", result: { kind: "win", winnerId: "a" }, scores: { a: 1, b: 0 } }]);
  expect(m.phase).toBe("roundResult");
  wait(m);
  expect(m).toMatchObject({ phase: "playing", roundNo: 2 });
  expect(m.round.players.every((p) => p.alive)).toBe(true);
});
it("引き分けは誰にも点が入らない", () => {
  const m = createMatch(["a", "b"], rng); kill(m, "a"); kill(m, "b");
  expect(tickMatch(m, {}, rng)[0]).toMatchObject({ result: { kind: "draw" }, scores: { a: 0, b: 0 } });
});
it("先に3勝した人が優勝し、それ以上は進まない", () => {
  const m = createMatch(["a", "b"], rng); m.scores.a = 2; kill(m, "b");
  const events = tickMatch(m, {}, rng);
  expect(events[1]).toEqual({ type: "matchEnd", championId: "a", scores: { a: 3, b: 0 } });
  expect(m.phase).toBe("finished"); expect(tickMatch(m, {}, rng)).toEqual([]);
});
```

- [ ] **Step 2: 落ちることを確かめる** — Run: `npx vitest run test/game/match.test.ts` / Expected: FAIL
- [ ] **Step 3: `src/game/match.ts` を書く**
- [ ] **Step 4: 通ることを確かめる** — Run: `npx vitest run test/game && npm run typecheck` / Expected: PASS
- [ ] **Step 5: コミット** — `git commit -m "feat: 3勝で優勝までの試合の進行を追加"`

---

### Task 6: ロビーの決まり

**Files:**
- Create: `src/server/lobby.ts`
- Test: `test/server/lobby.test.ts`

**Interfaces:**
- Consumes: `CONFIG`
- Produces:
  - `interface Member { playerId: string; token: string; name: string; slot: number; joinedAt: number; waiting: boolean }`
  - `type JoinResult = { ok: true; member: Member; rejoined: boolean } | { ok: false; reason: "full" }`
  - `joinLobby(connected: Member[], reserved: Member[], req: { token: string; name: string; newPlayerId: string; now: number; matchRunning: boolean }): JoinResult`
  - `hostOf(connected: Member[]): string | null`
  - `canStart(connected: Member[], requesterId: string, matchRunning: boolean): boolean`
  - `normalizeName(raw: string): string`

決まり:
- `reserved` は、試合に出ていて今は接続が切れている人。`connected` か `reserved` に同じ `token` があれば、その人として戻す（`rejoined: true`、名前は変えない）
- `connected` と `reserved` を合わせて `MAX_PLAYERS` 人いたら満員
- 新しい人の `slot` は、`connected` と `reserved` が使っていない一番小さい番号。`waiting` は `matchRunning`
- ホストは、`connected` の中で `joinedAt` が一番早い人
- 名前は前後の空白を除き、コードポイントで6文字まで（`Array.from`）。空なら「ななし」

- [ ] **Step 1: テストを書く**

```ts
const m = (slot: number, joinedAt = slot, token = `t${slot}`): Member => ({ playerId: `p${slot}`, token, name: "x", slot, joinedAt, waiting: false });
const req = (token: string, matchRunning = false) => ({ token, name: "たろう", newPlayerId: "new", now: 100, matchRunning });

it("入った順に、空いている一番小さい色を割り当てる", () => {
  expect(joinLobby([], [], req("a"))).toEqual({ ok: true, rejoined: false, member: { playerId: "new", token: "a", name: "たろう", slot: 0, joinedAt: 100, waiting: false } });
  expect(joinLobby([m(0), m(2)], [], req("a"))).toMatchObject({ member: { slot: 1 } });
});
it("4人いたら5人目は入れない。切れている試合の参加者も数える", () => {
  expect(joinLobby([m(0), m(1), m(2), m(3)], [], req("a"))).toEqual({ ok: false, reason: "full" });
  expect(joinLobby([m(0), m(1), m(2)], [m(3)], req("a"))).toEqual({ ok: false, reason: "full" });
});
it("同じ合言葉なら同じ人として戻る", () => {
  expect(joinLobby([m(0)], [m(1)], req("t1"))).toEqual({ ok: true, rejoined: true, member: m(1) });
  expect(joinLobby([m(0)], [], req("t0"))).toMatchObject({ rejoined: true, member: { playerId: "p0" } });
});
it("試合中に入った人は待つ", () => {
  expect(joinLobby([m(0), m(1)], [], req("a", true))).toMatchObject({ member: { waiting: true } });
});
it("ホストは一番早く入った人。抜けたら次の人", () => {
  expect(hostOf([m(1, 5), m(0, 9)])).toBe("p1");
  expect(hostOf([m(0, 9)])).toBe("p0");
  expect(hostOf([])).toBeNull();
});
it("スタートできるのは、試合中でなく2人以上いて、ホストが押したときだけ", () => {
  expect(canStart([m(0), m(1)], "p0", false)).toBe(true);
  expect(canStart([m(0), m(1)], "p1", false)).toBe(false);
  expect(canStart([m(0)], "p0", false)).toBe(false);
  expect(canStart([m(0), m(1)], "p0", true)).toBe(false);
});
it("名前は前後の空白を除き6文字まで、空なら「ななし」", () => {
  expect(normalizeName("  たろう  ")).toBe("たろう");
  expect(normalizeName("あいうえおかき")).toBe("あいうえおか");
  expect(normalizeName("🍙🍙🍙🍙🍙🍙🍙")).toBe("🍙🍙🍙🍙🍙🍙");
  expect(normalizeName("   ")).toBe("ななし");
});
```

- [ ] **Step 2: 落ちることを確かめる** — Run: `npx vitest run test/server/lobby.test.ts` / Expected: FAIL
- [ ] **Step 3: `src/server/lobby.ts` を書く**
- [ ] **Step 4: 通ることを確かめる** — Run: `npx vitest run test && npm run typecheck` / Expected: PASS
- [ ] **Step 5: コミット** — `git commit -m "feat: ロビーの決まり（参加、満員、ホスト、名前）を追加"`

---

### Task 7: 部屋サーバーと Worker の入口

**Files:**
- Create: `src/shared/protocol.ts`, `src/server/env.ts`, `src/server/room.ts`, `test/env.d.ts`, `public/index.html`（仮。Task 8 で書き直す）
- Modify: `src/server/index.ts`, `wrangler.jsonc`
- Test: `test/server/helpers.ts`, `test/server/room.test.ts`

**Interfaces:**
- Consumes: `createMatch`、`tickMatch`（Task 5）、`toPublicRound`（Task 4）、`joinLobby`、`hostOf`、`canStart`、`normalizeName`（Task 6）、`mulberry32`（Task 1）
- Produces:
  - `type ClientMessage = { t: "join"; token: string; name: string } | { t: "input"; dir: Dir | null } | { t: "bomb" } | { t: "start" }`
  - `interface LobbyMember { playerId: string; name: string; slot: number; connected: boolean; waiting: boolean }`
  - `type ServerMessage = { t: "welcome"; playerId: string } | { t: "lobby"; code: string; hostId: string | null; members: LobbyMember[]; playing: boolean } | { t: "state"; round: PublicRound; scores: Record<string, number>; phase: MatchState["phase"] } | { t: "roundEnd"; result: RoundResult; scores: Record<string, number> } | { t: "matchEnd"; championId: string; scores: Record<string, number> } | { t: "error"; reason: "full" | "bad_message" }`
  - HTTP: `POST /api/rooms` → 201 `{ code: string }`（4桁、先頭の0を含む）。`GET /api/rooms/:code` → 部屋に入っている人がいれば 200 `{ exists: true }`、いなければ 404 `{ error: "not_found" }`。`GET /api/rooms/:code/ws`（`?create=1` は作った人だけ）→ 101。部屋に誰もいなくて `create` がなければ 404 `{ error: "not_found" }`
  - 部屋番号が4桁の数字でなければ、どの API も 404
  - `class Room extends DurableObject<Env>` に、テスト用の `isTicking(): boolean`
  - `interface Env { ROOM: DurableObjectNamespace<Room>; ASSETS: Fetcher }`

`wrangler.jsonc` に足すもの:

```jsonc
"assets": { "directory": "./public", "binding": "ASSETS", "not_found_handling": "single-page-application", "run_worker_first": ["/api/*"] },
"durable_objects": { "bindings": [{ "name": "ROOM", "class_name": "Room" }] },
"migrations": [{ "tag": "v1", "new_sqlite_classes": ["Room"] }]
```

部屋サーバーの決まり:
- 接続ごとの attachment は `{ code: string; member: Member | null }`。`connected` は `ctx.getWebSockets()` の attachment から作る（休止から起きても作り直せる）
- 部屋を作るとき、Worker は4桁の番号を選んで `/claim` を尋ねる。`ctx.getWebSockets().length === 0` なら空き。10回選んでも空きがなければ 503
- `join`: 名前を `normalizeName` し、`joinLobby` を呼ぶ。満員なら `error: full` を送って閉じる。同じ `token` の古い接続があれば、コード 4000 で閉じる。入れたら `welcome` を送り、全員に `lobby` を送る
- `start`: `canStart` なら、つながっている全員の `waiting` を false にして参加者にし、`createMatch` と `setInterval(tick, TICK_MS)` を始める
- `input` と `bomb`: 参加者の入力として覚える。`bomb` は次の更新で1回だけ使う。向きは `input` が来るまで押したままとみなす
- 更新ごとに、参加者へ `state` を送る。`tickMatch` の出来事は `roundEnd`、`matchEnd` として全員に送る。`matchEnd` のあとは繰り返しを止め、ロビーに戻し、`lobby` を送る
- 接続が切れたら、その人の入力を `{ dir: null, bomb: false }` にする。参加者がつながっていなければ試合をやめる。誰もいなければ、状態をすべて消す
- 待っている人には `state` を送らない
- JSON として読めないメッセージや知らない種類には `error: bad_message` を返し、接続は切らない
- 閉じるときの処理は、公式ドキュメント「WebSocket Hibernation」の例に合わせる（https://developers.cloudflare.com/durable-objects/best-practices/websockets/ ）

- [ ] **Step 1: テスト用の道具を書く**

`test/server/helpers.ts` の `openSocket(code: string, opts?: { create?: boolean })` は、`SELF.fetch("https://bom.test/api/rooms/${code}/ws" + (create ? "?create=1" : ""), { headers: { Upgrade: "websocket" } })` で接続し、`ws.accept()` する。受け取ったメッセージを配列にため、`next(pred: (m: ServerMessage) => boolean, timeoutMs = 2000): Promise<ServerMessage>` と `closed(): Promise<{ code: number }>` を返す。`send(m: ClientMessage)` もつける。テストごとに違う部屋番号を使う。

- [ ] **Step 2: テストを書く**

```ts
it("部屋を作ると4桁の番号が返る", async () => {
  const res = await SELF.fetch("https://bom.test/api/rooms", { method: "POST" });
  expect(res.status).toBe(201); expect((await res.json<{ code: string }>()).code).toMatch(/^\d{4}$/);
});
it("知らない API は 404", async () => { expect((await SELF.fetch("https://bom.test/api/nothing")).status).toBe(404); });
it("作った人は入れて、ホストになる", async () => {
  const a = await openSocket("1001", { create: true }); a.send({ t: "join", token: "ta", name: "たろう" });
  const w = await a.next((m) => m.t === "welcome");
  const l = await a.next((m) => m.t === "lobby");
  expect(l).toMatchObject({ code: "1001", hostId: (w as any).playerId, members: [{ name: "たろう", slot: 0, connected: true }] });
});
it("誰もいない部屋に、作る印なしでは入れない", async () => {
  const res = await SELF.fetch("https://bom.test/api/rooms/1002/ws", { headers: { Upgrade: "websocket" } });
  expect(res.status).toBe(404);
  expect((await SELF.fetch("https://bom.test/api/rooms/1002")).status).toBe(404);
  expect((await SELF.fetch("https://bom.test/api/rooms/12ab")).status).toBe(404);
});
it("人がいる部屋は、あると答える", async () => {
  const a = await openSocket("1012", { create: true }); a.send({ t: "join", token: "ta", name: "たろう" });
  await a.next((m) => m.t === "lobby");
  const res = await SELF.fetch("https://bom.test/api/rooms/1012");
  expect(res.status).toBe(200); expect(await res.json()).toEqual({ exists: true });
});
it("5人目は満員で断られる", async () => {
  const code = "1003"; const all = [await openSocket(code, { create: true })];
  for (let i = 1; i < 5; i++) all.push(await openSocket(code));
  all.forEach((s, i) => s.send({ t: "join", token: `t${i}`, name: `p${i}` }));
  expect(await all[4].next((m) => m.t === "error")).toEqual({ t: "error", reason: "full" });
});
it("ホスト以外のスタートは無視し、ホストが押すと状態が届き始める", async () => { /* 2人入れる → 2人目が start → 300ms 待って state が来ていない → 1人目が start → state が来る */ });
it("右を押すと自分のキャラが右へ進む", async () => { /* start 後に input right → state で自分の move.dir が "right" か x が増える */ });
it("同じ合言葉で入り直すと、古い接続はコード4000で閉じ、同じキャラで続く", async () => { /* Review Focus 2 */ });
it("試合中に切れた人は、同じ合言葉で同じキャラに戻る", async () => { /* close → 再接続 → welcome の playerId が同じ、lobby の connected が true */ });
it("試合中にホストが切れると次の人がホストになり、状態は届き続ける", async () => { /* Review Focus 4 */ });
it("全員が抜けると、試合の繰り返しが止まる", async () => {
  /* Review Focus 3: 2人で start → 2人とも close → runInDurableObject(env.ROOM.get(env.ROOM.idFromName(code)), (room) => expect(room.isTicking()).toBe(false)) */
});
it("読めないメッセージには bad_message を返し、接続は続く", async () => { /* "{" を送る → error bad_message → そのあと join できる */ });
it("試合中に入った人は待ちになり、状態は届かない", async () => { /* lobby の waiting が true、300ms の間 state が来ない */ });
```

（コメントだけのテストは、コメントの手順と確かめる中身のとおりに書く）

- [ ] **Step 3: 落ちることを確かめる** — Run: `npx vitest run test/server/room.test.ts` / Expected: FAIL
- [ ] **Step 4: `src/shared/protocol.ts`、`src/server/env.ts`、`src/server/room.ts`、`src/server/index.ts` を書き、`wrangler.jsonc` に上の設定を足す**

`test/env.d.ts` で `Cloudflare.Env` に `ROOM` を足し、テストから `env.ROOM` を型つきで使えるようにする。乱数の種は `crypto.getRandomValues` で作る。

- [ ] **Step 5: 通ることを確かめる** — Run: `npm test && npm run typecheck` / Expected: すべて PASS
- [ ] **Step 6: コミット** — `git commit -m "feat: 部屋サーバーと Worker の入口を追加"`

---

### Task 8: 画面の流れと通信

**Files:**
- Create: `tsconfig.client.json`, `src/client/text.ts`, `src/client/net.ts`, `src/client/screens.ts`, `src/client/main.ts`, `public/style.css`
- Modify: `public/index.html`, `package.json`
- Test: `test/client/text.test.ts`

**Interfaces:**
- Consumes: `ClientMessage`、`ServerMessage`、`LobbyMember`（Task 7）、`CONFIG`、`SLOT_NAMES`
- Produces:
  - `TEXT`（下の文言）
  - `formatTime(ms: number): string`（秒は切り上げ。`"1:23"` の形）
  - `hudTimer(elapsedMs: number): string`（`ROUND_MS` より前は残り時間、そのあとは `TEXT.wall`）
  - `roundResultText(result: RoundResult, names: Record<string, string>): string`、`championText(name: string): string`
  - `parseRoomPath(path: string): string | null`（`/r/0123` → `"0123"`）
  - `backoffMs(attempt: number): number`（1000、2000、4000、以後 5000）
  - `connectRoom(opts: { code: string; create: boolean; name: string; onMessage: (m: ServerMessage) => void; onStatus: (s: "open" | "retrying" | "not_found" | "offline") => void }): { send(m: ClientMessage): void; close(): void }`

文言（設計書のとおり。足したものは「へやに もどる」「その ばんごうの へやは ありません」「なまえ」「へやの ばんごう」）:

```ts
export const TEXT = {
  create: "へやを つくる", join: "へやに はいる", start: "スタート", namePrompt: "なまえ", codePrompt: "へやの ばんごう",
  full: "へやが いっぱいです", notFound: "その ばんごうの へやは ありません", waiting: "つぎの しあいから さんか",
  portrait: "たてむきに してね", self: "じぶん", out: "やられた！", draw: "ひきわけ", wall: "かべが せまる！",
  offline: "いまは つながりません。あとで ためしてね", back: "へやに もどる",
} as const;
```

画面の決まり:
- トップ:「へやを つくる」「へやに はいる」。`/r/1234` で開いたら、番号が入った状態で名前の画面に進む
- 名前の画面: 前に使った名前を `localStorage` の `bom-battle:name` から入れておく
- ロビー: 部屋番号、`https://（今のアドレス）/r/（番号）` の QR コード（`qrcode` の `toCanvas`）、参加者（色の名前と名前、切れている人は薄く、待っている人に `TEXT.waiting`）、ホストにだけ「スタート」（2人未満なら押せない）
- 合言葉は `crypto.getRandomValues` で16バイトを作って16進の文字にし、`localStorage` の `bom-battle:token:（番号）` に保存する（`crypto.randomUUID()` は http のページで使えず、家の Wi-Fi で試すときに困るため）
- ブラウザの WebSocket は、失敗したときの HTTP の状態コードを受け取れない。そこで、部屋に入る前（作った人以外）と、つなぎ直しに失敗するたびに `GET /api/rooms/:code` を尋ねる。404 なら `TEXT.notFound` を出してトップへ戻す
- つなぎ直しは `backoffMs` の間隔で続ける。5回続けて失敗したら `TEXT.offline` を出す。部屋を作る API が失敗したときも `TEXT.offline` を出す（無料枠を使い切った日はここで失敗する）
- ゲーム画面はこのタスクでは、上の勝ち数と残り時間（`hudTimer`）だけを出す。盤面は Task 9
- ラウンドの結果は `roundResultText`、試合の結果は `championText` と勝ち数の一覧と「へやに もどる」を出す。ホストが次の試合を始めたら、結果の画面からでもゲーム画面に切り替える
- 横向きでは `TEXT.portrait` を全面に出す（CSS の `orientation: landscape`）

- [ ] **Step 1: 表示用の関数のテストを書く**

```ts
it("残り時間は秒を切り上げて分:秒で出す", () => {
  expect([formatTime(83_000), formatTime(5_500), formatTime(0)]).toEqual(["1:23", "0:06", "0:00"]);
});
it("2分を過ぎたら「かべが せまる！」", () => {
  expect(hudTimer(37_000)).toBe("1:23"); expect(hudTimer(120_000)).toBe("かべが せまる！");
});
it("結果の文", () => {
  expect(roundResultText({ kind: "win", winnerId: "a" }, { a: "たろう" })).toBe("たろう の かち！");
  expect(roundResultText({ kind: "draw" }, {})).toBe("ひきわけ");
  expect(championText("はなこ")).toBe("ゆうしょう はなこ");
});
it("参加用のアドレスから部屋番号を読む", () => {
  expect([parseRoomPath("/r/0123"), parseRoomPath("/r/12"), parseRoomPath("/")]).toEqual(["0123", null, null]);
});
it("つなぎ直しの間隔は 1、2、4、5 秒", () => { expect([0, 1, 2, 3, 9].map(backoffMs)).toEqual([1000, 2000, 4000, 5000, 5000]); });
```

- [ ] **Step 2: 落ちることを確かめる** — Run: `npx vitest run test/client/text.test.ts` / Expected: FAIL
- [ ] **Step 3: `src/client/text.ts` を書き、通ることを確かめる** — Run: `npx vitest run test/client` / Expected: PASS
- [ ] **Step 4: 画面と通信を書く**

`npm install -D qrcode@1.5.4 @types/qrcode`。`tsconfig.client.json` は lib に `DOM` を入れ、`include` を `["src/client/**/*", "src/shared/**/*", "src/game/**/*"]` にする。scripts に足す:

```json
"build:client": "esbuild src/client/main.ts --bundle --format=esm --target=es2022 --outfile=public/app.js",
"dev": "npm run build:client && wrangler dev --ip 0.0.0.0",
"typecheck": "tsc --noEmit && tsc --noEmit -p tsconfig.client.json"
```

`public/index.html` の viewport は `width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover`。`public/style.css` に `touch-action: none`、`user-select: none`、`-webkit-user-select: none`、`-webkit-touch-callout: none`、`overscroll-behavior: none` を入れる。

- [ ] **Step 5: PC のブラウザで流れを確かめる**

Run: `npm run dev` のあと、ブラウザで `http://localhost:8787` を2つのタブで開く
Expected: 1つ目で部屋を作り、2つ目で番号を入れて入れる。ロビーに2人が出て、ホストのタブだけ「スタート」が押せる。押すと両方のタブで残り時間が減り始める。間違った番号では「その ばんごうの へやは ありません」が出る。`/r/（番号）` を開くと、番号が入った状態で名前の画面になる

- [ ] **Step 6: 全体のテストと型を確かめる** — Run: `npm test && npm run typecheck` / Expected: PASS
- [ ] **Step 7: コミット** — `git commit -m "feat: トップ、ロビー、結果の画面と通信を追加"`

---

### Task 9: 盤面の描画と操作

**Files:**
- Create: `src/client/dpad.ts`, `src/client/render.ts`, `src/client/controls.ts`
- Modify: `src/client/main.ts`, `src/client/screens.ts`, `public/style.css`
- Test: `test/client/dpad.test.ts`

**Interfaces:**
- Consumes: `PublicRound`（Task 4）、`moveMs`、`DIR_DELTA`（Task 2）、`ringOf`（Task 4）、`connectRoom` の `send`（Task 8）、`TEXT`
- Produces:
  - `dirFromVector(dx: number, dy: number, deadZonePx: number): Dir | null`（中心からの距離が `deadZonePx` 未満なら null。`|dx| >= |dy|` なら左右、そうでなければ上下）
  - `playerDrawPos(p: Player): { x: number; y: number }`（`x + dx * progressMs / moveMs(speedLevel)`）
  - `drawRound(ctx: CanvasRenderingContext2D, round: PublicRound, selfId: string, tilePx: number, nowMs: number): void`
  - `attachControls(opts: { dpad: HTMLElement; bombButton: HTMLElement; onDir: (d: Dir | null) => void; onBomb: () => void }): () => void`（外す関数を返す）

決まり:
- 盤面は画面の幅いっぱいに描く（1マスの大きさは `Math.floor(幅 / 15)`）
- 描くもの: 壁、柱、ブロック、ボム、爆風、アイテム（ボム、ほのお、くつが見分けられる形と色）、キャラ（丸い体に目、色は slot ごと）、自分のキャラの上に `TEXT.self`、`warningRing` の周のマスの点滅
- 自分がやられたら `TEXT.out` を出し、盤面は見せ続ける
- 十字キーは幅160px以上、ボムボタンは直径96px以上。十字キーは `pointerdown`、`pointermove`、`pointerup`、`pointercancel` を `pointerId` ごとに扱い、`setPointerCapture` する。十字キーを押したままボムボタンを押せるようにする
- `onDir` は向きが変わったときだけ呼ぶ（無料枠のリクエストを減らすため）
- PC 用に、矢印キーで向き、スペースキーでボム
- 試合が始まったら `navigator.wakeLock?.request("screen")` を呼ぶ。画面に戻ったとき（`visibilitychange`）にもう一度呼ぶ。使えなければ何もしない

- [ ] **Step 1: テストを書く**

```ts
it("十字キーは触った位置の向きを返し、真ん中は止まる", () => {
  expect([dirFromVector(30, 5, 12), dirFromVector(-3, -40, 12), dirFromVector(0, 20, 12), dirFromVector(-20, 20, 12), dirFromVector(5, 5, 12)])
    .toEqual(["right", "up", "down", "left", null]);
});
it("動いている途中のキャラは、進んだ割合の位置に描く", () => {
  const p = { x: 2, y: 3, move: { dir: "right", progressMs: 125 }, speedLevel: 0 } as Player;
  expect(playerDrawPos(p)).toEqual({ x: 2.5, y: 3 });
  expect(playerDrawPos({ ...p, move: null })).toEqual({ x: 2, y: 3 });
});
```

- [ ] **Step 2: 落ちることを確かめる** — Run: `npx vitest run test/client/dpad.test.ts` / Expected: FAIL
- [ ] **Step 3: `src/client/dpad.ts` を書き、通ることを確かめる** — Run: `npx vitest run test/client` / Expected: PASS
- [ ] **Step 4: 描画と操作を書く**（`render.ts`、`controls.ts`、`main.ts` と `screens.ts` のゲーム画面）
- [ ] **Step 5: PC で遊べることを確かめる**

Run: `npm run dev`、2つのタブで部屋に入ってスタート
Expected: 矢印キーとスペースで動いてボムを置ける。爆風でブロックが壊れ、アイテムが出て取れる。相手のタブにも同じ盤面が出る。片方がやられると、もう片方に「の かち！」が出る

- [ ] **Step 6: 家の Wi-Fi で、実際のスマホで確かめる（設計書11章の区切り）**

Run: `npm run dev` のあと、PC の Wi-Fi のアドレスを調べ（Mac は「システム設定」→「Wi-Fi」→ つないでいる Wi-Fi の「詳細」）、スマホのブラウザで `http://（アドレス）:8787` を開く
Expected: 次の一覧をすべて確かめ、結果をユーザーに伝える。操作がもたつくなら、自分のキャラだけ先に動かして見せるしくみを足すかをユーザーに尋ねる（設計書12章）
- iPhone と Android で、十字キーを押したままボムボタンが押せる
- ダブルタップで拡大しない。長押しでメニューが出ない。引っぱっても再読み込みしない
- 横向きにすると「たてむきに してね」が出る
- 画面を消してから戻ると、同じキャラで続けられる
- 小学生の家族が、説明なしで動かしてボムを置ける

- [ ] **Step 7: 全体のテストと型を確かめる** — Run: `npm test && npm run typecheck` / Expected: PASS
- [ ] **Step 8: コミット** — `git commit -m "feat: 盤面の描画とスマホの操作を追加"`

---

### Task 10: 公開と README

**Files:**
- Create: `README.md`
- Modify: `wrangler.jsonc`, `package.json`
- Test: `~/.claude/test_result/41187ed0_bom-battle_test_cases.md`, `~/.claude/test_result/41187ed0_bom-battle_test_result.txt`

**Interfaces:**
- Consumes: Task 1〜9 のすべて

- [ ] **Step 1: README を書く**

画面の操作の段階まで書く（ユーザーの決まり）。見出しは次のとおり。

1. これは何か（家族2〜4人がスマホで遊ぶボム対戦ゲーム。費用0円）
2. あそびかた（部屋を作る、QR で入る、スタート、ルール、勝ち負け）
3. 公開のしかた
   1. 新しい Cloudflare アカウントを作る（oizumi-clovers とは別のメールアドレスで、https://dash.cloudflare.com/sign-up から。メールの確認まで）
   2. アカウント ID を調べる（ダッシュボードのどこに出るかを、画面で確かめて書く）
   3. このフォルダだけ新しいアカウントでログインする: `npx wrangler auth create bom-battle`（ブラウザが開いたら新しいアカウントでログイン）→ `npx wrangler auth activate bom-battle` → `npx wrangler whoami` で新しいアカウントが出ることを確かめる。これは Wrangler の「認証プロファイル」で、ベータ版（https://developers.cloudflare.com/workers/wrangler/profiles/ ）。oizumi-clovers のフォルダは今のログインのまま
   4. `wrangler.jsonc` の `account_id` にアカウント ID を書く（違うアカウントでログインしていたら公開に失敗し、ほかのアカウントには公開されない。同じページの「Account selection」）
   5. `npm run deploy`。初めてのときに workers.dev のサブドメインを決めるよう聞かれたら、家族に見せてよい名前にする
   6. 出てきたアドレスをスマホで開く
4. 手元で試す（`npm run dev`、同じ Wi-Fi のスマホから開く）
5. 困ったとき（`CLOUDFLARE_API_TOKEN` が設定されているとプロファイルより優先される。プロファイルの命令が使えないときは `npx wrangler logout` → `npx wrangler login` で切り替える。「いまは つながりません」が出たら、その日の無料枠を使い切った可能性があり、日本時間の朝9時に戻る）

- [ ] **Step 2: scripts に `"deploy": "npm run build:client && wrangler deploy"` を足し、ユーザーに README の 3 の手順を進めてもらう**

アカウントの作成とログインはユーザーが自分でする。終わったら、ユーザーから聞いたアカウント ID を `wrangler.jsonc` の `account_id` に書く。

- [ ] **Step 3: 公開して、実際のスマホで確かめる**

Run: `npm run deploy`（ユーザーの許可を得てから）
Expected: `https://bom-battle.（サブドメイン）.workers.dev` が出る。スマホで開き、Task 9 Step 6 の一覧と、QR コードで入れることを確かめる。試合中に画面が消えないことも確かめる（HTTPS でないと Screen Wake Lock が動かないため、ここで初めて確かめられる）

- [ ] **Step 4: テストの内容と結果を保存する**

Run: `npm test 2>&1 | tee ~/.claude/test_result/41187ed0_bom-battle_test_result.txt`
Expected: すべて PASS。テストの名前の一覧と、手で確かめた一覧とその結果を `~/.claude/test_result/41187ed0_bom-battle_test_cases.md` に書く

- [ ] **Step 5: コミット** — `git commit -m "docs: 公開手順と遊び方の README を追加"`（`README.md`、`wrangler.jsonc`、`package.json`）
