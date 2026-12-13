# wasfun.lol

ARAM Mayhem decision engine at wasfun.lol: champion
tier lists, augment and item reference, patch analysis, and a pick-screen
helper. "Mayhem" is the ARAM Mayhem game mode, not the brand. The site is a
PWA (installable on iOS/Android/desktop browsers).

Website presentation follows the canonical baseline
`docs/design/2026-09-27-prototype-baseline-red-team.md`; production UI is not
the spec.

## Quick start

```bash
git clone https://github.com/jasonzoidclawd-rgb/wasfun.lol.git
cd wasfun.lol
npm ci             # Node 22, as in .github/workflows/ci.yml
npm --prefix overlay ci
npm run dev        # http://localhost:3000
```

Locale routes: `/` (en) and `/<code>` for every other locale in `src/i18n/locales.json`.

Before handoff run `npm test`, `npx eslint src scripts` and `npm run build`.
For the overlay also run `npm --prefix overlay run build`. See [agent rules](AGENTS.md)
for the Rust release checks. The production build reads `.env.production`.
For local tests keep payments in sandbox and override ads with
`NEXT_PUBLIC_ADS_ENABLED=false`.

## What people can use

Routes live under `src/app/[locale]/`. Code, configuration and a working
purchase are three separate things.

| Route | What it does |
| --- | --- |
| `/champions/<slug>`, `/augments/<slug>` | Public reference pages. Keep them cacheable. The browser reads country and plan from `/api/me/plan`. |
| `/plan`, `/champions/<slug>/plan` | Public champion picker and Plan tab. |
| `/pick/<slug>` | Pick grid. `/companion` redirects to `/pick`. Extra in-game controls depend on the Member Pick flag and plan. |
| `/champions/<slug>/pool`, `/advisor` | Session-aware routes. The server checks access before returning member content. |
| `/account`, `/overlay` | Sign-in, invite redemption and billing on Account. `/membership` redirects there. Overlay hosts downloads and the optional device-link form. |
| `/plans` | Free / Member / VIP storefront. Returns 404 without the Plans flag and both monthly display prices. Checkout has its own gate. |

Other public routes include `/tier-list`, `/items`, `/headliners`, `/patch-notes`,
`/guides`, `/damage-sim`, `/tools`, `/method`, `/about` and support and legal pages.

## Stack and releases

Next.js 16 App Router, React 19, TypeScript, Tailwind CSS v4, next-intl,
Supabase and an optional Tauri 2 overlay. A [Mac mini](docs/operations/mac-mini-hosting.md)
serves the site behind Cloudflare Tunnel and runs [self-hosted CI](docs/operations/mac-ci-runner.md).
The deploy loop checks every five minutes for a green commit on `main` with
web changes. Check the [release marker](https://wasfun.lol/.well-known/wasfun-release.txt)
for the deployed commit. A documentation change alone does not rebuild the site.

## Generated data pipeline

`npm run update-data` runs `scripts/update-data.sh`. `update-data.yml` is
scheduled once a day at 22:00 UTC (06:00 Taipei, plus manual dispatch),
and `patch-watch.yml` starts it early when Riot's notes, CommunityDragon or
ARAMKit move; `update-pbe-preview.yml` every 6 h; `freshness-check.yml` reports
only. Publishers run their own required checks before pushing to `main`.
See the [lane contract](docs/pipeline/lane-contract.md) for fallback and failure handling.

`public/data/` is generated — never hand-edit. Freshness and the current patch
are read from `public/data/pipeline-status.json` and `public/data/meta.json`,
never from this README.

| Source | Provides | Code |
|--------|----------|------|
| ARAMKit | Augment and champion statistics (public files, first in precedence) | `scripts/fetch_aramkit_stats.py` |
| wasfun | First gap source while ARAMKit lacks the structural patch, subject to deduplication and coverage checks | `scripts/fetch_own_stats.py` |
| AramHex | Second gap source if wasfun cannot promote | `scripts/fetch_aramhex_stats.py` |
| ARAMGG | Augment and champion statistics (developer API; used when ARAMKit does not promote) | `scripts/fetch_aramgg_stats.py` |
| arammayhem.com | Roster; augment win/pick rates fallback until a provider has promoted (HTML scrape; internal feed) | `scripts/scrape_arammayhem.py` |
| CommunityDragon | Champion/item/augment structure and icons | `scripts/scrape_community_dragon.py`, `scripts/cdragon_patch_pipeline.py` |
| Data Dragon | Base stats, locale names, roster coverage | `scripts/scrape_base_stats.py`, `scripts/enrich_locale_names.py` |
| LoL wiki | Augment descriptions, item passives | `scripts/augment_wiki_feed.py`, `scripts/enrich_wiki.py` |
| Riot patch notes | Patch version and prose metadata | `scripts/scrape_patch_notes.py` |

The live statistics provider is `statistics.augment_stats.provider` in
`public/data/pipeline-status.json`. Rates move as whole feeds. A separate
Update Data step builds `data/internal/own-champion-augments.json` from
end-of-game observations. It supplements which cards appear in a champion's
pool, without changing the source of the rates. See [champion pages](docs/agents/data-and-contracts.md#champion-pages)
for differences between the member Overview, Pick and Plan.

## Disclosure ladder

Three layers: public (`public/data/`, `/api/v1`, plus bounded augment win/pick
rates rendered server-side) < member (server-gated via
`requireActiveEntitlement`) < internal (`data/internal/`, calibration, model,
telemetry, secrets). Enforced by `scripts/export_public_catalog.py` and
`src/lib/__tests__/public-data-boundary.test.ts`. Details: `AGENTS.md`.

## Membership, billing and ads

- Active `member` and `trial` entitlements map to Member, `vip` to VIP.
  `overlay_tester` alone maps to Free. Access can come from a code, so an
  entitlement alone cannot establish revenue.
- New multi-tier billing uses Paddle (`WASFUN_BILLING_PROVIDER=paddle`).
  The existing Stripe path defaults to single-tier Member. See
  [checkout conditions](src/lib/billing/config.ts) and [plan flags](src/lib/plans/flags.ts).
  Existing Member subscriptions can upgrade to VIP only for the same term
  after a price preview and confirmation. Repeat the [six sandbox checks](docs/plans/2026-12-06-monetization-and-tiered-plans.md#vip-upgrade-blocker)
  before launch. Desktop sign-in and feature enforcement remain incomplete.
- The checked-in production build enables ad slots and Donate defaults on.
  Check [site approval and eligible pages](docs/operations/site-behavior-loop.md#search-eligibility-and-ad-review)
  separately. Display also depends on host settings, consent, market, plan and fill.
  A CN house promo leads to `/overlay` or `/plans` according to the Plans flag.
- Before expanding monetization, review [Riot and provider restrictions, launch checks and break-even](docs/operations/monetization-launch.zh-TW.md).
  The [measurement guide](docs/operations/site-behavior-loop.md) explains which
  readings on `/admin/vitals` need reconciliation.

## Overlay, device auth, telemetry

The [overlay handoff](docs/handoffs/overlay-current-state.md) covers device
linking, sharing terms and the Windows/macOS release process. A merge alone
does not update installed apps. Download links are flag-controlled. The
download endpoint accepts signed-out requests for configured platforms.

The collector uses an anonymous install key from `/api/device/register`. This
is separate from the account-link flow. De-identified uploads go to R2 with
Supabase receipts. The match-store drain requires `WASFUN_TELEMETRY_DRAIN=1`.
The nightly `ingest-telemetry.yml` job reads stored batches separately.

## Locales

Registry: `src/i18n/locales.json` (`routing.locales` in `src/i18n/routing.ts`
must match it; every string in every `messages/<locale>.json`, parity enforced
by `i18n-messages.test.ts`). New languages are not planned (owner decision
2026-11-15).

## Layout

```
wasfun.lol/
├── messages/            # per-locale strings (one file per registry locale)
├── public/              # PWA assets; data/ is generated
├── scripts/             # Python/TS pipeline + tests; update-data.sh
├── src/
│   ├── app/[locale]/    # pages;  src/app/api/ route handlers
│   ├── components/  i18n/  lib/  styles/  types/
│   └── proxy.ts         # locale routing + request gate
├── overlay/             # optional Tauri 2 overlay (own package.json)
├── supabase/migrations/ # schema
├── data/internal/       # internal feeds (never public)
├── docs/                # design, plans, handoffs, reviews; index: docs/README.md
└── .github/workflows/   # update-data, pbe preview, CI, telemetry, SEO
```

## Docs authority

Start with [AGENTS.md](AGENTS.md) for owner priorities and source precedence.
[CLAUDE.md](CLAUDE.md) imports it. The [docs index](docs/README.md) identifies
which decisions remain in force, which describe a target and which are historical.

## License

MIT. This checkout has no standalone license file. Check third-party data,
artwork and reuse terms separately before commercial use.
