/**
 * A champion's plan (Broadcast): every offered augment in each rarity, with the
 * augment's global WR + PR and their measured 24H changes, the champion's
 * source appearance rate when available, and a one-line reason.
 *
 * Ordering is rarity, then global win rate descending, then localized name —
 * facts the visitor can already see. The engine's graded order is deliberately
 * NOT used here: it is a private grading value, and sorting the public table by
 * it would publish a member signal as row position. Grade letters are likewise
 * not shipped. Server-only; null while the kill switch is off.
 */
import type { PickPayload } from "@/lib/score/pick-payload";
import type { AugmentStats } from "@/lib/augments/broadcast-stats";
import { localizedName, type LocalizedNameRecord } from "@/lib/i18n/localized-name";

export const PLAN_RARITIES = ["prismatic", "gold", "silver"] as const;
export type PlanWhy = { kind: "fits"; tags: string[] } | { kind: "any" } | { kind: "strong" };

export type PlanRow = {
  n: number;
  augmentId: string;
  slug: string;
  name: string;
  icon: string;
  rarity: string;
  /** win rate across all champions; null when the global feed has no measurement */
  wr: number | null;
  wrDay: number | null;
  /** pick rate across all champions */
  pr: number | null;
  prDay: number | null;
  /** provider appearance rate for this champion+augment pair; not a pick rate */
  seen: number | null;
  why: PlanWhy;
};

export type ChampionPlan = { patch: string; columns: { rarity: (typeof PLAN_RARITIES)[number]; rows: PlanRow[] }[] };

type CatalogRow = { augmentId?: string; slug: string; icon: string; rarity: string; kit_tags?: string[] };

export function buildChampionPlan(opts: {
  payload: PickPayload;
  championKit: string[];
  catalog: CatalogRow[];
  stats: AugmentStats | null;
  /** used only for the display-name tie-break, so ordering is stable per locale */
  locale?: string;
  /**
   * The champion's whole pool (offered-pool.ts) by augment id. Pool augments
   * the engine has not graded (no games measured) still get a row, last, with
   * no numbers, so the plan lists everything the champion can be offered.
   */
  poolIds?: ReadonlySet<string>;
}): ChampionPlan {
  const { payload, championKit, catalog, stats, locale, poolIds } = opts;
  const byId = new Map(catalog.filter((a) => a.augmentId).map((a) => [a.augmentId as string, a]));
  const kit = new Set(championKit);
  const collator = new Intl.Collator(locale || "en");
  const graded = new Set(PLAN_RARITIES.flatMap((r) => (payload.rarities[r] ?? []).map((c) => c.id)));
  const unmeasured = (rarity: string): { id: string; name: string; pick: number | null }[] =>
    poolIds
      ? [...poolIds]
          .filter((id) => !graded.has(id) && byId.get(id)?.rarity === rarity)
          .map((id) => ({ id, name: localizedName(byId.get(id) as unknown as LocalizedNameRecord, locale ?? "en"), pick: null }))
      : [];
  const columns = PLAN_RARITIES.map((rarity) => ({
    rarity,
    rows: [
      ...(payload.rarities[rarity] ?? []),
      ...unmeasured(rarity),
    ]
      .flatMap((card) => {
        const cat = byId.get(card.id);
        if (!cat) return [];
        // The public win rate is the global feed's, joined by augment id, and
        // nothing else. The provider's per-champion win rate is a copy of the
        // global value (3114/3114 rows), so falling back to it would present a
        // copied number as a measurement. An unmeasured augment keeps its row
        // and renders as unavailable instead.
        return [{ card, cat, wr: stats?.byId.get(card.id)?.wr ?? null }];
      })
      // Free ordering is explainable from what the visitor can see: rarity,
      // then global win rate, then the localized name. It deliberately does NOT
      // use the engine's graded order — that is a private grading value, and
      // ordering by it would leak a member signal into the public surface.
      .sort((a, b) => {
        if (a.wr !== b.wr) {
          if (a.wr === null) return 1; // unmeasured rows sort after measured ones
          if (b.wr === null) return -1;
          return b.wr - a.wr;
        }
        return collator.compare(a.card.name, b.card.name);
      })
      .map(({ card, cat, wr }, i): PlanRow => {
        const tags = cat.kit_tags ?? [];
        const hits = tags.filter((t) => kit.has(t));
        const global = stats?.byId.get(card.id);
        return {
          n: i + 1,
          augmentId: card.id,
          slug: cat.slug,
          name: card.name,
          icon: cat.icon,
          rarity: cat.rarity,
          wr,
          wrDay: global?.wrDay ?? null,
          pr: global?.pr ?? null,
          prDay: global?.prDay ?? null,
          seen: card.pick,
          why: hits.length ? { kind: "fits", tags: hits } : tags.length ? { kind: "strong" } : { kind: "any" },
        };
      }),
  }));
  return { patch: payload.meta.patch, columns };
}
