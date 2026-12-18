"use client";

import { useMemo, useState } from "react";
import { formatDecimal } from "@/lib/i18n/format-decimal";
import { summarizeMarkets, type RawMarket } from "@/lib/vitals/overview";
import styles from "./vitals.module.css";

const number = new Intl.NumberFormat("en");
const pct = (ratio: number | null) => (ratio === null ? "—" : `${formatDecimal(ratio * 100, 1, "en")}%`);
const show = (value: number | null | undefined) => (value == null ? "—" : number.format(value));

type SortKey = "sessions" | "engaged" | "engagedRate";

export function MarketsTable({
  markets,
  sessionTotal,
  engagedTotal,
  selectedCountry,
  days,
  basePath,
  labels,
}: {
  markets: RawMarket[];
  sessionTotal: number | null;
  engagedTotal: number | null;
  selectedCountry?: string;
  days: string;
  basePath: string;
  labels: {
    title: string;
    note: string;
    country: string;
    sessions: string;
    share: string;
    engaged: string;
  };
}) {
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<SortKey>("sessions");
  const [expanded, setExpanded] = useState(false);

  const summary = useMemo(
    () => summarizeMarkets(markets, sessionTotal, engagedTotal),
    [markets, sessionTotal, engagedTotal],
  );

  const normalizedQuery = query.trim().toLowerCase();
  const filtered = useMemo(() => {
    const base = normalizedQuery
      ? summary.rows.filter(
          (row) =>
            row.name.toLowerCase().includes(normalizedQuery) ||
            row.code.toLowerCase().includes(normalizedQuery),
        )
      : summary.rows;
    return [...base].sort((a, b) => {
      if (sortBy === "engaged") return (b.engaged ?? -1) - (a.engaged ?? -1) || b.sessions - a.sessions;
      if (sortBy === "engagedRate") return (b.engagedRate ?? -1) - (a.engagedRate ?? -1) || b.sessions - a.sessions;
      return b.sessions - a.sessions;
    });
  }, [summary.rows, normalizedQuery, sortBy]);

  const visible = normalizedQuery || expanded ? filtered : filtered.slice(0, 10);

  return (
    <section aria-labelledby="ga4-geography">
      <div className={styles.tableHeader}>
        <div>
          <h3 id="ga4-geography" tabIndex={-1}>
            {labels.title}
          </h3>
          <p>{labels.note}</p>
        </div>
        <div className={styles.tableToolbar}>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter country or code…"
            aria-label="Filter GA4 countries"
            className={styles.searchInput}
          />
          <div className={styles.sortGroup} role="group" aria-label="Sort countries by">
            {(
              [
                ["sessions", "Sessions"],
                ["engaged", "Engaged"],
                ["engagedRate", "Engaged %"],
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
          {!normalizedQuery && filtered.length > 10 && (
            <button type="button" className={styles.chipButton} onClick={() => setExpanded((v) => !v)}>
              {expanded ? "Top 10" : `Show all ${filtered.length}`}
            </button>
          )}
        </div>
      </div>
      <div className={styles.tableWrap}>
        <table>
          <thead>
            <tr>
              <th scope="col">{labels.country}</th>
              <th scope="col">{labels.sessions}</th>
              <th scope="col">{labels.share}</th>
              <th scope="col">{labels.engaged}</th>
              <th scope="col">Engaged %</th>
            </tr>
          </thead>
          <tbody>
            {visible.map(({ code, name, sessions, engaged, share, engagedRate }) => (
              <tr key={code}>
                <th scope="row">
                  {/^[A-Z]{2}$/.test(code) ? (
                    <a
                      href={`${basePath}?range=${days}&country=${code}#ga4-market`}
                      aria-current={selectedCountry === code ? "true" : undefined}
                    >
                      {name}
                    </a>
                  ) : (
                    name
                  )}
                </th>
                <td>{show(sessions)}</td>
                <td>
                  <div className={styles.barCell}>
                    <span>{pct(share)}</span>
                    {share !== null && <meter min={0} max={1} value={share} aria-hidden="true" className={styles.inlineMeter} />}
                  </div>
                </td>
                <td>{show(engaged)}</td>
                <td>{pct(engagedRate)}</td>
              </tr>
            ))}
            {!normalizedQuery && summary.other && (
              <tr className={styles.otherRow}>
                <th scope="row">{summary.other.label}</th>
                <td>{show(summary.other.sessions)}</td>
                <td>{pct(summary.other.share)}</td>
                <td>{show(summary.other.engaged)}</td>
                <td>{pct(summary.other.engagedRate)}</td>
              </tr>
            )}
          </tbody>
          <tfoot>
            <tr className={styles.totalRow}>
              <th scope="row">Total ({markets.length} top + remainder)</th>
              <td>{show(summary.totals.sessions)}</td>
              <td>{summary.totals.sessions ? "100%" : "—"}</td>
              <td>{show(summary.totals.engaged)}</td>
              <td>{pct(summary.totals.engagedRate)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}
