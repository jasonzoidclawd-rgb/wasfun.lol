/**
 * A champion's plan (Broadcast): the six augments to look for in each rarity,
 * in the grading engine's order for that champion (the same graded sets the
 * Pick screen uses), with the augment's win rate across all champions, the
 * champion's OWN pick rate where the provider lists the pair, the 24H change,
 * and a one-line reason. Server-only; null while the kill switch is off.
 */
import type { PickPayload } from "@/lib/score/pick-payload";
import type { AugmentStats } from "@/lib/augments/broadcast-stats";
import type { Letter } from "@/lib/score/grade";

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
  letter: Letter;
  outlined: boolean;
  wr: number;
  wrDay: number | null;
  /** this champion's own pick rate, when listed */
  pr: number | null;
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
        return {
          n: i + 1,
          augmentId: card.id,
          slug: cat.slug,
          name: card.name,
          icon: cat.icon,
          rarity: cat.rarity,
          letter: card.letter,
          outlined: card.outlined,
          wr: card.winRate,
          wrDay: stats?.byId.get(card.id)?.wrDay ?? null,
          pr: card.pick,
          why: hits.length ? { kind: "fits", tags: hits } : tags.length ? { kind: "strong" } : { kind: "any" },
        };
      }),
  }));
  return { patch: payload.meta.patch, columns };
}
