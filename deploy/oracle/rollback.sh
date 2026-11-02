#!/usr/bin/env bash
# Put the previous release back on the Oracle VM and stop automatic deploys.
#
#   sudo -u wasfun bash /srv/wasfun/current/deploy/oracle/rollback.sh
#   sudo -u wasfun bash .../rollback.sh 20261102T101500Z-0c110cb1a2b3   # a named release
#
# Writes state/hold so the next timer run does not rebuild the commit that was
# just rolled back. Resume with: rm /srv/wasfun/state/hold (the next commit on
# main then deploys), or deploy.sh --force to rebuild main now.
#
# Rolling all the way back to Vercel is a DNS change, not this script:
# docs/operations/oracle-cloud.md "Rollback".
set -euo pipefail

ROOT=/srv/wasfun
RELEASES=$ROOT/releases
STATE=$ROOT/state

current=$(readlink -f "$ROOT/current")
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

exec 9>"$STATE/deploy.lock"
flock 9

ln -sfn "$target" "$ROOT/current.new"
mv -T "$ROOT/current.new" "$ROOT/current"
sudo /usr/bin/systemctl restart wasfun-web.service
printf 'rolled back to %s at %s\n' "$(basename "$target")" "$(date -u +%FT%TZ)" > "$STATE/hold"
cp "$STATE/hold" "$STATE/last-result"

for _ in $(seq 1 60); do
  if curl -fsS -o /dev/null http://127.0.0.1:3000/en; then break; fi
  sleep 2
done

if [ -r /etc/wasfun/deploy.env ]; then
  set -a; . /etc/wasfun/deploy.env; set +a
fi
if [ -n "${CF_API_TOKEN:-}" ] && [ -n "${CF_ZONE_ID:-}" ]; then
  curl -fsS -X POST "https://api.cloudflare.com/client/v4/zones/$CF_ZONE_ID/purge_cache" \
    -H "Authorization: Bearer $CF_API_TOKEN" -H "Content-Type: application/json" \
    --data '{"purge_everything":true}' > /dev/null && echo "Cloudflare cache purged"
fi

echo "Live: $(basename "$target"). Automatic deploys are on hold until you delete $STATE/hold."
