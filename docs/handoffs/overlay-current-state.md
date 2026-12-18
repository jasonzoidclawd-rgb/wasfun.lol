# Overlay Current State

**Status** — CURRENT OPERATIONAL HANDOFF, checked against source 2026-12-14
through [#694](https://github.com/jasonzoidclawd-rgb/wasfun.lol/pull/694).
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
| Account linking | The server issues a code at `/api/device/code`, links it to a signed-in account at `/api/device/link` and exchanges it at `/api/device/token`. `NEXT_PUBLIC_WASFUN_DEVICE_LINK` controls the form on `/overlay`. The desktop client asks for the code and exchanges it from its Game sharing page (`collector.rs` `start_account_link` / `poll_account_link`); a linked install names the player's own row on every owned game, which the upload route saves to `member_games`. No released overlay carries this until the next Release Overlay run. |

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

## Owner preview

The owner's local `owner_preview` setting defaults to off. Check the
[server settings and model source](../agents/data-and-contracts.md#augment-offer-odds)
separately. In `overlay/src/overlay/Overlay.tsx`, the estimate requires
a model matching the game patch. A warning can still appear on a mismatch.

- **On the pick screen**, the badges show the verdict and alternatives
  when available. A line above them reports the model, cards seen and
  gaps. Check three- and four-card layouts, unknown rounds and missing
  rates. The upper-left forecast disappears while the pick is open.
- **Between picks**, the upper-left forecast can show next-round odds and
  the chance of finding a partner for a held card. The model tracks seen
  cards by rarity. `rerollEv.ts` weighs the gain over the best card against
  losing a possible partner for later rounds. The model sets this cost
  to zero in round four. These estimates still need in-game validation.

## Compliance boundary

The wide history lane and teammate display carry policy risk. Preserve the
sharing boundary, the team's own side and hidden-name exclusions. Check
`teammates.rs`, `ClientMarks.tsx`, `WASFUN_TEAMMATE_SCORES` and the player's
tray setting. A teammate score, a predicted offer and an observed pick have
different meanings. Owner preview features remain owner-only targets.
Review them against [Riot's League rules](https://developer.riotgames.com/docs/lol#game-policy_examples-of-unapproved-use-cases)
before changing access.

Overlay work is compliance-sensitive: no game automation, hidden-information access or client injection without explicit review. Do not expose game-session information the player could not normally know. This does not prohibit the advisor's logic over public patch data, the player's champion kit, visible augment offers, items, and explainable multiple-choice recommendations.

### Client discovery

Check `overlay/src-tauri/src/lcu.rs` and `settings.rs`. The app looks in
Riot install metadata and common locations. On Windows,
[#693](https://github.com/jasonzoidclawd-rgb/wasfun.lol/pull/693) also
checks Tencent install locations in the registry and typical WeGame folders.
`league_client_dir` in `settings.json` can name a custom installation.
For OCR, check the newest readable locale in Riot product settings or
`Config/LeagueClientSettings.yaml`.

Windows matches the game window by title and captures monitors. macOS
uses the window list. `overlay-no-process-access.test.ts` checks
first-party code, the manifest and Cargo.lock. It cannot establish what
every dependency does.

**China client.** When the app recognizes this client,
`item_sets_lcu.rs` returns `ChinaClient` before writing either an import
or an in-game reorder. Region, browser language and client detection are
separate signals. Test detection, OCR, sharing and preservation of the
shop list on a real WeGame installation with the intended build. The
source change alone cannot establish support in the published installer.

**Windows release check, December 14, 2026 (UTC).** The public Windows
link redirected to the stable x64 installer. GitHub listed
[0.3.20](https://github.com/jasonzoidclawd-rgb/wasfun.lol-releases/releases/tag/overlay-v0.3.20),
[published December 10](https://github.com/jasonzoidclawd-rgb/wasfun.lol/actions/runs/48530591798).
The [December 13 build of #693](https://github.com/jasonzoidclawd-rgb/wasfun.lol/actions/runs/49171525648)
passed for Windows and macOS. That workflow publishes no installer.
Both Windows asset names on the December 10 release reported 7,659,051
bytes and SHA-256 `85dd2528084f164502bfabc61e0b72e05eba212de0adcc06659f2deb0808c80f`.
These are release metadata. No Windows installation was tested here.

1. Recheck the public redirect, release tag and build commit before a
   test. Compare the file with the digest for that exact release. If
   Windows warns about the installer, stop and confirm its source.
2. The [December 10 source](https://github.com/jasonzoidclawd-rgb/wasfun.lol/blob/bcfebeb0c9cf36c7bd4a01ff263b2877ecc5d366/overlay/src-tauri/src/settings.rs#L90)
   enables shop imports by default and predates the China-client check.
   For WeGame, keep League closed and turn off **Add builds to the
   in-game shop** in the tray first. Do not promise automatic protection
   based on a newer source checkout.
3. With a build containing #693 on a real Windows PC, record the version,
   detection result, whether the shop list stayed unchanged and whether
   grades appeared on the first augment offer in a borderless, foreground
   game. Record sharing separately and only with consent. Keep account
   identifiers and raw logs out of the result. A [first-week count](../operations/site-behavior-loop.md#windows-downloads-and-first-use)
   alone cannot certify the client.

### Shop item sets

The owner authorized one client write on 2026-10-24. On supported clients
other than the [China client](#client-discovery), the overlay replaces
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

### Required update (standalone releases)

On startup no gameplay or telemetry is admitted until a stable updater source
responds. Checks repeat in the background or from the tray. Offline and failed
checks pause gameplay and telemetry while keeping the recovery window available.
An observed update requirement is sticky for the running version, including
after restarting, unless the local marker could not be written. A newer version
must check afresh. The update recovery action uses the existing artifact signature
verification and requires the player to close League first. Requests already
in progress at the moment of lock may finish; new gated calls are refused.

A previously distributed binary cannot be retroactively locked. GitHub-only
builds need an update through their existing endpoint or a reinstall from
wasfun.lol. No upload API cutover is included. Debug builds without a signing key
retain the development workflow. Do not publish a Store package from this
change: it blocks that channel pending a verified Store-specific version source.
Validate the signed standalone installer, update and manual recovery on both
platforms before release; no game/client is needed for update-only checks.
