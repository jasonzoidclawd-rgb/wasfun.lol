import { describe, expect, test } from "vitest";
import {
  RARITY_JOINT_V16_23 as overlayJoint,
  chanceInThree,
  expectedRemainingCount as overlayExpectedCount,
  getFutureStagePosterior as overlayPosterior,
  offerDeck,
  parseOffer,
  probTierAppearsAgain as overlayProbAgain,
  rerollRarityOdds,
  screenRarityOdds,
} from "../../../overlay/src/model/offerOdds";
import { championDeck, loadOfferModel } from "../offer-odds/load";
import {
  RARITIES,
  RARITY_JOINT_V16_23 as siteJoint,
  deck,
  expectedRemainingCount as siteExpectedCount,
  firstScreenOdds,
  getFutureStagePosterior as sitePosterior,
  probTierAppearsAgain as siteProbAgain,
  rarityOdds,
  rerollOdds,
} from "../offer-odds/model";
import { overlayOffer } from "../offer-odds/overlay";

// The overlay works the odds out itself from the `offer` block the site sends
// (offer-odds/overlay.ts); the site's own model must give the same numbers
// for the same champion, or the owner's test page and overlay disagree.
describe("offer odds: overlay and site agree", () => {
  const model = loadOfferModel();

  for (const champion of ["yasuo", "lux", "garen"]) {
    test(`${champion}: same deck, three-card chance, rarity and reroll-rarity odds`, () => {
      const offer = parseOffer(JSON.parse(JSON.stringify(overlayOffer(model, champion))));
      expect(offer).not.toBeNull();
      const cards = championDeck(model, champion);
      for (const round of [1, 2, 3, 4]) {
        for (const rarity of RARITIES) {
          const site = firstScreenOdds(model, deck(cards, round, rarity, new Set()));
          const overlay = chanceInThree(offerDeck(offer!, rarity, round, new Set()));
          expect([...overlay.keys()].sort()).toEqual([...site.keys()].sort());
          // weights travel rounded to 3 decimals
          for (const [slug, p] of site) expect(overlay.get(slug)).toBeCloseTo(p, 3);
        }
      }
      expect(screenRarityOdds(offer!, 1, null)).toEqual(rarityOdds(model, 1));
      for (const rarity of RARITIES) expect(rerollRarityOdds(offer!, rarity)).toEqual(rerollOdds(model, rarity));
      for (const previous of RARITIES) {
        const overlay = screenRarityOdds(offer!, 3, previous);
        if (overlay) expect(overlay).toEqual(rarityOdds(model, 3, previous));
      }
    });
  }

  test("the reroll-rarity counts reach the overlay unchanged", () => {
    const counted = { ...model, rerollRarity: { silver: { silver: 19, gold: 1 }, gold: { gold: 18, prismatic: 1, silver: 1 } } };
    const offer = parseOffer(JSON.parse(JSON.stringify(overlayOffer(counted, "garen"))))!;
    expect(offer.rerollRarity).toEqual(counted.rerollRarity);
    for (const rarity of RARITIES) expect(rerollRarityOdds(offer, rarity)).toEqual(rerollOdds(counted, rarity));
  });

  test("81-state rarityJoint seed and multi-stage posteriors match identically between site and overlay", () => {
    expect(overlayJoint).toEqual(siteJoint);
    for (const history of [[], ["silver"], ["prismatic"], ["silver", "gold"], ["prismatic", "prismatic", "gold"]] as const) {
      expect(overlayPosterior(history)).toEqual(sitePosterior(history));
      for (const tier of RARITIES) {
        expect(overlayProbAgain(history, tier)).toBeCloseTo(siteProbAgain(history, tier), 12);
        expect(overlayExpectedCount(history, tier)).toBeCloseTo(siteExpectedCount(history, tier), 12);
      }
    }
  });
});
