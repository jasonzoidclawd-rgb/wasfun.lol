# Data, statistics and contracts

Moved verbatim from the always-on `CLAUDE.md` / `AGENTS.md` on 2026-12-02 so agents read it on demand; `AGENTS.md` keeps the short form. CURRENT STANDING CONTRACT: same authority as before the move.

## Live State

Read it from the source, never from a copy here: data commits come from CI, so
a checked-in snapshot only drifts.

- Game / statistics patch and live provider: `public/data/pipeline-status.json`
  (`structural.patch`, `statistics.patch`, `statistics.augment_stats.provider`)
- Live / known augments: `public/data/augments.json` (live =
  `availability.status == "confirmed_live"`; known = every row)
- Deployed web commit: `https://wasfun.lol/.well-known/wasfun-release.txt`
  (line 1 = commit, line 3 = host)
- Released overlay version: the latest `latest.json` in
  `jasonzoidclawd-rgb/wasfun.lol-releases`; `tauri.conf.json`'s version is only
  a floor (`overlay/scripts/release-plan.mjs`)
- Test count: `npm test` · latest tag: `git describe --tags --abbrev=0`

## Data and Statistics

- `npm run update-data` runs `scripts/update-data.sh` (lanes and their failure
  policy: `docs/pipeline/lane-contract.md`). `update-data.yml` runs once a day at
  22:00 UTC (06:00 Taipei); `patch-watch.yml` starts it early when
  Riot's notes, CommunityDragon latest or ARAMKit move. The workflow runs the
  full test suite before it pushes, so one failing test silently blocks every
  publish: when data looks stale, check the latest Update Data run first.
- Statistics providers, in order: ARAMKit, the gap lanes (only while ARAMKit
  lacks Riot's structural patch): our own games first (`fetch_own_stats.py`,
  owner decision 2026-12-11, `WASFUN_OWN_STATS_LANE=on` in update-data.yml, deduplicated
  by game content, promotes only past its 400-game gate), then AramHex; ARAMGG, then the arammayhem scrape
  (only before any provider has promoted). Whole feeds, never mixed. Each
  lane's rights reading (`rights.basis` in its contract script) is an
  owner-accepted risk, not a licence. Details: lane contract, "Statistics
  providers".
- Tencent's 101 data site (101.qq.com) is an internal cross-check only (owner
  decision 2026-12-09; Tencent's terms forbid reuse): Update Data's
  `scripts/tencent_101_crosscheck.py` compares its champion win rates with
  ARAMKit and its Mayhem balance change log with `champion-mode-balance.json`
  and keeps one `tencent-101-crosscheck` issue. No 101 number goes into
  `public/data`, a page or the overlay. Its augment win rate uses another,
  match-level definition and is not compared.
- A provider's per-champion augment win rate is the champion's own only when
  the feed's `semantics["augments[].winRate"].status` is `"champion-specific"`;
  otherwise it is the global rate and must never be shown as the champion's.
- Kill switch: `WASFUN_AUGMENT_STATS=off` removes every augment statistic from
  pages, payloads and APIs after the next deploy (`src/lib/stats/kill-switch.ts`).
  Every server surface that returns augment statistics must check it; prove it
  with `scripts/verify_kill_switch.py --expect off` against a build.
  `WASFUN_TEAMMATE_SCORES=off` stops the overlay's teammate score lookup;
  `withheld` in `/api/overlay/data` tells overlays from 0.3.8 on to clear tiers
  and win rates (augment stats off) or skip teammate scores. On the Mini both
  live in `/etc/wasfun/web.env`; then force a rebuild with
  `sudo touch /opt/wasfun/state/force && sudo launchctl kickstart system/lol.wasfun.deploy`
  (NEXT_PUBLIC values and prerendered pages are baked in at build time).
- Intel (stage 2 + 3 of the 2026-11-18 intel pipeline): the `intel` lane writes
  `data/internal/undocumented-changes.json` (augment file changes joined with what
  Riot's Mayhem section said; labels the patch page "Riot 公告沒寫") and
  `data/internal/intel-ledger.json` (creator claims + knowledge base §8 + those
  changes, one of the four labels each, derived from sources, never by hand).
  `python3 scripts/intel_ledger.py report` prints the counts and the in-game test queue.
- IndexNow: the 23:30 UTC `verify-live-seo.yml` run, after the live checks pass,
  sends guides and patch notes whose text changed, and data pages only in the
  days after a game patch, at most 2,000 a day (`scripts/indexnow_submit.py`;
  repository variable `WASFUN_INDEXNOW=off` stops it).
- Overlay match telemetry: `/api/telemetry/upload` stores each batch in R2 with
  a Supabase receipt, then drains it into Supabase `telemetry_matches` /
  `telemetry_participants` / `telemetry_round_choices` (`src/lib/telemetry/drain.ts`).
  The drain is paused unless `WASFUN_TELEMETRY_DRAIN=1` in `/etc/wasfun/web.env`
  (2026-12-09, Supabase disk IO budget); paused receipts stay
  "stored" and are drained once it is switched back on.
  `scripts/own_stats_readiness.py` says per patch whether these games are
  enough to stand in for ARAMKit (champion and augment gates, pair coverage,
  cross-source check against the promoted ARAMKit feeds); internal only.
- Augment offer odds (owner test, decision 2026-12-09: owner first, paid
  members once he says it is ready): `scripts/augment_offer_model.py` writes
  `data/internal/augment-offer-model.json`; `/admin/offer-odds` shows it to the
  vitals owner. `/api/overlay/champion-rates` adds an `offer` block only while
  `WASFUN_OFFER_ODDS_OVERLAY=1` in `/etc/wasfun/web.env`, and the overlay shows
  it only with `"owner_preview": true` in its settings.json (no tray switch).
  Uploads carry each player's `spellIds` and each screen's `champLevel` once
  migration `20261210_telemetry_spells_and_screen_level.sql` is applied.
  Rarity transitions between rounds come from end-of-game pick sequences
  (`--picks`, query from `--picks-sql`); round 1 stays on OCR first screens.
  Update Data rebuilds the model from the match store (`--from-db`) when the
  game patch moves or ARAMKit's champion lists catch up; too few new-patch
  games is a gap (exit 3, old model kept, the panel hides on the new patch).
  The same owner panel shows combo outs (`overlay/src/model/comboOdds.ts`):
  the chance the rounds left still offer the partner of a pair from the
  champion's pair list. A reroll's rarity follows `rerollRarity` (counted on
  overlay screens; it changes about one time in twenty). Owner decision
  2026-12-12 (card 「做完整期望勝率判定」, Riot overlay win-rate policy named on
  the card): the pick screen also gets a keep-or-reroll verdict in expected
  win rate (`overlay/src/model/rerollEv.ts`, empirical-Bayes shrunk rates,
  burn cost of a listed partner), from `offer.values` (every row's rate and
  games), which the site sends only inside the owner `offer` block.
- Website visitors online: the serving process copies Google Analytics realtime
  counts (30 minutes, 5 minutes, per country; aggregates only) into the single
  Supabase row `site_live` once a minute (`src/lib/vitals/site-live.ts`, started
  by `src/instrumentation.ts`) for the owner's install globe. A failed read
  writes nothing, so a stale `updated_at` means stale numbers.
  `WASFUN_SITE_LIVE=0` in `/etc/wasfun/web.env` stops it.

## Contracts

- `public/data/` is generated: never hand-edit. `scripts/update-data.sh` owns
  the snapshot/restore of curated fields.
- Disclosure ladder: public (`public/data/`, `/api/v1`) < member (server-gated
  via `requireActiveEntitlement`) < internal (`data/internal/`, calibration,
  model, telemetry). Enforced by `export_public_catalog.py` +
  `public-data-boundary.test.ts`. Augment win/pick rates across all champions
  render on public pages (owner decision 2026-09-27) via
  `src/lib/augments/broadcast-stats.ts`, never in `public/data/`; synergy stays
  member-gated. A champion's own augment win rates by pick, its full augment
  table and the provider's champion profile are public on champion pages
  (owner decision 2026-10-13; `src/lib/augments/pick-stages.ts`,
  `src/lib/champions/champion-stats-detail.ts`). Details: "Data
  Ladder" below.
- Locales: the registry is `src/i18n/locales.json` (read by `src/i18n/locales.ts`
  and `scripts/locale_registry.py`; `routing.locales` must match it,
  `locale-registry.test.ts`). Every user-facing string lives in every
  `messages/<locale>.json` (`i18n-messages.test.ts`). Internal locale-routed
  links use `@/i18n/navigation`, not `next/link`. Display names resolve through
  `src/lib/i18n/localized-name.ts`; a raw `.name`/`.description` render or a
  hardcoded `en_US` in a shared path is a bug ("Localization" below).
- Web ↔ overlay scoring parity: the cross-parity suite at budget 0 is the
  contract (`src/lib/__tests__/cross-parity.test.ts`). The scoring twins in
  `src/lib/scoring/` and `overlay/src/scoring/` differ only by their types
  import path: edit both sides together.
- 26.12 removed augment sets/traits; historical `set` labels never affect
  scoring. Augment `type` = ability / quest / standalone.
- Website presentation follows `docs/design/2026-09-27-prototype-baseline-red-team.md`;
  Champion Overview drift is pinned by `champion-overview-prototype.test.ts`.
- Overlay work is compliance-sensitive: no game automation, hidden-information
  access or client injection without explicit review. The only client write is
  the item-set list (`lcu.rs` `the_only_client_write_is_the_item_set_list`).

## Data Ladder & Anti-Scraping

Three disclosure layers, enforced at generation time
(`scripts/export_public_catalog.py`) and by
`src/lib/__tests__/public-data-boundary.test.ts`:

1. **Public/free:** sanitized catalogs in `public/data/` and `/api/v1/*`,
   readable summaries, global augment/champion tiers and win rates, top-3
   champion core builds, and an S-tier combo teaser (at most 3 per champion,
   name and tier only). Useful and search-friendly, never enough to cheaply
   rebuild the member product.
2. **Member & VIP (`docs/plans/2026-12-06-monetization-and-tiered-plans.md`):**
   - **Member** (`kind in ('member', 'vip', 'trial')`): ad-free site plus
     server-gated web depth — full combos including `A`/`B`/`C` traps, high-rank
     bracket splits, pick-round win-rate curves, full champion × augment tables,
     Pick multi-round logger / reroll odds / Pandora's Box grading, Following,
     and match history. Gate with `requireActiveEntitlement()` on the server;
     hiding UI is not a gate. A trial is a bounded lease, never a durable
     entitlement.
   - **VIP** (`kind = 'vip'`): everything in Member plus the full `wasfun.app`
     desktop overlay lease on linked devices (live LCU tracking, reroll odds
     engine, build-order / item-set sync, teammate contribution, layout
     controls).
3. **Internal:** `data/internal/`, calibration, model and telemetry artifacts,
   signing keys, R2/BigQuery credentials. Never in browsers, static payloads or
   logs.

Never add internal fields to public exports, loosen a forbidden-key list, serve
member depth from client-reachable static files, weaken entitlement or consent
gates, or overstate confidence or freshness. A new public field is a ladder
decision: update the boundary test in the same change, and ask the owner if it
moves value down the ladder.

## Localization Is Data Architecture

Locale bugs are data-structure bugs first. Canonical ids (slugs, item ids) stay
language-agnostic; display strings resolve per locale through
`src/lib/i18n/localized-name.ts` (suffix fields `name_zh_TW`, …, filled by
`scripts/enrich_locale_names.py` and the augment pipeline).

- Every rendered name or description goes through the resolver. A raw `.name` /
  `.description` / `.wikiDescription` render is an English-persistence bug
  unless the string is verifiably locale-neutral.
- English fallback happens only inside the resolver, never through a hardcoded
  `en`/`en_US` in shared data paths, cache keys, static generation, API
  responses or hydration.
- Content cached or generated per patch is also keyed by locale when it depends
  on the locale.
- The locale list lives only in `src/i18n/locales.json`; add no other
  hardcoded lists. Adding or removing a language is an owner decision.

## Update Pipeline Is Product Infrastructure

`scripts/update-data.sh` and `update-data.yml` are a reliability boundary:
publishing broken, stale, partial or locale-degraded data breaks the product
even when app tests are green.

- Patch detection stays explicit and tested (`public/data/meta.json` patch and
  `scripts/check_data_freshness.py`); any freshness shown to users must trace
  to that metadata. Hardcoded patch numbers in workflows or scripts are bugs.
- Validation gates run before publish; never bypass one to quick-fix a page.
  Promotion is the git commit: never commit partial regeneration output, and
  curated fields flow only through the snapshot/restore steps.
- Locale enrichment (step 10b) is required; a refresh that drops localized
  fields is a regression even if English pages look fine.
- A workflow's `GITHUB_TOKEN` push starts no workflows, yet the Mini ships every
  `main` push. So every workflow that can push runs all of `ci.yml` plus the
  data-relevant `overlay-builds.yml` checks itself, in the pushing job, before
  the push (`update-workflow-ordering.test.ts`).
- `main` has no branch protection (unavailable on this private repo's plan).
  Change it only by merging a PR with green CI; publishers push fast-forward
  only; keep the default workflow token read-only. Enabling protection is an
  owner decision.

## Champion Pages

`src/components/champions/ChampionOverview.tsx` is the canonical Overview and
`champion-overview-prototype.test.ts` its drift guard. Don't bring back the
legacy `ChampionHub`, fold the Overview into a generic drawer, or special-case
named champions. Champion IA changes need an owner decision and a matching
contract-test update.
