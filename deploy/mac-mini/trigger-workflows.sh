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
#
# Each entry is "file:minimum seconds since its last run". BigQuery mirror
# (cron hourly) and Supabase backup (cron daily) had 0 scheduled runs in the
# first 12 h after they merged on 2026-12-08, so they are started from here too,
# no more often than their cron would.
set -euo pipefail

REPO=${WASFUN_REPO:-jasonzoidclawd-rgb/wasfun.lol}
WORKFLOWS=(feedback-to-issues.yml:0 bigquery-mirror.yml:3300 supabase-backup.yml:82800)
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"
stamp() { date -u +%Y-%m-%dT%H:%M:%SZ; }

command -v gh >/dev/null || { echo "$(stamp) gh not found"; exit 1; }

STALE_QUEUED_HOURS=3
# macOS date takes -v; GNU date (Linux test runs) takes -d.
queued_cutoff=$(date -u -v-"${STALE_QUEUED_HOURS}"H +%Y-%m-%dT%H:%M:%SZ 2>/dev/null \
  || date -u -d "$STALE_QUEUED_HOURS hours ago" +%Y-%m-%dT%H:%M:%SZ)

for entry in "${WORKFLOWS[@]}"; do
  workflow=${entry%%:*}
  min_gap=${entry##*:}
  if [ "$min_gap" -gt 0 ]; then
    # Seconds since the newest run of any kind (cron, dispatch, this script); no run yet = due.
    age=$(gh run list -R "$REPO" --workflow "$workflow" --limit 1 --json createdAt \
      --jq 'if length == 0 then 999999999 else (now - (.[0].createdAt | fromdateiso8601) | floor) end' 2>/dev/null || echo error)
    [ "$age" = error ] && { echo "$(stamp) $workflow: could not read runs (gh login?)"; exit 1; }
    if [ "$age" -lt "$min_gap" ]; then
      continue
    fi
  fi
  # One at a time: when the runners are slow, a second dispatch would only queue behind the first.
  # A run queued for over STALE_QUEUED_HOURS is a lost one, not a slow one: on 2026-12-07 19:26Z a
  # Feedback to Issues dispatch stayed "queued" for 5 days and every pass skipped behind it.
  busy=0
  queued_all=$(gh run list -R "$REPO" --workflow "$workflow" --status queued --json databaseId --jq length 2>/dev/null || echo error)
  queued_recent=$(gh run list -R "$REPO" --workflow "$workflow" --status queued --created ">=$queued_cutoff" --json databaseId --jq length 2>/dev/null || echo error)
  running=$(gh run list -R "$REPO" --workflow "$workflow" --status in_progress --json databaseId --jq length 2>/dev/null || echo error)
  for n in "$queued_all" "$queued_recent" "$running"; do
    [ "$n" = error ] && { echo "$(stamp) $workflow: could not read runs (gh login?)"; exit 1; }
  done
  if [ "$queued_all" -gt "$queued_recent" ]; then
    echo "$(stamp) $workflow: ignoring $(( queued_all - queued_recent )) run(s) queued for over $STALE_QUEUED_HOURS h"
  fi
  busy=$(( queued_recent + running ))
  if [ "$busy" -gt 0 ]; then
    echo "$(stamp) $workflow: a run is already queued or running; skipping"
    continue
  fi
  gh workflow run "$workflow" -R "$REPO" --ref main
  echo "$(stamp) $workflow: started"
done
