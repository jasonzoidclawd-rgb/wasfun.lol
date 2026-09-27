# PR #77 (ARAMGG lane) — multi-axis review, 2026-09-27

Protocol: `docs/design/2026-09-27-prototype-baseline-red-team.md` §5 (on `main`).
Target: `claude/verify-environment-setup-gn7soq` vs `redesign/broadcast-phase4`
at `f926507`. No real ARAMGG data existed (the configured key is rejected), so
every reproduction used the documented-shape fixtures in
`scripts/test_aramgg_mapping.py`, fake clients or local servers, and fake keys.

## Reviewers and verifiers

| Role | Information access | Findings |
| --- | --- | --- |
| Repository-context (RC) | whole repo | RC-1 … RC-8 |
| Diff-only (DO) | the PR diff only | DO-1 … DO-11 |
| Adversarial / red team (RT) | whole repo, the attack list | RT-1 … RT-12 |
| Independent, lower-cost model (IR) | whole repo | IR-1, IR-2 |
| Verifier A (not a finder) | whole repo; reproduced C1–C12 from the claims, not the conclusions | — |
| Verifier B (not a finder) | whole repo; reproduced C13–C25 | — |

Overlapping findings were merged into claims C1–C25; each was verified by a
verifier that did not find it. Consensus was not taken as verification.

## Findings and dispositions

Fixed in the commit that follows `f926507` unless marked otherwise.

| Claim | Finders | Verdict | Disposition |
| --- | --- | --- | --- |
| C1 Filling the contract turns the lane on whenever a key exists; an ARAMGG feed has no `champions.*.history`, so the score pack and letters are null and `score-pack`/`stats-provenance` tests fail (in CI the update run fails before commit) | RC-1, RT-1, DO-1 | Confirmed (CI effect: nothing published, rather than grades vanishing from production) | **Fixed**: production switch `WASFUN_ARAMGG_LANE` (off; `--enable` for manual runs). **Open, needs a human decision**: how grades work without provider history |
| C2 A rejected key now exits 3, so the legacy scrape stops and the v3 feeds freeze | RC-2 | Confirmed; the workflow comment was incomplete rather than wrong | **Fixed**: with the switch off the lane exits 2 and the previous acquisition runs; with it on, a rejected key fails closed (intended). Workflow comment corrected |
| C3 `observedAt` = the newest row date, so one fresh row passes the 7-day gate | RT-3, DO-3 | Confirmed | **Fixed**: `dataDate` = the earliest row date; the spread is reported |
| C4 A date-only source stamped 00:00 UTC: stale 24 h early, and a China-local date is "in the future" at the 22:00 UTC run | RC-3, RT-4, DO-3 | Confirmed ((b) depends on the undocumented zone) | **Fixed**: date-only observation (`observedAt` null, `dataDate` kept); a date is valid once it has begun somewhere (UTC+14) |
| C5 The unchanged-release shortcut calls only the keyless `config.json`: a revoked key still reads "healthy"; no structural or age check; 26.20 vs 27.3 accepted | RT-5, DO-7 | Confirmed (whether ARAMGG rejects a bad key on `config.json` is undocumented) | **Fixed**: the shortcut proves the key with a free `HEAD` (documented as 0 credits); the structural check runs before the shortcut and before any paid request; distance counted at ~24 releases a year; a missing structural patch is warned about. Freshness remains the source clock's job (reported in the summary) |
| C6 Identity by `dataVersion`: a redeploy of the same snapshot resets the repeat clock | RT-5 | Confirmed, limited impact (the 72 h age check still fires) | **Fixed** for ARAMGG: the feed declares `observationKey` = its data date. The generic `dataVersion`-first rule stays (its own test pins it) |
| C7 Raw per-champion rows with an iesdev/client-upload source and games become `champion-specific`; copies from another population slip past the copy check; Synergy turns on | RT-2, DO-4 | Confirmed (hypothetical input: the docs say those values are null) | **Fixed**: a rate in the raw file is never used; it is reported as `undocumentedChampionAugmentValues`. Copy detection across populations matters only if the 2-credit expanded endpoint is adopted: noted for that change |
| C8 `synergy()` defaults to `champion-specific` | DO-4 | Confirmed, latent (production uses `computeSynergy`'s allow-list; predates the PR) | **Fixed**: default `unknown` |
| C9 No per-champion "no rows" check at the batch level; the rollover share mixes augments and champions; no floor on the number of augments | DO-5, RT-10 | Confirmed; the empty-champion floor in `validate_stats_feeds.py` exists and works (DO-5 could not see it from the diff) | **Fixed**: rollover judged per resource; `MIN_LIVE_AUGMENTS = 150` |
| C10 List checks and the structural check only after ~173 paid requests; no re-read of `config.json`; one 404 aborts the refresh | DO-6, RT-9 | Confirmed | **Fixed**: lists checked before the loop, the release re-read after it, a 404 reported (the empty-champion floor bounds how many) |
| C11 A champion with an all-null ranking is fetched, then fails the batch | DO-8 | Confirmed in code (undocumented input) | **Fixed**: unranked, not fetched, reported |
| C12 24H arrows compare an ARAMGG feed with an arammayhem snapshot; the shell restore leaves the lane's new snapshot behind | RC-4, RT-6 | Confirmed | **Fixed**: same provider required for a 24H change; `stats-snapshots/` backed up and restored with the feeds |
| C13 The legacy scrape can replace promoted ARAMGG feeds (exit 2); `scrape_arammayhem.py` still owns `meta.json`/`champions.json` | RT-7 | Confirmed (reachable because this PR confirms the contract) | **Fixed** for the feeds: once they are ARAMGG's, exit 2 fails instead of falling back. `meta.json`/`champions.json` move with the catalog switch (handoff step 4), behind the production switch |
| C14 urllib forwards `Authorization` on redirects | RT-8 | Confirmed | **Fixed**: redirects refused |
| C15 A key with an embedded newline is quoted in an uncaught `ValueError` | RT-12 | Confirmed (leading/trailing newlines are stripped) | **Fixed**: refused before any request; request-building errors withheld; the probe prints only vetted messages |
| C16 `to_pct("0.52%", fraction)` gives 52.0 | RT-11 | Confirmed | **Fixed**: a "%" string is refused where fractions are documented |
| C17 `champions.*` field provenance names the per-champion endpoint | RC-5 | Confirmed | **Fixed**: `champion-index` |
| C18 `scripts/model/interaction_spread.py` raises on `winRate: null` | RC-6 | Confirmed (a manual research script) | **Fixed**: null rates skipped |
| C19 The rights flags rest on the documented uses and silence, while the module said "never filled by guesswork" | RC-7, DO-2 | Confirmed | **Fixed** (wording): `rights.basis` states what is quoted and what is inferred. **Open, needs a human decision**: the owner's sign-off, including paid memberships vs "resell the service" |
| C20 Stale docs; the provider gate compares a hostname with a provider id | RC-8 | Partly confirmed | **Fixed**: design doc §5, handoff, gate (provider → host map). CLAUDE.md's "copies" line is still true of the committed feeds: updated when the lane is switched on (handoff step 4) |
| C21 `providerLabel` shows an untranslated "unknown" without a provider | DO-9 | Partly confirmed: latent (the validator requires the key; today's label is unchanged) | **Accepted risk** |
| C22 One row can pair a WORLD client-upload win rate with a CN pick rate; `winRateMinimumGames` dropped | DO-10 | Confirmed (mitigated: populations recorded per row) | **Fixed**: `winRateMinimumGames` kept. **Open, needs a human decision**: how the UI labels mixed populations |
| C23 Nits: `schemaVersion` unchecked; rarity `True`/`1.0`; impossible dates; ambiguous skip test; constant-only budget test; pacing at exactly 60/min | DO-11 | Mostly confirmed | **Fixed** (all six). The `_units` text match now uses the contract's constant |
| C24 A null per-champion `pick_rate` fails later with an opaque message | IR-1 | Confirmed | **Fixed**: the row is left out and reported |
| C25 Redundant `wins is not None` in `validate_stats_feeds._counts` | IR-2 | Confirmed, but the code predates this PR and is harmless | **Rejected** (out of scope). Evidence for: the condition is redundant. Evidence against: unchanged base code, no behavioural effect |

## For the human decision-maker

- **Definitely broke, now fixed:** C1 (switch), C3, C4, C5, C7, C10, C12, C13 (feeds), C14, C15.
- **Probably wrong but not reproduced against the real provider:** C5's premise
  (ARAMGG's handling of a bad key on `config.json`), C11 (all-null rankings), C22
  (whether ARAMGG ever mixes populations in one row). The keyed probe settles
  these.
- **Raised and disproved:** DO-5's "no coverage floor" (the empty-champion floor
  exists); C21 as a user-visible issue today.
- **Product/legal trade-offs, not code defects:** grades without provider
  history; the rights reading and paid memberships; labelling mixed populations;
  when to switch the lane on.
