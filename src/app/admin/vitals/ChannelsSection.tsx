import {
  CHANNELS,
  OUR_CAMPAIGN_PREFIX,
  REFERRERS,
  discordOf,
  discordSince,
  leadMonth,
  leadOf,
  youtubeOf,
  type ChannelsReading,
  type Video,
} from "@/lib/vitals/channels";
import { addDays } from "@/lib/vitals/behavior";
import styles from "./vitals.module.css";
import { ownVisitsNote } from "./copy";

const number = new Intl.NumberFormat("en");
const usd = new Intl.NumberFormat("en", { style: "currency", currency: "USD" });
const timestamp = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Taipei" });
const when = (iso: string | null | undefined) => iso && !Number.isNaN(Date.parse(iso)) ? timestamp.format(new Date(iso)) : "—";
const show = (value: number | null | undefined) => value == null ? "—" : number.format(value);
const count = (value: number | null | undefined, one: string, many = `${one}s`) =>
  value == null ? `— ${many}` : `${number.format(value)} ${value === 1 ? one : many}`;

/** Set in deploy/mac-mini/setup-project-lead.sh (LEAD_MONTH_USD); the Mini's installed plist is not read here. */
const LEAD_MONTH_CAP_USD = 40;

const STATUS = {
  live: "Live",
  "not-linked": "Account exists, handle changing · not linked",
  "not-created": "No account yet",
} as const;

/** What it would take to read each number the collector cannot read today. */
export const GAPS = [
  "YouTube subscribers: not shown on the public channel page. A free YouTube Data API key as the YOUTUBE_API_KEY Actions secret makes the collector read them (and channel-wide views).",
  "Instagram followers and post reach: Instagram shows nothing without a login. Needs the Instagram Graph API (a Business or Creator account linked to a Facebook page, plus a Meta app token).",
  "Discord messages and active members over time: the invite API gives only member and online counts. Needs a bot token with the server's insights permission.",
  "X followers and post views: the collector has no X reader yet, so nothing is read there.",
  "TikTok, Reddit: no account to read (TikTok's handle is due to change, Reddit is not created).",
  "Clicks from our YouTube descriptions: the links there are plain text, not clickable, until each channel completes YouTube's one-time verification in YouTube Studio (seen on both Shorts, 2026-11-26).",
];

function Readout({ at, error }: { at: string | null | undefined; error?: { at: string; error: string } }) {
  return <>{at ? `read ${when(at)}` : "never read"}{error && (!at || error.at > at) ? ` · latest attempt ${when(error.at)} failed` : ""}</>;
}

function audience(id: string, reading: ChannelsReading): string {
  const { file } = reading;
  if (id === "discord") {
    const d = discordOf(file);
    return d ? `${count(d.members, "member")} · ${number.format(d.online)} online` : "—";
  }
  const y = youtubeOf(file, id);
  if (y) {
    const views = y.entries.reduce((sum, entry) => sum + (entry.views ?? 0), 0);
    const subscribers = typeof y.subscribers === "number" ? count(y.subscribers, "subscriber") :
      y.subscribers_hidden ? "subscribers hidden by the channel" : "subscribers: not public (gap)";
    return `${count(y.videos, "video")} · ${count(views, "view")} on the ${count(y.entries.length, "newest video", "newest videos")} · ${subscribers}`;
  }
  if (id === "instagram") return "Not readable without a login (gap)";
  if (id === "x") return "Not read yet (gap)";
  return "—";
}

function source(id: string): string {
  if (id === "discord") return "Discord invite API";
  if (id.startsWith("youtube-")) return "YouTube channel page + RSS feed";
  return "—";
}

export function ChannelsSection({ reading, days }: { reading: ChannelsReading; days: number }) {
  const { file, traffic } = reading;
  const ga = traffic.status === "ok" ? traffic : null;
  const gaNote = traffic.status === "ok" ? `GA4 · ${traffic.start} to ${traffic.end}` :
    traffic.status === "not-connected" ? "GA4 reporting account not connected" : "GA4 unavailable";
  const gaSource = traffic.status === "ok" ? `GA4 (${traffic.start} to ${traffic.end})` :
    `GA4, which ${traffic.status === "not-connected" ? "is not connected on this server" : "could not be read just now"}`;
  const discord = discordOf(file);
  const weekAgo = discord ? discordSince(file?.history ?? [], addDays(discord.at.slice(0, 10), -7)) : null;
  const shorts = CHANNELS.flatMap(({ id, name }) => {
    const y = youtubeOf(file, id);
    return y ? y.entries.map((video): Video & { channel: string; at: string } => ({ ...video, channel: name, at: y.at })) : [];
  }).sort((a, b) => (b.published ?? "").localeCompare(a.published ?? ""));
  const shortsViews = shorts.reduce((sum, v) => sum + (v.views ?? 0), 0);
  const shortsLikes = shorts.reduce((sum, v) => sum + (v.likes ?? 0), 0);

  return <section id="channels">
    <h2>Channels</h2>
    <p className={styles.note}>
      Audience numbers come from each platform, read twice a day on the Mac mini (scripts/sync_vitals_channels.py,
      {file ? ` last run ${when(file.generated_at)}` : " no reading yet: it runs after the next traffic report"}).
      Clicks and visits come from {gaSource}: browsers that load Google Analytics only; {ownVisitsNote}.
      A dash means the number could not be read; it is never a zero.
    </p>
    <div className={`${styles.tableWrap} ${styles.textTable}`}><table>
      <thead><tr>
        <th scope="col">Channel</th><th scope="col">Status</th><th scope="col">Audience</th>
        <th scope="col">Site → channel clicks · {days}d</th><th scope="col">Source</th>
      </tr></thead>
      <tbody>{CHANNELS.map(({ id, name, url, status }) => <tr key={id}>
        <th scope="row">{url ? <a href={url} rel="noreferrer">{name}</a> : name}</th>
        <td>{STATUS[status as keyof typeof STATUS] ?? status}</td>
        <td>{audience(id, reading)}{id === "discord" && discord && weekAgo && weekAgo.day < discord.at.slice(0, 10)
          ? ` · ${weekAgo.discord_members! <= discord.members ? "+" : ""}${number.format(discord.members - weekAgo.discord_members!)} since ${weekAgo.day}` : ""}</td>
        <td>{url && ga ? number.format(ga.clicks[id] ?? 0) : "—"}</td>
        <td>{source(id) === "—" ? "—" : <>{source(id)} · <Readout at={(file?.sources[id] as { at?: string } | undefined)?.at} error={file?.errors[id]} /></>}</td>
      </tr>)}</tbody>
    </table></div>

    <h3 className={styles.subhead}>Visits from each platform · {days}d</h3>
    {ga ? <div className={`${styles.tableWrap} ${styles.textTable}`}><table>
      <thead><tr><th scope="col">Platform</th><th scope="col">Sessions</th><th scope="col">Engaged sessions</th><th scope="col">From our own tagged links</th><th scope="col">GA4 session sources counted</th></tr></thead>
      <tbody>{REFERRERS.map(({ id, name }) => <tr key={id}>
        <th scope="row">{name}</th>
        <td>{number.format(ga.arrivals[id]?.sessions ?? 0)}</td>
        <td>{number.format(ga.arrivals[id]?.engaged ?? 0)}</td>
        <td>{number.format(ga.arrivals[id]?.ours ?? 0)}</td>
        <td>{ga.arrivals[id]?.sources.join(", ") || "none seen"}</td>
      </tr>)}</tbody>
    </table></div> : <p>{gaNote}</p>}
    <p className={styles.note}>Sessions count every visit GA4 attributes to the platform, from our posts or anyone else&apos;s; &quot;from our own tagged links&quot; counts only links carrying utm_campaign={OUR_CAMPAIGN_PREFIX}… (the Shorts&apos; descriptions since 2026-11-26).</p>

    {shorts.length ? (
      <details className={styles.releaseDetails}>
        <summary>Shorts and videos (paused) · {shorts.length} videos · {number.format(shortsViews)} views · {number.format(shortsLikes)} likes</summary>
        <div className={`${styles.tableWrap} ${styles.textTable}`}><table>
          <thead><tr><th scope="col">Video</th><th scope="col">Channel</th><th scope="col">Published</th><th scope="col">Views</th><th scope="col">Likes</th></tr></thead>
          <tbody>{shorts.map((video) => <tr key={`${video.channel}-${video.id}`}>
            <th scope="row">{video.id ? <a href={`https://www.youtube.com/shorts/${video.id}`} rel="noreferrer">{video.title ?? video.id}</a> : video.title}</th>
            <td>{video.channel}</td><td>{when(video.published)}</td><td>{show(video.views)}</td><td>{show(video.likes)}</td>
          </tr>)}</tbody>
        </table></div>
        <p className={styles.note}>YouTube&apos;s own counts from each channel&apos;s RSS feed (the 15 newest videos), read {when(shorts[0].at)}; they can trail YouTube Studio by a few hours.</p>
      </details>
    ) : <p className={styles.note}>{file ? "No videos in the YouTube feeds." : "Shorts and videos: no reading yet."}</p>}

    <details className={styles.releaseDetails}>
      <summary>What cannot be read yet, and what each would need ({GAPS.length} gaps)</summary>
      <ul className={styles.list}>{GAPS.map((gap) => <li key={gap}>{gap}</li>)}</ul>
    </details>
  </section>;
}

/** Operational panels separated from Social Channels so they sit under Business & Operations. */
export function OperationsPanels({ reading, days }: { reading: ChannelsReading; days: number }) {
  const { file, traffic, donate } = reading;
  const ga = traffic.status === "ok" ? traffic : null;
  const lead = leadOf(file);
  const month = new Date().toISOString().slice(0, 7);
  const leadNow = lead ? leadMonth(lead.runs, month) : null;
  const lastRun = lead?.runs.at(-1);

  return <section id="operations">
    <div className={styles.pair}>
      <section className={styles.panel} aria-labelledby="lead-panel">
        <h3 id="lead-panel">Project lead (Mac mini)</h3>
        {lead && leadNow ? <>
          <dl className={styles.rows}>
            <div><dt>Runs · {month} UTC</dt><dd>{number.format(leadNow.runs)}{leadNow.failed ? ` (${leadNow.failed} failed)` : ""}</dd></div>
            <div><dt>API cost estimate · {month}</dt><dd>
              <div>{usd.format(leadNow.usd)}{leadNow.missingCost ? "+" : ""} of {usd.format(LEAD_MONTH_CAP_USD)} cap</div>
              <meter min={0} max={LEAD_MONTH_CAP_USD} value={Math.min(LEAD_MONTH_CAP_USD, leadNow.usd)} className={styles.budgetMeter} aria-label="Monthly AI budget spend" />
            </dd></div>
            <div><dt>Last run</dt><dd>{lastRun ? <a href={lastRun.url ?? `https://github.com/jasonzoidclawd-rgb/wasfun.lol/issues/${lead.issue}`}>{when(lastRun.at)}</a> : "—"}
              {lastRun ? ` · exit ${show(lastRun.exit)} · ${lastRun.cost_usd === null ? "no cost reported" : usd.format(lastRun.cost_usd)}${lastRun.reported ? "" : " · wrote no report"}` : ""}</dd></div>
          </dl>
          {lead.runs.length ? <details className={styles.releaseDetails}>
            <summary>Every project lead run ({lead.runs.length})</summary>
            <div className={`${styles.tableWrap} ${styles.textTable}`}><table>
              <thead><tr><th scope="col">Run</th><th scope="col">Exit</th><th scope="col">Turns</th><th scope="col">Minutes</th><th scope="col">Cost estimate</th></tr></thead>
              <tbody>{[...lead.runs].reverse().map((run) => <tr key={run.run}>
                <th scope="row">{run.url ? <a href={run.url}>{when(run.at)}</a> : run.run}</th>
                <td>{show(run.exit)}</td><td>{show(run.turns)}</td><td>{show(run.minutes)}</td>
                <td>{run.cost_usd === null ? "—" : usd.format(run.cost_usd) + (run.billed ? "" : " (subscription)")}</td>
              </tr>)}</tbody>
            </table></div>
          </details> : null}
        </> : <p>No reading of the lead&apos;s reports yet.</p>}
        <p className={styles.note}>From the run reports on issue #{lead?.issue ?? "—"} (<Readout at={lead?.at} error={file?.errors.lead} />).
          Costs are Claude Code&apos;s own estimates per run, not the Anthropic invoice; the cap is the setup default, the Mini&apos;s installed value is not read.</p>
      </section>
      <section className={styles.panel} aria-labelledby="donate-panel">
        <h3 id="donate-panel">Donate button</h3>
        <dl className={styles.rows}>
          <div><dt>Button on the site</dt><dd>{donate.on ? `On · ${donate.host}` : "Off (no donate link set)"}</dd></div>
          <div><dt>Clicks to the tip jar · {days}d</dt><dd>{ga ? number.format(ga.clicks.donate ?? 0) : "—"}</dd></div>
        </dl>
        <p className={styles.note}>The button&apos;s state is this build&apos;s NEXT_PUBLIC_WASFUN_DONATE and NEXT_PUBLIC_DONATE_URL; clicks are GA4 outbound clicks to an allowed tip-jar host.</p>
      </section>
    </div>
  </section>;
}
