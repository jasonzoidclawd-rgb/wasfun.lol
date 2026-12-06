import type { SearchLoopReading } from "@/lib/vitals/search-loop";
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

export function SearchLoopSection({ reading }: { reading: SearchLoopReading }) {
  return (
    <details className={styles.releaseDetails} open>
      <summary>Search self-improvement loop · augment gaps &amp; CTR checks</summary>
      {reading.status === "ok" ? (
        reading.opportunities.length ? (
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
                {reading.opportunities.map((item) => (
                  <tr key={item.path}>
                    <th scope="row">
                      <code>{item.path}</code>
                    </th>
                    <td>{number.format(item.impressions)}</td>
                    <td>{number.format(item.clicks)}</td>
                    <td>{item.ctrPct}%</td>
                    <td>{item.position}</td>
                    <td>{item.gaps.join(", ")}</td>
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
                  <td>{SEARCH_VERDICT[c.verdict]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </details>
  );
}
