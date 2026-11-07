import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { unseenThisPatch } from "@/lib/augments/availability";

const live = { availability: { status: "confirmed_live" } };
const read = (f: string) => readFileSync(path.join(process.cwd(), f), "utf8");

/**
 * 26.22 (owner question 2026-11-07): 36 catalog-live augments had no row in
 * the provider's 26.22 data, 12 of them after their 26.21 games stopped
 * between Oct 25 and Oct 27. The catalog cannot see a server-side switch-off,
 * so the pages say what the source shows (not seen in this patch's games)
 * and never call it a removal.
 */
describe("catalog-live augment with no games in this patch's statistics", () => {
  test("is unseen only when the statistics measure the patch being played", () => {
    expect(unseenThisPatch(live, false, "26.22", "26.22")).toBe(true);
    // patch day: the statistics are still the previous patch's, so absence says nothing
    expect(unseenThisPatch(live, false, "26.21", "26.22")).toBe(false);
    // a row, statistics off, or a catalog state other than live
    expect(unseenThisPatch(live, true, "26.22", "26.22")).toBe(false);
    expect(unseenThisPatch(live, false, null, "26.22")).toBe(false);
    expect(unseenThisPatch({ availability: { status: "removed" } }, false, "26.22", "26.22")).toBe(false);
  });

  test("the augment list and detail page derive it, and keep it out of the live count", () => {
    const list = read("src/app/[locale]/augments/(list)/page.tsx");
    const detail = read("src/app/[locale]/augments/[slug]/page.tsx");
    expect(list).toContain("unseenThisPatch(a, !!s, stats?.patch, patch)");
    expect(detail).toContain("unseenThisPatch(augment, !!stat, stats?.patch, clocks.structuralPatch)");
    const view = read("src/components/augments/BroadcastAugmentList.tsx");
    expect(view).toContain('t("metaUnseen", { source })');
  });

  test("every language says it without claiming a removal", () => {
    for (const locale of ["en", "zh-TW", "zh-CN", "ja", "ko", "de", "es", "fr", "pl", "pt-BR", "ru", "tr", "vi"]) {
      const m = JSON.parse(read(`messages/${locale}.json`));
      for (const key of ["metaUnseen", "tabNotInGames"]) expect(m.augList[key], `${locale} augList.${key}`).toBeTruthy();
      expect(m.tiers.detailUnseen, `${locale} tiers.detailUnseen`).toBeTruthy();
    }
  });
});

