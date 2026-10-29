import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { panelRows, parseChampionStrength, teamRows, teamStrength, type ChampionCatalog } from "../model/champSelect";
import { PanelView, type PanelViewProps } from "./ChampSelectPanel";

const catalog = parseChampionStrength({
  champions: [
    { id: 4, slug: "twistedfate", tier: "S+", rank: 2, wr: 57.2, pr: 10.8 },
    { id: 86, slug: "garen", tier: "B", rank: 90, wr: 49.9, pr: 3.1 },
    { id: 120, slug: "hecarim", tier: "S", rank: 14, wr: 54.3, pr: 11 },
    { id: 17, slug: "teemo", tier: "C", rank: 160, wr: 46.5, pr: null },
  ],
}) as ChampionCatalog;

const NAMES: Record<number, string> = { 4: "Twisted Fate", 86: "Garen", 120: "Hecarim", 17: "Teemo", 999: "Newcomer" };
const view = { own: 86, team: [86, 120, 999], bench: [17, 4, 120] };

const html = (over: Partial<PanelViewProps> = {}) =>
  renderToStaticMarkup(
    <PanelView
      rows={panelRows(view, catalog)}
      team={teamRows(view, catalog)}
      teamSum={teamStrength(view, catalog)}
      own={view.own}
      build={null}
      icons={new Map([[4, "data:image/png;base64,AAAA"]])}
      nameOf={(id) => NAMES[id] ?? String(id)}
      locale="zh-TW"
      failure={null}
      {...over}
    />,
  );

describe("PanelView", () => {
  it("draws every champion as a portrait framed in its tier, with the letter in the corner", () => {
    const markup = html();
    expect(markup).toContain('<img src="data:image/png;base64,AAAA" alt="Twisted Fate"');
    expect(markup).toMatch(/cs-portrait g-splus[^"]*" title="Twisted Fate"/);
    expect(markup).toMatch(/cs-portrait g-b big" title="Garen"/);
    // No icon yet: the name's first letters on a plain tile.
    expect(markup).toContain('<span class="cs-initials">Te</span>');
  });

  it("lists the bench strongest first with each win rate, and lights up the one worth swapping to", () => {
    const markup = html();
    const order = ["Twisted Fate", "Hecarim", "Teemo"].map((name) => markup.indexOf(`title="${name}"><`));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(markup.match(/cs-tile best/g)).toHaveLength(1);
    expect(markup).toMatch(/cs-tile best"><span class="cs-portrait g-splus/);
    expect(markup).toContain("57.2%");
  });

  it("shows the team in pick order, the player's own ringed, and the team's average", () => {
    const markup = html();
    expect(markup).toMatch(/cs-portrait g-b small mine" title="Garen"/);
    expect(markup).toMatch(/cs-portrait none small" title="Newcomer"/);
    expect(markup).toContain("52.1%");
  });

  it("still draws the portraits when the site's numbers could not be fetched", () => {
    const markup = html({
      rows: panelRows(view, null),
      team: teamRows(view, null),
      teamSum: null,
      failure: "HTTP 429",
    });
    expect(markup).not.toContain("cs-tile best");
    expect(markup).toContain("(HTTP 429)");
    expect(markup.match(/class="cs-portrait none/g)?.length).toBe(1 + 3 + 3);
  });
});
