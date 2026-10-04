"""Fresh compiles of the frozen candidate on the clean Model C branch, varying interpreter, hash seed, input order and
output directory; every free and member artifact must be byte-identical, and every report identical except the input
hashes it records.

    python determinism.py WORKTREE CANDIDATE_DIR PY311 PY39 SCRATCH_DIR OUT_JSON

Compile 1: PY311, PYTHONHASHSEED=1, the original inputs, --out under $TMPDIR.
Compile 2: PY39, PYTHONHASHSEED=2, reversed inputs (feed champions and each champion's rows, catalog entries, roster
champions, each rewritten), --out under another fresh $TMPDIR directory.
Compile 3: PY39, PYTHONHASHSEED=3, the original inputs, --out under SCRATCH_DIR (a different directory path).
Compile 4: PY311, PYTHONHASHSEED=random, the reversed inputs, --out under SCRATCH_DIR.
Every compile runs with the network denied (sandbox-exec) and an environment of PATH, LC_ALL and the seed only, so no
ARAMGG key or lane switch. The inputs are the candidate and HEAD's catalog and roster (main's). The compiled files
(member evidence: paid-derived) are deleted once hashed; only hashes are recorded.
"""
import hashlib, json, shutil, subprocess, sys, tempfile
from pathlib import Path

W, CAND, PY311, PY39, SCRATCH, OUT = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3], sys.argv[4], Path(sys.argv[5]), Path(sys.argv[6])
FILES = ("champion-augment-grades.json", "champion-augment-evidence.json", "presentation-report.json")
SANDBOX = "(version 1)(allow default)(deny network*)"
INPUTS = {"feed": CAND / "champion-build-feed.json", "augments": W / "public" / "data" / "augments.json",
          "champions": W / "public" / "data" / "champions.json"}
sha = lambda p: hashlib.sha256(Path(p).read_bytes()).hexdigest()

SCRATCH.mkdir(parents=True, exist_ok=True)
rev = Path(tempfile.mkdtemp(prefix="det-rev.", dir=SCRATCH))
feed = json.loads(INPUTS["feed"].read_text())
feed["champions"] = {k: dict(v, augments=list(reversed(v["augments"]))) for k, v in reversed(list(feed["champions"].items()))}
(rev / "champion-build-feed.json").write_text(json.dumps(feed, indent=2, ensure_ascii=False) + "\n")
for name, key in (("augments", "augments"), ("champions", "champions")):
    doc = json.loads(INPUTS[name].read_text())
    doc[key] = list(reversed(doc[key]))
    (rev / f"{name}.json").write_text(json.dumps(doc, indent=2, ensure_ascii=False) + "\n")
REV = {"feed": rev / "champion-build-feed.json", "augments": rev / "augments.json", "champions": rev / "champions.json"}
RUNS = [("1", PY311, "1", INPUTS, Path(tempfile.mkdtemp(prefix="det1."))),
        ("2", PY39, "2", REV, Path(tempfile.mkdtemp(prefix="det2."))),
        ("3", PY39, "3", INPUTS, Path(tempfile.mkdtemp(prefix="det3.", dir=SCRATCH))),
        ("4", PY311, "random", REV, Path(tempfile.mkdtemp(prefix="det4.", dir=SCRATCH)))]
compiles, reports = [], []
for name, py, seed, inp, out in RUNS:
    cmd = ["/usr/bin/sandbox-exec", "-p", SANDBOX, py, "-s", "-B", str(W / "scripts" / "aramgg_present.py"), "--feed", str(inp["feed"]),
           "--augments", str(inp["augments"]), "--champions", str(inp["champions"]), "--out", str(out / "o")]
    p = subprocess.run(cmd, cwd=out, env={"PATH": "/usr/bin:/bin", "LC_ALL": "C", "PYTHONHASHSEED": seed}, capture_output=True, text=True)
    version = subprocess.run([py, "-c", "import platform; print(platform.python_version())"], capture_output=True, text=True).stdout.strip()
    o = out / "o"
    compiles.append({"compile": name, "python": version, "PYTHONHASHSEED": seed, "inputs": "reversed" if inp is REV else "original",
                     "inputSha256": {k: sha(v) for k, v in inp.items()}, "outDir": str(o), "exit": p.returncode, "stdout": p.stdout.strip(),
                     "sha256": {f: sha(o / f) for f in FILES if (o / f).exists()}})
    reports.append({k: v for k, v in json.loads((o / FILES[2]).read_text()).items() if k != "inputs"} if (o / FILES[2]).exists() else None)
    shutil.rmtree(out)
shutil.rmtree(rev)
same_inputs = [c for c in compiles if c["inputs"] == "original"]
doc = {"compiles": compiles,
       "freeIdentical": len({c["sha256"].get(FILES[0]) for c in compiles}) == 1,
       "memberIdentical": len({c["sha256"].get(FILES[1]) for c in compiles}) == 1,
       "reportIdenticalSameInputs": len({c["sha256"].get(FILES[2]) for c in same_inputs}) == 1,
       "reportIdenticalExceptInputHashes": reports[0] is not None and all(r == reports[0] for r in reports),
       "allExitZero": all(c["exit"] == 0 for c in compiles)}
doc["pass"] = all(doc[k] for k in ("freeIdentical", "memberIdentical", "reportIdenticalSameInputs", "reportIdenticalExceptInputHashes", "allExitZero"))
OUT.write_text(json.dumps(doc, indent=1) + "\n")
print(json.dumps({k: v for k, v in doc.items() if k != "compiles"}), [c["sha256"] for c in compiles])
