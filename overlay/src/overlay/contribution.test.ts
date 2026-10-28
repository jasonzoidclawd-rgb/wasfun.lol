import { describe, expect, it } from "vitest";
import type { MatchedAugmentCard } from "../augmentSelection";
import { collectorCatalog, collectorOffer, offerConfidence } from "./contribution";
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
