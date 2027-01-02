import QRCode from "qrcode";
import type { LobbyMember, ServerMessage } from "../shared/protocol";
import { SLOT_NAMES } from "../shared/config";
import { hudTimer, SLOT_COLORS, TEXT } from "./text";
import { drawCurseBadge, drawItemIcon, type Pen } from "./icons";
import { itemGuide } from "./items-guide";
import { soundButtonShown } from "./sound-events";
import { stageButtons } from "./stage-view";
import { cpuAddButton, cpuControls, type CpuActions } from "./cpu-view";
import type { StageChoice } from "../game/stages";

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

/** 名前の画面。create なら部屋番号の欄を隠す */
export function showNameScreen(mode: "create" | "join", code: string, savedName: string): void {
  $("code-field").hidden = mode === "create";
  $<HTMLInputElement>("input-code").value = code;
  $<HTMLInputElement>("input-name").value = savedName;
  $("btn-go").textContent = mode === "create" ? TEXT.create : TEXT.join;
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

export function renderLobby(l: Lobby, selfId: string | null, onStart: () => void, onStage: (stage: StageChoice) => void, onCpu: CpuActions): void {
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
  start.disabled = l.playing || l.members.filter((m) => m.connected).length < 2;
  start.onclick = onStart;

  // 「ステージ」の文字は、ボタンの並びの先頭に置く（見出しの行を足すと、4人いるときに背の低いスマホで下がはみ出す）
  const label = document.createElement("span");
  label.className = "label";
  label.textContent = TEXT.stageLabel;
  $("stage-choices").replaceChildren(
    label,
    ...stageButtons(l, selfId).map((b) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = b.label;
      btn.disabled = b.disabled;
      btn.classList.toggle("selected", b.selected);
      btn.setAttribute("aria-pressed", String(b.selected));
      btn.onclick = () => onStage(b.stage);
      return btn;
    }),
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
  if (row.curses.length > 0) {
    const list = document.createElement("div");
    list.className = "curse-list";
    for (const kind of row.curses) {
      const item = document.createElement("span");
      item.append(iconCanvas(26, (pen) => drawCurseBadge(pen, 13, 13, 12, kind)), TEXT.curses[kind]);
      list.append(item);
    }
    li.append(list);
  }
  return li;
}

let guideBuilt = false;
export function openItemGuide(): void {
  if (!guideBuilt) {
    $("items-list").replaceChildren(...itemGuide().map(itemRow));
    guideBuilt = true;
  }
  $("items-dialog").hidden = false;
  $("items-list").scrollTop = 0;
}
