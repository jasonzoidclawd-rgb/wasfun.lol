# Frozen 16.19.2 consumer-fix replay, round 3: evidence index

Round 2 of this replay (code `50f3575`, evidence in `../r2/`, frozen with digest
`4fe4dbf89d4c8a122ef8a71c7bb38d97f0afc2a7af703407f0e087b7c79296e1`) cleared round 1's eight blockers. Its two
independent reviews and their mechanical reconciliation FAILED it: one confirmed blocker
(`previous/reconciliation.json`, reproduced mechanically in `previous/reproductions/`). Runbook section 22: a
substantive change means a new freeze, new hashes, new reviews and a new reconciliation. This round fixes that blocker
(commits `40dd28a`, the red test first, and `96fe62c`), replays the same frozen archive, and re-runs every gate. It
approves nothing for production.

Round 1's and round 2's frozen evidence in `../` and `../r2/` is unchanged: the freeze checks every file outside `r3/`
against round 2's own `SHA256SUMS`, and every file outside `r2/` and `r3/` against round 1's, before copying anything.
Everything `../INDEX.md` and `../r2/INDEX.md` say of names and environment holds here too. Every command ran with
`ARAMGG_DATA_API_KEY` and `WASFUN_ARAMGG_LANE` unset; replays and verifier runs ran under
`sandbox-exec -p '(version 1)(allow default)(deny network*)'` (positive control: `fixed/sandbox-control.log`). No
ARAMGG request was made, no credit spent, nothing under `data/` or `public/data/` changed on the branch
(`diff/whole.stat`).

Names: as in `../INDEX.md` and `../r2/INDEX.md`, plus `$W/.frozen-fixed-r3/` (this round's replay) and
`$W/.frozen-fixed-r3-verifier/` (the verifier's output over it), both untracked and never committed; `<site>`: the
disposable worktree `~/Desktop/mayhem-oracle-worktrees/wasfun-aramgg-frozen-fix-site` (removed afterwards).

## Round 2's confirmed blocker and this round's change

| round 2 blocker (`previous/reconciliation.json`) | change (`96fe62c`) | red at `50f3575` (`red/`), green at `96fe62c` (`green/`) |
|---|---|---|
| astraHigh:A1 (Q7): synergy checked that both outcome patches were stated and equal, not that they were patches: two equal strings that are not patches (" ", "unstated"; the reproduction adds "UNSTATED", "   ", "n/a", "26", "26.19 ", "v26.19") passed as one patch and the pair WR was tested, through the consumer and the member synergy API. The frozen candidate was not affected | an outcome patch is known only when it parses as a patch (`parsePatch`, `src/lib/patch.ts`, the one patch grammar), on both sides; a blank, a sentinel or a malformed one, on either side or both, answers `missing-outcome-provenance`. Equal known patches still compare by their string (26.19 against 26.19.1 is a patch mismatch) | `aramgg-synergy-provenance`: "knows a patch only as a patch ..." (consumer) and "the member synergy API makes no claim the consumer refuses" (member API), each with controls |
| the residual risk named with it: a baseline game count that is not a whole number (0.5, 400,000.5) passed as the baseline's denominator | the denominator is a whole number of games above zero (`Number.isInteger`), as a pair's already is (`measuredOutcome`) | `aramgg-synergy-provenance`: "takes only a whole number of games, more than none, ..." |

Over the frozen candidate nothing changes: every measured pair outcome is `aramgg-client-upload/WORLD` and every
baseline `tencent/CN`, so synergy answers `population-mismatch` before it reads a patch (the candidate block of
`aramgg-synergy-provenance`, and the site's synergy fetches below). `repro/` decides round 2's blocker mechanically
from round 2's own reproduction, and the original four and round 1's eight again (below).

## identity/

- `identity.json`, `repo-snapshot.sha256`: as in round 2 (written by the freeze step immediately before the bundle
  is copied), plus round 2's outcome (freeze digest, verdict, reasons, confirmed blocker count), the statement that
  round 1's and round 2's frozen evidence is unchanged, the sha256 of each `previous/` file, and
  `identicalToRound2Candidate`.

## diff/

- `round3.diff`, `round3.stat`: `git diff 50f3575 96fe62c` and `git diff --stat=120 50f3575 96fe62c` (this round:
  the red test and the fix).
- `whole.stat`: `git diff --stat=120 29747f3 96fe62c` (all three rounds: no file under `data/` or `public/data/`).
- `commits.txt`: `git log --format='%H%n%an <%ae>%n%aI%n%B%n-----' 50f3575..96fe62c` (`40dd28a`, `96fe62c`).

## previous/

Byte-identical copies of round 2's reconciliation records: `reconciliation.json` (verdict FAIL, the one confirmed
blocker, the agreed findings, the contradiction resolved by reproduction), `reproductions.json`, and
`reproductions/` (the reproduction test round 2's reconciliation ran over `50f3575`, its output, its log and the
code context). Not rewritten: `r2-repro.log` keeps its absolute worktree path.

## red/

Test `40dd28a` over code `50f3575`:

- `vitest-red.log`: `aramgg-synergy-provenance` with `ARAMGG_CANDIDATE=$W/.frozen-fixed-r2` (round 2's replay, byte
  for byte this round's: `fixed/cmp.log`): 3 failed, 13 passed (16). Equal " " outcome patches were tested; a
  baseline of 0.5 games was taken as a denominator; the member API listed the champion for equal " " patches. In the
  two consumer tests the controls follow the first failing assertion, so they did not run there; the member API's
  controls are a test of their own and pass there.

## green/ (code `96fe62c`)

- `vitest-green.log`: round 2's five focused suites over this round's replay: 62 of 62 (round 2's 58 plus this
  round's four).
- `unittest-green.log`: `test_aramgg_mapping` and `test_stats_snapshots` with `ARAMGG_CANDIDATE` and
  `ARAMGG_ORIGINAL_CANDIDATE`: 103 tests OK.

## fixed/ (code `96fe62c`)

- `replays.sh`: round 2's script with this round's names and its comparison with round 2's replay (its header says
  so); behind `sandbox-control.log`, `replay.log`, `cmp.log`, `sha256.txt` and `checkouts.log`.
- `replay.log`: `fetch_aramgg_stats.py --enable --replay --expect-champions 173 --archive-dir $FROZEN/archive
  --candidate-dir $W/.frozen-fixed-r3 --as-of $AS_OF` (sandboxed; `--replay` never fetches): 173 of 173 mapped.
- `cmp.log`: both feeds byte-identical to the paid run's; both snapshots differ from the paid run's (round 1's
  fix); all four files byte-identical to round 2's replay `.frozen-fixed-r2` (itself byte-identical to round 1's).
- `sha256.txt`: sha256 of the four candidate files this round's review covers; identical to `../r2/fixed/sha256.txt`.
- `checkouts.log`: the same replay from four fresh `git archive 96fe62c` checkouts in round 2's four states (`clean`,
  `holds-this-candidate`, `holds-the-paid-runs-candidate`, `same-observation-seen-earlier`). Every replay writes
  exactly `.frozen-fixed-r3`'s four files, byte for byte, and leaves `data/internal` unchanged.
- `negative-checkouts.sh`, `checkouts-negative.log`: round 2's negative control with this round's names: the same
  four states at round 1's code `a6f8abc`: only `clean` is identical; the other three differ.
- `verify.log`: `aramgg_verify.py` (unchanged since `a6f8abc`, the log's header checks it) over this round's
  candidate: PASS, 25 required checks. Its output directory (`.frozen-fixed-r3-verifier`) is identical, file for
  file, to round 2's (`.frozen-fixed-r2-verifier`).
- `verify-negative-original.log`: negative control: the same verifier over the paid run's own candidate: FAIL
  (`snapshots`, `snapshot-completeness`, `feed-validator`: its snapshots are the old slim's).

## repro/ (section 23)

The original proof run's four blockers, by round 1's and round 2's tools, unchanged:

- `original-cleared.log`, `original-cleared-report.json`: round 1's `../repro/repro-cleared.test.ts.txt` run against
  `96fe62c` over this round's candidate (a temporary test file, removed after). The report is identical to round 2's
  (`../r2/repro/original-cleared-report.json`).
- `original-cleared-r1tool.log`, `original-cleared-r1tool.json`: round 1's `../repro/check_cleared.py`: A1, A2 and B2
  `cleared`; B1 `open` on shape alone, as in round 2 (`../r2/INDEX.md`: its exact comparison does not expect the two
  fields round 2 added to each page value). Identical to round 2's.
- `original-cleared-check.log`, `original-cleared.json`: round 2's `../r2/repro/check_cleared.py` (round 1's, each
  change stricter): all four `cleared`, exit 0. Identical to round 2's.
- `a2-snapshot.txt`: round 1's `../repro/a2_snapshot_check.py` over this round's candidate; identical to round 1's
  `../repro/a2-fixed.txt` and round 2's `../r2/repro/a2-snapshot.txt` after the header line.

Round 1's eight blockers:

- `r1-cleared.log`, `r1-cleared-report.json`: round 2's `../r2/repro/r1-cleared.test.ts.txt`, unchanged (its test
  names say "round-2 code" and "round-2 candidate": the file is round 2's; the candidate's bytes are the same, and the
  test checks `data/internal` against `fixed/sha256.txt` first), run in `<site>` at `96fe62c` with this round's
  candidate in `data/internal` (a temporary test file, removed after). The report is identical to round 2's.
- `check_r1_cleared.py`, `check_r1_cleared.diff`, `r1-cleared-check.log`, `r1-cleared.json`: round 2's check, every
  decision unchanged, with one change of inputs and two output labels renamed (the diff): this round's replay and
  green unittest logs are read; the red unittest log from before round 2's Q19 fix is round 2's
  (`../r2/red/unittest-red.log`), passed on its own. All eight `cleared`, exit 0.
- `r1-cleared-negative.log`, `r1-cleared-negative-report.json`, `r1-cleared-negative.json`: negative control: the
  same test and check with `<site>` checked out at round 1's code `a6f8abc` (same candidate): seven `open`, and Q19
  `cleared` (decided from the replay logs, not from the code the test ran), as in round 2.

Round 2's blocker:

- `r2-cleared.log`, `r2-cleared-report.json`: round 2's own reproduction (`previous/reproductions/r2-repro.test.ts.txt`),
  unchanged, run in `<site>` at `96fe62c` (it reads no feed; a temporary test file, removed after). Each of the eight
  forms, the same on both sides (" ", "unstated", "UNSTATED", "   ", "n/a", "26", "26.19 ", "v26.19"), answers
  `missing-outcome-provenance`; the member API answers 200 `{"available":false,"reason":"missing-outcome-provenance"}`
  for "unstated". Controls: "26.19" on both sides is tested (one qualifying row); 26.18 against 26.19 answers
  `patch-mismatch`; "" and null on both sides, and "unstated" against 26.19, answer `missing-outcome-provenance` (at
  `50f3575` the last answered `patch-mismatch`).
- `check_r2_cleared.py`, `r2-cleared-check.log`, `r2-cleared.json`: one mechanical verdict for each blocker round 2's
  reconciliation confirmed, enumerated from `previous/reconciliation.json` (a blocker without a decision fails the
  gate): astraHigh:A1 `cleared` (all seven of its checks true), exit 0.
- `r2-cleared-negative.log`, `r2-cleared-negative-report.json`, `r2-cleared-negative.json`: negative control: the same
  test and check with `<site>` checked out at round 2's code `50f3575` (same candidate): `open`, exit 1; the report
  holds the same answers as round 2's reproduction (`previous/reproductions/r2-repro.json`).
- `a5-score-surfaces.log`: where oracle scores are computed outside tests; identical to round 2's after the header.

## site/ (section 24)

The same gates as rounds 1 and 2, by round 1's `../site/suite.sh`, `../site/write_candidate.py`,
`../site/pages_summary.py` and `../site/member-render-dump.test.ts.txt`, all unchanged.

- `candidate/`: `<site>` at `96fe62c` (its `data/internal` restored to the commit, the candidate written at `50f3575`
  removed, then checked out) with this round's candidate written by `write_candidate.py`
  (`candidate/write-candidate.log`: promotion's own write path; the hashes written are `fixed/sha256.txt`'s). The
  reproductions in `repro/` and their negative controls (at `50f3575` and `a6f8abc`) ran in `<site>` before the
  suite; `<site>` was back at `96fe62c`, its `data/internal` checked against `fixed/sha256.txt`, before the suite
  started.
- `branch/`: `$W` at `96fe62c` over the branch's own `data/internal` (the committed production feeds).
- Each: `started.txt`, `summary.txt` and one log per step, the kill-switch crawls' reports and server logs,
  `<crawl>-fetches.log` (the five champion pages and the synergy API for the two cited augments, fetched with each
  crawl's server up), `pages-summary.json` (the fetched pages summarized from their markup, raw HTML deleted),
  `member-render-dump.log` and `member-render-rows.json` (what the members' ranked list prints for the five
  champions).
- `candidate/member-render.log`: the five focused suites, verbose, over the candidate in `<site>` with
  `ARAMGG_CANDIDATE` set: 61 passed, 1 failed (62): `broadcast-augment-stats` "says so for the live feed today",
  which reads `data/internal` and pins production's global copies; it is one of the 15 known candidate failures.

Results (`<dir>/summary.txt`; whole output in each step's log):

| step | branch: exit, result | candidate: exit, result |
|---|---|---|
| `npm test` | 0: 96 files passed; 791 passed, 3 skipped (794) | **1**: 6 files failed, 90 passed; **15 failed**, 776 passed, 3 skipped (794) |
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
  `candidate/npm-test.log`: the same 15, by name, as round 2's and round 1's candidate suites
  (`../r2/site/candidate/npm-test.log`, `../site/candidate/npm-test.log`) and the proof run's. 12 because
  `loadScorePack()`, `loadChampionLetters()` and `loadChampionHistory()` are null over an ARAMGG feed (the provider
  publishes no history), 2 in `stats-provenance` (the champion catalog and the source copy still name the previous
  provider), and 1 that pins today's feed as global copies. None is fixed or hidden in this round; on the branch's
  own feeds all 791 pass.
- Against round 2: `npm test` counts 794 tests, not 790 (this round's four new tests); everything else is the same
  count. The 3 skipped vitest tests and the 3 skipped Python tests are round 2's (`../r2/INDEX.md`).
- The decision and overlay APIs answer 500 with the switch on in both runs, as in round 2: they build a Supabase
  client and no Supabase URL or key exists locally. `--expect on` does not read them; `--expect off` requires 503,
  which the switch returns before any client is built.
- Validator warnings, each log identical to round 2's: branch: the 4 unreviewed kit tags; candidate: the same, plus
  "champion augment win rates are now champion-specific (7/20082 equal to global); re-run
  scripts/model/interaction_spread.py and revisit the pooling fallback".
- Synergy API for the two cited augments (`ARAM_MountainSoul`, `Ability_SelfAOE_DoubleCast`), `<crawl>-fetches.log`:
  branch `{"available":false,"reason":"no-champion-rates"}`; candidate
  `{"available":false,"reason":"population-mismatch"}`; both 503 `augment-stats-unavailable` with the switch off.
- Champion pages as an anonymous visitor (`pages-summary.json`): every count is round 2's, and every page has round
  2's size; each page's sha256 differs from round 2's on both sides, as each build's own ids do. On neither the
  branch nor the candidate do they render a `data-wr-scope` cell, an augment-number marker, "Seen" or a "PR"/"Pick
  Rate" label: the ranked list is members-only. Branch, switch on: 180 to 191 augment grade chips per page, each
  labelled across all champions; switch off: none, "Grades are unavailable right now.". Candidate, switch on and
  off: no chip, "Grades are unavailable right now." (the score pack is null).
- Members' ranked list (`member-render-rows.json`): byte-identical to round 2's on both sides
  (`../r2/site/<x>/member-render-rows.json`, round 1's too). Candidate (semantics `champion-specific`): every row
  prints the champion's own pair WR or "—", no "across all champions" caption, no PR; some printed values are pair
  WRs measured on patch 26.18, printed without a patch. Branch (semantics `global-copy`): every row prints the
  all-champion WR under the caption, except `ARAM_RabbleRousing`, "—" on lux, leona and yuumi (retired: no WR is
  served for a retired augment, as before round 1's change).
