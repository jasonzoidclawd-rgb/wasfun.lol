import { describe, expect, it } from "vitest";
import { parseBuilds, type OverlayBuilds } from "./builds";
import { BADGE_ITEMS, MAX_AUGMENT_ITEMS, augmentItemNames, itemsForAugments } from "./augmentItems";

const item = (stats: string[], name = "x") => ({ names: { en: name, "zh-TW": `${name}台` }, cost: 3000, ids: [], stats });
const builds = parseBuilds({
  families: [{ key: "tank", wr: 50, pr: 80, names: { en: "Tank" }, cores: [{ wr: 50, pr: 50, order: ["3068"], mostPlayed: true, boots: [], starters: [], later: [] }] }],
  items: {
    "3068": item(["Health", "Armor"]), // Sunfire Aegis
    "6653": item(["SpellDamage", "Mana"], "Liandry"),
    "3110": item(["Armor", "Mana", "AbilityHaste"], "Frozen Heart"),
    "3075": item(["Armor"]), // Thornmail
    "3031": item(["Damage", "CriticalStrike"]),
  },
  pool: [
    { item: "3075", slot: 3, vs: 2.5 },
    { item: "3068", slot: 2, vs: 1.2 },
    { item: "6653", slot: 4, vs: -0.4 },
    { item: "3110", slot: 3, vs: 0.3 },
    { item: "3031", slot: 2, vs: 4 },
  ],
}) as OverlayBuilds;

describe("itemsForAugments", () => {
  it("puts Mind to Matter's mana items first, then its health and armour items, best against their slot first", () => {
    // Mind to Matter: tags tank + mana. Frozen Heart has both, 6653 mana only.
    expect(itemsForAugments(builds, [["tank", "mana"]]).map((entry) => entry.item)).toEqual(["3110", "6653", "3075", "3068"]);
  });

  it("adds up what several augments pay off", () => {
    const both = itemsForAugments(builds, [["mana"], ["crit"]]);
    expect(both.map((entry) => [entry.item, entry.fit])).toEqual([
      ["3031", 3],
      ["3110", 3],
      ["6653", 3],
    ]);
  });

  it("has nothing for augments that scale with no item stat, or without a pool", () => {
    expect(itemsForAugments(builds, [["cc", "dot"]])).toEqual([]);
    expect(itemsForAugments({ ...builds, pool: [] }, [["mana"]])).toEqual([]);
  });

  it("keeps a handful", () => {
    expect(itemsForAugments(builds, [["tank", "mana", "crit"]]).length).toBeLessThanOrEqual(MAX_AUGMENT_ITEMS);
  });

  it("names a badge's few items in the player's language, English when it has none", () => {
    expect(augmentItemNames(builds, ["tank", "mana"], "zh-TW")).toEqual(["Frozen Heart台", "Liandry台", "x台"]);
    expect(augmentItemNames(builds, ["tank", "mana"], "zh-TW")).toHaveLength(BADGE_ITEMS);
    expect(augmentItemNames(builds, ["mana"], "de")).toEqual(["Frozen Heart", "Liandry"]);
    expect(augmentItemNames(builds, [], "en")).toEqual([]);
    expect(augmentItemNames(null, ["mana"], "en")).toEqual([]);
  });
});
