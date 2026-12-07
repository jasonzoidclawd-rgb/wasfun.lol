import { describe, expect, it } from "vitest";
import { badgePositions, badgeRow, MIN_BADGE_WIDTH } from "./placement";

const px = (value: string) => Number.parseInt(value, 10);

describe("badgePositions", () => {
  it("puts the three badges over the card centres of a 16:9 window (cards at 432-751, 800-1119, 1168-1487 of 1920)", () => {
    const positions = badgePositions({ width: 1920, height: 1080, pixelRatio: 1 });
    expect(positions.map((p) => px(p.left))).toEqual([592, 960, 1328]);
    expect(positions.every((p) => px(p.top) === 181)).toBe(true);
  });

  it("lands in the same place relative to the window at any display scaling", () => {
    const at100 = badgePositions({ width: 1920, height: 1080, pixelRatio: 1 });
    const at150 = badgePositions({ width: 1280, height: 720, pixelRatio: 1.5 });
    at100.forEach((point, index) => {
      expect(px(at150[index].left) / 1280).toBeCloseTo(px(point.left) / 1920, 2);
      expect(px(at150[index].top) / 720).toBeCloseTo(px(point.top) / 1080, 2);
    });
  });

  it("centres the cards in a 16:9 box on an ultrawide window", () => {
    const wide = badgePositions({ width: 2560, height: 1080, pixelRatio: 1 });
    const normal = badgePositions({ width: 1920, height: 1080, pixelRatio: 1 });
    wide.forEach((point, index) => {
      expect(px(point.left)).toBe(px(normal[index].left) + 320);
      expect(point.top).toBe(normal[index].top);
    });
  });

  it("keeps the middle badge on the middle of the window", () => {
    for (const [width, height] of [[1280, 720], [1920, 1080], [3440, 1440], [1600, 900]]) {
      const middle = badgePositions({ width, height, pixelRatio: 1 })[1];
      expect(px(middle.left)).toBe(Math.round(width / 2));
    }
  });
});

describe("badgePositions for a four-card offer", () => {
  it("puts the four badges over the card centres of the game's four-card layout (408, 776, 1144, 1512 of 1920)", () => {
    const positions = badgePositions({ width: 1920, height: 1080, pixelRatio: 1 }, 4);
    expect(positions.map((p) => px(p.left))).toEqual([408, 776, 1144, 1512]);
    expect(positions.every((p) => px(p.top) === 181)).toBe(true);
  });

  it("is symmetric about the screen's middle and keeps the three-card layout the default", () => {
    const four = badgePositions({ width: 1920, height: 1080, pixelRatio: 1 }, 4).map((p) => px(p.left));
    expect(four[0] + four[3]).toBe(1920);
    expect(four[1] + four[2]).toBe(1920);
    expect(badgePositions({ width: 1920, height: 1080, pixelRatio: 1 })).toEqual(
      badgePositions({ width: 1920, height: 1080, pixelRatio: 1 }, 3),
    );
  });
});

const SIZES: Array<[number, number, number]> = [
  [1920, 1080, 1],
  [1280, 720, 1],
  [1366, 768, 1],
  [1536, 864, 1],
  [1600, 900, 1],
  [2560, 1440, 1],
  [3840, 2160, 2],
  [1920, 1080, 1.25],
  [1920, 1080, 1.5],
  [2560, 1080, 1],
  [3440, 1440, 1],
];

describe("badgeRow", () => {
  it("lays one column per card on a 1920 x 1080 screen, each badge exactly as wide as its card", () => {
    expect(badgeRow({ width: 1920, height: 1080, pixelRatio: 1 })).toEqual({
      left: 408,
      top: 181,
      pitch: 368,
      width: 320,
      room: 175,
      columns: 3,
    });
  });

  it("centres every column on its card and keeps neighbours at least 8 px apart, at every size and count", () => {
    for (const [width, height, pixelRatio] of SIZES) {
      for (const count of [3, 4]) {
        const viewport = { width, height, pixelRatio };
        const row = badgeRow(viewport, count);
        const anchors = badgePositions(viewport, count).map((p) => px(p.left));
        expect(row.columns).toBe(count);
        anchors.forEach((x, i) => expect(Math.abs(row.left + row.pitch * (i + 0.5) - x)).toBeLessThanOrEqual(1));
        expect(row.width).toBeLessThanOrEqual(row.pitch - 8);
        expect(row.room).toBeGreaterThan(0);
        expect(row.room).toBeLessThan(row.top);
      }
    }
  });

  it("never draws a badge narrower than its figures need while the cards leave room for it", () => {
    for (const [width, height, pixelRatio] of SIZES) {
      const row = badgeRow({ width, height, pixelRatio });
      expect(row.width).toBeGreaterThanOrEqual(Math.min(MIN_BADGE_WIDTH, row.pitch - 8));
    }
    expect(badgeRow({ width: 1280, height: 720, pixelRatio: 1 }).width).toBe(MIN_BADGE_WIDTH);
  });

  it("is the same strip at any display scaling of the same game window", () => {
    expect(badgeRow({ width: 1280, height: 720, pixelRatio: 1.5 })).toEqual(
      badgeRow({ width: 1280, height: 720, pixelRatio: 1 }),
    );
  });

  it("follows the 16:9 box to the middle of an ultrawide window", () => {
    const wide = badgeRow({ width: 2560, height: 1080, pixelRatio: 1 });
    expect(wide).toEqual({ ...badgeRow({ width: 1920, height: 1080, pixelRatio: 1 }), left: 408 + 320 });
  });

  it("spans the four cards of a four-card offer at the same pitch and width", () => {
    expect(badgeRow({ width: 1920, height: 1080, pixelRatio: 1 }, 4)).toEqual({
      left: 224,
      top: 181,
      pitch: 368,
      width: 320,
      room: 175,
      columns: 4,
    });
  });
});
