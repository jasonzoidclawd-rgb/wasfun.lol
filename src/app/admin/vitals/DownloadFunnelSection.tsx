import type { DownloadFunnel } from "@/lib/vitals/download-funnel";
import { ownVisitsNote } from "./copy";
import styles from "./vitals.module.css";

const number = new Intl.NumberFormat("en");
const show = (value: number | null | undefined) => value === null || value === undefined ? "—" : number.format(value);
const names = new Intl.DisplayNames(["en"], { type: "region" });
const countryName = (code: string) => code === "XX" ? "Unknown (Cloudflare gave no country)" : names.of(code) ?? code;

const LANE: Record<string, string> = {
  "not-connected": "not connected",
  unavailable: "did not answer",
  empty: "no rows yet (the site counts its own downloads from the release that ships migration 20261217_overlay_download_counts)",
};

export function DownloadFunnelSection({ funnel, githubInstallers }: { funnel: DownloadFunnel; githubInstallers: number | null }) {
  const edge = funnel.edge === "ok";
  const status = (label: string, lane: string) => lane === "ok" ? null : <li key={label}>{label}: {LANE[lane]}.</li>;
  return <section id="downloads-by-country">
    <h2>Downloads by country</h2>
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
    <ul>
      {[status("Download clicks (GA4)", funnel.clicks), status("Website downloads", funnel.site), status("Installs", funnel.devices),
        status("Cloudflare requests by country (needs a Zone Analytics read token in WASFUN_CLOUDFLARE_ANALYTICS_TOKEN and WASFUN_CLOUDFLARE_ZONE_ID)", funnel.edge)]}
    </ul>
    {funnel.rows.length ? <div className={styles.tableWrap}><table>
      <thead><tr>
        {["Country", "Download clicks", "Clicking users", "Website installers", "Website updates", "Update checks", "Installs",
          ...(edge ? ["Cloudflare served", "Cloudflare stopped"] : [])].map((column) => <th key={column} scope="col">{column}</th>)}
      </tr></thead>
      <tbody>{funnel.rows.map((row) => <tr key={row.code}>
        <th scope="row">{countryName(row.code)}</th>
        <td>{show(row.clickEvents)}</td><td>{show(row.clickUsers)}</td>
        <td>{show(row.siteInstallers)}</td><td>{show(row.siteUpdates)}</td><td>{show(row.siteChecks)}</td>
        <td>{show(row.devices)}</td>
        {edge && <><td>{show(row.edgeServed)}</td><td>{show(row.edgeStopped)}</td></>}
      </tr>)}</tbody>
    </table></div> : <p>No source reported any country.</p>}
  </section>;
}
