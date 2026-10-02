/**
 * Augment statistics for the Broadcast pages (Augments list, Home, Plan).
 *
 * Server-only: reads data/internal. Public-ladder decision (owner, 2026-09-27):
 * an augment's win and pick rate across all champions are shown on public
 * pages. Nothing here writes to public/data; pages render the numbers when
 * they are built, and the `WASFUN_AUGMENT_STATS=off` kill switch removes every
 * one of them from the next build/deploy (this module returns null and the
 * pages render no stat column).
 *
 * Measured values only:
 *   - `wrDay` / `prDay` compare the current feed with the snapshot of the day
 *     before its data date (data/internal/stats-snapshots). No snapshot, no
 *     arrow.
 *   - synergy (champions with a significantly higher WR on an augment) needs a
 *     champion's OWN denominator-backed win rate on the augment. The feed
 *     semantics are the gate: only "champion-specific" rows whose wins and
 *     games reproduce their rate can be tested; global-copy, mixed, unknown and
 *     unpublished rows stay unavailable. A pair WR is compared with the
 *     all-champion WR only when both state the same population and patch and
 *     the latter carries its own game count: unknown is never taken for equal,
 *     and a population with an unstated source or region is unknown. A listed
 *     champion keeps the wins and games behind its WR and what it measured.
 */
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { augmentStatsEnabled } from "@/lib/stats/kill-switch";
import { criticalZ, patchDataState } from "@/lib/score/movers";
import { parsePatch, sameRelease } from "@/lib/patch";
import { measuredOutcome, type PairOutcome } from "@/lib/champions/augment-pair-stats";

const DATA = path.join(process.cwd(), "data", "internal");

type StatsRow = {
  augmentId?: string;
  sourceSlug?: string;
  name?: string;
  winRate: number | null;
  pickRate: number | null;
  availability?: string;
  population?: string;
  /** written only when the WR comes from another population than the row's */
  winRatePopulation?: string;
  games?: number | null;
};
type StatsFeed = { dataDate?: string; patch?: string; provenance?: { provider?: string }; rows: StatsRow[] };

/** What a win rate measured; null where the feed does not say. */
export type WinRateOutcome = { population: string | null; patch: string | null; date: string | null; games: number | null };

export type AugmentStat = {
  /** win rate across all champions, percent */
  wr: number | null;
  /** the population, patch and date (every row is on the feed's) and game count behind `wr` */
  wrOutcome: WinRateOutcome;
  /** pick rate across all champions, percent */
  pr: number | null;
  /** change since the previous day's snapshot, points; null when unmeasured */
  wrDay: number | null;
  prDay: number | null;
};

export type AugmentStats = {
  patch: string | null;
  dataDate: string | null;
  byId: Map<string, AugmentStat>;
};

const round1 = (x: number) => Math.round(x * 10) / 10;

function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(readFileSync(path.join(DATA, file), "utf-8")) as T;
  } catch {
    return null;
  }
}

function readSnapshot(day: string): StatsFeed | null {
  const file = path.join(DATA, "stats-snapshots", day, "augment-stats-feed.json.gz");
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(gunzipSync(readFileSync(file)).toString("utf-8")) as StatsFeed;
  } catch {
    return null;
  }
}

/** A fresh salt per call: teaser picks carry no stable order to infer from. */
export const requestSalt = (): string => randomBytes(8).toString("hex");

const dayBefore = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) - 864e5).toISOString().slice(0, 10);

/**
 * Pure: join a feed with an optional previous-day feed. Only rows the source
 * lists as live carry numbers (a row it marks retired is not shown as a live
 * rate), and a 24H change is drawn only against a snapshot of the same patch.
 * The provider labels by snapshot time, so games measured before a patch went
 * live can carry the new patch's label: with the patch's release time, both
 * measurements must also fall on the same side of it. Both days must come from
 * the same provider: the gap between two providers is not a day's change.
 */
export function buildAugmentStats(feed: StatsFeed, previous: StatsFeed | null, patchStart?: string): AugmentStats {
  // No release date or no measurement dates: whether the two days straddle the release is unknown, so no 24H.
  const sameSide =
    !!previous?.dataDate && !!feed.dataDate && !!patchStart &&
    patchDataState(previous.dataDate, patchStart).predates === patchDataState(feed.dataDate, patchStart).predates;
  const sameProvider = previous?.provenance?.provider === feed.provenance?.provider;
  const samePatch = !!previous && sameRelease(previous.patch, feed.patch) && sameSide && sameProvider;
  const prev = new Map((samePatch ? previous!.rows : []).filter((r) => r.augmentId).map((r) => [r.augmentId as string, r]));
  const byId = new Map<string, AugmentStat>();
  for (const r of feed.rows) {
    if (!r.augmentId || byId.has(r.augmentId)) continue;
    if (r.availability !== "live") continue;
    const p = prev.get(r.augmentId);
    const diff = (a: number | null, b: number | null | undefined) => (a != null && b != null ? round1(a - b) : null);
    byId.set(r.augmentId, {
      wr: r.winRate,
      wrOutcome: { population: r.winRatePopulation ?? r.population ?? null, patch: feed.patch ?? null, date: feed.dataDate ?? null, games: r.games ?? null },
      pr: r.pickRate,
      wrDay: diff(r.winRate, p?.winRate),
      prDay: diff(r.pickRate, p?.pickRate),
    });
  }
  return { patch: feed.patch ?? null, dataDate: feed.dataDate ?? null, byId };
}

let cached: { mtime: number; stats: AugmentStats | null } | undefined;

/** For tests: drop the memoized stats (for example after changing the kill switch). */
export function resetAugmentStats(): void {
  cached = undefined;
}

const feedMtime = (): number => {
  try {
    return statSync(path.join(DATA, "augment-stats-feed.json")).mtimeMs;
  } catch {
    return -1;
  }
};

/** Null while the kill switch is off or the feed is missing. Re-read when the feed file changes. */
export function loadAugmentStats(): AugmentStats | null {
  if (!augmentStatsEnabled()) return null;
  const mtime = feedMtime();
  if (cached && cached.mtime === mtime) return cached.stats;
  const feed = readJson<StatsFeed>("augment-stats-feed.json");
  const start = feed?.patch
    ? readJson<{ patches?: { version: string; publishedAt?: string }[] }>("patch-metadata.json")?.patches?.find((p) => p.version === feed.patch)?.publishedAt
    : undefined;
  const stats = feed ? buildAugmentStats(feed, feed.dataDate ? readSnapshot(dayBefore(feed.dataDate)) : null, start) : null;
  cached = { mtime, stats };
  return stats;
}

// ── Synergy ────────────────────────────────────────────────────────────────

/** A listed champion: its WR on the augment, the wins and games behind it and what it measured, and its lift. */
export type SynergyRow = {
  slug: string; wr: number; lift: number; wins: number; games: number;
  population: string; patch: string; date: string | null; generatedAt: string | null; minimumGames: number | null;
};
/** Why a measured pair WR is not compared with the all-champion WR, in the order the checks run. */
const NOT_COMPARABLE = ["missing-outcome-provenance", "population-mismatch", "patch-mismatch", "baseline-without-denominator"] as const;
type NotComparable = (typeof NOT_COMPARABLE)[number];
export type Synergy =
  | { available: false; reason: "kill-switch" | "no-champion-rates" | "no-stats" | NotComparable }
  /** rows: every qualifying champion, strongest first (callers cap what they show) */
  | { available: true; rows: SynergyRow[] };

type ChampionAugmentRow = {
  augmentId?: string;
  winRate?: number | null;
  wins?: number | null;
  games?: number | null;
  /** the provider's ranking/appearance population: not the win rate's */
  population?: string;
  /** what the win rate measured; absent when the row states none */
  winRatePopulation?: string;
  winRatePatch?: string;
  winRateDate?: string;
  winRateGeneratedAt?: string;
  winRateMinimumGames?: number;
};
type BuildFeed = {
  semantics?: { "augments[].winRate"?: { status?: string } };
  champions: Record<string, { augments?: ChampionAugmentRow[] }>;
};
type Measured = PairOutcome & { winRate: number; wins: number; games: number };
type Comparable = Measured & { winRatePopulation: string; winRatePatch: string };

/**
 * "<source>/<region>" with both stated, as the lane writes it (aramgg_normalize._population, "unstated" for a missing
 * part). A missing, blank, extra or "unstated" part, in any case, is unknown.
 */
const known = (population: string | null | undefined): boolean => {
  const parts = population?.split("/") ?? [];
  return parts.length === 2 && parts.every((part) => part.trim() !== "" && part.trim().toLowerCase() !== "unstated");
};

/**
 * Null when the pair WR and the all-champion WR measured the same population and patch, with a baseline denominator.
 * A patch is known only as a patch (parsePatch): a blank, a sentinel or a malformed one is unknown, even when both
 * sides state the same one. The denominator is a whole number of games, more than none.
 */
function notComparable(pair: Measured, base: WinRateOutcome): NotComparable | null {
  if (!known(pair.winRatePopulation) || !known(base.population)) return "missing-outcome-provenance";
  if (pair.winRatePopulation !== base.population) return "population-mismatch";
  if (!parsePatch(pair.winRatePatch) || !parsePatch(base.patch)) return "missing-outcome-provenance";
  if (pair.winRatePatch !== base.patch) return "patch-mismatch";
  if (base.games == null || !Number.isInteger(base.games) || base.games <= 0) return "baseline-without-denominator";
  return null;
}

/**
 * Champions whose own WR on the augment beats its all-champion WR by at least
 * 2 points, significant at 95% confidence after a Bonferroni correction for
 * testing every champion compared (so ~170 tests don't turn noise into
 * "synergy"). Only like is compared with like (see notComparable); with
 * nothing to compare there is no claim either way, and the reason says why.
 * Pure, so it is tested without the feeds.
 */
export function computeSynergy(feed: BuildFeed, augmentId: string, global: Pick<AugmentStat, "wr" | "wrOutcome"> | null): Synergy {
  // Allow-list: only rates the feed establishes as the champion's own. "global-copy",
  // "mixed", "unknown" or a missing status all mean there is nothing to test.
  const status = feed.semantics?.["augments[].winRate"]?.status;
  if (status !== "champion-specific") return { available: false, reason: "no-champion-rates" };
  if (global?.wr == null) return { available: false, reason: "no-stats" };
  const globalWr = global.wr;
  const p = globalWr / 100;
  const excluded = new Set<NotComparable>();
  const tested: [string, Comparable][] = [];
  for (const [slug, c] of Object.entries(feed.champions)) {
    const listed = c.augments?.filter((a) => a.augmentId === augmentId) ?? [];
    // two rows for one augment: which is the champion's is unknown, so neither is tested
    if (listed.length !== 1) continue;
    const own = measuredOutcome(listed[0], status);
    if (own.winRate == null || own.games == null) continue;
    const why = notComparable(own as Measured, global.wrOutcome);
    if (why) excluded.add(why);
    else tested.push([slug, own as Comparable]);
  }
  // Nothing tested: no claim that any champion does, or does not, win more.
  if (!tested.length) return { available: false, reason: NOT_COMPARABLE.find((x) => excluded.has(x)) ?? "no-champion-rates" };
  // One-sided test at a 5% family-wise error: criticalZ is two-sided, so pass 2 × 5%.
  const zCrit = criticalZ(tested.length, 0.1);
  const rows: SynergyRow[] = [];
  for (const [slug, r] of tested) {
    const lift = r.winRate - globalWr;
    const z = lift / 100 / Math.sqrt((p * (1 - p)) / r.games);
    if (lift >= 2 && z >= zCrit) {
      rows.push({
        slug, wr: r.winRate, lift: round1(lift), wins: r.wins, games: r.games, population: r.winRatePopulation,
        patch: r.winRatePatch, date: r.winRateDate, generatedAt: r.winRateGeneratedAt, minimumGames: r.winRateMinimumGames,
      });
    }
  }
  return { available: true, rows: rows.sort((a, b) => b.lift - a.lift) };
}

export function loadSynergy(augmentId: string): Synergy {
  const stats = loadAugmentStats();
  if (!stats) return { available: false, reason: augmentStatsEnabled() ? "no-stats" : "kill-switch" };
  const feed = readJson<BuildFeed>("champion-build-feed.json");
  if (!feed) return { available: false, reason: "no-stats" };
  return computeSynergy(feed, augmentId, stats.byId.get(augmentId) ?? null);
}

// ── Patch changes ──────────────────────────────────────────────────────────

export type ChangeKind = "balance" | "bugfix" | "hotfix" | "update";
export type AugmentChange = {
  patch: string;
  kind: ChangeKind;
  date: string | null;
  url: string | null;
  /** before → after lines, when the notes give them */
  lines: { before: string | null; after: string | null }[];
};

type ChangedFile = {
  patches: Record<
    string,
    { status?: string; sources?: { patchNotes?: string; patchNotesPublishedAt?: string }; changed: { augmentId: string; evidence: string[] }[] }
  >;
};

const KIND_ORDER: ChangeKind[] = ["hotfix", "balance", "bugfix"];

export function changeKind(evidence: string[]): ChangeKind {
  const tags = evidence.map((e) => e.split(":")[1]);
  return KIND_ORDER.find((k) => tags.includes(k)) ?? "update";
}

/** "Damage per Nail: 20 - 30 ⇒ 20 - 60" → before/after with the field kept on both sides. */
export function splitChangeLine(text: string): { before: string | null; after: string | null } {
  const [lhs, rhs] = text.split("⇒").map((s) => s.trim());
  if (rhs === undefined) return { before: null, after: lhs };
  const colon = lhs.indexOf(":");
  const field = colon >= 0 ? lhs.slice(0, colon + 1) : "";
  return { before: lhs, after: field ? `${field} ${rhs}` : rhs };
}

/**
 * Per-augment change history: this patch's change kind from Riot's notes
 * (changed-augments.json) plus any before/after lines the catalog carries
 * (`recentChanges`). Keyed by augmentId.
 */
export function buildChanges(
  changed: ChangedFile | null,
  catalog: { augmentId?: string; recentChanges?: { patch: string; changes: string[] } }[],
): Map<string, AugmentChange[]> {
  const out = new Map<string, AugmentChange[]>();
  const push = (id: string, c: AugmentChange) => out.set(id, [...(out.get(id) ?? []), c]);
  for (const [patch, entry] of Object.entries(changed?.patches ?? {})) {
    for (const c of entry.changed) {
      push(c.augmentId, {
        patch,
        kind: changeKind(c.evidence),
        date: entry.sources?.patchNotesPublishedAt?.slice(0, 10) ?? null,
        url: entry.sources?.patchNotes ?? null,
        lines: [],
      });
    }
  }
  for (const a of catalog) {
    if (!a.augmentId || !a.recentChanges?.changes?.length) continue;
    const lines = a.recentChanges.changes.map(splitChangeLine);
    const same = out.get(a.augmentId)?.find((c) => c.patch === a.recentChanges!.patch);
    if (same) same.lines = lines;
    // no kind from Riot's notes for this one: say "update", never guess "balance"
    else push(a.augmentId, { patch: a.recentChanges.patch, kind: "update", date: null, url: null, lines });
  }
  for (const list of out.values()) list.sort((a, b) => b.patch.localeCompare(a.patch, undefined, { numeric: true }));
  return out;
}

export function loadChanges(catalog: Parameters<typeof buildChanges>[1]): Map<string, AugmentChange[]> {
  return buildChanges(readJson<ChangedFile>("changed-augments.json"), catalog);
}
