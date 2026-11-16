import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { buildCard } from "../model/buildCard";
import { parseBuilds } from "../model/builds";
import { panelRows, parseChampionStrength, teamRows, teamStrength, type ChampionCatalog } from "../model/champSelect";
import type { TeamComposition } from "../model/teamRoles";
import { parseTeammateRecords, teammateRows } from "../model/teammates";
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
      benchOrder={view.bench}
      team={teamRows(view, catalog)}
      teamSum={teamStrength(view, catalog)}
      own={view.own}
      build={null}
      icons={new Map([[120, "data:image/png;base64,AAAA"]])}
      nameOf={(id) => NAMES[id] ?? String(id)}
      locale="zh-TW"
      failure={null}
      {...over}
    />,
  );

describe("PanelView", () => {
  it("says which build sets went into the game's shop, and nothing before they did", () => {
    expect(html({ shopSets: ["輔助", "法術"] })).toContain("已加入商店裝備方案: 輔助 · 法術");
    expect(html()).not.toContain("cs-shop");
  });

  it("draws the player's champion and team as portraits framed in their tier, with the letter in the corner", () => {
    const markup = html();
    expect(markup).toContain('<img src="data:image/png;base64,AAAA" alt="Hecarim"');
    expect(markup).toMatch(/cs-portrait g-s small" title="Hecarim"/);
    expect(markup).toMatch(/cs-portrait g-b big" title="Garen"/);
    // No icon yet: the name's first letters on a plain tile.
    expect(markup).toContain('<span class="cs-initials">Ne</span>');
  });

  it("marks the client's bench slots in its order with tier and gap, ringing the one worth swapping to", () => {
    const markup = html();
    expect(markup.match(/class="cs-mark-bench/g)).toHaveLength(3);
    const order = [17, 4, 120].map((id) => markup.indexOf(`data-champion="${id}"`));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    // The leftmost slot starts 562 px into a 2048 px wide client.
    expect(markup).toMatch(/class="cs-mark-bench" style="left:27\.441%;top:1\.389%;width:3\.857%;height:6\.858%" data-champion="17"/);
    expect(markup.match(/cs-mark-bench best/g)).toHaveLength(1);
    expect(markup).toMatch(/cs-mark-bench best"[^>]*data-champion="4"><span class="cs-mark-tier g-splus">S\+/);
    // No bench card in the panel any more.
    expect(markup).not.toContain("cs-tile");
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
    expect(markup).not.toContain("cs-mark-bench best");
    expect(markup).toContain("(HTTP 429)");
    expect(markup.match(/class="cs-portrait none/g)?.length).toBe(1 + 3);
    expect(markup.match(/class="cs-mark-tier none">–/g)).toHaveLength(3);
  });

  it("lists the champion's top build by play style, each with its share, core, core win rate and the augments that build it", () => {
    const core = [{ id: "3078", name: "三相之力" }, { id: "3053", name: "史特拉克的挑戰護手" }, { id: "3065", name: "振奮盔甲" }];
    const markup = html({
      styles: [
        {
          key: "bruiser",
          name: "戰士",
          pr: 62.4,
          core,
          coreWr: 52.1,
          augments: [
            { slug: "heavy-hitter", name: "重擊者", wr: 51.3, why: "played" },
            { slug: "tank-engine", name: "坦克引擎", wr: 54.3, why: "best" },
          ],
        },
        { key: "tank", name: "坦克", pr: 30.1, core: [], coreWr: null, augments: [] },
      ],
      icons: new Map(),
      itemIcons: new Map([["3078", "data:image/png;base64,AAAA"]]),
    });
    expect(markup).toContain("各玩法熱門出裝");
    expect(markup.indexOf("戰士")).toBeLessThan(markup.indexOf("坦克 <span"));
    expect(markup).toContain("62.4%");
    expect(markup).toContain("52.1% WR");
    // The augments that build the style, after its core, with the champion's win rate with each.
    expect(markup.indexOf("三相之力")).toBeLessThan(markup.indexOf("重擊者"));
    expect(markup).toContain("增幅（勝率）");
    expect(markup).toMatch(/<span class="cs-key-aug played">重擊者 <span class="cs-style-pr">51.3%<\/span>/);
    // The best of the rest by win rate is marked (green).
    expect(markup).toContain('<span class="cs-key-aug best">坦克引擎');
    expect(markup.match(/class="cs-key-augs"/g)).toHaveLength(1);
    // The core's icons in buy order; an item without an icon is a tile with its initials.
    expect(markup).toContain('src="data:image/png;base64,AAAA"');
    expect(markup).toContain('<span class="bc-initials">史特</span>');
    // Every style keeps its three cells, so a style without a core still lines up.
    expect(markup.match(/class="cs-key-core"/g)).toHaveLength(2);
    expect(markup).not.toContain("最佳增幅裝置組合");
    expect(html()).not.toContain("各玩法熱門出裝");
  });

  it("draws the champion's build as a card under its portrait, items as tiles, nothing held before the game", () => {
    const builds = parseBuilds({
      families: [
        {
          key: "crit",
          wr: 48.6,
          pr: 77,
          names: { en: "Crit", "zh-TW": "暴擊" },
          cores: [
            {
              wr: 48.1,
              pr: 40.2,
              order: ["3031", "3508", "3036"],
              mostPlayed: true,
              boots: [{ item: "3006", wr: 49.1, pr: 55.3 }],
              starters: [{ items: ["1038"], wr: 48.3, pr: 60 }],
              later: [{ item: "3072", wr: 49.2, pr: 22 }],
            },
          ],
        },
      ],
      items: {
        "3031": { names: { en: "Infinity Edge", "zh-TW": "無盡之刃" }, cost: 3450, ids: [3031] },
        "3508": { names: { en: "Essence Reaver", "zh-TW": "精華掠奪者" }, cost: 2900, ids: [3508] },
        "3036": { names: { en: "Lord Dominik's Regards" }, cost: 3000, ids: [3036] },
        "3006": { names: { en: "Berserker's Greaves", "zh-TW": "狂戰士脛甲" }, cost: 1100, ids: [3006] },
        "1038": { names: { en: "B. F. Sword" }, cost: 1300, ids: [1038] },
        "3072": { names: { en: "Bloodthirster" }, cost: 3400, ids: [3072] },
      },
    });
    const markup = html({
      build: buildCard(builds, "zh-TW", null, null),
      itemIcons: new Map([["3031", "data:image/png;base64,BBBB"]]),
    });
    expect(markup).toContain("出裝 · 暴擊");
    expect(markup).toContain("48.1% WR");
    expect(markup).toContain('<img src="data:image/png;base64,BBBB" alt="無盡之刃"');
    expect(markup).toContain('<span class="bc-initials">精華</span>');
    expect(markup).toContain("狂戰士脛甲");
    expect(markup).not.toContain("bc-next");
    expect(markup).not.toContain("held");
    expect(html()).not.toContain("bc-core");
  });

  it("shows what the team's champions bring under its portraits, the measure it lacks called out", () => {
    const composition: TeamComposition = {
      lines: [
        { key: "front", vs: 25, lacking: false },
        { key: "damage", vs: 0, lacking: false },
        { key: "support", vs: -100, lacking: true },
        { key: "cc", vs: -6, lacking: false },
      ],
      mix: { physical: 64, magic: 21, true: 15 },
      known: 4,
      total: 5,
    };
    const markup = html({ composition });
    expect(markup.indexOf("cs-faces")).toBeLessThan(markup.indexOf("cs-roles"));
    expect(markup).toContain("承傷");
    expect(markup).toContain("+25%");
    expect(markup).toContain("\u2212100%");
    expect(markup.match(/cs-role lacking/g)).toHaveLength(1);
    expect(markup).toContain("偏少");
    expect(markup).toContain("物理 64% · 魔法 21% · 真實 15%");
    expect(markup).toContain("與一般隊伍相比・依英雄平均數據 (4/5)");
    // Champions only: no player's name, score or label anywhere.
    expect(html()).not.toContain("cs-roles");
  });

  it("marks each player's row in the client with label, score and last results, mine marked", () => {
    const games = (win: boolean, count: number) =>
      Array.from({ length: count }, () => ({
        championId: 86, win, durationSeconds: 1200, kills: 8, deaths: 6, assists: 12, damage: 40000, soaked: 90000, gold: 14000,
      }));
    const mates = teammateRows(
      parseTeammateRecords([
        { cellId: 0, championId: 86, isSelf: true, name: "Me#TW2", hidden: false, games: games(true, 6) },
        { cellId: 1, championId: 120, isSelf: false, name: "Alpha#TW2", hidden: false, games: games(false, 9) },
        { cellId: 2, championId: 999, isSelf: false, name: null, hidden: true, games: null },
      ]),
      null,
    );
    const markup = html({ mates });
    // The client shows the names; a player who hides theirs gets no mark.
    expect(markup.match(/class="cs-mark-mate( mine)?"/g)).toHaveLength(2);
    expect(markup).not.toContain("Alpha#TW2");
    expect(markup).toMatch(/class="cs-mark-mate mine" style="left:25\.000%;top:/);
    expect(markup).toMatch(/\d+\.\d 分・6 筆/);
    expect(markup).toContain('class="cs-mate-rank r0">大哥');
    expect(markup).toContain('class="cs-mate-rank r4">下等馬');
    expect(markup.match(/cs-mate-dots/g)).toHaveLength(2);
    // What the score rests on; no share or build line without the site's champion numbers.
    expect(markup).toContain('<span class="cs-mark-mate-detail">KDA 3.3</span></span>');
    expect(markup).toContain("只在本機顯示");
    // The panel keeps the team's average, without the per-player table.
    expect(markup).toContain("cs-team-line");
    expect(markup).not.toContain("cs-faces");
    expect(markup).not.toContain("cs-mates");
    // Without the marks (switch off), the portraits as before.
    expect(html()).toContain("cs-faces");
  });
});
