"use client";

import { useMemo, useState } from "react";
import type { OpportunityGap, SearchLoopReading } from "@/lib/vitals/search-loop";
import styles from "./vitals.module.css";

const number = new Intl.NumberFormat("en");

const SEARCH_VERDICT = {
  up: "Higher CTR, beyond chance (95%)",
  down: "Lower CTR, beyond chance (95%)",
  flat: "No clear difference",
  thin: "Too few impressions (under 30 on a side)",
  "no-before": "No Search Console data before the change",
  "too-early": "Awaiting finalized Search Console days",
} as const;

const VERDICT_TONE = {
  up: "jade",
  down: "rose",
  flat: "neutral",
  thin: "amber",
  "no-before": "neutral",
  "too-early": "neutral",
} as const;

const GAP_LABELS: Record<OpportunityGap, { label: string; tone: "amber" | "violet" | "rose" }> = {
  "missing-key-points": { label: "Missing key points", tone: "amber" },
  "missing-interactions": { label: "Missing interactions", tone: "violet" },
  "rank-5-12-low-ctr": { label: "Pos 5–12 low CTR", tone: "rose" },
};

type SortKey = "impressions" | "position" | "ctr";

export function SearchLoopSection({ reading }: { reading: SearchLoopReading }) {
  const [gapFilter, setGapFilter] = useState<OpportunityGap | "all">("all");
  const [localeFilter, setLocaleFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<SortKey>("impressions");

  const opportunities = useMemo(
    () => (reading.status === "ok" ? reading.opportunities : []),
    [reading],
  );
  const locales = useMemo(
    () => Array.from(new Set(opportunities.map((item) => item.locale))).sort(),
    [opportunities],
  );
  const gapCounts = useMemo(() => {
    const counts: Record<OpportunityGap, number> = {
      "missing-key-points": 0,
      "missing-interactions": 0,
      "rank-5-12-low-ctr": 0,
    };
    for (const item of opportunities) {
      for (const gap of item.gaps) counts[gap] += 1;
    }
    return counts;
  }, [opportunities]);

  const filtered = useMemo(() => {
    const rows = opportunities.filter((item) => {
      if (gapFilter !== "all" && !item.gaps.includes(gapFilter)) return false;
      if (localeFilter !== "all" && item.locale !== localeFilter) return false;
      return true;
    });
    return [...rows].sort((a, b) => {
      if (sortBy === "position") return a.position - b.position || b.impressions - a.impressions;
      if (sortBy === "ctr") return a.ctrPct - b.ctrPct || b.impressions - a.impressions;
      return b.impressions - a.impressions || a.position - b.position;
    });
  }, [opportunities, gapFilter, localeFilter, sortBy]);

  return (
    <details className={styles.releaseDetails} open>
      <summary>
        Search self-improvement loop · augment gaps &amp; CTR checks
        {reading.status === "ok" && opportunities.length > 0 ? ` (${opportunities.length})` : ""}
      </summary>
      {reading.status === "ok" ? (
        opportunities.length ? (
          <>
            <div className={styles.filterBar}>
              <div className={styles.chipGroup} role="group" aria-label="Filter by gap">
                <button
                  type="button"
                  className={styles.chipButton}
                  aria-pressed={gapFilter === "all"}
                  onClick={() => setGapFilter("all")}
                >
                  All ({opportunities.length})
                </button>
                {(Object.keys(GAP_LABELS) as OpportunityGap[]).map((gap) =>
                  gapCounts[gap] > 0 ? (
                    <button
                      key={gap}
                      type="button"
                      className={styles.chipButton}
                      aria-pressed={gapFilter === gap}
                      onClick={() => setGapFilter(gap)}
                    >
                      {GAP_LABELS[gap].label} ({gapCounts[gap]})
                    </button>
                  ) : null,
                )}
              </div>
              {locales.length > 1 && (
                <div className={styles.chipGroup} role="group" aria-label="Filter by locale">
                  <button
                    type="button"
                    className={styles.chipButton}
                    aria-pressed={localeFilter === "all"}
                    onClick={() => setLocaleFilter("all")}
                  >
                    All locales
                  </button>
                  {locales.map((loc) => (
                    <button
                      key={loc}
                      type="button"
                      className={styles.chipButton}
                      aria-pressed={localeFilter === loc}
                      onClick={() => setLocaleFilter(loc)}
                    >
                      {loc}
                    </button>
                  ))}
                </div>
              )}
              <div className={styles.sortGroup} role="group" aria-label="Sort opportunities">
                {(
                  [
                    ["impressions", "Impr."],
                    ["position", "Pos."],
                    ["ctr", "CTR"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={styles.chipButton}
                    aria-pressed={sortBy === key}
                    onClick={() => setSortBy(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className={styles.tableWrap}>
              <table>
                <thead>
                  <tr>
                    <th scope="col">Augment page (14d GSC)</th>
                    <th scope="col">Impr.</th>
                    <th scope="col">Clicks</th>
                    <th scope="col">CTR</th>
                    <th scope="col">Pos.</th>
                    <th scope="col">Gaps</th>
                    <th scope="col">Top queries on this page</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((item) => (
                    <tr key={item.path}>
                      <th scope="row">
                        <code>{item.path}</code>
                      </th>
                      <td>{number.format(item.impressions)}</td>
                      <td>{number.format(item.clicks)}</td>
                      <td>{item.ctrPct}%</td>
                      <td>{item.position}</td>
                      <td>
                        <div className={styles.pillRow}>
                          {item.gaps.map((gap) => (
                            <span key={gap} className={styles.pill} data-tone={GAP_LABELS[gap].tone}>
                              {gap}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td>
                        {item.topQueries.length
                          ? item.topQueries
                              .map((q) => `“${q.query}” (${q.impressions}/${q.clicks}, pos ${q.position})`)
                              .join(" · ")
                          : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <p className={styles.note}>
            Through {reading.throughDay}: no top-25 GSC augment page currently triggers a missing-content or rank 5–12 low-CTR gap.
          </p>
        )
      ) : (
        <p className={styles.note}>
          {reading.status === "awaiting-report"
            ? "Awaiting the next traffic report run with 14-day page × query Search Console rows (named gap, not zero)."
            : "Search Console reading unavailable."}
        </p>
      )}
      {reading.searchChanges.length ? (
        <div className={styles.tableWrap}>
          <table>
            <thead>
              <tr>
                <th scope="col">Search change (gsc_ctr)</th>
                <th scope="col">Before (up to 14d)</th>
                <th scope="col">After (up to 14d)</th>
                <th scope="col">Reading</th>
              </tr>
            </thead>
            <tbody>
              {reading.searchChanges.map((c) => (
                <tr key={c.changeKey}>
                  <th scope="row">
                    {c.changeKey} · {c.what} (live {c.live})
                  </th>
                  <td>{c.before}</td>
                  <td>{c.after}</td>
                  <td>
                    <span className={styles.pill} data-tone={VERDICT_TONE[c.verdict]}>
                      {SEARCH_VERDICT[c.verdict]}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </details>
  );
}
