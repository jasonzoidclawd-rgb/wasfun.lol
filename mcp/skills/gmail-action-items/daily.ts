// gmail-action-items daily: the standing inbox check (sources Jason's accounts mail from), mail since yesterday, prints one JSON report.
// Run with: mcp/run mcp/skills/gmail-action-items/daily.ts
import { gmailActionItems, type Source } from "./index.ts";

export const DAILY_SOURCES: Source[] = [
  { name: "Google AdSense", query: "(from:adsense OR from:adsense-noreply@google.com OR subject:adsense)" },
  { name: "Google Search Console", query: "(from:sc-noreply@google.com OR from:search-console OR subject:\"search console\")" },
  { name: "Google Payments", query: "(from:payments-noreply@google.com OR from:googleplay-noreply@google.com OR subject:\"Google One\" OR subject:\"AI Pro\")" },
  { name: "YouTube", query: "(from:youtube.com OR wasfunlol OR wasfunlol_en)" },
  { name: "Google Play Console", query: "(from:google-play OR from:googleplay OR subject:\"play console\")" },
  { name: "Discord", query: "from:discord.com" },
  { name: "TikTok", query: "from:tiktok.com" },
  { name: "Instagram / Meta", query: "(from:instagram.com OR from:facebookmail.com OR from:meta.com OR from:metamail.com)" },
  { name: "X", query: "(from:x.com OR from:twitter.com)" },
  { name: "Reddit", query: "(from:reddit.com OR from:redditmail.com)" },
  { name: "Cloudflare", query: "from:cloudflare.com" },
  { name: "GitHub billing / Actions", query: "from:github.com (billing OR payment OR \"spending limit\" OR \"Actions\" OR receipt OR invoice OR usage)" },
  { name: "Supabase", query: "from:supabase" },
  { name: "Anthropic billing", query: "from:anthropic.com (billing OR receipt OR invoice OR payment OR usage OR limit)" },
];

// Gmail's after: takes a date (UTC day boundary), so "since yesterday" can repeat a thread from two days ago.
export function sinceDate(now: Date, days = 1): string {
  const d = new Date(now.getTime() - days * 86_400_000);
  return `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${String(d.getUTCDate()).padStart(2, "0")}`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const since = sinceDate(new Date(), Number(process.env.DAYS ?? 1));
  const r = await gmailActionItems(DAILY_SOURCES, { since, maxPerSource: 100 });
  const empty = r.counts.filter((c) => c.threads === 0).map((c) => c.source);
  console.log(JSON.stringify({ since, rows: r.rows, threads: r.counts.filter((c) => c.threads > 0).map(({ source, threads, actionRows }) => ({ source, threads, actionRows })), empty, calls: r.calls }, null, 1));
}
