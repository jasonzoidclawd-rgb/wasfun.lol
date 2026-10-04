#!/bin/bash
# The repository gates of the ARAMGG data-ready review (docs/reviews/2026-10-04-aramgg-data-ready).
#
#   run-gates.sh HEAD_DIR BASE_DIR OUT_DIR PY311 PY39
#
# Runs every gate at HEAD_DIR (the branch) and the counted ones at BASE_DIR (a worktree of the d3c890e checkpoint),
# each with ARAMGG_DATA_API_KEY and WASFUN_ARAMGG_LANE removed from its environment (its log records both absent) and
# the network denied by sandbox-exec except loopback (scripts/test_aramgg_client.py serves its fake provider on
# 127.0.0.1). The first gate, sandbox-control, proves that profile refuses an outside connect and name lookups and
# allows loopback. Writes OUT_DIR/logs/<gate>.log and OUT_DIR/gates.json (each log's sha256), which
# scripts/verify_aramgg_present.py reads. Refuses to start if either variable is set.
set -u
HEADW=$1 BASEW=$2 OUT=$3 PY311=$4 PY39=$5
CAND=$HEADW/.frozen-fixed-r3
ORIG=$HOME/wasfun-preservation/aramgg-paid-36798238905/extracted/candidate
SANDBOX='(version 1)(allow default)(deny network*)(allow network-bind (local ip "localhost:*"))(allow network-inbound (local ip "localhost:*"))(allow network-outbound (remote ip "localhost:*"))'
for v in ARAMGG_DATA_API_KEY WASFUN_ARAMGG_LANE; do
  if [ -n "$(eval echo "\${$v+x}")" ]; then echo "$v is set: refusing to run the gates" >&2; exit 3; fi
done
mkdir -p "$OUT/logs"
: > "$OUT/gates.tsv"

gate() {  # gate ID DIR COMMAND: COMMAND runs in DIR under bash, network denied, key and lane unset
  local id=$1 dir=$2 cmd=$3 log rev start code
  log="logs/${id//:/-}.log"
  rev=$(/usr/bin/git -C "$dir" rev-parse HEAD)
  start=$(date +%s)
  {
    echo "gate: $id"
    echo "rev: $rev"
    echo "dir: $dir"
    echo "cmd: $cmd"
    echo "sandbox: $SANDBOX"
    echo "started: $(TZ=Asia/Taipei date '+%Y-%m-%d %H:%M:%S %z') Asia/Taipei"
    (cd "$dir" && env -u ARAMGG_DATA_API_KEY -u WASFUN_ARAMGG_LANE NEXT_TELEMETRY_DISABLED=1 \
       NPM_CONFIG_UPDATE_NOTIFIER=false ICON_FETCH_DEADLINE_MS=5000 \
       /usr/bin/sandbox-exec -p "$SANDBOX" /bin/bash -c '
         for v in ARAMGG_DATA_API_KEY WASFUN_ARAMGG_LANE; do
           if [ -n "$(eval echo "\${$v+x}")" ]; then echo "env $v: set"; else echo "env $v: absent"; fi
         done
         echo "---"
         '"$cmd" 2>&1)
    code=$?
    echo "---"
    echo "exit $code"
  } > "$OUT/$log"
  code=$(tail -1 "$OUT/$log" | awk '{print $2}')
  printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\n' "$id" "$rev" "$dir" "$cmd" "$code" "$log" "$(( $(date +%s) - start ))" >> "$OUT/gates.tsv"
  echo "$id exit=$code secs=$(( $(date +%s) - start ))"
}

cat > "$OUT/sandbox-control.py" <<'CONTROL'
import socket
s = socket.socket(); s.bind(("127.0.0.1", 0)); s.listen(1)
c = socket.socket(); c.connect(s.getsockname()); a, _ = s.accept(); c.sendall(b"ok")
assert a.recv(2) == b"ok"; print("loopback: bind, connect and accept work")
try:
    e = socket.socket(); e.settimeout(5); e.connect(("192.0.2.1", 9))
    raise SystemExit("outside connect was NOT denied")
except PermissionError as x:
    print("outside connect 192.0.2.1:9 denied:", x)
try:
    socket.getaddrinfo("example.com", 443)
    raise SystemExit("name lookup was NOT denied")
except socket.gaierror as x:
    print("name lookup example.com denied:", x)
CONTROL
gate "sandbox-control" "$HEADW" "cat $OUT/sandbox-control.py && echo --- && $PY311 -B $OUT/sandbox-control.py"

FROZEN_VITEST="src/lib/__tests__/aramgg-synergy-provenance.test.ts src/lib/__tests__/aramgg-pair-display.test.ts src/lib/__tests__/champion-page-ranked-wr.test.ts src/lib/__tests__/broadcast-augment-stats.test.ts src/lib/__tests__/champion-augment-pair-stats.test.ts"

for side in base head; do
  if [ $side = base ]; then dir=$BASEW; else dir=$HEADW; fi
  gate "$side:frozen-consumer-vitest" "$dir" "ARAMGG_CANDIDATE=$CAND ./node_modules/.bin/vitest run $FROZEN_VITEST --reporter=verbose"
  gate "$side:frozen-consumer-python" "$dir" "cd scripts && ARAMGG_CANDIDATE=$CAND ARAMGG_ORIGINAL_CANDIDATE=$ORIG $PY311 -B -m unittest -v test_aramgg_mapping test_stats_snapshots"
  gate "$side:vitest-full" "$dir" "./node_modules/.bin/vitest run --reporter=verbose"
  gate "$side:python-discover" "$dir" "cd scripts && $PY311 -B -m unittest discover -p 'test_*.py'"
  gate "$side:tsc" "$dir" "./node_modules/.bin/tsc --noEmit -p tsconfig.json"
done
gate "head:present-unittest-py311" "$HEADW" "cd scripts && $PY311 -B -m unittest -v test_aramgg_present"
gate "head:present-unittest-py39" "$HEADW" "cd scripts && $PY39 -B -m unittest -v test_aramgg_present"
gate "head:model-pytest" "$HEADW" "$PY311 -B -m pytest scripts/model/tests -q -p no:cacheprovider"
gate "head:lint" "$HEADW" "npm run lint"
gate "head:build" "$HEADW" "npm run build"
gate "head:public-boundary" "$HEADW" "$PY311 -B scripts/verify_public_bundle_boundary.py"
gate "head:rendered-html-lint" "$HEADW" "$PY311 -B scripts/lint_rendered_html.py"

"$PY311" - "$OUT" "$HEADW" "$BASEW" "$CAND" "$ORIG" "$SANDBOX" <<'PY'
import hashlib, json, subprocess, sys
from pathlib import Path
out, head, base, cand, orig, sandbox = sys.argv[1:]
out = Path(out)
gates = []
for line in (out / "gates.tsv").read_text().splitlines():
    gid, rev, d, cmd, code, log, secs = line.split("\t")
    text = (out / log).read_text(errors="replace")
    absent = "env ARAMGG_DATA_API_KEY: absent" in text and "env WASFUN_ARAMGG_LANE: absent" in text
    gates.append({"id": gid, "rev": rev, "dir": d, "cmd": cmd, "exit": int(code), "log": log, "seconds": int(secs),
                  "sha256": hashlib.sha256((out / log).read_bytes()).hexdigest(), "envAbsent": absent,
                  "networkDenied": f"sandbox: {sandbox}" in text})
rev = lambda d: subprocess.run(["/usr/bin/git", "-C", d, "rev-parse", "HEAD"], capture_output=True, text=True, check=True).stdout.strip()
doc = {"schemaVersion": 1, "head": rev(head), "base": rev(base), "candidate": cand, "originalCandidate": orig,
       "env": {"ARAMGG_DATA_API_KEY": "absent", "WASFUN_ARAMGG_LANE": "absent"}, "sandbox": sandbox, "gates": gates}
(out / "gates.json").write_text(json.dumps(doc, indent=1) + "\n")
print("gates.json:", len(gates), "gates;", sum(g["exit"] != 0 for g in gates), "non-zero exits")
PY
