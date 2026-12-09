import { describe, expect, test } from "vitest";
import { chanceInThree, offerDeck, parseOffer, screenRarityOdds } from "../../../overlay/src/model/offerOdds";
import { championDeck, loadOfferModel } from "../offer-odds/load";
import { deck, firstScreenOdds, rarityOdds, RARITIES } from "../offer-odds/model";
import { overlayOffer } from "../offer-odds/overlay";

// The overlay works the odds out itself from the `offer` block the site sends
// (offer-odds/overlay.ts); the site's own model must give the same numbers
// for the same champion, or the owner's test page and overlay disagree.
describe("offer odds: overlay and site agree", () => {
  const model = loadOfferModel();

  for (const champion of ["yasuo", "lux", "garen"]) {
    test(`${champion}: same deck, three-card chance and rarity odds`, () => {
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
      for (const previous of RARITIES) {
        const overlay = screenRarityOdds(offer!, 3, previous);
        if (overlay) expect(overlay).toEqual(rarityOdds(model, 3, previous));
      }
    });
  }
});
