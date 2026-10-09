import { readFile } from "node:fs/promises";
import path from "node:path";
import { SITE_URL } from "@/lib/site";
import { getCatalogStatsProvider } from "@/lib/data/catalog-provider";
import type { StatsProvider } from "@/lib/data/stats-provider-shared";

/**
 * Public Data API surface. Each key maps to a sanitized file in public/data,
 * which the export pipeline (export_public_catalog.py) has already stripped of
 * member-only telemetry (augment win-rates, oracle scores, pool rules) and the
 * full combo set — public combos are an S-tier teaser only. Anything served
 * here is safe to disclose publicly; that is not a grant of reuse rights (see
 * ATTRIBUTION).
 */
export const PUBLIC_RESOURCES: Record<string, string> = {
  champions: "champions.json",
  augments: "augments.json",
  combos: "combos.json",
  items: "items.json",
  meta: "meta.json",
  "patch-notes": "patch-notes.json",
};

/**
 * Whether /api/v1/champions carries the provider's champion win rates, pick
 * rates, tiers and ranks. Only arammayhem.com's: owner decision 2026-10-09, an
 * accepted data-rights risk. ARAMGG's (ledger #21: no raw or bulk ARAMGG data)
 * or an unknown provider's are kept out of public/data by the exporter
 * (scripts/export_public_catalog.py, same meta.json host rule) and shown on
 * wasfun.lol pages only.
 */
export function servesChampionStatistics(provider: Pick<StatsProvider, "id">): boolean {
  return provider.id === "arammayhem";
}

/**
 * Who owns what this API serves. wasfun.lol can grant no rights over any
 * third-party part: Riot's game data stays under Riot's terms, the champion
 * statistics are the statistics provider's, named from meta.json `source` so the
 * line follows the promoted provider (stats-provider-shared.ts), and the wiki-*
 * fields are League of Legends Wiki text under the wiki's terms (no licence is
 * recorded in the repo, so none is asserted). When the API serves no champion
 * statistics (servesChampionStatistics), the provider is credited for the
 * pages only; the keys stay the same.
 */
export function buildAttribution(provider: Pick<StatsProvider, "id" | "name" | "url">) {
  const served = servesChampionStatistics(provider);
  return {
    source: "wasfun.lol",
    url: SITE_URL,
    license:
      "No reuse rights are granted for third-party data served here. Game data " +
      "(champion, augment and item names, text and icons) belongs to Riot Games, " +
      "via Data Dragon and CommunityDragon, and is subject to Riot Games' terms. " +
      (served
        ? `Champion win rates, pick rates, tiers and ranks come from ${provider.name} ` +
          `(${provider.url}); its terms apply, and wasfun.lol cannot license them. `
        : "This API serves no champion win rates, pick rates, tiers or ranks: they are " +
          `shown on wasfun.lol pages only, credited to ${provider.name} (${provider.url}); ` +
          "its terms apply, and wasfun.lol cannot license them. ") +
      "wasfun.lol is not endorsed by or affiliated with Riot Games. " +
      "Wiki-sourced fields (wikiDescription, wikiNotes, wikiPassives) come from the " +
      "League of Legends Wiki (https://wiki.leagueoflegends.com); its terms apply.",
    gameData: {
      owner: "Riot Games",
      via: ["Data Dragon", "CommunityDragon"],
      terms: "Riot Games' terms apply",
    },
    statistics: {
      provider: provider.name,
      url: provider.url,
      covers: served
        ? "champion win rates, pick rates, tiers and ranks"
        : "champion win rates, pick rates, tiers and ranks, shown on wasfun.lol pages only, not served by this API",
      terms: `${provider.name}'s terms apply; wasfun.lol cannot license this data`,
    },
    wiki: {
      source: "League of Legends Wiki",
      url: "https://wiki.leagueoflegends.com",
      covers: "wikiDescription, wikiNotes, wikiPassives",
      terms: "the wiki's terms apply; wasfun.lol cannot license this text",
    },
  };
}

/** The /api/v1 index's description and attribution example for a provider (see servesChampionStatistics). */
export function buildApiIndexCopy(provider: Pick<StatsProvider, "id" | "name" | "url">) {
  if (servesChampionStatistics(provider)) {
    return {
      description:
        "CORS-enabled, read-only JSON for League of Legends ARAM Mayhem: champion " +
        `win rates, tiers and ranks (statistics from ${provider.name}), ` +
        "augments, an S-tier combo teaser, items, and patch notes. Augment win rates, " +
        "fit scores and the full combo set are not exposed.",
      attributionExample:
        `Data: ${provider.name} (${provider.url}) · ` +
        `Game data: Riot Games · via wasfun.lol (${SITE_URL})`,
    };
  }
  return {
    description:
      "CORS-enabled, read-only JSON for League of Legends ARAM Mayhem: the champion " +
      "roster without statistics, augments, an S-tier combo teaser, items, and patch " +
      `notes. Champion win rates, tiers and ranks (statistics from ${provider.name}) are ` +
      "shown on wasfun.lol pages only. Augment win rates, fit scores and the full combo " +
      "set are not exposed.",
    // Nothing served here comes from the statistics provider, so it is not credited.
    attributionExample: `Game data: Riot Games · via wasfun.lol (${SITE_URL})`,
  };
}

const CATALOG_PROVIDER = getCatalogStatsProvider();
export const ATTRIBUTION = buildAttribution(CATALOG_PROVIDER);
export const API_INDEX_COPY = buildApiIndexCopy(CATALOG_PROVIDER);

export const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

/** CDN-friendly: cache an hour at the edge, serve stale for a week while revalidating. */
export const CACHE_HEADERS: Record<string, string> = {
  "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
};

export async function readPublicResource(resource: string): Promise<Record<string, unknown> | null> {
  const file = PUBLIC_RESOURCES[resource];
  if (!file) return null;
  const raw = await readFile(path.join(process.cwd(), "public", "data", file), "utf-8");
  return JSON.parse(raw) as Record<string, unknown>;
}
