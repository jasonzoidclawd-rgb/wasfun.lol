import { describe, expect, it } from "vitest";
import { badgePositions } from "./placement";

const px = (value: string) => Number.parseInt(value, 10);

describe("badgePositions", () => {
  it("puts the three badges at the card anchors of a 16:9 window", () => {
    const positions = badgePositions({ width: 1920, height: 1080, pixelRatio: 1 });
    expect(positions.map((p) => px(p.left))).toEqual([586, 960, 1334]);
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
