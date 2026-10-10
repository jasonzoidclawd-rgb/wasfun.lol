import { describe, expect, test } from "vitest";
import {
  BADGE_ANCHORS,
  CARD_NAME_REGIONS,
  contentBox,
  cssPointFromNormalizedAnchor,
  cssRectFromPhysicalRect,
  physicalPointFromCssPoint,
  physicalRectForNormalizedRegion,
  selectOverlayViewport,
} from "./calibration";

describe("overlay calibration", () => {
  test("uses monitor bounds for a 1920x1080 borderless League window", () => {
    const calibration = selectOverlayViewport(
      { x: 0, y: 0, width: 1920, height: 1080, scaleFactor: 1 },
      { x: 0, y: 0, width: 1920, height: 1080 },
    );

    expect(calibration.mode).toBe("borderless-monitor-fallback");
    expect(calibration.viewport).toEqual({ x: 0, y: 0, width: 1920, height: 1080 });
    expect(calibration.warnings).toEqual([]);
  });

  test("supports 2560x1080 ultrawide borderless without clipping card regions", () => {
    const viewport = { x: 0, y: 0, width: 2560, height: 1080 };

    const rects = CARD_NAME_REGIONS.map((region) =>
      physicalRectForNormalizedRegion(region, viewport),
    );

    expect(rects).toHaveLength(3);
    for (const rect of rects) {
      expect(rect.x).toBeGreaterThanOrEqual(0);
      expect(rect.y).toBeGreaterThanOrEqual(0);
      expect(rect.x + rect.width).toBeLessThanOrEqual(2560);
      expect(rect.y + rect.height).toBeLessThanOrEqual(1080);
    }
  });

  test("converts physical calibration bounds to logical CSS pixels using scale factor", () => {
    const cssRect = cssRectFromPhysicalRect(
      { x: 0, y: 0, width: 2560, height: 1440 },
      1.25,
    );

    expect(cssRect).toEqual({ x: 0, y: 0, width: 2048, height: 1152 });
    expect(physicalPointFromCssPoint({ x: 1024, y: 576 }, 1.25)).toEqual({
      x: 1280,
      y: 720,
    });
  });

  test("falls back to the monitor when the League window is unavailable", () => {
    const calibration = selectOverlayViewport(
      { x: 0, y: 0, width: 2560, height: 1080, scaleFactor: 1 },
      null,
    );

    expect(calibration.mode).toBe("monitor-fallback");
    expect(calibration.viewport).toEqual({ x: 0, y: 0, width: 2560, height: 1080 });
    expect(calibration.warnings).toContain("League window not detected; using monitor bounds.");
  });

  test("positions rendered badges in logical CSS pixels from normalized anchors", () => {
    const middle = cssPointFromNormalizedAnchor(
      BADGE_ANCHORS[1],
      { x: 0, y: 0, width: 2560, height: 1440 },
      1.25,
    );

    expect(middle).toEqual({ left: "1024px", top: "714px" });
  });

  test("uses the whole viewport at 16:9 and narrower", () => {
    for (const [width, height] of [[1280, 720], [1920, 1080], [3840, 2160], [1920, 1200], [1280, 1024]]) {
      const viewport = { x: 10, y: 20, width, height };
      expect(contentBox(viewport)).toEqual(viewport);
    }
  });

  test("centres a 16:9 box in ultrawide windows", () => {
    expect(contentBox({ x: 0, y: 0, width: 2560, height: 1080 })).toEqual({
      x: 320,
      y: 0,
      width: 1920,
      height: 1080,
    });
    expect(contentBox({ x: 100, y: 50, width: 3440, height: 1440 })).toEqual({
      x: 540,
      y: 50,
      width: 2560,
      height: 1440,
    });
  });

  test("keeps the three cards centred and in the same place relative to the height", () => {
    for (const [width, height] of [[1280, 720], [1920, 1080], [2560, 1080], [3440, 1440], [1920, 1200]]) {
      const viewport = { x: 0, y: 0, width, height };
      const [left, , rightCard] = CARD_NAME_REGIONS.map((region) =>
        physicalRectForNormalizedRegion(region, viewport),
      );

      const leftMargin = left.x;
      const rightMargin = width - (rightCard.x + rightCard.width);
      expect(Math.abs(leftMargin - rightMargin)).toBeLessThanOrEqual(2);
      expect(left.y).toBe(Math.round(0.347 * height));
    }

    const ultrawide = physicalRectForNormalizedRegion(CARD_NAME_REGIONS[0], {
      x: 0,
      y: 0,
      width: 2560,
      height: 1080,
    });
    const standard = physicalRectForNormalizedRegion(CARD_NAME_REGIONS[0], {
      x: 0,
      y: 0,
      width: 1920,
      height: 1080,
    });
    expect(ultrawide.x - standard.x).toBe(320);
    expect(ultrawide.width).toBe(standard.width);
  });

  test("places badge anchors inside the centred box on ultrawide", () => {
    const middle = cssPointFromNormalizedAnchor(
      BADGE_ANCHORS[1],
      { x: 0, y: 0, width: 3440, height: 1440 },
      1,
    );

    expect(middle).toEqual({ left: "1720px", top: "893px" });
  });
});
