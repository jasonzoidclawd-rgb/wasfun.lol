import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BadgeRow, MAX_FOLD, nextFold, overflowDrop } from "./BadgeRow";
import { badgeRow } from "./placement";

/** Runs the fitting to rest, as the layout effect does across renders: `heights[fold]` is the row's height at that fold. */
const settle = (heights: number[], room: number) => {
  let fold = 0;
  for (let step = 0; step < 10; step++) {
    const next = nextFold(fold, heights[fold], room);
    if (next === fold) return fold;
    fold = next;
  }
  throw new Error("never settled");
};

describe("nextFold", () => {
  it("keeps every line while the row fits", () => {
    expect(settle([150, 130, 110, 90, 80], 175)).toBe(0);
  });

  it("folds the least needed lines one level at a time until the row fits", () => {
    expect(settle([200, 185, 170, 150, 80], 175)).toBe(2);
  });

  it("stops at the grade and rates, which never fold, even if they still do not fit", () => {
    expect(settle([300, 280, 260, 240, 220], 175)).toBe(MAX_FOLD);
  });
});

describe("overflowDrop", () => {
  it("leaves the row on its line while it fits or can still fold", () => {
    expect(overflowDrop(MAX_FOLD, 170, 175)).toBe(0);
    expect(overflowDrop(2, 220, 175)).toBe(0);
  });

  it("lowers a fully folded row that is still too tall by exactly what sticks out above the window", () => {
    expect(overflowDrop(MAX_FOLD, 125.4, 115)).toBe(11);
  });
});

describe("BadgeRow", () => {
  it("places the strip on the line above the cards with one card-wide column per card, starting unfolded", () => {
    const markup = renderToStaticMarkup(
      <BadgeRow row={badgeRow({ width: 1920, height: 1080, pixelRatio: 1 })} fitKey="a">
        <span>x</span>
      </BadgeRow>,
    );
    expect(markup).toContain('class="badge-row"');
    expect(markup).toContain('data-fold="0"');
    expect(markup).toContain("left:408px");
    expect(markup).toContain("top:181px");
    expect(markup).toContain("grid-template-columns:repeat(3, 368px)");
    expect(markup).toContain("--badge-w:320px");
  });
});
