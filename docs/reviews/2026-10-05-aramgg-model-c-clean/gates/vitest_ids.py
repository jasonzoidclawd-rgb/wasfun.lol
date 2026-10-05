"""A vitest JSON report (--reporter=json --outputFile.json=FILE), one line per test, sorted:
`TEST-ID <status> <file> > <describe> > ... > <name>`, the file relative to the current directory (a name repeated
under one file and describe path gets ` #2`, ` #3`, ...); then `TEST-COUNTS ...`.

    python vitest_ids.py FILE
"""
import json
import os
import sys

doc = json.load(open(sys.argv[1], encoding="utf-8"))
seen: dict = {}
out = []
for f in doc["testResults"]:
    rel = os.path.relpath(f["name"])
    for a in f["assertionResults"]:
        tid = " > ".join([rel, *a["ancestorTitles"], a["title"]])
        seen[tid] = seen.get(tid, 0) + 1
        out.append(f"TEST-ID {a['status']} {tid}" + (f" #{seen[tid]}" if seen[tid] > 1 else ""))
for line in sorted(out):
    print(line)
print(f"TEST-COUNTS total {doc['numTotalTests']} passed {doc['numPassedTests']} failed {doc['numFailedTests']} "
      f"pending {doc['numPendingTests']} todo {doc.get('numTodoTests', 0)} files {len(doc['testResults'])}")
