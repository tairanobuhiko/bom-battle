import { SELF } from "cloudflare:test";
import type { ClientMessage, ServerMessage } from "../../src/shared/protocol";

export interface TestSocket {
  ws: WebSocket;
  messages: ServerMessage[];
  send(m: ClientMessage | string): void;
  /** まだ読んでいないメッセージから、条件に合う最初のものを待つ */
  next(pred: (m: ServerMessage) => boolean, timeoutMs?: number): Promise<ServerMessage>;
  closed(): Promise<{ code: number }>;
  close(): void;
}

const opened: TestSocket[] = [];

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function openSocket(code: string, opts: { create?: boolean } = {}): Promise<TestSocket> {
  const res = await SELF.fetch(`https://bom.test/api/rooms/${code}/ws${opts.create ? "?create=1" : ""}`, {
    headers: { Upgrade: "websocket" },
  });
  const ws = res.webSocket;
  if (!ws) throw new Error(`WebSocket にならなかった: ${res.status}`);
  ws.accept();

  const messages: ServerMessage[] = [];
  let cursor = 0;
  const listeners: (() => void)[] = [];
  let closeInfo: { code: number } | null = null;
  const closeListeners: ((c: { code: number }) => void)[] = [];

  ws.addEventListener("message", (e) => {
    messages.push(JSON.parse(e.data as string));
    for (const l of [...listeners]) l();
  });
  ws.addEventListener("close", (e) => {
    closeInfo = { code: e.code };
    for (const l of closeListeners) l(closeInfo);
  });

  const s: TestSocket = {
    ws,
    messages,
    send: (m) => ws.send(typeof m === "string" ? m : JSON.stringify(m)),
    next: (pred, timeoutMs = 2000) =>
      new Promise((resolve, reject) => {
        const check = () => {
          for (let i = cursor; i < messages.length; i++) {
            if (pred(messages[i])) {
              cursor = i + 1;
              listeners.splice(listeners.indexOf(check), 1);
              clearTimeout(timer);
              resolve(messages[i]);
              return;
            }
          }
        };
        const timer = setTimeout(() => {
          listeners.splice(listeners.indexOf(check), 1);
          reject(new Error(`待っていたメッセージが来ない。届いたもの: ${JSON.stringify(messages.map((m) => m.t))}`));
        }, timeoutMs);
        listeners.push(check);
        check();
      }),
    closed: () => (closeInfo ? Promise.resolve(closeInfo) : new Promise((r) => closeListeners.push(r))),
    close: () => {
      try {
        ws.close(1000, "test done");
      } catch {
        // もう閉じている
      }
    },
  };
  opened.push(s);
  return s;
}

export async function closeAll(): Promise<void> {
  while (opened.length > 0) opened.pop()!.close();
  await sleep(50);
}

/** 部屋に入り、welcome の playerId を返す */
export async function join(s: TestSocket, token: string, name = token): Promise<string> {
  s.send({ t: "join", token, name });
  const w = await s.next((m) => m.t === "welcome");
  return (w as Extract<ServerMessage, { t: "welcome" }>).playerId;
}
