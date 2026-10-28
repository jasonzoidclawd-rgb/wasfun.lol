import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, test } from "vitest";
import type { PoolRules } from "../types";
import { matchAugmentFrame } from "../../../overlay/src/augmentSelection";
import { DEFAULT_MODEL_CONFIG } from "../../../overlay/src/decision/model-config";
import { GRADE_TOKENS, runLocalInference } from "../../../overlay/src/model/inference";
import type { ChampionTiers } from "../../../overlay/src/model/presentation";
import type {
  OverlayAugment,
  OverlayChampion,
  OverlayCombo,
  OverlayData,
} from "../../../overlay/src/overlay/data";
import {
  buildChampionEngine,
  knownAugmentNames,
  makeChampionResolver,
} from "../../../overlay/src/overlay/engine";
import { offerSlots } from "../../../overlay/src/overlay/offer";
import {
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
    combos: readJson<{ combos: OverlayCombo[] }>("overlay/public/data/combos.json").combos,
    poolRules: readJson<PoolRules>("overlay/public/data/pool-rules.json"),
    tiers: readJson<ChampionTiers>("overlay/public/data/champion-tiers.json"),
  };
}

describe("overlay engine on the packaged data", () => {
  test("reads three card names and grades them with the bundled model, no sign-in", () => {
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

    const result = runLocalInference(
      {
        championSlug: champion.slug,
        round: 1,
        screenRarity: "gold",
        mode: "competitive",
        ownedAugmentSlugs: [],
        currentItemIds: [],
        plannedItemIds: [],
        offeredAugmentSlugs: offered.map((augment) => augment.slug),
        rerollsRemaining: 1,
        goldenRerollAvailable: false,
      },
      engine!.decisionData,
      DEFAULT_MODEL_CONFIG,
    );

    expect(result.candidates.map((entry) => entry.augmentSlug).sort()).toEqual(
      offered.map((augment) => augment.slug).sort(),
    );
    for (const candidate of result.candidates) {
      expect(GRADE_TOKENS[candidate.grade]).toBeDefined();
    }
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
