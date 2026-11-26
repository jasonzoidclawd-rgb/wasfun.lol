import {
  GA_FIRST_DAY,
  MIN_SAMPLE,
  detectableDifference,
  proportion,
  type BehaviorReading,
  type Cohort,
  type Rate,
  type RetentionReading,
  type TemplateBehavior,
} from "@/lib/vitals/behavior";
import styles from "./vitals.module.css";
import { ownVisitsNote } from "./copy";

const number = new Intl.NumberFormat("en");
const oneDecimal = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });
const whole = new Intl.NumberFormat("en", { maximumFractionDigits: 0 });
/** One decimal below 10, whole numbers above (the admin page is English only). */
const figure = (value: number) => (value < 10 ? oneDecimal : whole).format(value);

function pct(rate: Rate): string {
  if (rate.rate === null) return "—";
  const value = figure(rate.rate * 100);
  if (rate.total < MIN_SAMPLE) return `${value}% · ${rate.count}/${rate.total} · too few`;
  return `${value}% (${Math.round((rate.low ?? 0) * 100)}–${Math.round((rate.high ?? 0) * 100)}) · ${rate.count}/${rate.total}`;
}

const share = (item: TemplateBehavior, event: keyof TemplateBehavior["events"]) => proportion(item.events[event] ?? 0, item.views);
const per100 = (count: number, views: number) => views ? figure(count / views * 100) : "—";

const VERDICT = {
  up: "Higher, beyond chance (95%)",
  down: "Lower, beyond chance (95%)",
  flat: "No clear difference",
  thin: `Too few page views (under ${MIN_SAMPLE} on a side)`,
  "no-before": "No data before the change",
  "too-early": "Not live long enough",
} as const;

/** What to try next, from the augment funnel; heuristics, not measured effects. */
export function nextSteps(reading: Extract<BehaviorReading, { status: "ok" }>): string[] {
  const augment = reading.templates.find(({ template }) => template === "augment");
  if (!augment || augment.views < MIN_SAMPLE) return [`Augment pages have ${augment?.views ?? 0} views in this range; suggestions start at ${MIN_SAMPLE}.`];
  const steps: string[] = [];
  if (reading.detailAvailable && reading.augmentSections.length) {
    const answers = ["key-points", "who", "builds", "champions"].map((key) => ({
      key, rate: proportion(reading.augmentSections.find((s) => s.key === key)?.count ?? 0, augment.views),
    }));
    const weakest = answers.sort((a, b) => (a.rate.rate ?? 0) - (b.rate.rate ?? 0))[0];
    steps.push(`Only ${pct(weakest.rate)} of augment page views had "${weakest.key}" on screen: move it up or link to it from the first screen.`);
  }
  const next = augment.events.internal_link ?? 0;
  if (next / augment.views < 0.2) {
    steps.push(`${per100(next, augment.views)} clicks to another page per 100 augment views: most readers leave from here. Add a next step beside the key points and builds (a champion plan, a related augment).`);
  }
  const half = share(augment, "scroll_50");
  if (half.rate !== null && half.rate < 0.3 && augment.events.scroll_50 !== undefined) {
    steps.push(`Only ${pct(half)} scroll halfway: anything below the middle of an augment page is read by few; keep answers above it.`);
  }
  return steps.slice(0, 3);
}

export function BehaviorSection({ reading }: { reading: BehaviorReading }) {
  if (reading.status !== "ok") {
    return <section id="behavior"><h2>Site behaviour</h2>
      <p>{reading.status === "not-connected" ? "Reporting account not connected" : "Unavailable"}</p></section>;
  }
  const augment = reading.templates.find(({ template }) => template === "augment");
  const mdd = detectableDifference(augment?.views ?? 0);
  return <section id="behavior">
    <h2>Site behaviour</h2>
    <p className={styles.note}>
      GA4 · {reading.start} to {reading.end} · page views from browsers that load Google Analytics (blocked browsers are missing, share unknown); {ownVisitsNote}.
      Rates are per page view with a 95% range. {mdd !== null
        ? `With ${number.format(augment!.views)} augment page views, two equal windows can only tell apart differences of about ${mdd} percentage points.`
        : "Augment pages have too few views to compare anything yet."}
    </p>
    <div className={styles.tableWrap}><table>
      <thead><tr>
        <th scope="col">Page type</th><th scope="col">Views</th><th scope="col">Engaged s / view</th>
        <th scope="col">Scrolled 25%</th><th scope="col">50%</th><th scope="col">75%</th><th scope="col">90%</th>
        <th scope="col">Next page / 100</th><th scope="col">Overlay clicks</th><th scope="col">Searches</th>
        <th scope="col">Outbound</th><th scope="col">Community</th><th scope="col">Language</th>
      </tr></thead>
      <tbody>{reading.templates.map((item) => <tr key={item.template}>
        <th scope="row">{item.template}</th>
        <td>{number.format(item.views)}</td>
        <td>{item.engagedSeconds === null ? "—" : Math.round(item.engagedSeconds)}</td>
        {(["scroll_25", "scroll_50", "scroll_75", "scroll"] as const).map((event) =>
          <td key={event}>{pct(share(item, event))}</td>)}
        <td>{per100(item.events.internal_link ?? 0, item.views)}</td>
        <td>{number.format((item.events.overlay_promo_click ?? 0) + (item.events.overlay_cta_click ?? 0))}</td>
        <td>{number.format(item.events.entity_search ?? 0)}</td>
        <td>{number.format(item.events.click ?? 0)}</td>
        <td>{number.format(item.events.community_click ?? 0)}</td>
        <td>{number.format(item.events.locale_switch ?? 0)}</td>
      </tr>)}</tbody>
    </table></div>
    <div className={styles.pair}>
      <section className={styles.panel} aria-labelledby="behavior-sections">
        <h3 id="behavior-sections">Augment page blocks seen</h3>
        {reading.detailAvailable && augment ? (reading.augmentSections.length ? <dl className={styles.rows}>
          {reading.augmentSections.map(({ key, count }) => <div key={key}><dt>{key}</dt><dd>{pct(proportion(count, augment.views))}</dd></div>)}
        </dl> : <p>No block views recorded yet.</p>) : <p>Needs the GA4 custom dimension <code>section</code> (event scope).</p>}
      </section>
      <section className={styles.panel} aria-labelledby="behavior-links">
        <h3 id="behavior-links">Where augment readers go next</h3>
        {reading.detailAvailable ? (reading.augmentLinks.to.length ? <dl className={styles.rows}>
          {reading.augmentLinks.to.map(({ key, count }) => <div key={key}><dt>to {key}</dt><dd>{number.format(count)}</dd></div>)}
          {reading.augmentLinks.section.map(({ key, count }) => <div key={`s-${key}`}><dt>from block {key}</dt><dd>{number.format(count)}</dd></div>)}
        </dl> : <p>No internal clicks recorded yet.</p>) : <p>Needs the GA4 custom dimensions <code>section</code> and <code>to</code>.</p>}
      </section>
    </div>
    <section className={styles.panel} aria-labelledby="behavior-next">
      <h3 id="behavior-next">What to try next (suggestions, not measured)</h3>
      <ul className={styles.list}>{nextSteps(reading).map((step) => <li key={step}>{step}</li>)}</ul>
    </section>
    <section className={styles.panel} aria-labelledby="behavior-changes">
      <h3 id="behavior-changes">Did the last changes move anything?</h3>
      <p className={styles.note}>From <code>src/lib/vitals/site-changes.json</code>: up to 14 days before the day a change shipped against up to 14 days from the next day. Engaged time is a mean GA4 only reports as a total, so it is shown, never tested.</p>
      {reading.changes.length ? reading.changes.map((change) => <div key={change.id} className={styles.tableWrap}>
        <h4>{change.id} · {change.what} · {change.template}</h4>
        <table>
          <thead><tr><th scope="col">Metric</th><th scope="col">Before {change.window ? change.window.before.join(" to ") : ""}</th>
            <th scope="col">After {change.window ? change.window.after.join(" to ") : ""}</th><th scope="col">Reading</th></tr></thead>
          <tbody>{change.metrics.map((m) => <tr key={m.metric}>
            <th scope="row">{m.metric}</th><td>{m.before}</td><td>{m.after}</td>
            <td>{m.tested === false && m.verdict === "flat" ? "Shown only (not tested)" : VERDICT[m.verdict]}</td>
          </tr>)}</tbody>
        </table>
      </div>) : <p>No changes in the ledger.</p>}
    </section>
  </section>;
}

function cohortRow(cohort: Cohort, offsets: number[], lastDay: string, step: number) {
  return <tr key={cohort.start}>
    <th scope="row">{cohort.start}</th><td>{number.format(cohort.size)}</td>
    {offsets.map((n) => {
      // day N, or all of week N, is over
      const reached = new Date(Date.parse(cohort.start + "T00:00:00Z") + (n * step + step - 1) * 86400_000).toISOString().slice(0, 10) <= lastDay;
      return <td key={n}>{reached && cohort.size ? `${Math.round(((cohort.returned[n] ?? 0) / cohort.size) * 100)}% (${cohort.returned[n] ?? 0})` : "—"}</td>;
    })}
  </tr>;
}

export function RetentionSection({ reading }: { reading: RetentionReading }) {
  if (reading.status !== "ok") {
    return <section id="retention"><h2>Retention</h2>
      <p>{reading.status === "not-connected" ? "Reporting account not connected" : "Unavailable"}</p></section>;
  }
  const users = reading.users.new + reading.users.returning;
  const sessions = reading.sessions.new + reading.sessions.returning;
  return <section id="retention">
    <h2>Retention</h2>
    <p className={styles.note}>
      GA4 · {reading.start} to {reading.end} · GA4 has data from 2026-11-21 only. &quot;Returning&quot; means the same browser came back with its
      GA cookie; another device or cleared cookies counts as new, and visitors in the EEA, UK and Switzerland are cookieless (no consent banner),
      so they never count as returning. Read these as a lower bound.
    </p>
    <dl className={styles.inlineMetrics}>
      <div><dt>Users</dt><dd>{number.format(users)}</dd></div>
      <div><dt>Returning users</dt><dd>{pct(proportion(reading.users.returning, users))}</dd></div>
      <div><dt>Sessions from returning users</dt><dd>{pct(proportion(reading.sessions.returning, sessions))}</dd></div>
      <div><dt>Day-1 return</dt><dd>{pct(reading.d1)} · {reading.d1.cohorts} daily cohorts</dd></div>
      <div><dt>Day-7 return</dt><dd>{reading.d7.cohorts ? `${pct(reading.d7)} · ${reading.d7.cohorts} daily cohorts` : "No cohort is 7 days old yet"}</dd></div>
    </dl>
    <div className={styles.pair}>
      <div className={styles.tableWrap}><table>
        <thead><tr><th scope="col">Site language (landing page)</th><th scope="col">New sessions</th><th scope="col">Returning sessions</th><th scope="col">Returning share</th></tr></thead>
        <tbody>{reading.byLanguage.map((row) => <tr key={row.locale}><th scope="row">{row.locale}</th>
          <td>{number.format(row.new)}</td><td>{number.format(row.returning)}</td><td>{pct(proportion(row.returning, row.new + row.returning))}</td></tr>)}</tbody>
      </table></div>
      <div className={styles.tableWrap}><table>
        <thead><tr><th scope="col">Country</th><th scope="col">New users</th><th scope="col">Returning users</th><th scope="col">Returning share</th></tr></thead>
        <tbody>{reading.byCountry.map((row) => <tr key={row.country}><th scope="row">{row.country}</th>
          <td>{number.format(row.new)}</td><td>{number.format(row.returning)}</td><td>{pct(proportion(row.returning, row.new + row.returning))}</td></tr>)}</tbody>
      </table></div>
    </div>
    <details className={styles.releaseDetails}>
      <summary>Daily cohorts · share of first-time users back on day N</summary>
      <div className={styles.tableWrap}><table>
        <thead><tr><th scope="col">First visit</th><th scope="col">Users</th>{[1, 2, 3, 7].map((n) => <th key={n} scope="col">Day {n}</th>)}</tr></thead>
        <tbody>{reading.daily.map((cohort) => cohortRow(cohort, [1, 2, 3, 7], reading.end, 1))}</tbody>
      </table></div>
    </details>
    <details className={styles.releaseDetails}>
      <summary>Weekly cohorts (Sunday to Saturday) · share back in week N</summary>
      {reading.weekly?.length === 0 ? <p>No whole Sunday-to-Saturday week since {GA_FIRST_DAY} yet.</p> : reading.weekly ? <div className={styles.tableWrap}><table>
        <thead><tr><th scope="col">First week</th><th scope="col">Users</th>{[1, 2, 3, 4].map((n) => <th key={n} scope="col">Week {n}</th>)}</tr></thead>
        <tbody>{reading.weekly.map((cohort) => cohortRow(cohort, [1, 2, 3, 4], reading.end, 7))}</tbody>
      </table></div> : <p>Unavailable</p>}
    </details>
  </section>;
}
