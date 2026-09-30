# wasfun.lol — Project Context

ARAM Mayhem decision engine: Next.js 16 PWA (App Router, TypeScript, Tailwind
v4, next-intl) + optional Tauri overlay in `overlay/`. $0 architecture: static
JSON in `public/data/`, daily GitHub Actions scrape, Vercel deploy-on-push.

## Live State

Read it from the source, never from a copy here: data commits come from CI,
so a checked-in snapshot only drifts.

- Game / statistics patch: `public/data/pipeline-status.json`
  (`structural.patch`, `statistics.patch`)
- Live / known augments: `public/data/augments.json` (live =
  `availability.status == "confirmed_live"`; known = every row)
- Test count: `npm test` · latest tag: `git describe --tags --abbrev=0`

## Operating Principles

- First principles: inspect current data/behavior before choosing a fix; the
  repo is the source of truth — don't restate what it can tell you.
- Spend tokens on uncertainty and verification, not derivable facts.
- Smallest change that meets an observable success criterion; red test first.
- Compound: leave tags, tests, fresh state, and a one-line handoff behind.

## Contracts

- Locales en / zh-TW / zh-CN / ja / ko: every user-facing string lives in all
  five `messages/*.json` (key parity is test-enforced). Internal locale-routed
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
  never in `public/data/`; synergy stays member-gated.
- Localization is data architecture: language-agnostic slugs/ids, per-locale
  display fields resolved through `src/lib/i18n/localized-name.ts`. Raw
  `.name`/`.description` renders and hardcoded `en_US` in shared paths are
  bugs (AGENTS.md "Localization Is Data Architecture").
- The update pipeline is product infrastructure: stale/partial/broken publishes
  are product outages, and freshness claims must trace to `meta.json`
  (AGENTS.md "Update Pipeline Is Product Infrastructure").
- Overlay work is compliance-sensitive: no game automation, hidden-information
  access, or client injection without explicit review.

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
stat -f "%Sm %N" src-tauri/target/release/mayhem-oracle-overlay
```

rtk caveat: when command output is verification evidence, use absolute tool
paths (`/usr/bin/diff`, `/usr/bin/grep`, `/usr/bin/wc`) — the rtk shell hook
has returned wrong results for bare `diff` / `ls` / `find`.

## Data Pipeline

`npm run update-data` (daily cron 22:00 UTC): snapshot curated fields → scrape
arammayhem + CDragon + DDragon + wiki → restore → classify (deterministic
fallback keeps no-key CI reproducible; optional Groq/LiteLLM enrichment uses
`CLASSIFIER_URL` / `CLASSIFIER_MODEL`) → breaker validation gate → generate
pool rules. Ownership: `flags.lifecycle` is
scraper-owned (live NEW/DELETED badges), `kit_tags` classifier-owned,
system breakers a curated list enforced in three places (classifier,
update-data step gate, data-integrity test).

v3 statistics (internal only, optional lane `statistics-v3` in
`scripts/update-data.sh`): `augment-stats-feed.json` (global win + pick
rate), `champion-build-feed.json` (per-champion rows), `changed-augments.json`,
`augment-kit-tags.json`, `stats-snapshots/`, gated by
`scripts/validate_stats_feeds.py`. Provider per-champion augment win rates are
copies of the global rate (`semantics` in the feed); never present them as a
champion's own. Results: `docs/research/2026-09-24-statistics-feeds-phase0-results.md`.

Kill switch: `WASFUN_AUGMENT_STATS=off` removes every augment statistic from
pages, payloads and APIs after the next deploy (`src/lib/stats/kill-switch.ts`).
Every server surface that returns augment statistics must check it; prove it
with `scripts/verify_kill_switch.py --expect off` against a build.

## Pointers

- `AGENTS.md` — agent operating rules · `CO_WORKFLOW.md` — Claude/Codex handoffs
- `GAME_MECHANICS.md` — selection mechanics, 26.12 changes, live-gate checklist
- `docs/handoffs/current-github-context.md` — recent PR/merge state to verify
  before assuming what is already on `main`.
- `docs/handoffs/overlay-current-state.md` — overlay consent/focus, collector,
  member coach, and device-auth findings.
- `docs/plans/riot-api-bigquery-discovery.md` — Riot API + BigQuery discovery
  roadmap and compliance boundaries.
- `docs/reviews/2026-07-02-architecture-review.md` — full-repo review:
  blocking findings (update-publish test gate, canonicals, telemetry patch
  stamp, English-persistence root causes) and product-owner questions.
- 26.12 rebuild ledger: phase tags `26.12-phase<N>-complete`, prompt at
  `docs/plans/patch-26.12-scoring-engine-rebuild-plan-prompt.md`
- `docs/research/2026-09-30-aramgg-real-data-findings.md` — read before any
  ARAMGG work: the real full ingest (release 16.19.1, staged on
  `test/aramgg-full-proof-20260929`), why paid runs go through Actions (the
  cloud-environment key is rejected), credit and freshness deadlines, the pair
  win-rate provenance the feed mislabels (client uploads, not Tencent CN), and the
  15 tests that go red when the feeds are promoted. Run prompt:
  `docs/plans/2026-09-30-aramgg-pr77-production-proof-run-prompt.md`.
- `docs/research/2026-09-30-aramgg-tiers-and-own-data-report.md` — owner chose
  ARAMGG's tiers as the grade path (2026-09-30): what a tier is (a rank bucket,
  T1 ≠ S), what it is worth in points, and how to build our own data from the
  counts underneath it (phased plan, guardrails, ladder). Not yet implemented.
