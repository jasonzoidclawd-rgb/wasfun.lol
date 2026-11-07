import { readFileSync } from "node:fs";
import path from "node:path";
import { checkRateLimit, clientAddress } from "./rate-limit";

/**
 * GET /api/overlay/champion-strength — every champion's tier, win rate and
 * pick rate for the desktop overlay's champion select panel, which sets the
 * player's champion against the bench and adds up their team. The same
 * numbers the champions page shows everyone (public/data/champions.json),
 * trimmed to what the panel draws and keyed by Riot's champion id, the number
 * the League client reports. It lives under /api/overlay/ so everything the
 * overlay calls sits behind one path; the public Data API stays where it is.
 *
 * Each champion also carries what it brings a team (`roles`), from the
 * provider's per-champion game averages that the champion page's profile
 * shows everyone (owner decision 2026-10-13): damage taken and mitigated
 * (front line), damage to champions, healing and shields on teammates, and
 * seconds of crowd control, each per minute of game, plus the share of its
 * damage that is physical, magic and true when the provider splits it. The
 * answer's `roleBaseline` is the pick-weighted average champion, so the
 * overlay can set a team's total against an average team of the same size.
 * No augment statistic is in it, so the augment-stats kill switch does not
 * apply. A provider without profiles (AramHex) leaves both out.
 */

type CatalogChampion = {
  slug?: unknown;
  id?: unknown;
  tier?: unknown;
  rank?: unknown;
  win_rate?: unknown;
  pick_rate?: unknown;
};
export type ChampionsFile = { patch?: unknown; scraped_at?: unknown; champions?: CatalogChampion[] };

export type ChampionStrength = {
  /** Riot's champion key, as the client reports it in champion select. */
  id: number;
  slug: string;
  /** The site's tier letter: S+, S, A, B or C. */
  tier: string;
  rank: number | null;
  /** Percent, one decimal. */
  wr: number | null;
  pr: number | null;
};

/** Per minute of game: what a champion brings a team, from its game averages. */
export type RoleRates = {
  /** Damage taken plus damage self-mitigated. */
  front: number;
  /** Damage to champions. */
  damage: number;
  /** Healing plus shielding on teammates. */
  support: number;
  /** Seconds of crowd control on enemies. */
  cc: number;
};

/** Percent of damage to champions by type; sums to 100 (rounded). */
export type DamageMix = { physical: number; magic: number; true: number };

/**
 * `gold` (per minute) and `kda` ((kills + assists) / deaths) are the
 * champion's averages a teammate's own games are set against in the panel's
 * teammate scores; absent when the profile lacks them.
 */
export type ChampionRoles = RoleRates & { mix: DamageMix | null; gold?: number; kda?: number };

export type ChampionStrengthAnswer = {
  patch: string | null;
  updated: string | null;
  champions: (ChampionStrength & { roles?: ChampionRoles })[];
  /** The pick-weighted average champion's `roles` rates; absent without profiles. */
  roleBaseline?: RoleRates;
};

/** The parts of the internal build feed (`data/internal/champion-build-feed.json`) read here. */
export type RolesFeed = {
  champions?: Record<string, { pickRate?: unknown; profile?: Record<string, unknown> | null }>;
};

export const STRENGTH_LIMIT = { limit: 30, windowMs: 10 * 60_000 };
const TIERS = new Set(["S+", "S", "A", "B", "C"]);

const round1 = (value: number) => Math.round(value * 10) / 10;
const percent = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100 ? round1(value) : null;

const positive = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;
const round = (value: number, digits: number) => {
  const scale = 10 ** digits;
  return Math.round(value * scale) / scale;
};

/** A champion's `roles` from its profile; null without a game length or one of the four measures. */
export function championRoles(profile: Record<string, unknown> | null | undefined): ChampionRoles | null {
  if (!profile) return null;
  const minutes = positive(profile.gameDuration) && profile.gameDuration > 0 ? profile.gameDuration / 60 : null;
  const { damageTaken, damageSelfMitigated, damageToChampions, healsOnTeammates, damageShieldedOnTeammates, timeCcingOthers } =
    profile;
  if (
    minutes === null ||
    !positive(damageTaken) ||
    !positive(damageSelfMitigated) ||
    !positive(damageToChampions) ||
    !positive(healsOnTeammates) ||
    !positive(damageShieldedOnTeammates) ||
    !positive(timeCcingOthers)
  ) {
    return null;
  }
  const { physicalDamageToChampions: physical, magicDamageToChampions: magic, trueDamageToChampions: real } = profile;
  let mix: DamageMix | null = null;
  if (positive(physical) && positive(magic) && positive(real) && physical + magic + real > 0) {
    const total = physical + magic + real;
    const p = Math.round((physical / total) * 100);
    const m = Math.round((magic / total) * 100);
    mix = { physical: p, magic: m, true: Math.max(0, 100 - p - m) };
  }
  return {
    front: Math.round((damageTaken + damageSelfMitigated) / minutes),
    damage: Math.round(damageToChampions / minutes),
    support: Math.round((healsOnTeammates + damageShieldedOnTeammates) / minutes),
    cc: round(timeCcingOthers / minutes, 2),
    mix,
    ...(positive(profile.goldEarned) ? { gold: Math.round(profile.goldEarned / minutes) } : {}),
    ...(positive(profile.kda) ? { kda: round(profile.kda, 2) } : {}),
  };
}

/** Every champion's `roles` by slug, and the pick-weighted average of the four rates. */
export function computeRoles(feed: RolesFeed | null): { bySlug: Map<string, ChampionRoles>; baseline: RoleRates | null } {
  const bySlug = new Map<string, ChampionRoles>();
  const sums = { front: 0, damage: 0, support: 0, cc: 0 };
  let weights = 0;
  for (const [slug, champion] of Object.entries(feed?.champions ?? {})) {
    const roles = championRoles(champion?.profile);
    if (!roles) continue;
    bySlug.set(slug, roles);
    const weight = positive(champion.pickRate) && champion.pickRate > 0 ? champion.pickRate : 0;
    for (const key of ["front", "damage", "support", "cc"] as const) sums[key] += roles[key] * weight;
    weights += weight;
  }
  if (weights === 0) return { bySlug, baseline: null };
  return {
    bySlug,
    baseline: {
      front: Math.round(sums.front / weights),
      damage: Math.round(sums.damage / weights),
      support: Math.round(sums.support / weights),
      cc: round(sums.cc / weights, 2),
    },
  };
}

/** Champions with a client id and a tier; a row without either cannot be matched or graded. */
export function computeChampionStrength(file: ChampionsFile, feed: RolesFeed | null = null): ChampionStrengthAnswer {
  const roles = computeRoles(feed);
  const champions: ChampionStrength[] = [];
  for (const row of file.champions ?? []) {
    const id = typeof row.id === "string" ? Number(row.id) : row.id;
    if (typeof row.slug !== "string" || !Number.isInteger(id) || (id as number) <= 0) continue;
    if (typeof row.tier !== "string" || !TIERS.has(row.tier)) continue;
    const championRoles = roles.baseline ? roles.bySlug.get(row.slug) : undefined;
    champions.push({
      id: id as number,
      slug: row.slug,
      tier: row.tier,
      rank: typeof row.rank === "number" && Number.isInteger(row.rank) ? row.rank : null,
      wr: percent(row.win_rate),
      pr: percent(row.pick_rate),
      ...(championRoles ? { roles: championRoles } : {}),
    });
  }
  return {
    patch: typeof file.patch === "string" ? file.patch : null,
    updated: typeof file.scraped_at === "string" ? file.scraped_at : null,
    champions,
    ...(roles.baseline ? { roleBaseline: roles.baseline } : {}),
  };
}

export interface ChampionStrengthDeps {
  file: () => ChampionsFile | null;
  /** The internal build feed's champion profiles; null (or absent) leaves `roles` out. */
  feed?: () => RolesFeed | null;
  now?: () => number;
}

export function handleChampionStrength(request: Request, deps: ChampionStrengthDeps): Response {
  const verdict = checkRateLimit(`champion-strength:${clientAddress(request)}`, {
    ...STRENGTH_LIMIT,
    now: deps.now?.(),
  });
  if (!verdict.allowed) {
    return Response.json(
      { error: "rate-limited" },
      { status: 429, headers: { "Cache-Control": "no-store", "Retry-After": String(verdict.retryAfterSeconds) } },
    );
  }
  const file = deps.file();
  const answer = file ? computeChampionStrength(file, deps.feed?.() ?? null) : null;
  if (!answer || answer.champions.length === 0) {
    return Response.json({ error: "no-champions" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  // The data changes with the twice-daily refresh; a cached answer is at most minutes behind it.
  return Response.json(answer, {
    headers: { "Cache-Control": "public, max-age=600, s-maxage=600, stale-while-revalidate=3600" },
  });
}

/** The profiles read from the build feed, once per server instance; undefined until read. */
let rolesFeed: RolesFeed | null | undefined;

export function createChampionStrengthDeps(): ChampionStrengthDeps {
  return {
    file: () => {
      try {
        // A literal path: Vercel's file tracer bundles only what it can resolve.
        return JSON.parse(
          readFileSync(path.join(process.cwd(), "public", "data", "champions.json"), "utf-8"),
        ) as ChampionsFile;
      } catch {
        return null;
      }
    },
    feed: () => {
      if (rolesFeed !== undefined) return rolesFeed;
      try {
        // The deployment's files never change, so the 40 MB feed is read once,
        // kept as just the profiles.
        const full = JSON.parse(
          readFileSync(path.join(process.cwd(), "data", "internal", "champion-build-feed.json"), "utf-8"),
        ) as RolesFeed;
        rolesFeed = {
          champions: Object.fromEntries(
            Object.entries(full.champions ?? {}).map(([slug, row]) => [
              slug,
              { pickRate: row?.pickRate, profile: row?.profile ?? null },
            ]),
          ),
        };
      } catch {
        rolesFeed = null;
      }
      return rolesFeed;
    },
  };
}
