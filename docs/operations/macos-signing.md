# macOS signing and notarization (wasfun.app for Mac)

Dated 2026-10-30. Verify against `.github/workflows/release-overlay.yml`
("Build signed macOS update", "Check macOS app") before trusting this page.

## Why

The Mac app is signed ad hoc (`tauri.conf.json` `signingIdentity: "-"`) and
not notarized. On macOS 15 a downloaded copy opens a dialog, "Apple could not
verify wasfun.lol is free of malware", with only Done and Move to Trash; the
right-click → Open way around it is gone. The player must go to System
Settings › Privacy & Security and choose Open Anyway (about an hour after the
first try). The download page says so under the Mac button
(`overlay.downloadMacGatekeeper`). Copies the in-app updater installs are not
quarantined, so they open without the dialog.

Ad hoc signing also ties the Screen Recording grant to one exact build, so
every update asks for it again. A Developer ID signature fixes both.

## What the release does

With all six repository secrets below, Release Overlay exports them to
`tauri build`, which signs with the Developer ID (hardened runtime), sends the
app to Apple's notary service, waits, and staples the ticket. The updater
archive and the download zip are made from the stapled app. "Check macOS app"
then requires `codesign --verify`, `spctl` reporting "Notarized Developer ID",
and `stapler validate`. With none of them, the release stays ad hoc and logs a
warning. With some of them, it fails. Overlay Builds (PR checks) always stays
ad hoc. Nothing about the certificate is in the repo.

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
