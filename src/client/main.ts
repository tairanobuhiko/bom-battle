import type { LobbyMember, RoomMode, ServerMessage } from "../shared/protocol";
import { CONFIG } from "../shared/config";
import { hasRemoteBombs } from "../game/bombs";
import type { PublicRound } from "../game/round";
import { createAudio } from "./audio";
import { attachControls } from "./controls";
import { blockNativeTaps } from "./native-taps";
import { connectRoom, isFormerMember, roomExists, type ConnStatus } from "./net";
import { drawRound } from "./render";
import { installOffer, isIos } from "./install";
import {
  currentScreen, fillTexts, openItemGuide, readNameForm, renderHud, renderLobby, renderMatchResult, renderStoryHud, showMessage,
  showBossIntro, showNameScreen, showOverlay, showScreen,
} from "./screens";
import { confettiDone, confettiFor, drawConfetti, type Piece } from "./confetti";
import { bgmFor, jingleForRoundEnd, jingleForStoryEnd, joinSounds, stateSounds, tapSound } from "./sound-events";
import { bossHearts, enemiesLeft, eraseStory, readCleared, recordClear, storyStageToSend } from "./story-view";
import { championText, curseText, parseRoomPath, roundResultText, SLOT_COLORS, TEXT, throwLeftText } from "./text";
import { curseHint } from "./curse";
import { startAnalytics, type AnalyticsEnv } from "./analytics";
import { canTapToThrow, throwHint, tileAt } from "./throw";

type Lobby = Extract<ServerMessage, { t: "lobby" }>;
type State = Extract<ServerMessage, { t: "state" }>;

const NAME_KEY = "bom-battle:name";

/** GA の測定 ID。ビルドのときに入れる（scripts/app.mjs）。空なら GA を使わない */
declare const __GA_ID__: string;

/** GA の命令を積む場所（window.dataLayer）と、gtag.js を読み込む方法 */
function browserAnalyticsEnv(): AnalyticsEnv {
  const w = window as Window & { dataLayer?: unknown[] };
  w.dataLayer = w.dataLayer || [];
  return {
    href: location.href,
    dataLayer: w.dataLayer,
    addScript: (src) => {
      const s = document.createElement("script");
      s.async = true;
      s.src = src;
      document.head.append(s);
    },
  };
}
const track = startAnalytics(__GA_ID__, browserAnalyticsEnv());

/** 画面の状態。Task 9 の描画と操作もここを読む */
export const app = {
  mode: "create" as "create" | "join" | "story",
  selfId: null as string | null,
  lobby: null as Lobby | null,
  lastState: null as State | null,
  lastStateAt: 0,
  conn: null as ReturnType<typeof connectRoom> | null,
};

const $ = (id: string) => document.getElementById(id)!;
const members = (): LobbyMember[] => app.lobby?.members ?? [];
const names = () => Object.fromEntries(members().map((m) => [m.playerId, m.name]));
let overlayTimer: ReturnType<typeof setTimeout> | undefined;
let bossIntroTimer: ReturnType<typeof setTimeout> | undefined;
let controls: ReturnType<typeof attachControls> | null = null;
/** ストーリーの部屋を作った直後。最初の待機画面で、このスマホの記録に合わせたステージを選ぶ */
let storyFresh = false;

// ---- 音 ----

const sound = createAudio();
/** 音を鳴らす場面を見つけるために、前の盤面と、前にロビーにつながっていた人数を覚えておく */
let prevRound: PublicRound | null = null;
let prevConnected: number | null = null;

// ---- 盤面の描画 ----

const board = document.getElementById("board") as HTMLCanvasElement;
const ctx = board.getContext("2d")!;
let tilePx = 24;

/** 盤面は画面の幅いっぱいに描く */
function resizeBoard(): void {
  tilePx = Math.floor(Math.min(window.innerWidth - 16, 520) / CONFIG.BOARD_W);
  const dpr = window.devicePixelRatio || 1;
  board.style.width = `${tilePx * CONFIG.BOARD_W}px`;
  board.style.height = `${tilePx * CONFIG.BOARD_H}px`;
  board.width = tilePx * CONFIG.BOARD_W * dpr;
  board.height = tilePx * CONFIG.BOARD_H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

// ---- 優勝の紙吹雪 ----

const confettiCanvas = document.getElementById("confetti") as HTMLCanvasElement;
const confettiCtx = confettiCanvas.getContext("2d")!;
let confetti: { pieces: Piece[]; startedAt: number } | null = null;

/** 優勝が決まったら、結果画面に紙吹雪を降らせる。動きを減らす設定の人には降らせない */
function startConfetti(championId: string, scores: Record<string, number>): void {
  const champ = members().find((m) => m.playerId === championId);
  if (!champ) return;
  const others = members()
    .filter((m) => m.playerId !== championId && m.playerId in scores)
    .map((m) => SLOT_COLORS[m.slot]);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const pieces = confettiFor({ champion: SLOT_COLORS[champ.slot], others }, reduced, Math.random);
  if (!pieces) return;
  const dpr = window.devicePixelRatio || 1;
  confettiCanvas.width = window.innerWidth * dpr;
  confettiCanvas.height = window.innerHeight * dpr;
  confettiCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  confetti = { pieces, startedAt: performance.now() };
}

/** 紙吹雪を1コマ描く。降り終わるか、結果画面を離れたら止めて消す */
function drawConfettiFrame(now: number): void {
  if (!confetti) return;
  const w = window.innerWidth;
  const h = window.innerHeight;
  confettiCtx.clearRect(0, 0, w, h);
  const t = now - confetti.startedAt;
  if (currentScreen() !== "result" || confettiDone(confetti.pieces, t)) confetti = null;
  else drawConfetti(confettiCtx, confetti.pieces, t, w, h);
}

function frame(now: number): void {
  drawConfettiFrame(now);
  const st = app.lastState;
  if (currentScreen() === "game" && st) {
    const colors = Object.fromEntries(members().map((m) => [m.playerId, SLOT_COLORS[m.slot]]));
    drawRound(ctx, st.round, { selfId: app.selfId, tilePx, nowMs: now, sinceMs: now - app.lastStateAt, colors });
    const me = st.round.players.find((p) => p.id === app.selfId);
    $("outmsg").hidden = !me || me.alive || st.phase !== "playing";
    $("detonate").hidden = !me?.alive || st.phase !== "playing" || !hasRemoteBombs(st.round.bombs, me.id);
    const hint = throwHint(st.round, app.selfId, st.phase);
    const throwMsg = $("throwmsg");
    throwMsg.hidden = hint === null;
    if (hint) {
      const lines = { ready: TEXT.throwReady, aimed: TEXT.throwAimed, wait: TEXT.throwWait, empty: TEXT.throwEmpty };
      const text = hint.kind === "empty" ? lines.empty : `${lines[hint.kind]}\n${throwLeftText(hint.left)}`;
      if (throwMsg.textContent !== text) throwMsg.textContent = text;
    }
    // 自分のふしぎな びんの状態と、残りの秒
    const curse = curseHint(st.round, app.selfId, st.phase);
    const curseMsg = $("cursemsg");
    curseMsg.hidden = curse === null;
    if (curse) {
      const text = curseText(curse.kind, curse.seconds);
      if (curseMsg.textContent !== text) curseMsg.textContent = text;
    }
  }
  sound.bgm(bgmFor(currentScreen(), app.lastState?.phase ?? null, app.lastState?.round.elapsedMs ?? 0));
  requestAnimationFrame(frame);
}

// ---- 試合中は画面を消さない（使えない端末では何もしない） ----

let wakeLock: { release(): Promise<void> } | null = null;
async function keepAwake(on: boolean): Promise<void> {
  try {
    if (on && !wakeLock) {
      const nav = navigator as Navigator & { wakeLock?: { request(type: "screen"): Promise<{ release(): Promise<void> }> } };
      wakeLock = (await nav.wakeLock?.request("screen")) ?? null;
    } else if (!on && wakeLock) {
      await wakeLock.release();
      wakeLock = null;
    }
  } catch {
    wakeLock = null;
  }
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") {
    // ほかのアプリに切り替えたり画面を消したりしたら、音を止める
    sound.suspend();
    return;
  }
  sound.unlock();
  // スマホを開き直すと、見た目はつながっていても切れていることがあるので、つなぎ直す
  app.conn?.reconnectNow();
  // 画面を消さない頼みも、もう一度する（裏に回ると外れるため）
  if (currentScreen() === "game") {
    wakeLock = null;
    void keepAwake(true);
  }
});

function toTop(message: string | null): void {
  controls?.reset();
  app.conn?.close();
  app.conn = null;
  history.replaceState(null, "", "/");
  showMessage(message);
  showScreen("top");
}

function connect(code: string, create: boolean, name: string, mode?: RoomMode): void {
  app.conn?.close();
  history.replaceState(null, "", `/r/${code}`);
  prevRound = null;
  prevConnected = null;
  storyFresh = create && mode === "story";
  app.conn = connectRoom({ code, create, name, mode, onMessage, onStatus });
}

function onStatus(s: ConnStatus): void {
  if (s === "open") {
    showMessage(null);
    // つなぎ直した直後の最初の盤面で、音をまとめて鳴らさないように
    prevRound = null;
  }
  if (s === "retrying") showMessage(TEXT.retrying);
  if (s === "offline") showMessage(TEXT.offline);
  if (s === "not_found") toTop(TEXT.notFound);
  if (s === "replaced") toTop(TEXT.replaced);
}

function onMessage(m: ServerMessage): void {
  switch (m.t) {
    case "welcome":
      app.selfId = m.playerId;
      return;
    case "lobby":
      app.lobby = m;
      {
        const connected = m.members.filter((x) => x.connected).length;
        for (const s of joinSounds(prevConnected, connected)) sound.se(s);
        prevConnected = connected;
      }
      showLobby(m);
      return;
    case "state":
      for (const s of stateSounds(prevRound, m.round, app.selfId)) sound.se(s);
      prevRound = m.round;
      app.lastState = m;
      app.lastStateAt = performance.now();
      // 次の試合が始まったら、結果の画面からでもゲーム画面に切り替える
      if (m.phase !== "finished" && currentScreen() !== "game") {
        showOverlay(null);
        showScreen("game");
        resizeBoard();
        void keepAwake(true);
      }
      if (app.lobby?.mode === "story") renderStoryHud(enemiesLeft(m.round), m.round.elapsedMs, bossHearts(m.round));
      else renderHud(members(), m.scores, m.round.elapsedMs);
      return;
    case "roundEnd":
      // ラウンドの結果が出たら、指を置いたままでも止める
      controls?.reset();
      {
        const jingle = jingleForRoundEnd(m.result, m.scores);
        if (jingle) sound.jingle(jingle);
      }
      showOverlay(roundResultText(m.result, names()));
      clearTimeout(overlayTimer);
      overlayTimer = setTimeout(() => showOverlay(null), CONFIG.ROUND_RESULT_MS);
      return;
    case "matchEnd":
      controls?.reset();
      sound.jingle("champion");
      clearTimeout(overlayTimer);
      showOverlay(null);
      void keepAwake(false);
      renderMatchResult(championText(names()[m.championId] ?? ""), members(), m.scores);
      startConfetti(m.championId, m.scores);
      // 1試合に1回だけ数えるため、ホストのスマホからだけ送る
      if (app.lobby?.hostId === app.selfId) track("match_end");
      return;
    case "bossIntro":
      // ボスのステージを始めた。登場の画面を出している間は、部屋のサーバーも盤面を動かさない
      showBossIntro(m.boss);
      clearTimeout(bossIntroTimer);
      bossIntroTimer = setTimeout(() => showBossIntro(null), CONFIG.BOSS_INTRO_MS);
      return;
    case "storyEnd":
      // ストーリーのステージが終わった。クリアしたら、このスマホに記録する（遊んでいた人だけに届く）
      controls?.reset();
      sound.jingle(jingleForStoryEnd(m.cleared));
      if (m.cleared) recordClear(localStorage, m.stage);
      showOverlay(m.cleared ? TEXT.storyClear : TEXT.storyFail);
      clearTimeout(overlayTimer);
      overlayTimer = setTimeout(() => showOverlay(null), CONFIG.ROUND_RESULT_MS);
      return;
    case "error":
      if (m.reason === "full") toTop(TEXT.full);
      return;
  }
}

/** 待機画面を描き直す。ストーリーの部屋では、ホストのスマホが、自分の記録に合わせてステージを選ぶ */
function showLobby(m: Lobby): void {
  const cleared = readCleared(localStorage);
  if (m.mode === "story" && m.hostId === app.selfId && !m.playing) {
    const stage = storyStageToSend(m.storyStage, cleared, storyFresh);
    storyFresh = false;
    if (stage !== null) app.conn?.send({ t: "storyStage", stage });
  }
  renderLobby(
    m,
    app.selfId,
    () => {
      app.conn?.send({ t: "start" });
      track("match_start");
    },
    (stage) => app.conn?.send({ t: "stage", stage }),
    {
      add: () => app.conn?.send({ t: "cpuAdd" }),
      level: (slot, level) => app.conn?.send({ t: "cpuLevel", slot, level }),
      remove: (slot) => app.conn?.send({ t: "cpuRemove", slot }),
    },
    { cleared, choose: (stage) => app.conn?.send({ t: "storyStage", stage }) },
  );
  // 試合がなくなったのにゲーム画面にいたら（参加者が全員抜けたときや、ストーリーのステージが終わったとき）、ロビーへ
  if (currentScreen() === "name" || (currentScreen() === "game" && !m.playing)) {
    controls?.reset();
    void keepAwake(false);
    showScreen("lobby");
  }
}

async function onGo(): Promise<void> {
  const { code, name } = readNameForm();
  localStorage.setItem(NAME_KEY, name);
  showMessage(null);
  if (app.mode === "create" || app.mode === "story") {
    const res = await fetch("/api/rooms", { method: "POST" }).catch(() => null);
    // 無料枠を使い切った日はここで失敗する
    if (!res?.ok) return showMessage(TEXT.offline);
    const { code: newCode } = (await res.json()) as { code: string };
    track("room_create");
    return connect(newCode, true, name, app.mode === "story" ? "story" : undefined);
  }
  if (!/^\d{4}$/.test(code)) return showMessage(TEXT.notFound);
  // この画面で一度入った部屋（読み込み直したときなど）は、部屋サーバーが再起動して空でも入り直せる
  if (!isFormerMember(code)) {
    const exists = await roomExists(code);
    if (exists === null) return showMessage(TEXT.offline);
    if (!exists) return showMessage(TEXT.notFound);
  }
  connect(code, false, name);
}

/** ホーム画面の「ホームがめんに おく」。Android の Chrome などはボタンでインストールの画面を出し、iPhone は手順を出す */
function setupInstall(): void {
  type PromptEvent = Event & { prompt(): Promise<unknown> };
  let promptEvent: PromptEvent | null = null;
  let installed = matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  const ios = isIos(navigator.userAgent, navigator.maxTouchPoints);
  const show = () => {
    const offer = installOffer({ installed, ios, canPrompt: promptEvent !== null });
    $("btn-install").hidden = offer !== "button";
    $("install-howto").hidden = offer !== "ios";
  };
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    promptEvent = e as PromptEvent;
    show();
  });
  window.addEventListener("appinstalled", () => {
    installed = true;
    show();
  });
  $("btn-install").onclick = () => {
    const p = promptEvent;
    promptEvent = null;
    show();
    void p?.prompt();
  };
  show();
}

function init(): void {
  fillTexts();
  const saved = localStorage.getItem(NAME_KEY) ?? "";
  const open = (mode: "create" | "join" | "story", code = "") => {
    app.mode = mode;
    showMessage(null);
    showNameScreen(mode, code, saved);
  };
  $("btn-create").onclick = () => open("create");
  $("btn-join").onclick = () => open("join");
  $("btn-story").onclick = () => open("story");
  $("btn-cancel").onclick = () => toTop(null);
  $("btn-go").onclick = () => void onGo();
  $("btn-back").onclick = () => showScreen("lobby");
  // 部屋を抜ける。押すと確かめる画面を出し、「ぬける」で抜けてホーム画面に戻る
  const leaveDialog = $("leave-dialog");
  for (const id of ["btn-leave-lobby", "btn-leave-game", "btn-leave-result"]) $(id).onclick = () => (leaveDialog.hidden = false);
  $("btn-leave-no").onclick = () => (leaveDialog.hidden = true);
  $("btn-leave-yes").onclick = () => {
    leaveDialog.hidden = true;
    app.conn?.leave();
    app.conn = null;
    void keepAwake(false);
    toTop(null);
  };
  // ストーリーの記録を消す。押すと確かめる画面を出し、「けす」で、このスマホのストーリーの記録だけを消す
  const resetDialog = $("reset-dialog");
  $("btn-story-reset").onclick = () => (resetDialog.hidden = false);
  $("btn-reset-no").onclick = () => (resetDialog.hidden = true);
  $("btn-reset-yes").onclick = () => {
    resetDialog.hidden = true;
    eraseStory(localStorage);
    // ボタンを描き直す。ホストなら、選んであるステージが記録より先のとき、最初のステージに戻す
    if (app.lobby) showLobby(app.lobby);
  };
  // アイテムの説明
  $("btn-items").onclick = () => openItemGuide(app.lobby?.mode === "story");
  $("btn-items-close").onclick = () => ($("items-dialog").hidden = true);

  controls = attachControls({
    pad: $("pad"),
    marker: $("pad-marker"),
    onDir: (dir) => app.conn?.send({ t: "input", dir }),
    onBomb: () => app.conn?.send({ t: "bomb" }),
    detonate: $("detonate"),
    onDetonate: () => app.conn?.send({ t: "detonate" }),
  });
  // 2回続けてタップしたときに、iOS が画面をずらさないようにする（#31）
  blockNativeTaps([board, $("controls")]);
  // やられた人は、盤面のマスをタップ（PC はクリック）して、ボムを投げ込む。1回目で投げる予定のマスになり、同じマスの2回目で投げる（サーバーが決める）
  board.addEventListener("pointerdown", (e) => {
    const st = app.lastState;
    if (!st || !canTapToThrow(throwHint(st.round, app.selfId, st.phase))) return;
    const at = tileAt(e.clientX, e.clientY, board.getBoundingClientRect());
    if (!at) return;
    e.preventDefault();
    app.conn?.send({ t: "throw", x: at.x, y: at.y });
  });
  window.addEventListener("resize", resizeBoard);

  // 音のボタン。押すたびにオンとオフを切り替え、スマホごとに覚える
  const soundBtn = $("btn-sound");
  const showSound = () => (soundBtn.textContent = sound.isMuted() ? TEXT.soundOff : TEXT.soundOn);
  soundBtn.onclick = () => {
    sound.setMuted(!sound.isMuted());
    showSound();
  };
  showSound();
  // ボタンを押したときの音。ボタンそれぞれの処理（音のオンとオフの切り替えも）のあとに鳴らす。
  // 押せないボタン（disabled）は click が起きないので鳴らない
  document.addEventListener("click", (e) => {
    const btn = e.target instanceof Element ? e.target.closest("button") : null;
    const se = btn ? tapSound(btn.id) : null;
    if (se) sound.se(se);
  });
  // ブラウザは画面に触るまで音を出さない。指で触ったときは、指を離したとき（pointerup、touchend）に音を出せるようになる
  for (const ev of ["pointerdown", "pointerup", "touchend", "keydown"]) {
    document.addEventListener(ev, () => sound.unlock(), { capture: true });
  }
  resizeBoard();
  requestAnimationFrame(frame);

  setupInstall();
  // 画面のファイルを取っておき、つながっていないときの画面を出す（HTTPS と localhost でだけ動く）
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});

  // /r/1234 で開いたら、番号が入った状態で名前の画面に進む
  const code = parseRoomPath(location.pathname);
  if (code) open("join", code);
  else showScreen("top");
}

init();
