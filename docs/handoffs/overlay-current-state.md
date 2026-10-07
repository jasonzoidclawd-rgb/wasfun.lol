# Overlay Current State

**Status:** CURRENT OPERATIONAL HANDOFF · **Scope:** overlay focus/consent, auth, entitlement, collector, member coach, packaging · **Verified at:** 2026-10-07 against origin/main 5d3ea58

Context only; it grants no permission to change runtime behavior without a task. Re-derive from code before acting. Tauri 2 app in `overlay/`; the Tauri `identifier` stays `com.mayhem-oracle.overlay` (`overlay/src-tauri/tauri.conf.json`). `MAYHEM_*` env names are legacy config names.

Note 2026-10-07: earlier versions of this file prohibited public augment win-rate pages (that prohibition matches Riot policy). The owner decision of 2026-09-27 allowed public augment WR/PR pages, which conflicts with Riot's developer policy and is an open owner decision (see Public statistics policy and Compliance).

## Focus safety (PR #21, merged)

PR #21 merged 2026-07-01 (`3717b1f`, `gh pr view 21`). The old macOS focus trap came from rendering consent and collector controls inside the fullscreen transparent overlay window. Three windows now exist:

- `overlay`: fullscreen transparent visual surface (`overlay/src-tauri/tauri.conf.json`: transparent, no decorations, always-on-top, skip-taskbar).
- `consent`: normal bounded window, decorated, non-transparent, not always-on-top.
- `collector-controls`: small bounded always-on-top window.

Window labels and options are defined in `overlay/src/collector/collectorWindows.ts`; the capability file `overlay/src-tauri/capabilities/default.json` lists all three. The overlay ignores mouse events unless the coach is open (`overlayShouldIgnoreMouseEvents`, same file), applied via the `set_click_through` command in `overlay/src-tauri/src/lib.rs`. At 5d3ea58 that command acts only under `#[cfg(target_os = "macos")]` (~L519-536); on Windows it is a no-op, and Windows click-through is pending in draft PR #93. Collector status polling is gated by a `poll` option in `overlay/src/collector/CollectorStatus.tsx`; that duplicate-polling is prevented across windows was not re-verified.

## Auth

Device-code flow, **server half implemented**:

- `POST /api/device/code` (`src/app/api/device/code/route.ts` → `handleDeviceCode` in `src/lib/api/telemetry.ts`) issues a code.
- Signed-in `POST /api/device/link` (`src/app/api/device/link/route.ts`) links it; the account UI is `src/components/membership/AccountClient.tsx`. Returns 401 without a session.
- `POST /api/device/token` (`src/app/api/device/token/route.ts`) answers 202 `pending` until linked, then returns the token. Schema: `supabase/migrations/20260820_device_token_exchange.sql`. Code expiry/hash details: `src/lib/api/telemetry.ts` and its deps (`src/lib/api/telemetry-deps.ts`).

**Overlay client half is NOT wired.** Nothing in `overlay/src` or `overlay/src-tauri/src` calls `/api/device/code` or `/api/device/token`, and no device token is stored. Evidence:

- Telemetry upload reads hand-set env vars `MAYHEM_TELEMETRY_ENDPOINT` and `MAYHEM_DEVICE_TOKEN` (`overlay/src-tauri/src/collector.rs`) and sends `bearer_auth` (`overlay/src-tauri/src/upload_queue.rs`). Without both, upload is silently skipped.
- The member coach calls `GET /api/overlay/bootstrap` and `POST /api/overlay/game-session` with no `Authorization` header (`overlay/src-tauri/src/member.rs`), so the server's cookie-less request surfaces as unauthenticated. `MAYHEM_API_BASE` only selects the host (default `https://wasfun.lol`).
- Tauri/Rust `reqwest` shares no browser cookies; do not try to fix this with cookies.

## Entitlement

Overlay endpoints parse `Authorization: Bearer <deviceToken>` (`src/lib/api/overlay.ts`) and pass it to `requireActiveEntitlement({ bearerToken, resolveDeviceToken })` (`src/lib/entitlements/server.ts`, wired in `src/lib/api/deps.ts`). Bearer tokens are accepted on `/api/overlay/bootstrap`, `/api/overlay/game-session` and `/api/telemetry/upload` (`src/lib/api/telemetry.ts`). Entitlement kinds: `member`, `trial`, `overlay_tester` (`src/lib/entitlements/core.ts`).

## Collector purpose

The collector is an anonymous data pipeline, not the gameplay coach: privacy-bounded ARAM Mayhem match/round facts from consenting users, used for private calibration, patch-drift checks, model validation and data-quality review. Sanitizing lives in `overlay/src-tauri/src/sanitize.rs`; the server rejects identity fields with 422 (`src/lib/api/telemetry.ts`). Must never include PUUIDs, player names / Riot IDs, chat or screenshots.

Path: overlay batches (`overlay/src-tauri/src/upload_queue.rs`) → `/api/telemetry/upload` → R2 storage + Supabase receipts → nightly BigQuery load (`.github/workflows/ingest-telemetry.yml`, 03:23 UTC, `scripts/telemetry/load_bigquery.ts`; it no-ops when Supabase/GCP secrets are absent). Collector UI should stay secondary/diagnostic; never turn collector status into gameplay recommendation UX.

## Member coach state

Code exists end to end: bootstrap + signed model package verification and cache, per-game lease (`overlay/src-tauri/src/member.rs`), UI `overlay/src/components/CoachPanel.tsx`, member snapshot helpers `overlay/src/auth/member.ts` (recommendations show only when collector consent is accepted and member access is enabled). In practice it cannot authenticate until the Auth client half above exists. Scoring twins live in `overlay/src/scoring/` and `src/lib/scoring/` and must be edited together (parity: `src/lib/__tests__/cross-parity.test.ts`).

## Packaging / platform

- CI builds **Windows only**: `.github/workflows/windows-overlay.yml` (path-filtered; runs overlay tests, `cargo test`, artifact audits, NSIS installer) and uploads an **unsigned** artifact, retention 7 days.
- No macOS CI job, no updater configuration, and no release-publishing workflow were found (`.github/workflows/` listing; no updater keys in `overlay/src-tauri/tauri.conf.json`). macOS local builds follow the Rust-release rule in `CLAUDE.md`.
- Download gating: the `/overlay` page link shows only with `NEXT_PUBLIC_WASFUN_OVERLAY_DOWNLOAD=on` (`src/lib/plans/flags.ts`, `src/app/[locale]/overlay/page.tsx`). `GET /api/downloads/overlay?platform=windows|mac` (`src/lib/api/downloads.ts`) requires a signed-in user with an active member/trial/overlay_tester entitlement, then redirects to `MAYHEM_OVERLAY_WINDOWS_URL` / `MAYHEM_OVERLAY_MAC_URL` (`src/lib/api/deps.ts`); 503 if unset.

## Public statistics policy

- Owner decision 2026-09-27 (`CLAUDE.md`): augment win/pick rates across all champions may render on public pages, server-side via `src/lib/augments/broadcast-stats.ts`, never in `public/data/`. Kill switch `WASFUN_AUGMENT_STATS=off` (`src/lib/stats/kill-switch.ts`).
- Open conflict (2026-10-07): Riot's developer policy says "Products cannot display win rates for Augments or Arena Mode items. This applies to all websites, applications and overlays." The 2026-09-27 decision is not a waiver; no new augment win-rate surface (including overlay) until the owner resolves it. Evidence: `docs/handoffs/riot-api-discovery-report.md` (addendum 2026-10-07).
- Provider per-champion augment win rate is a copy of the global rate; never present it as a champion's own. Synergy stays member-gated.

## Compliance boundary

Overlay work is compliance-sensitive: no game automation, hidden-information access or client injection without explicit review. Do not expose game-session information the player could not normally know. This does not prohibit the advisor's logic over public patch data, the player's champion kit, visible augment offers, items, and explainable multiple-choice recommendations.

## Compliance (2026-10-07)

- The League Client API (LCU) is "not officially supported for use with third party applications", and products using it must register through the Riot Developer Portal. The overlay's local access stays read-only and visible-information only: allowlisted gameflow/champ-select GETs (`overlay/src-tauri/src/lcu.rs` `READONLY_GAMEFLOW_PATHS`) plus separate GET-only collector reads of current-summoner and match-history (`overlay/src-tauri/src/collector.rs`) that do not go through that allowlist, Live Client Data reads on `127.0.0.1:2999`, OCR of the visible offer screen; no write calls, input simulation, memory reads or injection.
- Open owner decision: in-selection recommendations need review against Riot's "Apps that dictate player decisions" versus "may highlight decisions that are important and give multiple choices to help players make good decisions" before any overlay distribution. Quotes and URLs: `docs/handoffs/riot-api-discovery-report.md` (addendum 2026-10-07).

## Next steps (future, not started)

1. Overlay device-code client: request a code, show it, poll `/api/device/token`.
   Prior art: unmerged remote branch `feat/overlay-device-auth-live` (last commit 2026-08-28, far behind `main`, no open PR) has `2c1e497 feat(overlay): device-link authorization for the member path`; evaluate it before re-implementing. `origin/fix/overlay-device-auth` also exists (tip `9a3a9ae`, 2026-08-21, "wip: checkpoint overlay device auth implementation"; 121 commits not on `main`; no PR).
2. Secure device-token storage in the desktop app (replacing hand-set `MAYHEM_DEVICE_TOKEN`).
3. Send `Authorization: Bearer <deviceToken>` on bootstrap, game-session and telemetry upload; retire the env-var path.
4. Signing + release pipeline (signed installers, release workflow, updater decision) and any macOS CI. Related drafts: #93 (Windows overlay parity: click-through, League focus check, copy, OCR corpus report; `fix/windows-overlay-parity`), #65, #46, #37, #35 (see `docs/handoffs/current-github-context.md`).
