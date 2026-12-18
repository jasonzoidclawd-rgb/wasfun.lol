import type { Count, OverlayData } from "@/lib/vitals/overlay-data";
import { groupTail } from "@/lib/vitals/overview";
import styles from "./vitals.module.css";

const number = new Intl.NumberFormat("en");
const percent = new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: 1 });
const timestamp = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Taipei" });
const show = (value: Count) => value == null ? "—" : number.format(value);
/** "292,240 of 306,060 (95.5%)"; a gap on either side shows as a dash, never as 0%. */
const ofTotal = (part: Count, total: Count) => part == null || total == null ? `${show(part)} of ${show(total)}` :
  `${number.format(part)} of ${number.format(total)}${total ? ` (${percent.format(part / total)})` : ""}`;

/** What the match store cannot answer today, and why. */
export const OVERLAY_DATA_GAPS = [
  "Healing and shielding on teammates, and damage dealt by augments: the League client's match history has no such fields. They come only from saved replays (replay_stats.rs, PR #491), so only overlays built with #491 send them; players get it with the next Release Overlay run.",
  "Four-card augment offers are not recorded as rounds (#404), so round counts miss those screens.",
  "Augment lists can hold roster-317x slugs, which are not augments; such a list still counts as filled here.",
  "Uploads do not mark which games are the owner's own play, so the owner's games cannot be separated from players' games.",
  "The per-day table counts when the overlay collected a game (collected_at), not when it was played: a first run uploads weeks of older history at once.",
  "Which device sent a game shows only through its upload batch; the version table counts registered devices, not the version each game was sent from.",
];

export function OverlayDataSection({ data }: { data: OverlayData }) {
  const connected = data.status === "ok";
  const week = connected && data.source === "bigquery" ? data.windowsFirstWeek : null;
  const patches = data.byPatch?.length
    ? groupTail(data.byPatch, (p) => p.games, { minVisible: 3, maxVisible: 6, minShare: 0.005, total: data.games })
    : null;
  const totalVersionDevices = data.versions?.reduce((sum, v) => sum + v.devices, 0) ?? null;
  const versions = data.versions?.length
    ? groupTail(data.versions, (v) => v.devices, { minVisible: 5, maxVisible: 8, minShare: 0.01, total: totalVersionDevices })
    : null;

  return <details className={styles.releaseDetails}>
    <summary>What the overlay has collected (match store{data.games != null ? ` · ${number.format(data.games)} games` : ""})</summary>
    <p className={styles.note}>
      {data.source === "bigquery" ? "Counts from the hourly BigQuery copy of" : "Live counts from"} Supabase telemetry_matches, telemetry_participants, telemetry_round_choices, telemetry_batches and devices,
      {connected ? data.source === "bigquery" ? ` copied and counted ${timestamp.format(new Date(data.at))} (Taipei)`
        : ` read ${timestamp.format(new Date(data.at))} (Taipei) and reused for up to 10 minutes`
        : data.status === "counting" ? ": still counting (it takes about 15 seconds); refresh in a minute"
          : " not read: Supabase is not configured on this server or did not answer"}.
      Each number is an exact row count; a dash means it could not be read, never a zero. Win rates are not shown here.
    </p>

    <dl className={styles.inlineMetrics}>
      <div><dt>Games stored</dt><dd>{show(data.games)}</dd></div>
      <div><dt>From the uploader&apos;s own match history</dt><dd>{ofTotal(data.bySource.ownedHistory, data.games)}</dd></div>
      <div><dt>From other players&apos; histories (wide lane, teammates)</dt><dd>{ofTotal(data.bySource.snowball, data.games)}</dd></div>
      <div><dt>Games with the uploader&apos;s augment screens</dt><dd>{ofTotal(data.screenGames, data.games)}</dd></div>
      <div><dt>Player rows</dt><dd>{show(data.participants)}</dd></div>
      <div><dt>Devices that uploaded, all time</dt><dd>{show(data.uploaders)}</dd></div>
    </dl>

    <h3 className={styles.subhead} id="windows-first-week">First week on Windows</h3>
    {week ? <>
      <p className={styles.note}>Windows device records created in the past 28 days. We count processed uploads of the device&apos;s own match history
        in its first seven days. Recent registrations have less than seven days of observation. A grade means at least one recorded card tier.
        Repeat counts devices with grades uploaded on two or more Taipei dates.</p>
      <div className={`${styles.tableWrap} ${styles.textTable}`}><table aria-labelledby="windows-first-week">
        <thead><tr><th scope="col">Last known upload country</th><th scope="col">Registered</th><th scope="col">Shared a game</th>
          <th scope="col">With grades</th><th scope="col">Repeat</th></tr></thead>
        <tbody>{([["China (CN)", week.cn], ["Other known", week.other], ["Unknown", week.unknown]] as const).map(([label, row]) =>
          <tr key={label}><th scope="row">{label}</th><td>{show(row.registered)}</td><td>{show(row.shared)}</td>
            <td>{show(row.graded)}</td><td>{show(row.repeat)}</td></tr>)}</tbody>
      </table></div>
      <p className={styles.note}>Country can change and is often unknown until an upload attempt. Device records can include repeat registrations.
        These counts cannot identify WeGame, unique installs or conversion from web clicks.</p>
    </> : <p className={styles.note}>First-week counts unavailable. This breakdown needs a fresh hourly copy with all three groups.</p>}

    <div className={styles.pair}>
      <section className={styles.panel} aria-labelledby="overlay-patches">
        <h3 id="overlay-patches">Games by game patch</h3>
        {patches ? <>
          <div className={`${styles.tableWrap} ${styles.textTable}`}><table>
            <thead><tr><th scope="col">Patch</th><th scope="col">Games</th></tr></thead>
            <tbody>{patches.visible.map(({ patch, games }) => <tr key={patch}><th scope="row">{patch}</th><td>{ofTotal(games, data.games)}</td></tr>)}</tbody>
          </table></div>
          {patches.rest.length > 0 ? (
            <details className={styles.releaseDetails}>
              <summary>Older patches ({patches.rest.length} · {ofTotal(patches.restTotal, data.games)})</summary>
              <div className={`${styles.tableWrap} ${styles.textTable}`}><table>
                <thead><tr><th scope="col">Patch</th><th scope="col">Games</th></tr></thead>
                <tbody>{patches.rest.map(({ patch, games }) => <tr key={patch}><th scope="row">{patch}</th><td>{ofTotal(games, data.games)}</td></tr>)}</tbody>
              </table></div>
            </details>
          ) : null}
        </> : <p>{data.byPatch ? "No games yet." : "Could not read the patch list."}</p>}
      </section>
      <section className={styles.panel} aria-labelledby="overlay-days">
        <h3 id="overlay-days">Games collected per day (Taipei)</h3>
        <div className={`${styles.tableWrap} ${styles.textTable}`}><table>
          <thead><tr><th scope="col">Day</th><th scope="col">Games</th></tr></thead>
          <tbody>{[...data.days].reverse().map(({ day, games, partial }) => <tr key={day}>
            <th scope="row">{day}{partial ? " (so far)" : ""}</th><td>{show(games)}</td>
          </tr>)}</tbody>
        </table></div>
      </section>
    </div>

    <h3 className={styles.subhead}>Player rows with each number filled</h3>
    <div className={`${styles.tableWrap} ${styles.textTable}`}><table>
      <thead><tr><th scope="col">Number</th><th scope="col">Rows with a value</th><th scope="col">Column</th></tr></thead>
      <tbody>{data.fields.map(({ column, label, filled }) => <tr key={column}>
        <th scope="row">{label}</th>
        <td>
          <div className={styles.barCell}>
            <span>{ofTotal(filled, data.participants)}</span>
            {filled !== null && data.participants ? <meter min={0} max={data.participants} value={filled} aria-hidden="true" className={styles.inlineMeter} /> : null}
          </div>
        </td>
        <td><code>{column}</code></td>
      </tr>)}</tbody>
    </table></div>
    <p className={styles.note}>Augments and items count rows whose list is not empty; every other number counts rows where it is not null. A zero stored by the client counts as filled.</p>

    <div className={styles.pair}>
      <section className={styles.panel} aria-labelledby="overlay-rounds">
        <h3 id="overlay-rounds">Augment screens read in game</h3>
        <dl className={styles.rows}>
          <div><dt>Rounds recorded</dt><dd>{show(data.rounds.total)}</dd></div>
          <div><dt>With the card taken</dt><dd>{ofTotal(data.rounds.selected, data.rounds.total)}</dd></div>
          <div><dt>With the overlay&apos;s tiers shown</dt><dd>{ofTotal(data.rounds.graded, data.rounds.total)}</dd></div>
        </dl>
      </section>
      <section className={styles.panel} aria-labelledby="overlay-batches">
        <h3 id="overlay-batches">Upload batches</h3>
        <dl className={styles.rows}>
          <div><dt>Drained into the match store</dt><dd>{show(data.batches.processed)}</dd></div>
          <div><dt>Stored in R2, not drained yet</dt><dd>{show(data.batches.stored)}</dd></div>
          <div><dt>Quarantined (failed checks)</dt><dd>{show(data.batches.quarantined)}</dd></div>
        </dl>
      </section>
      <section className={styles.panel} aria-labelledby="overlay-versions">
        <h3 id="overlay-versions">Registered devices by overlay version</h3>
        {versions ? <>
          <dl className={styles.rows}>
            {versions.visible.map(({ version, devices }) => <div key={version}><dt>{version}</dt><dd>{number.format(devices)}</dd></div>)}
          </dl>
          {versions.rest.length > 0 ? (
            <details className={styles.releaseDetails}>
              <summary>Older versions ({versions.rest.length} · {number.format(versions.restTotal ?? 0)} devices)</summary>
              <dl className={styles.rows}>
                {versions.rest.map(({ version, devices }) => <div key={version}><dt>{version}</dt><dd>{number.format(devices)}</dd></div>)}
              </dl>
            </details>
          ) : null}
        </> : <p>{data.versions ? "No devices yet." : "Could not read devices."}</p>}
      </section>
    </div>

    <details className={styles.releaseDetails}>
      <summary>What these numbers cannot tell yet ({OVERLAY_DATA_GAPS.length} known gaps)</summary>
      <ul className={styles.list}>{OVERLAY_DATA_GAPS.map((gap) => <li key={gap}>{gap}</li>)}</ul>
    </details>
  </details>;
}
