# Frozen 16.19.2 consumer-fix replay, round 2: evidence index

Round 1 of this replay (code `a6f8abc`, evidence in `../`, frozen with digest
`152323ed82a3a42f4e0bb700c5ea4d187c0fffb086d0ca0c719b684bd65a0c04`) fixed the three consumer defects the proof run
confirmed. Its two independent reviews and their mechanical reconciliation FAILED it: eight confirmed blockers
(`previous/reconciliation.json`). Runbook section 22: a substantive change means a new freeze, new hashes, new
reviews and a new reconciliation. This round fixes those blockers (commits `bdaf68b`, red tests first, and
`449cd83`), replays the same frozen archive, and re-runs every gate. It approves nothing for production.

Before this round's freeze, its own check of the A3 fix found populations `449cd83` still took as known: one part
("WORLD"), an extra part, a blank part, or "unstated" in another case. `cfc00e1` adds the red test
(`red/vitest-red-2.log`) and `50f3575` the fix. Every record that depends on this round's code was then
regenerated at `50f3575`, the code under review (`red/` keeps the red runs; the negative controls run round 1's code
`a6f8abc` by design; `previous/` is round 1's).

Round 1's frozen evidence in `../` is unchanged: the freeze checks every file outside `r2/` against round 1's own
`SHA256SUMS` before copying anything. Everything round 1's INDEX.md says of names and environment holds here too.
Every command ran with `ARAMGG_DATA_API_KEY` and `WASFUN_ARAMGG_LANE` unset; replays and verifier runs ran under
`sandbox-exec -p '(version 1)(allow default)(deny network*)'` (positive control: `fixed/sandbox-control.log`). No
ARAMGG request was made, no credit spent, nothing under `data/` or `public/data/` changed on the branch
(`diff/whole.stat`).

Names: as in `../INDEX.md`, plus `$W/.frozen-fixed-r2/` (this round's replay) and `$W/.frozen-fixed-r2-verifier/`
(the verifier's output over it), both untracked and never committed; `<site>`: the disposable worktree
`~/Desktop/mayhem-oracle-worktrees/wasfun-aramgg-frozen-fix-site` (removed afterwards).

## Round 1's confirmed blockers and this round's change

| round 1 blocker (`previous/reconciliation.json`) | change (`449cd83`; A3 completed in `50f3575`) | red at `a6f8abc` (`red/`), green at `50f3575` (`green/`) |
|---|---|---|
| Q3, Q4, Q16 (both reviewers) and herdr:B1: projections that keep a pair WR drop its evidence: synergy rows and the member synergy API keep WR and games but not wins, outcome population, patch, date; the accessor drops `winRateGeneratedAt`, `winRateMinimumGames` | `SynergyRow` keeps `wins`, `games`, `population`, `patch`, `date`, `generatedAt`, `minimumGames` (the member API spreads it); the pair accessor and the champion display value keep `winRateGeneratedAt`/`generatedAt` and `winRateMinimumGames`/`minimumGames` | `aramgg-synergy-provenance`, `broadcast-augment-stats`, `aramgg-pair-display` |
| Q3 and astraHigh:A2: a WR counts as measured when its wins/games reproduce it within 0.06 points (60.059 from 3000/5000 printed 60.1%) | the tolerance is half a unit in the last place the WR is published to, two places at least (0.005 points), plus float slack: the verifier's own (`rate_tolerance`); over the candidate no row is affected (the verifier's own check: 20,082 of 20,082 within it) | `aramgg-pair-display`, `aramgg-synergy-provenance` |
| astraHigh:A3: equal populations with an unstated part ("unstated/WORLD") accepted as known and comparable | a population is known only as one stated source and one stated region ("<source>/<region>", as the lane writes it); a missing, blank, extra or "unstated" part, in any case, answers `missing-outcome-provenance` (`449cd83` refused an empty part or one reading exactly "unstated"; `50f3575` also a single part, an extra part, a blank part and "unstated" in another case) | `aramgg-synergy-provenance` (the rest red over `449cd83`: `red/vitest-red-2.log`) |
| astraHigh:A5: with `WASFUN_AUGMENT_STATS=off` the members' ranked list and the pool highlights print oracle scores and breakdowns | the champion page grades nothing while the switch is off: no ranked rows, no highlights (`augmentStatsEnabled()`) | `champion-page-ranked-wr` |
| Q19 (both reviewers): a replay's candidate depended on the checkout: with this lane's snapshots of the day already there, it omitted both snapshots (found while fixing it: with the same observation already served, it carried the checkout's first-seen time) | a candidate never reads the checkout's history: both snapshots always, first seen at its own clock; `promote_candidate` refuses to replace this lane's snapshot of a day with other bytes (write-once) or to restamp an observation the checkout already serves; a direct refresh keeps its rules | `test_aramgg_mapping` (three tests) |

`repro/` decides each of the eight mechanically from round 1's own inputs (below).

## identity/

- `identity.json`, `repo-snapshot.sha256`: as in round 1 (written by the freeze step immediately before the bundle
  is copied), plus round 1's outcome (freeze digest, verdict, reasons, confirmed blocker count), the statement that
  round 1's frozen evidence is unchanged, the sha256 of each `previous/` file, and `identicalToRound1Candidate`.

## diff/

- `round2.diff`, `round2.stat`: `git diff a6f8abc 50f3575` and `git diff --stat=120 a6f8abc 50f3575` (this round:
  red tests, the fix, the A3 completion's red test and its fix).
- `whole.stat`: `git diff --stat=120 29747f3 50f3575` (both rounds: no file under `data/` or `public/data/`).
- `commits.txt`: `git log --format=...` of `bdaf68b`, `449cd83`, `cfc00e1` and `50f3575`.

## previous/

Byte-identical copies of round 1's reconciliation records: `reconciliation.json` (verdict FAIL, the eight confirmed
blockers, the agreed findings, the contradictions resolved by reproduction), `reproductions.json`, and
`reproductions/` (the reproduction test round 1 ran over `a6f8abc`, its output and logs). Not rewritten: the two
logs keep their absolute worktree path.

## red/

Tests `bdaf68b` over code `a6f8abc` and round 1's candidate:

- `vitest-red.log`: the four touched suites with `ARAMGG_CANDIDATE=$W/.frozen-fixed`: 11 failed, 41 passed (52).
  The member-API evidence test passes here: it is a guard (the handler spreads whatever the synergy row holds), and
  fails only if a later change drops a field.
- `unittest-red.log`: `test_aramgg_mapping.LaneWithDocumentedPayloads`: 42 run, 3 failures (the three new
  checkout and promotion tests).

Test `cfc00e1` over code `449cd83` and this round's candidate:

- `vitest-red-2.log`: `aramgg-synergy-provenance` with `ARAMGG_CANDIDATE=$W/.frozen-fixed-r2`: 1 failed, 11 passed
  (12): a pair WR whose population is "WORLD" was still tested.

## green/ (code `50f3575`)

- `vitest-green.log`: the same suites plus `champion-augment-pair-stats` over this round's replay: 58 of 58.
- `unittest-green.log`: `test_aramgg_mapping` and `test_stats_snapshots` with `ARAMGG_CANDIDATE` and
  `ARAMGG_ORIGINAL_CANDIDATE`: 103 tests OK.

## fixed/ (code `50f3575`)

- `replays.sh`: the script behind `sandbox-control.log`, `replay.log`, `cmp.log`, `sha256.txt` and
  `checkouts.log`.
- `replay.log`: `fetch_aramgg_stats.py --enable --replay --expect-champions 173 --archive-dir $FROZEN/archive
  --candidate-dir $W/.frozen-fixed-r2 --as-of $AS_OF` (sandboxed; `--replay` never fetches): 173 of 173 mapped.
- `cmp.log`: both feeds byte-identical to the paid run's; both snapshots differ from the paid run's (round 1's
  fix); all four files byte-identical to round 1's replay `.frozen-fixed`.
- `sha256.txt`: sha256 of the four candidate files this round's review covers.
- `checkouts.log`: the same replay from four fresh `git archive 50f3575` checkouts whose `data/internal` holds:
  nothing of this lane (`clean`); this candidate (`holds-this-candidate`); the paid run's candidate, i.e. this
  lane's snapshots of the day with other bytes (`holds-the-paid-runs-candidate`); this candidate's feeds first seen
  a week earlier (`same-observation-seen-earlier`). Every replay writes exactly `.frozen-fixed-r2`'s four files,
  byte for byte, and leaves `data/internal` unchanged.
- `negative-checkouts.sh`, `checkouts-negative.log`: the same four states at round 1's code `a6f8abc`: only `clean`
  is identical; the other three differ (the round-1 blocker the matrix is built to see).
- `verify.log`: `aramgg_verify.py` (unchanged since `a6f8abc`, the log's header checks it) over this round's
  candidate: PASS, 25 required checks.
- `verify-negative-original.log`: negative control: the same verifier over the paid run's own candidate: FAIL
  (`snapshots`, `snapshot-completeness`, `feed-validator`: its snapshots are the old slim's).

## repro/ (section 23)

The original proof run's four blockers:

- `original-cleared.log`, `original-cleared-report.json`: round 1's `../repro/repro-cleared.test.ts.txt`,
  unchanged, run against `50f3575` over this round's candidate (a temporary test file, removed after). The report
  equals round 1's `../repro/cleared-report.json` except the two fields this round adds to each value the page
  receives (`generatedAt`, `minimumGames`) and to the accessor's keys.
- `original-cleared-r1tool.log`, `original-cleared-r1tool.json`: round 1's `../repro/check_cleared.py`, unchanged:
  A1, A2 and B2 `cleared`; B1 `open`, on shape alone: its exact comparison of each page value does not expect the
  two added fields (0 values equal to the all-champion WR where the pair differs; 29 of 29 shared rows are each
  champion's own value).
- `check_cleared.py`, `check_cleared.diff`, `original-cleared-check.log`, `original-cleared.json`: round 1's
  check with three changes, each stricter (the diff): B1 compares each page value with every outcome field of the
  champion's own feed row, the two new ones included; A1 requires the accessor's two new fields to equal the feed
  row's; A2 requires each snapshot WR to be reproduced by its counts within half a unit in its last place. All
  four `cleared`, exit 0.
- `a2-snapshot.txt`: round 1's `../repro/a2_snapshot_check.py` over this round's candidate; identical to round 1's
  `../repro/a2-fixed.txt` after the header line.

Round 1's eight blockers:

- `r1-cleared.test.ts.txt`, `r1-cleared.log`, `r1-cleared-report.json`: round 1's reproduction inputs
  (`previous/reproductions/r1-repro.test.ts.txt`) asked of `50f3575`, each beside a control that must still pass,
  run in `<site>` with this round's candidate written to its `data/internal` (sha256 checked against
  `fixed/sha256.txt` first; a temporary test file, removed after). The WR 60.059 from 3000/5000 (and 60.004) is
  unavailable on the page and untested by synergy; 60.0 is shown and tested. The three partly unstated
  populations, and seven more without exactly one stated source and one stated region ("WORLD",
  "aramgg-client-upload", "aramgg-client-upload/WORLD/extra", " /WORLD", "aramgg-client-upload/ ",
  "UNSTATED/WORLD", "aramgg-client-upload/Unstated"), answer `missing-outcome-provenance`;
  "aramgg-client-upload/WORLD" on both sides is tested. A qualifying synergy row, the member API row, the accessor
  row and the page value each keep the wins, games, population, patch, date, generation time and minimum games of
  their input. Over the candidate: 20,082 measured
  pair rows, all 20,082 kept by the accessor with every outcome field equal to the feed's, and all 18,942 page
  values of champion scope (every champion, every live augment) likewise. The members' yasuo page with the switch
  off: 0 ranked rows, 0 highlights, no score in the pool section's markup; unset (control): 20 ranked rows, 6
  highlights, scores printed.
- `check_r1_cleared.py`, `r1-cleared-check.log`, `r1-cleared.json`: one mechanical verdict for each blocker,
  enumerated from `previous/reconciliation.json` (a blocker without a decision fails the gate). Q19 is decided from
  `fixed/checkouts.log`, `fixed/checkouts-negative.log` and the unittest logs. All eight `cleared`, exit 0.
- `r1-cleared-negative.log`, `r1-cleared-negative-report.json`, `r1-cleared-negative.json`: negative control: the
  same test and check with `<site>` checked out at round 1's code `a6f8abc` (same candidate): seven `open` (there,
  all ten A3 populations are tested), and Q19 `cleared`, because Q19 is decided from the replay logs, not from the
  code the test ran (its own negative control is `fixed/checkouts-negative.log`).
- `a5-score-surfaces.log`: where oracle scores are computed outside tests: the champion page (now behind the
  switch), and the decision engine, served only through `/api/decision/*`, which answers 503 while the switch is
  off.

## site/ (section 24)

The same gates as round 1, by round 1's `../site/suite.sh`, `../site/write_candidate.py`,
`../site/pages_summary.py` and `../site/member-render-dump.test.ts.txt`, all unchanged.

- `candidate/`: `<site>` at `50f3575` (its `data/internal` restored to the commit, the candidate written there earlier
  removed, then checked out) with this round's candidate written by `write_candidate.py`
  (`candidate/write-candidate.log`: promotion's own write path; the hashes written are `fixed/sha256.txt`'s).
- `branch/`: `$W` at `50f3575` over the branch's own `data/internal` (the committed production feeds).
- Each: `summary.txt` and one log per step, the kill-switch crawls' reports and server logs, `<crawl>-fetches.log`
  (the five champion pages and the synergy API for the two cited augments, fetched with each crawl's server up),
  `pages-summary.json` (the fetched pages summarized from their markup, raw HTML deleted), `member-render-dump.log`
  and `member-render-rows.json` (what the members' ranked list prints for the five champions).
- `candidate/member-render.log`: the five focused suites, verbose, over the candidate in `<site>` with
  `ARAMGG_CANDIDATE` set: 57 passed, 1 failed (58): `broadcast-augment-stats` "says so for the live feed today", which
  reads `data/internal` and pins production's global copies; it is one of the 15 known candidate failures.

Results (`<dir>/summary.txt`; whole output in each step's log):

| step | branch: exit, result | candidate: exit, result |
|---|---|---|
| `npm test` | 0: 96 files passed; 787 passed, 3 skipped (790) | **1**: 6 files failed, 90 passed; **15 failed**, 772 passed, 3 skipped (790) |
| `npm run lint` | 0: 0 errors, 2 warnings | 0: 0 errors, 2 warnings |
| `validate_stats_feeds.py` | 0: 0 errors, 1 warning | 0: 0 errors, 2 warnings |
| `npm run build` | 0: 7281/7281 static pages | 0: 7281/7281 static pages |
| `verify_public_bundle_boundary.py` | 0: 61 files scanned, 0 leaks | 0: 61 files scanned, 0 leaks |
| `lint_rendered_html.py` | 0: 0 problems across 7237 pages | 0: 0 problems across 7237 pages |
| kill-switch crawl `--expect on` | 0: pass; 7235 pages + 17 API/data + 27 scripts; 3545 with detections; 0 5xx; 0 404; synergy 200 `no-champion-rates` | 0: pass; 7235 pages + 17 API/data + 27 scripts; 10 with detections (Home and Augments, 5 locales); 0 5xx; 0 404; synergy 200 `population-mismatch` |
| `WASFUN_AUGMENT_STATS=off npm run build` | 0: 7281/7281 | 0: 7281/7281 |
| kill-switch crawl `--expect off` | 0: pass; 0 with detections; 0 5xx; 0 404; every stats API 503 | 0: pass; 0 with detections; 0 5xx; 0 404; every stats API 503 |
| overlay `npm test` / `npm run build` / `npm run audit:windows-artifact` | 0: 27 passed / 0: built / 0: audit passed | 0: 27 passed / 0: built / 0: audit passed |
| `python3 -m unittest discover -p "test_*.py"` (in scripts/) | 0: 615 tests OK (skipped=3) | 0: 615 tests OK (skipped=3) |
| `python3 -m pytest scripts/model/tests -q` | 0: 26 passed | 0: 26 passed |

- **The known grade/history failure stays visible.** Over the candidate, `npm test` fails 15 tests,
  `candidate/npm-test.log`: the same 15, by name, as round 1's candidate suite (`../site/candidate/npm-test.log`)
  and the proof run's. 12 because `loadScorePack()`, `loadChampionLetters()` and `loadChampionHistory()` are null
  over an ARAMGG feed (the provider publishes no history), 2 in `stats-provenance` (the champion catalog and the
  source copy still name the previous provider), and 1 that pins today's feed as global copies. None is fixed or
  hidden in this round; on the branch's own feeds all 787 pass.
- Against round 1: `npm test` counts 790 tests, not 784 (this round's new tests); the Python suite 615, not 612
  (the three Q19 tests). The 3 skipped vitest tests are the two frozen-candidate blocks
  (`aramgg-pair-display`, `aramgg-synergy-provenance`), which run only when `ARAMGG_CANDIDATE` names a candidate
  (`green/` runs them); of the 3 skipped Python tests, 2 are `test_stats_snapshots`' frozen-candidate tests (same
  condition) and 1 is `test_patch_version`'s, skipped where `tsx` is unavailable.
- The decision and overlay APIs answer 500 with the switch on in both runs: they build a Supabase client and no
  Supabase URL or key exists locally. `--expect on` does not read them; `--expect off` requires 503, which the
  switch returns before any client is built.
- Validator warnings: branch: the 4 unreviewed kit tags; candidate: the same, plus "champion augment win rates are
  now champion-specific (7/20082 equal to global); re-run scripts/model/interaction_spread.py and revisit the
  pooling fallback".
- Synergy API for the two cited augments (`ARAM_MountainSoul`, `Ability_SelfAOE_DoubleCast`), `<crawl>-fetches.log`:
  branch `{"available":false,"reason":"no-champion-rates"}`; candidate
  `{"available":false,"reason":"population-mismatch"}`; both 503 `augment-stats-unavailable` with the switch off.
- Champion pages as an anonymous visitor (`pages-summary.json`, markup without scripts): on neither the branch nor
  the candidate do they render a `data-wr-scope` cell, an augment-number marker, "Seen" or a "PR"/"Pick Rate" label:
  the ranked list is members-only. Branch, switch on: 180 to 191 augment grade chips per page, each labelled across
  all champions; switch off: none, "Grades are unavailable right now.". Candidate, switch on and off: no chip,
  "Grades are unavailable right now." (the score pack is null).
- Members' ranked list (`member-render-rows.json`), the same as round 1's: candidate (semantics
  `champion-specific`): every row prints the champion's own pair WR (`champion`: yasuo 16, jinx 16, lux 13, leona
  13, yuumi 6) or "—" (`unavailable`: 4, 4, 7, 7, 14), no "across all champions" caption, no PR; some printed values
  are pair WRs measured on patch 26.18, printed without a patch. Branch (semantics `global-copy`): every row prints
  the all-champion WR (`global`) under the caption; `ARAM_RabbleRousing` prints "—" on lux, leona and yuumi because
  it is retired and `loadAugmentStats` serves no WR for a retired augment (before round 1's change too).
