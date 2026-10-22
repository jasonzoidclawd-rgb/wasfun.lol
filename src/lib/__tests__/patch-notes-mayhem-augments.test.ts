import { describe, expect, test } from "vitest";
import {
  newAugmentsStatus,
  normalizeAugmentName,
  resolveMayhemAugments,
  type RosterAugmentRef,
} from "@/lib/patch-notes/mayhem-augments";
import type { PatchMayhemNotes } from "@/lib/types";

function notes(overrides: Partial<PatchMayhemNotes> = {}): PatchMayhemNotes {
  return {
    source: "riot-notes",
    headliners: ["K/DA"],
    newAugments: [
      { name: "Blue Barrier", rarity: "silver" },
      { name: "Arcane Axiom", rarity: "gold" },
      { name: "Take’em Down Down Down", rarity: "gold" },
      { name: "Big Shot", rarity: "prismatic" },
    ],
    removedAugments: ["Crit 'n Cast", "Hide on Bush", "Poro Stampede"],
    counts: {
      headliners: 1,
      newAugments: 4,
      removedAugments: 3,
      newByRarity: { silver: 1, gold: 2, prismatic: 1 },
    },
    ...overrides,
  };
}

const roster: RosterAugmentRef[] = [
  { slug: "crit-n-cast", name: "Crit 'n Cast", availability: { status: "removed" } },
  { slug: "hide-on-bush", name: "Hide on Bush", availability: { status: "removed" } },
  { slug: "tank-engine", name: "Tank Engine", availability: { status: "confirmed_live" } },
  { slug: "takeem-down-down-down", name: "Take'em Down Down Down", availability: { status: "confirmed_live" } },
];

describe("normalizeAugmentName", () => {
  test("ignores case, curly apostrophes, punctuation and spacing", () => {
    expect(normalizeAugmentName("Take’em Down Down Down")).toBe(normalizeAugmentName("take'em  down down down"));
    expect(normalizeAugmentName("BEES!!!")).toBe(normalizeAugmentName("Bees!!!"));
    expect(normalizeAugmentName("Upgrade: Stormsurge")).toBe("upgradestormsurge");
  });

  test("keeps names that differ by a letter or a digit apart", () => {
    expect(normalizeAugmentName("Dropkick")).not.toBe(normalizeAugmentName("DropBear"));
    expect(normalizeAugmentName("Cursed 2")).not.toBe(normalizeAugmentName("Cursed 3"));
  });
});

describe("resolveMayhemAugments", () => {
  test("resolves Riot's removed names to roster rows and keeps the unresolved ones by name", () => {
    const result = resolveMayhemAugments(notes(), roster)!;

    expect(result.removed).toEqual([
      { name: "Crit 'n Cast", slug: "crit-n-cast", rarity: null },
      { name: "Hide on Bush", slug: "hide-on-bush", rarity: null },
      { name: "Poro Stampede", slug: null, rarity: null },
    ]);
  });

  test("resolves new names across a curly apostrophe and keeps Riot's order and rarity", () => {
    const result = resolveMayhemAugments(notes(), roster)!;

    expect(result.added.map((a) => a.name)).toEqual(["Blue Barrier", "Arcane Axiom", "Take’em Down Down Down", "Big Shot"]);
    expect(result.added.find((a) => a.name.startsWith("Take"))).toEqual({
      name: "Take’em Down Down Down",
      slug: "takeem-down-down-down",
      rarity: "gold",
    });
    expect(result.added[0].slug).toBeNull();
  });

  test("groups new augments silver, gold, prismatic, with a rarity Riot did not state last", () => {
    const withUnknown = notes({
      newAugments: [
        { name: "Big Shot", rarity: "prismatic" },
        { name: "Mystery", rarity: null },
        { name: "Blue Barrier", rarity: "silver" },
      ],
    });

    const groups = resolveMayhemAugments(withUnknown, roster)!.addedByRarity;

    expect(groups.map((g) => g.rarity)).toEqual(["silver", "prismatic", null]);
    expect(groups[2].augments.map((a) => a.name)).toEqual(["Mystery"]);
  });

  test("counts what Riot listed and how many of the new ones our roster already names", () => {
    const result = resolveMayhemAugments(notes(), roster)!;

    expect(result.counts).toEqual({
      removed: 3,
      removedResolved: 2,
      added: 4,
      addedResolved: 1,
      byRarity: { silver: 1, gold: 2, prismatic: 1 },
    });
  });

  test("when two roster rows share a name, a removal takes the retired one and a new augment the live one", () => {
    const twins: RosterAugmentRef[] = [
      { slug: "echo-old", name: "Echo", availability: { status: "removed" } },
      { slug: "echo", name: "Echo", availability: { status: "confirmed_live" } },
    ];
    const both = notes({ removedAugments: ["Echo"], newAugments: [{ name: "Echo", rarity: "gold" }] });

    const result = resolveMayhemAugments(both, twins)!;

    expect(result.removed[0].slug).toBe("echo-old");
    expect(result.added[0].slug).toBe("echo");
  });

  test("a patch without Riot's Mayhem notes has no module", () => {
    expect(resolveMayhemAugments(undefined, roster)).toBeNull();
    expect(resolveMayhemAugments(null, roster)).toBeNull();
  });

  test("notes that list neither new nor removed augments have no module", () => {
    expect(resolveMayhemAugments(notes({ newAugments: [], removedAugments: [] }), roster)).toBeNull();
  });

  test("a list Riot did not publish stays empty instead of borrowing the other", () => {
    const result = resolveMayhemAugments(notes({ removedAugments: [] }), roster)!;

    expect(result.removed).toEqual([]);
    expect(result.added).toHaveLength(4);
  });

  test("an empty roster still lists every name, unresolved", () => {
    const result = resolveMayhemAugments(notes(), [])!;

    expect(result.added.every((a) => a.slug === null)).toBe(true);
    expect(result.counts.addedResolved).toBe(0);
    expect(result.counts.removedResolved).toBe(0);
  });
});

describe("newAugmentsStatus", () => {
  const base = { removed: 0, removedResolved: 0, byRarity: {} };

  test("none resolved is a sentence, never a zero", () => {
    expect(newAugmentsStatus({ ...base, added: 35, addedResolved: 0 })).toBe("none");
  });

  test("some resolved reads as a ratio", () => {
    expect(newAugmentsStatus({ ...base, added: 35, addedResolved: 12 })).toBe("partial");
  });

  test("all resolved needs no pending note", () => {
    expect(newAugmentsStatus({ ...base, added: 35, addedResolved: 35 })).toBe("all");
  });

  test("nothing listed has no status", () => {
    expect(newAugmentsStatus({ ...base, added: 0, addedResolved: 0 })).toBe("empty");
  });
});
