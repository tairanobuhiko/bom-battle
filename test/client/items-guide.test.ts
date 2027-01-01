import { describe, expect, it } from "vitest";
import { itemGuide, rarityOf } from "../../src/client/items-guide";
import { TEXT } from "../../src/client/text";
import { CURSES } from "../../src/game/curses";
import { CONFIG } from "../../src/shared/config";
import html from "../../public/index.html?raw";
import css from "../../public/style.css?raw";

const KANJI = /[\u4e00-\u9fff]/;

describe("待機画面のアイテムの説明", () => {
  it("出るアイテムを全部、出やすさの設定と同じ順に並べる", () => {
    expect(itemGuide().map((r) => r.kind)).toEqual(Object.keys(CONFIG.ITEM_WEIGHTS));
    expect(itemGuide()).toHaveLength(11);
  });

  it("どのアイテムにも、説明の文がある（アイテムごとの表で持つ）", () => {
    for (const r of itemGuide()) {
      expect(r.text.length).toBeGreaterThan(0);
      expect(r.text).toBe(TEXT.items[r.kind]);
    }
  });

  it("説明の文と出やすさの字は、漢字を使わず、短い", () => {
    for (const r of itemGuide()) {
      expect(r.text).not.toMatch(KANJI);
      expect(Array.from(r.text).length).toBeLessThanOrEqual(24);
    }
    for (const s of [...Object.values(TEXT.rarity), TEXT.itemBad, TEXT.itemsTitle, TEXT.itemsOpen, TEXT.close]) expect(s).not.toMatch(KANJI);
  });

  it("出やすさは、出やすさの設定から決める（よく でる／ときどき でる／あまり でない）", () => {
    expect(rarityOf("bomb")).toBe("often");
    expect(rarityOf("kick")).toBe("sometimes");
    expect(rarityOf("pierce")).toBe("rare");
    // 設定を変えると、字も変わる
    expect(rarityOf("kick", { ...CONFIG.ITEM_WEIGHTS, kick: 6 })).toBe("often");
    expect(itemGuide().find((r) => r.kind === "remote")!.rarity).toBe("rare");
  });

  it("取ると損なアイテム（スピードダウン）だけに、損の印をつける", () => {
    expect(itemGuide().filter((r) => r.bad).map((r) => r.kind)).toEqual(["speedDown"]);
  });

  it("ふしぎな びんには、6つの状態をつける。ほかのアイテムにはつけない", () => {
    const rows = itemGuide();
    expect(rows.find((r) => r.kind === "potion")!.curses).toEqual(CURSES);
    expect(rows.filter((r) => r.kind !== "potion").every((r) => r.curses.length === 0)).toBe(true);
  });

  it("待機画面に説明のボタンがあり、一覧と閉じるボタンがある", () => {
    expect(html).toMatch(/<section id="screen-lobby"[\s\S]*id="btn-items"[\s\S]*<\/section>/);
    expect(html).toContain('id="items-dialog"');
    expect(html).toContain('id="items-list"');
    expect(html).toContain('id="btn-items-close"');
  });

  it("一覧は、指でなぞって縦に動かせる（画面全体では、なぞって動かないようにしているため）", () => {
    const rule = css.match(/#items-list\s*\{[^}]*\}/)?.[0] ?? "";
    expect(rule).toContain("overflow-y: auto");
    expect(rule).toContain("touch-action: pan-y");
  });
});

describe("部屋を抜けるボタン", () => {
  it("待機画面、ゲーム画面、結果画面に、部屋を抜けるボタンがある", () => {
    for (const screen of ["lobby", "game", "result"]) {
      expect(html).toMatch(new RegExp(`<section id="screen-${screen}"[\\s\\S]*?id="btn-leave-${screen}"[\\s\\S]*?</section>`));
    }
  });

  it("押すと、ほんとうに抜けるか確かめる画面が出る（ぬける／やめる）", () => {
    expect(html).toContain('id="leave-dialog"');
    expect(html).toContain('id="btn-leave-yes"');
    expect(html).toContain('id="btn-leave-no"');
    for (const s of [TEXT.leave, TEXT.leaveShort, TEXT.leaveAsk, TEXT.leaveYes, TEXT.leaveNo]) {
      expect(s.length).toBeGreaterThan(0);
      expect(s).not.toMatch(KANJI);
    }
  });
});
