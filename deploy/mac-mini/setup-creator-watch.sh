#!/bin/bash
# Install / update the creator watcher on the Mac mini, as the logged-in user (no sudo).
# Safe to re-run.
#
#   bash deploy/mac-mini/setup-creator-watch.sh            install + load (every 30 minutes)
#   bash deploy/mac-mini/setup-creator-watch.sh --token     store the Claude Code token for headless runs
#   bash deploy/mac-mini/setup-creator-watch.sh --uninstall unload the agent (keeps the data)
#
# Needs: Homebrew python3 (>=3.10), ffmpeg, deno (yt-dlp's YouTube challenge solver),
# git access to the repo, Claude Code logged in, optionally gh for the draft PR.
set -euo pipefail

H=${WASFUN_CREATORS_HOME:-$HOME/.wasfun-creators}
LABEL=lol.wasfun.creators
PLIST=$HOME/Library/LaunchAgents/$LABEL.plist
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
SRC=$(cd "$HERE/../.." && pwd)

if [ "${1:-}" = "--token" ]; then
  # Run `claude setup-token` first (it opens the browser and prints a token), then paste it here.
  mkdir -p "$H"; umask 077
  printf 'Paste the token from `claude setup-token` (input hidden): '
  read -rs TOKEN; echo
  [ -n "$TOKEN" ] || { echo "empty token, nothing saved" >&2; exit 1; }
  printf '%s' "$TOKEN" > "$H/claude-token"; chmod 600 "$H/claude-token"
  CLAUDE_CODE_OAUTH_TOKEN=$TOKEN claude auth status | grep -Eq 'loggedIn"?: *true' \
    && echo "saved; Claude Code login works for the watcher" || echo "saved, but claude auth status does not show loggedIn" >&2
  exit 0
fi

launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
if [ "${1:-}" = "--uninstall" ]; then
  rm -f "$PLIST"; echo "unloaded $LABEL (data kept in $H)"; exit 0
fi

mkdir -p "$H/log"
PY=$(ls /opt/homebrew/bin/python3.1[0-9] 2>/dev/null | sort -V | tail -1)
[ -x "$H/venv/bin/python3" ] || "${PY:?need Homebrew python3.10+}" -m venv "$H/venv"
"$H/venv/bin/pip" install -q --upgrade "yt-dlp[default]" ocrmac

if [ ! -d "$H/repo/.git" ]; then
  git clone -q "$(git -C "$SRC" remote get-url origin)" "$H/repo"
fi

mkdir -p "$H/bin"
cp "$HERE/creator-watch.sh" "$H/bin/creator-watch.sh"

cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array><string>/bin/bash</string><string>$H/bin/creator-watch.sh</string></array>
  <key>EnvironmentVariables</key>
  <dict><key>WASFUN_CREATORS_HOME</key><string>$H</string></dict>
  <key>StartInterval</key><integer>1800</integer>
  <key>RunAtLoad</key><false/>
  <key>ProcessType</key><string>Background</string>
  <key>LowPriorityIO</key><true/>
  <key>StandardOutPath</key><string>$H/log/watch.log</string>
  <key>StandardErrorPath</key><string>$H/log/watch.log</string>
</dict>
</plist>
EOF
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "loaded $LABEL; run now: launchctl kickstart gui/$(id -u)/$LABEL ; log: $H/log/watch.log"
