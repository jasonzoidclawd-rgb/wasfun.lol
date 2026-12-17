import kept from "./search-kept.json";
import { augmentGuide } from "@/lib/augments/augment-guides";
import { riotAugmentRecord } from "@/lib/augments/riot-augment-record";

/**
 * Which data-template pages Google may index (owner decision 2026-12-09, after
 * the third AdSense rejection, "Meet AdSense program policies"). A page whose
 * text is the LoL Wiki's plus our template, repeated in 13 languages, stays
 * usable and linked but carries noindex and leaves the sitemap:
 * - an augment page without our own key points (augment-guides.json) that stand on the current data,
 * - every champion Plan tab (/champions/<slug>/plan, tables only),
 * - every item page Mayhem does not sell as its own (Summoner's Rift items).
 * A page Google sent visitors to (search-kept.json, Search Console clicks)
 * stays indexed whatever its class.
 */

/** Paths without the locale prefix that drew Google clicks, so they stay indexed. */
export const KEPT_BY_SEARCH: ReadonlySet<string> = new Set((kept as { paths: string[] }).paths);

/** The `robots` metadata for a page that stays reachable and followed but out of the index. */
export const NOINDEX = { index: false, follow: true } as const;

type AugmentLike = {
  slug: string;
  augmentId?: string | null;
  wikiDescription?: string | null;
  availability?: { status?: string | null } | null;
};

/**
 * An augment page carries text we wrote: it is live and at least one of its key
 * points still stands. The points are the same in every language (each entry is
 * written in all 13), so English decides for all of them.
 */
export function augmentHasOwnText(augment: AugmentLike): boolean {
  if (augment.availability?.status !== "confirmed_live") return false;
  const ctx = { wiki: augment.wikiDescription ?? undefined, riot: riotAugmentRecord(augment.augmentId) };
  return (augmentGuide(augment.slug, ctx, "en")?.length ?? 0) > 0;
}

export function augmentIndexable(augment: AugmentLike): boolean {
  if (augment.availability?.status !== "confirmed_live") return false;
  return augmentHasOwnText(augment) || KEPT_BY_SEARCH.has(`/augments/${augment.slug}`);
}

export function championPlanIndexable(slug: string): boolean {
  return KEPT_BY_SEARCH.has(`/champions/${slug}/plan`);
}

/** `exclusive`: the identifiers of the items Mayhem sells as its own (items.json `mayhemExclusive`). */
export function itemIndexable(identifier: string, exclusive: ReadonlySet<string>): boolean {
  return exclusive.has(identifier) || KEPT_BY_SEARCH.has(`/items/${identifier}`);
}
