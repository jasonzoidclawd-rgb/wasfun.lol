# Market-based ads, Free / Member / VIP and Paddle billing

**Status** — CURRENT STANDING CONTRACT for the owner's 2026-12-06 decisions.
The owner resumed AdSense optimization, `/plans`, VIP, device linking and
Paddle checkout. Stripe multi-tier expansion stays frozen. Other priorities
and pauses live in [AGENTS.md](../../AGENTS.md).

[PR #599](https://github.com/jasonzoidclawd-rgb/wasfun.lol/pull/599)
merged the M1–M6 implementation on 2026-12-06. Section 1 describes the
target. Sections 2 and 3 distinguish evidence, active code and gaps.
The [VIP term mismatch](#vip-upgrade-blocker) blocks a safe rollout.
Before enabling or advertising anything, use the
[owner launch checklist](../operations/monetization-launch.zh-TW.md).

## 1. Canonical Owner Decisions (In Force)

1. **Launch readiness.** Build and wire the complete monetization stack
   through production launch readiness (flags, server gates, database
   migrations, Paddle webhooks, regional payment paths, AdSense market tuning,
   and `/admin/vitals` monetization telemetry).
2. **Three-tier product & data ladder (`Free` / `Member` / `VIP`):**
   - **`Free` (public reference and search)**
     - Public `/augments/<slug>` and `/champions/<slug>` pages keep full
       Riot/Wiki mechanics, key points, verified interactions, patch history,
       global win rate / pick rate / tier letter, top-3 champion core builds,
       top-3 strong/weak champion previews, and up to 3 S-tier combo teasers per
       champion (`public/data/combos.json`).
     - Free basic `/pick` single-round lookup and basic `wasfun.app` overlay
       card letters.
     - **Caching.** Static pages must never call Next.js
       `headers()` or `cookies()` at render time (doing so disables Cloudflare
       static HTML caching and hurts Googlebot crawl budget). Visitor plan and
       country are resolved client-side from `GET /api/me/plan`.
   - **`Member` (Ad-Free + Server-Gated Web Depth — `entitlement.kind in ('member', 'vip', 'trial')`):**
     - **Zero ads site-wide** (`AdSlot` renders nothing).
     - **Server-gated web depth** (fetched from authenticated `/api/member/*`
       routes protected by `requireActiveEntitlement()`, **never** bundled into
       `public/data/` or static HTML; enforced by
       `src/lib/__tests__/public-data-boundary.test.ts` and
       `scripts/verify_public_bundle_boundary.py`):
       1. **Full Champion × Augment Combos & Trap Combos:** `A`/`B`/`C` trap
          tiers, pair lift, and internal curated notes from
          `data/internal/combos.json` and `data/internal/champion-build-feed.json`.
       2. **Rank-Bracket Splits:** High-rank (`high`) vs all-rank (`all`) win
          rates and deltas on augment and champion pages (remove `high` rate
          numbers from public static HTML on `/augments/[slug]` and
          `/champions/[slug]`; show a compact Member teaser lock chip for Free
          visitors and hydrate real numbers for `Member`/`VIP` via
          `/api/member/augment-depth/[id]` and `/api/member/champion-depth/[slug]`).
       3. **Pick-Round Win-Rate Curves & Full Champion Matrix:** Round 1 / 2 /
          3 / 4 win-rate breakdown (`rounds`) and full qualifying champion list
          beyond the free top-3/bottom-3 preview.
       4. **Interactive Web Extras:** Multi-round `This game` Pick tracker,
          reroll odds, Pandora's Box graded for held augments, Following with
          patch-drift alerts, and saved match history.
   - **`VIP` (Full Desktop Overlay + Everything in Member — `entitlement.kind = 'vip'`):**
     - Includes 100% of `Member` web benefits (`ad-free` + full server-gated web
       depth).
     - Grants `vip` desktop lease on linked devices (`devices` table + `/overlay`
       device-link code) unlocking full `wasfun.app` features: live LCU
       auto-logging, real-time reroll probability bar, dynamic item-set / build
       order sync, teammate synergy/contribution view, and overlay layout
       controls.
3. **Billing provider rule (`Paddle` only; freeze `Stripe`):**
   - The owner selected Paddle for the Taiwan-based business.
   - All new multi-tier (`member` / `vip`), upgrade/downgrade proration,
     one-time pass, and regional payment work targets **`Paddle` exclusively**
     (`src/lib/billing/paddle.ts`, `src/lib/billing/paddle-handlers.ts`).
   - Do **not** delete existing `Stripe` files or break existing `Stripe` tests,
     and do **not** spend engineering work adding `VIP` or regional tiers to
     `Stripe`.
4. **Market-by-market monetization & payment segregation:**
   - Every market is monetized according to its measured traffic share, device
     mix, AdSense reachability/eCPM, and local payment habits (Section 2).

---

## 2. Market evidence and decisions

### 2.1 The first experiment

The original December 2 snapshot and market hypotheses remain in the
[original brief](https://github.com/jasonzoidclawd-rgb/wasfun.lol/blob/3e9434072f1bc6ec509e5e382a2f3ed00fb42089/docs/plans/2026-12-06-monetization-and-tiered-plans.md#2-measured-country-traffic--market-monetization-matrix).
For a repeatable view, take the earliest `traffic-vitals-reading` by `at` on
each of December 6–12, 2026 UTC in [traffic report #237](https://github.com/jasonzoidclawd-rgb/wasfun.lol/issues/237).
The seven Clarity readings give these medians.

| Measure | Calculation across the seven rolling 24-hour windows | Median |
| --- | --- | --- |
| Sessions | `clarity.sessions` per reading | 134 |
| Desktop share | PC sessions / sessions within each reading | 82.9% |
| China share | China sessions / sessions within each reading | 37.6% |

Windows can overlap. These are separate marginal shares. Neither their
product nor the locale tells us how many desktop visitors came from China.
No estimate of paying users, ad yield or profit follows from these counts.

**Ad approval is unresolved in the repository.** [PR #640](https://github.com/jasonzoidclawd-rgb/wasfun.lol/pull/640)
records the December 9 rejection. Verify the current site status and
[review pages that can request ads](../operations/site-behavior-loop.md#search-eligibility-and-ad-review)
before treating any placement as a source of revenue.

**Acquisition comes first.** The [search comparison](../operations/site-behavior-loop.md#how-to-read-a-search-drop)
shows where to investigate the fall in clicks. Check the high-impression
English augment pages before paying for more traffic.

**Test reach before conversion.** In CN start on Home and champion detail.
On December 13 UTC, a local browser check used a simulated Free CN
response from `/api/me/plan` with external requests blocked. The same
pattern held in all 13 languages with the Plans flag off. Each localized
`/overlay` destination returned HTTP 200 in the expected language.

| Local route | 390 and 1199 CSS pixels | 1200 and 1760 CSS pixels |
| --- | --- | --- |
| Home | Promo links to localized `/overlay` | Promo links to localized `/overlay` |
| `/augments/weapon-of-destiny` | Promo links to localized `/overlay` | No visible promo |
| `/champions/ryze` | Promo links to localized `/overlay` | Promo links to localized `/overlay` |

`v3-augment-mid` is hidden from 1200px up. Neither `rail-augment` nor
`rail` is in `HOUSE_PLACEMENTS`. Check `src/app/[locale]/augments/[slug]/page.tsx`
and `src/lib/ads/market-policy.ts`. The browser check measured whether
the link occupied space. It cannot show whether a visitor scrolled to it.

Repeat with the proposed launch settings. If the Plans flag is on, the
link should lead to a usable `/plans` page. Confirm sign-in works.
Compare eligible exposures, clicks, sign-ins and first paid accounts as
[separate measures](../operations/site-behavior-loop.md#monthly-review).
Keep the Free experience intact. After policy and delivery checks, test
whether Member covers variable costs and displaced ads. Hold off on VIP
until both clients pass activation and expiry checks. For other markets
check placement earnings and reading depth before adding slots.

A first cost signal comes from [project lead #471](https://github.com/jasonzoidclawd-rgb/wasfun.lol/issues/471).
Summing the seven `cost estimate … (API)` entries posted December 6–12 UTC
gives USD 4.69. This is an estimate for those runs only. Reconcile against
billing before including it in costs. No payout or complete operating
ledger is established here. Profitability remains **unknown**. Use the
[monthly review](../operations/site-behavior-loop.md#monthly-review).

### 2.2 Market rules

The browser gets the country from `/api/me/plan`. Locale controls language.
Account and `MembershipPricing` use `SignInOptions`, with email OTP first
for CN or the zh-CN locale. `PoolConstructionSection`, `ChampionPlaystylesGate`,
`AugmentChampionLists` and the Advisor page still call `GoogleSignInButton`
directly. Verify each entry and return path, especially for CN.
The source lists are `src/lib/ads/market-policy.ts` and
`src/lib/plans/market-rails.ts`. Terms such as “full” describe eligible
placements for a free visitor when ads are configured. They cannot predict
fill or earnings.

| Market | Ad treatment | Storefront and checks |
| --- | --- | --- |
| CN | House promos in `v3-augment-mid`, `v3-champion` and `v3-home`. No AdSense request. | Code redemption first, email OTP, 30-day pass first if priced. Verify Alipay availability in checkout. The promo points to `/overlay` until the Plans flag changes. |
| KR | Full | Check KRW and the KakaoPay, Naver Pay and Samsung Pay offers. |
| US, CA, TW, HK, JP, SG, AU, NZ | Full | Check localized previews against the final card or wallet amount. |
| EEA, UK, CH | Full, subject to consent requirements | Check the certified consent message and the advertised iDEAL, Bancontact or BLIK options where applicable. |
| Regional pricing group (`PPP`) | Primary placements only | Price overrides are a catalog decision. Pass first if priced. Any effect on site-wide ad pricing is unproven. |
| RU, BY | Primary placements only | `/plans` hides Paddle buttons. A visible code box does not establish permission to sell. |
| Other or unknown country | Full for a known Free plan | Default storefront. A failed plan lookup suppresses ad slots. |

The December placement targets include local pricing and greater than
65% Active View in the high-viewability group. `AdSlot.tsx` uses a 400px
vertical margin for lazy loading. Check the actual provider metric before
declaring the target met. The app's visibility timer is a separate measure.

Country groups determine presentation. Wallet badges do not establish
provider support. Treat the proposed 90-day Paddle pass as unimplemented.
The code supports month, year and one-time 30-day options. Prepaid code
duration is a separate input.

## 3. Merged implementation and remaining checks

The [original execution brief](https://github.com/jasonzoidclawd-rgb/wasfun.lol/blob/3e9434072f1bc6ec509e5e382a2f3ed00fb42089/docs/plans/2026-12-06-monetization-and-tiered-plans.md#3-claude-code-max-autonomous-execution-plan-phases-m1--m6)
proposed six branches. #599 used one PR. Use the following checks to
evaluate the result instead of repeating the old setup prompt.

| Phase | Implemented contract | What still needs evidence |
| --- | --- | --- |
| M1 · Identity | VIP priority, prepaid codes, country, email OTP. See `vip-entitlements-and-geo.test.ts`. | Applied migrations, OTP delivery, single redemption and expiry in the target environment. |
| M2 · Ads | `ad-market-policy.test.ts` covers slot choice, overrides, house ads and yield. A valid default unit is still required. | Actual consent, fill, revenue and impact on readers by market and device. |
| M3 · Member depth | `member-depth-ladder.test.ts` and [data contract](../agents/data-and-contracts.md#data-ladder--anti-scraping). The APIs return `combos` and `highRank`. Only augment depth adds `rounds`. | Champion tables and pick stages still have public projections. Reconcile promises with delivered access. Preserve the public boundary and stats switch. |
| M4 · Paddle | `paddle-tiered-billing.test.ts` covers purchases, passes and previewing and confirming same-term upgrades. | Check all six sandbox choices below. Reconcile payments, renewals, cancellations, refunds, disputes and duplicate deliveries. |
| M5 · Storefront | `plans-market-storefront.test.ts` covers market logic, prices and revenue. `/membership` redirects to `/account`. | Verify prices and copy on Account and Plans in every locale. Keep subscription revenue out of the Neon export. |
| M6 · Desktop | `vip-overlay-lease.test.ts` checks `access.kind` and `lease.kind`. The client has `overlayTier()`. | The [desktop handoff](../handoffs/overlay-current-state.md#entitlement) tracks missing sign-in and feature enforcement. Keep linking and upsells out of active games. |

### VIP upgrade blocker

The December 13 offline check found four mismatches in six VIP selections.
With an open Member subscription, the earlier storefront could turn even a
pass into an immediate recurring upgrade. Use this matrix for acceptance
with all prices configured.

| Existing Member | Select VIP monthly | Select VIP yearly | Select VIP 30-day pass |
| --- | --- | --- | --- |
| Monthly | Preview monthly | Block | Block |
| Yearly | Block | Preview yearly | Block |

Checkout rejects a pass on an open Member subscription. A recurring
selection can request a [Paddle preview](https://developer.paddle.com/api-reference/subscriptions/preview-subscription)
through `/api/billing/upgrade/preview`. The server requires the current term
and an active, unchanged subscription with one item. Only confirmation
posts to `/api/billing/upgrade`. Old empty requests fail.

Repeat all six cases in the sandbox. Verify the estimated amount due now,
currency and renewal period. Cancel, change the period and change the price
between preview and confirmation. None should apply an upgrade. A matching
confirmation fetches a fresh quote and requests [immediate proration](https://developer.paddle.com/api-reference/subscriptions/update-subscription/).
Compare the resulting transaction with the preview. Paddle calculates the
final amount at update time. Verify access separately after webhook delivery.
Also test a Member with no open subscription buying a one-time VIP pass.

### Regression checks

Run the focused tests from the repository root. These checks do not touch
a payment account. They cover handlers and market logic separately.
Repeat the storefront checks above even when the tests pass.

```bash
npm test -- vip-entitlements-and-geo ad-market-policy member-depth-ladder paddle-tiered-billing vip-purchase plans-market-storefront vip-overlay-lease
```
