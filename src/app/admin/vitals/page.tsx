import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { GoogleSignInButton } from "@/components/auth/GoogleSignInButton";
import { createClient } from "@/lib/supabase/server";
import { canViewVitals } from "@/lib/vitals/access";
import { loadVitals } from "@/lib/vitals/server";
import type { Metric, ReportRow } from "@/lib/vitals/reports";
import { RefreshVitals } from "./RefreshVitals";
import { MarkInternalVisitor } from "./MarkInternalVisitor";
import { BehaviorSection, RetentionSection } from "./BehaviorSections";
import { ChannelsSection } from "./ChannelsSection";
import { OverlayDataSection } from "./OverlayDataSection";
import { DownloadFunnelSection } from "./DownloadFunnelSection";
import { DemographicsSection } from "./DemographicsSection";
import { SearchLoopSection } from "./SearchLoopSection";
import { InstallGlobe } from "./InstallGlobe";
import { summarize } from "@/lib/vitals/summary";
import type { RevenueReading } from "@/lib/vitals/revenue";
import { adYield } from "@/lib/vitals/ad-yield";
import { formatDecimal } from "@/lib/i18n/format-decimal";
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
const percent = new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: 1 });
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

export default async function VitalsPage({ searchParams }: { searchParams: Promise<{ range?: string; country?: string }> }) {
  const owner = process.env.WASFUN_VITALS_OWNER;
  if (!owner?.trim() || !process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) notFound();
  const { data, error } = await (await createClient()).auth.getUser();
  // A signed-in account that is not the owner's is told so, never shown a bare 404:
  // the owner signed in with another Google account read the 404 as a broken page (2026-11-25).
  if (!data.user || error || !canViewVitals(data.user, owner)) {
    return <main className={styles.signIn}>
      <h1>{copy.title}</h1>
      <p>{data.user ? copy.wrongAccount(data.user.email || "another account") : copy.signInPrompt}</p>
      <GoogleSignInButton label={copy.signIn} next={path} />
    </main>;
  }
  const { range, country: requestedCountry } = await searchParams;
  const country = typeof requestedCountry === "string" && /^[A-Z]{2}$/.test(requestedCountry) ? requestedCountry : undefined;
  const days = range === "7" ? 7 : range === "90" ? 90 : 30;
  const selected = String(days);
  const { history, downloads, pipeline, deployment, activeSubscriptions, checkout, adsConfigured, activity, revenue, googleAnalytics, hiddenGuides, contentDrift, searchLoop, behavior, retention, channels, demographics, overlayData, downloadFunnel } = await loadVitals(days, country);
  const last = history?.latest;
  const traffic = history?.traffic;
  const detail = last?.breakdowns;
  const clarity = traffic?.clarity ?? detail;
  const googleQueries = traffic?.google?.queries ?? detail?.googleQueries ?? [];
  const googleCountries = traffic?.google?.countries ?? detail?.googleCountries ?? [];
  const bing = traffic?.bing;
  const yieldNow = behavior.status === "ok"
    ? adYield(behavior.templates, revenue.adsense.status === "ok" && "usd" in revenue.adsense ? revenue.adsense.usd ?? null : null)
    : null;
  const revenueValue = (reading: RevenueReading) => reading.status === "ok" ? reading.value :
    reading.status === "not-connected" ? copy.notConnected : copy.unavailable;
  const reportDay = last ? new Date(Date.parse(last.at) + 8 * 3600_000).toISOString().slice(0, 10) : null;
  const cutoff = reportDay ? Date.parse(reportDay) - (Number(selected) - 1) * dayMs : 0;
  const points = (key: keyof NonNullable<typeof history>["series"]) =>
    Array.from(history?.series[key].values() ?? []).filter((point) => Date.parse(point.day) >= cutoff);
  const installerTotal = downloads?.reduce((sum, item) => sum + item.windows + item.mac, 0) ?? null;
  const updates = downloads?.reduce((sum, item) => sum + item.updateRequests, 0) ?? null;
  const bingHealth = traffic ? (bing ? "ok" : traffic.bingStatus) : undefined;
  const summary = summarize({
    demographics,
    googleClicks: Array.from(history?.series.clicks.values() ?? []),
    behavior,
    health: {
      degradedLanes: pipeline?.degraded_lanes,
      driftedCount: contentDrift?.driftedCount,
      bingStatus: bingHealth,
    },
  });
  // The nav follows the page: what is happening now, then the website, the channels that bring people, the overlay, money.
  const sectionGroups = [
    { label: copy.groupNow, ids: ["live"] },
    { label: copy.groupWebsite, ids: ["traffic", "search", "demographics", "behavior", "retention"] },
    { label: copy.groupReach, ids: ["channels"] },
    { label: copy.groupOverlay, ids: ["overlay"] },
    { label: copy.groupBusiness, ids: ["revenue", "health"] },
  ] as const;
  const countryName = googleAnalytics.status === "ok"
    ? googleAnalytics.markets.find(market => market.code === country)?.name ?? country : country;
  const countryListHref = `${path}?range=${selected}#ga4-geography`;
  const show = (value: number | null | undefined) => value == null ? "—" : number.format(value);

  return <div className={styles.shell}>
    <MarkInternalVisitor />
    <header className={styles.brand}><div>
      <Link href="/" prefetch={false}><span aria-hidden="true">{"//"}</span> wasfun.lol</Link>
      <span className={styles.owner}>{copy.ownerOnly}</span>
    </div></header>
    <main className={styles.main}>
      <div className={styles.heading}>
        <div><h1>{copy.title}</h1><p>{copy.activityChecked(timestamp.format(new Date(activity.at)))} · <RefreshVitals /></p>
          <p>{last ? copy.snapshot(timestamp.format(new Date(last.at))) : copy.noReport}</p></div>
        <nav className={styles.range} aria-label={copy.dateRange}>
          {["7", "30", "90"].map((days) => <a key={days} href={`${path}?range=${days}${country ? "&country=" + country : ""}`}
            aria-current={days === selected ? "page" : undefined}>{copy.days(days)}</a>)}
        </nav>
      </div>
      <section id="summary" lang="zh-Hant" className={styles.summary} aria-label="重點">
        <ul>{summary.map((line) => <li key={line.topic} data-topic={line.topic} title={line.source}>{line.text}</li>)}</ul>
        <p className={styles.note}>每行的來源在滑鼠移上去時顯示；同一份數字也在 <a href={`/api/admin/vitals?range=${selected}`}>/api/admin/vitals</a>（JSON）。</p>
      </section>
      <nav className={styles.sections} aria-label={copy.sections}>
        {sectionGroups.map(({ label, ids }) => <div key={label} className={styles.navGroup}>
          <span>{label}</span>
          {ids.map((name) => <a key={name} href={`#${name}`}>{copy[name]}</a>)}
        </div>)}
      </nav>
      <section id="live" className={styles.live}>
        <h2>{copy.live}</h2>
        <p className={styles.note}>{copy.liveNote}</p>
        <InstallGlobe />
      </section>
      <p className={styles.groupLabel}>{copy.groupWebsite}</p>
      <section id="traffic">
        <h2>{copy.traffic}</h2>
        <details className={styles.releaseDetails} id="ga4" open>
          <summary>{copy.googleAnalytics}</summary>
          {googleAnalytics.status === "ok" ? <>
            <dl className={styles.inlineMetrics}>
              <div><dt>{copy.analyticsActiveUsers}</dt><dd>{show(googleAnalytics.activeUsers)}</dd></div>
            </dl>
            {countryName && <section className={`${styles.panel} ${styles.market}`} aria-labelledby="ga4-market">
              <h3 id="ga4-market" tabIndex={-1}>{countryName}</h3>
              <a href={countryListHref}>{copy.gaAllCountries}</a>
              {googleAnalytics.marketDetail ? (
                Object.values(googleAnalytics.marketDetail).some(rows => rows.length) ? <div className={styles.pair}>
                  <Breakdown title={copy.gaRegions} rows={googleAnalytics.marketDetail.regions} unit="Sessions" />
                  <Breakdown title={copy.gaSources} rows={googleAnalytics.marketDetail.sources} unit="Sessions" />
                  <Breakdown title={copy.gaLandingPages} rows={googleAnalytics.marketDetail.landingPages} unit="Sessions" />
                </div> : <p>{copy.gaNoData}</p>
              ) : <p>{copy.gaGeographyUnavailable}</p>}
            </section>}
            {googleAnalytics.geographyAvailable && googleAnalytics.markets.length ? (
              <section aria-labelledby="ga4-geography">
                <h3 id="ga4-geography" tabIndex={-1}>{copy.gaCountries}</h3>
                <p>{copy.gaGeographyNote(days)}</p>
                <div className={styles.tableWrap}><table>
                  <thead><tr>
                    <th scope="col">{copy.gaCountry}</th><th scope="col">{copy.gaSessions}</th>
                    <th scope="col">{copy.gaShare}</th><th scope="col">{copy.gaEngaged}</th>
                  </tr></thead>
                  <tbody>{googleAnalytics.markets.map(({ code, name, sessions, engaged }) => <tr key={code}>
                    <th scope="row">{/^[A-Z]{2}$/.test(code)
                      ? <a href={`${path}?range=${selected}&country=${code}#ga4-market`} aria-current={country === code ? "true" : undefined}>{name}</a>
                      : name}</th>
                    <td>{show(sessions)}</td>
                    <td>{googleAnalytics.sessionTotal ? percent.format(sessions / googleAnalytics.sessionTotal) : "—"}</td>
                    <td>{show(engaged)}</td>
                  </tr>)}</tbody>
                </table></div>
              </section>
            ) : <p id="ga4-geography" tabIndex={-1}>{googleAnalytics.geographyAvailable ? copy.gaNoData : copy.gaGeographyUnavailable}</p>}
            {googleAnalytics.historyAvailable ? <div className={styles.pair}>
              <Chart title={copy.analyticsSessions} note={copy.analyticsSessionsNote} points={googleAnalytics.sessions} accent="jade" />
              <Breakdown title={copy.gaSources} rows={googleAnalytics.sources} unit="Sessions" />
              <Breakdown title={copy.gaLandingPages} rows={googleAnalytics.landingPages} unit="Sessions" />
              <Breakdown title={copy.devices} rows={googleAnalytics.devices} unit="Sessions" />
            </div> : <p>{copy.analyticsHistoryUnavailable}</p>}
          </> : <p>{googleAnalytics.status === "not-connected" ? copy.notConnected : copy.unavailable}</p>}
        </details>
        <div className={styles.pair}>
          <Chart title={copy.sessions} note={copy.sessionsNote} points={points("sessions")} accent="jade" />
          <Chart title={copy.clicks} note={copy.clicksNote} points={points("clicks")} accent="violet" />
        </div>
        <dl className={styles.inlineMetrics}>
          {traffic?.clarity && <div><dt>{copy.recentSessions}</dt><dd>{show(traffic.clarity.sessions)}</dd></div>}
          {traffic?.google && <div><dt>{copy.latestSearch(traffic.google.day, traffic.google.provisional)}</dt><dd>{show(traffic.google.clicks)}</dd></div>}
          <div><dt>{copy.visitors}</dt><dd>{show(traffic?.clarity?.visitors ?? points("visitors").at(-1)?.value)}</dd></div>
          <div><dt>{copy.bots}</dt><dd>{show(traffic?.clarity?.bots ?? points("bots").at(-1)?.value)}</dd></div>
          <div><dt>{copy.impressions}</dt><dd>{show(traffic?.google?.impressions ?? points("impressions").at(-1)?.value)}</dd></div>
          <div><dt>{copy.accounts}</dt><dd>{show(activity.accounts)}</dd></div>
          <div><dt>{copy.newAccounts}</dt><dd>{show(activity.newAccounts)}</dd></div>
          <div><dt>{copy.signedIn}</dt><dd>{show(activity.signedIn)}</dd></div>
        </dl>
        {clarity && (clarity.referrers.length || clarity.countries.length || clarity.pages.length || clarity.devices.length) ? (
          <details className={styles.releaseDetails} open>
            <summary>{copy.trafficBreakdown}{traffic?.clarity ? " · " + timestamp.format(new Date(traffic.at)) : ""}</summary>
            <div className={styles.pair}>
              <Breakdown title={copy.referrers} rows={clarity.referrers} unit="Sessions" />
              <Breakdown title={copy.pages} rows={clarity.pages} unit="Sessions" />
              <Breakdown title={copy.countries} rows={clarity.countries} unit="Sessions" />
              <Breakdown title={copy.devices} rows={clarity.devices} unit="Sessions" />
            </div>
          </details>
        ) : null}
      </section>
      <section id="search">
        <h2>{copy.search}</h2>
        {(googleQueries.length || googleCountries.length) ? (
          <details className={styles.releaseDetails}>
            <summary>{copy.searchBreakdown}{traffic?.google ? " · " + traffic.google.day : ""}</summary>
            <div className={styles.pair}>
              <Breakdown title={copy.searchQueries} rows={googleQueries} unit={googleQueries.some(row => row.clicks !== undefined) ? "Impressions / clicks" : "Impressions"} />
              <Breakdown title={copy.countries} rows={googleCountries} unit={googleCountries.some(row => row.clicks !== undefined) ? "Impressions / clicks" : "Impressions"} />
            </div>
          </details>
        ) : null}
        <SearchLoopSection reading={searchLoop} />
        <details className={styles.releaseDetails} open>
          <summary>{copy.bing}</summary>
          {!(traffic ? bing : last?.bingReported) ? <p>{copy.bingStatus[traffic?.bingStatus ?? detail?.bingStatus ?? "unavailable"]}</p> : null}
          {(bing?.day ?? detail?.bingDay) ? <p>Latest provider data · {bing?.day ?? detail?.bingDay}</p> : null}
          {bing && <p>{copy.bingNote} · {show(bing.clicks)} clicks · {show(bing.impressions)} impressions</p>}
          {points("bingClicks").length || points("bingImpressions").length ? <div className={styles.pair}>
            <Chart title={copy.bingClicks} note={copy.bingNote} points={points("bingClicks")} accent="jade" />
            <Chart title={copy.bingImpressions} note={copy.bingNote} points={points("bingImpressions")} accent="violet" />
          </div> : null}
          {(bing || detail) && ((bing?.queries ?? detail?.bingQueries)?.length || (bing?.pages ?? detail?.bingPages)?.length) ? (
            <details className={styles.releaseDetails}>
              <summary>{copy.bingBreakdown}</summary>
              <div className={styles.pair}>
                <Breakdown title={copy.searchQueries} rows={bing?.queries ?? detail?.bingQueries ?? []} unit="Impressions / clicks" />
                <Breakdown title={copy.pages} rows={bing?.pages ?? detail?.bingPages ?? []} unit="Impressions / clicks" />
              </div>
            </details>
          ) : null}
        </details>
      </section>
      <DemographicsSection reading={demographics} />
      <BehaviorSection reading={behavior} />
      <RetentionSection reading={retention} />
      <p className={styles.groupLabel}>{copy.groupReach}</p>
      <ChannelsSection reading={channels} days={days} />
      <p className={styles.groupLabel}>{copy.groupOverlay}</p>
      <section id="overlay">
        <h2>{copy.overlay}</h2>
        <div className={styles.overlayCharts}>
          <dl className={styles.stats}>
            <Stat name={copy.installers} value={installerTotal} />
            <Stat name={copy.updates} value={updates} accent="violet" />
            <Stat name={copy.uploaders} value={activity.uploaders ?? null} />
          </dl>
          <Chart title={copy.games} note={copy.gamesNote} points={points("games")} accent="violet" bars />
        </div>
        <dl className={styles.inlineMetrics}>
          <div><dt>{copy.anon}</dt><dd>{show(activity.anonymous)}</dd></div>
          <div><dt>{copy.linked}</dt><dd>{show(activity.linked)}</dd></div>
          <div><dt>{copy.newAnon}</dt><dd>{show(activity.newAnonymous)}</dd></div>
          <div><dt>{copy.newLinked}</dt><dd>{show(activity.newLinked)}</dd></div>
          <div><dt>{copy.dayUploaders}</dt><dd>{show(activity.uploaders24h)}</dd></div>
          <div><dt>{copy.dayGames}</dt><dd>{show(activity.games24h)}</dd></div>
          <div><dt>{copy.weekGames}</dt><dd>{show(activity.games7d)}</dd></div>
          <div><dt>{copy.gradedGames}</dt><dd>{show(activity.gradedGames)}</dd></div>
          <div><dt>{copy.gradedDevices}</dt><dd>{show(activity.gradedDevices)}</dd></div>
          <div><dt>{copy.repeatDevices}</dt><dd>{show(activity.repeatDevices)}</dd></div>
        </dl>
        <p className={styles.note}>{copy.heavyChecked(timestamp.format(new Date(activity.heavyAt)), activity.heavySource === "bigquery")}</p>
        <DownloadFunnelSection funnel={downloadFunnel} githubInstallers={installerTotal} />
        <OverlayDataSection data={overlayData} />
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
      <p className={styles.groupLabel}>{copy.groupBusiness}</p>
      <div className={styles.pair}>
        <section className={styles.panel} id="revenue">
          <h2>{copy.revenue}</h2>
          <dl className={styles.rows}>
            <div><dt>{copy.adDelivery}</dt><dd>{adsConfigured ? copy.enabled : copy.disabled}</dd></div>
            <div><dt>{copy.adSite}</dt><dd>
              {revenue.adsenseSite.status === "ok"
                ? <>{copy.adState[revenue.adsenseSite.state]}<br />{copy.adChecked(revenue.adsenseSite.checkedAt)}</>
                : revenueValue(revenue.adsenseSite)}
            </dd></div>
            <div><dt>{copy.adRevenue} · {selected}d</dt><dd>{revenueValue(revenue.adsense)}</dd></div>
            <div><dt>{copy.adFill} · {selected}d</dt><dd>{!yieldNow ? copy.unavailable : yieldNow.fillRate === null ? "—" :
              `${formatDecimal(yieldNow.fillRate * 100, 1, "en")}% (${show(yieldNow.filled)} / ${show(yieldNow.filled + yieldNow.unfilled)})`}</dd></div>
            <div><dt>{copy.adViewable} · {selected}d</dt><dd>{yieldNow ? show(yieldNow.viewable) : copy.unavailable}</dd></div>
            <div><dt>{copy.pageRpm} · {selected}d</dt><dd>{yieldNow?.pageRpm == null ? "—" : `USD ${formatDecimal(yieldNow.pageRpm, 2, "en")}`}</dd></div>
            <div><dt>{copy.housePromoClicks} · {selected}d</dt><dd>{yieldNow ? show(yieldNow.houseClicks) : copy.unavailable}</dd></div>
            <div><dt>{copy.paidRevenue} · {selected}d</dt><dd>{revenueValue(revenue.stripe)}</dd></div>
            <div><dt>{copy.paddleRevenue} · {selected}d</dt><dd>{revenueValue(revenue.paddle)}</dd></div>
            <div><dt>{copy.subscriptions}</dt><dd>{activeSubscriptions === null ? copy.billingRecordsMissing : show(activeSubscriptions)}</dd></div>
            <div><dt>{copy.checkout}</dt><dd>{checkout ? copy.enabled : copy.disabled}</dd></div>
          </dl>
        </section>
        <section className={styles.panel} id="health">
          <h2>{copy.health}</h2>
          <dl className={styles.rows}>
            <div><dt>{copy.deployment}</dt><dd>{deployment?.[0]?.slice(0, 12) || "—"}</dd></div>
            <div><dt>{copy.pipeline}</dt><dd>{pipeline?.overall ?? "—"}</dd></div>
            <div><dt>{copy.hiddenGuides}</dt><dd>{hiddenGuides === null ? copy.unavailable : hiddenGuides.join(", ") || "0"}</dd></div>
            <div><dt>{copy.driftedContent}</dt><dd>{contentDrift === null ? copy.unavailable : String(contentDrift.driftedCount)}</dd></div>
            <div><dt>{copy.livePatch}</dt><dd>{pipeline?.structural.patch ?? "—"}</dd></div>
            <div><dt>{copy.statsPatch}</dt><dd>{pipeline?.statistics?.patch ?? "—"} {pipeline?.statistics?.augment_stats?.provider}</dd></div>
            <div><dt>{copy.dataUpdated}</dt><dd>{pipeline?.generated_at ? timestamp.format(new Date(pipeline.generated_at)) : "—"}</dd></div>
            {pipeline?.degraded_lanes?.length ? <div><dt>{copy.degraded}</dt><dd>{pipeline.degraded_lanes.join(", ")}</dd></div> : null}
          </dl>
          {contentDrift && contentDrift.items.length > 0 ? (
            <details className={styles.releaseDetails}>
              <summary>Drift reasons ({contentDrift.items.length})</summary>
              <ul className={styles.list}>
                {contentDrift.items.map((d) => (
                  <li key={`${d.kind}-${d.slug}-${d.index}`}>
                    <code>{d.slug}</code> · {d.kind} #{d.index}: {d.reasons.join("; ")}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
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
