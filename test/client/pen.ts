// Canvas の絵のテストで使う、呼ばれたメソッドを記録するペン
import { SPIKE, type Pen } from "../../src/client/icons";

export type Call = { name: string; args: unknown[] };
const round1 = (v: unknown) => (typeof v === "number" ? Math.round(v * 10) / 10 : v);

/** 呼ばれたメソッドと引数を記録するペン */
export function record(draw: (p: Pen) => void): Call[] {
  const calls: Call[] = [];
  const store: Record<string, unknown> = {};
  const pen = new Proxy(store, {
    get: (t, k) =>
      typeof k === "string" && k in t ? t[k] : (...args: unknown[]) => void calls.push({ name: String(k), args: args.map(round1) }),
    set: (t, k, v) => {
      t[String(k)] = v;
      calls.push({ name: `${String(k)}=`, args: [v] });
      return true;
    },
  });
  draw(pen as unknown as Pen);
  return calls;
}

/** 描いた座標（arc は中心と半径） */
export function points(calls: Call[]): number[][] {
  const out: number[][] = [];
  for (const { name, args } of calls) {
    const a = args as number[];
    if (name === "moveTo" || name === "lineTo") out.push([a[0], a[1]]);
    if (name === "arcTo") out.push([a[0], a[1]], [a[2], a[3]]);
    if (name === "quadraticCurveTo") out.push([a[0], a[1]], [a[2], a[3]]);
    if (name === "fillRect") out.push([a[0], a[1]], [a[0] + a[2], a[1] + a[3]]);
    if (name === "arc") out.push([a[0], a[1], a[2]]);
  }
  return out;
}

/**
 * ボムのトゲの先の数。描いた丸（arc）ごとに、トゲの先の距離（丸の半径 × SPIKE.TIP / SPIKE.BODY）にある点を数え、
 * いちばん多い数を返す。トゲのないボムは 0
 */
export function spikeTips(calls: Call[]): number {
  const ratio = SPIKE.TIP / SPIKE.BODY;
  const lines = calls.filter((c) => c.name === "moveTo" || c.name === "lineTo").map((c) => c.args as number[]);
  let best = 0;
  for (const c of calls) {
    if (c.name !== "arc") continue;
    const [cx, cy, r] = c.args as number[];
    if (r <= 0) continue;
    const tips = new Set<string>();
    for (const [x, y] of lines) {
      const d = Math.hypot(x - cx, y - cy) / r;
      if (Math.abs(d - ratio) <= ratio * 0.05) tips.add(`${x},${y}`);
    }
    best = Math.max(best, tips.size);
  }
  return best;
}
