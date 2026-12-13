# macOS signing and notarization (wasfun.app for Mac)

The local default, PR builds and releases differ. Verify the target
artifact against `.github/workflows/overlay-builds.yml` and the “Build
signed macOS update” and “Check macOS app” steps in
`.github/workflows/release-overlay.yml`.

## Which build does the player have?

| Build | Signature and checks |
| --- | --- |
| Local Tauri | Ad hoc by default (`signingIdentity: "-"`). Screen Recording permission is tied to that build. |
| Overlay Builds | The Mini signs with wasfun's own certificate and checks the signature. |
| Release Overlay | With no Apple settings the Mini uses wasfun's certificate. With all six, the workflow requires Developer ID and notarization. Incomplete configuration fails the release. |

Check the workflow log for the version being distributed before describing
installation prompts or updating `overlay.downloadMacGatekeeper`. A stable
Screen Recording grant alone cannot establish notarization.

## Screen Recording across builds (2026-11-03)

macOS keeps the Screen Recording grant with the app's designated requirement.
An ad hoc signature's requirement is the build's own cdhash, so every new
build (each update, each PR test build) lost the grant while System Settings
kept showing the old switch on, and macOS asked on every launch.

Without the Developer ID secrets, every Mac build (Release Overlay and the PR
test builds of Overlay Builds) is now signed with wasfun's own self-signed
certificate. `scripts/mac-signing-identity.sh` creates it on the Mac mini the
first time, as the `ci` user, in `/Users/ci/.wasfun-signing/` (certificate,
`.p12` and its random password), and reuses it on every later run.
`scripts/mac-sign-app.sh` re-signs the built app with it after `tauri build`
using rcodesign (apple-codesign 0.29.0, installed once into
`/Users/ci/.local/`): Apple's `codesign` refuses an untrusted self-signed
identity ("could not be found in the keychain"), and trusting it would need an
admin prompt on the Mini. For releases it then rebuilds and re-signs the
updater archive. The requirement reads `identifier "<bundle id>" and
certificate root = H"<SHA-1>"` (bundle id: `identifier` in
`overlay/src-tauri/tauri.conf.json`), the same for every build, so one grant
lasts. `scripts/check-mac-signature.sh` fails the
build if a requirement is ever a cdhash again. It costs nothing and changes
nothing for Gatekeeper: a fresh download still needs Open Anyway.

- Back up `/Users/ci/.wasfun-signing/` (for example
  `sudo ditto /Users/ci/.wasfun-signing ~/Documents/wasfun-signing-backup`).
  If it is lost, the next build makes a new certificate and Mac players
  allow Screen Recording once more.
- The first self-signed build replaces ad hoc ones, so players allow Screen
  Recording one last time. The app helps: when a build starts without the
  permission, it clears its own stale entry once (`tccutil reset ScreenCapture
  <bundle id>`, `overlay/src-tauri/src/screen_recording.rs`)
  before macOS asks, so the switch in System Settings starts off instead of
  showing on while not working.
- Local builds (`npx tauri build` on a laptop) stay ad hoc
  (`tauri.conf.json` `signingIdentity: "-"`) and do not share the grant.

A Developer ID signature fixes Gatekeeper too; switching to it changes the
certificate, so players allow Screen Recording once more at that point.

## What the release does

With all six repository secrets below, Release Overlay exports them to
`tauri build`, which signs with the Developer ID (hardened runtime), sends the
app to Apple's notary service, waits, and staples the ticket. The updater
archive and the download zip are made from the stapled app. "Check macOS app"
then requires `codesign --verify`, `spctl` reporting "Notarized Developer ID",
and `stapler validate`. With none of them, the release is signed with
wasfun's own certificate (above), not notarized, and logs a warning. With some
of them, it fails. Overlay Builds (PR checks) always uses wasfun's own
certificate. Nothing about either certificate is in the repo.

## Owner steps

Costs US$99 a year (Apple shows the local price). Everything is on Jason's own
Mac and accounts; the secrets go only into GitHub.

1. **Enroll.** developer.apple.com/programs/enroll, as an individual, with
   the Apple Account (two-factor on). The Apple Developer app on an iPhone or
   Mac does the identity check fastest. Approval can take up to two days.
2. **Make the certificate** on the Mac, signed in as Jason:
   1. Keychain Access → menu Keychain Access › Certificate Assistant ›
      Request a Certificate From a Certificate Authority. Email = the Apple
      Account, "Saved to disk". Save the `.certSigningRequest`.
   2. developer.apple.com/account/resources/certificates → + →
      **Developer ID Application** (G2 Sub-CA) → upload the request →
      download the `.cer` and double-click it.
3. **Export it.** Keychain Access → login → My Certificates → right-click
   "Developer ID Application: … (TEAMID)" → Export → `.p12`, set a password.
4. **Collect the six values** in Terminal and the browser:
   - `APPLE_CERTIFICATE`: `base64 -i ~/Desktop/Certificates.p12 | pbcopy`, paste.
   - `APPLE_CERTIFICATE_PASSWORD`: the export password.
   - `APPLE_SIGNING_IDENTITY`: `security find-identity -v -p codesigning`,
     the quoted text, e.g. `Developer ID Application: Your Name (AB12CD34EF)`.
   - `APPLE_TEAM_ID`: the 10 characters in the brackets (also under
     developer.apple.com/account → Membership details).
   - `APPLE_ID`: the Apple Account email.
   - `APPLE_PASSWORD`: account.apple.com → Sign-In and Security →
     App-Specific Passwords → + (label "wasfun notarize"). Not the account
     password.
5. **Store them.** github.com/jasonzoidclawd-rgb/wasfun.lol → Settings →
   Secrets and variables → Actions → New repository secret, once per name.
6. **Release.** Actions → Release Overlay → Run workflow on `main`. The log
   says "Signing with Developer ID, then notarizing". Notarization usually
   takes a few minutes.
7. Keep the `.p12` and its password in a password manager, then delete the
   copy on the Desktop.

After the first signed release, Mac players allow Screen Recording once more
(the signer changed); after that the grant survives updates.

## Not verified yet

- No Developer ID build has run on the Mac mini runner. Tauri makes a
  temporary keychain for the certificate; if `codesign` stalls there, the
  runner's `ci` user may need a logged-in session.
- The certificate expires after five years; the app-specific password stops
  working if the Apple Account password changes.
