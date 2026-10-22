import { readFileSync } from "node:fs";
import path from "node:path";
import { augmentStatsDisabledResponse, augmentStatsEnabled } from "@/lib/stats/kill-switch";
import type { FeedBuilds } from "@/lib/champions/champion-builds";
import type { ItemsFile } from "@/lib/items/catalog";
import en from "../../../messages/en.json";
import zhTW from "../../../messages/zh-TW.json";
import zhCN from "../../../messages/zh-CN.json";
import ja from "../../../messages/ja.json";
import ko from "../../../messages/ko.json";
import { computeOverlayBuilds, type OverlayBuildLabels, type OverlayBuilds } from "./overlay-builds";
import { checkRateLimit } from "./rate-limit";

/**
 * GET /api/overlay/champion-rates?champion=<slug> — one champion's augment
 * win and pick rates and ARAMKit tiers for the desktop overlay, fetched once as
 * a game starts so the installer carries no statistics and grades follow the
 * site's data without a rebuild. The same numbers the champion page shows
 * everyone (owner decision 2026-10-13), trimmed to what the overlay draws:
 * rows with enough games, one decimal, no game counts. Each row also carries the
 * win rate at each pick (1 to 4) that has enough games, as the champion page's
 * per-pick table shows it, so a badge can show the number for the pick on
 * screen. It
 * also lists the live augments' names in the overlay's languages, so cards new
 * since the installer was built can be read, the champion's item builds
 * (overlay-builds.ts), and the reroll pool: ARAMKit's tier for every live
 * augment the champion has a row for, whatever its games, with the game's
 * patch, so the overlay can tell whether that pool is the current patch's. Off with the augment-stats kill switch, builds included:
 * the overlay asks for everything in one request per game.
 */

type Rarity = "silver" | "gold" | "prismatic";
/** The languages the overlay reads card names in. */
const OVERLAY_NAME_FIELDS = ["name", "name_zh_TW", "name_zh_CN", "name_ja", "name_ko"] as const;
type FeedRow = {
  augmentId?: string | null;
  winRate?: number | null;
  appearanceRate?: number | null;
  games?: number | null;
  sourceTier?: number | null;
  stages?: Record<string, { winRate?: number | null; games?: number | null }> | null;
};
export type ChampionRatesFeed = {
  patch?: string | null;
  dataDate?: string | null;
  provenance?: { provider?: unknown };
  semantics?: { "augments[].winRate"?: { status?: string } };
  champions: Record<string, { augments?: FeedRow[]; builds?: FeedBuilds }>;
};
export type CatalogRow = {
  slug: string;
  augmentId?: string | null;
  rarity?: string | null;
  availability?: { status?: string | null } | null;
} & Partial<Record<(typeof OVERLAY_NAME_FIELDS)[number], string | null>>;

/**
 * `tier`: ARAMKit's tier for the pair, 1 (S+) to 5 (C), as the champion page shows it.
 * `picks`: win rate by pick number ("1" to "4"), only picks with enough games.
 */
export type AugmentRate = {
  wr: number;
  pr: number | null;
  rarity: Rarity;
  tier: number | null;
  picks: Record<string, number>;
};
export type LiveAugment = { slug: string; rarity: Rarity; names: string[] };
/**
 * `pool`: ARAMKit's tier (1 to 5) for every live augment the champion has a row
 * for, at any number of games: the augments a reroll can bring. Tiers only, no
 * rates, so the 400-game floor for numbers still holds.
 */
export type ChampionRates = {
  provider: string | null;
  patch: string | null;
  dataDate: string | null;
  champion: string;
  augments: Record<string, AugmentRate>;
  pool: Record<string, number>;
  live: LiveAugment[];
};

/** The champion pages' "not enough data" floor: fewer games than this, no rate. */
export const RATES_MIN_GAMES = 400;
/** Requests per address per window: one per game, plus room for restarts. */
export const RATES_LIMIT = { limit: 20, windowMs: 10 * 60_000 };

const RARITIES = new Set<string>(["silver", "gold", "prismatic"]);
const num = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const oneDecimal = (value: number) => Math.round(value * 10) / 10;
const tierOf = (value: unknown) =>
  typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 5 ? value : null;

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
  const pool: Record<string, number> = {};
  for (const row of rows) {
    const known = row.augmentId ? byId.get(row.augmentId) : undefined;
    if (!known || !known.rarity || !RARITIES.has(known.rarity)) continue;
    const tier = tierOf(row.sourceTier);
    if (tier !== null && known.availability?.status === "confirmed_live") pool[known.slug] = tier;
    if (!num(row.winRate) || !num(row.games) || row.games < minGames) continue;
    augments[known.slug] = {
      wr: oneDecimal(row.winRate),
      pr: num(row.appearanceRate) ? oneDecimal(row.appearanceRate) : null,
      rarity: known.rarity as Rarity,
      tier,
      picks: pickRates(row.stages, minGames),
    };
  }
  const provider = typeof feed.provenance?.provider === "string" ? feed.provenance.provider : null;
  return {
    provider,
    patch: feed.patch ?? null,
    dataDate: feed.dataDate ?? null,
    champion,
    augments,
    pool,
    live: liveAugments(catalog),
  };
}

const PICKS = ["1", "2", "3", "4"];

/** Win rate at each pick with at least `minGames` games, to one decimal. */
function pickRates(stages: FeedRow["stages"], minGames: number): Record<string, number> {
  const picks: Record<string, number> = {};
  for (const pick of PICKS) {
    const stage = stages?.[pick];
    if (!stage || !num(stage.winRate) || !num(stage.games) || stage.games < minGames) continue;
    picks[pick] = oneDecimal(stage.winRate);
  }
  return picks;
}

/** Every augment offered this patch, with its names in the overlay's languages. */
export function liveAugments(catalog: CatalogRow[]): LiveAugment[] {
  const live: LiveAugment[] = [];
  for (const row of catalog) {
    if (row.availability?.status !== "confirmed_live" || !row.rarity || !RARITIES.has(row.rarity)) continue;
    const names = [
      ...new Set(OVERLAY_NAME_FIELDS.map((field) => row[field]).filter((name): name is string => !!name)),
    ];
    if (names.length) live.push({ slug: row.slug, rarity: row.rarity as Rarity, names });
  }
  return live;
}

export interface ChampionRatesDeps {
  statsEnabled: () => boolean;
  feed: () => ChampionRatesFeed | null;
  catalog: () => CatalogRow[];
  /** The item catalog and labels the builds are named from; without it the answer carries no builds. */
  buildNames?: () => { items: ItemsFile; labels: OverlayBuildLabels } | null;
  /** The game's current patch (pipeline-status.json `structural.patch`). */
  gamePatch?: () => string | null;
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
  const names = deps.buildNames?.();
  const builds: OverlayBuilds | null = names
    ? computeOverlayBuilds(feed.champions[champion]?.builds, names.items, names.labels, RATES_MIN_GAMES)
    : null;
  const gamePatch = deps.gamePatch?.() ?? null;
  return Response.json({ ...rates, gamePatch, builds }, { headers });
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
    gamePatch: () => {
      const status = parseOrNull<{ structural?: { patch?: unknown } }>(() =>
        readFileSync(path.join(process.cwd(), "public", "data", "pipeline-status.json"), "utf-8"),
      );
      return typeof status?.structural?.patch === "string" ? status.structural.patch : null;
    },
    buildNames: () => {
      const items = parseOrNull<ItemsFile>(() =>
        readFileSync(path.join(process.cwd(), "public", "data", "items.json"), "utf-8"),
      );
      return items ? { items, labels: OVERLAY_BUILD_LABELS } : null;
    },
  };
}

const label = (m: { itemBuild: { noBoots: string; family: Record<string, string> } }) => ({
  noBoots: m.itemBuild.noBoots,
  family: m.itemBuild.family,
});
const OVERLAY_BUILD_LABELS: OverlayBuildLabels = {
  en: label(en),
  "zh-TW": label(zhTW),
  "zh-CN": label(zhCN),
  ja: label(ja),
  ko: label(ko),
};
