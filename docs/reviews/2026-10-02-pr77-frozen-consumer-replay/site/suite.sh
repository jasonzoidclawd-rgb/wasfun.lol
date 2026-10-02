#!/bin/bash
# Section 24 gates (the proof run's section 16 suite) in one worktree, in order, each step's full output kept.
#
#   suite.sh <worktree> <out dir> <port>
#
# Writes <out dir>/<step>.log and <out dir>/summary.txt ("<step> exit=N secs=S"). The kill-switch crawls run
# against `next start` of the build before them; with the server up, the five representative champion pages and
# the synergy API for the two augments the reviewers cited are fetched too. ARAMGG is never contacted: the key
# and the lane are unset, and nothing here runs the ARAMGG lane.
unset ARAMGG_DATA_API_KEY WASFUN_ARAMGG_LANE
WT=$1; OUT=$2; PORT=$3
mkdir -p "$OUT"; cd "$WT" || exit 2
SUMMARY=$OUT/summary.txt
{ echo "worktree HEAD $(git rev-parse HEAD)"; echo "data/internal feeds:"; /usr/bin/shasum -a 256 data/internal/augment-stats-feed.json data/internal/champion-build-feed.json data/internal/stats-snapshots/*/augment-stats-feed.json.gz data/internal/stats-snapshots/*/champion-build-feed.json.gz 2>/dev/null; } > "$SUMMARY"

step() {  # step <name> <command...>
  local name=$1; shift
  local t0=$SECONDS
  "$@" > "$OUT/$name.log" 2>&1
  local rc=$?
  echo "$name exit=$rc secs=$((SECONDS - t0))" | tee -a "$SUMMARY"
}

serve() {  # serve <name> <expect> [env...]: next start, crawl, page fetches, stop
  local name=$1 expect=$2; shift 2
  env "$@" ./node_modules/.bin/next start -p "$PORT" > "$OUT/$name-server.log" 2>&1 &
  local pid=$!
  for _ in $(seq 1 120); do
    [ "$(/usr/bin/curl -s -o /dev/null -w '%{http_code}' "http://localhost:$PORT/")" = 200 ] && break
    sleep 1
  done
  step "$name" python3 scripts/verify_kill_switch.py --base "http://localhost:$PORT" --expect "$expect" --report "$OUT/$name-report.json"
  for slug in yasuo jinx lux leona yuumi; do  # en is the default locale and unprefixed: /en/... answers 307 to /...
    /usr/bin/curl -s -o "$OUT/$name-page-$slug.html" -w "GET /champions/$slug %{http_code}\n" "http://localhost:$PORT/champions/$slug"
  done >> "$OUT/$name-fetches.log"
  for id in ARAM_MountainSoul Ability_SelfAOE_DoubleCast; do
    /usr/bin/curl -s -w "  <- GET /api/augments/synergy?id=$id %{http_code}\n" "http://localhost:$PORT/api/augments/synergy?id=$id&locale=en"
  done >> "$OUT/$name-fetches.log"
  kill "$pid"; wait "$pid" 2>/dev/null
}

step npm-test npm test
step lint npm run lint
step validate-feeds python3 scripts/validate_stats_feeds.py
step build npm run build
step boundary python3 scripts/verify_public_bundle_boundary.py
step rendered-lint python3 scripts/lint_rendered_html.py
serve killswitch-on on
step build-off env WASFUN_AUGMENT_STATS=off npm run build
serve killswitch-off off WASFUN_AUGMENT_STATS=off
step overlay-test bash -c "cd overlay && npm test"
step overlay-build bash -c "cd overlay && npm run build"
step overlay-audit bash -c "cd overlay && npm run audit:windows-artifact"
step py-unittest bash -c 'cd scripts && python3 -m unittest discover -p "test_*.py"'
step py-model python3 -m pytest scripts/model/tests -q
echo "git status --short after the suite:" >> "$SUMMARY"; git status --short >> "$SUMMARY"
echo "done $(date -u +%Y-%m-%dT%H:%M:%SZ)" >> "$SUMMARY"
