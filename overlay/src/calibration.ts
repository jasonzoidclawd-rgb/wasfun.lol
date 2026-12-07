export interface PhysicalRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MonitorInfo extends PhysicalRect {
  scaleFactor: number;
}

export interface NormalizedRegion {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface NormalizedAnchor {
  x: number;
  y: number;
}

export interface OverlayCalibration {
  monitor: MonitorInfo;
  gameWindow: PhysicalRect | null;
  viewport: PhysicalRect;
  mode: "league-window" | "borderless-monitor-fallback" | "monitor-fallback";
  warnings: string[];
}

export const CARD_NAME_REGIONS: NormalizedRegion[] = [
  { x: 0.219, y: 0.347, w: 0.172, h: 0.083 },
  { x: 0.414, y: 0.347, w: 0.172, h: 0.083 },
  { x: 0.609, y: 0.347, w: 0.172, h: 0.083 },
];

/**
 * The names when the game offers four cards (calibration.rs
 * CARD_NAME_REGIONS_FOUR): the cards keep their size and pitch, so the four sit
 * centred on the screen.
 */
export const CARD_NAME_REGIONS_FOUR: NormalizedRegion[] = [
  { x: 0.142, y: 0.347, w: 0.14, h: 0.083 },
  { x: 0.334, y: 0.347, w: 0.14, h: 0.083 },
  { x: 0.526, y: 0.347, w: 0.14, h: 0.083 },
  { x: 0.717, y: 0.347, w: 0.14, h: 0.083 },
];

/**
 * Bottom middle of each grade badge: just above the top edge of each card
 * (y 0.179), so the badge never covers the card's name or text. Over the card
 * centres of a 1920 x 1080 in-game pick screen (Jason's, 2026-12-07: cards at
 * x 432-751, 800-1119 and 1168-1487, top edge at y 192).
 */
export const BADGE_ANCHORS: NormalizedAnchor[] = [
  { x: 592 / 1920, y: 0.168 },
  { x: 0.5, y: 0.168 },
  { x: 1328 / 1920, y: 0.168 },
];

/** A card's width on the pick screen, in content-box widths (320 of 1920, the same with three or four cards). */
export const CARD_WIDTH = 320 / 1920;

/** The same, over each card of a four-card offer (card centres at 408, 776, 1144 and 1512 of 1920). */
export const BADGE_ANCHORS_FOUR: NormalizedAnchor[] = [
  { x: 0.2125, y: 0.168 },
  { x: 0.4042, y: 0.168 },
  { x: 0.5958, y: 0.168 },
  { x: 0.7875, y: 0.168 },
];

/** The badge anchors of an offer of `count` cards (3, or 4 when four are on screen). */
export function badgeAnchors(count: number): NormalizedAnchor[] {
  return count === 4 ? BADGE_ANCHORS_FOUR : BADGE_ANCHORS;
}

const FULLSCREEN_TOLERANCE_PX = 24;
const FULLSCREEN_TOLERANCE_RATIO = 0.02;

function edgeTolerance(monitor: PhysicalRect): number {
  return Math.max(
    FULLSCREEN_TOLERANCE_PX,
    Math.round(Math.max(monitor.width, monitor.height) * FULLSCREEN_TOLERANCE_RATIO),
  );
}

function right(rect: PhysicalRect): number {
  return rect.x + rect.width;
}

function bottom(rect: PhysicalRect): number {
  return rect.y + rect.height;
}

export function rectApproximatelyMatchesMonitor(
  monitor: PhysicalRect,
  rect: PhysicalRect,
): boolean {
  const tolerance = edgeTolerance(monitor);

  return (
    Math.abs(monitor.x - rect.x) <= tolerance &&
    Math.abs(monitor.y - rect.y) <= tolerance &&
    Math.abs(right(monitor) - right(rect)) <= tolerance &&
    Math.abs(bottom(monitor) - bottom(rect)) <= tolerance
  );
}

export function selectOverlayViewport(
  monitor: MonitorInfo,
  gameWindow: PhysicalRect | null,
): OverlayCalibration {
  if (!gameWindow) {
    return {
      monitor,
      gameWindow: null,
      viewport: rectOnly(monitor),
      mode: "monitor-fallback",
      warnings: ["League window not detected; using monitor bounds."],
    };
  }

  if (rectApproximatelyMatchesMonitor(monitor, gameWindow)) {
    return {
      monitor,
      gameWindow,
      viewport: rectOnly(monitor),
      mode: "borderless-monitor-fallback",
      warnings: [],
    };
  }

  return {
    monitor,
    gameWindow,
    viewport: rectOnly(gameWindow),
    mode: "league-window",
    warnings: [],
  };
}

/**
 * League lays its centred screens out in a 16:9 box scaled to the window
 * height. In a window wider than 16:9 (ultrawide) that box sits in the middle;
 * otherwise the whole viewport is used. Twin of `content_box` in calibration.rs.
 */
export function contentBox(viewport: PhysicalRect): PhysicalRect {
  if (viewport.width * 9 <= viewport.height * 16) return viewport;

  const width = Math.round((viewport.height * 16) / 9);
  return {
    x: viewport.x + Math.floor((viewport.width - width) / 2),
    y: viewport.y,
    width,
    height: viewport.height,
  };
}

export function physicalRectForNormalizedRegion(
  region: NormalizedRegion,
  viewport: PhysicalRect,
): PhysicalRect {
  const content = contentBox(viewport);
  const x = content.x + Math.round(region.x * content.width);
  const y = content.y + Math.round(region.y * content.height);
  const width = Math.round(region.w * content.width);
  const height = Math.round(region.h * content.height);

  return {
    x,
    y,
    width: Math.max(0, Math.min(width, right(viewport) - x)),
    height: Math.max(0, Math.min(height, bottom(viewport) - y)),
  };
}

export function cssRectFromPhysicalRect(
  rect: PhysicalRect,
  scaleFactor: number,
): PhysicalRect {
  const divisor = safeScaleFactor(scaleFactor);

  return {
    x: Math.round(rect.x / divisor),
    y: Math.round(rect.y / divisor),
    width: Math.round(rect.width / divisor),
    height: Math.round(rect.height / divisor),
  };
}

export function physicalPointFromCssPoint(
  point: { x: number; y: number },
  scaleFactor: number,
): { x: number; y: number } {
  const multiplier = safeScaleFactor(scaleFactor);

  return {
    x: Math.round(point.x * multiplier),
    y: Math.round(point.y * multiplier),
  };
}

export function cssPointFromNormalizedAnchor(
  anchor: NormalizedAnchor,
  viewport: PhysicalRect,
  scaleFactor: number,
): { left: string; top: string } {
  const divisor = safeScaleFactor(scaleFactor);
  const content = contentBox(viewport);
  const offsetX = content.x - viewport.x;
  const offsetY = content.y - viewport.y;

  return {
    left: `${Math.round((offsetX + anchor.x * content.width) / divisor)}px`,
    top: `${Math.round((offsetY + anchor.y * content.height) / divisor)}px`,
  };
}

function rectOnly(rect: PhysicalRect): PhysicalRect {
  return {
    x: rect.x,
    y: rect.y,
    width: rect.width,
    height: rect.height,
  };
}

function safeScaleFactor(scaleFactor: number): number {
  return Number.isFinite(scaleFactor) && scaleFactor > 0 ? scaleFactor : 1;
}
