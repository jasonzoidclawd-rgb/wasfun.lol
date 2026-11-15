// What the overlay ships about the catalog, built from data/internal. One
// module for the installer bundle (sync-data.mjs) and for the data-only update
// the site serves at /api/overlay/data, so the two cannot drift.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const validAugmentSetLabels = new Set([
  "Archmage",
  "Dive Bomb",
  "Dive Bomb Fully Automated",
  "Firecracker",
  "Fully Automated",
  "Fully Automated Wee Woo Wee Woo",
  "High Roller",
  "Make it Rain",
  "Snowday",
  "Stackosaurus Rex",
  "Wee Woo Wee Woo",
]);

// One name per language the site covers (`name` is English), so the overlay
// reads the cards League shows in any of them.
const LOCALIZED_NAME_FIELDS = [
  "name_zh_TW",
  "name_zh_CN",
  "name_ja",
  "name_ko",
  "name_es",
  "name_pt_BR",
  "name_de",
  "name_fr",
  "name_ru",
  "name_vi",
  "name_tr",
  "name_pl",
];

export function localizedNames(row) {
  return Object.fromEntries(
    LOCALIZED_NAME_FIELDS.filter((field) => typeof row[field] === "string" && row[field]).map((field) => [
      field,
      row[field],
    ]),
  );
}

export function normalizeLookupKey(value) {
  return value
    .toLowerCase()
    .replace(/&amp;|&#38;|&/g, "and")
    .replace(/[^a-z0-9]+/g, "");
}

export function buildAugmentSlugIndex(augments) {
  const index = new Map();
  const ambiguous = new Set();

  for (const augment of augments) {
    for (const value of [augment.slug, augment.name, augment.displayName].filter(Boolean)) {
      const key = normalizeLookupKey(value);
      if (ambiguous.has(key)) continue;
      if (index.has(key) && index.get(key) !== augment.slug) {
        ambiguous.add(key);
        index.delete(key);
      } else {
        index.set(key, augment.slug);
      }
    }
  }

  return index;
}

export function normalizeAugmentSet(set, wikiSet) {
  const value = set ?? wikiSet;
  if (!value) return undefined;

  return validAugmentSetLabels.has(value) ? value : undefined;
}

export function compactChampion(champion) {
  return {
    slug: champion.slug,
    id: champion.id,
    name: champion.name,
    ...localizedNames(champion),
    win_rate: champion.win_rate,
    tags: champion.tags,
    kit_tags: champion.kit_tags,
    baseStats: champion.baseStats,
  };
}

export function compactAugment(augment) {
  return {
    slug: augment.slug,
    // CDragon's roster id: the number the client's match history gives for
    // the augment (stats.playerAugmentN), which the collector turns into a slug.
    rosterId: augment.cdragon?.rosterId ?? undefined,
    name: augment.name,
    icon: augment.icon,
    ...localizedNames(augment),
    rarity: augment.rarity,
    win_rate: augment.win_rate,
    type: augment.type,
    description: augment.description,
    wikiDescription: augment.wikiDescription,
    notes: augment.notes,
    set: normalizeAugmentSet(augment.set, augment.wikiSet),
    wikiSet: augment.wikiSet,
    kit_tags: augment.kit_tags,
    flags: augment.flags,
  };
}

export function compactCombo(combo, augmentSlugByKey) {
  const augmentSlug = combo.augmentSlug ?? augmentSlugByKey.get(normalizeLookupKey(combo.augment));

  return {
    champion: combo.champion,
    augment: combo.augment,
    ...(augmentSlug ? { augmentSlug } : {}),
    tier: combo.tier,
  };
}

// ARAMKit's tier for each champion+augment pair (1 = S+ … 5 = C), the same
// tier the site's champion pages show. Only the tier ships, never the rates or
// game counts. Pairs under MIN_TIER_GAMES are left out ("not enough data"),
// and nothing ships when the feed's augment rates are not champion-specific or
// the augment-stats kill switch is off.
const MIN_TIER_GAMES = 400;

export function augmentStatsEnabled(env = process.env) {
  const raw = env.WASFUN_AUGMENT_STATS;
  return raw === undefined || ["on", "1", "true"].includes(raw.trim().toLowerCase());
}

/**
 * The teammate score switch (champion select's 0-100 score and label per
 * teammate). Off unless WASFUN_TEAMMATE_SCORES is unset or on/1/true, so a
 * mistyped "off" still turns it off.
 */
export function teammateScoresEnabled(env = process.env) {
  const raw = env.WASFUN_TEAMMATE_SCORES;
  return raw === undefined || ["on", "1", "true"].includes(raw.trim().toLowerCase());
}

export function championTiers(feed, augments, env = process.env) {
  const empty = { provider: null, patch: null, dataDate: null, champions: {} };
  if (!feed?.champions || !augmentStatsEnabled(env)) return empty;
  if (feed.semantics?.["augments[].winRate"]?.status !== "champion-specific") return empty;

  const slugById = new Map(augments.filter((a) => a.augmentId).map((a) => [a.augmentId, a.slug]));
  const champions = {};
  for (const [championSlug, champion] of Object.entries(feed.champions)) {
    const tiers = {};
    for (const row of champion.augments ?? []) {
      const slug = slugById.get(row.augmentId);
      const tier = row.sourceTier;
      if (!slug || !Number.isInteger(tier) || tier < 1 || tier > 5) continue;
      if (typeof row.games !== "number" || row.games < MIN_TIER_GAMES) continue;
      tiers[slug] = tier;
    }
    if (Object.keys(tiers).length) champions[championSlug] = tiers;
  }
  const provider = typeof feed.provenance?.provider === "string" ? feed.provenance.provider : null;
  return { provider, patch: feed.patch ?? null, dataDate: feed.dataDate ?? null, champions };
}

/**
 * Which data this is, for the app to tell newer from older: the catalog's
 * patch and the time the pipeline wrote it (augments.json `patch`,
 * `scraped_at`). Null where the file does not carry them.
 */
export function dataVersion(augmentsDoc) {
  const patch = typeof augmentsDoc?.patch === "string" ? augmentsDoc.patch : null;
  const scrapedAt = typeof augmentsDoc?.scraped_at === "string" ? augmentsDoc.scraped_at : null;
  return { patch, scrapedAt };
}

/**
 * The data-only update: what the app needs to learn new augments, champions
 * and tiers without a new release. Combos and pool rules stay in the
 * installer on purpose: the full combo set and the pool rules' availability
 * and lifecycle are member-only (public-data-boundary.test.ts), so a public
 * URL must not carry them.
 *
 * The augment win rate is an augment statistic: with the kill switch off it is
 * removed here (the tiers are already empty then).
 */
export function buildOverlayPayload({ augmentsDoc, championsDoc, feed }, env = process.env) {
  const augments = augmentsDoc?.augments ?? [];
  const statsOn = augmentStatsEnabled(env);
  return {
    version: dataVersion(augmentsDoc),
    augments: augments.map((augment) => {
      const row = compactAugment(augment);
      return statsOn ? row : { ...row, win_rate: null };
    }),
    champions: (championsDoc?.champions ?? []).map(compactChampion),
    tiers: championTiers(feed, augments, env),
    // What installed apps must stop showing, whatever their installer or cache
    // holds: the version does not change when a switch flips (dataSource.ts).
    withheld: { augmentStats: !statsOn, teammateScores: !teammateScoresEnabled(env) },
  };
}

/** Read the sources from `sourceRoot` (data/internal) and build the payload. */
export function loadOverlayPayload(sourceRoot, env = process.env) {
  const read = (name) => JSON.parse(readFileSync(path.join(sourceRoot, name), "utf-8"));
  const feedPath = path.join(sourceRoot, "champion-build-feed.json");
  return buildOverlayPayload(
    {
      augmentsDoc: read("augments.json"),
      championsDoc: read("champions.json"),
      feed: existsSync(feedPath) ? read("champion-build-feed.json") : null,
    },
    env,
  );
}

