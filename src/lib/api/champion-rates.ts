import { readFileSync } from "node:fs";
import path from "node:path";
import { augmentStatsDisabledResponse, augmentStatsEnabled } from "@/lib/stats/kill-switch";
import { checkRateLimit } from "./rate-limit";

/**
 * GET /api/overlay/champion-rates?champion=<slug> — one champion's augment
 * win and pick rates for the desktop overlay, fetched once as a game starts so
 * the installer carries no statistics. The same numbers the champion page
 * shows everyone (owner decision 2026-10-13), trimmed to what the overlay
 * draws: rows with enough games, one decimal, no game counts or per-pick
 * splits. Off with the augment-stats kill switch.
 */

type Rarity = "silver" | "gold" | "prismatic";
type FeedRow = { augmentId?: string | null; winRate?: number | null; appearanceRate?: number | null; games?: number | null };
export type ChampionRatesFeed = {
  patch?: string | null;
  dataDate?: string | null;
  provenance?: { provider?: unknown };
  semantics?: { "augments[].winRate"?: { status?: string } };
  champions: Record<string, { augments?: FeedRow[] }>;
};
export type CatalogRow = { slug: string; augmentId?: string | null; rarity?: string | null };

export type AugmentRate = { wr: number; pr: number | null; rarity: Rarity };
export type ChampionRates = {
  provider: string | null;
  patch: string | null;
  dataDate: string | null;
  champion: string;
  augments: Record<string, AugmentRate>;
};

/** The champion pages' "not enough data" floor: fewer games than this, no rate. */
export const RATES_MIN_GAMES = 400;
/** Requests per address per window: one per game, plus room for restarts. */
export const RATES_LIMIT = { limit: 20, windowMs: 10 * 60_000 };

const RARITIES = new Set<string>(["silver", "gold", "prismatic"]);
const num = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const oneDecimal = (value: number) => Math.round(value * 10) / 10;

/** Null when the feed has no champion-specific rates or no row for `champion`. */
export function computeChampionRates(
  feed: ChampionRatesFeed,
  catalog: CatalogRow[],
  champion: string,
  minGames = RATES_MIN_GAMES,
): ChampionRates | null {
  if (feed.semantics?.["augments[].winRate"]?.status !== "champion-specific") return null;
  const rows = feed.champions[champion]?.augments;
  if (!rows) return null;
  const byId = new Map(catalog.filter((row) => row.augmentId).map((row) => [row.augmentId, row]));
  const augments: Record<string, AugmentRate> = {};
  for (const row of rows) {
    const known = row.augmentId ? byId.get(row.augmentId) : undefined;
    if (!known || !known.rarity || !RARITIES.has(known.rarity)) continue;
    if (!num(row.winRate) || !num(row.games) || row.games < minGames) continue;
    augments[known.slug] = {
      wr: oneDecimal(row.winRate),
      pr: num(row.appearanceRate) ? oneDecimal(row.appearanceRate) : null,
      rarity: known.rarity as Rarity,
    };
  }
  const provider = typeof feed.provenance?.provider === "string" ? feed.provenance.provider : null;
  return { provider, patch: feed.patch ?? null, dataDate: feed.dataDate ?? null, champion, augments };
}

export interface ChampionRatesDeps {
  statsEnabled: () => boolean;
  feed: () => ChampionRatesFeed | null;
  catalog: () => CatalogRow[];
  now?: () => number;
}

/** The caller's address as the platform's proxy reports it. */
function clientAddress(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip") || "unknown";
}

export function handleChampionRates(request: Request, deps: ChampionRatesDeps): Response {
  if (!deps.statsEnabled()) return augmentStatsDisabledResponse();
  const headers = { "Cache-Control": "private, max-age=600" };
  const champion = new URL(request.url).searchParams.get("champion") ?? "";
  if (!/^[a-z0-9-]{1,40}$/.test(champion)) {
    return Response.json({ error: "bad-champion" }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }

  const verdict = checkRateLimit(`champion-rates:${clientAddress(request)}`, { ...RATES_LIMIT, now: deps.now?.() });
  if (!verdict.allowed) {
    return Response.json(
      { error: "rate-limited" },
      { status: 429, headers: { "Cache-Control": "no-store", "Retry-After": String(verdict.retryAfterSeconds) } },
    );
  }

  const feed = deps.feed();
  if (!feed) return Response.json({ error: "no-stats" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  const rates = computeChampionRates(feed, deps.catalog(), champion);
  if (!rates) return Response.json({ error: "unknown-champion" }, { status: 404, headers });
  return Response.json(rates, { headers });
}

// Literal paths, one per file: Vercel's file tracer bundles only what it can resolve.
function parseOrNull<T>(read: () => string): T | null {
  try {
    return JSON.parse(read()) as T;
  } catch {
    return null;
  }
}

export function createChampionRatesDeps(): ChampionRatesDeps {
  return {
    statsEnabled: () => augmentStatsEnabled(),
    feed: () =>
      parseOrNull<ChampionRatesFeed>(() =>
        readFileSync(path.join(process.cwd(), "data", "internal", "champion-build-feed.json"), "utf-8"),
      ),
    catalog: () =>
      parseOrNull<{ augments: CatalogRow[] }>(() =>
        readFileSync(path.join(process.cwd(), "public", "data", "augments.json"), "utf-8"),
      )?.augments ?? [],
  };
}
