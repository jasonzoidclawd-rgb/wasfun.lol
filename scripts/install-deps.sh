#!/usr/bin/env bash
# `npm ci`, but restoring node_modules from a copy-on-write clone when this exact
# lockfile was installed before.
#
#   bash scripts/install-deps.sh [npm ci arguments]      (run in the folder holding package-lock.json)
#
# Why: on the Mac mini every CI run and every deploy used to delete node_modules
# and write 0.57 GB of it again (about 30 runs a day). An APFS clone
# (`cp -c`) shares the file blocks, so a restore writes almost nothing.
#
# The cache key is the lockfile plus node version, CPU, NODE_ENV and the npm
# arguments, so a hit is the tree `npm ci` would have produced. Any problem with
# the cache falls back to a plain `npm ci`; it can slow a run, never break it.
#
# WASFUN_NODE_MODULES_CACHE   cache folder. Unset: ~/.cache/wasfun/node-modules on
#                             macOS, and no caching elsewhere.
# WASFUN_NODE_MODULES_CACHE_OFF=1  always run a plain npm ci.
# WASFUN_NODE_MODULES_KEEP    how many lockfile entries to keep (default 4).
set -euo pipefail

plain() { exec npm ci "$@"; }

[ -f package-lock.json ] || plain "$@"
[ "${WASFUN_NODE_MODULES_CACHE_OFF:-}" = 1 ] && plain "$@"

cache_root=${WASFUN_NODE_MODULES_CACHE:-}
if [ -z "$cache_root" ]; then
  [ "$(uname -s)" = Darwin ] || plain "$@"
  cache_root=${XDG_CACHE_HOME:-$HOME/.cache}/wasfun/node-modules
fi
keep=${WASFUN_NODE_MODULES_KEEP:-4}

sha() { if command -v shasum >/dev/null 2>&1; then shasum -a 256; else sha256sum; fi; }
key=$(
  {
    cat package-lock.json
    printf '\n%s\n%s\n%s\n%s\n' "$(node -v)" "$(uname -m)" "${NODE_ENV:-}" "$*"
  } | sha | cut -c1-24
) || plain "$@"
entry=$cache_root/$key

# Clone when the filesystem can; copy otherwise (still correct, just not free).
clone_tree() {
  local from=$1 to=$2
  if [ "$(uname -s)" = Darwin ] && cp -cR "$from" "$to" 2>/dev/null; then return 0; fi
  rm -rf "$to"
  cp -R "$from" "$to"
}

if [ -f "$entry/.complete" ] && [ -d "$entry/node_modules" ]; then
  rm -rf node_modules
  if clone_tree "$entry/node_modules" node_modules; then
    touch "$entry/.complete" "$entry" 2>/dev/null || true
    echo "install-deps: restored node_modules from cache $key"
    exit 0
  fi
  echo "install-deps: cache restore failed; running npm ci" >&2
  rm -rf node_modules
fi

npm ci "$@"

# Save the fresh tree for next time. Failures here are ignored.
(
  set +e
  mkdir -p "$cache_root" || exit 0
  tmp=$cache_root/.tmp-$$-$key
  rm -rf "$tmp"
  mkdir -p "$tmp" || exit 0
  if clone_tree node_modules "$tmp/node_modules"; then
    touch "$tmp/.complete"
    rm -rf "$entry"
    mv "$tmp" "$entry" || rm -rf "$tmp"
  else
    rm -rf "$tmp"
  fi
  # Keep the newest entries (by last use), drop the rest and any stale temp folders.
  i=0
  for dir in $(ls -1t "$cache_root" 2>/dev/null); do
    case $dir in
      .tmp-*) [ -n "$(find "$cache_root/$dir" -maxdepth 0 -mmin +120 2>/dev/null)" ] && rm -rf "${cache_root:?}/$dir" ;;
      *)
        i=$((i + 1))
        [ "$i" -gt "$keep" ] && rm -rf "${cache_root:?}/$dir"
        ;;
    esac
  done
) || true
