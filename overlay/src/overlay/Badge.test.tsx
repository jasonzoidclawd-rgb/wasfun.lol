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
  prChange: null,
  ...over,
});
/** A card with no round-2 figures, so the badge shows the all-picks rates the moves are measured on. */
const allPicks = (over: Partial<AugmentRate> = {}) => rate({ picks: {}, prPicks: {}, ...over });

const html = (props: Partial<Parameters<typeof Badge>[0]> = {}) =>
  renderToStaticMarkup(
    <Badge tier="A" rate={rate()} reroll={null} pick={2} column={1} {...props} />,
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
    expect(markup).toContain('>PR</span> <span class="stat-value">11.5%');
  });

  it("leaves the pick rate out when the site has none", () => {
    expect(html({ rate: rate({ prPicks: {}, pr: null }) })).not.toContain("PR");
  });

  it("draws no change arrow without a comparable release", () => {
    expect(html()).not.toContain("stat-change");
  });

  it("never puts the all-picks move beside a round's number", () => {
    // wrChange / prChange are all-picks moves; 第2輪 54.1% / 9.4% are round 2's own.
    expect(html({ rate: rate({ wrChange: 1.2, prChange: 0.4 }) })).not.toContain("stat-change");
    // The pick rate falls back to all picks while the win rate stays round 2's: only the pick rate gets its arrow.
    const mixed = html({ rate: rate({ prPicks: {}, wrChange: 1.2, prChange: 0.4 }) });
    expect(mixed.match(/stat-change/g)).toHaveLength(1);
    expect(mixed).toMatch(/PR<\/span> <span class="stat-value">11\.5%<span class="chg up stat-change">/);
  });

  it("shows the win rate's move next to the win rate, coloured when it is big enough to read", () => {
    const up = html({ rate: allPicks({ wrChange: 1.2 }) });
    expect(up).toMatch(/chg up stat-change/);
    expect(up).toContain(">1.2<");
    expect(html({ rate: allPicks({ wrChange: -0.6 }) })).toMatch(/chg down stat-change/);
    expect(html({ rate: allPicks({ wrChange: -0.6 }) })).not.toContain("quiet");
  });

  it("greys a small move instead of hiding it", () => {
    const small = html({ rate: allPicks({ wrChange: 0.3 }) });
    expect(small).toMatch(/chg up quiet stat-change/);
    expect(small).toContain(">0.3<");
    expect(html({ rate: allPicks({ wrChange: -0.4 }) })).toMatch(/chg down quiet stat-change/);
    expect(html({ rate: allPicks({ wrChange: 0.02 }) })).toMatch(/chg flat quiet stat-change/);
  });

  it("shows the pick rate's move next to the pick rate, with its own bar for what is small", () => {
    const markup = html({ rate: allPicks({ prChange: 0.4 }) });
    expect(markup).toMatch(/PR<\/span> <span class="stat-value">11\.5%<span class="chg up stat-change">/);
    expect(markup).not.toContain("quiet");
    expect(html({ rate: allPicks({ prChange: -0.04 }) })).toMatch(/chg flat quiet stat-change/);
    // Rounds to 0.1, as the number beside the arrow reads, yet is under the 0.1 line, so grey.
    expect(html({ rate: allPicks({ prChange: -0.06 }) })).toMatch(/chg down quiet stat-change/);
    expect(html({ rate: allPicks({ prChange: -0.1 }) })).toMatch(/chg down stat-change/);
  });

  it("shows both moves side by side", () => {
    const markup = html({ rate: allPicks({ wrChange: -1.1, prChange: 2.3 }) });
    expect(markup.match(/stat-change/g)).toHaveLength(2);
    expect(markup).toMatch(/chg down stat-change/);
    expect(markup).toMatch(/chg up stat-change/);
  });

  it("leaves the pick rate's arrow off when the pick rate is not shown", () => {
    const markup = html({ rate: rate({ prPicks: {}, pr: null, prChange: 1 }) });
    expect(markup).not.toContain("stat-change");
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

  it("says a card with no grade is new this patch, only when told so", () => {
    const fresh = html({ tier: null, rate: null, fresh: true });
    expect(fresh).toContain("本版本新增，尚無數據");
    expect(fresh).not.toContain("收集中");
    expect(html({ tier: null, rate: null })).not.toContain("本版本新增");
    // A graded card is never labelled "no data".
    expect(html({ fresh: true })).not.toContain("本版本新增");
  });

  it("names the partner a card pairs with, and how the pair compares with the other pairs", () => {
    const markup = html({ combo: { partner: "轟鳴低音", vs: 1.8 } });
    expect(markup).toContain("組合");
    expect(markup).toContain("＋轟鳴低音");
    expect(markup).toMatch(/chg up stat-change/);
    expect(markup).toContain(">1.8<");
    // The pair's own win rate is never put beside the card's.
    expect(markup).not.toContain("70.9");
    expect(html()).not.toContain("組合");
  });

  it("shows the pair line on a card without rates", () => {
    const markup = html({ rate: null, combo: { partner: "轟鳴低音", vs: null } });
    expect(markup).toContain("＋轟鳴低音");
    expect(markup).not.toContain("WR");
    expect(markup).not.toContain("stat-change");
  });

  it("names the champion's items the card's augment pays off, on a card with or without rates", () => {
    const markup = html({ items: ["冰霜之心", "冥火之擁"] });
    expect(markup).toContain("出裝");
    expect(markup).toContain("冰霜之心・冥火之擁");
    expect(html({ rate: null, items: ["冰霜之心"] })).toContain("冰霜之心");
    expect(html({ items: [] })).not.toContain("出裝");
  });

  const direction = (over: Record<string, unknown> = {}) => ({
    key: "crit",
    name: "暴擊",
    same: null,
    share: 71.2,
    usual: 62.4,
    core: [
      { id: "3031", name: "無盡之刃", icon: "data:image/png;base64,AA" },
      { id: "3508", name: "斬星之刃", icon: null },
    ],
    partners: ["終極型態", "雙刀流"],
    ordered: true,
    ...over,
  });

  it("names the card's play direction, marked when it stays on or leaves the player's", () => {
    const first = html({ direction: direction() });
    expect(first).toContain("方向");
    expect(first).toContain("暴擊");
    expect(first).not.toContain("direction-mark");
    const same = html({ direction: direction({ same: true }) });
    expect(same).toContain("stat direction same");
    expect(same).toContain("同手上");
    const other = html({ rate: null, direction: direction({ key: "tank", name: "坦克", same: false }) });
    expect(other).toContain("stat direction other");
    expect(other).toContain("換方向");
    expect(html()).not.toContain("方向");
  });

  it("makes the case in shares of games, never a win rate, and leaves out an unknown usual share", () => {
    expect(html({ rate: null, direction: direction() })).toContain("拿它的 71.2% 這樣出・平常 62.4%");
    const noUsual = html({ rate: null, direction: direction({ usual: null }) });
    expect(noUsual).toContain("拿它的 71.2% 這樣出<");
    expect(noUsual).not.toContain("平常");
    expect(html({ rate: null, direction: direction() })).not.toContain("WR");
  });

  it("draws the direction's core as icons, initials when the client has none, and names it", () => {
    const markup = html({ direction: direction() });
    expect(markup).toContain('src="data:image/png;base64,AA"');
    expect(markup).toContain(">斬星<");
    expect(markup).toContain("無盡之刃 › 斬星之刃");
    // A play route's core has no buy order, so it is not drawn as one.
    expect(html({ direction: direction({ ordered: false }) })).toContain("無盡之刃 + 斬星之刃");
  });

  it("names the other augments leading the same way, and nothing when there are none", () => {
    expect(html({ direction: direction() })).toContain("同路</span> <span class=\"direction-partner-names\">終極型態・雙刀流");
    expect(html({ direction: direction({ partners: [] }) })).not.toContain("同路");
  });

  it("lets the direction's core stand in for the items line, so a card never suggests two builds", () => {
    expect(html({ items: ["冰霜之心"], direction: direction() })).not.toContain("冰霜之心");
    expect(html({ items: ["冰霜之心"], direction: direction({ core: [] }) })).toContain("冰霜之心");
  });

  it("puts the reroll line first under the rates, across the whole badge, and keeps it when the rest folds", () => {
    const markup = html({ reroll: { up: 0.18, poolSize: 34, best: 1 }, direction: direction() });
    expect(markup).toMatch(/<div class="badge-stats badge-body has-reroll"><span class="stat reroll">/);
    expect(markup.indexOf("stat reroll")).toBeLessThan(markup.indexOf("direction-name"));
    // Without rates there is nothing for the reroll to beat, so no line and no body for it.
    expect(html({ rate: null, reroll: { up: 0.18, poolSize: 34, best: 1 } })).not.toContain("badge-body");
  });

  it("lets a round's rate label break only before the metric", () => {
    vi.stubGlobal("navigator", { language: "es-ES" });
    expect(html()).toContain(">Elección\u00a02 WR</span>");
    expect(html()).toContain(">Elección\u00a02 PR</span>");
  });

  it("draws what most of a card's games built on one line with its title, with no name, mark or partners", () => {
    const markup = html({
      direction: direction({ most: true, name: "", same: null, share: 80.6, usual: 77.4, partners: [], ordered: false }),
    });
    expect(markup).toContain(">多數出裝<");
    expect(markup).toContain("拿它的 80.6% 這樣出・平常 77.4%");
    // Title and items share the line that stays when the row folds (overlay.css), and the items are not drawn twice.
    expect(markup).toMatch(/class="stat direction-core most"><span class="stat-label">多數出裝<\/span>.*無盡之刃 \+ 斬星之刃/);
    expect(markup.match(/direction-core-names/g)).toHaveLength(1);
    expect(markup).not.toContain("方向");
    expect(markup).not.toContain("direction-mark");
    expect(markup).not.toContain("同路");
  });
});
