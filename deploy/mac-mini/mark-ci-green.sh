#!/usr/bin/env bash
# Record that a commit passed its checks, for the Mac mini deploy.
#
#   mark-ci-green.sh <sha>        ci.yml: every check passed on this commit's own tree
#   mark-ci-green.sh <sha> data   a data publisher: its checks passed on the data it
#                                 committed on top of <sha>'s parent
#
# deploy/mac-mini/deploy.sh builds main only when its head is green: a file named
# after the commit, or a data commit (<sha>.data) whose parent is green. Only the
# CI runners (user ci) write records; the deploy (user _wasfun) only reads them,
# and it trusts none while other users can write the directory (mode 0755 here).
# WASFUN_CI_GREEN_DIR moves it (tests).
set -euo pipefail

sha=${1:?usage: mark-ci-green.sh <sha> [data]}
kind=${2:-full}
case "$sha" in *[!0-9a-f]* | "") echo "mark-ci-green: not a commit id: $sha" >&2; exit 2 ;; esac
[ ${#sha} -eq 40 ] || { echo "mark-ci-green: need the full 40-character commit id" >&2; exit 2; }

dir=${WASFUN_CI_GREEN_DIR:-/Users/Shared/wasfun-ci-green}
mkdir -p "$dir"
chmod 0755 "$dir"
case "$kind" in
  full) touch "$dir/$sha" ;;
  data) touch "$dir/$sha.data" ;;
  *) echo "mark-ci-green: kind is full or data, not $kind" >&2; exit 2 ;;
esac
echo "mark-ci-green: $sha ($kind) recorded in $dir"
# Old records only grow the directory.
find "$dir" -type f -mtime +30 -delete 2>/dev/null || true
