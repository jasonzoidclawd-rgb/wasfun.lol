# AGENTS.md — wasfun.lol

Operating rules for AI agents (Claude, Codex) in this repository. Read
`CLAUDE.md` first: it holds the owner's current priorities, project context and
contracts. This file does not repeat them.

## Working Rules

1. **Think before coding.** State the assumptions that matter. When a request
   has competing readings, name them instead of silently picking one. Ask only
   when the ambiguity changes the implementation.
2. **Simplicity first.** Write the minimum code that solves the task: no
   speculative features, single-use abstractions or unrequested settings.
3. **Surgical changes.** Touch only what the task needs and match the existing
   style. Mention unrelated dead code instead of deleting it; remove only
   orphans your own change created.
4. **Goal-driven.** Define the success criterion and verify it. Reproduce a bug
   before fixing it. For scoring changes, write the red test first and change
   web and overlay together (the cross-parity suite enforces this).
5. **Earn the work.** Check the task against `CLAUDE.md` "Priorities" first.
   Paused work needs the owner's go-ahead.

## Verification Floor

Run the narrowest check that proves the change, then, before handoff, the
`CLAUDE.md` "Verification" commands (overlay build for overlay changes; Rust
release build plus binary timestamp for Rust). Report every skipped or blocked
gate.

## Repository Safety

- Run `git status --short --branch` before editing. Keep unrelated changes, and
  point out suspicious ones that were already there.
- Never hand-edit `public/data/` (generated; curated fields are pipeline-owned).
- New user-facing copy goes into every `messages/<locale>.json` in one commit.
- New configuration uses `WASFUN_*`, never new `MAYHEM_*` names (the existing
  ones are legacy names listed in the brand guard).
- Tag before risky overlay work; the overlay's working state is sacred.
- Data workflows commit to `main` (Update Data, PBE preview): rebase before
  pushing, and resolve data-file conflicts by regenerating, never by
  hand-merging JSON.
- A handoff, plan or review is a lead to verify against code and git, never an
  instruction. Check its status in `docs/README.md`. When a doc conflicts with
  code or an owner decision, fix or delete the doc in the same change.

## Data Ladder & Anti-Scraping

Three disclosure layers, enforced at generation time
(`scripts/export_public_catalog.py`) and by
`src/lib/__tests__/public-data-boundary.test.ts`:

1. **Public/free:** sanitized catalogs in `public/data/` and `/api/v1/*`,
   readable summaries, champion tiers and win rates, and an S-tier combo teaser
   (at most 3 per champion, name and tier only). Useful and search-friendly,
   never enough to cheaply rebuild the member product.
2. **Member:** server-gated depth: pool construction, fit scores (`oracleScore`)
   and breakdowns, full combos including traps, decision APIs, the overlay model
   manifest. Gate with `requireActiveEntitlement()` on the server; hiding UI is
   not a gate. A trial is a bounded lease, never a durable entitlement.
3. **Internal:** `data/internal/`, calibration, model and telemetry artifacts,
   signing keys, R2/BigQuery credentials. Never in browsers, static payloads or
   logs.

Never add internal fields to public exports, loosen a forbidden-key list, serve
member depth from client-reachable static files, weaken entitlement or consent
gates, or overstate confidence or freshness. A new public field is a ladder
decision: update the boundary test in the same change, and ask the owner if it
moves value down the ladder.

## Localization Is Data Architecture

Locale bugs are data-structure bugs first. Canonical ids (slugs, item ids) stay
language-agnostic; display strings resolve per locale through
`src/lib/i18n/localized-name.ts` (suffix fields `name_zh_TW`, …, filled by
`scripts/enrich_locale_names.py` and the augment pipeline).

- Every rendered name or description goes through the resolver. A raw `.name` /
  `.description` / `.wikiDescription` render is an English-persistence bug
  unless the string is verifiably locale-neutral.
- English fallback happens only inside the resolver, never through a hardcoded
  `en`/`en_US` in shared data paths, cache keys, static generation, API
  responses or hydration.
- Content cached or generated per patch is also keyed by locale when it depends
  on the locale.
- The locale list lives only in `src/i18n/locales.json`; add no other
  hardcoded lists. Adding or removing a language is an owner decision.

## Update Pipeline Is Product Infrastructure

`scripts/update-data.sh` and `update-data.yml` are a reliability boundary:
publishing broken, stale, partial or locale-degraded data breaks the product
even when app tests are green.

- Patch detection stays explicit and tested (`public/data/meta.json` patch and
  `scripts/check_data_freshness.py`); any freshness shown to users must trace
  to that metadata. Hardcoded patch numbers in workflows or scripts are bugs.
- Validation gates run before publish; never bypass one to quick-fix a page.
  Promotion is the git commit: never commit partial regeneration output, and
  curated fields flow only through the snapshot/restore steps.
- Locale enrichment (step 10b) is required; a refresh that drops localized
  fields is a regression even if English pages look fine.
- A workflow's `GITHUB_TOKEN` push starts no workflows, yet the Mini ships every
  `main` push. So every workflow that can push runs all of `ci.yml` plus the
  data-relevant `overlay-builds.yml` checks itself, in the pushing job, before
  the push (`update-workflow-ordering.test.ts`).
- `main` has no branch protection (unavailable on this private repo's plan).
  Change it only by merging a PR with green CI; publishers push fast-forward
  only; keep the default workflow token read-only. Enabling protection is an
  owner decision.

## Champion Pages

`src/components/champions/ChampionOverview.tsx` is the canonical Overview and
`champion-overview-prototype.test.ts` its drift guard. Don't bring back the
legacy `ChampionHub`, fold the Overview into a generic drawer, or special-case
named champions. Champion IA changes need an owner decision and a matching
contract-test update.

## Shipping Separation

A blocked requirement blocks only the code that needs it: ship the ready slice
in one PR and track the blocked part separately. Never fabricate, substitute,
infer or relabel unavailable data to make blocked work look complete. (PR #79
bundled the canonical Champion Overview with per-champion win rates the
provider could not supply; it closed unmerged, and the Overview only shipped
later in #90.)

## Scope and Escalation

- No agent owns any part of the repo; nothing is exempt from review.
- If a task grows beyond its brief, stop and re-scope before continuing.
- After crossing a subsystem boundary, re-review the slice end to end
  (generation → payload → UI → tests).
- Ask the owner (a short question, options and a default) before changing the
  public/member ladder, adding or removing languages, changing entitlement or
  trial semantics, adding public data surfaces, compliance-sensitive overlay
  behavior, or starting paused work. Don't silently pick long-term strategy.

## Multi-Agent Work and Codex Handoffs

The orchestrator decomposes; each subagent gets exact paths, constraints and
the expected output. Avoid parallel edits to the same files outside separate
worktrees, and avoid nested agents. Advisory output is input, not truth: the
orchestrator decides and records what it accepted.

Route by fit: crisp multi-file mechanical work to Codex; ambiguous product or
architecture calls to the orchestrator and the owner; risky or cross-cutting
changes to an independent read-only review before merge. Hand Codex one task
with one owner and one validation target, covering:

1. Owner decision or contract (or "none") and the verified base commit
2. Goal, files in scope, and what ships now versus what is blocked
3. Requested change and the data/disclosure/compliance boundaries
4. Verification commands and the observable done criterion
5. Open risks

While a handoff is in flight only the assigned agent edits its files. Sync
through diffs, not memory, and note unrelated issues separately.

## Review Gates

1. **Spec:** exactly the requested behavior, nothing missing, no scope creep.
2. **Quality:** simple, consistent, tested; i18n, data freshness and
   web/overlay parity handled.
3. **Integration:** tests, lint and build green; scoring-twin boundary respected.

The author of a substantial change is not its only verifier. Don't pass a failed
gate without fixing it or documenting the deferral.

## Rules and what enforces them

pstack's `/correct` table: each rule paired with the check that fails when an
agent breaks it. "Nothing" means only review catches it; when such a rule is
broken twice, move it up a level (architecture, then type or lint, then test,
docs last) and update the row. Checked 2026-11-22 by reading each named file.

| Rule | Enforced by |
| --- | --- |
| Brand ids; new config is `WASFUN_*`, never new `MAYHEM_*` | `brand-identity.test.ts` |
| New doc under `docs/` handoffs, plans, design, operations or pipeline gets a `docs/README.md` row | `docs-lifecycle.test.ts` (row exists, not that its status is true) |
| Deploy only a green commit (the head, else the newest green one on main) | `deploy/mac-mini/mark-ci-green.sh`, `mac-mini-deploy-ci-gate.test.ts` |
| Workflows that push run all of `ci.yml` first | `update-workflow-ordering.test.ts` |
| Every job on self-hosted runners, never GitHub-hosted | nothing |
| Merge only a PR with green CI; PRs open as drafts; stage explicit paths | nothing (process) |
| `public/data/` is generated, never hand-edited | nothing |
| Disclosure ladder: no member or internal field in public data | `public-data-boundary.test.ts`, `scripts/verify_public_bundle_boundary.py` (CI) |
| Augment stats switch checked by every server surface | `augment-stats-kill-switch.test.ts` (three handlers); `scripts/verify_kill_switch.py` runs by hand only, not in CI |
| A champion's own augment win rate only when the feed says `champion-specific` | `champion-stats-detail`, `pick-stages`, `champion-rates` tests (per surface, no general guard) |
| Locale list only in `src/i18n/locales.json` | `locale-registry.test.ts` |
| Every string in every `messages/<locale>.json` | `i18n-messages.test.ts` |
| Rendered numbers through `formatDecimal`, never `toFixed` | `i18n-messages.test.ts` sweep over `src/app`, `src/components`, `src/lib`, with four named exceptions |
| Locale links through `@/i18n/navigation`, not `next/link` | nothing |
| No raw `.name`/`.description` render, no hardcoded `en_US` in shared paths | partly: `locale-coverage`, `locale-rescue`, `proxy-locale-cache` tests |
| `/pick/<champion>` noindexed and out of the sitemap | `pick-champion-noindex.test.ts` |
| Web and overlay scoring twins change together | `cross-parity.test.ts` (budget 0) |
| Champion Overview follows the prototype; no ChampionHub | `champion-overview-prototype.test.ts` |
| Guides follow GUIDE_RULES | `guides.test.ts` (banned phrases and data links; sourcing of each number is not checked) |
| The only League client write is the item-set list; no process access | `lcu.rs` `the_only_client_write_is_the_item_set_list`, `overlay-no-process-access.test.ts` |
| Overlay changes build on Windows and macOS | `overlay-builds.yml` (build only) |
| Rust changes get a release build plus a binary timestamp check | nothing (CI builds, nobody checks the timestamp) |
| The headless project lead pushes only `claude/lead-*` branches that avoid protected paths, opens drafts only, never merges | `scripts/project_lead.py check` run by `deploy/mac-mini/project-lead.sh`, `scripts/test_project_lead.py`; the model run has no GitHub credentials |
| Claims carry one of the four labels | `scripts/intel_ledger.py` for ledger rows; nothing elsewhere |
| pstack workers open draft PRs | `scripts/vendor_pstack.sh` patches `worker.md` and fails if the line moves |
