import { useState } from "react";
import { NO_OFFER_MEMORY, recordOfferLook, type OfferLook, type OfferMemory } from "../model/offerOdds";

/**
 * Every augment card read this game, rerolls included, with each screen's
 * regular round (model/offerOdds.ts): the dead cards and rarity chain the
 * offer odds need. Updated during render (React's pattern for state derived
 * from props), like useEarlierCards.
 */
export function useOfferMemory(look: OfferLook): OfferMemory {
  const [memory, setMemory] = useState<OfferMemory>(NO_OFFER_MEMORY);
  const next = recordOfferLook(memory, look);
  if (next !== memory) setMemory(next);
  return next;
}
