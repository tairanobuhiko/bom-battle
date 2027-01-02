import { describe, expect, it } from "vitest";
import css from "../../public/style.css?raw";
import { cpuAddButton, cpuControls, nextCpuLevel } from "../../src/client/cpu-view";
import mainSrc from "../../src/client/main.ts?raw";
import { TEXT } from "../../src/client/text";
import type { LobbyMember } from "../../src/shared/protocol";

const human = (slot: number, playerId: string): LobbyMember => ({ playerId, name: playerId, slot, connected: true, waiting: false });
const cpu = (slot: number, level: "easy" | "normal" | "hard" = "normal"): LobbyMember => ({
  playerId: `cpu-${slot}`, name: `CPU${slot + 1}`, slot, connected: true, waiting: false, cpu: level,
});
const lobby = (members: LobbyMember[], more: Partial<{ hostId: string | null; playing: boolean; mode: "battle" | "story" }> = {}) => ({
  hostId: "あき",
  playing: false,
  mode: "battle" as "battle" | "story",
  members,
  ...more,
});

describe("待機画面の CPU", () => {
  it("強さのボタンを押すたびに、やさしい → ふつう → つよい → やさしい と変わる", () => {
    expect([nextCpuLevel("easy"), nextCpuLevel("normal"), nextCpuLevel("hard")]).toEqual(["normal", "hard", "easy"]);
    expect(TEXT.cpuLevels).toEqual({ easy: "やさしい", normal: "ふつう", hard: "つよい" });
  });

  it("CPU の行には、今の強さと、押したときの次の強さを出す。人の行には出さない", () => {
    const l = lobby([human(0, "あき"), cpu(1, "hard")]);
    expect(cpuControls(l.members[0], l, "あき")).toBeNull();
    expect(cpuControls(l.members[1], l, "あき")).toEqual({ slot: 1, label: "つよい", next: "easy", editable: true });
  });

  it("CPU の強さを変えたり、はずしたりできるのは、ホストが試合をしていない間だけ", () => {
    const l = lobby([human(0, "あき"), human(1, "ぶん"), cpu(2)]);
    expect(cpuControls(l.members[2], l, "ぶん")?.editable).toBe(false);
    expect(cpuControls(l.members[2], { ...l, playing: true }, "あき")?.editable).toBe(false);
  });

  it("「CPU を いれる」は、ホストにだけ、席が空いているときに出す。試合中は押せない", () => {
    expect(cpuAddButton(lobby([human(0, "あき")]), "あき")).toEqual({ shown: true, disabled: false });
    expect(cpuAddButton(lobby([human(0, "あき"), human(1, "ぶん")]), "ぶん").shown).toBe(false);
    expect(cpuAddButton(lobby([human(0, "あき"), cpu(1), cpu(2), cpu(3)]), "あき").shown).toBe(false);
    expect(cpuAddButton(lobby([human(0, "あき")], { playing: true }), "あき").disabled).toBe(true);
    expect(TEXT.cpuAdd).toBe("CPU を いれる");
    expect(TEXT.cpuRemove).toBe("はずす");
  });

  it("ストーリーの部屋では、「CPU を いれる」を出さない（敵はステージで決まる）", () => {
    expect(cpuAddButton(lobby([human(0, "あき")], { mode: "story" }), "あき").shown).toBe(false);
  });

  it("CPU の行のボタンは小さくし、参加者の一覧の行の高さをふやさない", () => {
    expect(css).toMatch(/\.members li button\s*\{[^}]*font-size: 15px/);
  });

  it("ボタンを押すと、部屋のサーバーに CPU を入れる・強さを変える・はずすを送る", () => {
    expect(mainSrc).toMatch(/app\.conn\?\.send\(\{ t: "cpuAdd" \}\)/);
    expect(mainSrc).toMatch(/app\.conn\?\.send\(\{ t: "cpuLevel", slot, level \}\)/);
    expect(mainSrc).toMatch(/app\.conn\?\.send\(\{ t: "cpuRemove", slot \}\)/);
  });
});
