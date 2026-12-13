# Overlay Current State

**Status** — CURRENT OPERATIONAL HANDOFF, checked against source 2026-12-13
through [#684](https://github.com/jasonzoidclawd-rgb/wasfun.lol/pull/684).
This is a source review. For the installed version check the release and its
`latest.json`. The Tauri identifier stays `com.mayhem-oracle.overlay` for
compatibility. See [overlay setup](../../overlay/README.md) and
[release procedures](../agents/hosting-and-ci.md).

## Windows and sharing terms

`overlay/src-tauri/capabilities/default.json` lists `overlay`, `setup`,
`sharing`, `champselect` and `gamecard`. Keep interactive controls out of
the transparent overlay. Rust handles click-through in `game_window.rs`.
The retired consent and collector-control windows predate this layout.

`RequireTerms` in `overlay/src/main.tsx` gates gameplay views on acceptance
of the current sharing terms. Declining quits. Changing what is shared
requires updating the localized terms and `CONSENT_VERSION` together.

## Auth

Three paths must be checked separately.

| Path | Implementation and limit |
| --- | --- |
| Installer | `NEXT_PUBLIC_WASFUN_OVERLAY_DOWNLOAD=on` controls links on `/overlay`. `src/lib/api/downloads.ts` permits signed-out requests for Windows and Mac. `src/lib/api/deps.ts` defaults to the latest release assets unless the host pins another URL. A download is neither a sign-in nor a paid activation. |
| Game sharing | The collector registers an anonymous per-install upload key at `/api/device/register`. Development overrides in `collector.rs` are optional. This key does not prove membership. |
| Account linking | The server issues a code at `/api/device/code`, links it to a signed-in account at `/api/device/link` and exchanges it at `/api/device/token`. `NEXT_PUBLIC_WASFUN_DEVICE_LINK` controls the form on `/overlay`. The desktop client still lacks the code request and exchange. |

## Entitlement

`src/lib/api/overlay.ts` checks the statistics switch and resolves device
access for bootstrap and game sessions. The kind is in `access.kind` and
`lease.kind` respectively. Active VIP takes precedence over Member and trial.
A single-game trial lease does not confer membership. See
`src/lib/__tests__/vip-overlay-lease.test.ts`.

`overlay/src-tauri/src/member.rs` and `overlay/src/auth/member.ts` contain
the model and tier helpers. The retired coach panel is absent. The running
app does not use `overlayTier()` to restrict pro modules. Before advertising
VIP desktop benefits, demonstrate linking, activation, expiry and the return
to free access on both platforms. Changing access requires an owner decision.

## Collector and match store

The Rust collection loop runs after acceptance. Own matches can include
the card IDs and rerolls recorded at each pick. Teammate and wider history contribute
de-identified `snowball` games without those contributor rounds. Check
`DAILY_EXPORT_LIMIT`, `TEAMMATE_DAILY_LIMIT` and `WIDE_DAILY_LIMIT` in
`overlay/src-tauri/src/collector.rs` against `ANONYMOUS_DAILY_GAMES` in
`src/lib/api/telemetry.ts`. Keep player names, Riot IDs, PUUIDs, chat and
screenshots out of exports. See `overlay/src-tauri/src/sanitize.rs`.

The collector also reads saved replays for games it already shared.
`replay_stats.rs` sends per-player healing and shielding on teammates,
augment damage, champion and team to `/api/telemetry/replay-stats`.
During upload `src/lib/api/telemetry.ts` can record device version and
country, region, city and rounded position from Cloudflare. Include this
when reviewing the sharing terms, [Store listing](../operations/microsoft-store.md)
and privacy notice.

Match batches go to `/api/telemetry/upload`, R2 and Supabase receipts. The
`WASFUN_TELEMETRY_DRAIN=1` switch enables the match-store drain. The
nightly `ingest-telemetry.yml` job loads stored batches separately.
[Web pool observations](../pipeline/lane-contract.md#champion-pool-observations)
use the match store. They do not replace the overlay's own offer model.

## Packaging and statistics

- `overlay-builds.yml` builds test artifacts for Windows and macOS.
  `release-overlay.yml` publishes the installer, MSIX, macOS archive and
  updater metadata. Check [Store submission](../operations/microsoft-store.md)
  and [macOS signing](../operations/macos-signing.md) separately from packaging.
- Local and PR builds without the release key use `release_install.rs` to
  install a release when no game is running. Store builds rely on the Store.
- Check [statistics semantics](../agents/data-and-contracts.md#data-and-statistics)
  before attributing a rate to a champion. The provider must explicitly
  mark the field `champion-specific`. The bundle contains tiers.
  `overlay/src/overlay/Badge.tsx` can also display augment win and pick
  rates fetched at runtime. Keep both scoring implementations in
  sync (`cross-parity.test.ts`). Check [Riot policy and launch conditions](../operations/monetization-launch.zh-TW.md)
  before any commercial rollout.

## Compliance boundary

The wide history lane and teammate display carry policy risk. Preserve the
sharing boundary, the team's own side and hidden-name exclusions. Check
`teammates.rs`, `ClientMarks.tsx`, `WASFUN_TEAMMATE_SCORES` and the player's
tray setting. A teammate score, a predicted offer and an observed pick have
different meanings. Owner preview features remain owner-only targets.
Review them against [Riot's League rules](https://developer.riotgames.com/docs/lol#game-policy_examples-of-unapproved-use-cases)
before changing access.

Overlay work is compliance-sensitive: no game automation, hidden-information access or client injection without explicit review. Do not expose game-session information the player could not normally know. This does not prohibit the advisor's logic over public patch data, the player's champion kit, visible augment offers, items, and explainable multiple-choice recommendations.

The overlay finds the League client through files only (2026-10-09): Riot's install metadata names the install folder, the client's `lockfile` gives the local API port and token (its logs only when the lockfile exists but cannot be read or parsed), and credentials count only when that port answers, since a crash leaves a stale lockfile. The OCR language is the `locale` in Riot's product settings or the client's `Config/LeagueClientSettings.yaml`, whichever was written last (`overlay/src-tauri/src/lcu.rs`, `ocr.rs`). It never lists processes or reads another process's memory; the former `sysinfo` lookup asked to open every process with memory-read rights, the game included. On Windows it opens no other process: League's window is matched by title, because xcap names a window's app by opening its process (that is used only on macOS, where it reads the window list), and only monitors are captured. `src/lib/__tests__/overlay-no-process-access.test.ts` guards the first-party code, the manifest and Cargo.lock; dependencies' internals are outside it.

### Shop item sets

The owner authorized one client write on 2026-10-24. The overlay replaces
the item-set list through `PUT /lol-item-sets/v1/item-sets/{summonerId}/sets`.
See `the_only_client_write_is_the_item_set_list` in `lcu.rs`. Keep runes,
picks, bans and gameplay untouched. The tray setting “Add builds to the
in-game shop” controls `import_item_sets`.

- **When** — In Mayhem champion select, `itemSetTarget` in
  `overlay/src/overlay/engine.ts` uses the locked champion. If the player
  starts the overlay during a Mayhem game, it can use the current champion
  and the local summoner instead. The November 27 Fiora report predates
  this late-start path.
- **What** — `overlay/src/model/itemSet.ts` builds up to eight sets for play
  styles and augments, using base item IDs. The November 7 owner screenshots
  (0.3.5) placed sets in the shop's **Item Sets (道具組合)** tab. The shop
  hid the `22xxxx` variants. Later screenshots showed inconsistent clipping,
  so avoid duplicate padding items. See `styleBuilds` for the champion
  select panel and `shopChampionAfter` for in-game build card visibility.
- **Preservation** — `write_sets` in `overlay/src-tauri/src/item_sets.rs`
  reads the full list first and skips the write if the list is unreadable.
  It keeps sets outside the app's title prefix, reads back the result and
  attempts to restore the original list if a player set is missing.
  `Unverified` and `RestoreFailed` both need investigation. The Mini's
  November 7 Milio check found the player's set alongside the app's sets.
- **Reordering** — `takenAugment.ts` infers a pick from the last pointer
  position before a three- or four-card screen closes. When a matching
  build exists, `useItemSetSwitch.ts` can move its starred set to the front
  through the same write path. Pick accuracy and whether the open shop
  refreshes after a late import or switch still need live checks.

## Open checks

- The account-link path and client enforcement above remain release gaps.
  Keep anonymous uploads independent of paid device access.
- Check the shop and pointer assumptions above in game. A successful
  build cannot establish either behavior.
