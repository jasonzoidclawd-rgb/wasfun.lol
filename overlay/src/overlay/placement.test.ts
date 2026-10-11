import { describe, expect, it } from "vitest";
import { badgePositions } from "./placement";

const px = (value: string) => Number.parseInt(value, 10);

describe("badgePositions", () => {
  it("puts the three badges at the card anchors of a 16:9 window", () => {
    const positions = badgePositions({ width: 1920, height: 1080, pixelRatio: 1 });
    expect(positions.map((p) => px(p.left))).toEqual([586, 960, 1334]);
    expect(positions.every((p) => px(p.top) === 670)).toBe(true);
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
