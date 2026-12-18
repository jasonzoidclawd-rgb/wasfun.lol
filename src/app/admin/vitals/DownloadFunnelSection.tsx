import type { DownloadFunnel } from "@/lib/vitals/download-funnel";
import { summarizeFunnelTotals } from "@/lib/vitals/overview";
import { DownloadFunnelTable } from "./DownloadFunnelTable";
import { ownVisitsNote } from "./copy";
import styles from "./vitals.module.css";

const number = new Intl.NumberFormat("en");
const show = (value: number | null | undefined) => value === null || value === undefined ? "—" : number.format(value);

const LANE: Record<string, string> = {
  "not-connected": "not connected",
  unavailable: "did not answer",
  empty: "no rows yet (the site counts its own downloads from the release that ships migration 20261217_overlay_download_counts)",
};

export function DownloadFunnelSection({ funnel, githubInstallers }: { funnel: DownloadFunnel; githubInstallers: number | null }) {
  const edge = funnel.edge === "ok";
  const status = (label: string, lane: string) => lane === "ok" ? null : <li key={label}>{label}: {LANE[lane]}.</li>;
  const statuses = [
    status("Download clicks (GA4)", funnel.clicks),
    status("Website downloads", funnel.site),
    status("Installs", funnel.devices),
    status("Cloudflare requests by country (needs a Zone Analytics read token in WASFUN_CLOUDFLARE_ANALYTICS_TOKEN and WASFUN_CLOUDFLARE_ZONE_ID)", funnel.edge),
  ].filter(Boolean);
  const totals = summarizeFunnelTotals(funnel.rows);

  return <section className={styles.panel} id="downloads-by-country" aria-labelledby="downloads-by-country-heading">
    <h3 id="downloads-by-country-heading">Downloads by country</h3>
    <p className={styles.note}>
      Each column is its own source and window; they are counts side by side, not a funnel rate. “—” means that source reported nothing for that country, not zero.
      Download clicks: GA4 <code>overlay_cta_click</code>, {funnel.start} to {funnel.end}, browsers that load Google Analytics only ({ownVisitsNote}); GA likely undercounts mainland China, where Google’s scripts are often blocked (unverified).
      Website downloads: the site’s own download routes, counted by Cloudflare’s country, from {funnel.start}; downloads served straight from GitHub carry no country.
      Installs: overlay devices by last known country, all time.
      {edge ? " Cloudflare: requests in the last 7 days, served or stopped by a security rule (requests, not people)." : ""}
    </p>
    <dl className={styles.inlineMetrics}>
      <div><dt>GitHub installer downloads, all countries, all time</dt><dd>{show(githubInstallers)}</dd></div>
      <div><dt>Installs with no country</dt><dd>{show(funnel.unlocatedDevices)}</dd></div>
    </dl>
    {statuses.length > 0 ? <ul className={styles.list}>{statuses}</ul> : null}
    {funnel.rows.length ? <DownloadFunnelTable rows={funnel.rows} edge={edge} totals={totals} /> : <p>No source reported any country.</p>}
  </section>;
}
