"""Mechanical reconciliation of the clean Model C integration's review.

    python reconcile.py REVIEW_DIR OUT_JSON

PASS only if all of these hold:
- The bundle's deterministic verdict (master/verifier: the verifier at the reviewed commit, master/BUNDLE.json) is
  PASS with every check PASS. The repository gates are its checks 3, 24, 25 and 26.
- Every negative control in the bundle was caught (at least 18), and its determinism record passes.
- Reviewers A and B each ran GPT-6 Astra (gpt-6-astra) at reasoning effort medium, through codex exec, by the model
  proof in their init-and-usage.json (run-review.sh): requested (codex's telemetry), sent (every request as it went
  over the websocket) and served (the server's own response objects), with no reroute or fallback, no project, memory
  or earlier-review content in the context codex put before the prompt, and the same codex build for both.
- A and B both ran to exit 0 on an intact copy of the same frozen bundle (digest equal to the master's), with the
  same prompt bytes.
- A was sealed (seal.json): its directory unlistable, and no file under ~/.codex or /private/tmp changed during A names
  A's thread.
- The audit is the frozen auditor's: review/forensics_check.py passes on the master's copy (FORENSICS.md's hashes and
  self-test counts are the files' and results.txt's), and that auditor, run again on this review, reproduces
  B-blindness.json exactly.
- Both returned PASS with 20 answers (n = 1..20), all SATISFIED, and zero blockers, and both reproduced the artifacts
  byte for byte.
- B's blindness audit is clean.
- Every seal held for B's whole run (seal-check-after-B.json): A's directory, A's CLI state, every earlier round's
  review and reviewer-state directory, and any reviewer-B attempt of this round set aside.
- There is no contradiction: between A and B on any question or verdict, or between a reviewer and the
  deterministic verdict.

A reviewer-B attempt set aside unread because its blindness audit found findings (REVIEW_DIR/B-attempt-<n>) cannot
approve, but it can still block. It must have stayed sealed for B's whole run and meet every condition above that
applies to one reviewer, so any blocker, non-PASS verdict or unsatisfied answer of its fails the reconciliation.
"""
import hashlib, json, subprocess, sys
from pathlib import Path

review, out = Path(sys.argv[1]), Path(sys.argv[2])
DOCS = "docs/reviews/2026-10-05-aramgg-model-c-clean"
sha = lambda p: hashlib.sha256(Path(p).read_bytes()).hexdigest()
master = review / "master"
bundle = json.loads((master / "BUNDLE.json").read_text())
det = json.loads((master / "verifier" / "verdict.json").read_text())
det_run = json.loads((master / "verifier" / "run.json").read_text())
digest = sha(master / "MANIFEST.sha256")
prompt = sha(master / "PROMPT.md")
arts = {k: sha(master / "artifacts" / f) for k, f in (("free", "champion-augment-grades.json"),
                                                      ("member", "champion-augment-evidence.json"),
                                                      ("report", "presentation-report.json"))}
contradictions, blockers, problems, reviewers = [], [], [], {}
if det["verdict"] != "PASS" or any(c["status"] != "PASS" for c in det["checks"]) or len(det["checks"]) != 31:
    problems.append(f"deterministic verdict {det['verdict']}: {[c['n'] for c in det['checks'] if c['status'] != 'PASS']}")
if det_run["head"] != bundle["head"] or det_run["exit"] != 0:
    problems.append(f"the bundle's verifier ran at {det_run['head'][:7]} (exit {det_run['exit']}), not the reviewed {bundle['head'][:7]}")
gates = {c["n"]: c["status"] for c in det["checks"] if c["n"] in (3, 24, 25, 26)}
neg = json.loads((master / "repo" / DOCS / "negative-controls" / "summary.json").read_text())
if neg["of"] < 18 or neg["caught"] != neg["of"] or not all(v["caught"] for v in neg["controls"].values()):
    problems.append(f"negative controls {neg['caught']}/{neg['of']}: {[k for k, v in neg['controls'].items() if not v['caught']]}")
determinism = json.loads((master / "repo" / DOCS / "determinism" / "determinism.json").read_text())
if not determinism["pass"]:
    problems.append("determinism record does not pass")
MODEL, EFFORT = "gpt-6-astra", "medium"
proofs, builds = {}, {}
for name in ("A", "B"):
    u = json.loads((review / name / "init-and-usage.json").read_text())
    run = json.loads((review / name / "run.json").read_text())
    p, s, v = u["modelProof"], u["sent"], u["served"]
    proofs[name] = p
    builds[name] = (run["codex"], run["codexBinarySha256"])
    if not (p["ok"] and p["requestedModels"] == p["sentModels"] == p["servedModels"] == [MODEL]
            and p["requestedEfforts"] == p["sentEfforts"] == p["servedEfforts"] == [EFFORT] and p["fallback"] == "none"
            and (run["model"], run["reasoningEffort"]) == (MODEL, EFFORT) and s["requests"] >= 1 and v["completedResponses"] >= 1
            and not s["developerContextNamesProject"] and not u["rerouteOrFallbackSignals"]):
        problems.append(f"{name}: model proof {p}, sent {s}, served {v}")
if builds["A"] != builds["B"]:
    problems.append(f"A and B ran different codex builds: {builds}")
seal = json.loads((review / "seal.json").read_text())
if not seal["sealed"] or seal["mode"] != "0o0" or seal["codexFilesNamingA"] or seal["tmpFilesNamingA"] or seal["aState"]:
    problems.append(f"A's seal: sealed {seal['sealed']}, mode {seal['mode']}, codex files naming A {seal['codexFilesNamingA']}, "
                    f"tmp files naming A {seal['tmpFilesNamingA']}, state {seal['aState']}")
tools = master / "repo" / DOCS / "review"
fx = subprocess.run([sys.executable, "-B", str(tools / "forensics_check.py")], capture_output=True, text=True)
forensics = json.loads(fx.stdout) if fx.stdout.strip().startswith("{") else {"pass": False, "error": fx.stderr[-300:]}
if fx.returncode != 0 or not forensics["pass"]:
    problems.append(f"FORENSICS.md does not document the auditor in the bundle: {forensics}")
rerun = review / "B-blindness-rerun.json"
ra = subprocess.run([sys.executable, "-B", str(tools / "blindness.py"), str(review), str(rerun)], capture_output=True, text=True)
if ra.returncode != 0 or json.loads(rerun.read_text()) != json.loads((review / "B-blindness.json").read_text()):
    problems.append("the frozen auditor in the bundle, run again, does not reproduce B-blindness.json")
set_aside = [p.stem for p in sorted(review.glob("B-attempt-*.json"))]  # not blind: cannot approve, can block
for name in ("A", "B", *set_aside):
    run = json.loads((review / name / "run.json").read_text())
    res = json.loads((review / name / "output.json").read_text())
    reviewers[name] = {"run": run, "verdict": res["verdict"], "blockers": res["blockers"], "risks": res["risks"],
                       "questions": res["questions"], "bundleDigest": res["bundleDigest"],
                       "statuses": {a["n"]: a["status"] for a in res["answers"]}, "reproduced": res["reproduced"],
                       "manifestVerified": res["manifestVerified"]}
    if run["exit"] != 0:
        problems.append(f"{name}: exit {run['exit']}")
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
if not audit["blind"] or audit["findings"]:
    problems.append(f"B blindness audit: {audit['findings'][:5]}")
seal_check = json.loads((review / "seal-check-after-B.json").read_text())
if not seal_check["allSealed"] or not seal_check["unchangedSinceSeal"]:
    problems.append("not every seal held for B's whole run")
for group in ("aState", "earlierRounds", "setAsideB"):
    for e in seal_check.get(group, []):
        if not e["sealedThroughout"]:
            problems.append(f"{group} {e['path']} was not sealed throughout: {e}")
if not seal_check.get("earlierRounds"):
    problems.append("no earlier round was checked")
sealed_b = {e["path"]: e["sealedThroughout"] for e in seal_check.get("setAsideB", [])}
if sorted(sealed_b) != set_aside or not all(sealed_b.values()):
    problems.append(f"set-aside B attempts {set_aside} not all sealed for B's whole run: {sealed_b}")
ok = not problems and not contradictions and not blockers
doc = {"verdict": "PASS" if ok else "FAIL", "reviewedHead": bundle["head"], "deterministic": det["verdict"],
       "deterministicChecks": f"{sum(c['status'] == 'PASS' for c in det['checks'])}/{len(det['checks'])}",
       "gateChecks": gates, "negativeControls": f"{neg['caught']}/{neg['of']}",
       "negativeControlFailedChecks": {k: v["failedChecks"] for k, v in neg["controls"].items()},
       "determinism": determinism["pass"], "modelProof": proofs, "codexBuilds": builds,
       "aSeal": {k: seal[k] for k in ("sealedAt", "mode", "sealed", "codexFilesNamingA", "tmpFilesNamingA")},
       "forensics": forensics, "auditorRerunReproduces": not any(x.startswith("the frozen auditor") for x in problems),
       "bundleDigest": digest, "promptSha256": prompt, "artifacts": arts,
       "reviewers": {k: {"verdict": v["verdict"], "blockers": len(v["blockers"]), "risks": len(v["risks"]),
                         "questions": len(v["questions"]), "bundleDigest": v["bundleDigest"],
                         "allSatisfied": all(s == "SATISFIED" for s in v["statuses"].values()),
                         "reproducedIdentical": v["reproduced"]["identical"], "exit": v["run"]["exit"],
                         "started": v["run"]["started"], "ended": v["run"]["ended"],
                         "bundleIntactAfter": v["run"]["bundleIntactAfter"]} for k, v in reviewers.items()},
       "blindnessB": {"blind": audit["blind"], "findings": len(audit["findings"]), "commands": audit["commands"]},
       "seals": {g: {e["path"]: e["sealedThroughout"] for e in seal_check.get(g, [])} for g in ("aState", "earlierRounds", "setAsideB")},
       "blockers": blockers, "contradictions": contradictions, "problems": problems}
out.write_text(json.dumps(doc, indent=1) + "\n")
print(json.dumps({k: doc[k] for k in ("verdict", "reviewedHead", "deterministic", "deterministicChecks", "negativeControls", "bundleDigest")}, indent=1))
print("blockers", len(blockers), "contradictions", len(contradictions), "problems", problems)
