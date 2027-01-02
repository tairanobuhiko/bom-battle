// BGM と効果音を鳴らす。ふだんは Web Audio API でその場で作った音を鳴らす。
// public/sounds/ に決まった名前の mp3 が置いてあれば、その音を鳴らす（sound-files.ts）。
// ブラウザの機能は AudioDeps にまとめ、テストでは差し替える（DOM の型は使わない）
import { midiToHz, parseNotes, TUNES, type Track } from "./music";
import type { KV } from "./net";
import { SOUND_FILES, type SoundName } from "./sound-files";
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
  suspend(): Promise<void>;
  createOscillator(): OscillatorLike;
  createGain(): GainLike;
  createBuffer(channels: number, length: number, sampleRate: number): BufferLike;
  createBufferSource(): BufferSourceLike;
  decodeAudioData(data: ArrayBuffer): Promise<BufferLike>;
}

export interface AudioDeps {
  makeContext(): AudioCtxLike;
  storage: KV;
  later(fn: () => void, ms: number): void;
  /** 置いた音のファイルの一覧（/sounds/list.json）。読めなければ [] */
  fetchList(): Promise<string[]>;
  /** 音のファイルの中身。取れなければ null */
  fetchFile(name: string): Promise<ArrayBuffer | null>;
}

export interface Sound {
  /** 画面に触ったときに呼ぶ。ブラウザは、画面に触るまで音を出さない */
  unlock(): void;
  /** 画面が見えなくなったときに呼ぶ。音を止める（次の unlock でまた鳴る） */
  suspend(): void;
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
/** 試合の曲だけ差し替えて速い版を置かないとき、試合の曲をこの速さで鳴らす */
const HURRY_RATE = 1.15;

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
    // list.json がないとき（ビルドしていない）は index.html が返るので、JSON として読めなければ [] にする
    fetchList: () =>
      fetch("/sounds/list.json")
        .then((r) => (r.ok ? r.json() : []))
        .then((x: unknown) => (Array.isArray(x) ? x.filter((v): v is string => typeof v === "string") : []))
        .catch(() => []),
    fetchFile: (name) =>
      fetch(`/sounds/${name}`)
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .catch(() => null),
  };
}

export function createAudio(deps: AudioDeps = browserAudioDeps()): Sound {
  let ctx: AudioCtxLike | null = null;
  /** 全体の音量。音を消すときは 0 にして、鳴っている途中の音もすぐ消す */
  let master: GainLike | null = null;
  let bgmBus: GainLike | null = null;
  let seBus: GainLike | null = null;
  let noise: BufferLike | null = null;
  let muted = deps.storage.getItem(MUTED_KEY) === "1";
  /** 流したい BGM と、実際に流している BGM */
  let wanted: Bgm | null = null;
  let playing: Bgm | null = null;
  /** BGM の予約の番号。曲を変えたら、前の曲の予約は何もしない */
  let generation = 0;
  /** 読めた差し替えの音と、いま鳴らしている差し替えの BGM */
  const files = new Map<SoundName, BufferLike>();
  let fileBgm: BufferSourceLike | null = null;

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
    // ボタンの音。アイテムの音より短く高い「ピロッ」
    tap: (at) => {
      tone(seBus!, "triangle", 1760, 1760, at, 0.03, 0.45);
      tone(seBus!, "triangle", 2349, 2349, at + 0.035, 0.04, 0.45);
    },
  };

  /** 差し替えの音を1回鳴らす（loop なら、止めるまでくり返す） */
  const playFile = (buffer: BufferLike, dest: GainLike, loop: boolean, rate = 1): BufferSourceLike | null => {
    if (!ctx) return null;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = loop;
    src.playbackRate.value = rate;
    src.connect(dest);
    src.start(ctx.currentTime + 0.05);
    return src;
  };

  /** BGM に使う差し替えの音。速い版がなければ、試合の曲を少し速く鳴らす */
  const bgmFile = (name: Bgm): { buffer: BufferLike; rate: number } | null => {
    const own = files.get(name);
    if (own) return { buffer: own, rate: 1 };
    const match = files.get("match");
    return name === "hurry" && match ? { buffer: match, rate: HURRY_RATE } : null;
  };

  /** 置いたファイルの一覧を読み、一覧にあるファイルを読む。読めないものは作った音のまま */
  const loadFiles = async () => {
    const list = await deps.fetchList().catch(() => [] as string[]);
    const wantedFiles = (Object.entries(SOUND_FILES) as [SoundName, string][]).filter(([, f]) => list.includes(f));
    await Promise.all(
      wantedFiles.map(async ([name, file]) => {
        try {
          const data = await deps.fetchFile(file);
          if (!data || !ctx) return;
          files.set(name, await ctx.decodeAudioData(data));
        } catch {
          return;
        }
        // 鳴らしている BGM の差し替えが読めたら、差し替えの音で鳴らし直す
        if (playing && (name === playing || (playing === "hurry" && name === "match"))) {
          playing = null;
          sync();
        }
      }),
    );
  };

  /** 1トラックの音符を、start 秒から順に並べたもの */
  const lane = (track: Track, start: number) => ({ track, notes: parseNotes(track.notes), i: 0, at: start });

  const startLoop = (name: Bgm) => {
    if (!ctx || !bgmBus) return;
    const file = bgmFile(name);
    if (file) {
      fileBgm = playFile(file.buffer, bgmBus, true, file.rate);
      return;
    }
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
    if (fileBgm && ctx) fileBgm.stop(ctx.currentTime);
    fileBgm = null;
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
        master = bus(ctx, muted ? 0 : VOLUME.master, ctx.destination);
        bgmBus = bus(ctx, VOLUME.bgm, master);
        seBus = bus(ctx, VOLUME.se, master);
        void loadFiles();
      }
      // suspended のほか、iPhone で電話やアラームが入ったあとは interrupted になる。どちらも戻す
      if (ctx.state !== "running" && ctx.state !== "closed") void ctx.resume().catch(() => {});
      sync();
    },
    suspend() {
      if (ctx && ctx.state === "running") void ctx.suspend().catch(() => {});
    },
    se(name) {
      if (!ctx || muted || !seBus) return;
      const file = files.get(name);
      if (file) playFile(file, seBus, false);
      else SE[name](ctx.currentTime);
    },
    bgm(name) {
      wanted = name;
      sync();
    },
    jingle(name) {
      wanted = null;
      sync();
      if (!ctx || muted || !seBus) return;
      const file = files.get(name);
      if (file) {
        playFile(file, seBus, false);
        return;
      }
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
      if (master) master.gain.value = m ? 0 : VOLUME.master;
      sync();
    },
  };
}
