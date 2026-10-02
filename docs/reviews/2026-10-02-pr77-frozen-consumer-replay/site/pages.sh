#!/bin/bash
# The five representative champion pages and the synergy API as an anonymous visitor sees them, for one build.
# suite.sh's own page fetch asked for /en/champions/<slug>, which answers 307 (en is the default locale and
# unprefixed); this re-fetches the unprefixed pages for the candidate worktree, whose suite ran before the fix.
#
#   pages.sh <worktree> <out dir> <port> <name> [env...]   (env, e.g. WASFUN_AUGMENT_STATS=off, applies to build and server)
unset ARAMGG_DATA_API_KEY WASFUN_ARAMGG_LANE
WT=$1; OUT=$2; PORT=$3; NAME=$4; shift 4
cd "$WT" || exit 2
LOG=$OUT/$NAME-fetches.log
{ echo "worktree HEAD $(git rev-parse HEAD); env: ${*:-(none)}"; /usr/bin/shasum -a 256 data/internal/augment-stats-feed.json data/internal/champion-build-feed.json; } > "$LOG"
env "$@" npm run build > "$OUT/$NAME-build.log" 2>&1
echo "build exit=$?" >> "$LOG"
env "$@" ./node_modules/.bin/next start -p "$PORT" > "$OUT/$NAME-server.log" 2>&1 &
pid=$!
for _ in $(seq 1 120); do
  [ "$(/usr/bin/curl -s -o /dev/null -w '%{http_code}' "http://localhost:$PORT/")" = 200 ] && break
  sleep 1
done
for slug in yasuo jinx lux leona yuumi; do
  /usr/bin/curl -s -o "$OUT/$NAME-page-$slug.html" -w "GET /champions/$slug %{http_code}\n" "http://localhost:$PORT/champions/$slug"
done >> "$LOG"
for id in ARAM_MountainSoul Ability_SelfAOE_DoubleCast; do
  /usr/bin/curl -s -w "  <- GET /api/augments/synergy?id=$id %{http_code}\n" "http://localhost:$PORT/api/augments/synergy?id=$id&locale=en"
done >> "$LOG"
kill "$pid"; wait "$pid" 2>/dev/null
echo "done $(date -u +%Y-%m-%dT%H:%M:%SZ)" >> "$LOG"
