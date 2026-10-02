#!/bin/bash
# Round 3 (runbook section 22): the fixed replay, and the same replay from four fresh checkouts in different states
# (the round-1 Q19 blocker: a candidate depended on what the checkout already held). Round 2's script, with this
# round's names (.frozen-fixed-r3, <scratch>/r3-replays) and its comparison with round 2's replay. Every replay
# reads the frozen archive only, with ARAMGG_DATA_API_KEY and WASFUN_ARAMGG_LANE unset and the network denied by
# sandbox-exec; --replay never fetches. Writes, beside this script: sandbox-control.log, replay.log, cmp.log, sha256.txt,
# checkouts.log. Usage (from the worktree, env.sh sourced): bash replays.sh
set -u
unset ARAMGG_DATA_API_KEY WASFUN_ARAMGG_LANE
HERE=$(cd "$(dirname "$0")" && pwd)
SANDBOX='(version 1)(allow default)(deny network*)'
SHA=$(git -C "$W" rev-parse HEAD)
OUT="$W/.frozen-fixed-r3"
TMP="$SP/r3-replays"
FILES="augment-stats-feed.json champion-build-feed.json stats-snapshots/2026-09-26/augment-stats-feed.json.gz stats-snapshots/2026-09-26/champion-build-feed.json.gz"
replay() {  # replay CHECKOUT CANDIDATE_DIR
  (cd "$1" && sandbox-exec -p "$SANDBOX" env -u ARAMGG_DATA_API_KEY -u WASFUN_ARAMGG_LANE python3 scripts/fetch_aramgg_stats.py \
    --enable --replay --expect-champions 173 --archive-dir "$FROZEN/archive" --candidate-dir "$2" --as-of "$AS_OF" 2>&1)
  echo "exit $?"
}
tree() { (cd "$1" && find . -type f | sed 's|^\./||' | LC_ALL=C sort | while read -r f; do shasum -a 256 "$f"; done); }

{ echo "# positive control: the same sandbox profile refuses an outbound connection"
  sandbox-exec -p "$SANDBOX" python3 -c "
import socket
try:
    socket.create_connection(('1.1.1.1', 443), timeout=5); print('CONNECTED: the sandbox does not deny the network')
except OSError as e:
    print(f'refused: {type(e).__name__}: {e}')"; } > "$HERE/sandbox-control.log" 2>&1

[ -e "$OUT" ] && { echo "$OUT exists"; exit 9; }
{ echo "# HEAD $SHA"
  echo "# env: ARAMGG_DATA_API_KEY ${ARAMGG_DATA_API_KEY:+set}${ARAMGG_DATA_API_KEY:-unset}, WASFUN_ARAMGG_LANE ${WASFUN_ARAMGG_LANE:+set}${WASFUN_ARAMGG_LANE:-unset}"
  echo "# cmd (in \$W): sandbox-exec -p '$SANDBOX' env -u ARAMGG_DATA_API_KEY -u WASFUN_ARAMGG_LANE python3 scripts/fetch_aramgg_stats.py --enable --replay --expect-champions 173 --archive-dir \$FROZEN/archive --candidate-dir \$W/.frozen-fixed-r3 --as-of $AS_OF"
  replay "$W" "$OUT"; } > "$HERE/replay.log"

{ echo "# cmp: the paid run's own candidate, round 2's fixed replay (50f3575), this replay (no output = identical)"
  for f in $FILES; do
    echo "\$ cmp \$FROZEN/candidate/$f .frozen-fixed-r3/$f"; cmp "$FROZEN/candidate/$f" "$OUT/$f"; echo "exit $?"
  done
  for f in $FILES; do
    echo "\$ cmp .frozen-fixed-r2/$f .frozen-fixed-r3/$f"; cmp "$W/.frozen-fixed-r2/$f" "$OUT/$f"; echo "exit $?"
  done
  echo "# file sets"; echo "paid run: $(cd "$FROZEN/candidate" && find . -type f | LC_ALL=C sort | tr '\n' ' ')"
  echo "this replay: $(cd "$OUT" && find . -type f | LC_ALL=C sort | tr '\n' ' ')"; } > "$HERE/cmp.log" 2>&1
(cd "$OUT" && shasum -a 256 $FILES) > "$HERE/sha256.txt"

# the same replay from four fresh checkouts of $SHA (git archive, so nothing of the worktree comes along)
rm -rf "$TMP" && mkdir -p "$TMP"
{ echo "# HEAD $SHA; each checkout is a fresh 'git archive $SHA' in <scratch>/r3-replays/<state>/repo; each replay writes"
  echo "# <scratch>/r3-replays/<state>/candidate; same archive and --as-of; the result must equal .frozen-fixed-r3 file for file"
  for state in clean holds-this-candidate holds-the-paid-runs-candidate same-observation-seen-earlier; do
    repo="$TMP/$state/repo"; mkdir -p "$repo"
    git -C "$W" archive "$SHA" | tar -x -C "$repo"
    case $state in
      holds-this-candidate)  # this lane's feeds and its snapshots of the day, as promotion would leave them
        (cd "$OUT" && for f in $FILES; do mkdir -p "$repo/data/internal/$(dirname "$f")"; cp "$f" "$repo/data/internal/$f"; done) ;;
      holds-the-paid-runs-candidate)  # this lane's snapshots of the day with other bytes (the old slim's)
        (cd "$FROZEN/candidate" && for f in $FILES; do mkdir -p "$repo/data/internal/$(dirname "$f")"; cp "$f" "$repo/data/internal/$f"; done) ;;
      same-observation-seen-earlier)  # this lane's feeds of the same observation, first seen a week earlier
        python3 - "$OUT" "$repo/data/internal" <<'PY'
import json, sys
from pathlib import Path
for name in ("augment-stats-feed.json", "champion-build-feed.json"):
    doc = json.loads((Path(sys.argv[1]) / name).read_text(encoding="utf-8"))
    doc["observationFirstSeenAt"] = "2026-09-24T00:00:00+00:00"
    (Path(sys.argv[2]) / name).write_text(json.dumps(doc, ensure_ascii=False), encoding="utf-8")
PY
        ;;
    esac
    echo; echo "## $state"
    echo "# data/internal before: the feeds and the snapshots of 2026-09-26 (sha256, provider, data version, first seen)"
    (cd "$repo/data/internal" && for f in $FILES; do [ -f "$f" ] && python3 -c "
import gzip, hashlib, json, sys
raw = open(sys.argv[1], 'rb').read()
d = json.loads(gzip.decompress(raw) if sys.argv[1].endswith('.gz') else raw)
print(hashlib.sha256(raw).hexdigest()[:16], sys.argv[1], (d.get('provenance') or {}).get('provider'), d.get('dataVersion'), d.get('observationFirstSeenAt'))" "$f"; done)
    before=$(tree "$repo/data/internal" | shasum -a 256)
    replay "$repo" "$TMP/$state/candidate" | /usr/bin/grep -E '^roster gate|^exit|Error|error'
    after=$(tree "$repo/data/internal" | shasum -a 256)
    echo "# data/internal unchanged by the replay: $([ "$before" = "$after" ] && echo yes || echo NO)"
    echo "# candidate files: $(cd "$TMP/$state/candidate" && find . -type f | LC_ALL=C sort | tr '\n' ' ')"
    for f in $FILES; do cmp "$OUT/$f" "$TMP/$state/candidate/$f" && echo "identical  $f"; done
    [ "$(tree "$TMP/$state/candidate")" = "$(tree "$OUT")" ] && echo "RESULT $state: identical file set and sha256" || echo "RESULT $state: DIFFERS"
  done; } > "$HERE/checkouts.log" 2>&1
/usr/bin/grep -E "^RESULT|unchanged" "$HERE/checkouts.log"
