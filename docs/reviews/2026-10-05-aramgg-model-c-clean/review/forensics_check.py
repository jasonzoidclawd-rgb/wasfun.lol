"""Checks that FORENSICS.md documents the auditor that is actually beside it.

    python forensics_check.py

Reads the files next to this script. Passes only if:
- every sha256 FORENSICS.md states for a file (a table row `| review/<path> | <sha256> |`) is that file's, and it states
  one for each of blindness.py, blindness-tests/v2-blindness.py, blindness-tests/run.py,
  blindness-tests/regressions.json and blindness-tests/results.txt;
- the self-test counts it states (`| <kind> | <passed>/<total> |` and the total) are those results.txt reports, and
  results.txt reports every case as expected.
Prints a JSON verdict; exits 1 when it fails.
"""
import hashlib, json, re, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
REQUIRED = ["blindness.py", "blindness-tests/v2-blindness.py", "blindness-tests/run.py", "blindness-tests/regressions.json",
            "blindness-tests/results.txt"]
doc = (HERE / "FORENSICS.md").read_text()
results = (HERE / "blindness-tests" / "results.txt").read_text()
stated = dict(re.findall(r"^\| `review/([\w./-]+)` \| `([0-9a-f]{64})` \|", doc, re.M))
actual = {p: hashlib.sha256((HERE / p).read_bytes()).hexdigest() for p in sorted(set(stated) | set(REQUIRED))}
kinds_stated = {k: (int(a), int(b)) for k, a, b in re.findall(r"^\| `(\w+)` \| (\d+)/(\d+) \|", doc, re.M)}
kinds_actual = {k: (int(a), int(b)) for k, a, b in re.findall(r"^(\w+): (\d+)/(\d+)$", results, re.M)}
total_stated = re.search(r"^\| Total \| (\d+)/(\d+) \|", doc, re.M)
total_actual = re.search(r"^(\d+)/(\d+) cases as expected$", results, re.M)
problems = [f"{p}: stated {stated.get(p)}, actual {h}" for p, h in actual.items() if stated.get(p) != h]
if kinds_stated != kinds_actual:
    problems.append(f"self-test counts: stated {kinds_stated}, results.txt {kinds_actual}")
if not (total_stated and total_actual and total_stated.groups() == total_actual.groups()):
    problems.append(f"total: stated {total_stated and total_stated.groups()}, results.txt {total_actual and total_actual.groups()}")
elif total_actual.group(1) != total_actual.group(2) or any(a != b for a, b in kinds_actual.values()):
    problems.append(f"results.txt does not report every case as expected: {total_actual.groups()}")
verdict = {"pass": not problems, "sha256": actual, "selfTests": {k: f"{a}/{b}" for k, (a, b) in kinds_actual.items()},
           "total": total_actual and "/".join(total_actual.groups()), "problems": problems}
print(json.dumps(verdict, indent=1))
sys.exit(0 if verdict["pass"] else 1)
