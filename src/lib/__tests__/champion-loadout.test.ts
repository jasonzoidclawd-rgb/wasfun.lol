import { describe, expect, it } from "vitest";
import { computeChampionLoadout, resolveSpells, type FeedLoadout } from "@/lib/champions/champion-loadout";

const r = (games: number, pickRate: number, winRate: number) => ({ games, pickRate, winRate });

const feed = (): FeedLoadout => ({
  summoners: [
    { spells: ["4", "32"], ...r(23000, 96, 48) },
    { spells: ["32", "6"], ...r(600, 2, 50) },
    { spells: ["32"], ...r(900, 2, 60) },
  ],
  skills: [
    { order: ["Q", "W", "E"], ...r(8000, 36, 49) },
    { order: ["Q", "E", "W"], ...r(2000, 10, 51) },
    { order: ["Q", "then", "W"], ...r(5000, 10, 51) },
    { order: ["E", "Q", "W"], ...r(100, 1, 70) },
  ],
  augmentPairs: [
    { augments: ["ARAM_A", "ARAM_B"], ...r(1371, 0.15, 65.43) },
    { augments: ["ARAM_C", "ARAM_D"], ...r(500, 0.1, 60) },
  ],
});

describe("computeChampionLoadout", () => {
  it("ranks each list best first among rows with enough games and marks the most played", () => {
    const l = computeChampionLoadout(feed(), 400, { augmentStats: true })!;
    // a spell row that is not a pair is dropped, never guessed
    expect(l.summoners.map((s) => [s.spells.join("+"), s.mostPlayed])).toEqual([["32+6", false], ["4+32", true]]);
    // compared with the games-weighted rate of its own list: (48*23000 + 50*600) / 23600
    expect(l.summoners.map((s) => s.vs)).toEqual([1.9, -0.1]);
    // a malformed order is dropped; 70% on 100 games is too thin to rank and goes last
    expect(l.skills.map((s) => [s.order.join(""), s.mostPlayed])).toEqual([["QEW", false], ["QWE", true], ["EQW", false]]);
    expect(l.augmentPairs.map((p) => p.augments[0])).toEqual(["ARAM_A", "ARAM_C"]);
    expect(l.augmentPairs[0].share).toBe(0.15);
  });

  it("leaves augment pairs out when augment statistics are switched off", () => {
    const l = computeChampionLoadout(feed(), 400, { augmentStats: false })!;
    expect(l.augmentPairs).toEqual([]);
    expect(l.summoners.length).toBe(2);
  });

  it("is null when the provider publishes none of the three", () => {
    expect(computeChampionLoadout(undefined, 400, { augmentStats: true })).toBeNull();
    expect(computeChampionLoadout({ summoners: [], skills: [] }, 400, { augmentStats: true })).toBeNull();
    expect(computeChampionLoadout({ augmentPairs: feed().augmentPairs }, 400, { augmentStats: false })).toBeNull();
  });
});

describe("resolveSpells", () => {
  it("names spells in the viewer's language and leaves unknown keys out", () => {
    const catalog = [{ id: "4", name: "Flash", name_zh_TW: "閃現", icon: "f.png" }, { id: 7, name: "Heal" }];
    expect(resolveSpells(["4", "7", "99"], catalog, "zh-TW")).toEqual({ "4": { name: "閃現", icon: "f.png" } });
  });
});
