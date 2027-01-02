import QRCode from "qrcode";
import type { LobbyMember, ServerMessage } from "../shared/protocol";
import { CONFIG, SLOT_NAMES } from "../shared/config";
import { BOSS_TEXT, enemiesLeftText, hudTimer, SLOT_COLORS, TEXT } from "./text";
import { drawCurseBadge, drawItemIcon, type Pen } from "./icons";
import { enemyGuide, itemGuide } from "./items-guide";
import { drawEnemyIcon } from "./render";
import { soundButtonShown } from "./sound-events";
import { stageButtons } from "./stage-view";
import { cpuAddButton, cpuControls, type CpuActions } from "./cpu-view";
import { storyStageButtons } from "./story-view";
import type { StageChoice } from "../game/stages";
import { ISLANDS, STORY_STAGES } from "../game/story";
import type { BossKind, Curse } from "../game/types";

export type ScreenName = "top" | "name" | "lobby" | "game" | "result";
type Lobby = Extract<ServerMessage, { t: "lobby" }>;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

/** data-text の要素に TEXT の文言を入れる */
export function fillTexts(): void {
  for (const el of document.querySelectorAll<HTMLElement>("[data-text]")) {
    const text = TEXT[el.dataset.text as keyof typeof TEXT];
    el.textContent = typeof text === "string" ? text : "";
  }
}

let current: ScreenName = "top";
export const currentScreen = () => current;
export function showScreen(name: ScreenName): void {
  // 画面が変わったら、上に重ねた画面は閉じる（アイテムの説明を見ている間にスタートが押されたときなど）
  if (name !== current) {
    $("leave-dialog").hidden = true;
    $("items-dialog").hidden = true;
    $("reset-dialog").hidden = true;
  }
  current = name;
  for (const s of ["top", "name", "lobby", "game", "result"] as const) $(`screen-${s}`).hidden = s !== name;
  // 音のボタンは、BGM が流れる画面（ホーム、名前、ロビー、ゲーム）に出す
  $("btn-sound").hidden = !soundButtonShown(name);
}

export function showMessage(text: string | null): void {
  const el = $("message");
  el.hidden = text === null;
  el.textContent = text ?? "";
}

export function showOverlay(text: string | null): void {
  const el = $("overlay");
  el.hidden = text === null;
  el.textContent = text ?? "";
}

/** 名前の画面。部屋に入るとき（join）だけ、部屋番号の欄を出す */
export function showNameScreen(mode: "create" | "join" | "story", code: string, savedName: string): void {
  $("code-field").hidden = mode !== "join";
  $<HTMLInputElement>("input-code").value = code;
  $<HTMLInputElement>("input-name").value = savedName;
  $("btn-go").textContent = { create: TEXT.create, join: TEXT.join, story: TEXT.storyGo }[mode];
  showScreen("name");
}

export const readNameForm = () => ({
  code: $<HTMLInputElement>("input-code").value.trim(),
  name: $<HTMLInputElement>("input-name").value,
});

function memberItem(m: LobbyMember, extra = ""): HTMLLIElement {
  const li = document.createElement("li");
  if (!m.connected) li.className = "off";
  const chip = document.createElement("span");
  chip.className = "chip";
  chip.style.background = SLOT_COLORS[m.slot];
  const label = document.createElement("span");
  // 名前は textContent で入れる（HTML として読ませない）
  label.textContent = `${SLOT_NAMES[m.slot]}  ${m.name}${extra}`;
  li.append(chip, label);
  return li;
}

let qrFor = "";
/** ボタンを作る。押したときの音は、ページ全体のタップの受け取りで鳴らす */
function button(text: string, onClick: () => void, disabled = false): HTMLButtonElement {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.textContent = text;
  btn.disabled = disabled;
  btn.onclick = onClick;
  return btn;
}

/** ストーリーの待機画面で使う。cleared は、このスマホでクリアしたステージの数 */
export interface StoryActions {
  cleared: number;
  choose(stage: number): void;
}

/** 待機画面のステージのボタン。選んであるものに印をつける */
function choiceButton(text: string, selected: boolean, disabled: boolean, onClick: () => void): HTMLButtonElement {
  const btn = button(text, onClick, disabled);
  btn.classList.toggle("selected", selected);
  btn.setAttribute("aria-pressed", String(selected));
  return btn;
}

export function renderLobby(
  l: Lobby,
  selfId: string | null,
  onStart: () => void,
  onStage: (stage: StageChoice) => void,
  onCpu: CpuActions,
  onStory: StoryActions,
): void {
  const story = l.mode === "story";
  // ストーリーの待機画面は、背景を地図の絵にする（CSS）
  $("screen-lobby").classList.toggle("story", story);
  $("btn-story-reset").hidden = !story;
  $("lobby-code").textContent = l.code;
  const url = `${location.origin}/r/${l.code}`;
  if (qrFor !== url) {
    qrFor = url;
    void QRCode.toCanvas($<HTMLCanvasElement>("lobby-qr"), url, { width: 180, margin: 2 });
  }
  const list = $("lobby-members");
  // CPU の行には、強さのボタン（押すたびに変わる）と、ホストにだけ「はずす」を出す
  const rows = l.members.map((m) => {
    const li = memberItem(m, m.waiting ? `（${TEXT.waiting}）` : "");
    const c = cpuControls(m, l, selfId);
    if (c) {
      li.append(button(c.label, () => onCpu.level(c.slot, c.next), !c.editable));
      if (c.editable) li.append(button(TEXT.cpuRemove, () => onCpu.remove(c.slot)));
    }
    return li;
  });
  // 席が空いていれば、一覧の最後に「CPU を いれる」を出す（ホストだけ）
  const add = cpuAddButton(l, selfId);
  if (add.shown) {
    const li = document.createElement("li");
    li.append(button(TEXT.cpuAdd, onCpu.add, add.disabled));
    rows.push(li);
  }
  list.replaceChildren(...rows);

  const me = l.members.find((m) => m.playerId === selfId);
  $("lobby-waiting").hidden = !me?.waiting;
  const start = $<HTMLButtonElement>("btn-start");
  start.hidden = l.hostId !== selfId;
  // ストーリーは1人でもスタートできる
  start.disabled = l.playing || l.members.filter((m) => m.connected).length < (story ? 1 : CONFIG.MIN_PLAYERS);
  start.onclick = onStart;

  if (story) {
    // 島の名前のあとに、その島のステージのボタン（1-1 など）を並べる
    const buttons = storyStageButtons(l, selfId, onStory.cleared);
    $("stage-choices").replaceChildren(
      ...ISLANDS.flatMap((island) => {
        const label = document.createElement("span");
        label.className = "label";
        label.textContent = TEXT.islands[island];
        const mine = buttons.filter((b) => STORY_STAGES[b.stage].island === island);
        return [label, ...mine.map((b) => choiceButton(b.label, b.selected, b.disabled, () => onStory.choose(b.stage)))];
      }),
    );
    return;
  }

  // 「ステージ」の文字は、ボタンの並びの先頭に置く（見出しの行を足すと、4人いるときに背の低いスマホで下がはみ出す）
  const label = document.createElement("span");
  label.className = "label";
  label.textContent = TEXT.stageLabel;
  $("stage-choices").replaceChildren(
    label,
    ...stageButtons(l, selfId).map((b) => choiceButton(b.label, b.selected, b.disabled, () => onStage(b.stage))),
  );
}

export function renderHud(members: LobbyMember[], scores: Record<string, number>, elapsedMs: number): void {
  const box = $("hud-scores");
  box.replaceChildren(
    ...members
      .filter((m) => m.playerId in scores)
      .map((m) => {
        const span = document.createElement("span");
        span.style.color = SLOT_COLORS[m.slot];
        span.textContent = `${m.name} ${scores[m.playerId]}`;
        return span;
      }),
  );
  $("hud-timer").textContent = hudTimer(elapsedMs);
}

/** ストーリーのゲーム画面の上: 残りの敵の数（ボスのステージは「ボス」と、体力のハート）と、残り時間 */
export function renderStoryHud(enemies: number, elapsedMs: number, hearts: boolean[] | null): void {
  const span = document.createElement("span");
  if (hearts) {
    span.textContent = `${TEXT.boss} `;
    for (const full of hearts) {
      const heart = document.createElement("span");
      heart.className = full ? "heart" : "heart lost";
      heart.textContent = "\u2665";
      span.append(heart);
    }
  } else {
    span.textContent = enemiesLeftText(enemies);
  }
  $("hud-scores").replaceChildren(span);
  $("hud-timer").textContent = hudTimer(elapsedMs);
}

/** ボス登場の画面。用意した絵を背景に、名前と一言を重ねる。null で消す */
export function showBossIntro(kind: BossKind | null): void {
  $("boss-intro").hidden = kind === null;
  if (kind === null) return;
  $("boss-intro-name").textContent = `${BOSS_TEXT[kind].name} ${TEXT.bossAppear}`;
  $("boss-intro-text").textContent = BOSS_TEXT[kind].text;
}

export function renderMatchResult(title: string, members: LobbyMember[], scores: Record<string, number>): void {
  $("result-title").textContent = title;
  $("result-scores").replaceChildren(
    ...members.filter((m) => m.playerId in scores).map((m) => memberItem({ ...m, connected: true }, `  ${scores[m.playerId]}`)),
  );
  showScreen("result");
}

/** 小さな Canvas に、図形の絵を描く（画面の細かさに合わせる） */
function iconCanvas(cssPx: number, draw: (pen: Pen) => void): HTMLCanvasElement {
  const c = document.createElement("canvas");
  const dpr = window.devicePixelRatio || 1;
  c.width = c.height = Math.round(cssPx * dpr);
  c.style.width = c.style.height = `${cssPx}px`;
  const ctx = c.getContext("2d")!;
  ctx.scale(dpr, dpr);
  draw(ctx);
  return c;
}

/** アイテムの説明の一覧。絵は盤面と同じ drawItemIcon で描く */
function itemRow(row: ReturnType<typeof itemGuide>[number]): HTMLLIElement {
  const li = document.createElement("li");
  const text = document.createElement("div");
  text.className = "item-text";
  text.textContent = row.text;
  const meta = document.createElement("div");
  meta.className = "item-meta";
  meta.textContent = TEXT.rarity[row.rarity];
  if (row.bad) {
    const bad = document.createElement("span");
    bad.className = "item-bad";
    bad.textContent = TEXT.itemBad;
    meta.append("　", bad);
  }
  const body = document.createElement("div");
  body.append(text, meta);
  li.append(iconCanvas(40, (pen) => drawItemIcon(pen, 0, 0, 40, row.kind)), body);
  if (row.curses.length > 0) li.append(curseList(row.curses));
  return li;
}

/** ふしぎな びんの状態の絵と名前を、縦に並べる */
function curseList(curses: readonly Curse[]): HTMLDivElement {
  const list = document.createElement("div");
  list.className = "curse-list";
  for (const kind of curses) {
    const item = document.createElement("span");
    item.append(iconCanvas(26, (pen) => drawCurseBadge(pen, 13, 13, 12, kind)), TEXT.curses[kind]);
    list.append(item);
  }
  return list;
}

/** 敵の説明の1行。絵は盤面と同じ描き方。名前の下に一言と、ふれたときの状態の絵 */
function enemyRow(row: ReturnType<typeof enemyGuide>[number]): HTMLLIElement {
  const li = document.createElement("li");
  const name = document.createElement("div");
  name.className = "item-text";
  name.textContent = row.name;
  const text = document.createElement("div");
  text.className = "item-meta";
  text.textContent = row.text;
  const body = document.createElement("div");
  body.append(name, text);
  li.append(iconCanvas(40, (pen) => drawEnemyIcon(pen, 20, 24, 30, row.kind)), body);
  if (row.curses.length > 0) li.append(curseList(row.curses));
  return li;
}

/** 説明の一覧の見出し（ストーリーの部屋で「てき」と「アイテム」を分ける） */
function guideHeading(text: string): HTMLLIElement {
  const li = document.createElement("li");
  li.className = "guide-heading";
  li.textContent = text;
  return li;
}

/** 作った一覧が、ストーリーの部屋のものか。部屋の種類が変わったら作り直す */
let guideStory: boolean | null = null;
/** アイテムの説明を開く。ストーリーの部屋では、アイテムの前に敵を並べる */
export function openItemGuide(story: boolean): void {
  if (guideStory !== story) {
    const items = itemGuide().map(itemRow);
    $("items-list").replaceChildren(
      ...(story ? [guideHeading(TEXT.guideEnemies), ...enemyGuide().map(enemyRow), guideHeading(TEXT.guideItems), ...items] : items),
    );
    guideStory = story;
  }
  $("items-dialog").hidden = false;
  $("items-list").scrollTop = 0;
}
