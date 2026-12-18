import { formatDecimal } from "@/lib/i18n/format-decimal";
import {
  GA_FIRST_DAY,
  SITE_CHANGES,
  addDays,
  type Change,
  MIN_SAMPLE,
  detectableDifference,
  proportion,
  type BehaviorReading,
  type ChangeCheck,
  type Cohort,
  type Rate,
  type RetentionReading,
  type TemplateBehavior,
} from "@/lib/vitals/behavior";
import { summarizeTemplates } from "@/lib/vitals/overview";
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
  "shown-only": "Shown only (not tested)",
} as const;

const VERDICT_TONE: Record<keyof typeof VERDICT, "jade" | "rose" | "amber" | "neutral"> = {
  up: "jade",
  down: "rose",
  flat: "neutral",
  thin: "amber",
  "no-before": "neutral",
  "too-early": "neutral",
  "shown-only": "neutral",
};

/**
 * One row per full day since the change went live: that day's count and
 * denominator, and the running total since day 1 with its 95% range and the
 * test against the whole before window. A day under MIN_SAMPLE views is marked
 * too few and is never read on its own.
 */
function DayByDay({ change, open }: { change: ChangeCheck; open: boolean }) {
  if (change.frozen) return <p className={styles.note}>Settled 14-day outcome frozen in <code>site-changes.json</code> (zero GA4 quota).</p>;
  if (change.days === null) return <p className={styles.note}>Day by day: GA4 did not return the daily rows this time (named gap, not zero).</p>;
  if (!change.days.length) return <p className={styles.note}>Day by day: starts {change.live}, its first full day live.</p>;
  return <details className={styles.releaseDetails} open={open}>
    <summary>Day by day since {change.live} · {change.days.length} of 14 days · each day, then the running total since day 1 against before</summary>
    <div className={styles.tableWrap}><table>
      <thead><tr><th scope="col">Day</th><th scope="col">Views</th>
        {change.metrics.map(({ metric }) => <th key={metric} scope="col" colSpan={2}>{metric}: that day · since day 1 (95%)</th>)}</tr></thead>
      <tbody>{change.days.map((day) => <tr key={day.day} data-thin={day.thin || undefined}>
        <th scope="row">{day.n} · {day.day}{day.thin ? " · too few to read" : ""}</th>
        <td>{number.format(day.views)}</td>
        {day.metrics.map((m) => [
          <td key={`${m.metric}-d`}>{m.day.text}</td>,
          <td key={`${m.metric}-s`}>{m.since.text} · {VERDICT[m.since.verdict]}</td>,
        ])}
      </tr>)}</tbody>
    </table></div>
  </details>;
}

export type StepStatus = { kind: "open" | "pending" | "measuring" | "measured"; text: string };
export type NextStep = { key: string; observation: string; action: string | null; status: StepStatus };

/**
 * Where the change ledger stands on a suggestion: the newest row on the same
 * template whose `addresses` names it. While that change waits to go live or is
 * inside its 14-day reading, the advice is dropped so the page never asks for
 * work that is already live.
 */
export function stepStatus(key: string, template: string, lastDay: string, ledger: Change[]): StepStatus {
  const row = ledger.filter((c) => c.template === template && c.addresses?.includes(key)).sort((a, b) => a.live.localeCompare(b.live)).at(-1);
  if (!row) return { kind: "open", text: "No change in the ledger addresses this yet." };
  const end = addDays(row.live, 13);
  const changed = `Changed ${row.shipped} (${row.id})`;
  if (lastDay < row.live) return { kind: "pending", text: `${changed}; its first full day live is ${row.live}, so these numbers are from before it.` };
  if (lastDay < end) {
    const day = Math.round((Date.parse(lastDay) - Date.parse(row.live)) / 86400_000) + 1;
    return { kind: "measuring", text: `${changed}; being measured until ${end} (day ${day} of 14), see "Did the last changes move anything?". On hold until then.` };
  }
  return { kind: "measured", text: `${changed}; its 14-day reading ended ${end}. Still below the bar, so open again.` };
}

const STATUS_LABEL = { open: "Open.", pending: "Done, not live yet.", measuring: "Done, measuring.", measured: "Measured." } as const;
const STATUS_TONE: Record<StepStatus["kind"], "jade" | "amber" | "violet" | "neutral"> = {
  open: "amber",
  pending: "violet",
  measuring: "jade",
  measured: "neutral",
};

/** What to try next, from the augment funnel; heuristics, not measured effects. */
export function nextSteps(reading: Extract<BehaviorReading, { status: "ok" }>, ledger: Change[] = SITE_CHANGES): NextStep[] {
  const augment = reading.templates.find(({ template }) => template === "augment");
  if (!augment || augment.views < MIN_SAMPLE) {
    return [{ key: "volume", observation: `Augment pages have ${augment?.views ?? 0} views in this range; suggestions start at ${MIN_SAMPLE}.`,
      action: null, status: { kind: "open", text: "" } }];
  }
  const raw: Omit<NextStep, "status">[] = [];
  if (reading.detailAvailable && reading.augmentSections.length) {
    const answers = ["key-points", "who", "builds", "champions"].map((key) => ({
      key, rate: proportion(reading.augmentSections.find((s) => s.key === key)?.count ?? 0, augment.views),
    }));
    const weakest = answers.sort((a, b) => (a.rate.rate ?? 0) - (b.rate.rate ?? 0))[0];
    raw.push({ key: `section:${weakest.key}`, observation: `Only ${pct(weakest.rate)} of augment page views had "${weakest.key}" on screen.`,
      action: "Move it up or link to it from the first screen." });
  }
  const next = augment.events.internal_link ?? 0;
  if (next / augment.views < 0.2) {
    raw.push({ key: "next_page", observation: `${per100(next, augment.views)} clicks to another page per 100 augment views: most readers leave from here.`,
      action: "Add a next step beside the key points and builds (a champion plan, a related augment)." });
  }
  const half = share(augment, "scroll_50");
  if (half.rate !== null && half.rate < 0.3 && augment.events.scroll_50 !== undefined) {
    raw.push({ key: "scroll_50", observation: `Only ${pct(half)} scroll halfway: anything below the middle of an augment page is read by few.`,
      action: "Keep answers above it." });
  }
  return raw.slice(0, 3).map((step) => {
    const status = stepStatus(step.key, "augment", reading.end, ledger);
    return { ...step, status, action: status.kind === "pending" || status.kind === "measuring" ? null : step.action };
  });
}

function TemplateRows({
  rows,
  shares,
}: {
  rows: TemplateBehavior[];
  shares: Record<string, number | null>;
}) {
  return <>
    {rows.map((item) => {
      const shareRatio = shares[item.template] ?? null;
      return <tr key={item.template}>
        <th scope="row">
          {item.template}
          {shareRatio !== null ? <span className={styles.rowSub}> ({formatDecimal(shareRatio * 100, 0, "en")}%)</span> : null}
        </th>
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
      </tr>;
    })}
  </>;
}

function ChangeBlock({ change, open }: { change: ChangeCheck; open: boolean }) {
  return <div className={styles.tableWrap}>
    <h4>{change.id} · {change.what} · {change.template}</h4>
    <table>
      <thead><tr><th scope="col">Metric</th><th scope="col">Before {change.window ? change.window.before.join(" to ") : ""}</th>
        <th scope="col">After {change.window ? change.window.after.join(" to ") : ""}</th><th scope="col">Reading</th></tr></thead>
      <tbody>{change.metrics.map((m) => {
        const verdictKey = m.tested === false && m.verdict === "flat" ? "shown-only" : m.verdict;
        return <tr key={m.metric}>
          <th scope="row">{m.metric}</th><td>{m.before}</td><td>{m.after}</td>
          <td><span className={styles.pill} data-tone={VERDICT_TONE[verdictKey]}>{VERDICT[verdictKey]}</span></td>
        </tr>;
      })}</tbody>
    </table>
    <DayByDay change={change} open={open} />
  </div>;
}

export function BehaviorSection({ reading }: { reading: BehaviorReading }) {
  if (reading.status !== "ok") {
    return <section id="behavior"><h2>Site behaviour</h2>
      <p>{reading.status === "not-connected" ? "Reporting account not connected" : "Unavailable"}</p></section>;
  }
  const augment = reading.templates.find(({ template }) => template === "augment");
  const mdd = detectableDifference(augment?.views ?? 0);
  const summary = summarizeTemplates(reading.templates);
  const { primary, lowVolume, shareByTemplate, totals } = summary;
  const activeChanges = reading.changes.filter((c) => !c.frozen);
  const frozenChanges = reading.changes.filter((c) => c.frozen);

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
      <tbody><TemplateRows rows={primary.length ? primary : reading.templates} shares={shareByTemplate} /></tbody>
      <tfoot>
        <tr className={styles.totalRow}>
          <th scope="row">Site total ({reading.templates.length} templates)</th>
          <td>{number.format(totals.views)}</td>
          <td>{totals.engagedSeconds === null ? "—" : Math.round(totals.engagedSeconds)}</td>
          <td colSpan={4}>Weighted across templates</td>
          <td>{totals.internalLinksPer100 === null ? "—" : figure(totals.internalLinksPer100)}</td>
          <td>{number.format(totals.overlayClicks)}</td>
          <td>{number.format(totals.searches)}</td>
          <td>{number.format(totals.outbound)}</td>
          <td>{number.format(totals.community)}</td>
          <td>{number.format(totals.languageSwitches)}</td>
        </tr>
      </tfoot>
    </table></div>
    {primary.length > 0 && lowVolume.length > 0 ? (
      <details className={styles.releaseDetails}>
        <summary>Low-volume templates ({lowVolume.length} under {MIN_SAMPLE} views)</summary>
        <div className={styles.tableWrap}><table>
          <thead><tr>
            <th scope="col">Page type</th><th scope="col">Views</th><th scope="col">Engaged s / view</th>
            <th scope="col">Scrolled 25%</th><th scope="col">50%</th><th scope="col">75%</th><th scope="col">90%</th>
            <th scope="col">Next page / 100</th><th scope="col">Overlay clicks</th><th scope="col">Searches</th>
            <th scope="col">Outbound</th><th scope="col">Community</th><th scope="col">Language</th>
          </tr></thead>
          <tbody><TemplateRows rows={lowVolume} shares={shareByTemplate} /></tbody>
        </table></div>
      </details>
    ) : null}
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
      <ul className={styles.list}>{nextSteps(reading).map((step) => <li key={step.key} data-status={step.status.kind}>
        <span className={styles.pill} data-tone={STATUS_TONE[step.status.kind]}>{STATUS_LABEL[step.status.kind]}</span>{" "}
        {step.observation}{step.action ? ` ${step.action}` : ""}
        {step.status.text ? <><br /><strong>{STATUS_LABEL[step.status.kind]}</strong> {step.status.text}</> : null}
      </li>)}</ul>
    </section>
    <section className={styles.panel} aria-labelledby="behavior-changes">
      <h3 id="behavior-changes">Did the last changes move anything?</h3>
      <p className={styles.note}>From <code>src/lib/vitals/site-changes.json</code>: up to 14 days before the day a change shipped against up to 14 days from the next day. Engaged time is a mean GA4 only reports as a total, so it is shown, never tested.</p>
      {reading.changes.length ? <>
        {activeChanges.map((change, index) => <ChangeBlock key={change.id} change={change} open={index === 0} />)}
        {frozenChanges.length > 0 ? (
          <details className={styles.releaseDetails}>
            <summary>Settled 14-day outcomes ({frozenChanges.length} frozen · zero GA4 quota)</summary>
            {frozenChanges.map((change) => <ChangeBlock key={change.id} change={change} open={false} />)}
          </details>
        ) : null}
      </> : <p>No changes in the ledger.</p>}
    </section>
  </section>;
}

function heatLevel(ratio: number | null): "high" | "mid" | "low" | undefined {
  if (ratio === null || ratio <= 0) return undefined;
  if (ratio >= 0.15) return "high";
  if (ratio >= 0.05) return "mid";
  return "low";
}

function cohortRow(cohort: Cohort, offsets: number[], lastDay: string, step: number) {
  return <tr key={cohort.start}>
    <th scope="row">{cohort.start}</th><td>{number.format(cohort.size)}</td>
    {offsets.map((n) => {
      // day N, or all of week N, is over
      const reached = new Date(Date.parse(cohort.start + "T00:00:00Z") + (n * step + step - 1) * 86400_000).toISOString().slice(0, 10) <= lastDay;
      const ratio = reached && cohort.size ? (cohort.returned[n] ?? 0) / cohort.size : null;
      return <td key={n} data-heat={heatLevel(ratio)}>
        {reached && cohort.size ? `${Math.round(((cohort.returned[n] ?? 0) / cohort.size) * 100)}% (${cohort.returned[n] ?? 0})` : "—"}
      </td>;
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
    <dl className={styles.kpiTiles}>
      <div><dt>Users</dt><dd>{number.format(users)}</dd></div>
      <div><dt>Returning users</dt><dd>{pct(proportion(reading.users.returning, users))}</dd></div>
      <div><dt>Sessions from returning users</dt><dd>{pct(proportion(reading.sessions.returning, sessions))}</dd></div>
      <div><dt>Day-1 return</dt><dd>{pct(reading.d1)} · {reading.d1.cohorts} daily cohorts</dd></div>
      <div><dt>Day-7 return</dt><dd>{reading.d7.cohorts ? `${pct(reading.d7)} · ${reading.d7.cohorts} daily cohorts` : "No cohort is 7 days old yet"}</dd></div>
    </dl>
    <div className={styles.pair}>
      <section className={styles.panel} aria-labelledby="ret-lang">
        <h3 id="ret-lang">Site language (landing page)</h3>
        <div className={styles.tableWrap}><table>
          <thead><tr><th scope="col">Site language (landing page)</th><th scope="col">New sessions</th><th scope="col">Returning sessions</th><th scope="col">Returning share</th></tr></thead>
          <tbody>{reading.byLanguage.map((row) => <tr key={row.locale}><th scope="row">{row.locale}</th>
            <td>{number.format(row.new)}</td><td>{number.format(row.returning)}</td><td>{pct(proportion(row.returning, row.new + row.returning))}</td></tr>)}</tbody>
        </table></div>
      </section>
      <section className={styles.panel} aria-labelledby="ret-country">
        <h3 id="ret-country">Country</h3>
        <div className={styles.tableWrap}><table>
          <thead><tr><th scope="col">Country</th><th scope="col">New users</th><th scope="col">Returning users</th><th scope="col">Returning share</th></tr></thead>
          <tbody>{reading.byCountry.map((row) => <tr key={row.country}><th scope="row">{row.country}</th>
            <td>{number.format(row.new)}</td><td>{number.format(row.returning)}</td><td>{pct(proportion(row.returning, row.new + row.returning))}</td></tr>)}</tbody>
        </table></div>
      </section>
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
