---
name: gmail-action-items
description: Find mail that asks for an action across named Gmail searches since a date, as one filtered table with per-sender counts; threads are read in code and never printed whole.
---

# gmail-action-items

For each `{ name, query }` source it pages through every matching thread (`query after:<since>`),
reads each thread as plain text in code, and keeps a row only when the subject or a body line
matches `ACTION` (verify, review, policy, payment failed, sign-in alert, limit reached, ...).
Returns `{ rows, counts, calls }`: `rows` are `{ source, date, sender, subject, action }`, `counts`
give threads and action rows per source and threads per sender. Senders and any emails, phones or
names arrive as placeholders.

```ts
// mcp/workspace/inbox.ts, run with: mcp/run mcp/workspace/inbox.ts
import { gmailActionItems } from "../skills/gmail-action-items/index.ts";
const r = await gmailActionItems([{ name: "AdSense", query: "from:adsense" }], { since: "2026/11/18" });
console.table(r.rows);
```

Read-only (`Gmail.search_threads`, `Gmail.get_thread`). Cost: one bridge call per page of 50 plus
one per thread (about $0.001 to $0.004 each). `ACTION` is a keyword match, so it can miss an ask
worded another way and can flag a notice that needs nothing; check the rows before acting.

## Daily check

`mcp/run mcp/skills/gmail-action-items/daily.ts` runs the standing source list (`DAILY_SOURCES`:
AdSense, Search Console, Google Payments, YouTube, Play, Discord, TikTok, Meta, X, Reddit,
Cloudflare, GitHub billing, Supabase, Anthropic billing) for mail since yesterday's UTC date and
prints one JSON object: `since`, `rows`, `threads` per non-empty source, `empty` sources, `calls`.
`DAYS=7` widens the window. A cloud scheduled task runs it each morning and tells Jason only
about rows that need him. First run 2026-11-27: 17 calls, about 1 min 47 s.
