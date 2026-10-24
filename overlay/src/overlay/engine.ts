import { buildChampionPool } from "../scoring";
import type { AbilityProfile, ComboTier } from "../scoring";
import {
  buildOverlayAugmentLookup,
  normalizeAugmentNameForLookup,
  type OverlayAugmentLookup,
} from "../scoring/offer-lookup";
import type { LiveAugment } from "../model/reroll";
import { normalizeChampionName, resolveKnownChampionSlug } from "../championResolve";
import type { DecisionEngineData } from "../decision/evaluate";
import type { OverlayData } from "./data";

/** Everything needed to read and grade one champion's augment offers. */
export interface ChampionEngine {
  /** Card-name text (any shipped language) to the augment it names. */
  nameLookup: OverlayAugmentLookup;
  decisionData: DecisionEngineData;
}

/** Live Client champion name (any shipped language) to a catalog slug. */
export function makeChampionResolver(data: OverlayData): (name: string) => string | null {
  const slugByName = new Map<string, string>();
  for (const champion of data.champions) {
    slugByName.set(champion.name.toLowerCase(), champion.slug);
    slugByName.set(normalizeChampionName(champion.name), champion.slug);
    for (const localized of [
      champion.name_zh_TW,
      champion.name_zh_CN,
      champion.name_ja,
      champion.name_ko,
    ]) {
      if (localized) slugByName.set(localized, champion.slug);
    }
  }
  const knownSlugs = new Set(data.champions.map((champion) => champion.slug));
  return (name) => resolveKnownChampionSlug(name, slugByName, knownSlugs);
}

/** The League client's champion id (champion select) to a catalog slug. */
export function makeChampionIdResolver(data: OverlayData): (id: number) => string | null {
  const slugById = new Map<string, string>();
  for (const champion of data.champions) {
    if (champion.id) slugById.set(champion.id, champion.slug);
  }
  return (id) => slugById.get(String(id)) ?? null;
}

/**
 * `lookup` plus the live augments wasfun.lol lists that this build does not
 * know (new since it was built), so their cards can be read and graded. Names
 * this build already has keep their augment. The added entries carry no model
 * score: the badges grade by ARAMKit tier alone.
 */
export function withLiveAugments(
  lookup: OverlayAugmentLookup,
  live: ReadonlyArray<LiveAugment>,
): OverlayAugmentLookup {
  const known = new Set([...lookup.values()].map((augment) => augment.slug));
  const added = live.filter((augment) => !known.has(augment.slug));
  if (!added.length) return lookup;
  const extended: OverlayAugmentLookup = new Map(lookup);
  for (const augment of added) {
    const entry = {
      slug: augment.slug,
      name: augment.names[0],
      rarity: augment.rarity,
      win_rate: 50,
      score: 0,
      tier: "C" as const,
      probability: 0,
      probabilityWithReroll: 0,
    };
    for (const name of augment.names) {
      const key = normalizeAugmentNameForLookup(name);
      if (key && !extended.has(key)) extended.set(key, entry);
    }
  }
  return extended;
}

/** Every augment name the OCR may see, to bias text recognition. */
export function knownAugmentNames(data: OverlayData): string[] {
  return data.augments.flatMap((augment) =>
    [
      augment.name,
      augment.name_zh_TW,
      augment.name_zh_CN,
      augment.name_ja,
      augment.name_ko,
    ].filter((name): name is string => Boolean(name)),
  );
}

/**
 * `abilityProfile` is `undefined` while still loading and `null` when the
 * champion has none; a missing profile only drops the kit-fit term.
 */
export function buildChampionEngine(
  data: OverlayData,
  championSlug: string,
  abilityProfile: AbilityProfile | null | undefined,
): ChampionEngine | null {
  const champion = data.champions.find((entry) => entry.slug === championSlug);
  if (!champion || abilityProfile === undefined) return null;

  const comboTiers = new Map<string, ComboTier>(
    data.combos
      .filter((combo) => combo.champion === championSlug)
      .map((combo) => [
        combo.augmentSlug ?? combo.augment.replace(/ /g, "-"),
        combo.tier as ComboTier,
      ]),
  );

  const poolData = buildChampionPool(
    championSlug,
    data.augments,
    {
      win_rate: champion.win_rate,
      tags: champion.tags,
      kit_tags: champion.kit_tags,
      baseStats: champion.baseStats,
    },
    abilityProfile ?? undefined,
    comboTiers,
    data.poolRules,
  );

  // Pool scores win over fallback scores, but real offers outside the
  // predicted pool still match.
  const nameLookup = buildOverlayAugmentLookup({
    allAugments: data.augments,
    championWinRate: champion.win_rate,
    comboTiers,
    poolData,
    abilityProfile: abilityProfile ?? undefined,
  });

  return {
    nameLookup,
    decisionData: {
      champion: {
        slug: champion.slug,
        winRate: champion.win_rate,
        kitTags: champion.kit_tags ?? [],
        abilityProfile: abilityProfile ?? undefined,
        baseStats: champion.baseStats,
      },
      augments: data.augments as DecisionEngineData["augments"],
      poolRules: data.poolRules,
      comboTiers: Object.fromEntries(comboTiers),
    },
  };
}
