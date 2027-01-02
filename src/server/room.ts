import { DurableObject } from "cloudflare:workers";
import { cpuInput, isCpuLevel, newCpuMemory, type CpuLevel, type CpuMemory } from "../game/cpu";
import { createMatch, removeFromMatch, tickMatch, type MatchState } from "../game/match";
import { mulberry32 } from "../game/rng";
import { retirePlayer, toPublicRound } from "../game/round";
import { isStageChoice, type StageChoice } from "../game/stages";
import { createStory, enemyId, foeLevels, isStoryStage, STORY_STAGES, tickStory, type StoryState } from "../game/story";
import type { Dir, PlayerInput, RoundState } from "../game/types";
import { CONFIG } from "../shared/config";
import type { ClientMessage, LobbyMember, RoomMode, ServerMessage } from "../shared/protocol";
import type { Env } from "./env";
import { addCpu, canStart, cpuMember, hostOf, joinLobby, normalizeName, type CpuSeat, type Member } from "./lobby";

/** 接続ごとに持たせる情報。休止から起きても、ここから参加者を作り直せる */
interface Attachment {
  code: string;
  member: Member | null;
}

const DIRS: readonly (Dir | null)[] = ["up", "down", "left", "right", null];
const WS_PATH = /^\/api\/rooms\/(\d{4})\/ws$/;

/** 選んだステージを保存する名前 */
const STAGE_KEY = "stage";
/** 待機画面で入れた CPU を保存する名前 */
const CPUS_KEY = "cpus";
/** 部屋の種類（バトルかストーリーか）を保存する名前 */
const MODE_KEY = "mode";
/** ストーリーの部屋で選んだステージを保存する名前 */
const STORY_STAGE_KEY = "storyStage";

/** 部屋サーバー。部屋番号ごとに1つ動き、当たり判定と勝ち負けをすべて決める */
export class Room extends DurableObject<Env> {
  private match: MatchState | null = null;
  /** ストーリーの部屋で遊んでいるステージ。バトルの試合（match）と同時には動かない */
  private story: StoryState | null = null;
  /** 試合に出ている人（切れている人も含む） */
  private participants: Member[] = [];
  private inputs: Record<string, PlayerInput> = {};
  /** 試合に出ている CPU が、更新をまたいで覚えておくこと */
  private cpuMemory: Record<string, CpuMemory> = {};
  private timer: ReturnType<typeof setInterval> | null = null;
  private rng = mulberry32(crypto.getRandomValues(new Uint32Array(1))[0]);

  /** テスト用: 試合の繰り返しが動いているか */
  isTicking(): boolean {
    return this.timer !== null;
  }

  /** テスト用: その人の今の入力 */
  inputOf(playerId: string): PlayerInput | undefined {
    return this.inputs[playerId];
  }

  /** テスト用: 遊んでいるストーリーのステージの盤面 */
  storyRound(): RoundState | null {
    return this.story?.round ?? null;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/claim") return Response.json({ free: this.ctx.getWebSockets().length === 0 });
    if (url.pathname === "/exists") {
      return this.joined().length > 0 ? Response.json({ exists: true }) : Response.json({ error: "not_found" }, { status: 404 });
    }

    const m = url.pathname.match(WS_PATH);
    if (!m || request.headers.get("Upgrade") !== "websocket") return new Response("not found", { status: 404 });
    // 作った人以外は、誰もいない部屋に入れない（間違った番号で1人きりの部屋ができないように）
    if (url.searchParams.get("create") !== "1" && this.joined().length === 0) {
      return Response.json({ error: "not_found" }, { status: 404 });
    }
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ code: m[1], member: null } satisfies Attachment);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const msg = parseMessage(message);
    if (!msg) return this.send(ws, { t: "error", reason: "bad_message" });
    switch (msg.t) {
      case "join":
        return this.onJoin(ws, msg);
      case "start":
        return this.onStart(ws);
      case "stage":
        return this.onStage(ws, msg.stage);
      case "cpuAdd":
        return this.onCpu(ws, (cpus, humans) => addCpu(humans, cpus));
      case "cpuLevel":
        return this.onCpu(ws, (cpus) => cpus.map((c) => (c.slot === msg.slot ? { ...c, level: msg.level } : c)));
      case "cpuRemove":
        return this.onCpu(ws, (cpus) => cpus.filter((c) => c.slot !== msg.slot));
      case "storyStage":
        return this.onStoryStage(ws, msg.stage);
      case "input":
        return this.onInput(ws, msg.dir, false);
      case "bomb":
        return this.onInput(ws, undefined, true);
      case "detonate":
        return this.onInput(ws, undefined, false, true);
      case "throw":
        return this.onThrow(ws, msg.x, msg.y);
      case "leave":
        return this.onQuit(ws);
    }
  }

  async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    try {
      ws.close(code === 1005 || code === 1006 ? 1000 : code, "closing");
    } catch {
      // もう閉じている
    }
    this.onLeave(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    this.onLeave(ws);
  }

  // ---- 参加と退出 ----

  private onJoin(ws: WebSocket, msg: Extract<ClientMessage, { t: "join" }>): void {
    const att = attachmentOf(ws);
    if (!att || att.member) return;
    const others = this.joined(ws);
    // 同じ合言葉の古い接続は閉じる（読み込み直しなどで2本になったとき）
    const replaced = others.filter((s) => s.member.token === msg.token);
    for (const old of replaced) {
      old.ws.serializeAttachment({ code: att.code, member: null } satisfies Attachment);
      try {
        old.ws.close(4000, "replaced");
      } catch {
        // もう閉じている
      }
      // 古い接続で押していた向きのまま、キャラが歩き続けないようにする
      if (this.inputs[old.member.playerId]) this.inputs[old.member.playerId] = idleInput();
    }
    const connected = others.filter((s) => s.member.token !== msg.token).map((s) => s.member);
    // CPU の席も埋まっているものとして数える
    const reserved = [...this.reservedFrom(connected), ...replaced.map((s) => s.member), ...this.cpuMembers()];
    // 部屋の種類は、誰もいない部屋に入った人（部屋を作った人か、入り直した人）が決める
    const mode: RoomMode = others.length === 0 ? (msg.mode ?? "battle") : this.mode();

    const result = joinLobby(connected, reserved, {
      token: msg.token,
      name: normalizeName(msg.name),
      newPlayerId: crypto.randomUUID(),
      now: Date.now(),
      matchRunning: this.running(),
      max: mode === "story" ? CONFIG.STORY_MAX_PLAYERS : CONFIG.MAX_PLAYERS,
    });
    if (!result.ok) {
      this.send(ws, { t: "error", reason: "full" });
      ws.close(4001, "full");
      return;
    }
    // 部屋を作った人が入ったとき（ほかに誰もいない）は、前にこの番号を使ったときのステージと CPU を消し、部屋の種類を決める
    if (others.length === 0) {
      this.ctx.storage.kv.delete(STAGE_KEY);
      this.ctx.storage.kv.delete(CPUS_KEY);
      this.ctx.storage.kv.delete(STORY_STAGE_KEY);
      this.ctx.storage.kv.put(MODE_KEY, mode);
    }
    ws.serializeAttachment({ code: att.code, member: result.member } satisfies Attachment);
    this.send(ws, { t: "welcome", playerId: result.member.playerId });
    this.broadcastLobby();
  }

  private onLeave(ws: WebSocket): void {
    const member = attachmentOf(ws)?.member;
    if (member && this.inputs[member.playerId]) this.inputs[member.playerId] = idleInput();
    const remaining = this.joined(ws);
    if (remaining.length === 0) {
      // 誰もいなくなったら、状態をすべて消す
      this.stopMatch();
      return;
    }
    const participantIds = new Set(this.participants.map((p) => p.playerId));
    if (this.running() && !remaining.some((s) => participantIds.has(s.member.playerId))) this.stopMatch();
    this.broadcastLobby(ws);
  }

  /**
   * 自分で部屋を抜けた。切れただけのときと違い、席は取っておかない（入り直すと、試合中なら次の試合からの参加）。
   * 試合に出ていたら、その人はすぐにやられたことにし、試合に出ている人が1人になったら、試合を終えて全員を待機に戻す
   */
  private onQuit(ws: WebSocket): void {
    const att = attachmentOf(ws);
    const me = att?.member;
    if (!att || !me) return;
    ws.serializeAttachment({ code: att.code, member: null } satisfies Attachment);
    delete this.inputs[me.playerId];
    if (this.running() && this.participants.some((p) => p.playerId === me.playerId)) {
      this.participants = this.participants.filter((p) => p.playerId !== me.playerId);
      if (this.match) {
        removeFromMatch(this.match, me.playerId, this.rng);
        if (this.participants.length < CONFIG.MIN_PLAYERS) this.stopMatch();
      } else if (this.story) {
        // ストーリーは、遊んでいる人が1人でも残っていれば続ける（敵だけになったら止める）
        retirePlayer(this.story.round, me.playerId, this.rng, this.story.phase === "playing");
        if (!this.participants.some((p) => !p.cpu)) this.stopMatch();
      }
    }
    try {
      ws.close(4002, "left");
    } catch {
      // もう閉じている
    }
    this.onLeave(ws);
  }

  // ---- 試合 ----

  private onStart(ws: WebSocket): void {
    const me = attachmentOf(ws)?.member;
    if (!me) return;
    if (this.mode() === "story") return this.startStory(me);
    const joined = this.joined();
    const cpus = this.cpuMembers();
    if (!canStart(joined.map((s) => s.member), me.playerId, this.match !== null, cpus.length)) return;

    for (const s of joined) {
      if (s.member.waiting) s.ws.serializeAttachment({ code: s.code, member: { ...s.member, waiting: false } } satisfies Attachment);
    }
    this.participants = [...joined.map((s) => ({ ...s.member, waiting: false })), ...cpus].sort((a, b) => a.slot - b.slot);
    this.inputs = Object.fromEntries(this.participants.map((p) => [p.playerId, idleInput()]));
    this.cpuMemory = Object.fromEntries(cpus.map((c) => [c.playerId, newCpuMemory()]));
    this.match = createMatch(
      this.participants.map((p) => p.playerId),
      this.rng,
      this.stage(),
    );
    this.timer = setInterval(() => this.tick(), CONFIG.TICK_MS);
    this.broadcastLobby();
  }

  /**
   * ストーリーのステージを始める。1人でもスタートでき、ステージで決まった敵を CPU として出す。
   * 敵は待機画面の一覧には出さない（cpuSeats には入れない）
   */
  private startStory(me: Member): void {
    const joined = this.joined();
    if (!canStart(joined.map((s) => s.member), me.playerId, this.running(), 0, 1)) return;
    for (const s of joined) {
      if (s.member.waiting) s.ws.serializeAttachment({ code: s.code, member: { ...s.member, waiting: false } } satisfies Attachment);
    }
    const stage = this.storyStage();
    const humans = joined.map((s) => ({ ...s.member, waiting: false })).sort((a, b) => a.slot - b.slot);
    const enemies: Member[] = foeLevels(STORY_STAGES[stage]).map((level, i) => ({
      playerId: enemyId(i),
      token: "",
      name: "",
      slot: humans.length + i,
      joinedAt: 0,
      waiting: false,
      cpu: level,
    }));
    this.participants = [...humans, ...enemies];
    this.inputs = Object.fromEntries(this.participants.map((p) => [p.playerId, idleInput()]));
    this.cpuMemory = Object.fromEntries(enemies.map((e) => [e.playerId, newCpuMemory()]));
    this.story = createStory(
      stage,
      humans.map((h) => h.playerId),
      this.rng,
    );
    this.timer = setInterval(() => this.tick(), CONFIG.TICK_MS);
    this.broadcastLobby();
  }

  /** ホストだけが、試合をしていない間に選べる。部屋のサーバーが眠っても消えないように、保存に書く */
  private onStage(ws: WebSocket, stage: StageChoice): void {
    const me = attachmentOf(ws)?.member;
    if (!me || this.running() || this.mode() !== "battle" || hostOf(this.joined().map((s) => s.member)) !== me.playerId) return;
    this.ctx.storage.kv.put(STAGE_KEY, stage);
    this.broadcastLobby();
  }

  /** ストーリーの部屋で、ホストだけが、試合をしていない間に選べる。保存に書く */
  private onStoryStage(ws: WebSocket, stage: number): void {
    const me = attachmentOf(ws)?.member;
    if (!me || this.running() || this.mode() !== "story" || hostOf(this.joined().map((s) => s.member)) !== me.playerId) return;
    this.ctx.storage.kv.put(STORY_STAGE_KEY, stage);
    this.broadcastLobby();
  }

  /**
   * ホストだけが、試合をしていない間に CPU を入れたり、強さを変えたり、はずしたりできる。
   * change は、今の CPU の席と、つながっている人から、新しい CPU の席を作る（変えられないときは null）
   */
  private onCpu(ws: WebSocket, change: (cpus: CpuSeat[], humans: Member[]) => CpuSeat[] | null): void {
    const me = attachmentOf(ws)?.member;
    const humans = this.joined().map((s) => s.member);
    if (!me || this.running() || this.mode() !== "battle" || hostOf(humans) !== me.playerId) return;
    const next = change(this.cpuSeats(), humans);
    if (!next) return;
    this.ctx.storage.kv.put(CPUS_KEY, next);
    this.broadcastLobby();
  }

  /** 待機画面に入っている CPU（保存から読む。部屋のサーバーが眠っても消えないように） */
  private cpuSeats(): CpuSeat[] {
    return this.ctx.storage.kv.get<CpuSeat[]>(CPUS_KEY) ?? [];
  }

  private cpuMembers(): Member[] {
    return this.cpuSeats().map(cpuMember);
  }

  /** 選んであるステージ。選んでいなければ、いつもの */
  private stage(): StageChoice {
    return this.ctx.storage.kv.get<StageChoice>(STAGE_KEY) ?? "normal";
  }

  /** 部屋の種類。決まっていなければバトル */
  private mode(): RoomMode {
    return this.ctx.storage.kv.get<RoomMode>(MODE_KEY) ?? "battle";
  }

  /** ストーリーの部屋で選んであるステージ。選んでいなければ最初のステージ */
  private storyStage(): number {
    const stage = this.ctx.storage.kv.get<number>(STORY_STAGE_KEY);
    return isStoryStage(stage) ? stage : 0;
  }

  /** バトルの試合か、ストーリーのステージが動いているか */
  private running(): boolean {
    return this.match !== null || this.story !== null;
  }

  private onInput(ws: WebSocket, dir: Dir | null | undefined, bomb: boolean, detonate = false): void {
    const me = attachmentOf(ws)?.member;
    if (!me || !this.running()) return;
    const input = this.inputs[me.playerId];
    if (!input) return; // 待っている人の入力は使わない
    if (dir !== undefined) input.dir = dir;
    if (bomb) input.bomb = true;
    if (detonate) input.detonate = true;
  }

  private onThrow(ws: WebSocket, x: number, y: number): void {
    const me = attachmentOf(ws)?.member;
    if (!me || !this.running()) return;
    const input = this.inputs[me.playerId];
    if (input) input.throwAt = { x, y };
  }

  private tick(): void {
    const round = this.match?.round ?? this.story?.round;
    if (!round) return this.stopMatch();
    // CPU の入力は、スマホから届く入力と同じ形で、更新のたびに作る。ストーリーの敵は、人だけをねらう
    const foes = this.story ? new Set(this.story.humanIds) : undefined;
    for (const p of this.participants) {
      if (p.cpu) this.inputs[p.playerId] = cpuInput(round, p.playerId, p.cpu, this.rng, this.cpuMemory[p.playerId], foes);
    }
    if (this.story) return this.tickStoryStage(this.story);
    if (!this.match) return;
    const events = tickMatch(this.match, this.inputs, this.rng);
    this.useOnceInputs();

    this.sendToParticipants({
      t: "state",
      round: toPublicRound(this.match.round),
      scores: this.match.scores,
      phase: this.match.phase,
    });
    for (const e of events) {
      if (e.type === "roundEnd") this.broadcast({ t: "roundEnd", result: e.result, scores: e.scores });
      if (e.type === "matchEnd") {
        this.broadcast({ t: "matchEnd", championId: e.championId, scores: e.scores });
        this.stopMatch();
        this.broadcastLobby();
      }
    }
  }

  /**
   * ストーリーのステージを1回進める。クリアか失敗が決まったら遊んでいる人に知らせ、結果を出し終えたら待機画面に戻す。
   * クリアしたら、次のステージを選んだ状態にする（最後のステージのときは、そのまま）
   */
  private tickStoryStage(story: StoryState): void {
    const events = tickStory(story, this.inputs, this.rng);
    this.useOnceInputs();
    this.sendToParticipants({
      t: "state",
      round: toPublicRound(story.round),
      scores: {},
      // ボス登場の画面の間も、ゲーム画面は出しておく（盤面は動かない）
      phase: story.phase === "result" ? "roundResult" : "playing",
    });
    for (const e of events) {
      if (e.type === "intro") this.sendToParticipants({ t: "bossIntro", boss: e.boss });
      if (e.type === "end") this.sendToParticipants({ t: "storyEnd", stage: story.stage, cleared: e.cleared });
      if (e.type === "done") {
        if (story.cleared) this.ctx.storage.kv.put(STORY_STAGE_KEY, Math.min(story.stage + 1, STORY_STAGES.length - 1));
        this.stopMatch();
        this.broadcastLobby();
      }
    }
  }

  /** ボム、爆発、投げ込みの操作は1回だけ使う */
  private useOnceInputs(): void {
    for (const input of Object.values(this.inputs)) {
      input.bomb = false;
      input.detonate = false;
      input.throwAt = null;
    }
  }

  private stopMatch(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    this.match = null;
    this.story = null;
    this.participants = [];
    this.inputs = {};
    this.cpuMemory = {};
    for (const s of this.joined()) {
      if (s.member.waiting) s.ws.serializeAttachment({ code: s.code, member: { ...s.member, waiting: false } } satisfies Attachment);
    }
  }

  // ---- 送る ----

  /** 部屋に入っている接続（exclude は、いま閉じようとしている接続） */
  private joined(exclude?: WebSocket): { ws: WebSocket; code: string; member: Member }[] {
    const list: { ws: WebSocket; code: string; member: Member }[] = [];
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === exclude) continue;
      const att = attachmentOf(ws);
      if (att?.member) list.push({ ws, code: att.code, member: att.member });
    }
    return list;
  }

  /** 試合に出ていて、いまは切れている人（CPU はふくめない） */
  private reservedFrom(connected: Member[]): Member[] {
    if (!this.running()) return [];
    const ids = new Set(connected.map((m) => m.playerId));
    return this.participants.filter((p) => !p.cpu && !ids.has(p.playerId));
  }

  private broadcastLobby(exclude?: WebSocket): void {
    const joined = this.joined(exclude);
    if (joined.length === 0) return;
    const connected = joined.map((s) => s.member);
    const members: LobbyMember[] = [
      ...connected.map((m) => ({ playerId: m.playerId, name: m.name, slot: m.slot, connected: true, waiting: m.waiting })),
      ...this.reservedFrom(connected).map((m) => ({ playerId: m.playerId, name: m.name, slot: m.slot, connected: false, waiting: false })),
      ...this.cpuMembers().map((m) => ({ playerId: m.playerId, name: m.name, slot: m.slot, connected: true, waiting: false, cpu: m.cpu })),
    ].sort((a, b) => a.slot - b.slot);
    const msg: ServerMessage = {
      t: "lobby",
      code: joined[0].code,
      hostId: hostOf(connected),
      members,
      playing: this.running(),
      stage: this.stage(),
      mode: this.mode(),
      storyStage: this.storyStage(),
    };
    for (const s of joined) this.send(s.ws, msg);
  }

  private broadcast(msg: ServerMessage): void {
    for (const s of this.joined()) this.send(s.ws, msg);
  }

  /** 待っている人には試合の状態を送らない */
  private sendToParticipants(msg: ServerMessage): void {
    const ids = new Set(this.participants.map((p) => p.playerId));
    for (const s of this.joined()) if (ids.has(s.member.playerId)) this.send(s.ws, msg);
  }

  private send(ws: WebSocket, msg: ServerMessage): void {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      // 閉じかけの接続には送れない
    }
  }
}

function attachmentOf(ws: WebSocket): Attachment | null {
  return (ws.deserializeAttachment() as Attachment | null) ?? null;
}

/** 何も押していない入力 */
const idleInput = (): PlayerInput => ({ dir: null, bomb: false, detonate: false, throwAt: null });

/** 盤面の中のマスの座標（0 以上 n 未満の整数）か */
const isCoord = (v: unknown, n: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v < n;

/** 読めないメッセージや知らない種類は null */
function parseMessage(raw: string | ArrayBuffer): ClientMessage | null {
  let data: unknown;
  try {
    data = JSON.parse(typeof raw === "string" ? raw : new TextDecoder().decode(raw));
  } catch {
    return null;
  }
  if (!data || typeof data !== "object") return null;
  const m = data as Record<string, unknown>;
  switch (m.t) {
    case "join":
      if (typeof m.token !== "string" || m.token.length === 0 || m.token.length > 64 || typeof m.name !== "string") return null;
      if (m.mode === undefined) return { t: "join", token: m.token, name: m.name };
      return m.mode === "battle" || m.mode === "story" ? { t: "join", token: m.token, name: m.name, mode: m.mode } : null;
    case "input":
      return DIRS.includes(m.dir as Dir | null) ? { t: "input", dir: m.dir as Dir | null } : null;
    case "bomb":
      return { t: "bomb" };
    case "detonate":
      return { t: "detonate" };
    case "throw":
      return isCoord(m.x, CONFIG.BOARD_W) && isCoord(m.y, CONFIG.BOARD_H) ? { t: "throw", x: m.x, y: m.y } : null;
    case "start":
      return { t: "start" };
    case "stage":
      return isStageChoice(m.stage) ? { t: "stage", stage: m.stage } : null;
    case "cpuAdd":
      return { t: "cpuAdd" };
    case "cpuLevel":
      return isCoord(m.slot, CONFIG.MAX_PLAYERS) && isCpuLevel(m.level) ? { t: "cpuLevel", slot: m.slot, level: m.level as CpuLevel } : null;
    case "cpuRemove":
      return isCoord(m.slot, CONFIG.MAX_PLAYERS) ? { t: "cpuRemove", slot: m.slot } : null;
    case "storyStage":
      return isStoryStage(m.stage) ? { t: "storyStage", stage: m.stage } : null;
    case "leave":
      return { t: "leave" };
    default:
      return null;
  }
}
