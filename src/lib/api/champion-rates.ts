import { readFileSync } from "node:fs";
import path from "node:path";
import { augmentStatsDisabledResponse, augmentStatsEnabled } from "@/lib/stats/kill-switch";
import { loadOfferModel } from "@/lib/offer-odds/load";
import { overlayOffer, type OverlayOffer } from "@/lib/offer-odds/overlay";
import { resolveBuildItems, type FeedBuilds } from "@/lib/champions/champion-builds";
import { computeChampionLoadout, type FeedLoadout } from "@/lib/champions/champion-loadout";
import type { ItemsFile } from "@/lib/items/catalog";
import en from "../../../messages/en.json";
import zhTW from "../../../messages/zh-TW.json";
import zhCN from "../../../messages/zh-CN.json";
import ja from "../../../messages/ja.json";
import ko from "../../../messages/ko.json";
import { computeOverlayBuilds, OVERLAY_LOCALES, type OverlayBuildLabels, type OverlayBuilds } from "./overlay-builds";
import { computeMostBuilt, computeOverlayRoutes, loadRouteLine, type RouteLine } from "./overlay-routes";
import { championChanges, type ChampionChanges, type OverlayChanges } from "./overlay-changes";
import { loadBuildFeed } from "@/lib/data/build-feed";
import { checkRateLimit, clientAddress } from "./rate-limit";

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
 *
 * So a badge can say how a card compares with the champion's own average
 * (ARAMKit's letter ranks within the champion; a raw win rate does not), the
 * answer carries the champion's win rate and its average at each pick
 * (`baselines`), and each row a confidence class from its game counts
 * (`conf`, `pickConf`); the counts themselves stay on the server. Augments
 * new this patch are marked on `live[]` while the game is on that patch.
 *
 * For the badge's pick-rate line each row also carries the pick rate at each
 * pick (`prPicks`, under the same games floor as `picks`), and, when the
 * champion's own win rate and pick rate with the augment can be compared with
 * the previous release of the same provider and patch, how far each moved in
 * points (`wrChange`, `prChange`, overlay-changes.ts, whatever the size) with
 * the release's date on `changeSince`.
 *
 * `pairs`: the champion's best augment pairs, the champion page's "best augment
 * pairs" block (champion-loadout.ts), by slug, best first: rows with enough
 * games and both augments in the catalog. A pair's win rate only counts games
 * long enough for both picks, so it runs far above a single card's; `vs` (its
 * win rate minus the games-weighted win rate of every listed pair) is what a
 * badge compares, never `wr` against a card's own rate.
 */

type Rarity = "silver" | "gold" | "prismatic";
/** The languages the overlay reads card names in: all 13 of the site's (`name` is English). */
const OVERLAY_NAME_FIELDS = [
  "name",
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
] as const;
type FeedRow = {
  augmentId?: string | null;
  winRate?: number | null;
  appearanceRate?: number | null;
  games?: number | null;
  sourceTier?: number | null;
  stages?: Record<string, { winRate?: number | null; pickRate?: number | null; games?: number | null }> | null;
};
export type ChampionRatesFeed = {
  patch?: string | null;
  dataDate?: string | null;
  provenance?: { provider?: unknown };
  semantics?: { "augments[].winRate"?: { status?: string } };
  champions: Record<string, { winRate?: number | null; augments?: FeedRow[]; builds?: FeedBuilds } & FeedLoadout>;
};
export type CatalogRow = {
  slug: string;
  augmentId?: string | null;
  rarity?: string | null;
  availability?: { status?: string | null } | null;
} & Partial<Record<(typeof OVERLAY_NAME_FIELDS)[number], string | null>>;

/**
 * How far a win rate can be trusted from its games: `solid` at
 * SOLID_MIN_GAMES or more (about ±2pp or better), `thin` from the
 * RATES_MIN_GAMES floor up to that.
 */
export type Confidence = "solid" | "thin";

/**
 * `tier`: ARAMKit's tier for the pair, 1 (S+) to 5 (C), as the champion page shows it.
 * `picks`: win rate by pick number ("1" to "4"), only picks with enough games;
 * `prPicks`: the pick rate at each of those picks, under the same floor.
 * `conf` / `pickConf`: the confidence class of `wr` and of each `picks` entry.
 * `wrChange`, `prChange`: points the win rate and the pick rate (all picks) moved
 * since the previous release, when measured (overlay-changes.ts); absent otherwise.
 */
export type AugmentRate = {
  wr: number;
  pr: number | null;
  rarity: Rarity;
  tier: number | null;
  picks: Record<string, number>;
  prPicks: Record<string, number>;
  conf: Confidence;
  pickConf: Record<string, Confidence>;
  wrChange?: number;
  prChange?: number;
};
/** `mostPlayed`: the pair with the most games among all listed, as the champion page marks it. */
export type AugmentPair = { augments: [string, string]; wr: number; vs: number | null; conf: Confidence; mostPlayed: boolean };
/** `newThisPatch`: among the release manifest's additions while the game is on that patch. */
export type LiveAugment = { slug: string; rarity: Rarity; names: string[]; newThisPatch?: true };
/**
 * `pool`: ARAMKit's tier (1 to 5) for every live augment the champion has a row
 * for, at any number of games: the augments a reroll can bring. Tiers only, no
 * rates, so the 400-game floor for numbers still holds.
 */
/**
 * `championWr`: the champion's own win rate. `baselines`: the games-weighted
 * win rate of all its augment rows ("all") and of each pick's rows ("1" to
 * "4"), what a card's win rate is compared with.
 */
export type ChampionRates = {
  provider: string | null;
  patch: string | null;
  dataDate: string | null;
  champion: string;
  championWr: number | null;
  baselines: Record<string, number>;
  augments: Record<string, AugmentRate>;
  pool: Record<string, number>;
  live: LiveAugment[];
  pairs: AugmentPair[];
  /** The data date of the release `wrChange` is measured against; null when none is. */
  changeSince: string | null;
};

/** The champion pages' "not enough data" floor: fewer games than this, no rate. */
export const RATES_MIN_GAMES = 400;
/** Games for a `solid` win rate; between the floor and this it is `thin`. */
export const SOLID_MIN_GAMES = 2000;
/** Requests per address per window: one per game, plus room for restarts. */
export const RATES_LIMIT = { limit: 20, windowMs: 10 * 60_000 };

const RARITIES = new Set<string>(["silver", "gold", "prismatic"]);
const num = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const oneDecimal = (value: number) => Math.round(value * 10) / 10;
const tierOf = (value: unknown) =>
  typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 5 ? value : null;
const confidence = (games: number): Confidence => (games >= SOLID_MIN_GAMES ? "solid" : "thin");

/** Null when the feed has no champion-specific rates or no row for `champion`. */
export function computeChampionRates(
  feed: ChampionRatesFeed,
  catalog: CatalogRow[],
  champion: string,
  minGames = RATES_MIN_GAMES,
  changes: ChampionChanges | null = null,
): ChampionRates | null {
  if (feed.semantics?.["augments[].winRate"]?.status !== "champion-specific") return null;
  const entry = feed.champions[champion];
  const rows = entry?.augments;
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
      ...pickRates(row.stages, minGames),
      conf: confidence(row.games),
    };
    const moved = row.augmentId ? changes?.byAugmentId[row.augmentId] : undefined;
    if (moved && num(moved.wr)) {
      augments[known.slug].wrChange = moved.wr;
      if (num(moved.pr)) augments[known.slug].prChange = moved.pr;
    }
  }
  const provider = typeof feed.provenance?.provider === "string" ? feed.provenance.provider : null;
  return {
    provider,
    patch: feed.patch ?? null,
    dataDate: feed.dataDate ?? null,
    champion,
    championWr: num(entry.winRate) ? oneDecimal(entry.winRate) : null,
    baselines: baselines(rows),
    augments,
    pool,
    live: liveAugments(catalog),
    pairs: augmentPairs(entry, byId, minGames),
    changeSince: changes?.since ?? null,
  };
}

const PICKS = ["1", "2", "3", "4"];

/**
 * Win rate and pick rate at each pick with at least `minGames` games, to one
 * decimal, with the win rate's class. The pick rate is the stage's own, as the
 * champion page's per-pick table shows it.
 */
function pickRates(
  stages: FeedRow["stages"],
  minGames: number,
): Pick<AugmentRate, "picks" | "prPicks" | "pickConf"> {
  const picks: Record<string, number> = {};
  const prPicks: Record<string, number> = {};
  const pickConf: Record<string, Confidence> = {};
  for (const pick of PICKS) {
    const stage = stages?.[pick];
    if (!stage || !num(stage.games) || stage.games < minGames) continue;
    if (num(stage.pickRate)) prPicks[pick] = oneDecimal(stage.pickRate);
    if (!num(stage.winRate)) continue;
    picks[pick] = oneDecimal(stage.winRate);
    pickConf[pick] = confidence(stage.games);
  }
  return { picks, prPicks, pickConf };
}

/**
 * The games-weighted win rate of every augment row the champion has, all
 * picks ("all") and per pick, at any number of games: the champion's own
 * average that a card is compared with. A pick with no games is left out.
 */
export function baselines(rows: FeedRow[]): Record<string, number> {
  const sums: Record<string, { wins: number; games: number }> = {};
  const add = (key: string, winRate: unknown, games: unknown) => {
    if (!num(winRate) || !num(games) || games <= 0) return;
    const sum = (sums[key] ??= { wins: 0, games: 0 });
    sum.wins += winRate * games;
    sum.games += games;
  };
  for (const row of rows) {
    add("all", row.winRate, row.games);
    for (const pick of PICKS) add(pick, row.stages?.[pick]?.winRate, row.stages?.[pick]?.games);
  }
  return Object.fromEntries(
    Object.entries(sums).map(([key, sum]) => [key, oneDecimal(sum.wins / sum.games)]),
  );
}

/** Every augment offered this patch, with its names in the overlay's languages. */
export function liveAugments(catalog: CatalogRow[], newIds: ReadonlySet<string> = new Set()): LiveAugment[] {
  const live: LiveAugment[] = [];
  for (const row of catalog) {
    if (row.availability?.status !== "confirmed_live" || !row.rarity || !RARITIES.has(row.rarity)) continue;
    const names = [
      ...new Set(OVERLAY_NAME_FIELDS.map((field) => row[field]).filter((name): name is string => !!name)),
    ];
    if (!names.length) continue;
    const augment: LiveAugment = { slug: row.slug, rarity: row.rarity as Rarity, names };
    if (row.augmentId && newIds.has(row.augmentId)) augment.newThisPatch = true;
    live.push(augment);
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
  /** The release manifest's added augments (augmentIds) and the patch they arrive in. */
  additions?: () => { patch: string; augmentIds: string[] } | null;
  /** The build-time file of win-rate changes since the previous release (overlay-changes.ts). */
  changes?: () => OverlayChanges | null;
  /** The champion's line of the newest play-routes file (overlay-routes.ts). */
  routes?: (champion: string) => RouteLine | null;
  /**
   * The champion's offer-odds inputs (offer-odds/overlay.ts) for the owner's
   * overlay test; sent only when `offerOddsOn` says so.
   */
  offer?: (champion: string) => OverlayOffer | null;
  /** WASFUN_OFFER_ODDS_OVERLAY=1: owner test only, off by default. */
  offerOddsOn?: () => boolean;
  now?: () => number;
}

function augmentPairs(entry: FeedLoadout, byId: Map<string | null | undefined, CatalogRow>, minGames: number): AugmentPair[] {
  const rows = computeChampionLoadout({ augmentPairs: entry.augmentPairs }, minGames, { augmentStats: true })?.augmentPairs ?? [];
  const out: AugmentPair[] = [];
  for (const row of rows) {
    if (row.games < minGames) continue;
    const [a, b] = row.augments.map((id) => byId.get(id)?.slug);
    if (!a || !b) continue;
    out.push({ augments: [a, b], wr: oneDecimal(row.wr), vs: row.vs, conf: confidence(row.games), mostPlayed: row.mostPlayed });
  }
  return out;
}

/**
 * The owner's expected-win-rate reroll verdict (overlay model/rerollEv.ts)
 * needs what the public rates leave out: every augment row's games (to
 * shrink thin rows toward the champion's level) and each pick's own rate and
 * games, plus the listed pairs with their games. Sent only inside the owner's
 * `offer` block (owner test, decision 2026-12-12), never in public data. Rows
 * without a rate or games are left out: the overlay reports them as a gap.
 */
export type OfferValues = {
  champion: { wr: number; games: number } | null;
  cards: Record<string, { wr: number; games: number; picks?: Record<string, [number, number]> }>;
  pairs: { augments: [string, string]; wr: number; games: number }[];
};

export function offerValues(feed: ChampionRatesFeed, catalog: CatalogRow[], champion: string): OfferValues | null {
  const entry = feed.champions[champion];
  if (!entry) return null;
  const byId = new Map(catalog.filter((row) => row.augmentId).map((row) => [row.augmentId, row.slug]));
  const ok = (wr: unknown, games: unknown): wr is number => num(wr) && num(games) && (games as number) > 0;
  const games = (entry as { games?: number | null }).games;
  const cards: OfferValues["cards"] = {};
  for (const row of entry.augments ?? []) {
    const slug = row.augmentId ? byId.get(row.augmentId) : undefined;
    if (!slug || !ok(row.winRate, row.games)) continue;
    const picks: Record<string, [number, number]> = {};
    for (const [pick, stage] of Object.entries(row.stages ?? {})) {
      if (/^[1-4]$/.test(pick) && stage && ok(stage.winRate, stage.games)) picks[pick] = [stage.winRate, stage.games as number];
    }
    cards[slug] = { wr: row.winRate, games: row.games as number, ...(Object.keys(picks).length ? { picks } : {}) };
  }
  const pairs: OfferValues["pairs"] = [];
  for (const row of entry.augmentPairs ?? []) {
    const ids = Array.isArray(row.augments) ? row.augments : [];
    const [a, b] = ids.map((id) => (typeof id === "string" ? byId.get(id) : undefined));
    if (a && b && ok(row.winRate, row.games)) pairs.push({ augments: [a, b], wr: row.winRate, games: row.games as number });
  }
  return {
    champion: ok(entry.winRate, games) ? { wr: entry.winRate as number, games: games as number } : null,
    cards,
    pairs,
  };
}

/** The caller's address as the platform's proxy reports it. */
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
  const changes = championChanges(deps.changes?.() ?? null, feed, champion);
  const catalog = deps.catalog();
  const rates = computeChampionRates(feed, catalog, champion, RATES_MIN_GAMES, changes);
  if (!rates) return Response.json({ error: "unknown-champion" }, { status: 404, headers });
  const names = deps.buildNames?.();
  const gamePatch = deps.gamePatch?.() ?? null;
  const feedBuilds = feed.champions[champion]?.builds;
  const routeLine = deps.routes?.(champion);
  const routes = names
    ? computeOverlayRoutes(
        routeLine,
        gamePatch,
        OVERLAY_LOCALES,
        names.items,
        (id, locale) => resolveBuildItems([id], names.items, locale)[id]?.name,
        (key, locale) => names.labels[locale].family[key],
        feedBuilds,
      )
    : null;
  const builds: OverlayBuilds | null = names
    ? computeOverlayBuilds(
        feedBuilds,
        names.items,
        names.labels,
        RATES_MIN_GAMES,
        (augmentId) => catalog.find((row) => row.augmentId === augmentId)?.slug,
        routes,
        computeMostBuilt(routeLine, gamePatch),
      )
    : null;
  const additions = deps.additions?.();
  if (additions && gamePatch !== null && additions.patch === gamePatch) {
    rates.live = liveAugments(catalog, new Set(additions.augmentIds));
  }
  const model = deps.offerOddsOn?.() ? (deps.offer?.(champion) ?? null) : null;
  const values = model ? offerValues(feed, catalog, champion) : null;
  const offer = model ? { ...model, ...(values ? { values } : {}) } : null;
  return Response.json({ ...rates, gamePatch, builds, ...(offer ? { offer } : {}) }, { headers });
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
    feed: () => loadBuildFeed<ChampionRatesFeed>(),
    catalog: () =>
      parseOrNull<{ augments: CatalogRow[] }>(() =>
        readFileSync(path.join(process.cwd(), "public", "data", "augments.json"), "utf-8"),
      )?.augments ?? [],
    routes: (champion) => loadRouteLine(champion),
    offerOddsOn: () => process.env.WASFUN_OFFER_ODDS_OVERLAY === "1",
    offer: (champion) => {
      try {
        return overlayOffer(loadOfferModel(), champion);
      } catch {
        return null;
      }
    },
    changes: () =>
      parseOrNull<OverlayChanges>(() =>
        readFileSync(path.join(process.cwd(), "data", "internal", "champion-augment-changes.json"), "utf-8"),
      ),
    gamePatch: () => {
      const status = parseOrNull<{ structural?: { patch?: unknown } }>(() =>
        readFileSync(path.join(process.cwd(), "public", "data", "pipeline-status.json"), "utf-8"),
      );
      return typeof status?.structural?.patch === "string" ? status.structural.patch : null;
    },
    additions: () => {
      // The reviewed manifest and Riot's own lists (augment-riot-releases.json,
      // one manifest per patch): the newest patch any of them names is the one
      // whose additions are new.
      type Manifest = { patch?: unknown; additions?: { rows?: { augmentId?: unknown }[] } };
      const reviewed = parseOrNull<Manifest>(() =>
        readFileSync(path.join(process.cwd(), "data", "internal", "augment-release-manifest.json"), "utf-8"),
      );
      const riot = parseOrNull<{ manifests?: Manifest[] }>(() =>
        readFileSync(path.join(process.cwd(), "data", "internal", "augment-riot-releases.json"), "utf-8"),
      );
      // The owner-reviewed playable-patch overrides (augment-playable-patch.json)
      // count as additions of the patch they were really playable from.
      const playable = parseOrNull<{ rows?: { augmentId?: unknown; patch?: unknown }[] }>(() =>
        readFileSync(path.join(process.cwd(), "data", "internal", "augment-playable-patch.json"), "utf-8"),
      );
      const overrides: Manifest[] = (playable?.rows ?? []).map((row) => ({ patch: row.patch, additions: { rows: [{ augmentId: row.augmentId }] } }));
      const manifests = [...(reviewed ? [reviewed] : []), ...(riot?.manifests ?? []), ...overrides].filter((manifest): manifest is Manifest & { patch: string } => typeof manifest?.patch === "string");
      if (!manifests.length) return null;
      const patchKey = (patch: string) => patch.split(".").map((part) => Number(part) || 0);
      const newer = (a: string, b: string) => {
        const [x, y] = [patchKey(a), patchKey(b)];
        return x[0] !== y[0] ? x[0] > y[0] : (x[1] ?? 0) > (y[1] ?? 0);
      };
      const patch = manifests.reduce((latest, manifest) => (newer(manifest.patch, latest) ? manifest.patch : latest), manifests[0].patch);
      const augmentIds = [
        ...new Set(
          manifests
            .filter((manifest) => manifest.patch === patch)
            .flatMap((manifest) => manifest.additions?.rows ?? [])
            .map((row) => row.augmentId)
            .filter((id): id is string => typeof id === "string"),
        ),
      ];
      return { patch, augmentIds };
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
