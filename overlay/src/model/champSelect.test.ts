import { describe, expect, it } from "vitest";
import {
  bestSwapId,
  panelRows,
  parseChampSelectView,
  parseChampionStrength,
  teamRows,
  teamStrength,
  type ChampionCatalog,
} from "./champSelect";

const catalog = parseChampionStrength({
  patch: "26.21",
  champions: [
    { id: 4, slug: "twistedfate", tier: "S+", rank: 2, wr: 57.2, pr: 10.8 },
    { id: 86, slug: "garen", tier: "B", rank: 90, wr: 49.9, pr: 3.1 },
    { id: 120, slug: "hecarim", tier: "S", rank: 14, wr: 54.3, pr: 11 },
    { id: 17, slug: "teemo", tier: "C", rank: 160, wr: 46.5, pr: null },
    { id: 55, slug: "katarina", tier: "A", rank: 40, wr: null, pr: null },
  ],
}) as ChampionCatalog;

describe("parseChampSelectView", () => {
  it("keeps the champion ids and drops anything else", () => {
    expect(parseChampSelectView({ own: 86, team: [4, 86, 0, "x", 1.5], bench: [120, -1, null] })).toEqual({
      own: 86,
      team: [4, 86],
      bench: [120],
      shopSets: [],
    });
    expect(parseChampSelectView({ own: null, team: [], bench: [] })).toEqual({ own: null, team: [], bench: [], shopSets: [] });
    expect(parseChampSelectView({})).toEqual({ own: null, team: [], bench: [], shopSets: [] });
  });

  it("keeps the names of the build sets put into the shop", () => {
    expect(parseChampSelectView({ own: 902, team: [902], bench: [], shopSets: ["輔助", "", 3, "法術"] })?.shopSets).toEqual([
      "輔助",
      "法術",
    ]);
    expect(parseChampSelectView({ own: 902, team: [902], bench: [], shopSets: "輔助" })?.shopSets).toEqual([]);
  });

  it("is null when the app has no view", () => {
    expect(parseChampSelectView(null)).toBeNull();
    expect(parseChampSelectView("no")).toBeNull();
  });
});

describe("parseChampionStrength", () => {
  it("reads the rows with an id, a slug and a tier letter, and nulls a bad number", () => {
    expect(catalog.patch).toBe("26.21");
    expect(catalog.byId.size).toBe(5);
    expect(catalog.byId.get(120)).toEqual({ id: 120, slug: "hecarim", tier: "S", rank: 14, wr: 54.3, pr: 11 });
    expect(catalog.byId.get(55)?.wr).toBeNull();
    const odd = parseChampionStrength({
      champions: [
        { id: 1, slug: "a", tier: "D", wr: 50 },
        { id: "2", slug: "b", tier: "A", wr: 50 },
        { id: 3, slug: "c", tier: "A", wr: 150, pr: "9", rank: 1.5 },
      ],
    })!;
    expect([...odd.byId.keys()]).toEqual([3]);
    expect(odd.byId.get(3)).toMatchObject({ wr: null, pr: null, rank: null });
    expect(odd.patch).toBeNull();
  });

  it("is null without a usable catalog", () => {
    expect(parseChampionStrength(null)).toBeNull();
    expect(parseChampionStrength({ champions: "no" })).toBeNull();
    expect(parseChampionStrength({ champions: [] })).toBeNull();
  });
});

describe("panelRows", () => {
  const view = { own: 86, team: [], bench: [17, 4, 999, 120] };

  it("sets the bench against the own champion, strongest first, unknown last", () => {
    const rows = panelRows(view, catalog);
    expect(rows.own).toMatchObject({ id: 86, gap: null });
    expect(rows.bench.map((row) => row.id)).toEqual([4, 120, 17, 999]);
    expect(rows.bench.map((row) => row.gap)).toEqual([7.3, 4.4, -3.4, null]);
    expect(rows.bench[3].strength).toBeNull();
  });

  it("has no gap without a number for the own champion", () => {
    const rows = panelRows({ ...view, own: 55 }, catalog);
    expect(rows.bench.every((row) => row.gap === null)).toBe(true);
    expect(panelRows({ ...view, own: null }, catalog).own).toBeNull();
  });

  it("keeps the client's order among equal win rates and still lists the bench with no catalog", () => {
    const equal = parseChampionStrength({
      champions: [
        { id: 1, slug: "a", tier: "A", wr: 51 },
        { id: 2, slug: "b", tier: "A", wr: 51 },
      ],
    });
    expect(panelRows({ own: null, team: [], bench: [2, 1] }, equal).bench.map((row) => row.id)).toEqual([2, 1]);
    const none = panelRows(view, null);
    expect(none.bench.map((row) => row.id)).toEqual([17, 4, 999, 120]);
    expect(none.own).toMatchObject({ strength: null });
  });
});

describe("teamRows", () => {
  it("lists the team in pick order with each champion's numbers, own champion included", () => {
    const rows = teamRows({ own: 86, team: [4, 86, 999], bench: [] }, catalog);
    expect(rows.map((row) => [row.id, row.strength?.tier ?? null, row.gap])).toEqual([
      [4, "S+", null],
      [86, "B", null],
      [999, null, null],
    ]);
    expect(teamRows({ own: 4, team: [4], bench: [] }, null)[0].strength).toBeNull();
  });
});

describe("bestSwapId", () => {
  const bench = panelRows({ own: 86, team: [], bench: [17, 4, 120] }, catalog).bench;

  it("is the strongest bench champion when it beats the player's own by a notable margin", () => {
    expect(bestSwapId(bench, 0.5)).toBe(4);
  });

  it("is null when the best on the bench is not notably stronger, or nothing is known", () => {
    expect(bestSwapId(bench, 8)).toBeNull();
    expect(bestSwapId(panelRows({ own: 4, team: [], bench: [86, 17] }, catalog).bench, 0.5)).toBeNull();
    expect(bestSwapId(panelRows({ own: 55, team: [], bench: [4] }, catalog).bench, 0.5)).toBeNull();
    expect(bestSwapId([], 0.5)).toBeNull();
  });
});

describe("teamStrength", () => {
  it("averages the allies' win rates and sets it against an even 50%", () => {
    const team = teamStrength({ own: 86, team: [4, 86, 120], bench: [] }, catalog)!;
    expect(team).toEqual({ average: 53.8, edge: 3.8, known: 3, total: 3 });
  });

  it("counts only the champions it has a number for, and says how many", () => {
    const team = teamStrength({ own: 17, team: [17, 55, 999], bench: [] }, catalog)!;
    expect(team).toEqual({ average: 46.5, edge: -3.5, known: 1, total: 3 });
  });

  it("is null when no ally has a number", () => {
    expect(teamStrength({ own: 55, team: [55], bench: [] }, catalog)).toBeNull();
    expect(teamStrength({ own: null, team: [], bench: [] }, catalog)).toBeNull();
    expect(teamStrength({ own: 4, team: [4], bench: [] }, null)).toBeNull();
  });
});
