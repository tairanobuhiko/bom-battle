import { describe, expect, it } from "vitest";
import { createAudio, type AudioCtxLike } from "../../src/client/audio";
import type { KV } from "../../src/client/net";

function memKV(): KV {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
}

type FakeBuffer = { tag: string; getChannelData(ch: number): Float32Array };
type Played = { tag: string | null; loop: boolean; rate: number };

/** 作った音の部品（発振器とバッファ再生）を数える、にせの AudioContext。decodeAudioData は名前を読んで、bad の名前なら失敗する */
function fakeCtx(bad: Set<string>) {
  const made = { osc: 0, src: 0, contexts: 0, resumes: 0, suspends: 0 };
  const played: Played[] = [];
  /** 作った音量の部品と、そのつなぎ先 */
  const gains: { gain: { value: number }; to: unknown }[] = [];
  const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
  const node = () => ({
    to: null as unknown,
    connect(dest: unknown) {
      this.to = dest;
    },
  });
  const ctx: AudioCtxLike = {
    currentTime: 0,
    sampleRate: 8000,
    state: "running",
    destination: node(),
    resume: async () => {
      made.resumes++;
      ctx.state = "running";
    },
    suspend: async () => {
      made.suspends++;
      ctx.state = "suspended";
    },
    createOscillator: () => {
      made.osc++;
      return { ...node(), type: "square", frequency: param(), start() {}, stop() {} };
    },
    createGain: () => {
      const g = { ...node(), gain: param() };
      gains.push(g);
      return g;
    },
    createBuffer: (_ch, len) => ({ getChannelData: () => new Float32Array(len) }),
    createBufferSource: () => {
      made.src++;
      const src = {
        ...node(), buffer: null, loop: false, playbackRate: param(), stop() {},
        start() {
          played.push({ tag: (src.buffer as FakeBuffer | null)?.tag ?? null, loop: src.loop, rate: src.playbackRate.value });
        },
      };
      return src;
    },
    decodeAudioData: async (data) => {
      const tag = new TextDecoder().decode(data);
      if (bad.has(tag)) throw new Error("読めない");
      return { tag, getChannelData: () => new Float32Array(1) } as FakeBuffer;
    },
  };
  return { ctx, made, played, gains };
}

/** list は置いたファイルの一覧。missing は一覧にあるのに取れないファイル、bad は読めないファイル */
function setup(storage: KV = memKV(), files: { list?: string[]; missing?: string[]; bad?: string[] } = {}) {
  const f = fakeCtx(new Set(files.bad));
  const timers: (() => void)[] = [];
  const lists = { count: 0 };
  const audio = createAudio({
    makeContext: () => {
      f.made.contexts++;
      return f.ctx;
    },
    storage,
    later: (fn) => void timers.push(fn),
    fetchList: async () => {
      lists.count++;
      return files.list ?? [];
    },
    fetchFile: async (name) => (files.missing?.includes(name) ? null : (new TextEncoder().encode(name).buffer as ArrayBuffer)),
  });
  const parts = () => f.made.osc + f.made.src;
  const runTimers = () => {
    for (const fn of timers.splice(0)) fn();
  };
  /** 全体の音量（スピーカーにつながっている部品） */
  const master = () => f.gains.find((g) => g.to === f.ctx.destination);
  return { audio, ctx: f.ctx, made: f.made, played: f.played, master, lists, parts, timers, runTimers, storage };
}

/** 読み込み（にせの fetch と decode）が終わるのを待つ */
const loaded = () => new Promise((r) => setTimeout(r, 0));

describe("音を鳴らす仕組み", () => {
  it("画面に触る前（unlock の前）は、音を頼んでも何も作らない", () => {
    const s = setup();
    s.audio.se("bomb");
    s.audio.bgm("lobby");
    s.audio.jingle("win");
    s.runTimers();
    expect(s.made.contexts).toBe(0);
    expect(s.parts()).toBe(0);
  });

  it("unlock のあとは、効果音を頼むと音を作る", () => {
    const s = setup();
    s.audio.unlock();
    s.audio.se("bomb");
    expect(s.parts()).toBeGreaterThan(0);
  });

  it("ボタンの音（tap）と、ホームの曲（home）も作れる（#29、#30）", () => {
    const s = setup();
    s.audio.unlock();
    s.audio.se("tap");
    const afterTap = s.parts();
    expect(afterTap).toBeGreaterThan(0);
    s.audio.bgm("home");
    expect(s.parts()).toBeGreaterThan(afterTap);
  });

  it("BGM を頼んでから画面に触ったら、そこで BGM が始まる", () => {
    const s = setup();
    s.audio.bgm("lobby");
    s.audio.unlock();
    expect(s.parts()).toBeGreaterThan(0);
  });

  it("消しているときは、効果音も BGM も短い曲も作らない", () => {
    const s = setup();
    s.audio.setMuted(true);
    s.audio.unlock();
    s.audio.se("explode");
    s.audio.bgm("match");
    s.audio.jingle("win");
    s.runTimers();
    expect(s.parts()).toBe(0);
  });

  it("消した設定は保存され、作り直しても消えたまま", () => {
    const s = setup();
    s.audio.setMuted(true);
    expect(s.storage.getItem("bom-battle:muted")).toBe("1");
    expect(setup(s.storage).audio.isMuted()).toBe(true);
    s.audio.setMuted(false);
    expect(setup(s.storage).audio.isMuted()).toBe(false);
  });

  it("消すと、鳴っている BGM も止まる", () => {
    const s = setup();
    s.audio.unlock();
    s.audio.bgm("match");
    const before = s.parts();
    s.audio.setMuted(true);
    s.runTimers();
    expect(s.parts()).toBe(before);
  });

  it("消すと、鳴っている途中の音もすぐ消える（全体の音量を0にする）。戻すと音量も戻る", () => {
    const s = setup();
    s.audio.unlock();
    expect(s.master()!.gain.value).toBeGreaterThan(0);
    s.audio.setMuted(true);
    expect(s.master()!.gain.value).toBe(0);
    s.audio.setMuted(false);
    expect(s.master()!.gain.value).toBeGreaterThan(0);
    const muted = setup();
    muted.audio.setMuted(true);
    muted.audio.unlock();
    expect(muted.master()!.gain.value).toBe(0);
  });

  it("音の仕組みが中断（interrupted）されていたら、画面に触ったときに戻す", () => {
    const s = setup();
    s.audio.unlock();
    s.ctx.state = "interrupted";
    s.audio.unlock();
    expect(s.made.resumes).toBe(1);
  });

  it("画面が見えなくなったら音を止め（suspend）、画面に触ると（unlock）また鳴らす", () => {
    const s = setup();
    s.audio.unlock();
    s.audio.suspend();
    expect(s.made.suspends).toBe(1);
    expect(s.ctx.state).toBe("suspended");
    s.audio.unlock();
    expect(s.made.resumes).toBe(1);
  });

  it("同じ BGM を続けて頼んでも、鳴らし直さない", () => {
    const s = setup();
    s.audio.unlock();
    s.audio.bgm("match");
    s.audio.bgm("match");
    expect(s.timers.length).toBe(1);
  });

  it("BGM をやめる（null）と、次の予約では何も作らない", () => {
    const s = setup();
    s.audio.unlock();
    s.audio.bgm("lobby");
    s.audio.bgm(null);
    const before = s.parts();
    s.runTimers();
    expect(s.parts()).toBe(before);
  });

  it("差し替えの音があれば、作った音の代わりにそれを鳴らす", async () => {
    const s = setup(undefined, { list: ["se-bomb.mp3"] });
    s.audio.unlock();
    await loaded();
    const osc = s.made.osc;
    s.audio.se("bomb");
    expect(s.made.osc).toBe(osc);
    expect(s.played.at(-1)).toMatchObject({ tag: "se-bomb.mp3", loop: false });
  });

  it("一覧にない音、取れないファイル、読めないファイルは、作った音を鳴らす", async () => {
    const s = setup(undefined, { list: ["se-item.mp3", "se-out.mp3"], missing: ["se-item.mp3"], bad: ["se-out.mp3"] });
    s.audio.unlock();
    await loaded();
    for (const name of ["item", "out", "join"] as const) {
      const osc = s.made.osc;
      s.audio.se(name);
      expect(s.made.osc, name).toBeGreaterThan(osc);
    }
  });

  it("差し替えの BGM は、くり返し鳴らす", async () => {
    const s = setup(undefined, { list: ["bgm-lobby.mp3"] });
    s.audio.unlock();
    await loaded();
    s.audio.bgm("lobby");
    expect(s.played.at(-1)).toEqual({ tag: "bgm-lobby.mp3", loop: true, rate: 1 });
    expect(s.timers.length).toBe(0);
  });

  it("速い版がなくて試合の曲があるときは、試合の曲を少し速く鳴らす", async () => {
    const s = setup(undefined, { list: ["bgm-match.mp3"] });
    s.audio.unlock();
    await loaded();
    s.audio.bgm("hurry");
    expect(s.played.at(-1)).toEqual({ tag: "bgm-match.mp3", loop: true, rate: 1.15 });
  });

  it("読み込みが終わったとき、その BGM が鳴っていたら差し替えの音に切り替える", async () => {
    const s = setup(undefined, { list: ["bgm-lobby.mp3"] });
    s.audio.bgm("lobby");
    s.audio.unlock();
    expect(s.timers.length).toBe(1); // まずは作った音で鳴らし始める
    await loaded();
    expect(s.played.at(-1)).toEqual({ tag: "bgm-lobby.mp3", loop: true, rate: 1 });
    const osc = s.made.osc;
    s.runTimers();
    expect(s.made.osc).toBe(osc);
  });

  it("一覧は最初の1回だけ読む", async () => {
    const s = setup();
    s.audio.unlock();
    s.audio.unlock();
    s.audio.unlock();
    await loaded();
    expect(s.lists.count).toBe(1);
  });
});
