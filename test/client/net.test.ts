import { describe, expect, it } from "vitest";
import { connectRoom, isFormerMember, type NetEnv, type SocketLike } from "../../src/client/net";
import type { ConnStatus } from "../../src/client/net";

class FakeSocket implements SocketLike {
  readyState = 0;
  sent: string[] = [];
  onopen: ((e: unknown) => void) | null = null;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onclose: ((e: { code: number }) => void) | null = null;
  constructor(public url: string) {}
  send(d: string) { this.sent.push(d); }
  close() { this.readyState = 3; }
  open() { this.readyState = 1; this.onopen?.({}); }
  recv(m: unknown) { this.onmessage?.({ data: JSON.stringify(m) }); }
  drop(code: number) { this.readyState = 3; this.onclose?.({ code }); }
}

function fakeEnv(existsStatus = 200) {
  const sockets: FakeSocket[] = [];
  const timers: (() => void)[] = [];
  const kv = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  };
  const env: NetEnv = {
    makeSocket: (url) => {
      const s = new FakeSocket(url);
      sockets.push(s);
      return s;
    },
    storage: kv(),
    session: kv(),
    protocol: "https:",
    host: "bom.test",
    fetch: async () => ({ ok: existsStatus === 200, status: existsStatus }),
    later: (fn) => void timers.push(fn),
  };
  return { env, sockets, timers };
}

const flush = () => new Promise((r) => setTimeout(r, 0));
const start = (env: NetEnv, statuses: ConnStatus[], create = false) =>
  connectRoom({ code: "1234", create, name: "あき", onMessage: () => {}, onStatus: (s) => statuses.push(s) }, env);

describe("つなぎ直し", () => {
  it("別の画面で開かれたら（4000）、つなぎ直さずに知らせる", async () => {
    const f = fakeEnv();
    const statuses: ConnStatus[] = [];
    start(f.env, statuses);
    f.sockets[0].open();
    f.sockets[0].drop(4000);
    await flush();
    expect(statuses).toEqual(["open", "replaced"]);
    expect(f.timers).toEqual([]);
  });

  it("入れたあとは、部屋サーバーが再起動しても作る印つきでつなぎ直す", async () => {
    const f = fakeEnv(404);
    const statuses: ConnStatus[] = [];
    start(f.env, statuses);
    f.sockets[0].open();
    f.sockets[0].recv({ t: "welcome", playerId: "p" });
    f.sockets[0].drop(1006);
    await flush();
    expect(statuses).not.toContain("not_found");
    f.timers.shift()!();
    expect(f.sockets[1].url).toBe("wss://bom.test/api/rooms/1234/ws?create=1");
  });

  it("読み込み直したあとも、同じ画面で入っていた部屋なら作る印つきでつなぐ", () => {
    const f = fakeEnv();
    f.env.session.setItem("bom-battle:member:1234", "1");
    start(f.env, []);
    expect(isFormerMember("1234", f.env.session)).toBe(true);
    expect(f.sockets[0].url).toBe("wss://bom.test/api/rooms/1234/ws?create=1");
  });

  it("入ったことのない部屋で切れて、部屋がなければ知らせる", async () => {
    const f = fakeEnv(404);
    const statuses: ConnStatus[] = [];
    start(f.env, statuses);
    f.sockets[0].drop(1006);
    await flush();
    expect(statuses).toEqual(["not_found"]);
    expect(f.sockets[0].url).toBe("wss://bom.test/api/rooms/1234/ws");
  });

  it("画面に戻ったときは、すぐにつなぎ直して同じ合言葉で入る", () => {
    const f = fakeEnv();
    const c = start(f.env, []);
    f.sockets[0].open();
    c.reconnectNow();
    expect(f.sockets.length).toBe(2);
    f.sockets[1].open();
    const join0 = JSON.parse(f.sockets[0].sent[0]);
    expect(join0.t).toBe("join");
    expect(JSON.parse(f.sockets[1].sent[0])).toEqual(join0);
  });

  it("つなぎ直しを待っている間に画面に戻っても、つなぐのは1本だけ", async () => {
    const f = fakeEnv();
    const c = start(f.env, []);
    f.sockets[0].drop(1006);
    await flush();
    c.reconnectNow();
    f.timers.shift()!();
    expect(f.sockets.length).toBe(2);
  });

  it("つなぎ直したら、押している向きを送り直す", async () => {
    const f = fakeEnv();
    const c = start(f.env, []);
    f.sockets[0].open();
    c.send({ t: "input", dir: "right" });
    f.sockets[0].drop(1006);
    await flush();
    f.timers.shift()!();
    f.sockets[1].open();
    expect(f.sockets[1].sent.map((d) => JSON.parse(d))).toEqual([
      { t: "join", token: expect.any(String), name: "あき" },
      { t: "input", dir: "right" },
    ]);
  });
});

describe("部屋を抜ける", () => {
  it("leave を1回だけ送って閉じ、切れても、つなぎ直さない", async () => {
    const f = fakeEnv();
    const statuses: ConnStatus[] = [];
    const conn = start(f.env, statuses);
    f.sockets[0].open();
    conn.leave();
    const leaves = f.sockets[0].sent.filter((d) => JSON.parse(d).t === "leave");
    expect(leaves).toEqual([JSON.stringify({ t: "leave" })]);
    expect(f.sockets[0].readyState).toBe(3);
    f.sockets[0].drop(4002);
    await flush();
    expect(f.timers).toEqual([]);
    expect(f.sockets).toHaveLength(1);
    expect(statuses).toEqual(["open"]);
  });
});

describe("部屋の種類（ストーリーかバトルか）", () => {
  const joinOf = (sock: FakeSocket) => JSON.parse(sock.sent[0]) as Record<string, unknown>;

  it("ストーリーの部屋を作るときは、join に mode を入れる。ふつうに作るときは入れない", () => {
    const f = fakeEnv();
    connectRoom({ code: "1234", create: true, name: "あき", mode: "story", onMessage: () => {}, onStatus: () => {} }, f.env);
    f.sockets[0].open();
    expect(joinOf(f.sockets[0])).toMatchObject({ t: "join", name: "あき", mode: "story" });
    const g = fakeEnv();
    start(g.env, [], true);
    g.sockets[0].open();
    expect(joinOf(g.sockets[0])).not.toHaveProperty("mode");
  });

  it("番号で入った部屋でも、待機画面で知った種類を、つなぎ直すときの join に入れる", async () => {
    const f = fakeEnv();
    start(f.env, []);
    f.sockets[0].open();
    expect(joinOf(f.sockets[0])).not.toHaveProperty("mode");
    f.sockets[0].recv({ t: "lobby", code: "1234", hostId: null, members: [], playing: false, stage: "normal", mode: "story", storyStage: 0 });
    f.sockets[0].drop(1006);
    await flush();
    f.timers[0]();
    f.sockets[1].open();
    expect(joinOf(f.sockets[1])).toMatchObject({ t: "join", mode: "story" });
  });
});
