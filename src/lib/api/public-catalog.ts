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
 * Who owns what this API serves. wasfun.lol can grant no rights over any
 * third-party part: Riot's game data stays under Riot's terms, the champion
 * statistics are the statistics provider's, named from meta.json `source` so the
 * line follows the promoted provider (stats-provider-shared.ts), and the wiki-*
 * fields are League of Legends Wiki text under the wiki's terms (no licence is
 * recorded in the repo, so none is asserted).
 */
export function buildAttribution(provider: Pick<StatsProvider, "name" | "url">) {
  return {
    source: "wasfun.lol",
    url: SITE_URL,
    license:
      "No reuse rights are granted for third-party data served here. Game data " +
      "(champion, augment and item names, text and icons) belongs to Riot Games, " +
      "via Data Dragon and CommunityDragon, and is subject to Riot Games' terms. " +
      `Champion win rates, pick rates, tiers and ranks come from ${provider.name} ` +
      `(${provider.url}); its terms apply, and wasfun.lol cannot license them. ` +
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
      covers: "champion win rates, pick rates, tiers and ranks",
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

export const ATTRIBUTION = buildAttribution(getCatalogStatsProvider());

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
