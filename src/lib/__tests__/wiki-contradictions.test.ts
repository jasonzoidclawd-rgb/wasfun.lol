import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { routing } from "@/i18n/routing";
import { localizedDescription, nativeDescription } from "@/lib/i18n/localized-name";
import { shownWikiDescription, wikiContradictionEntries } from "@/lib/augments/wiki-contradictions";
import { shownWikiText } from "@/lib/augments/wiki-text";

/**
 * LoL Wiki augment text that Riot's own tooltip contradicts is not shown
 * (owner rule 2026-11-17: every number the site shows traces to its source).
 * These tests never require a fragment to still be in the wiki text, so a
 * wiki edit (which brings the text back) cannot block a data publish.
 */
type Augment = { slug: string; wikiDescription?: string; description?: string };
const { augments } = JSON.parse(readFileSync(path.join(process.cwd(), "public/data/augments.json"), "utf-8")) as { augments: Augment[] };
const entries = Object.entries(wikiContradictionEntries());
const BUTTERFLIES = "your next instance of damage against an enemy champion fires all of your collected Butterflies";

describe("wiki text Riot's tooltip contradicts", () => {
  test("every entry names a catalog augment and quotes both sides", () => {
    const slugs = new Set(augments.map((a) => a.slug));
    expect(entries.length).toBeGreaterThan(0);
    for (const [slug, list] of entries) {
      expect(slugs.has(slug), slug).toBe(true);
      for (const c of list) {
        expect(c.wiki.trim(), slug).not.toBe("");
        expect(c.riot.trim(), slug).not.toBe("");
      }
    }
  });

  test("a contradicted wiki text is not shown, in English or translated; an edited one comes back", () => {
    const record = { slug: "enchanting-butterflies", wikiDescription: `Gain Butterflies. Then ${BUTTERFLIES}.` };
    expect(shownWikiDescription(record)).toBeUndefined();
    expect(localizedDescription(record, "en")).toBe("");
    expect(nativeDescription(record, "en")).toBe("");
    for (const locale of routing.locales) expect(shownWikiText(record, locale), locale).toBe("");
    const edited = { ...record, wikiDescription: "After collecting 7 Butterflies, your next hit fires them." };
    expect(shownWikiDescription(edited)).toBe(edited.wikiDescription);
    expect(shownWikiText(edited, "en")).toBe(edited.wikiDescription);
    // Riot's English card text, when the export has written it, still shows
    expect(localizedDescription({ ...record, description: "After collecting 7 Butterflies..." }, "en")).toBe("After collecting 7 Butterflies...");
  });

  test("no description the site renders for a listed augment carries a contradicted fragment", () => {
    for (const [slug, list] of entries) {
      const augment = augments.find((a) => a.slug === slug);
      if (!augment) continue;
      for (const locale of routing.locales) {
        const shown = [localizedDescription(augment, locale), nativeDescription(augment, locale), shownWikiText(augment, locale)];
        for (const c of list) for (const text of shown) expect(text.includes(c.wiki), `${slug} ${locale}`).toBe(false);
      }
    }
  });
});
