# ボムバトル 操作・アイテムの絵・音の改善 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** スマホで「なぞって歩く、タップでボム」の操作にし、アイテムを絵にし、BGM と効果音を全員のスマホで鳴らし、その音をあとで自分の mp3 に差し替えられるようにする。

**Architecture:** 画面側（`src/client`、`public`）だけを変える。サーバー、ゲームのルール、通信の形は変えない。判定のロジック（指の動き、アイテムの絵、音を鳴らす場面、曲のデータ、音の鳴らし方）は DOM を使わない小さなファイルに分け、テストで確かめる。音はファイルを使わず Web Audio API でその場で作る。

**Tech Stack:** TypeScript、Canvas 2D、Web Audio API、Pointer Events、vitest（@cloudflare/vitest-plugin）、esbuild

**Spec:** `docs/superpowers/specs/2027-01-01-ux-improvements-design.md`（元の設計は `docs/superpowers/specs/2026-12-31-bom-battle-design.md`）

## Global Constraints

- `src/server`、`src/game`、`src/shared` は変えない（サーバー、ルール、通信の形は今のまま）
- 音と絵のファイルは同梱しない。絵は Canvas の図形、音は Web Audio API で作る。ユーザーが `public/sounds/` に置いた mp3 だけは使う（Task 5）
- 曲と絵は、このゲームのために作るオリジナル。既にあるゲームの曲や絵に似せない
- 画面の文言はすべて `src/client/text.ts` の `TEXT` に置き、ひらがなを中心にする
- テストから読み込むファイルは DOM の型を使わない（テストは DOM の型のない設定で型チェックされるため）: `gesture.ts`、`icons.ts`、`sound-events.ts`、`music.ts`、`audio.ts`、`sound-files.ts`
- サーバーへは、向きが変わったときだけ送る（無料枠のため。今と同じ）
- 各タスクの終わりに `npm test`、`npm run typecheck`、`npm run build:client` がすべて通る
- コミットは Claude が行い、署名を付けない。プッシュはしない
- テストの内容と結果は `~/.claude/test_result/41187ed0_bom-battle_ux_test_cases.md` と `41187ed0_bom-battle_ux_test_result.txt` に保存する（ユーザーの決まり）

## Review Focus

1. 指を置いたまま画面が切り替わる（ラウンドの結果、優勝の画面）→ キャラは止まり、ボムは置かれない（Task 1 の `reset` のテスト）
2. 4人のボムが同じ瞬間に爆発する → 爆発の音は1回だけ（Task 3）
3. つなぎ直した直後の最初の状態 → 前の状態と比べず、音をまとめて鳴らさない（Task 3 の「前の状態がない」テスト、Task 4 でつなぎ直したら前の状態を捨てる）
4. 音を消したスマホ → 効果音も BGM も短い曲も鳴らない。鳴っている BGM も止まる（Task 4）
5. ページを開いてまだ画面に触っていない → 音を作らず、エラーにもならない（Task 4）
6. 差し替えの音の一覧がない、一覧にあるファイルが読めない（壊れている、mp3 でない）→ 作った音を鳴らし、エラーにならない（Task 5）

---

### Task 1: なぞって歩き、タップでボムを置く操作

**Files:**
- Create: `src/client/gesture.ts`
- Modify: `src/client/controls.ts`、`src/client/main.ts`、`src/client/text.ts`、`public/index.html`、`public/style.css`、`README.md`
- Test: `test/client/gesture.test.ts`

**Interfaces:**
- Consumes: `dirFromVector(dx, dy, deadZonePx): Dir | null`（`src/client/dpad.ts`）
- Produces:
  - `export type GestureOut = { dir?: Dir | null; bomb?: true }`（`dir` は向きが変わったときだけ入る）
  - `export function createGesture(opts: { deadZonePx: number; followPx: number }): { down(id: number, x: number, y: number): GestureOut; move(id: number, x: number, y: number): GestureOut; up(id: number): GestureOut; cancel(id: number): GestureOut; reset(): GestureOut; origin(): { x: number; y: number } | null }`
  - `export const GESTURE = { DEAD_ZONE_RATE: 0.04, MIN_DEAD_ZONE_PX: 12, FOLLOW_RATE: 3 }`（はじいたと見なす距離 = max(12, なぞる場所の幅 × 0.04)、起点を引き寄せる距離 = その3倍。スマホで試して変えるのはここだけ）
  - `attachControls(opts: { pad: HTMLElement; marker: HTMLElement; onDir(d: Dir | null): void; onBomb(): void }): { detach(): void; reset(): void }`

- [ ] **Step 1: Write the failing test** `test/client/gesture.test.ts`（各テストの前に `g = createGesture({ deadZonePx: 12, followPx: 36 })` で作り直す）

```ts
it("動かさずに離すとボムを置き、向きは送らない", () => {
  expect(g.down(1, 100, 100)).toEqual({});
  expect(g.up(1)).toEqual({ bomb: true });
});
it("距離より小さい揺れでは歩かず、離すとボムを置く", () => {
  g.down(1, 100, 100);
  expect(g.move(1, 106, 104)).toEqual({});
  expect(g.up(1)).toEqual({ bomb: true });
});
it("距離を超えて動かすと歩き、離すと止まる。ボムは置かない", () => {
  g.down(1, 100, 100);
  expect(g.move(1, 130, 105)).toEqual({ dir: "right" });
  expect(g.move(1, 140, 106)).toEqual({});
  expect(g.up(1)).toEqual({ dir: null });
});
it("起点は指の方へ引き寄せられ、逆向きにすぐ変えられる", () => {
  g.down(1, 100, 100);
  g.move(1, 200, 100); // 起点は (164, 100) まで引き寄せられる
  expect(g.move(1, 150, 100)).toEqual({ dir: "left" });
});
it("歩いている間に別の指が触れたら、その瞬間にボムを置き、歩きは続く", () => {
  g.down(1, 100, 100);
  g.move(1, 130, 100);
  expect(g.down(2, 300, 300)).toEqual({ bomb: true });
  expect(g.up(2)).toEqual({});
  expect(g.up(1)).toEqual({ dir: null });
});
it("中断されたときは止まるだけで、ボムは置かない", () => {
  g.down(1, 100, 100);
  expect(g.cancel(1)).toEqual({});
  g.down(3, 100, 100);
  g.move(3, 100, 140);
  expect(g.cancel(3)).toEqual({ dir: null });
});
it("画面が切り替わったら（reset）、止まってボムは置かない", () => {
  g.down(1, 100, 100);
  g.move(1, 100, 60);
  expect(g.reset()).toEqual({ dir: null });
  expect(g.up(1)).toEqual({});
  expect(g.origin()).toBeNull();
});
it("最初の指を離したあとに触れた指が、次の最初の指になる", () => {
  g.down(1, 100, 100);
  g.up(1);
  expect(g.down(2, 50, 50)).toEqual({});
  expect(g.origin()).toEqual({ x: 50, y: 50 });
  expect(g.move(2, 50, 90)).toEqual({ dir: "down" });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/client/gesture.test.ts`
Expected: FAIL（`src/client/gesture` が見つからない）

- [ ] **Step 3: Implement `createGesture` in `src/client/gesture.ts`**

起点から指までが `followPx` を超えたら、起点を指へ向かう直線の上で、指から `followPx` の位置へ動かす。向きは `dirFromVector(指 - 起点, deadZonePx)`。一度でも距離を超えた指は、離してもボムにしない。

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/client/gesture.test.ts`
Expected: PASS（8件）

- [ ] **Step 5: つなぐ**

- `public/index.html`: `#controls` の中身（`#dpad` と `#btn-bomb`）を `<div id="pad"><p class="pad-hint" data-text="padHint"></p><div id="pad-marker" hidden></div></div>` に替える
- `TEXT.padHint = "なぞって うごく ・ タップで ボム"` を足す。使われなくなった `TEXT.bomb` を消す
- `public/style.css`: 十字キーとボムボタンの指定を消し、`#pad`（残りの高さいっぱい、角丸、薄い背景）、`.pad-hint`（真ん中に薄い文字）、`#pad-marker`（直径56px 程度の半透明の丸、指の起点に置く）を足す
- `controls.ts`: `#pad` の pointerdown/move/up/cancel を `createGesture` に渡し、出てきた `dir` を `onDir`、`bomb` を `onBomb` へ。pointerdown で `setPointerCapture`。起点があれば `#pad-marker` をそこに出す。キーボードの処理は今のまま。戻り値を `{ detach, reset }` にする
- `main.ts`: `attachControls({ pad: $("pad"), marker: $("pad-marker"), ... })`。ゲーム画面から離れるとき（roundEnd、matchEnd、ロビーへ戻る、トップへ戻る）に `controls.reset()` を呼ぶ
- `README.md`: 「ルール」の操作の説明を「下の広い場所を指でなぞった方へ歩き、指を離すと止まる。動かさずにタップするとボム。歩きながらボムを置くときは、別の指でタップ」に直す

- [ ] **Step 6: 全体を確かめる**

Run: `npm test && npm run typecheck && npm run build:client`
Expected: すべて通る

- [ ] **Step 7: Commit**

```bash
git add src/client/gesture.ts src/client/controls.ts src/client/main.ts src/client/text.ts public/index.html public/style.css README.md test/client/gesture.test.ts
git commit -m "feat: なぞって歩き、タップでボムを置く操作にする"
```

### Task 2: アイテムを絵で描く

**Files:**
- Create: `src/client/icons.ts`
- Modify: `src/client/render.ts`、`README.md`
- Test: `test/client/icons.test.ts`

**Interfaces:**
- Produces:
  - `export interface Pen`（DOM を使わない。`fillStyle: unknown; strokeStyle: unknown; lineWidth: number; lineCap: unknown; lineJoin: unknown;` と、描くのに使うメソッド `beginPath`、`closePath`、`moveTo`、`lineTo`、`arc`、`arcTo`、`quadraticCurveTo`、`fill`、`stroke`、`fillRect`。`CanvasRenderingContext2D` をそのまま渡せる形）
  - `export function drawItemIcon(pen: Pen, px: number, py: number, t: number, kind: ItemKind): void`（色つきの角丸の四角と絵を描く）
- render.ts の `drawItem` は `drawItemIcon(ctx, ...)` を呼ぶだけにし、`ITEM_LOOK` の文字を消す

- [ ] **Step 1: Write the failing test** `test/client/icons.test.ts`

呼ばれたメソッドと引数を記録する `Pen` を作るヘルパーを、テストの中に置く（数値は小数第1位で丸める）。

```ts
it("3つのアイテムは、それぞれ違う絵になる", () => {
  const [a, b, c] = (["bomb", "fire", "speed"] as const).map((k) => record((p) => drawItemIcon(p, 0, 0, 32, k)));
  expect(new Set([a.join("|"), b.join("|"), c.join("|")]).size).toBe(3);
});
it("絵は、そのマスの中に収まる", () => {
  for (const k of ["bomb", "fire", "speed"] as const) {
    for (const [x, y, r = 0] of points(record((p) => drawItemIcon(p, 64, 32, 32, k)))) {
      expect(x - r).toBeGreaterThanOrEqual(64);
      expect(x + r).toBeLessThanOrEqual(96);
      expect(y - r).toBeGreaterThanOrEqual(32);
      expect(y + r).toBeLessThanOrEqual(64);
    }
  }
});
```

`points` は `moveTo`、`lineTo`、`arcTo`、`quadraticCurveTo`、`fillRect` の座標と、`arc` の中心と半径を取り出す。

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/client/icons.test.ts`
Expected: FAIL（`src/client/icons` が見つからない）

- [ ] **Step 3: Implement `drawItemIcon` in `src/client/icons.ts`**

背景の色は今の `ITEM_LOOK` の色を使う。ボムが増える = 小さい丸いボム（導火線つき）と白い「+」、爆風が伸びる = 赤と黄色の2重の炎、速くなる = 横向きの靴と、後ろに3本の風の線。

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/client/icons.test.ts`
Expected: PASS

- [ ] **Step 5: つなぐ**

- `render.ts` の `drawItem` を `drawItemIcon` を呼ぶだけにする
- `README.md`: アイテムの説明の「ぼ」「ほ」「く」を、「ボムに＋の絵」「炎の絵」「靴の絵」に直す

- [ ] **Step 6: 全体を確かめる**

Run: `npm test && npm run typecheck && npm run build:client`
Expected: すべて通る

- [ ] **Step 7: Commit**

```bash
git add src/client/icons.ts src/client/render.ts README.md test/client/icons.test.ts
git commit -m "feat: アイテムを文字ではなく絵で描く"
```

### Task 3: 音を鳴らす場面と、曲のデータ

**Files:**
- Create: `src/client/sound-events.ts`、`src/client/music.ts`
- Test: `test/client/sound-events.test.ts`、`test/client/music.test.ts`

**Interfaces:**
- Consumes: `PublicRound`（`src/game/round.ts`）、`MatchState["phase"]`（`src/game/match.ts`）、`CONFIG.ROUND_MS`
- Produces (`sound-events.ts`):
  - `export type Se = "bomb" | "explode" | "item" | "out" | "warn" | "wall" | "join"`
  - `export type Bgm = "lobby" | "match" | "hurry"`
  - `export type Jingle = "win" | "draw" | "champion"`
  - `export function stateSounds(prev: PublicRound | null, next: PublicRound, selfId: string | null): Se[]`（並びは `bomb, explode, item, out, warn, wall` の順。同じ音は1回まで）
  - `export function joinSounds(prevConnected: number | null, nextConnected: number): Se[]`
  - `export function bgmFor(screen: string | null, phase: MatchState["phase"] | null, elapsedMs: number): Bgm | null`
- Produces (`music.ts`):
  - `export interface Track { wave: "square" | "triangle" | "sawtooth"; gain: number; notes: string }`（notes は `"C5:1 E5:0.5 -:0.5"` の形。`-` は休み、数字は拍）
  - `export interface Tune { bpm: number; loop: boolean; tracks: Track[] }`
  - `export const TUNES: Record<Bgm | Jingle, Tune>`
  - `export function parseNotes(s: string): { midi: number | null; beats: number }[]`
  - `export function midiToHz(midi: number): number`

- [ ] **Step 1: Write the failing tests**

`test/client/sound-events.test.ts`（盤面は `test/game/helpers.ts` の `fromAscii` と `toPublicRound` で作り、`players`、`bombs`、`blasts`、`elapsedMs`、`warningRing`、`ringsClosed` を書き換えて使う）:

- 「前の状態がないときは、何も鳴らさない」: `stateSounds(null, r, "a")` → `[]`
- 「経過が前より戻った（次のラウンド）ときは、何も鳴らさない」
- 「自分のボムが新しく置かれたら bomb。ほかの人のボムでは鳴らさない」
- 「新しい爆風が出たら explode。何マス出ても1回」: 前は爆風なし、次は `remainingMs: CONFIG.BLAST_MS` の爆風が5マス → `["explode"]`
- 「残っている爆風が減っているだけなら鳴らさない」
- 「自分のボムの数、火力、速さのどれかが増えたら item」
- 「だれかがやられたら out。2人同時でも1回」
- 「次に壁になる場所が出たとき、と、その間の1秒ごとに warn」: `warningRing` が null→1 で `["warn"]`、1のまま経過 1950→2000 で `["warn"]`、1のまま 2000→2050 で `[]`
- 「外側が壁になったら wall」: `ringsClosed` 0→1
- 「いくつも同時に起きたら、決まった順に並べる」: ボムと爆発とやられたが同時 → `["bomb", "explode", "out"]`
- `joinSounds`: `(null, 2)` → `[]`、`(1, 2)` → `["join"]`、`(2, 2)` と `(2, 1)` → `[]`
- `bgmFor`: `("lobby", null, 0)` → `"lobby"`、`("game", "playing", CONFIG.ROUND_MS - 1)` → `"match"`、`("game", "playing", CONFIG.ROUND_MS)` → `"hurry"`、`("game", "roundResult", 0)` → `null`、`("result", "finished", 0)` と `("top", null, 0)` → `null`

`test/client/music.test.ts`:

- 「音符を読める」: `parseNotes("C4:1 -:0.5 A4:2 F#3:1 Bb4:1")` → midi `60, null, 69, 54, 70`、拍 `1, 0.5, 2, 1, 1`
- 「音の高さを周波数にする」: `midiToHz(69)` → `440`、`midiToHz(81)` → `880`
- 「どの曲も、全トラックの拍の合計が同じ」（くり返したときにずれないため）
- 「どの曲の音符も読めて、拍は0より大きい」
- 「BGM の3曲はくり返し、短い曲の3曲はくり返さない」
- 「速い版は、試合の曲と同じ音で、テンポだけ速い」: `TUNES.hurry.tracks` が `TUNES.match.tracks` と同じで、`bpm` が大きい

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run test/client/sound-events.test.ts test/client/music.test.ts`
Expected: FAIL（モジュールが見つからない）

- [ ] **Step 3: Implement `sound-events.ts` and `music.ts`**

- 爆発: 次の状態に、前の状態の同じマスより `remainingMs` が大きい爆風（または前にはなかった爆風）が1つでもあれば鳴らす
- 曲: ロビーはゆったり（bpm 100 前後）、試合はテンポよく（bpm 140 前後）、速い版は試合の曲の bpm × 1.3。短い曲は2〜4秒。メロディはこのゲームのために作る。既にある曲に似せない

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run test/client/sound-events.test.ts test/client/music.test.ts`
Expected: PASS

- [ ] **Step 5: 全体を確かめる**

Run: `npm test && npm run typecheck`
Expected: すべて通る

- [ ] **Step 6: Commit**

```bash
git add src/client/sound-events.ts src/client/music.ts test/client/sound-events.test.ts test/client/music.test.ts
git commit -m "feat: 音を鳴らす場面と曲のデータを追加"
```

### Task 4: 音を鳴らす仕組みと、音のボタン

**Files:**
- Create: `src/client/audio.ts`
- Modify: `src/client/main.ts`、`src/client/screens.ts`、`src/client/text.ts`、`public/index.html`、`public/style.css`、`README.md`
- Test: `test/client/audio.test.ts`

**Interfaces:**
- Consumes: `Se`、`Bgm`、`Jingle`、`stateSounds`、`joinSounds`、`bgmFor`（Task 3）、`TUNES`、`parseNotes`、`midiToHz`（Task 3）、`KV`（`src/client/net.ts`）
- Produces:
  - `export interface AudioCtxLike`（DOM を使わない。`currentTime`、`sampleRate`、`state`、`destination`、`resume()`、`createOscillator()`、`createGain()`、`createBuffer()`、`createBufferSource()` のうち使うものだけ。ブラウザの `AudioContext` をキャストして渡せる形）
  - `export interface AudioDeps { makeContext(): AudioCtxLike; storage: KV; later(fn: () => void, ms: number): void }`
  - `export function createAudio(deps?: AudioDeps): { unlock(): void; se(name: Se): void; bgm(name: Bgm | null): void; jingle(name: Jingle): void; isMuted(): boolean; setMuted(m: boolean): void }`（省くとブラウザの `AudioContext`、`localStorage`、`setTimeout` を使う）
  - 保存のキー: `bom-battle:muted`（`"1"` で消している）

- [ ] **Step 1: Write the failing test** `test/client/audio.test.ts`

作った音の部品を数えるにせの `AudioCtxLike` と、予約を配列にためるにせの `later` を使う。

- 「画面に触る前（unlock の前）は、音を頼んでも何も作らない」: `se("bomb")`、`bgm("lobby")`、`jingle("win")` のあと、作った部品が0
- 「unlock のあとは、効果音を頼むと音を作る」
- 「消しているときは、効果音も BGM も短い曲も作らない」
- 「消した設定は保存され、作り直しても消えたまま」: `setMuted(true)` → `storage.getItem("bom-battle:muted") === "1"`、同じ storage で作り直すと `isMuted() === true`
- 「消すと、鳴っている BGM も止まる」: `bgm("match")` → `setMuted(true)` → ためた予約を実行しても、新しい部品は作らない
- 「同じ BGM を続けて頼んでも、鳴らし直さない」: `bgm("match")` を2回 → 動いている予約は1つ
- 「BGM をやめる（null）と、次の予約では何も作らない」

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/client/audio.test.ts`
Expected: FAIL（`src/client/audio` が見つからない）

- [ ] **Step 3: Implement `createAudio` in `src/client/audio.ts`**

- BGM は 100ms ごとの予約で、0.3秒先までの音符を `currentTime` に合わせて鳴らす。曲を変えたら、前の曲の予約は次の回で何もしない（番号で見分ける）
- 効果音は短く作る。爆発はノイズ（`createBuffer` に乱数）、ほかは矩形波と三角波の音の高さを変えて作る
- 音量: BGM は効果音より小さくする
- `jingle` は BGM を止めてから鳴らす

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/client/audio.test.ts`
Expected: PASS

- [ ] **Step 5: つなぐ**

- `TEXT.soundOn = "おと オン"`、`TEXT.soundOff = "おと オフ"` を足す
- `public/index.html` に `<button id="btn-sound" class="sound"></button>` を足し、右上に置く（ゲーム画面では残り時間と重ならないようにする）。`screens.ts` の `showScreen` で、ロビーとゲーム画面のときだけ出す
- `main.ts`:
  - `const sound = createAudio()`。`pointerdown` と `keydown` のたびに `sound.unlock()`
  - `state` を受けたら `stateSounds(前の round, m.round, app.selfId)` の音を鳴らす。前の round を覚えておく。`onStatus("open")` のときは前の round を捨てる
  - `lobby` を受けたら、つながっている人数で `joinSounds` を鳴らす
  - `roundEnd` で `jingle(結果が勝ちなら "win"、ひきわけなら "draw")`、`matchEnd` で `jingle("champion")`
  - 毎フレーム `sound.bgm(bgmFor(currentScreen(), app.lastState?.phase ?? null, app.lastState?.round.elapsedMs ?? 0))`
  - 音のボタンで `setMuted` を切り替え、文言を変える
- `README.md`: 「あそびかた」に、音が鳴ることと、右上の「おと オン / オフ」で消せることを書く。「困ったら」に「音が出ない」（画面を一度触る、スマホの音量、iPhone のマナーモードを確かめる）を足す

- [ ] **Step 6: 全体を確かめ、テストの記録を保存する**

Run: `npm test && npm run typecheck && npm run build:client`
Expected: すべて通る

`npx vitest run --reporter=verbose` の結果を `~/.claude/test_result/41187ed0_bom-battle_ux_test_result.txt` に、テストの一覧と人が確かめる項目（スマホでの操作の感じ方、音の聞こえ方と大きさ、iPhone のマナーモード、4台で鳴らしたときのうるささ）を `41187ed0_bom-battle_ux_test_cases.md` に書く。

- [ ] **Step 7: Commit**

```bash
git add src/client/audio.ts src/client/main.ts src/client/screens.ts src/client/text.ts public/index.html public/style.css README.md test/client/audio.test.ts
git commit -m "feat: BGM と効果音、音を消すボタンを追加"
```

### Task 5: 自分の音に差し替えられるようにする

**Files:**
- Create: `src/client/sound-files.ts`、`scripts/sound-list.mjs`、`public/sounds/README.md`
- Modify: `src/client/audio.ts`、`src/client/main.ts`（必要なら）、`package.json`、`.gitignore`、`README.md`
- Test: `test/client/sound-files.test.ts`、`test/client/audio.test.ts`

**Interfaces:**
- Consumes: `Se`、`Bgm`、`Jingle`（Task 3）、`createAudio`、`AudioDeps`、`AudioCtxLike`（Task 4）
- Produces:
  - `export const SOUND_FILES: Record<Se | Bgm | Jingle, string>`（`bomb: "se-bomb.mp3"`、`explode: "se-explode.mp3"`、`item: "se-item.mp3"`、`out: "se-out.mp3"`、`warn: "se-warn.mp3"`、`wall: "se-wall.mp3"`、`join: "se-join.mp3"`、`lobby: "bgm-lobby.mp3"`、`match: "bgm-match.mp3"`、`hurry: "bgm-hurry.mp3"`、`win: "jingle-win.mp3"`、`draw: "jingle-draw.mp3"`、`champion: "jingle-champion.mp3"`）
  - `export function pickSoundFiles(entries: string[]): { use: string[]; unknown: string[] }`（`use` は `SOUND_FILES` にある名前。`unknown` はそれ以外の `.mp3`。mp3 でないファイルは無視する。どちらも名前順）
  - `sound-files.ts` は実行時の import を持たない（`import type` だけ）。Node が `scripts/sound-list.mjs` から直接読めるようにするため
  - `AudioDeps` に `fetchList(): Promise<string[]>`（`/sounds/list.json`。読めなければ `[]`）と `fetchFile(name: string): Promise<ArrayBuffer | null>` を足す。`AudioCtxLike` に `decodeAudioData` を足す
  - `scripts/sound-list.mjs`: `public/sounds/` のファイルを `pickSoundFiles` にかけ、`use` を `public/sounds/list.json` に書く。`unknown` があれば「このファイルは使われません: （名前）。README の「音を差し替える」の名前にしてください」と出す（止めはしない）
  - `package.json` の `build:client` を `node scripts/sound-list.mjs && esbuild ...` にする。`.gitignore` に `public/sounds/list.json` を足す

- [ ] **Step 1: Write the failing tests**

`test/client/sound-files.test.ts`:

```ts
it("音ごとにファイルの名前が1つ決まっていて、重ならない", () => {
  expect(Object.keys(SOUND_FILES).sort()).toEqual(
    ["bomb", "champion", "draw", "explode", "hurry", "item", "join", "lobby", "match", "out", "wall", "warn", "win"],
  );
  expect(new Set(Object.values(SOUND_FILES)).size).toBe(13);
});
it("置いたファイルのうち、決まった名前の mp3 だけを使い、ほかの mp3 は知らせる", () => {
  expect(pickSoundFiles(["se-bomb.mp3", "bgm-Lobby.mp3", "README.md", "list.json", "my.mp3", "bgm-match.mp3"])).toEqual({
    use: ["bgm-match.mp3", "se-bomb.mp3"],
    unknown: ["bgm-Lobby.mp3", "my.mp3"],
  });
});
it("README の表に、すべてのファイルの名前が書いてある", () => {
  for (const f of Object.values(SOUND_FILES)) expect(readme).toContain(`\`${f}\``);
});
```

（`readme` は `import readme from "../../README.md?raw"`）

`test/client/audio.test.ts` に足す（にせの `fetchList` と `fetchFile`、`decodeAudioData` を使う。読み込みを待つために `await` を1回はさむ）:

- 「差し替えの音があれば、作った音の代わりにそれを鳴らす」: 一覧に `se-bomb.mp3` → `se("bomb")` でファイルの音（buffer source）を鳴らし、作った音（oscillator）は作らない
- 「一覧にない音、読めないファイルは、作った音を鳴らす」: `fetchFile` が `null`、または `decodeAudioData` が失敗 → oscillator を作る
- 「差し替えの BGM は、くり返し鳴らす」: `bgm("lobby")` で buffer source の `loop` が `true`
- 「速い版がなくて試合の曲があるときは、試合の曲を少し速く鳴らす」: 一覧が `bgm-match.mp3` だけ → `bgm("hurry")` で試合の曲の buffer を `playbackRate.value` 1.15 で鳴らす
- 「読み込みが終わったとき、その BGM が鳴っていたら差し替えの音に切り替える」
- 「一覧は最初の1回だけ読む」: `unlock()` を3回 → `fetchList` は1回

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run test/client/sound-files.test.ts test/client/audio.test.ts`
Expected: FAIL（`src/client/sound-files` が見つからない。足したテストが落ちる）

- [ ] **Step 3: Implement**

- `sound-files.ts` の `SOUND_FILES` と `pickSoundFiles`
- `audio.ts`: 最初の `unlock` で一覧を読み、一覧にあるファイルを読んで `decodeAudioData` する。音を鳴らすときは、読めたファイルがあればそれを、なければ作った音を使う。ブラウザ用の `fetchList` は `fetch("/sounds/list.json")`、`fetchFile` は `fetch("/sounds/" + name)`。どちらも失敗したら `[]` または `null`
- `scripts/sound-list.mjs`、`package.json`、`.gitignore`
- `public/sounds/README.md`: 「ここに決まった名前の mp3 を置くと、その音に替わります。名前の一覧は、bom-battle の README の『音を差し替える』を見てください」

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run test/client/sound-files.test.ts test/client/audio.test.ts`
Expected: PASS

- [ ] **Step 5: README に「音を差し替える」を書く**

画面操作レベルで書く: 音のファイルを用意する（mp3 にする）→ 表の名前に変える → `public/sounds/` に入れる → `npm run dev` で試す → `npm run deploy` で公開する → 元に戻すときはファイルを消して公開し直す。表は「ファイルの名前」「鳴るとき」の2列で13行。注意: 名前は小文字で表のとおり、1つのファイルは 25 MiB まで（Cloudflare Limits の「Static Assets」）、BGM は1〜2MB くらいを勧める（スマホの通信量）、BGM はくり返すので終わりと始まりがつながる音にする、使ってよい音（自分で作った音や、使ってよいと書かれた音）だけを置く、試合の曲だけ替えると速い版は試合の曲を少し速く鳴らす。

- [ ] **Step 6: 全体を確かめる**

Run: `npm test && npm run typecheck && npm run build:client`
Expected: すべて通る。`public/sounds/list.json` が `[]` で作られる

決まった名前でない mp3 を1つ置いて `node scripts/sound-list.mjs` を動かし、「このファイルは使われません」が出ることを確かめ、そのファイルを消す。

テストの一覧と結果を `~/.claude/test_result/41187ed0_bom-battle_ux_test_cases.md` と `41187ed0_bom-battle_ux_test_result.txt` に書き直す。

- [ ] **Step 7: Commit**

```bash
git add src/client/sound-files.ts src/client/audio.ts scripts/sound-list.mjs public/sounds/README.md package.json .gitignore README.md test/client/sound-files.test.ts test/client/audio.test.ts
git commit -m "feat: BGM と効果音を自分の mp3 に差し替えられるようにする"
```
