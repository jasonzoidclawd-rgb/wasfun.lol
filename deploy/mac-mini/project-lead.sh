#!/bin/bash
# Project lead, one check (launchd agent lol.wasfun.lead, every 30 minutes, as the logged-in
# user). setup-project-lead.sh copies this file to $WASFUN_LEAD_HOME/bin.
#
# Each check is cheap and calls no model: read GitHub (scripts/project_lead.py snapshot) and
# decide. A model run starts only when Jason wrote on the lead issue, asked `/lead run`, or
# the last run is LEAD_EVERY_H hours old (default 24). Then:
#  1. one headless Claude Code run with the project-lead skill, as the macOS user wasfunlead
#     (setup-lead-user.sh) in a fresh clone: it may read, edit, commit and run tests, and has
#     no GitHub login, no keychain and no way into this account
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
mkdir -p "$H/log" "$H/runs"
LBIN=/opt/wasfunlead/bin
# every step of the run as wasfunlead; files cross only as stdin and stdout
L() { sudo -n -u wasfunlead "$LBIN/lead-run.sh" "$@"; }
stamp() { date -u +%Y-%m-%dT%H:%M:%SZ; }

if ! mkdir "$H/run.lock" 2>/dev/null; then
  echo "$(stamp) previous check still active; skipping"; exit 0
fi
trap 'rmdir "$H/run.lock"' EXIT

[ -s "$H/issue" ] || { echo "$(stamp) ERROR: no lead issue; run setup-project-lead.sh"; exit 2; }
ISSUE=$(cat "$H/issue")
# marks this script's own fixed notes on the issue: project_lead.py never reads one as
# Jason's instruction (they are posted with his account)
NOTE=$'\n\n<!-- wasfun-lead-note -->'

# the Mini's disk is tight and a full disk fails CI and deploys: never be the one to fill it
free_gb=$(df -g "$H" | awk 'NR==2 {print $4}')
if [ "${free_gb:-0}" -lt "${LEAD_MIN_FREE_GB:-10}" ]; then
  echo "$(stamp) only ${free_gb} GB free; skipping"; exit 0
fi

cd "$REPO"
git fetch -q --prune origin
git checkout -q --detach refs/remotes/origin/main
git reset -q --hard refs/remotes/origin/main
git clean -qfd
# local lead branches follow their pushed copy; a branch whose remote is gone was merged or closed
for b in $(git for-each-ref --format='%(refname:lstrip=2)' 'refs/heads/claude/lead-*'); do
  if git rev-parse -q --verify "refs/remotes/origin/$b" >/dev/null; then git branch -qf "$b" "refs/remotes/origin/$b"
  else git branch -qD "$b"; fi
done

if [ ! -f scripts/project_lead.py ] || [ ! -f .claude/skills/project-lead/SKILL.md ]; then
  echo "$(stamp) project lead not on main yet; waiting for the PR to merge"; exit 0
fi
# no run without the lead's own account: setup-lead-user.sh (sudo) makes it
if [ "$(L ping 2>/dev/null)" != ok ]; then
  echo "$(stamp) ERROR: the wasfunlead account is not set up; run: sudo bash deploy/mac-mini/setup-lead-user.sh"
  if [ ! -e "$H/no-user-noted" ]; then
    gh issue comment "$ISSUE" --body "Project lead: runs are stopped until the lead's own macOS account exists. On the Mini run \`sudo bash deploy/mac-mini/setup-lead-user.sh\` from a checkout of main.$NOTE" >/dev/null && touch "$H/no-user-noted" || true
  fi
  exit 7
fi
rm -f "$H/no-user-noted"
# the checks after the run, this script's next check and the lead's runner and sandbox
# use main's copy, out of the model's reach (a rename, so a running copy is never rewritten)
install_copy() { cp "$1" "$2.new" && chmod "$3" "$2.new" && mv -f "$2.new" "$2"; }
mkdir -p "$H/bin"
# (until main has lead-run.sh, keep the copies setup-lead-user.sh installed: main's older
# project_lead.py does not check what this one does)
if [ -f deploy/mac-mini/lead-run.sh ]; then
  install_copy scripts/project_lead.py "$H/bin/project_lead.py" 644
  install_copy deploy/mac-mini/project-lead.sh "$H/bin/project-lead.sh" 755
  install_copy deploy/mac-mini/lead-run.sh "$LBIN/lead-run.sh" 755
  install_copy deploy/mac-mini/project-lead.sb "$LBIN/project-lead.sb" 644
fi
# the lead runs this account's Claude Code version from a copy it can read (a clone on
# APFS, so no extra disk)
cc=$(readlink "$(command -v claude)" 2>/dev/null || command -v claude)
if [ "$(cat "$LBIN/claude.from" 2>/dev/null)" != "$cc" ] || [ ! -x "$LBIN/claude" ]; then
  cp -c "$cc" "$LBIN/claude.new" 2>/dev/null || cp "$cc" "$LBIN/claude.new"
  chmod 755 "$LBIN/claude.new"; mv -f "$LBIN/claude.new" "$LBIN/claude"; echo "$cc" > "$LBIN/claude.from"
fi
# project_lead.py pauses a check script that runs the model as this account
export LEAD_ISOLATED=wasfunlead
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
      gh issue comment "$ISSUE" --body "Project lead: this month's API cap is reached (estimated \$$spent of \$$MONTH_USD, $month UTC). No runs until next month. Change LEAD_MONTH_USD in ~/Library/LaunchAgents/lol.wasfun.lead.plist to raise it.$NOTE" >/dev/null || true
      touch "$H/cap-noted-$month"
    fi
    rm -rf "$RUN"; exit 0
  fi
fi
if [ -n "${LEAD_DRY_RUN:-}" ]; then
  echo "$(stamp) dry run: snapshot in $RUN/state.md, no model run"; exit 0
fi

# --- model run, as the macOS user wasfunlead ------------------------------------------
# The run edits files and runs tests, and a test runs whatever code the branch holds, so
# it runs as its own account (setup-lead-user.sh): no GitHub login, no keychain, no way
# into Jason's home or his processes, inside project-lead.sb as well. Code crosses as git
# bundles through lead-run.sh's stdin and stdout; this account checks and pushes.
[ "$AUTH" != api ] || [ -s "$H/anthropic-key" ] || { echo "$(stamp) ERROR: no API key; run: bash deploy/mac-mini/setup-project-lead.sh --api-key"; exit 3; }
[ "$AUTH" = api ] || [ -s "$H/claude-token" ] || { echo "$(stamp) ERROR: no Claude Code token; run: bash deploy/mac-mini/setup-project-lead.sh --token"; exit 3; }
{
  printf '[user]\n\tname = %s\n\temail = %s\n' "$(git config user.name || echo 'wasfun project lead')" \
    "$(git config user.email || echo "$OWNER@users.noreply.github.com")"
} > "$RUN/gitconfig"
echo "Open lead PRs waiting for review: $open_prs of at most $MAX_OPEN." > "$RUN/prompt.txt"
leads=$(git for-each-ref --format='%(refname)' 'refs/heads/claude/lead-*')
# shellcheck disable=SC2086
git bundle create -q "$RUN/in.bundle" refs/remotes/origin/main $leads
t0=$(date +%s)
L begin
if [ "$AUTH" = api ]; then L put key < "$H/anthropic-key"; else L put token < "$H/claude-token"; fi
L put state.md < "$RUN/state.md"
L put prompt.txt < "$RUN/prompt.txt"
L put gitconfig < "$RUN/gitconfig"
L put in.bundle < "$RUN/in.bundle"
rm -f "$RUN/in.bundle"
TMIN=${LEAD_TIMEOUT_MIN:-90}
# lead-run.sh keeps the run's own time limit; this account cannot signal wasfunlead's
# processes, so if that limit failed it stops them through lead-run.sh end, 5 minutes later
L run "$MODEL" "$MAX_USD" "$TMIN" &
rp=$!
waited=0
while ps -p "$rp" >/dev/null 2>&1; do
  if [ "$waited" -ge $(( (TMIN + 5) * 60 )) ]; then
    echo "$(stamp) run $RUN_ID went past its time limit; stopping it"; L end || true; break
  fi
  sleep 15; waited=$((waited + 15))
done
wait "$rp" || true
for f in claude.json claude.err exit report.md prs.json out.bundle; do
  L get "$f" > "$RUN/$f" 2>/dev/null || rm -f "$RUN/$f"
done
L end || true
code=$(cat "$RUN/exit" 2>/dev/null || echo 1)
date +%s > "$H/last-run"

# --- push what passes the checks, open draft PRs, report --------------------------------
cd "$REPO"
if [ -s "$RUN/out.bundle" ]; then
  # only claude/lead-* refs come in; origin/main stays the copy this account fetched
  # --no-tags: a bundle can list tags, and fetch would follow them in. Only a v2 bundle
  # (lead-run.sh makes one; a v3 header can carry capabilities such as a filter), and git
  # may open nothing but this local file while it reads it (no ext::, no network)
  first=; IFS= read -r first < "$RUN/out.bundle" || true
  if [ "$first" != "# v2 git bundle" ]; then
    echo "$(stamp) the run's bundle is not a v2 bundle; not applied"
  else
    git -c transfer.fsckObjects=true -c protocol.allow=never -c protocol.file.allow=always \
      fetch -q --no-tags "$RUN/out.bundle" '+refs/heads/claude/lead-*:refs/heads/claude/lead-*' \
      || echo "$(stamp) the run's bundle did not apply"
  fi
  rm -f "$RUN/out.bundle"
fi
# a run must not hand back the key or token it was given, in its report or in a branch
# (this finds it only written out as is; the network is open, so it bounds nothing more)
secret_file=$H/anthropic-key; [ "$AUTH" = api ] || secret_file=$H/claude-token
secret=$(head -n 1 "$secret_file" | tr -d '\r\n')
# (the pattern goes in through a pipe, never on a command line other accounts can list)
has_secret() { [ -n "$secret" ] && grep -aqF -f <(printf '%s\n' "$secret"); }
# a branch holds it in its name, a commit message or any file it adds, binary ones too;
# a branch git cannot list counts as holding it
branch_has_secret() {
  local rc=0
  if ! has_secret < <(printf '%s\n' "$1") \
    && git rev-list --objects "refs/remotes/origin/main..refs/heads/$1" > "$RUN/scan.list" \
    && cut -d' ' -f1 "$RUN/scan.list" | git cat-file --batch > "$RUN/scan.objects" \
    && ! has_secret < "$RUN/scan.objects"; then rc=1; fi
  rm -f "$RUN/scan.list" "$RUN/scan.objects"
  return "$rc"
}
leaked=""
for f in report.md prs.json claude.json claude.err; do
  if [ -f "$RUN/$f" ] && has_secret < "$RUN/$f"; then leaked="$leaked $f"; : > "$RUN/$f"; fi
done
for b in $(git for-each-ref --format='%(refname:lstrip=2)' 'refs/heads/claude/lead-*'); do
  if branch_has_secret "$b"; then
    leaked="$leaked $b"; git update-ref "refs/lead-refused/$RUN_ID/$b" "refs/heads/$b"; git branch -qD "$b"
  fi
done
if [ -n "$leaked" ]; then
  echo "$(stamp) the run wrote its key into:$leaked (emptied or refused)"
  echo "This run wrote its API key or token into:$leaked. Those were emptied or refused and nothing from them was posted. Replace the key." > "$RUN/report.md"
fi
rows=$($PL check --repo "$REPO" --open-prs "$open_prs" --max-open "$MAX_OPEN")
prs=()
for b in $($PL field "$rows" ok); do
  if ! git push -q origin "refs/heads/$b:refs/heads/$b"; then prs+=("push of \`$b\` FAILED"); continue; fi
  if [ -z "$(gh pr list --head "$b" --state open --json number -q '.[].number')" ]; then
    title=$($PL pr-meta --prs "$RUN/prs.json" --branch "$b" --run-id "$RUN_ID" --body-out "$RUN/pr-body.md")
    if has_secret < <(printf '%s\n' "$title"; cat "$RUN/pr-body.md"); then prs+=("PR for \`$b\` not opened: its text held the key"); continue; fi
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
if has_secret < "$RUN/comment.md"; then
  printf '<!-- wasfun-lead-report run=%s -->\nThis run'"'"'s report held its API key or token and was not posted. Replace the key.\n' "$RUN_ID" > "$RUN/comment.md"
fi
gh issue comment "$ISSUE" --body-file "$RUN/comment.md" >/dev/null
# keep two weeks of run folders
find "$H/runs" -mindepth 1 -maxdepth 1 -type d -mtime +14 -exec rm -rf {} + 2>/dev/null || true
echo "$(stamp) run $RUN_ID done (exit $code); report on #$ISSUE"
