import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf-8");
const list = read("src/components/augments/BroadcastAugmentList.tsx");
const page = read("src/app/[locale]/augments/page.tsx");
const ads = read("src/components/ads/V3AdSlot.tsx");

describe("augment index density and ad allocation", () => {
  test("renders a bounded initial slice, but filters over the entire collection", () => {
    expect(list).toContain("const PAGE_SIZE = 40");
    expect(list).toContain("list.slice(0, visibleCount)");
    expect(list).toContain('r.kit.includes(kitFilter)');
    expect(list).toContain('visibleRows.map((r)');
    expect(list).toContain('setVisibleCount(list.length)');
    expect(list).toContain('setVisibleCount(PAGE_SIZE)');
  });

  test("keeps WR and PR columns on phones without cramming 24H deltas", () => {
    expect(list).toContain("grid-cols-[30px_minmax(0,1fr)_62px_58px]");
    expect(list).toContain('className="hidden sm:block"');
    expect(list).toContain('text-[var(--color-text-secondary)] sm:hidden');
    expect(list).toContain('<Delta value={r.wrDay} />');
    expect(list).toContain('<Delta value={r.prDay} />');
  });

  test("reserves no advertising space before results or with inventory disabled", () => {
    expect(list.match(/\{ad && list\.length > 0 \?/g)).toHaveLength(1);
    expect(list.indexOf("{ad && list.length > 0 ?")).toBeGreaterThan(list.indexOf("visibleRows.map((r)"));
    expect(page).toContain('v3AdsEnabled() ? <V3AdSlot slot="v3-augments" /> : null');
    expect(ads).toContain('process.env.NEXT_PUBLIC_ADS_ENABLED !== "true"');
    expect(ads).toContain('!process.env.NEXT_PUBLIC_ADSENSE_CLIENT');
  });

  test("every supported locale has controls and result-count copy", () => {
    for (const locale of ["en", "zh-TW", "zh-CN", "ja", "ko"]) {
      const messages = JSON.parse(read(`messages/${locale}.json`)) as {
        augList: Record<string, string>;
      };
      for (const key of ["displayedCount", "loadMore", "showAll", "filterKit", "allKits"]) {
        expect(messages.augList[key], `${locale} is missing ${key}`).toBeTruthy();
      }
      expect(messages.augList.displayedCount).toContain("{visible}");
      expect(messages.augList.displayedCount).toContain("{total}");
      expect(messages.augList.loadMore).toContain("{count}");
    }
  });
});
