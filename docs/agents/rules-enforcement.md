# Rules and what enforces them

**Status** — CURRENT STANDING CONTRACT.

pstack's `/correct` table: each rule paired with the check that fails when an
agent breaks it. "Nothing" means only review catches it; when such a rule is
broken twice, move it up a level (architecture, then type or lint, then test,
docs last) and update the row. Checked 2026-11-22 by reading each named file; the three rows that name the guard, `agent-guard.test.ts` and ESLint were added 2026-12-02.

| Rule | Enforced by |
| --- | --- |
| Brand ids; new config is `WASFUN_*`, never new `MAYHEM_*` | `brand-identity.test.ts` |
| New doc under `docs/` handoffs, plans, design, operations or pipeline gets a `docs/README.md` row | `docs-lifecycle.test.ts` (row exists, not that its status is true) |
| Deploy only a green commit (the head, else the newest green one on main) | `deploy/mac-mini/mark-ci-green.sh`, `mac-mini-deploy-ci-gate.test.ts` |
| Data publishers run the required web, overlay and Python checks before pushing | `update-workflow-ordering.test.ts` derives the list from the workflows, excluding the paused-pipeline/model job and packaging |
| Every job on self-hosted runners, never GitHub-hosted | `agent-guard.test.ts` and `workflow-lead-pr-runner.test.ts` (standard `wasfun-ci`, isolated `wasfun-ci-pr` for lead PRs) |
| Merge only a PR with green CI; PRs open as drafts; stage explicit paths | agents: `scripts/agent-hooks/pre-tool-guard.mjs` (Claude `.claude/settings.json`, agy `.agents/hooks.json`) refuses `gh pr merge`, pushes to `main` and `git add -A`/`.`/`commit -a`, `agent-guard.test.ts`; humans and drafts: nothing (process) |
| `public/data/` is generated, never hand-edited | nothing |
| Disclosure ladder: no member or internal field in public data | `public-data-boundary.test.ts`, `scripts/verify_public_bundle_boundary.py` (CI) |
| Augment stats switch checked by every server surface | `augment-stats-kill-switch.test.ts` (three handlers); `scripts/verify_kill_switch.py` runs by hand only, not in CI |
| A champion's own augment win rate only when the feed says `champion-specific` | `champion-stats-detail`, `pick-stages`, `champion-rates` tests (per surface, no general guard) |
| Locale list only in `src/i18n/locales.json` | `locale-registry.test.ts` |
| Every string in every `messages/<locale>.json` | `i18n-messages.test.ts` |
| Rendered numbers through `formatDecimal`, never `toFixed` | `i18n-messages.test.ts` sweep over `src/app`, `src/components`, `src/lib`, with four named exceptions |
| Locale links through `@/i18n/navigation`, not `next/link` | ESLint `no-restricted-imports` in `eslint.config.mjs` (`src/app/admin/` exempt: not locale-routed) |
| No raw `.name`/`.description` render, no hardcoded `en_US` in shared paths | partly: `locale-coverage`, `locale-rescue`, `proxy-locale-cache` tests |
| `/pick/<champion>` noindexed and out of the sitemap | `pick-champion-noindex.test.ts` |
| Augment, champion Plan and item search eligibility | `template-pages-noindex.test.ts` and `sitemap.test.ts`. Check [ad placements](../operations/site-behavior-loop.md#which-pages-can-request-ads) separately. |
| Web and overlay scoring twins change together | `cross-parity.test.ts` (budget 0) |
| Champion Overview follows the prototype; no ChampionHub | `champion-overview-prototype.test.ts` |
| Upstream drift under a key point or verified interaction hides that row and is reported (`guide-drift` issue); it never fails the data publish | `recursive-loop.test.ts` and `verified-interactions.test.ts` assert hidden = drifted and run their mechanism checks on frozen or relative inputs. Broken 2026-12-11..12: live-data "zero drift" asserts failed Update Data #483-#487 and kept the site on 26.23 for ~26 h |
| Guides follow GUIDE_RULES | `guides.test.ts` (banned phrases and data links; sourcing of each number is not checked) |
| The only League client write is the item-set list; no process access | `lcu.rs` `the_only_client_write_is_the_item_set_list`, `overlay-no-process-access.test.ts` |
| The TW crawler only reads the League client (no replay download/watch, no other client write; #610 removed) | `scripts/test_lcu_crawler.py` `ClientIsReadOnly`; `scripts/replay_clips.py` / `replay_follow.py` drive the client and the Replay API for shorts: the one owner-kept exception (decision 2026-11-03, kept by Jason 2026-12-07; replay download incl. creating a never-listed game's replay entry added by Jason 2026-12-13, 「下載回放也算例外」, one game per call); nothing else may |
| Overlay changes build on Windows and macOS | `overlay-builds.yml` (build only) |
| Rust changes get a release build plus a binary timestamp check | nothing (CI builds, nobody checks the timestamp) |
| The headless project lead pushes only `claude/lead-*` branches that avoid protected paths, opens drafts only, never merges | `scripts/project_lead.py check` run by `deploy/mac-mini/project-lead.sh`, `scripts/test_project_lead.py`; the model run has no GitHub credentials |
| Claims carry one of the four labels | `scripts/intel_ledger.py` for ledger rows; nothing elsewhere |
| Shorts and long videos show the victim of a long-range kill, not only the caster (`.claude/skills/shorts-cut/taste.md`, 2026-11-30) | nothing; broken twice (11-30 Ashe, 12-07 Draven). Next level: a `shorts_taste_check.py` check, which first needs each board kill to carry its distance |
| pstack workers open draft PRs | `scripts/vendor_pstack.sh` patches `worker.md` and fails if the line moves |
