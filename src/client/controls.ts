// 十字キー、ボムボタン、キーボード（PC で試すとき）
import type { Dir } from "../game/types";
import { dirFromVector } from "./dpad";

const KEY_DIR: Record<string, Dir> = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" };

export function attachControls(opts: {
  dpad: HTMLElement;
  bombButton: HTMLElement;
  onDir: (d: Dir | null) => void;
  onBomb: () => void;
}): () => void {
  let last: Dir | null = null;
  // 向きが変わったときだけ送る（無料枠のリクエストを減らすため）
  const setDir = (d: Dir | null) => {
    if (d === last) return;
    last = d;
    opts.onDir(d);
  };

  // 十字キー: 指ごと（pointerId）に追いかける。十字キーを押したままボムボタンを押せる
  let dpadPointer: number | null = null;
  const dirAt = (e: PointerEvent) => {
    const r = opts.dpad.getBoundingClientRect();
    return dirFromVector(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2), r.width * 0.12);
  };
  const onDpadDown = (e: PointerEvent) => {
    e.preventDefault();
    dpadPointer = e.pointerId;
    opts.dpad.setPointerCapture(e.pointerId);
    setDir(dirAt(e));
  };
  const onDpadMove = (e: PointerEvent) => {
    if (e.pointerId === dpadPointer) setDir(dirAt(e));
  };
  const onDpadUp = (e: PointerEvent) => {
    if (e.pointerId !== dpadPointer) return;
    dpadPointer = null;
    setDir(null);
  };

  const onBombDown = (e: PointerEvent) => {
    e.preventDefault();
    opts.bombButton.classList.add("pressed");
    opts.onBomb();
  };
  const onBombUp = () => opts.bombButton.classList.remove("pressed");

  // キーボード: 押している矢印キーのうち、最後に押したものを使う
  const held: Dir[] = [];
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement) return;
    const d = KEY_DIR[e.key];
    if (d) {
      e.preventDefault();
      if (!held.includes(d)) held.push(d);
      setDir(held[held.length - 1]);
    } else if (e.key === " " && !e.repeat) {
      e.preventDefault();
      opts.onBomb();
    }
  };
  const onKeyUp = (e: KeyboardEvent) => {
    const d = KEY_DIR[e.key];
    if (!d) return;
    held.splice(held.indexOf(d), 1);
    setDir(held[held.length - 1] ?? null);
  };

  const add: [EventTarget, string, EventListener][] = [
    [opts.dpad, "pointerdown", onDpadDown as EventListener],
    [opts.dpad, "pointermove", onDpadMove as EventListener],
    [opts.dpad, "pointerup", onDpadUp as EventListener],
    [opts.dpad, "pointercancel", onDpadUp as EventListener],
    [opts.bombButton, "pointerdown", onBombDown as EventListener],
    [opts.bombButton, "pointerup", onBombUp],
    [opts.bombButton, "pointercancel", onBombUp],
    [window, "keydown", onKeyDown as EventListener],
    [window, "keyup", onKeyUp as EventListener],
  ];
  for (const [t, ev, fn] of add) t.addEventListener(ev, fn);
  return () => {
    for (const [t, ev, fn] of add) t.removeEventListener(ev, fn);
  };
}
