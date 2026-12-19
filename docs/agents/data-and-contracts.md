# Data, statistics and contracts

**Status** — CURRENT STANDING CONTRACT. [AGENTS.md](../../AGENTS.md) keeps the short form.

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
  Riot's notes, CommunityDragon latest or ARAMKit move. Check the latest
  workflow, including the publish step and any open failure issue. A
  successful freshness check alone does not establish a publish.
- For provider order and failure handling use the [lane contract](../pipeline/lane-contract.md#statistics-providers).
  ARAMKit gets first choice. The gap lanes try deduplicated wasfun games
  before AramHex. Each promoted snapshot has one source of rates. The
  separate [pool observations](../pipeline/lane-contract.md#champion-pool-observations)
  can add cards independently of the selected provider.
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
- **Statistics switch.** With `WASFUN_AUGMENT_STATS=off` every page,
  payload and API must withhold augment statistics. Rebuild with that
  setting, start the same build with it and check the served result, e.g.
  `python3 scripts/verify_kill_switch.py --base http://localhost:3000 --expect off`.
  See `src/lib/stats/kill-switch.ts`. This web check cannot verify installed
  desktop apps.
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
- **IndexNow.** [Search eligibility](../operations/site-behavior-loop.md#which-pages-should-appear-in-search)
  determines the sitemap inputs. After the live checks pass, the 23:30
  UTC scheduled run of `verify-live-seo.yml` uses `--all-locales`. It
  sends recently updated guides and patch notes, plus a daily batch of
  up to 2,000 data pages after a structural patch. See `scripts/indexnow_submit.py`.
  The repository variable `WASFUN_INDEXNOW=off` stops submissions.
- Overlay match telemetry: `/api/telemetry/upload` stores each batch in R2 with
  a Supabase receipt, then drains it into Supabase `telemetry_matches` /
  `telemetry_participants` / `telemetry_round_choices` (`src/lib/telemetry/drain.ts`).
  The drain is paused unless `WASFUN_TELEMETRY_DRAIN=1` in `/etc/wasfun/web.env`
  (2026-12-09, Supabase disk IO budget); paused receipts stay
  "stored" and are drained once it is switched back on.
  Supabase keeps only games stored in the last 7 days (owner card
  2026-12-17; `scripts/prune_old_patches.py --keep-days`, daily in
  `bigquery-mirror.yml`); the BigQuery copy keeps every game, and whole-patch
  reads (own-data lane, offer model, champion augment lists, freshness) run
  there through `scripts/match_store.py`. Tools that still read Supabase see
  only those 7 days: `own_stats_readiness.py --sql`, `routes.sql`,
  `augment_builds_snapshot.py`, the member-stats views.
  `scripts/own_stats_readiness.py` says per patch whether these games are
  enough to stand in for ARAMKit (champion and augment gates, pair coverage,
  cross-source check against the promoted ARAMKit feeds); internal only.
- Augment offer odds are an owner test (2026-12-09). The owner requested a
  keep-or-reroll estimate on 2026-12-12. Paid access still needs approval.
  Check the [model inputs](#augment-offer-odds) and
  [desktop display](../handoffs/overlay-current-state.md#owner-preview)
  before describing what players can see.
- Website visitors online: the serving process copies Google Analytics realtime
  counts (30 minutes, 5 minutes, per country; aggregates only) into the single
  Supabase row `site_live` once a minute (`src/lib/vitals/site-live.ts`, started
  by `src/instrumentation.ts`) for the owner's install globe. A failed read
  writes nothing, so a stale `updated_at` means stale numbers.
  `WASFUN_SITE_LIVE=0` in `/etc/wasfun/web.env` stops it.

### Augment offer odds

`scripts/augment_offer_model.py` writes `data/internal/augment-offer-model.json`.
Update Data uses the match store (`--from-db`) when the patch changes or
ARAMKit's champion lists catch up. Exit 3 means too few games for the new
patch. The old model stays in place. Check the model patch against the game
patch before using any estimate. Uploads carry `spellIds` and `champLevel`
after migration `20261210_telemetry_spells_and_screen_level.sql`.

[PR #692](https://github.com/jasonzoidclawd-rgb/wasfun.lol/pull/692)
separates two sources of rarity estimates.

- **Initial offers.** `rarityJointScreens` counts clean games with four
  readable first screens, each showing one rarity before any reroll.
  `src/lib/offer-odds/load.ts` prefers a valid explicit `rarityJoint`, then
  a valid table from at least 500 such games. Otherwise it uses the
  external ARAMKit seed `RARITY_JOINT_V16_23`. Check the input file for
  provenance before attributing the estimate to our players.
- **Picks.** End-of-game sequences (`--picks`, query from `--picks-sql`)
  can supply later transitions in the older `rarityChain`. Rerolls can
  change the final tier. Our script excludes those picks when fitting
  the four-round table from overlay observations.
  See [reroll assumptions](../../GAME_MECHANICS.md#reroll-rarity).

`/admin/offer-odds` is for the vitals owner. With statistics enabled,
`WASFUN_OFFER_ODDS_OVERLAY=1` and a model for the champion,
`src/lib/api/champion-rates.ts` can include `offer` and available
`offer.values` in the overlay response. The local `owner_preview`
setting controls display. The handler does not check an owner or paid
entitlement for this block. Review access and [distribution rights](../operations/monetization-launch.zh-TW.md)
before enabling it or promising exclusivity.

### Stat panel readings

Uploads may carry the contributor's own stat panel as the game reports it on
the Live Client Data API (`activeplayer.championStats`), with the items and
runes held at that moment: `liveStats` on each augment screen and
`contributorFinalStats` on the contributor's row, stored as `live_stats`
after migration `20261219_telemetry_live_stats.sql`. The numbers are the
game's own, so they can settle how stats stack (crit chance cap, crit
damage, conversions). They do not show mitigation or damage amplification.
The overlay keeps whatever numeric keys the game sends: read the keys from
stored rows, never assume a field exists. No reading means no column value,
never a default. `src/lib/mechanics/` holds the evaluator that will consume
them. Owner rule 2026-12-19: the readings, and the engine rules worked out
from them, are internal. They exist to make a damage explanation definitive;
only the written explanation is published. No page, public route or file in
`public/data/` carries the readings or the derived model
(`telemetry-match-store.test.ts`, "no page, route or component reads the
readings").

## Contracts

- `public/data/` is generated: never hand-edit. `scripts/update-data.sh` owns
  the snapshot/restore of curated fields.
- Disclosure ladder: public (`public/data/`, `/api/v1`) < member (server-gated
  via `requireActiveEntitlement`) < internal (`data/internal/`, calibration,
  model, telemetry). Enforced by `export_public_catalog.py` +
  `public-data-boundary.test.ts`. This protects generated public files.
  Server-rendered pages can also show statistics. Check the rendered route,
  the API and the bundle separately. See the current split below.
- Locales: the registry is `src/i18n/locales.json` (read by `src/i18n/locales.ts`
  and `scripts/locale_registry.py`; `routing.locales` must match it,
  `locale-registry.test.ts`). Every user-facing string lives in every
  `messages/<locale>.json` (`i18n-messages.test.ts`). Internal locale-routed
  links use `@/i18n/navigation`, not `next/link`. Display names resolve through
  `src/lib/i18n/localized-name.ts`; a raw `.name`/`.description` render or a
  hardcoded `en_US` in a shared path is a bug ("Localization" below).
- Keep shared scoring logic in `src/lib/scoring/` and `overlay/src/scoring/`
  in sync. `src/lib/__tests__/cross-parity.test.ts` compares kit pools by
  rarity, scores on shared rows and a decision fixture with identical data.
  The divergence budget is zero. Test the [web candidate pool](#champion-pages)
  and installed overlay data separately.
- 26.12 removed augment sets/traits; historical `set` labels never affect
  scoring. Augment `type` = ability / quest / standalone.
- Website presentation follows `docs/design/2026-09-27-prototype-baseline-red-team.md`;
  Champion Overview drift is pinned by `champion-overview-prototype.test.ts`.
- Overlay work is compliance-sensitive: no game automation, hidden-information
  access or client injection without explicit review. The only client write is
  the item-set list (`lcu.rs` `the_only_client_write_is_the_item_set_list`).

## Data Ladder & Anti-Scraping

The [December owner decision](../plans/2026-12-06-monetization-and-tiered-plans.md)
sets the target. Review the actual surfaces before promising an upgrade.

1. **Public / Free.** Sanitized catalogs in `public/data/` and `/api/v1/*`.
   When statistics are enabled, pages can also render rates, grades and
   builds from server data. The champion page still renders `ChampionPickStages`
   and `ChampionAugmentTable` when the feed supports them. See
   `src/app/[locale]/champions/[slug]/champion-detail.tsx`. A member-only
   pool does not make these public tables exclusive.
2. **Member and VIP.** `pickActiveMemberEntitlement` accepts active `member`,
   `vip` and `trial`. `overlay_tester` alone maps to Free. Use
   `requireActiveEntitlement()` on the server. The stats switch is checked
   first on both `private, no-store` depth routes in `src/lib/api/member-depth.ts`.
   - `/api/member/augment-depth/[id]` returns the high-rank comparison,
     pick rounds and combo rows. `/api/member/champion-depth/[slug]` returns
     the high-rank summary and combo rows. These routes overlap facts shown elsewhere.
   - Ad slots are hidden for Member and VIP. Extra Pick controls and other
     web extras have separate flags in `src/lib/plans/flags.ts`. A UI flag
     alone cannot protect member data.
   - The VIP tier travels in the overlay lease. Device linking and exclusive
     desktop features remain incomplete. See the [overlay handoff](../handoffs/overlay-current-state.md#auth).
3. **Internal.** Raw feeds, end-of-game pair counts, model and telemetry
   artifacts, signing keys and service credentials stay out of public
   responses and logs. Only approved projections cross the boundary.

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
- Publisher pushes with `GITHUB_TOKEN` do not start another CI run. The
  publishing job runs the checks pinned by `update-workflow-ordering.test.ts`
  before pushing. Its check list excludes packaging and the separate
  paused-pipeline/model job. Ordinary `main` CI has its own `record-green`
  dependencies in `.github/workflows/ci.yml`.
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

### Public synergy suggestions

[PR #691](https://github.com/jasonzoidclawd-rgb/wasfun.lol/pull/691)
changed the order in `public/data/combos.json`. In
`scripts/export_public_catalog.py`, `build_combo_teaser` starts with
curated S-tier rows and keeps up to three per champion. When the feed marks
augment win rates `champion-specific`, rows with a matching ID, a numeric
rate and positive games come first, ordered by descending rate. Ties and
unmeasured rows preserve generator order. Without eligible rates the
original order stands. Global win rates never rank this list.

Each public row contains only the champion, augment name and tier.
`champion-detail.tsx` resolves the names, removes duplicates and looks up
display statistics separately. Check `scripts/test_export_public_catalog.py`
when the suggestions change. The pool below uses a different rule.

### What counts as a champion's pool

[PR #684](https://github.com/jasonzoidclawd-rgb/wasfun.lol/pull/684)
changed the member Overview and the Pick grid. `observedChampionPool` in
`src/lib/champions/augment-pool.ts` starts with `confirmed_live` catalog
rows. Keep a card if **any** of these holds.

- The provider lists its ID for this champion, regardless of game count.
- The [own-games file](../pipeline/lane-contract.md#champion-pool-observations)
  has a positive count for the champion and slug on an accepted patch.
- A feed exists, the card has an ID and no champion in the feed has that ID.
  This preserves a possible new card without evidence that it was offered.

Without provider rows or an accepted own record for the champion, the helper
returns `null`. Without a feed, only own observations can qualify. A missing
pair is inconclusive. An end-of-game pick gives no offer probability.

| Consumer | What reaches the player |
| --- | --- |
| `/champions/<slug>/pool` | The session-aware, noindex Overview checks entitlement before building the pool. Its counts start at the whole catalog, then filter by lifecycle and evidence. With no pool, rarity totals fall back to the live catalog. |
| `/pick/<slug>` | `src/lib/score/pack.ts` requires a champion in both feed and catalog, adds listed provider IDs to the candidate IDs by rarity, then intersects with graded options. A live card without a grade can appear in Overview and be absent from Pick. No raw observation counts are sent. |
| `/champions/<slug>/plan` | Shares the Pick payload. In champion scope `src/lib/champion-plans/build.ts` drops a card with global stats but no row for this champion, then orders by public criteria. Test this independently when changing the pool. |

`src/lib/decision/evaluate.ts` still uses kit rules. Overlay offer estimates
use a separate model. Neither defines membership in the web pool. Check
`champion-augment-pool.test.ts`, `score-pack.test.ts` and
`scripts/test_own_champion_augments.py` alongside the Plan output.

To check a pool change, run the old and new code on **the same data**.
Compare the Overview's slug set and Pick's graded IDs for every champion.
Compare the ordered Plan IDs separately. Then repeat with the next
publication. In [#684's snapshot](https://github.com/jasonzoidclawd-rgb/wasfun.lol/commit/3e9434072f1bc6ec509e5e382a2f3ed00fb42089),
`reload` (`KeepGoing`) illustrates the difference. It qualified through
the unmeasured fallback but lacked a Pick grade. Calling every retained
card “seen in games” would overstate the evidence.

### Pool copy and access checks

The current `champion.poolStepSeenDetail` in all 13 message files says
unseen cards are dropped. The fallback above is an exception. Also
check `champion.poolConstructionSubtitle`. In the public and gated views
it uses the **whole live public catalog**. For a member with evidence it
uses the retained count from the internal catalog. The source totals can
differ too. `PoolConstructionSection.tsx` shows rarity totals to both
groups. Only the full view shows kept and removed counts and up to six
scored highlights. Do not promise a list of all candidate cards.

When reviewing product copy, distinguish “live cards” from “candidates for
this champion”. Explain the unmeasured fallback and keep the required
placeholders. Check `poolGateDescription` and `poolGateMemberDescription` for the launch
timeline and verify the return route for a signed-out visitor. Changing
the access split requires owner approval.
