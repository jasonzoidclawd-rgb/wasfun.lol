# wasfun.lol overlay (Tauri + React + TypeScript)

Desktop companion overlay for ARAM Mayhem. Vite frontend + Tauri (Rust) shell.

## What the app does

A tray icon and one transparent, click-through window. The window sits exactly
on the League game window. In an ARAM: Mayhem game it watches for the blue
button the game puts under the cards of every pick (augments, Pentakill ability
upgrades, stat anvils); while that button is up it reads the three cards and
puts ARAMKit's tier for your champion above each augment (S+ to C, the tier
the site's champion pages show; `champion-tiers.json`, built by
`scripts/sync-data.mjs` with letters only and a 400-game floor). Once the button
is gone it clears and waits for the next one. On Windows
League must be in Borderless or Windowed (Exclusive Fullscreen cannot be drawn
over); on macOS the overlay also sits above Fullscreen. In champion select it
also adds your champion's ARAMKit builds to the game's own shop, as item sets on
its 道具組合 (Item Sets) tab: one `wasfun.lol: …` set per play style and one per
key augment (at most 8, `item_sets.rs`), written through the League client's
item-set list. In game, when an augment screen closes, the overlay takes the card
under the pointer as the one picked (the client has no endpoint for it) and
rewrites the same list with that augment's set first, marked ★
(`useItemSetSwitch.ts`, `switch_item_sets`); whether the shop shows the new order
mid-game is not yet seen in a live game. Your own sets are never touched (the
list is read fresh, only `wasfun.lol: …` sets are replaced, and it is checked
and put back if anything of yours went missing); the tray item "Add builds to
the in-game shop" turns it off. The champion select panel names the sets once
they are in, and in game the overlay then draws no build card for that champion:
the shop's item set is the build. The tray menu shows what the overlay is doing or
what blocks it, can toggle an on-screen diagnostics panel, checks for updates
and exits. Besides the overlay window (the only one in `tauri.conf.json`) the
app opens, on demand, the champion select panel (`champselect`), the setup and
sharing-terms pages (`setup`, `sharing`) and the post-game share card
(`gamecard`).

On macOS (10.15 or later, Apple silicon; published by Release Overlay beside the
Windows installer) the app asks once for Screen Recording, which it needs to read
window titles and the cards. macOS applies the permission after the app is
reopened; until then the tray says so, and its "Screen Recording settings…" item
opens the right pane. Release and PR test builds are signed with wasfun's own
self-signed certificate on the Mac mini (`scripts/mac-sign-app.sh`), so one grant
lasts across updates; it is not notarized, so a fresh download still needs Open
Anyway (`docs/operations/macos-signing.md`). A local `npx tauri build` stays
ad-hoc signed (`signingIdentity: "-"`), and macOS ties an ad-hoc grant to that
exact build, so every local rebuild needs the grant again: `tccutil reset
ScreenCapture` with the `identifier` from `tauri.conf.json`, reopen the app,
allow it. The game window is found in the system window list
by its title (`game_window/macos.rs`); nothing reads the game process.

Member sign-in is parked: its Rust module still compiles, but nothing calls it.

**Game sharing** (`src-tauri/src/collector.rs`), a condition of using the free
app (owner decision 2026-10-29). At launch, until the player accepts, the
sharing terms open (`src/sharing/`, 13 languages) and the overlay and champion
select panel stay empty (`RequireTerms`); declining quits. There is no pause:
the tray's "Game sharing…" only shows the page again. Once accepted, the
collector looks at the client every minute, never during champion select
or a game, and reads only the player's own match history and those games'
details (`CLIENT_READS`, GETs, pinned by a test). In Mayhem champion select
the panel reads the recent games of the players on the player's own side for
their scores (`src-tauri/src/teammates.rs`, tray switch "Show teammates'
recent games"); the game pages it reads are queued in the same de-identified
form as `snowball` games without contributor rounds, at most 160 a day on top
of the player's own (`queue_teammate_games`, owner decision 2026-11-07). Each new Mayhem game becomes the de-identified `SafeMatchExport`
(`sanitize.rs`: champion id and `stats.playerAugmentN` to slugs through the
bundled lists, client patch 16.x as 26.x, 5v5 games only), at most 40 of the player's own a day,
each sent once. The augment screens the overlay read in that game ride along
as contributor rounds: cards left to right, rerolls, seconds from game start,
and the card taken when the final augments say so. Uploads go to
`https://wasfun.lol/api/telemetry/upload` with the install's anonymous key
from `/api/device/register` (`MAYHEM_TELEMETRY_ENDPOINT` and
`MAYHEM_DEVICE_TOKEN` override both for development). Change the sharing
page's lists and bump `CONSENT_VERSION` whenever the export gains a field.

The wide lane (owner decision 2026-11-18): while the client is idle and the
player's own games are sent, the collector also reads the history of the
players in those games and of the players in the games found there
(`WIDE_DEPTH` 2), keeps only Mayhem games on the newest patch seen, and sends
them de-identified as `snowball` games, at most `WIDE_DAILY_LIMIT` (800) a day.
Player ids stay in memory and are never stored or sent.

**Microsoft Store** (`scripts/pack-msix.mjs`): every release also carries the
Windows build as `wasfun.app_<version>_x64.msix` for Partner Center, packed on
the Mac mini without the Windows SDK. Installed from the Store, the app leaves
updates to the Store (`update_source` in `src-tauri/src/tray.rs`). Identity,
listing text and the owner's steps: `docs/operations/microsoft-store.md`.

## Runtime configuration

`MAYHEM_API_BASE` selects the web origin the Rust process talks to: the
overlay data requests (`src-tauri/src/lib.rs`) and the collector's device
registration (`/api/device/register`) and upload (`/api/telemetry/upload`) in
`src-tauri/src/collector.rs`. It is read by the **Rust** process, so it must be
a real environment variable in the shell that starts Tauri — it is *not* a
`VITE_*` variable and is *not* loaded from any `.env` file.

- Unset → defaults to `https://wasfun.lol`.
- Set → every request above goes to that origin instead, so a dev build never
  registers with or uploads to production. `MAYHEM_TELEMETRY_ENDPOINT` still
  overrides the upload URL alone.

From the repo root, the deterministic dev launch is:

```bash
npm run overlay:dev                                   # defaults to https://wasfun.lol
MAYHEM_API_BASE=http://localhost:3000 npm run overlay:dev   # against a local `npm run dev`
```

No secrets belong in this variable — it is a public origin only.

Bundled game data under `public/data/` is untracked and regenerated by
`npm run sync-data` (runs automatically before `dev` and `build`).

## Local aramhex test (never in a release)

aramhex's public dataset (github.com/czgreat/aramhex-data) is CC BY-NC, so it
can be tried on your own machine only. Write its numbers next to the app's
data and build with the test feature; badges then show aramhex's win rates
(all picks; aramhex has no per-pick split, and its letters are derived
locally), while builds stay ARAMKit's:

```bash
python3 overlay/scripts/aramhex_local_rates.py --repo ~/Desktop/wasfun.lol
cd overlay && npx tauri build --features aramhex-test
```

Diagnostics then read `rates: aramhex (local test, CC BY-NC) 26.21 …`. A build
without `--features aramhex-test` never reads the file.

## Upgrading from a Mayhem Oracle build

The installer and install folder are now named wasfun.lol, so a new install may
sit beside the old one — uninstall the old "Mayhem Oracle" entry. Saved
consent/collector state is kept because the app identifier is unchanged.

## Recommended IDE Setup

- [VS Code](https://code.visualstudio.com/) + [Tauri](https://marketplace.visualstudio.com/items?itemName=tauri-apps.tauri-vscode) + [rust-analyzer](https://marketplace.visualstudio.com/items?itemName=rust-lang.rust-analyzer)
