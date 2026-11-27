#!/bin/bash
# Project lead, one check (launchd agent lol.wasfun.lead, every 30 minutes, as the logged-in
# user). setup-project-lead.sh copies this file to $WASFUN_LEAD_HOME/bin.
#
# Each check is cheap and calls no model: read GitHub (scripts/project_lead.py snapshot) and
# decide. A model run starts only when Jason wrote on the lead issue, asked `/lead run`, or
# the last run is LEAD_EVERY_H hours old (default 24). Then:
#  1. one headless Claude Code run with the project-lead skill, in its own clone, WITHOUT
#     GitHub credentials: it may read, edit, commit and run tests, nothing else
#  2. this script checks every claude/lead-* branch the run made (protected paths, size,
#     fast-forward, at most LEAD_MAX_OPEN unreviewed lead PRs) and pushes the ones that pass
#  3. opens a draft PR for each new branch and posts the run's report on the lead issue
# Nothing here merges, marks a PR ready, pushes main or touches /opt/wasfun.
#
# Login (Jason chose the API key, 2026-11-26): LEAD_AUTH=api (default) bills $H/anthropic-key
# per token, at most LEAD_MAX_USD a run (default 2) and LEAD_MONTH_USD a UTC month (default 40).
# The month total in $H/spend.tsv sums Claude Code's own estimates, not the invoice.
# LEAD_AUTH=subscription uses the Claude plan's token ($H/claude-token) at no API cost.
set -euo pipefail

H=${WASFUN_LEAD_HOME:-$HOME/.wasfun-lead}
REPO=$H/repo
OWNER=${LEAD_OWNER:-jasonzoidclawd-rgb}
AUTH=${LEAD_AUTH:-api}
MAX_USD=${LEAD_MAX_USD:-2}
MONTH_USD=${LEAD_MONTH_USD:-40}
MODEL=${LEAD_MODEL:-opus}
MAX_OPEN=${LEAD_MAX_OPEN:-2}
export PATH="/opt/homebrew/bin:$HOME/.local/bin:/usr/local/bin:/usr/bin:/bin"
mkdir -p "$H/log" "$H/runs" "$H/no-gh" "$H/claude-config" "$H/npm-cache"
stamp() { date -u +%Y-%m-%dT%H:%M:%SZ; }

if ! mkdir "$H/run.lock" 2>/dev/null; then
  echo "$(stamp) previous check still active; skipping"; exit 0
fi
trap 'rmdir "$H/run.lock"' EXIT

[ -s "$H/issue" ] || { echo "$(stamp) ERROR: no lead issue; run setup-project-lead.sh"; exit 2; }
ISSUE=$(cat "$H/issue")

# the Mini's disk is tight and a full disk fails CI and deploys: never be the one to fill it
free_gb=$(df -g "$H" | awk 'NR==2 {print $4}')
if [ "${free_gb:-0}" -lt "${LEAD_MIN_FREE_GB:-10}" ]; then
  echo "$(stamp) only ${free_gb} GB free; skipping"; exit 0
fi

cd "$REPO"
git fetch -q --prune origin
git checkout -q --detach origin/main
git reset -q --hard origin/main
git clean -qfd
# local lead branches follow their pushed copy; a branch whose remote is gone was merged or closed
for b in $(git for-each-ref --format='%(refname:short)' 'refs/heads/claude/lead-*'); do
  if git rev-parse -q --verify "origin/$b" >/dev/null; then git branch -qf "$b" "origin/$b"
  else git branch -qD "$b"; fi
done

if [ ! -f scripts/project_lead.py ] || [ ! -f .claude/skills/project-lead/SKILL.md ]; then
  echo "$(stamp) project lead not on main yet; waiting for the PR to merge"; exit 0
fi
# the checks after the run use main's copy, out of the model's reach
mkdir -p "$H/bin"; cp scripts/project_lead.py "$H/bin/project_lead.py"
cp deploy/mac-mini/project-lead.sb "$H/bin/project-lead.sb"
PL="python3 $H/bin/project_lead.py"

RUN_ID=$(date -u +%Y%m%dT%H%M%S)  # seconds: two checks in one minute must not share a folder
RUN=$H/runs/$RUN_ID
if ! decision=$($PL snapshot --out "$RUN" --issue "$ISSUE" --owner "$OWNER" 2> "$H/log/snapshot.err"); then
  echo "$(stamp) ERROR: could not read GitHub (is gh logged in?); see $H/log/snapshot.err"; exit 6
fi
field() { $PL field "$decision" "$1"; }

last=$(cat "$H/last-run" 2>/dev/null || echo 0)
age_h=$(( ($(date +%s) - last) / 3600 ))
if [ "$(field paused)" = true ]; then
  echo "$(stamp) paused (/lead pause on #$ISSUE)"; rm -rf "$RUN"; exit 0
fi
if [ "$(field inbox)" = "0" ] && [ "$(field run_now)" = false ] && [ "$age_h" -lt "${LEAD_EVERY_H:-24}" ]; then
  echo "$(stamp) nothing new; last run ${age_h}h ago"; rm -rf "$RUN"; exit 0
fi
open_prs=$(field open_lead_prs)
echo "$(stamp) run $RUN_ID (instructions $(field inbox), last run ${age_h}h ago, open lead PRs $open_prs)"
if [ "$AUTH" = api ]; then
  month=$(date -u +%Y-%m)
  spent=$($PL month-spend --ledger "$H/spend.tsv")
  if python3 -c 'import sys; a, b, c = map(float, sys.argv[1:]); sys.exit(0 if a + b > c else 1)' \
      "$spent" "$MAX_USD" "$MONTH_USD"; then
    echo "$(stamp) month cap: \$$spent of \$$MONTH_USD estimated; no run until next month"
    if [ ! -e "$H/cap-noted-$month" ]; then
      gh issue comment "$ISSUE" --body "Project lead: this month's API cap is reached (estimated \$$spent of \$$MONTH_USD, $month UTC). No runs until next month. Change LEAD_MONTH_USD in ~/Library/LaunchAgents/lol.wasfun.lead.plist to raise it." >/dev/null || true
      touch "$H/cap-noted-$month"
    fi
    rm -rf "$RUN"; exit 0
  fi
fi
if [ -n "${LEAD_DRY_RUN:-}" ]; then
  echo "$(stamp) dry run: snapshot in $RUN/state.md, no model run"; exit 0
fi

# --- model run, without GitHub credentials --------------------------------------------
# The run edits files and runs tests, and a test runs whatever code the branch holds, so
# the whole run sits in project-lead.sb (main's copy): no credentials, no live site, no
# file that runs code later outside it.
# --setting-sources project,local: Jason's own ~/.claude/settings.json (its Bash allow list,
# hooks, and advisorModel fable, which cost $0.84 of the first $1.52 run) stays out of the run
budget=()
t0=$(date +%s)
if [ "$AUTH" = api ]; then
  [ -s "$H/anthropic-key" ] || { echo "$(stamp) ERROR: no API key; run: bash deploy/mac-mini/setup-project-lead.sh --api-key"; exit 3; }
  ANTHROPIC_API_KEY=$(cat "$H/anthropic-key"); export ANTHROPIC_API_KEY
  unset CLAUDE_CODE_OAUTH_TOKEN
  budget=(--max-budget-usd "$MAX_USD")
else
  unset ANTHROPIC_API_KEY  # a key in the environment would silently bill the API instead
  if [ -s "$H/claude-token" ]; then
    CLAUDE_CODE_OAUTH_TOKEN=$(cat "$H/claude-token"); export CLAUDE_CODE_OAUTH_TOKEN
  fi
fi
# (an API key is checked by the run itself: a bad key fails it and the report says so)
# the run keeps its own Claude Code folder: it may write there, never in Jason's ~/.claude.
# A run can plant settings (an apiKeyHelper, hooks) in that folder, so nothing outside the
# sandbox ever starts Claude Code with it: the login check runs sandboxed too.
sandboxed() {
  CLAUDE_CONFIG_DIR="$H/claude-config" npm_config_cache="$H/npm-cache" \
    sandbox-exec -f "$H/bin/project-lead.sb" -D HOME="$HOME" -D LEAD="$H" -D REPO="$REPO" -D RUN="$RUN" "$@"
}
if [ "$AUTH" != api ] && ! (cd "$REPO" && sandboxed claude auth status 2>/dev/null) | grep -Eq 'loggedIn"?: *true'; then
  echo "$(stamp) ERROR: Claude Code is not logged in ($AUTH); run: bash deploy/mac-mini/setup-project-lead.sh --api-key (or --token)"
  exit 3
fi

PROMPT="Use the project-lead skill (.claude/skills/project-lead/SKILL.md). Run folder: $RUN. \
Read $RUN/state.md first. Open lead PRs waiting for review: $open_prs of at most $MAX_OPEN."
ALLOW="Read,Grep,Glob,Edit,Write,TodoWrite,\
Bash(git status *),Bash(git diff *),Bash(git log *),Bash(git show *),Bash(git branch *),\
Bash(git switch *),Bash(git checkout *),Bash(git add *),Bash(git commit *),Bash(git restore *),\
Bash(git rev-parse *),Bash(git merge-base *),Bash(git grep *),Bash(ls *),Bash(wc *),Bash(jq *),\
Bash(python3 scripts/run_unit_tests.py *),Bash(python3 -m unittest *),Bash(python3 -m pytest *),\
Bash(npx vitest run *),Bash(npm test *),Bash(npx eslint *),Bash(npx tsc *)"
DENY="Bash(git push *),Bash(git remote *),Bash(git config *),Bash(git add -A*),Bash(git add .),\
Bash(git add --all*),Bash(git reset --hard *),Bash(gh *),Bash(curl *),Bash(wget *),Bash(ssh *),\
Bash(sudo *),Bash(launchctl *),Bash(rm -rf *),WebFetch,WebSearch"

set +e
(
  cd "$REPO"
  env -u GH_TOKEN -u GITHUB_TOKEN GH_CONFIG_DIR="$H/no-gh" GIT_TERMINAL_PROMPT=0 GIT_SSH_COMMAND=false \
    GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=credential.helper GIT_CONFIG_VALUE_0= \
    CLAUDE_CONFIG_DIR="$H/claude-config" npm_config_cache="$H/npm-cache" \
    sandbox-exec -f "$H/bin/project-lead.sb" -D HOME="$HOME" -D LEAD="$H" -D REPO="$REPO" -D RUN="$RUN" \
    claude -p "$PROMPT" --model "$MODEL" --permission-mode dontAsk --setting-sources project,local \
      --allowedTools "$ALLOW" --disallowedTools "$DENY" --add-dir "$RUN" \
      --output-format json ${budget[@]+"${budget[@]}"} \
      > "$RUN/claude.json" 2> "$RUN/claude.err"
) &
pid=$!
# the watchdog is the run's only length limit (this Claude Code lists no --max-turns)
( sleep $(( ${LEAD_TIMEOUT_MIN:-90} * 60 )); kill -INT "$pid" 2>/dev/null; sleep 30; kill "$pid" 2>/dev/null ) &
watchdog=$!
wait "$pid"; code=$?
kill "$watchdog" 2>/dev/null || true
set -e
date +%s > "$H/last-run"

# --- push what passes the checks, open draft PRs, report --------------------------------
cd "$REPO"
git checkout -q --detach origin/main 2>/dev/null || true
git reset -q --hard origin/main; git clean -qfd
rows=$($PL check --repo "$REPO" --open-prs "$open_prs" --max-open "$MAX_OPEN")
prs=()
for b in $($PL field "$rows" ok); do
  if ! git push -q origin "refs/heads/$b:refs/heads/$b"; then prs+=("push of \`$b\` FAILED"); continue; fi
  if [ -z "$(gh pr list --head "$b" --state open --json number -q '.[].number')" ]; then
    title=$($PL pr-meta --prs "$RUN/prs.json" --branch "$b" --run-id "$RUN_ID" --body-out "$RUN/pr-body.md")
    url=$(gh pr create --draft --head "$b" --base main --title "$title" --body-file "$RUN/pr-body.md" || true)
    if [ -n "$url" ]; then gh pr edit "$url" --add-assignee "$OWNER" >/dev/null 2>&1 || true; fi
    prs+=("draft PR: ${url:-FAILED to open for \`$b\`}")
  fi
done
# refused branches are kept under refs/lead-refused/ for Jason and taken off the branch list
for b in $($PL field "$rows" refused); do
  git update-ref "refs/lead-refused/$RUN_ID/$b" "refs/heads/$b" && git branch -qD "$b" || true
done

meta=$($PL run-meta --result "$RUN/claude.json" --model "$MODEL" --auth "$AUTH" --exit "$code" --started "$t0")
if [ "$AUTH" = api ]; then
  # a run that reported no cost counts as the full per-run cap
  cost=$($PL field "$meta" total_cost_usd 2>/dev/null || echo "$MAX_USD")
  printf '%s\t%s\n' "$(date -u +%Y-%m)" "$cost" >> "$H/spend.tsv"
fi
args=(--run "$RUN" --run-id "$RUN_ID" --meta "$meta" --branches "$rows")
for p in ${prs[@]+"${prs[@]}"}; do args+=(--pr "$p"); done
$PL report "${args[@]}" > "$RUN/comment.md"
gh issue comment "$ISSUE" --body-file "$RUN/comment.md" >/dev/null
# keep two weeks of run folders
find "$H/runs" -mindepth 1 -maxdepth 1 -type d -mtime +14 -exec rm -rf {} + 2>/dev/null || true
echo "$(stamp) run $RUN_ID done (exit $code); report on #$ISSUE"
