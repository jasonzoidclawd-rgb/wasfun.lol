#!/bin/bash
# The clock-shift gate: no test reads the wall clock in a way that expires. For 400 and 3650 days ahead, two controls
# prove the shims shift the clock (a Python process; a vitest worker), then every Python test (unittest discover), the
# model tests (pytest) and every vitest test run with the clock shifted, and each must pass as it does today.
#
#   clock-shift.sh HEAD_DIR PYTHON GATES_DIR
set -u
export PYTHONDONTWRITEBYTECODE=1  # the shim's directory is in the bundle: no __pycache__ there
HEADW=$1 PY=$2 G=$3
SHIM=$G/clock-shift
status=0
note() { echo "CLOCK-SHIFT $1 $2 exit $3"; [ "$3" -eq 0 ] || status=1; }
for d in 400 3650; do
  echo "@@ section shift-$d-python-control"
  CLOCK_SHIFT_DAYS=$d PYTHONPATH=$SHIM "$PY" -B - <<'PY' 2>&1
import datetime, os, time
d = int(os.environ["CLOCK_SHIFT_DAYS"])
real = time._clock_shift_real_time()
days = lambda t: round((t - real) / 86400)
assert days(time.time()) == d and days(time.time_ns() / 1e9) == d
assert days(datetime.datetime.now().timestamp()) == d
assert days(datetime.datetime.now(datetime.timezone.utc).timestamp()) == d
assert days(datetime.datetime.utcnow().replace(tzinfo=datetime.timezone.utc).timestamp()) == d
assert (datetime.date.today() - datetime.date.fromtimestamp(real)).days == d
assert isinstance(datetime.datetime(2020, 1, 1), datetime.date) and isinstance(datetime.date(2020, 1, 1), datetime.date)
print(f"clock-shift control: python clock {d} days ahead")
PY
  note $d python-control $?
  echo "@@ section shift-$d-vitest-control"
  tmp=$(mktemp -d)
  cp "$SHIM"/control/* "$tmp/"
  (cd "$tmp" && CLOCK_SHIFT_DAYS=$d NODE_OPTIONS="--require $SHIM/shift.cjs" "$HEADW/node_modules/.bin/vitest" run --config vitest.config.mjs 2>&1)
  note $d vitest-control $?
  rm -rf "$tmp"
  echo "@@ section shift-$d-python"
  (cd "$HEADW/scripts" && CLOCK_SHIFT_DAYS=$d PYTHONPATH=$SHIM "$PY" -B "$G/unittest_ids.py" --discover 'test_*.py' 2>&1)
  note $d python $?
  echo "@@ section shift-$d-model-pytest"
  (cd "$HEADW" && CLOCK_SHIFT_DAYS=$d PYTHONPATH=$SHIM "$PY" -B -m pytest scripts/model/tests -q -p no:cacheprovider 2>&1)
  note $d model-pytest $?
  echo "@@ section shift-$d-vitest"
  j=$(mktemp)
  (cd "$HEADW" && CLOCK_SHIFT_DAYS=$d NODE_OPTIONS="--require $SHIM/shift.cjs" ./node_modules/.bin/vitest run --reporter=dot --reporter=json --outputFile.json="$j" 2>&1)
  code=$?
  (cd "$HEADW" && "$PY" -B "$G/vitest_ids.py" "$j")
  rm -f "$j"
  note $d vitest $code
done
exit $status
