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
