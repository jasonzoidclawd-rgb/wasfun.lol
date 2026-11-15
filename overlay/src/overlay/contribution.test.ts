import { describe, expect, it } from "vitest";
import type { MatchedAugmentCard } from "../augmentSelection";
import { collectorCatalog, collectorGrades, collectorOffer, offerConfidence, tierTableName } from "./contribution";
import type { OverlayData } from "./data";

const card = (slug: string, regionIndex: number) =>
  ({ augment: { slug }, regionIndex, ocrText: slug }) as unknown as MatchedAugmentCard;

describe("collectorOffer", () => {
  it("lists the cards left to right", () => {
    expect(collectorOffer([card("b", 1), card("a", 0), card("c", 2)], null)).toEqual(["a", "b", "c"]);
  });

  it("leaves the unread card's slot empty", () => {
    const offer = collectorOffer([card("a", 0), card("c", 2)], 1);
    expect(offer).toEqual(["a", null, "c"]);
    expect(offerConfidence(offer!)).toBeCloseTo(2 / 3);
  });

  it("sends nothing for a screen that is not a confirmed offer", () => {
    expect(collectorOffer([], null)).toBeNull();
    expect(collectorOffer([card("a", 0), card("c", 2)], null)).toBeNull();
    expect(collectorOffer([card("a", 0)], 1)).toBeNull();
  });
});

describe("collectorCatalog", () => {
  it("maps the client's numbers to slugs and skips rows without one", () => {
    const data = {
      champions: [
        { slug: "teemo", id: "17" },
        { slug: "mystery" },
      ],
      augments: [
        { slug: "tank-engine", rosterId: 1353 },
        { slug: "no-roster" },
      ],
    } as unknown as OverlayData;

    expect(collectorCatalog(data)).toEqual({
      champions: { "17": "teemo" },
      augments: { "1353": "tank-engine" },
    });
  });
});

describe("collectorGrades", () => {
  it("lines each badge's grade up with its card, none on the unread card", () => {
    const tiers: Record<string, string> = { a: "S+", c: "B" };
    expect(collectorGrades(["a", null, "c"], (slug) => tiers[slug] ?? null, "aramkit:26.22:2026-11-14")).toEqual({
      shownTiers: ["S+", null, "B"],
      tierVersion: "aramkit:26.22:2026-11-14",
    });
    expect(collectorGrades(["a", "x", "c"], (slug) => tiers[slug] ?? null, "t").shownTiers).toEqual(["S+", null, "B"]);
  });
});

describe("tierTableName", () => {
  it("names the site's table by provider, patch and date once its tiers arrived", () => {
    expect(tierTableName({ provider: "aramkit", patch: "26.22", dataDate: "2026-11-14", tiers: {} }, null)).toBe(
      "aramkit:26.22:2026-11-14",
    );
  });

  it("names the bundled table until then, in plain characters only", () => {
    const bundled = { patch: "26.22", scrapedAt: "2026-11-14T10:00:00Z" };
    expect(tierTableName({ provider: "aramkit", patch: "26.22", dataDate: null, tiers: null }, bundled)).toBe(
      "bundled:26.22:2026-11-14T10-00-00Z",
    );
    expect(tierTableName(null, undefined)).toBe("bundled:unknown:unknown");
    expect(tierTableName({ provider: null, patch: null, dataDate: null, tiers: {} }, bundled)).toBe("site:unknown:unknown");
  });
});
