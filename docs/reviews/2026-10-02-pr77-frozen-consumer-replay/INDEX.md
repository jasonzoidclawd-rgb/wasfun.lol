# Frozen 16.19.2 consumer-fix round: evidence index

Zero-credit replay of paid run 36798238905 (ARAMGG release 16.19.2, artifact `aramgg-paid-36798238905`, id
11134512951). This round fixes the three consumer defects the proof run's review confirmed (synergy across
populations and patches, the members' champion page printing the all-champion WR, the champion snapshot dropping
wins/games/provenance) and re-runs the deterministic verifier and the full gates over the replayed candidate. It
approves nothing for production.

Every command ran with `ARAMGG_DATA_API_KEY` and `WASFUN_ARAMGG_LANE` unset. Replays and verifier runs ran under
`sandbox-exec -p '(version 1)(allow default)(deny network*)'`; `fixed/sandbox-control.log` is the positive control
(the same profile refuses an outbound connection). No ARAMGG request was made; no credit was spent; nothing under
`data/` or `public/data/` changed on the branch (`diff/fix.stat`).

Names used in the logs:

- `$FROZEN`: `~/wasfun-preservation/aramgg-paid-36798238905/extracted`, the preserved artifact of the paid run
  (`archive/` = every raw payload and `run.json`, `candidate/` = the run's own four candidate files,
  `run-meta.json`). The runbook's `$FROZEN/run/run-meta.json` is `$FROZEN/run-meta.json` in this layout.
- `$W`: the implementation worktree (branch `fix/aramgg-frozen-consumers`); `.frozen-baseline/`,
  `.frozen-fixed/` and their `-verifier/` siblings are untracked replay outputs there, never committed.
- `<scratch>`: this session's scratch directory; `~`: the home directory.
- `AS_OF` = `2026-10-01T00:51:59.150601+00:00`, the paid run's own fetch time, so replays are byte-comparable.

## identity/

- `identity.json`: implementation branch, SHA and commits; base (the proof packet, 29747f3); `origin/main`;
  PR #77 head and merge state (`gh pr view 77`); the paid run (run id, git SHA, artifact zip sha256, release,
  fetch time); archive file count and tree digest; candidate sha256 beside the paid run's own (the two feeds are
  identical, the two snapshots differ: the fix); the verifier's verdict and check count; counts; this round's
  zero-request / zero-credit / zero-production-change record.
- `repo-snapshot.sha256`: sha256 of every file of the repository snapshot the reviewers read (`git archive` of the
  implementation commit, the earlier review packet left out).

Both are written by the freeze step, immediately before the bundle is copied.

## diff/

- `fix.diff`, `fix.stat`: `git diff 29747f3 a6f8abc` (the whole change: red tests, then the fix).
- `commits.txt`: `git log --format=...` of the two commits.

## baseline/ (code 29747f3, before the change)

- `replay.log`: `fetch_aramgg_stats.py --enable --replay --expect-champions 173 --archive-dir $FROZEN/archive
  --candidate-dir $W/.frozen-baseline --as-of $AS_OF` (sandboxed; `--replay` never fetches).
- `sandbox-control.log`: the sandbox profile refuses an outbound connection.
- `cmp.log`: the baseline replay against the paid run's candidate: both feeds identical; both snapshots identical
  after gunzip (the gzip header's OS byte differs between the runner and macOS).
- `sha256.txt`: sha256 of both.
- `verify.log`: `aramgg_verify.py --archive $FROZEN/archive --candidate .frozen-baseline --out
  .frozen-baseline-verifier --run-meta $FROZEN/run-meta.json --expect-champions 173` (sandboxed).
- `bundle-vs-proof-packet.log`: the baseline verifier's bundle against the proof packet's own: identical except
  the snapshot hashes (the OS byte above).

## red/ (tests c644e05 over code 29747f3)

- `vitest-red.log`, `unittest-red.log`: the new tests fail before the fix (commands in each log's header;
  `ARAMGG_CANDIDATE` points the frozen-candidate tests at the baseline replay).
- `original-repro.log`, `original-repro-report.json`: the proof packet's own reproduction
  (`original/repro-reviewer-blockers.test.ts.txt`, unchanged, as a temporary test file) over the frozen
  candidate: the blockers reproduce as the packet recorded them (the report is byte-identical to
  `original/repro-report.json`).
- `a2-original.txt`, `a2-baseline.txt`: `repro/a2_snapshot_check.py` over the paid run's candidate and the
  baseline replay: the champion snapshot keeps 20,082 measured WRs and drops wins, games and outcome provenance
  from all of them.

## green/ (implementation a6f8abc)

- `vitest-green.log`, `unittest-green.log`: the same tests (and the touched existing suites) pass after the fix,
  over the fixed replay.

## fixed/ (implementation a6f8abc)

- `replay.log`: the same replay command as baseline, into `$W/.frozen-fixed`.
- `sandbox-control.log`: the positive control again.
- `cmp.log`: the fixed replay against the paid run's candidate: both feeds byte-identical; both snapshots differ
  (the fix: the augment snapshot keeps each row's `population`, the champion snapshot each pair row's wins, games
  and outcome provenance, all of which the old slim dropped).
- `sha256.txt`: sha256 of the four candidate files this round's review covers.
- `replay-2.log`: a second replay from a clean `git archive a6f8abc` (not the worktree), compared with the first:
  all four files byte-identical.
- `verify.log`: the verifier over the fixed candidate: PASS, 25 required checks (the new `snapshot-completeness`
  included).
- `verify-negative-original.log`, `verify-negative-baseline.log`: negative controls: the fixed verifier over the
  paid run's candidate and over the baseline replay: FAIL on `snapshot-completeness` (their snapshots are the old
  slim's).

## original/

Byte-identical copies of the proof packet's (29747f3) `reconciliation/` files and its `freeze.json`: the four
confirmed blockers (`reproductions.json`: `astraHigh:A1`, `astraHigh:A2`, `herdr:B1`, `herdr:B2`), their
reproduction test and its output, and the round-1 reconciliation. Not rewritten (`repro-vitest.log` keeps its
original absolute path).

## repro/ (section 23: the original blockers, after the change)

- `repro-cleared.test.ts.txt`, `repro-cleared.log`, `cleared-report.json`: the original reproduction's questions
  asked of the fixed code over the fixed replay (copied in as a temporary test, removed after): synergy lists no
  champion for any of the 195 testable augments (195 × `population-mismatch`; the pre-fix method still finds 355
  rows over the same data); the cited rows (Zilean / ARAM_MountainSoul, Twisted Fate / source slug 2062) are
  refused; the accessor keeps each pair row's wins, games and outcome provenance; the members' page prints each
  ranked augment's own pair WR (29 of 29 shared-augment rows for yasuo, jinx, lux, leona, yuumi), never the
  all-champion WR.
- `a2_snapshot_check.py`, `a2-fixed.txt`: the A2 check over the fixed replay: 20,082 measured rows, 0 without
  wins/games, 0 not backed by them; 72 rows without patch/date provenance, exactly the 72 the feed itself states
  without them.
- `check_cleared.py`, `cleared.json`, `check-cleared.log`: one mechanical verdict per original blocker from the
  report and the candidate (hashes checked against `fixed/sha256.txt` first): all four `cleared`, exit 0.

## site/ (section 24: the full gates)

- `suite.sh`: the gates of runbook section 24 (the proof run's section 16 suite) in one worktree, in order: `npm
  test`, `npm run lint`, `validate_stats_feeds.py`, `npm run build`, `verify_public_bundle_boundary.py`,
  `lint_rendered_html.py`, `verify_kill_switch.py --expect on` against `next start` of that build, `WASFUN_AUGMENT_STATS=off
  npm run build` and `verify_kill_switch.py --expect off` against it, the overlay's `npm test`, `npm run build` and
  `npm run audit:windows-artifact`, `python3 -m unittest discover -p "test_*.py"` in `scripts/`, and `python3 -m
  pytest scripts/model/tests -q` (Python 3.11.15). Each step's whole output is `<dir>/<step>.log`; each crawl's
  report is `<crawl>-report.json` and its server's log `<crawl>-server.log`. `<dir>/summary.txt` lists the worktree
  HEAD, the sha256 of the data/internal feeds the suite ran over, `<step> exit=N secs=S` for each step, and `git
  status --short` afterwards. With each crawl's server up it also fetched the five representative champion pages
  and the synergy API for the two augments the original review cited (`<crawl>-fetches.log`).
- `branch/`: the suite in `$W` at a6f8abc over the branch's own data/internal (the committed production feeds,
  arammayhem, semantics global-copy; this round changes nothing under `data/`).
- `candidate/`: the suite in a disposable worktree at a6f8abc (`$W-site`, removed afterwards) with this round's
  candidate written into its data/internal by `write_candidate.py` (`candidate/write-candidate.log`: promotion's
  own write path, i.e. both feeds and both snapshots written atomically, re-read identical, pruned, validated;
  `promote_candidate` itself needs an approval and was not called; the hashes written are `fixed/sha256.txt`'s).
  `git status --short` at the end of its `summary.txt` shows exactly those four files.
- The candidate's suite ran with an earlier `suite.sh` whose page fetch asked for `/en/champions/<slug>`, which
  answers 307 (en is the default locale and unprefixed): `candidate/killswitch-{on,off}-fetches.log` show the 307s,
  and `candidate/pages-summary.json` records those bodies (14 to 16 bytes, the redirect target) under
  `killswitch-on`/`killswitch-off`. `pages.sh` re-fetched the pages in the same worktree, building it again with the
  switch on (`pages-on`) and off (`pages-off`, `WASFUN_AUGMENT_STATS=off`). `suite.sh` as stored here is the
  corrected one the branch ran.
- `pages.sh` also re-fetched the branch's pages in `$W` (`branch/pages-{on,off}-fetches.log`): the suite's own
  branch page bodies (all 200, `branch/killswitch-*-fetches.log`) were first summarized by an earlier
  `pages_summary.py` that counted labels inside the pages' script payload, which carries the whole message catalog,
  and deleted; that summary was discarded, so `branch/pages-summary.json` covers the re-fetch only.
- `pages_summary.py`, `<dir>/pages-summary.json`: per fetched page, its size and sha256 as served, then from its
  markup with every `<script>` element removed: the WR-scope cells by scope, the augment-number markers, augment and
  champion grade-letter chips (the kill-switch crawl's own rule), "across all champions", "Seen", any "PR"/"Pick
  Rate" label, and whether it says grades are unavailable; the raw HTML was deleted after.
- `member-render-dump.test.ts.txt`, `<dir>/member-render-rows.json`, `<dir>/member-render-dump.log`: what the
  members' "Ranked for this champion" list prints for yasuo, jinx, lux, leona and yuumi, beside each row's own pair
  row and the all-champion WR. The section is member-gated and needs Supabase, so the page function is rendered on
  the server with the entitlement and the score pack mocked (the same rendering as
  `champion-page-ranked-wr.test.ts`); copied in as a temporary test and removed after.
- `candidate/member-render.log`: the four focused suites, verbose, over the candidate in that worktree.

Results (`<dir>/summary.txt`; whole output in each step's log):

| step | branch: exit, result | candidate: exit, result |
|---|---|---|
| `npm test` | 0: 96 files passed; 781 passed, 3 skipped (784) | **1**: 6 files failed, 90 passed; **15 failed**, 766 passed, 3 skipped (784) |
| `npm run lint` | 0: 0 errors, 2 warnings | 0: 0 errors, 2 warnings |
| `validate_stats_feeds.py` | 0: 0 errors, 1 warning | 0: 0 errors, 2 warnings |
| `npm run build` | 0: 7281/7281 static pages | 0: 7281/7281 static pages |
| `verify_public_bundle_boundary.py` | 0: 61 files scanned, 0 leaks | 0: 61 files scanned, 0 leaks |
| `lint_rendered_html.py` | 0: 0 problems across 7237 pages | 0: 0 problems across 7237 pages |
| kill-switch crawl `--expect on` | 0: pass; 7235 pages + 17 API/data + 27 scripts; 3545 with detections; 0 5xx; 0 404; synergy 200 `no-champion-rates` | 0: pass; same counts; 10 with detections (Home and Augments, 5 locales); 0 5xx; 0 404; synergy 200 `population-mismatch` |
| `WASFUN_AUGMENT_STATS=off npm run build` | 0: 7281/7281 | 0: 7281/7281 |
| kill-switch crawl `--expect off` | 0: pass; 0 with detections; 0 5xx; 0 404; every stats API 503 | 0: pass; 0 with detections; 0 5xx; 0 404; every stats API 503 |
| overlay `npm test` / `npm run build` / `npm run audit:windows-artifact` | 0: 27 passed / 0: built / 0: audit passed | 0: 27 passed / 0: built / 0: audit passed |
| `python3 -m unittest discover -p "test_*.py"` (in scripts/) | 0: 612 tests OK (skipped=3) | 0: 612 tests OK (skipped=3) |
| `python3 -m pytest scripts/model/tests -q` | 0: 26 passed | 0: 26 passed |

- **The known grade/history failure stays visible.** Over the candidate, `npm test` fails 15 tests,
  `candidate/npm-test.log`: the same 15, by name, as the proof run's candidate suite. 12 because `loadScorePack()`,
  `loadChampionLetters()` and `loadChampionHistory()` are null over an ARAMGG feed (the provider publishes no
  history), 2 in `stats-provenance` (the champion catalog and the source copy still name the previous provider),
  and 1 that pins today's feed as global copies. None is fixed or hidden in this round; on the branch's own
  feeds all 781 pass.
- The 3 skipped vitest tests and 2 of the 3 skipped unittest tests are this round's frozen-candidate tests, which
  run only when `ARAMGG_CANDIDATE` (or `ARAMGG_ORIGINAL_CANDIDATE`) names a candidate (`green/` runs them); the
  third unittest skip predates this round (the proof run's suite: 594 tests, skipped=1).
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
  the candidate do they render a `data-wr-scope` cell, an augment-number marker, "Seen" or a "PR"/"Pick Rate"
  label: the ranked list is members-only. Branch, switch on: 180 to 191 augment grade chips per page and 353 to 375
  occurrences of "across all champions"; switch off: no chip, "Grades are unavailable right now." Candidate, switch on and
  off: no chip, "Grades are unavailable right now." (the score pack is null).
- Members' ranked list (`member-render-rows.json`): candidate (semantics `champion-specific`): every row prints the
  champion's own pair WR (`champion`: yasuo 16, jinx 16, lux 13, leona 13, yuumi 6) or "—" (`unavailable`: 4, 4,
  7, 7, 14), no "across all champions" caption, no PR; 4 printed values (jinx 1, leona 2, yuumi 1) are pair WRs
  measured on patch 26.18, printed without a patch. Branch (semantics `global-copy`): every row prints the all-champion WR (`global`)
  under the caption, as before the change; `ARAM_RabbleRousing` prints "—" on lux, leona and yuumi because it is
  retired and `loadAugmentStats` serves no WR for a retired augment (before the change too).

## Notes

- Printed percentages on the page are JavaScript `toFixed(1)` (58.25 prints as 58.3); Python's round-half-even
  gives 58.2 for the same value. That difference is formatting, not a mismatch.
- The known grade/history failure stays visible: over this candidate `npm test` fails the same 15 tests as the
  proof run's candidate suite (the provider publishes no history, so the score pack is null). It is not fixed or
  hidden in this round.
- The reconcile tool's hunt list H1–H10: H1–H8 are this round's eight hunts; H9 ("sample suppression incorrectly
  treated as zero") and H10 ("UI fields that still read global WR after candidate feed becomes
  champion-specific") carry over from the original proof's list, so the unchanged tool's contract holds.
- Everything above is frozen: the review bundle holds this directory as `bundle/round/`. Files added after the
  freeze (the reviews, the reconciliation, the final gate, `frozen-SHA256SUMS` = the frozen bundle's own
  SHA256SUMS, `freeze.json`, the verifier bundle under `bundle/`) are described in
  `../2026-10-02-pr77-frozen-consumer-replay.md`. To check that no frozen file here changed since, run from this
  directory: `sed -n 's|  bundle/round/|  |p' frozen-SHA256SUMS | shasum -a 256 -c`.
