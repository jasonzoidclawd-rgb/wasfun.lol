/**
 * A champion's plan (Broadcast): the six augments to look for in each rarity,
 * in the grading engine's order for that champion (the same graded sets the
 * Pick screen uses), with the augment's global WR + PR and their measured
 * 24H changes, the champion's source appearance rate when available, and a
 * one-line reason. Grade letters are not shipped: the plan shows the
 * order, not the grades. Server-only; null while the kill switch is off.
 */
import type { PickPayload } from "@/lib/score/pick-payload";
import type { AugmentStats } from "@/lib/augments/broadcast-stats";

export const PLAN_RARITIES = ["prismatic", "gold", "silver"] as const;
export const PLAN_SIZE = 6;

export type PlanWhy = { kind: "fits"; tags: string[] } | { kind: "any" } | { kind: "strong" };

export type PlanRow = {
  n: number;
  augmentId: string;
  slug: string;
  name: string;
  icon: string;
  rarity: string;
  /** win rate across all champions */
  wr: number;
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
}): ChampionPlan {
  const { payload, championKit, catalog, stats } = opts;
  const byId = new Map(catalog.filter((a) => a.augmentId).map((a) => [a.augmentId as string, a]));
  const kit = new Set(championKit);
  const columns = PLAN_RARITIES.map((rarity) => ({
    rarity,
    rows: [...(payload.rarities[rarity] ?? [])]
      .sort((a, b) => a.order - b.order)
      .flatMap((card) => {
        const cat = byId.get(card.id);
        return cat ? [{ card, cat }] : [];
      })
      .slice(0, PLAN_SIZE)
      .map(({ card, cat }, i): PlanRow => {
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
          wr: global?.wr ?? card.winRate,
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
