// BGM と効果音を鳴らす。音のファイルは使わず、Web Audio API でその場で作る。
// ブラウザの機能は AudioDeps にまとめ、テストでは差し替える（DOM の型は使わない）
import { midiToHz, parseNotes, TUNES, type Track } from "./music";
import type { KV } from "./net";
import type { Bgm, Jingle, Se } from "./sound-events";

export interface AudioParamLike {
  value: number;
  setValueAtTime(v: number, t: number): unknown;
  linearRampToValueAtTime(v: number, t: number): unknown;
  exponentialRampToValueAtTime(v: number, t: number): unknown;
}
export interface AudioNodeLike {
  connect(dest: AudioNodeLike): unknown;
}
export interface OscillatorLike extends AudioNodeLike {
  type: string;
  frequency: AudioParamLike;
  start(t: number): void;
  stop(t: number): void;
}
export interface GainLike extends AudioNodeLike {
  gain: AudioParamLike;
}
export interface BufferLike {
  getChannelData(channel: number): Float32Array;
}
export interface BufferSourceLike extends AudioNodeLike {
  buffer: BufferLike | null;
  loop: boolean;
  playbackRate: AudioParamLike;
  start(t: number): void;
  stop(t: number): void;
}
/** 使う AudioContext の機能だけ。ブラウザの AudioContext をキャストして渡す */
export interface AudioCtxLike {
  currentTime: number;
  sampleRate: number;
  state: string;
  destination: AudioNodeLike;
  resume(): Promise<void>;
  createOscillator(): OscillatorLike;
  createGain(): GainLike;
  createBuffer(channels: number, length: number, sampleRate: number): BufferLike;
  createBufferSource(): BufferSourceLike;
}

export interface AudioDeps {
  makeContext(): AudioCtxLike;
  storage: KV;
  later(fn: () => void, ms: number): void;
}

export interface Sound {
  /** 画面に触ったときに呼ぶ。ブラウザは、画面に触るまで音を出さない */
  unlock(): void;
  se(name: Se): void;
  /** 流したい BGM。同じものを続けて頼んでも鳴らし直さない。null でやめる */
  bgm(name: Bgm | null): void;
  /** 結果の短い曲。BGM は止める */
  jingle(name: Jingle): void;
  isMuted(): boolean;
  setMuted(m: boolean): void;
}

const MUTED_KEY = "bom-battle:muted";
/** 音量。BGM は効果音より小さくする */
const VOLUME = { master: 0.5, bgm: 0.3, se: 0.8 };
/** BGM は 100ms ごとに、0.3秒先までの音符を予約する */
const SCHEDULE_MS = 100;
const LOOKAHEAD_S = 0.3;

export function browserAudioDeps(): AudioDeps {
  const g = globalThis as unknown as {
    AudioContext?: new () => AudioCtxLike;
    webkitAudioContext?: new () => AudioCtxLike;
    localStorage: KV;
  };
  return {
    makeContext: () => {
      const Ctor = g.AudioContext ?? g.webkitAudioContext;
      if (!Ctor) throw new Error("no AudioContext");
      return new Ctor();
    },
    storage: g.localStorage,
    later: (fn, ms) => void setTimeout(fn, ms),
  };
}

export function createAudio(deps: AudioDeps = browserAudioDeps()): Sound {
  let ctx: AudioCtxLike | null = null;
  let bgmBus: GainLike | null = null;
  let seBus: GainLike | null = null;
  let noise: BufferLike | null = null;
  let muted = deps.storage.getItem(MUTED_KEY) === "1";
  /** 流したい BGM と、実際に流している BGM */
  let wanted: Bgm | null = null;
  let playing: Bgm | null = null;
  /** BGM の予約の番号。曲を変えたら、前の曲の予約は何もしない */
  let generation = 0;

  const bus = (c: AudioCtxLike, volume: number, dest: AudioNodeLike): GainLike => {
    const g = c.createGain();
    g.gain.value = volume;
    g.connect(dest);
    return g;
  };

  /** 音の高さを from から to へ変えながら、dur 秒鳴らす */
  const tone = (dest: GainLike, wave: string, from: number, to: number, at: number, dur: number, volume: number) => {
    if (!ctx) return;
    const osc = ctx.createOscillator();
    osc.type = wave;
    osc.frequency.setValueAtTime(from, at);
    if (to !== from) osc.frequency.exponentialRampToValueAtTime(to, at + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(volume, at + 0.01);
    g.gain.linearRampToValueAtTime(0, at + dur);
    osc.connect(g);
    g.connect(dest);
    osc.start(at);
    osc.stop(at + dur + 0.02);
  };

  /** ザーッという音（爆発、壁）。乱数を入れたバッファを1回だけ作って使い回す */
  const hiss = (at: number, dur: number, volume: number) => {
    if (!ctx || !seBus) return;
    if (!noise) {
      noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.6), ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const g = ctx.createGain();
    g.gain.setValueAtTime(volume, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + dur);
    src.connect(g);
    g.connect(seBus);
    src.start(at);
    src.stop(at + dur);
  };

  const SE: Record<Se, (at: number) => void> = {
    bomb: (at) => tone(seBus!, "square", 240, 110, at, 0.09, 0.5),
    explode: (at) => {
      hiss(at, 0.45, 0.9);
      tone(seBus!, "triangle", 120, 40, at, 0.35, 0.9);
    },
    item: (at) => {
      for (const [i, hz] of [1047, 1319, 1568].entries()) tone(seBus!, "triangle", hz, hz, at + i * 0.06, 0.08, 0.6);
    },
    out: (at) => tone(seBus!, "square", 660, 150, at, 0.5, 0.45),
    warn: (at) => tone(seBus!, "square", 880, 880, at, 0.12, 0.3),
    wall: (at) => {
      tone(seBus!, "square", 110, 55, at, 0.25, 0.5);
      hiss(at, 0.2, 0.5);
    },
    join: (at) => {
      tone(seBus!, "triangle", 784, 784, at, 0.08, 0.5);
      tone(seBus!, "triangle", 1047, 1047, at + 0.09, 0.12, 0.5);
    },
  };

  /** 1トラックの音符を、start 秒から順に並べたもの */
  const lane = (track: Track, start: number) => ({ track, notes: parseNotes(track.notes), i: 0, at: start });

  const startLoop = (name: Bgm) => {
    if (!ctx) return;
    const my = ++generation;
    const tune = TUNES[name];
    const secPerBeat = 60 / tune.bpm;
    const lanes = tune.tracks.map((t) => lane(t, ctx!.currentTime + 0.05));
    const step = () => {
      if (my !== generation || !ctx || !bgmBus) return;
      const horizon = ctx.currentTime + LOOKAHEAD_S;
      for (const l of lanes) {
        while (l.at < horizon) {
          const n = l.notes[l.i];
          const dur = n.beats * secPerBeat;
          if (n.midi !== null) tone(bgmBus, l.track.wave, midiToHz(n.midi), midiToHz(n.midi), l.at, dur * 0.9, l.track.gain);
          l.at += dur;
          l.i = (l.i + 1) % l.notes.length;
        }
      }
      deps.later(step, SCHEDULE_MS);
    };
    step();
  };

  /** 流したい BGM と、音が出せるかどうかに合わせて、BGM を始めたり止めたりする */
  const sync = () => {
    const target = ctx && !muted ? wanted : null;
    if (target === playing) return;
    generation++;
    playing = target;
    if (target) startLoop(target);
  };

  return {
    unlock() {
      if (!ctx) {
        try {
          ctx = deps.makeContext();
        } catch {
          return; // 音を出せないブラウザでは、何もしない
        }
        const master = bus(ctx, VOLUME.master, ctx.destination);
        bgmBus = bus(ctx, VOLUME.bgm, master);
        seBus = bus(ctx, VOLUME.se, master);
      }
      if (ctx.state === "suspended") void ctx.resume().catch(() => {});
      sync();
    },
    se(name) {
      if (!ctx || muted) return;
      SE[name](ctx.currentTime);
    },
    bgm(name) {
      wanted = name;
      sync();
    },
    jingle(name) {
      wanted = null;
      sync();
      if (!ctx || muted || !seBus) return;
      const tune = TUNES[name];
      const secPerBeat = 60 / tune.bpm;
      for (const t of tune.tracks) {
        let at = ctx.currentTime + 0.05;
        for (const n of parseNotes(t.notes)) {
          const dur = n.beats * secPerBeat;
          if (n.midi !== null) tone(seBus, t.wave, midiToHz(n.midi), midiToHz(n.midi), at, dur * 0.9, t.gain * 0.6);
          at += dur;
        }
      }
    },
    isMuted: () => muted,
    setMuted(m) {
      muted = m;
      deps.storage.setItem(MUTED_KEY, m ? "1" : "0");
      sync();
    },
  };
}
