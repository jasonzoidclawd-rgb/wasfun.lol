# Broadcast redesign (new site baseline)

The owner adopted the Broadcast direction from *wasfun.lol Design Audit*
on 2026-09-27. Keep the [design baseline](../design/2026-09-27-prototype-baseline-red-team.md)
for presentation. The [September phase log](https://github.com/jasonzoidclawd-rgb/wasfun.lol/blob/3e9434072f1bc6ec509e5e382a2f3ed00fb42089/docs/plans/2026-09-27-broadcast-redesign.md)
records the original source and billing rollout.

## Product-owner decisions (2026-09-27)

- **Rollout.** Reskin existing routes in place, in phased PRs.
- **Augment win and pick rates.** The owner chose to allow public display
  with `WASFUN_AUGMENT_STATS=off` honored on every surface. Keep named
  synergy rows behind the server check. This records a product decision.
  [Riot's policy](https://developer.riotgames.com/docs/lol#game-policy_examples-of-unapproved-use-cases)
  lists displaying augment win rates as an unapproved use case. Resolve
  this conflict with the owner before relying on these pages for revenue.
- **Attribution.** Display the observed date and actual feed. The
  [lane contract](../pipeline/lane-contract.md#statistics-providers)
  supersedes the old ARAMGG-only assumption and twice-daily schedule.
- **Billing.** The initial Stripe implementation remains available.
  The [December decision](2026-12-06-monetization-and-tiered-plans.md)
  assigns new tiered billing to Paddle. Use the
  [launch checklist](../operations/monetization-launch.zh-TW.md) for prices,
  trials, permissions and deployment.
- **Brand.** wasfun.lol (`SITE_NAME`), replacing "Mayhem Oracle" in the UI, metadata and JSON-LD.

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
- `src/components/ui/broadcast.tsx`: `Delta` (▲/▼ arrows that render nothing
  without a measured change), `TierLabel`, `TierMini`, `FreshLine`.
- `src/components/augments/AugmentIcon.tsx`: grayscale Riot art. Rarity shows only
  through the border: rotating rings, a violet notch when the augment changed
  this patch, a hatched border when retired, and a CDragon cherry/kiwi
  fallback.
- `src/lib/champions/broadcast-rows.ts`: since-patch and 24H champion deltas from
  the snapshot history. A missing value stays missing; it is never filled with
  a sample.

## Applying the design

- **Plan.** `/plan` opens the picker. The Plan tab uses a soft browser
  meter from `src/lib/champion-plans/meter.ts`. Guests get three full plans
  per local day, signing in adds two, and members have unlimited access.
  Reopening the same champion that day costs nothing. This meter cannot
  enforce access to private data. [Pick and Plan](../agents/data-and-contracts.md#champion-pages)
  can show different sets of cards.
- **Synergy.** `src/lib/api/synergy.ts` distinguishes unavailable data, a
  count with anonymous placeholder rows, and up to five named rows for
  members. Never cite teaser numbers as observations.
- **Changes.** A 24-hour change needs a comparable snapshot from the
  preceding UTC day. Use the feed's history or same-provider snapshots.
  Keep the arrow absent when the comparison is missing.
