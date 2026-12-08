import { describe, expect, it } from "vitest";
import { parseBuilds, type OverlayBuilds } from "./builds";
import { cardDirection, heldDirection } from "./direction";

const core = (order: string[], mostPlayed: boolean) => ({ wr: 50, pr: 50, order, mostPlayed, boots: [], starters: [], later: [] });
const CRIT = { en: "Crit", "zh-TW": "暴擊" };
const TANK = { en: "Tank", "zh-TW": "坦克" };
const family = (key: string, names: Record<string, string>, pr: number, cores = [core(["3031", "3508", "3036"], true)]) => ({
  key,
  wr: 50,
  pr,
  names,
  cores,
});
const builds = parseBuilds({
  families: [family("crit", CRIT, 62.4), family("tank", TANK, 21.7)],
  augments: {
    "final-form": family("crit", CRIT, 71.2),
    "mind-to-matter": family("tank", TANK, 68.9, [core(["3083", "3075", "3065"], false), core(["3068", "3075", "3065"], true)]),
    "big-brain": family("tank", TANK, 55),
    "goliath": family("tank", TANK, 80.1),
    "slap-around": family("tank", TANK, 49),
    "apex-inventor": family("ap", { en: "AP" }, 40),
  },
  items: {},
}) as OverlayBuilds;

describe("heldDirection", () => {
  it("is the build of the latest taken augment that has one, as the shop switch puts first", () => {
    expect(heldDirection(builds, ["final-form", "mind-to-matter"])).toBe("tank");
    expect(heldDirection(builds, ["mind-to-matter", "final-form"])).toBe("crit");
    expect(heldDirection(builds, ["final-form", "no-build-known"])).toBe("crit");
  });

  it("is null before any taken augment has a build, or without builds", () => {
    expect(heldDirection(builds, [])).toBeNull();
    expect(heldDirection(builds, ["no-build-known"])).toBeNull();
    expect(heldDirection(null, ["final-form"])).toBeNull();
  });
});

describe("cardDirection", () => {
  it("names the build the games holding the offered augment made, in the player's language", () => {
    expect(cardDirection(builds, "final-form", null, "zh-TW")).toMatchObject({ key: "crit", name: "暴擊", same: null });
    expect(cardDirection(builds, "final-form", null, "en-US")?.name).toBe("Crit");
    expect(cardDirection(builds, "mind-to-matter", null, "de-DE")?.name).toBe("Tank");
  });

  it("makes the case with shares of games: with the augment against the champion's usual", () => {
    expect(cardDirection(builds, "mind-to-matter", null, "zh-TW")).toMatchObject({ share: 68.9, usual: 21.7 });
    // A direction the champion's own builds do not list has no usual share, not a zero.
    expect(cardDirection(builds, "apex-inventor", null, "zh-TW")).toMatchObject({ share: 40, usual: null });
  });

  it("carries the direction's most built core with the augment, not its first listed", () => {
    expect(cardDirection(builds, "mind-to-matter", null, "zh-TW")?.core).toEqual(["3068", "3075", "3065"]);
  });

  it("names the champion's other augments leading the same way, most taken first, skipping taken and offered ones", () => {
    const rates = { "big-brain": 4.1, goliath: 9.3, "slap-around": 6 };
    expect(cardDirection(builds, "mind-to-matter", null, "zh-TW", rates)?.partners).toEqual(["goliath", "slap-around"]);
    expect(cardDirection(builds, "mind-to-matter", null, "zh-TW", rates, new Set(["goliath"]))?.partners).toEqual([
      "slap-around",
      "big-brain",
    ]);
    expect(cardDirection(builds, "final-form", null, "zh-TW", rates)?.partners).toEqual([]);
  });

  it("says whether the card stays on the direction the taken augments are on", () => {
    expect(cardDirection(builds, "big-brain", "tank", "zh-TW")?.same).toBe(true);
    expect(cardDirection(builds, "final-form", "tank", "zh-TW")?.same).toBe(false);
  });

  it("is null for an augment the builds carry no build for: a gap, never a guess", () => {
    expect(cardDirection(builds, "no-build-known", "tank", "zh-TW")).toBeNull();
    expect(cardDirection(null, "final-form", null, "zh-TW")).toBeNull();
  });
});

describe("directions from the champion's play routes", () => {
  // Miss Fortune 26.23 in shape: ARAMKit's build for every augment is AP, the routes tell crit from AP.
  const routed = parseBuilds({
    families: [family("ap", { en: "AP", "zh-TW": "法術" }, 85)],
    augments: {
      "big-shot": family("ap", { en: "AP" }, 70),
      eureka: family("ap", { en: "AP" }, 90),
      "only-aramkit": family("ap", { en: "AP" }, 60),
    },
    routes: {
      patch: "26.23",
      list: [
        { id: 1, key: "crit", names: { en: "Crit", "zh-TW": "暴擊" }, pr: 44.6, core: ["3031", "6676", "3036", "3072"] },
        { id: 2, key: "ap", names: { en: "AP", "zh-TW": "法術" }, pr: 38.2, core: ["6653", "2503"] },
      ],
      augments: {
        "big-shot": { route: 1, pr: 74.9 },
        "soul-siphon": { route: 1, pr: 71.6 },
        "lil-extra-help": { route: 1, pr: 75.8 },
        eureka: { route: 2, pr: 90.5 },
        // A route the answer does not list is dropped.
        ghost: { route: 9, pr: 80 },
      },
    },
    items: {},
  }) as OverlayBuilds;

  it("parses only well-formed routes, and none from older answers", () => {
    expect(routed.routes?.list.map((route) => route.id)).toEqual([1, 2]);
    expect(routed.routes?.augments.ghost).toBeUndefined();
    expect(builds.routes).toBeNull();
  });

  it("names the route the augment's games lean to, with its share against the route's usual, the core unordered", () => {
    expect(cardDirection(routed, "big-shot", null, "zh-TW")).toMatchObject({
      key: "route:1",
      name: "暴擊",
      share: 74.9,
      usual: 44.6,
      core: ["3031", "6676", "3036", "3072"],
      ordered: false,
    });
    expect(cardDirection(builds, "final-form", null, "zh-TW")?.ordered).toBe(true);
  });

  it("takes routes alone: an augment they do not assign has no direction, even with an ARAMKit build", () => {
    expect(cardDirection(routed, "only-aramkit", null, "zh-TW")).toBeNull();
    expect(heldDirection(routed, ["eureka", "only-aramkit"])).toBe("route:2");
  });

  it("marks same or other against the taken augments' route, and names partners on the same route", () => {
    const held = heldDirection(routed, ["big-shot"]);
    expect(held).toBe("route:1");
    expect(cardDirection(routed, "lil-extra-help", held, "en-US")?.same).toBe(true);
    expect(cardDirection(routed, "eureka", held, "en-US")?.same).toBe(false);
    const rates = { "soul-siphon": 12, "lil-extra-help": 3 };
    expect(cardDirection(routed, "big-shot", null, "en-US", rates)?.partners).toEqual(["soul-siphon", "lil-extra-help"]);
  });
});

describe("what most of a card's games built, for a card with no direction", () => {
  // Xerath 26.23 in shape: Jeweled Gauntlet leans nowhere, but 558 of its 692 games built the main route.
  const most = { core: ["6655", "4645", "3089"], pr: 80.6, usual: 77.4 };
  const xerath = parseBuilds({
    families: [family("ap", { en: "AP", "zh-TW": "法術" }, 85)],
    augments: { "only-aramkit": family("ap", { en: "AP" }, 60) },
    routes: {
      patch: "26.23",
      list: [
        { id: 1, key: "ap", names: { en: "AP", "zh-TW": "法術・盧登的回音" }, pr: 77.4, core: ["6655", "4645", "3089"] },
        { id: 2, key: "ap", names: { en: "AP", "zh-TW": "法術・黑焰火炬" }, pr: 7.2, core: ["2503", "6653"] },
      ],
      augments: { "infinite-recursion": { route: 2, pr: 9.9 } },
    },
    mostBuilt: {
      "jeweled-gauntlet": most,
      "only-aramkit": most,
      "infinite-recursion": { core: ["6655", "4645", "3089"], pr: 73.6, usual: 77.4 },
      // Malformed entries are dropped.
      broken: { core: ["6655"], pr: 50, usual: 40 },
      "no-share": { core: ["6655", "4645"], usual: 40 },
    },
    items: {},
  }) as OverlayBuilds;

  it("shows the route most of its games built, with both shares, marked as no lean, with no mark and no partners", () => {
    expect(cardDirection(xerath, "jeweled-gauntlet", "route:1", "zh-TW", { "only-aramkit": 9 })).toEqual({
      key: "most",
      name: "",
      same: null,
      share: 80.6,
      usual: 77.4,
      core: ["6655", "4645", "3089"],
      ordered: false,
      partners: [],
      most: true,
    });
  });

  it("never stands in for a direction: a card that leans keeps its direction", () => {
    expect(cardDirection(xerath, "infinite-recursion", null, "zh-TW")).toMatchObject({ key: "route:2", share: 9.9 });
    expect(cardDirection(xerath, "infinite-recursion", null, "zh-TW")?.most).toBeUndefined();
  });

  it("fills in for a card without an ARAMKit build too, on a champion without routes", () => {
    const plain = parseBuilds({ families: [family("ap", { en: "AP" }, 85)], mostBuilt: { "jeweled-gauntlet": most }, items: {} }) as OverlayBuilds;
    expect(cardDirection(plain, "jeweled-gauntlet", null, "zh-TW")?.most).toBe(true);
  });

  it("is a gap when no route holds most of the card's games, and never counts as the direction the player is on", () => {
    expect(cardDirection(xerath, "no-games", null, "zh-TW")).toBeNull();
    expect(xerath.mostBuilt.broken).toBeUndefined();
    expect(xerath.mostBuilt["no-share"]).toBeUndefined();
    expect(heldDirection(xerath, ["jeweled-gauntlet"])).toBeNull();
    expect(builds.mostBuilt).toEqual({});
  });
});
