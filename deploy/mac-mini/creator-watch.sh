#!/bin/bash
# Creator watcher, one run (launchd agent lol.wasfun.creators, every 30 minutes, as the
# logged-in user so Claude Code's login works). setup-creator-watch.sh copies this file to
# $WASFUN_CREATORS_HOME/bin (the run switches branches in the clone, so it must not run from there).
#
#  1. poll: new uploads since 26.22 -> burned-in subtitles -> transcripts (no LLM, $0).
#     Every 30 min because YouTube's RSS holds only the newest 15 and the channel posts ~11/day.
#  2. if anything is queued and the last distill was >= DISTILL_EVERY_H hours ago (default 8,
#     so about three LLM runs a day however many Shorts land): one headless Claude Code run
#     with the creator-distill skill turns the queue into checked claims
#  3. commit + push branch claude/creator-leads and keep one draft PR open for review
#
# Transcripts and videos stay in $WASFUN_CREATORS_HOME, never in the repo.
set -euo pipefail

H=${WASFUN_CREATORS_HOME:-$HOME/.wasfun-creators}
export WASFUN_CREATORS_HOME=$H
REPO=$H/repo
BRANCH=claude/creator-leads
export PATH="$H/venv/bin:/opt/homebrew/bin:$HOME/.local/bin:/usr/local/bin:/usr/bin:/bin"
mkdir -p "$H/log"
stamp() { date -u +%Y-%m-%dT%H:%M:%SZ; }

# one run at a time (macOS has no flock)
if ! mkdir "$H/run.lock" 2>/dev/null; then
  echo "$(stamp) previous run still active; skipping"; exit 0
fi
trap 'rmdir "$H/run.lock"' EXIT

cd "$REPO"
git fetch -q origin main
if git ls-remote --exit-code -q origin "refs/heads/$BRANCH" >/dev/null 2>&1; then
  git fetch -q origin "$BRANCH"
  git checkout -q -B "$BRANCH" "origin/$BRANCH"
  if ! git merge -q --no-edit origin/main; then
    # never leave the clone mid-merge (every later run would fail at checkout); the daily
    # Xiaohongshu routine resolves ledger conflicts by the skill's "Branch and conflicts" rules
    git merge --abort || true
    echo "$(stamp) $BRANCH conflicts with main; waiting for the routine or a person to resolve the PR"; exit 5
  fi
else
  git checkout -q -B "$BRANCH" origin/main
fi

if [ ! -f scripts/creator_watch.py ]; then
  echo "$(stamp) scripts/creator_watch.py not on main yet; waiting for the PR to merge"; exit 0
fi

echo "$(stamp) poll"
python3 scripts/creator_watch.py poll --limit "${CREATOR_WATCH_LIMIT:-8}"

if [ -z "$(python3 scripts/creator_watch.py pending)" ]; then
  echo "$(stamp) nothing queued"; exit 0
fi

last=$(cat "$H/last-distill" 2>/dev/null || echo 0)
if [ $(( $(date +%s) - last )) -lt $(( ${DISTILL_EVERY_H:-8} * 3600 )) ]; then
  echo "$(stamp) queued; next distill after the ${DISTILL_EVERY_H:-8}h interval"; exit 0
fi

# Claude Code login for non-interactive runs: a long-lived token from `claude setup-token`,
# kept in $H/claude-token (chmod 600; setup-creator-watch.sh --token stores it)
if [ -s "$H/claude-token" ]; then
  CLAUDE_CODE_OAUTH_TOKEN=$(cat "$H/claude-token"); export CLAUDE_CODE_OAUTH_TOKEN
fi
if ! claude auth status 2>/dev/null | grep -Eq 'loggedIn"?: *true'; then
  echo "$(stamp) ERROR: Claude Code is not logged in; run: bash deploy/mac-mini/setup-creator-watch.sh --token"
  exit 3
fi

echo "$(stamp) distill $(python3 scripts/creator_watch.py pending | wc -l | tr -d ' ') transcript(s)"
LOG="$H/log/distill-$(date -u +%Y%m%dT%H%M).md"
# The run reads subtitles anyone can upload, so it writes only the claim files and runs
# only the repo's own scripts: no inline code, no edit to a script it then runs, and no
# git flag that writes a file or runs a diff program.
if ! claude -p "Use the creator-distill skill (.claude/skills/creator-distill/SKILL.md): process every transcript in the creator watcher queue." \
  --add-dir "$H/transcripts" \
  --permission-mode dontAsk \
  --allowedTools "Read,Grep,Glob,Edit(data/creators/**),Write(data/creators/**),Edit(docs/research/mayhem-knowledge-base.zh-TW.md),Bash(python3 scripts/creator_watch.py:*),Bash(python3 scripts/cdragon_formulas.py:*),Bash(python3 scripts/spell_formula.py:*),Bash(git log:*),Bash(git show:*),Bash(git diff:*),Bash(gunzip -c:*)" \
  --disallowedTools "Bash(git * --output*),Bash(git * --ext-diff*),Bash(git * --textconv*),Bash(git * -o *)" \
  --max-turns 80 \
  > "$LOG" 2>&1; then
  echo "$(stamp) ERROR: distill run failed, transcripts stay queued; see $LOG"
  exit 4
fi
date +%s > "$H/last-distill"

python3 scripts/creator_watch.py check-claims
if git diff --quiet -- data/creators docs/research/mayhem-knowledge-base.zh-TW.md; then
  echo "$(stamp) no new claims"; exit 0
fi
git add data/creators docs/research/mayhem-knowledge-base.zh-TW.md
git commit -q -m "creator leads: distill new uploads ($(date -u +%Y-%m-%d))"
git push -q origin "$BRANCH"

if command -v gh >/dev/null && [ -z "$(gh pr list --head "$BRANCH" --state open --json number -q '.[].number')" ]; then
  gh pr create --draft --head "$BRANCH" --base main --title "Creator leads: checked claims from new videos" \
    --body-file deploy/mac-mini/creator-leads-pr-body.md
fi
echo "$(stamp) pushed"
