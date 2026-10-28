import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AugmentRate } from "../model/reroll";
import { Badge } from "./Badge";

const rate = (over: Partial<AugmentRate> = {}): AugmentRate => ({
  wr: 52.3,
  pr: 11.5,
  rarity: "gold",
  picks: { "2": 54.1 },
  prPicks: { "2": 9.4 },
  wrChange: null,
  ...over,
});

const html = (props: Partial<Parameters<typeof Badge>[0]> = {}) =>
  renderToStaticMarkup(
    <Badge tier="A" rate={rate()} reroll={null} pick={2} position={{ left: "10px", top: "20px" }} {...props} />,
  );

beforeEach(() => vi.stubGlobal("navigator", { language: "zh-TW" }));
afterEach(() => vi.unstubAllGlobals());

describe("Badge", () => {
  it("shows the pick's win rate and pick rate under the tier", () => {
    const markup = html();
    expect(markup).toContain("第2輪 WR");
    expect(markup).toContain("54.1%");
    expect(markup).toContain("第2輪 PR");
    expect(markup).toContain("9.4%");
  });

  it("falls back to the overall pick rate, labelled plainly", () => {
    const markup = html({ rate: rate({ prPicks: {} }) });
    expect(markup).toContain(">PR</span> 11.5%");
  });

  it("leaves the pick rate out when the site has none", () => {
    expect(html({ rate: rate({ prPicks: {}, pr: null }) })).not.toContain("PR");
  });

  it("draws the change arrow only when the win rate moved", () => {
    expect(html()).not.toContain("badge-trend");
    const up = html({ rate: rate({ wrChange: 1.2 }) });
    expect(up).toMatch(/chg up badge-trend/);
    expect(up).toContain(">1.2<");
    expect(html({ rate: rate({ wrChange: -0.6 }) })).toMatch(/chg down badge-trend/);
  });

  it("has no reroll effects unless a card was just swapped in", () => {
    const plain = html();
    expect(plain).not.toContain("swapped");
    expect(plain).not.toContain("badge-swap");
    expect(plain).not.toContain("flash");
  });

  it("rolls the old letter out and says which way a swapped card moved", () => {
    const markup = html({ swap: { fromTier: "B", change: { direction: "up", points: 2.1 } } });
    expect(markup).toContain("badge g-a swapped");
    expect(markup).toContain("badge-tier badge-tier-old");
    expect(markup).toContain(">B<");
    expect(markup).toMatch(/chg up badge-swap-change/);
    expect(markup).toContain(">2.1<");
    expect(markup).toContain("較上一張");
    expect(markup).toContain('class="flash"');
  });

  it("still pops without a chip when the cards cannot be compared", () => {
    const markup = html({ swap: { fromTier: null, change: null } });
    expect(markup).toContain("swapped");
    expect(markup).not.toContain("badge-swap");
    expect(markup).not.toContain("badge-tier-old");
  });

  it("leaves the number off a chip that only knows the direction", () => {
    const markup = html({ swap: { fromTier: "B", change: { direction: "down", points: null } } });
    expect(markup).toMatch(/chg down badge-swap-change/);
    expect(markup).not.toContain('class="points"');
  });

  it("keeps the grey collecting frame for a card with no grade", () => {
    const markup = html({ tier: null, rate: null });
    expect(markup).toContain("收集中");
    expect(markup).not.toContain("swapped");
  });
});
