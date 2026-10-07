# Riot API + BigQuery Discovery Report

## Addendum 2026-10-07 — Riot policy, Mayhem API access, and Riot client (KIWI) evidence

Verified 2026-10-07 against base `5d3ea58`. The 2026-07-01 body below is kept as written; where
it conflicts with this addendum, this addendum is the later evidence. Riot pages can change:
re-fetch before relying on any quote here.

### Riot developer policy (fetched 2026-10-07)

- **Augment win rates (D1).** `https://developer.riotgames.com/docs/lol`, "Examples of Unapproved
  Use Cases" ("The following use cases will not be approved:"; the page shows no date): "Products
  cannot display win rates for Augments or Arena Mode items. This applies to all websites,
  applications and overlays." The same list: "Products may not provide any game-session-specific
  information that would be previously unknown to the player." and "Apps that dictate player
  decisions." Scope limits: the clause names *win rates*, not pick rates, and names "Augments"
  generically rather than ARAM: Mayhem by name (the plain reading covers Mayhem augments).
- **General policies (D2).** `https://developer.riotgames.com/policies/general` (LAST UPDATED MAY
  29, 2025): "Products cannot create an unfair advantage for players …"; "Products should
  increase, and not decrease the diversity of game decisions … Products should not remove game
  decisions, but may highlight decisions that are important and give multiple choices to help
  players make good decisions." League Client API users must "Read the League Client
  documentation" and "Register your product through the Developer Portal". `/docs/lol`:
  "Developers must adhere to policy changes as they arise".
- **League Client API (D3).** `/docs/lol`: "This service is not officially supported for use with
  third party applications." This is about the League Client API (LCU). The Game Client API
  (127.0.0.1:2999, Live Client Data) is described as "only available locally for native
  applications".
- **Open conflict.** The 2026-09-27 owner decision renders augment win/pick rates on public pages
  (`src/lib/augments/broadcast-stats.ts`); for win rates this conflicts with D1. It is recorded as
  an open owner decision, not as approved. Earlier repo wording that called the "no public augment
  win-rate pages" ban "superseded" mis-framed it: that ban matches Riot policy.

### Match-V5 does not serve Mayhem (D5)

- Queue 2400 = "ARAM: Mayhem" (Riot `queues.json`).
- RiotGames/developer-relations #1109 ("ARAM: Mayhem matches return 403 Forbidden") was closed
  2025-12-18 by `lucasMesquitaBorges` (GitHub bio: "Senior Backend Software Engineer at Riot
  Games"), label "closed: is working", comment "Expected behavior. Mayhem matches are private."
- #1154 (request to release Mayhem matches) is open with no Riot reply.
- This is a Riot-staff DevRel issue closure, not a policy page: strong evidence, re-checkable.
  Do not architect Mayhem features around Match-V5.

### No PBE route (D6)

Riot's developer portal lists no PBE platform or regional route. All PBE evidence in this repo
comes from CommunityDragon `pbe`, a community extraction of Riot client files: not an official
Riot API, no stability guarantee.

### Announced next Mayhem set (P1)

Riot dev update 2026-09-08, "TL;DW: Team Voice, Classic & More Dev Update"
(`https://www.leagueoflegends.com/en-us/news/dev/tldw-team-voice-classic-more-dev-update/`):
"The next ARAM: Mayhem set starts in Patch 26.1 [sic], following the music theme and of course,
including new Augments. When you spawn in, a musical act will take center stage to create more
variety in your games, similar to Arena's Guests of Honor. We're adding new in-game missions with
their own set of rewards outside of the Mayhem progression track."

"26.1" is quoted verbatim; do not restate it as a patch number. Not stated: set name, date,
augment count, band names, or any change to the progression track.

### CommunityDragon evidence (P2, 2026-10-07)

CDragon "16.20" is the client content branch; the repo's public patch on this date is 26.19.

| Artifact | `pbe` vs `latest` | Riot-authored vs CDragon convenience |
| --- | --- | --- |
| Client version | pbe `16.20.8245011`, latest `16.20.8248524` | CDragon branch label |
| `augment-lists.json` | byte-identical: CHERRY 57, KIWI 223, KIWI_JADE 188 | Riot-authored client file |
| `kiwi.bin.json` | KIWI roster == its AugmentData set; 12 `ModesQuestData` (quest-augment milestones) | Riot-authored `.bin`; hash-resolved field/type names are CDragon |
| `event-hub.json` | season pass "Mayhem Set 2", progressEndDate 2026-10-20T06:59Z | Riot-authored client file |
| Stringtables | Golden Reroll UI string "Reroll into an augment one tier higher."; stale set-bonus strings remain | Riot-authored; lowercased keys are CDragon |
| `files.exported.txt`, `content-metadata.json`, listings | n/a | CDragon convenience |

- Observed 2026-10-07: no identifiable next-set differences between `pbe` and `latest` in the
  inspected CDragon artifacts; server-side or unpublished config was not checked.
- No band/music/guest, mission, progression-level, selection-level, card-count or reroll-count
  config found in any inspected client file.
- Provenance (D7): Riot-authored client files extracted by CDragon are `*.bin` (→ `.bin.json`),
  stringtables and `plugins/rcp-be-lol-game-data/.../v1/*.json`. CDragon conveniences are
  `files.exported.txt`, `content-metadata.json`, listings, lowercased paths/keys and hash-resolved
  bin field/type names (resolved at different times on pbe vs latest, so differences can be noise).
- Observation (P4): repo `augments.json` marks 211 augments `confirmed_live`; the CDragon KIWI
  roster lists 223 (7 bin entries are `Enabled: false`). Cause not investigated.

### Rejected / not evidence

- Band names, augment examples and a release date for the next set (R1): third-party/leak sources.
- "Patch 26.1" as a real patch number (R2): quoted only, flagged [sic].
- KIWI roster paths of the form `Maps/Shipping/Map12/Modes/KIWI/...` (R3): wrong; the actual prefix
  is `Maps/ModeSpecificData/Augments/`.
- "Developer commentary referenced progression updates" (R4): no official wording found.
- "Riot withholds Mayhem data to stop win-rate aggregators" (R6): community belief, not a Riot
  statement.
- Match-V5 unavailability as formal Riot policy (R7): it is a staff issue closure (D5).

### Re-check

Riot policy pages and DevRel issues can change without notice. Re-fetch the quoted pages and
issues before any compliance-sensitive decision; do not rely on this addendum's copy.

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
