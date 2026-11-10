import { readFileSync } from "node:fs";
import path from "node:path";
import { ROLES, type Role } from "@/lib/augments/augment-champions";

/**
 * ARAMKit's item, rarity-odds and map files for the release the statistics
 * feeds came from (data/internal/aramkit-extras.json, written by
 * scripts/fetch_aramkit_extras.py), plus two numbers derived from the build
 * feed the pages already read (each augment's high-rank win rate, each role's
 * side win rates).
 *
 * Internal, server-only: pages render a few rates, never game counts, and the
 * file is never copied to public/data. Rarity odds and augment rates are
 * augment statistics, so their callers drop them while the kill switch is off.
 * ARAMKit's item tier letters are not read: items are graded by build rate only.
 */

type Cell = { games?: number; winRate?: number; pickRate?: number };
type ExtrasItem = { id?: string; name?: string; all?: Cell; slots?: Record<string, Cell>; roles?: Record<string, Cell> };
type Odds = Partial<Record<Rarity, number>>;
export type Rarity = "silver" | "gold" | "prismatic";
export const RARITY_ORDER: readonly Rarity[] = ["silver", "gold", "prismatic"];

export type AramkitExtras = {
  dataVersion?: string;
  dataDate?: string;
  items?: Record<string, ExtrasItem>;
  rarity?: {
    stages?: Record<string, { games?: number; odds?: Odds }>;
    next?: Record<string, Partial<Record<Rarity, { games?: number; odds?: Odds }>>>;
  };
  maps?: { id?: number; slug?: string; games?: number; share?: number; blueWinRate?: number; redWinRate?: number; durationSeconds?: number }[];
};

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

let cached: AramkitExtras | null = null;

/**
 * Pure: the extras only while they belong to the release the promoted feeds came from. When
 * another provider holds the feeds (the AramHex gap lane at the start of a patch), ARAMKit's
 * older item and map rates would sit beside another provider's numbers, so they are dropped.
 */
export function extrasForFeed(doc: AramkitExtras | null, feedDataVersion: unknown): AramkitExtras | null {
  if (!doc || typeof doc.dataVersion !== "string" || doc.dataVersion !== feedDataVersion) return null;
  return doc;
}

const readInternal = (file: string): unknown =>
  JSON.parse(readFileSync(path.join(process.cwd(), "data", "internal", file), "utf-8"));

/** The file, or null when it is missing, unreadable or not the promoted feeds' release. Cached in production like the build feed. */
export function loadAramkitExtras(): AramkitExtras | null {
  const production = process.env.NODE_ENV === "production";
  if (production && cached) return cached;
  try {
    const feed = readInternal("augment-stats-feed.json") as { dataVersion?: unknown };
    const doc = extrasForFeed(readInternal("aramkit-extras.json") as AramkitExtras, feed?.dataVersion);
    if (production && doc) cached = doc;
    return doc;
  } catch {
    return null;
  }
}

export type RateCell = { wr: number; pr: number };
export type ItemPerformance = {
  all: RateCell;
  /** win and pick rate when it is the champion's Nth finished item, 1..6 */
  slots: (RateCell & { slot: number })[];
  /** by the buyer's class, in the site's role order */
  roles: (RateCell & { role: Role })[];
};

function cell(c: Cell | undefined, minGames: number): RateCell | null {
  return c && num(c.games) && c.games >= minGames && num(c.winRate) && num(c.pickRate) ? { wr: c.winRate, pr: c.pickRate } : null;
}

/** One item's rates by its English name; rows under `minGames` games are left out. */
export function itemPerformance(doc: AramkitExtras | null, name: string, minGames: number): ItemPerformance | null {
  const it = doc?.items?.[name.toLowerCase()];
  const all = cell(it?.all, minGames);
  if (!it || !all) return null;
  const slots = Object.entries(it.slots ?? {})
    .flatMap(([slot, c]) => {
      const r = cell(c, minGames);
      return r ? [{ slot: Number(slot), ...r }] : [];
    })
    .sort((a, b) => a.slot - b.slot);
  const roles = ROLES.flatMap((role) => {
    const r = cell(it.roles?.[role], minGames);
    return r ? [{ role, ...r }] : [];
  });
  return { all, slots, roles };
}

export type RarityOdds = {
  /** each augment pick's chance of being silver, gold or prismatic */
  picks: { pick: number; odds: Record<Rarity, number> }[];
  /** the next pick's odds after each rarity, per step ("1-2" = after pick 1) */
  next: { step: string; from: Rarity; odds: Record<Rarity, number> }[];
};

function fullOdds(o: Odds | undefined): Record<Rarity, number> | null {
  if (!o || !RARITY_ORDER.every((r) => num(o[r]))) return null;
  return { silver: o.silver!, gold: o.gold!, prismatic: o.prismatic! };
}

export function rarityOdds(doc: AramkitExtras | null): RarityOdds | null {
  const stages = doc?.rarity?.stages;
  if (!stages) return null;
  const picks = Object.entries(stages)
    .flatMap(([pick, s]) => {
      const odds = fullOdds(s.odds);
      return odds ? [{ pick: Number(pick), odds }] : [];
    })
    .sort((a, b) => a.pick - b.pick);
  if (!picks.length) return null;
  const next = Object.entries(doc?.rarity?.next ?? {})
    .sort(([a], [b]) => a.localeCompare(b))
    .flatMap(([step, byFrom]) =>
      RARITY_ORDER.flatMap((from) => {
        const odds = fullOdds(byFrom[from]?.odds);
        return odds ? [{ step, from, odds }] : [];
      }),
    );
  return { picks, next };
}

export type MapSide = { slug: string; share: number; blue: number; red: number; durationSeconds: number };

/** The maps that were played, most played first. */
export function mapSides(doc: AramkitExtras | null): MapSide[] {
  return (doc?.maps ?? []).flatMap((m) =>
    m.slug && num(m.share) && m.share > 0 && num(m.blueWinRate) && num(m.redWinRate) && num(m.durationSeconds)
      ? [{ slug: m.slug, share: m.share, blue: m.blueWinRate, red: m.redWinRate, durationSeconds: m.durationSeconds }]
      : [],
  );
}

// ── derived from the build feed ─────────────────────────────────────────────

type Sides = { blue?: number; red?: number };
type FeedAugment = { augmentId?: string | null; games?: number; winRate?: number; high?: { games?: number; winRate?: number } | null };
export type BracketFeed = {
  champions?: Record<string, { games?: number; sideWinRate?: Sides | null; augments?: FeedAugment[] }>;
};

export type AugmentHigh = { wr: number; all: number };

const highCache = new WeakMap<object, Map<string, AugmentHigh>>();

/**
 * Each augment's win rate in the provider's high-rank bracket: every
 * champion's pair rows for the augment added up, weighted by games (the same
 * sum gives back the augment's all-ranks rate, `all`). Augments under
 * `minGames` high-rank games are left out.
 */
export function augmentHighRates(feed: BracketFeed, minGames: number): Map<string, AugmentHigh> {
  const hit = highCache.get(feed);
  if (hit) return hit;
  const sums = new Map<string, { g: number; w: number; hg: number; hw: number }>();
  for (const champ of Object.values(feed.champions ?? {})) {
    for (const a of champ.augments ?? []) {
      if (!a.augmentId || !num(a.games) || !num(a.winRate)) continue;
      const s = sums.get(a.augmentId) ?? { g: 0, w: 0, hg: 0, hw: 0 };
      s.g += a.games;
      s.w += a.games * a.winRate;
      if (num(a.high?.games) && num(a.high?.winRate)) {
        s.hg += a.high.games;
        s.hw += a.high.games * a.high.winRate;
      }
      sums.set(a.augmentId, s);
    }
  }
  const out = new Map<string, AugmentHigh>();
  const r2 = (v: number) => Math.round(v * 100) / 100;
  for (const [id, s] of sums) {
    if (s.hg >= minGames && s.g > 0) out.set(id, { wr: r2(s.hw / s.hg), all: r2(s.w / s.g) });
  }
  highCache.set(feed, out);
  return out;
}

export type RoleSide = { role: Role; blue: number; red: number };

/** Blue and red side win rate by the champions' main class, weighted by each champion's games. */
export function roleSides(feed: BracketFeed, roleOf: (slug: string) => string | undefined): RoleSide[] {
  const sums = new Map<Role, { g: number; b: number; r: number }>();
  for (const [slug, champ] of Object.entries(feed.champions ?? {})) {
    const role = roleOf(slug) as Role | undefined;
    const side = champ.sideWinRate;
    if (!role || !ROLES.includes(role) || !num(champ.games) || !num(side?.blue) || !num(side?.red)) continue;
    const s = sums.get(role) ?? { g: 0, b: 0, r: 0 };
    s.g += champ.games;
    s.b += champ.games * side.blue;
    s.r += champ.games * side.red;
    sums.set(role, s);
  }
  const r1 = (v: number) => Math.round(v * 10) / 10;
  return ROLES.flatMap((role) => {
    const s = sums.get(role);
    return s && s.g > 0 ? [{ role, blue: r1(s.b / s.g), red: r1(s.r / s.g) }] : [];
  });
}
