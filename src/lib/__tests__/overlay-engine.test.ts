import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, test } from "vitest";
import type { PoolRules } from "../types";
import { matchAugmentFrame } from "../../../overlay/src/augmentSelection";
import type { ChampionTiers } from "../../../overlay/src/model/presentation";
import type {
  OverlayAugment,
  OverlayChampion,
  OverlayData,
} from "../../../overlay/src/overlay/data";
import {
  buildChampionEngine,
  knownAugmentNames,
  makeChampionResolver,
} from "../../../overlay/src/overlay/engine";
import { offerSlots } from "../../../overlay/src/overlay/offer";
import { buildChampionPool, type AbilityProfile, type ComboTier } from "../../../overlay/src/scoring";
import {
  buildOverlayAugmentLookup,
  matchAugmentName,
  normalizeAugmentNameForLookup,
} from "../../../overlay/src/scoring/offer-lookup";

const ROOT = process.cwd();

beforeAll(() => {
  execFileSync(process.execPath, ["overlay/scripts/sync-data.mjs"], {
    cwd: ROOT,
    stdio: "pipe",
  });
});

function readJson<T>(relativePath: string): T {
  return JSON.parse(readFileSync(path.join(ROOT, relativePath), "utf-8")) as T;
}

function packagedData(): OverlayData {
  return {
    augments: readJson<{ augments: OverlayAugment[] }>("overlay/public/data/augments.json")
      .augments,
    champions: readJson<{ champions: OverlayChampion[] }>("overlay/public/data/champions.json")
      .champions,
    tiers: readJson<ChampionTiers>("overlay/public/data/champion-tiers.json"),
  };
}

describe("overlay engine on the packaged data", () => {
  test("reads three card names with the packaged data, no sign-in", () => {
    const data = packagedData();
    const resolve = makeChampionResolver(data);
    const champion = data.champions.find((entry) => entry.slug === "garen") ?? data.champions[0];
    expect(resolve(champion.name)).toBe(champion.slug);

    const profile = readJson<never>(`overlay/public/data/abilities/${champion.slug}.json`);
    const engine = buildChampionEngine(data, champion.slug, profile);
    expect(engine).not.toBeNull();

    const offered = data.augments
      .filter((augment) => augment.rarity === "gold")
      .filter((augment) => engine!.nameLookup.has(normalizeAugmentNameForLookup(augment.name)))
      .slice(0, 3);
    expect(offered).toHaveLength(3);

    // What the OCR hands over: one text per card slot.
    const matched = matchAugmentFrame(
      offered.map((augment, index) => ({ text: augment.name, region_index: index })),
      engine!.nameLookup,
      matchAugmentName,
    );
    expect(matched.map((card) => card.augment.slug)).toEqual(offered.map((a) => a.slug));
    expect(offerSlots(matched)).toEqual(offered.map((augment) => augment.slug));
  });

  // The installer no longer ships the combos and pool rules (member tier). They only ever
  // set the score fields of the name lookup, which nothing the overlay shows reads; which
  // augment a card name resolves to must be the same with or without them.
  test("resolves every card name to the same augment as with the combos and pool rules", () => {
    const data = packagedData();
    const combos = readJson<{ combos: Array<{ champion: string; augmentSlug: string; tier: string }> }>(
      "data/internal/combos.json",
    ).combos;
    const poolRules = readJson<PoolRules>("data/internal/pool-rules.json");
    const slugs = (lookup: Map<string, { slug: string }>) =>
      [...lookup.entries()].map(([key, augment]) => `${key}\t${augment.slug}`).sort();
    let compared = 0;
    for (const champion of data.champions) {
      const profilePath = `overlay/public/data/abilities/${champion.slug}.json`;
      const profile = existsSync(path.join(ROOT, profilePath)) ? readJson<AbilityProfile>(profilePath) : null;
      const comboTiers = new Map(
        combos
          .filter((combo) => combo.champion === champion.slug)
          .map((combo) => [combo.augmentSlug, combo.tier as ComboTier]),
      );
      const withPool = buildOverlayAugmentLookup({
        allAugments: data.augments,
        championWinRate: champion.win_rate,
        comboTiers,
        poolData: buildChampionPool(
          champion.slug,
          data.augments,
          { win_rate: champion.win_rate, tags: champion.tags, kit_tags: champion.kit_tags, baseStats: champion.baseStats },
          profile ?? undefined,
          comboTiers,
          poolRules,
        ),
        abilityProfile: profile ?? undefined,
      });
      const engine = buildChampionEngine(data, champion.slug, profile);
      expect(slugs(engine!.nameLookup), champion.slug).toEqual(slugs(withPool));
      compared += 1;
    }
    expect(compared).toBe(data.champions.length);
    expect(compared).toBeGreaterThan(150);
  });

  test("lists OCR bias names in every shipped language", () => {
    const data = packagedData();
    const names = knownAugmentNames(data);
    const sample = data.augments.find((augment) => augment.name_ja && augment.name_ko);
    expect(sample).toBeTruthy();
    expect(names).toContain(sample!.name);
    expect(names).toContain(sample!.name_ja);
    expect(names).toContain(sample!.name_ko);
  });

  test("builds nothing until the ability profile has loaded", () => {
    const data = packagedData();
    expect(buildChampionEngine(data, data.champions[0].slug, undefined)).toBeNull();
    expect(buildChampionEngine(data, "no-such-champion", null)).toBeNull();
    expect(buildChampionEngine(data, data.champions[0].slug, null)).not.toBeNull();
  });
});
