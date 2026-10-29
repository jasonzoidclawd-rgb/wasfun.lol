import { createHash } from "node:crypto";
import guides from "@/lib/augments/augment-guides.json";

/**
 * Hand-written key points for an augment ("攻略重點", owner decision
 * 2026-10-29): the one rule a build guide would open with, in every
 * language. Each entry is bound to a hash of the English wiki text it was
 * written from, so a wiki change hides it instead of showing stale advice.
 */

type GuideEntry = { source: string; points: Record<string, string[]> };
const ENTRIES = (guides as { augments: Record<string, GuideEntry> }).augments;

/** The same hash the wiki translations use: sha256 of the trimmed English text, first 16 hex. */
export function sourceHash(english: string): string {
  return createHash("sha256").update(english.trim(), "utf8").digest("hex").slice(0, 16);
}

/** The key points for this augment in this language; null when none are written or the wiki text moved on. */
export function augmentGuide(slug: string, wikiDescription: string | null | undefined, locale: string): string[] | null {
  const entry = ENTRIES[slug];
  if (!entry || !wikiDescription || entry.source !== sourceHash(wikiDescription)) return null;
  const points = entry.points[locale];
  return points?.length ? points : null;
}

export const GUIDE_SLUGS = Object.keys(ENTRIES);
export const guideEntries = (): Readonly<Record<string, GuideEntry>> => ENTRIES;
