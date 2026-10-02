# PR #77 (ARAMGG lane) — frozen 16.19.2 consumer-fix replay, 2026-10-02

Brief: the owner's "Frozen 16.19.2 Replay Runbook" of 2026-10-02 (§1–34).
Branch: `fix/aramgg-frozen-consumers`, from the proof packet (`29747f3`, branch `claude/aramgg-production-proof`).
Round 1: `c644e05` (red tests, written first) and `a6f8abc` (the fix). Round 2, after round 1's reconciliation
failed: `bdaf68b` (red tests) and `449cd83` (the fix), then `cfc00e1` (red test) and `50f3575` (completing the
fix). Round 3, after round 2's reconciliation failed: `40dd28a` (red tests) and `96fe62c` (the fix), the code under
review.
Nothing was merged. `WASFUN_ARAMGG_LANE` was not turned on. No ARAMGG request was made, no credit was spent, and
nothing in production changed: every replay read the preserved archive of paid run 36798238905 with the key unset
and the network denied.

Evidence: [`2026-10-02-pr77-frozen-consumer-replay/`](2026-10-02-pr77-frozen-consumer-replay/). Round 1's frozen
evidence is its top level (`INDEX.md`), round 2's is `r2/` (`r2/INDEX.md`), round 3's is `r3/` (`r3/INDEX.md`); each
INDEX names the command behind each frozen file. Added after each round's freeze, never over a frozen file:
`review-r1/`, `review-r2/` and `review-r3/`, each with `bundle/` (the verifier's output the reviewers read),
`freeze.json`, `frozen-SHA256SUMS` (the frozen bundle's own SHA256SUMS), `reviews/` (both briefs and reviews, the
Herdr session's approval log, scrollback, screens and command audit) and `reconciliation/` (with the mechanical
reproductions of each blocker only one reviewer named); `review-r3/` adds `final/` (the §30 rerun: `final-gate.json`,
`verify.log`, `temp.txt`; and `not-promotable.log`) and `frozen-replay-approval.json`. Not committed: the raw ARAMGG
archive, the candidate feeds (17 MB), the replay directories, Herdr's own scratch replays
(`reviews/herdr-work-manifest.txt` lists each file with its sha256) and the reconcile tool's production-shaped
`approval.json` (round 3's is recorded by hash, `review-r3/reconciliation/approval-deleted.txt`). Each round's
`freeze.json` holds the sha256 of each frozen file.

## Result

| §34 | |
|---|---|
| Frozen release | 16.19.2 |
| Paid requests during this fix round | 0 |
| Credits spent | 0 |
| Production changes | 0 |
| PR #77 merged | no |
| ARAMGG production lane | off |
| Deterministic verifier | PASS |
| Astra High | PASS |
| Herdr | PASS |
| Reconciliation | PASS |
| Defect 1 — synergy provenance | CLEARED |
| Defect 2 — champion pair WR display | CLEARED |
| Defect 3 — snapshot denominator/provenance | CLEARED |
| Remaining production blockers | grades/history (the score pack still disappears over an ARAMGG feed: production proof remains incomplete; `npm test` over the candidate fails the same 15 tests), champion catalog/header and source copy still arammayhem's, population and outcome-patch labelling, "PR" on the all-champion appearance rate, synergy without a comparable baseline, the score paths without a pair contract, ingest tolerance, and ARAMGG's written answer on rights (§32, below) |

Round 3 passed the whole gate (§29) at `96fe62c` over the frozen candidate (digest
`cf877bd307ecd1a0d76bc09f00c80deb0e27a86bc87886a415a7fc6fe9ebb2fb`). `review-r3/frozen-replay-approval.json`
records that the three frozen consumer defects passed the full verifier/reviewer gate. It does not approve a
production rollout and it is not a promotion approval: the repository's own `promote_candidate` refuses it before
any write (`review-r3/final/not-promotable.log`). Nothing feeds it into promotion, and it approves none of the issues
in §32.

Definition of done, each read from the frozen evidence: release 16.19.2; 173 of 173 champions mapped; the 21,644
pair rows unchanged (both feeds byte-identical to the paid run's); the 20,082 measured pair WRs unchanged, all
20,082 reproduced by their wins/games (largest difference 0.005 points); significance between WORLD pair WRs and
the Tencent CN baseline: 0 (all 195 live augments answer `population-mismatch`, `r3/repro/original-cleared-report.json`);
significance across patches: 0 (no row reaches a test, and the patch guard's controls answer `patch-mismatch`);
champion-page values come from the champion's own pair rows, a missing pair WR never becomes the global WR, and pair
appearance stays "Seen"; every measured snapshot WR keeps its wins/games and outcome provenance
(`snapshot-completeness`: 20,082 of 20,082). Review blindness held: the sealed directory was mode 000 before and
after Herdr's session (`review-r3/reviews/sealed-before.txt`, `sealed-after.txt`), and none of Herdr's commands
named it (`herdr-commands.json`: 0). The run stops here: no further ARAMGG credit and no production change until
the remaining production and model decisions are resolved.

## Round 1: the three defects and the change

| defect (original ids) | cause | change (`a6f8abc`) | regression tests (red at `29747f3`, green at `a6f8abc`) |
|---|---|---|---|
| 1. Synergy provenance (astraHigh A1, herdr B2) | `computeSynergy` tested each WORLD client-upload pair WR against the Tencent CN all-champion WR (no game count): 355 rows listed as significant, 20 of them from patch 26.18 | a pair WR is compared with the all-champion WR only when both state the same population and patch and the baseline carries its own game count; otherwise synergy fails closed (`population-mismatch`, `patch-mismatch`, `missing-outcome-provenance`, `baseline-without-denominator`). "Measured" is the pair accessor's one test (wins/games reproduce the rate); a champion listing an augment twice is not tested. No statistical adjustment across populations was invented | `aramgg-synergy-provenance.test.ts` |
| 2. Champion pair WR display (herdr B1) | the members' "Ranked for this champion" list printed `loadAugmentStats().byId.get(id).wr`, the all-champion WR | the list prints `DisplayWinRate`: the champion's own pair WR under champion-specific semantics, "—" when the pair is missing, unpublished, duplicated or not reproduced by its counts, and the all-champion WR only under the "across all champions" caption otherwise. The feed's semantics decide, never the provider's name. The pair stat names its appearance population apart from the WR's population, patch and date | `aramgg-pair-display.test.ts`, `champion-page-ranked-wr.test.ts` |
| 3. Snapshot denominator/provenance (astraHigh A2) | `stats_snapshots.slim()` kept each pair WR and dropped its wins, games and outcome provenance; the verifier only checked snapshot = slim(feed) | `slim()` keeps `wins`, `games`, `population`, `winRatePopulation`, `winRatePatch`, `winRateDate`, `winRateGeneratedAt` and `winRateMinimumGames` where the row carries them; `validate_snapshot_outcomes` judges a snapshot on its own terms and against its source feed, never against `slim()`, and runs in `validate_stats_feeds.py` and in the verifier's new `snapshot-completeness` check. The gzip header's OS byte is fixed to 3 | `scripts/test_stats_snapshots.py` |

Existing tests were adapted only to the new signatures (`computeSynergy` takes the `AugmentStat`; pair rows name
`appearancePopulation`); no expected outcome changed. No provider data, no verifier expectation and no file under
`data/` or `public/data/` changed (`diff/fix.stat`).

Round 1 froze with digest `152323ed82a3a42f4e0bb700c5ea4d187c0fffb086d0ca0c719b684bd65a0c04` (306 files). Verifier
PASS (25 required checks); Astra High FAIL; Herdr FAIL, reviewing blind; reconciliation FAIL with eight confirmed
blockers (`review-r1/reconciliation/reconciliation.json`). Both reviewers named four: Q3, Q4 and Q16 (projections
that keep a pair WR dropped its evidence) and Q19 (a replay's candidate depended on what the checkout held). One
reviewer named four more, each confirmed by a mechanical reproduction (`review-r1/reconciliation/reproductions/`):
astraHigh:A2 (a WR counted as measured within 0.06 points of its counts: 60.059 from 3000/5000 printed 60.1%),
astraHigh:A3 (partly unstated populations accepted as known and comparable), astraHigh:A5 (with
`WASFUN_AUGMENT_STATS=off` the members' ranked list and the pool highlights still printed oracle scores and their
breakdowns) and herdr:B1 (synergy rows and the member synergy API dropped wins and outcome provenance). The three
questions where the reviews contradicted each other (Q6, Q11, Q18: blocker against ok) were each decided by those
reproductions, none by preference. Nothing was approved.

## Round 2: round 1's blockers and the change

| round 1 blocker | change (`449cd83`; A3 completed in `50f3575`) | red (`r2/red/`), green at `50f3575` (`r2/green/`) |
|---|---|---|
| Q3, Q4, Q16 and herdr:B1: projections that keep a pair WR drop its evidence | `SynergyRow` keeps `wins`, `games`, `population`, `patch`, `date`, `generatedAt`, `minimumGames` (the member API spreads it); the pair accessor and the champion display value keep `winRateGeneratedAt`/`generatedAt` and `winRateMinimumGames`/`minimumGames` | `aramgg-synergy-provenance`, `broadcast-augment-stats`, `aramgg-pair-display` |
| Q3 and astraHigh:A2: "measured" within 0.06 points | a WR counts as measured only when its wins/games reproduce it within half a unit in the last place it is published to (two places at least) plus float slack, the verifier's own `rate_tolerance`; over the candidate no row is affected (20,082 of 20,082 within it) | `aramgg-pair-display`, `aramgg-synergy-provenance` |
| astraHigh:A3: partly unstated populations taken as known | a population is known only as one stated source and one stated region (`<source>/<region>`, as the lane writes it); a missing, blank, extra or "unstated" part, in any case, answers `missing-outcome-provenance` | `aramgg-synergy-provenance` |
| astraHigh:A5: oracle scores with the switch off | the champion page grades nothing while the switch is off: no ranked rows, no highlights | `champion-page-ranked-wr` |
| Q19: a candidate depending on the checkout | a candidate never reads the checkout's history: both snapshots always, first seen at its own clock; promotion refuses to replace this lane's snapshot of a day with other bytes (write-once) or to restamp an observation the checkout already serves | `test_aramgg_mapping` (three tests) |

Before round 2's freeze, its own check of the A3 fix found populations `449cd83` still took as known: a single part
("WORLD"), an extra part, a blank part, or "unstated" in another case. `cfc00e1` adds the red test
(`r2/red/vitest-red-2.log`: 1 failed of 12 over `449cd83`) and `50f3575` the fix; every record that depends on the
code was regenerated at `50f3575` before the freeze.

Round 2 changed existing expectations only to require more: the synergy rows expected by round 1's tests and by
`main`'s `broadcast-augment-stats` keep their WR, lift and games and must now also carry the wins and outcome
provenance, and round 1's own switch-off test, which expected rows printing "—", now expects no ranked row, no
score and no breakdown, beside a switch-on control that the scores exist. `scripts/aramgg_verify.py` is unchanged
since `a6f8abc`, no provider data changed, and no file under `data/` or `public/data/` changed (`r2/diff/whole.stat`).

## Round 2: reviews and gate

Round 2 froze with digest `4fe4dbf89d4c8a122ef8a71c7bb38d97f0afc2a7af703407f0e087b7c79296e1` (407 files). Verifier
PASS (25 required checks); Astra High FAIL; Herdr PASS, reviewing blind; reconciliation FAIL with one confirmed
blocker (`review-r2/reconciliation/reconciliation.json`): astraHigh:A1 (Q7), synergy took two equal outcome patches
that are not patches (" ", "unstated") as one known patch and tested the pair, through the consumer and the member
synergy API. The frozen candidate does not reach it: every measured pair is a WORLD client upload against a Tencent
CN baseline, `population-mismatch` before a patch is read. Herdr answered Q7 ok; the contradiction was decided by a
mechanical reproduction at `50f3575` (`review-r2/reconciliation/reproductions/`), not by preference: each of eight
unknown forms, the same on both sides, was tested and listed a qualifying row, and the member API served the
"unstated" row. Every other question agreed (Q17 a risk for both, the rest ok). Herdr's five findings of its own
(H1, H4, H5, H8, H10) are residual risks: score-pack and model paths that grade from all-champion rates or carry no
pair population/patch contract, inactive over this history-free candidate, and a snapshot byte check that shares
`slim()`, backed by independent field checks. Astra named one more: the same check took a baseline game count that
is not a whole number. Nothing was approved; round 3 follows (§22).

## Round 3: round 2's blocker and the change

| round 2 blocker | change (`96fe62c`) | red (`r3/red/`), green at `96fe62c` (`r3/green/`) |
|---|---|---|
| astraHigh:A1 (Q7): equal outcome patches that are not patches (" ", "unstated") passed as one patch, through the consumer and the member synergy API | an outcome patch is known only when it parses as a patch (`parsePatch`, the project's one patch grammar), on both sides; a blank, a sentinel or a malformed one answers `missing-outcome-provenance`. Equal known patches still compare by their string (26.19 against 26.19.1 is a patch mismatch) | `aramgg-synergy-provenance` (consumer and member API, with controls) |
| the residual risk named with it: a baseline game count that is not a whole number taken as its denominator | the baseline's denominator is a whole number of games above zero | `aramgg-synergy-provenance` |

`40dd28a` adds the red tests (`r3/red/vitest-red.log`: 3 failed of 16 over `50f3575`); `96fe62c` the fix. No existing
expectation changed (round 3 only adds tests), `scripts/aramgg_verify.py` is unchanged since `a6f8abc`, the
candidate is byte-identical to rounds 1 and 2 (every measured pair answers `population-mismatch` before a patch is
read), and no file under `data/` or `public/data/` changed (`r3/diff/whole.stat`). The feed validator still does not
check that an outcome patch is a patch: the lane writes one only through `patch_from_client_version`, which refuses
a malformed client version, and synergy now fails closed on any that is not a patch.

## Round 3: reviews and gate

Round 3 froze with digest `cf877bd307ecd1a0d76bc09f00c80deb0e27a86bc87886a415a7fc6fe9ebb2fb` (510 files). Verifier
PASS (25 required checks); Astra High PASS; Herdr PASS, reviewing blind; reconciliation PASS with no confirmed
blocker, no contradiction and nothing unresolved (`review-r3/reconciliation/reconciliation.json`). Astra's first
attempt stopped at Codex's usage limit without writing a review; it was rerun with the same prompt after the limit
reset, and both runs are kept (`review-r3/reviews/astra-high/`, `attempt-1/`). The two reviews agree on 18 of the 20
questions (Q17 and Q20 a risk for both, the rest ok). On Q10 and Q13 Astra answered risk and Herdr ok, but the facts
under both answers agree and were checked mechanically (`review-r3/reconciliation/question-comparison.md`):

- Q10: the champion page prints the champion's own pair WR without its outcome patch. Of the 20,082 measured rows,
  4,142 are patch 26.18, 486 are 26.17 and 72 state none. Herdr lists the same fact as a residual risk.
- Q13: an unchanged score-pack path (`src/lib/score/pack.ts`; the same line is on `main`) passes pair appearance
  into the pick rate. It is inactive over this candidate: the score pack is null, and all 10 crawled candidate pages
  show no grade and no pick-rate label.

Both are residual risks (§32). Herdr's own findings H4, H8 and H10 are residual risks too:

- H4: the champion movers' history screen carries no outcome population.
- H8: a snapshot byte check shares `slim()`. Independent field checks back it, and one unchanged test that pins
  production's global copies fails visibly over the candidate.
- H10: scoring and catalog surfaces are left to the migration.

No reviewer named a blocker of its own, so §28 had nothing to reproduce. Herdr's brief and the frozen bundle hold the
earlier rounds' reconciliations by design: §23 asks for each earlier blocker to be shown cleared, and round 2's
names its Astra blocker. This round's Astra review stayed sealed until Herdr's review was hashed.

The final gate (§30) reran the frozen repository's verifier over the frozen candidate in the no-network sandbox. It
passed, its output was identical to the frozen bundle's, and every §30 item passed (`review-r3/final/final-gate.json`).
The verifier's feed-validator copy cannot remove its read-only temp copies. The gate's were made in a disposable
directory and removed (`final/temp.txt`). `frozen-replay-approval.json` was then written.

## Remaining production issues (§32)

These are outside the three defects. The reviews of this replay do not decide them, and `frozen-replay-approval.json`
does not approve them.

- **Grades and history: production proof remains incomplete.** Over this candidate the score pack still
  disappears: `loadScorePack()`, `loadChampionLetters()` and `loadChampionHistory()` are null over an ARAMGG feed,
  because the model expects arammayhem's history and ARAMGG publishes none (C1 of the proof run). `npm test` over
  the candidate fails the same 15 tests in all three rounds as in the proof run's candidate suite (12 of them this
  cause; `r3/site/candidate/npm-test.log`), and the champion pages show no grade and say "Grades are unavailable
  right now." with the switch on and off (`r3/site/candidate/pages-summary.json`; over production's feeds the same pages
  show 180 to 191 augment grade chips each, `r3/site/branch/pages-summary.json`). No round fixes or hides it.
  When grades return, the Pick screen, champion plans and Swap check, which grade from the all-champion augment
  rates, need the same review of whose WR they show; over this candidate they show nothing.
- **Tencent CN / WORLD labelling.** Each pair row mixes populations: rates, appearance, rank and tier are Tencent
  CN; the WR with its wins and games is a WORLD client upload with its own game patch and date. Every row keeps
  both labels (feed, consumers, snapshot), but no page says which population a number measured. The champion page
  prints the champion's own pair WR, and of the 20,082 measured rows 4,142 are patch 26.18, 486 are 26.17 and 72
  state no patch: the display model keeps each row's patch and date, but the page prints no patch beside the value.
  How to label populations and older patches is an owner decision. Both round-3 reviews count the same rows
  (Astra's Q10, a residual risk).
- **Synergy stays unavailable.** In production today it is off because the committed feeds' champion rows are
  global copies: the API answers `{"available":false,"reason":"no-champion-rates"}`
  (`r3/site/branch/killswitch-on-fetches.log`). Over this candidate it stays off for every augment: all 195 live
  augments, each with a measured champion pair, answer `population-mismatch` (WORLD pair WRs against a Tencent CN
  baseline that publishes no game count; `r3/repro/original-cleared-report.json`, and the API in
  `r3/site/candidate/killswitch-on-fetches.log`; the method before the fix listed 355 rows). Turning it on needs a
  comparable baseline (same population and patch, with its own games) or a different method, which this replay was
  told not to invent; the method's z statistic also takes the all-champion WR as exact, without its own sampling
  error. `synNoChampionRates` ("The current
  source only publishes the rate across all champions") would be imprecise for a champion-specific feed with no
  testable pair; over this candidate no augment is in that case.
- **"PR" on the all-champion appearance rate.** The all-champion appearance rate keeps the label "PR" (and the
  augment list's "WR and PR across all champions" caption) on Home and Augments, with a denominator ARAMGG does not
  define; `main` already does this with arammayhem's value. Pair appearance stays "Seen". Unchanged by this replay.
- **Champion header and catalog.** The champion catalog (Home/Champions win rates, the champion header) still comes
  from arammayhem (`stats-provenance`: "the champion catalog (Home/Champions win rates) comes from that provider
  too" fails over the candidate). Over an ARAMGG candidate the header would pair arammayhem's champion WR with
  ARAMGG's date. That moves with the catalog switch, not decided here.
- **Source copy.** The site's copy still names arammayhem as the source of its statistics (`common.dataSource`,
  `home.lead`, `augList.lead`, `tierList.lead`, `method.sources_p`, `method.provenance`, `memberPage.faqDataA`,
  `contact.dataBody`, `about.dataBody`) and describes its per-champion copies of the global rate
  (`planMeter.footnote`, `pick.legendSource`, `augList.synNoChampionRates`). Over this candidate Home and Augments
  would print ARAMGG's numbers under "Stats from arammayhem.com" / "from arammayhem.com". `stats-provenance` ("the
  source copy names that provider in every locale") fails over the candidate. Unchanged; it moves with the
  provider switch.
- **Ingest tolerance.** The lane's batch validator still accepts a pair WR its wins/games reproduce within 0.51
  points (`scripts/aramgg_adapter_contract.py`, `RATE_TOLERANCE_PCT`), coarser than the half unit in the last
  published place that the consumers and the verifier now require. Over this candidate every one of the 20,082
  measured WRs is within the half unit, so nothing is affected now; a future fetch could pass ingest with a row the
  consumers then show as unavailable.
- **Champion movers.** The champion movers / 24 h change surfaces compare patches over the history model without
  outcome-population checks; they are pre-existing, unchanged, and make no claim over this history-free candidate.
- **Rights and product.** ARAMGG's written answer on use of its data is still owed; the lane stays off until it
  arrives. Whether ARAMGG-derived numbers ship at all, and in what form, is the owner's decision.
- **Score and model paths without a pair contract.** Round 2's Herdr review names paths that take pair or
  all-champion rates with no outcome population or patch contract: the score engine's augment posteriors
  (`src/lib/score/engine.ts`), the score pack's tier lists and pick payload (`src/lib/score/pack.ts`,
  `src/lib/score/pick-payload.ts`), a synergy rule no page uses (`src/lib/score/stability.ts`, imported only by its
  tests) and the model's interaction analysis (`scripts/model/interaction_spread.py`). Over this candidate none is
  active (the score pack is null), so none makes a claim here; each needs the same population and patch review
  before grades return. Round 3's Astra review adds one more (Q13, a residual risk): the score pack passes each
  pair's `appearanceRate` into `listed`, which the pick payload and the champion plans show as the pick rate
  ("PR"). Unchanged from `main` and inactive over this candidate, it would show pair appearance as PR once
  grades return; restoring grades needs that denominator and label reviewed first.

## Lifecycle as run

Times are UTC, as in the records (Taipei is UTC+8). Every command ran with `ARAMGG_DATA_API_KEY` and
`WASFUN_ARAMGG_LANE` unset. Replays and verifier runs ran under
`sandbox-exec -p '(version 1)(allow default)(deny network*)'` (positive control: `fixed/sandbox-control.log`,
`r2/fixed/sandbox-control.log`).

Round 1:

| Step | How | Evidence |
| --- | --- | --- |
| preserve | the paid run's artifact `aramgg-paid-36798238905` (id 11134512951; 179 archive files, the run's four candidate files, `run-meta.json`), extracted outside the repository; never committed | `identity/identity.json` (zip sha256, archive tree digest) |
| baseline replay | `fetch_aramgg_stats.py --enable --replay` at `29747f3` (`--replay` never fetches; no key; network denied; `--as-of` = the paid fetch's start): both feeds byte-identical to the paid run's, both snapshots identical after gunzip (gzip OS byte only); the verifier passes 24/24 and its bundle equals the proof packet's except those snapshot hashes | `baseline/` |
| red tests | `c644e05`, written before any fix, run over `29747f3`: vitest 24 of 24 new tests fail; `test_stats_snapshots` 2 failures, 13 errors (of 18). The proof packet's own reproduction re-run over the frozen candidate: byte-identical report (the four blockers reproduce) | `red/` |
| fix | `a6f8abc` | `diff/` |
| fixed replay | the same replay at `a6f8abc`: both feeds byte-identical to the paid run's; both snapshots differ (the fix). A second replay from a clean `git archive a6f8abc`: all four files byte-identical to the first | `fixed/` |
| green tests | the new tests and the touched suites over the fixed replay: vitest 52 of 52 (5 files), `test_stats_snapshots` 18 OK | `green/` |
| verifier | `aramgg_verify.py` over the fixed candidate: PASS, 25 required checks (the new `snapshot-completeness` included); negative controls: the same verifier over the paid run's candidate and over the baseline replay FAILs `snapshot-completeness` | `fixed/verify*.log` |
| original blockers (§23) | the proof packet's reproduction questions asked of the fixed code over the fixed replay, then one mechanical verdict per blocker: astraHigh:A1, astraHigh:A2, herdr:B1, herdr:B2 all `cleared` | `repro/` |
| full gates (§24) | the proof run's §16 suite on the branch and in a disposable worktree with the candidate written in by promotion's own write path; kill-switch crawls on and off; the five champion pages; the members' ranked list rendered | `site/` |
| freeze (§22) | identity written, absolute paths rewritten, then `proof/{bundle,candidate,archive}` + `aramgg_reconcile.py freeze` + `SHA256SUMS`; `proof/` and the repository snapshot made read-only | digest `152323ed…0c04` |
| reviews (§25–27) | Astra High (sealed until Herdr's review was hashed), then Herdr, blind | `review-r1/reviews/` |
| reconciliation (§28) | FAIL: eight confirmed blockers (above); round 2 follows (§22) | `review-r1/reconciliation/` |

Round 2:

| Step | How | Evidence |
| --- | --- | --- |
| red tests | `bdaf68b` over `a6f8abc` and round 1's candidate: vitest 11 failed of 52; `test_aramgg_mapping` 3 failures of 42. Then `cfc00e1` over `449cd83`: 1 failed of 12 | `r2/red/` |
| fix | `449cd83`, then `50f3575` | `r2/diff/` |
| fixed replay | the same replay at `50f3575`: 173 of 173 mapped; all four files byte-identical to round 1's replay. The same replay from four `git archive 50f3575` checkouts whose `data/internal` holds nothing of the lane, this candidate, the paid run's candidate, or this candidate's feeds first seen a week earlier: all identical, `data/internal` unchanged; at `a6f8abc` only the clean checkout is identical | `r2/fixed/` |
| green tests | vitest 58 of 58 (5 files) over this round's replay; `test_aramgg_mapping` and `test_stats_snapshots` 103 OK | `r2/green/` |
| verifier | PASS, 25 required checks (`aramgg_verify.py` unchanged since `a6f8abc`); negative control over the paid run's candidate: FAIL | `r2/fixed/verify*.log` |
| original blockers (§23) | the proof run's four, asked of `50f3575`: all `cleared` (round 1's unchanged check says B1 `open` on shape alone: it does not expect the two fields this round adds; its stricter successor says `cleared`) | `r2/repro/original-*` |
| round 1's blockers | round 1's reproduction inputs asked of `50f3575` in the disposable worktree, one mechanical verdict each: all eight `cleared`; negative control at `a6f8abc`: seven `open` (Q19 is decided from the replay logs, whose own negative control is `r2/fixed/checkouts-negative.log`) | `r2/repro/r1-*` |
| full gates (§24) | as in round 1 (results in `r2/INDEX.md`): the branch passes every step; over the candidate every step passes except `npm test`, the same 15 failures | `r2/site/` |
| freeze (§22) | `freeze_bundle_r2.py`: round 1's frozen evidence checked unchanged first; identity; `proof/` and `repo/` read-only | digest `4fe4dbf89d4c8a122ef8a71c7bb38d97f0afc2a7af703407f0e087b7c79296e1` (407 files) |
| reviews (§25–27) | Astra High (sealed until Herdr's review was hashed), then Herdr, blind, in a new Codex session: the supervisor approved 8 commands and escalated 13, of which 12 were approved and 1 denied by hand; each of the 21 commands in Codex's own session record has its log entry. One approved command (`python -m unittest test_aramgg_mapping test_stats_snapshots`, 15:47:30Z) wrote outside Herdr's area: its tests made 42 temporary directories in the system temp directory (copies of the frozen files, kept read-only, so left behind); nothing in the run directory changed. It was logged as a note during the session (`herdr-approvals.jsonl`, 15:50:02Z) and the 42 directories were removed after it, at about 00:14 on 2026-10-03 local time (UTC+8), a removal the hashed log does not hold; from round 3 the supervisor hands any test runner or temp-file code to a person | `review-r2/reviews/` |
| reconciliation (§28) | FAIL: one confirmed blocker, astraHigh:A1 (Q7), decided by its mechanical reproduction; round 3 follows (§22) | `review-r2/reconciliation/` |

Round 3:

| Step | How | Evidence |
| --- | --- | --- |
| red tests | `40dd28a` over `50f3575` and round 2's replay: vitest 3 failed of 16 (`aramgg-synergy-provenance`) | `r3/red/` |
| fix | `96fe62c` | `r3/diff/` |
| fixed replay | the same replay at `96fe62c`: 173 of 173 mapped; all four files byte-identical to round 2's replay; the four checkout states identical, `data/internal` unchanged; at `a6f8abc` only the clean checkout is identical | `r3/fixed/` |
| green tests | vitest 62 of 62 (5 files); `test_aramgg_mapping` and `test_stats_snapshots` 103 OK | `r3/green/` |
| verifier | PASS, 25 required checks (`aramgg_verify.py` unchanged since `a6f8abc`); its output identical to round 2's; negative control over the paid run's candidate: FAIL | `r3/fixed/verify*.log` |
| original blockers (§23) | the proof run's four, asked of `96fe62c`: all `cleared` (round 1's unchanged check: B1 `open` on shape alone, as in round 2) | `r3/repro/original-*` |
| round 1's blockers | round 1's reproduction inputs asked of `96fe62c`: all eight `cleared`; negative control at `a6f8abc`: seven `open` | `r3/repro/r1-*` |
| round 2's blocker | round 2's own reproduction, unchanged, asked of `96fe62c`: astraHigh:A1 `cleared` (all eight forms refused, the member API refuses, the controls hold); negative control at `50f3575`: `open` | `r3/repro/r2-*` |
| full gates (§24) | as in rounds 1 and 2 (results in `r3/INDEX.md`): the branch passes every step; over the candidate every step passes except `npm test`, the same 15 failures | `r3/site/` |
| freeze (§22) | `freeze_bundle_r3.py`: round 1's and round 2's frozen evidence checked unchanged first; identity; `proof/` and `repo/` read-only | digest `cf877bd307ecd1a0d76bc09f00c80deb0e27a86bc87886a415a7fc6fe9ebb2fb` (510 files) |
| Astra High (§25–26) | first attempt 17:10:21Z–17:22:00Z: exit 1 at Codex's usage limit, no review written. A structural check that printed no content confirmed it, and the attempt was kept, sealed, as `attempt-1/`. Rerun with the same prompt after the limit's reset, 20:21:27Z–20:38:25Z: exit 0. Before Herdr began, its review was hash-checked and parsed for structure only (readable, 0 structural problems); no verdict or content was printed. Sealed (mode 000) until Herdr's review was hashed | `review-r3/reviews/astra-high/` (`attempt-check.txt`) |
| Herdr (§27) | blind, in a new Codex session, 20:44:42Z–21:08:05Z, sandbox workspace-write with network access off, commands waiting for approval (`herdr-commands.json`). The user's Codex config had changed its default model after round 2. The first start, on that default, was quit before any message; the second gave rounds 1 and 2's model and effort on the command line (`herdr-startup.txt`). Supervisor: round 2's plus one rule, which hands test runners and temp-file code to a person; no revision during the round. Codex's session record holds 30 commands. The supervisor approved 8 and escalated 20; by hand, 19 were approved and 1 was denied (a verifier `--out` outside Herdr's area, which Herdr ran again inside it). The 2 commands without a log entry were in a call Codex aborted when its first command was denied, and they never ran. Each by-hand reason is in `herdr-approvals.jsonl`, with one note (a screen line-wrap that read as "rename"). One supervisor-approved command (the verifier, 20:47:52Z, without TMPDIR) left copies of the two frozen candidate snapshots in the system temp directory. The new rule reads command text and Herdr's own scripts, not repository code. The copies were found after the session, recorded and removed at 21:10:37Z, before unsealing (`herdr-temp-cleanup.txt`) | `review-r3/reviews/` |
| reconciliation (§28) | unsealed at 21:11:45Z, after Herdr's review was hashed; both reviews' hashes verified. PASS: no confirmed blocker, no contradiction, nothing unresolved. Q10 and Q13 (Astra risk, Herdr ok) are residual, their facts checked. The reconcile tool's promotion-shaped `approval.json` was recorded by hash and deleted | `review-r3/reconciliation/` |
| final gate (§30) | `final_gate.py`: the frozen bundle unchanged (SHA256SUMS and the freeze digest). The verifier was rerun from the frozen repository snapshot in the no-network sandbox, key and lane unset, with TMPDIR a disposable directory: PASS, output identical to the frozen bundle's, all 17 items PASS | `review-r3/final/` |
| approval (§31) | `frozen_approval_r3.py`: all 11 conditions PASS, `frozen-replay-approval.json` written. The repository's own `promote_candidate` refuses it before any write, and the scratch data directory stays empty | `review-r3/frozen-replay-approval.json`, `review-r3/final/not-promotable.log` |
