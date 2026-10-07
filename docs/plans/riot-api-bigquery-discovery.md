# Riot API And BigQuery Discovery Roadmap

> **Status:** DRAFT / FUTURE PLAN · **Scope:** Future Riot API / BigQuery discovery for wasfun.lol (formerly Mayhem Oracle); not scheduled · **Verified at:** 2026-10-05 against origin/main 86527dc
> The prohibition on public augment win-rate pages (around L80/L91) matches Riot's developer policy (it says products cannot display augment win rates on any website, application or overlay). The owner decision of 2026-09-27 (public augment WR/PR pages) conflicts with that policy and is an open owner decision, not a supersession; see the 2026-10-07 addendum in `docs/handoffs/riot-api-discovery-report.md`. The privacy and compliance boundaries stand. "The current docs-only update" is wording dated 2026-07-01, not today. This plan authorizes no work by itself.

This is a planning note for future data-platform work. It is not an
implementation plan for the current docs-only update.

## Goal

Discover which Riot API fields can safely enrich Mayhem Oracle's private model
validation and patch-drift workflows, and decide what belongs in BigQuery
without weakening privacy, compliance, or the public-data boundary.

## Discovery Targets

Match-V5 is the correct first discovery target for match context and maybe
final selected augments if Riot's payload exposes them.

> **Stale for Mayhem (2026-10-07):** Mayhem match data is private in Match-V5 (queue 2400; Riot
> DevRel closed #1109 as "Expected behavior. Mayhem matches are private."). Original text kept; see
> the addendum in `docs/handoffs/riot-api-discovery-report.md`.

Riot API is likely useful for:

- `match_id`.
- Patch/version.
- `queueId`.
- `mapId`.
- `gameMode`.
- Participants.
- Champion.
- Items.
- Spells.
- Stats.
- Timelines.

The collector remains needed for:

- Offered-but-not-picked augments.
- Round-by-round offer sets.
- Offer timing.
- OCR/confidence.

## First APIs To Probe

Probe in this order:

1. `account-v1`
2. `summoner-v4`
3. `match-v5` _(stale for Mayhem, 2026-10-07: Mayhem matches are private in Match-V5; see D5 in the discovery report addendum)_
4. Data Dragon
5. Game constants
6. `lol-status-v4`

Postpone:

- `spectator-v5`.
- `league-v4` and `league-exp-v4`, except optional rank context.
- Mastery/challenges personalization.
- RSO.

## BigQuery Direction

Use BigQuery for private aggregate analysis, not public raw-player display.

Candidate datasets:

- Sanitized collector round/match facts.
- Riot match context keyed by internal match id.
- Patch-drift snapshots.
- Model validation aggregates.
- Data-quality/quarantine tables.

Keep request-time app paths out of BigQuery. Admin/report pages should read
compact snapshots or already-materialized summaries rather than querying
BigQuery live.

## Privacy And Compliance

Do not store or emit:

- PUUIDs in public data.
- Player names or Riot IDs in collector exports.
- Chat.
- Screenshots.
- Public augment win-rate pages.

Avoid hidden-information guidance. Private analytics can validate and calibrate
the model, but user-facing overlay guidance must stay explainable and limited
to what the player can normally know: public patch data, player champion kit,
visible augment offers, items, and explicit multiple-choice recommendations.

## Non-Goals For First Discovery

- No gameplay automation.
- No client injection.
- No public win-rate product surface.
- No replacement for collector OCR/round facts until Riot payloads are proven
  to contain equivalent fields.
- No secrets, raw Riot payloads, or API keys committed to the repo.

## Suggested First Handoff

> **Stale for Mayhem (2026-10-07):** Mayhem match data is private in Match-V5 (D5), so this
> handoff cannot be fulfilled for ARAM Mayhem samples. Original text kept below.

**Goal**
- Produce a small evidence report showing exactly which Match-V5 fields are
  present for ARAM Mayhem match samples and whether selected augments are
  exposed.

**Files In Scope**
- A temporary local script or scratch note outside committed source.
- A durable docs report only if the task explicitly asks for one.

**Verification**
- Record endpoint names, response-shape snippets, field presence/absence, and
  any API errors.
- Do not commit credentials or raw personally identifying payloads.

**Stop Conditions**
- Missing or expired Riot API key.
- Network/DNS block to Riot hosts.
- Payloads do not contain the needed source fields and would require guessing.

## Direction 2026-10-07: Riot client structures, not Match-V5 (DRAFT — authorizes no work)

Match-V5 does not serve Mayhem (D5), so the Mayhem discovery direction is Riot client data as
extracted by CommunityDragon (a community extraction, not an official Riot API). This is a
direction note only.

- **Isolation.** PBE stays an isolated advisory source. Nothing reaches scoring, pool rules,
  availability or runtime until separately verified on live data.
- **Scope, if and when triggered.** Extend the existing CDragon pipeline with a new entity adapter
  in the existing PBE/latest lane (not a new lane) to observe: the explicit KIWI roster
  (`augment-lists.json`), KIWI vs KIWI_JADE membership, `ModesQuestData`, mode-level modifier
  objects, and `event-hub` kMayhem entries, only where Riot client data exposes stable ids.
- **Triggers.** A PBE build whose KIWI files differ from latest, or Riot shipping the music set.
- **Why not a standing contract or a new lane.** No PBE-only KIWI structure has been observed yet (as
  of 2026-10-07: no identifiable next-set differences between `pbe` and `latest` in the inspected
  CDragon artifacts; server-side or unpublished config was not checked), and a new lane would duplicate the atomic-write and isolation machinery.
- **Candidate follow-ups.** F2: cross-check the inferred Mayhem membership (`kiwi_*` stringtable keys
  joined to `cherry-augments.json`) against the explicit KIWI roster. F3: add a test pinning that
  scoring/pool/assemble never read PBE files (code/test change, out of scope for docs).
- **Do not** encode leak names (band names, augment examples, dates) or inferred mechanics.
