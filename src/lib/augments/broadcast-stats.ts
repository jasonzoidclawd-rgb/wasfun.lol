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
 *   - `wrDay` / `prDay` compare the current feed with the newest earlier
 *     snapshot of the same provider and patch (data/internal/stats-snapshots),
 *     at most a week back. ARAMKit publishes one release every one to three
 *     days and a snapshot is keyed by that release's date, so "the day before"
 *     is usually absent while an earlier release is not. `previousDate` says
 *     which release the change is measured against. No snapshot, no arrow.
 *   - synergy (champions with a significantly higher WR on an augment) needs a
 *     champion's OWN denominator-backed win rate on the augment. The feed
 *     semantics are the gate: only "champion-specific" rows with games can be
 *     tested; global-copy, mixed, unknown and unpublished rows stay unavailable.
 */
import { randomBytes } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { loadBuildFeed } from "@/lib/data/build-feed";
import { augmentStatsEnabled } from "@/lib/stats/kill-switch";
import { criticalZ, patchDataState } from "@/lib/score/movers";
import { sameRelease } from "@/lib/patch";
import { PICK_MIN_GAMES } from "@/lib/augments/pick-stages";
import { tierLetter, type TierLetter } from "@/lib/stats/tier-letter";
import { MAX_COMPARE_GAP_DAYS, previousSnapshotDays } from "@/lib/stats/snapshot-days";

const DATA = path.join(process.cwd(), "data", "internal");

type StatsRow = { augmentId?: string; sourceSlug?: string; name?: string; winRate: number | null; pickRate: number | null; availability?: string; games?: number | null; sourceTier?: number | null };
type StatsFeed = { dataDate?: string; patch?: string; provenance?: { provider?: string }; rows: StatsRow[] };

export type AugmentStat = {
  /** win rate across all champions, percent */
  wr: number | null;
  /** pick rate across all champions, percent */
  pr: number | null;
  /** change since the previous day's snapshot, points; null when unmeasured */
  wrDay: number | null;
  prDay: number | null;
  /** measured on fewer games than the "not enough data" floor; unknown games are never thin */
  thin: boolean;
  /** the provider's tier across all champions as S+ to C, the scale champion pages use; null when the feed gives none */
  tier: TierLetter | null;
};

export type AugmentStats = {
  patch: string | null;
  dataDate: string | null;
  /** the release the changes are measured against; null when none was comparable */
  previousDate: string | null;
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

export { MAX_COMPARE_GAP_DAYS, previousSnapshotDays };

/** The newest readable earlier snapshot, or null. */
function readPreviousSnapshot(dataDate: string): StatsFeed | null {
  const dir = path.join(DATA, "stats-snapshots");
  if (!existsSync(dir)) return null;
  for (const day of previousSnapshotDays(readdirSync(dir), dataDate)) {
    const snap = readSnapshot(day);
    if (snap) return snap;
  }
  return null;
}

/** A fresh salt per call: teaser picks carry no stable order to infer from. */
export const requestSalt = (): string => randomBytes(8).toString("hex");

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
      pr: r.pickRate,
      wrDay: diff(r.winRate, p?.winRate),
      prDay: diff(r.pickRate, p?.pickRate),
      thin: typeof r.games === "number" && r.games < PICK_MIN_GAMES,
      tier: tierLetter(r.sourceTier),
    });
  }
  return { patch: feed.patch ?? null, dataDate: feed.dataDate ?? null, previousDate: samePatch ? (previous!.dataDate ?? null) : null, byId };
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
  const stats = feed ? buildAugmentStats(feed, feed.dataDate ? readPreviousSnapshot(feed.dataDate) : null, start) : null;
  cached = { mtime, stats };
  return stats;
}

// ── Synergy ────────────────────────────────────────────────────────────────

export type SynergyRow = { slug: string; wr: number; lift: number; games: number };
export type Synergy =
  | { available: false; reason: "kill-switch" | "no-champion-rates" | "no-stats" }
  /** rows: every qualifying champion, strongest first (callers cap what they show) */
  | { available: true; rows: SynergyRow[] };

type ChampionAugmentRow = { augmentId?: string; winRate?: number | null; games?: number | null };
type BuildFeed = {
  semantics?: { "augments[].winRate"?: { status?: string } };
  champions: Record<string, { augments?: ChampionAugmentRow[] }>;
};

/**
 * Champions whose own WR on the augment beats its all-champion WR by at least
 * 2 points, significant at 95% confidence after a Bonferroni correction for
 * testing every champion that has the augment (so ~170 tests don't turn noise
 * into "synergy"). Pure, so it is tested without the feeds.
 */
export function computeSynergy(feed: BuildFeed, augmentId: string, globalWr: number | null): Synergy {
  // Allow-list: only rates the feed establishes as the champion's own. "global-copy",
  // "mixed", "unknown" or a missing status all mean there is nothing to test.
  if (feed.semantics?.["augments[].winRate"]?.status !== "champion-specific") return { available: false, reason: "no-champion-rates" };
  if (globalWr == null) return { available: false, reason: "no-stats" };
  const p = globalWr / 100;
  const tested = Object.entries(feed.champions)
    .map(([slug, c]) => [slug, c.augments?.find((a) => a.augmentId === augmentId)] as const)
    .filter((x): x is readonly [string, ChampionAugmentRow & { winRate: number; games: number }] => !!x[1] && x[1].winRate != null && !!x[1].games);
  // One-sided test at a 5% family-wise error: criticalZ is two-sided, so pass 2 × 5%.
  const zCrit = criticalZ(tested.length, 0.1);
  const rows: SynergyRow[] = [];
  for (const [slug, r] of tested) {
    const lift = r.winRate - globalWr;
    const z = lift / 100 / Math.sqrt((p * (1 - p)) / r.games);
    if (lift >= 2 && z >= zCrit) rows.push({ slug, wr: r.winRate, lift: round1(lift), games: r.games });
  }
  // If no published pair row carries a game count, nothing can be tested.
  const anyGames = Object.values(feed.champions).some((c) => c.augments?.some((a) => a.games));
  if (!anyGames) return { available: false, reason: "no-champion-rates" };
  return { available: true, rows: rows.sort((a, b) => b.lift - a.lift) };
}

export function loadSynergy(augmentId: string): Synergy {
  const stats = loadAugmentStats();
  if (!stats) return { available: false, reason: augmentStatsEnabled() ? "no-stats" : "kill-switch" };
  const feed = loadBuildFeed<BuildFeed>();
  if (!feed) return { available: false, reason: "no-stats" };
  return computeSynergy(feed, augmentId, stats.byId.get(augmentId)?.wr ?? null);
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
  /** the lines are Riot's own English patch-note bullets (no other language is collected) */
  riotText?: boolean;
};

type ChangedFile = {
  patches: Record<
    string,
    {
      status?: string;
      sources?: { patchNotes?: string; patchNotesPublishedAt?: string };
      changed: { augmentId: string; evidence: string[] }[];
      /** Riot's own bullets per augment, as the English notes print them */
      riotLines?: Record<string, string[]>;
    }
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
 * (changed-augments.json) with Riot's own bullets for it when the notes were
 * parsed for them (`riotLines`), plus any before/after lines the catalog
 * carries (`recentChanges`). Keyed by augmentId.
 */
export function buildChanges(
  changed: ChangedFile | null,
  catalog: { augmentId?: string; recentChanges?: { patch: string; changes: string[] } }[],
): Map<string, AugmentChange[]> {
  const out = new Map<string, AugmentChange[]>();
  const push = (id: string, c: AugmentChange) => out.set(id, [...(out.get(id) ?? []), c]);
  for (const [patch, entry] of Object.entries(changed?.patches ?? {})) {
    for (const c of entry.changed) {
      const riot = entry.riotLines?.[c.augmentId] ?? [];
      push(c.augmentId, {
        patch,
        kind: changeKind(c.evidence),
        date: entry.sources?.patchNotesPublishedAt?.slice(0, 10) ?? null,
        url: entry.sources?.patchNotes ?? null,
        lines: riot.map(splitChangeLine),
        ...(riot.length ? { riotText: true } : {}),
      });
    }
  }
  for (const a of catalog) {
    if (!a.augmentId || !a.recentChanges?.changes?.length) continue;
    const lines = a.recentChanges.changes.map(splitChangeLine);
    const same = out.get(a.augmentId)?.find((c) => c.patch === a.recentChanges!.patch);
    if (same) {
      same.lines = lines;
      delete same.riotText;
    }
    // no kind from Riot's notes for this one: say "update", never guess "balance"
    else push(a.augmentId, { patch: a.recentChanges.patch, kind: "update", date: null, url: null, lines });
  }
  for (const list of out.values()) list.sort((a, b) => b.patch.localeCompare(a.patch, undefined, { numeric: true }));
  return out;
}

export function loadChanges(catalog: Parameters<typeof buildChanges>[1]): Map<string, AugmentChange[]> {
  return buildChanges(readJson<ChangedFile>("changed-augments.json"), catalog);
}
