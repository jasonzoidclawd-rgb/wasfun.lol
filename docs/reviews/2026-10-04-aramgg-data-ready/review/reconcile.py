"""Mechanical reconciliation of the ARAMGG data-ready review chain.

    python reconcile.py VERDICT_JSON REVIEW_DIR OUT_JSON

PASS only if: the deterministic verdict is PASS; reviewers A and B both ran to exit 0 on an intact copy of the same
frozen bundle (digest equal to the master's), with the same prompt bytes; both returned PASS with 20 answers (n = 1..20),
all SATISFIED; zero blockers; both reproduced the artifacts byte-for-byte; B's blindness audit is clean; every earlier
round's review directory stayed sealed for both reviewers (seal-check-after-B.json); and there is no contradiction (between A and B on any question or verdict, or between a reviewer and the deterministic verdict).
"""
import hashlib, json, sys
from pathlib import Path

verdict_path, review, out = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
sha = lambda p: hashlib.sha256(Path(p).read_bytes()).hexdigest()
det = json.loads(verdict_path.read_text())
master = review / "master"
digest = sha(master / "MANIFEST.sha256")
prompt = sha(master / "PROMPT.md")
arts = {k: sha(master / "artifacts" / f) for k, f in (("free", "champion-augment-grades.json"),
                                                      ("member", "champion-augment-evidence.json"),
                                                      ("report", "presentation-report.json"))}
contradictions, blockers, problems, reviewers = [], [], [], {}
if det["verdict"] != "PASS":
    problems.append(f"deterministic verdict {det['verdict']}")
for name in ("A", "B"):
    run = json.loads((review / name / "run.json").read_text())
    res = json.loads((review / name / "output.json").read_text())
    reviewers[name] = {"run": run, "verdict": res["verdict"], "blockers": res["blockers"], "risks": res["risks"],
                       "questions": res["questions"], "bundleDigest": res["bundleDigest"],
                       "statuses": {a["n"]: a["status"] for a in res["answers"]}, "reproduced": res["reproduced"],
                       "manifestVerified": res["manifestVerified"]}
    if run["exit"] != 0:
        problems.append(f"{name}: codex exit {run['exit']}")
    if not run["bundleIntactAfter"]:
        problems.append(f"{name}: a bundle file changed during the review")
    if run["bundleDigest"] != digest or res["bundleDigest"] != digest:
        problems.append(f"{name}: digest {res['bundleDigest']} (run {run['bundleDigest']}) is not the master's {digest}")
    if run["promptSha256"] != prompt:
        problems.append(f"{name}: another prompt")
    if [a["n"] for a in res["answers"]] != list(range(1, 21)):
        problems.append(f"{name}: answers {[a['n'] for a in res['answers']]}")
    if res["verdict"] != "PASS":
        problems.append(f"{name}: verdict {res['verdict']}")
    if not res["manifestVerified"]:
        problems.append(f"{name}: manifest not verified")
    rep = res["reproduced"]
    if not (rep["ran"] and rep["identical"] and rep["freeSha256"] == arts["free"] and rep["memberSha256"] == arts["member"]
            and rep["reportSha256"] == arts["report"]):
        contradictions.append(f"{name}: reproduction {rep} is not the artifacts' {arts}")
    for n, s in sorted(reviewers[name]["statuses"].items()):
        if s != "SATISFIED":
            contradictions.append(f"{name} Q{n} {s} while the deterministic verdict is {det['verdict']}")
    blockers += [{"reviewer": name, **b} for b in res["blockers"]]
a, b = reviewers["A"], reviewers["B"]
if a["verdict"] != b["verdict"]:
    contradictions.append(f"verdicts differ: A {a['verdict']}, B {b['verdict']}")
for n in range(1, 21):
    if a["statuses"].get(n) != b["statuses"].get(n):
        contradictions.append(f"Q{n}: A {a['statuses'].get(n)}, B {b['statuses'].get(n)}")
audit = json.loads((review / "B-blindness.json").read_text())
if not audit["blind"]:
    problems.append(f"B blindness audit: {audit['findings'][:5]}")
earlier = json.loads((review / "seal-check-after-B.json").read_text()).get("earlierRounds", [])
for e in earlier:
    if not e["sealedThroughout"]:
        problems.append(f"earlier review {e['path']} was not sealed for both reviewers: {e}")
ok = not problems and not contradictions and not blockers
doc = {"verdict": "PASS" if ok else "FAIL", "deterministic": det["verdict"],
       "deterministicChecks": f"{sum(c['status'] == 'PASS' for c in det['checks'])}/{len(det['checks'])}",
       "bundleDigest": digest, "promptSha256": prompt, "artifacts": arts,
       "reviewers": {k: {"verdict": v["verdict"], "blockers": len(v["blockers"]), "risks": len(v["risks"]),
                         "questions": len(v["questions"]), "bundleDigest": v["bundleDigest"],
                         "allSatisfied": all(s == "SATISFIED" for s in v["statuses"].values()),
                         "reproducedIdentical": v["reproduced"]["identical"], "exit": v["run"]["exit"],
                         "started": v["run"]["started"], "ended": v["run"]["ended"],
                         "bundleIntactAfter": v["run"]["bundleIntactAfter"]} for k, v in reviewers.items()},
       "blindnessB": {"blind": audit["blind"], "findings": len(audit["findings"])},
       "earlierRoundsSealed": {e["path"]: e["sealedThroughout"] for e in earlier},
       "blockers": blockers, "contradictions": contradictions, "problems": problems}
out.write_text(json.dumps(doc, indent=1) + "\n")
print(json.dumps({k: doc[k] for k in ("verdict", "deterministic", "deterministicChecks", "bundleDigest")}, indent=1))
print("blockers", len(blockers), "contradictions", len(contradictions), "problems", problems)
