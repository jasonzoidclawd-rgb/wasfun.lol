import { proportion, MIN_SAMPLE } from "@/lib/vitals/behavior";
import type { Demographic, DemographicsReading } from "@/lib/vitals/demographics";
import { ownVisitsNote } from "./copy";
import styles from "./vitals.module.css";

const number = new Intl.NumberFormat("en");
const whole = new Intl.NumberFormat("en", { maximumFractionDigits: 0 });

/** Readings no source gives us today, and what each would need. */
export const DEMOGRAPHIC_GAPS = [
  "YouTube audience (age, gender, country of viewers): only the YouTube Analytics API has it, and it needs the channel owner's Google sign-in (OAuth); the YOUTUBE_API_KEY reads public counts only.",
  "Microsoft Clarity and Cloudflare Web Analytics: country, device and browser only (Clarity's are under Traffic); neither reports age, gender or interests.",
] as const;

function share(users: number, total: number): string {
  const r = proportion(users, total);
  if (r.rate === null) return "—";
  const p = (x: number) => whole.format(x * 100);
  return total < MIN_SAMPLE ? `${p(r.rate)}% · too few` : `${p(r.rate)}% (${p(r.low!)}–${p(r.high!)})`;
}

/** One line per reason, naming every row it covers (age, gender and interests share one). */
function gapGroups(items: Demographic[]): [string, string[]][] {
  const groups = new Map<string, string[]>();
  for (const item of items) {
    const why = item.status === "gap" ? item.why : "GA4 did not answer this request";
    groups.set(why, [...(groups.get(why) ?? []), item.label]);
  }
  return Array.from(groups);
}

export function DemographicsSection({ reading }: { reading: DemographicsReading }) {
  if (reading.status !== "ok") {
    return <section id="demographics"><h2>Demographics</h2>
      <p>{reading.status === "not-connected" ? "Reporting account not connected" : "Unavailable"}</p></section>;
  }
  const shown = reading.items.filter((item) => item.status === "ok");
  const missing = reading.items.filter((item) => item.status !== "ok");
  const gapRows = gapGroups(missing);
  return <section id="demographics">
    <h2>Demographics</h2>
    <p className={styles.note}>
      {reading.source} · {reading.start} to {reading.end} · users are browsers that load Google Analytics (blocked browsers are missing, share unknown); {ownVisitsNote}.
      Shares are of the users GA4 reported for that row&apos;s question, with a 95% range; under {MIN_SAMPLE} users a share is shown but marked too few.
    </p>
    <div className={styles.pair}>
      {shown.map((item) => item.status === "ok" && <section key={item.dimension} className={styles.panel} aria-labelledby={`demo-${item.dimension}`}>
        <h3 id={`demo-${item.dimension}`}>{item.label}</h3>
        <div className={styles.tableWrap}><table>
          <thead><tr><th scope="col">{item.label}</th><th scope="col">Users</th><th scope="col">Share</th></tr></thead>
          <tbody>
            {item.rows.map((row) => <tr key={row.key}>
              <th scope="row">{row.key}</th>
              <td>{number.format(row.users)}</td>
              <td>
                <div className={styles.barCell}>
                  <span>{share(row.users, item.total)}</span>
                  {item.total > 0 && <meter min={0} max={item.total} value={row.users} aria-hidden="true" className={styles.inlineMeter} />}
                </div>
              </td>
            </tr>)}
            {item.unknown > 0 && <tr><th scope="row">Not placed by GA4</th><td>{number.format(item.unknown)}</td><td>{share(item.unknown, item.total)}</td></tr>}
          </tbody>
        </table></div>
      </section>)}
    </div>
    <details className={styles.releaseDetails}>
      <summary>What cannot be read yet ({gapRows.length + DEMOGRAPHIC_GAPS.length} named gaps)</summary>
      <ul className={styles.list}>
        {gapRows.map(([why, labels]) => <li key={why}>{labels.join(", ")}: {why}.</li>)}
        {DEMOGRAPHIC_GAPS.map((gap) => <li key={gap}>{gap}</li>)}
      </ul>
    </details>
  </section>;
}
