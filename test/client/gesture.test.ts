import { beforeEach, describe, expect, it } from "vitest";
import { createGesture } from "../../src/client/gesture";

describe("なぞって歩き、タップでボム", () => {
  let g: ReturnType<typeof createGesture>;
  beforeEach(() => {
    g = createGesture({ deadZonePx: 12, followPx: 36 });
  });

  it("動かさずに離すとボムを置き、向きは送らない", () => {
    expect(g.down(1, 100, 100)).toEqual({});
    expect(g.up(1)).toEqual({ bomb: true });
  });

  it("距離より小さい揺れでは歩かず、離すとボムを置く", () => {
    g.down(1, 100, 100);
    expect(g.move(1, 106, 104)).toEqual({});
    expect(g.up(1)).toEqual({ bomb: true });
  });

  it("距離を超えて動かすと歩き、離すと止まる。ボムは置かない", () => {
    g.down(1, 100, 100);
    expect(g.move(1, 130, 105)).toEqual({ dir: "right" });
    expect(g.move(1, 140, 106)).toEqual({});
    expect(g.up(1)).toEqual({ dir: null });
  });

  it("起点は指の方へ引き寄せられ、逆向きにすぐ変えられる", () => {
    g.down(1, 100, 100);
    g.move(1, 200, 100); // 起点は (164, 100) まで引き寄せられる
    expect(g.move(1, 150, 100)).toEqual({ dir: "left" });
  });

  it("歩いている間に別の指が触れたら、その瞬間にボムを置き、歩きは続く", () => {
    g.down(1, 100, 100);
    g.move(1, 130, 100);
    expect(g.down(2, 300, 300)).toEqual({ bomb: true });
    expect(g.up(2)).toEqual({});
    expect(g.up(1)).toEqual({ dir: null });
  });

  it("中断されたときは止まるだけで、ボムは置かない", () => {
    g.down(1, 100, 100);
    expect(g.cancel(1)).toEqual({});
    g.down(3, 100, 100);
    g.move(3, 100, 140);
    expect(g.cancel(3)).toEqual({ dir: null });
  });

  it("画面が切り替わったら（reset）、止まってボムは置かない", () => {
    g.down(1, 100, 100);
    g.move(1, 100, 60);
    expect(g.reset()).toEqual({ dir: null });
    expect(g.up(1)).toEqual({});
    expect(g.origin()).toBeNull();
  });

  it("指を置いたまま（動かさずに）別の指で触ると、その指が新しい最初の指になる。前の指を離してもボムは置かない", () => {
    g.down(1, 100, 100);
    expect(g.down(2, 300, 300)).toEqual({});
    expect(g.up(1)).toEqual({});
    expect(g.up(2)).toEqual({ bomb: true });
  });

  it("手のひらを置いたまま、親指でなぞると歩く", () => {
    g.down(1, 100, 100);
    g.down(2, 300, 300);
    expect(g.move(2, 300, 340)).toEqual({ dir: "down" });
    expect(g.move(1, 160, 100)).toEqual({});
  });

  it("斜めになぞって指が揺れても、向きは細かく入れ替わらない", () => {
    const h = createGesture({ deadZonePx: 12, followPx: 1000 });
    h.down(1, 100, 100);
    expect(h.move(1, 130, 126)).toEqual({ dir: "right" });
    for (const [x, y] of [[128, 131], [131, 128], [127, 132], [132, 127], [129, 130]]) {
      expect(h.move(1, x, y)).toEqual({});
    }
    expect(h.move(1, 120, 160)).toEqual({ dir: "down" });
  });

  it("最初の指を離したあとに触れた指が、次の最初の指になる", () => {
    g.down(1, 100, 100);
    g.up(1);
    expect(g.down(2, 50, 50)).toEqual({});
    expect(g.origin()).toEqual({ x: 50, y: 50 });
    expect(g.move(2, 50, 90)).toEqual({ dir: "down" });
  });
});
