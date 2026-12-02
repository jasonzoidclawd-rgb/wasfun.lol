#!/usr/bin/env bash
# Build and switch to the latest main on the Mac mini.
#
# Run every 5 minutes by launchd (lol.wasfun.deploy) through
# /opt/wasfun/bin/wasfun-deploy, which fetches main and runs THIS file from
# main, so a merged change here takes effect on the next run. The Mac pulls;
# nothing pushes to it.
#
#   deploy.sh            deploy main if a web path changed
#   deploy.sh --force    deploy main even if nothing web-facing changed
#
# By hand (it must run as _wasfun, the user launchd runs it as):
#   sudo touch /opt/wasfun/state/force && sudo launchctl kickstart system/lol.wasfun.deploy
#
# Same contract as deploy/oracle/deploy.sh (docs/operations/oracle-cloud.md
# "Deploy contract"); the differences are macOS ones: no flock (mkdir lock),
# no systemd (launchd restarts the web server when deploy.sh stops it), and
# builds run at background priority so a build never makes a game on this
# Mac stutter.
set -euo pipefail

ROOT=/opt/wasfun
GIT_DIR=$ROOT/repo.git
RELEASES=$ROOT/releases
STATE=$ROOT/state
SHARED=$ROOT/shared
# $ROOT is root-owned, so this user cannot replace $ROOT/current itself. That is a
# fixed symlink to shared/current (setup-mac.sh); the switch happens here.
CURRENT=$SHARED/current
KEEP_RELEASES=2
SMOKE_PORT=3301
LIVE_PORT=${WASFUN_PORT:-3300}
# .env.production holds public build settings (NEXT_PUBLIC_*, baked in at build
# time), and this script is the build recipe: a change to either needs a build.
WEB_PATHS=(src public messages data/internal package.json package-lock.json next.config.ts tsconfig.json tsconfig.build.json
  .env.production deploy/mac-mini/deploy.sh scripts/fetch-icons.mjs scripts/build-overlay-changes.ts
  overlay/scripts/overlay-payload.mjs scripts/bigquery/private-calibration-schema.json)
# Pages every release must serve before it goes live.
# English has no /en prefix (localePrefix "as-needed"): /en answers 307 to /.
SMOKE_PATHS=(/ /zh-TW /de /champions /augments /tier-list /api/v1 /robots.txt /sitemap.xml /ads.txt)

export GIT_DIR
export PATH="$ROOT/node/bin:/usr/bin:/bin:/usr/sbin:/sbin"
log() { printf '%s %s\n' "$(date -u +%FT%TZ)" "$*"; }

# launchd has no EnvironmentFile: load the app's settings and the Cloudflare
# purge token here (env.sh reads them without shell expansion).
. "$ROOT/bin/env.sh"
load_env_file /etc/wasfun/web.env
load_env_file /etc/wasfun/deploy.env

mkdir -p "$RELEASES" "$STATE" "$SHARED/images-cache"

# Without the app's settings a build would bake in empty NEXT_PUBLIC_* values.
if [ ! -s /etc/wasfun/web.env ]; then
  log "/etc/wasfun/web.env is empty; import it (setup-mac.sh --import-env) before the first build"
  exit 0
fi

# One deploy at a time. A lock left by a crashed run (its pid is gone) is taken over.
LOCK=$STATE/deploy.lock.d
if ! mkdir "$LOCK" 2>/dev/null; then
  holder=$(cat "$LOCK/pid" 2>/dev/null || true)
  if [ -n "$holder" ] && kill -0 "$holder" 2>/dev/null; then
    log "another deploy is running (pid $holder)"
    exit 0
  fi
  rm -rf "$LOCK"
  mkdir "$LOCK"
fi
echo $$ > "$LOCK/pid"
smoke_pid=
rel=
switched=false
cleanup() {
  [ -n "${smoke_pid:-}" ] && kill "$smoke_pid" 2>/dev/null || true
  # A run that stops before the switch (set -e, or launchd killing it) must not
  # leave its ~4 GB release behind: repeated ones filled the disk (ENOSPC).
  if [ -n "$rel" ] && ! $switched; then rm -rf "$rel"; fi
  rm -rf "$LOCK"
}
trap cleanup EXIT

# Next.js keeps every page it serves in the live release's page cache and never
# removes one (4.6 GB in 21 hours, 2026-11-24). Trim it on every run, before
# the exits below, since most runs build nothing. The script ships with the
# release (this file runs alone from state/), so a release without it skips.
trim=$CURRENT/deploy/mac-mini/trim-route-cache.mjs
if [ -f "$trim" ]; then
  node "$trim" "$CURRENT/.next/server/route-cache" "${WASFUN_ROUTE_CACHE_CAP_MB:-2048}" \
    || log "WARNING: could not trim the page cache"
fi

# Only the run that holds the lock may spend state/force: one that lost the
# race above must leave it for the next run.
force=false
[ "${1:-}" = "--force" ] && force=true
if [ -e "$STATE/force" ]; then
  force=true
  rm -f "$STATE/force"
fi

if [ -e "$STATE/hold" ] && ! $force; then
  log "held by $STATE/hold ($(cat "$STATE/hold")); force a deploy or delete the file"
  exit 0
fi

head=$(git rev-parse refs/heads/main)
deployed=$(cat "$STATE/deployed-sha" 2>/dev/null || true)
failed=$(cat "$STATE/failed-sha" 2>/dev/null || true)

if ! $force; then
  if [ "$head" = "$deployed" ] || [ "$head" = "$failed" ]; then
    exit 0
  fi
  if [ -n "$deployed" ] && git cat-file -e "$deployed^{commit}" 2>/dev/null \
    && git diff --quiet "$deployed" "$head" -- "${WEB_PATHS[@]}"; then
    log "main at ${head:0:12}: no web path changed since ${deployed:0:12}; nothing to build"
    echo "$head" > "$STATE/deployed-sha"
    exit 0
  fi
fi

# Only a commit whose checks passed goes live (main has no branch protection, so
# a merge can land before or despite red CI). ci.yml records each green push to
# main, and the data publishers record each data commit they push after running
# the same checks (deploy/mac-mini/mark-ci-green.sh). A data commit is green when
# its parent is. Anything else waits here, without being marked failed, and is
# picked up on the next run once its CI passes; a red one never ships.
# --force (state/force) skips the wait, so the kill switch and an urgent fix
# still go out; WASFUN_DEPLOY_REQUIRE_CI=off in deploy.env turns the wait off.
CI_GREEN=${WASFUN_CI_GREEN_DIR:-/Users/Shared/wasfun-ci-green}
ci_green() {
  local c=$1 n=0
  # A directory other accounts can write proves nothing (mark-ci-green.sh).
  [ -d "$CI_GREEN" ] && [ -z "$(find "$CI_GREEN" -maxdepth 0 -perm -0002 2>/dev/null)" ] || return 1
  while [ "$n" -lt 50 ]; do
    [ -e "$CI_GREEN/$c" ] && return 0
    [ -e "$CI_GREEN/$c.data" ] || return 1
    c=$(git rev-parse -q --verify "$c^" 2>/dev/null) || return 1
    n=$((n + 1))
  done
  return 1
}
# When merges land faster than CI finishes, a newer push cancels the older
# one's run (concurrency group), so the head is rarely the commit that went
# green and "head must be green" starved the deploy for hours (2026-11-27:
# production 4 h behind). ship_target picks the newest green commit on main's
# first-parent line instead: never older than what is live, never one that
# already failed, and only when a web path differs from what is live.
ship_target() {
  local top=$1 live=$2 bad=$3 c
  for c in $(git rev-list --first-parent -n 40 "$top" 2>/dev/null); do
    ci_green "$c" || continue
    [ "$c" = "$live" ] && return 1
    [ "$c" = "$bad" ] && return 1
    if [ -n "$live" ] && git cat-file -e "$live^{commit}" 2>/dev/null; then
      git merge-base --is-ancestor "$live" "$c" || return 1
      git diff --quiet "$live" "$c" -- "${WEB_PATHS[@]}" && return 1
    fi
    echo "$c"
    return 0
  done
  return 1
}
if ! $force && [ "${WASFUN_DEPLOY_REQUIRE_CI:-on}" != "off" ] && ! ci_green "$head"; then
  older=$(ship_target "$head" "$deployed" "$failed" || true)
  if [ -n "$older" ]; then
    log "main at ${head:0:12} has no green CI yet; building the newest green commit ${older:0:12}"
    head=$older
  else
    if [ "$(cat "$STATE/waiting-sha" 2>/dev/null || true)" != "$head" ]; then
      echo "$head" > "$STATE/waiting-sha"
      log "main at ${head:0:12}: waiting for green CI before building (nothing in $CI_GREEN)"
      printf '%s waiting %s: no green CI yet\n' "$(date -u +%FT%TZ)" "${head:0:12}" > "$STATE/last-result"
    fi
    exit 0
  fi
fi
rm -f "$STATE/waiting-sha"

id="$(date -u +%Y%m%dT%H%M%SZ)-${head:0:12}"
rel="$RELEASES/$id"
log "building ${head:0:12} into $rel"
mkdir -p "$rel"

fail() {
  log "FAILED: $*"
  echo "$head" > "$STATE/failed-sha"
  printf '%s failed %s: %s\n' "$(date -u +%FT%TZ)" "${head:0:12}" "$*" > "$STATE/last-result"
  [ -n "${smoke_pid:-}" ] && kill "$smoke_pid" 2>/dev/null || true
  smoke_pid=
  rm -rf "$rel"
  exit 1
}

git archive "$head" | tar -x -C "$rel" || fail "git archive"

# public/assets/icons is git-ignored and downloaded by prebuild; reuse the
# live copy so a build does not fetch every icon again.
if [ -d "$ROOT/current/public/assets/icons" ]; then
  mkdir -p "$rel/public/assets"
  cp -R "$ROOT/current/public/assets/icons" "$rel/public/assets/" || true
fi

# Which commit is serving, readable from outside:
# https://wasfun.lol/.well-known/wasfun-release.txt (Vercel answers 404).
mkdir -p "$rel/public/.well-known"
printf '%s\n%s\nmac-mini\n' "$head" "$id" > "$rel/public/.well-known/wasfun-release.txt"

cd "$rel"
# Vercel's own variables must never reach a self-hosted build: VERCEL=1 would
# mount Vercel Analytics, whose endpoint does not exist here.
unset VERCEL VERCEL_ENV VERCEL_URL VERCEL_GIT_COMMIT_SHA NEXT_PUBLIC_VERCEL_ENV NEXT_PUBLIC_VERCEL_URL || true
export NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
export NODE_OPTIONS="${WASFUN_BUILD_NODE_OPTIONS:---max-old-space-size=6144}"
export npm_config_cache="$SHARED/npm-cache"

# Background QoS: on Apple silicon the build stays on the efficiency cores and
# yields disk and CPU to everything else (the game, the CI runners).
# WASFUN_BUILD_PRIORITY=normal in deploy.env builds at full speed instead.
if [ "${WASFUN_BUILD_PRIORITY:-background}" = "normal" ]; then
  low() { nice -n 10 "$@"; }
else
  low() { /usr/sbin/taskpolicy -b "$@"; }
fi

started=$(date +%s)
# --include=dev: NODE_ENV=production would otherwise skip devDependencies,
# and the build needs them (jiti, typescript, tailwind).
# Restores node_modules from an APFS clone when this lockfile was installed
# before (scripts/install-deps.sh): a restore writes almost nothing, an install
# writes 0.57 GB to the SSD.
export WASFUN_NODE_MODULES_CACHE="$SHARED/node-modules-cache"
low bash "$rel/scripts/install-deps.sh" --include=dev --no-audit --no-fund >"$STATE/build.log" 2>&1 || fail "npm ci (see $STATE/build.log)"
# One `next build` at a time on this Mac, shared with CI and the data refreshes
# (deploy/mac-mini/build-lock.sh): overlapping builds push it into swap.
if low bash "$rel/deploy/mac-mini/build-lock.sh" npm run build >> "$STATE/build.log" 2>&1; then
  :
else
  rc=$?
  if [ "$rc" -eq 75 ]; then
    log "build slot unavailable; leaving $head green and retrying on the next deploy loop"
    echo "$head" > "$STATE/waiting-sha"
    printf '%s waiting %s: build slot unavailable\n' "$(date -u +%FT%TZ)" "${head:0:12}" > "$STATE/last-result"
    exit 0
  fi
  fail "npm run build (see $STATE/build.log)"
fi
unset NODE_OPTIONS
log "built in $(( $(date +%s) - started ))s"

# Optimised images survive deploys (keyed by URL and size, never by build).
rm -rf .next/cache/images
mkdir -p .next/cache
ln -s "$SHARED/images-cache" .next/cache/images

# Boot the new release on a spare port and check the pages that matter.
# Same host flags as web-run.sh (why: see there).
WASFUN_CLIENT_IP_HEADER=cf-connecting-ip \
  "$ROOT/node/bin/node" --dns-result-order=ipv4first ./node_modules/next/dist/bin/next start -H localhost -p "$SMOKE_PORT" \
  > "$STATE/smoke.log" 2>&1 &
smoke_pid=$!
up=false
for _ in $(seq 1 60); do
  if curl -fsS -o /dev/null "http://127.0.0.1:$SMOKE_PORT/robots.txt" 2>/dev/null; then up=true; break; fi
  sleep 2
done
$up || fail "release did not start (see $STATE/smoke.log)"
# The answers must come from THIS build: an orphaned server still holding the
# smoke port would otherwise let old code pass. Line 2 of the release file is $id.
kill -0 "$smoke_pid" 2>/dev/null || fail "smoke server exited (see $STATE/smoke.log)"
smoke_id=$(curl -fs --max-time 10 "http://127.0.0.1:$SMOKE_PORT/.well-known/wasfun-release.txt" | sed -n 2p || true)
[ "$smoke_id" = "$id" ] || fail "smoke port serves release '${smoke_id:-none}', expected $id"
for path in "${SMOKE_PATHS[@]}"; do
  code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 60 "http://127.0.0.1:$SMOKE_PORT$path")
  [ "$code" = "200" ] || fail "smoke $path answered $code"
done
# A 200 response could still be an HTML fallback; verify the actual seller file.
curl -fsS --max-time 10 "http://127.0.0.1:$SMOKE_PORT/ads.txt" \
  | cmp -s - "$rel/public/ads.txt" || fail "smoke /ads.txt mismatches the authorized seller file"
kill "$smoke_pid"; wait "$smoke_pid" 2>/dev/null || true
smoke_pid=

# Stop the live server; launchd (KeepAlive) starts it again on whatever
# "current" points at. web-run.sh records its pid in state/web.pid.
restart_web() {
  local pid
  pid=$(cat "$STATE/web.pid" 2>/dev/null || true)
  if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
    kill "$pid"
    for _ in $(seq 1 15); do kill -0 "$pid" 2>/dev/null || break; sleep 1; done
    kill -9 "$pid" 2>/dev/null || true
  fi
}
# Ready means this release answers: a stale web.pid would leave the old server up.
wait_live() {
  local live_id
  for _ in $(seq 1 60); do
    live_id=$(curl -fs --max-time 10 "http://127.0.0.1:$LIVE_PORT/.well-known/wasfun-release.txt" | sed -n 2p || true)
    if [ "$live_id" = "$id" ] && curl -fsS -o /dev/null "http://127.0.0.1:$LIVE_PORT/en"; then return 0; fi
    sleep 2
  done
  return 1
}

# Switch. The old release stays on disk for rollback.sh. `ln -sfhn` replaces
# the link itself (macOS ln has no -T; -h stops it descending into the old target).
previous=$(readlink "$CURRENT" 2>/dev/null || true)
# Tabs opened on the previous release still request its hashed chunks: carry
# them over (never overwriting) so they keep loading after the switch. Only
# chunks under 3 days old come along, with their times kept (cp -p), so the
# inherited set ages out instead of growing with every release.
if [ -n "$previous" ] && [ -d "$previous/.next/static" ]; then
  (cd "$previous/.next/static" && find . -type f -mtime -3) | while IFS= read -r f; do
    [ -e "$rel/.next/static/$f" ] && continue
    mkdir -p "$rel/.next/static/$(dirname "$f")" && cp -p "$previous/.next/static/$f" "$rel/.next/static/$f"
  done || true
fi
ln -sfhn "$rel" "$CURRENT"
switched=true
restart_web

if ! wait_live; then
  log "new release did not come up on :$LIVE_PORT; switching back to $previous"
  if [ -n "$previous" ] && [ -d "$previous" ]; then
    ln -sfhn "$previous" "$CURRENT"
    restart_web
    switched=false # the broken release is no longer live: the exit trap deletes it
  fi
  echo "$head" > "$STATE/failed-sha"
  printf '%s failed %s: did not start on the live port\n' "$(date -u +%FT%TZ)" "${head:0:12}" > "$STATE/last-result"
  exit 1
fi

echo "$head" > "$STATE/deployed-sha"
if [ -n "$previous" ]; then echo "$previous" > "$STATE/previous-release"; fi
# A successful (forced) deploy also ends a rollback hold.
rm -f "$STATE/failed-sha" "$STATE/hold"
printf '%s deployed %s (%s)\n' "$(date -u +%FT%TZ)" "${head:0:12}" "$id" > "$STATE/last-result"
log "live: $id"

# The restarted server has loaded no page code yet: the first request for each
# kind of page pays for that (seconds for a champion page, which is rendered
# per request), and with several deploys a day that request was usually a
# visitor's or a crawler's. Ask for one page of each kind here instead. Nothing
# below can fail the deploy.
warm_slug() { "$ROOT/node/bin/node" -e 'const d=require(process.argv[1]);console.log((d[process.argv[2]]||[])[0]?.slug||"")' "$rel/public/data/$1.json" "$1" 2>/dev/null || true; }
warm_champion=$(warm_slug champions)
warm_augment=$(warm_slug augments)
warm_started=$(date +%s)
for locale in "" /zh-TW /ko /fr; do
  for path in "" /champions /augments /items /tier-list /patch-notes \
    ${warm_champion:+"/champions/$warm_champion" "/champions/$warm_champion/plan" "/pick/$warm_champion"} \
    ${warm_augment:+"/augments/$warm_augment"}; do
    target="$locale$path"
    curl -s -o /dev/null --max-time 30 -H "Accept-Language: ${locale:+${locale#/},}en" "http://127.0.0.1:$LIVE_PORT${target:-/}" || true
  done
done
log "warmed in $(( $(date +%s) - warm_started ))s"

# Cloudflare keeps static pages for as long as Next.js says (up to a year), but
# flushing the entire zone on every rapid PR merge drops Googlebot back to cold
# origin fetches (2026-11-15 profit plan step 1). Previous releases' hashed
# .next/static chunks are carried over for 3 days above so cached HTML stays
# valid between purges. Routine deploys purge at most once every
# WASFUN_CF_PURGE_MIN_INTERVAL_SEC (default 6 h; set 0 to purge every deploy);
# --force and changes to data-publish or cache/env paths always purge at once.
CF_IMMEDIATE_PURGE_PATHS=(public/data/pipeline-status.json .env.production next.config.ts src/proxy.ts public/robots.txt public/ads.txt)
should_purge_cf() {
  local forced=$1 prev=$2 target=$3 last_purge=$4 now=$5 min_interval=$6 age
  if [ "$forced" = "true" ]; then
    echo "forced"
    return 0
  fi
  case "$min_interval" in
    ''|*[!0-9]*) min_interval=21600 ;;
  esac
  if [ "$min_interval" -le 0 ]; then
    echo "cooldown-off"
    return 0
  fi
  if [ -n "$prev" ] && git cat-file -e "$prev^{commit}" 2>/dev/null \
    && ! git diff --quiet "$prev" "$target" -- "${CF_IMMEDIATE_PURGE_PATHS[@]}"; then
    echo "immediate-path"
    return 0
  fi
  case "$last_purge" in
    ''|*[!0-9]*)
      echo "first-purge"
      return 0
      ;;
  esac
  age=$((now - last_purge))
  if [ "$age" -ge "$min_interval" ]; then
    echo "interval-elapsed"
    return 0
  fi
  return 1
}
if [ -n "${CF_API_TOKEN:-}" ] && [ -n "${CF_ZONE_ID:-}" ]; then
  cf_now=$(date +%s)
  cf_last=$(cat "$STATE/last-cf-purge" 2>/dev/null || true)
  cf_min_interval=${WASFUN_CF_PURGE_MIN_INTERVAL_SEC:-21600}
  if cf_reason=$(should_purge_cf "$force" "$deployed" "$head" "$cf_last" "$cf_now" "$cf_min_interval"); then
    if curl -fsS -X POST "https://api.cloudflare.com/client/v4/zones/$CF_ZONE_ID/purge_cache" \
      -H "Authorization: Bearer $CF_API_TOKEN" -H "Content-Type: application/json" \
      --data '{"purge_everything":true}' > /dev/null; then
      echo "$cf_now" > "$STATE/last-cf-purge"
      log "Cloudflare cache purged ($cf_reason)"
    else
      log "WARNING: Cloudflare purge failed; visitors may see the previous release until it expires"
    fi
  else
    log "Cloudflare cache purge skipped (last purge $((cf_now - cf_last))s ago < ${cf_min_interval}s; no immediate-purge path changed)"
  fi
else
  log "WARNING: CF_API_TOKEN / CF_ZONE_ID not set; Cloudflare cache was not purged"
fi

# Keep what is live plus the release it replaced (state/previous-release, the
# one rollback.sh goes back to). Without that record, keep the newest releases.
# Release names start with their UTC build time, so a name sort is age order.
current=$(readlink "$CURRENT")
keep_prev=$(cat "$STATE/previous-release" 2>/dev/null || true)
if [ -n "$keep_prev" ] && [ -d "$keep_prev" ]; then
  find "$RELEASES" -mindepth 1 -maxdepth 1 -type d | while read -r old; do
    [ "$old" = "$current" ] || [ "$old" = "$keep_prev" ] || rm -rf "$old"
  done
else
  find "$RELEASES" -mindepth 1 -maxdepth 1 -type d | sort -r | tail -n +$((KEEP_RELEASES + 1)) | while read -r old; do
    [ "$old" = "$current" ] || rm -rf "$old"
  done
fi
# The release kept for rollback does not need its page cache.
bash "$rel/deploy/mac-mini/clear-route-cache.sh" "$RELEASES" "$current" || log "WARNING: could not clear old page caches"
