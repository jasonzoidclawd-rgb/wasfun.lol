# Overlay Current State

**Status:** CURRENT OPERATIONAL HANDOFF · **Scope:** overlay focus/consent, auth, entitlement, collector, member coach, packaging · **Verified at:** 2026-10-05 against origin/main 86527dc

> **2026-10-11 update (draft PR #124): the overlay is now a lean in-game layer.** The main, popup, consent and collector windows, member sign-in, the coach panel and the 1,000-line `App.tsx` are removed from the running app. What runs: one transparent click-through `overlay` window that follows the League game window (`src-tauri/src/game_window.rs`, Windows), a tray icon with a status line, diagnostics toggle, update check and exit (`src-tauri/src/tray.rs`), and the frontend in `src/overlay/` (scan loop `useAugmentScan.ts`, offer rules `offer.ts`, status text `status.ts`). Grades come from `DEFAULT_MODEL_CONFIG`, no sign-in. Nothing collects or uploads: the collector, member, settings and upload-queue Rust modules and their commands are still compiled and registered but the frontend no longer calls them, so the sections below describe code that is parked, not running. They return as a second step (owner decision "Lean first", 2026-10-11). Last version run on a real PC: v0.2.0 (before this rewrite).

> **2026-10-28 update (draft PR stacked on #154): the collector runs again, opt-in.** It is driven by a Rust loop (`collector::start_collection_loop`), not the frontend; reads only the player's own history (`CLIENT_READS`; the snowball through other players' histories is removed from the overlay, it stays the TW crawler's alt-account lane); parses the client's real game shape (championId, `stats.playerAugmentN`); and records each augment screen with rerolls (`record_offer_screen`). Consent is a page of its own (`sharing` window) opened once after the first game, versioned by `CONSENT_VERSION`. Uploads use an anonymous per-install key (`/api/device/register`, server half pending). See `overlay/README.md` "Game sharing". The sections below about collector windows and env-var uploads predate this.

Context only; it grants no permission to change runtime behavior without a task. Re-derive from code before acting. Tauri 2 app in `overlay/`; the Tauri `identifier` stays `com.mayhem-oracle.overlay` (`overlay/src-tauri/tauri.conf.json`). `MAYHEM_*` env names are legacy config names.

Superseded 2026-10-05: earlier versions of this file prohibited public augment win-rate pages; the owner decision of 2026-09-27 reversed that (see Public statistics policy).

## Focus safety (PR #21, merged)

PR #21 merged 2026-07-01 (`3717b1f`, `gh pr view 21`). The old macOS focus trap came from rendering consent and collector controls inside the fullscreen transparent overlay window. Three windows now exist:

- `overlay`: fullscreen transparent visual surface (`overlay/src-tauri/tauri.conf.json`: transparent, no decorations, always-on-top, skip-taskbar).
- `consent`: normal bounded window, decorated, non-transparent, not always-on-top.
- `collector-controls`: small bounded always-on-top window.

Window labels and options are defined in `overlay/src/collector/collectorWindows.ts`; the capability file `overlay/src-tauri/capabilities/default.json` lists all three. The overlay ignores mouse events unless the coach is open (`overlayShouldIgnoreMouseEvents`, same file), applied via the `set_click_through` command in `overlay/src-tauri/src/lib.rs`. Collector status polling is gated by a `poll` option in `overlay/src/collector/CollectorStatus.tsx`; that duplicate-polling is prevented across windows was not re-verified.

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
- Provider per-champion augment win rate is a copy of the global rate; never present it as a champion's own. Synergy stays member-gated.

## Compliance boundary

Teammates (2026-11-07): the champion select panel shows two things for the player's own team. (1) Composition from champions only: 承傷 / 輸出 / 治療護盾 / 控場 against an average team and the damage-type split (`overlay/src/model/teamRoles.ts`), from the provider's per-champion game averages via `/api/overlay/champion-strength` `roles`. (2) A 本隊五人 table (owner decision 2026-11-07, "照抄 alunhex 實力分+馬標籤"; an owner-accepted Riot-policy risk, not an approval): `overlay/src-tauri/src/teammates.rs` reads each own-team player's history list (`/lol-match-history/v1/products/lol/{puuid}/matches`, a second page of 50 only when the first has under 3 Mayhem games; puuid checked by `lcu::is_safe_puuid`), keeps up to 20 Mayhem games of 5+ minutes, then in the background reads the game page (`/lol-match-history/v1/games/{id}`, the client fetches it from Riot) of each player's newest 10, 4 at a time, keeping only that player's side's damage total and their healing/shielding on teammates. `overlay/src/model/teammates.ts` scores 0–100 (owner picked option A of the 2026-11-07 card, after a Fable design pass): 60% share of the side's damage to champions against the champion's average share (an enchanter's healing beside it; damage per minute until the page is read), 20% KDA against the champion's, 20% win rate; an AFK game counts at the floor; shrunk towards 50 with few games. Labels by rank with 4+ scored players, from score bands (65/55/45/35) with fewer, 大哥 / 上等馬 / 中等馬 / 混子 / 下等馬. Each row also shows the share, KDA and a build line (常規 / 偏門 / 亂出: share of finished items in the champion's common builds from `roles.items`), never scored. Never the enemy team, never a player whose name the client hides (streamer mode); tray switch "Show teammates' recent games" (`teammate_scores`, default on). Data collection (owner, 2026-11-07 "照著Ａ做都能順便收集數據"): the game pages read are handed to `collector::queue_teammate_games`, which uploads them de-identified (`sanitize_match`, source `snowball`, no contributor rounds; games the player is in are left to their own sharing) once accepted, at most `TEAMMATE_DAILY_LIMIT` 160 a day on top of the own 40; the server's `ANONYMOUS_DAILY_GAMES` is 200, pinned to the sum by a test. Privacy page and the sharing consent text say so; `collector::CONSENT_VERSION` 3 asks every player again. The risk: Riot's developer policy approves only "(self) player stats" and "Aggregate player stats (no specific players)" and forbids "MMR or ELO calculators" (quotes: team memory `riot-policy-teammates-2026-11-07`); Riot registration may require removing the table. Not verified in a live client: the list's `item0`..`item5` and stats fields, the game page's `totalHealsOnTeammates` / `totalDamageShieldedOnTeammates`, and whether Mayhem item ids are 22xxxx copies (both sides are compared by base id).

Overlay work is compliance-sensitive: no game automation, hidden-information access or client injection without explicit review. Do not expose game-session information the player could not normally know. This does not prohibit the advisor's logic over public patch data, the player's champion kit, visible augment offers, items, and explainable multiple-choice recommendations.

The overlay finds the League client through files only (2026-10-09): Riot's install metadata names the install folder, the client's `lockfile` gives the local API port and token (its logs only when the lockfile exists but cannot be read or parsed), and credentials count only when that port answers, since a crash leaves a stale lockfile. The OCR language is the `locale` in Riot's product settings or the client's `Config/LeagueClientSettings.yaml`, whichever was written last (`overlay/src-tauri/src/lcu.rs`, `ocr.rs`). It never lists processes or reads another process's memory; the former `sysinfo` lookup asked to open every process with memory-read rights, the game included. On Windows it opens no other process: League's window is matched by title, because xcap names a window's app by opening its process (that is used only on macOS, where it reads the window list), and only monitors are captured. `src/lib/__tests__/overlay-no-process-access.test.ts` guards the first-party code, the manifest and Cargo.lock; dependencies' internals are outside it.

The one write to the client (owner decision 2026-10-24, "Client item set, automatic"; the earlier handoffs' "stay read-only" line is superseded for this single path): in ARAM Mayhem champion select the overlay adds the champion's ARAMKit build paths to the player's item sets, so the game's shop shows them on its 建議 tab. It uses `PUT /lol-item-sets/v1/item-sets/{summonerId}/sets` and nothing else (pinned by `the_only_client_write_is_the_item_set_list` in `lcu.rs`); the summoner id and champion come from the already-read champ-select session, the map from the game session. The client replaces the whole list on a write, so `overlay/src-tauri/src/item_sets.rs` reads it fresh, keeps every set that is not titled `wasfun.lol: …` as the raw JSON, writes nothing when the read fails, reads again afterwards and puts the original list back if any of the player's sets went missing. It never touches runes, picks, bans or the game. Tray item "Add builds to the in-game shop" switches it off (`import_item_sets` in `settings.json`). Verified written (2026-11-07, read-only file check on the Mac mini): `Config/ItemSets.json` held `wasfun.lol: 輔助` and `wasfun.lol: 法術` for Milio (902) on map 12 with 22xxxx ids beside the player's own set, which was kept. First seen in a game 2026-11-07 (0.3.5, owner's screenshots, a custom room with only him on the team): the sets appear under the shop's 道具組合 tab (dropdown `wasfun.lol: 法術` etc.), not 建議, and every 22xxxx id was hidden, so only the base-id starting items showed and the first item of the row rendered as a clipped sliver. Since then each item is written under its base id and its 22xxxx copy (`shopItemIds` in `overlay/src/model/itemSet.ts`), so the shop shows whichever its mode sells. Still not seen in a real Mayhem queue game; the clipped first item is unexplained. Since 2026-11-07 the champion select panel names the sets once written (`shopSets` in `get_champ_select_view`, kept in memory by `item_sets_lcu.rs`), and in game the overlay draws no build card for the champion whose sets went in (owner decision 2026-11-07: the shop's item set is the build UI) (`shopChampionAfter` in `itemSet.ts`), after a player asked for the build in the shop instead of text over the game.

## Next steps (future, not started)

1. Overlay device-code client: request a code, show it, poll `/api/device/token`.
   Prior art: unmerged remote branch `feat/overlay-device-auth-live` (last commit 2026-08-28, far behind `main`, no open PR) has `2c1e497 feat(overlay): device-link authorization for the member path`; evaluate it before re-implementing.
2. Secure device-token storage in the desktop app (replacing hand-set `MAYHEM_DEVICE_TOKEN`).
3. Send `Authorization: Bearer <deviceToken>` on bootstrap, game-session and telemetry upload; retire the env-var path.
4. Signing + release pipeline (signed installers, release workflow, updater decision) and any macOS CI. Related drafts: #65, #46, #37, #35 (see `docs/handoffs/current-github-context.md`).
