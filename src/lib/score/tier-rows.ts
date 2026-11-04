import { isConfirmedLive, isNewThisPatch } from "@/lib/augments/availability";
import type { AugmentStats } from "@/lib/augments/broadcast-stats";
import { localizedName, type LocalizedNameRecord } from "@/lib/i18n/localized-name";
import type { TierLetter } from "@/lib/stats/tier-letter";
import type { TierRow } from "@/components/tiers/AugmentTierRows";
import type { Rarity } from "./engine";
import type { IconIndex } from "./pick-payload";

/** An augment of the public catalog, as the Augments page reads it. */
export type TierCatalogAugment = LocalizedNameRecord & {
  augmentId?: string;
  slug: string;
  rarity: string;
  availability?: { status?: string };
  flags?: { lifecycle?: string; lifecycle_patch?: string; lifecycle_event?: string };
};

/** A live augment of a rarity the statistics feed has no row for. `fresh`: the catalog dates it to the current patch. */
export type NoDataRow = { id: string; name: string; slug: string; icon: string | null; fresh: boolean };

/**
 * The live augments of one rarity with no feed row at all (new on patch day,
 * or not yet measured), so the tier list can say "no data yet" instead of
 * leaving them out. A row with data but no tier is not here: that is data.
 */
export function noDataRows(
  stats: AugmentStats,
  augments: TierCatalogAugment[],
  rarity: Rarity,
  locale: string,
  icons: IconIndex,
  patch: string | null,
): NoDataRow[] {
  const seen = new Set<string>();
  const rows: NoDataRow[] = [];
  for (const a of augments) {
    if (!a.augmentId || a.rarity !== rarity || !isConfirmedLive(a) || stats.byId.has(a.augmentId) || seen.has(a.augmentId)) continue;
    seen.add(a.augmentId);
    rows.push({ id: a.augmentId, name: localizedName(a, locale), slug: a.slug, icon: icons.augment(a.augmentId), fresh: isNewThisPatch(a, patch) });
  }
  return rows.sort((a, b) => Number(b.fresh) - Number(a.fresh) || a.name.localeCompare(b.name, locale));
}

const TIER_ORDER: Record<TierLetter, number> = { "S+": 0, S: 1, A: 2, B: 3, C: 4 };

/**
 * One rarity's tier list: every live augment the source gives a tier, S+ first,
 * a tier's augments from the highest win rate down. The letter is the source's
 * tier on the scale champion pages and /augments use, never a grade of ours.
 * An augment without a tier or without a win and pick rate is not listed.
 */
export function tierRows(stats: AugmentStats, augments: TierCatalogAugment[], rarity: Rarity, locale: string, icons: IconIndex): TierRow[] {
  const seen = new Set<string>();
  const rows: TierRow[] = [];
  for (const a of augments) {
    if (!a.augmentId || a.rarity !== rarity || !isConfirmedLive(a) || seen.has(a.augmentId)) continue;
    const s = stats.byId.get(a.augmentId);
    if (!s?.tier || s.wr == null || s.pr == null) continue;
    seen.add(a.augmentId);
    rows.push({
      id: a.augmentId,
      letter: s.tier,
      outlined: s.thin,
      winRate: s.wr,
      pickRate: s.pr,
      name: localizedName(a, locale),
      slug: a.slug,
      icon: icons.augment(a.augmentId),
    });
  }
  return rows.sort((a, b) => TIER_ORDER[a.letter] - TIER_ORDER[b.letter] || b.winRate - a.winRate || a.id.localeCompare(b.id));
}
