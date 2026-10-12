/**
 * A champion's augment pool, one definition for every surface: the champion
 * page's pool section (counts and member ranking) and the Plan tab's rows.
 *
 * The pool is every catalog augment the game can offer the champion this
 * patch (offer-pool.ts: lifecycle, attack-type and mana rules, abilities it
 * cannot use), plus any augment the statistics source lists for the champion:
 * an augment seen in this champion's games was offered, whatever the rules
 * say. No kit-tag or usefulness guess removes anything here.
 *
 * Counts are not statistics, so the pool stands with the augment kill switch
 * off (it then has no source observations to add).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { offerPool, type OfferExclusion } from "@/lib/score/offer-pool";
import type { PoolAugmentInput } from "@/lib/scoring/pool-orchestrator";
import { augmentStatsEnabled } from "@/lib/stats/kill-switch";
import type { AbilityProfile, ChampionBaseStats, PoolRules } from "@/lib/types";

export type PoolCatalogRow = PoolAugmentInput & { augmentId?: string };

export type ChampionPool<T extends PoolCatalogRow> = {
  /** every catalog row considered */
  total: number;
  offered: T[];
  /** removed at each step, in order; they sum to total - offered.length */
  removed: { unavailable: number; attackTypeOrMana: number; abilityUnusable: number };
};

export function championPool<T extends PoolCatalogRow>(args: {
  championSlug: string;
  catalog: T[];
  abilityProfile?: AbilityProfile;
  baseStats?: ChampionBaseStats;
  poolRules: PoolRules;
  /** catalog slugs the statistics source observes as live this patch */
  observedLive?: ReadonlySet<string>;
  /** augment ids the source lists in this champion's games */
  listedIds?: ReadonlySet<string>;
}): ChampionPool<T> {
  const { catalog, listedIds } = args;
  const { offered, excluded } = offerPool({
    championSlug: args.championSlug,
    augments: catalog,
    abilityProfile: args.abilityProfile,
    baseStats: args.baseStats,
    poolRules: args.poolRules,
    observedLive: args.observedLive,
  });
  const bySlug = new Map(catalog.map((a) => [a.slug, a]));
  const kept = new Set(offered.map((a) => a.slug));
  const removedBy: Record<OfferExclusion, number> = { "attack-type-or-mana": 0, "mana-tag": 0, "ability-unusable": 0 };
  for (const e of excluded) {
    const row = bySlug.get(e.slug);
    if (row?.augmentId && listedIds?.has(row.augmentId)) kept.add(e.slug);
    else removedBy[e.reason] += 1;
  }
  const pool = catalog.filter((a) => kept.has(a.slug));
  const ruled = removedBy["attack-type-or-mana"] + removedBy["mana-tag"] + removedBy["ability-unusable"];
  return {
    total: catalog.length,
    offered: pool,
    removed: {
      unavailable: catalog.length - pool.length - ruled,
      attackTypeOrMana: removedBy["attack-type-or-mana"] + removedBy["mana-tag"],
      abilityUnusable: removedBy["ability-unusable"],
    },
  };
}

// ── Server loader (data/internal) ────────────────────────────────────────────

const DATA = path.join(process.cwd(), "data", "internal");

function read<T>(file: string): T | null {
  try {
    return JSON.parse(readFileSync(path.join(DATA, file), "utf-8")) as T;
  } catch {
    return null;
  }
}

type Inputs = {
  catalog: PoolCatalogRow[];
  abilities: Record<string, AbilityProfile>;
  champions: Map<string, { baseStats?: ChampionBaseStats }>;
  poolRules: PoolRules;
  observedLive?: Set<string>;
  listed: Record<string, Set<string>>;
};

let inputs: { statsOn: boolean; value: Inputs | null } | undefined;

function loadInputs(): Inputs | null {
  const statsOn = augmentStatsEnabled();
  if (inputs && inputs.statsOn === statsOn) return inputs.value;
  const catalog = read<{ augments: PoolCatalogRow[] }>("augments.json")?.augments;
  const poolRules = read<PoolRules>("pool-rules.json");
  const champions = read<{ champions: { slug: string; baseStats?: ChampionBaseStats }[] }>("champions.json")?.champions;
  if (!catalog || !poolRules || !champions) return (inputs = { statsOn, value: null }).value;
  const abilities = read<{ profiles?: Record<string, AbilityProfile> }>("abilities.json")?.profiles ?? {};
  let observedLive: Set<string> | undefined;
  const listed: Record<string, Set<string>> = {};
  if (statsOn) {
    const rows = read<{ rows: { availability?: string; augmentId?: string }[] }>("augment-stats-feed.json")?.rows ?? [];
    const liveIds = new Set(rows.filter((r) => r.availability === "live" && r.augmentId).map((r) => r.augmentId as string));
    observedLive = new Set(catalog.filter((a) => a.augmentId && liveIds.has(a.augmentId)).map((a) => a.slug));
    const feed = read<{ champions: Record<string, { augments?: { augmentId?: string | null }[] }> }>("champion-build-feed.json");
    for (const [slug, c] of Object.entries(feed?.champions ?? {})) {
      listed[slug] = new Set((c.augments ?? []).map((a) => a.augmentId).filter((id): id is string => !!id));
    }
  }
  const value: Inputs = {
    catalog,
    abilities,
    champions: new Map(champions.map((c) => [c.slug, c])),
    poolRules,
    observedLive,
    listed,
  };
  return (inputs = { statsOn, value }).value;
}

/** The champion's pool from the internal catalog; null when the catalog is unreadable. */
export function loadChampionPool(slug: string): ChampionPool<PoolCatalogRow> | null {
  const data = loadInputs();
  if (!data) return null;
  return championPool({
    championSlug: slug,
    catalog: data.catalog,
    abilityProfile: data.abilities[slug],
    baseStats: data.champions.get(slug)?.baseStats,
    poolRules: data.poolRules,
    observedLive: data.observedLive,
    listedIds: data.listed[slug],
  });
}
