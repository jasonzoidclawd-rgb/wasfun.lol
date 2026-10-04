#!/bin/bash
# The repository gates of the clean Model C integration (docs/reviews/2026-10-05-aramgg-model-c-clean).
#
#   run-gates.sh HEAD_DIR BASE_DIR OUT_DIR PY311 PY39
#
# Runs every gate at HEAD_DIR (the branch, committed) and the counted ones at BASE_DIR (a checkout of main where the
# branch left it: HEAD_DIR's merge base with origin/main), each with ARAMGG_DATA_API_KEY and WASFUN_ARAMGG_LANE removed
# from its environment (its log records both absent) and the network denied by sandbox-exec except loopback
# (scripts/test_aramgg_client.py serves its fake provider on 127.0.0.1). The first gate, sandbox-control, proves that
# profile refuses an outside connect and a name lookup and allows loopback. Every unittest and vitest gate ends its log
# with one `TEST-ID <outcome> <id>` line per test (unittest_ids.py, vitest_ids.py), so main's and the head's tests are
# compared by name, not by count. head:lane-fail-closed alone gives one process a key: the placeholder
# placeholder-not-an-aramgg-key, never the real one. Writes OUT_DIR/logs/<gate>.log and OUT_DIR/gates.json (each log's
# sha256 and each gate tool's), which scripts/verify_aramgg_present.py reads. Refuses to start if either variable is
# set, if HEAD_DIR has uncommitted code, or if BASE_DIR is not the merge base.
set -u
HEADW=$1 BASEW=$2 OUT=$3 PY311=$4 PY39=$5
G=$(cd "$(dirname "$0")" && pwd)
CAND=$HOME/wasfun-preservation/aramgg-data-ready-2026-10-04/candidate-r3
PLACEHOLDER=placeholder-not-an-aramgg-key
SANDBOX='(version 1)(allow default)(deny network*)(allow network-bind (local ip "localhost:*"))(allow network-inbound (local ip "localhost:*"))(allow network-outbound (remote ip "localhost:*"))'
for v in ARAMGG_DATA_API_KEY WASFUN_ARAMGG_LANE; do
  if [ -n "$(eval echo "\${$v+x}")" ]; then echo "$v is set: refusing to run the gates" >&2; exit 3; fi
done
BASE=$(/usr/bin/git -C "$HEADW" merge-base HEAD origin/main)
if [ "$(/usr/bin/git -C "$BASEW" rev-parse HEAD)" != "$BASE" ]; then echo "BASE_DIR is not at the merge base $BASE" >&2; exit 3; fi
if [ -n "$(/usr/bin/git -C "$HEADW" status --porcelain --untracked-files=all -- . ':!docs/reviews/2026-10-05-aramgg-model-c-clean')" ]; then
  echo "HEAD_DIR has uncommitted changes outside the review bundle" >&2; exit 3
fi
mkdir -p "$OUT/logs"
: > "$OUT/gates.tsv"
TMPJ=$(mktemp -d)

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

vitest_cmd() {  # vitest_cmd NAME ARGS...: a vitest command whose JSON report is listed by test id after the run
  local j="$TMPJ/$1.json"; shift
  echo "./node_modules/.bin/vitest run $* --reporter=verbose --reporter=json --outputFile.json=$j; c=\$?; $PY311 -B $G/vitest_ids.py $j; exit \$c"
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

for side in base head; do
  if [ $side = base ]; then dir=$BASEW; else dir=$HEADW; fi
  gate "$side:vitest-full" "$dir" "$(vitest_cmd $side-full)"
  gate "$side:python-discover" "$dir" "cd scripts && $PY311 -B $G/unittest_ids.py --discover 'test_*.py'"
  gate "$side:tsc" "$dir" "./node_modules/.bin/tsc --noEmit -p tsconfig.json"
done
gate "head:present-unittest-py311" "$HEADW" "cd scripts && $PY311 -B $G/unittest_ids.py test_aramgg_present"
gate "head:present-unittest-py39" "$HEADW" "cd scripts && $PY39 -B $G/unittest_ids.py test_aramgg_present"
gate "head:aramgg-focused" "$HEADW" "cd scripts && $PY311 -B $G/unittest_ids.py $(cd "$HEADW/scripts" && ls test_aramgg_*.py | sed 's/\.py$//' | tr '\n' ' ')"
gate "head:model-pytest" "$HEADW" "$PY311 -B -m pytest scripts/model/tests -q -p no:cacheprovider"
gate "head:lint" "$HEADW" "npm run lint"
gate "head:build" "$HEADW" "npm run build"
gate "head:public-boundary" "$HEADW" "$PY311 -B scripts/verify_public_bundle_boundary.py"
gate "head:rendered-html-lint" "$HEADW" "$PY311 -B scripts/lint_rendered_html.py"
gate "head:overlay-build" "$HEADW" "cd overlay && npm run build"
gate "head:overlay-test" "$HEADW" "cd overlay && npm run test"
gate "head:patch-parity" "$HEADW" "bash $G/patch-parity.sh $HEADW $PY311 $G $BASE"
gate "head:clock-shift" "$HEADW" "bash $G/clock-shift.sh $HEADW $PY311 $G"
gate "head:lane-fail-closed" "$HEADW" "env -i PATH=/usr/bin:/bin LC_ALL=C ARAMGG_DATA_API_KEY=$PLACEHOLDER $PY311 -B $G/lane_fail_closed.py $HEADW"
gate "head:evidence-scan" "$HEADW" "$PY311 -B $G/evidence-scan/scan.py --repo $HEADW --base $BASE --rev HEAD --candidate $CAND --out $OUT/logs/evidence-scan-report.json"
gate "head:evidence-scan-selftest" "$HEADW" "$PY311 -B $G/evidence-scan/selftest.py --candidate $CAND --fixture $HEADW/scripts/fixtures/aramgg_present/feed.json"
rm -rf "$TMPJ"

"$PY311" - "$OUT" "$HEADW" "$BASEW" "$CAND" "$SANDBOX" "$G" <<'PY'
import hashlib, json, subprocess, sys
from pathlib import Path
out, head, base, cand, sandbox, tools = sys.argv[1:]
out, tools = Path(out), Path(tools)
gates = []
for line in (out / "gates.tsv").read_text().splitlines():
    gid, rev, d, cmd, code, log, secs = line.split("\t")
    text = (out / log).read_text(errors="replace")
    absent = "env ARAMGG_DATA_API_KEY: absent" in text and "env WASFUN_ARAMGG_LANE: absent" in text
    gates.append({"id": gid, "rev": rev, "dir": d, "cmd": cmd, "exit": int(code), "log": log, "seconds": int(secs),
                  "sha256": hashlib.sha256((out / log).read_bytes()).hexdigest(), "envAbsent": absent,
                  "networkDenied": f"sandbox: {sandbox}" in text})
rev = lambda d: subprocess.run(["/usr/bin/git", "-C", d, "rev-parse", "HEAD"], capture_output=True, text=True, check=True).stdout.strip()
used = sorted(p for p in tools.rglob("*") if p.is_file() and "logs" not in p.relative_to(tools).parts and "__pycache__" not in p.parts
              and p.name not in ("gates.json", "gates.tsv", "sandbox-control.py"))
doc = {"schemaVersion": 3, "head": rev(head), "base": rev(base), "candidate": cand,
       "env": {"ARAMGG_DATA_API_KEY": "absent", "WASFUN_ARAMGG_LANE": "absent"}, "sandbox": sandbox,
       "tools": {str(p.relative_to(tools)): hashlib.sha256(p.read_bytes()).hexdigest() for p in used}, "gates": gates}
(out / "gates.json").write_text(json.dumps(doc, indent=1) + "\n")
print("gates.json:", len(gates), "gates;", sum(g["exit"] != 0 for g in gates), "non-zero exits")
PY
