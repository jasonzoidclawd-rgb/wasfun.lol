import { useEffect, useRef, useState } from "react";
import { cursorPosition, getCurrentWindow } from "@tauri-apps/api/window";
import type { MatchedAugmentCard } from "../augmentSelection";
import { cardUnderPointer, takenFrom, type OfferedCard } from "../model/takenAugment";
import { useLatest } from "./hooks";

/** How often the pointer is looked at while an augment screen is up. */
export const POINTER_LOOK_MS = 100;
/**
 * The game's close is seen up to a look of the screen late, and the player
 * may have moved the mouse off the card by then: the card counted is the last
 * one the pointer was on within this long before the close was seen.
 */
export const LAST_CARD_WINDOW_MS = 1500;

const NONE: readonly string[] = [];

/**
 * The augments the player took this game, in pick order (model/takenAugment.ts):
 * while an augment screen is up the overlay looks at where the pointer is (it
 * sits over the game window, the same size), and when the screen closes the
 * card the pointer was last on is the one taken. Empty between games, and
 * for a screen closed with the pointer on no card.
 */
export function useTakenAugments(
  game: string | null,
  pickOpen: boolean,
  cards: readonly MatchedAugmentCard[],
  cardCount = 3,
): readonly string[] {
  const [taken, setTaken] = useState<{ game: string | null; slugs: string[] }>({ game: null, slugs: [] });
  const offer = useRef<OfferedCard[]>([]);
  const lastCard = useRef<{ slot: number; at: number } | null>(null);
  const wasOpen = useRef(false);
  const cardCountRef = useLatest(cardCount);

  // The offer on screen; kept through the close, when the scan drops the cards.
  useEffect(() => {
    if (pickOpen && cards.length > 0) {
      offer.current = cards.map((card) => ({ slot: card.regionIndex, slug: card.augment.slug }));
    }
  }, [pickOpen, cards]);

  useEffect(() => {
    if (!pickOpen || game === null) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const overlay = getCurrentWindow();
    const look = async () => {
      try {
        const [pointer, position, size] = await Promise.all([
          cursorPosition(),
          overlay.innerPosition(),
          overlay.innerSize(),
        ]);
        if (cancelled) return;
        const slot = cardUnderPointer(
          {
            pointer,
            window: { x: position.x, y: position.y, width: size.width, height: size.height },
          },
          cardCountRef.current,
        );
        if (slot !== null) lastCard.current = { slot, at: performance.now() };
      } catch {
        // No pointer this time; the next look tries again.
      }
      if (!cancelled) timer = setTimeout(look, POINTER_LOOK_MS);
    };
    void look();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [pickOpen, game, cardCountRef]);

  useEffect(() => {
    if (wasOpen.current && !pickOpen && game !== null) {
      const last = lastCard.current;
      const recent = last !== null && performance.now() - last.at <= LAST_CARD_WINDOW_MS ? last.slot : null;
      const slug = takenFrom(offer.current, recent);
      if (slug) {
        setTaken((previous) => ({
          game,
          slugs: previous.game === game ? [...previous.slugs, slug] : [slug],
        }));
      }
    }
    if (wasOpen.current !== pickOpen) {
      offer.current = pickOpen ? offer.current : [];
      lastCard.current = null;
    }
    wasOpen.current = pickOpen;
  }, [pickOpen, game]);

  return taken.game === game ? taken.slugs : NONE;
}
