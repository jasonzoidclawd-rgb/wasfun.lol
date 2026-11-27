#!/bin/bash
# Install / update the workflow trigger on the Mac mini, as the logged-in user (no sudo).
# Safe to re-run.
#
#   bash deploy/mac-mini/setup-trigger-workflows.sh              install + load (every 30 minutes)
#   bash deploy/mac-mini/setup-trigger-workflows.sh --uninstall  unload the agent
#
# Needs: gh logged in on this Mac with a token that can run workflows (gh auth status).
set -euo pipefail

LABEL=lol.wasfun.trigger
H=${WASFUN_TRIGGER_HOME:-$HOME/.wasfun-trigger}
PLIST=$HOME/Library/LaunchAgents/$LABEL.plist
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)

launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
if [ "${1:-}" = "--uninstall" ]; then
  rm -f "$PLIST"; echo "unloaded $LABEL (log kept in $H)"; exit 0
fi

export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
gh auth status >/dev/null 2>&1 || { echo "gh is not logged in on this Mac; run gh auth login first" >&2; exit 1; }

mkdir -p "$H/log" "$H/bin"
# launchd runs the copy, so a later checkout of another branch cannot change it.
cp "$HERE/trigger-workflows.sh" "$H/bin/trigger-workflows.sh"

cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array><string>/bin/bash</string><string>$H/bin/trigger-workflows.sh</string></array>
  <key>StartInterval</key><integer>1800</integer>
  <key>RunAtLoad</key><true/>
  <key>ProcessType</key><string>Background</string>
  <key>LowPriorityIO</key><true/>
  <key>StandardOutPath</key><string>$H/log/trigger.log</string>
  <key>StandardErrorPath</key><string>$H/log/trigger.log</string>
</dict>
</plist>
EOF
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "loaded $LABEL (first run now); log: $H/log/trigger.log"
