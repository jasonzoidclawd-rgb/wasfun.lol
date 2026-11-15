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
npm install
npm run dev        # http://localhost:3000
```

Locale routes: `/` (en) and `/<code>` for every other locale in `src/i18n/locales.json`.

Verification (also the pre-handoff floor): `npm test`, `npx eslint src scripts`,
`npm run build`, `(cd overlay && npm run build)`.

## Surfaces

Pages live under `src/app/[locale]/`:

- Public: home, `tier-list`, `champions/[slug]` (Overview + plan), `augments`,
  `items`, `headliners`, `patch-notes`, `guides` (with `src/content/guides/`),
  `pick` (in-game pick screen), `plan` (champion plan picker), `damage-sim`,
  `tools`, `method`, `about`, `contact`, `feedback`, `overlay`, legal pages.
- Member: `advisor` (live, server-gated), `account` (invite-code entry, sign-in,
  device linking; `membership` redirects here).
- Dark behind flags, off in production: `plans` (Free/Member/VIP; VIP is a
  placeholder), Stripe checkout/portal, ads (`src/lib/ads/adsense.ts`), the donate
  button, overlay download, member extras (`src/lib/plans/flags.ts`,
  `src/lib/billing/config.ts`). Don't treat them as available features.

`/plan` (champion plan picker) is not `/plans` (dark pricing page).

## Stack

Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS v4 · next-intl ·
Supabase (auth, entitlements, telemetry receipts) · Stripe (built, flag-off) ·
self-hosted Mac mini behind a Cloudflare Tunnel (a launchd loop deploys `main`
within about 5 minutes when a web path changed; `deploy/mac-mini/`,
`docs/operations/mac-mini-hosting.md`) · GitHub Actions on self-hosted runners on
the same Mini (`docs/operations/mac-ci-runner.md`) · optional Tauri 2 overlay in
`overlay/`.

## Generated data pipeline

`npm run update-data` runs `scripts/update-data.sh`. `update-data.yml` is
scheduled at 22:00 and 10:00 UTC (06:00 / 18:00 Taipei, plus manual dispatch),
and `patch-watch.yml` starts it early when Riot's notes, CommunityDragon or
ARAMKit move; `update-pbe-preview.yml` every 6 h; `freshness-check.yml` reports
only. Publish workflows run the CI gates themselves before pushing to `main`, so
a failing test blocks the publish.

`public/data/` is generated — never hand-edit. Freshness and the current patch
are read from `public/data/pipeline-status.json` and `public/data/meta.json`,
never from this README.

| Source | Provides | Code |
|--------|----------|------|
| ARAMKit | Augment and champion statistics (public files, first in precedence) | `scripts/fetch_aramkit_stats.py` |
| AramHex | Gap filler, only while ARAMKit has no release for Riot's structural patch | `scripts/fetch_aramhex_stats.py` |
| ARAMGG | Augment and champion statistics (developer API; used when ARAMKit does not promote) | `scripts/fetch_aramgg_stats.py` |
| arammayhem.com | Roster; augment win/pick rates fallback until a provider has promoted (HTML scrape; internal feed) | `scripts/scrape_arammayhem.py` |
| CommunityDragon | Champion/item/augment structure and icons | `scripts/scrape_community_dragon.py`, `scripts/cdragon_patch_pipeline.py` |
| Data Dragon | Base stats, locale names, roster coverage | `scripts/scrape_base_stats.py`, `scripts/enrich_locale_names.py` |
| LoL wiki | Augment descriptions, item passives | `scripts/augment_wiki_feed.py`, `scripts/enrich_wiki.py` |
| Riot patch notes | Patch version and prose metadata | `scripts/scrape_patch_notes.py` |

Statistics providers run in this order (`scripts/update-data.sh`): ARAMKit,
then the AramHex gap lane only while ARAMKit lacks Riot's structural patch,
then ARAMGG, with the arammayhem scrape as the fallback until a provider has
promoted; feeds are never mixed across providers. The live provider is
`statistics.augment_stats.provider` in `public/data/pipeline-status.json`. The
offline Model C tooling (`scripts/aramgg_present.py`) is not a provider and has
no production consumer.

## Disclosure ladder

Three layers: public (`public/data/`, `/api/v1`, plus bounded augment win/pick
rates rendered server-side) < member (server-gated via
`requireActiveEntitlement`) < internal (`data/internal/`, calibration, model,
telemetry, secrets). Enforced by `scripts/export_public_catalog.py` and
`src/lib/__tests__/public-data-boundary.test.ts`. Details: `AGENTS.md`.

## Membership and billing

Membership is live via invite code redemption (entitlement kinds `member`,
`trial`, `overlay_tester`). Stripe checkout, portal, webhook and a 7-day trial
are built but off (`NEXT_PUBLIC_WASFUN_CHECKOUT`); their routes 404 until
enabled. Nothing can currently be purchased.

## Overlay, device auth, telemetry

The optional Tauri 2 overlay (`overlay/`) is compliance-sensitive: no game
automation, hidden-information access, or client injection without explicit
review. Every overlay change is built for Windows and macOS on the Mac
runner (`overlay-builds.yml`; Windows cross-compiled with cargo-xwin, macOS
signed with wasfun's self-signed certificate, PR test builds copied to
`/Users/Shared/wasfun-test-builds/pr-<n>/`, nothing published). Actions →
Release Overlay (`release-overlay.yml`) publishes the Windows installer, the
Microsoft Store package, the macOS update archive and the updater's
`latest.json` to `wasfun.lol-releases`; merged overlay code reaches players only
with the next release.

Device auth: the server half is implemented (`/api/device/code|link|token`,
migration in `supabase/migrations/`); the overlay client is not wired to it
yet (except `/api/device/register`, an anonymous per-install upload token that the
collector uses), so the member coach shows unauthenticated.

Telemetry: the overlay collector sends anonymous, de-identified data to
`/api/telemetry/upload` → R2 + Supabase receipts → drained into the Supabase
match store (`telemetry_matches`, `telemetry_participants`,
`telemetry_round_choices`; `src/lib/telemetry/drain.ts`) → nightly BigQuery load
(`ingest-telemetry.yml`, no-op without its secrets).

## Locales

Registry: `src/i18n/locales.json` (`routing.locales` in `src/i18n/routing.ts`
must match it; every string in every `messages/<locale>.json`, parity enforced
by `i18n-messages.test.ts`). Broader Riot/Data Dragon locale coverage is a gated
plan (`docs/plans/2026-07-02-full-riot-locale-coverage.md`), not started.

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

`CLAUDE.md` (contracts + source-of-truth hierarchy), `AGENTS.md` (agent rules),
`CO_WORKFLOW.md` (handoff packets), `docs/README.md` (lifecycle index of every
doc), and the canonical design baseline above. Handoffs, plans and reviews are
context to verify, not authority.

## License

MIT
