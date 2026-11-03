#!/usr/bin/env bash
# Signs a built wasfun.app with wasfun's own certificate (see
# mac-signing-identity.sh for why), replacing the ad hoc signature tauri build
# gave it, then checks the result. With --updater it also rebuilds the
# updater archive (<app>.tar.gz) from the signed app and signs that archive
# for the in-app updater (needs TAURI_SIGNING_PRIVATE_KEY[_PASSWORD]).
#
# The keychain is passed to codesign by path: a LaunchDaemon runner has no
# usable keychain search list, so `tauri build` cannot find the identity.
#
# Usage: mac-sign-app.sh <path/to/wasfun.lol.app> [--updater]
set -euo pipefail

app="${1:?usage: mac-sign-app.sh <app> [--updater]}"
updater="${2:-}"
here="$(cd "$(dirname "$0")" && pwd)"
keychain="${WASFUN_SIGNING_DIR:-$HOME/.wasfun-signing}/wasfun-signing.keychain-db"

sha1="$(bash "$here/mac-signing-identity.sh")"
codesign --force --options runtime --keychain "$keychain" --sign "$sha1" "$app"
bash "$here/check-mac-signature.sh" "$app" "$sha1"
[ -n "${GITHUB_ENV:-}" ] && echo "MAC_SIGNING_SHA1=$sha1" >> "$GITHUB_ENV"

if [ "$updater" = "--updater" ]; then
  dir="$(cd "$(dirname "$app")" && pwd)"
  base="$(basename "$app")"
  # Same layout tauri build writes: the .app folder at the archive's root.
  # COPYFILE_DISABLE keeps macOS from adding ._ metadata files.
  rm -f "$dir/$base.tar.gz" "$dir/$base.tar.gz.sig"
  COPYFILE_DISABLE=1 tar -czf "$dir/$base.tar.gz" -C "$dir" "$base"
  (cd "$here/../overlay" && npx tauri signer sign "$dir/$base.tar.gz")
  [ -s "$dir/$base.tar.gz.sig" ] || { echo "::error title=macOS signing::no updater signature for $base.tar.gz"; exit 1; }
fi
