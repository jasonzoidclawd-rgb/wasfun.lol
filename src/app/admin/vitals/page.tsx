import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { GoogleSignInButton } from "@/components/auth/GoogleSignInButton";
import { createClient } from "@/lib/supabase/server";
import { canViewVitals } from "@/lib/vitals/access";
import { loadVitals } from "@/lib/vitals/server";
import type { Metric, ReportRow } from "@/lib/vitals/reports";
import { copy } from "./copy";
import styles from "./vitals.module.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Project vitals | wasfun.lol",
  icons: { icon: "/icons/icon-192.png" },
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
};

const path = "/admin/vitals";
const dateFormat = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "Asia/Taipei" });
const timestamp = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Taipei" });
const number = new Intl.NumberFormat("en");
const dayMs = 86400_000;

function Chart({ title, note, points, accent, bars = false }: {
  title: string; note: string; points: Metric[]; accent: "jade" | "violet"; bars?: boolean;
}) {
  const max = Math.max(4, ...points.map(({ value }) => value));
  const step = Math.ceil(max / 4);
  const start = Date.parse(points[0]?.day ?? "");
  const elapsed = (Date.parse(points.at(-1)?.day ?? "") - start) / dayMs;
  const x = (day: string) => elapsed > 0 ? 46 + ((Date.parse(day) - start) / dayMs / elapsed) * 459 : 275;
  const y = (value: number) => 116 - (value / (step * 4)) * 98;
  const barWidth = Math.min(25, 300 / Math.max(1, elapsed));
  const latest = points.at(-1);
  const showLatest = latest && !(latest.capped && latest.value === 0);

  return (
    <figure className={styles.chart} data-accent={accent}>
      <figcaption>
        <h3>{title}</h3>
        <strong>{showLatest ? number.format(latest.value) + (latest.capped ? "+" : "") : "—"}</strong>
        <span>{note}</span>
      </figcaption>
      {latest ? <svg viewBox="0 0 540 147" aria-hidden="true">
        {[0, 1, 2, 3, 4].map((tick) => <g key={tick}>
          <line x1="36" x2="519" y1={y(tick * step)} y2={y(tick * step)} className={styles.gridline} />
          <text x="30" y={y(tick * step) + 4} textAnchor="end">{number.format(tick * step)}</text>
        </g>)}
        {points.map((point, index) => {
          const prev = points[index - 1];
          return (
            <g key={point.day}>
              <title>{[dateFormat.format(new Date(point.day)), number.format(point.value) + (point.capped ? "+" : "")].join(" · ")}</title>
              {bars ? <rect x={x(point.day) - barWidth / 2} y={y(point.value)} width={barWidth}
                height={Math.max(1, 116 - y(point.value))} rx="2" opacity={point.capped ? .38 : .9} /> : <>
                {prev && Date.parse(point.day) - Date.parse(prev.day) === dayMs ?
                  <line x1={x(prev.day)} y1={y(prev.value)} x2={x(point.day)} y2={y(point.value)} className={styles.seriesLine} /> : null}
                <circle cx={x(point.day)} cy={y(point.value)} r={points.length > 22 ? 2 : 3} />
              </>}
              {index === 0 || index === points.length - 1 || (points.length > 4 && index === Math.floor(points.length / 2)) ?
                <text x={x(point.day)} y={140} textAnchor="middle">{dateFormat.format(new Date(point.day))}</text> : null}
            </g>
          );
        })}
      </svg> : null}
      {latest ? <details className={styles.chartDetails}>
        <summary>{title} · {points.length} snapshots</summary>
        <dl className={styles.rows}>
          {points.map(({day, value, capped}) => <div key={day}><dt>{day}</dt><dd>{number.format(value)}{capped ? "+" : ""}</dd></div>)}
        </dl>
      </details> : null}
    </figure>
  );
}

function Breakdown({ title, rows, unit }: { title: string; rows: ReportRow[]; unit: string }) {
  if (rows.length === 0) return null;
  const max = Math.max(1, ...rows.map(({ value }) => value));

  return <figure className={styles.breakdown}>
    <figcaption><strong>{title}</strong> <span>{unit}</span></figcaption>
    <ol>
      {rows.map(({ label, value, clicks }, index) =>
        <li key={`${label}-${index}`}>
          <span>{label}</span>
          <b>{number.format(value)}{clicks === undefined ? "" : ` / ${number.format(clicks)}`}</b>
          <meter min={0} max={max} value={value} aria-hidden="true" />
        </li>,
      )}
    </ol>
  </figure>;
}

function Stat({ name, value, accent = "jade" }: { name: string; value: number | null; accent?: "jade" | "violet" }) {
  return <div className={styles.stat} data-accent={accent}><dt>{name}</dt><dd>{value === null ? "—" : number.format(value)}</dd></div>;
}

export default async function VitalsPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const owner = process.env.WASFUN_VITALS_OWNER;
  if (!owner?.trim() || !process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) notFound();
  const { data, error } = await (await createClient()).auth.getUser();
  if (!data.user) {
    return <main className={styles.signIn}>
      <h1>{copy.title}</h1>
      <p>{copy.signInPrompt}</p>
      <GoogleSignInButton label={copy.signIn} next={path} />
    </main>;
  }
  if (error || !canViewVitals(data.user, owner)) notFound();
  const [{ range }, { history, downloads, pipeline, deployment, activeSubscriptions, checkout, adsConfigured }] = await Promise.all([
    searchParams,
    loadVitals(),
  ]);
  const selected = range === "7" || range === "90" ? range : "30";
  const last = history?.latest;
  const detail = last?.breakdowns;
  const reportDay = last ? new Date(Date.parse(last.at) + 8 * 3600_000).toISOString().slice(0, 10) : null;
  const cutoff = reportDay ? Date.parse(reportDay) - (Number(selected) - 1) * dayMs : 0;
  const points = (key: keyof NonNullable<typeof history>["series"]) =>
    Array.from(history?.series[key].values() ?? []).filter((point) => Date.parse(point.day) >= cutoff);
  const installerTotal = downloads?.reduce((sum, item) => sum + item.windows + item.mac, 0) ?? null;
  const updates = downloads?.reduce((sum, item) => sum + item.updateRequests, 0) ?? null;
  const sectionIds = ["traffic", "overlay", "revenue", "health"] as const;
  const show = (value: number | null | undefined) => value == null ? "—" : number.format(value);

  return <div className={styles.shell}>
    <header className={styles.brand}><div>
      <Link href="/" prefetch={false}><span aria-hidden="true">{"//"}</span> wasfun.lol</Link>
      <span className={styles.owner}>{copy.ownerOnly}</span>
    </div></header>
    <main className={styles.main}>
      <div className={styles.heading}>
        <div><h1>{copy.title}</h1><p>{last ? copy.snapshot(timestamp.format(new Date(last.at))) : copy.noReport}</p></div>
        <nav className={styles.range} aria-label={copy.dateRange}>
          {["7", "30", "90"].map((days) => <a key={days} href={`${path}?range=${days}`}
            aria-current={days === selected ? "page" : undefined}>{copy.days(days)}</a>)}
        </nav>
      </div>
      <nav className={styles.sections} aria-label={copy.sections}>
        {sectionIds.map((name) => <a key={name} href={`#${name}`}>{copy[name]}</a>)}
      </nav>
      <section id="traffic">
        <h2>{copy.traffic}</h2>
        <div className={styles.pair}>
          <Chart title={copy.sessions} note={copy.sessionsNote} points={points("sessions")} accent="jade" />
          <Chart title={copy.clicks} note={copy.clicksNote} points={points("clicks")} accent="violet" />
        </div>
        <dl className={styles.inlineMetrics}>
          <div><dt>{copy.visitors}</dt><dd>{show(points("visitors").at(-1)?.value)}</dd></div>
          <div><dt>{copy.bots}</dt><dd>{show(points("bots").at(-1)?.value)}</dd></div>
          <div><dt>{copy.impressions}</dt><dd>{show(points("impressions").at(-1)?.value)}</dd></div>
          <div><dt>{copy.accounts}</dt><dd>{show(last?.accounts)}</dd></div>
          <div><dt>{copy.newAccounts}</dt><dd>{show(last?.newAccounts)}</dd></div>
          <div><dt>{copy.signedIn}</dt><dd>{show(last?.signedIn)}</dd></div>
        </dl>
        {detail && (detail.referrers.length || detail.countries.length || detail.pages.length || detail.devices.length) ? (
          <details className={styles.releaseDetails} open>
            <summary>{copy.trafficBreakdown}</summary>
            <div className={styles.pair}>
              <Breakdown title={copy.referrers} rows={detail.referrers} unit="Sessions" />
              <Breakdown title={copy.pages} rows={detail.pages} unit="Sessions" />
              <Breakdown title={copy.countries} rows={detail.countries} unit="Sessions" />
              <Breakdown title={copy.devices} rows={detail.devices} unit="Sessions" />
            </div>
          </details>
        ) : null}
        {detail && (detail.googleQueries.length || detail.googleCountries.length) ? (
          <details className={styles.releaseDetails}>
            <summary>{copy.searchBreakdown}</summary>
            <div className={styles.pair}>
              <Breakdown title={copy.searchQueries} rows={detail.googleQueries} unit="Impressions" />
              <Breakdown title={copy.countries} rows={detail.googleCountries} unit="Impressions" />
            </div>
          </details>
        ) : null}
        <details className={styles.releaseDetails} open>
          <summary>{copy.bing}</summary>
          {!last?.bingReported ? <p>{copy.bingStatus[detail?.bingStatus ?? "unavailable"]}</p> : null}
          {detail?.bingDay ? <p>Latest provider data · {detail.bingDay}</p> : null}
          {points("bingClicks").length || points("bingImpressions").length ? <div className={styles.pair}>
            <Chart title={copy.bingClicks} note={copy.bingNote} points={points("bingClicks")} accent="jade" />
            <Chart title={copy.bingImpressions} note={copy.bingNote} points={points("bingImpressions")} accent="violet" />
          </div> : null}
          {detail && (detail.bingQueries.length || detail.bingPages.length) ? (
            <details className={styles.releaseDetails}>
              <summary>{copy.bingBreakdown}</summary>
              <div className={styles.pair}>
                <Breakdown title={copy.searchQueries} rows={detail.bingQueries} unit="Impressions / clicks" />
                <Breakdown title={copy.pages} rows={detail.bingPages} unit="Impressions / clicks" />
              </div>
            </details>
          ) : null}
        </details>
      </section>
      <section id="overlay">
        <h2>{copy.overlay}</h2>
        <div className={styles.overlayCharts}>
          <dl className={styles.stats}>
            <Stat name={copy.installers} value={installerTotal} />
            <Stat name={copy.updates} value={updates} accent="violet" />
            <Stat name={copy.uploaders} value={last?.uploaders ?? null} />
          </dl>
          <Chart title={copy.games} note={copy.gamesNote} points={points("games")} accent="violet" bars />
        </div>
        <dl className={styles.inlineMetrics}>
          <div><dt>{copy.anon}</dt><dd>{show(last?.anonymous)}</dd></div>
          <div><dt>{copy.linked}</dt><dd>{show(last?.linked)}</dd></div>
          <div><dt>{copy.newAnon}</dt><dd>{show(last?.newAnonymous)}</dd></div>
          <div><dt>{copy.newLinked}</dt><dd>{show(last?.newLinked)}</dd></div>
          <div><dt>{copy.dayUploaders}</dt><dd>{show(last?.uploaders24h)}</dd></div>
          <div><dt>{copy.weekGames}</dt><dd>{show(last?.games7d)}{last?.capped ? "+" : ""}</dd></div>
          <div><dt>{copy.gradedGames}</dt><dd>{show(last?.gradedGames)}</dd></div>
          <div><dt>{copy.gradedDevices}</dt><dd>{show(last?.gradedDevices)}</dd></div>
          <div><dt>{copy.repeatDevices}</dt><dd>{show(last?.repeatDevices)}</dd></div>
        </dl>
        <details className={styles.releaseDetails}>
          <summary>{copy.downloadsTrend}</summary>
          <div className={styles.pair}>
            <Chart title={copy.installers} note={copy.cumulativeNote} points={points("downloads")} accent="jade" />
            <Chart title={copy.updates} note={copy.cumulativeNote} points={points("updates")} accent="violet" />
          </div>
        </details>
        <details className={styles.releaseDetails}>
          <summary>{copy.releases}</summary>
          {downloads?.length ? <div className={styles.tableWrap}><table><thead><tr>
            {[copy.version, "Windows", "Mac", copy.updates].map((column) => <th key={column} scope="col">{column}</th>)}
          </tr></thead><tbody>
            {downloads.map((item) => <tr key={item.version}><th scope="row">{item.version}</th>
              <td>{show(item.windows)}</td><td>{show(item.mac)}</td><td>{show(item.updateRequests)}</td></tr>)}
          </tbody></table></div> : <p>{copy.unavailable}</p>}
        </details>
      </section>
      <div className={styles.pair}>
        <section className={styles.panel} id="revenue">
          <h2>{copy.revenue}</h2>
          <dl className={styles.rows}>
            <div><dt>{copy.adDelivery}</dt><dd>{adsConfigured ? copy.enabled : copy.disabled}</dd></div>
            <div><dt>{copy.adRevenue}</dt><dd>{copy.noRevenue}</dd></div>
            <div><dt>{copy.paidRevenue}</dt><dd>{copy.noRevenue}</dd></div>
            <div><dt>{copy.subscriptions}</dt><dd>{show(activeSubscriptions)}</dd></div>
            <div><dt>{copy.checkout}</dt><dd>{checkout ? copy.enabled : copy.disabled}</dd></div>
          </dl>
        </section>
        <section className={styles.panel} id="health">
          <h2>{copy.health}</h2>
          <dl className={styles.rows}>
            <div><dt>{copy.deployment}</dt><dd>{deployment?.[0]?.slice(0, 12) || "—"}</dd></div>
            <div><dt>{copy.pipeline}</dt><dd>{pipeline?.overall ?? "—"}</dd></div>
            <div><dt>{copy.livePatch}</dt><dd>{pipeline?.structural.patch ?? "—"}</dd></div>
            <div><dt>{copy.statsPatch}</dt><dd>{pipeline?.statistics?.patch ?? "—"} {pipeline?.statistics?.augment_stats?.provider}</dd></div>
            <div><dt>{copy.dataUpdated}</dt><dd>{pipeline?.generated_at ? timestamp.format(new Date(pipeline.generated_at)) : "—"}</dd></div>
            {pipeline?.degraded_lanes?.length ? <div><dt>{copy.degraded}</dt><dd>{pipeline.degraded_lanes.join(", ")}</dd></div> : null}
          </dl>
        </section>
      </div>
      <footer className={styles.sources}>
        <a href="https://github.com/jasonzoidclawd-rgb/wasfun.lol/issues/237">{copy.reportSource}</a>
        <a href="https://github.com/jasonzoidclawd-rgb/wasfun.lol-releases/releases">{copy.releaseSource}</a>
        <Link href="/account" prefetch={false}>{copy.account}</Link>
      </footer>
    </main>
  </div>;
}
