# ARAMGG champion-specific presentation data: data-ready review (2026-10-04, Taipei)

**Data-readiness verdict: READY_TO_INTEGRATE.** READY_TO_INTEGRATE means no additional paid ARAMGG data request is needed
before the prototype champion surface can consume these artifacts. It does NOT mean production has been enabled:
nothing was merged, promoted, deployed or switched on, and `WASFUN_ARAMGG_LANE` stayed off.

| | |
|---|---|
| Branch | `feature/aramgg-data-ready` (from `fix/aramgg-frozen-consumers` d3c890e) |
| Reviewed code | `fd2060e8b75468daa70d0c8b541f65191a436dc7` (compiler 78cf4a1 + fd2060e, verifier 4694a42 + d11c4ce + 0793028 + fd2060e) |
| Source | the frozen 16.19.2 candidate `.frozen-fixed-r3` (paid run 36798238905, replay r3), patch 26.19 |
| Paid ARAMGG requests / credits | 0 / 0 |
| Review rounds | round 1 at 0793028: FAIL (both reviewers; fixed in fd2060e); round 2 at `fd2060e`: A PASS, B PASS, reconciliation PASS |
| Deterministic verifier | PASS 29/29 before the round-2 reviews; PASS 29/29 after |
| GPT-6.1-Sol reviewer A | PASS (0 blockers, 2 risks) |
| GPT-6.1-Sol reviewer B (blind) | PASS (0 blockers, 3 risks) |
| Reconciliation | PASS |
| Reviewer bundle digest | `7df6d4808695144c1a59c0241c46a3d35bb3aa54a6c7af09ab925df9e0a16620` |

## What was built

`scripts/aramgg_present.py` compiles the champion-specific feed into two artifacts, offline (no network, no
environment variable, no clock), in the Python 3 standard library. The same input bytes give the same output bytes on
Python 3.9 and 3.11 under any hash seed and any input order: the grade model is the reference's
(`buildChampionAugmentGrades`, `src/lib/champions/augment-grades.ts` at 9831921) operation for operation in IEEE
doubles, with fdlibm `exp`/`log` (V8's) instead of the host libm.

```
python3 scripts/aramgg_present.py --feed .frozen-fixed-r3/champion-build-feed.json \
    --augments public/data/augments.json --champions public/data/champions.json --out <dir>
```

Python, not Rust: `crates/wasfun-aramgg-present` does not exist, and the repository's only Rust is the Tauri overlay,
built by `windows-overlay.yml` on Windows runners for `overlay/**` changes only. The data pipeline and the CI that
runs on every push are Python (`scripts/`, `unittest discover` in `ci.yml`), so a Python compiler is tested on every
push with no new toolchain; parity had to be bit-exact against the TypeScript reference, which a stdlib port with V8's
fdlibm reaches. Files added: the compiler, its 22 unit
tests and synthetic fixture (`scripts/test_aramgg_present.py`, `scripts/fixtures/aramgg_present/`), and the verifier
`scripts/verify_aramgg_present.py`. Nothing else changed.

| Artifact | sha256 | Content |
|---|---|---|
| `champion-augment-grades.json` (free) | `c130f6acb40b15d4fe55d4b61f675f7349268cf0f7fadd7fcea3a5ffe0e15ade` | 14,212 rows over 173 champions: `{augmentId, slug, grade, order}` per rarity |
| `champion-augment-evidence.json` (member) | `7177988e53ec82e4b6d0f8e9c57ab1d5af93a207b27949b0093cbc45a0b755ea` | the same 14,212 rows with winRate, wins, games, patch, population, appearanceRate labelled Seen |
| `presentation-report.json` | `a92988a42786d3303240772f02a0e66e7a99de1748f205b1102b462cec85cb65` | counts, exclusions by reason, grade distribution, input hashes (`artifacts/`) |

Both artifacts are paid-derived and are not committed: their bytes are preserved off-repo at
`~/wasfun-preservation/aramgg-data-ready-2026-10-04/artifacts/` and any checkout reproduces them byte for byte from
the frozen candidate with the command above. `artifacts/free-manifest.json` and `artifacts/member-manifest.json` hold
their digests, schema, per-champion counts and no values.

## Grade model

Per champion and rarity, over the rows that pass every data rule: games-weighted leave-one-out lift of each row's WR
against the column's other rows; the column's normal prior (closeNpmle with one pick weight per row: six rounds of a
precision-weighted mean, grid search of the scale over [0.1, 12]); posterior mean m + s²/(s² + se²)·(lift − m);
order by posterior, ties by augmentId; grade at Blom position u = (k − 3/8)/(n + 1/4) in the decision engine's bands:
S+ u < 0.10, S < 0.30, A < 0.60, B < 0.85, C otherwise. No D, no history, no prior from outside the column.

Grades: S+ 1,339 · S 2,896 · A 4,276 · B 3,609 · C 2,092 (prismatic S+ 494 · S 1,047 · A 1,562 · B 1,316 · C 760; gold S+ 523 · S 1,138 · A 1,656 · B 1,410 · C 817; silver S+ 322 · S 711 · A 1,058 · B 883 · C 515).

Reference parity: 519/519 champion × rarity columns, exact order and grade, against the reference with the catalog's
conflicting augmentId removed; 14,212/14,212 posteriors bit-identical. Against the catalog as given exactly 13
columns differ, all of them the columns holding `ARAM_RabbleRousing`, which `public/data/augments.json` lists twice
(Rabble Rousing / Rejuvenation): the compiler fails that identity closed, the reference does not. That is the whole
difference between the reference's 14,225 letters and these 14,212.

## Coverage and exclusions

173/173 active champions (enumerated from `public/data/champions.json`; nothing counts to 173), each with prismatic,
gold and silver groups; 519/519 columns graded. A synthetic roster champion absent from the feed gets three empty
groups and status `unavailable`; one present in the feed is graded with no code change (verifier check 5).

| Reason (brief category) | Rows |
|---|---|
| off patch (26.18, 26.17) | 4,387 |
| missing wins/games | 1,499 |
| unresolved augment (provider-only id) | 1,193 |
| non-live | 277 |
| duplicate (catalog identity conflict) | 13 |
| invalid population | 0 |
| invalid patch (unstated) | 63 |
| other | 0 |
| **excluded** | **7,432** |

21,644 source rows = 14,212 graded + 7,432 excluded; the verifier reclassifies every row with its own code and gets
the same counts and the same graded set.

## Determinism

Two fresh runs (Python 3.11.15 hash seed 1; Python 3.9.6 hash seed 2), network denied, under an audit hook:
free `c130f6acb40b15d4fe55d4b61f675f7349268cf0f7fadd7fcea3a5ffe0e15ade` both times, member `7177988e53ec82e4b6d0f8e9c57ab1d5af93a207b27949b0093cbc45a0b755ea` both times, report `a92988a42786d3303240772f02a0e66e7a99de1748f205b1102b462cec85cb65` both times. Identical:
yes. Reversed feed, rows, catalog and roster give the same artifacts.

## Repository gates

Run by `gates/run-gates.sh` at `fd2060e` and at base d3c890e, every gate in a sandbox that allows loopback only
(its control was refused an outside connect and a DNS lookup) and without `ARAMGG_DATA_API_KEY` or
`WASFUN_ARAMGG_LANE`:

| Gate | Base d3c890e | Head |
|---|---|---|
| Vitest (full) | 791 passed, 3 skipped (96 files) | 791 passed, 3 skipped (96 files) |
| Frozen-consumer vitest / unittest on the candidate | 62 / 103 | 62 / 103 |
| Python `unittest discover` | 615 (3 skipped) | 637 = 615 + 22 new |
| `tsc --noEmit` | 11 errors (pre-existing) | the same 11 |
| Compiler unittest on 3.11 / 3.9 | | 22 / 22 OK |
| model pytest, lint, build, public-bundle boundary, rendered-HTML lint | | all exit 0 |

Overlay parity: not run, no shared scoring code changed.

## Verification chain

1. Deterministic verifier `scripts/verify_aramgg_present.py`, 29 checks (the brief's 26 plus source counts,
   refusals, and the current production catalog): PASS 29/29 (`verifier/verdict-pre-review.json`). Six negative
   controls make it FAIL on the expected checks (`negative-controls/summary.json`): five inputs tampered in one place,
   and the verifier run in a checkout of 0793028, whose compiler round 1 reviewed: FAIL on checks [1, 10, 13, 14, 15, 16, 17, 21, 23, 26] (expected at least [10, 13, 16]); side by side, the round-1 compiler grades all 96 of aatrox's rows under 12 mutants that the fixed compiler makes unavailable (table in the round-1 section below).
2. Reviewer bundle frozen (`review/reviewer-bundle-MANIFEST.sha256`, digest `7df6d4808695144c1a59c0241c46a3d35bb3aa54a6c7af09ab925df9e0a16620`): repository at the reviewed
   commit, candidate, artifacts, reference sources and dumps, verifier output, gate logs, negative controls.
3. Reviewer A (GPT-6.1-Sol, reasoning effort max, Codex `workspace-write` sandbox on its own copy, network off):
   PASS: 20/20 SATISFIED, 0 blockers, 2 risks, 0 owner questions; manifest verified, digest 7df6d480…; reproduced the three artifacts byte for byte; 1130 s (07:53:24 to 08:12:13 Taipei), exit 0, bundle intact after (`review/A/output.json`).
4. A sealed (`review/seal.json`) before B started.
5. Reviewer B, same model, effort, prompt bytes and bundle digest, on its own copy, never shown A's output:
   PASS: 20/20 SATISFIED, 0 blockers, 3 risks, 0 owner questions; manifest verified, digest 7df6d480…; reproduced the three artifacts byte for byte; 1014 s (08:12:35 to 08:29:29 Taipei), exit 0, bundle intact after (`review/B/output.json`). Blindness audit of every command B ran: blind: 51 commands, 4 file changes (all under its scratch/), 4 scripts scanned, 0 web or MCP calls, 0 findings; A's directory was mode 0o0 from 08:12:29 until after B ended (08:29:29), listing refused; round 1's review directory was mode 0o0 from before A started (07:53:22) until after B ended (`review/B-blindness.json`, `review/seal.json`, `review/seal-check-after-B.json`). The audit's first pass
   (`review/B-blindness-first-pass.json`) flagged two of B's commands, both reads of its own copy: a search that
   excluded paths with a negated glob (`rg --files --hidden -g '!.codex/**'`) and `glob("nc*")` over
   `negative-controls/`. The rule was narrowed to what those are not (a network tool is a whole word, not a glob or
   name prefix; `.codex`/`.claude` directly after `!` is an exclusion), 12 new synthetic cases pin both directions
   (`nc -l`, `/usr/bin/nc`, `ssh-keyscan`, `ls .codex`, a negated glob over `~/` still fail), and round 1's audit
   under the narrowed rule is identical to its original (`review/round-1/B-blindness-rerun.json`).
6. Mechanical reconciliation (`reconciliation.json`): PASS: deterministic PASS 29/29, A PASS, B PASS, 0 blockers, 0 contradictions, 0 problems, one bundle digest and one prompt for both reviewers.
7. Final deterministic rerun with this directory scanned for member evidence: PASS 29/29; check 24 scanned 96 files of this directory and found no member evidence value (`verifier/verdict-final.json`).

Effort: `max`, the highest Codex accepts for a single agent; `ultra` was not used because it adds automatic
delegation to sub-agents, which would have weakened the one-reviewer-one-copy blindness record.

Member values written as prose, which check 24's JSON-key pattern cannot see, were scanned for separately in every
file of this directory (`review/scan_member_values.py`, against the member artifact and the report): 17 candidates,
none of them a member row's evidence. Eight are the value control nc2 injects into a free row (that row's member
WR is another number), four are two constants in vitest test names, three are in this file (the B band's upper
bound, and the Python minor version twice), one is a compiler line number in reviewer A's answer, and one is
round-1 reviewer B's range of games over all rows, which names no row.

## Round 1 (FAIL) and the fix

Round 1 ran the same chain on 0793028 (bundle digest `1d526905…`): deterministic PASS 29/29, reviewer A, seal, blind
reviewer B (audit: blind, 0 findings), reconciliation. Both reviewers returned FAIL, with the same two questions
violated (Q4 patch/population fail-closed, Q17 population slips). The reconciliation is FAIL: 3 blockers, 4
contradictions, all of them between the reviewers and the deterministic verdict, none between A and B
(`review/round-1/reconciliation.json`). Every finding, and what fd2060e changed:

| Round-1 finding | Fix in fd2060e | Verified by |
|---|---|---|
| A and B blocker: any `<source>/<region>`-shaped population counted as known, so an invented source (`invented-source/MARS`), `unknown/unknown`, `unverified-source/WORLD` or a region with a control character was graded | a population is known only when it is one the provider documents (`tencent/CN`, `iesdev/WORLD`, `aramgg-client-upload/WORLD`) **and** the feed declares it for that field, compared exactly; a feed without its population declarations is refused | unit tests (red on 0793028), check 16 (17 population mutants, 2 refusals), control nc6 |
| A blocker: check 26 said every gate was green while `tsc` exits 1 | check 26 accepts only the typecheck's non-zero exit, and only when head and base fail on the same pre-existing errors, and says so; the round-2 prompt quotes the brief's rule ("No new typecheck errors") | check 26 |
| B risk: a champion with no `sourceSlug` in the feed, or no `id` in the roster, passed the identity guard | the identity must be present on both sides and equal | unit test, check 13 (2 new mutants), nc6 |
| A risk: a champion whose rows were all excluded kept status `graded` | status `unavailable`, reason `no-graded-rows` | unit test, checks 4 and 9, the zero-grade mutants of checks 14 to 17 |
| A risk: check 24 scanned no file before the reviews | its detail says when no bundle was given; the final run scans this directory | check 24 |
| (not a round-1 finding) the same rule for Seen | Seen is withheld unless its population is known and declared and it is a percentage in [0, 100] | unit test, check 10 |

Control nc6, side by side (`negative-controls/summary.json`): both compilers on the verifier's two-champion mutants, network denied.

| Mutant of aatrox's rows (control: ahri) | 0793028 (round 1) | fd2060e (round 2) |
|---|---|---|
| population as-given | graded, 96 free / 96 member rows | graded, 96 free / 96 member rows |
| population unstated-region | graded, 0 free / 0 member rows | unavailable, 0 free / 0 member rows |
| population no-region | graded, 0 free / 0 member rows | unavailable, 0 free / 0 member rows |
| population blank-source | graded, 0 free / 0 member rows | unavailable, 0 free / 0 member rows |
| population three-parts | graded, 0 free / 0 member rows | unavailable, 0 free / 0 member rows |
| population not-a-string | graded, 0 free / 0 member rows | unavailable, 0 free / 0 member rows |
| population undeclared-provider | graded, 96 free / 96 member rows | unavailable, 0 free / 0 member rows |
| population invented-source | graded, 96 free / 96 member rows | unavailable, 0 free / 0 member rows |
| population unknown | graded, 96 free / 96 member rows | unavailable, 0 free / 0 member rows |
| population unverified-source | graded, 96 free / 96 member rows | unavailable, 0 free / 0 member rows |
| population control-character | graded, 96 free / 96 member rows | unavailable, 0 free / 0 member rows |
| population trailing-newline | graded, 96 free / 96 member rows | unavailable, 0 free / 0 member rows |
| population padded | graded, 96 free / 96 member rows | unavailable, 0 free / 0 member rows |
| population lowercase-region | graded, 96 free / 96 member rows | unavailable, 0 free / 0 member rows |
| population fullwidth-letter | graded, 96 free / 96 member rows | unavailable, 0 free / 0 member rows |
| population declared-invented | graded, 96 free / 96 member rows | unavailable, 0 free / 0 member rows |
| identity missing in feed | graded, 96 free / 96 member rows | unavailable, 0 free / 0 member rows |
| identity missing in roster | graded, 96 free / 96 member rows | unavailable, 0 free / 0 member rows |

The fix changed no artifact byte: the frozen candidate has none of these cases, so the free and member artifacts are
identical to round 1's, and the report differs only in the compiler hash it records. Round 2 re-ran every gate, the
verifier and the controls at fd2060e, and fresh reviewers reviewed a new bundle.

## Remaining non-data blockers (follow-ups, out of this run's scope)

- Production surfaces: the champion header, Plan UI, boots/build UI, membership styling, homepage, navigation,
  Stripe, Supabase, load time, catalog localization cleanup and unrelated TS refactors were out of scope.
- Integration: wiring these artifacts into the prototype champion surface (free file public, member file under the
  server-only boundary), and the decision to promote; rights answer from ARAMGG.
- `public/data/augments.json` lists `ARAM_RabbleRousing` twice (Rabble Rousing / Rejuvenation): fix in the catalog
  pipeline; until then those 13 rows stay excluded.
- `scripts/patch_version.py` differs from `src/lib/patch.ts` on `$` and Unicode digits (the compiler uses an
  ASCII whole-match like the TS).
- 13 columns fit the prior scale at the grid floor (0.1): their letters rest on small posterior gaps.
- Inherent disclosure: a graded augment tells anyone it met the provider's games floor on the patch.
- Reviewer A risk (low), Existing typecheck debt: The standalone typecheck remains red on 11 identical pre-existing errors. This meets the brief's no-new-errors rule; correcting them is outside this review's scope.
- Reviewer A risk (low), Posterior-dump coverage guard: Verifier check 20 trusts the posterior dump's declared column count rather than explicitly checking its complete column-key set. The independent audit confirmed actual coverage of all 519 columns in this frozen dump, so this does not block these artifacts.
- Reviewer B risk (low), Catalog conflict remains: ARAM_RabbleRousing is deliberately omitted from 13 gold columns. Resolving its canonical identity would require recompilation and renewed parity validation.
- Reviewer B risk (low), Verifier requires populated columns: Verifier check 21 returns NEEDS_REVIEW for empty rarity columns despite the contract permitting honest unavailable output. Current 519-column coverage passes; future empty coverage may require manual review.
- Reviewer B risk (medium), Deployment boundary coverage: Verifier check 24 ran without --bundle, and repository gates do not exercise a future consumer of these artifacts. Keep member evidence server-only and verify the boundary when integrating it.

Of reviewer B's medium risk, the first half is closed by step 7 of the chain (the final run scanned this directory);
the second, verifying the server-only boundary in the consumer, belongs to integration.

## Files

| Path | What |
|---|---|
| `source-hashes.json` | candidate, catalog, compiler, verifier, reference hashes; compile command |
| `artifacts/` | free and member manifests (digests, counts, schema, no values), the compiler's report |
| `reports/` | coverage, exclusions, grade distribution, parity, determinism, disclosure (verifier evidence) |
| `verifier/` | pre-review and final verdicts, commands, outputs |
| `gates/` | gate runner, sandbox control, `gates.json` (log hashes), every log |
| `negative-controls/` | the control script and the six FAIL verdicts |
| `review/` | round 2: prompt, output schema, reviewer bundle index and manifest, runner, seal and audit scripts, A and B outputs and run records (event logs hashed, preserved off-repo), seal, seal check, blindness audit and its first pass |
| `review/blindness-tests/` | the 45 synthetic cases the blindness audit must classify, and their result |
| `review/round-1/` | round 1 at 0793028: prompt, bundle manifest and index, verifier verdict, gates and negative-control summaries, A and B outputs and run records, seal, blindness audits (and a rerun under round 2's rule), reconciliation (FAIL) |
| `reconciliation.json` | the mechanical reconciliation |
| `APPROVAL.md` | the final approval record |
