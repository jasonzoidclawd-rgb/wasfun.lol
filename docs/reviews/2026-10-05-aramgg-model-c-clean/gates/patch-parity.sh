#!/bin/bash
# The patch-parity gate: one shared fixture, scripts/fixtures/patch_grammar.json, pins the patch grammar for both
# twins (scripts/patch_version.py and src/lib/patch.ts). At the head both pass it; the base's Python grammar (`$` and
# `\d`) fails it, so the fixture tells the two grammars apart.
#
#   patch-parity.sh HEAD_DIR PYTHON GATES_DIR BASE_REV
set -u
HEADW=$1 PY=$2 G=$3 BASE=$4
status=0
note() { echo "PATCH-PARITY $1 exit $2"; }
echo "@@ section head-python"
(cd "$HEADW/scripts" && "$PY" -B "$G/unittest_ids.py" test_patch_version 2>&1)
c=$?; note head-python $c; [ $c -eq 0 ] || status=1
echo "@@ section head-vitest"
j=$(mktemp)
(cd "$HEADW" && ./node_modules/.bin/vitest run src/lib/__tests__/stats-provenance.test.ts --reporter=verbose --reporter=json --outputFile.json="$j" 2>&1)
c=$?
(cd "$HEADW" && "$PY" -B "$G/vitest_ids.py" "$j")
rm -f "$j"
note head-vitest $c; [ $c -eq 0 ] || status=1
echo "@@ section base-grammar-red"
tmp=$(mktemp -d)
cp -R "$HEADW/scripts" "$tmp/scripts"
/usr/bin/git -C "$HEADW" show "$BASE:scripts/patch_version.py" > "$tmp/scripts/patch_version.py"
(cd "$tmp/scripts" && "$PY" -B "$G/unittest_ids.py" test_patch_version.PatchVersion.test_shared_fixture 2>&1)
c=$?; note base-grammar-red $c; [ $c -ne 0 ] || status=1
rm -rf "$tmp"
exit $status
