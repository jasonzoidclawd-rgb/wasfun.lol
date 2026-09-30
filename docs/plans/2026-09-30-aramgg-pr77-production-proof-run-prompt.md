# ARAMGG PR #77 production-proof run — Claude Code prompt

Refined 2026-09-30 from a WebGPT draft, then corrected against `main` @ `69ee5ae`,
PR #77 head @ `b5884a6` and the **real data** of the 2026-09-29 staging proof, and
updated the same day with the 19-credit tier probe (run 36678491702) and the owner's
grade-path answer (ARAMGG's tiers).
**Read `docs/research/2026-09-30-aramgg-real-data-findings.md` first**: every real
number below comes from it. What to do with the tiers and the counts afterwards is in
`docs/research/2026-09-30-aramgg-tiers-and-own-data-report.md`; this run does not do it.
Where the draft and the repo or the data disagreed, this version follows them and says
why. Edit the Defaults, then give Claude Code this whole
file (paste it, or say "Execute `docs/plans/2026-09-30-aramgg-pr77-production-proof-run-prompt.md`")
at the repo root, on branch `claude/aramgg-pr77-verification-rq21zz`.

## Defaults (edit before running)

| Decision | Default | Change it if |
| --- | --- | --- |
| Where the paid fetch runs | **GitHub Actions**, a one-shot `workflow_dispatch` on the verification branch. A cloud session's `ARAMGG_DATA_API_KEY` is rejected (HTTP 401, checked 2026-09-30); the Actions secret authenticated on 09-28 and 09-29 | the owner puts a valid `hx_live_…` key in the environment: a session may then run it locally |
| `aramgg-full-ingest.yml` | Candidate-only: `contents: read`, no commit or push, uploads the raw archive, the candidate and the bundle as private artifacts with `if: always()` (retention 14 days) | you want it to keep pushing: it must then run all 13 normal-CI checks first (AGENTS.md) |
| Reviewers | **Sol 6.1 at max effort**, hosted as independent agents (fresh context, read-only, no shared transcript): two passes, the second blind to the first. Astra High and Herdr are dropped | you want a single pass (say so and G15 needs one), or another model (name it) |
| Win-rate arithmetic | ≤ 0.0051 pp per row (real max 0.00500) | — |
| Copy of global | ≤ 1 % of rows within 0.005 pp of the global rate (real 5 of 20,082) | — |
| Credit cap | `--credit-budget 195` (real: 183 counted by the client, 181 charged; pool 200) | — |
| Suite after promotion | The **15 red tests** measured in Phase 1 are the allowlist (score pack null, provider gate, one legacy-semantics test); nothing else may be red | the grade implementation (below) ships first |
| Grade path | The owner chose **ARAMGG's tiers** (2026-09-30). Implementing it (tier chips, tier prior, our own posterior) is a separate, later change, designed in the tiers report; **this run still does not touch grading** | — |
| Artifacts | A cloud session **cannot download Actions artifacts**: `productionresultssa12.blob.core.windows.net:443` answers 403 to CONNECT under the environment's network policy (2026-09-30). Phase 1's round-trip cannot pass until the owner allows `productionresultssa*.blob.core.windows.net` (or broadens Network access) | the host is allowed |

---

## Mission

Run one conclusive ARAMGG ingest proving that all **173** production champions
are deterministically mapped to their provider-published augment rows, with
truthful champion+augment statistics: champion identity; augment identity; pair
win rate; `num_win_games`; `num_games`; pair appearance (`pick_rate` on the
wire, `appearanceRate` in the feed); provider; patch; `dataVersion`; observation
date; endpoint provenance.

- Champion-specific WR must be denominator-backed (its own wins and games).
- Pair `pick_rate` stays **Seen / appearance**. Its denominator is undefined in
  the provider contract (`NOT_DEFINED`); never call it PR because the field is
  named `pick_rate`. The real rows sum to ~370 % per champion, which hints at
  "share of the champion's games" but is not primary evidence. If you find primary
  provider evidence of the denominator during the run, that is a separate contract
  change: archive the evidence, update the contract, add tests, send the semantic
  change through both reviewers, and do not promote it silently. This run's
  candidate still ships Seen / appearance.
- **Partial success is failure.** A failed run promotes nothing.

This run adds a mandatory **verifier hook** and two independent review passes by
**Sol 6.1 (max effort)**. Nothing is production-ready until both pass. You prepare
and prove; the owner approves any switch.

**You may:** edit code, tests and workflows on the branch, run the suites, dispatch
the one paid ingest (≈ 181 credits), commit and push to
`claude/aramgg-pr77-verification-rq21zz`.
**You may not:** merge #77; push to `main`, to PR #77's branch or to the staging
branch; set `WASFUN_ARAMGG_LANE=on`; change the catalog, source copy, rights reading
or grading; wire pair WR into pages or rebuild grade history; hand-edit generated
data; print or log the key; write, edit or simulate a reviewer verdict; spend credits
before the artifact round-trip (Phase 1) has passed; open a PR unless asked.

**Read first, in full:** the real-data findings above; `AGENTS.md` (Data Ladder;
Update Pipeline); `scripts/fetch_aramgg_stats.py`, `aramgg_adapter_contract.py`
(`CONFIRMED_CONTRACT`), `aramgg_feeds.py`, `aramgg_raw_archive.py`,
`validate_stats_feeds.py`; `src/lib/champions/augment-pair-stats.ts`,
`src/lib/score/pack.ts`, `stability.ts`;
`docs/design/2026-09-27-prototype-baseline-red-team.md` §5;
`docs/reviews/2026-09-27-pr77-aramgg-multi-axis-review.md` (on the PR head);
`docs/research/2026-09-30-aramgg-tiers-and-own-data-report.md` (what the tiers mean and
what happens to them after this run; the fields it needs from the raw archive are listed
in its section 9).

## Ground truth (verified 2026-09-30 — claims to re-test)

If a row is false when you check it, say so in the packet and follow the repo. Numbers
and how to reproduce them are in the findings note.

| # | Fact | Re-verify |
| --- | --- | --- |
| 1 | PR #77 is open, **draft**, head `claude/verify-environment-setup-gn7soq` @ `b5884a6` (38 commits), **dirty** against `main`. Merge trial: conflicts only in `CLAUDE.md` (keep main's; the PR's edits were obsolete STATE numbers) and `scripts/state.json` (main deleted it). After that: vitest 759/760 — the one failure is `update-workflow-ordering.test.ts` on `aramgg-full-ingest.yml`; `unittest` 543 OK; overlay tests, build and `audit:windows-artifact` pass. | `gh pr view 77` or the GitHub MCP; Phase 0 |
| 2 | **Real data exists.** Branch `test/aramgg-full-proof-20260929` @ `a30d7e4` holds a full 173-champion ingest of `dataVersion 16.19.1` (run 36549989816): validator 0 errors, replay 0 requests / 0 credits. Raw payloads were not kept. The feeds validate on today's merged code and the golden digests are in the findings note. | `git fetch origin test/aramgg-full-proof-20260929` |
| 3 | **Venue.** The cloud environment's key gets 401 (no `hx_live_` prefix); the repo Actions secret works. A 401 is free: do not debug it. | `curl -sS -o /dev/null -w "%{http_code}\n" -I -H "Authorization: Bearer $ARAMGG_DATA_API_KEY" https://data.dtodo.cn/api/v1/en/augments.json` (prints only the status code) |
| 4 | **Cost and time.** Pool 200 credits per UTC day. The real sync: 185 requests, 183 counted, provider `usedToday 181`, `remaining 19`; 9 m 40 s. One attempt per UTC day. Free: `config.json`, `HEAD`. | findings §2 |
| 5 | **The release is ageing.** `16.19.1` has `dataDate 2026-09-26`, still served on 2026-09-30. Ingest rejects observations older than 7 days *after* the paid loop (fails from 2026-10-04 UTC); the site's 72 h freshness calls it stale from 2026-09-30. | `curl …/config.json`; `MAX_OBSERVATION_AGE`, `OBSERVATION_MAX_AGE` |
| 6 | `run_refresh` (`scripts/fetch_aramgg_stats.py`) does fetch → normalize → drop zero-game rows → build both feeds in scratch → `validate_stats_feeds` → snapshots → `atomic_write_many`, **all in one process**: there is no seam for a verifier or a reviewer. Exit codes 0 / 2 / 3. `--replay` makes no requests but still constructs the keyed client. | read the file |
| 7 | Raw archive `.aramgg-raw-archive/`: gitignored, local to the runner, one `dataVersion` at a time (**a newer one wipes it**); keeps the first `config.json`, not the post-loop re-read, and no fetch times. The 09-29 job discarded it. | `scripts/aramgg_raw_archive.py` |
| 8 | The daily validator is deliberately loose (≥ 150 champions, up to 8 empty or off-roster, ≤ 5 unreviewed, copy gate at 50 %, tolerance 0.51 pp) and the champion join falls back Riot id → slug → name. The real data is far cleaner: 173 by Riot id, max deviation 0.005 pp, 5 equal rows. The proof gates are stricter than production and live in the hook. | findings §4 and §7 |
| 9 | Three tolerances disagree: ingest 0.51 pp, site boundary 0.06 pp (`augment-pair-stats.ts` nulls a pair beyond it), real data 0.005 pp. | those files |
| 10 | `loadChampionAugmentPairStats` has **no importer but its test** at the PR head; champion pages still say WR is "across all champions" and name arammayhem.com. | `grep -rn augment-pair-stats src` |
| 11 | **Grading disappears with ARAMGG feeds.** ARAMGG champion rows carry no `history`, so `loadScorePack()` returns null ("grade nothing rather than assume a scale"). Promoting the real feeds turns **15 tests red** (2 provider gate, 12 pack-related, 1 legacy "rows are global copies"); the owner chose ARAMGG's tiers on 2026-09-30, and the implementation is not part of this run. `championSet` would grade from global posteriors and `synergy()` would switch on for a champion-specific feed, but neither can run on a null pack. | findings §6; tiers report §9 |
| 12 | `aramgg-full-ingest.yml` (manual, non-main): fetch → `validate_stats_feeds` → **commit and push feeds and snapshots**. No verifier, no reviewer gate, no archive upload; `contents: write` + `git push` make it a publisher under `update-workflow-ordering.test.ts`. The 09-29 staging run used a separate one-shot workflow on a `test/` branch with the same shape. | the workflow |
| 13 | `docs/handoffs/2026-09-27-aramgg-ingest.md` is stale (key "rejected", per-champion WR "not-published"). Code and data win. | `CONFIRMED_CONTRACT` |
| 14 | History: the 2026-09-28 fetch (run 36426107308) spent the day's credits and failed at the identity gate after the loop; the gate now runs before it. The 2026-09-29 staging run passed. | findings §1 |
| 15 | **Pair win-rate provenance is mislabeled, and the raw rows say so themselves.** ARAMGG's docs say a champion+augment `winRate` / `wins` / `games` are client uploads across all servers (`aramgg-client-upload`, `WORLD`), floor 255 games. The 2026-09-30 probe shows every raw row carries `win_rate_source`, `win_rate_region`, `win_rate_game_patch`, `win_rate_date`, `win_rate_generated_at`, `win_rate_minimum_games` (122 to 123 of Aatrox's 126 rows; the not-published rows carry none), and the expanded endpoint agrees on 1,000 rows of 8 champions. Of 900 measured rows, 881 are patch 16.18 dated 2026-09-21, 13 patch 16.17 dated 2026-09-07, 6 have no patch or date. The feed labels every pair row `tencent/CN`, patch 26.19, date 2026-09-26 (true only of `appearanceRate`, `rank`, `tier`); the lane reads none of the `win_rate_*` keys. A candidate built by today's lane fails the brief's "truthful source / patch / observation date"; the fix is a mapping change and needs no further credits. | findings §4 and §4b; `curl …/docs/cf-data-api.md` |
| 16 | **Artifact download is blocked from a session.** The probe's artifact uploaded (id 11080019332); `curl` through the session proxy gets `CONNECT tunnel failed, response 403` for `productionresultssa12.blob.core.windows.net:443`. | findings item 8 |

## Operating rules

1. **One paid attempt per UTC day.** After the first paid request the only allowed
   invocations are `--resume` (loop interrupted) and `--replay`. Never a second
   `--force` live run. A live run on a newer `dataVersion` wipes the archive, so
   copy it first (with a sha256 manifest) before any re-run.
2. **No artifact, no paid run.** The archive lives on the runner and dies with it.
   The workflow must upload it (and the candidate and bundle) with `if: always()`,
   and Phase 1 must prove the session can download an artifact before anything is
   spent. Never commit raw payloads. **Today that proof fails** (row 16): stop and tell
   the owner which host to allow; do not route around it by committing raw bytes or by
   spending credits and trusting a log.
3. **Key hygiene.** Never echo the key or put it on a command line, in a log, bundle
   or commit. Before freezing the bundle, `grep -R hx_live_ <run dir>` must be empty.
4. **Verdict integrity.** Only Sol 6.1 produces the reviewer verdicts. A different
   Claude subagent may serve as an extra, **non-gating** reviewer (red-team §5),
   labelled as such.
5. **Generated data is never hand-edited.** Regenerate on conflicts.
6. **Red test first, smallest change.** Reuse `run_refresh` stages, `RawArchive`,
   `validate_stats_feeds`, `atomic_write_many`. The daily pipeline behaves exactly as
   before: do not move its production floors.
7. **Evidence over prose.** Every number in the packet points to a file (path +
   sha256) or a command (exit code + output). Write large JSON to files; print
   summaries.
8. **Track phases** in the task list; complete one only when its exit output is
   captured.

## Phases

### Phase 0 — Integrate and baseline (0 credits)

A branch-level integration for the proof run; PR #77 stays open, draft and untouched.

```bash
git fetch origin main claude/verify-environment-setup-gn7soq test/aramgg-full-proof-20260929
git checkout claude/aramgg-pr77-verification-rq21zz   # main + this prompt
git merge --no-ff origin/claude/verify-environment-setup-gn7soq
git checkout --ours CLAUDE.md && git add CLAUDE.md     # main's; the PR's edits were stale numbers
git rm scripts/state.json                              # deleted on main
```

Do not merge the staging branch; it is a data source only. Make
`aramgg-full-ingest.yml` candidate-only (see Defaults) and re-run
`update-workflow-ordering.test.ts`; never weaken that test. Baseline, all green:

```bash
npm ci && npm test && npx eslint src scripts && npm run build
(cd overlay && npm ci && npm test && npm run build && npm run audit:windows-artifact)
(cd scripts && python3 -m unittest discover -p "test_*.py")
pip install pytest numpy && python3 -m pytest scripts/model/tests -q
```

**Exit gate:** green baseline; `main`, PR #77 head and integrated SHAs recorded.
Re-check `git rev-list --count HEAD..origin/main` right before Phase 3; if `main`
moved, merge again and re-run the fast gates.

### Phase 1 — Build the verifier hook and rehearse it (0 credits, red tests first)

Implement (names are suggestions: `scripts/aramgg_verify.py`,
`scripts/test_aramgg_verify.py`):

1. **Seam.** A `verify` stage in `run_refresh` between `validate` and `snapshot`. It
   receives structured inputs (candidate feeds, raw archive, roster, contract, run
   context) and returns `VerifierResult(verdict, checks[], evidence)` with `verdict`
   ∈ `PASS` / `FAIL` / `NEEDS_REVIEW`. Only `PASS` continues.
2. **Fail-closed.** A check that raises ⇒ `FAIL`; missing evidence ⇒ `NEEDS_REVIEW`; a
   warning never satisfies a gate; an unknown check id ⇒ `FAIL`. No `except` that
   downgrades or swallows.
3. **Independent re-derivation.** The hook re-reads every champion payload from the
   archive with its own small extractor (not `AramggNormalizer`) and diffs every
   candidate pair row against it. It writes `raw-tuples.jsonl.gz` (champion, augment,
   `win_rate`, `num_win_games`, `num_games`, `pick_rate`, rank, tier as extracted) and
   `archive-manifest.json` (sha256 of every raw payload) so reviewers can recompute
   the candidate without receiving raw bytes.
4. **Two-phase flow.** *Candidate mode* (e.g. `--candidate-dir DIR`): fetch → build →
   validate → verify → replay proof → write candidate feeds, the snapshots to be,
   `bundle.json`, `manifest.json`; **never promote**. *Approved promotion*
   (`--promote-candidate DIR --approval FILE`): needs neither the key nor the
   archive; refuses unless the approval binds the candidate digest, the bundle
   sha256, both verdict hashes and `confirmedBlockers == 0`; recomputes the digest
   from the candidate files, refuses on mismatch, then `atomic_write_many`. The daily
   `update-data.sh` path is unchanged.
5. **Archive additions.** Archive the post-loop `config.json` re-read
   (`version-end.json`); record `fetchStartedAt`, `fetchCompletedAt`, per-payload
   `fetchedAt` and the `x-credits-*` headers of the first and last response.
6. **Pre-loop freshness gate.** Right after `augments.json`, refuse the run if the
   earliest row date is older than the ingest age limit: today the check fires only
   after the loop, so a stale release would burn the day's credits.
7. **Deterministic replay.** Replay must reproduce the candidate digest-for-digest.
   Prefer reusing the archived fetch time (it is also the truthful `fetchedAt`) over
   excluding fields; the digest excludes at most `fetchedAt`, `checkedAt`,
   `observationFirstSeenAt`, and lists them in the bundle.
8. **Strict profile.** The gates below live in the hook. Do not edit the daily
   validator's floors.
9. **Truthful pair win-rate provenance (G18).** Change the lane so the feed no longer
   says `tencent/CN`, patch 26.19, date 2026-09-26 for `winRate` / `wins` / `games`. The
   raw rows carry the truth per row (row 15): map `win_rate_source`,
   `win_rate_region`, `win_rate_game_patch`, `win_rate_date`,
   `win_rate_generated_at` and `win_rate_minimum_games` into the feed, per row or as a
   per-row reference into a small feed-level table of the distinct value sets, with a
   null patch or date stored as unknown rather than filled. Keep `appearanceRate`,
   `rank`, `tier` as Tencent CN 16.19. Log the full key set of a raw row in the archive
   manifest. Bump `LANE_VERSION`, update `fieldProvenance` / `units` / `provenance`, add
   tests (a fixture with a 16.17 row and a null-patch row), and update the
   `augment-pair-stats.ts` consumer only if it must read the new fields. Do it before the
   paid run: a candidate labeled the old way is a confirmed blocker.
10. **Tests.** One failing fixture per gate (a 173-champion fixture from the real
    roster ids on the shapes in `test_aramgg_mapping.py`) proving `FAIL`; a clean
    fixture proving `PASS`; a monkeypatched exception ⇒ `FAIL`; a tampered candidate ⇒
    refused promotion; a mismatched approval ⇒ refused.
11. **Rehearse on the real data, free.** Take the staged feeds from
    `a30d7e4` (findings §9) and run every feed-only gate on them: the results must
    equal the findings' golden values (173 / 173 by `riot-id`, 21,644 rows, 20,082
    measured, 1,562 not-published, max deviation 0.00500 pp, 5 equal-to-global,
    identity 195 / 16 / 1,193 rows, appearance on every row, the two digests) and
    agree with `docs/research/aramgg-real-data/analyze_staged_feeds.py`. The staged
    feeds carry the old provenance labels, so **G18 must fail on them**: that is the
    hook working. The raw-dependent gates (re-derivation, same release, replay) run
    on the fixture archive. Then promote the staged feeds into a scratch copy, run the
    full suites, and record the red set: it must be the 15 named in findings §6 plus,
    on the unfixed workflow, the one ordering test. That measured list is the Phase 8
    allowlist.
12. **Artifact round-trip.** Dispatch the candidate-only workflow in a no-spend
    mode (no key step) that uploads a tiny artifact, and download it from the
    session. On 2026-09-30 this failed (row 16: the blob host is denied). If it still
    fails, stop and ask the owner to allow the host: no paid run.

**Exit gate:** new tests green; rehearsal matches the golden values; the allowlist
and the round-trip recorded.

### Phase 2 — Preflight

Stop on any failure:

- **No probe day.** The expanded-endpoint sample the old plan called for is done
  (2026-09-30, run 36678491702, 19 credits; findings §4b). Do not spend probe credits
  again; G18 is settled by the raw keys.
- Free `config.json`: the release (`dataVersion`, `gamePatch`), the ARAMGG patch
  against the structural cross-check (`data/internal/patch-metadata.json`). For
  `16.19.1` today must be on or before 2026-10-03 UTC; a newer release changes the
  golden digests and the deadline.
- The workflow's first step does the free `HEAD` key check and exits before any spend
  when the secret is rejected.
- Credits are never estimated: the run's pre-loop check (after `augments.json` and
  `champions.json`, 2 credits) refuses a loop it cannot finish. Record **credits
  before** from the free keyed `HEAD` (`x-credits-remaining`; it read 200 on 2026-09-30
  before any spend), and **credits spent** from `usedToday`.
- Archive directory empty (a stale archive is contamination).
- After `augments.json`: zero unreviewed live identities (already enforced before
  `champions.json`).
- **Roster gate, after `champions.json` and before the first per-champion request.**
  Join the provider index to the roster by Riot numeric id only (`identity ==
  "riot-id"` for all; never array position, slug, name or localized similarity, no
  silent fallback). Print `expected = 173`, `mapped`, `missing`, `duplicates`, and
  list provider champions that are unranked, off-roster or duplicated. Any value ≠
  173 / 173 / 0 / 0 ⇒ stop.

### Phase 3 — The paid run (one attempt, in Actions)

Dispatch the workflow (`workflow_dispatch`, the GitHub MCP `actions_run_trigger`)
with `--enable --force --credit-budget 195 --candidate-dir <dir>`. One job, in this
order: free key check → fetch (every payload archived as it arrives; `dataVersion`
captured before the loop and re-read after champion 173 and archived; unequal ⇒
reject, never mix releases) → candidate build → `validate_stats_feeds` → the hook →
replay proof (`--replay`, `requests == 0`, `credits == 0`, equal digest) → artifact
upload (`if: always()`). A 404 is recorded and is fatal here (G3). On an interrupted
loop use `--resume`; never restart live. The job takes ~10 minutes; watch with
`actions_list` and `get_job_logs` and do not poll faster than needed.

### Phase 4 — Retrieve and re-verify locally

Download the artifacts. Recompute the candidate digest and re-run the feed-only
gates locally with `analyze_staged_feeds.py` as a second implementation. Compare
with the golden digests (G17). Any surprise ⇒ stop and write it down; do not fix
the data.

### Phase 5 — Freeze and review

Freeze the bundle (read-only, sha256 manifest), then follow **Reviewer protocol**
below: pass A, seal its verdict hash, then pass B blind to A.

### Phase 6 — Reconcile, final gate, approval

Reconcile deterministically. Re-run the hook's feed-only gates and the validators on
the **same digest**; if anything changed since the freeze, restart from Phase 4. Only
when all of `pass A = PASS`, `pass B = PASS`, confirmed blockers = 0, gate errors = 0
and every reviewer acceptance condition is mechanically met, write `approval.json`.

### Phase 7 — Atomic promotion

`--promote-candidate` with the approval: both feeds and the same-provider snapshots
go through the existing journal (`atomic_write_many` / `recover_pending_transaction`).
Re-read from disk, re-run G1–G13 on the promoted files, and require the candidate's
key invariants. Any partial state rolls back. The promoted files stay **uncommitted**
until Phase 8 passes; on failure `git restore data/internal`.

### Phase 8 — Site, scoring and suite verification

See **Site, scoring and suite** below.

### Phase 9 — Proof packet, then stop

Write the packet; append this run's measured values to the findings note as a new
dated section; correct the stale handoff doc and leave a one-line status in it;
commit; push the branch; tag the head `aramgg-proof-<runId>` (push the tag only if
the session's rules allow). Commit the promoted feeds as **their own commit** so the
owner can drop it, and say in the packet that a branch preview may show ARAMGG
numbers under arammayhem.com copy and no grades until the switch. Return the packet
**before** anything else. Your final message states the verdicts, the packet path,
what is not done, and the owner decisions still open.

## Verifier gates (any failure = stop, promote nothing)

Ids are used by the hook, the bundle, the reviewers and the packet. "Real" is the
value measured on `16.19.1`.

| ID | Assertion |
| --- | --- |
| G1 | Roster has 173 unique champions (ids and slugs). Pinned as an assertion; never edit the number. |
| G2 | Every ranked provider champion joins a roster champion by Riot id (`identity == "riot-id"`); mapped 173, missing 0, extra 0, duplicate provider ids 0. Real: 173 / 173. |
| G3 | 173 fetched payloads; 0 HTTP 404s; 0 unranked-not-fetched; 0 champions with no augment rows. The 173-row manifest exists and its totals equal the feed's. Real: all 0. |
| G4 | One release: start `dataVersion` == post-loop `dataVersion` == each payload's `meta` (where the envelope carries it) == feed `dataVersion`. One provider (`aramgg`) in both feeds, snapshots and provenance. Patch cross-check passes. |
| G5 | 0 unreviewed live augment identities; 0 duplicate live identities; provider-only reviewed rows keep `augmentId: null` and are counted and listed. Real: 211 live, 195 by `key`, 16 provider-only = 1,193 pair rows. |
| G6 | 0 duplicate (champion, rarity, augment) pairs; 0 rows resolving two source rows to one `augmentId`. |
| G7 | Every measured row has `win_rate`, `num_win_games`, `num_games`; all-null rows are `not-published` and carry no games or wins; 0 partial triplets; 0 filled or inferred values (the re-derivation diff is empty; raw null stays null, never 0). Tripwire: any measured row under 255 games ⇒ `NEEDS_REVIEW` (real minimum 255). Real: 20,082 measured, 1,562 not-published. |
| G8 | `games > 0`, integers, `0 ≤ wins ≤ games`; \|100·wins/games − winRate\| ≤ 0.0051 pp on every row, max and distribution reported (a row above it fails: the data is exact to the 4th decimal, and the site would hide anything over 0.06 pp); 0 measured zero-game rows; dropped zero-game pairs == provenance list == raw rows with `num_games == 0`. Real: max 0.00500, 0 dropped. |
| G9 | `semantics["augments[].winRate"].status == "champion-specific"`. Never `global-copy`, `mixed`, `unknown` or `not-published`. |
| G10 | Pair-specific: comparable / equal-to-global / different-from-global counts (within 0.005 pp). Equal share ≤ 1 % and every equal row listed; the pair − global spread is non-degenerate. Report the offset (real: pair − global mean −4.46 pp; pair − its champion's own WR games-weighted −0.11 pp: the frames differ, so never present pair − global as an effect). ≥ 10 shared-augment examples (≥ 3 champions each) recomputed. Real: 5 of 20,082 equal. |
| G11 | Appearance: each candidate `appearanceRate` equals the raw `pick_rate` converted once (0–1 → percent), recomputed for every row, in [0, 100], present on every row, bound to its own pair, never a global `pickRate` substitution; `units.appearanceRate.status == "unconfirmed"`; nothing labelled PR or pick rate; coverage counts reported. Real: 21,644 / 21,644, range 0.01–32.55, 0 equal to global. |
| G12 | Provenance complete (endpoints, `dataVersion`, patch, `dataDate`, population, rights, dropped rows, `normalizerReport`). No legacy `arammayhem` data in feeds or snapshots; snapshots same-provider and same-release, and the snapshot for `dataDate` exists and belongs to ARAMGG (a legacy dir with the same date makes the lane skip writing it). `verify_public_bundle_boundary.py` and `public-data-boundary.test.ts` pass. No key material anywhere. |
| G13 | `validate_stats_feeds`: 0 errors. Every warning classified blocker / non-blocker with a reason; none silently waived. Real: 0 errors, 2 warnings. |
| G14 | Replay reproduces the candidate: 0 requests, 0 credits, equal digest. |
| G15 | Pass A `PASS` and pass B `PASS`, each bound to the frozen bundle sha256; reconciliation: 0 confirmed blockers. |
| G16 | Promotion is journaled and atomic; the promoted files re-validate with invariants identical to the candidate. |
| G17 | Golden comparison: for `dataVersion 16.19.1` the candidate's canonical digests equal the staged feeds' (findings §4), except for the fields G18 deliberately changes (list them in the diff report). Any other difference ⇒ `NEEDS_REVIEW`: either the provider changed data inside a release or the lane's feed shape changed. |
| G18 | Pair win-rate provenance is truthful and per row: every measured row's `winRate` / `wins` / `games` carry `aramgg-client-upload` / `WORLD`, the 255-game floor, and the patch and date the raw row states in `win_rate_game_patch` / `win_rate_date` (`unknown` where the raw value is null; never filled, never the feed's patch), recomputed from the archive by the hook's own extractor; the candidate's distinct provenance sets equal the raw ones (real, 8 champions: 16.18 / 2026-09-21 on 97.9 %, 16.17 / 2026-09-07 on 1.4 %, none on 0.7 %); no field of these rows says `tencent/CN`, patch 26.19 or the Tencent data date; `appearanceRate`, `rank`, `tier` keep their Tencent CN 16.19 label. A row never carries one label for two populations. |

Also stop on: insufficient credits, auth failure, a release change mid-run, a release
older than the ingest age limit, an unresolvable reviewer disagreement, or any
hand-edited statistic.

## Reviewer protocol (Sol 6.1, max effort)

Pass A is the adversarial verifier; pass B is the independent second verifier. Both
are Sol 6.1 at max effort, hosted as agents with fresh context and read-only access.
Neither implements or edits code; neither can waive a failed gate. Follow red-team §5:
the finder does not verify itself; consensus does not waive verification; rejected
findings stay in the report; the human decides. Same model twice is less independent
than two models, so pass B gets the extra hunts below and a different brief order.

- **Inputs:** the frozen `docs/reviews/aramgg-proof-<runId>/bundle/` (sha256
  manifest, including `raw-tuples.jsonl.gz` and `archive-manifest.json`), the candidate
  feeds, the archive artifact when the owner allows it, the extractor, and the
  questions in Appendix B. The bundle is a claim, not proof: reviewers re-derive from
  primary artifacts with their own code and list the commands they ran.
- **Isolation:** pass A runs first with only the bundle and its brief. Compute the
  sha256 of its verdict and record it in `seal.json` **before** pass B starts. Pass
  B's inputs contain nothing from pass A.
- **Invocation:** launch each pass as an agent on Sol 6.1 at max effort. If the
  session cannot launch that model, stop with `AWAITING_REVIEWERS` (briefs, bundle and
  the verdict-ingest command ready) and do not substitute another model unless the
  owner named it.
- **Verdict file:** the required output (Appendix B) as JSON plus an `answers` object
  holding Q1–Q20, each with `answer` and `evidence`. A blank answer, a `bundleSha256`
  mismatch, a missing reviewer identity, or a PASS whose acceptance conditions are
  unmet ⇒ `NEEDS_REVIEW`. Any verdict not `PASS` blocks.
- **Reconciliation** (deterministic; no reviewer defers to the other). Produce: pass A
  verdict; pass B verdict; findings agreed by both; A-only; B-only; contradictions.
  Reproduce every reviewer-only concern mechanically where possible and mark it
  `confirmed`, `rejected` or `residual`, with the command and output. An unresolvable
  disagreement ⇒ `NEEDS_REVIEW`. Promotion needs both passes `PASS`, confirmed
  blockers = 0, gate errors = 0.
- **A defect found in review** (code, not provider data): fix (red test first) →
  replay from the archive artifact (never re-fetch) → new digest → new bundle → run
  **both** passes again. Verdicts never carry across bundle hashes. A defect in the
  provider data fails the run; nothing is promoted; the next attempt needs a new UTC
  day and an owner decision.

## Site, scoring and suite (Phase 8)

- **Two states.** Baseline (Phase 0) fully green. Post-promotion: the red set equals
  the allowlist measured in Phase 1 (findings §6: 15 tests), each shown failing for
  its stated cause and nothing else. `unittest` stays green (543 OK on the real
  feeds). "Full repo validation" in the definition of done means exactly this until
  the grade implementation (tiers report, phases 4 and 5) ships.
- **Build against the promoted feeds.** Every check below runs on a build of the
  promoted (still uncommitted) `data/internal/` feeds. Record whether the build
  passes and its page count. On the staged feeds it passes (7,281 pages), the
  boundary check finds 0 leaks, the rendered-HTML lint 0 problems, and grade chips
  drop to 0 on every checked page (findings §6).
- **Kill switch.** Build twice (stats on; `WASFUN_AUGMENT_STATS=off`), serve each, and
  run `python3 scripts/verify_kill_switch.py --base <url> --expect on|off` against the
  candidate feeds (its fingerprints come from the feed).
- **Boundaries.** `python3 scripts/validate_stats_feeds.py`,
  `verify_public_bundle_boundary.py`, `lint_rendered_html.py`.
- **Pair WR at the data-access layer.** No page renders pair WR at this SHA, so "the
  page shows the champion's own WR" cannot be checked on pages. Instead, for ≥ 10
  shared augments across ≥ 2 champions each, call
  `loadChampionAugmentPairStats(slug)` and require the same `winRate`, `wins`,
  `games` as the feed row and `A + X ≠ B + X` where the provider values differ (the
  real data has 209 augments with three or more champions at 500 or more games).
  Wiring pair WR into pages is a separate, separately reviewed change.
- **Rendered-page audit.** Pick five champions by a rule you record (melee carry, ADC,
  mage, tank/support, and the lowest-`winRate` champion as off-meta) and audit their
  pages in `en` plus one CJK locale: no global WR presented as the champion's, "Seen"
  wording intact, and — because the score pack is null — no grades or letters
  anywhere, stated plainly. List every existing string that becomes false under a
  champion-specific feed (e.g. the champion augment footnote saying the source's
  per-champion win rates copy the global one) as a switch prerequisite, not a fix.
- **Grading.** State it explicitly: with ARAMGG feeds the score pack is null and
  nothing is graded. The owner chose ARAMGG's tiers on 2026-09-30, and the design
  (labelled tier chips, a tier prior, our own posterior from the counts) is in the
  tiers report; implementing it is a separate change, so `synergy()` still cannot be
  quantified here. Do not rebuild history, wire pair-aware grading, add tier chips or
  "fix" the null pack in this run; if anyone proposes it, stop and split it out.
- **Full suite**, every command with its result: `npm test`;
  `npx eslint src scripts` (CI runs `npm run lint`); `npm run build`;
  `python3 scripts/validate_stats_feeds.py`;
  `python3 scripts/verify_public_bundle_boundary.py`;
  `python3 scripts/lint_rendered_html.py`;
  `(cd overlay && npm test && npm run build && npm run audit:windows-artifact)`;
  `(cd scripts && python3 -m unittest discover -p "test_*.py")`;
  `python3 -m pytest scripts/model/tests -q`.

## Proof packet

`docs/reviews/<run-date>-pr77-aramgg-production-proof.md`, with
`docs/reviews/aramgg-proof-<runId>/` holding `bundle.json`, `manifest.json`,
`examples.md`, `reviews/{a,b}/`, `seal.json`, `reconciliation.json`, `approval.json`,
`commands.log`. No raw provider payloads.

Contents: **git state** (main, PR #77, integrated and candidate SHAs); **provider**
(`dataVersion`, patch, data date, credits before / spent / remaining, run and job
ids); **champion coverage** (expected 173; mapped; fetched; missing; 404;
duplicates); **pair coverage** (total rows; measured WR rows; denominator-backed
rows; appearance rows; not-published; zero-game dropped; unresolved identity rows);
**semantic proof** (`winRate` status; equal-to-global; different-from-global; the
offset; the deviation distribution; the golden comparison); **reviewer results** (pass
A, pass B, reconciled blockers, residual risks); **test results** (every command from
Phase 0 and Phase 8); **what changes at the switch** (the red allowlist and why; no
grades; freshness; the strings that become false); **human spot checks** — raw →
normalized → candidate feed row → `loadChampionAugmentPairStats` output → rendered HTML
(or "no rendering consumer at this SHA") for representative pairs.

## The switch stays a separate approval

Do not merge #77 or set `WASFUN_ARAMGG_LANE=on`. Return the packet and stop. The
owner's approval also covers what this run deliberately did not touch: the grade
implementation (without it the site has no letters; the path is chosen, the work is
not done, tiers report sections 6 and 9), the champion catalog and source copy in five
locales (`stats-provenance.test.ts`), the rights sign-off (ARAMGG's written answer),
the UI provenance labels, wiring pair WR into pages, the freshness stance (the source
reads stale until ARAMGG publishes a newer release) and CLAUDE.md's "per-champion win
rates are copies" line.

After explicit approval: enable the lane; confirm legacy stats cannot overwrite the
ARAMGG feed (exit 2 must fail, not fall back); run the normal Update Data workflow and
let its pre-push gate finish; verify `main`, the Vercel deployment, representative
live champion pages, provenance and the stats kill switch.

## Definition of done

All 173 production champions are deterministically mapped to one ARAMGG release;
their provider-published augment rows are archived; every measured champion+augment
WR is denominator-backed by its own wins and games and mathematically reproducible;
the dataset is demonstrably champion-specific rather than copied from global rates;
pair appearance is preserved without overstating its denominator; every statistic's
source, patch and date are stated as the provider states them; and the complete
candidate survives deterministic validation, archive replay, two independent Sol 6.1
reviews, reconciliation, atomic promotion, full repo validation (as defined in Phase
8) and the site checks above. Anything less is not the production proof.

---

## Appendix A — Evidence bundle (`bundle.json`, computed by the hook)

- **Run:** run id (`<UTC date>-<integrated sha7>`); Actions run and job ids; git SHA;
  PR #77 head SHA; main SHA; ARAMGG `dataVersion` (start and end); ARAMGG patch;
  structural Riot patch; `fetchStartedAt`; `fetchCompletedAt`; credits before / spent /
  remaining; `sha256` of the archive files, both feeds and the candidate digest, with
  the digest's excluded fields.
- **Roster:** expected 173; provider champion ids; mapped; missing; extra; duplicate
  ids; 404 champions; unranked-not-fetched; join method per champion.
- **Augment identity:** global live augment count; resolved; reviewed provider-only;
  unreviewed; duplicates.
- **Pairs:** total champion+augment rows; measured WR rows; rows with `num_games`; rows
  with `num_win_games`; rows with appearance; not-published; zero-game rows dropped
  (each listed); partial triplets; unresolved pair identities; deviation max and
  histogram; smallest measured sample.
- **Semantics:** `augments[].winRate.status`; rows equal / different vs the
  corresponding global WR; percentage equal; the offsets; the shared-augment examples
  (augment, global WR; then champions A, B, C with pair WR, wins, games; each
  recomputed).
- **Appearance:** rows with / without a value; champions with appearance data;
  conversion check result; per-champion sums.
- **Validation:** `validate_stats_feeds` errors and warnings; roster assertion;
  duplicate-pair assertion; wins/games reproduction; same-release assertion;
  snapshot/provider consistency; replay equivalence; golden comparison; every gate id
  with PASS / FAIL / NEEDS_REVIEW and its evidence.
- **173-row manifest**, one row per production champion: `championId`, `slug`,
  `name`, `providerId`, payload status, provider augment rows, resolved augment
  rows, measured WR rows, appearance rows, not-published rows, zero-game rows,
  unresolved identity rows, `errors`. No aggregate-only proof.

## Appendix B — Reviewer brief (both passes)

**Questions (answer each with evidence):**

1. Is roster coverage actually 173/173?
2. Is any champion mapped by positional/fuzzy fallback?
3. Are any duplicate champion IDs present?
4. Are any duplicate champion+augment pairs present?
5. Does every measured pair WR have wins + games?
6. Does wins/games reproduce WR?
7. Are zero-game rows excluded from measured outcomes?
8. Does `champion-specific` semantics match the actual dataset?
9. Are pair rates genuinely different from global rates?
10. Are any unresolved/unreviewed live augment identities present?
11. Did one provider release cover the full loop?
12. Are any rows silently inferred or synthesized?
13. Is pair `pick_rate` being mislabeled as PR?
14. Is provider provenance complete?
15. Could legacy arammayhem data have leaked into the candidate feed?
16. Could old-provider snapshots contaminate 24H comparisons?
17. Could promotion leave feeds/snapshots cross-versioned?
18. Are any warnings actually production blockers?
19. Are disclosure boundaries preserved?
20. Is there any evidence that "173 fetched" is being confused with "173 correctly mapped"?

**Pass B additionally hunts:** incompleteness hidden by aggregate counts;
denominator strengthening; stale/raw archive contamination; mixed `dataVersion`;
source/provider mixing; identity collisions; missing champions hidden as empty
arrays; pair rows copied from global data; sample suppression treated as zero; UI
fields that still read global WR after the feed becomes champion-specific.

**Required output (verbatim headings):**

```
VERDICT: PASS | FAIL | NEEDS_REVIEW

Confirmed blockers:
...

Rejected concerns:
...

Residual risks:
...

Evidence checked:
...

Exact acceptance conditions:
...
```
