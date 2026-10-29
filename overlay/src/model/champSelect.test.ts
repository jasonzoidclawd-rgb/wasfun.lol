import { describe, expect, it } from "vitest";
import { parseBuilds, type OverlayBuilds } from "./builds";
import {
  bestSwapId,
  buildPath,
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
    });
    expect(parseChampSelectView({ own: null, team: [], bench: [] })).toEqual({ own: null, team: [], bench: [] });
    expect(parseChampSelectView({})).toEqual({ own: null, team: [], bench: [] });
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

describe("buildPath", () => {
  const names = (en: string, zh?: string) => (zh ? { en, "zh-TW": zh } : { en });
  const row = (item: string, wr: number, pr: number) => ({ item, wr, pr });
  const builds = parseBuilds({
    families: [
      {
        key: "bruiser",
        wr: 47.4,
        pr: 7.8,
        names: names("Bruiser", "鬥士"),
        cores: [{ wr: 49.5, pr: 5.8, order: ["3078", "3004", "3031"], mostPlayed: true, boots: [], starters: [], later: [] }],
      },
      {
        key: "crit",
        wr: 48.6,
        pr: 77,
        names: names("Crit", "暴擊"),
        cores: [
          {
            wr: 49.6,
            pr: 10.8,
            order: ["3508", "3161", "3031"],
            mostPlayed: false,
            boots: [],
            starters: [],
            later: [],
          },
          {
            wr: 50.7,
            pr: 25.6,
            order: ["3508", "3031", "3036"],
            mostPlayed: true,
            boots: [row("0", 51, 30), row("3008", 52.9, 34.8)],
            starters: [{ items: ["2003", "3057"], wr: 53.4, pr: 20 }],
            later: [row("3146", 59.2, 5), row("6696", 58.8, 5), row("3036", 55, 5), row("3003", 50, 5)],
          },
        ],
      },
    ],
    items: {
      "3508": { names: names("Essence Reaver", "夜之末日"), ids: [3508] },
      "3031": { names: names("Infinity Edge", "無盡之刃"), ids: [3031] },
      "3036": { names: names("Lord Dominik's Regards"), ids: [3036] },
      "3008": { names: names("Boots of Swiftness"), ids: [3008] },
      "2003": { names: names("Health Potion"), ids: [2003] },
      "3057": { names: names("Sheen"), ids: [3057] },
      "3146": { names: names("Hextech Gunblade"), ids: [3146] },
      "6696": { names: names("Axiom Arc"), ids: [6696] },
      "3003": { names: names("Archangel's Staff"), ids: [3003] },
    },
  }) as OverlayBuilds;

  it("lists the most played family's most played core in buy order, with start, boots and what follows", () => {
    expect(buildPath(builds, "en-US")).toEqual({
      name: "Crit",
      wr: 50.7,
      start: ["Health Potion", "Sheen"],
      boots: "Boots of Swiftness",
      core: ["Essence Reaver", "Infinity Edge", "Lord Dominik's Regards"],
      later: ["3146", "6696", "3036"].map((id) => builds.items[id]?.names.en ?? id),
    });
  });

  it("names things in the client's language where the site has it, English otherwise", () => {
    const path = buildPath(builds, "zh-TW")!;
    expect(path.name).toBe("暴擊");
    expect(path.core).toEqual(["夜之末日", "無盡之刃", "Lord Dominik's Regards"]);
    expect(buildPath(builds, "de-DE")!.name).toBe("Crit");
  });

  it("is null without builds", () => {
    expect(buildPath(null, "en")).toBeNull();
  });
});
