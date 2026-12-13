# Documentation authority index

Every operational-looking doc in this repo has an explicit lifecycle. Which
source wins when two disagree is set in `AGENTS.md` ("Source of Truth"):
executable code, generated state and tests outrank owner decisions, which
outrank canonical contracts, which outrank dated handoffs, which outrank
plans, research and reviews. A filename ("current", "ready", "baseline") grants
no authority.

## Start here

- For [champion pools, Pick and Plan](agents/data-and-contracts.md#champion-pages),
  check the [source of rates](pipeline/lane-contract.md#statistics-providers)
  separately from the [observed cards](pipeline/lane-contract.md#champion-pool-observations).
- Before promising a feature, compare the [tier decision](plans/2026-12-06-monetization-and-tiered-plans.md)
  with [web access](agents/data-and-contracts.md#data-ladder--anti-scraping)
  and [desktop access](handoffs/overlay-current-state.md#entitlement).
- Before taking payment or expanding ads, review the [launch blockers](operations/monetization-launch.zh-TW.md)
  and [monthly earnings and costs](operations/site-behavior-loop.md#monthly-review).
- To identify the [running release](agents/hosting-and-ci.md), check the
  web marker, data publication and overlay release independently.

## Lifecycle vocabulary

- **CURRENT STANDING CONTRACT** — a contract in force; code and tests must agree with it.
- **CURRENT OPERATIONAL HANDOFF** — dated operational state; verify against the repo before trusting.
- **DRAFT / FUTURE PLAN** — intent only; authorizes no work and overrides nothing.
- **RESEARCH / EVIDENCE ONLY** — findings and references; informs, never instructs.
- **HISTORICAL RECORD** — a dated log or snapshot; kept verbatim, describes that moment only.
- **SUPERSEDED** — replaced; carries a `**Status:**` banner naming what to read instead.

Anything not CURRENT issues no instructions, whatever its imperative wording.
Any new doc in `docs/handoffs`, `docs/plans`, `docs/design`, `docs/operations`
or `docs/pipeline` must be added to the table below
(`src/lib/__tests__/docs-lifecycle.test.ts` fails otherwise).

## Index

| Path | Status | Scope | Notes |
| --- | --- | --- | --- |
| `docs/design/2026-09-27-prototype-baseline-red-team.md` | CURRENT STANDING CONTRACT | Website design and review baseline | The adoption snapshot covers September. Test the full locale registry. |
| `docs/plans/2026-09-27-broadcast-redesign.md` | CURRENT STANDING CONTRACT | Broadcast design and public rate decision | The product decision conflicts with Riot's stated use cases. Check the launch handoff. |
| `docs/plans/2026-12-06-monetization-and-tiered-plans.md` | CURRENT STANDING CONTRACT | Market-specific ads, Free / Member / VIP and Paddle | December 6 owner decisions, measured traffic, M1–M6 delivery and open checks. Stripe expansion remains frozen. |
| `docs/pipeline/lane-contract.md` | CURRENT STANDING CONTRACT | Pipeline lanes and provider selection | Separates gap providers from the optional champion pool refresh in Update Data. |
| `docs/agents/data-and-contracts.md` | CURRENT STANDING CONTRACT | Live state, statistics, disclosure, localization, pipeline and champion pages | Includes #684, the differences between Overview, Pick and Plan, and the current access checks. |
| `docs/agents/hosting-and-ci.md` | CURRENT STANDING CONTRACT | Mac mini hosting, runners and releases | How CI routing, web deployment and overlay publication differ. |
| `docs/agents/published-claims.md` | CURRENT STANDING CONTRACT | Guides, augment key points, patch and number claims | Moved verbatim from the always-on CLAUDE.md/AGENTS.md 2026-12-02; `AGENTS.md` keeps the short form and points here. |
| `docs/agents/collaboration.md` | CURRENT STANDING CONTRACT | Working rules, scope, handoffs and review gates | Check the lifecycle of individual documents, including under `docs/plans/`. |
| `docs/agents/rules-enforcement.md` | CURRENT STANDING CONTRACT | Agent rules and their checks | Compare checks with the current workflows and scripts. |
| `docs/operations/cdragon-patch-pipeline.md` | CURRENT STANDING CONTRACT | CDragon patch, hotfix and PBE pipeline | Check the workflows for triggers, gates and publishing. |
| `docs/operations/mac-mini-hosting.md` | CURRENT OPERATIONAL HANDOFF | Mac mini behind Cloudflare Tunnel | Host setup and owner steps in zh-TW. Check deploy/mac-mini/ and the release marker. |
| `docs/operations/site-behavior-loop.md` | CURRENT STANDING CONTRACT | Behaviour, retention, ad yield and profitability | Event definitions, measurement limits and reconciliation against settlements and costs. |
| `docs/operations/monetization-launch.zh-TW.md` | CURRENT OPERATIONAL HANDOFF | Owner launch checklist in zh-TW | Policy and rights review, copy, flags, migrations, sandbox purchases, consent, rollback and break-even. |
| `docs/operations/mac-ci-runner.md` | CURRENT OPERATIONAL HANDOFF | Mac mini runner setup and removal | Check the workflow labels for lead PRs and the regular queue. |
| `docs/operations/patch-day-checklist.zh-TW.md` | CURRENT OPERATIONAL HANDOFF | Patch-day checks in zh-TW | Includes a dated 26.22 record. Confirm both publication and pool freshness. |
| `docs/operations/macos-signing.md` | CURRENT OPERATIONAL HANDOFF | Mac Developer ID signing and notarization | Local, test and release signing differ. Check the actual macOS release log. |
| `docs/operations/microsoft-store.md` | CURRENT OPERATIONAL HANDOFF | Microsoft Store package and submission | Submission outcomes and English and Traditional Chinese listing drafts for review. Verify the Store result independently of GitHub. |
| `docs/operations/oracle-cloud.md` | DRAFT / FUTURE PLAN | Self-hosting on an Oracle Always Free VM behind Cloudflare Tunnel | Dated 2026-11-02; fallback plan only (the VM was never created). The [hosting contract](agents/hosting-and-ci.md) references its Cloudflare cache rule. Check the current Mini runbook for deployment. |
| `docs/operations/oracle-cloud-setup.zh-TW.md` | DRAFT / FUTURE PLAN | Owner steps (zh-TW) for the Oracle / Cloudflare move | Dated 2026-11-02; fallback plan only, the Oracle VM was never created; verify against `deploy/oracle/setup-vm.sh`. |
| `docs/handoffs/overlay-current-state.md` | CURRENT OPERATIONAL HANDOFF | Overlay auth, collector, item sets and compliance | Checks download, device linking and VIP delivery separately. See the dated item-set record. |
| `docs/handoffs/2026-11-03-replay-clips-codex.md` | CURRENT OPERATIONAL HANDOFF | Codex steps for recording combo clips from local replays on the Mac mini | Dated 2026-11-03; `scripts/replay_clips.py` is unverified on a real client. The short-video pipeline is paused (owner decision 2026-11-15, step 4). |
| `docs/handoffs/windows-ocr-fixture-policy.md` | RESEARCH / EVIDENCE ONLY | Overlay OCR fixture evidence, 2026-07-01 | Context for test fixtures in `docs/handoffs/fixtures/`. |
| `docs/handoffs/riot-api-discovery-report.md` | RESEARCH / EVIDENCE ONLY | Riot API and BigQuery findings, 2026-07-01 | Consult current Riot policy and the launch checklist independently of the September owner decision. |
| `docs/handoffs/2026-09-27-aramgg-ingest.md` | HISTORICAL RECORD | ARAMGG ingest blockers | Dated 2026-09-27; PR #77 merged as 1693cd92 (production cutover). |
| `docs/plans/2026-09-27-brand-migration.md` | CURRENT OPERATIONAL HANDOFF | Brand migration ledger | Surviving technical ids are allowlisted in `src/lib/__tests__/brand-identity.test.ts`. |
| `docs/plans/2026-07-02-full-riot-locale-coverage.md` | DRAFT / FUTURE PLAN | All-Data-Dragon-locales expansion | Not planned (owner decision 2026-11-15: no new languages). Kept because `src/lib/auth/google-identity.ts` cites its rule 1. |

## Outside the table

- `docs/research/**` — RESEARCH / EVIDENCE ONLY. `mayhem-knowledge-base.zh-TW.md` carries a date and source on every row.
- `docs/reviews/**` — dated review records. `docs/reviews/2026-10-05-aramgg-model-c-clean/` is hash-bound evidence: never edit it.
- `docs/shorts/**` — DRAFT / FUTURE PLAN for short videos (voice rules, skeletons); paused by the 2026-11-15 owner decision (step 4). The offline ledger checker reads the banned phrases in `voice.zh-TW.md`.
- `docs/champion-augment-pool-claude-codex-debate.md` — RESEARCH / EVIDENCE ONLY; `pool-orchestrator.test.ts` cites it. Check the [current pool rules](agents/data-and-contracts.md#champion-pages) before using those findings.

## Removed docs

On 2026-11-15 the June–July 2026 milestone logs (M0–M5), superseded mobile
plans, Codex dispatch prompts, Windows-client and BigQuery plans, the
`docs/superpowers/` specs, `CO_WORKFLOW.md` and the `prototype/*.html` mocks
were deleted: each described finished or abandoned work and none was cited by
code. They remain in git history (`git log --diff-filter=D --name-only -- docs`).
Delete a doc once its work has shipped or been dropped, rather than adding
another SUPERSEDED row.
