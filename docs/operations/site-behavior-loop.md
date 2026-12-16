# Site behaviour loop: measure, change, re-measure

**Status** — CURRENT STANDING CONTRACT, reviewed 2026-12-14. Verify against
`src/lib/analytics.ts`, `src/components/analytics/AnalyticsRuntime.tsx` and
`src/lib/vitals/behavior.ts`.

`/admin/vitals` turns browser events into page and retention measures
for the owner. When shipping a change intended to affect behaviour, add
the relevant row to `src/lib/vitals/site-changes.json` in the same PR.
The live comparison uses up to 14 days before `shipped` and up to 14 days
from `live`, excluding the day shipped. The row's template scopes GA4
behaviour. Search uses daily totals for the whole property.

## Events

GA4's tag supplies its own page and enhanced-measurement events. The app
sends allowed events through `track()` to configured collectors. Clarity
stores parameters as session tags. `GA_SKIPPED_EVENTS` keeps the app's
`page_view`, `champion_open`, `augment_open`, `augment_internal_link` and
`augment_plan_click` out of GA4. Use GA4 page views and `internal_link` for
those breakdowns. A marked `data-track` click returns before the generic
link handler, so it cannot also count as an `internal_link` there.

| Event | When | Parameters |
| --- | --- | --- |
| `page_view` (GA4's own) | each page | — |
| `user_engagement` (GA4's own) | engaged time | read as `userEngagementDuration` |
| `scroll` (GA4's own) | 90% depth | — |
| `click` (GA4's own) | outbound link | `link_domain` |
| `scroll_25`, `scroll_50`, `scroll_75` | the reader scrolled that far, once per page view; only scrolling after the reader's own input on that page counts (wheel, touch, key, pointer), so a short page, the router's scroll to the top or a restored position never fires | — |
| `section_view` | a `data-track-section` block was on screen (30% of it, or half the screen) for 1 s, once per block per page view | `section` |
| `internal_link` | Click on a site link. Excludes API paths, language links and jumps beginning with `#`. | `from` and `to` name the page templates in `src/lib/page-templates.json`. `section` identifies the block, `search` for the search dialog or `none`. |
| `locale_switch` | language change | `from`, `to` = locales; `section` = `nav` or `footer` |
| `entity_search` | typing in the search dialog (250 ms debounce) | `result_count` |
| `overlay_cta_click` | Click on an installer link. Multiple clicks can come from one page view. | `installer` is `windows` or `mac` on the two download buttons. Other values are omitted. |
| `signup_start`, `signup_complete` | Sign-in start and successful authentication, including returning users. These are not new-account counts. | — |
| `community_click` | Click on a marked community link | `channel`, `from` |
| `ad_slot_filled`, `ad_slot_unfilled` | A slot reports a fill decision via `data-ad-status` | `slot` |
| `ad_slot_viewable` | The slot reaches at least half visibility for one second in `AdSlot.tsx` | `slot` |
| `house_promo_click` | Click on a CN house promo. Its destination follows the Plans flag. | `from` (placement) |
| `overlay_promo_click` | link to /overlay | `from` = home, augment, plan, tools |
| `augment_wiki_text_open`, `augment_wiki_link` | wiki text opened, LoL Wiki link | — |

Augment page blocks: `header`, `key-points`, `who`, `builds`, `grade`, `effect`,
`changes`, `champions`, `faq`, `guides`. Add `data-track-section="<name>"` to a
block to measure it.

GA4 custom dimensions (event scope) the page needs for block and link
breakdowns: `section`, `from`, `to`. GA4 fills them only from the moment they
are registered.

## How to read a search drop

Use the final days in `google.daily` from the [December 13 traffic report](https://github.com/jasonzoidclawd-rgb/wasfun.lol/issues/237#issuecomment-7667372554)
as a worked example. `scripts/traffic_report.py` drops incomplete dates.
The report's December 12 headline was provisional. The final series ends
December 11. Sum clicks and impressions first, then divide.

| Search Console days, Pacific time | Clicks | Impressions | Click-through rate |
| --- | ---: | ---: | ---: |
| Nov 28–Dec 4, 2026 | 297 | 19,469 | 1.53% |
| Dec 5–11, 2026 | 121 | 12,704 | 0.95% |

Both visibility and click-through fell. This equal-week comparison differs
from the `gsc_ctr` ledger. `src/lib/vitals/search-loop.ts` compares up to
14 days per side on the same **site-wide** series for every change.
The English title and interactions changes have overlapping windows.
A `down` result cannot attribute the loss to either feature or to ads.

### Where the loss occurred

For the same dates, the [December 14 Search segments run](https://github.com/jasonzoidclawd-rgb/wasfun.lol/actions/runs/49244875556)
queried augment pages with `dataState=all`. Sum the daily page rows
(`before_daily`, `after_daily`) by language prefix. These are page totals.
Search Console can omit queries, so adding query rows will miss traffic.

| Augment URLs | Nov 28–Dec 4 clicks / impressions | Dec 5–11 clicks / impressions |
| --- | ---: | ---: |
| Korean | 119 / 6,883 | 10 / 1,049 |
| Traditional Chinese | 32 / 985 | 3 / 267 |
| English | 19 / 5,682 | 24 / 6,482 |
| All languages | 224 / 14,907 | 63 / 8,941 |

Start recovery checks with Korean Tickle Monster (39 → 0 clicks) and
Weapon of Destiny (27 → 1), then Traditional Chinese One Hit Wonder
(16 → 0). Korean impressions were already falling before the December 9
index change. [URL Inspection on December 14](https://github.com/jasonzoidclawd-rgb/wasfun.lol/actions/runs/49245072353)
reported all three indexed with their own canonical. That snapshot cannot
reconstruct a past ranking. Check demand, query and device mix, rank and
patch timing before changing a language template or restoring thin pages.

### English item upgrade title test

English [Weapon of Destiny](https://wasfun.lol/augments/weapon-of-destiny)
held at five clicks in each week. Impressions rose from 1,605 to 2,499,
CTR fell from 0.31% to 0.20% and average position moved from 7.6 to 9.3.
This is an opportunity to improve click-through on a single page. Queries
about how it works and which items it upgrades match the item table.
The [test and two comparison pages](https://github.com/jasonzoidclawd-rgb/wasfun.lol/actions/runs/49182289999)
were indexed with matching canonicals before this test.

[PR #699](https://github.com/jasonzoidclawd-rgb/wasfun.lol/pull/699)
reached production on December 14, 2026 (Pacific time). The
[release checked at 13:50 UTC](https://github.com/jasonzoidclawd-rgb/wasfun.lol/commit/68e653ac1be4949bee4f0a8a9ed6f21c0147d601)
served “Weapon of Destiny – ARAM Mayhem Item Upgrades” on the English
page. The other 12 locales kept localized titles. Both controls retained
their previous titles. All 15 pages had their own canonical and 14 language
links including the default.

1. Keep the two controls unchanged. `pageTitleTest` in
   `src/lib/vitals/site-changes.json` records the paths and deployment
   separately from the property-wide dashboard.
2. [URL Inspection after deployment](https://github.com/jasonzoidclawd-rgb/wasfun.lol/actions/runs/49301604196)
   still showed December 11 as the last crawl of the target. Record
   `firstObservedPacific` only when the [new title appears in Google](https://developers.google.com/search/docs/appearance/title-link).
   A crawl date cannot establish the displayed title. Leave exposure
   and the effect unknown while the observation is missing.
3. Run the existing manual **Search segments** workflow with `title_window`
   set to the deployment date and first observed date separated by a comma
   (`2026-12-14,YYYY-MM-DD`). Use [Pacific dates and finalized data](https://developers.google.com/webmaster-tools/v1/searchanalytics/query).
   The default compares 14 complete days before deployment with 14 after
   observation. The intervening dates are excluded. Incomplete coverage
   leaves a gap. The matched subset holds query, country and device
   constant and allows at most one position of movement.
4. Compare each page's clicks, impressions, CTR and rank with its own
   baseline. Inspect the two controls separately. Check reading depth,
   onward clicks and contribution before expanding. Small counts, changed
   rankings or a different patch can leave this test inconclusive.

### Which answers cite the site

The [weekly Gemini API report](https://github.com/jasonzoidclawd-rgb/wasfun.lol/issues/437)
asks the [same questions](../../data/seo/geo-questions.json) twice.
For example, on [December 11](https://github.com/jasonzoidclawd-rgb/wasfun.lol/issues/437#issuecomment-7608739696)
three requests received HTTP 429 and 57 were skipped. That leaves the
citation rate unknown. A green workflow only establishes that the report ran.

1. Check coverage, model and language first. On a quota warning check
   [AI Studio](https://ai.dev/rate-limit) before interpreting a trend.
2. Count a citation only when [Gemini's support metadata](https://ai.google.dev/api/generate-content)
   connects a claim to a web source. Compare answers with readable citations.
   Source order follows the answer. The source list and brand mentions use
   all complete answers. The hidden rows retain `sites`, `wasfun` and `rank`
   for list order. Use `citedSites` and `wasfunCited` for citations. A missing
   or null citation field leaves the result unknown, including older runs.
3. Review IDs that cited only other sites in both rounds. Check the named
   page in that language for a direct answer, its source, the relevant
   patch and working links. Compare the next complete run with the same
   questions. Keep Google positions, referral sessions and API results
   separate. These results cover one API and say little about other apps.

### Bing traffic to the China download page

The [December 13, 18:56 UTC reading](https://github.com/jasonzoidclawd-rgb/wasfun.lol/issues/237#issuecomment-7678284705)
shows 93 Bing clicks from 14,053 impressions for the site and 138 clicks
from 8,169 impressions for `/zh-CN/overlay`. The two totals cover different
periods. December 11 is the latest site data date. It cannot date all
the clicks on that page.

In `scripts/traffic_report.py`, `collect_bing` sums dated site rows in
the seven days ending on the UTC report date. Missing days can shorten
coverage. For pages and queries, `top_bing` includes rows dated on or
after the report date minus 14 days, plus undated rows. The cutoff is
inclusive. With daily data through today that can mean 15 dates.

Use this page as a reason to check the [Windows download and first launch](../handoffs/overlay-current-state.md#client-discovery).
For traffic share, obtain page and site totals for the same dates first.
For activation, measure first use separately. The path identifies a
language, and a search click cannot establish a download or installation.

### Windows downloads and first use

On December 14, 2026, [Google URL Inspection](https://github.com/jasonzoidclawd-rgb/wasfun.lol/actions/runs/49301604196)
reported both `/overlay` and `/zh-CN/overlay` as unknown. Both returned
HTTP 200 with an indexable page and its own canonical. The live
[pages sitemap](https://wasfun.lol/sitemaps/pages.xml) listed all 13
download URLs. The English and Simplified Chinese home and Weapon of
Destiny pages each had two links to their localized download page.
Track crawling separately from site navigation and Bing referrals.

The [December 14 investigation](https://github.com/jasonzoidclawd-rgb/wasfun.lol/commit/6f22fe5e7c3f4e6adb6061221a0d344b6c34f5a6)
reported zero CN records among 77 devices with a known country. This
was a historical count for all platforms. The public Windows build at
that time [predated WeGame discovery](../handoffs/overlay-current-state.md#client-discovery).
Check these signals separately.

1. **Web interest.** On `/overlay`, `section_view` with
   `section=overlay-download` measures exposure to available installers.
   Count `overlay_cta_click` per 100 page views. For the Windows and Mac
   breakdown, register `installer` as a [GA4 event-scoped dimension](https://support.google.com/analytics/answer/14239696?hl=en).
   Older clicks lack that field. The selection identifies the button,
   regardless of the browser's operating system. Retries and updates can
   also increase release asset counts.
2. **First week on Windows.** The owner dashboard uses the existing
   hourly copy. For Windows device records created in the last 28 days,
   count those with a processed upload containing an accepted
   `owned-history` match within seven days of registration. Count the
   subset with at least one recorded card grade and the subset with
   grades uploaded on two or more distinct Taipei dates. Receipt time
   (`telemetry_batches.created_at`) keeps older games in one initial upload
   on one date. New registrations have partial follow-up. An old or
   incomplete copy leaves this breakdown unavailable.
3. **Limits.** The country is the last known location of an upload
   attempt. Keep CN, other known countries and unknown separate.
   Devices can change groups. A new registration may lack a country
   until it attempts to share. Sharing is optional, duplicate matches
   can disappear during ingestion and one person can register more than
   once. Do not divide these counts by web clicks or use them to infer
   WeGame support, unique installs or paid conversion.

The Windows setup guidance reached production on December 14, 2026 at
23:16 Taipei time ([#702](https://github.com/jasonzoidclawd-rgb/wasfun.lol/pull/702)).
The first full day was December 15. Use the existing click event for the
before period. Neither the new block name nor the installer breakdown has
a baseline. A drop in onward clicks can also reflect the exclusion of
in-page jumps. Record any later change to how the page loads separately.

## Search eligibility and ad review

[PR #640](https://github.com/jasonzoidclawd-rgb/wasfun.lol/pull/640) records a
third AdSense rejection on December 9, 2026. Google did not identify a
specific page in that report. The team restricted indexing and added Wiki
credit. Before planning for ad income, check the current domain status in
[AdSense Sites](https://support.google.com/adsense/answer/12170222).
Record the date, approval status and `ads.txt` status separately. A valid
publisher ID, a rendered slot and a sitemap change cannot establish approval.

The owner dashboard reads the exact `wasfun.lol` [site state](https://developers.google.com/adsense/management/reference/rest/v2/accounts.sites)
through the existing read-only AdSense reporting connection. The timestamp
shows when the site was checked. The API omits the decision date and reason.
If the row says **Needs attention**, copy the reason from Sites before making
another change. **Unavailable** can mean a missing domain, permission issue
or failed request. Earnings and review status can succeed independently.

### Which pages should appear in search

Check `src/lib/seo/indexing.ts` and `src/lib/sitemap/entries.ts` together.
`search-kept.json` preserves individual paths that drew Search Console
clicks in the recorded window. A hit in any language preserves that path
across locales. For paths outside that list, apply these rules.

- Augment details require a confirmed-live card with a surviving original key point;
  retired/disabled entries and `/feedback` stay `noindex, follow` and out of the sitemap.
- Champion Plan tabs and non-exclusive item details stay out of the index.
  Public champion detail pages and Mayhem-exclusive items remain eligible.
- `/pick/<slug>` stays out of the sitemap. Guides appear in the languages
  in which they were written. Check the download flag for `/overlay`.

An omitted template page can still work normally through an internal link.
Check `noindex, follow` on the rendered detail page. For eligible pages
check the canonical, language alternates and the appropriate sitemap
section. Search Console is the check for actual indexing.

### What readers can access without JavaScript

Open `/augments`, `/champions`, `/items`, `/tier-list`, `/patch-notes` and
`/overlay` (when enabled) with JavaScript off. Check for a heading and
working links inside `main` in each language. A page can contain all the
text in a hidden block and still show only a loading screen. The rendered
HTML lint checks both the heading and an internal link on prebuilt pages.
Test the served pages too, including the dynamic overlay. With JavaScript
on, check the same content and the progress indicator on internal navigation.
[Google describes its rendering steps](https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics).

`/llms.txt` is a reading list. Check its internal links against the
sitemap, including the download flag, eligible Plan tabs and live,
indexable augments. Guide translations vary. The game patch and the
statistics patch can differ. Neither a link here nor a successful page
fetch establishes a search position or a citation.

### Which pages can request ads

The site applies one content check to inline units and both side rails.
Each detail page passes its own eligible path to `AdRailFrame` or leaves
it null. The browser checks for a match after navigation. Search exceptions
preserve indexing only. This is our editorial threshold. Google reviews
the value of the content under its [replicated content policy](https://support.google.com/publisherpolicies/answer/11190248?hl=en).

| Page | AdSense eligibility before plan and country checks |
| --- | --- |
| Augment detail | Confirmed live with at least one original key point that still matches the current data. |
| Item detail | No AdSense (catalog entries only carry short game tooltips). |
| Guide detail & index | All published editorial guides (`v3-guide` + wide rail). |
| Champion | The list and public overview qualify. Plan and session-specific Pool tabs stay clear. |
| Patch notes detail | Qualifying patches when change data is available. |
| Other routes | Strict allowlist in `railAllowed` (`src/lib/ads/adsense.ts`); 404s, `/items`, `/headliners`, `/feedback`, and account/billing/overlay routes stay clear. |

Mainland China retains the existing first-party promo at the mobile
augment break where the lifecycle permits it. Members and VIPs see neither.

At [the December 13 data refresh](https://github.com/jasonzoidclawd-rgb/wasfun.lol/commit/b82f97ef587a88264484fa6b281cda20bb84d307),
the live augment sitemap had 77 paths × 13 locales. Of the 77, 43 had
original points and 62 were search exceptions, with 28 in both groups.
In a local build with the checked-in ad defaults, 1,225 of 1,610 augment
detail pages across the five prebuilt languages carried `noindex`.
Of those, 935 still contained `data-ad-placement="v3-augment-mid"`.

Before the change, a US Free visit to `/augments/tank-engine` attempted to
load the script at 390 and 1760 CSS pixels. For regression checks run
`npm test -- template-pages-noindex sitemap ad-slots ad-market-policy ads-consent`.
After `npm run build`, compare the placement markers in the generated HTML
with the current catalog. Test a live guide, a search exception without
a guide and a template excluded from search. Block external requests,
mock `/api/me/plan` and count new AdSense queue entries at 390, 1280 and 1760
CSS pixels. Include navigation from a guide. Only eligible Free visits
outside China may request units. Never click an ad during testing.

[PR #698](https://github.com/jasonzoidclawd-rgb/wasfun.lol/pull/698)
reached production on December 14, 2026 (Taipei). At 13:50 UTC, the
[deployed release](https://github.com/jasonzoidclawd-rgb/wasfun.lol/commit/68e653ac1be4949bee4f0a8a9ed6f21c0147d601)
had no placement markers on Archmage, Tank Engine, Reload, Boots or the
Ryze Plan and Pool tabs. Archmage remained indexable. Weapon of Destiny,
Heartsteel and the Ryze overview retained placements. These checks used
HTML only. They cannot confirm approval, delivery or earnings.

The `reference page ad eligibility` row in the ledger excludes December 14
and starts measuring on December 15, the first full Taipei day. Compare
augment-page onward clicks and reading time with ad requests, matched
requests and earnings for the same dates and markets. Record gaps while
a reading is unavailable. The concurrent title experiment and the
[One Hit Wonder guide update](https://github.com/jasonzoidclawd-rgb/wasfun.lol/pull/700)
limit attribution.

## Profitability

Use the [launch checklist](monetization-launch.zh-TW.md) before testing a
commercial offer. For each review record the period, currency, market,
change, denominator, source and any missing input. Keep the underlying
statements private.

| Question | Evidence | Limit |
| --- | --- | --- |
| Is search bringing readers? | Finalized Search Console clicks and impressions by page and country. Compare like patch windows. | A language path cannot identify a billing country. Rolling Clarity windows in [#237](https://github.com/jasonzoidclawd-rgb/wasfun.lol/issues/237) overlap. Never sum them. |
| Are ads earning? | `src/lib/vitals/ad-yield.ts` calculates fill as filled / (filled + unfilled) and page RPM as estimated AdSense USD × 1,000 / GA4 template views. | Viewable is an event count. The views include members and ad-ineligible traffic. Use the provider's unit report for placement earnings. |
| Are visitors buying? | Count first completed production payments separately from renewals, upgrades and passes. Reconcile successful grants and expiry with billing records. | `signup_complete`, a redeem, an entitlement or a return URL cannot establish a sale. No app checkout-start or purchase event exists in `ANALYTICS_EVENTS`. |
| Did the business cover costs? | Reconcile actual receipts against payments, adjustments and bills for the same closed period. | `/admin/vitals` alone cannot answer. Keep unavailable inputs unknown. |

`src/lib/vitals/revenue.ts` reads AdSense estimates using Los Angeles report
dates including today. GA4 behaviour uses Taipei days through yesterday.
Paddle sums completed production transactions by `billed_at` and currency,
including renewals and passes. Its [`grand_total`](https://developer.paddle.com/changelog/2023/transaction-totals-grand-total/)
includes tax and precedes settlement. Check that the account contains only
this product. Stripe reads paid live invoices for configured Member prices
by invoice creation date. These windows and measures are not interchangeable.

### Monthly review

1. **Cash result.** From [Paddle payout reconciliation](https://developer.paddle.com/build/reports/payout-reconciliation/)
   and other statements, sum net payouts actually received, including any
   Stripe, AdSense and donation receipts. Subtract actual operating payments
   such as hosting, data, email, domain, power and model/API bills. Count
   fees, tax withheld, refunds and chargebacks once. Convert to one currency
   at the recorded settlement rate or keep separate subtotals. Report
   unsettled balances and owner time separately.
2. **Break-even estimate.** For one consistent month, let `F` be fixed
   operating cost, `A` the net contribution from other channels and `m`
   incremental contribution per paid member-month after variable costs and
   displaced ads. Allocate annual sales over the covered months for this
   estimate. Count a one-time pass only for its term. For `m > 0`,
   `ceil(max(0, F − A) / m)` gives the paid member-months needed. If the
   shortfall is positive and `m ≤ 0`, extra sales at that margin cannot close
   it. Missing inputs leave the result unknown.
3. **Decision.** Choose one change per market. In CN follow the actual
   promo destination. For `/overlay`, check the [released client](../handoffs/overlay-current-state.md#client-discovery)
   and first use. For `/plans`, check sign-in and checkout. Elsewhere
   use device and placement reports before adding inventory. Keep a change
   only if incremental contribution improves without harming search clicks, engagement or
   access. Pause expansion on payment/grant mismatches or unresolved rights.
   Record inconclusive results when samples are too small.

For a future conversion rate use first-time paying accounts divided by
eligible accounts exposed to that offer in the same cohort and follow-up
window. Until both counts exist, report separate totals. `/plans` and
`/account` fall into `other` in `src/lib/page-templates.json`. Use their
actual page paths in GA4 for reach. House promos have a click event but
no dedicated impression event. A click-through rate needs both.

## Sample size and privacy

Read current counts before choosing an experiment. `MIN_SAMPLE` in
`src/lib/vitals/behavior.ts` suppresses comparisons below 30 observations.
Passing that floor does not guarantee statistical power. Use the displayed
intervals, fully aged return cohorts and the first available date of each
event. The ledger supports behaviour and `gsc_ctr` metrics. Keep monetary
calculations separate unless the ledger schema and readers change.

Both collectors skip explicit stored denials, WebDriver and browsers marked
as internal by `MarkInternalVisitor`. Other owner visits can still count.
GA4 defaults analytics storage to denied in the EEA, UK and Switzerland
and disables Google signals and ad personalization signals. Blocked and
cookieless traffic limit attribution. Keep names, email addresses, codes,
order IDs and free text out of event properties. Review AdSense consent
separately from analytics.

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
(`audience=neon`: AdSense estimates and delivery counts only in revenue, no site review, Stripe, Paddle, subscriptions or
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
