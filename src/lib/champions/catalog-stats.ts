/**
 * Champion statistics for the public pages: Home podium, Champions tier list,
 * the champion header (Overview and Plan tabs) and the champion JSON-LD.
 *
 * Server-only: reads data/internal, so pages look the same under either
 * provider. public/data/champions.json carries tier, rank, win rate and pick
 * rate only while arammayhem.com is the provider (owner decision 2026-10-09,
 * an accepted data-rights risk); with ARAMGG or an unknown provider the
 * exporter (scripts/export_public_catalog.py) keeps them out (ledger #21: no
 * raw or bulk ARAMGG data), and pages merge them back from here when they
 * render, the way broadcast-stats.ts serves augment statistics. Never import
 * this from a client component, and never hand the whole table to one: that
 * would rebuild the bulk feed in every page payload. The header search shows
 * only what the public row carries.
 *
 * Champion statistics are not behind the kill switch: `WASFUN_AUGMENT_STATS`
 * covers augment statistics only (src/lib/stats/kill-switch.ts).
 */
import { readFileSync, statSync } from "node:fs";
import path from "node:path";

export type ChampionCatalogStat = {
  tier: string | null;
  rank: number | null;
  win_rate: number | null;
  pick_rate: number | null;
};

type CatalogRow = Record<string, unknown>;

const NONE: ChampionCatalogStat = { tier: null, rank: null, win_rate: null, pick_rate: null };
// A literal path, so Vercel's output tracing ships this one file with every route that reads it.
const CATALOG = path.join(process.cwd(), "data", "internal", "champions.json");

const num = (v: unknown): number | null => (typeof v === "number" ? v : null);

/** Pure: slug → the four statistics; anything that is not a value reads as null. */
export function buildChampionCatalogStats(catalog: { champions?: CatalogRow[] } | null): Map<string, ChampionCatalogStat> {
  const out = new Map<string, ChampionCatalogStat>();
  for (const row of catalog?.champions ?? []) {
    if (typeof row.slug !== "string" || out.has(row.slug)) continue;
    out.set(row.slug, {
      tier: typeof row.tier === "string" ? row.tier : null,
      rank: num(row.rank),
      win_rate: num(row.win_rate),
      pick_rate: num(row.pick_rate),
    });
  }
  return out;
}

let cached: { mtime: number; stats: Map<string, ChampionCatalogStat> } | undefined;

const catalogMtime = (): number => {
  try {
    return statSync(CATALOG).mtimeMs;
  } catch {
    return -1;
  }
};

/** slug → statistics from data/internal/champions.json; empty when the file is missing. Re-read when it changes. */
export function loadChampionCatalogStats(): Map<string, ChampionCatalogStat> {
  const mtime = catalogMtime();
  if (cached && cached.mtime === mtime) return cached.stats;
  let catalog: { champions?: CatalogRow[] } | null = null;
  try {
    catalog = JSON.parse(readFileSync(CATALOG, "utf-8")) as { champions?: CatalogRow[] };
  } catch {
    catalog = null;
  }
  const stats = buildChampionCatalogStats(catalog);
  cached = { mtime, stats };
  return stats;
}

/**
 * Public roster rows with their statistics merged back in. A champion the
 * internal catalog does not know gets nulls, which the pages already render as
 * "statistics unavailable".
 */
export function withChampionCatalogStats<T extends { slug: string }>(
  rows: T[],
  stats: Map<string, ChampionCatalogStat> = loadChampionCatalogStats(),
): (T & ChampionCatalogStat)[] {
  return rows.map((row) => ({ ...row, ...(stats.get(row.slug) ?? NONE) }));
}
