#!/bin/bash
# The deterministic verifier at the worktree's HEAD, recorded for the review.   run-verifier.sh OUT_DIR [--bundle]
#
# Runs scripts/verify_aramgg_present.py on the frozen candidate, the compiled artifacts and the reference dumps
# (~/wasfun-preservation), with the gates record this bundle commits and origin/main's catalog and roster (written to
# OUT_DIR/current/), in an environment of PATH, HOME, LC_ALL and a fresh TMPDIR under OUT_DIR (removed after): no
# ARAMGG key, no lane switch. With --bundle it also scans the committed review bundle for member evidence (the run
# after the reviews). Writes OUT_DIR/{verdict.json,stdout.txt,command.txt,run.json}. Off the repository: the verdict
# names rows.
set -u
W=/Users/jason/Desktop/mayhem-oracle-worktrees/wasfun-aramgg-model-c
DOCS=docs/reviews/2026-10-05-aramgg-model-c-clean
PY311=/private/tmp/claude-501/-Users-jason/86561ef0-14b5-4770-889d-0c3cddc3e3e0/scratchpad/venv311/bin/python
PY39=/Library/Developer/CommandLineTools/usr/bin/python3
P=$HOME/wasfun-preservation
CAND=$P/aramgg-data-ready-2026-10-04/candidate-r3
REF=$P/aramgg-data-ready-2026-10-04/reference
ARTS=$P/aramgg-model-c-clean/artifacts
OUT=$1
for v in ARAMGG_DATA_API_KEY WASFUN_ARAMGG_LANE; do
  if [ -n "$(eval echo "\${$v+x}")" ]; then echo "$v is set: refusing" >&2; exit 3; fi
done
mkdir -p "$OUT/current"
OUT=$(cd "$OUT" && pwd -P)
for n in augments champions; do /usr/bin/git -C "$W" show "origin/main:public/data/$n.json" > "$OUT/current/$n.json" || exit 4; done
BUNDLE=false
EXTRA=()
if [ "${2:-}" = "--bundle" ]; then BUNDLE=true; EXTRA=(--bundle "$W/$DOCS"); fi
ARGS=(-B scripts/verify_aramgg_present.py --candidate "$CAND" --artifacts "$ARTS" --reference "$REF/reference-dump.json"
      --reference-posteriors "$REF/reference-posteriors.json" --gates "$W/$DOCS/gates/gates.json" --out "$OUT/verdict.json"
      --current-augments "$OUT/current/augments.json" --current-champions "$OUT/current/champions.json"
      --second-python "$PY39" ${EXTRA[@]+"${EXTRA[@]}"})
T=$(mktemp -d "$OUT/tmp.XXXXXX")
echo "cd $W && env -i PATH=/usr/bin:/bin HOME=\$HOME LC_ALL=C TMPDIR=<a fresh directory> $PY311 ${ARGS[*]}" > "$OUT/command.txt"
HEAD=$(/usr/bin/git -C "$W" rev-parse HEAD)
BASE=$(/usr/bin/git -C "$W" merge-base HEAD origin/main)
START=$(TZ=Asia/Taipei date '+%Y-%m-%d %H:%M:%S %z')
S=$(date +%s)
(cd "$W" && env -i PATH=/usr/bin:/bin HOME="$HOME" LC_ALL=C TMPDIR="$T" "$PY311" "${ARGS[@]}") > "$OUT/stdout.txt" 2>&1
CODE=$?
END=$(TZ=Asia/Taipei date '+%Y-%m-%d %H:%M:%S %z')
/bin/chmod -R u+w "$T" && rm -rf "$T"
GATES_HEAD=$(/usr/bin/python3 -c "import json,sys; print(json.load(open(sys.argv[1]))['head'])" "$W/$DOCS/gates/gates.json")
cat > "$OUT/run.json" <<JSON
{"head": "$HEAD", "base": "$BASE", "gatesHead": "$GATES_HEAD", "exit": $CODE, "bundleScanned": $BUNDLE,
 "started": "$START", "ended": "$END", "seconds": $(( $(date +%s) - S ))}
JSON
/usr/bin/tail -1 "$OUT/stdout.txt"
exit $CODE
