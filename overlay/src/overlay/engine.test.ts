import { describe, expect, it } from "vitest";
import { matchAugmentName, type OverlayAugmentLookup } from "../scoring/offer-lookup";
import type { PoolAugment } from "../scoring";
import { rerollBeatsBest, type ChampionRates } from "../model/reroll";
import type { OverlayAugment, OverlayData } from "./data";
import {
  knownAugmentNames,
  itemSetTarget,
  makeChampionIdResolver,
  makeChampionSlugResolver,
  championInGame,
  makeChampionResolver,
  resolveLiveChampion,
  withGradedAugments,
  withLiveAugments,
} from "./engine";

const sniper = {
  slug: "skilled-sniper",
  name: "Skilled Sniper",
  win_rate: 49,
  score: 60,
  tier: "A",
  rarity: "gold",
  probability: 0.1,
  probabilityWithReroll: 0.2,
} as PoolAugment;
const bundled: OverlayAugmentLookup = new Map([
  ["skilledsniper", sniper],
  ["老練狙擊手", sniper],
]);

describe("withLiveAugments", () => {
  it("lets a card newer than the build be read", () => {
    const lookup = withLiveAugments(bundled, [
      { slug: "heavy-crown", rarity: "gold", names: ["Heavy Crown", "沉重王冠"] },
    ]);
    expect(matchAugmentName("沉重王冠", lookup)?.slug).toBe("heavy-crown");
    expect(matchAugmentName("Heavy Crown", lookup)?.slug).toBe("heavy-crown");
    expect(matchAugmentName("老練狙擊手", lookup)).toBe(sniper);
  });

  it("keeps the bundled augment for names it already has", () => {
    const lookup = withLiveAugments(bundled, [
      { slug: "skilled-sniper", rarity: "gold", names: ["Skilled Sniper", "老練狙擊手"] },
    ]);
    expect(lookup).toBe(bundled);
  });
});

describe("withLiveAugments and languages the build lacks", () => {
  it("reads a card in a language the build was made without, as the augment it already has", () => {
    const lookup = withLiveAugments(bundled, [
      { slug: "skilled-sniper", rarity: "gold", names: ["Skilled Sniper", "老練狙擊手", "Geschickter Scharfschütze"] },
    ]);
    expect(lookup).not.toBe(bundled);
    expect(matchAugmentName("Geschickter Scharfschütze", lookup)).toBe(sniper);
    // Plain letters, as an English-language text engine returns them.
    expect(matchAugmentName("Geschickter Scharfschutze", lookup)).toBe(sniper);
    // The bundle is not changed.
    expect(matchAugmentName("Geschickter Scharfschütze", bundled)).toBeNull();
  });

  it("keeps the bundled augment when the site lists a name another augment has", () => {
    const other = { ...sniper, slug: "other" } as PoolAugment;
    const lookup = withLiveAugments(new Map([...bundled, ["andere", other]]), [
      { slug: "skilled-sniper", rarity: "gold", names: ["Andere"] },
    ]);
    expect(matchAugmentName("Andere", lookup)?.slug).toBe("other");
  });
});

describe("makeChampionResolver", () => {
  const data = {
    champions: [
      { slug: "nunu", name: "Nunu & Willump", name_de: "Nunu und Willump", name_ru: "Нуну и Виллумп", name_vi: "Nunu & Willump" },
      { slug: "kaisa", name: "Kai'Sa", name_tr: "Kai'Sa", name_pl: "Kai'Sa" },
    ],
  } as unknown as OverlayData;
  const slugOf = makeChampionResolver(data);

  it("knows a champion by the name the client shows in any language", () => {
    expect(slugOf("Nunu und Willump")).toBe("nunu");
    expect(slugOf("Нуну и Виллумп")).toBe("nunu");
    expect(slugOf("Kai'Sa")).toBe("kaisa");
  });
});

describe("resolveLiveChampion", () => {
  const data = {
    champions: [{ slug: "seraphine", name: "Seraphine", name_zh_TW: "瑟菈紛" }],
  } as unknown as OverlayData;
  const resolve = makeChampionResolver(data);

  it("takes the first name the game gave that the catalog knows", () => {
    // The last part of the raw name is a placeholder; an earlier one is the champion.
    expect(resolveLiveChampion({ champion: "Name", champion_names: ["Name", "Seraphine", "game"] }, resolve)).toBe("seraphine");
    // Or only the language the client runs in resolves.
    expect(resolveLiveChampion({ champion: "Name", champion_names: ["Name", "瑟菈紛"] }, resolve)).toBe("seraphine");
  });

  it("uses `champion` alone from a game build that sends no list, and finds none when no name is known", () => {
    expect(resolveLiveChampion({ champion: "Seraphine" }, resolve)).toBe("seraphine");
    expect(resolveLiveChampion({ champion: "Name", champion_names: ["Name", "game"] }, resolve)).toBeNull();
    expect(resolveLiveChampion(null, resolve)).toBeNull();
  });
});

describe("championInGame", () => {
  it("prefers the game's own champion, falls back to the locked-in one while a game runs, never outside one", () => {
    expect(championInGame("garen", "seraphine", true)).toBe("garen");
    expect(championInGame(null, "seraphine", true)).toBe("seraphine");
    expect(championInGame(null, "seraphine", false)).toBeNull();
    expect(championInGame(null, null, true)).toBeNull();
  });
});

describe("knownAugmentNames", () => {
  const data = {
    augments: [
      { slug: "a", name: "Overheal", name_zh_TW: "過量治療", name_de: "Überheilung", name_fr: "Soin excédentaire" },
    ],
  } as unknown as OverlayData;

  it("expects English and the client's language for a Latin-script client", () => {
    expect(knownAugmentNames(data, "de")).toEqual(["Overheal", "Überheilung"]);
    expect(knownAugmentNames(data, "fr")).toEqual(["Overheal", "Soin excédentaire"]);
    expect(knownAugmentNames(data, "en")).toEqual(["Overheal"]);
  });

  it("gives the recognizer every name until the language is known, and for Chinese", () => {
    expect(knownAugmentNames(data, null)).toHaveLength(4);
    expect(knownAugmentNames(data, "zh-TW")).toHaveLength(4);
  });
});

describe("makeChampionIdResolver", () => {
  const data = {
    champions: [
      { slug: "smolder", name: "Smolder", id: "901" },
      { slug: "twistedfate", name: "Twisted Fate", id: "4" },
      { slug: "no-key", name: "No Key" },
    ],
  } as OverlayData;
  const slugOf = makeChampionIdResolver(data);

  it("turns the client's champion id into the catalog slug", () => {
    expect(slugOf(901)).toBe("smolder");
    expect(slugOf(4)).toBe("twistedfate");
  });

  it("knows nothing about an id the catalog lacks", () => {
    expect(slugOf(99999)).toBeNull();
    expect(slugOf(0)).toBeNull();
  });
});

describe("makeChampionSlugResolver / itemSetTarget", () => {
  const data = {
    champions: [
      { slug: "smolder", name: "Smolder", id: "901" },
      { slug: "no-key", name: "No Key" },
      { slug: "bad-key", name: "Bad Key", id: "x" },
    ],
  } as OverlayData;
  const idOf = makeChampionSlugResolver(data);

  it("turns a slug into the client's numeric champion id", () => {
    expect(idOf("smolder")).toBe(901);
    expect(idOf("no-key")).toBeNull();
    expect(idOf("bad-key")).toBeNull();
    expect(idOf("nobody")).toBeNull();
  });

  it("in champion select uses the locked-in champion, and waits while none is resolved", () => {
    expect(itemSetTarget(true, { id: 901, slug: "smolder" }, false, null, idOf)).toEqual({ active: true, championId: 901, slug: "smolder" });
    expect(itemSetTarget(true, { id: 901, slug: null }, false, null, idOf)).toEqual({ active: true, championId: null, slug: null });
    // A game's champion is not used while champion select is still up.
    expect(itemSetTarget(true, { id: null, slug: null }, true, "smolder", idOf).championId).toBeNull();
  });

  it("in a running game uses the game's champion, so an overlay opened late still writes the sets", () => {
    expect(itemSetTarget(false, { id: null, slug: null }, true, "smolder", idOf)).toEqual({ active: true, championId: 901, slug: "smolder" });
    // A champion the game named that the catalog has no id for is waiting, not guessed.
    expect(itemSetTarget(false, { id: null, slug: null }, true, "no-key", idOf)).toEqual({ active: true, championId: null, slug: "no-key" });
    expect(itemSetTarget(false, { id: null, slug: null }, true, null, idOf)).toEqual({ active: true, championId: null, slug: null });
    expect(itemSetTarget(false, { id: null, slug: null }, true, "smolder", null).championId).toBeNull();
  });

  it("keeps the locked-in champion active during GameStart loading so late swaps finish importing", () => {
    expect(itemSetTarget(false, { id: 901, slug: "smolder" }, false, null, idOf, true)).toEqual({
      active: true,
      championId: 901,
      slug: "smolder",
    });
    expect(itemSetTarget(false, { id: null, slug: null }, false, null, idOf, true)).toEqual({
      active: true,
      championId: null,
      slug: null,
    });
  });

  it("outside both asks nothing", () => {
    expect(itemSetTarget(false, { id: 901, slug: "smolder" }, false, "smolder", idOf)).toEqual({ active: false, championId: null, slug: null });
  });
});

describe("withGradedAugments", () => {
  // The catalog's tombstone calls these removed; ARAMKit has them in 26.21 games.
  const pursuit = {
    slug: "pursuit-of-power",
    name: "Pursuit of Power",
    name_zh_TW: "追求力量",
    rarity: "gold",
    flags: { lifecycle: "removed" },
  } as OverlayAugment;
  const still = {
    slug: "still-here",
    name: "Still Here",
    name_zh_TW: "屹立不退",
    rarity: "gold",
    flags: { lifecycle: "active" },
  } as OverlayAugment;
  const row = (wr: number) => ({
    wr,
    pr: null,
    rarity: "gold" as const,
    picks: {},
    prPicks: {},
    wrChange: null,
    prChange: null,
  });
  const rates = (over: Partial<ChampionRates> = {}): ChampionRates => ({
    provider: "aramkit",
    patch: "26.21",
    dataDate: "2026-10-24",
    augments: { "pursuit-of-power": row(50.8), "still-here": row(52.8) },
    tiers: { "pursuit-of-power": 2, "still-here": 2 },
    live: [{ slug: "still-here", rarity: "gold", names: ["Still Here", "屹立不退"] }],
    pool: { "still-here": 2, flashy: 3 },
    changeSince: null,
    gamePatch: "26.21",
    builds: null,
    pairs: [],
    offer: null,
    ...over,
  });

  it("lets a card the catalog calls removed be read when ARAMKit grades it this patch", () => {
    const graded = withGradedAugments(rates(), [pursuit, still]);
    const lookup = withLiveAugments(new Map(), graded.live);
    expect(matchAugmentName("追求力量", lookup)?.slug).toBe("pursuit-of-power");
    expect(matchAugmentName("Pursuit of Power", lookup)?.slug).toBe("pursuit-of-power");
    expect(graded.live.find((a) => a.slug === "pursuit-of-power")?.rarity).toBe("gold");
  });

  it("puts it in the reroll pool with its tier, so a reroll counts it", () => {
    const graded = withGradedAugments(rates(), [pursuit, still]);
    expect(graded.pool).toEqual({ "still-here": 2, flashy: 3, "pursuit-of-power": 2 });
    const rarityOf = new Map(graded.live.map((a) => [a.slug, a.rarity]));
    // Both cards S: the reroll looks for something better than S, from the pool minus the screen.
    const odds = rerollBeatsBest(
      ["pursuit-of-power", "still-here"],
      [2, 2],
      { ...graded.pool, "tooth-fairy": 1 },
      new Map([...rarityOf, ["flashy", "gold"], ["tooth-fairy", "gold"]]),
    );
    expect(odds).toEqual({ up: 1 / 2, poolSize: 2, best: 0 });
  });

  it("leaves the answer alone when every graded augment is already live", () => {
    const answer = rates({ augments: { "still-here": row(52.8) } });
    expect(withGradedAugments(answer, [pursuit, still])).toBe(answer);
  });

  it("waits for ARAMKit to reach the patch being played", () => {
    // While it lags, augments Riot just removed still have rows.
    const answer = rates({ patch: "26.20" });
    expect(withGradedAugments(answer, [pursuit, still])).toBe(answer);
    const unknownPatch = rates({ gamePatch: null });
    expect(withGradedAugments(unknownPatch, [pursuit, still])).toBe(unknownPatch);
  });

  it("skips a graded augment this build has no name for", () => {
    const answer = rates();
    expect(withGradedAugments(answer, [still])).toBe(answer);
  });

  it("copes with an answer that has no pool or tiers", () => {
    const graded = withGradedAugments(rates({ pool: null, tiers: null }), [pursuit, still]);
    expect(graded.pool).toBeNull();
    expect(graded.live.map((a) => a.slug)).toContain("pursuit-of-power");
  });
});
