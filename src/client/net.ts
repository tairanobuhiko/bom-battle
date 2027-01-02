// 部屋サーバーとの接続。ブラウザの機能は NetEnv にまとめ、テストでは差し替える（DOM の型は使わない）
import type { Dir } from "../game/types";
import type { ClientMessage, RoomMode, ServerMessage } from "../shared/protocol";
import { backoffMs } from "./text";

export type ConnStatus = "open" | "retrying" | "not_found" | "offline" | "replaced";

export interface KV {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface SocketLike {
  readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: ((e: unknown) => void) | null;
  onmessage: ((e: { data: unknown }) => void) | null;
  onclose: ((e: { code: number }) => void) | null;
}

export interface NetEnv {
  makeSocket(url: string): SocketLike;
  storage: KV;
  /** 画面（タブ）ごとの記録。読み込み直しても残る */
  session: KV;
  protocol: string;
  host: string;
  fetch(url: string): Promise<{ ok: boolean; status: number }>;
  later(fn: () => void, ms: number): void;
}

const OPEN = 1;

export function browserEnv(): NetEnv {
  const g = globalThis as unknown as {
    WebSocket: new (url: string) => SocketLike;
    localStorage: KV;
    sessionStorage: KV;
    location: { protocol: string; host: string };
    fetch: (url: string) => Promise<{ ok: boolean; status: number }>;
  };
  return {
    makeSocket: (url) => new g.WebSocket(url),
    storage: g.localStorage,
    session: g.sessionStorage,
    protocol: g.location.protocol,
    host: g.location.host,
    fetch: (url) => g.fetch(url),
    later: (fn, ms) => void setTimeout(fn, ms),
  };
}

/**
 * その部屋用の合言葉。crypto.randomUUID() は http のページで使えないので、
 * getRandomValues で作る（家の Wi-Fi で試すときは http のため）
 */
export function roomToken(code: string, storage: KV = browserEnv().storage): string {
  const key = `bom-battle:token:${code}`;
  let token = storage.getItem(key);
  if (!token) {
    token = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
    storage.setItem(key, token);
  }
  return token;
}

const memberKey = (code: string) => `bom-battle:member:${code}`;

/** この画面（タブ）で、その部屋に入ったことがあるか */
export function isFormerMember(code: string, session: KV = browserEnv().session): boolean {
  return session.getItem(memberKey(code)) === "1";
}

/** 部屋に人がいるか。true / false、通信できなければ null */
export async function roomExists(code: string, fetchFn: NetEnv["fetch"] = browserEnv().fetch): Promise<boolean | null> {
  try {
    const res = await fetchFn(`/api/rooms/${code}`);
    if (res.ok) return true;
    return res.status === 404 ? false : null;
  } catch {
    return null;
  }
}

/** 部屋サーバーにつなぐ。切れたら backoffMs の間隔でつなぎ直す */
export function connectRoom(
  opts: {
    code: string;
    create: boolean;
    name: string;
    /** ストーリーの部屋を作るときは "story"。番号で入るときは渡さない（待機画面で知る） */
    mode?: RoomMode;
    onMessage: (m: ServerMessage) => void;
    onStatus: (s: ConnStatus) => void;
  },
  env: NetEnv = browserEnv(),
): { send(m: ClientMessage): void; close(): void; leave(): void; reconnectNow(): void } {
  const token = roomToken(opts.code, env.storage);
  let ws: SocketLike | null = null;
  let stopped = false;
  let failures = 0;
  /** つなぎ直しの予約の番号。画面に戻ってすぐつないだら、古い予約は動かさない */
  let attempt = 0;
  /** 押している向き。つなぎ直したら送り直す */
  let heldDir: Dir | null = null;
  /** 部屋の種類。待機画面で知ったら覚え、つなぎ直すときに送る（部屋サーバーが再起動して空でも、同じ種類の部屋に戻れるように） */
  let mode = opts.mode;

  // 一度入れた部屋は、部屋サーバーが再起動して空になっていても、作る印つきでつなぎ直す
  const asCreator = () => opts.create || isFormerMember(opts.code, env.session);

  const open = () => {
    if (stopped) return;
    const proto = env.protocol === "https:" ? "wss" : "ws";
    const sock = env.makeSocket(`${proto}://${env.host}/api/rooms/${opts.code}/ws${asCreator() ? "?create=1" : ""}`);
    ws = sock;
    sock.onopen = () => {
      failures = 0;
      sock.send(JSON.stringify({ t: "join", token, name: opts.name, ...(mode ? { mode } : {}) } satisfies ClientMessage));
      if (heldDir) sock.send(JSON.stringify({ t: "input", dir: heldDir } satisfies ClientMessage));
      opts.onStatus("open");
    };
    sock.onmessage = (e) => {
      const m = JSON.parse(e.data as string) as ServerMessage;
      if (m.t === "welcome") env.session.setItem(memberKey(opts.code), "1");
      if (m.t === "lobby") mode = m.mode;
      if (m.t === "error" && m.reason === "full") stopped = true;
      opts.onMessage(m);
    };
    sock.onclose = async (e) => {
      if (stopped || ws !== sock) return;
      // 4000: 同じ合言葉で別の画面からつなぎ直された。こちらは止めて知らせる
      if (e.code === 4000) {
        stopped = true;
        opts.onStatus("replaced");
        return;
      }
      failures++;
      // WebSocket は失敗の理由（404 など）を受け取れないので、部屋があるかを別に尋ねる
      if (!asCreator() && (await roomExists(opts.code, env.fetch)) === false) {
        stopped = true;
        opts.onStatus("not_found");
        return;
      }
      opts.onStatus(failures >= 5 ? "offline" : "retrying");
      const n = ++attempt;
      env.later(() => {
        if (n === attempt) open();
      }, backoffMs(failures - 1));
    };
  };
  open();

  return {
    send: (m) => {
      if (m.t === "input") heldDir = m.dir;
      if (ws?.readyState === OPEN) ws.send(JSON.stringify(m));
    },
    close: () => {
      stopped = true;
      ws?.close(1000, "bye");
    },
    // 自分で部屋を抜ける。leave を1回だけ送ってから閉じ、つなぎ直さない
    leave: () => {
      if (ws?.readyState === OPEN) ws.send(JSON.stringify({ t: "leave" } satisfies ClientMessage));
      stopped = true;
      ws?.close(1000, "bye");
    },
    // 画面に戻ったとき用。見た目は開いていても切れていることがあるので、すぐにつなぎ直す
    reconnectNow: () => {
      if (stopped) return;
      attempt++;
      const old = ws;
      ws = null;
      try {
        old?.close(1000, "resume");
      } catch {
        // もう閉じている
      }
      open();
    },
  };
}
