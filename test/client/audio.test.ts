import { describe, expect, it } from "vitest";
import { createAudio, type AudioCtxLike } from "../../src/client/audio";
import type { KV } from "../../src/client/net";

function memKV(): KV {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
}

/** 作った音の部品（発振器とバッファ再生）を数える、にせの AudioContext */
function fakeCtx() {
  const made = { osc: 0, src: 0, contexts: 0 };
  const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
  const node = () => ({ connect() {} });
  const ctx: AudioCtxLike = {
    currentTime: 0,
    sampleRate: 8000,
    state: "running",
    destination: node(),
    resume: async () => {},
    createOscillator: () => {
      made.osc++;
      return { ...node(), type: "square", frequency: param(), start() {}, stop() {} };
    },
    createGain: () => ({ ...node(), gain: param() }),
    createBuffer: (_ch, len) => ({ getChannelData: () => new Float32Array(len) }),
    createBufferSource: () => {
      made.src++;
      return { ...node(), buffer: null, loop: false, playbackRate: param(), start() {}, stop() {} };
    },
  };
  return { ctx, made };
}

function setup(storage: KV = memKV()) {
  const f = fakeCtx();
  const timers: (() => void)[] = [];
  const audio = createAudio({
    makeContext: () => {
      f.made.contexts++;
      return f.ctx;
    },
    storage,
    later: (fn) => void timers.push(fn),
  });
  const parts = () => f.made.osc + f.made.src;
  const runTimers = () => {
    for (const fn of timers.splice(0)) fn();
  };
  return { audio, made: f.made, parts, timers, runTimers, storage };
}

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
});
