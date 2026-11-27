import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { localizedItemText, splitStat } from "@/lib/items/item-text";

const root = process.cwd();

describe("item stats and effects in the page language", () => {
  test("English pages and items without checked text keep the English text", () => {
    expect(localizedItemText(6676, "en")).toBeNull();
    expect(localizedItemText(undefined, "zh-TW")).toBeNull();
    expect(localizedItemText(-1, "zh-TW")).toBeNull();
  });

  test("the item page prefers Riot's text in the page language, and shows English wiki prose on English pages only", () => {
    const page = readFileSync(path.join(root, "src/app/[locale]/items/[identifier]/page.tsx"), "utf-8");
    expect(page).toMatch(/localizedItemText\(item\.id, locale\)/);
    expect(page).toMatch(/localText\?\.stats\.length\s*\?\s*localText\.stats/);
    expect(page).toMatch(/localEffects \?\?/);
    expect(page).toContain("(localEffects || effectBlocks.length > 0) &&");
    expect(page).toMatch(/const showNotes = englishPage &&/);
  });

  test("the published file holds stats and effects per language", () => {
    const file = path.join(root, "public", "data", "item-text.json");
    const doc = JSON.parse(readFileSync(file, "utf-8")) as { items: Record<string, Record<string, { stats: string[]; effects: { name: string; text: string }[] }>> };
    // a refresh that wrote no items, or no language, is a broken lane, not an empty pass
    expect(Object.keys(doc.items).length).toBeGreaterThan(100);
    for (const [id, byLocale] of Object.entries(doc.items)) {
      expect(id).toMatch(/^\d+$/);
      expect(Object.keys(byLocale).length, id).toBeGreaterThan(0);
      for (const text of Object.values(byLocale)) {
        expect(Array.isArray(text.stats)).toBe(true);
        expect(Array.isArray(text.effects)).toBe(true);
      }
    }
  });
});

describe("a stat line's value and name in any language's order", () => {
  test.each([
    ["45 Attack Damage", "45", "Attack Damage"],
    ["25% 暴擊率", "25%", "暴擊率"],
    ["10物理致命", "10", "物理致命"],
    ["攻撃力 50", "50", "攻撃力"],
    ["%25 Kritik Vuruş İhtimali", "%25", "Kritik Vuruş İhtimali"],
    ["2,5 Sekunden", "2,5", "Sekunden"],
  ])("%s", (line, value, label) => {
    expect(splitStat(line)).toEqual({ value, label });
  });

  test("a line without a value stays one line", () => {
    expect(splitStat("Unique passive")).toBeNull();
  });
});
