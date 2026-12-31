import type { LobbyMember, ServerMessage } from "../shared/protocol";
import { CONFIG } from "../shared/config";
import { connectRoom, roomExists, type ConnStatus } from "./net";
import {
  currentScreen, fillTexts, readNameForm, renderHud, renderLobby, renderMatchResult, showMessage, showNameScreen,
  showOverlay, showScreen,
} from "./screens";
import { championText, parseRoomPath, roundResultText, TEXT } from "./text";

type Lobby = Extract<ServerMessage, { t: "lobby" }>;
type State = Extract<ServerMessage, { t: "state" }>;

const NAME_KEY = "bom-battle:name";

/** 画面の状態。Task 9 の描画と操作もここを読む */
export const app = {
  mode: "create" as "create" | "join",
  selfId: null as string | null,
  lobby: null as Lobby | null,
  lastState: null as State | null,
  conn: null as ReturnType<typeof connectRoom> | null,
};

const $ = (id: string) => document.getElementById(id)!;
const members = (): LobbyMember[] => app.lobby?.members ?? [];
const names = () => Object.fromEntries(members().map((m) => [m.playerId, m.name]));
let overlayTimer: ReturnType<typeof setTimeout> | undefined;

function toTop(message: string | null): void {
  app.conn?.close();
  app.conn = null;
  history.replaceState(null, "", "/");
  showMessage(message);
  showScreen("top");
}

function connect(code: string, create: boolean, name: string): void {
  app.conn?.close();
  history.replaceState(null, "", `/r/${code}`);
  app.conn = connectRoom({ code, create, name, onMessage, onStatus });
}

function onStatus(s: ConnStatus): void {
  if (s === "open") showMessage(null);
  if (s === "offline") showMessage(TEXT.offline);
  if (s === "not_found") toTop(TEXT.notFound);
}

function onMessage(m: ServerMessage): void {
  switch (m.t) {
    case "welcome":
      app.selfId = m.playerId;
      return;
    case "lobby":
      app.lobby = m;
      renderLobby(m, app.selfId, () => app.conn?.send({ t: "start" }));
      // 試合がなくなったのにゲーム画面にいたら（参加者が全員抜けたときなど）、ロビーへ
      if (currentScreen() === "name" || (currentScreen() === "game" && !m.playing)) showScreen("lobby");
      return;
    case "state":
      app.lastState = m;
      // 次の試合が始まったら、結果の画面からでもゲーム画面に切り替える
      if (m.phase !== "finished" && currentScreen() !== "game") {
        showOverlay(null);
        showScreen("game");
      }
      renderHud(members(), m.scores, m.round.elapsedMs);
      return;
    case "roundEnd":
      showOverlay(roundResultText(m.result, names()));
      clearTimeout(overlayTimer);
      overlayTimer = setTimeout(() => showOverlay(null), CONFIG.ROUND_RESULT_MS);
      return;
    case "matchEnd":
      clearTimeout(overlayTimer);
      showOverlay(null);
      renderMatchResult(championText(names()[m.championId] ?? ""), members(), m.scores);
      return;
    case "error":
      if (m.reason === "full") toTop(TEXT.full);
      return;
  }
}

async function onGo(): Promise<void> {
  const { code, name } = readNameForm();
  localStorage.setItem(NAME_KEY, name);
  showMessage(null);
  if (app.mode === "create") {
    const res = await fetch("/api/rooms", { method: "POST" }).catch(() => null);
    // 無料枠を使い切った日はここで失敗する
    if (!res?.ok) return showMessage(TEXT.offline);
    const { code: newCode } = (await res.json()) as { code: string };
    return connect(newCode, true, name);
  }
  if (!/^\d{4}$/.test(code)) return showMessage(TEXT.notFound);
  const exists = await roomExists(code);
  if (exists === null) return showMessage(TEXT.offline);
  if (!exists) return showMessage(TEXT.notFound);
  connect(code, false, name);
}

function init(): void {
  fillTexts();
  const saved = localStorage.getItem(NAME_KEY) ?? "";
  const open = (mode: "create" | "join", code = "") => {
    app.mode = mode;
    showMessage(null);
    showNameScreen(mode, code, saved);
  };
  $("btn-create").onclick = () => open("create");
  $("btn-join").onclick = () => open("join");
  $("btn-cancel").onclick = () => toTop(null);
  $("btn-go").onclick = () => void onGo();
  $("btn-back").onclick = () => showScreen("lobby");

  // /r/1234 で開いたら、番号が入った状態で名前の画面に進む
  const code = parseRoomPath(location.pathname);
  if (code) open("join", code);
  else showScreen("top");
}

init();
