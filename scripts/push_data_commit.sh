#!/usr/bin/env bash
# Commit the staged data files and push them to the branch this run checked
# out, without losing the run when that branch moved meanwhile.
#
#   push_data_commit.sh "<commit message>" [keep-theirs path ...]
#
# A data refresh takes 20-35 minutes. A PR merged in that window used to make
# the final `git push` fail non-fast-forward, and the whole refresh was lost
# (four of five runs on 2026-10-20/21). Now, when the push is rejected, the
# run's commit is rebuilt on the new branch head:
# - every file this run changed takes this run's freshly generated copy;
# - a `keep-theirs` path that the branch also changed keeps the branch's copy
#   (the other data publisher owns it);
# - everything else is the branch's.
# Any other file that both this run and the branch changed, to different
# contents, stops the publish: the branch fixed that output (and maybe its
# generator) after this run started, so this run's copy is the older one.
# The next run regenerates it on the new head. A publisher that owns every
# file it stages (the PBE preview) sets DATA_OVERLAP=ours to keep its copy.
# Then it pushes again, up to 4 tries. Never a force push.
#
# Publishing this data onto code merged after the run's checks is the same
# step a normal PR merge takes onto data published after its CI.
# Written for the macOS runner's /bin/bash 3.2: no mapfile, no assoc arrays.
set -euo pipefail

message="$1"
shift
keep_theirs="$(printf '%s\n' "$@")"
branch="${GITHUB_REF_NAME:-$(git rev-parse --abbrev-ref HEAD)}"

git commit -q -m "$message"
ours="$(git rev-parse HEAD)"
base="$(git rev-parse HEAD~1)"
# Paths this run changed, deletions included.
changed="$(git diff --name-only --no-renames "$base" "$ours")"

attempt=1
while ! git push origin "HEAD:refs/heads/$branch"; do
  if [ "$attempt" -ge 4 ]; then
    echo "::error::Could not push the data commit to $branch after $attempt tries"
    exit 1
  fi
  echo "Push rejected (try $attempt): $branch moved; rebuilding the data commit on its new head"
  sleep $((attempt * 5))
  attempt=$((attempt + 1))
  git fetch -q origin "$branch"
  upstream="$(git rev-parse FETCH_HEAD)"
  theirs="$(git diff --name-only --no-renames "$base" "$upstream")"
  overlap=""
  while IFS= read -r f; do
    [ -n "$f" ] || continue
    printf '%s\n' "$theirs" | grep -Fxq -- "$f" || continue
    printf '%s\n' "$keep_theirs" | grep -Fxq -- "$f" && continue
    [ "$(git rev-parse -q --verify "$ours:$f" || true)" = "$(git rev-parse -q --verify "$upstream:$f" || true)" ] && continue
    overlap="$overlap $f"
  done <<EOF_OVERLAP
$changed
EOF_OVERLAP
  if [ -n "$overlap" ] && [ "${DATA_OVERLAP:-stop}" != "ours" ]; then
    echo "::error::$branch changed files this run also generated, to different contents:$overlap. Not publishing this run's older copies; the next run regenerates them on the new head."
    exit 1
  fi
  git reset -q --hard "$upstream"
  while IFS= read -r f; do
    [ -n "$f" ] || continue
    if printf '%s\n' "$keep_theirs" | grep -Fxq -- "$f" && printf '%s\n' "$theirs" | grep -Fxq -- "$f"; then
      echo "  keeping $branch's copy of $f"
    elif git cat-file -e "$ours:$f" 2>/dev/null; then
      git checkout -q "$ours" -- "$f"
    else
      git rm -q --ignore-unmatch -- "$f"
    fi
  done <<EOF_CHANGED
$changed
EOF_CHANGED
  if git diff --cached --quiet; then
    echo "Nothing left to publish: $branch already holds this data"
    exit 0
  fi
  git commit -q -m "$message"
done

# Tell the Mac mini deploy this data commit passed the run's checks; it ships it
# once its parent is green too (deploy/mac-mini/deploy.sh). Only in Actions: a
# push from a laptop has run nothing.
if [ -n "${GITHUB_ACTIONS:-}" ]; then
  bash "$(dirname "$0")/../deploy/mac-mini/mark-ci-green.sh" "$(git rev-parse HEAD)" data
fi
