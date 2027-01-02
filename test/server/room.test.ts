import { env, runInDurableObject, SELF } from "cloudflare:test";
import { afterEach, describe, expect, it } from "vitest";
import type { Room } from "../../src/server/room";
import { STORY_STAGES } from "../../src/game/story";
import { CONFIG } from "../../src/shared/config";
import type { ServerMessage } from "../../src/shared/protocol";
import { closeAll, join, openSocket, sleep } from "./helpers";

type Lobby = Extract<ServerMessage, { t: "lobby" }>;
type State = Extract<ServerMessage, { t: "state" }>;
const isLobby = (pred: (l: Lobby) => boolean) => (m: ServerMessage) => m.t === "lobby" && pred(m);
const isState = (pred: (s: State) => boolean = () => true) => (m: ServerMessage) => m.t === "state" && pred(m);
const roomStub = (code: string) => env.ROOM.get(env.ROOM.idFromName(code));

/** 作った人と、もう1人を部屋に入れる */
async function twoPlayers(code: string) {
  const a = await openSocket(code, { create: true });
  const aid = await join(a, "ta", "あき");
  const b = await openSocket(code);
  const bid = await join(b, "tb", "ぶん");
  return { a, aid, b, bid };
}

/** 作った人と、もう2人を部屋に入れる */
async function threePlayers(code: string) {
  const { a, aid, b, bid } = await twoPlayers(code);
  const c = await openSocket(code);
  const cid = await join(c, "tc", "ちい");
  return { a, aid, b, bid, c, cid };
}

afterEach(closeAll);

describe("部屋サーバーと Worker の入口", () => {
  it("部屋を作ると4桁の番号が返る", async () => {
    const res = await SELF.fetch("https://bom.test/api/rooms", { method: "POST" });
    expect(res.status).toBe(201);
    expect((await res.json<{ code: string }>()).code).toMatch(/^\d{4}$/);
  });

  it("知らない API は 404", async () => {
    expect((await SELF.fetch("https://bom.test/api/nothing")).status).toBe(404);
  });

  it("作った人は入れて、ホストになる", async () => {
    const a = await openSocket("1001", { create: true });
    const aid = await join(a, "ta", "たろう");
    const l = await a.next((m) => m.t === "lobby");
    expect(l).toMatchObject({ code: "1001", hostId: aid, playing: false, members: [{ name: "たろう", slot: 0, connected: true }] });
  });

  it("誰もいない部屋に、作る印なしでは入れない", async () => {
    const res = await SELF.fetch("https://bom.test/api/rooms/1002/ws", { headers: { Upgrade: "websocket" } });
    expect(res.status).toBe(404);
    expect((await SELF.fetch("https://bom.test/api/rooms/1002")).status).toBe(404);
    expect((await SELF.fetch("https://bom.test/api/rooms/12ab")).status).toBe(404);
  });

  it("人がいる部屋は、あると答える", async () => {
    const a = await openSocket("1012", { create: true });
    await join(a, "ta");
    const res = await SELF.fetch("https://bom.test/api/rooms/1012");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ exists: true });
  });

  it("5人目は満員で断られる", async () => {
    const code = "1003";
    const first = await openSocket(code, { create: true });
    await join(first, "t0");
    const rest = [];
    for (let i = 1; i < 5; i++) rest.push(await openSocket(code));
    for (let i = 0; i < 3; i++) await join(rest[i], `t${i + 1}`);
    rest[3].send({ t: "join", token: "t4", name: "p4" });
    expect(await rest[3].next((m) => m.t === "error")).toEqual({ t: "error", reason: "full" });
  });

  it("ホスト以外のスタートは無視し、ホストが押すと状態が届き始める", async () => {
    const { a, b } = await twoPlayers("1004");
    b.send({ t: "start" });
    await sleep(300);
    expect(a.messages.some((m) => m.t === "state")).toBe(false);
    a.send({ t: "start" });
    expect(await b.next(isState())).toMatchObject({ phase: "playing" });
  });

  it("右を押すと自分のキャラが右へ進む", async () => {
    const { a, aid } = await twoPlayers("1005");
    a.send({ t: "start" });
    await a.next(isState());
    a.send({ t: "input", dir: "right" });
    await a.next(isState((s) => s.round.players.find((p) => p.id === aid)!.x === 2));
  });

  it("同じ合言葉で入り直すと、古い接続はコード4000で閉じ、同じキャラで続く", async () => {
    const { a, aid } = await twoPlayers("1006");
    const a2 = await openSocket("1006");
    const aid2 = await join(a2, "ta");
    expect((await a.closed()).code).toBe(4000);
    expect(aid2).toBe(aid);
    const l = (await a2.next((m) => m.t === "lobby")) as Lobby;
    expect(l.members.map((m) => m.slot)).toEqual([0, 1]);
    expect(l.hostId).toBe(aid);
  });

  it("試合中に切れた人は、同じ合言葉で同じキャラに戻る", async () => {
    const { a, b, bid } = await twoPlayers("1007");
    a.send({ t: "start" });
    await b.next(isState());
    b.close();
    await a.next(isLobby((l) => l.members.some((m) => m.playerId === bid && !m.connected)));
    const b2 = await openSocket("1007");
    expect(await join(b2, "tb")).toBe(bid);
    await a.next(isLobby((l) => l.members.some((m) => m.playerId === bid && m.connected)));
    await b2.next(isState());
  });

  it("試合中にホストが切れると次の人がホストになり、状態は届き続ける", async () => {
    const { a, b, bid } = await twoPlayers("1008");
    a.send({ t: "start" });
    await b.next(isState());
    a.close();
    await b.next(isLobby((l) => l.hostId === bid && l.playing));
    await b.next(isState());
  });

  it("全員が抜けると、試合の繰り返しが止まる", async () => {
    const { a, b } = await twoPlayers("1009");
    a.send({ t: "start" });
    await b.next(isState());
    await runInDurableObject(roomStub("1009"), (room: Room) => expect(room.isTicking()).toBe(true));
    a.close();
    b.close();
    await sleep(200);
    await runInDurableObject(roomStub("1009"), (room: Room) => expect(room.isTicking()).toBe(false));
  });

  it("試合中に同じ合言葉で入り直すと、押していた向きは止まる", async () => {
    const { a, aid } = await twoPlayers("1013");
    a.send({ t: "start" });
    await a.next(isState());
    a.send({ t: "input", dir: "down" });
    await sleep(100);
    await runInDurableObject(roomStub("1013"), (room: Room) => expect(room.inputOf(aid)).toEqual({ dir: "down", bomb: false, detonate: false, throwAt: null }));
    const a2 = await openSocket("1013");
    expect(await join(a2, "ta")).toBe(aid);
    await sleep(50);
    await runInDurableObject(roomStub("1013"), (room: Room) => expect(room.inputOf(aid)).toEqual({ dir: null, bomb: false, detonate: false, throwAt: null }));
  });

  it("試合中の爆発の操作（detonate）は受け付け、使ったあとは消える", async () => {
    const { a, aid } = await twoPlayers("1014");
    a.send({ t: "start" });
    await a.next(isState());
    a.send({ t: "detonate" });
    await sleep(150);
    expect(a.messages.some((m) => m.t === "error")).toBe(false);
    await runInDurableObject(roomStub("1014"), (room: Room) => expect(room.inputOf(aid)?.detonate).toBe(false));
  });

  it("試合中の投げ込み（throw）は受け付け、使ったあとは消える", async () => {
    const { a, aid } = await twoPlayers("1015");
    a.send({ t: "start" });
    await a.next(isState());
    a.send({ t: "throw", x: 1, y: 1 });
    await sleep(150);
    expect(a.messages.some((m) => m.t === "error")).toBe(false);
    await runInDurableObject(roomStub("1015"), (room: Room) => expect(room.inputOf(aid)?.throwAt).toBeNull());
  });

  it("盤の外のマスや、整数でない場所への投げ込みには bad_message を返す", async () => {
    const a = await openSocket("1016", { create: true });
    const bad = [
      { t: "throw", x: CONFIG.BOARD_W, y: 0 },
      { t: "throw", x: 0, y: CONFIG.BOARD_H },
      { t: "throw", x: -1, y: 0 },
      { t: "throw", x: 1.5, y: 2 },
      { t: "throw", x: "1", y: 2 },
      { t: "throw", x: 1 },
    ];
    for (const m of bad) {
      a.send(m as never);
      expect(await a.next((x) => x.t === "error"), JSON.stringify(m)).toEqual({ t: "error", reason: "bad_message" });
    }
  });

  it("読めないメッセージには bad_message を返し、接続は続く", async () => {
    const a = await openSocket("1010", { create: true });
    a.send("{");
    expect(await a.next((m) => m.t === "error")).toEqual({ t: "error", reason: "bad_message" });
    a.send({ t: "nothing" } as never);
    expect(await a.next((m) => m.t === "error")).toEqual({ t: "error", reason: "bad_message" });
    await join(a, "ta");
  });

  it("試合中に入った人は待ちになり、状態は届かない", async () => {
    const { a } = await twoPlayers("1011");
    a.send({ t: "start" });
    await a.next(isState());
    const c = await openSocket("1011");
    const cid = await join(c, "tc");
    await c.next(isLobby((l) => l.members.some((m) => m.playerId === cid && m.waiting)));
    await sleep(300);
    expect(c.messages.some((m) => m.t === "state")).toBe(false);
  });
});

describe("部屋を抜ける（leave）", () => {
  it("待機中に抜けると、コード4002で閉じ、ほかの人の一覧から消える", async () => {
    const { a, b, bid } = await twoPlayers("1020");
    b.send({ t: "leave" });
    expect((await b.closed()).code).toBe(4002);
    await a.next(isLobby((l) => l.members.length === 1 && !l.members.some((m) => m.playerId === bid)));
  });

  it("部屋を作った人が抜けても、残った人がホストになってスタートを押せる", async () => {
    const { a, b, bid, c } = await threePlayers("1021");
    a.send({ t: "leave" });
    await b.next(isLobby((l) => l.hostId === bid && l.members.length === 2));
    b.send({ t: "start" });
    expect(await c.next(isState())).toMatchObject({ phase: "playing" });
  });

  it("試合中に抜けると、その人のキャラはすぐにやられたことになり、ほかの人で試合が続く", async () => {
    const { a, b, c, cid } = await threePlayers("1022");
    a.send({ t: "start" });
    await c.next(isState());
    c.send({ t: "leave" });
    await a.next(isLobby((l) => l.playing && l.members.length === 2 && !l.members.some((m) => m.playerId === cid)));
    const st = (await b.next(isState((s) => s.round.players.some((p) => p.id === cid && !p.alive)))) as State;
    expect(st.phase).toBe("playing");
    expect(st.round.players.filter((p) => p.alive)).toHaveLength(2);
    await runInDurableObject(roomStub("1022"), (room: Room) => expect(room.isTicking()).toBe(true));
  });

  it("試合中に抜けて、試合に出ている人が1人になったら、試合を終えて全員を待機に戻す", async () => {
    const { a, b } = await twoPlayers("1023");
    a.send({ t: "start" });
    await a.next(isState());
    b.send({ t: "leave" });
    await a.next(isLobby((l) => !l.playing && l.members.length === 1));
    await runInDurableObject(roomStub("1023"), (room: Room) => expect(room.isTicking()).toBe(false));
  });

  it("試合中に抜けた人が入り直すと、次の試合からの参加（待ち）になる", async () => {
    const { a, c, cid } = await threePlayers("1024");
    a.send({ t: "start" });
    await c.next(isState());
    c.send({ t: "leave" });
    await c.closed();
    const c2 = await openSocket("1024");
    const cid2 = await join(c2, "tc", "ちい");
    expect(cid2).not.toBe(cid);
    await a.next(isLobby((l) => l.members.some((m) => m.playerId === cid2 && m.waiting)));
  });

  it("抜けずに切れただけなら、今までどおり席を取っておく", async () => {
    const { a, c, cid } = await threePlayers("1025");
    a.send({ t: "start" });
    await c.next(isState());
    c.close();
    await a.next(isLobby((l) => l.members.some((m) => m.playerId === cid && !m.connected)));
  });
});

describe("ステージを選ぶ（stage）", () => {
  const lastLobby = (s: { messages: ServerMessage[] }) => s.messages.filter((m): m is Lobby => m.t === "lobby").at(-1)!;
  const savedStage = (code: string) =>
    runInDurableObject(roomStub(code), (_room: Room, state: DurableObjectState) => state.storage.kv.get("stage"));

  it("部屋を作ったときは、いつもの", async () => {
    const { a } = await twoPlayers("1026");
    await a.next(isLobby((l) => l.members.length === 2));
    expect(lastLobby(a).stage).toBe("normal");
  });

  it("ホストが選ぶと、全員の待機画面に届き、部屋のサーバーの保存にも残る（眠っても消えない）", async () => {
    const { a, b } = await twoPlayers("1027");
    a.send({ t: "stage", stage: "open" });
    await b.next(isLobby((l) => l.stage === "open"));
    expect(await savedStage("1027")).toBe("open");
  });

  it("ホスト以外が選んでも、変わらない", async () => {
    const { a, b } = await twoPlayers("1028");
    b.send({ t: "stage", stage: "max" });
    await sleep(300);
    expect(lastLobby(a).stage).toBe("normal");
  });

  it("知らないステージには bad_message を返す", async () => {
    const { a } = await twoPlayers("1029");
    a.send(JSON.stringify({ t: "stage", stage: "moon" }));
    expect(await a.next((m) => m.t === "error")).toEqual({ t: "error", reason: "bad_message" });
  });

  it("試合中は変えられない", async () => {
    const { a, b } = await twoPlayers("1030");
    a.send({ t: "start" });
    await b.next(isState());
    a.send({ t: "stage", stage: "hard" });
    await sleep(300);
    expect(lastLobby(b).stage).toBe("normal");
    expect(await savedStage("1030")).toBeUndefined();
  });

  it("スタートすると、選んだステージで試合が始まる", async () => {
    const { a, b } = await twoPlayers("1031");
    a.send({ t: "stage", stage: "max" });
    await b.next(isLobby((l) => l.stage === "max"));
    a.send({ t: "start" });
    const s = (await b.next(isState())) as State;
    expect(s.round.players.map((p) => p.fire)).toEqual([CONFIG.MAX_FIRE, CONFIG.MAX_FIRE]);
  });

  it("全員が抜けたあとに同じ番号で部屋を作り直すと、いつものに戻る", async () => {
    const { a, b } = await twoPlayers("1032");
    a.send({ t: "stage", stage: "open" });
    await b.next(isLobby((l) => l.stage === "open"));
    a.close();
    b.close();
    await sleep(200);
    const again = await openSocket("1032", { create: true });
    await join(again, "td", "しの");
    await again.next(isLobby(() => true));
    expect(lastLobby(again).stage).toBe("normal");
  });
});

describe("CPU と対戦する（cpuAdd・cpuLevel・cpuRemove）", () => {
  const lastLobby = (s: { messages: ServerMessage[] }) => s.messages.filter((m): m is Lobby => m.t === "lobby").at(-1)!;
  const savedCpus = (code: string) =>
    runInDurableObject(roomStub(code), (_room: Room, state: DurableObjectState) => state.storage.kv.get("cpus"));
  const cpusIn = (l: Lobby) => l.members.filter((m) => m.cpu).map((m) => ({ slot: m.slot, name: m.name, cpu: m.cpu, connected: m.connected }));

  it("ホストが入れると、空いている一番小さい席に「ふつう」の CPU が座り、全員の待機画面に届く。保存にも残る（眠っても消えない）", async () => {
    const { a, b } = await twoPlayers("1033");
    a.send({ t: "cpuAdd" });
    const l = (await b.next(isLobby((x) => x.members.length === 3))) as Lobby;
    expect(cpusIn(l)).toEqual([{ slot: 2, name: "CPU3", cpu: "normal", connected: true }]);
    expect(await savedCpus("1033")).toEqual([{ slot: 2, level: "normal" }]);
  });

  it("ホストは、CPU の強さを変えたり、はずしたりできる", async () => {
    const a = await openSocket("1034", { create: true });
    await join(a, "ta", "あき");
    a.send({ t: "cpuAdd" });
    await a.next(isLobby((l) => l.members.length === 2));
    a.send({ t: "cpuLevel", slot: 1, level: "hard" });
    await a.next(isLobby((l) => l.members.some((m) => m.cpu === "hard")));
    a.send({ t: "cpuRemove", slot: 1 });
    await a.next(isLobby((l) => l.members.length === 1));
    expect(await savedCpus("1034")).toEqual([]);
  });

  it("ホスト以外が押しても、変わらない", async () => {
    const { a, b } = await twoPlayers("1035");
    a.send({ t: "cpuAdd" });
    await b.next(isLobby((l) => l.members.length === 3));
    b.send({ t: "cpuAdd" });
    b.send({ t: "cpuLevel", slot: 2, level: "easy" });
    b.send({ t: "cpuRemove", slot: 2 });
    await sleep(300);
    expect(cpusIn(lastLobby(a))).toEqual([{ slot: 2, name: "CPU3", cpu: "normal", connected: true }]);
  });

  it("知らない強さや、ない席には bad_message を返す", async () => {
    const a = await openSocket("1036", { create: true });
    await join(a, "ta");
    a.send({ t: "cpuAdd" });
    await a.next(isLobby((l) => l.members.length === 2));
    a.send(JSON.stringify({ t: "cpuLevel", slot: 1, level: "oni" }));
    expect(await a.next((m) => m.t === "error")).toEqual({ t: "error", reason: "bad_message" });
    a.send(JSON.stringify({ t: "cpuRemove", slot: 4 }));
    expect(await a.next((m) => m.t === "error")).toEqual({ t: "error", reason: "bad_message" });
  });

  it("CPU で席が埋まると、あとから来た人は入れない。CPU もそれ以上入らない", async () => {
    const a = await openSocket("1037", { create: true });
    await join(a, "ta");
    for (let i = 0; i < 4; i++) a.send({ t: "cpuAdd" });
    await a.next(isLobby((l) => l.members.length === 4));
    await sleep(200);
    expect(lastLobby(a).members.length).toBe(4);
    const b = await openSocket("1037");
    b.send({ t: "join", token: "tb", name: "ぶん" });
    expect(await b.next((m) => m.t === "error")).toEqual({ t: "error", reason: "full" });
  });

  it("CPU がいれば、1人でもスタートでき、CPU は自分で動く", async () => {
    const a = await openSocket("1038", { create: true });
    const aid = await join(a, "ta", "あき");
    a.send({ t: "cpuAdd" });
    await a.next(isLobby((l) => l.members.length === 2));
    a.send({ t: "start" });
    const first = (await a.next(isState())) as State;
    expect(first.round.players.map((p) => p.id)).toEqual([aid, "cpu-1"]);
    // 試合中も、待機画面の CPU は1人（切れている人として、もう1度数えない）
    expect(lastLobby(a)).toMatchObject({ playing: true, members: [{ slot: 0 }, { slot: 1, cpu: "normal", connected: true }] });
    expect(lastLobby(a).members.length).toBe(2);
    const cpuAt = (s: State) => s.round.players.find((p) => p.id === "cpu-1")!;
    const start = cpuAt(first);
    const moved = (await a.next(isState((s) => cpuAt(s).x !== start.x || cpuAt(s).y !== start.y), 3000)) as State;
    expect(cpuAt(moved).alive).toBe(true);
  });

  it("試合中は、CPU を入れられない", async () => {
    const { a, b } = await twoPlayers("1039");
    a.send({ t: "start" });
    await b.next(isState());
    a.send({ t: "cpuAdd" });
    await sleep(300);
    expect(cpusIn(lastLobby(b))).toEqual([]);
    expect(await savedCpus("1039")).toBeUndefined();
  });

  it("CPU とだけ遊んでいた人が抜けると、試合は止まる", async () => {
    const a = await openSocket("1040", { create: true });
    await join(a, "ta");
    const b = await openSocket("1040");
    await join(b, "tb");
    a.send({ t: "cpuAdd" });
    await a.next(isLobby((l) => l.members.length === 3));
    a.send({ t: "start" });
    await b.next(isState());
    a.send({ t: "leave" });
    await sleep(200);
    expect(await runInDurableObject(roomStub("1040"), (room: Room) => room.isTicking())).toBe(true); // 人（ぶん）と CPU が残る
    b.send({ t: "leave" });
    await sleep(200);
    expect(await runInDurableObject(roomStub("1040"), (room: Room) => room.isTicking())).toBe(false);
  });

  it("全員が抜けたあとに同じ番号で部屋を作り直すと、CPU はいない", async () => {
    const a = await openSocket("1041", { create: true });
    await join(a, "ta");
    a.send({ t: "cpuAdd" });
    await a.next(isLobby((l) => l.members.length === 2));
    a.close();
    await sleep(200);
    const again = await openSocket("1041", { create: true });
    await join(again, "td", "しの");
    await again.next(isLobby(() => true));
    expect(lastLobby(again).members.map((m) => m.name)).toEqual(["しの"]);
  });
});

describe("ストーリーの部屋", () => {
  type StoryEnd = Extract<ServerMessage, { t: "storyEnd" }>;
  const lastLobby = (s: { messages: ServerMessage[] }) => s.messages.filter((m): m is Lobby => m.t === "lobby").at(-1)!;
  const saved = (code: string, key: string) =>
    runInDurableObject(roomStub(code), (_room: Room, state: DurableObjectState) => state.storage.kv.get(key));
  /** ストーリーの部屋として入る（部屋を作る人と、入り直す人が送る） */
  async function joinStory(s: Awaited<ReturnType<typeof openSocket>>, token: string, name = token): Promise<string> {
    s.send({ t: "join", token, name, mode: "story" });
    const w = await s.next((m) => m.t === "welcome");
    return (w as Extract<ServerMessage, { t: "welcome" }>).playerId;
  }
  /** 試合中の盤面の、条件に合うキャラをやられたことにする */
  const knockOut = (code: string, pick: (id: string) => boolean) =>
    runInDurableObject(roomStub(code), (room: Room) => {
      for (const p of room.storyRound()!.players) if (pick(p.id)) p.alive = false;
    });

  it("ストーリーの部屋を作ると、待機画面に「ストーリー」と、最初のステージが届く。ふつうに作った部屋は「バトル」", async () => {
    const a = await openSocket("1042", { create: true });
    const aid = await joinStory(a, "ta", "あき");
    expect(await a.next(isLobby(() => true))).toMatchObject({ mode: "story", storyStage: 0, hostId: aid, playing: false });
    const b = await openSocket("1043", { create: true });
    await join(b, "tb");
    expect(await b.next(isLobby(() => true))).toMatchObject({ mode: "battle" });
  });

  it("2人目は、部屋の番号で入ればストーリーの部屋に入る。3人目は入れない", async () => {
    const a = await openSocket("1044", { create: true });
    await joinStory(a, "ta", "あき");
    const b = await openSocket("1044");
    await join(b, "tb", "ぶん");
    expect(await b.next(isLobby((l) => l.members.length === 2))).toMatchObject({ mode: "story" });
    const c = await openSocket("1044");
    c.send({ t: "join", token: "tc", name: "ちい" });
    expect(await c.next((m) => m.t === "error")).toEqual({ t: "error", reason: "full" });
  });

  it("ステージはホストだけが選べる。全員の待機画面に届き、保存にも残る。知らない番号には bad_message を返す", async () => {
    const a = await openSocket("1045", { create: true });
    await joinStory(a, "ta", "あき");
    const b = await openSocket("1045");
    await join(b, "tb", "ぶん");
    a.send({ t: "storyStage", stage: 2 });
    await b.next(isLobby((l) => l.storyStage === 2));
    expect(await saved("1045", "storyStage")).toBe(2);
    b.send({ t: "storyStage", stage: 0 });
    await sleep(300);
    expect(lastLobby(a).storyStage).toBe(2);
    a.send(JSON.stringify({ t: "storyStage", stage: 99 }));
    expect(await a.next((m) => m.t === "error")).toEqual({ t: "error", reason: "bad_message" });
  });

  it("ストーリーの部屋では、CPU を入れられず、バトルのステージも選べない。バトルの部屋では、ストーリーのステージを選べない", async () => {
    const a = await openSocket("1046", { create: true });
    await joinStory(a, "ta", "あき");
    await a.next(isLobby(() => true));
    a.send({ t: "cpuAdd" });
    a.send({ t: "stage", stage: "open" });
    await sleep(300);
    expect(lastLobby(a)).toMatchObject({ stage: "normal", members: [{ name: "あき" }] });
    expect(lastLobby(a).members.length).toBe(1);
    const b = await openSocket("1053", { create: true });
    await join(b, "tb");
    b.send({ t: "storyStage", stage: 1 });
    await sleep(300);
    expect(await saved("1053", "storyStage")).toBeUndefined();
  });

  it("敵の種類は、ゲームの状態に入って届く（1-2 にはポイズンがいる）", async () => {
    const a = await openSocket("1054", { create: true });
    await joinStory(a, "ta", "あき");
    a.send({ t: "storyStage", stage: 1 });
    await a.next(isLobby((l) => l.storyStage === 1));
    a.send({ t: "start" });
    const first = (await a.next(isState())) as State;
    const kinds = first.round.players.filter((p) => p.id.startsWith("enemy-")).map((p) => p.enemy?.kind);
    expect(kinds).toEqual(STORY_STAGES[1].enemies.map((e) => e.kind));
    expect(kinds).toContain("poison");
  });

  it("ボスのステージを始めると、遊ぶ人にボスの登場が届く。ゲームの状態に、ボスの体力が入る。登場の間は時間が進まない", async () => {
    const boss = STORY_STAGES.findIndex((st) => st.boss);
    const a = await openSocket("1055", { create: true });
    await joinStory(a, "ta", "あき");
    a.send({ t: "storyStage", stage: boss });
    await a.next(isLobby((l) => l.storyStage === boss));
    a.send({ t: "start" });
    const first = (await a.next(isState())) as State;
    expect(first.phase).toBe("playing");
    expect(first.round.elapsedMs).toBe(0);
    expect(first.round.players.find((p) => p.id === "enemy-0")!.boss).toMatchObject({ kind: "golem", hp: CONFIG.BOSS_HP.golem });
    expect(await a.next((m) => m.t === "bossIntro")).toEqual({ t: "bossIntro", boss: "golem" });
  });

  it("1人でスタートでき、選んだステージの敵が出て、自分で動く。待機画面の一覧に敵は出ない", async () => {
    const a = await openSocket("1047", { create: true });
    const aid = await joinStory(a, "ta", "あき");
    a.send({ t: "start" });
    const first = (await a.next(isState())) as State;
    expect(first.round.players.map((p) => p.id)).toEqual([aid, "enemy-0", "enemy-1"]);
    expect(first).toMatchObject({ scores: {}, phase: "playing" });
    expect(lastLobby(a)).toMatchObject({ playing: true, members: [{ playerId: aid }] });
    expect(lastLobby(a).members.length).toBe(1);
    const enemyAt = (s: State) => s.round.players.find((p) => p.id === "enemy-0")!;
    const start = enemyAt(first);
    await a.next(isState((s) => enemyAt(s).x !== start.x || enemyAt(s).y !== start.y), 3000);
  });

  it("敵を全部たおすと「クリア」が届き、結果を出したあとで待機画面に戻って、次のステージが選ばれる", async () => {
    const a = await openSocket("1048", { create: true });
    await joinStory(a, "ta", "あき");
    a.send({ t: "start" });
    await a.next(isState());
    await knockOut("1048", (id) => id.startsWith("enemy-"));
    expect(await a.next((m) => m.t === "storyEnd")).toEqual({ t: "storyEnd", stage: 0, cleared: true } satisfies StoryEnd);
    expect(await a.next(isState((s) => s.phase === "roundResult"))).toBeTruthy();
    expect(await a.next(isLobby((l) => !l.playing), 5000)).toMatchObject({ storyStage: 1 });
    expect(await runInDurableObject(roomStub("1048"), (room: Room) => room.isTicking())).toBe(false);
  });

  it("人が全員やられると「ざんねん」が届き、同じステージのまま待機画面に戻る。もう一度スタートできる", async () => {
    const a = await openSocket("1049", { create: true });
    const aid = await joinStory(a, "ta", "あき");
    a.send({ t: "storyStage", stage: 1 });
    await a.next(isLobby((l) => l.storyStage === 1));
    a.send({ t: "start" });
    await a.next(isState());
    await knockOut("1049", (id) => id === aid);
    expect(await a.next((m) => m.t === "storyEnd")).toEqual({ t: "storyEnd", stage: 1, cleared: false });
    expect(await a.next(isLobby((l) => !l.playing), 5000)).toMatchObject({ storyStage: 1 });
    a.send({ t: "start" });
    const again = (await a.next(isState((s) => s.round.elapsedMs <= 100))) as State;
    expect(again.round.players.find((p) => p.id === aid)!.alive).toBe(true);
  });

  it("2人で遊んでいて1人が抜けても、残った人で続く。2人とも抜けると止まる", async () => {
    const a = await openSocket("1050", { create: true });
    const aid = await joinStory(a, "ta", "あき");
    const b = await openSocket("1050");
    const bid = await join(b, "tb", "ぶん");
    a.send({ t: "start" });
    const first = (await b.next(isState())) as State;
    expect(first.round.players.map((p) => p.id)).toEqual([aid, bid, "enemy-0", "enemy-1"]);
    a.send({ t: "leave" });
    const after = (await b.next(isState((s) => !s.round.players.find((p) => p.id === aid)!.alive))) as State;
    expect(after.round.players.find((p) => p.id === bid)!.alive).toBe(true);
    expect(await runInDurableObject(roomStub("1050"), (room: Room) => room.isTicking())).toBe(true);
    b.send({ t: "leave" });
    await sleep(200);
    expect(await runInDurableObject(roomStub("1050"), (room: Room) => room.isTicking())).toBe(false);
  });

  it("全員が切れたあとに、入ったことのある人がストーリーとしてつなぎ直すと、ストーリーの部屋のまま。同じ番号でふつうに作り直すと、バトルに戻る", async () => {
    const a = await openSocket("1051", { create: true });
    await joinStory(a, "ta", "あき");
    await a.next(isLobby(() => true));
    a.close();
    await sleep(200);
    const back = await openSocket("1051", { create: true });
    await joinStory(back, "ta", "あき");
    expect(await back.next(isLobby(() => true))).toMatchObject({ mode: "story" });
    back.close();
    await sleep(200);
    const fresh = await openSocket("1051", { create: true });
    await join(fresh, "td", "しの");
    expect(await fresh.next(isLobby(() => true))).toMatchObject({ mode: "battle" });
  });

  it("join の mode が知らない値なら bad_message を返す", async () => {
    const a = await openSocket("1052", { create: true });
    a.send(JSON.stringify({ t: "join", token: "ta", name: "あき", mode: "boss" }));
    expect(await a.next((m) => m.t === "error")).toEqual({ t: "error", reason: "bad_message" });
  });
});
