/**
 * Which augment the player took. The client says nothing about it while the
 * game runs (no endpoint; the end-of-game stats come too late), so it is read
 * from the player's own hand: the game closes the augment screen when a card
 * is clicked, so the card under the mouse pointer at the last look before the
 * screen closed is the one taken. A pointer that was on no card (between two,
 * on the button below, off the window) names none, and then nothing switches.
 * Only the pointer's position is read, never a click, and nothing is sent to
 * the game.
 */

/**
 * The three augment cards, left to right, as shares of League's centred 16:9
 * box: across, the same columns the card names are read from
 * (calibration.rs CARD_NAME_REGIONS); down, from the card's top edge to just
 * above the reroll buttons, so a pointer resting on a reroll button counts for
 * no card.
 */
export const CARD_COLUMNS: ReadonlyArray<readonly [number, number]> = [
  [0.219, 0.391],
  [0.414, 0.586],
  [0.609, 0.781],
];
/** The four cards of a four-card offer: each card's frames, centred on the screen (calibration.rs CARD_NAME_REGIONS_FOUR). */
export const CARD_COLUMNS_FOUR: ReadonlyArray<readonly [number, number]> = [
  [0.1354, 0.2896],
  [0.3271, 0.4813],
  [0.5188, 0.6729],
  [0.7104, 0.8646],
];
export const CARD_TOP = 0.2;
export const CARD_BOTTOM = 0.74;
/** The four-card cards end at 720 of 1080 and the reroll buttons start at 743, so the bottom is the card's. */
export const CARD_BOTTOM_FOUR = 0.675;

/** The pointer and the game window, both in the same screen pixels. */
export interface PointerOverWindow {
  pointer: { x: number; y: number };
  window: { x: number; y: number; width: number; height: number };
}

/**
 * The card (0 to 2, or 0 to 3 in a four-card offer) under the pointer, or null. League lays the screen out
 * in a 16:9 box scaled to the window's height, centred in a wider window
 * (calibration.rs content_box).
 */
export function cardUnderPointer({ pointer, window }: PointerOverWindow, cardCount = 3): number | null {
  if (window.width <= 0 || window.height <= 0) return null;
  const wider = window.width * 9 > window.height * 16;
  const boxWidth = wider ? (window.height * 16) / 9 : window.width;
  const boxX = window.x + (window.width - boxWidth) / 2;
  const across = (pointer.x - boxX) / boxWidth;
  const down = (pointer.y - window.y) / window.height;
  if (down < CARD_TOP || down > (cardCount === 4 ? CARD_BOTTOM_FOUR : CARD_BOTTOM)) return null;
  const index = (cardCount === 4 ? CARD_COLUMNS_FOUR : CARD_COLUMNS).findIndex(([left, right]) => across >= left && across <= right);
  return index >= 0 ? index : null;
}

/** One card of the offer on screen: the slot it sits in and the augment read there. */
export interface OfferedCard {
  slot: number;
  slug: string;
}

/** The augment taken when the screen closed with the pointer over `slot`; null when no card was there. */
export function takenFrom(offer: readonly OfferedCard[], slot: number | null): string | null {
  if (slot === null) return null;
  return offer.find((card) => card.slot === slot)?.slug ?? null;
}
