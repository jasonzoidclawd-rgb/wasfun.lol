# ARAMKit statistics lane

Status: RESEARCH / EVIDENCE for the ARAMKit lane (`scripts/fetch_aramkit_stats.py`).
2026-10-13. The code is the authority; this file records what the code was built from.

## Decision

Owner decision "Switch now" (decision card, 2026-10-13 22:03Z): switch the
statistics lane to ARAMKit's public files, keep the wasfun design language,
without asking ARAMKit for permission first. **Owner-accepted terms risk, not a
permission or a licence.** ARAMKit's terms
(<https://aramkit.com/en-US/terms>) prohibit "high-frequency automation, bulk
scraping" and say "You may not copy the overall brand, pages, or data product
and represent it as an official source without permission". The contract
(`scripts/aramkit_contract.py`, `rights.basis`) records this.

Why ARAMKit: its per-champion files hold what the product target needs
(champion-specific augment win rate, pick rate and games, split by pick 1-4).
ARAMGG's per-stage field is empty and arammayhem's per-champion rates copy the
global rate.

## What was read, and how

Read from the owner's Mac on 2026-10-13 (the cloud and the device VM get 403
from aramkit.com and data.aramkit.com). One request per file, no crawling.

Observed:

- Release list: aramkit.com's page config (`aramKitDataVersions`) names
  dataPaths such as `data/16.20-20261013-cc5824b85cfd`: client patch, date,
  hash. A new dataPath is a new release, about one a day.
- Files under `https://data.aramkit.com/{dataPath}/stats/{all|high}/`, served
  with `access-control-allow-origin: *` and immutable caching:
  - `champion-rankings.json`: `{rows: [{id, rank, tier, sampleCount, winRate,
    pickRate, blueWinRate, redWinRate}]}`. Champion pick rates sum to 1000%;
    `sampleCount` sums to 10 × the release's matches (16.19).
  - `augment-rankings.json`: the global augment list (rows with id, rank, tier,
    sampleCount, winRate, pickRate).
  - `champion-details/{id}.json`: `champion`, `summoners`, `skills`,
    `augments: {all: [...], stages: {"1".."4": [...]}}`,
    `augmentCombinations`, `items`, `builds`. Nocturne 16.20: 136 augments in
    `all`, 123/132/119/116 rows in picks 1-4.
- Rates are 0..1 fractions. Augment ids are CommunityDragon roster ids
  (DropBear 2031, Ultra Hydra 2141); champion ids are Riot numeric keys
  (Nocturne 56). `high` is a fixed 25% of matches.

Inferred, not verified: the matches are China-server matches (about 70%),
see `/mnt/project-files/wasfun-data-sources/2026-10-13-hexmayhem-how-it-works.md`.

Not yet verified against a real file (synthetic fixtures only, built in the
shape above): the exact row fields of `augment-rankings.json`, whether every
`tier` is an S..D letter, and whether `aramKitDataVersions` is inline in the
page HTML or only in a JavaScript chunk. Any mismatch fails the refresh
closed (nothing promoted). Also unknown: whether Cloudflare in front of
ARAMKit refuses GitHub Actions runners (a 403 fails the refresh at once).

## How the lane works

- Same atomic refresh as ARAMGG (`fetch_aramgg_stats.run_refresh`): release
  check against Riot's structural patch, global list checked before any
  champion file, both feeds built, validated and promoted together, nothing
  promoted on any failure.
- Identity comes from our CDragon catalog (`cdragon.rosterId` →
  `augmentNameId`), never a name match. Cards our catalog lacks are reported
  and left out.
- Per-pick rows land in `champion-build-feed.json` as
  `champions.*.augments[].stages` (`{"1": {winRate, pickRate, games}, ...}`),
  validated: distinct picks 1-5, stage games ≤ pair games.
- One request a second, identifying User-Agent, no retry on 403/429, redirects
  refused. A release already promoted is not fetched again (one page read).
- Order in `update-data.sh`: ARAMKit, then ARAMGG only while ARAMKit is off or
  has never promoted, then the legacy scrape only while neither production
  provider has promoted. Never mixed row by row. Once ARAMKit has promoted, a
  failed ARAMKit refresh keeps its feeds; switching `WASFUN_ARAMKIT_LANE` off
  hands the feeds back to ARAMGG as a whole.
- Step 18b (`champion_catalog_provider.py`) switches the champion catalog,
  augment `win_rate` and `meta.json` to ARAMKit as a whole.

## Exposure

The site never exposes ARAMKit's raw or bulk data (no `/api/v1` rows, no
download). The overlay installer bundles the catalog's champion and augment
win rates at release build time (`overlay/scripts/sync-data.mjs`), as it does
for ARAMGG: part of the accepted risk. Every statistics page credits ARAMKit
(`*_aramkit` message variants in all five locales). Riot policy on augment win
rates is unchanged (owner-accepted risk 7D). `WASFUN_AUGMENT_STATS=off` still
removes every augment statistic.

Champion pages show the per-pick rows to everyone ("Best augments by pick",
owner decision 2026-10-13 "Everyone"): the champion's own win rate and games
at each pick, top five per pick among rows with at least 400 games there.

The same decision covers the rest of each champion file, shown on champion
pages (`src/lib/champions/champion-stats-detail.ts`): "How {champion} plays"
(games, rank, blue/red side win rate, the high-rank bracket, and the
per-game averages in `champion.stats`, each placed among every champion) and
"Every augment on {champion}" (the champion's own win rate, lift over its
own win rate, pick rate, games, ARAMKit's tier for the champion, the picks
the augment can be offered at, the high-rank win rate; filter by pick and
rarity). The high bracket (`stats/high/`) is read alongside `stats/all/`
(one extra request per file; a missing high file is reported, never fatal)
and kept in separate `high` objects, never mixed into the main rows.
`champion.stats` field names not in `PROFILE_UNITS` are reported
(`profileFieldsNotRecognised`), not guessed. Not yet read: builds, items,
skills, summoners, augmentCombinations (their shapes were not recorded).

**Known gap (2026-10-14):** the normalizer does not map ARAMKit's `items` or
`builds` yet (their row shape was never recorded), so an ARAMKit promotion
writes `champions.*.items: {}`. Until they are mapped from a real file, that
empties the items' build-rate rings and the champion pages' item builds
(PR #136), which today read arammayhem's builds.
