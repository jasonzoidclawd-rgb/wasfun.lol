# wasfun.lol — Project Context

wasfun.lol (formerly Mayhem Oracle; surviving technical ids are listed in the
brand guard `src/lib/__tests__/brand-identity.test.ts`). ARAM Mayhem decision
engine: Next.js 16 PWA (App Router, TypeScript, Tailwind v4, next-intl) +
optional Tauri overlay in `overlay/`. $0 architecture: static JSON in
`public/data/`, scheduled GitHub Actions refresh, self-hosted deploy from `main` (Mac mini behind
a Cloudflare Tunnel; `deploy/mac-mini/`, `docs/operations/mac-mini-hosting.md`).
"Mayhem" alone is the ARAM Mayhem game mode, not the brand.

## Source of Truth

Highest wins; a lower level never overrides a higher one:

1. Current executable code, generated state, migrations, workflows, tests
2. Explicit current owner decisions not superseded
3. Explicit canonical product/design contracts
4. Dated operational handoffs verified against the current repo
5. Plans, research, reviews, historical handoffs

Production is not the spec (a canonical design can be ahead of it). A filename
("current", "ready", "baseline") grants no authority. Docs lifecycle index:
`docs/README.md`.

## Live State

Read it from the source, never from a copy here: data commits come from CI,
so a checked-in snapshot only drifts.

- Game / statistics patch: `public/data/pipeline-status.json`
  (`structural.patch`, `statistics.patch`, `statistics.source`)
- Live / known augments: `public/data/augments.json` (live =
  `availability.status == "confirmed_live"`; known = every row)
- Test count: `npm test` · latest tag: `git describe --tags --abbrev=0`
- Live web commit: `https://wasfun.lol/.well-known/wasfun-release.txt`
  (line 1 = deployed commit, line 3 = host)
- Released overlay version: the latest release's `latest.json` in
  `jasonzoidclawd-rgb/wasfun.lol-releases`; `tauri.conf.json`'s version is only a
  floor (`overlay/scripts/release-plan.mjs`)

## Hosting, CI, Releases

- Production runs on the Mac mini (`deploy/mac-mini/`, runbook
  `docs/operations/mac-mini-hosting.md`): a launchd loop checks `main` every 5
  minutes and rebuilds only when a web path changed. Vercel is not used (account
  blocked 2026-11-07). Cloudflare caches only locale-prefixed pages, never RSC
  payloads or unprefixed English paths (rule text in `docs/operations/oracle-cloud.md`).
- Every workflow runs on self-hosted runners on the same Mini
  (`[self-hosted, macOS, wasfun-ci]`, user `ci`; `docs/operations/mac-ci-runner.md`).
  The Actions budget is spent: never move a job to GitHub-hosted runners. Mini
  off = jobs queue, nothing refreshes or deploys.
- Overlay changes target Windows and macOS together. `overlay-builds.yml` builds
  both on the Mini (Windows cross-compiled with cargo-xwin) and copies PR test
  builds to `/Users/Shared/wasfun-test-builds/pr-<n>/`. Players get merged overlay
  code only from the next Actions → Release Overlay run (`release-overlay.yml`).
- PRs open as drafts (the owner presses Ready). Stage explicit paths, never
  `git add -A`.

## Operating Principles

- First principles: inspect current data/behavior before choosing a fix; the
  repo is the source of truth — don't restate what it can tell you.
- Spend tokens on uncertainty and verification, not derivable facts.
- Smallest change that meets an observable success criterion; red test first.
- Compound: leave tags, tests, fresh state, and a one-line handoff behind.

## Durable Facts

- Provider precedence: the ARAMKit lane runs first, the AramHex gap lane only while
  ARAMKit has no release for Riot's structural patch, then ARAMGG, then the
  arammayhem scrape as the pre-promotion fallback (`scripts/update-data.sh`); the
  live provider is `public/data/pipeline-status.json` `statistics.augment_stats.provider`.
  ARAMGG lane: developer API (`scripts/fetch_aramgg_stats.py`,
  lane on in `update-data.yml` since 2026-10-07) → `data/internal/augment-stats-feed.json`
  and `champion-build-feed.json`; provenance in `pipeline-status.json`
  `statistics.augment_stats.provider`. Until a production provider (ARAMKit,
  AramHex or ARAMGG) has promoted, a failed refresh falls back to the arammayhem.com
  scrape (whole feeds, never mixed); after that the legacy lane never replaces them. arammayhem retires after
  two clean ARAMGG patches and the Data Dragon roster/price swap (owner decision 17B).
  Once ARAMGG is promoted, step 18b (`scripts/champion_catalog_provider.py`) switches
  the whole champion catalog (WR, PR, tier 1-5 → S+..C, rank), augment `win_rate`
  and `meta.json` to it (owner decision 2026-10-07, full switch); grades then use a
  pair-games volume lower bound. The roster still comes from the arammayhem scrape. The ARAMGG rights reading (`rights.basis`) is the owner's
  accepted-risk interpretation, not a licence: no raw or bulk ARAMGG data, no API
  resale through membership. Model C (`scripts/aramgg_present.py`) is offline
  tooling, not a provider.
- ARAMKit lane (owner decision "Switch now", 2026-10-13; an owner-accepted
  terms risk, not a licence: `scripts/aramkit_contract.py` `rights.basis`):
  `scripts/fetch_aramkit_stats.py` (`WASFUN_ARAMKIT_LANE`) runs before ARAMGG
  in `update-data.sh` and reads ARAMKit's public files once per release (its
  patch names are client versions: 16.x = Riot's 26.x, major + 10). Once
  ARAMKit has promoted, ARAMGG is not called and step 18b follows ARAMKit;
  providers are never mixed. Its build feed carries per-pick rows
  (`augments[].stages`) and, for each champion's most played augments, the builds of
  games that held them (`builds.augmentBuilds`, read once per release from
  `champion-details/<id>-single-augments.json`; owner decision 2026-11-13). Evidence: `docs/research/2026-10-13-aramkit-lane.md`.
- AramHex gap lane (owner decision "Gap filler, ship now", 2026-11-06; an
  owner-accepted CC BY-NC licence risk, not a licence: `scripts/aramhex_contract.py`
  `rights.basis`): `scripts/fetch_aramhex_stats.py` (`WASFUN_ARAMHEX_LANE`) promotes
  AramHex's whole feeds only while ARAMKit has no release for Riot's structural
  patch (the ARAMKit lane exits 4); ARAMKit takes them back once it publishes that
  patch. AramHex has no item builds, stages or tiers: tiers are cut from its rank
  (`aramhex_normalize.TIER_SHARES`), and champion pages show no builds meanwhile.
- Membership is live via invite code (`/account`; `/membership` redirects there). Stripe checkout is built
  but flag-off (`src/lib/billing/config.ts`). `/plans` + VIP are dark
  placeholders (`src/lib/plans/flags.ts`); their fate is an owner decision.
- Device auth: server implemented (`src/app/api/device/`); overlay client half
  not wired, except `/api/device/register` (an anonymous per-install upload
  token), which `overlay/src-tauri/src/collector.rs` calls.
- Overlay match telemetry: `/api/telemetry/upload` stores each batch in R2 with a
  Supabase receipt, then drains it into Supabase `telemetry_matches` /
  `telemetry_participants` / `telemetry_round_choices` (`src/lib/telemetry/drain.ts`);
  `ingest-telemetry.yml` loads BigQuery nightly (no-op without its secrets).

## Contracts

- Locales: the registry is `src/i18n/locales.json` (read by `src/i18n/locales.ts`
  and `scripts/locale_registry.py`; `routing.locales` in `src/i18n/routing.ts`
  must match it, pinned by `locale-registry.test.ts`). Every user-facing string
  lives in every `messages/<locale>.json` (key parity over `routing.locales` is
  enforced by `i18n-messages.test.ts`). Internal locale-routed
  links use `@/i18n/navigation`, not `next/link`.
- 26.12 removed augment sets/traits. Historical `set` labels never affect
  scoring. Augment classes: `type` = ability / quest / standalone.
- Web ↔ overlay scoring parity: the cross-parity suite at budget 0 IS the
  contract (`src/lib/__tests__/cross-parity.test.ts`). Scoring twins in
  `src/lib/scoring/` and `overlay/src/scoring/` differ only by their types
  import path — edit both sides together.
- `public/data/` is generated — never hand-edit. `scripts/update-data.sh`
  owns the snapshot/restore of curated fields.
- Disclosure ladder: public (`public/data/`, `/api/v1`) < member (server-gated
  via `requireActiveEntitlement`) < internal (`data/internal/`, calibration/
  model/telemetry). Enforced by `export_public_catalog.py` +
  `public-data-boundary.test.ts`; see AGENTS.md "Data Ladder & Anti-Scraping".
  Augment win/pick rates across all champions render on public pages
  (owner decision 2026-09-27) via `src/lib/augments/broadcast-stats.ts`,
  never in `public/data/`; synergy stays member-gated. A champion's own
  augment win rates by pick (`augments[].stages`) are public on champion pages
  (owner decision 2026-10-13, `src/lib/augments/pick-stages.ts`); so are its full
  augment table and the provider's champion profile (`src/lib/champions/champion-stats-detail.ts`).
- Augment wiki text per language: curated `data/augment-wiki-translations/<code>.json`,
  each entry bound to a hash of the English wiki text and number-checked
  (`scripts/augment_wiki_translations.py`: `status`, `check-draft`, `import-draft`).
  The export writes `public/data/augment-wiki-text.json` (not `augments.json`,
  which the browser's search fetches) with current entries only; a wiki change
  drops an augment back to Riot's card text until re-translated.
- Localization is data architecture: language-agnostic slugs/ids, per-locale
  display fields resolved through `src/lib/i18n/localized-name.ts`. Raw
  `.name`/`.description` renders and hardcoded `en_US` in shared paths are
  bugs (AGENTS.md "Localization Is Data Architecture").
- The update pipeline is product infrastructure: stale/partial/broken publishes
  are product outages, and freshness claims must trace to `meta.json`
  (AGENTS.md "Update Pipeline Is Product Infrastructure").
- Website presentation/IA follows the canonical prototype contract in
  `docs/design/2026-09-27-prototype-baseline-red-team.md`; production UI is
  not a substitute source of truth. Champion Overview drift is additionally
  pinned by `src/lib/__tests__/champion-overview-prototype.test.ts`.
- Overlay work is compliance-sensitive: no game automation, hidden-information
  access, or client injection without explicit review.

## Published Claims

- Guides (`src/content/guides/`) follow GUIDE_RULES (`src/lib/guides/catalog.ts`,
  pinned by `guides.test.ts`): only facts sourced from Riot's text, the data feeds
  or a watched clip; what can't be sourced is left out, not hedged; never mention
  the owner, the pipeline or how the text was checked.
- Buff/nerf and number-change claims come from diffing CommunityDragon raw values
  and formulas (`docs/operations/patch-day-checklist.zh-TW.md` step 2a), never left
  unverified.
- An augment's patch label is the patch it went live in; never write "removed"
  unless Riot's notes list it.
- Rendered rates go through `formatDecimal` (`src/lib/i18n/format-decimal.ts`),
  never `toFixed`, so each language gets its own decimal mark.

## Verification

```bash
npm test
npx eslint src scripts
npm run build
(cd overlay && npm run build)
```

(Bare `npm run lint` also crawls `.worktrees/*/.next` noise — scope it.)
Rust changes additionally need a release build plus a binary timestamp check;
`cargo check` alone is insufficient:

```bash
cd overlay && npx tauri build 2>&1 | tail -5
stat -f "%Sm %N" src-tauri/target/release/wasfun-overlay
```

rtk caveat: when command output is verification evidence, use absolute tool
paths (`/usr/bin/diff`, `/usr/bin/grep`, `/usr/bin/wc`) — the rtk shell hook
has returned wrong results for bare `diff` / `ls` / `find`.

## Data Pipeline

`npm run update-data` (scheduled 22:00 + 10:00 UTC = 06:00 / 18:00 Taipei,
`update-data.yml`; `patch-watch.yml`
also starts it within the hour when Riot's notes or CDragon latest move,
and within about three hours of a new ARAMKit statistics release):
snapshot curated fields → scrape arammayhem + CDragon + DDragon + wiki →
restore → classify (deterministic fallback keeps no-key CI reproducible;
optional Groq/LiteLLM enrichment uses `CLASSIFIER_URL` / `CLASSIFIER_MODEL`) →
breaker validation gate → generate pool rules. Ownership: `flags.lifecycle`
is scraper-owned (live NEW/DELETED badges), `kit_tags` classifier-owned,
system breakers a curated list enforced in three places (classifier,
update-data step gate, data-integrity test). The workflow runs the full test
suite before it pushes, so one failing test silently blocks every publish: when
data looks stale, check the latest Update Data run first.

IndexNow: the 23:30 UTC `verify-live-seo.yml` run, after the live checks pass,
sends only sitemap URLs whose `lastmod` moved (`scripts/indexnow_submit.py`;
repository variable `WASFUN_INDEXNOW=off` stops it).

v3 statistics (internal only, optional lane `statistics-v3` in
`scripts/update-data.sh`): `augment-stats-feed.json` (global win + pick
rate), `champion-build-feed.json` (per-champion rows), `changed-augments.json`,
`augment-kit-tags.json`, `stats-snapshots/`, gated by
`scripts/validate_stats_feeds.py`. Provider per-champion augment win rates are
a champion's own only when the feed's `semantics["augments[].winRate"].status`
is `"champion-specific"` (the code gates on it); otherwise they are copies of
the global rate and must never be presented as a champion's own. Results: `docs/research/2026-09-24-statistics-feeds-phase0-results.md`.

Patch-notes text per language: CDragon snapshots are English only, so optional
lane `patch-text-locales` (`scripts/patch_text_locales.py`, step 13c) reads each
changed item description from Data Dragon and each changed augment tooltip from
CDragon's string tables into `data/internal/patch-text-locales.json`. A language
gets a pair only when its numbers match the English change; otherwise the page
folds the English text behind a label (`src/lib/patch-notes/locale-text.ts`).

Kill switch: `WASFUN_AUGMENT_STATS=off` removes every augment statistic from
pages, payloads and APIs after the next deploy (`src/lib/stats/kill-switch.ts`).
Every server surface that returns augment statistics must check it; prove it
with `scripts/verify_kill_switch.py --expect off` against a build. `WASFUN_TEAMMATE_SCORES=off` (same env file) stops the overlay's
teammate score lookup; `withheld` in `/api/overlay/data` tells overlays from
0.3.8 on to clear tiers and win rates (augment stats off) or skip teammate scores. On the Mac
mini the variable lives in `/etc/wasfun/web.env`; after editing it, force a
rebuild with `sudo touch /opt/wasfun/state/force && sudo launchctl kickstart system/lol.wasfun.deploy`
(NEXT_PUBLIC values and prerendered pages are baked in at build time).

## Pointers

- `docs/README.md` — docs lifecycle index (status of every doc)
- `AGENTS.md` — agent operating rules · `CO_WORKFLOW.md` — Claude/Codex handoffs
- `GAME_MECHANICS.md` — selection mechanics; patch-specific sections are dated
- `docs/operations/patch-day-checklist.zh-TW.md` — per-patch checklist (automatic vs owner steps)
- `.claude/skills/` — repo skills (slice-contract, test-league-augment-overlay); tracked since 2026-11-10
- `docs/handoffs/overlay-current-state.md` — dated overlay operational
  handoff (auth, entitlement, collector, packaging); verify against code
- Dated or historical context (GitHub snapshot 2026-10-05, 2026-07-02 architecture
  review, Riot API / BigQuery plan, 26.12 phase-tag ledger): find it through
  `docs/README.md`; it never overrides the repo.
