#!/usr/bin/env bash
# Put the previous release back on the Mac mini and stop automatic deploys.
#
#   sudo -u _wasfun bash /opt/wasfun/bin/rollback.sh
#   sudo -u _wasfun bash /opt/wasfun/bin/rollback.sh 20261108T101500Z-0c110cb1a2b3   # a named release
#
# Writes state/hold so the next deploy run does not rebuild the commit that
# was just rolled back. Resume with: sudo rm /opt/wasfun/state/hold (the next
# commit on main then deploys), or force a deploy (deploy.sh header).
set -euo pipefail

ROOT=/opt/wasfun
RELEASES=$ROOT/releases
STATE=$ROOT/state
CURRENT=$ROOT/shared/current   # $ROOT/current -> shared/current (see deploy.sh)
. "$ROOT/bin/env.sh"
load_env_file /etc/wasfun/deploy.env

current=$(readlink "$CURRENT")
if [ -n "${1:-}" ]; then
  target="$RELEASES/$1"
else
  # Newest release older than the live one (names start with the build time).
  target=$(find "$RELEASES" -mindepth 1 -maxdepth 1 -type d | sort -r \
    | awk -v cur="$current" 'found { print; exit } $0 == cur { found = 1 }')
fi

if [ -z "$target" ] || [ ! -d "$target" ]; then
  echo "No release to roll back to. Releases on disk:" >&2
  ls -1 "$RELEASES" >&2
  exit 1
fi

LOCK=$STATE/deploy.lock.d
if ! mkdir "$LOCK" 2>/dev/null; then
  echo "A deploy is running (pid $(cat "$LOCK/pid" 2>/dev/null)); try again when it ends." >&2
  exit 1
fi
trap 'rm -rf "$LOCK"' EXIT
echo $$ > "$LOCK/pid"

ln -sfhn "$target" "$CURRENT"
pid=$(cat "$STATE/web.pid" 2>/dev/null || true)
[ -n "$pid" ] && kill "$pid" 2>/dev/null || true
printf 'rolled back to %s at %s\n' "$(basename "$target")" "$(date -u +%FT%TZ)" > "$STATE/hold"
cp "$STATE/hold" "$STATE/last-result"

for _ in $(seq 1 60); do
  if curl -fsS -o /dev/null "http://127.0.0.1:${WASFUN_PORT:-3300}/en"; then break; fi
  sleep 2
done

if [ -n "${CF_API_TOKEN:-}" ] && [ -n "${CF_ZONE_ID:-}" ]; then
  curl -fsS -X POST "https://api.cloudflare.com/client/v4/zones/$CF_ZONE_ID/purge_cache" \
    -H "Authorization: Bearer $CF_API_TOKEN" -H "Content-Type: application/json" \
    --data '{"purge_everything":true}' > /dev/null && echo "Cloudflare cache purged"
fi

echo "Live: $(basename "$target"). Automatic deploys are on hold until you delete $STATE/hold."
