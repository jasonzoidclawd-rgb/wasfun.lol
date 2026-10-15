# Riot API + BigQuery Discovery Report

Date: 2026-07-01
Branch: `codex/riot-api-bigquery-discovery`

## Scope

This is discovery/scaffold work only. It does not change overlay runtime behavior,
SP1/SP2 freshness logic, generated public data, or public stats pages.

The scaffold supports:

- Account-V1 Riot ID to PUUID lookup when a consenting test account is supplied.
- Match-V5 match id discovery by PUUID.
- Match-V5 match detail inspection.
- Optional Match-V5 timeline inspection.
- Sanitized schema summaries for fields containing `augment`, `playerAugment`,
  `perk`, `cherry`, `mayhem`, or `mission`.

Raw Riot payloads can contain PUUID/name data and must stay local. The repository
now ignores local Riot discovery scratch payload patterns.

## Endpoints

Implemented endpoint helpers:

- `riot/account/v1/accounts/by-riot-id/{gameName}/{tagLine}`
- `lol/match/v5/matches/by-puuid/{puuid}/ids`
- `lol/match/v5/matches/{matchId}`
- `lol/match/v5/matches/{matchId}/timeline`
- `lol/status/v4/platform-data`

## Match-V5 Augment Answer

Current repository scaffold can prove selected-augment presence when supplied an
ARAM Mayhem Match-V5 detail payload. It records candidate field paths separately
from normal rune/perk paths and removes identity-bearing participant fields from
derived output.

Live Match-V5 conclusion for this run:

- Live endpoint check: blocked because `RIOT_API_KEY` was not present in the
  execution environment.
- Selected augments: pending a consenting Riot ID, PUUID, or match id sample.
- Exact selected-augment field paths: not observed in a live ARAM Mayhem match in
  this run.
- Offered-but-not-picked augments: not observed in this run and should remain
  collector-owned unless Match-V5/timeline evidence proves otherwise.
- Observed `queueId`/`gameMode`/`mapId`: pending a live ARAM Mayhem match detail.

The safe product conclusion is unchanged until live match evidence is captured:
Riot API may feed private match context and, if fields exist, final selected
augment picks. It cannot replace the collector for offered-but-not-picked
augment sets without explicit Match-V5/timeline evidence.

## BigQuery Plan

Private calibration/model-validation tables:

- `riot_raw.matches`: restricted raw Match-V5 payload storage for consenting or
  policy-approved ingestion only.
- `riot_raw.timelines`: restricted raw Match-V5 timeline storage when needed.
- `riot_derived.participants`: sanitized participant-level match context,
  excluding PUUIDs, names, and account identifiers.
- `riot_derived.participant_augments`: create only if Match-V5 proves final
  selected augment fields exist.
- `collector_raw.augment_offers`: remains collector-owned for offered-but-not-
  picked augment sets, offer timing, OCR confidence, and round-by-round evidence.

Environment variables reserved for later ingestion wiring:

- `RIOT_API_KEY`
- `BIGQUERY_PROJECT_ID`
- `BIGQUERY_DATASET`
- `GOOGLE_APPLICATION_CREDENTIALS`

## Compliance Notes

- Private calibration and model validation only.
- No public augment win-rate pages.
- No hidden-information guidance.
- No decision-dictation product language.
- Do not commit Riot keys, raw Riot payloads with PUUID/name data, local raw JSON
  samples, or BigQuery credentials.

## 2026-10-12 addendum: pick-order probe

Owner decision 2026-10-12 ("dev key probe first", data source "both"): before
registering the product for a production key, prove on a personal key that
Match-V5 fills `playerAugmentN` in pick order for ARAM Mayhem, so slot k can
stand for selection round k in an own crawl.

- Script: `scripts/riot/probe_mayhem_augments.ts` (I/O) over
  `src/lib/riot/augment-slots.ts` (analysis, tested in
  `src/lib/__tests__/riot-augment-slots.test.ts`).
- Tests it runs, from GAME_MECHANICS.md §1–§2: fill shape (trailing zeros, no
  holes), per-slot rarity agreement across the ten players (tier sync), no
  silver→silver first two picks, pick count ≤ rounds opened by final level,
  ids resolvable as CDragon roster ids via `augment-base-catalog.json`.
  Holders of Transmute: Gold / Prismatic / Chaos and Pandora's Box (augments
  granted or re-rolled outside the screens, about a tenth of rows by pick
  rate) are excluded from the order tests and counted (found by the Champion
  pages specificity audit thread, 2026-10-12 21:14Z).
- Verdict rule is stated in the script's `reasons` output. Result pending: no
  key in any cloud environment; the owner runs it locally and pastes the
  summary. The sanitized report goes to `riot-discovery/` (gitignored).

## 2026-10-15 addendum: Headliners (patch 26.21) in the probe

PBE reading by the Champion pages specificity audit thread (2026-10-15): the
26.21 Headliner bands change what a `playerAugmentN` row can hold.

- Pentakill shows a separate ability-upgrade screen (HEAVY / POWER / THRASH,
  DOOM at level 18). Its choices are augment registry rows 3170–3173 plus a
  blank 3176 (`GoH_PentakillAug_*`), so a Pentakill game may write up to two of
  them into augment slots. The probe drops them before any count
  (`PENTAKILL_UPGRADE_ROSTER_IDS`, `pentakillUpgrades` per row); positions of
  the cards around them are kept. They never enter statistics (plan 26.21 P4).
- K/DA grants one extra, normal 3-card pick when the four photocards are
  collected, at no fixed level. On a Headliner patch (`info.gameVersion`
  16.21+, repo label 26.21+) a clean row holding exactly one pick more than its
  level opened is read as that grant (`extraPick: "kda-candidate"`) and leaves
  the rarity-sync and silver-silver tests like a Transmute holder; the fill-shape
  test still applies. Two picks beyond the level stays an over-level failure.
  Before 26.21 the same shape is a failure, so the 26.20 window (plan P15) is
  the clean one for the verdict.
- Whether Match-V5 names the headlining band is unknown. The probe lists any
  payload key that looks like it (`headlinerFieldCandidates`, names only, no
  values) so the first 26.21 run answers it; without such a field no
  per-Headliner statistic can come from Riot data, and the K/DA share can only
  be estimated from rows holding one extra pick.
