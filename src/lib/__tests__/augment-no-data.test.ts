import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { isNewThisPatch, noCurrentStatsKey } from "@/lib/augments/availability";
import type { AugmentStat, AugmentStats } from "@/lib/augments/broadcast-stats";
import { noDataRows, type TierCatalogAugment } from "@/lib/score/tier-rows";

const icons = { augment: (id: string) => `/icons/${id}.png`, champion: () => null, item: () => null };
const added = (patch: string) => ({ lifecycle: "active", lifecycle_patch: patch, lifecycle_event: "added" });

describe("isNewThisPatch", () => {
  test("true only when the catalog dates the addition to the current patch (or later)", () => {
    expect(isNewThisPatch({ flags: added("26.22") }, "26.22")).toBe(true);
    expect(isNewThisPatch({ flags: added("26.22") }, "26.22.1")).toBe(true);
    expect(isNewThisPatch({ flags: added("26.23") }, "26.22")).toBe(true);
  });

  test("never guessed: older, removed, undated or unknown patch is not new", () => {
    expect(isNewThisPatch({ flags: added("26.21") }, "26.22")).toBe(false);
    expect(isNewThisPatch({ flags: { lifecycle_patch: "26.22", lifecycle_event: "removed" } }, "26.22")).toBe(false);
    expect(isNewThisPatch({ flags: { lifecycle: "active" } }, "26.22")).toBe(false);
    expect(isNewThisPatch({}, "26.22")).toBe(false);
    expect(isNewThisPatch({ flags: added("26.22") }, null)).toBe(false);
  });
});

const stat: AugmentStat = { wr: 51, pr: 5, wrDay: null, prDay: null, thin: false, tier: "A" };
const stats: AugmentStats = { patch: "26.22", dataDate: "2026-11-05", previousDate: null, byId: new Map([["measured", stat]]) };
const aug = (augmentId: string, extra: Partial<TierCatalogAugment> = {}): TierCatalogAugment =>
  ({ augmentId, slug: augmentId, rarity: "gold", name: augmentId, availability: { status: "confirmed_live" }, ...extra }) as TierCatalogAugment;

describe("noDataRows", () => {
  test("lists live augments of the rarity the feed has no row for, flagging the new ones", () => {
    const rows = noDataRows(
      stats,
      [
        aug("measured"),
        aug("fresh", { flags: added("26.22") }),
        aug("quiet"),
        aug("other-rarity", { rarity: "silver" }),
        aug("retired", { availability: { status: "removed" } }),
      ],
      "gold",
      "en",
      icons,
      "26.22",
    );
    expect(rows.map((r) => [r.id, r.fresh])).toEqual([
      ["fresh", true],
      ["quiet", false],
    ]);
    expect(rows[0]).toMatchObject({ slug: "fresh", icon: "/icons/fresh.png" });
  });

  test("an augment with a feed row is data, even when untiered", () => {
    const withRow = { ...stats, byId: new Map([["x", { ...stat, tier: null }]]) };
    expect(noDataRows(withRow, [aug("x")], "gold", "en", icons, "26.22")).toEqual([]);
  });
});

describe("noCurrentStatsKey", () => {
  test("a disabled augment is never described as removed", () => {
    expect(noCurrentStatsKey(true)).toBe("metaDisabled");
    expect(noCurrentStatsKey(false)).toBe("synRetired");
  });

  test("the augment page and the list both ask it instead of printing the retired line themselves", () => {
    for (const file of ["src/app/[locale]/augments/[slug]/page.tsx", "src/components/augments/BroadcastAugmentList.tsx"]) {
      const source = readFileSync(path.join(process.cwd(), file), "utf8");
      expect(source, file).toMatch(/noCurrentStatsKey\(/);
      expect(source, file).not.toMatch(/\("synRetired"\)/);
    }
  });
});
