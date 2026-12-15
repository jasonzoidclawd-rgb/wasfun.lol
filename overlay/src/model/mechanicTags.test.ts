import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { MECHANIC_CARDS, MECHANIC_LINKS, mechanicCombo, mechanicLink } from "./mechanicTags";

// The site's augment table (Riot's zh-TW card text and the wiki's), the source every tag cites.
const rows = (
  JSON.parse(readFileSync(fileURLToPath(new URL("../../../public/data/augments.json", import.meta.url)), "utf-8")) as {
    augments: { slug: string; description_zh_TW?: string; wikiDescription?: string; flags?: { lifecycle?: string } }[];
  }
).augments;
const bySlug = new Map(rows.map((row) => [row.slug, row]));

describe("mechanic tags", () => {
  it("cites a fragment of each card's own zh-TW text, and the wiki where the text only says {{SpellName}}", () => {
    for (const [slug, card] of Object.entries(MECHANIC_CARDS)) {
      const row = bySlug.get(slug);
      expect(row, slug).toBeDefined();
      expect(row?.flags?.lifecycle, `${slug} is in the game`).toBe("active");
      for (const { tag, quote } of card.tags) expect(row?.description_zh_TW ?? "", `${slug} ${tag}`).toContain(quote);
      if (card.wiki) expect(row?.wikiDescription ?? "", slug).toContain(card.wiki);
      if (card.tags.some(({ tag }) => tag.startsWith("ult-")) && row?.description_zh_TW?.includes("{{SpellName}}")) {
        expect(card.wiki, `${slug} names the ultimate`).toBeDefined();
      }
    }
  });

  it("takes the gauntlet and bracelet pairing from the wiki's own words", () => {
    for (const slug of ["jeweled-gauntlet", "jeweled-bracelet"]) {
      expect(bySlug.get(slug)?.wikiDescription).toContain("allowing the ultimate ability to critically strike twice");
    }
    expect(mechanicLink("jeweled-gauntlet", "jeweled-bracelet")).toBe(MECHANIC_LINKS[0].reason);
  });

  it("lights all four of the owner's Caitlyn set (Short PTYOC2RqYb4), each through a crit card", () => {
    const set = ["jeweled-gauntlet", "rise", "big-shot", "jeweled-bracelet"];
    for (const slug of set) {
      expect(mechanicCombo(slug, set.filter((other) => other !== slug)), slug).not.toBeNull();
    }
    expect(mechanicCombo("big-shot", ["jeweled-bracelet"])).toEqual({ partners: ["jeweled-bracelet"], reason: "大招暴擊吃暴擊傷害" });
    expect(mechanicCombo("rise", ["big-shot", "jeweled-bracelet"])).toEqual({
      partners: ["jeweled-bracelet"],
      reason: "會暴擊的大招擊殺重施",
    });
    // Rise and Big Shot alone share nothing: the ultimate only crits with a gauntlet or bracelet.
    expect(mechanicLink("rise", "big-shot")).toBeNull();
  });

  it("links only tags some card carries, and each link joins two different cards", () => {
    const carried = new Set(Object.values(MECHANIC_CARDS).flatMap((card) => card.tags.map(({ tag }) => tag)));
    for (const { tags } of MECHANIC_LINKS) for (const tag of tags) expect(carried, tag).toContain(tag);
    // every tag takes part in some link, or it could never light
    const linked = new Set(MECHANIC_LINKS.flatMap(({ tags }) => tags));
    for (const tag of carried) expect(linked, tag).toContain(tag);
  });

  it("lights the gauntlet and Back to Basics of the owner's Urgot set (Short UT6hLHBptIQ)", () => {
    expect(mechanicCombo("jeweled-gauntlet", ["get-jinxed", "back-to-basics"])).toEqual({
      partners: ["back-to-basics"],
      reason: "技能暴擊再吃技能增傷",
    });
    // Get Jinxed! is a summoner spell: no card text says it counts as an ability (the video's caption says so,
    // Back to Basics' wiki says "champion abilities"), so it carries no tag: a gap, not a "no".
    expect(MECHANIC_CARDS["get-jinxed"]).toBeUndefined();
  });

  it("says nothing for a card without a tag, or two chance cards", () => {
    expect(mechanicCombo("bread-and-butter", ["big-shot"])).toBeNull();
    expect(mechanicLink("its-critical", "zealot")).toBeNull();
  });
});
