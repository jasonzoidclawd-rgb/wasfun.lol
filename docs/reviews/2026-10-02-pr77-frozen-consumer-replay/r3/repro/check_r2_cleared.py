#!/usr/bin/env python3
"""Section 23, round 3: is each blocker round 2's reconciliation confirmed cleared?

Enumerates the confirmed blockers from round 2's reconciliation.json (so none is skipped: a blocker without a
decision below fails the gate), decides each from r2-cleared-report.json (the round-3 code's answers to round 2's
own reproduction, previous/reproductions/r2-repro.test.ts.txt, unchanged), writes out.json, and exits 1 unless all
are cleared.

    python3 check_r2_cleared.py <r3/previous/reconciliation.json> <r3/repro/r2-cleared-report.json> <out.json>
"""

import json
import sys
from pathlib import Path

recon, report_path, out_path = (Path(a) for a in sys.argv[1:4])
blockers = json.loads(recon.read_text())["confirmedBlockers"]
rep = json.loads(report_path.read_text())
UNKNOWN = {"available": False, "reason": "missing-outcome-provenance"}


def a1():
    """Q7: equal outcome patches that are not patches never pass as one patch, through the consumer and the member API."""
    forms = rep["unknownEqual"]
    c = rep["controls"]
    api = rep["memberApiForUnstated"]
    checks = {
        # the claim's two forms, and the reproduction's six others, each the same on both sides
        "claimFormsAsked": {" ", "unstated"} <= {u["patch"] for u in forms} and len(forms) == 8,
        "noUnknownFormIsAPatch": all(u["parsePatch"] is None for u in forms),
        "everyUnknownFormRefused": all(u["synergy"] == UNKNOWN for u in forms) and rep["unknownEqualAvailable"] == [],
        "memberApiRefusesUnstated": api["status"] == 200 and api["body"] == UNKNOWN,
        # controls: a known patch on both sides is still tested; two known patches that differ are a mismatch
        "knownPatchStillTested": c["known"].get("available") is True and len(c["known"].get("rows") or []) == 1,
        "knownPatchesThatDifferRefused": c["mismatch"] == {"available": False, "reason": "patch-mismatch"},
        "emptyAbsentOrOneUnknownRefused": all(c[k] == UNKNOWN for k in ("empty", "absent", "oneUnknown")),
    }
    return all(checks.values()), {"checks": checks,
                                  "unknownForms": {u["patch"]: u["synergy"] for u in forms},
                                  "memberApi": api, "controls": {k: v if not v.get("available") else {"available": True,
                                                                 "rows": len(v["rows"])} for k, v in c.items()}}


decide = {"astraHigh:A1": a1}
results = {}
for b in blockers:
    key = f"{b['reviewer']}:{b['id']}" if "reviewer" in b else b["refs"][0]
    if key not in decide:
        results[key] = {"result": "open", "evidence": "no decision for this blocker"}
        continue
    ok, evidence = decide[key]()
    results[key] = {"result": "cleared" if ok else "open", "claim": b.get("claim") or b.get("claims"), "evidence": evidence}
out = {"round2Verdict": json.loads(recon.read_text())["verdict"], "confirmedBlockers": len(blockers), "blockers": results}
out_path.write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n")
for k, v in results.items():
    print(f"{k}: {v['result']}")
sys.exit(0 if len(results) == len(blockers) and all(v["result"] == "cleared" for v in results.values()) else 1)
