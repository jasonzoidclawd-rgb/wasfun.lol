# Broadcast redesign (new site baseline)

Source: Claude Design handoff "wasfun.lol Design Audit", file
`wasfun.lol Prototype (standalone).html` (Broadcast direction). Everything new
builds on this look and on aramgg.com as the stats source.

## Product-owner decisions (2026-09-27)

- **Rollout:** reskin existing routes in place, in phased PRs.
- **Augment WR/PR:** move to public pages (a ladder change), with the
  `WASFUN_AUGMENT_STATS=off` kill switch honored on every surface. Synergy stays
  member-only and is gated on the server.
- **aramgg:** build the UI on the existing feeds now, and relabel the source as
  aramgg.com. aramgg API ingest (data.dtodo.cn, needs a key) and the
  twice-daily (10:00 / 22:00 UTC) cron come in a follow-up PR. Until then, no
  page claims "updated twice daily": freshness shows `meta.json`'s
  observed date.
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
2. Augments list (WR/PR/24H columns, rarity and retired tabs, patch diff
   cards, member synergy with a blurred teaser), the Plan tab and picker, the
   daily free-plan meter (3 anonymous, +2 signed in; counted on the server
   when signed in), and the public-ladder change with boundary-test updates.
3. Membership, paywall moments, and Stripe checkout with webhook → entitlements.
4. aramgg ingest and the twice-daily refresh. This also rewrites the long-form
   source copy on `/method` and `/about`, which still names arammayhem.com.

Now unused after phase 1, and kept because tests reference them:
`ChampionsIndex`, `SwapCheck`, `HomeSearch`, `MovedSinceLastPatch`,
`MoversCarousel`, `PatchPulseBanner`, `DashboardIslands`, `RotateHint`,
`TierListClient`.
