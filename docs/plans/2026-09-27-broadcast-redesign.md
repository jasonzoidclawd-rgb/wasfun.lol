# Broadcast redesign (new site baseline)

Source: Claude Design handoff "wasfun.lol Design Audit", file
`wasfun.lol Prototype (standalone).html` (Broadcast direction). Everything new
builds on this look and on aramgg.com as the stats source.

## Product-owner decisions (2026-09-27)

- **Rollout:** reskin existing routes in place, in phased PRs.
- **Augment WR/PR:** move to public pages (a ladder change), with the
  `WASFUN_AUGMENT_STATS=off` kill switch honored on every surface. Synergy stays
  member-only and is gated on the server.
  **Conflict recorded 2026-10-07:** Riot's developer policy (`developer.riotgames.com/docs/lol`)
  says "Products cannot display win rates for Augments or Arena Mode items. This applies to all
  websites, applications and overlays." The decision stands as the record of what the owner chose
  and what ships, but it is an open compliance conflict awaiting an owner decision, not an approved
  or compliant posture; see the 2026-10-07 addendum in
  `docs/handoffs/riot-api-discovery-report.md`.
- **aramgg:** build the UI on the existing feeds now, and relabel the source as
  aramgg.com. aramgg API ingest (data.dtodo.cn, needs a key) and the
  twice-daily (10:00 / 22:00 UTC) cron come in a follow-up PR. Until then, no
  page claims "updated twice daily": freshness shows `meta.json`'s
  observed date.
  **Superseded 2026-09-27 (phase 4 review):** every rendered number traces to
  the arammayhem.com scrape and none to an ARAMGG observation. Under the
  owner's rule "if you cannot prove a number, remove or relabel it", the UI
  names arammayhem.com (source unstated, region unverified) until the ARAMGG
  developer ingest ships.
- **Money:** integrate Stripe (7-day trial, $2.99/mo or $19.99/yr) wired to
  Supabase entitlements; invite codes stay.
- **Brand:** wasfun.lol (`SITE_NAME`), replacing "Mayhem Oracle" in the UI, metadata and JSON-LD.

## Design system

Tokens are in `src/styles/globals.css`. The old token names are kept, so
existing pages pick up the palette: bg `#0b0a10`, surface `#13111b`, borders
`#221e2e` / `#2c2739`, text `#f4f2f7` / `#b9b3c6` / `#857e93`, accent
`oklch(0.74 0.19 295)`, square corners. Fonts are self-hosted in
`public/fonts`: Barlow Condensed (display), Barlow (body), and Inter only for
the pre-v3 tier badges. The component classes (`bc-*`, `aug-icon`,
`tier-label`, `tier-mini`) live in `@layer components`, so Tailwind utilities
override them.

Primitives:
- `components/ui/broadcast.tsx`: `Delta` (▲/▼ arrows that render nothing
  without a measured change), `TierLabel`, `TierMini`, `FreshLine`.
- `components/augments/AugmentIcon.tsx`: grayscale Riot art. Rarity shows only
  through the border: rotating rings, a violet notch when the augment changed
  this patch, a hatched border when retired, and a CDragon cherry/kiwi
  fallback.
- `lib/champions/broadcast-rows.ts`: since-patch and 24H champion deltas from
  the snapshot history. A missing value stays missing; it is never filled with
  a sample.

## Phases

1. **This PR.** Design system, header (inline ⌘K search, language menu),
   footer, phone tab bar and More sheet, Home, Champion tiers, the champion
   page header, and `/tools`.
2. **Done (phase 2 PR):** Augments list (WR/PR/24H columns, rarity and
   Retired tabs, patch change cards, member synergy panel via
   `/api/augments/synergy`), the champion Plan tab (`/champions/[slug]/plan`,
   ranked by the grading engine) and the `/plan` picker, the daily free-plan
   meter (3 anonymous, +2 signed in, members unlimited), the header counter,
   and the public-ladder change with a boundary-test update.
   - The meter is **soft** (it lives in the browser): the same graded sets are
     public on the Pick screen, so a server count protects nothing until the
     owner moves them behind the server.
   - Synergy is **unavailable** on today's data: the provider's per-champion
     augment win rates copy the global rate (`global-copy`), and no rows carry
     game counts. The panel says so. The aramgg ingest should bring
     per-champion rates and games; `computeSynergy` then lights up with no UI
     change.
   - 24H arrows need a snapshot of the previous day; `stats-snapshots/` holds
     one day today, so none show.
3. **Done (phase 3 PR):** Membership page (yearly/monthly toggle, Free vs
   Member, trial CTA, invite codes, FAQ), Account billing panel, and Stripe:
   `POST /api/billing/checkout` (Checkout session, 7-day trial on a first
   subscription only), `POST /api/billing/portal` (customer portal: change,
   card, cancel), `POST /api/billing/webhook` (signed events → one `member`
   entitlement per subscription, 48h grace, out-of-order events ignored).
   Migration `20260927_stripe_billing.sql`. Off unless
   `NEXT_PUBLIC_WASFUN_CHECKOUT=on` with keys, price ids and display prices
   set (see `.env.local.example`).
   Go-live checklist: create the product and two prices in Stripe; set the
   env on Vercel; apply the migration; add the webhook endpoint
   (`/api/billing/webhook`) for `checkout.session.completed`,
   `invoice.paid` (paid time is granted only on payment) and
   `customer.subscription.*`; enable the customer portal (cancel at period
   end); run one test-mode purchase end to end.
4. aramgg ingest and the twice-daily refresh. This also rewrites the long-form
   source copy on `/method` and `/about`, which still names arammayhem.com.

`AugmentsClient` was removed in phase 2. Now unused after phase 1, and kept because tests reference them:
`ChampionsIndex`, `SwapCheck`, `HomeSearch`, `MovedSinceLastPatch`,
`MoversCarousel`, `PatchPulseBanner`, `DashboardIslands`, `RotateHint`,
`TierListClient`.
