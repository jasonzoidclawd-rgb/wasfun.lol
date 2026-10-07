# wasfun.lol — Project Context

wasfun.lol (formerly Mayhem Oracle; surviving technical ids are listed in the
brand guard `src/lib/__tests__/brand-identity.test.ts`). ARAM Mayhem decision
engine: Next.js 16 PWA (App Router, TypeScript, Tailwind v4, next-intl) +
optional Tauri overlay in `overlay/`. $0 architecture: static JSON in
`public/data/`, scheduled GitHub Actions refresh, Vercel deploy-on-push.
"Mayhem" alone is the ARAM Mayhem game mode, not the brand.

## Source of Truth

Highest wins; a lower level never overrides a higher one:

1. Current executable code, generated state, migrations, workflows, tests
2. Explicit current owner decisions not superseded
3. Explicit canonical product/design contracts
4. Dated operational handoffs verified against the current repo
5. Plans, research, reviews, historical handoffs

External platform rules (Riot developer policies, API terms) sit outside this
ladder: no code, owner decision or contract waives them. Re-check policy
before compliance-sensitive work; on a conflict, record it and escalate to the
owner.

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

## Operating Principles

- First principles: inspect current data/behavior before choosing a fix; the
  repo is the source of truth — don't restate what it can tell you.
- Spend tokens on uncertainty and verification, not derivable facts.
- Smallest change that meets an observable success criterion; red test first.
- Compound: leave tags, tests, fresh state, and a one-line handoff behind.

## Durable Facts

- Stats provider: arammayhem.com HTML scrape → `data/internal/augment-stats-feed.json`
  (provenance: `pipeline-status.json` `statistics.source`).
- ARAMGG lane (`scripts/aramgg_client.py`) refuses until a contract is
  confirmed in code; legacy scrape publishes meanwhile. Model C
  (`scripts/aramgg_present.py`) is offline tooling, not a provider.
- Membership is live via invite code (`/membership`). Stripe checkout is built
  but flag-off (`src/lib/billing/config.ts`). `/plans` + VIP are dark
  placeholders (`src/lib/plans/flags.ts`); their fate is an owner decision.
- Device auth: server implemented (`src/app/api/device/`); overlay client half
  not wired.
- Live structural truth = Riot client data via CommunityDragon `latest` (a
  community extraction, not a Riot API); `pbe` is advisory preview only, never
  scoring, pool rules or availability (Riot's API documents no PBE route).
  Mayhem (queue 2400) is private in Match-V5 per Riot DevRel: don't build on
  it (`src/lib/riot`, `scripts/riot` are unwired discovery tools).
- Mayhem membership is inferred (`kiwi_*` stringtable keys +
  `cherry-augments.json`); the explicit `augment-lists.json` KIWI roster is not
  consumed.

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
  Augment win/pick rates across all champions render on public pages (owner
  decision 2026-09-27) via `src/lib/augments/broadcast-stats.ts`, never in
  `public/data/`; synergy stays member-gated. OPEN CONFLICT: Riot's developer
  policy bars displaying augment win rates on any website, app or overlay; add
  no new augment win-rate surface until the owner resolves it
  (`docs/handoffs/riot-api-discovery-report.md`).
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
- Mechanics are patch-scoped evidence (`GAME_MECHANICS.md`); model new Mayhem
  systems only from stable Riot client ids/config, never from leaks or prose.
- Overlay work is compliance-sensitive: no game automation, hidden-information
  access or client injection without explicit review; local client access is
  read-only, visible-information only (no write LCU calls, input simulation,
  memory reads); Riot does not support the LCU for third parties.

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

`npm run update-data` (scheduled 22:00 + 10:00 UTC, `update-data.yml`):
snapshot curated fields → scrape arammayhem + CDragon + DDragon + wiki →
restore → classify (deterministic fallback keeps no-key CI reproducible;
optional Groq/LiteLLM enrichment uses `CLASSIFIER_URL` / `CLASSIFIER_MODEL`) →
breaker validation gate → generate pool rules. Ownership: `flags.lifecycle`
is scraper-owned (live NEW/DELETED badges), `kit_tags` classifier-owned,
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

- `docs/README.md` — docs lifecycle index (status of every doc)
- `AGENTS.md` — agent operating rules · `CO_WORKFLOW.md` — Claude/Codex handoffs
- `GAME_MECHANICS.md` — selection mechanics; patch-specific sections are dated
- `docs/handoffs/current-github-context.md` — dated operational handoff;
  verify against git before trusting
- `docs/handoffs/overlay-current-state.md` — dated overlay operational
  handoff (auth, entitlement, collector, packaging); verify against code
- `docs/plans/riot-api-bigquery-discovery.md` — draft; Match-V5-first premise
  stale for Mayhem; holds the DRAFT KIWI-scout direction
- `docs/handoffs/riot-api-discovery-report.md` — Riot policy / Match-V5 /
  CDragon KIWI evidence (2026-10-07)
- `docs/reviews/2026-07-02-architecture-review.md` — dated 2026-07-02
  findings; re-verify
- `docs/plans/patch-26.12-scoring-engine-rebuild-plan-prompt.md` — historical
  ledger of the 26.12 phase tags (`26.12-phase<N>-complete`)
