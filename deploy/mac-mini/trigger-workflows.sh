#!/bin/bash
# Start workflows whose GitHub cron does not fire in time (launchd agent
# lol.wasfun.trigger, every 30 minutes, as the logged-in user whose gh login
# can dispatch workflows). setup-trigger-workflows.sh installs it.
#
# Why: on 2026-11-27 Feedback to Issues ('7,37 * * * *') had 0 scheduled runs in
# 4 h 14 min after it was re-enabled (about 8 expected), and the repository's
# other schedules ran hours late (Update Data's 22:00 UTC run started at
# 03:51-03:52Z on both days; Patch Watch's hourly cron ran 3 times in 24 h). A
# visitor's report would have waited hours before becoming an issue.
#
# Only workflows that are safe to start at any time and cheap when there is
# nothing to do belong here. Update Data and the other long jobs stay on cron.
set -euo pipefail

REPO=${WASFUN_REPO:-jasonzoidclawd-rgb/wasfun.lol}
WORKFLOWS=(feedback-to-issues.yml)
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"
stamp() { date -u +%Y-%m-%dT%H:%M:%SZ; }

command -v gh >/dev/null || { echo "$(stamp) gh not found"; exit 1; }

for workflow in "${WORKFLOWS[@]}"; do
  # One at a time: when the runners are slow, a second dispatch would only queue behind the first.
  busy=0
  for status in queued in_progress; do
    n=$(gh run list -R "$REPO" --workflow "$workflow" --status "$status" --json databaseId --jq length 2>/dev/null || echo error)
    [ "$n" = error ] && { echo "$(stamp) $workflow: could not read runs (gh login?)"; exit 1; }
    busy=$(( busy + n ))
  done
  if [ "$busy" -gt 0 ]; then
    echo "$(stamp) $workflow: a run is already queued or running; skipping"
    continue
  fi
  gh workflow run "$workflow" -R "$REPO" --ref main
  echo "$(stamp) $workflow: started"
done
