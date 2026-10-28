import type { PatchLocale, PatchMetricChange } from "@/lib/types";

/** Metric labels whose value is a sentence rather than a number. */
const TEXT_LABELS = new Set(["description", "tooltip"]);

export function isTextMetric(label: string): boolean {
  return TEXT_LABELS.has(label);
}

export interface MetricText {
  before: string;
  after: string;
  /**
   * `reader`: the text is in the reader's language (or no other exists).
   * `english-only`: a sentence only English files carry, shown to a reader of
   * another language, so the page folds it away instead of printing a wall of it.
   */
  language: "reader" | "english-only";
}

/**
 * The before/after text to print for one metric, for a reader whose language
 * chain is `chain` (their own, its fallbacks, then English).
 */
export function pickMetricText(
  metric: Pick<PatchMetricChange, "label" | "before" | "after" | "byLocale">,
  chain: PatchLocale[],
): MetricText {
  for (const locale of chain) {
    if (locale === "en") break;
    const pair = metric.byLocale?.[locale];
    if (pair?.before && pair.after) return { before: pair.before, after: pair.after, language: "reader" };
  }
  const readsEnglish = (chain[0] ?? "en") === "en";
  return {
    before: metric.before,
    after: metric.after,
    language: !readsEnglish && isTextMetric(metric.label) ? "english-only" : "reader",
  };
}
