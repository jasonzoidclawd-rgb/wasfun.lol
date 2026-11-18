/**
 * The v3 scoring engine: provider feeds → graded decision sets.
 *
 * What the provider's data supports decides what this computes (see
 * docs/research/2026-09-24-statistics-feeds-phase0-results.md):
 *
 * - The global augment rows drive the public cross-champion tier list.
 * - The data layer can also establish champion+augment WR as "champion-specific"
 *   when the source publishes a wins/games denominator. That truth is preserved
 *   in the feed, but the current championSet path still selects from the global
 *   posterior; wiring pair outcomes into grading is a separate model change.
 *   pooledPairPosterior is the tested primitive for that future path.
 * - Champion appearance rates remain useful only where their denominator is
 *   established. An unconfirmed appearance-rate unit is never promoted to PR.
 * - Noise uses the set's baseline rate and a LOWER BOUND on the provider's
 *   volume, fitted from its own snapshot history (volume.ts).
 * - Grading uses the lifts' pairwise covariance (section 1) on every surface.
 */
import { carriedPrior, combineOnce, type Normal } from "./carryover";
import { TAKERS_ADJUSTMENT, UNLISTED_ENVELOPE } from "./config";
import { closeNpmle } from "./close-npmle";
import { grade, isThin, MARGIN, pairwise, type Letter } from "./grade";
import { leaveOneOutLifts, type LiftSet } from "./lift";

export type Rarity = "prismatic" | "gold" | "silver";
export const RARITIES: Rarity[] = ["prismatic", "gold", "silver"];

// ── feed shapes (the parts the engine reads) ────────────────────────────────

export interface GlobalAugmentRow {
  sourceSlug: string;
  augmentId: string | null;
  name: string;
  rarity: Rarity;
  availability: string;
  winRate: number; // percent
  pickRate: number; // percent (units unconfirmed; used only as relative weights and for volume shares)
}

export interface ChampionAugmentRow {
  rarity: Rarity;
  sourceSlug: string;
  augmentId: string | null;
  appearanceRate: number; // percent
  /** percent; null when the provider publishes no champion win rate for the row */
  winRate: number | null;
  /** the pair's game count, when the provider publishes one (ARAMGG) */
  games?: number | null;
}

export interface ItemRow {
  items: { sourceSlug: string; name?: string }[] | string[];
  pickRate: number;
  winRate: number;
}

export interface ChampionRow {
  winRate: number;
  pickRate: number | null;
  patch: string;
  dataDate: string;
  augments: ChampionAugmentRow[];
  items: Record<string, ItemRow[]>;
  history?: { snapshot: string; patch: string; winRate: number; pickRate: number }[];
}

export interface Feeds {
  augmentRows: GlobalAugmentRow[];
  champions: Record<string, ChampionRow>;
  /** semantics of the champion rows' augment win rates ("not-published": the provider gives none) */
  championWinRates: "global-copy" | "champion-specific" | "mixed" | "unknown" | "not-published";
}

export interface EngineOptions {
  /** games behind the provider's snapshot, fitted by estimateVolume */
  volume: number;
  /**
   * Weight of the unlisted takers of an augment, as a fraction of a champion's
   * least-picked listed augment of that rarity. That is an upper bound only if
   * the source lists the most-picked augments, which is unverified, so the
   * grading envelope (UNLISTED_ENVELOPE) runs from 0 to the mass cap; 0.5 is
   * the central value used for the posterior mean.
   */
  unlistedTakerFraction?: number;
  /** the unlisted-share envelope, as fractions of the bound [low, high] (default UNLISTED_ENVELOPE) */
  unlistedEnvelope?: [number, number];
  /** sensitivity only: scales the per-champion total the unlisted shares are capped by */
  takersTotalScale?: number;
  /** carry-over: last patch's final posteriors, keyed by augment id */
  carryOver?: { fromPatch: string; posteriors: Record<string, Normal>; changed: Set<string> | "all" } | null;
}

// ── output shapes ───────────────────────────────────────────────────────────

export interface AugmentPosterior {
  id: string; // augmentId, or "src:<slug>" for unresolved rows (count in baselines, never shown)
  rarity: Rarity;
  resolved: boolean;
  /** raw leave-one-out lift on takers-adjusted win rates, pp */
  l: number;
  /** its noise variance, pp² */
  se2: number;
  ownSe: number;
  /** posterior mean and variance, pp / pp² */
  m: number;
  v: number;
  thin: boolean;
  /** provider numbers, shown under the letter */
  winRate: number;
  pickRate: number;
  /** percentage points the takers adjustment moved this augment */
  takersShift: number;
  /** posterior means at the takers envelope's corners (the unit hypothesis) */
  cornerM?: number[];
  carried: boolean;
  /** share of the posterior mean that comes from the option's own data */
  ownWeight: number;
  /** the lift set it belongs to and its index there, for pairwise covariance (not serialized) */
  lifts?: LiftSet;
  liftIndex?: number;
}

export interface GradedOption extends AugmentPosterior {
  letter: Letter;
  /** the letter differs between the takers envelope's corners: shown outlined */
  unitSensitive?: boolean;
  tier: number;
  order: number;
  outlined: boolean;
  planEligible: boolean;
}

// ── augments ────────────────────────────────────────────────────────────────

/**
 * Mean win rate of the champions who take each augment, weighted by how often
 * they take it (section 2, gₐ). The champions' appearance rates are their own
 * (unlike their augment win rates, they are not copies of the global row), but
 * only a few per rarity are listed. If the source lists each champion's six
 * most-picked (unverified: some lists are not in descending order), an
 * unlisted augment's share is below that champion's least-picked listed one.
 * The share is set to `unlistedFraction` of that bound, capped so that the champion's unlisted
 * augments together take no more than the mass left after its listed ones.
 * That total per rarity is the global pick rates' sum / 10 (share-of-games
 * units, 10 players a game: a hypothesis, see the phase 0 units table).
 * Caveat: the champions' win rates include the augment's own effect, which
 * slightly attenuates the shift.
 */
export function takersBaseline(feeds: Feeds, rarity: Rarity, unlistedFraction: number, totalScale = 1): {
  byAugment: Map<string, number>;
  population: number;
} {
  const champs = Object.values(feeds.champions).filter((c) => (c.pickRate ?? 0) > 0);
  const popW = champs.reduce((t, c) => t + (c.pickRate as number), 0);
  const population = champs.reduce((t, c) => t + (c.pickRate as number) * c.winRate, 0) / popW;
  const mass = new Map<string, number>();
  const sum = new Map<string, number>();
  const live = feeds.augmentRows.filter((r) => r.rarity === rarity && r.availability === "live");
  const perChampionTotal = (totalScale * live.reduce((t, r) => t + r.pickRate, 0)) / 10;
  for (const c of champs) {
    const listed = c.augments.filter((r) => r.rarity === rarity);
    const bound = listed.length ? Math.min(...listed.map((r) => r.appearanceRate)) : 0;
    const listedKeys = new Set(listed.map((r) => r.sourceSlug));
    const unlistedCount = live.filter((r) => !listedKeys.has(r.sourceSlug)).length;
    const remaining = Math.max(0, perChampionTotal - listed.reduce((t, r) => t + r.appearanceRate, 0));
    const unlistedShare = unlistedCount ? Math.min(unlistedFraction * bound, remaining / unlistedCount) : 0;
    for (const row of live) {
      const own = listed.find((r) => r.sourceSlug === row.sourceSlug);
      const share = own ? own.appearanceRate : listedKeys.size ? unlistedShare : 0;
      const w = (c.pickRate as number) * share;
      mass.set(row.sourceSlug, (mass.get(row.sourceSlug) ?? 0) + w);
      sum.set(row.sourceSlug, (sum.get(row.sourceSlug) ?? 0) + w * c.winRate);
    }
  }
  const byAugment = new Map<string, number>();
  for (const [slug, m] of mass) byAugment.set(slug, m > 0 ? (sum.get(slug) as number) / m : population);
  return { byAugment, population };
}

export function augmentPosteriors(feeds: Feeds, rarity: Rarity, opts: EngineOptions): AugmentPosterior[] {
  const rows = feeds.augmentRows.filter((r) => r.rarity === rarity && r.availability === "live" && r.pickRate > 0);
  if (rows.length < 2) return [];
  // The takers baseline weights champions by pick rate; with none it is 0/0 and
  // every letter would be graded from NaN. That is a gap, so no grades.
  if (TAKERS_ADJUSTMENT && !Object.values(feeds.champions).some((c) => (c.pickRate ?? 0) > 0)) return [];
  // The takers shift at the central assumptions and at the corners of its
  // plausible envelope: unlisted share from 0 to the mass cap (UNLISTED_ENVELOPE) × the per-champion
  // total ×0.5–×1.5 (the unit hypothesis). CLOSE is fitted on sampling noise
  // only (spec §5: fitted noise only), once per shift. The envelope's spread is
  // added to the posterior variance afterwards, and grading takes the most
  // conservative letter across the corners (gradeSet), so no letter says more
  // than the unit hypothesis supports.
  const shiftAt = (f: number, scale: number) => {
    const t = takersBaseline(feeds, rarity, f, scale);
    return rows.map((r) => (t.byAugment.get(r.sourceSlug) ?? t.population) - t.population);
  };
  const zero = rows.map(() => 0);
  const shift = TAKERS_ADJUSTMENT ? shiftAt(opts.unlistedTakerFraction ?? 0.5, opts.takersTotalScale ?? 1) : zero;
  // The envelope's four corners, plus f = min(mid, 1× the listed minimum) and the scale midpoints.
  const [lo, hi] = opts.unlistedEnvelope ?? UNLISTED_ENVELOPE;
  const mid = Math.min((lo + hi) / 2, 1);
  const corners = TAKERS_ADJUSTMENT
    ? [
        [lo, 0.5], [lo, 1.5], [hi, 0.5], [hi, 1.5],
        [mid, 0.5], [mid, 1.5], [lo, 1], [hi, 1],
      ].map(([f, scale]) => shiftAt(f, scale))
    : [];
  const systematic = rows.map((_, i) => {
    const xs = [shift[i], ...corners.map((c) => c[i])];
    return ((Math.max(...xs) - Math.min(...xs)) / 2) ** 2; // pp²
  });
  const fit = (sh: number[]) => {
    const lifts = leaveOneOutLifts(
      rows.map((r, i) => ({
        id: r.augmentId ?? `src:${r.sourceSlug}`,
        p: r.pickRate,
        w: (r.winRate - sh[i]) / 100,
        n: (r.pickRate / 100) * opts.volume,
      })),
    );
    const post = closeNpmle(rows.map((r, i) => ({ id: lifts.ids[i], l: lifts.lift[i], se2: lifts.se2[i], p: r.pickRate })));
    return { lifts, post };
  };
  const { lifts, post } = fit(shift);
  const cornerFits = corners.map(fit);
  return rows.map((r, i) => {
    let { m, v } = post[i];
    let ownWeight = post[i].ownWeight;
    let carried = false;
    const id = lifts.ids[i];
    const last = opts.carryOver?.posteriors[id];
    if (opts.carryOver && last) {
      // Dormant while CARRY_OVER_ENABLED is false. Note it combines a normal
      // prior with the raw lift and so drops the CLOSE shape for carried rows.
      const changed = opts.carryOver.changed === "all" || opts.carryOver.changed.has(id);
      const combined = combineOnce(carriedPrior(last, changed), {
        kind: "patch-to-date",
        snapshotDate: "current",
        l: lifts.lift[i],
        se2: lifts.se2[i],
      });
      m = combined.m;
      v = combined.v;
      ownWeight = combined.v / lifts.se2[i];
      carried = true;
    }
    const vTotal = v + systematic[i];
    return {
      id,
      rarity,
      resolved: !!r.augmentId,
      l: lifts.lift[i],
      se2: lifts.se2[i],
      ownSe: lifts.ownSe[i],
      m,
      v: vTotal,
      thin: isThin(lifts.ownSe[i], v),
      winRate: r.winRate,
      pickRate: r.pickRate,
      takersShift: shift[i],
      cornerM: cornerFits.map((c) => c.post[i].m),
      carried,
      ownWeight,
      lifts,
      liftIndex: i,
    };
  });
}

/** Pairwise covariance of two posteriors from the same lift set (0 across sets). */
export function posteriorCovariance(a: AugmentPosterior, b: AugmentPosterior): number {
  if (!a.lifts || a.lifts !== b.lifts || a.liftIndex === undefined || b.liftIndex === undefined) return 0;
  return a.ownWeight * b.ownWeight * a.lifts.cov(a.liftIndex, b.liftIndex);
}

/** Grade a set of posteriors (a tier list, or one champion's pool). */
const EXTREMITY: Record<Letter, number> = { S: 2, A: 1, B: 0, C: -1, D: -2 };

/** The most conservative of several letters for one option: toward B, and B when they disagree in sign. */
export function conservativeLetter(letters: Letter[]): Letter {
  const e = letters.map((l) => EXTREMITY[l]);
  if (e.some((x) => x > 0) && e.some((x) => x < 0)) return "B";
  return letters.reduce((best, l) => (Math.abs(EXTREMITY[l]) < Math.abs(EXTREMITY[best]) ? l : best));
}

/**
 * Grade a set of posteriors (a tier list, or one champion's pool), with the
 * lifts' pairwise covariance. When the set carries takers-envelope corners, it
 * is graded at each corner too; an option shows the most conservative of its
 * letters and is outlined if they disagree.
 */
export function gradeSet(options: AugmentPosterior[]): GradedOption[] {
  const cov = (i: number, j: number) => posteriorCovariance(options[i], options[j]);
  const central = grade(options.map((o) => ({ id: o.id, m: o.m, v: o.v, thin: o.thin })), cov);
  const cornerCount = Math.min(...options.map((o) => o.cornerM?.length ?? 0));
  const cornerGrades = Array.from({ length: Number.isFinite(cornerCount) ? cornerCount : 0 }, (_, k) =>
    grade(options.map((o) => ({ id: o.id, m: (o.cornerM as number[])[k], v: o.v, thin: o.thin })), cov),
  );
  const chosen = options.map((_, i) => conservativeLetter([central[i].letter, ...cornerGrades.map((g) => g[i].letter)]));
  // Per-option conservatism can break the order (an option drops to B while
  // one below it keeps A). Restore it along the central order, moving letters
  // only toward B: above B, no option outranks the one above it; below B, no
  // option is worse than the one below it.
  const byOrder = options.map((_, i) => i).sort((a, b) => central[a].order - central[b].order);
  const rank = (l: Letter) => EXTREMITY[l];
  const letterOf = (r: number) => (Object.keys(EXTREMITY) as Letter[]).find((l) => EXTREMITY[l] === r) as Letter;
  for (let k = 1; k < byOrder.length; k++) {
    const [above, here] = [byOrder[k - 1], byOrder[k]];
    if (rank(chosen[here]) > 0 && rank(chosen[here]) > rank(chosen[above])) chosen[here] = letterOf(Math.max(rank(chosen[above]), 0));
  }
  for (let k = byOrder.length - 2; k >= 0; k--) {
    const [here, below] = [byOrder[k], byOrder[k + 1]];
    if (rank(chosen[here]) < 0 && rank(chosen[here]) < rank(chosen[below])) chosen[here] = letterOf(Math.min(rank(chosen[below]), 0));
  }
  return options.map((o, i) => {
    const letters = [central[i].letter, ...cornerGrades.map((g) => g[i].letter)];
    const letter = chosen[i];
    const unitSensitive = new Set(letters).size > 1 || letter !== central[i].letter;
    return {
      ...o,
      ...central[i],
      id: o.id,
      letter,
      unitSensitive,
      outlined: central[i].outlined || unitSensitive,
      planEligible: central[i].planEligible && !unitSensitive,
    };
  });
}

/** Tier list for one rarity: every resolved live augment, across all champions. */
export function tierList(feeds: Feeds, rarity: Rarity, opts: EngineOptions): GradedOption[] {
  return gradeSet(augmentPosteriors(feeds, rarity, opts).filter((p) => p.resolved));
}

/**
 * One champion's decision set for a rarity: the augments in its pool.
 * Today this selects from the global posterior even when the data layer also
 * carries champion-specific pair outcomes. Pair-aware grading is intentionally
 * a separate model change.
 */
export function championSet(global: AugmentPosterior[], poolIds: Iterable<string>): GradedOption[] {
  const pool = new Set(poolIds);
  return gradeSet(global.filter((p) => pool.has(p.id)));
}

/**
 * Primitive for a future pair-aware grading path: prior gₐ + βk with variance
 * τ² + var(gₐ), shrunk toward the champion's own lift by its precision.
 * It is tested but not yet wired into championSet.
 */
export function pooledPairPosterior(prior: Normal, own: { l: number; se2: number } | null): Normal & { ownWeight: number } {
  if (!own) return { ...prior, ownWeight: 0 };
  const s = prior.v / (prior.v + own.se2);
  return { m: prior.m + s * (own.l - prior.m), v: s * own.se2, ownWeight: s };
}

// ── champions (Swap check), boots, build orders ─────────────────────────────

export interface GradedRow {
  id: string;
  winRate: number;
  pickRate: number;
  l: number;
  m: number;
  v: number;
  ownSe: number;
  thin: boolean;
  letter: Letter;
  tier: number;
  order: number;
  outlined: boolean;
  /** posterior covariance with another row of the same set, by position (not serialized) */
  cov?: (i: number, j: number) => number;
}

function gradeRows(rows: { id: string; p: number; w: number; n: number }[], shrink = true): GradedRow[] {
  const lifts = leaveOneOutLifts(rows);
  const post = shrink
    ? closeNpmle(rows.map((r, i) => ({ id: r.id, l: lifts.lift[i], se2: lifts.se2[i], p: r.p })))
    : rows.map((r, i) => ({ m: lifts.lift[i], v: lifts.se2[i] }));
  const weight = post.map((q) => ("ownWeight" in q ? (q as { ownWeight: number }).ownWeight : 1));
  const cov = (i: number, j: number) => weight[i] * weight[j] * lifts.cov(i, j);
  const g = grade(
    rows.map((r, i) => ({ id: r.id, m: post[i].m, v: post[i].v, thin: isThin(lifts.ownSe[i], post[i].v) })),
    cov,
  );
  return rows.map((r, i) => ({
    id: r.id,
    winRate: r.w * 100,
    pickRate: r.p,
    l: lifts.lift[i],
    m: post[i].m,
    v: post[i].v,
    ownSe: lifts.ownSe[i],
    thin: isThin(lifts.ownSe[i], post[i].v),
    letter: g[i].letter,
    tier: g[i].tier,
    order: g[i].order,
    outlined: g[i].outlined,
    cov,
  }));
}

/** Champion letters vs the field (Swap check). Baseline: pick-weighted mean of the other champions. */
export function championLetters(feeds: Feeds, opts: EngineOptions): GradedRow[] {
  const rows = Object.entries(feeds.champions)
    .filter(([, c]) => (c.pickRate ?? 0) > 0)
    .map(([slug, c]) => ({ id: slug, p: c.pickRate as number, w: c.winRate / 100, n: ((c.pickRate as number) / 100) * opts.volume }));
  return gradeRows(rows);
}

/** Boots on one champion: a decision set whose pick rates must sum to 1.02 or less. */
export function bootsSet(champion: ChampionRow, opts: EngineOptions): GradedRow[] | null {
  const boots = champion.items.boots ?? [];
  const total = boots.reduce((t, b) => t + b.pickRate, 0);
  if (boots.length < 2 || total > 102 || !champion.pickRate) return null;
  const games = (champion.pickRate / 100) * opts.volume;
  return gradeRows(
    boots.map((b) => ({ id: itemKey(b), p: b.pickRate, w: b.winRate / 100, n: (b.pickRate / 100) * games })),
  );
}

export function itemKey(row: ItemRow): string {
  return row.items.map((i) => (typeof i === "string" ? i : i.sourceSlug)).join(">");
}

export interface BuildOrder {
  id: string;
  winRate: number;
  pickRate: number;
  rank: number;
  mostBuilt: boolean;
  /** the noise can't separate it from the path ranked just above */
  closeCallWithAbove: boolean;
  thin: boolean;
}

export const BUILD_FLOOR = 1.0; // % of the champion's games
export const COMPLETION_CAVEAT =
  "Win rate counts only games that finished the path, so compare paths with each other, not with the champion's overall win rate.";

/**
 * Build orders: ranked by win rate among paths built in at least 1% of the
 * champion's games; pick rate shown; the most-built path tagged; neighbours the
 * noise can't separate (baseline-rate noise, the 0.5 pp margin) marked close
 * calls. Never graded: a path's win rate counts only games that finished it.
 */
export function buildOrders(champion: ChampionRow, opts: EngineOptions): { ranked: BuildOrder[]; rare: string[] } {
  const core = champion.items.core ?? [];
  if (!champion.pickRate || core.length === 0) return { ranked: [], rare: [] };
  const b0 = champion.winRate / 100;
  const games = (champion.pickRate / 100) * opts.volume;
  const se = (p: number) => Math.sqrt((b0 * (1 - b0)) / Math.max(1, (p / 100) * games)) * 100;
  const most = core.reduce((a, b) => (b.pickRate > a.pickRate ? b : a));
  const eligible = core.filter((b) => b.pickRate >= BUILD_FLOOR).sort((a, b) => b.winRate - a.winRate);
  const ranked = eligible.map((b, i) => {
    const up = eligible[i - 1];
    const close = !!up && pairwise(up.winRate, se(up.pickRate) ** 2, b.winRate, se(b.pickRate) ** 2, 0, MARGIN) < 0.8;
    return {
      id: itemKey(b),
      winRate: b.winRate,
      pickRate: b.pickRate,
      rank: i + 1,
      mostBuilt: b === most,
      closeCallWithAbove: close,
      thin: se(b.pickRate) >= 1.5,
    };
  });
  const rare = core.filter((b) => b.pickRate < BUILD_FLOOR).map(itemKey);
  return { ranked, rare };
}
