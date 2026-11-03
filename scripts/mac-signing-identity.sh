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
# Run by scripts/mac-sign-app.sh as the `ci` user. The first run creates the
# identity in $WASFUN_SIGNING_DIR (default ~/.wasfun-signing): a 20-year
# self-signed certificate with the code-signing usage, as cert.pem and as
# identity.p12 with a random password. It also installs rcodesign
# (apple-codesign, pinned) once: Apple's codesign only signs with identities
# the system trusts, and trusting a certificate needs an admin prompt, while
# rcodesign signs with the .p12 directly. Prints the certificate's SHA-1.
#
# Keep a copy of the folder: a lost identity means a new certificate, and Mac
# players allow Screen Recording once more. docs/operations/macos-signing.md.
set -euo pipefail

dir="${WASFUN_SIGNING_DIR:-$HOME/.wasfun-signing}"
name="wasfun.lol code signing"
openssl=/usr/bin/openssl
rcodesign_version="0.29.0"
rcodesign_root="$HOME/.local/apple-codesign-$rcodesign_version"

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
  # SHA-1/3DES, which LibreSSL writes anyway and rcodesign can read.
  "$openssl" pkcs12 -export -keypbe PBE-SHA1-3DES -certpbe PBE-SHA1-3DES -macalg sha1 -inkey "$dir/key.pem" -in "$dir/cert.pem" -name "$name" \
    -passout "pass:$password" -out "$dir/identity.p12"
  rm -f "$dir/key.pem"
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

if [ ! -x "$rcodesign_root/bin/rcodesign" ]; then
  say "installing rcodesign $rcodesign_version (once, a few minutes)"
  cargo install --locked --no-default-features apple-codesign --version "$rcodesign_version" \
    --root "$rcodesign_root" >&2
fi

sha1="$("$openssl" x509 -in "$dir/cert.pem" -noout -fingerprint -sha1 | cut -d= -f2 | tr -d ':')"
[[ "$sha1" =~ ^[0-9A-F]{40}$ ]] || { say "could not read the certificate's SHA-1"; exit 1; }
say "signing with certificate SHA-1 $sha1"
echo "$sha1"
