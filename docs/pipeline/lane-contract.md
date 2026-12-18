# Data pipeline lane contract

Status: **active** · Introduced: 2026-09-10 (stabilization slice)

`scripts/update-data.sh` runs acquisition lanes in dependency order. Before this
contract existed the script was a flat `set -e` sequence, so *any* lane failure
discarded every lane that had already succeeded. A CommunityDragon shape change
in an advisory lane therefore stopped all publishing from 2026-07-12 to
2026-09-10 — 59 days — while lanes 1–11 succeeded and were thrown away daily.

Two rules follow from that:

1. **Isolation is between lanes, never inside one.** Each lane still promotes
   atomically (`promote_branch` acquires everything, validates, then writes).
   Partial promotion within a lane remains forbidden.
2. **A lane may only fail the run if its output is required for catalog
   coherence.** Everything else degrades and is reported.

## Clocks

Two clocks run independently and are never reconciled into a single "current
patch" number:

| Clock | Authority | Cadence | Lane |
|---|---|---|---|
| structural | Riot patch notes → CommunityDragon | per patch / hotfix | `riot-patch-metadata`, `cdragon-live` |
| statistics | the promoted provider (ARAMKit first; `statistics.augment_stats.provider` in `pipeline-status.json`) | per provider release, lags the live game | `statistics-v3`, then step 18b |

Statistics trailing the structural clock by a patch is the **normal** steady
state, not an error. `check_data_freshness.py` asks the promoted provider for
its newest release (never another site) and reports one patch behind as
`statistics_recently_behind`, exit 0. It exits 2 on `structural_stale` (our
catalog behind Riot's live patch), 3 on `statistics_stale` (more than one patch
behind the provider or the game, or an observation past its age bound) and 1 on
`unknown` (a clock it could not read). It runs after the publish step, so none
of these blocks publishing.

## Lanes

| Lane | Inputs | Outputs | Atomicity group | Failure policy | Promotion policy |
|---|---|---|---|---|---|
| augment-base-catalog (2) | CDragon cherry-augments, stringtable | `augment-base-catalog.json` | catalog | **required** — explicit abort, keeps committed artifacts | all-or-nothing |
| augment-identity (3) | base catalog, wiki, tencent, statistics | `augment-identity-map.json` + reports | catalog | required | all-or-nothing |
| augment-wiki-feed (4) | LoL Wiki | `augment-wiki-feed.json` + reports | catalog | **optional** — one availability signal among several; a wiki outage keeps the committed feed (2026-11-10) | all-or-nothing |
| tencent-feed (5) | Tencent notes | `augment-tencent-feed.json` | catalog | required | all-or-nothing |
| **statistics (6)** | arammayhem.com | roster, legacy `champions.json` (tier/WR/PR), `augment-winrate-feed.json`, `combos.json`, `meta.json` | statistics | **optional** — different clock | previous snapshot retained on failure |
| base-stats (7) | Data Dragon | champion identities, base stats | catalog | required | all-or-nothing |
| cdragon-entities (8) | CDragon | `abilities.json`, `items.json` | catalog | required | all-or-nothing |
| ability-stats-enrich (9) | CDragon ability stats | `abilities.json` (enrich) | enrichment | **optional**; a champion that fails marks it degraded | previous values retained per ability (`carry_enrichment.py` after step 10) |
| item-passive-enrich (10) | LoL Wiki | `items.json` (enrich) | enrichment | **optional** | previous values retained per item (`carry_enrichment.py` after step 10) |
| locale-name-enrich (10b) | Data Dragon | localized names | catalog | **required** — step 8 rebuilds abilities/items English-only, so previous values are NOT retained | run aborts; nothing published |
| **riot-patch-metadata (11)** | leagueoflegends.com patch notes | `patch-metadata.json` | structural | **required** — labels the catalog | all-or-nothing |
| **cdragon-live (12)** | CDragon `latest` | `cdragon-*-latest.json`, `patch-events.json`, `champion-spell-numbers.json`, `augment-spell-calculations.json` (bin spell numbers and formula trees incl. passives; never diffed) | structural | **required** | atomic per branch |
| pbe-preview (13) | CDragon `pbe` | `cdragon-*-pbe.json`, `pbe-preview.json` | preview | **optional** — advisory only | atomic per branch |
| tombstones (14) | patch notes | resolver input | catalog | required | all-or-nothing |
| assemble (15) | all catalog lanes | `augments.json` + `counts.availability` | catalog | required | all-or-nothing |
| classify (16–17) | assembled catalog | `kit_tags`, breaker gate | catalog | required (already `--allow-partial` internally) | all-or-nothing |
| pool-rules (17b) | catalog + events | `pool-rules.json` | catalog | required | all-or-nothing |
| combos (17c) | catalog | `combos.json` | catalog | required | all-or-nothing |
| **statistics-v3 (18)** | ARAMKit, with wasfun then AramHex for a patch gap. See [provider fallback](#statistics-providers) for retry, ARAMGG and legacy cases. | `augment-stats-feed.json`, `champion-build-feed.json`, `changed-augments.json`, `augment-kit-tags.json`, `stats-snapshots/` | statistics | **optional** — every file restored on any failure; whole feeds, providers never mixed | all-or-nothing |
| aramkit-extras | ARAMKit bracket data | `aramkit-extras.json` | enrichment | optional | separate from statistics promotion |
| intel (18a) | `patch-events.json`, Riot's Mayhem section (`changed_augments.py`), `patch-metadata.json`, `data/creators/claims.json`, knowledge base §8 | `undocumented-changes.json` (file changes Riot's notes left out), `intel-ledger.json` (every claim with source, first seen, patch, one of the four verification labels) | intel | **optional** — previous files stay; the patch page then shows no "not in Riot's notes" labels | all-or-nothing per file |
| champion catalog (18b) | the promoted feeds | `champions.json` (WR/PR/tier/rank), augment `win_rate`, `meta.json` | statistics | no-op on arammayhem feeds | follows the provider as a whole |
| status (18) | lane results | `pipeline-status.json` | — | always runs | — |
| export (19) | internal catalog | `public/data/*` | publish | required | all-or-nothing |
| roster-coverage (20) | Data Dragon | gate only | publish | required | — |

### Why `statistics` is optional but `cdragon-live` is required

Catalog assembly tolerates missing win rates. An optional statistics failure
can retain an older snapshot while the structural patch moves ahead. Report
the actual observation date and any degraded lanes.

`cdragon-live` writes the structural snapshots that the assembled catalog and
its availability verdicts are derived from. Publishing a catalog without it
would mean publishing augment availability for a patch we did not observe.

### Games on the current patch release a stale removed tombstone

`assemble_augments.py` reads the statistics provider's last published
`augment-stats-feed.json` (one refresh behind, by design). A row that is
`removed` only because an earlier run left a tombstone, with no current removal
or disable source, goes `confirmed_live` when the feed is for the structural
patch or later and counts at least 1,000 games with it
(`release_manifest.provider_games`). Without it the tombstone latched for ever:
26.21's Pursuit of Power and Pat On The Back stayed removed with 1.6 million and
187 thousand provider games, and a player was offered Pursuit of Power. A
provider a patch behind releases nothing, since it still has games with what
Riot just removed. An official removal (CDragon diff, Tencent, the release
manifest) still wins, and so does an entry of the tombstone table in
`apply_removed_augment_tombstones.py`. That table has been empty since
2026-10-25: its one entry, Upgrade Sword of Blossoming Dawn, rested on a June
player report about the sword item and was contradicted on 26.21 by the game
files, the wiki and 70 thousand provider games, so this rule released it.

### Non-playable source rows

CommunityDragon's `champion-summary.json` includes derived champion variants
(`Jade_*`, ids 60001+) that have no `characters/<key>/<key>.bin.json`. They are
identified by Riot's own back-reference fields (`relatedPrimeContentId` /
`relatedPrimeItemId`), not by an id threshold, and are skipped structurally.

A missing bin for a *prime* champion is a structured skip. If base-stat coverage
across prime champions falls below `CHAMPION_BIN_COVERAGE_FLOOR` (95%), the lane
fails — a path-scheme change or partial CDragon publish must not silently
promote a gutted roster.

## Observability

`data/internal/pipeline-status.json` (mirrored to `public/data/`) records
`overall`, `degraded_lanes`, and both clocks. The website reads it via
`src/lib/data/clocks.ts` to render freshness state, so a degraded run is visible
to readers instead of only to an unread GitHub issue.

## Statistics providers

Read `statistics.augment_stats.provider` in `public/data/pipeline-status.json`.
The two feeds promote together. The separate champion pool observations below
never replace rates. Review each provider's `rights.basis` before commercial
use, including providers that serve only during a patch gap.

Follow `run_stats_v3` in `scripts/update-data.sh`. ARAMKit gets the first
attempt. Exit 4 opens the patch gap. Try wasfun, then AramHex. If neither
promotes, retry ARAMKit with `WASFUN_ARAMHEX_GAP=off`. A failed refresh of
an already promoted feed normally retains its snapshot. ARAMGG and the
legacy scrape are conditional fallbacks, not a cascade on every failure.

- **ARAMKit** (owner decision "Switch now", 2026-10-13;
  `scripts/fetch_aramkit_stats.py`, `WASFUN_ARAMKIT_LANE`,
  `scripts/aramkit_contract.py`). Reads ARAMKit's public files once per
  release. Its patch names are client versions: 16.x is Riot's 26.x (major +
  10). Once ARAMKit has promoted, ARAMGG is not called. The build feed carries
  per-pick rows (`augments[].stages`) and, for each champion's most played
  augments, the builds of games that held them (`builds.augmentBuilds`, from
  `champion-details/<id>-single-augments.json`; owner decision 2026-11-13).
  Evidence: `docs/research/2026-10-13-aramkit-lane.md`.
- **wasfun gap lane** (`scripts/fetch_own_stats.py`, enabled by
  `WASFUN_OWN_STATS_LANE=on` in Update Data). Count valid games once by
  content fingerprint. The coverage check in `gate()` requires at least
  `MIN_GAMES` (400) for each of at least `READY_SHARE` (90%) of roster
  champions and separately of the current Kiwi augment pool, excluding
  headliner upgrades. Passing coverage says nothing about sample bias.
  See `scripts/wasfun_stats_contract.py` for validity and population.
- **AramHex gap lane** (owner decision "Gap filler, ship now", 2026-11-06; CC
  BY-NC; switched off in both workflows 2026-12-18 by owner decision until
  AramHex's author grants commercial use; `scripts/fetch_aramhex_stats.py`, `WASFUN_ARAMHEX_LANE`,
  `scripts/aramhex_contract.py`). Promotes AramHex's whole feeds only while
  ARAMKit has no release for Riot's structural patch and wasfun cannot promote.
  ARAMKit takes them back once it publishes that patch. AramHex has no item
  builds, stages or tiers: tiers are cut from its rank
  (`aramhex_normalize.TIER_SHARES`), and champion pages show no builds
  meanwhile.
- **ARAMGG** (developer API, `scripts/fetch_aramgg_stats.py`, lane on since
  2026-10-07). No raw or bulk ARAMGG data, no API resale through membership.
  Model C (`scripts/aramgg_present.py`) is offline tooling, not a provider.
- **arammayhem.com scrape**: the fallback only until a production provider
  (ARAMKit, wasfun, AramHex or ARAMGG) has promoted; after that it never replaces their
  feeds. It still supplies the roster (step 6). It retires after two clean
  provider patches and the Data Dragon roster/price swap (owner decision 17B).

Step 18b (`scripts/champion_catalog_provider.py`, owner decision 2026-10-07,
full switch) moves the whole champion catalog (WR, PR, tier 1-5 → S+..C, rank),
augment `win_rate` and `meta.json` to the promoted provider; grades then use a
pair-games volume lower bound.

v3 feeds (internal only): `augment-stats-feed.json` (global win and pick rate),
`champion-build-feed.json` (per-champion rows), `changed-augments.json`,
`augment-kit-tags.json`, `stats-snapshots/`, gated by
`scripts/validate_stats_feeds.py`. A provider's per-champion augment win rate is
the champion's own only when the feed's `semantics["augments[].winRate"].status`
is `"champion-specific"` (the code gates on it); otherwise it is a copy of the
global rate and is never presented as the champion's own. Results:
`docs/research/2026-09-24-statistics-feeds-phase0-results.md`.

## Champion pool observations

After the main script, `.github/workflows/update-data.yml` runs
`scripts/own_champion_augments.py --from-db` for `structural.patch`. This
workflow step is separate from `npm run update-data` and from the wasfun
statistics lane. It can run even while ARAMKit supplies both rate feeds.

- The query counts distinct game hashes per champion and end-of-game augment
  slug in games with ten participant rows and duration at least
  `MIN_DURATION_SECONDS`. It excludes `roster-317*` upgrades. It does not
  deduplicate by game content or count all the cards offered on screen.
- `data/internal/own-champion-augments.json` stays internal. Readers use
  positive counts as evidence of a pair. They accept the file when its
  major and minor version match the feed **or** the structural patch.
- A failed store read leaves the last file intact. The workflow continues
  on error, so check the **Refresh own champion augment lists** step and
  file patch separately from `overall`. A green publish alone cannot prove
  a refresh. See [champion pages](../agents/data-and-contracts.md#champion-pages)
  for missing-data behavior.

## Other lanes worth knowing

- Classification: `flags.lifecycle` is scraper-owned (live NEW/DELETED badges),
  `kit_tags` classifier-owned. The deterministic fallback keeps no-key CI
  reproducible; optional Groq/LiteLLM enrichment uses `CLASSIFIER_URL` /
  `CLASSIFIER_MODEL`. System breakers are a curated list enforced in three
  places (classifier, update-data step gate, data-integrity test).
- Patch-notes text per language (`patch-text-locales`, step 13c,
  `scripts/patch_text_locales.py`): CDragon snapshots are English only, so the
  lane reads each changed item description from Data Dragon and each changed
  augment tooltip from CDragon's string tables into
  `data/internal/patch-text-locales.json`. A language gets a pair only when its
  numbers match the English change; otherwise the page folds the English text
  behind a label (`src/lib/patch-notes/locale-text.ts`).
- In-game tooltips (`game-tooltips`, step 13d, optional): `scripts/tooltip_raw_dump.py`
  reads every champion bin, kiwi.bin and all 13 string tables into a temporary
  folder; `scripts/game_tooltips.py` fills each `@slot@` of Riot's own
  augment and skill tooltip text from the Kiwi (Mayhem) values and formulas
  through `scripts/spell_formula.py`, and writes
  `public/data/game-tooltips/<locale>.json` plus the gap list
  `data/internal/game-tooltips-report.json`. A number that is not a fixed base
  plus linear ratios is written as a gap with its reason, never guessed.
  `scripts/tooltip_crosscheck.py` samples entries for independent hand checks
  and diffs them against the generator.
- Augment wiki text per language: curated
  `data/augment-wiki-translations/<code>.json`, each entry bound to a hash of
  the English wiki text and number-checked (`scripts/augment_wiki_translations.py`:
  `status`, `check-draft`, `import-draft`). The export writes
  `public/data/augment-wiki-text.json` (not `augments.json`, which the browser's
  search fetches) with current entries only; a wiki change drops an augment
  back to Riot's card text until re-translated.
