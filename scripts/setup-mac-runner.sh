#!/usr/bin/env bash
# One-time setup of the Mac mini CI runner (docs/operations/mac-ci-runner.md).
#
# Run from the owner's own admin account in Terminal; it asks for the macOS
# password (sudo) and, if gh is not signed in yet, opens a GitHub sign-in.
# It creates a standard user `ci` with a random password nobody needs, installs
# the GitHub Actions runner in /Users/ci/actions-runner with the label
# wasfun-ci, and starts it at boot as a LaunchDaemon owned by `ci`, so jobs
# never run as the owner and cannot read his home folder.
#
# Safe to run again: each step skips what is already done.
#
# More runners on the same Mac: RUNNER_NUMBER=2 bash setup-mac-runner.sh adds
# runner mac-mini-ci-2 in /Users/ci/actions-runner-2 with its own service
# (lol.wasfun.ci-runner-2), same user and label, so two jobs run at once. It
# never touches runner 1, which keeps its original names.
set -euo pipefail

REPO="jasonzoidclawd-rgb/wasfun.lol"
CI_USER="ci"
CI_HOME="/Users/$CI_USER"
N="${RUNNER_NUMBER:-1}"
[[ "$N" =~ ^[1-9]$ ]] || { echo "RUNNER_NUMBER must be 1-9" >&2; exit 1; }
if [[ "$N" == 1 ]]; then SUFFIX=""; else SUFFIX="-$N"; fi
RUNNER_DIR="$CI_HOME/actions-runner$SUFFIX"
RUNNER_NAME="mac-mini-ci$SUFFIX"
LABEL="lol.wasfun.ci-runner$SUFFIX"
PLIST="/Library/LaunchDaemons/$LABEL.plist"
TOOLCACHE="/Users/runner/hostedtoolcache"

say() { printf '\n==> %s\n' "$*"; }
die() { printf '\nERROR: %s\n' "$*" >&2; exit 1; }

[[ "$(uname -s)" == "Darwin" ]] || die "run this on the Mac mini"
[[ "$(uname -m)" == "arm64" ]] || die "expected an Apple silicon Mac (arm64)"
[[ "$(id -u)" != "0" ]] || die "run it as yourself, not with sudo; it asks for the password when needed"

say "Asking for your Mac password once (sudo)"
sudo -v
# keep sudo's ticket fresh until this script ends, so it never asks again
while kill -0 "$$" 2>/dev/null; do sudo -n true 2>/dev/null; sleep 30; done &

# commands run as `ci` must not start inside the owner's home, which `ci` cannot read
cd /

say "Checking tools"
command -v brew >/dev/null || die "Homebrew is missing: install it from https://brew.sh first"
xcode-select -p >/dev/null 2>&1 || die "git is missing: run 'xcode-select --install' first"
command -v gh >/dev/null || brew install --no-upgrade gh
# the model-signing tests need OpenSSL 3 for Ed25519; macOS ships LibreSSL
brew list openssl@3 >/dev/null 2>&1 || brew install --no-upgrade openssl@3
BREW_BIN="$(brew --prefix)/bin"
OPENSSL_BIN="$(brew --prefix openssl@3)/bin"

if ! gh auth status >/dev/null 2>&1; then
  say "Sign in to GitHub as jasonzoidclawd-rgb"
  gh auth login --hostname github.com --git-protocol https --web
fi

say "Keeping the Mac awake (the display may still sleep)"
sudo pmset -a sleep 0 disksleep 0

if id "$CI_USER" >/dev/null 2>&1; then
  say "User '$CI_USER' already exists"
else
  say "Creating standard user '$CI_USER' (hidden from the login screen)"
  sudo sysadminctl -addUser "$CI_USER" -fullName "wasfun CI" -home "$CI_HOME" \
    -password "$(openssl rand -base64 24)"
  sudo dscl . create "/Users/$CI_USER" IsHidden 1
fi
sudo createhomedir -c -u "$CI_USER" >/dev/null
sudo chmod 700 "$CI_HOME"
id "$CI_USER" | grep -q '(admin)' && die "'$CI_USER' is an admin; make it a Standard user first"

say "Preparing the Python tool cache that actions/setup-python expects"
sudo mkdir -p "$TOOLCACHE"
sudo chown -R "$CI_USER":staff /Users/runner

# actions/setup-python installs a missing Python with `sudo installer`, which
# `ci` cannot run. So put each Python the workflows ask for into the tool cache
# now, as self-contained builds owned by `ci`; jobs then find them and never
# need sudo.
pbs_tag=""
for minor in 3.11 3.12; do
  if [[ -n "$(sudo find "$TOOLCACHE/Python" -maxdepth 2 -name arm64.complete -path "*/$minor.*" 2>/dev/null)" ]]; then
    say "Python $minor already in the tool cache"
    continue
  fi
  say "Installing Python $minor into the tool cache"
  if [[ -z "$pbs_tag" ]]; then
    pbs_tag="$(gh api repos/astral-sh/python-build-standalone/releases/latest --jq .tag_name)"
    pbs_sums="$(curl -fsSL "https://github.com/astral-sh/python-build-standalone/releases/download/$pbs_tag/SHA256SUMS")"
  fi
  line="$(grep -E "^[0-9a-f]{64} +cpython-${minor}\.[0-9]+\+${pbs_tag}-aarch64-apple-darwin-install_only\.tar\.gz$" <<<"$pbs_sums")"
  [[ -n "$line" ]] || die "no Python $minor build found in python-build-standalone $pbs_tag"
  expected="${line%% *}"
  pyball="${line##* }"
  full="${pyball#cpython-}"; full="${full%%+*}"
  tmp="$(mktemp -d /tmp/wasfun-python.XXXXXX)"
  chmod 755 "$tmp"
  curl -fsSL -o "$tmp/$pyball" "https://github.com/astral-sh/python-build-standalone/releases/download/$pbs_tag/$pyball"
  actual="$(shasum -a 256 "$tmp/$pyball" | cut -d' ' -f1)"
  [[ "$actual" == "$expected" ]] || die "Python download checksum mismatch ($actual vs '$expected')"
  chmod 644 "$tmp/$pyball"
  dest="$TOOLCACHE/Python/$full/arm64"
  sudo rm -rf "$TOOLCACHE/Python/$full"
  sudo -u "$CI_USER" mkdir -p "$dest"
  sudo -u "$CI_USER" tar xzf "$tmp/$pyball" -C "$dest" --strip-components 1
  sudo -u "$CI_USER" "$dest/bin/python" --version
  sudo -u "$CI_USER" touch "$TOOLCACHE/Python/$full/arm64.complete"
  rm -rf "$tmp"
done

if sudo test -x "$RUNNER_DIR/config.sh"; then
  say "Runner already downloaded"
else
  say "Downloading the latest GitHub Actions runner"
  version="$(gh api repos/actions/runner/releases/latest --jq .tag_name | sed 's/^v//')"
  # release notes list "actions-runner-osx-arm64-<v>.tar.gz <sha256>", the hash wrapped in HTML comments
  expected="$(gh api repos/actions/runner/releases/latest --jq .body | sed 's/<!--[^>]*-->//g' \
    | grep -o "actions-runner-osx-arm64-$version\.tar\.gz *[0-9a-f]\{64\}" | awk '{print $NF}' | head -1)"
  tarball="actions-runner-osx-arm64-$version.tar.gz"
  # /tmp, not $TMPDIR: the owner's per-user temp folder is closed to `ci`
  tmp="$(mktemp -d /tmp/wasfun-runner.XXXXXX)"
  chmod 755 "$tmp"
  curl -fsSL -o "$tmp/$tarball" "https://github.com/actions/runner/releases/download/v$version/$tarball"
  actual="$(shasum -a 256 "$tmp/$tarball" | cut -d' ' -f1)"
  [[ -n "$expected" && "$actual" == "$expected" ]] || die "runner download checksum mismatch ($actual vs '$expected')"
  chmod 644 "$tmp/$tarball"
  sudo -u "$CI_USER" mkdir -p "$RUNNER_DIR"
  sudo -u "$CI_USER" tar xzf "$tmp/$tarball" -C "$RUNNER_DIR"
  rm -rf "$tmp"
fi

if sudo test -f "$RUNNER_DIR/.runner"; then
  say "Runner already registered"
else
  say "Registering the runner with GitHub (label wasfun-ci)"
  token="$(gh api -X POST "repos/$REPO/actions/runners/registration-token" --jq .token)"
  sudo -u "$CI_USER" -H env PATH="$BREW_BIN:/usr/bin:/bin:/usr/sbin:/sbin" \
    bash -c 'cd "$1" && ./config.sh --url "https://github.com/$2" --token "$3" --labels wasfun-ci --name "$4" --unattended --replace' \
    _ "$RUNNER_DIR" "$REPO" "$token" "$RUNNER_NAME"
fi

say "Starting the runner at boot as '$CI_USER'"
sudo tee "$PLIST" >/dev/null <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>UserName</key><string>$CI_USER</string>
  <key>WorkingDirectory</key><string>$RUNNER_DIR</string>
  <key>ProgramArguments</key><array><string>$RUNNER_DIR/run.sh</string></array>
  <key>EnvironmentVariables</key><dict>
    <key>PATH</key><string>$OPENSSL_BIN:$BREW_BIN:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
    <key>HOME</key><string>$CI_HOME</string>
    <key>AGENT_TOOLSDIRECTORY</key><string>$TOOLCACHE</string>
    <key>RUNNER_TOOL_CACHE</key><string>$TOOLCACHE</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>$RUNNER_DIR/runner.log</string>
  <key>StandardErrorPath</key><string>$RUNNER_DIR/runner.log</string>
</dict></plist>
PLIST
sudo chown root:wheel "$PLIST"
sudo chmod 644 "$PLIST"
sudo launchctl bootout "system/$LABEL" 2>/dev/null || true
sudo launchctl bootstrap system "$PLIST"

say "Waiting for GitHub to see the runner"
for _ in $(seq 1 20); do
  status="$(gh api "repos/$REPO/actions/runners" --jq '.runners[] | select(.name=="'"$RUNNER_NAME"'") | .status' 2>/dev/null || true)"
  [[ "$status" == "online" ]] && break
  sleep 3
done
if [[ "${status:-}" == "online" ]]; then
  say "Done: runner '$RUNNER_NAME' is online."
else
  die "runner is not online yet; log: sudo tail -50 $RUNNER_DIR/runner.log"
fi
