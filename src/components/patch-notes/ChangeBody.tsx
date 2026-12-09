import { getTranslations } from "next-intl/server";
import { TooltipText } from "@/components/game/GameTooltip";
import { augmentTooltip, championBinKey, championTooltips } from "@/lib/game-tooltips/data";
import { diffAugmentSlots, type TooltipSide } from "@/lib/patch-notes/augment-slots";
import { pickMetricText } from "@/lib/patch-notes/locale-text";
import { describeMetricLabel } from "@/lib/patch-notes/metric-format";
import { abilityMaxRank, shapeAbilityMetric, type HiddenReason } from "@/lib/patch-notes/rank-arrays";
import type { PatchLocale, PatchMetricChange } from "@/lib/types";
import { EnglishOnly } from "./EnglishOnly";
import { MetricValueDiff, metricLabelText } from "./MetricDiff";

export type BodyMetric = {
  label: string;
  before: unknown;
  after: unknown;
  byLocale?: PatchMetricChange["byLocale"];
};

type Hidden = { key: string; before: unknown; after: unknown; reason: HiddenReason };

const ABILITY_SLOT_RE = /^abilities\.([QWER])\./;
const HIDDEN_REASON_KEY = {
  unnamed: "hiddenUnnamed",
  cleared: "hiddenCleared",
  unusedRanks: "hiddenUnusedRanks",
} as const;

/** Is the value a "yes" for an augment pool flag (`pool.listed`)? */
const flagOn = (value: unknown) => value === true || value === "True" || value === "true";

/**
 * What one change did, in the reader's words:
 * - an augment's spell numbers inside Riot's own tooltip sentence, old → new
 *   (src/lib/patch-notes/augment-slots.ts);
 * - other fields as "label: old → new", ability arrays cut to real ranks;
 * - every number that has no in-game name, or that the game never uses,
 *   folded under one line with Riot's own key, never given a made-up label.
 *
 * `side`: which side of the change the tooltip files show (live patch: after,
 * PBE preview: before).
 */
export async function ChangeBody({
  type,
  augmentId,
  championSlug,
  metrics,
  locale,
  chain,
  side,
  compact = false,
}: {
  type: string;
  augmentId?: string;
  championSlug?: string;
  metrics: BodyMetric[];
  locale: string;
  chain: PatchLocale[];
  side: TooltipSide;
  /** Narrow layout (label above value). */
  compact?: boolean;
}) {
  const t = await getTranslations("patchNotes");
  const hidden: Hidden[] = [];
  let shown: BodyMetric[] = metrics;
  let clauses: ReturnType<typeof diffAugmentSlots>["clauses"] = [];
  let clausesInEnglish = false;

  if (type === "augment" && augmentId) {
    const english = augmentTooltip(augmentId, "en");
    const own = locale === "en" ? english : augmentTooltip(augmentId, locale);
    const diff = diffAugmentSlots(metrics, english, own ?? english, side);
    clauses = diff.clauses;
    clausesInEnglish = !own && locale !== "en";
    shown = diff.rest;
    for (const change of diff.unnamed) hidden.push({ ...change, reason: "unnamed" });
  }

  if (type === "champion" && championSlug) {
    const spells = championTooltips(championBinKey(championSlug), "en");
    const next: BodyMetric[] = [];
    for (const metric of shown) {
      const slot = ABILITY_SLOT_RE.exec(metric.label)?.[1];
      const shaped = shapeAbilityMetric(metric.label, metric.before, metric.after, slot ? abilityMaxRank(spells[slot]) : null);
      if (shaped.hidden) hidden.push({ key: metric.label, before: metric.before, after: metric.after, reason: shaped.reason });
      else next.push({ ...metric, before: shaped.before, after: shaped.after });
    }
    shown = next;
  }

  // Augment pool flags read as one "in the pool: no → yes" row.
  const pool = shown.find((metric) => metric.label === "pool.listed") ?? shown.find((metric) => metric.label === "pool.enabled");
  const rows: BodyMetric[] = [];
  for (const metric of shown) {
    if (metric.label.startsWith("pool.")) continue;
    const parsed = describeMetricLabel(metric.label);
    if (!parsed.field && !parsed.ability) hidden.push({ key: parsed.raw, before: metric.before, after: metric.after, reason: "unnamed" });
    else if (parsed.ability && !parsed.field) hidden.push({ key: parsed.raw, before: metric.before, after: metric.after, reason: "unnamed" });
    else rows.push(metric);
  }

  const labelClass = "bc-label pt-[3px] leading-[1.35] normal-case tracking-[.06em]";

  return (
    <div className="min-w-0 space-y-2.5">
      {clauses.length ? (
        <ul className="space-y-1.5">
          {clauses.map((clause, index) => (
            <li key={index} data-game-text className="text-[14.5px] leading-[1.7] text-[var(--color-text-secondary)]">
              {clausesInEnglish ? (
                <EnglishOnly label={t("textEnglishOnly")} locale={locale}>
                  <TooltipText parts={clause} />
                </EnglishOnly>
              ) : (
                <TooltipText parts={clause} />
              )}
            </li>
          ))}
        </ul>
      ) : null}

      {rows.length || pool ? (
        <dl className={compact ? "space-y-1.5" : "grid gap-x-5 gap-y-2 sm:grid-cols-[minmax(120px,190px)_minmax(0,1fr)]"}>
          {rows.map((metric) => {
            const text = pickMetricText(
              { ...metric, before: String(metric.before ?? ""), after: String(metric.after ?? "") },
              chain,
            );
            // Arrays cut to real ranks stay arrays; text stays text.
            const before = Array.isArray(metric.before) ? metric.before : text.before;
            const after = Array.isArray(metric.after) ? metric.after : text.after;
            const diff = <MetricValueDiff locale={locale} before={before} after={after} />;
            return (
              <div key={`${metric.label}-${String(metric.before)}-${String(metric.after)}`} className={compact ? "" : "contents"}>
                <dt className={labelClass}>{metricLabelText(metric.label, t)}</dt>
                <dd className="min-w-0 break-words">
                  {text.language === "english-only" ? (
                    <EnglishOnly label={t("textEnglishOnly")} locale={locale}>
                      {diff}
                    </EnglishOnly>
                  ) : (
                    diff
                  )}
                </dd>
              </div>
            );
          })}
          {pool ? (
            <div className={compact ? "" : "contents"}>
              <dt className={labelClass}>{t("fields.pool")}</dt>
              <dd className="font-display tabular text-[16px] font-bold">
                <span className="text-[var(--color-text-muted)]">{flagOn(pool.before) ? t("poolYes") : t("poolNo")}</span>
                <span aria-hidden="true" className="mx-1.5 text-[var(--color-neon-primary)]">
                  →
                </span>
                <span className="text-[var(--color-neon-primary)]">{flagOn(pool.after) ? t("poolYes") : t("poolNo")}</span>
              </dd>
            </div>
          ) : null}
        </dl>
      ) : null}

      {hidden.length ? (
        <details className="group text-[12.5px] text-[var(--color-text-muted)]">
          <summary className="cursor-pointer list-none hover:text-[var(--color-text-primary)] [&::-webkit-details-marker]:hidden">
            <span aria-hidden="true" className="mr-1 inline-block transition-transform group-open:rotate-90">
              ›
            </span>
            {t("hiddenTitle", { count: hidden.length })}
          </summary>
          <ul className="mt-1.5 space-y-1 border-l border-[var(--color-border-default)] pl-3">
            {hidden.map((row, index) => (
              <li key={`${row.key}-${index}`} className="break-words">
                <code className="font-mono text-[11.5px] text-[var(--color-text-dim)]">{row.key}</code>{" "}
                <span className="whitespace-nowrap">
                  {String(row.before ?? "—")} → {String(row.after ?? "—")}
                </span>
                <span className="block text-[11.5px]">{t(HIDDEN_REASON_KEY[row.reason])}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
