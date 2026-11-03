#!/usr/bin/env bash
# Signs a built wasfun.app with wasfun's own certificate (see
# mac-signing-identity.sh for why), replacing the ad hoc signature tauri build
# gave it, then checks the result. With --updater it also rebuilds the
# updater archive (<app>.tar.gz) from the signed app and signs that archive
# for the in-app updater (needs TAURI_SIGNING_PRIVATE_KEY[_PASSWORD]).
#
# Signed with rcodesign from the .p12, hardened runtime as tauri build sets
# it, no timestamp (no network; nothing here is notarized). The designated
# requirement it derives is `identifier "<bundle id>" and certificate root =
# H"<SHA-1>"`, the same for every build.
#
# Usage: mac-sign-app.sh <path/to/wasfun.lol.app> [--updater]
set -euo pipefail

app="${1:?usage: mac-sign-app.sh <app> [--updater]}"
updater="${2:-}"
here="$(cd "$(dirname "$0")" && pwd)"
dir="${WASFUN_SIGNING_DIR:-$HOME/.wasfun-signing}"

sha1="$(bash "$here/mac-signing-identity.sh")"
rcodesign="$(ls -d "$HOME"/.local/apple-codesign-*/bin/rcodesign | tail -n 1)"
"$rcodesign" sign \
  --p12-file "$dir/identity.p12" --p12-password-file "$dir/password" \
  --code-signature-flags runtime --timestamp-url none \
  "$app"
bash "$here/check-mac-signature.sh" "$app" "$sha1"
if [ -n "${GITHUB_ENV:-}" ]; then
  echo "MAC_SIGNING_SHA1=$sha1" >> "$GITHUB_ENV"
fi

if [ "$updater" = "--updater" ]; then
  out="$(cd "$(dirname "$app")" && pwd)"
  base="$(basename "$app")"
  # Same layout tauri build writes: the .app folder at the archive's root.
  # COPYFILE_DISABLE keeps macOS from adding ._ metadata files.
  rm -f "$out/$base.tar.gz" "$out/$base.tar.gz.sig"
  COPYFILE_DISABLE=1 tar -czf "$out/$base.tar.gz" -C "$out" "$base"
  (cd "$here/../overlay" && npx tauri signer sign "$out/$base.tar.gz")
  [ -s "$out/$base.tar.gz.sig" ] || { echo "::error title=macOS signing::no updater signature for $base.tar.gz"; exit 1; }
fi
