#!/usr/bin/env bash
# wasfun.app's own code-signing identity on the Mac mini CI runner.
#
# Why: macOS keeps the Screen Recording grant with the app's code signature.
# An ad hoc signature is the build's own hash, so every new build (each update,
# each test build) loses the grant, and System Settings keeps showing the old
# switch on while macOS asks again on every launch. Signed with one stable
# certificate, the grant names "this identifier, signed by this certificate"
# and survives every later build. The certificate is self-signed and free: it
# changes nothing for Gatekeeper (still "Open Anyway" for a fresh download;
# only an Apple Developer ID and notarization fix that).
#
# Run by the overlay workflows as the `ci` user. The first run creates the
# identity in $WASFUN_SIGNING_DIR (default ~/.wasfun-signing): a 20-year
# self-signed certificate with the code-signing usage, its key in a keychain of
# its own with a random password. Every run unlocks that keychain, puts it on
# the user's keychain search list (where `tauri build` -> codesign looks),
# proves codesign can sign with it, and prints the certificate's SHA-1, which
# the caller passes to `tauri build` as APPLE_SIGNING_IDENTITY.
#
# Keep a copy of the folder: a lost identity means a new certificate, and Mac
# players allow Screen Recording once more. docs/operations/macos-signing.md.
set -euo pipefail

dir="${WASFUN_SIGNING_DIR:-$HOME/.wasfun-signing}"
keychain="$dir/wasfun-signing.keychain-db"
name="wasfun.lol code signing"
openssl=/usr/bin/openssl

say() { echo "mac-signing-identity: $*" >&2; }

create_identity() {
  umask 077
  local password
  password="$("$openssl" rand -hex 24)"
  printf '%s' "$password" > "$dir/password"
  cat > "$dir/cert.cnf" <<EOF
[req]
distinguished_name = dn
x509_extensions = ext
prompt = no
[dn]
CN = $name
O = wasfun.lol
[ext]
basicConstraints = critical, CA:false
keyUsage = critical, digitalSignature
extendedKeyUsage = critical, codeSigning
subjectKeyIdentifier = hash
EOF
  "$openssl" req -x509 -newkey rsa:2048 -nodes -sha256 -days 7300 \
    -config "$dir/cert.cnf" -keyout "$dir/key.pem" -out "$dir/cert.pem" 2>/dev/null
  # /usr/bin/openssl is LibreSSL, whose .p12 `security import` reads.
  "$openssl" pkcs12 -export -inkey "$dir/key.pem" -in "$dir/cert.pem" -name "$name" \
    -passout "pass:$password" -out "$dir/identity.p12"
  rm -f "$dir/key.pem"
  security create-keychain -p "$password" "$keychain"
  security set-keychain-settings "$keychain"
  security unlock-keychain -p "$password" "$keychain"
  security import "$dir/identity.p12" -k "$keychain" -P "$password" -T /usr/bin/codesign >/dev/null
  security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$password" "$keychain" >/dev/null
  touch "$dir/ready"
  say "created a new identity in $dir"
}

# Two runners can start at once: whoever creates the folder makes the
# identity, the other waits for it.
if mkdir -m 700 "$dir" 2>/dev/null; then
  create_identity || { say "creating the identity failed"; rm -rf "$dir"; exit 1; }
else
  for _ in $(seq 1 60); do
    [ -f "$dir/ready" ] && break
    sleep 1
  done
  [ -f "$dir/ready" ] || { say "$dir exists but holds no finished identity; remove it to make a new one"; exit 1; }
fi

security unlock-keychain -p "$(cat "$dir/password")" "$keychain"

# Add the keychain to the user's search list once, keeping what is there.
listed=()
while IFS= read -r line; do
  line="${line#"${line%%[![:space:]]*}"}"
  line="${line#\"}"
  line="${line%\"}"
  [ -n "$line" ] && listed+=("$line")
done < <(security list-keychains -d user)
if ! printf '%s\n' "${listed[@]+"${listed[@]}"}" | grep -qF "$keychain"; then
  security list-keychains -d user -s "${listed[@]+"${listed[@]}"}" "$keychain"
fi

sha1="$("$openssl" x509 -in "$dir/cert.pem" -noout -fingerprint -sha1 | cut -d= -f2 | tr -d ':')"
[[ "$sha1" =~ ^[0-9A-F]{40}$ ]] || { say "could not read the certificate's SHA-1"; exit 1; }

# Sign a throwaway copy of a tiny binary the way tauri build will (identity by
# hash, found through the search list), so a keychain problem fails here with
# a clear message instead of halfway through the build.
probe="$(mktemp -d "${TMPDIR:-/tmp}/wasfun-sign-probe.XXXXXX")"
cp /usr/bin/true "$probe/probe"
if ! codesign --force --sign "$sha1" "$probe/probe" 2> "$probe/err"; then
  say "codesign cannot use the identity: $(cat "$probe/err")"
  rm -rf "$probe"
  exit 1
fi
rm -rf "$probe"

say "signing with certificate SHA-1 $sha1"
echo "$sha1"
