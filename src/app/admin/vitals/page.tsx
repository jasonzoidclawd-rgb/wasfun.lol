import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { GoogleSignInButton } from "@/components/auth/GoogleSignInButton";
import { createClient } from "@/lib/supabase/server";
import { canViewVitals } from "@/lib/vitals/access";
import { loadVitals } from "@/lib/vitals/server";
import type { ReportRow } from "@/lib/vitals/reports";
import { RefreshVitals } from "./RefreshVitals";
import { MarkInternalVisitor } from "./MarkInternalVisitor";
import { BehaviorSection, RetentionSection } from "./BehaviorSections";
import { ChannelsSection, OperationsPanels } from "./ChannelsSection";
import { OverlayDataSection } from "./OverlayDataSection";
import { DownloadFunnelSection } from "./DownloadFunnelSection";
import { DemographicsSection } from "./DemographicsSection";
import { SearchLoopSection } from "./SearchLoopSection";
import { InstallGlobe } from "./InstallGlobe";
import { ChartCard } from "./ChartCard";
import { VitalsNav, type NavGroup } from "./VitalsNav";
import { MarketsTable } from "./MarketsTable";
import { buildExecutiveOverview, summarizeSearch } from "@/lib/vitals/overview";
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
const timestamp = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Taipei" });
const number = new Intl.NumberFormat("en");
const dayMs = 86400_000;

function Breakdown({ title, rows, unit }: { title: string; rows: ReportRow[]; unit: string }) {
  if (rows.length === 0) return null;
  const max = Math.max(1, ...rows.map(({ value }) => value));

  return (
    <figure className={styles.breakdown}>
      <figcaption>
        <strong>{title}</strong> <span>{unit}</span>
      </figcaption>
      <ol>
        {rows.map(({ label, value, clicks }, index) => (
          <li key={`${label}-${index}`}>
            <span>{label}</span>
            <b>
              {number.format(value)}
              {clicks === undefined ? "" : ` / ${number.format(clicks)}`}
            </b>
            <meter min={0} max={max} value={value} aria-hidden="true" />
          </li>
        ))}
      </ol>
    </figure>
  );
}

function Stat({ name, value, sub, accent = "jade" }: { name: string; value: number | null; sub?: string; accent?: "jade" | "violet" }) {
  return (
    <div className={styles.stat} data-accent={accent}>
      <dt>{name}</dt>
      <dd>{value === null ? "—" : number.format(value)}</dd>
      {sub ? <span className={styles.statSub}>{sub}</span> : null}
    </div>
  );
}

export default async function VitalsPage({ searchParams }: { searchParams: Promise<{ range?: string; country?: string }> }) {
  const owner = process.env.WASFUN_VITALS_OWNER;
  if (!owner?.trim() || !process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) notFound();
  const { data, error } = await (await createClient()).auth.getUser();
  // A signed-in account that is not the owner's is told so, never shown a bare 404:
  // the owner signed in with another Google account read the 404 as a broken page (2026-11-25).
  if (!data.user || error || !canViewVitals(data.user, owner)) {
    return (
      <main className={styles.signIn}>
        <h1>{copy.title}</h1>
        <p>{data.user ? copy.wrongAccount(data.user.email || "another account") : copy.signInPrompt}</p>
        <GoogleSignInButton label={copy.signIn} next={path} />
      </main>
    );
  }
  const { range, country: requestedCountry } = await searchParams;
  const country = typeof requestedCountry === "string" && /^[A-Z]{2}$/.test(requestedCountry) ? requestedCountry : undefined;
  const days = range === "7" ? 7 : range === "90" ? 90 : 30;
  const selected = String(days);
  const vitals = await loadVitals(days, country);
  const {
    history,
    downloads,
    pipeline,
    deployment,
    activeSubscriptions,
    checkout,
    adsConfigured,
    activity,
    revenue,
    googleAnalytics,
    hiddenGuides,
    contentDrift,
    searchLoop,
    behavior,
    retention,
    channels,
    demographics,
    overlayData,
    downloadFunnel,
  } = vitals;

  const last = history?.latest;
  const traffic = history?.traffic;
  const detail = last?.breakdowns;
  const clarity = traffic?.clarity ?? detail;
  const googleQueries = traffic?.google?.queries ?? detail?.googleQueries ?? [];
  const googleCountries = traffic?.google?.countries ?? detail?.googleCountries ?? [];
  const bing = traffic?.bing;
  const yieldNow =
    behavior.status === "ok"
      ? adYield(behavior.templates, revenue.adsense.status === "ok" && "usd" in revenue.adsense ? revenue.adsense.usd ?? null : null)
      : null;
  const revenueValue = (reading: RevenueReading) =>
    reading.status === "ok" ? reading.value : reading.status === "not-connected" ? copy.notConnected : copy.unavailable;
  const reportDay = last ? new Date(Date.parse(last.at) + 8 * 3600_000).toISOString().slice(0, 10) : null;
  const cutoff = reportDay ? Date.parse(reportDay) - (Number(selected) - 1) * dayMs : 0;
  const points = (key: keyof NonNullable<typeof history>["series"]) =>
    Array.from(history?.series[key].values() ?? []).filter((point) => Date.parse(point.day) >= cutoff);
  const installerTotal = downloads?.reduce((sum, item) => sum + item.windows + item.mac, 0) ?? null;
  const updatesTotal = downloads?.reduce((sum, item) => sum + item.updateRequests, 0) ?? null;
  const windowsTotal = downloads?.reduce((sum, item) => sum + item.windows, 0) ?? null;
  const macTotal = downloads?.reduce((sum, item) => sum + item.mac, 0) ?? null;
  const bingHealth = traffic ? (bing ? "ok" : traffic.bingStatus) : undefined;
  const nowIso = new Date().toISOString();
  const livePatch = pipeline?.structural.patch ?? null;
  const statsPatch = pipeline?.statistics?.patch ?? null;

  const summary = summarize({
    demographics,
    googleClicks: Array.from(history?.series.clicks.values() ?? []),
    behavior,
    health: {
      now: nowIso,
      degradedLanes: pipeline?.degraded_lanes,
      driftedCount: contentDrift?.driftedCount,
      bingStatus: bingHealth,
      livePatch,
      statsPatch,
    },
  });

  const searchSummary = summarizeSearch({
    daily: traffic?.google?.daily,
    clicksSeries: Array.from(history?.series.clicks.values() ?? []),
    impressionsSeries: Array.from(history?.series.impressions.values() ?? []),
    bing,
    days,
    nowIso,
  });

  const overview = buildExecutiveOverview({
    days,
    nowIso,
    googleAnalytics,
    demographics,
    search: searchSummary,
    bingStatus: bingHealth,
    historyLatest: last,
    activity,
    installerTotal,
    updatesTotal,
    overlayData,
    revenue,
    yieldNow,
    pipeline,
    contentDrift,
    hiddenGuides,
    deployment,
    adsConfigured,
    checkout,
  });

  const navGroups: NavGroup[] = [
    { label: copy.groupNow, items: [{ id: "live", label: copy.live }] },
    {
      label: copy.groupWebsite,
      items: [
        { id: "traffic", label: copy.traffic },
        { id: "search", label: copy.search, alert: overview.sectionAlerts.search },
        { id: "demographics", label: copy.demographics },
        { id: "behavior", label: copy.behavior },
        { id: "retention", label: copy.retention },
      ],
    },
    { label: copy.groupReach, items: [{ id: "channels", label: copy.channels }] },
    {
      label: copy.groupOverlay,
      items: [
        { id: "overlay", label: copy.overlay },
        { id: "downloads-by-country", label: copy.downloads },
      ],
    },
    {
      label: copy.groupBusiness,
      items: [
        { id: "revenue", label: copy.revenue, alert: overview.sectionAlerts.revenue },
        { id: "health", label: copy.health, alert: overview.sectionAlerts.health },
      ],
    },
  ];

  const countryName =
    googleAnalytics.status === "ok"
      ? googleAnalytics.markets.find((market) => market.code === country)?.name ?? country
      : country;
  const countryListHref = `${path}?range=${selected}#ga4-geography`;
  const show = (value: number | null | undefined) => (value == null ? "—" : number.format(value));
  const gaEngagedRate =
    googleAnalytics.status === "ok" && googleAnalytics.sessionTotal && googleAnalytics.engagedTotal != null
      ? `${formatDecimal((googleAnalytics.engagedTotal / googleAnalytics.sessionTotal) * 100, 1, "en")}%`
      : "—";
  const repeatRate =
    activity.gradedDevices && activity.gradedDevices > 0 && activity.repeatDevices !== null
      ? `${formatDecimal((activity.repeatDevices / activity.gradedDevices) * 100, 0, "en")}% repeat`
      : undefined;

  const adRequests = "adRequests" in revenue.adsense ? revenue.adsense.adRequests : undefined;
  const matchedAdRequests = "matchedAdRequests" in revenue.adsense ? revenue.adsense.matchedAdRequests : undefined;
  const adsenseImpressions = "impressions" in revenue.adsense ? revenue.adsense.impressions : undefined;
  const adMatchRate =
    adRequests && adRequests > 0 && matchedAdRequests != null
      ? `${formatDecimal((matchedAdRequests / adRequests) * 100, 1, "en")}%`
      : null;

  return (
    <div className={styles.shell}>
      <MarkInternalVisitor />
      <header className={styles.brand}>
        <div>
          <Link href="/" prefetch={false}>
            <span aria-hidden="true">{"//"}</span> wasfun.lol
          </Link>
          <span className={styles.owner}>{copy.ownerOnly}</span>
        </div>
      </header>
      <main className={styles.main}>
        <div className={styles.heading}>
          <div>
            <h1>{copy.title}</h1>
            <p>
              {copy.activityChecked(timestamp.format(new Date(activity.at)))} · <RefreshVitals />
            </p>
            <p>{last ? copy.snapshot(timestamp.format(new Date(last.at))) : copy.noReport}</p>
          </div>
          <nav className={styles.range} aria-label={copy.dateRange}>
            {["7", "30", "90"].map((d) => (
              <a
                key={d}
                href={`${path}?range=${d}${country ? "&country=" + country : ""}`}
                aria-current={d === selected ? "page" : undefined}
              >
                {copy.days(d)}
              </a>
            ))}
          </nav>
        </div>

        <section id="overview" className={styles.scorecardGrid} aria-label="Executive overview">
          {overview.cards.map((card) => (
            <a key={card.id} href={card.href} className={styles.kpiCard} data-tone={card.tone}>
              <div className={styles.kpiTop}>
                <span className={styles.kpiTitle}>{card.title}</span>
                {card.badge ? (
                  <span className={styles.pill} data-tone={card.badge.tone}>
                    {card.badge.label}
                  </span>
                ) : null}
              </div>
              <div className={styles.kpiValueRow}>
                <strong>{card.value}</strong>
                {card.subValue ? <span className={styles.kpiSub}>{card.subValue}</span> : null}
              </div>
              {card.progress ? (
                <div className={styles.kpiProgress}>
                  <div className={styles.kpiProgressTrack} aria-hidden="true">
                    <div className={styles.kpiProgressFill} style={{ width: `${card.progress.pct}%` }} />
                  </div>
                  <span>{card.progress.label}</span>
                </div>
              ) : null}
              <dl className={styles.kpiMiniGrid}>
                {card.metrics.map((m) => (
                  <div key={m.label}>
                    <dt>{m.label}</dt>
                    <dd>{m.value}</dd>
                  </div>
                ))}
              </dl>
              <span className={styles.kpiMeta}>{card.meta}</span>
            </a>
          ))}
        </section>

        <section id="summary" lang="zh-Hant" className={styles.summary} aria-label="重點">
          <ul>
            {summary.map((line) => (
              <li key={line.topic} data-topic={line.topic} title={line.source}>
                {line.text}
              </li>
            ))}
          </ul>
          <p className={styles.note}>
            每行的來源在滑鼠移上去時顯示；同一份數字也在{" "}
            <a href={`/api/admin/vitals?range=${selected}`}>/api/admin/vitals</a>（JSON）。
          </p>
        </section>

        <VitalsNav
          groups={navGroups}
          days={selected}
          country={country}
          basePath={path}
          label={copy.sections}
          rangeLabel={copy.dateRange}
          dayLabels={{ "7": copy.days("7"), "30": copy.days("30"), "90": copy.days("90") }}
        />

        <section id="live" className={styles.live}>
          <h2>{copy.live}</h2>
          <p className={styles.note}>{copy.liveNote}</p>
          <InstallGlobe />
        </section>

        <p className={styles.groupLabel}>{copy.groupWebsite}</p>
        <section id="traffic">
          <h2>{copy.traffic}</h2>
          <dl className={styles.kpiTiles}>
            <div>
              <dt>{copy.analyticsActiveUsers}</dt>
              <dd>{googleAnalytics.status === "ok" ? show(googleAnalytics.activeUsers) : "—"}</dd>
            </div>
            <div>
              <dt>GA4 sessions · {selected}d</dt>
              <dd>{googleAnalytics.status === "ok" ? show(googleAnalytics.sessionTotal) : "—"}</dd>
            </div>
            <div>
              <dt>GA4 engaged share</dt>
              <dd>{gaEngagedRate}</dd>
            </div>
            <div>
              <dt>{copy.accounts}</dt>
              <dd>
                {show(activity.accounts)}
                <span className={styles.tileSub}>
                  {" "}
                  (+{show(activity.newAccounts)} new · {show(activity.signedIn)} active 24h)
                </span>
              </dd>
            </div>
          </dl>

          <div className={styles.pair}>
            {googleAnalytics.status === "ok" && googleAnalytics.historyAvailable ? (
              <ChartCard
                title={copy.analyticsSessions}
                note={copy.analyticsSessionsNote}
                points={googleAnalytics.sessions}
                accent="jade"
              />
            ) : (
              <section className={styles.panel}>
                <h3>{copy.analyticsSessions}</h3>
                <p>
                  {googleAnalytics.status === "not-connected"
                    ? copy.notConnected
                    : googleAnalytics.status === "unavailable"
                      ? copy.unavailable
                      : copy.analyticsHistoryUnavailable}
                </p>
              </section>
            )}
            <ChartCard title={copy.sessions} note={copy.sessionsNote} points={points("sessions")} accent="jade" />
          </div>

          {googleAnalytics.status === "ok" ? (
            <>
              {countryName && (
                <section className={`${styles.panel} ${styles.market}`} aria-labelledby="ga4-market">
                  <h3 id="ga4-market" tabIndex={-1}>
                    {countryName}
                  </h3>
                  <a href={countryListHref}>{copy.gaAllCountries}</a>
                  {googleAnalytics.marketDetail ? (
                    Object.values(googleAnalytics.marketDetail).some((rows) => rows.length) ? (
                      <div className={styles.triGrid}>
                        <Breakdown title={copy.gaRegions} rows={googleAnalytics.marketDetail.regions} unit="Sessions" />
                        <Breakdown title={copy.gaSources} rows={googleAnalytics.marketDetail.sources} unit="Sessions" />
                        <Breakdown title={copy.gaLandingPages} rows={googleAnalytics.marketDetail.landingPages} unit="Sessions" />
                      </div>
                    ) : (
                      <p>{copy.gaNoData}</p>
                    )
                  ) : (
                    <p>{copy.gaGeographyUnavailable}</p>
                  )}
                </section>
              )}

              {googleAnalytics.geographyAvailable && googleAnalytics.markets.length ? (
                <div className={styles.panel}>
                  <MarketsTable
                    markets={googleAnalytics.markets}
                    sessionTotal={googleAnalytics.sessionTotal}
                    engagedTotal={googleAnalytics.engagedTotal}
                    selectedCountry={country}
                    days={selected}
                    basePath={path}
                    labels={{
                      title: copy.gaCountries,
                      note: copy.gaGeographyNote(days),
                      country: copy.gaCountry,
                      sessions: copy.gaSessions,
                      share: copy.gaShare,
                      engaged: copy.gaEngaged,
                    }}
                  />
                </div>
              ) : (
                <p id="ga4-geography" tabIndex={-1}>
                  {googleAnalytics.geographyAvailable ? copy.gaNoData : copy.gaGeographyUnavailable}
                </p>
              )}

              {googleAnalytics.historyAvailable ? (
                <div className={styles.triGrid}>
                  <Breakdown title={copy.gaSources} rows={googleAnalytics.sources} unit="Sessions" />
                  <Breakdown title={copy.gaLandingPages} rows={googleAnalytics.landingPages} unit="Sessions" />
                  <Breakdown title={copy.devices} rows={googleAnalytics.devices} unit="Sessions" />
                </div>
              ) : null}
            </>
          ) : null}

          <details className={styles.releaseDetails}>
            <summary>
              {copy.trafficBreakdown}
              {traffic?.clarity ? ` · ${show(traffic.clarity.sessions)} sessions · ${timestamp.format(new Date(traffic.at))}` : ""}
            </summary>
            <dl className={styles.inlineMetrics}>
              {traffic?.clarity && (
                <div>
                  <dt>{copy.recentSessions}</dt>
                  <dd>{show(traffic.clarity.sessions)}</dd>
                </div>
              )}
              <div>
                <dt>{copy.visitors}</dt>
                <dd>{show(traffic?.clarity?.visitors ?? points("visitors").at(-1)?.value)}</dd>
              </div>
              <div>
                <dt>{copy.bots}</dt>
                <dd>{show(traffic?.clarity?.bots ?? points("bots").at(-1)?.value)}</dd>
              </div>
            </dl>
            {clarity && (clarity.referrers.length || clarity.countries.length || clarity.pages.length || clarity.devices.length) ? (
              <div className={styles.pair}>
                <Breakdown title={copy.referrers} rows={clarity.referrers} unit="Sessions" />
                <Breakdown title={copy.pages} rows={clarity.pages} unit="Sessions" />
                <Breakdown title={copy.countries} rows={clarity.countries} unit="Sessions" />
                <Breakdown title={copy.devices} rows={clarity.devices} unit="Sessions" />
              </div>
            ) : null}
          </details>
        </section>

        <section id="search">
          <h2>{copy.search}</h2>
          <dl className={styles.kpiTiles}>
            <div>
              <dt>Google clicks · {selected}d</dt>
              <dd>{show(searchSummary.clicks)}</dd>
            </div>
            <div>
              <dt>Google impressions · {selected}d</dt>
              <dd>{show(searchSummary.impressions)}</dd>
            </div>
            <div>
              <dt>Google CTR · {selected}d</dt>
              <dd>{searchSummary.ctr === null ? "—" : `${formatDecimal(searchSummary.ctr * 100, 2, "en")}%`}</dd>
            </div>
            <div>
              <dt>{traffic?.google ? copy.latestSearch(traffic.google.day, traffic.google.provisional) : "Latest GSC day"}</dt>
              <dd>
                {traffic?.google ? show(traffic.google.clicks) : searchSummary.latestDay ?? "—"}
                {searchSummary.lagDays !== null ? (
                  <span className={styles.pill} data-tone={searchSummary.stale ? "amber" : "jade"}>
                    {searchSummary.lagDays}d lag
                  </span>
                ) : null}
              </dd>
            </div>
          </dl>

          <div className={styles.pair}>
            <ChartCard title={copy.clicks} note={copy.clicksNote} points={points("clicks")} accent="violet" />
            <ChartCard title={copy.impressions} note={copy.clicksNote} points={points("impressions")} accent="jade" />
          </div>

          <SearchLoopSection reading={searchLoop} />

          {googleQueries.length || googleCountries.length ? (
            <details className={styles.releaseDetails}>
              <summary>
                {copy.searchBreakdown}
                {traffic?.google ? ` · ${traffic.google.day}` : ""}
              </summary>
              <div className={styles.pair}>
                <Breakdown
                  title={copy.searchQueries}
                  rows={googleQueries}
                  unit={googleQueries.some((row) => row.clicks !== undefined) ? "Impressions / clicks" : "Impressions"}
                />
                <Breakdown
                  title={copy.countries}
                  rows={googleCountries}
                  unit={googleCountries.some((row) => row.clicks !== undefined) ? "Impressions / clicks" : "Impressions"}
                />
              </div>
            </details>
          ) : null}

          <details className={styles.releaseDetails} open>
            <summary>
              {copy.bing}
              {bing ? ` · ${bing.day} · ${show(bing.clicks)} clicks / ${show(bing.impressions)} impr.` : ""}
            </summary>
            {!(traffic ? bing : last?.bingReported) ? <p>{copy.bingStatus[traffic?.bingStatus ?? detail?.bingStatus ?? "unavailable"]}</p> : null}
            {bing?.day ?? detail?.bingDay ? <p className={styles.note}>Latest provider data · {bing?.day ?? detail?.bingDay}</p> : null}
            {points("bingClicks").length || points("bingImpressions").length ? (
              <div className={styles.pair}>
                <ChartCard title={copy.bingClicks} note={copy.bingNote} points={points("bingClicks")} accent="jade" />
                <ChartCard title={copy.bingImpressions} note={copy.bingNote} points={points("bingImpressions")} accent="violet" />
              </div>
            ) : null}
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
              <Stat
                name={copy.installers}
                value={installerTotal}
                sub={windowsTotal !== null && macTotal !== null ? `Win ${show(windowsTotal)} · Mac ${show(macTotal)}` : undefined}
              />
              <Stat name={copy.updates} value={updatesTotal} accent="violet" />
              <Stat name={copy.uploaders} value={activity.uploaders ?? null} sub={`24h: ${show(activity.uploaders24h)}`} />
              <Stat name={copy.gradedDevices} value={activity.gradedDevices ?? null} sub={repeatRate} accent="violet" />
            </dl>
            <ChartCard title={copy.games} note={copy.gamesNote} points={points("games")} accent="violet" bars />
          </div>

          <div className={styles.pair}>
            <section className={styles.panel} aria-labelledby="overlay-devices-group">
              <h3 id="overlay-devices-group">{copy.devicesGroup}</h3>
              <dl className={styles.rows}>
                <div>
                  <dt>{copy.anon}</dt>
                  <dd>
                    {show(activity.anonymous)} ({show(activity.newAnonymous)} new 24h)
                  </dd>
                </div>
                <div>
                  <dt>{copy.linked}</dt>
                  <dd>
                    {show(activity.linked)} ({show(activity.newLinked)} new 24h)
                  </dd>
                </div>
                <div>
                  <dt>{copy.dayUploaders}</dt>
                  <dd>{show(activity.uploaders24h)}</dd>
                </div>
                <div>
                  <dt>{copy.dayGames}</dt>
                  <dd>{show(activity.games24h)}</dd>
                </div>
                <div>
                  <dt>{copy.weekGames}</dt>
                  <dd>{show(activity.games7d)}</dd>
                </div>
              </dl>
            </section>
            <section className={styles.panel} aria-labelledby="overlay-grades-group">
              <h3 id="overlay-grades-group">{copy.gradesGroup}</h3>
              <dl className={styles.rows}>
                <div>
                  <dt>{copy.gradedGames}</dt>
                  <dd>{show(activity.gradedGames)}</dd>
                </div>
                <div>
                  <dt>{copy.gradedDevices}</dt>
                  <dd>{show(activity.gradedDevices)}</dd>
                </div>
                <div>
                  <dt>{copy.repeatDevices}</dt>
                  <dd>
                    {show(activity.repeatDevices)}
                    {repeatRate ? ` (${repeatRate})` : ""}
                  </dd>
                </div>
              </dl>
              <p className={styles.note}>{copy.heavyChecked(timestamp.format(new Date(activity.heavyAt)), activity.heavySource === "bigquery")}</p>
            </section>
          </div>

          <DownloadFunnelSection funnel={downloadFunnel} githubInstallers={installerTotal} />
          <OverlayDataSection data={overlayData} />

          <details className={styles.releaseDetails}>
            <summary>{copy.downloadsTrend}</summary>
            <div className={styles.pair}>
              <ChartCard title={copy.installers} note={copy.cumulativeNote} points={points("downloads")} accent="jade" mode="cumulative" />
              <ChartCard title={copy.updates} note={copy.cumulativeNote} points={points("updates")} accent="violet" mode="cumulative" />
            </div>
          </details>

          <details className={styles.releaseDetails}>
            <summary>{copy.releases}{downloads?.length ? ` (${downloads.length} versions)` : ""}</summary>
            {downloads?.length ? (
              <div className={styles.tableWrap}>
                <table>
                  <thead>
                    <tr>
                      {[copy.version, "Windows", "Mac", copy.updates].map((column) => (
                        <th key={column} scope="col">
                          {column}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {downloads.map((item) => (
                      <tr key={item.version}>
                        <th scope="row">{item.version}</th>
                        <td>{show(item.windows)}</td>
                        <td>{show(item.mac)}</td>
                        <td>{show(item.updateRequests)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className={styles.totalRow}>
                      <th scope="row">Total ({downloads.length} releases)</th>
                      <td>{show(windowsTotal)}</td>
                      <td>{show(macTotal)}</td>
                      <td>{show(updatesTotal)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            ) : (
              <p>{copy.unavailable}</p>
            )}
          </details>
        </section>

        <p className={styles.groupLabel}>{copy.groupBusiness}</p>
        <div className={styles.pair}>
          <section className={styles.panel} id="revenue">
            <h2>{copy.revenue}</h2>
            <h3 className={styles.subhead}>{copy.adSenseDelivery}</h3>
            <dl className={styles.rows}>
              <div>
                <dt>{copy.adDelivery}</dt>
                <dd>
                  <span className={styles.pill} data-tone={adsConfigured ? "jade" : "neutral"}>
                    {adsConfigured ? copy.enabled : copy.disabled}
                  </span>
                </dd>
              </div>
              <div>
                <dt>{copy.adSite}</dt>
                <dd>
                  {revenue.adsenseSite.status === "ok" ? (
                    <>
                      <span
                        className={styles.pill}
                        data-tone={
                          revenue.adsenseSite.state === "READY"
                            ? "jade"
                            : revenue.adsenseSite.state === "NEEDS_ATTENTION"
                              ? "rose"
                              : "amber"
                        }
                      >
                        {copy.adState[revenue.adsenseSite.state]}
                      </span>
                      <br />
                      {copy.adChecked(revenue.adsenseSite.checkedAt)}
                    </>
                  ) : (
                    revenueValue(revenue.adsenseSite)
                  )}
                </dd>
              </div>
              <div>
                <dt>
                  {copy.adRevenue} · {selected}d
                </dt>
                <dd>{revenueValue(revenue.adsense)}</dd>
              </div>
              <div>
                <dt>
                  {copy.adRequests} · {selected}d
                </dt>
                <dd>{show(adRequests)}</dd>
              </div>
              <div>
                <dt>
                  {copy.adMatched} · {selected}d
                </dt>
                <dd>
                  {show(matchedAdRequests)}
                  {adMatchRate ? ` (${adMatchRate})` : ""}
                </dd>
              </div>
              <div>
                <dt>
                  {copy.adImpressions} · {selected}d
                </dt>
                <dd>{show(adsenseImpressions)}</dd>
              </div>
              <div>
                <dt>
                  {copy.adFill} · {selected}d
                </dt>
                <dd>
                  {!yieldNow
                    ? copy.unavailable
                    : yieldNow.fillRate === null
                      ? "—"
                      : `${formatDecimal(yieldNow.fillRate * 100, 1, "en")}% (${show(yieldNow.filled)} / ${show(yieldNow.filled + yieldNow.unfilled)})`}
                </dd>
              </div>
              <div>
                <dt>
                  {copy.adViewable} · {selected}d
                </dt>
                <dd>{yieldNow ? show(yieldNow.viewable) : copy.unavailable}</dd>
              </div>
              <div>
                <dt>
                  {copy.pageRpm} · {selected}d
                </dt>
                <dd>{yieldNow?.pageRpm == null ? "—" : `USD ${formatDecimal(yieldNow.pageRpm, 2, "en")}`}</dd>
              </div>
              <div>
                <dt>
                  {copy.housePromoClicks} · {selected}d
                </dt>
                <dd>{yieldNow ? show(yieldNow.houseClicks) : copy.unavailable}</dd>
              </div>
            </dl>
            <h3 className={styles.subhead}>{copy.membershipsCheckout}</h3>
            <dl className={styles.rows}>
              <div>
                <dt>
                  {copy.paddleRevenue} · {selected}d
                </dt>
                <dd>{revenueValue(revenue.paddle)}</dd>
              </div>
              <div>
                <dt>
                  {copy.paidRevenue} · {selected}d
                </dt>
                <dd>{revenueValue(revenue.stripe)}</dd>
              </div>
              <div>
                <dt>{copy.subscriptions}</dt>
                <dd>{activeSubscriptions === null ? copy.billingRecordsMissing : show(activeSubscriptions)}</dd>
              </div>
              <div>
                <dt>{copy.checkout}</dt>
                <dd>
                  <span className={styles.pill} data-tone={checkout ? "jade" : "neutral"}>
                    {checkout ? copy.enabled : copy.disabled}
                  </span>
                </dd>
              </div>
            </dl>
          </section>

          <section className={styles.panel} id="health">
            <h2>{copy.health}</h2>
            <dl className={styles.rows}>
              <div>
                <dt>{copy.deployment}</dt>
                <dd>
                  <code>{deployment?.[0]?.slice(0, 12) || "—"}</code>
                </dd>
              </div>
              <div>
                <dt>{copy.pipeline}</dt>
                <dd>
                  <span
                    className={styles.pill}
                    data-tone={pipeline?.overall === "ok" ? "jade" : pipeline ? "rose" : "neutral"}
                  >
                    {pipeline?.overall ?? "—"}
                  </span>
                </dd>
              </div>
              <div>
                <dt>{copy.livePatch}</dt>
                <dd>{livePatch ?? "—"}</dd>
              </div>
              <div>
                <dt>{copy.statsPatch}</dt>
                <dd>
                  {statsPatch ?? "—"} {pipeline?.statistics?.augment_stats?.provider}{" "}
                  {livePatch && statsPatch ? (
                    <span className={styles.pill} data-tone={livePatch === statsPatch ? "jade" : "amber"}>
                      {livePatch === statsPatch ? "In sync" : "Lagging"}
                    </span>
                  ) : null}
                </dd>
              </div>
              <div>
                <dt>{copy.hiddenGuides}</dt>
                <dd>{hiddenGuides === null ? copy.unavailable : hiddenGuides.join(", ") || "0"}</dd>
              </div>
              <div>
                <dt>{copy.driftedContent}</dt>
                <dd>
                  {contentDrift === null ? (
                    copy.unavailable
                  ) : (
                    <span className={styles.pill} data-tone={contentDrift.driftedCount > 0 ? "rose" : "jade"}>
                      {String(contentDrift.driftedCount)}
                    </span>
                  )}
                </dd>
              </div>
              <div>
                <dt>{copy.dataUpdated}</dt>
                <dd>{pipeline?.generated_at ? timestamp.format(new Date(pipeline.generated_at)) : "—"}</dd>
              </div>
              {pipeline?.degraded_lanes?.length ? (
                <div>
                  <dt>{copy.degraded}</dt>
                  <dd>
                    <span className={styles.pill} data-tone="rose">
                      {pipeline.degraded_lanes.join(", ")}
                    </span>
                  </dd>
                </div>
              ) : null}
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

        <OperationsPanels reading={channels} days={days} />

        <footer className={styles.sources}>
          <a href="https://github.com/jasonzoidclawd-rgb/wasfun.lol/issues/237">{copy.reportSource}</a>
          <a href="https://github.com/jasonzoidclawd-rgb/wasfun.lol-releases/releases">{copy.releaseSource}</a>
          <Link href="/account" prefetch={false}>
            {copy.account}
          </Link>
        </footer>
      </main>
    </div>
  );
}
