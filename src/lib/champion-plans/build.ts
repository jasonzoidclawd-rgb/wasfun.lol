/**
 * A champion's plan (Broadcast): every offered augment in each rarity, with a
 * win rate, pick rate and a one-line reason.
 *
 * When the provider's per-champion rows are the champion's own (feed semantics
 * "champion-specific", passed in as `champion`), WR, PR and games are the
 * champion's own with that augment, with the per-pick split for the pick
 * filter (owner decision 2026-10-13 #25: per-champion and per-pick augment
 * numbers are public). Otherwise WR/PR are the augment's all-champion values
 * with their measured 24H changes, plus the source's appearance rate.
 *
 * Ordering is rarity, then win rate descending (rows under the minimum games
 * after the rest), then localized name — facts the visitor can already see. The engine's graded order is deliberately
 * NOT used here: it is a private grading value, and sorting the public table by
 * it would publish a member signal as row position. Grade letters are likewise
 * not shipped. Server-only; null while the kill switch is off.
 */
import type { PickPayload } from "@/lib/score/pick-payload";
import type { AugmentStats } from "@/lib/augments/broadcast-stats";
import type { ChampionAugmentRow, ChampionAugmentTable } from "@/lib/champions/champion-stats-detail";

export const PLAN_RARITIES = ["prismatic", "gold", "silver"] as const;
export type PlanWhy =
  | { kind: "fits"; tags: string[] }
  | { kind: "any" }
  | { kind: "strong" }
  // empirical: from the champion's own numbers against the augment's usual edge
  | { kind: "better" }
  | { kind: "worse" }
  | { kind: "par" }
  | { kind: "rare" }
  | { kind: "bestPick"; pick: string };

/** Points a row must sit from the augment's usual edge, or a pick from the others, to be called out. */
export const REASON_GAP = 2;

/**
 * The reason a measured row earns from numbers alone. "Relative lift" is the
 * champion's lift with the augment (its WR with it minus its WR overall) less
 * the augment's usual edge (its all-champion WR minus 50), so an augment that
 * wins everywhere is not credited to this champion. Fable review 2026-10-27:
 * across 38,110 Plan rows a kit-tag match moved this by ~0.3 points, while a
 * third of measured rows sit 2+ points from zero.
 */
export function empiricalWhy(
  mine: Pick<ChampionAugmentRow, "lift" | "games" | "stages">,
  globalWr: number | null,
  minGames: number,
): PlanWhy | null {
  if (mine.lift === null || globalWr === null) return null;
  if (mine.games < minGames) return { kind: "rare" };
  const rel = mine.lift - (globalWr - 50);
  if (rel >= REASON_GAP) return { kind: "better" };
  if (rel <= -REASON_GAP) return { kind: "worse" };
  const picks = Object.entries(mine.stages)
    .filter(([, s]) => s.games >= minGames)
    .sort((a, b) => b[1].wr - a[1].wr);
  if (picks.length >= 2 && picks[0][1].wr - picks[1][1].wr >= REASON_GAP) return { kind: "bestPick", pick: picks[0][0] };
  return { kind: "par" };
}

export type PlanRow = {
  n: number;
  augmentId: string;
  slug: string;
  name: string;
  icon: string;
  rarity: string;
  /** the champion's own win rate (scope "champion") or the all-champion one (scope "global"); null when unmeasured */
  wr: number | null;
  wrDay: number | null;
  /** the champion's own pick rate (scope "champion") or the all-champion one (scope "global") */
  pr: number | null;
  prDay: number | null;
  /** games behind wr; scope "champion" only */
  games: number | null;
  /** pick → the champion's own numbers at that pick; scope "champion" only */
  stages: Record<string, { wr: number; pr: number | null; games: number }>;
  /** provider appearance rate for this champion+augment pair; not a pick rate; scope "global" only */
  seen: number | null;
  why: PlanWhy;
};

export type ChampionPlan = {
  patch: string;
  /** whose numbers WR/PR are: the champion's own, or each augment's across all champions */
  scope: "champion" | "global";
  /** picks with a per-pick split (scope "champion"), ascending */
  picks: string[];
  minGames: number;
  /** where each row's reason comes from: kit tags, or the champion's own numbers (champion scope only) */
  reasons: "kit" | "empirical";
  columns: { rarity: (typeof PLAN_RARITIES)[number]; rows: PlanRow[] }[];
};

/** Rarity-column order: enough games first, then WR desc, unmeasured last, then name. */
export function comparePlanRows(
  a: { wr: number | null; games: number | null; name: string },
  b: { wr: number | null; games: number | null; name: string },
  minGames: number,
  collator: Intl.Collator,
): number {
  if ((a.wr === null) !== (b.wr === null)) return a.wr === null ? 1 : -1; // unmeasured rows sort after measured ones
  const thinA = a.games !== null && a.games < minGames;
  const thinB = b.games !== null && b.games < minGames;
  if (thinA !== thinB) return thinA ? 1 : -1;
  if (a.wr !== null && b.wr !== null && a.wr !== b.wr) return b.wr - a.wr;
  return collator.compare(a.name, b.name);
}

type CatalogRow = { augmentId?: string; slug: string; icon: string; rarity: string; kit_tags?: string[] };

export function buildChampionPlan(opts: {
  payload: PickPayload;
  championKit: string[];
  catalog: CatalogRow[];
  stats: AugmentStats | null;
  /** the champion's own augment rows, present only when the feed is champion-specific */
  champion?: ChampionAugmentTable | null;
  /** below this many games a champion row is ranked after the rest */
  minGames?: number;
  /** used only for the display-name tie-break, so ordering is stable per locale */
  locale?: string;
  /** "empirical" takes each measured row's reason from its numbers; kit tags remain the fallback */
  reasons?: "kit" | "empirical";
}): ChampionPlan {
  const { payload, championKit, catalog, stats, champion, locale, minGames = 0 } = opts;
  const reasons = opts.reasons === "empirical" && champion ? "empirical" : "kit";
  const byId = new Map(catalog.filter((a) => a.augmentId).map((a) => [a.augmentId as string, a]));
  const kit = new Set(championKit);
  const collator = new Intl.Collator(locale || "en");
  const own = champion ? new Map(champion.rows.map((r) => [r.augmentId, r])) : null;
  const columns = PLAN_RARITIES.map((rarity) => ({
    rarity,
    rows: [...(payload.rarities[rarity] ?? [])]
      .flatMap((card) => {
        const cat = byId.get(card.id);
        if (!cat) return [];
        // Champion scope: the champion's own row. The provider's rows are the
        // champion's augment pool: an augment it measures on other champions
        // but never on this one is not offered to this champion (cross-checked
        // against ARAMGG on 59 champions, 2026-10-29: 6 of 5,268 such pairs
        // listed there, each under 0.05% of picks), so it is left out. One it
        // measures nowhere yet (new this patch) stays listed, unmeasured.
        // Global scope: the global feed's value joined by augment id, never the
        // provider's per-champion copy. Neither falls back to the other.
        const mine = own?.get(card.id);
        if (own && !mine && stats?.byId.has(card.id)) return [];
        const wr = own ? (mine?.wr ?? null) : (stats?.byId.get(card.id)?.wr ?? null);
        return [{ card, cat, mine, wr, games: own ? (mine?.games ?? null) : null, name: card.name }];
      })
      // Free ordering is explainable from what the visitor can see: rarity,
      // then win rate, then the localized name. It deliberately does NOT
      // use the engine's graded order — that is a private grading value, and
      // ordering by it would leak a member signal into the public surface.
      .sort((a, b) => comparePlanRows(a, b, minGames, collator))
      .map(({ card, cat, mine, wr, games }, i): PlanRow => {
        const tags = cat.kit_tags ?? [];
        const hits = tags.filter((t) => kit.has(t));
        const global = own ? undefined : stats?.byId.get(card.id);
        return {
          n: i + 1,
          augmentId: card.id,
          slug: cat.slug,
          name: card.name,
          icon: cat.icon,
          rarity: cat.rarity,
          wr,
          wrDay: global?.wrDay ?? null,
          pr: own ? (mine?.pr ?? null) : (global?.pr ?? null),
          prDay: global?.prDay ?? null,
          games,
          stages: mine?.stages ?? {},
          // champion scope: PR is already the champion's own appearance rate
          seen: own ? null : card.pick,
          why:
            (reasons === "empirical" && mine ? empiricalWhy(mine, stats?.byId.get(card.id)?.wr ?? null, minGames) : null) ??
            (hits.length ? { kind: "fits", tags: hits } : tags.length ? { kind: "strong" } : { kind: "any" }),
        };
      }),
  }));
  const picks = own ? [...new Set(champion!.rows.flatMap((r) => Object.keys(r.stages)))].sort((a, b) => Number(a) - Number(b)) : [];
  return { patch: payload.meta.patch, scope: own ? "champion" : "global", picks, minGames, reasons, columns };
}
