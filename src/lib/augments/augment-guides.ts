import { createHash } from "node:crypto";
import guides from "./augment-guides.json";
import { basisFailures, type BasisContext, type BasisFailure, type PointBasis } from "./guide-basis";

/**
 * Hand-written key points for an augment ("攻略重點", owner decision
 * 2026-10-29), in every language. An entry with a `basis` (one per point,
 * owner decision 2026-11-24) shows each point while the Riot values, Riot
 * tooltip fragments and wiki sentences it rests on still hold, and hides only
 * the points whose basis moved. An entry without one is bound to a hash of
 * the whole English wiki text it was written from, so any wiki change hides it.
 */

export type GuideEntry = { source: string; points: Record<string, string[]>; basis?: PointBasis[] };
const ENTRIES = (guides as unknown as { augments: Record<string, GuideEntry> }).augments;

/** The same hash the wiki translations use: sha256 of the trimmed English text, first 16 hex. */
export function sourceHash(english: string): string {
  return createHash("sha256").update(english.trim(), "utf8").digest("hex").slice(0, 16);
}

export type GuideStatus = {
  /** indexes of the points that show */
  shown: number[];
  /** the points that don't, with what moved under each (empty failures: the whole-text hash moved) */
  hidden: { point: number; failures: BasisFailure[] }[];
};

/** Which of an augment's key points stand on the current wiki text and Riot data; null when it has none. */
export function guideStatus(slug: string, ctx: BasisContext): GuideStatus | null {
  const entry = ENTRIES[slug];
  if (!entry) return null;
  const count = entry.points.en?.length ?? 0;
  if (!entry.basis) {
    const current = !!ctx.wiki && entry.source === sourceHash(ctx.wiki);
    const all = Array.from({ length: count }, (_, i) => i);
    return current ? { shown: all, hidden: [] } : { shown: [], hidden: all.map((point) => ({ point, failures: [] })) };
  }
  const status: GuideStatus = { shown: [], hidden: [] };
  for (let point = 0; point < count; point++) {
    // a point with no recorded basis is never shown unchecked
    const failures = entry.basis[point] ? basisFailures(entry.basis[point], ctx) : [{ kind: "wiki" as const, missing: "(no basis recorded)" }];
    if (failures.length) status.hidden.push({ point, failures });
    else status.shown.push(point);
  }
  return status;
}

/** The key points for this augment in this language that still stand; null when none are written or none stand. */
export function augmentGuide(slug: string, ctx: BasisContext, locale: string): string[] | null {
  const points = ENTRIES[slug]?.points[locale];
  const status = guideStatus(slug, ctx);
  if (!points?.length || !status?.shown.length) return null;
  return status.shown.map((i) => points[i]).filter(Boolean);
}

export const GUIDE_SLUGS = Object.keys(ENTRIES);
export const guideEntries = (): Readonly<Record<string, GuideEntry>> => ENTRIES;
