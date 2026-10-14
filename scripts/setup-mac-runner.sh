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
set -euo pipefail

REPO="jasonzoidclawd-rgb/wasfun.lol"
CI_USER="ci"
CI_HOME="/Users/$CI_USER"
RUNNER_DIR="$CI_HOME/actions-runner"
PLIST="/Library/LaunchDaemons/lol.wasfun.ci-runner.plist"
LABEL="lol.wasfun.ci-runner"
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
BREW_BIN="$(brew --prefix)/bin"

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
    bash -c 'cd "$1" && ./config.sh --url "https://github.com/$2" --token "$3" --labels wasfun-ci --name mac-mini-ci --unattended --replace' \
    _ "$RUNNER_DIR" "$REPO" "$token"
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
    <key>PATH</key><string>$BREW_BIN:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
    <key>HOME</key><string>$CI_HOME</string>
    <key>AGENT_TOOLSDIRECTORY</key><string>$TOOLCACHE</string>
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
  status="$(gh api "repos/$REPO/actions/runners" --jq '.runners[] | select(.name=="mac-mini-ci") | .status' 2>/dev/null || true)"
  [[ "$status" == "online" ]] && break
  sleep 3
done
if [[ "${status:-}" == "online" ]]; then
  say "Done: runner 'mac-mini-ci' is online. You can merge PR #137 now."
else
  die "runner is not online yet; log: sudo tail -50 $RUNNER_DIR/runner.log"
fi
