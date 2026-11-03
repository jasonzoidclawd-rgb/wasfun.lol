#!/usr/bin/env bash
# Checks that a built wasfun.app is signed so macOS keeps its Screen Recording
# grant across builds: the signature verifies, and its designated requirement
# names the bundle identifier and the certificate (SHA-1 given), not a cdhash,
# which would tie the grant to this one build.
#
# Usage: check-mac-signature.sh <path/to/app.app> <certificate SHA-1>
set -euo pipefail

app="$1"
sha1="$(printf '%s' "$2" | tr '[:upper:]' '[:lower:]')"
identifier="$(/usr/libexec/PlistBuddy -c "Print :CFBundleIdentifier" "$app/Contents/Info.plist")"

fail() { echo "::error title=macOS signature::$*"; exit 1; }

codesign --verify --deep --strict --verbose=2 "$app" || fail "$app does not verify"
codesign -dv --verbose=2 "$app" 2>&1 | grep -E "^(Identifier|Authority|Signature|TeamIdentifier|CDHash)=" || true
requirement="$(codesign -d -r- "$app" 2>&1 | grep "designated =>" || true)"
echo "$requirement"
case "$requirement" in
  *cdhash*) fail "designated requirement is a cdhash (ad hoc); Screen Recording would be lost on the next build" ;;
esac
printf '%s' "$requirement" | grep -qF "identifier \"$identifier\"" \
  || fail "designated requirement does not name $identifier"
printf '%s' "$requirement" | tr '[:upper:]' '[:lower:]' | grep -qF "$sha1" \
  || fail "designated requirement does not name certificate $sha1"
echo "Signed with certificate $sha1; Screen Recording grants carry over to later builds."
