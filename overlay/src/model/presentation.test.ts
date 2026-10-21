import { describe, expect, it } from "vitest";
import { cardTier, type ChampionTiers } from "./presentation";

const tiers: ChampionTiers = {
  provider: "aramkit",
  patch: "26.20",
  dataDate: "2026-10-17",
  champions: { yasuo: { "mystic-punch": 1, escapade: 2, deft: 3, goliath: 4, "iron-skin": 5 } },
};

describe("cardTier", () => {
  it("shows ARAMKit's tier for the champion on the site's S+ to C scale", () => {
    const slugs = ["mystic-punch", "escapade", "deft", "goliath", "iron-skin"];
    expect(slugs.map((slug) => cardTier(tiers, "yasuo", slug))).toEqual(["S+", "S", "A", "B", "C"]);
  });

  it("gives no grade without a tier for that champion and augment", () => {
    expect(cardTier(tiers, "yasuo", "brand-new-augment")).toBeNull();
    expect(cardTier(tiers, "garen", "deft")).toBeNull();
    expect(cardTier(tiers, null, "deft")).toBeNull();
    expect(cardTier(null, "yasuo", "deft")).toBeNull();
  });
});
