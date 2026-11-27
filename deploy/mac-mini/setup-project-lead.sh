#!/bin/bash
# Install / update the project lead on the Mac mini, as the logged-in user (no sudo).
# Safe to re-run. What it does on each check: deploy/mac-mini/project-lead.sh.
#
#   bash deploy/mac-mini/setup-project-lead.sh             install + load (checks every 30 min)
#   bash deploy/mac-mini/setup-project-lead.sh --api-key   store the Anthropic API key runs bill to (the default login)
#   bash deploy/mac-mini/setup-project-lead.sh --token     store a Claude Code token, for LEAD_AUTH=subscription
#                                                          (reuses the creator watcher's if it has one)
#   bash deploy/mac-mini/setup-project-lead.sh --dry-run   one check that reads GitHub, calls no model
#   bash deploy/mac-mini/setup-project-lead.sh --probe     the red team's checks, run as the lead's account
#   bash deploy/mac-mini/setup-project-lead.sh --uninstall unload the agent (keeps the clone and runs)
#
# Needs: git and gh logged in to the repo, Homebrew python3, Claude Code, and the lead's own
# macOS account (once, with sudo: deploy/mac-mini/setup-lead-user.sh).
set -euo pipefail

H=${WASFUN_LEAD_HOME:-$HOME/.wasfun-lead}
LABEL=lol.wasfun.lead
PLIST=$HOME/Library/LaunchAgents/$LABEL.plist
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
SRC=$(cd "$HERE/../.." && pwd)
mkdir -p "$H/log" "$H/bin"; chmod 700 "$H"

case "${1:-}" in
  --token)
    umask 077
    if [ -s "$HOME/.wasfun-creators/claude-token" ] && [ "${2:-}" != "--new" ]; then
      cp "$HOME/.wasfun-creators/claude-token" "$H/claude-token"
      echo "reused the creator watcher's token (pass --token --new to paste another)"
    else
      printf 'Paste the token from `claude setup-token` (input hidden): '
      read -rs TOKEN; echo
      [ -n "$TOKEN" ] || { echo "empty token, nothing saved" >&2; exit 1; }
      printf '%s' "$TOKEN" > "$H/claude-token"
    fi
    chmod 600 "$H/claude-token"
    CLAUDE_CODE_OAUTH_TOKEN=$(cat "$H/claude-token") claude auth status | grep -Eq 'loggedIn"?: *true' \
      && echo "saved; Claude Code login works for the lead" || echo "saved, but claude auth status does not show loggedIn" >&2
    exit 0 ;;
  --api-key)
    umask 077
    printf 'Paste the Anthropic API key (input hidden): '
    read -rs KEY; echo
    KEY=$(printf '%s' "$KEY" | tr -d '[:space:]')  # a pasted space or newline makes a 401
    [ -n "$KEY" ] || { echo "empty key, nothing saved" >&2; exit 1; }
    case "$KEY" in
      sk-ant-*) [ "${#KEY}" -ge 80 ] || { echo "only ${#KEY} characters: the list shows a shortened key; copy the full one when it is created" >&2; exit 1; } ;;
      *) echo "does not start with sk-ant-, nothing saved" >&2; exit 1 ;;
    esac
    printf '%s' "$KEY" > "$H/anthropic-key"; chmod 600 "$H/anthropic-key"
    echo "saved; runs bill this key, at most \$2 a run and \$40 a month (LEAD_MAX_USD, LEAD_MONTH_USD in $PLIST)"
    exit 0 ;;
  --probe)
    # a process of this account with a marker in its environment: the lead must not see it
    m=$(openssl rand -hex 8)  # (tr | head under pipefail exits 141)
    WASFUN_PROBE=$m sleep 300 &
    sp=$!
    rc=0
    sudo -n -u wasfunlead /opt/wasfunlead/bin/lead-run.sh probe "$m" "$sp" || rc=$?
    kill "$sp" 2>/dev/null || true
    exit "$rc" ;;
  --uninstall)
    launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
    rm -f "$PLIST"; echo "unloaded $LABEL (clone and runs kept in $H)"; exit 0 ;;
esac

if [ ! -d "$H/repo/.git" ]; then
  git clone -q "$(git -C "$SRC" remote get-url origin)" "$H/repo"
fi
cp "$HERE/project-lead.sh" "$H/bin/project-lead.sh"

# the lead issue: reports go there, and Jason's comments there are the next run's instructions
if [ ! -s "$H/issue" ]; then
  cd "$H/repo"
  gh label create project-lead --color 0E8A16 --description "Reports from the headless project lead" 2>/dev/null || true
  n=$(gh issue list --label project-lead --state open --json number -q '.[0].number')
  if [ -z "$n" ]; then
    url=$(gh issue create --label project-lead --title "Project lead（Mini 上的無頭主管）" --body \
"The headless project lead on the Mac mini posts one report here per run.

Comment here to instruct it: plain text is an instruction for the next run (a new instruction starts a run at the next check, within 30 minutes). \`/lead pause\` stops all runs, \`/lead resume\` restarts them, \`/lead run\` starts one at the next check.

It works only on \`claude/lead-*\` branches and opens draft PRs. It never merges, marks a PR ready, pushes main, or touches production; Jason does those.")
    n=${url##*/}
  fi
  echo "$n" > "$H/issue"
fi

if [ "${1:-}" = "--dry-run" ]; then
  LEAD_DRY_RUN=1 bash "$H/bin/project-lead.sh"; exit 0
fi

launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array><string>/bin/bash</string><string>$H/bin/project-lead.sh</string></array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>WASFUN_LEAD_HOME</key><string>$H</string>
    <key>LEAD_AUTH</key><string>api</string>
    <key>LEAD_MAX_USD</key><string>2</string>
    <key>LEAD_MONTH_USD</key><string>40</string>
    <key>LEAD_EVERY_H</key><string>24</string>
  </dict>
  <key>StartInterval</key><integer>1800</integer>
  <key>RunAtLoad</key><false/>
  <key>ProcessType</key><string>Background</string>
  <key>LowPriorityIO</key><true/>
  <key>StandardOutPath</key><string>$H/log/lead.log</string>
  <key>StandardErrorPath</key><string>$H/log/lead.log</string>
</dict>
</plist>
EOF
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "loaded $LABEL; lead issue #$(cat "$H/issue"); log: $H/log/lead.log"
echo "run now: launchctl kickstart gui/$(id -u)/$LABEL"
