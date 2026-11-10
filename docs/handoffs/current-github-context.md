# Current GitHub Context

**Status:** CURRENT OPERATIONAL HANDOFF · **Scope:** recent GitHub/merge context for a fresh agent · **Verified at:** 2026-10-05 against origin/main 86527dc

> **Stale since 2026-10-05; superseded facts include** hosting (Mac mini since 2026-11-08, not Vercel), ARAMGG PR #77 (merged as 1693cd92, no longer a draft) and the ARAMKit and AramHex statistics lanes. Re-derive from git and `gh` before trusting any ref or PR state below.

git and `gh` are the source of truth; re-verify before acting.

## Current truth

Read live state from its source, never from this file:

- Patch: `public/data/pipeline-status.json` (`structural.patch`, `statistics.patch`, `statistics.source`) and `public/data/meta.json`.
- Augment counts / live status: `public/data/augments.json` (`availability.status`).
- Tests: `npm test`. Latest tag: `git describe --tags --abbrev=0`.
- Open work: `gh pr list --state open`. Recent merges: `git log --oneline -40 origin/main`.
- Source-of-truth ladder and durable facts: `CLAUDE.md`; doc status: `docs/README.md`.
- Publishing workflows (`.github/workflows/update-data.yml`, `.github/workflows/update-pbe-preview.yml`) run CI gates themselves before pushing; guarded by `src/lib/__tests__/update-workflow-ordering.test.ts`.
- Do not hand-edit generated data under `public/data/`.

## Recent context

Material merges, 2026-09-29 → 2026-10-05 (checked with `gh pr view`):

- **#84** (merged 2026-09-29, `f2f8123`): data publishers run normal CI before they push (the publish gate). Post-merge follow-ups are open as #86-#88.
- **#85** (merged 2026-09-29, `9f0e3eb`): `CLAUDE.md` reads live state from its source instead of a drifting STATE block.
- **#89** (merged 2026-10-05, `1b3d057`): ARAMGG Model C is **offline tooling, not a provider** — board compiler `scripts/aramgg_present.py`, verifier `scripts/verify_aramgg_present.py`, review record `docs/reviews/2026-10-05-aramgg-model-c-clean/` (hash-bound; do not edit). No workflow, `scripts/update-data.sh` step, `src/`, overlay or `public/data` consumer. Tooling integrated ≠ provider enabled; the live lane still refuses (`scripts/aramgg_client.py`) and the legacy scrape publishes.
- **#90** (merged 2026-10-05, `86527dc`): restored the canonical Champion Overview (`src/components/champions/ChampionOverview.tsx`) and pinned it with `src/lib/__tests__/champion-overview-prototype.test.ts`.

### 2026-10-05: Champion Overview drift (#79 → #90)

- PR #79 bundled a complete, shippable canonical Overview/Plan UI slice with a future member requirement (true champion-specific WR/PR) that data could not truthfully supply (provider per-champion augment WR is a copy of the global rate). It stayed Draft, diverged from `main`, and is now CLOSED unmerged. Meanwhile production kept the legacy `ChampionHub`.
- #90 ported the independent canonical slice onto current `main` and removed the orphaned `ChampionHub`.
- **Anti-drift rule:** a blocked requirement may block only the code that needs it. Ready slice + blocked slice ⇒ PR A ships the ready slice; a follow-up PR/issue tracks the blocked part.
- **Inverse rule:** never invent, copy, substitute or relabel unavailable statistics to make blocked work look complete.

## Unresolved work

Open PRs (`gh pr list --state open`, 2026-10-05):

- Active, non-draft: #86 (one canonical data-staleness incident per run), #87 (close 12 blind spots in the publisher-gate guard), #88 (post-merge review of #84's gate).
- Long-lived drafts: #77 authenticated ARAMGG ingest (owner-gated, see below); #65, #46, #37, #35 overlay drafts (Windows installer delivery, tier card, click-through, Windows alpha); #44, #40, #39 docs/design/route-contract drafts from July. Triage before reviving any — most predate current `main`.

Owner decisions still open (not for agents to resolve):

1. Provision the `hello@wasfun.lol` inbox/forwarding (owner chose it 2026-10-05 as the contact fallback in `src/lib/site.ts`; `wasfun.lol` had no MX record) or set `NEXT_PUBLIC_CONTACT_EMAIL`.
2. `/plans` vs `/membership`, and whether the VIP tier exists (`src/lib/plans/flags.ts`).
3. Close or waive the never-closed live-verification gate of the scoring-engine rebuild (`GAME_MECHANICS.md`).
4. Out-of-repo labels: Vercel project name, Google OAuth consent name, Supabase auth email sender, Stripe descriptor.
5. ARAMGG provider promotion (confirmed contract in code, `ARAMGG_DATA_API_KEY`, legal/ToS review).

## Archive (historical, dated)

- 2026-07-01 → 07-06: PRs #18-#20 (SP1 pool-add hardening, SP2 freshness unknown-state reporting, freshness JSON stdout hotfix) and #21 (overlay consent / collector-controls split, merge commit `3717b1f`, merged 2026-07-01) are all merged. Overlay detail lives in `docs/handoffs/overlay-current-state.md`.
- 2026-07-06: SEO/GEO + auth hardening landed as direct pushes to `main` (`2863be9..ddf2ca9`, no PRs): localized patch summaries on augment/item pages, JSON-LD builders and `src/lib/__tests__/seo-helper-boundary.test.ts`, auth hardening (locale-aware signout, next-param blocklist), and `scripts/verify_live_jsonld.py`. Post-deploy checks: `python3 scripts/verify_live_jsonld.py --base-url https://wasfun.lol` and `python3 scripts/verify_live_patch_seo.py --base-url https://wasfun.lol`.
- Riot full-locale expansion remains gated; see the 2026-07-06 addendum in `docs/plans/2026-07-02-full-riot-locale-coverage.md`.
