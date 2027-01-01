// 指でなぞる場所（スマホ）と、キーボード（PC で試すとき）
import type { Dir } from "../game/types";
import { createGesture, GESTURE, type Gesture, type GestureOut } from "./gesture";

const KEY_DIR: Record<string, Dir> = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" };

export function attachControls(opts: {
  pad: HTMLElement;
  marker: HTMLElement;
  onDir: (d: Dir | null) => void;
  onBomb: () => void;
  /** リモコンボムを爆発させるボタン。なぞる場所の外にあるので、押しても歩いたりボムを置いたりしない */
  detonate: HTMLElement;
  onDetonate: () => void;
}): { detach(): void; reset(): void } {
  let last: Dir | null = null;
  // 向きが変わったときだけ送る（無料枠のリクエストを減らすため）
  const setDir = (d: Dir | null) => {
    if (d === last) return;
    last = d;
    opts.onDir(d);
  };

  // はじいたと見なす距離は、なぞる場所の幅で決める。
  // ゲーム画面が出るまで幅は 0 なので、指が1本も触れていないときに触れたら作り直す
  const makeGesture = (): Gesture => {
    const dz = Math.max(GESTURE.MIN_DEAD_ZONE_PX, opts.pad.clientWidth * GESTURE.DEAD_ZONE_RATE);
    return createGesture({ deadZonePx: dz, followPx: dz * GESTURE.FOLLOW_RATE });
  };
  let gesture = makeGesture();

  // 指を置いた位置に薄い丸を出す（どこから動かしているか分かるように）
  const showMarker = () => {
    const o = gesture.origin();
    opts.marker.hidden = !o;
    if (!o) return;
    const r = opts.pad.getBoundingClientRect();
    opts.marker.style.left = `${o.x - r.left}px`;
    opts.marker.style.top = `${o.y - r.top}px`;
  };
  const apply = (out: GestureOut) => {
    if (out.dir !== undefined) setDir(out.dir);
    if (out.bomb) opts.onBomb();
    showMarker();
  };

  const onPadDown = (e: PointerEvent) => {
    e.preventDefault();
    if (!gesture.origin()) gesture = makeGesture();
    opts.pad.setPointerCapture(e.pointerId);
    apply(gesture.down(e.pointerId, e.clientX, e.clientY));
  };
  const onPadMove = (e: PointerEvent) => apply(gesture.move(e.pointerId, e.clientX, e.clientY));
  const onPadUp = (e: PointerEvent) => apply(gesture.up(e.pointerId));
  const onPadCancel = (e: PointerEvent) => apply(gesture.cancel(e.pointerId));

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
    } else if (e.key === "Enter" && !e.repeat && !opts.detonate.hidden) {
      // ボタンが出ているときだけ（ほかの画面の Enter は今までどおり）
      e.preventDefault();
      opts.onDetonate();
    }
  };
  const onDetonateDown = (e: PointerEvent) => {
    e.preventDefault();
    opts.onDetonate();
  };
  const onKeyUp = (e: KeyboardEvent) => {
    const d = KEY_DIR[e.key];
    if (!d) return;
    held.splice(held.indexOf(d), 1);
    setDir(held[held.length - 1] ?? null);
  };

  const add: [EventTarget, string, EventListener][] = [
    [opts.pad, "pointerdown", onPadDown as EventListener],
    [opts.pad, "pointermove", onPadMove as EventListener],
    [opts.pad, "pointerup", onPadUp as EventListener],
    [opts.pad, "pointercancel", onPadCancel as EventListener],
    [opts.detonate, "pointerdown", onDetonateDown as EventListener],
    [window, "keydown", onKeyDown as EventListener],
    [window, "keyup", onKeyUp as EventListener],
  ];
  for (const [t, ev, fn] of add) t.addEventListener(ev, fn);
  return {
    detach: () => {
      for (const [t, ev, fn] of add) t.removeEventListener(ev, fn);
    },
    // 画面が切り替わるとき: 止まって、触っている指を忘れる（ボムは置かない）
    reset: () => apply(gesture.reset()),
  };
}
