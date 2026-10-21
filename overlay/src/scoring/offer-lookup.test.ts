import { describe, expect, it } from "vitest";
import {
  matchAugmentName,
  normalizeAugmentNameForLookup,
  type OverlayAugmentLookup,
} from "./offer-lookup";
import type { PoolAugment } from "./probability";

function lookupOf(entries: Array<[slug: string, ...names: string[]]>): OverlayAugmentLookup {
  const lookup: OverlayAugmentLookup = new Map();
  for (const [slug, ...names] of entries) {
    const augment = { slug, name: names[0], rarity: "silver" } as PoolAugment;
    for (const name of names) lookup.set(normalizeAugmentNameForLookup(name), augment);
  }
  return lookup;
}

// zh-TW names from the 26.20 catalog that share two characters with 26.21's 大絕循環.
const lookup = lookupOf([
  ["virtuous-cycle", "Virtuous Cycle", "良性循環"],
  ["circle-of-death", "Circle of Death", "死亡循環"],
  ["ultimate-unstoppable", "Ultimate Unstoppable", "無敵大絕"],
  ["ultimate-awakening", "Ultimate Awakening", "大絕覺醒"],
  ["escapade", "escAPADe", "轉換惡作劇"],
  ["deft", "Deft", "手腳麻利"],
]);

describe("matchAugmentName", () => {
  it("matches exact names in any language", () => {
    expect(matchAugmentName("手腳麻利", lookup)?.slug).toBe("deft");
    expect(matchAugmentName("Virtuous Cycle", lookup)?.slug).toBe("virtuous-cycle");
  });

  it("forgives one misread Han character", () => {
    expect(matchAugmentName("良性循壞", lookup)?.slug).toBe("virtuous-cycle");
    expect(matchAugmentName("轉換惡作劇", lookup)?.slug).toBe("escapade");
  });

  it("does not grade an augment missing from the catalog as a look-alike", () => {
    // Seen on 2026-10-21: a new 26.21 card was shown as another augment, with a hard warning.
    expect(matchAugmentName("大絕循環", lookup)).toBeNull();
  });

  it("returns nothing when two augments are equally close", () => {
    const tied = lookupOf([
      ["one", "Iron Skin"],
      ["two", "Iron Shin"],
    ]);
    expect(matchAugmentName("Iron Sxin", tied)).toBeNull();
  });

  it("still corrects a small Latin misread", () => {
    expect(matchAugmentName("Virtuous Cyc1e", lookup)?.slug).toBe("virtuous-cycle");
  });
});
