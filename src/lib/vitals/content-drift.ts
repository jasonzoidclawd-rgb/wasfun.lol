import { GUIDE_SLUGS, guideStatus } from "@/lib/augments/augment-guides";
import type { BasisFailure } from "@/lib/augments/guide-basis";
import { riotAugmentRecord } from "@/lib/augments/riot-augment-record";
import {
  buildInteractionContext,
  interactionRowFailures,
  verifiedInteractionEntries,
} from "@/lib/augments/verified-interactions";

export type DriftedItem = {
  kind: "key-point" | "interaction";
  slug: string;
  /** 1-based point or interaction row number */
  index: number;
  reasons: string[];
};

export type ContentDriftReading = {
  driftedCount: number;
  hiddenGuideLabels: string[];
  items: DriftedItem[];
};

function formatFailure(f: BasisFailure): string {
  if (f.kind === "riot") return `riot ${f.key}: was ${f.was}, now ${f.now ?? "missing"}`;
  return `${f.kind} missing: "${f.missing.slice(0, 80)}"`;
}

/**
 * Self-healing content drift report across both augment-guides.json and
 * verified-interactions.json, carrying exact reasons so an agent reading
 * vitals-claude.txt or vitals-neon.txt can repair drifted rows in one pass.
 */
export function collectContentDrift(
  augments: { slug: string; augmentId?: string; wikiDescription?: string }[],
): ContentDriftReading {
  const bySlug = new Map(augments.map((a) => [a.slug, a]));
  const hiddenGuideLabels: string[] = [];
  const items: DriftedItem[] = [];

  for (const slug of GUIDE_SLUGS) {
    const augment = bySlug.get(slug);
    const status = guideStatus(slug, { wiki: augment?.wikiDescription, riot: riotAugmentRecord(augment?.augmentId) });
    if (!status?.hidden.length) continue;
    hiddenGuideLabels.push(status.shown.length ? `${slug} (${status.hidden.map((h) => h.point + 1).join(", ")})` : slug);
    for (const h of status.hidden) {
      items.push({
        kind: "key-point",
        slug,
        index: h.point + 1,
        reasons: h.failures.length ? h.failures.map(formatFailure) : ["whole-wiki source hash changed"],
      });
    }
  }

  const interactionCtx = buildInteractionContext(augments);
  for (const [slug, rows] of Object.entries(verifiedInteractionEntries())) {
    rows.forEach((row, index) => {
      const reasons = interactionRowFailures(slug, row, interactionCtx);
      if (reasons.length > 0) {
        items.push({ kind: "interaction", slug, index: index + 1, reasons });
      }
    });
  }

  return { driftedCount: items.length, hiddenGuideLabels, items };
}
