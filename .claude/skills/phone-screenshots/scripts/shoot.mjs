// スマホの幅でボムバトルの画面を撮る。wrangler dev と、リモートデバッグを開けたヘッドレス Chrome が動いている前提
// 使い方: node shoot.mjs <シナリオ.mjs> <画面写真を置くフォルダ>
// シナリオは export default async function ({ makePage, createRoom, joinRoom, sleep, report }) { ... } を書く
// 見本は同じフォルダの example-scenario.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const BASE = process.env.SHOOT_BASE ?? "http://localhost:8787";
const CDP = process.env.SHOOT_CDP ?? "http://127.0.0.1:9333";
const SCREENS = ["top", "name", "lobby", "game", "result"];

const [scenarioArg, outArg] = process.argv.slice(2);
if (!scenarioArg || !outArg) {
  console.error("使い方: node shoot.mjs <シナリオ.mjs> <画面写真を置くフォルダ>");
  process.exit(2);
}
const outDir = resolve(outArg);
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** サーバーと Chrome が起きるまで待つ（起動した直後に流してもよいように） */
async function waitUp(url, label) {
  for (let i = 0; i < 120; i++) {
    try {
      const res = await fetch(url);
      if (res.ok) return res;
    } catch {}
    await sleep(500);
  }
  throw new Error(`${label} に つながらない: ${url}`);
}
await waitUp(`${BASE}/`, "wrangler dev");
const ver = await (await waitUp(`${CDP}/json/version`, "Chrome")).json();

const ws = new WebSocket(ver.webSocketDebuggerUrl);
await new Promise((r, j) => (ws.addEventListener("open", r, { once: true }), ws.addEventListener("error", j, { once: true })));
let nextId = 0;
const waiting = new Map();
ws.addEventListener("message", (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && waiting.has(m.id)) (waiting.get(m.id)(m), waiting.delete(m.id));
});
const send = (method, params = {}, sessionId) =>
  new Promise((res, rej) => {
    const n = ++nextId;
    waiting.set(n, (m) => (m.error ? rej(new Error(`${method}: ${m.error.message}`)) : res(m.result)));
    ws.send(JSON.stringify({ id: n, method, params, ...(sessionId ? { sessionId } : {}) }));
  });

// ページが部屋のサーバーに送ったメッセージ（ping 以外）、種類ごとの最後に届いたメッセージ、touchstart を止めたかを記録する
const HOOK = `(() => {
  window.__sent = []; window.__touch = []; window.__last = {};
  const orig = WebSocket.prototype.send;
  WebSocket.prototype.send = function (d) { try { const m = JSON.parse(d); if (m.t !== "ping") window.__sent.push(m); } catch {} return orig.call(this, d); };
  const Base = WebSocket;
  window.WebSocket = class extends Base {
    constructor(...args) {
      super(...args);
      this.addEventListener("message", (e) => { try { const m = JSON.parse(e.data); window.__last[m.t] = m; } catch {} });
    }
  };
  addEventListener("touchstart", (e) => window.__touch.push({ on: e.target.id || e.target.className || e.target.tagName, stopped: e.defaultPrevented }), false);
})();`;

const contexts = [];

/**
 * 1人ぶんのスマホを開く。人ごとに別のブラウザの文脈にするので、localStorage と sessionStorage は分かれる
 * width と height は CSS の px。画面写真は2倍の大きさになる（deviceScaleFactor 2）
 */
async function makePage({ width = 390, height = 844, touch = false } = {}) {
  const { browserContextId } = await send("Target.createBrowserContext");
  contexts.push(browserContextId);
  const { targetId } = await send("Target.createTarget", { url: "about:blank", browserContextId });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  await send("Page.enable", {}, sessionId);
  await send("Runtime.enable", {}, sessionId);
  await send("Network.enable", {}, sessionId);
  // アクセス解析に手元の確認を数えさせない
  await send("Network.setBlockedURLs", { urls: ["*google*", "*doubleclick*"] }, sessionId);
  const resize = (w, h) => send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 2, mobile: true }, sessionId);
  await resize(width, height);
  if (touch) await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 }, sessionId);
  await send("Page.addScriptToEvaluateOnNewDocument", { source: HOOK }, sessionId);

  const evaluate = async (expr) => {
    const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }, sessionId);
    if (r.exceptionDetails) throw new Error(`${expr}: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
    return r.result.value;
  };
  const q = (sel) => `document.querySelector(${JSON.stringify(sel)})`;
  const touchEv = (type, pts) => send("Input.dispatchTouchEvent", { type, touchPoints: pts.map((p) => ({ x: p.x, y: p.y })) }, sessionId);
  /** expr が真になるまで待ち、その値を返す。動きのある画面は、決まった秒数ではなくこれで待つ */
  const waitFor = async (expr, timeout = 5000) => {
    const until = Date.now() + timeout;
    for (;;) {
      const v = await evaluate(expr);
      if (v) return v;
      if (Date.now() > until) throw new Error(`待っても ならない: ${expr}`);
      await sleep(100);
    }
  };
  const page = {
    evaluate,
    waitFor,
    resize,
    /** 開いているのが、どの画面か（top、name、lobby、game、result） */
    screen: () => evaluate(`${JSON.stringify(SCREENS)}.find((s) => !document.getElementById("screen-" + s).hidden) ?? null`),
    go: async (path) => {
      await send("Page.navigate", { url: BASE + path }, sessionId);
      await waitFor(`document.readyState === "complete" && ${JSON.stringify(SCREENS)}.some((s) => !document.getElementById("screen-" + s)?.hidden)`, 10000);
    },
    click: async (sel) => (await evaluate(`${q(sel)}.click()`), await sleep(300)),
    type: (sel, v) => evaluate(`${q(sel)}.value = ${JSON.stringify(v)}`),
    text: (sel) => evaluate(`${q(sel)}?.textContent.trim() ?? null`),
    hidden: (sel) => evaluate(`${q(sel)}?.hidden ?? null`),
    disabled: (sel) => evaluate(`${q(sel)}?.disabled ?? null`),
    /** sel に当たる要素ごとの文字。ボタンは [文字] と書き、選ばれていれば *、押せなければ (押せない) をつける */
    texts: (sel) =>
      evaluate(`[...document.querySelectorAll(${JSON.stringify(sel)})].map((n) => n.tagName === "BUTTON"
        ? "[" + n.textContent.trim() + (n.classList.contains("selected") ? "*" : "") + (n.disabled ? "(押せない)" : "") + "]"
        : n.textContent.trim())`),
    /** 要素の上端・下端・高さ（CSS の px） */
    box: (sel) => evaluate(`(() => { const r = ${q(sel)}.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height) }; })()`),
    /** 画面の高さと中身の高さ。中身のほうが大きければ、はみ出している */
    fit: (screenId) => evaluate(`(() => { const s = document.getElementById(${JSON.stringify("screen-" + screenId)}); return { 画面の高さ: s.clientHeight, 中身の高さ: s.scrollHeight }; })()`),
    center: (sel) => evaluate(`(() => { const r = ${q(sel)}.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`),
    /** 指で1回たたく（touch: true で開いたページだけ） */
    tap: async (p) => (await touchEv("touchStart", [p]), await sleep(60), await touchEv("touchEnd", []), await sleep(250)),
    /** 指で p から (dx, dy) だけなぞる */
    swipe: async (p, dx, dy) => {
      await touchEv("touchStart", [p]);
      for (let i = 1; i <= 6; i++) (await touchEv("touchMove", [{ x: p.x + (dx * i) / 6, y: p.y + (dy * i) / 6 }]), await sleep(30));
      await sleep(300);
      await touchEv("touchEnd", []);
      await sleep(300);
    },
    /** 部屋のサーバーから最後に届いた、その種類（"state"、"lobby" など）のメッセージ。まだ届いていなければ null */
    last: (type) => evaluate(`window.__last[${JSON.stringify(type)}] ?? null`),
    /** 前に呼んだときから、部屋のサーバーに送ったメッセージと touchstart の記録を取り出す */
    take: async () => ({ sent: await evaluate("window.__sent.splice(0)"), touch: await evaluate("window.__touch.splice(0)") }),
    /** 画面写真を、出力のフォルダに file の名前で置き、その場所を返す */
    shot: async (file) => {
      const path = resolve(outDir, file);
      writeFileSync(path, Buffer.from((await send("Page.captureScreenshot", { format: "png" }, sessionId)).data, "base64"));
      return path;
    },
  };
  return page;
}

/**
 * ホームから部屋を作り、待機画面まで進んで、部屋の番号を返す
 * button: "#btn-create"（ふつうの部屋）か "#btn-story"（ストーリー）
 * storage: 部屋を作る前に localStorage に入れておく値（記録があるスマホを作るとき）
 */
async function createRoom(page, { name = "あき", button = "#btn-create", storage = {} } = {}) {
  await page.go("/");
  if (Object.keys(storage).length > 0) {
    await page.evaluate(`Object.entries(${JSON.stringify(storage)}).forEach(([k, v]) => localStorage.setItem(k, v))`);
    await page.go("/");
  }
  await page.click(button);
  await page.type("#input-name", name);
  await page.click("#btn-go");
  await page.waitFor(`!document.getElementById("screen-lobby").hidden && /^\\d{4}$/.test(document.getElementById("lobby-code").textContent)`, 10000);
  return page.text("#lobby-code");
}

/** 部屋の番号のアドレスを開いて入る。入ったあとの画面（lobby、game か、入れなければ top）を返す */
async function joinRoom(page, code, { name = "ぶん" } = {}) {
  await page.go(`/r/${code}`);
  await page.type("#input-name", name);
  await page.click("#btn-go");
  return page.waitFor(`["lobby", "game", "top"].find((s) => !document.getElementById("screen-" + s).hidden && (s !== "top" || document.getElementById("message").textContent))`, 10000);
}

const report = {};
let failed = null;
try {
  const scenario = await import(pathToFileURL(resolve(scenarioArg)).href);
  await scenario.default({ makePage, createRoom, joinRoom, sleep, report, outDir });
} catch (e) {
  failed = e;
}
for (const id of contexts) await send("Target.disposeBrowserContext", { browserContextId: id }).catch(() => {});
ws.close();
writeFileSync(resolve(outDir, "report.json"), JSON.stringify(report, null, 1));
console.log(JSON.stringify(report, null, 1));
if (failed) {
  console.error(failed);
  process.exit(1);
}
