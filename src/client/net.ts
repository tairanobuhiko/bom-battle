import type { ClientMessage, ServerMessage } from "../shared/protocol";
import { backoffMs } from "./text";

export type ConnStatus = "open" | "retrying" | "not_found" | "offline";

/**
 * その部屋用の合言葉。crypto.randomUUID() は http のページで使えないので、
 * getRandomValues で作る（家の Wi-Fi で試すときは http のため）
 */
export function roomToken(code: string): string {
  const key = `bom-battle:token:${code}`;
  let token = localStorage.getItem(key);
  if (!token) {
    token = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
    localStorage.setItem(key, token);
  }
  return token;
}

/** 部屋に人がいるか。true / false、通信できなければ null */
export async function roomExists(code: string): Promise<boolean | null> {
  try {
    const res = await fetch(`/api/rooms/${code}`);
    if (res.ok) return true;
    return res.status === 404 ? false : null;
  } catch {
    return null;
  }
}

/** 部屋サーバーにつなぐ。切れたら backoffMs の間隔でつなぎ直す */
export function connectRoom(opts: {
  code: string;
  create: boolean;
  name: string;
  onMessage: (m: ServerMessage) => void;
  onStatus: (s: ConnStatus) => void;
}): { send(m: ClientMessage): void; close(): void } {
  const token = roomToken(opts.code);
  let ws: WebSocket | null = null;
  let stopped = false;
  let failures = 0;

  const open = () => {
    if (stopped) return;
    const proto = location.protocol === "https:" ? "wss" : "ws";
    const sock = new WebSocket(`${proto}://${location.host}/api/rooms/${opts.code}/ws${opts.create ? "?create=1" : ""}`);
    ws = sock;
    sock.onopen = () => {
      failures = 0;
      sock.send(JSON.stringify({ t: "join", token, name: opts.name } satisfies ClientMessage));
      opts.onStatus("open");
    };
    sock.onmessage = (e) => {
      const m = JSON.parse(e.data as string) as ServerMessage;
      if (m.t === "error" && m.reason === "full") stopped = true;
      opts.onMessage(m);
    };
    sock.onclose = async (e) => {
      if (stopped || ws !== sock) return;
      // 4000: 同じ合言葉で別の画面からつなぎ直された。こちらは止める
      if (e.code === 4000) {
        stopped = true;
        return;
      }
      failures++;
      // WebSocket は失敗の理由（404 など）を受け取れないので、部屋があるかを別に尋ねる
      if (!opts.create && (await roomExists(opts.code)) === false) {
        stopped = true;
        opts.onStatus("not_found");
        return;
      }
      opts.onStatus(failures >= 5 ? "offline" : "retrying");
      setTimeout(open, backoffMs(failures - 1));
    };
  };
  open();

  return {
    send: (m) => {
      if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m));
    },
    close: () => {
      stopped = true;
      ws?.close(1000, "bye");
    },
  };
}
