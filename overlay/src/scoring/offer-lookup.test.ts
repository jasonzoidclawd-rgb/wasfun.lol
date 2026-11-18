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

  it("reads a clipped or padded title as the closest name, not the first name inside it", () => {
    // Every live name with one character clipped or added, run through this matcher on 2026-11-18:
    // 299 of 9108 reads came back as another augment (巨人殺 as Goliath, Zielfernroh as Scopier Weapons).
    const nested = lookupOf([
      ["goliath", "Goliath", "巨人"],
      ["giant-slayer", "Giant Slayer", "巨人殺手"],
      ["scoped-weapons", "Zielfernrohr"],
      ["scopier-weapons", "Verbessertes Zielfernrohr"],
      ["tank-engine", "Lokomotif"],
      ["shrink-engine", "Ters Lokomotif"],
    ]);
    expect(matchAugmentName("巨人殺", nested)?.slug).toBe("giant-slayer");
    expect(matchAugmentName("巨人殺手 稜鏡", nested)?.slug).toBe("giant-slayer");
    expect(matchAugmentName("Zielfernroh", nested)?.slug).toBe("scoped-weapons");
    expect(matchAugmentName("Ters Lokomotifl", nested)?.slug).toBe("shrink-engine");
    expect(matchAugmentName("巨人", nested)?.slug).toBe("goliath");
  });

  it("still corrects a small Latin misread", () => {
    expect(matchAugmentName("Virtuous Cyc1e", lookup)?.slug).toBe("virtuous-cycle");
  });
});

describe("cards in the other languages", () => {
  // Names as League shows them in each language (the 26.21 catalog).
  const names = lookupOf([
    ["jeweled-gauntlet", "Jeweled Gauntlet", "Juwelenbesetzter Handschuh", "Gantelet précieux", "Găng Bảo Thạch", "Mücevherli Eldiven", "Brylantowa Rękawica", "Драгоценная перчатка", "Manopla Adornada"],
    ["overheal", "Overheal", "Überheilung", "Soin excédentaire", "Hồi Máu Thừa", "Fazla İyileştirme", "Nadmierne leczenie"],
    ["stats-on-stats", "Stats on Stats", "¡Estadísticas sobre estadísticas!"],
  ]);

  it.each([
    ["Juwelenbesetzter Handschuh", "jeweled-gauntlet"],
    ["Gantelet précieux", "jeweled-gauntlet"],
    ["Găng Bảo Thạch", "jeweled-gauntlet"],
    ["Mücevherli Eldiven", "jeweled-gauntlet"],
    ["Brylantowa Rękawica", "jeweled-gauntlet"],
    ["Драгоценная перчатка", "jeweled-gauntlet"],
    ["Manopla Adornada", "jeweled-gauntlet"],
  ])("reads %s", (card, slug) => {
    expect(matchAugmentName(card, names)?.slug).toBe(slug);
  });

  it("reads a name whose accents the recognizer lost or added", () => {
    // An English-language engine tends to return plain letters for these.
    expect(matchAugmentName("Uberheilung", names)?.slug).toBe("overheal");
    expect(matchAugmentName("Gantelet precieux", names)?.slug).toBe("jeweled-gauntlet");
    expect(matchAugmentName("Gang Bao Thach", names)?.slug).toBe("jeweled-gauntlet");
    expect(matchAugmentName("Hoi May Thua", names)?.slug).toBe("overheal");
    expect(matchAugmentName("Fazla Iyilestirme", names)?.slug).toBe("overheal");
    expect(matchAugmentName("Nadmierne leczenie", names)?.slug).toBe("overheal");
    expect(matchAugmentName("Brylantowa Rekawica", names)?.slug).toBe("jeweled-gauntlet");
  });

  it("reads a Turkish capital İ and dotless ı as plain letters", () => {
    expect(normalizeAugmentNameForLookup("İyileştirme")).toBe("iyilestirme");
    expect(normalizeAugmentNameForLookup("Fazla Iyilestirme")).toBe("fazlaiyilestirme");
    expect(normalizeAugmentNameForLookup("ISIK ışık")).toBe("isikisik");
  });

  it("drops the Spanish opening marks the card prints and the recognizer misses", () => {
    expect(matchAugmentName("Estadisticas sobre estadisticas", names)?.slug).toBe("stats-on-stats");
  });

  it("leaves Japanese and Korean names with their marks", () => {
    expect(normalizeAugmentNameForLookup("ジュエル ガントレット")).toBe("ジュエルガントレット");
    expect(normalizeAugmentNameForLookup("バ")).toBe("バ");
    expect(normalizeAugmentNameForLookup("보석 건틀릿")).toBe("보석건틀릿");
  });

  it("does not match across languages by accident", () => {
    expect(matchAugmentName("Quebrar o Gelo", names)).toBeNull();
  });
});
