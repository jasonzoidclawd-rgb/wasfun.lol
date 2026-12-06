# Documentation authority index

Every operational-looking doc in this repo has an explicit lifecycle. Which
source wins when two disagree is set in `AGENTS.md` ("Source of Truth"):
executable code, generated state and tests outrank owner decisions, which
outrank canonical contracts, which outrank dated handoffs, which outrank
plans, research and reviews. A filename ("current", "ready", "baseline") grants
no authority.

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
| `docs/design/2026-09-27-prototype-baseline-red-team.md` | CURRENT STANDING CONTRACT | Canonical website product/UI baseline | Owner-adopted 2026-09-27; production UI is not the spec. |
| `docs/plans/2026-09-27-broadcast-redesign.md` | CURRENT STANDING CONTRACT | Owner product decisions of 2026-09-27 | Includes the decision that augment WR/PR may render on public pages. |
| `docs/plans/2026-12-06-monetization-and-tiered-plans.md` | CURRENT STANDING CONTRACT | Market-segmented AdSense, Free/Member/VIP ladder, Paddle regional billing & Claude Code Max execution spec | Owner decision 2026-12-06; unpauses monetization, moves advanced web stats/combos/traps/brackets to Member, freezes Stripe expansion. |
| `docs/pipeline/lane-contract.md` | CURRENT STANDING CONTRACT | `scripts/update-data.sh` lanes, statistics providers, feeds | Header says active; providers section moved here from CLAUDE.md 2026-11-15. |
| `docs/agents/data-and-contracts.md` | CURRENT STANDING CONTRACT | Live state, data lanes, statistics, kill switch, disclosure ladder, localization, update pipeline, champion pages | Moved verbatim from the always-on CLAUDE.md/AGENTS.md 2026-12-02; `AGENTS.md` keeps the short form and points here. |
| `docs/agents/hosting-and-ci.md` | CURRENT STANDING CONTRACT | Mac mini hosting, self-hosted runners, releases | Moved verbatim from the always-on CLAUDE.md/AGENTS.md 2026-12-02; `AGENTS.md` keeps the short form and points here. |
| `docs/agents/published-claims.md` | CURRENT STANDING CONTRACT | Guides, augment key points, patch and number claims | Moved verbatim from the always-on CLAUDE.md/AGENTS.md 2026-12-02; `AGENTS.md` keeps the short form and points here. |
| `docs/agents/collaboration.md` | CURRENT STANDING CONTRACT | Agent working rules, scope, multi-agent and Codex handoffs, review gates | Moved verbatim from the always-on CLAUDE.md/AGENTS.md 2026-12-02; `AGENTS.md` keeps the short form and points here. |
| `docs/agents/rules-enforcement.md` | CURRENT STANDING CONTRACT | Each agent rule and the check that fails when it is broken (pstack `/correct` table) | Moved verbatim from the always-on CLAUDE.md/AGENTS.md 2026-12-02; `AGENTS.md` keeps the short form and points here. |
| `docs/operations/cdragon-patch-pipeline.md` | CURRENT STANDING CONTRACT | CDragon patch / hotfix / PBE pipeline | Describes the implemented pipeline; verify against workflows and scripts. |
| `docs/operations/mac-mini-hosting.md` | CURRENT OPERATIONAL HANDOFF | Production hosting: the Mac mini behind a Cloudflare Tunnel (Vercel is not used; Oracle had no capacity) | Dated 2026-11-07, live since 2026-11-08; launchd daemons, deploy contract differences, owner steps (zh-TW, done); verify against `deploy/mac-mini/`. |
| `docs/operations/site-behavior-loop.md` | CURRENT STANDING CONTRACT | Site behaviour events, the /admin/vitals behaviour and retention sections, the change ledger | 2026-11-24; verify against `src/lib/analytics.ts` and `src/lib/vitals/behavior.ts`. |
| `docs/operations/monetization-launch.zh-TW.md` | CURRENT OPERATIONAL HANDOFF | Owner launch checklist (zh-TW) for Paddle Member/VIP/passes, AdSense units + CMP, and the Mini env flags | Dated 2026-12-06 for PR #599 (M1–M6); migration first; verify against `.env.local.example` and `src/lib/billing/`. |
| `docs/operations/mac-ci-runner.md` | CURRENT OPERATIONAL HANDOFF | Self-hosted Mac mini runners for every workflow job, the Windows overlay cross-build included | Owner decision 2026-10-14; setup and undo steps; verify against workflows. |
| `docs/operations/patch-day-checklist.zh-TW.md` | CURRENT OPERATIONAL HANDOFF | Reusable patch-day checklist (zh-TW): what is automatic, what needs the owner, what to verify | Dated 2026-11-05; includes a 26.22 record; verify against `public/data/pipeline-status.json`. |
| `docs/operations/macos-signing.md` | CURRENT OPERATIONAL HANDOFF | Mac Developer ID signing and notarization | Dated 2026-10-30; owner steps and the six secrets; verify against `release-overlay.yml`. |
| `docs/operations/microsoft-store.md` | CURRENT OPERATIONAL HANDOFF | Microsoft Store package and submission | Dated 2026-10-29, automatic submission added 2026-12-02; identity, listing text, Partner Center and API setup steps; verify against `overlay/scripts/pack-msix.mjs`, `overlay/scripts/store-submit.mjs` and the workflows. |
| `docs/operations/oracle-cloud.md` | DRAFT / FUTURE PLAN | Self-hosting on an Oracle Always Free VM behind Cloudflare Tunnel | Dated 2026-11-02; fallback plan only (the VM was never created). Also holds the live Cloudflare cache rule text that CLAUDE.md points to; verify against `deploy/oracle/`. |
| `docs/operations/oracle-cloud-setup.zh-TW.md` | DRAFT / FUTURE PLAN | Owner steps (zh-TW) for the Oracle / Cloudflare move | Dated 2026-11-02; fallback plan only, the Oracle VM was never created; verify against `deploy/oracle/setup-vm.sh`. |
| `docs/handoffs/overlay-current-state.md` | CURRENT OPERATIONAL HANDOFF | Overlay auth, collector, item sets, compliance | Re-derived from code 2026-10-05, dated additions through 2026-11-15; verify before acting. |
| `docs/handoffs/2026-11-03-replay-clips-codex.md` | CURRENT OPERATIONAL HANDOFF | Codex steps for recording combo clips from local replays on the Mac mini | Dated 2026-11-03; `scripts/replay_clips.py` is unverified on a real client. The short-video pipeline is paused (owner decision 2026-11-15, step 4). |
| `docs/handoffs/windows-ocr-fixture-policy.md` | RESEARCH / EVIDENCE ONLY | Overlay OCR fixture policy, 2026-07-01 | Still the rule for OCR fixtures kept in git (`docs/handoffs/fixtures/`). |
| `docs/handoffs/riot-api-discovery-report.md` | RESEARCH / EVIDENCE ONLY | Riot API / BigQuery discovery findings, 2026-07-01 | Evidence, not instruction. Its "no public augment win-rate pages" line is superseded by the 2026-09-27 owner decision. |
| `docs/handoffs/2026-09-27-aramgg-ingest.md` | HISTORICAL RECORD | ARAMGG ingest blockers | Dated 2026-09-27; PR #77 merged as 1693cd92 (production cutover). |
| `docs/plans/2026-09-27-brand-migration.md` | CURRENT OPERATIONAL HANDOFF | Brand migration ledger | Surviving technical ids are allowlisted in `src/lib/__tests__/brand-identity.test.ts`. |
| `docs/plans/2026-07-02-full-riot-locale-coverage.md` | DRAFT / FUTURE PLAN | All-Data-Dragon-locales expansion | Not planned (owner decision 2026-11-15: no new languages). Kept because `src/lib/auth/google-identity.ts` cites its rule 1. |

## Outside the table

- `docs/research/**` — RESEARCH / EVIDENCE ONLY. `mayhem-knowledge-base.zh-TW.md` carries a date and source on every row.
- `docs/reviews/**` — dated review records. `docs/reviews/2026-10-05-aramgg-model-c-clean/` is hash-bound evidence: never edit it.
- `docs/shorts/**` — DRAFT / FUTURE PLAN for short videos (voice rules, skeletons); paused by the 2026-11-15 owner decision (step 4). The offline ledger checker reads the banned phrases in `voice.zh-TW.md`.
- `docs/champion-augment-pool-claude-codex-debate.md` — RESEARCH / EVIDENCE ONLY; `pool-orchestrator.test.ts` cites it.

## Removed docs

On 2026-11-15 the June–July 2026 milestone logs (M0–M5), superseded mobile
plans, Codex dispatch prompts, Windows-client and BigQuery plans, the
`docs/superpowers/` specs, `CO_WORKFLOW.md` and the `prototype/*.html` mocks
were deleted: each described finished or abandoned work and none was cited by
code. They remain in git history (`git log --diff-filter=D --name-only -- docs`).
Delete a doc once its work has shipped or been dropped, rather than adding
another SUPERSEDED row.
