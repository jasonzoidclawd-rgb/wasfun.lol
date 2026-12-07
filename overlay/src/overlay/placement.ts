import { badgeAnchors, CARD_WIDTH, contentBox, cssPointFromNormalizedAnchor } from "../calibration";

export interface Viewport {
  /** Overlay window size in CSS pixels. */
  width: number;
  height: number;
  /** Physical pixels per CSS pixel on the display holding the window. */
  pixelRatio: number;
}

/**
 * Where each card's grade badge goes, in CSS pixels from the window's top-left.
 * The overlay window is the game's client area, so the card layout is measured
 * against the window itself (in a 16:9 box centred on ultrawide windows). The
 * display scaling cancels out: both sides work from the same window.
 */
export function badgePositions(viewport: Viewport, cardCount = 3): Array<{ left: string; top: string }> {
  const physical = physicalOf(viewport);
  return badgeAnchors(cardCount).map((anchor) => cssPointFromNormalizedAnchor(anchor, physical, viewport.pixelRatio));
}

/**
 * The strip the badges share above the cards, in CSS pixels: one column per
 * card, as wide as the card pitch and centred on the card, and a line just
 * above the cards that every badge stands on.
 */
export interface BadgeRow {
  /** Left edge of the first column. */
  left: number;
  /** The line the badges stand on (their bottom edge). */
  top: number;
  /** Distance between card centres: one column's width. */
  pitch: number;
  /** A badge's width: the card's, never closer than 8 px to the next badge. */
  width: number;
  /** Height above the line a badge may fill and stay inside the window. */
  room: number;
  columns: number;
}

/** Badges narrower than this cannot fit the win rate and its move beside the grade. */
export const MIN_BADGE_WIDTH = 236;
/** On a large window the cards outgrow the badge's fixed-size type; it stops widening here. */
export const MAX_BADGE_WIDTH = 340;
const BADGE_GAP = 8;
const TOP_MARGIN = 6;

export function badgeRow(viewport: Viewport, cardCount = 3): BadgeRow {
  const ratio = viewport.pixelRatio > 0 ? viewport.pixelRatio : 1;
  const content = contentBox(physicalOf(viewport));
  // Card centres unrounded, so the columns stay on the cards across the whole row (rounding each anchor and
  // stepping by a rounded pitch drifts by over a pixel at the far card).
  const centres = badgeAnchors(cardCount).map((anchor) => (content.x + anchor.x * content.width) / ratio);
  const pitch =
    centres.length > 1 ? (centres[centres.length - 1] - centres[0]) / (centres.length - 1) : content.width / ratio;
  const card = (CARD_WIDTH * content.width) / ratio;
  const width = Math.min(
    Math.round(Math.min(Math.max(card, MIN_BADGE_WIDTH), MAX_BADGE_WIDTH)),
    Math.floor(pitch - BADGE_GAP),
  );
  const top = px(badgePositions(viewport, cardCount)[0]?.top ?? "0");
  return {
    left: hundredths((centres[0] ?? 0) - pitch / 2),
    top,
    pitch: hundredths(pitch),
    width,
    room: Math.max(0, top - TOP_MARGIN),
    columns: centres.length,
  };
}

const hundredths = (value: number) => Math.round(value * 100) / 100;
const px = (value: string) => Number.parseFloat(value);

function physicalOf(viewport: Viewport) {
  return {
    x: 0,
    y: 0,
    width: Math.round(viewport.width * viewport.pixelRatio),
    height: Math.round(viewport.height * viewport.pixelRatio),
  };
}
