import { buildChampionPool } from "../scoring";
import type { AbilityProfile, ComboTier } from "../scoring";
import {
  buildOverlayAugmentLookup,
  normalizeAugmentNameForLookup,
  type OverlayAugmentLookup,
} from "../scoring/offer-lookup";
import { allNames, namesFor } from "../model/names";
import type { ChampionRates, LiveAugment } from "../model/reroll";
import { normalizeChampionName, resolveKnownChampionSlug } from "../championResolve";
import type { DecisionEngineData } from "../decision/evaluate";
import type { OverlayAugment, OverlayData } from "./data";
import type { LivePlayerData } from "./types";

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
    for (const localized of allNames(champion)) slugByName.set(localized, champion.slug);
  }
  const knownSlugs = new Set(data.champions.map((champion) => champion.slug));
  return (name) => resolveKnownChampionSlug(name, slugByName, knownSlugs);
}

/**
 * The catalog champion the live game says the player is: the first of the
 * names it gave that the catalog knows. One placeholder or odd spelling among
 * them (the game once sent "Locked", and a build was shown "Name") does not
 * leave the player without a champion while another name resolves.
 */
export function resolveLiveChampion(
  live: Pick<LivePlayerData, "champion" | "champion_names"> | null,
  resolve: (name: string) => string | null,
): string | null {
  if (!live) return null;
  for (const name of live.champion_names?.length ? live.champion_names : [live.champion]) {
    const slug = resolve(name);
    if (slug) return slug;
  }
  return null;
}

/**
 * The champion in a running game: the one the game's live data names, else the
 * one the client had the player lock in. Never the locked one without a game
 * running (no live data), so a pick left over from an earlier game is not used.
 */
export function championInGame(
  liveSlug: string | null,
  pickedSlug: string | null,
  gameRunning: boolean,
): string | null {
  return liveSlug ?? (gameRunning ? pickedSlug : null);
}

/** The League client's champion id (champion select) to a catalog slug. */
export function makeChampionIdResolver(data: OverlayData): (id: number) => string | null {
  const slugById = new Map<string, string>();
  for (const champion of data.champions) {
    if (champion.id) slugById.set(champion.id, champion.slug);
  }
  return (id) => slugById.get(String(id)) ?? null;
}

/** A catalog slug to the League client's champion id; null for a champion the catalog has no id for. */
export function makeChampionSlugResolver(data: OverlayData): (slug: string) => number | null {
  const idBySlug = new Map<string, number>();
  for (const champion of data.champions) {
    const id = Number(champion.id);
    if (champion.id && Number.isInteger(id) && id > 0) idBySlug.set(champion.slug, id);
  }
  return (slug) => idBySlug.get(slug) ?? null;
}

/** The champion whose build goes into the game's shop, and whether to ask now. */
export interface ItemSetTarget {
  active: boolean;
  championId: number | null;
  slug: string | null;
}

/**
 * Which champion the item sets are written for. In champion select it is the
 * one the player locked in (the client's id). In a running game it is the
 * game's own champion, for an overlay opened after champion select: nothing
 * was written for the game then, and the write is the same one, with the same
 * checks (item_sets_lcu.rs `import_item_sets`). Otherwise nothing is asked.
 */
export function itemSetTarget(
  inChampSelect: boolean,
  picked: { id: number | null; slug: string | null },
  gameRunning: boolean,
  gameSlug: string | null,
  idOf: ((slug: string) => number | null) | null,
): ItemSetTarget {
  if (inChampSelect) return { active: true, championId: picked.slug ? picked.id : null, slug: picked.slug };
  if (gameRunning) {
    return { active: true, championId: gameSlug && idOf ? idOf(gameSlug) : null, slug: gameSlug };
  }
  return { active: false, championId: null, slug: null };
}

/**
 * `lookup` plus what wasfun.lol lists as live that this build lacks: augments
 * new since it was built, and the names an augment has in languages the build
 * was made without. Names this build already has keep their augment. The
 * entries added for a new augment carry no model score: the badges grade by
 * ARAMKit tier alone.
 */
export function withLiveAugments(
  lookup: OverlayAugmentLookup,
  live: ReadonlyArray<LiveAugment>,
): OverlayAugmentLookup {
  const bySlug = new Map([...lookup.values()].map((augment) => [augment.slug, augment]));
  let extended: OverlayAugmentLookup | null = null;
  for (const augment of live) {
    const entry = bySlug.get(augment.slug) ?? {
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
      if (!key || lookup.has(key) || extended?.has(key)) continue;
      extended ??= new Map(lookup);
      extended.set(key, entry);
    }
  }
  return extended ?? lookup;
}

/**
 * `rates` plus the augments ARAMKit grades for this champion that the site
 * does not list as live. A grade is games played this patch, so such an
 * augment is being offered: the catalog's "removed" on it is a stale tombstone
 * (追求力量 has 1.6 million 26.21 games, and was a grey card with no grade).
 * They join `live` with the names this build has, so their cards are read, and
 * the reroll pool with their tier. Only while ARAMKit's data is for the patch
 * being played: while it lags, augments Riot just removed still have rows.
 */
export function withGradedAugments(
  rates: ChampionRates,
  bundled: ReadonlyArray<OverlayAugment>,
): ChampionRates {
  if (!rates.patch || rates.patch !== rates.gamePatch) return rates;
  const live = new Set(rates.live.map((augment) => augment.slug));
  const bySlug = new Map(bundled.map((augment) => [augment.slug, augment]));
  const added: LiveAugment[] = [];
  for (const [slug, rate] of Object.entries(rates.augments)) {
    const known = bySlug.get(slug);
    if (live.has(slug) || !known) continue;
    const names = allNames(known);
    if (names.length) added.push({ slug, rarity: rate.rarity, names });
  }
  if (!added.length) return rates;
  const pool = rates.pool ? { ...rates.pool } : null;
  for (const { slug } of added) {
    const tier = rates.tiers?.[slug];
    if (pool && tier !== undefined && !(slug in pool)) pool[slug] = tier;
  }
  return { ...rates, live: [...rates.live, ...added], pool };
}

/**
 * The augment names the OCR may see, to bias text recognition: the client's
 * language and English, or every language while it is not known.
 */
export function knownAugmentNames(data: OverlayData, language: string | null = null): string[] {
  return data.augments.flatMap((augment) => namesFor(augment, language));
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
