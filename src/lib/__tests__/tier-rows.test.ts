import { describe, expect, test } from "vitest";
import type { AugmentStat, AugmentStats } from "@/lib/augments/broadcast-stats";
import type { TierLetter } from "@/lib/stats/tier-letter";
import { tierRows, type TierCatalogAugment } from "@/lib/score/tier-rows";

const icons = { augment: (id: string) => `/icons/${id}.png`, champion: () => null, item: () => null };

function stat(tier: TierLetter | null, wr: number | null, pr: number | null, thin = false): AugmentStat {
  return { wr, pr, wrDay: null, prDay: null, thin, tier };
}

function stats(entries: Record<string, AugmentStat>): AugmentStats {
  return { patch: "26.21", dataDate: "2026-10-28", previousDate: null, byId: new Map(Object.entries(entries)) };
}

function aug(augmentId: string, rarity = "prismatic", status = "confirmed_live"): TierCatalogAugment {
  return { augmentId, slug: augmentId, rarity, name: augmentId, availability: { status } } as TierCatalogAugment;
}

describe("tierRows", () => {
  test("lists the source's tier, S+ first, then win rate within a tier", () => {
    const rows = tierRows(
      stats({
        a: stat("A", 53, 20),
        b: stat("S+", 55, 10),
        c: stat("S+", 57, 8),
        d: stat("C", 44, 30),
        e: stat("S", 56, 12),
      }),
      [aug("a"), aug("b"), aug("c"), aug("d"), aug("e")],
      "prismatic",
      "en",
      icons,
    );
    expect(rows.map((r) => [r.id, r.letter])).toEqual([
      ["c", "S+"],
      ["b", "S+"],
      ["e", "S"],
      ["a", "A"],
      ["d", "C"],
    ]);
    expect(rows[0]).toMatchObject({ winRate: 57, pickRate: 8, icon: "/icons/c.png", slug: "c" });
  });

  test("carries thin as outlined and never invents a letter", () => {
    const rows = tierRows(stats({ a: stat("B", 50, 5, true), b: stat(null, 51, 5) }), [aug("a"), aug("b")], "prismatic", "en", icons);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: "a", letter: "B", outlined: true });
  });

  test("drops other rarities, augments that are not live, and rows missing a rate", () => {
    const rows = tierRows(
      stats({ a: stat("S", 55, 10), g: stat("S", 55, 10), x: stat("S", 55, 10), n: stat("S", null, 10), p: stat("S", 55, null) }),
      [aug("a"), aug("g", "gold"), aug("x", "prismatic", "disabled"), aug("n"), aug("p")],
      "prismatic",
      "en",
      icons,
    );
    expect(rows.map((r) => r.id)).toEqual(["a"]);
  });

  test("lists an augment once and skips one the stats do not know", () => {
    const rows = tierRows(stats({ a: stat("A", 52, 9) }), [aug("a"), aug("a"), aug("zzz")], "prismatic", "en", icons);
    expect(rows.map((r) => r.id)).toEqual(["a"]);
  });
});
