/**
 * The metadata an augment mention carries wherever it appears (owner,
 * 2026-10-11: "entities as metadata"): its letter across all champions, its win
 * rate and its pick rate, all from the same feed and grading as /augments and
 * the tier lists, so a tag never disagrees with the page it links to.
 *
 * Server-only: reads data/internal through the memoized stats and score-pack
 * loaders. The `WASFUN_AUGMENT_STATS=off` kill switch makes the index null, and
 * a null index renders no metadata anywhere (AugmentMeta), so every tag goes
 * dark with the pages. Nothing here writes to public/data.
 */
import { loadAugmentStats, type AugmentStats } from "@/lib/augments/broadcast-stats";
import { RARITIES } from "@/lib/score/engine";
import type { Letter } from "@/lib/score/grade";
import { loadScorePack, type ScorePack } from "@/lib/score/pack";
import { augmentStatsEnabled } from "@/lib/stats/kill-switch";

export type AugmentTagMeta = {
  /** the tier list's letter across all champions; null when the augment is not graded */
  letter: Letter | null;
  /** the letter is thin or unit-sensitive: shown outlined */
  outlined: boolean;
  /** win rate across all champions, percent */
  wr: number | null;
  /** pick rate across all champions, percent, the source's own label (units unconfirmed) */
  pr: number | null;
};

export type AugmentTagIndex = {
  patch: string | null;
  dataDate: string | null;
  byId: Map<string, AugmentTagMeta>;
  bySlug: Map<string, AugmentTagMeta>;
};

type PackSlice = Pick<ScorePack, "tierLists" | "catalog">;

/**
 * Pure: join the all-champion rates with the graded tier lists. A row with
 * rates but no letter is still metadata (thin or ungraded augments keep their
 * numbers); an augment in neither is absent, which AugmentMeta reads as "no
 * games measured yet".
 */
export function buildAugmentTagIndex(stats: AugmentStats | null, pack: PackSlice | null): AugmentTagIndex | null {
  if (!stats && !pack) return null;
  const byId = new Map<string, AugmentTagMeta>();
  if (stats) {
    for (const [id, s] of stats.byId) byId.set(id, { letter: null, outlined: false, wr: s.wr, pr: s.pr });
  }
  if (pack) {
    for (const rarity of RARITIES) {
      for (const o of pack.tierLists[rarity] ?? []) {
        const prev = byId.get(o.id);
        byId.set(o.id, {
          letter: o.letter,
          outlined: o.outlined,
          wr: prev?.wr ?? o.winRate ?? null,
          pr: prev?.pr ?? o.pickRate ?? null,
        });
      }
    }
  }
  const bySlug = new Map<string, AugmentTagMeta>();
  if (pack) {
    for (const a of pack.catalog.values()) {
      const meta = a.augmentId ? byId.get(a.augmentId) : undefined;
      if (meta && typeof a.slug === "string") bySlug.set(a.slug, meta);
    }
  }
  return { patch: stats?.patch ?? null, dataDate: stats?.dataDate ?? null, byId, bySlug };
}

/**
 * The metadata for one mention: null when the index has nothing for it (stats
 * are on, the augment has no games). Callers pass `undefined` for the meta when
 * the index itself is null (stats off), and AugmentMeta then renders nothing.
 */
export function metaFor(index: AugmentTagIndex, augment: { augmentId?: string | null; slug?: string | null }): AugmentTagMeta | null {
  return (augment.augmentId && index.byId.get(augment.augmentId)) || (augment.slug && index.bySlug.get(augment.slug)) || null;
}

/** Null while the kill switch is off. Cheap: both loaders memoize their feeds. */
export function loadAugmentTagIndex(): AugmentTagIndex | null {
  if (!augmentStatsEnabled()) return null;
  return buildAugmentTagIndex(loadAugmentStats(), loadScorePack());
}
