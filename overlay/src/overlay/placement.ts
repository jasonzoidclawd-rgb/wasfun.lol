import { badgeAnchors, cssPointFromNormalizedAnchor } from "../calibration";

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
  const physical = {
    x: 0,
    y: 0,
    width: Math.round(viewport.width * viewport.pixelRatio),
    height: Math.round(viewport.height * viewport.pixelRatio),
  };
  return badgeAnchors(cardCount).map((anchor) =>
    cssPointFromNormalizedAnchor(anchor, physical, viewport.pixelRatio),
  );
}
