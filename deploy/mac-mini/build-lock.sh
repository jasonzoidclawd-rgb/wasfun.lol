#!/usr/bin/env bash
# Run a command while holding the Mac mini's one build slot.
#
#   build-lock.sh npm run build
#
# Why: CI (two runners), the 5-minute deploy loop and the data refreshes all run
# `next build` on this one 16 GB Mac. Overlapping builds push it into swap
# (about 138 GB a day written to the SSD, measured 2026-11-15, load 22-30) and
# starve the web server. With this wrapper they take turns.
#
# The lock is a symlink (ln -s is atomic and any user can read it) inside a
# world-writable directory, so the `ci` and `_wasfun` users can each take over a
# lock whose holder died. A holder is alive when `ps -p` finds it and it is
# still running this script; kill -0 would answer "no" for another user's pid.
#
# WASFUN_BUILD_LOCK_DIR      lock directory (default /Users/Shared/wasfun-build-lock)
# WASFUN_BUILD_LOCK_WAIT     seconds to wait for the slot (default 3600)
# WASFUN_BUILD_LOCK_POLL     seconds between tries (default 5)
#
# If the directory is unusable, the lock cannot be created, or the wait expires,
# exits 75 without running the command. Running unlocked could fill the Mini's
# SSD again by overlapping builds.
set -u

DIR=${WASFUN_BUILD_LOCK_DIR:-/Users/Shared/wasfun-build-lock}
WAIT=${WASFUN_BUILD_LOCK_WAIT:-3600}
POLL=${WASFUN_BUILD_LOCK_POLL:-5}
LINK=$DIR/lock

if [ $# -eq 0 ]; then
  echo "usage: build-lock.sh command [args...]" >&2
  exit 2
fi

say() { printf 'build-lock: %s\n' "$*" >&2; }

# Never run an expensive command unless the shared lock is available.
if ! mkdir -m 777 -p "$DIR" 2>/dev/null || [ ! -w "$DIR" ]; then
  say "cannot use $DIR; refusing to run without the lock"
  exit 75
fi

TOKEN="$$:$(id -un):$(date +%s):$(basename "$1")"
held=0

holder_alive() {
  # $1 = "<pid>:<user>:<epoch>:<command>"
  local pid=${1%%:*}
  [ -n "$pid" ] || return 1
  case $pid in *[!0-9]*) return 1 ;; esac
  ps -p "$pid" -o command= 2>/dev/null | grep -q 'build-lock\.sh'
}

release() {
  if [ "$held" = 1 ] && [ "$(readlink "$LINK" 2>/dev/null)" = "$TOKEN" ]; then
    rm -f "$LINK"
  fi
  held=0
}
trap release EXIT
trap 'release; exit 143' INT TERM HUP

SECONDS=0
waited=0
announced=-60
vanished=0
while :; do
  waited=$SECONDS
  if ln -s "$TOKEN" "$LINK" 2>/dev/null; then
    # BSD/macOS ln treats an existing directory at LINK as a destination
    # directory and creates LINK/TOKEN. That is not the lock; verify the link
    # itself before considering the slot acquired.
    current=$(readlink "$LINK" 2>/dev/null || true)
    if [ "$current" = "$TOKEN" ]; then
      held=1
      break
    fi
    nested=$LINK/$TOKEN
    if [ "$(readlink "$nested" 2>/dev/null || true)" = "$TOKEN" ]; then
      rm -f "$nested"
    fi
    say "cannot create $LINK as a lock symlink; refusing to run without the lock"
    exit 75
  fi
  current=$(readlink "$LINK" 2>/dev/null || true)
  if [ -z "$current" ]; then
    # Released between our ln and readlink: try again at once. If ln keeps
    # failing with no lock to blame, the directory is unusable; fail closed.
    vanished=$((vanished + 1))
    if [ "$vanished" -gt 50 ]; then
      say "cannot create $LINK after 50 attempts; refusing to run without the lock"
      exit 75
    fi
    continue
  fi
  vanished=0
  if ! holder_alive "$current"; then
    say "taking over a lock left by a dead process ($current)"
    # Only remove the lock we just judged dead, not a fresh one.
    [ "$(readlink "$LINK" 2>/dev/null || true)" = "$current" ] && rm -f "$LINK"
    continue
  fi
  if [ "$waited" -ge "$WAIT" ]; then
    say "waited ${waited}s for $current; refusing to run without the lock"
    exit 75
  fi
  if [ $((waited - announced)) -ge 60 ]; then
    say "waiting for the build slot held by $current (${waited}s so far)"
    announced=$waited
  fi
  sleep "$POLL"
done
waited=$SECONDS

[ "$waited" -gt 0 ] && say "got the build slot after ${waited}s"
"$@"
rc=$?
exit "$rc"
