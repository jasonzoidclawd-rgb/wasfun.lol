import { mkdir, rm, writeFile } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const overlayRoot = path.resolve(__dirname, "..");
const sourceRoot = path.resolve(overlayRoot, "..", "data", "internal");
const targetRoot = path.resolve(overlayRoot, "public", "data");
const abilityTargetRoot = path.join(targetRoot, "abilities");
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

function localizedNames(row) {
  return Object.fromEntries(
    LOCALIZED_NAME_FIELDS.filter((field) => typeof row[field] === "string" && row[field]).map((field) => [
      field,
      row[field],
    ]),
  );
}

function readJson(filename) {
  return JSON.parse(readFileSync(path.join(sourceRoot, filename), "utf-8"));
}

function normalizeLookupKey(value) {
  return value
    .toLowerCase()
    .replace(/&amp;|&#38;|&/g, "and")
    .replace(/[^a-z0-9]+/g, "");
}

function buildAugmentSlugIndex(augments) {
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

function normalizeAugmentSet(set, wikiSet) {
  const value = set ?? wikiSet;
  if (!value) return undefined;

  return validAugmentSetLabels.has(value) ? value : undefined;
}

function compactChampion(champion) {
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

function compactAugment(augment) {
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

function compactCombo(combo, augmentSlugByKey) {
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

function augmentStatsEnabled(env = process.env) {
  const raw = env.WASFUN_AUGMENT_STATS;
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

async function main() {
  const champions = readJson("champions.json").champions ?? [];
  const augments = readJson("augments.json").augments ?? [];
  const combos = readJson("combos.json").combos ?? [];
  const abilities = readJson("abilities.json").profiles ?? {};
  const poolRules = readJson("pool-rules.json");
  const augmentSlugByKey = buildAugmentSlugIndex(augments);
  const feedPath = path.join(sourceRoot, "champion-build-feed.json");
  const tiers = championTiers(existsSync(feedPath) ? readJson("champion-build-feed.json") : null, augments);

  await rm(targetRoot, { recursive: true, force: true });
  await mkdir(abilityTargetRoot, { recursive: true });

  await Promise.all([
    writeFile(
      path.join(targetRoot, "champions.json"),
      JSON.stringify({ champions: champions.map(compactChampion) }),
    ),
    writeFile(
      path.join(targetRoot, "augments.json"),
      JSON.stringify({ augments: augments.map(compactAugment) }),
    ),
    writeFile(
      path.join(targetRoot, "combos.json"),
      JSON.stringify({ combos: combos.map((combo) => compactCombo(combo, augmentSlugByKey)) }),
    ),
    writeFile(
      path.join(targetRoot, "pool-rules.json"),
      JSON.stringify(poolRules),
    ),
    writeFile(path.join(targetRoot, "champion-tiers.json"), JSON.stringify(tiers)),
  ]);

  await Promise.all(
    Object.entries(abilities).map(([slug, profile]) =>
      writeFile(path.join(abilityTargetRoot, `${slug}.json`), JSON.stringify(profile)),
    ),
  );
}

if (process.argv[1] === __filename) await main();
