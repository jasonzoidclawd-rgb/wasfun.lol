"""Fills INDEX.md and APPROVAL.md of the committed bundle from the bundle's own records only: source hashes, manifests,
report, negative controls, reviewer outputs and run records, seal, seal check, blindness audit, reconciliation and the
final verifier. A placeholder left unfilled is an error.

    python fill_docs.py BUNDLE_DIR [--final]

Without --final the final-rerun fields say the run is pending (the final verifier scans the bundle next) and the
verdict is NOT_READY; with --final they are filled from verifier/verdict-final.json, and the verdict is
READY_TO_INTEGRATE only if the reconciliation and the final run both PASS.
"""
import hashlib, json, sys
from pathlib import Path

DR = Path("/private/tmp/claude-501/-Users-jason/86561ef0-14b5-4770-889d-0c3cddc3e3e0/scratchpad/dr")
B = Path(sys.argv[1])
final = "--final" in sys.argv
j = lambda p: json.loads((B / p).read_text())
src, fm, mm, rep = j("source-hashes.json"), j("artifacts/free-manifest.json"), j("artifacts/member-manifest.json"), j("artifacts/presentation-report.json")
rec, neg = j("reconciliation.json"), j("negative-controls/summary.json")
out = {n: j(f"review/{n}/output.json") for n in ("A", "B")}
run = {n: j(f"review/{n}/run.json") for n in ("A", "B")}
blind, seal, sc = j("review/B-blindness.json"), j("review/seal.json"), j("review/seal-check-after-B.json")
hms = lambda s: s[11:19]
GRADES = ("S+", "S", "A", "B", "C")


def grades(d):
    return " · ".join(f"{g} {d[g]:,}" for g in GRADES)


def reviewer_line(n):
    o, r = out[n], run[n]
    ok = sum(a["status"] == "SATISFIED" for a in o["answers"])
    rp = o["reproduced"]
    same = rp["ran"] and rp["identical"] and (rp["freeSha256"], rp["memberSha256"], rp["reportSha256"]) == (fm["sha256"], mm["sha256"], rec["artifacts"]["report"])
    return (f"{o['verdict']}: {ok}/20 SATISFIED, {len(o['blockers'])} blockers, {len(o['risks'])} risks, {len(o['questions'])} owner "
            f"questions; manifest {'verified' if o['manifestVerified'] else 'NOT verified'}, digest {o['bundleDigest'][:8]}…; "
            f"{'reproduced the three artifacts byte for byte' if same else 'did NOT reproduce the artifacts'}; "
            f"{r['seconds']} s ({hms(r['started'])} to {hms(r['ended'])} Taipei), exit {r['exit']}, bundle "
            f"{'intact' if r['bundleIntactAfter'] else 'CHANGED'} after (`review/{n}/output.json`).")


def verdict_counts(n):
    o = out[n]
    return f"{o['verdict']} ({len(o['blockers'])} blockers, {len(o['risks'])} risks)"


nc6 = neg["nc6-round1-compiler"]
sbs = nc6["sideBySide"]
cell = lambda c: (f"refused (exit {c['exit']})" if "exit" in c else f"{c['status']}, {c['freeRows']} free / {c['memberRows']} member rows")
old_rows = sbs["cases"]["population as-given"]["old"]["freeRows"]
table = ["| Mutant of " + sbs["champion"] + "'s rows (control: " + sbs["control"] + ") | 0793028 (round 1) | fd2060e (round 2) |", "|---|---|---|"]
table += [f"| {name} | {cell(c['old'])} | {cell(c['new'])} |" for name, c in sbs["cases"].items()]
nc6_table = ("Control nc6, side by side (`negative-controls/summary.json`): both compilers on the verifier's two-champion "
             "mutants, network denied.\n\n" + "\n".join(table))
nc6_line = (f"{nc6['verdict']} on checks {nc6['failedChecks']} (expected at least {nc6['expectedAtLeast']}); side by side, the "
            f"round-1 compiler grades all {old_rows} of {sbs['champion']}'s rows under {len(sbs['oldGradesWhatNewExcludes'])} mutants "
            f"that the fixed compiler makes unavailable (table in the round-1 section below).")
earlier = sc.get("earlierRounds", [])
blind_line = (f"{'blind' if blind['blind'] else 'NOT BLIND'}: {blind['commands']} commands, {blind['fileChanges']} file changes "
              f"(all under its scratch/), {len(blind['scriptsScanned'])} scripts scanned, {len(blind['otherTools'])} web or MCP calls, "
              f"{len(blind['findings'])} findings; A's directory was mode {sc['mode']} from {hms(seal['sealedAt'])} until after B ended "
              f"({hms(sc['bEnded'])}), listing refused" +
              "".join(f"; round 1's review directory was mode {e['mode']} from before A started ({hms(e['ctime'])}) until after B ended" +
                      ("" if e["sealedThroughout"] else " — NOT sealed throughout") for e in earlier) +
              " (`review/B-blindness.json`, `review/seal.json`, `review/seal-check-after-B.json`).")
recon_line = (f"{rec['verdict']}: deterministic {rec['deterministic']} {rec['deterministicChecks']}, A {rec['reviewers']['A']['verdict']}, "
              f"B {rec['reviewers']['B']['verdict']}, {len(rec['blockers'])} blockers, {len(rec['contradictions'])} contradictions, "
              f"{len(rec['problems'])} problems, one bundle digest and one prompt for both reviewers.")
if final:
    v = j("verifier/verdict-final.json")
    passed = sum(c["status"] == "PASS" for c in v["checks"])
    c24 = next(c for c in v["checks"] if c["n"] == 24)
    final_verifier = f"{v['verdict']} {passed}/{len(v['checks'])}"
    final_line = (f"{final_verifier}; check 24 scanned {c24['evidence']['bundleFilesScanned']} files of this directory and found no "
                  f"member evidence value (`verifier/verdict-final.json`).")
    ready = rec["verdict"] == "PASS" and v["verdict"] == "PASS"
else:
    final_verifier = final_line = "pending (the final verifier scans this directory next)"
    ready = False
followups = []
for n in ("A", "B"):
    followups += [f"- Reviewer {n} risk ({r['severity']}), {r['title'].rstrip('.')}: {r['detail']}" for r in out[n]["risks"]]
    followups += [f"- Reviewer {n} owner question: {q.rstrip('.')}." for q in out[n]["questions"]]
values = {
    "READINESS": "READY_TO_INTEGRATE" if ready else "NOT_READY", "HEAD": src["reviewedCommit"], "HEAD_SHORT": src["reviewedCommit"][:7],
    "ROUND2": f"A {out['A']['verdict']}, B {out['B']['verdict']}, reconciliation {rec['verdict']}",
    "FINAL_VERIFIER": final_verifier, "FINAL_LINE": final_line, "A_VERDICT": verdict_counts("A"), "B_VERDICT": verdict_counts("B"),
    "RECON": rec["verdict"], "DIGEST": rec["bundleDigest"], "FREE_SHA": fm["sha256"], "MEMBER_SHA": mm["sha256"],
    "REPORT_SHA": hashlib.sha256((B / "artifacts" / "presentation-report.json").read_bytes()).hexdigest(),
    "FREE_ROWS": f"{fm['rows']:,}", "MEMBER_ROWS": f"{mm['rows']:,}",
    "GRADES": grades(rep["grades"]["all"]) + " (" + "; ".join(f"{r} {grades(d)}" for r, d in rep["grades"]["byRarity"].items()) + ")",
    "A_LINE": reviewer_line("A"), "B_LINE": reviewer_line("B"), "BLIND_LINE": blind_line, "RECON_LINE": recon_line,
    "FOLLOWUPS": "\n".join(followups) if followups else "- The round-2 reviewers recorded no risk and no owner question.",
    "NC6": nc6_line, "NC6_TABLE": nc6_table,
    "FEED_SHA": src["candidate"]["files"]["champion-build-feed.json"]["sha256"], "COMPILER_SHA": src["compiler"]["sha256"],
}
assert values["REPORT_SHA"] == rec["artifacts"]["report"] and fm["sha256"] == rec["artifacts"]["free"] and mm["sha256"] == rec["artifacts"]["member"]
for name in ("INDEX", "APPROVAL"):
    text = (DR / f"{name}.template.md").read_text()
    for k, v in values.items():
        text = text.replace("{{" + k + "}}", v)
    assert "{{" not in text, f"{name}: unfilled {text[text.index('{{'):text.index('{{') + 30]}"
    (B / f"{name}.md").write_text(text)
print(json.dumps({k: values[k] for k in ("READINESS", "ROUND2", "FINAL_VERIFIER", "A_VERDICT", "B_VERDICT", "RECON", "DIGEST")}, indent=1))
