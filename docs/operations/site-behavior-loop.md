# Site behaviour loop: measure, change, re-measure

**Status:** CURRENT STANDING CONTRACT, 2026-11-24. Verify against
`src/lib/analytics.ts`, `src/components/analytics/AnalyticsRuntime.tsx` and
`src/lib/vitals/behavior.ts`.

The loop: visitors' browsers send small, named events to GA4; `/admin/vitals`
(owner only) turns them into numbers per page template, retention and a list
of what to try next; a change that should move one of those numbers gets a row
in `src/lib/vitals/site-changes.json` in its own PR; the page then compares up
to 14 days before the change shipped with up to 14 days from the day after.

## Events

All go to GA4 (`gtag("event", …)` through the GTM container's Google tag) and
to Clarity. Parameters are closed lists: no URLs, text or ids.

| Event | When | Parameters |
| --- | --- | --- |
| `page_view` (GA4's own) | each page | — |
| `user_engagement` (GA4's own) | engaged time | read as `userEngagementDuration` |
| `scroll` (GA4's own) | 90% depth | — |
| `click` (GA4's own) | outbound link | `link_domain` |
| `scroll_25`, `scroll_50`, `scroll_75` | the reader scrolled that far, once per page view; only scrolling after the reader's own input on that page counts (wheel, touch, key, pointer), so a short page, the router's scroll to the top or a restored position never fires | — |
| `section_view` | a `data-track-section` block was on screen (30% of it, or half the screen) for 1 s, once per block per page view | `section` |
| `internal_link` | click on a link to another page of the site (not `/api`, not language links) | `from`, `to` = page templates (`src/lib/page-templates.json`); `section` = the block the link sat in, `search` in the search dialog, else `none` |
| `locale_switch` | language change | `from`, `to` = locales; `section` = `nav` or `footer` |
| `entity_search` | typing in the search dialog (250 ms debounce) | `result_count` |
| `overlay_cta_click` | overlay download link | — |
| `overlay_promo_click` | link to /overlay | `from` = home, augment, plan, tools |
| `augment_wiki_text_open`, `augment_wiki_link` | wiki text opened, LoL Wiki link | — |

Augment page blocks: `header`, `key-points`, `who`, `builds`, `grade`, `effect`,
`changes`, `champions`, `faq`, `guides`. Add `data-track-section="<name>"` to a
block to measure it.

GA4 custom dimensions (event scope) the page needs for block and link
breakdowns: `section`, `from`, `to`. GA4 fills them only from the moment they
are registered.

## What the volume can show

At 15 to 30 visitors a day, a two-week window holds roughly 150 to 300 augment
page views. Two such windows can tell apart a rate change of about 16 points
(150 views) or 11 points (300 views) near 50%; the page prints the figure for
its range. Click rates of a few percent cannot be compared at this volume.
Day-1 return pooled over four weeks of daily cohorts is readable; day-7 needs
cohorts at least a week old; weekly cohorts need whole Sunday weeks (GA4 data
starts 2026-11-21).

Limits: browsers that block Google Analytics are missing (share unknown);
owner visits are included; EEA, UK and Swiss visitors are cookieless, so they
never count as returning and retention is a lower bound.

## Privacy

`npa=1`, Google signals off, consent default denied in the EEA, UK and
Switzerland (`enableGoogleAnalytics`). The new events add no storage and no
identifiers, so they need no consent step beyond what page views already have.

## Channels (`/admin/vitals#channels`)

WASFUN.LOL's own channels, Shorts, the project lead and the
donate button. `src/lib/vitals/channel-sources.json` lists the channels;
`scripts/sync_vitals_channels.py` (traffic-report.yml, twice a day) reads
Discord's invite API, each YouTube channel page and RSS feed, the lead's
reports on the `project-lead` issue into
`/opt/wasfun/shared/vitals/channels.json`; a source that fails keeps its last
reading and its error. Clicks out to a channel are GA4's outbound `click`
(`linkUrl`); visits from a platform are GA4 `sessionSource`. YouTube
subscribers need the optional `YOUTUBE_API_KEY` Actions secret; Instagram has
no reading without the Graph API.
Links we post that point back to the site carry
`utm_source=<platform>&utm_medium=social&utm_campaign=wasfun-<what>` (the
Shorts' descriptions use `wasfun-shorts`); the page counts sessions whose
campaign starts with `wasfun-` as coming from our own posts.

## Saved copies (for Claude and Neon)

`/api/admin/vitals` also answers `Authorization: Bearer <token>` when the
token matches `WASFUN_VITALS_EXPORT_TOKEN` (at least 32 characters, in
`/etc/wasfun/web.env`); unset, it answers only the owner's sign-in.
`python3 scripts/export_vitals.py` reads the same token from
`~/.config/wasfun/vitals-export-token` (mode 600) and saves
`~/wasfun-vitals/<UTC date>/`: `vitals.json` (the route's JSON),
`vitals-claude.txt` (every section as text) and `vitals-neon.txt`
(`audience=neon`: AdSense revenue but not Stripe, no subscriptions or
deployment (owner 2026-12-01), and no ids,
handles, titles, urls, hosts, error text or lead runs;
`src/lib/vitals/readable.ts`; its text values are quoted and cut at 56
characters, since visitors write page paths, search terms and campaign names).
Only the Neon copy goes into a Gemini prompt.
A missing reading prints as `未讀到 (gap)`, never 0.

## Recursive loop extensions

- **Frozen 14-day outcomes (`outcome` in `site-changes.json`)**: once a change's 14-day reading finishes, its `{ window, metrics }` may be saved under `outcome`; settled rows stay in `behavior.changes` (and both saved copies) with zero GA4 Data API requests, while up to 4 active GA4 rows query GA4.
- **Search loop (`searchLoop`, `src/lib/vitals/search-loop.ts`)**: joins 14-day Search Console `(page, topQueries, impressions, clicks, position)` from `traffic-vitals-reading` against `augment-guides.json` and `verified-interactions.json` to flag uncovered high-impression or rank 5–12 low-CTR augment pages, and evaluates `gsc_ctr` rows in `site-changes.json` over the 28-day finalized GSC daily series (Wilson 95%).
- **Self-healing drift (`contentDrift`, `src/lib/vitals/content-drift.ts`)**: reports hidden `augment-guides` points and `verified-interactions` rows with their exact `BasisFailure` / `patchNote` reasons; `summarize()` appends a `topic: "alerts"` line whenever GSC lags >5 days, Bing errors, pipeline lanes degrade, or `driftedCount > 0`.
