#!/usr/bin/env bash
# Build and switch to the latest main on the Oracle VM.
#
# Run by wasfun-deploy.service every 5 minutes (wasfun-deploy.timer) through
# /usr/local/bin/wasfun-deploy, which fetches main and runs THIS file from
# main, so a merged change here takes effect on the next run. The VM pulls;
# nothing pushes to it, so deploys do not wait for the Mac mini runner and no
# deploy secret lives in GitHub.
#
#   deploy.sh            deploy origin/main if a web path changed
#   deploy.sh --force    deploy origin/main even if nothing web-facing changed
#
# It needs the app's environment, which wasfun-deploy.service loads from
# /etc/wasfun/web.env, so start it through systemd rather than by hand:
#   sudo systemctl start --no-block wasfun-deploy.service
# and to force a rebuild of the same commit (after changing web.env):
#   sudo touch /srv/wasfun/state/force && sudo systemctl start --no-block wasfun-deploy.service
#
# Contract (docs/operations/oracle-cloud.md):
# - Only commits that touch WEB_PATHS build, copying the Vercel dashboard's
#   Ignored Build Step, so data-only commits outside public/ cost nothing.
# - A release is built in its own directory while the old one keeps serving,
#   booted on a spare port and smoke-tested, and only then switched in.
# - A failed build is not retried for the same commit (state/failed-sha).
# - state/hold (made by rollback.sh) stops automatic deploys.
set -euo pipefail

ROOT=/srv/wasfun
GIT_DIR=$ROOT/repo.git
RELEASES=$ROOT/releases
STATE=$ROOT/state
SHARED=$ROOT/shared
KEEP_RELEASES=3
SMOKE_PORT=3001
LIVE_PORT=3000
# .env.production holds public build settings (NEXT_PUBLIC_*, baked in at build
# time), and this script is the build recipe: a change to either needs a build.
WEB_PATHS=(src public messages data/internal package.json package-lock.json next.config.ts tsconfig.json tsconfig.build.json
  .env.production deploy/oracle/deploy.sh scripts/fetch-icons.mjs scripts/build-overlay-changes.ts)
# Pages every release must serve before it goes live.
SMOKE_PATHS=(/en /zh-TW /de /en/champions /en/augments /en/tier-list /api/v1 /robots.txt /sitemap.xml /ads.txt)

export GIT_DIR
log() { printf '%s %s\n' "$(date -u +%FT%TZ)" "$*"; }

mkdir -p "$RELEASES" "$STATE" "$SHARED/images-cache"

force=false
[ "${1:-}" = "--force" ] && force=true
if [ -e "$STATE/force" ]; then
  force=true
  rm -f "$STATE/force"
fi
exec 9>"$STATE/deploy.lock"
if ! flock -n 9; then
  log "another deploy is running"
  exit 0
fi

if [ -e "$STATE/hold" ] && ! $force; then
  log "held by $STATE/hold ($(cat "$STATE/hold")); run deploy.sh --force or delete the file"
  exit 0
fi

head=$(git rev-parse refs/heads/main)
deployed=$(cat "$STATE/deployed-sha" 2>/dev/null || true)
failed=$(cat "$STATE/failed-sha" 2>/dev/null || true)

if ! $force; then
  if [ "$head" = "$deployed" ]; then
    exit 0
  fi
  if [ "$head" = "$failed" ]; then
    exit 0
  fi
  if [ -n "$deployed" ] && git cat-file -e "$deployed^{commit}" 2>/dev/null \
    && git diff --quiet "$deployed" "$head" -- "${WEB_PATHS[@]}"; then
    log "main at ${head:0:12}: no web path changed since ${deployed:0:12}; nothing to build"
    echo "$head" > "$STATE/deployed-sha"
    exit 0
  fi
fi

id="$(date -u +%Y%m%dT%H%M%SZ)-${head:0:12}"
rel="$RELEASES/$id"
log "building ${head:0:12} into $rel"
mkdir -p "$rel"

fail() {
  log "FAILED: $*"
  echo "$head" > "$STATE/failed-sha"
  printf '%s failed %s: %s\n' "$(date -u +%FT%TZ)" "${head:0:12}" "$*" > "$STATE/last-result"
  [ -n "${smoke_pid:-}" ] && kill "$smoke_pid" 2>/dev/null || true
  rm -rf "$rel"
  exit 1
}

git archive "$head" | tar -x -C "$rel" || fail "git archive"

# public/assets/icons is git-ignored and downloaded by prebuild; reuse the
# live copy so a build does not fetch every icon again.
if [ -d "$ROOT/current/public/assets/icons" ]; then
  mkdir -p "$rel/public/assets"
  cp -a "$ROOT/current/public/assets/icons" "$rel/public/assets/" || true
fi

# Which commit is serving, readable from outside:
# https://wasfun.lol/.well-known/wasfun-release.txt (Vercel answers 404).
mkdir -p "$rel/public/.well-known"
printf '%s\n%s\n' "$head" "$id" > "$rel/public/.well-known/wasfun-release.txt"

cd "$rel"
# Vercel's own variables must never reach a self-hosted build: VERCEL=1 would
# mount Vercel Analytics, whose endpoint does not exist here.
unset VERCEL VERCEL_ENV VERCEL_URL VERCEL_GIT_COMMIT_SHA NEXT_PUBLIC_VERCEL_ENV NEXT_PUBLIC_VERCEL_URL || true
export NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
export NODE_OPTIONS="${WASFUN_BUILD_NODE_OPTIONS:---max-old-space-size=6144}"

started=$(date +%s)
npm ci --no-audit --no-fund > "$STATE/build.log" 2>&1 || fail "npm ci (see $STATE/build.log)"
npm run build >> "$STATE/build.log" 2>&1 || fail "npm run build (see $STATE/build.log)"
unset NODE_OPTIONS
log "built in $(( $(date +%s) - started ))s"

# Optimised images survive deploys (keyed by URL and size, never by build).
rm -rf .next/cache/images
mkdir -p .next/cache
ln -s "$SHARED/images-cache" .next/cache/images

# Boot the new release on a spare port and check the pages that matter.
./node_modules/.bin/next start -H 127.0.0.1 -p "$SMOKE_PORT" > "$STATE/smoke.log" 2>&1 9>&- &
smoke_pid=$!
up=false
for _ in $(seq 1 60); do
  if curl -fsS -o /dev/null "http://127.0.0.1:$SMOKE_PORT/robots.txt"; then up=true; break; fi
  sleep 2
done
$up || fail "release did not start (see $STATE/smoke.log)"
for path in "${SMOKE_PATHS[@]}"; do
  code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 60 "http://127.0.0.1:$SMOKE_PORT$path")
  [ "$code" = "200" ] || fail "smoke $path answered $code"
done
# A 200 response could still be an HTML fallback; verify the actual seller file.
curl -fsS --max-time 10 "http://127.0.0.1:$SMOKE_PORT/ads.txt" \
  | cmp -s - "$rel/public/ads.txt" || fail "smoke /ads.txt mismatches the authorized seller file"
kill "$smoke_pid"; wait "$smoke_pid" 2>/dev/null || true
smoke_pid=

# Switch. The old release stays on disk for rollback.sh.
previous=$(readlink -f "$ROOT/current" 2>/dev/null || true)
ln -sfn "$rel" "$ROOT/current.new"
mv -T "$ROOT/current.new" "$ROOT/current"
sudo /usr/bin/systemctl restart wasfun-web.service

live=false
for _ in $(seq 1 60); do
  if curl -fsS -o /dev/null "http://127.0.0.1:$LIVE_PORT/en"; then live=true; break; fi
  sleep 2
done
if ! $live; then
  log "new release did not come up on :$LIVE_PORT; switching back to $previous"
  if [ -n "$previous" ] && [ -d "$previous" ]; then
    ln -sfn "$previous" "$ROOT/current.new"
    mv -T "$ROOT/current.new" "$ROOT/current"
    sudo /usr/bin/systemctl restart wasfun-web.service
  fi
  echo "$head" > "$STATE/failed-sha"
  printf '%s failed %s: did not start on the live port\n' "$(date -u +%FT%TZ)" "${head:0:12}" > "$STATE/last-result"
  exit 1
fi

echo "$head" > "$STATE/deployed-sha"
# A successful (forced) deploy also ends a rollback hold.
rm -f "$STATE/failed-sha" "$STATE/hold"
printf '%s deployed %s (%s)\n' "$(date -u +%FT%TZ)" "${head:0:12}" "$id" > "$STATE/last-result"
log "live: $id"

# Cloudflare keeps static pages for as long as Next.js says (up to a year), so
# every switch must empty its cache. deploy.env holds a token that can only
# purge this zone.
if [ -n "${CF_API_TOKEN:-}" ] && [ -n "${CF_ZONE_ID:-}" ]; then
  if curl -fsS -X POST "https://api.cloudflare.com/client/v4/zones/$CF_ZONE_ID/purge_cache" \
    -H "Authorization: Bearer $CF_API_TOKEN" -H "Content-Type: application/json" \
    --data '{"purge_everything":true}' > /dev/null; then
    log "Cloudflare cache purged"
  else
    log "WARNING: Cloudflare purge failed; visitors may see the previous release until it expires"
  fi
else
  log "WARNING: CF_API_TOKEN / CF_ZONE_ID not set; Cloudflare cache was not purged"
fi

# Keep the newest releases plus whatever is live.
current=$(readlink -f "$ROOT/current")
# Release names start with their UTC build time, so a name sort is age order.
find "$RELEASES" -mindepth 1 -maxdepth 1 -type d | sort -r | tail -n +$((KEEP_RELEASES + 1)) | while read -r old; do
  [ "$old" = "$current" ] || rm -rf "$old"
done
