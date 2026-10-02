#!/bin/bash
# Negative control for checkouts.log: the same four checkout states and the same replay, at round 1's code (a6f8abc,
# before round 2's fix of the round-1 Q19 blocker), compared with this round's replay (.frozen-fixed-r3, byte-identical
# to round 2's .frozen-fixed-r2 and round 1's .frozen-fixed). Round 2's script, with this round's names. Same
# environment and sandbox as replays.sh. Writes checkouts-negative.log beside this script.
# Usage (from the worktree, env.sh sourced): bash negative-checkouts.sh
set -u
unset ARAMGG_DATA_API_KEY WASFUN_ARAMGG_LANE
HERE=$(cd "$(dirname "$0")" && pwd)
SANDBOX='(version 1)(allow default)(deny network*)'
SHA=$(git -C "$W" rev-parse a6f8abc)
OUT="$W/.frozen-fixed-r3"
TMP="$SP/r3-replays-negative"
FILES="augment-stats-feed.json champion-build-feed.json stats-snapshots/2026-09-26/augment-stats-feed.json.gz stats-snapshots/2026-09-26/champion-build-feed.json.gz"
replay() {  # replay CHECKOUT CANDIDATE_DIR
  (cd "$1" && sandbox-exec -p "$SANDBOX" env -u ARAMGG_DATA_API_KEY -u WASFUN_ARAMGG_LANE python3 scripts/fetch_aramgg_stats.py \
    --enable --replay --expect-champions 173 --archive-dir "$FROZEN/archive" --candidate-dir "$2" --as-of "$AS_OF" 2>&1)
  echo "exit $?"
}
tree() { (cd "$1" && find . -type f | sed 's|^\./||' | LC_ALL=C sort | while read -r f; do shasum -a 256 "$f"; done); }

# the same replay from four fresh checkouts of $SHA (git archive, so nothing of the worktree comes along)
rm -rf "$TMP" && mkdir -p "$TMP"
{ echo "# code $SHA (round 1, before round 2's fix); each checkout is a fresh 'git archive $SHA' in <scratch>/r3-replays-negative/<state>/repo; each replay writes"
  echo "# <scratch>/r3-replays-negative/<state>/candidate; same archive and --as-of; the result must equal .frozen-fixed-r3 file for file"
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
  done; } > "$HERE/checkouts-negative.log" 2>&1
/usr/bin/grep -E "^RESULT|unchanged" "$HERE/checkouts-negative.log"
