# Post-merge review of #84: data publishers run normal CI before they push — 2026-09-30

**Verdict: PASS WITH FINDINGS.** Both data publishers run every normal-CI
check in the pushing job, before a plain fast-forward push under the same
condition. No production-safety flaw was found in the #84 workflows. The test
that keeps it that way (`update-workflow-ordering.test.ts`) missed 15 of 37
adversarial mutations; 12 of those were structural blind spots, now fixed in
#87 (test-only). Three remaining evasions need deliberate shell code inside a
check step and are left to review.

**Independence caveat.** #84 and this review were written by the same model
family (Claude). This is an adversarial self-review backed by mechanical
evidence (mutations, real Actions runs, a regenerated tree). It is not the
independent second-model review `AGENTS.md` asks for on cross-cutting
changes. A read-only Codex review of #84 and #87 is still recommended.

## Scope

- **Change reviewed:** #84, "ci(data): run normal CI in both data publishers
  before they push", merged 2026-09-29T13:39:20Z as `f2f8123`.
  - Files: `.github/workflows/update-data.yml`,
    `.github/workflows/update-pbe-preview.yml`, `AGENTS.md`,
    `src/lib/__tests__/update-workflow-ordering.test.ts`.
  - Reviewed at `main` = `9f0e3eb`, which adds only #85, a CLAUDE.md edit.
    Since then `main` has gained only `5f27f90`, the first data commit
    published through the gate (see below).
- **Workflows covered:** every workflow in `.github/workflows/`, asking of each
  whether it can put production-relevant data on `main`. Vercel deploys every
  `main` push to production.
- **Questions examined:**
  - **Publishers:** false negatives in publisher discovery; alternate `git push`
    syntax; force push.
  - **Parser:** weaknesses in the hand-written YAML parser.
  - **Masking a failed check:** condition mismatches; `continue-on-error`;
    `always()` / `failure()` / `cancelled()`; `set +e`; `|| true`.
  - **Environment:** setup-step assumptions; CI parity drift.
  - **Published tree:** staged vs validated tree; validation that mutates
    tracked files after staging; untracked output.
  - **Run conditions:** concurrent runs and a moved `main`; the no-change path.
- **Out of scope:** `ingest-telemetry.yml`. It loads telemetry from R2 into
  BigQuery and finalizes trial credits in Supabase with its own secrets. That
  is production-affecting, but it never writes to git, so the push gate does
  not apply to it.

## Evidence

### Which workflows can publish

| Workflow | Token permissions | Pushes to git | Notes |
|---|---|---|---|
| `update-data.yml` | `contents: write`, `issues: write` | `git push` (data/internal, public/data) | gated by #84 |
| `update-pbe-preview.yml` | `contents: write` | `git push` (6 PBE paths) | gated by #84 |
| `freshness-check.yml` | `contents: read`, `issues: write`, `actions: write` | no | can dispatch Update Data, which is itself gated |
| `ci.yml`, `windows-overlay.yml` | none declared, so the repository default | no | normal CI the publishers must match |
| `build-model-candidate.yml` | `contents: read` | no | uploads a signed artifact |
| `verify-live-seo.yml` | `contents: read` | no | read-only checks of the live site |
| `ingest-telemetry.yml` | none declared, so the repository default | no | external stores only (out of scope) |

- **Default token is read-only.** `GET repos/…/actions/permissions/workflow`
  returns `{"default_workflow_permissions":"read"}`. So only a workflow that
  asks for `contents: write`, or brings its own credential, can push.
- **No other credentials.** No workflow checks out with a `token:`, an
  `ssh-key:` or a PAT, and none calls the Vercel CLI.
- **No server-side protection.** Branch protection is unavailable on this plan
  (the API returns 403), so nothing server-side stops a push.

### Real Actions runs

- **Gated push, run end to end.**
  [36567710026](https://github.com/jasonzoidclawd-rgb/wasfun.lol/actions/runs/36567710026)
  was a `workflow_dispatch` of `update-pbe-preview.yml` on the throwaway branch
  `demo/pbe-publish-gate-proof`, made while #84 was open.
  - It staged real PBE changes (`publish=true`) and ran every gated check.
  - Then it pushed `635002e..fb655aa` to the demo branch, not `main`.
  - Its log also shows that `actions/checkout` writes the token as
    `http.https://github.com/.extraheader` and removes it only in the
    post-job cleanup. So every step in the job can use the write token (see
    residual risks).
- **Run history.**
  - Of the last 60 PBE runs, one failed:
    [35212163942](https://github.com/jasonzoidclawd-rgb/wasfun.lol/actions/runs/35212163942)
    (2026-09-17), a CDragon "Connection reset by peer". No run was rejected
    as non-fast-forward.
  - Recent Update Data failures are of two kinds.
    - The freshness step, which fails the run on purpose while statistics
      are stale:
      [36507535866](https://github.com/jasonzoidclawd-rgb/wasfun.lol/actions/runs/36507535866)
      and
      [36541010497](https://github.com/jasonzoidclawd-rgb/wasfun.lol/actions/runs/36541010497).
      How those runs report is the `data-staleness` lifecycle bug fixed in #86.
    - "Run data publish tests":
      [36281375283](https://github.com/jasonzoidclawd-rgb/wasfun.lol/actions/runs/36281375283),
      [36304410192](https://github.com/jasonzoidclawd-rgb/wasfun.lol/actions/runs/36304410192)
      and
      [36327610024](https://github.com/jasonzoidclawd-rgb/wasfun.lol/actions/runs/36327610024).
      There the gates blocked publication as designed.
- **First production run with the gate.**
  [36596393181](https://github.com/jasonzoidclawd-rgb/wasfun.lol/actions/runs/36596393181),
  a scheduled Update Data run on `9f0e3eb` (2026-09-29T16:15Z, not dispatched
  by this review), published through the gate.
  - It regenerated the data (`publish=true`). Every gated check then passed on
    that tree:
    - `npm test` (753 tests), lint and the build;
    - the disclosure boundary (61 files, 0 leaks) and the rendered-HTML lint
      (0 problems across 7,237 pages);
    - the overlay tests, build and audit;
    - 452 script unittests and 26 model tests.
  - Then it pushed `9f0e3eb..5f27f90` to `main`, a plain fast-forward. No
    workflow ran on `5f27f90`, because it is a `GITHUB_TOKEN` push. Vercel
    deployed it to Production (deployment 6740379731, 16:48:01Z).
  - The run still ended red, as designed. The freshness step exits non-zero
    because the provider's statistics (`observedAt` 2026-09-25T23:59:59Z) are
    past the 72 h policy.
    - It reported `STATISTICS_STALE` on #81.
    - Two seconds later, `Notify on failure` reported the same run on #81 as a
      failed update.
    - #80 stayed open with no comments.
  - That is the double report #86 fixes, not a gate failure.

### Local evidence

- **Checks don't modify tracked files.** Run on a clean tree, the full
  normal-CI floor leaves no tracked change except the files a PR edits.
  - The floor is `npm test`, lint, build, both boundary scripts, the overlay
    test/build/audit, script unittests and model tests. This held for #84's
    demo, #86 and #87.
  - `verify_patch_publish.py` calls `git diff --name-only` read-only. Nothing
    else run by the publishers calls a mutating git command.
- **No drift between the validated and pushed PBE tree.** The PBE regeneration
  (`cdragon_patch_pipeline.py --branch pbe` and `export_public_catalog.py`,
  public CDragon GETs only) was run in a scratch worktree at `9f0e3eb`.
  - It changed exactly 5 of the 6 staged paths and nothing else:
    - the three `cdragon-*-pbe.json` files, 2 lines each;
    - `data/internal/pbe-preview.json`, 30 lines;
    - `public/data/pbe-preview.json`, 16 lines;
    - `patch-notes.json` was unchanged.
  - So the tree the checks validate is the tree that gets committed.
- **Update Data writes only what it stages.** `scripts/update-data.sh` writes
  `data/internal` (via `MAYHEM_DATA_DIR`), `public/data/pipeline-status.json`
  and `mktemp` scratch paths.
  - The TS scripts it runs (`scrape_ability_stats.ts`,
    `generate_internal_combos.ts`) write under `data/internal`.
  - None of the Python scripts it invokes writes under `src/`, `messages/` or
    `overlay/`.
- **The guard's own evidence.** `update-workflow-ordering.test.ts` passes on
  `main`, and its checks were mutated to see what they actually catch (below).

## Confirmed findings

All are in the guard test, none in the workflows. Each was reproduced by a
mutation of the real workflows; see the full mutation table below. Each was
confirmed valid YAML with the stated meaning by parsing it with PyYAML. Each
now has a fixture test in #87 that fails against the previous logic.

| # | Blind spot | Mutations | Impact if it happened | Fix in #87 |
|---|---|---|---|---|
| F1 | A multi-line `if:` on the push was read as its first line, or as the literal `>-` | G3, G15 | the push runs after failed checks (`always()` unseen) | step values are read across continuation lines; `>`/plain values fold |
| F2 | Only the first push step in the job was checked | G4 | a later "retry" push with `if: failure()` publishes unchecked data | every push step is checked |
| F3 | A folded `run: >` was read line by line | G8 | `npm run lint` + `\|\| true` on the next line counts as the lint check | folded blocks are joined as YAML does |
| F4 | `defaults:` and `shell:` were ignored | G2, G13, G14 | checks run in another directory, or without `-e` | a publisher may not set `defaults:` or `shell:` |
| F5 | Discovery missed a quoted `contents: 'write'`, and any `git <options> push` in a workflow without write access | G5, G6 | a new publisher is never checked at all | quotes accepted; git options before `push` recognised |
| F6 | Actions (`uses:`) in normal CI were never required of publishers | G7 | a check added to CI as an action silently skips publishers | any action except checkout, setup-node, setup-python and upload-artifact is required |
| F7 | Force-push detection was a blocklist | G9, G10 | `git push -fu …` or `--mirror` rewrites `main` | only a plain `git push [origin [ref[:ref]]]` is accepted |

Two controls on `main` failed for the wrong reason, and now fail for the right
one:

- C19 (`git -C . push`) failed only because no push step was found at all.
- C20 (a folded `always()` on the push only) failed only because the parsed
  condition `>-` no longer matched the checks' condition.

## Rejected concerns

Each of these was investigated and is not a flaw in #84 as merged.

- **A check could mutate a staged file, so the pushed tree differs from the
  tested one.** No check modifies tracked files (floor evidence above).
  Recommended hardening is under residual risks.
- **A publisher writes outside its staged paths, so its checks see a tree that
  isn't pushed.** The PBE drift run and the `update-data.sh` write-path audit
  show no such write today.
- **A moved `main` could be overwritten.** The push has no force and no rebase,
  so a non-fast-forward push fails the run. Both publishers share the
  `data-pipeline-${{ github.ref }}` concurrency group, so they don't race each
  other. A queued run with a stale checkout fails to push, which costs
  availability, not safety.
- **The no-change path could push.** `publish=false` skips every gated check
  and the push together; they share one condition. #84's scenario 0 exercised
  this.
- **The always-running freshness and notify steps could publish after a
  failure.** Neither runs a git write.
- **Skipped checks could let the push run.** The guard requires each check's
  condition to equal the push's.
- **Another workflow could push production data.** The inventory shows only
  the two publishers request `contents: write`. The default token is read-only,
  and no workflow brings another credential.
- **A deploy could bypass git.** No workflow calls the Vercel CLI; deploys come
  only from the GitHub integration on pushes to `main`.
- **The publisher's `npm test` could differ from CI's.** It is the same command
  on the same repository, plus the regenerated data, which is the point.

## Adversarial mutations attempted

Each mutation edits a fresh copy of `main`'s workflows. Only the tests that
read the real workflows are then run, never #87's fixture tests.

- **Mutation groups:**
  - C1–C20 re-verify coverage the guard claims.
  - S1–S2 are strictness probes: a harmless edit the guard rejects. For these,
    "caught" means fail-closed.
  - G1–G15 are candidate blind spots.
- **Tallies:**
  - `main`: 22 caught, 15 missed.
  - The #87 file with `main`'s logic (a refactor only): identical.
  - #87: 34 caught, 3 missed.
- **Harness:** a job-local script; the results are reproduced in the table.

| ID | Mutation | `main` guard | with #87 | #87 reports |
|---|---|---|---|---|
| C1 | push if: always() && … | caught | caught | push can run after a failure; check not enforced before the push |
| C2 | continue-on-error: true on a check | caught | caught | check not enforced before the push |
| C3 | check condition narrower than the push's | caught | caught | check not enforced before the push |
| C4 | check removed (model tests) | caught | caught | check not enforced before the push |
| C5 | check masked with \|\| true | caught | caught | check not enforced before the push |
| C6 | git push --force | caught | caught | not a plain `git push` |
| C7 | set +e in a check step | caught | caught | check not enforced before the push |
| C8 | check moved after the push | caught | caught | check not enforced before the push |
| C9 | new publisher without checks (#77-style) | caught | caught | check not enforced before the push |
| C10 | new check added to ci.yml only | caught | caught | check not enforced before the push |
| C11 | git push -f origin HEAD | caught | caught | not a plain `git push` |
| C12 | git push --force-with-lease | caught | caught | not a plain `git push` |
| C13 | git push origin +HEAD:main | caught | caught | not a plain `git push` |
| C14 | continue-on-error: ${{ expr }} | caught | caught | check not enforced before the push |
| C15 | push if: cancelled() \|\| … | caught | caught | push can run after a failure; check not enforced before the push |
| C16 | second pushing job | caught | caught | 2 pushing jobs (must be 1) |
| C17 | check commented out | caught | caught | check not enforced before the push |
| C18 | push via script in a contents: write workflow | caught | caught | 0 pushing jobs (must be 1) |
| C19 | alternate syntax git -C . push in an existing publisher | caught | caught | not a plain `git push` |
| C20 | folded multi-line if: >- always() on the push only | caught | caught | push can run after a failure; check not enforced before the push |
| S1 | strictness: continue-on-error: 'false' (quoted, harmless) | caught | caught | check not enforced before the push |
| S2 | strictness: push if: ${{ … }} (same meaning) | caught | caught | check not enforced before the push |
| G1 | set +o errexit + trailing command in a check step | **missed** | **missed** | — |
| G2 | shell: bash {0} + trailing command in a check step | **missed** | caught | `defaults:`/`shell:` in a publisher |
| G3 | folded if: >- always() on the push, checks unconditional | **missed** | caught | push can run after a failure |
| G4 | second push step later in the job, if: failure() | **missed** | caught | push can run after a failure; check not enforced before the push |
| G5 | new publisher: quoted contents: 'write' + auto-commit action | **missed** | caught | 0 pushing jobs (must be 1) |
| G6 | new publisher: PAT checkout + git -c … push | **missed** | caught | check not enforced before the push; not a plain `git push` |
| G7 | uses:-based check added to ci.yml only | **missed** | caught | check not enforced before the push |
| G8 | folded run: > splitting '\|\| true' onto its own line | **missed** | caught | check not enforced before the push |
| G9 | git push -fu origin HEAD (combined short flags) | **missed** | caught | not a plain `git push` |
| G10 | git push --mirror | **missed** | caught | not a plain `git push` |
| G11 | multi-line cd: root npm test replaced by overlay tests | **missed** | **missed** | — |
| G12 | exit 0 before the check | **missed** | **missed** | — |
| G13 | job-level defaults: run: working-directory: overlay | **missed** | caught | `defaults:`/`shell:` in a publisher |
| G14 | job-level defaults: run: shell: bash {0} + trailing command | **missed** | caught | `defaults:`/`shell:` in a publisher |
| G15 | plain multi-line if: on the push, '\|\| always()' on the continuation line | **missed** | caught | push can run after a failure; check not enforced before the push |

## Residual risks

- **Shell semantics inside a check step.** `set +o errexit`, `exit 0`, or a
  `cd` on its own line before the check (G1, G11, G12) still pass, and so
  would a function or `trap` that shadows a check. A text guard cannot prove
  what a script does; review is the control. The `set +e` and `|| true`
  detection is best-effort for the common spellings.
- **Environment parity.** Parity is on commands, not environments:
  - action versions differ: CI uses `checkout@v5.0.1` and `setup-node@v5.0.0`,
    the publishers `@v4`;
  - CI's `test-and-lint` job uses the runner's system Python, while the
    publishers pin 3.11;
  - the overlay checks run on Linux in the publishers and on Windows in
    `windows-overlay.yml`;
  - CI starts from a fresh checkout, while the publishers' checks run after
    the pipeline and the build.
- **The write token is exposed to install steps.** `actions/checkout`
  persists the job token until cleanup. So the third-party install steps run
  with a token that can push: root `npm ci` (before #84), and overlay `npm ci`
  and `pip install pytest numpy` (added by #84).
  - Recommendation: `persist-credentials: false`, with the token supplied only
    to the push step.
  - #87's plain-push rule will need a deliberate update for that.
- **Staged vs validated tree.** It holds today but is not enforced.
  - Recommendation: after staging, fail when a tracked path outside the staged
    set changed. Also check the staged content is unchanged just before the
    commit (`git diff --quiet` on the staged paths).
- **Untracked output.** `git add data/internal public/data` also sweeps new
  files. `public-data-boundary.test.ts` checks the fields of the files it
  knows and forbids a few names, but keeps no allowlist. So a new file under
  `public/data/` is not content-checked. Normal CI has the same exposure.
- **Discovery depends on settings.** Publisher discovery assumes the default
  token stays read-only. With a write default, a workflow without
  `permissions:` could push through an action or a script and not be
  discovered.
  - A push spelled `git … push` in the workflow is still found.
  - Inside a `contents: write` workflow, a hidden push fails closed.
- **No branch protection.** The gate is the only automated control on
  publisher pushes, and human pushes to `main` are not controlled at all
  (`AGENTS.md`). Enabling protection is an owner decision.
- **Reviewer independence.** See the caveat at the top.

## Final verdict

- **Both publishers are sound.** `update-data.yml` and `update-pbe-preview.yml`
  run every normal-CI check the guard derives, in the pushing job, before a
  plain fast-forward push under the same condition.
- **The evidence:**
  - the guard and its 22 control mutations;
  - a real gated Actions run, and the first production run on `main`;
  - a regenerated PBE tree with no drift.
- **The guard is now stronger.** It had 12 structural false negatives, fixed
  in #87 without touching any workflow.
- **Next steps:**
  1. A second-model (Codex) review of #84 and #87, then merge #87.
  2. Move the publishers to `persist-credentials: false`, with the token only
     in the push step.
  3. Fail Stage when tracked files outside the staged paths changed.
  4. Keep the default workflow token read-only.
