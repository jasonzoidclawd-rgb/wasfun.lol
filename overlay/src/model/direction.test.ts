import { describe, expect, it } from "vitest";
import { parseBuilds, type OverlayBuilds } from "./builds";
import { cardDirection, heldDirection } from "./direction";

const core = (order: string[]) => ({ wr: 50, pr: 50, order, mostPlayed: true, boots: [], starters: [], later: [] });
const family = (key: string, names: Record<string, string>) => ({ key, wr: 50, pr: 50, names, cores: [core(["3031", "3508", "3036"])] });
const builds = parseBuilds({
  families: [family("crit", { en: "Crit", "zh-TW": "暴擊" }), family("tank", { en: "Tank", "zh-TW": "坦克" })],
  augments: {
    "final-form": family("crit", { en: "Crit", "zh-TW": "暴擊" }),
    "mind-to-matter": family("tank", { en: "Tank", "zh-TW": "坦克" }),
    "big-brain": family("tank", { en: "Tank", "zh-TW": "坦克" }),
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
    expect(cardDirection(builds, "final-form", null, "zh-TW")).toEqual({ key: "crit", name: "暴擊", same: null });
    expect(cardDirection(builds, "final-form", null, "en-US")).toEqual({ key: "crit", name: "Crit", same: null });
  });

  it("falls back to English names in languages the builds are not named in", () => {
    expect(cardDirection(builds, "mind-to-matter", null, "de-DE")?.name).toBe("Tank");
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
