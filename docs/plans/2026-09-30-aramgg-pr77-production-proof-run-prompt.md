# ARAMGG PR #77 production-proof run — Claude Code prompt

Refined 2026-09-30 from a WebGPT draft and checked against `main` @ `69ee5ae` and
PR #77 head @ `b5884a6`. Where the draft and the repo disagreed, this version
follows the repo and says why. Edit the Defaults, then give Claude Code this whole
file (paste it, or say "Execute `docs/plans/2026-09-30-aramgg-pr77-production-proof-run-prompt.md`")
at the repo root, on branch `claude/aramgg-pr77-verification-rq21zz`.

## Defaults (edit before running)

| Decision | Default | Change it if |
| --- | --- | --- |
| Where the paid fetch runs | In the session, key from the environment, archive on local disk | you want GitHub Actions: the workflow must then also upload the archive and bundle as private artifacts with `if: always()` |
| `aramgg-full-ingest.yml` | Made non-publishing (drop the commit/push and `contents: write`) so it stops being a "publisher" | you want it to keep pushing: it must then run all 13 normal-CI checks first (AGENTS.md) |
| Astra High / Herdr invocation | Not defined in this repo. If a reviewer is not invocable in-session, the run stops at `AWAITING_REVIEWERS` with the frozen bundle and briefs ready | you name the exact CLI / agent / adapter to call |
| Win-rate arithmetic tolerance | ≤ 0.06 pp per row (the site's boundary); report the deviation against the 0.51 pp ingest constant | the provider's precision proves tighter (4-decimal fractions ⇒ ≤ 0.005 pp) |
| "Copy of global" threshold | ≤ 5 % of rows equal to the global rate (within 0.005 pp), on augments listed for ≥ 2 champions | the observed distribution says otherwise; reviewers may challenge it |
| Credit cap | `--credit-budget 185` (175 needed; margin for counted retries; the pool is 200) | — |
| Suite after promotion | Exactly two `stats-provenance.test.ts` assertions (catalog host, source copy) are expected red until the owner-gated catalog/copy switch; everything else green | you want the switch rehearsed in-branch |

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
  named `pick_rate`. If you find primary provider evidence of the denominator
  during the run, that is a separate contract change: archive the evidence,
  update the contract, add tests, send the semantic change through both
  reviewers, and do not promote it silently. This run's candidate still ships
  Seen / appearance.
- **Partial success is failure.** A failed run promotes nothing.

This run adds a mandatory **verifier hook** and two independent review passes
(**Astra High**, **Herdr**). Nothing is production-ready until both pass. You
prepare and prove; the owner approves any switch.

**You may:** edit code and tests on the branch, run the suites, spend one
paid ingest (≤ 175 credits), commit and push to `claude/aramgg-pr77-verification-rq21zz`.
**You may not:** merge #77; push to `main` or to PR #77's branch; set
`WASFUN_ARAMGG_LANE=on`; change the catalog, source copy, rights reading or
grading; wire pair WR into pages; hand-edit generated data; print or log the
key; write, edit or simulate a reviewer verdict; open a PR unless asked.

**Read first, in full:** `AGENTS.md` (Data Ladder; Update Pipeline);
`scripts/fetch_aramgg_stats.py`, `aramgg_adapter_contract.py`
(`CONFIRMED_CONTRACT`), `aramgg_feeds.py`, `aramgg_raw_archive.py`,
`validate_stats_feeds.py`; `src/lib/champions/augment-pair-stats.ts`,
`src/lib/score/stability.ts`; `docs/design/2026-09-27-prototype-baseline-red-team.md`
§5; `docs/reviews/2026-09-27-pr77-aramgg-multi-axis-review.md` (on the PR head).

## Ground truth (verified 2026-09-30 — treat as claims to re-test)

If a row is false when you check it, say so in the packet and follow the repo.

| # | Fact | Re-verify |
| --- | --- | --- |
| 1 | PR #77 is open, **draft**, head `claude/verify-environment-setup-gn7soq` @ `b5884a6` (38 commits) and **dirty** against `main` (+18 commits, mostly `data:`). | `gh pr view 77` or the GitHub MCP `pull_request_read`; `git rev-list --count origin/claude/verify-environment-setup-gn7soq..origin/main` |
| 2 | Merge trial: conflicts only in `CLAUDE.md` (the PR's edits there were obsolete STATE-block numbers → keep main's) and `scripts/state.json` (main deleted it → accept the deletion). After that: vitest 759/760 — the one failure is `update-workflow-ordering.test.ts` on `aramgg-full-ingest.yml`; script `unittest` 543 OK (1 skipped); overlay `npm ci`, tests (27), build and `audit:windows-artifact` pass. | Phase 0 |
| 3 | Roster: 173 unique ids and slugs in `public/data/champions.json`. `data/internal/*-feed.json` are still `arammayhem.com` (patch 26.19); no ARAMGG feed is promoted. | read the JSON |
| 4 | Contract: `https://data.dtodo.cn/api/v1/en`, Bearer key from `ARAMGG_DATA_API_KEY`; 60 req/min; **200 credits per UTC day** (resets 00:00 UTC). Free: `config.json`, `HEAD`. 1 credit each: `augments.json`, `champions.json`, every `data/champion-augments/{id}.json` ⇒ **a full sync = 175 credits: one attempt per UTC day.** Credits arrive in `x-credits-*` headers (`client.provider_credits`). | `CONFIRMED_CONTRACT`, `aramgg_client.py` |
| 5 | `run_refresh` (`scripts/fetch_aramgg_stats.py`) does fetch → normalize → drop zero-game rows → build both feeds in scratch → `validate_stats_feeds` → snapshots → `atomic_write_many`, **all in one process**: there is no seam for a verifier or a reviewer. Exit codes 0 promoted/unchanged, 2 not enabled or key missing, 3 failed. `--replay` makes no requests but still constructs the keyed client (exit 2 without the key). | read the file |
| 6 | Raw archive `.aramgg-raw-archive/`: gitignored, local, one `dataVersion` at a time (**a newer one wipes it**), written per payload as it arrives; `--resume` / `--replay`. It keeps the first `config.json`, not the post-loop re-read, and no fetch times. | `scripts/aramgg_raw_archive.py` |
| 7 | The daily validator is deliberately loose: ≥ 150 champions; up to `max(2, n//20)` = 8 empty or off-roster champions; ≤ 5 unreviewed live identities (the lane's own pre-loop check already refuses any); ≥ 90 % resolved; copy-of-global gate only at ≥ 50 % equal; wins/games tolerance 0.51 pp. The champion join falls back Riot id → slug → normalized name. The proof needs stricter rules than production tolerates. | `validate_stats_feeds.py`, `aramgg_feeds.py`, `aramgg_adapter_contract.py` |
| 8 | The site's truth boundary (`src/lib/champions/augment-pair-stats.ts`) nulls a pair's WR/wins/games when they disagree by more than **0.06 pp** — stricter than ingest's 0.51 pp. A row can be "measured" in the feed and never shown. | same file, `RATE_TOLERANCE_PCT` |
| 9 | `loadChampionAugmentPairStats` has **no importer but its test** at the PR head; champion pages still say WR is "across all champions" and name arammayhem.com (`messages/*.json`). | `grep -rn augment-pair-stats src` |
| 10 | Grading: `championSet` picks from global posteriors (pair-aware grading is "a separate model change"). But `synergy()` (the `Better on <champion>` badge, member-gated) switches on whenever `semantics["augments[].winRate"].status` is `champion-specific` (`src/lib/score/stability.ts`, `pack.ts`). Promoting a champion-specific feed changes member-visible output even though letters do not move. | those files |
| 11 | Provider gate `stats-provenance.test.ts`: both feeds' provider must equal the catalog's (`public/data/meta.json` source host) and the source copy in all five locales. ARAMGG feeds + arammayhem catalog/copy ⇒ two assertions red **by design** (reproduced by flipping both feeds' provider to `aramgg`: exactly the catalog-host and source-copy tests fail, the other four pass); handoff step 4 (owner-gated) turns them green. | that test |
| 12 | `aramgg-full-ingest.yml` (manual, non-main): fetch (no `--force`) → `validate_stats_feeds` + inline asserts → **commit and push feeds and snapshots** to the running branch. No verifier, no reviewer gate, no archive upload. `contents: write` + `git push` make it a publisher under `update-workflow-ordering.test.ts`. | the workflow |
| 13 | `docs/handoffs/2026-09-27-aramgg-ingest.md` is stale (key "rejected", per-champion WR "not-published"). Code wins: the live probe of 2026-09-28 (`dataVersion 16.19.1`) shows the raw per-champion file publishing WR/wins/games. | `CONFIRMED_CONTRACT` comments |
| 14 | History: the 2026-09-28 full fetch reached final feed validation with no pair-outcome or schema failure, spent that day's credits, then stopped at the identity gate. 18 live identities are now reviewed (`data/internal/augment-stats-aliases.json`). | PR #77 body |

## Operating rules

1. **One paid attempt per UTC day.** After the first paid request the only
   allowed invocations are `--resume` (loop interrupted) and `--replay`
   (anything after the loop). Never a second `--force` live run. Before any
   re-run, `cp -a .aramgg-raw-archive` to a backup outside the repo with a
   sha256 manifest: a live run on a newer `dataVersion` wipes the archive.
2. **The archive is the only copy of the paid bytes.** It is local and dies
   with a reclaimed cloud container. Do not end or idle the session between the
   fetch and the approved promotion unless the archive is exported where the
   owner names. Never commit raw payloads.
3. **Key hygiene.** Check `ARAMGG_DATA_API_KEY` by name only
   (`[ -n "${ARAMGG_DATA_API_KEY:-}" ]`). Never echo it or put it on a command
   line, in a log, bundle or commit. Before freezing the bundle,
   `grep -R hx_live_ <run dir>` must be empty.
4. **Verdict integrity.** Only the real Astra High and Herdr produce their
   verdicts. A Claude subagent may serve as an extra, **non-gating** reviewer
   (red-team §5), labelled as such.
5. **Generated data is never hand-edited.** Regenerate on conflicts.
6. **Red test first, smallest change.** Reuse `run_refresh` stages, `RawArchive`,
   `validate_stats_feeds`, `atomic_write_many`. The daily pipeline behaves
   exactly as before: do not move its production floors.
7. **Evidence over prose.** Every number in the packet points to a file
   (path + sha256) or a command (exit code + output). Write large JSON to
   files; print summaries.
8. **Track phases** in the task list; complete one only when its exit output
   is captured.

## Phases

### Phase 0 — Integrate and baseline (0 credits)

This is a branch-level integration for the proof run; PR #77 stays open, draft
and untouched.

```bash
git fetch origin main claude/verify-environment-setup-gn7soq
git checkout claude/aramgg-pr77-verification-rq21zz   # main + this prompt
git merge --no-ff origin/claude/verify-environment-setup-gn7soq
git checkout --ours CLAUDE.md && git add CLAUDE.md     # main's; the PR's edits were stale numbers
git rm scripts/state.json                              # deleted on main
```

Then make `aramgg-full-ingest.yml` non-publishing (see Defaults) and re-run
`update-workflow-ordering.test.ts`; never weaken that test. Baseline, all green:

```bash
npm ci && npm test && npx eslint src scripts && npm run build
(cd overlay && npm ci && npm test && npm run build && npm run audit:windows-artifact)
(cd scripts && python3 -m unittest discover -p "test_*.py")
pip install pytest numpy && python3 -m pytest scripts/model/tests -q
```

The audit runs on Linux after the overlay build (it scans the overlay's data,
`dist`, capabilities and Tauri config; a packaged installer only if present).
**Exit gate:** green baseline; `main`, PR #77 head and integrated SHAs recorded.
Re-check `git rev-list --count HEAD..origin/main` right before Phase 3; if `main`
moved, merge again and re-run the fast gates (a moved roster stops the run at G1,
by design).

### Phase 1 — Build the verifier hook (0 credits, red tests first)

Implement (names are suggestions: `scripts/aramgg_verify.py`,
`scripts/test_aramgg_verify.py`):

1. **Seam.** A `verify` stage in `run_refresh` between `validate` and
   `snapshot`. It receives structured inputs (candidate feeds, raw archive,
   roster, contract, run context) and returns
   `VerifierResult(verdict, checks[], evidence)` with `verdict` ∈
   `PASS` / `FAIL` / `NEEDS_REVIEW`. Only `PASS` continues.
2. **Fail-closed.** A check that raises ⇒ `FAIL`; missing evidence ⇒
   `NEEDS_REVIEW`; a warning never satisfies a gate; an unknown check id ⇒
   `FAIL`. No `except` that downgrades or swallows.
3. **Independent re-derivation.** The hook re-reads every champion payload from
   the archive with its own small extractor (not `AramggNormalizer`) and diffs
   every candidate pair row against it. Evidence comes from files, never prose.
4. **Two-phase flow.** *Candidate mode* (e.g. `--candidate-dir DIR`): fetch (or
   replay) → build → validate → verify → write candidate feeds, the snapshots
   to be, `bundle.json`, `manifest.json`, and **never promote**. *Approved
   promotion* (`--replay --approval FILE`): refuses unless the approval binds the
   candidate digest, the bundle sha256, both verdict hashes and
   `confirmedBlockers == 0`; recomputes the digest from the archive, refuses on
   mismatch, then calls `atomic_write_many`. The daily `update-data.sh` path is
   unchanged.
5. **Archive additions.** Archive the post-loop `config.json` re-read
   (`version-end.json`) so "same release" is provable offline; record
   `fetchStartedAt`, `fetchCompletedAt`, per-payload `fetchedAt` and the
   `x-credits-*` headers of the first and last response.
6. **Deterministic replay.** Replay must reproduce the candidate byte-for-byte
   or digest-for-digest. Prefer reusing the archived fetch time (it is also the
   truthful `fetchedAt`) over excluding fields from the digest; list any
   excluded field in the bundle.
7. **Strict profile.** The gates below live in the hook. Do not edit the daily
   validator's floors.
8. **Tests.** One failing fixture per gate (build a 173-champion fixture from the
   real roster ids on the shapes in `test_aramgg_mapping.py`) proving `FAIL`; one
   clean fixture proving `PASS`; a monkeypatched exception ⇒ `FAIL`; a tampered
   archive ⇒ digest mismatch ⇒ refused promotion; a mismatched approval ⇒
   refused.
9. **Rehearsal.** Run the entire two-phase flow on the fixture archive, including
   verdict ingest and reconciliation with hand-written **fixture** verdicts kept
   apart from real reviewer output. Promote the fixture candidate into a scratch
   copy and confirm exactly the two `stats-provenance` assertions go red.

**Exit gate:** new tests green; rehearsal passes; a written list of every gate a
fixture proves can fail.

### Phase 2 — Preflight (free calls, then two credits inside the run)

Stop on any failure:

- Key present by name (absent ⇒ stop; the owner supplies it through the
  environment, never chat); free `HEAD` authenticates; `config.json` valid; the
  ARAMGG patch passes the structural cross-check
  (`data/internal/patch-metadata.json`).
- Credits: never estimated. Read `x-credits-remaining` from the free calls if the
  provider sends it there; the run's own pre-loop check (after `augments.json` and
  `champions.json`, 2 credits) refuses a loop it cannot finish. Record **credits
  before** as remaining + cost from the first paid response. `probe_aramgg.py`
  (≤ 3 credits) is optional; skip it unless the free checks leave the key or
  release in doubt, since it eats the 25-credit margin.
- Archive directory empty (a stale archive is contamination).
- After `augments.json` (1 credit): zero unreviewed live identities — already
  enforced before `champions.json`.
- **Roster gate, after `champions.json` and before the first per-champion
  request.** Join the provider index to the roster by Riot numeric id only
  (`identity == "riot-id"` for all; never array position, slug, name or
  localized similarity, no silent fallback). Print
  `expected = 173`, `mapped`, `missing`, `duplicates`, and list provider
  champions that are unranked, off-roster or duplicated. Any value ≠
  173 / 173 / 0 / 0 ⇒ stop.

### Phase 3 — The paid fetch (one attempt)

```bash
python3 scripts/fetch_aramgg_stats.py --enable --force --credit-budget 185 --candidate-dir <dir>
```

Every payload is archived as it arrives. `dataVersion` is captured before the
loop and re-read after champion 173 (archived); unequal ⇒ reject the run, never
mix releases. A 404 is recorded, and here it is fatal (G3). On an interrupted
loop use `--resume`; do not restart live.

### Phase 4 — Candidate, validation, hook

Scratch candidate → `validate_stats_feeds` → the hook. Anything but `PASS`
stops the run. Write the evidence as a draft `bundle.json` (Appendix A) with the
173-row manifest.

### Phase 5 — Replay proof (0 credits)

Back up the archive (rule 1), then run replay in candidate mode. Require
`requests == 0` and `credits == 0` in its summary and a candidate digest equal
to Phase 4's: 173 mapped, same `dataVersion`, pair row counts, semantic status,
identities, WR/count values, appearance values, dropped-zero-game set. A mismatch
blocks. Add the replay evidence (G14) to the bundle. Reviewers judge this
replay-verified candidate.

### Phase 6 — Freeze and review

Freeze the bundle (read-only, sha256 manifest), then follow **Reviewer protocol**
below: Astra High, seal its verdict hash, then Herdr blind to Astra.

### Phase 7 — Reconcile, final gate, approval

Reconcile deterministically. Re-run the hook and validators on the **same
digest**; if anything changed since the freeze, restart from Phase 5. Only when
all of `Astra = PASS`, `Herdr = PASS`, confirmed blockers = 0, gate errors = 0 and
every reviewer acceptance condition is mechanically met, write `approval.json`.

### Phase 8 — Atomic promotion

Promote both feeds and the same-provider snapshots with the approved replay
(existing journal: `atomic_write_many` / `recover_pending_transaction`). Re-read
from disk, re-run G1–G13 on the promoted files, and require the candidate's
key invariants. Any partial state rolls back. Promoted files stay
**uncommitted** until Phase 9 passes; on failure regenerate with `--replay` or
`git restore data/internal`.

### Phase 9 — Site, scoring and suite verification

See **Site, scoring and suite** below.

### Phase 10 — Proof packet, then stop

Write the packet; correct the stale handoff doc and leave a one-line status in it;
commit; push the branch; tag the head `aramgg-proof-<runId>` (push the tag only if
the session's rules allow). Commit the promoted feeds as **their own commit** so
the owner can drop it, and say in the packet that a branch preview may show
ARAMGG numbers under arammayhem.com copy until the switch. Return the packet
**before** anything else. Your final message states the verdicts, the packet path,
what is not done, and the owner decisions still open.

## Verifier gates (any failure = stop, promote nothing)

Ids are used by the hook, the bundle, the reviewers and the packet.

| ID | Assertion |
| --- | --- |
| G1 | Roster has 173 unique champions (ids and slugs). Pinned as an assertion; never edit the number. |
| G2 | Every ranked provider champion joins a roster champion by Riot id; mapped 173, missing 0, extra 0, duplicate provider ids 0. |
| G3 | 173 fetched payloads; 0 HTTP 404s; 0 unranked-not-fetched; 0 champions with no augment rows. The 173-row manifest exists and its totals equal the feed's. |
| G4 | One release: start `dataVersion` == post-loop `dataVersion` == each payload's `meta` (where the envelope carries it) == feed `dataVersion`. One provider (`aramgg`) in both feeds, snapshots and provenance. Patch cross-check passes. |
| G5 | 0 unreviewed live augment identities; 0 duplicate live identities; provider-only reviewed rows keep `augmentId: null` and are counted and listed. |
| G6 | 0 duplicate (champion, rarity, augment) pairs; 0 rows resolving two source rows to one `augmentId`. |
| G7 | Every measured row has `win_rate`, `num_win_games`, `num_games`; all-null rows are `not-published` with null fields; 0 partial triplets; 0 filled or inferred values (the re-derivation diff is empty; raw null stays null, never 0). |
| G8 | `games > 0`, integers, `0 ≤ wins ≤ games`; \|100·wins/games − winRate\| ≤ 0.06 pp on every row, max and distribution reported (a row in (0.06, 0.51] fails: the site would hide it); 0 measured zero-game rows; dropped zero-game pairs == provenance list == raw rows with `num_games == 0`. |
| G9 | `semantics["augments[].winRate"].status == "champion-specific"`. Never `global-copy`, `mixed`, `unknown` or `not-published`. |
| G10 | Pair-specific: comparable / equal-to-global / different-from-global counts (within 0.005 pp). On augments listed for ≥ 2 champions the equal share ≤ 5 % and the pair − global spread is non-degenerate. Single-champion augments (e.g. champion-scoped ability augments) may equal the global rate legitimately, since one champion supplies all the games: report them separately, do not blend them in. ≥ 10 shared-augment examples (≥ 3 champions each) recomputed. |
| G11 | Appearance: each candidate `appearanceRate` equals the raw `pick_rate` converted once (0–1 → percent), recomputed for every row, in [0, 100], bound to its own pair, never a global `pickRate` substitution; `units.appearanceRate.status == "unconfirmed"`; nothing labelled PR or pick rate; coverage counts reported. |
| G12 | Provenance complete (endpoints, `dataVersion`, patch, `dataDate`, population, rights, dropped rows, `normalizerReport`). No legacy `arammayhem` data in feeds or snapshots; snapshots same-provider and same-release (no cross-versioned promotion). `verify_public_bundle_boundary.py` and `public-data-boundary.test.ts` pass. No key material anywhere. |
| G13 | `validate_stats_feeds`: 0 errors. Every warning classified blocker / non-blocker with a reason; none silently waived. |
| G14 | Replay reproduces the candidate (Phase 5): 0 requests, 0 credits, equal digest. |
| G15 | Astra PASS and Herdr PASS, each bound to the frozen bundle sha256; reconciliation: 0 confirmed blockers. |
| G16 | Promotion is journaled and atomic; the promoted files re-validate with invariants identical to the candidate. |

Also stop on: insufficient credits, auth failure, a release change mid-run, an
unresolvable reviewer disagreement, or any hand-edited statistic.

## Reviewer protocol (Astra High, Herdr)

Astra High is the adversarial verifier; Herdr is the independent second
verifier. Neither implements or edits code; neither can waive a failed gate.
Follow red-team §5: the finder does not verify itself; consensus does not waive
verification; rejected findings stay in the report; the human decides.

- **Inputs:** the frozen `docs/reviews/aramgg-proof-<runId>/bundle/` (sha256
  manifest), the candidate feeds, read-only access to the raw archive (its hashes
  only if the owner withholds raw bytes) and the extractor, and the questions in
  Appendix B. The bundle is a claim, not proof: reviewers re-derive from primary
  artifacts with their own code and list the commands they ran.
- **Isolation:** Astra runs first with only the bundle and its brief. Compute the
  sha256 of its verdict and record it in `seal.json` **before** Herdr starts.
  Herdr's inputs contain nothing from Astra.
- **Invocation:** use the exact adapter the owner named. If a reviewer cannot be
  invoked, stop with `AWAITING_REVIEWERS` (briefs, bundle and the verdict-ingest
  command ready), export the archive per rule 2, and do not substitute.
- **Verdict file:** the required output (Appendix B) as JSON plus an `answers`
  object holding Q1–Q20, each with `answer` and `evidence`. A blank answer, a
  `bundleSha256` mismatch, a missing reviewer identity, or a PASS whose
  acceptance conditions are unmet ⇒ `NEEDS_REVIEW`. Any verdict not `PASS` blocks.
- **Reconciliation** (deterministic; no reviewer defers to the other). Produce:
  Astra verdict; Herdr verdict; findings agreed by both; Astra-only; Herdr-only;
  contradictions. Reproduce every reviewer-only concern mechanically where
  possible and mark it `confirmed`, `rejected` or `residual`, with the command and
  output. An unresolvable disagreement ⇒ `NEEDS_REVIEW`. Promotion needs Astra =
  PASS, Herdr = PASS, confirmed blockers = 0, gate errors = 0.
- **A defect found in review** (code, not provider data): fix (red test first) →
  replay from the archive (never re-fetch) → new digest → new bundle → run
  **both** reviewers again. Verdicts never carry across bundle hashes. A defect in
  the provider data fails the run; nothing is promoted; the next attempt needs a
  new UTC day and an owner decision.

## Site, scoring and suite (Phase 9)

- **Two states.** Baseline (Phase 0) fully green. Post-promotion: everything
  green except the two expected provider-gate assertions (Defaults), each shown
  failing for that reason only.
- **Build against the promoted feeds.** Every check below runs on a build of the
  promoted (still uncommitted) `data/internal/` feeds.
- **Kill switch.** Build twice (stats on; `WASFUN_AUGMENT_STATS=off`), serve each,
  and run `python3 scripts/verify_kill_switch.py --base <url> --expect on|off`
  against the candidate feeds (its fingerprints come from the feed).
- **Boundaries.** `python3 scripts/validate_stats_feeds.py`,
  `verify_public_bundle_boundary.py`, `lint_rendered_html.py`.
- **Pair WR at the data-access layer.** No page renders pair WR at this SHA, so
  "the page shows the champion's own WR" cannot be checked on pages. Instead, for
  ≥ 10 shared augments across ≥ 2 champions each, call
  `loadChampionAugmentPairStats(slug)` and require the same `winRate`, `wins`,
  `games` as the feed row (not nulled by the 0.06 pp boundary) and
  `A + X ≠ B + X` where the provider values differ. Wiring pair WR into pages is a
  separate, separately reviewed change; do not do it here.
- **Rendered-page audit.** Pick five champions by a rule you record (melee carry,
  ADC, mage, tank/support, and the lowest-`games` champion as off-meta) and audit
  their pages in `en` plus one CJK locale: no global WR presented as the
  champion's, "Seen" wording intact. List every existing string that becomes
  false under a champion-specific feed (e.g. the champion augment footnote saying
  the source's per-champion win rates copy the global one) as a switch
  prerequisite, not a fix for this run.
- **Grading unchanged.** State it explicitly: grading is global-posterior
  (`championSet`). Show the PR's `src/lib/score/**` diff is provenance/status
  plumbing only; `cross-parity.test.ts` (budget 0) stays green. Then enumerate
  everything that changes when the status flips to `champion-specific`
  (`synergy()`, `pack.ts`, `augment-pair-stats.ts`) and quantify how many
  champion+augment pairs `synergy()` would light up on the candidate, with the top
  ten, using the existing pack builder; say so if it cannot be computed cheaply.
  Do not add pair-aware grading; if anyone proposes it, stop and split it out.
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
`examples.md`, `reviews/{astra,herdr}/`, `seal.json`, `reconciliation.json`,
`approval.json`, `commands.log`. No raw provider payloads.

Contents: **git state** (main, PR #77, integrated and candidate SHAs); **provider**
(`dataVersion`, patch, data date, credits before / spent / remaining);
**champion coverage** (expected 173; mapped; fetched; missing; 404; duplicates);
**pair coverage** (total rows; measured WR rows; denominator-backed rows;
appearance rows; not-published; zero-game dropped; unresolved identity rows);
**semantic proof** (`winRate` status; equal-to-global; different-from-global; the
G10 stratification; the deviation distribution); **reviewer results** (Astra High,
Herdr, reconciled blockers, residual risks); **test results** (every command from
Phase 0 and Phase 9); **what changes at the switch** (the `synergy()` count;
expected-red assertions and why); **human spot checks** — raw → normalized →
candidate feed row → `loadChampionAugmentPairStats` output → rendered HTML (or
"no rendering consumer at this SHA") for representative pairs.

## The switch stays a separate approval

Do not merge #77 or set `WASFUN_ARAMGG_LANE=on`. Return the packet and stop.
The owner's approval also covers what this run deliberately did not touch: the
champion catalog and source copy in five locales (`stats-provenance.test.ts`),
the rights sign-off (ARAMGG's written answer), the grading decision, the UI
provenance labels and wiring pair WR into pages, and CLAUDE.md's "per-champion win
rates are copies" line.

After explicit approval: enable the lane; confirm legacy stats cannot overwrite
the ARAMGG feed (exit 2 must fail, not fall back); run the normal Update Data
workflow and let its pre-push gate finish; verify `main`, the Vercel deployment,
representative live champion pages, provenance and the stats kill switch.

## Definition of done

All 173 production champions are deterministically mapped to one ARAMGG release;
their provider-published augment rows are archived; every measured champion+augment
WR is denominator-backed by its own wins and games and mathematically
reproducible; the dataset is demonstrably champion-specific rather than copied
from global rates; pair appearance is preserved without overstating its
denominator; and the complete candidate survives deterministic validation, archive
replay, Astra High adversarial review, Herdr independent review, reconciliation,
atomic promotion, full repo validation and the site checks above. Anything less is
not the production proof.

---

## Appendix A — Evidence bundle (`bundle.json`, computed by the hook)

- **Run:** run id (`<UTC date>-<integrated sha7>`); git SHA; PR #77 head SHA; main
  SHA; ARAMGG `dataVersion` (start and end); ARAMGG patch; structural Riot patch;
  `fetchStartedAt`; `fetchCompletedAt`; credits before / spent / remaining;
  `sha256` of the archive files, both feeds and the candidate digest, with the
  digest's excluded fields.
- **Roster:** expected 173; provider champion ids; mapped; missing; extra; duplicate
  ids; 404 champions; unranked-not-fetched; join method per champion.
- **Augment identity:** global live augment count; resolved; reviewed provider-only;
  unreviewed; duplicates.
- **Pairs:** total champion+augment rows; measured WR rows; rows with `num_games`;
  rows with `num_win_games`; rows with appearance; not-published; zero-game rows
  dropped (each listed); partial triplets; unresolved pair identities; deviation
  max and histogram.
- **Semantics:** `augments[].winRate.status`; rows equal / different vs the
  corresponding global WR; percentage equal; stratified by single- vs
  multi-champion augments; the shared-augment examples (augment, global WR; then
  champions A, B, C with pair WR, wins, games; each recomputed).
- **Appearance:** rows with / without a value; champions with appearance data;
  conversion check result.
- **Validation:** `validate_stats_feeds` errors and warnings; roster assertion;
  duplicate-pair assertion; wins/games reproduction; same-release assertion;
  snapshot/provider consistency; replay equivalence; every gate id with
  PASS / FAIL / NEEDS_REVIEW and its evidence.
- **173-row manifest**, one row per production champion: `championId`, `slug`,
  `name`, `providerId`, payload status, provider augment rows, resolved augment
  rows, measured WR rows, appearance rows, not-published rows, zero-game rows,
  unresolved identity rows, `errors`. No aggregate-only proof.

## Appendix B — Reviewer brief (both reviewers)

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

**Herdr additionally hunts:** incompleteness hidden by aggregate counts;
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
