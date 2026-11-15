# Documentation authority index

Every operational-looking doc in this repo has an explicit lifecycle. Which
source wins when two disagree is set in `CLAUDE.md` ("Source of Truth"):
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
| `docs/research/mayhem-knowledge-base.zh-TW.md` | RESEARCH / EVIDENCE ONLY | ARAM: Mayhem knowledge base (zh-TW): sourced facts, data-source limits, Riot rule boundaries, owner game observations, open verification list | Created 2026-11-07; each row carries its own date and source. |
| `docs/shorts/voice.zh-TW.md` | DRAFT / FUTURE PLAN | zh-TW short-video voice and citation rules | Pending owner adoption. Offline ledger checker reads its banned phrases. |
| `docs/shorts/skeletons.md` | DRAFT / FUTURE PLAN | Short-video timing and Friday review | Pending owner adoption. Manual CSV exports; no traffic attribution inferred. |
| `docs/design/2026-09-27-prototype-baseline-red-team.md` | CURRENT STANDING CONTRACT | Canonical website product/UI baseline | Owner-adopted 2026-09-27; production UI is not the spec. |
| `docs/design/2026-09-27-aramgg-adapter-interface.md` | DRAFT / FUTURE PLAN | Internal ARAMGG adapter seam | Client/lane code now exists (`scripts/aramgg_client.py`, `scripts/fetch_aramgg_stats.py`) with a confirmed contract in `scripts/aramgg_adapter_contract.py`; the lane is live (PR #77). |
| `docs/plans/2026-09-27-broadcast-redesign.md` | CURRENT STANDING CONTRACT | Owner product decisions of 2026-09-27 | Includes the decision that augment WR/PR may render on public pages. |
| `docs/pipeline/lane-contract.md` | CURRENT STANDING CONTRACT | `scripts/update-data.sh` lane contract | Header says active. |
| `docs/operations/cdragon-patch-pipeline.md` | CURRENT STANDING CONTRACT | CDragon patch / hotfix / PBE pipeline | Describes the implemented pipeline; verify against workflows and scripts. |
| `docs/operations/mac-ci-runner.md` | CURRENT OPERATIONAL HANDOFF | Self-hosted Mac mini runners for every workflow job, the Windows overlay cross-build included | Owner decision 2026-10-14; setup and undo steps; verify against workflows. |
| `docs/operations/microsoft-store.md` | CURRENT OPERATIONAL HANDOFF | Microsoft Store package and submission | Dated 2026-10-29; identity, listing text and Partner Center steps; verify against `overlay/scripts/pack-msix.mjs` and the workflows. |
| `docs/operations/macos-signing.md` | CURRENT OPERATIONAL HANDOFF | Mac Developer ID signing and notarization | Dated 2026-10-30; owner steps and the six secrets; verify against `release-overlay.yml`. |
| `docs/operations/oracle-cloud.md` | DRAFT / FUTURE PLAN | Self-hosting on an Oracle Always Free VM behind Cloudflare Tunnel | Dated 2026-11-02; fallback plan only: the Oracle VM was never created (Always Free ARM out of capacity), the site runs on the Mac mini (`mac-mini-hosting.md`). Deploy contract, Cloudflare settings, cut-over and rollback; verify against `deploy/oracle/`. |
| `docs/operations/oracle-cloud-setup.zh-TW.md` | DRAFT / FUTURE PLAN | Owner steps (zh-TW) for the Oracle / Cloudflare move | Dated 2026-11-02; fallback plan only, the Oracle VM was never created. Oracle sign-up, VM, DNS, tunnel, cut-over; verify against `deploy/oracle/setup-vm.sh`. |
| `docs/operations/mac-mini-hosting.md` | CURRENT OPERATIONAL HANDOFF | Production hosting: the Mac mini behind a Cloudflare Tunnel (Vercel is not used; Oracle had no capacity) | Dated 2026-11-07, live since 2026-11-08; launchd daemons, deploy contract differences, owner steps (zh-TW, done); verify against `deploy/mac-mini/`. |
| `docs/operations/patch-day-checklist.zh-TW.md` | CURRENT OPERATIONAL HANDOFF | Reusable patch-day checklist (zh-TW): what is automatic, what needs the owner, what to verify | Dated 2026-11-05; includes a 26.22 record; verify against `public/data/pipeline-status.json`. |
| `docs/handoffs/current-github-context.md` | HISTORICAL RECORD | Dated GitHub refs and PR state | Snapshot of 2026-10-05; read git and CLAUDE.md for current state. |
| `docs/handoffs/overlay-current-state.md` | CURRENT OPERATIONAL HANDOFF | Overlay findings | Context only; re-derived from code 2026-10-05, dated additions through 2026-11-15; verify before acting. |
| `docs/handoffs/2026-09-27-aramgg-ingest.md` | HISTORICAL RECORD | ARAMGG ingest blockers | Branch/PR status lines are dated 2026-09-27; PR #77 merged as 1693cd92 (production cutover). |
| `docs/handoffs/2026-11-03-replay-clips-codex.md` | CURRENT OPERATIONAL HANDOFF | Codex steps for recording combo clips from local replays on the Mac mini | Dated 2026-11-03; scripts/replay_clips.py is unverified on a real client. |
| `docs/plans/2026-09-27-brand-migration.md` | CURRENT OPERATIONAL HANDOFF | Brand migration ledger | Surviving technical ids are allowlisted in `src/lib/__tests__/brand-identity.test.ts`. |
| `docs/plans/riot-api-bigquery-discovery.md` | DRAFT / FUTURE PLAN | Future Riot API / BigQuery discovery | Compliance boundaries stand; its ban on public augment WR pages is superseded (owner decision 2026-09-27). |
| `docs/plans/2026-07-02-full-riot-locale-coverage.md` | DRAFT / FUTURE PLAN | All-Data-Dragon-locales expansion | Gated, not started (demand gate addendum 2026-07-06). |
| `docs/plans/2026-07-02-overlay-member-datapack.md` | DRAFT / FUTURE PLAN | Entitlement-gated overlay data pack | Not implemented. |
| `docs/plans/2026-07-02-item-build-damage-moat.md` | DRAFT / FUTURE PLAN | Champion x augment x item outcome data | Not implemented; compliance boundaries in the Riot discovery plan. |
| `docs/plans/windows-client-acceleration-plan.md` | DRAFT / FUTURE PLAN | Windows overlay acceleration plan | Plan only; the related handoffs are research. Its "no public augment win-rate pages" line is superseded by the 2026-09-27 owner decision. |
| `docs/plans/001-three-card-picker.md` | HISTORICAL RECORD | 2026-06-01 three-card picker MVP plan | Executed long ago; `/pick` exists. Not a task list. |
| `docs/handoffs/riot-api-discovery-report.md` | RESEARCH / EVIDENCE ONLY | Riot API / BigQuery discovery findings, 2026-07-01 | Evidence, not instruction. Its "no public augment win-rate pages" line is superseded by the 2026-09-27 owner decision. |
| `docs/handoffs/aramgg-client-windows-reference.md` | RESEARCH / EVIDENCE ONLY | Third-party aramgg_client reference study, 2026-07-01 | Evidence about an external repo at a pinned tree SHA. Its "no public augment win-rate pages" line is superseded by the 2026-09-27 owner decision. |
| `docs/handoffs/bigquery-private-calibration-schema.md` | RESEARCH / EVIDENCE ONLY | Private BigQuery table boundaries, 2026-07-02 | Its "no public win-rate product" wording predates the 2026-09-27 owner decision. |
| `docs/handoffs/windows-lcu-readonly-foundation-design.md` | RESEARCH / EVIDENCE ONLY | Windows LCU read-only foundation design, 2026-07-01 | Design input; overlay work is compliance-sensitive. |
| `docs/handoffs/windows-ocr-fixture-policy.md` | RESEARCH / EVIDENCE ONLY | Windows OCR fixture policy, 2026-07-01 | Design input. |
| `docs/handoffs/windows-packaging-distribution.md` | RESEARCH / EVIDENCE ONLY | Windows packaging policy, 2026-07-01/02 | Design input; verify against `overlay-builds.yml`. |
| `docs/handoffs/augment-truth-p1-p2-handoff.md` | HISTORICAL RECORD | Augment-truth P1 to P2 handoff, 2026-06-23 | Dated session log. |
| `docs/handoffs/augment-truth-progress.md` | HISTORICAL RECORD | Augment-truth progress log, 2026-06-22/23 | Dated session log. |
| `docs/handoffs/m1-parity-reanchor.md` | HISTORICAL RECORD | M1 parity fixture re-anchor, 2026-06-21 | Dated fix note. |
| `docs/handoffs/model-release-rls-verification.md` | HISTORICAL RECORD | Model-release RLS / trial-lease verification, 2026-07-02 | Dated verification note. |
| `docs/handoffs/patch-hotfix-pbe-progress.md` | HISTORICAL RECORD | Patch / hotfix / PBE rebuild progress, 2026-07-11/12 | Dated session log. |
| `docs/handoffs/sp1-pool-add-26-13-implementation-note.md` | HISTORICAL RECORD | SP1 pool-add hardening + 26.13 ingest note, 2026-07-01 | Dated implementation note. |
| `docs/handoffs/codex-next-prompt.md` | SUPERSEDED | Codex dispatch HALT (2026-06-13) | Void: M6 merged (f32def0); no Codex dispatch is active. |
| `docs/handoffs/INTEGRATION-READY.md` | SUPERSEDED | Integration status 2026-06-13 | Void: M6 merged. |
| `docs/handoffs/mobile-dashboard-integration-packet.md` | SUPERSEDED | June 2026 mobile dashboard packet | Superseded by the canonical prototype baseline. |
| `docs/plans/2026-06-24-mobile-first-integration-execution-plan.md` | SUPERSEDED | June 2026 mobile-first execution plan | Superseded by the canonical prototype baseline. |
| `docs/plans/2026-06-24-sonnet46-max-mobile-dashboard-execution-plan.md` | SUPERSEDED | June 2026 mobile dashboard execution plan | Superseded by the canonical prototype baseline. |
| `docs/handoffs/platform-baseline.md` | HISTORICAL RECORD | M0 baseline snapshot, 2026-06-13 | Its protected-dirty-`public/data` rule is void; `public/data` is generated. |
| `docs/handoffs/hosting-spike.md` | HISTORICAL RECORD | AdSense vs Vercel Hobby analysis, 2026-06-13 | Vendor terms may have changed; ads are flag-off, so nothing is pending. |
| `docs/handoffs/m1-codex.md` | HISTORICAL RECORD | M1 milestone handoff, 2026-06-13 | Milestone log. |
| `docs/handoffs/m2-claude.md` | HISTORICAL RECORD | M2 milestone log, 2026-06-13 | Milestone log. |
| `docs/handoffs/m3a-codex.md` | HISTORICAL RECORD | M3A milestone handoff, 2026-06-17 | Milestone log. |
| `docs/handoffs/m3b-claude.md` | HISTORICAL RECORD | M3B milestone handoff, 2026-06-13 | Milestone log. |
| `docs/handoffs/m4-codex.md` | HISTORICAL RECORD | M4 milestone handoff, 2026-06-17 | Milestone log. |
| `docs/handoffs/m5-codex.md` | HISTORICAL RECORD | M5 milestone handoff, 2026-06-17 | Milestone log. |
| `docs/plans/patch-26.12-scoring-engine-rebuild-plan-prompt.md` | HISTORICAL RECORD | 26.12 rebuild plan prompt | Ledger of tags `26.12-phase0/1/3-complete`; no phase2 tag. |
| `docs/plans/collector-bigquery-private-calibration.md` | HISTORICAL RECORD | 2026-07-02 private calibration plan | Its no-public-augment-WR-pages premise is superseded (owner decision 2026-09-27). |
| `docs/patch-26-12-engine-impact.md` | SUPERSEDED | 26.12 pre-live engine impact study, 2026-05-30 | 26.12 is long live. Listed here although outside the five governed directories. |

## Outside the table

- `docs/reviews/**` — dated review records. `docs/reviews/2026-10-05-aramgg-model-c-clean/` is hash-bound evidence: never edit it.
- `docs/research/**` — RESEARCH / EVIDENCE ONLY.
- `docs/superpowers/**` and the other top-level `docs/*.md` — RESEARCH or HISTORICAL RECORD.
- `prototype/*.html` — superseded June 2026 prototypes; the canonical baseline is `docs/design/2026-09-27-prototype-baseline-red-team.md`.
