import { describe, expect, test } from "vitest";
import { buildPatchEntityIndex } from "@/lib/patch-notes/entity-index";
import { findMidPatchEntity, midPatchEntityHref, midPatchEntriesFor, pickMidPatchEntries } from "@/lib/patch-notes/midpatch";
import type { PatchMidPatchUpdates } from "@/lib/types";

const index = buildPatchEntityIndex({
  champions: [{ slug: "varus", name: "Varus", name_zh_TW: "法洛士" }],
  items: [{ id: 3031, name: "Infinity Edge" }],
  augments: [{ slug: "poro-stampede", name: "Poro Stampede" }],
});

const updates = (changes: PatchMidPatchUpdates["entries"][number]["changes"]): PatchMidPatchUpdates => ({
  source: "riot-notes",
  anchor: "patch-midpatch-updates",
  digest: "d",
  entries: [{ id: "october-22,-2026", date: "2026-10-22", changes }],
});

const varus = { name: "Varus", lines: { en: ["Q: 230 ⇒ 250"], "de-de": ["Q: 230 ⇒ 250 (de)"] } };

describe("pickMidPatchEntries", () => {
  test("the reader's language is used when Riot's lines in it matched English", () => {
    const [entry] = pickMidPatchEntries(updates([varus]), index, "de");

    expect(entry.changes[0]).toMatchObject({ lines: ["Q: 230 ⇒ 250 (de)"], patchLocale: "de-de", native: true });
    expect(entry.changes[0].entity?.key).toBe("varus");
  });

  test("a language Riot has no matching lines in falls back to English and says so", () => {
    const [entry] = pickMidPatchEntries(updates([varus]), index, "zh-TW");

    expect(entry.changes[0]).toMatchObject({ lines: ["Q: 230 ⇒ 250"], patchLocale: "en", native: false });
  });

  test("only changes that touch the mode are listed, and an entry with none is dropped", () => {
    const entries = pickMidPatchEntries(
      updates([
        { name: "Ranked Split Rewards", lines: { en: ["Something: 1 ⇒ 2"] } },
        { name: "ARAM: Mayhem", lines: { en: ["Augment odds: 10% ⇒ 12%"] } },
        { name: "Infinity Edge", lines: { en: ["Cost: 3400 ⇒ 3300"] } },
      ]),
      index,
      "en",
    );

    expect(entries[0].changes.map((change) => change.name)).toEqual(["ARAM: Mayhem", "Infinity Edge"]);
    expect(pickMidPatchEntries(updates([{ name: "Ranked Split Rewards", lines: { en: ["x"] } }]), index, "en")).toEqual([]);
  });

  test("no section means nothing to show", () => {
    expect(pickMidPatchEntries(undefined, index, "en")).toEqual([]);
  });
});

describe("findMidPatchEntity", () => {
  test("Riot's English title finds the champion, item or augment page", () => {
    expect(midPatchEntityHref(findMidPatchEntity(index, "varus")!)).toBe("/champions/varus");
    expect(midPatchEntityHref(findMidPatchEntity(index, "Infinity Edge")!)).toBe("/items/3031");
    expect(midPatchEntityHref(findMidPatchEntity(index, "Poro Stampede")!)).toBe("/augments/poro-stampede");
    expect(findMidPatchEntity(index, "Ranked")).toBeNull();
  });
});

describe("midPatchEntriesFor (the entity's own page)", () => {
  const both = updates([varus, { name: "Infinity Edge", lines: { en: ["Cost: 3400 ⇒ 3300"] } }]);

  test("a champion, item or augment page gets only the lines Riot wrote for it, in the reader's language", () => {
    const [entry] = midPatchEntriesFor(both, "Varus", "de");

    expect(entry).toMatchObject({ id: "october-22,-2026", date: "2026-10-22" });
    expect(entry.changes).toEqual([
      { name: "Varus", entity: null, lines: ["Q: 230 ⇒ 250 (de)"], patchLocale: "de-de", native: true },
    ]);
    expect(midPatchEntriesFor(both, "infinity edge", "zh-TW")[0].changes[0]).toMatchObject({ lines: ["Cost: 3400 ⇒ 3300"], native: false });
  });

  test("an entity Riot did not name gets nothing", () => {
    expect(midPatchEntriesFor(both, "Poro Stampede", "en")).toEqual([]);
    expect(midPatchEntriesFor(undefined, "Varus", "en")).toEqual([]);
  });
});
