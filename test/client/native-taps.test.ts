import { describe, expect, it } from "vitest";
import mainSrc from "../../src/client/main.ts?raw";
import { blockNativeTaps } from "../../src/client/native-taps";

const touchstart = (cancelable = true) => new Event("touchstart", { cancelable });

describe("iOS の標準のタッチの動きを止める（#31）", () => {
  it("盤面となぞる場所で指が触れたら、iOS の標準の動き（2回タップで画面を動かすなど）を止める", () => {
    const board = new EventTarget();
    const controls = new EventTarget();
    blockNativeTaps([board, controls]);
    const onBoard = touchstart();
    const onControls = touchstart();
    board.dispatchEvent(onBoard);
    controls.dispatchEvent(onControls);
    expect(onBoard.defaultPrevented).toBe(true);
    expect(onControls.defaultPrevented).toBe(true);
  });

  it("止められるように、passive: false で登録する（passive だと preventDefault が無視される）", () => {
    const calls: unknown[][] = [];
    const target = { addEventListener: (...args: unknown[]) => calls.push(args) } as unknown as EventTarget;
    blockNativeTaps([target]);
    expect(calls).toHaveLength(1);
    expect(calls[0][0]).toBe("touchstart");
    expect(calls[0][2]).toEqual({ passive: false });
  });

  it("止められない touchstart（cancelable でない）では、何もしない", () => {
    const target = new EventTarget();
    blockNativeTaps([target]);
    const e = touchstart(false);
    expect(() => target.dispatchEvent(e)).not.toThrow();
    expect(e.defaultPrevented).toBe(false);
  });

  it("ほかの種類のできごと（pointerdown など）は止めない。ボムを置く、投げ込む処理は pointerdown で動く", () => {
    const target = new EventTarget();
    blockNativeTaps([target]);
    const e = new Event("pointerdown", { cancelable: true });
    target.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(false);
  });

  it("画面では、盤面と、なぞる場所を含む操作の枠（#controls）に使う", () => {
    expect(mainSrc).toMatch(/blockNativeTaps\(\[board, \$\("controls"\)\]\)/);
  });
});
