#!/usr/bin/env python3
"""Section 23, round 3: is each blocker round 1's reconciliation confirmed still cleared?

Round 2's r2/repro/check_r1_cleared.py, deciding every blocker the same way, with one change of inputs and two
output labels renamed (diff: r3/repro/check_r1_cleared.diff): the replay and green unittest logs are this round's
(<round dir>); the red unittest log, from before round 2 fixed Q19, is round 2's (r2/red/unittest-red.log), passed
on its own; "round2" and "round2Replays" read "thisRound" and "thisRoundsReplays".

Enumerates the confirmed blockers from round 1's reconciliation.json (so none is skipped: a blocker without a
decision below fails the gate), decides each from r1-cleared-report.json (this round's code's answers to round 1's
reproduction inputs, beside controls) and from the replay logs, writes out.json, and exits 1 unless all are cleared.

    python3 check_r1_cleared.py <r2/previous/reconciliation.json> <r3/repro/r1-cleared-report.json> <r3 dir>
        <r2/red/unittest-red.log> <out.json>
"""

import json
import re
import sys
from pathlib import Path

recon, report_path, rdir, red_log, out_path = (Path(a) for a in sys.argv[1:6])
blockers = json.loads(recon.read_text())["confirmedBlockers"]
rep = json.loads(report_path.read_text())
WORLD = "aramgg-client-upload/WORLD"

candidate_ok = all(v["expected"] == v["actual"] for v in rep["candidate"].values()) and len(rep["candidate"]) == 4


def a2():
    r = rep["A2"]
    unavailable = {"available": False, "reason": "no-champion-rates"}
    ok = (all(r[k]["display"] == {"scope": "unavailable"} and r[k]["pagePrints"] == "—" and r[k]["synergy"] == unavailable
              for k in ("reproduced", "smallerError"))
          and r["reproduced"]["winRate"] == 60.059
          and r["control"]["display"]["scope"] == "champion" and r["control"]["display"]["value"] == 60
          and r["control"]["synergy"]["available"] is True)
    return ok, {k: {"winRate": r[k]["winRate"], "display": r[k]["display"], "pagePrints": r[k]["pagePrints"],
                    "synergy": r[k]["synergy"] if k != "control" else {"available": r[k]["synergy"]["available"]}} for k in r}


def a3():
    """Round 1's three inputs, and the other forms of a population without one stated source and one stated region."""
    r = rep["A3"]
    unknown = {"available": False, "reason": "missing-outcome-provenance"}
    beyond = r.get("beyond") or []
    ok = (len(r["reproduced"]) == 3 and all(x["synergy"] == unknown for x in r["reproduced"])
          and len(beyond) == 7 and all(x["synergy"] == unknown for x in beyond)
          and r["control"]["population"] == WORLD and r["control"]["synergy"]["available"] is True)
    return ok, {"reproduced": r["reproduced"], "beyond": beyond,
                "control": {"population": r["control"]["population"], "available": r["control"]["synergy"]["available"]}}


def evidence_kept():
    """Q3/Q4/Q16 and herdr:B1: every projection that keeps a pair WR keeps the outcome evidence behind it."""
    b = rep["B1"]
    i = b["input"]
    want = {"wr": i["winRate"], "wins": i["wins"], "games": i["games"], "population": i["winRatePopulation"],
            "patch": i["winRatePatch"], "date": i["winRateDate"], "generatedAt": i["winRateGeneratedAt"],
            "minimumGames": i["winRateMinimumGames"]}
    syn_row = b["synergy"]["rows"][0] if b["synergy"].get("available") else {}
    api_row = (b["memberApi"]["body"].get("rows") or [{}])[0]
    acc = b["accessorRow"] or {}
    shown = b["display"]
    checks = {
        "synergyRow": {k: syn_row.get(k) == v for k, v in want.items()},
        "memberApiRow": {k: api_row.get(k) == v for k, v in want.items()},
        "accessorRow": {k: acc.get(k) == i[k] for k in ("winRate", "wins", "games", "winRatePopulation", "winRatePatch",
                                                         "winRateDate", "winRateGeneratedAt", "winRateMinimumGames")},
        "pageValue": {k: shown.get("value" if k == "wr" else k) == v for k, v in want.items()},
    }
    pairs = rep["candidatePairs"]
    candidate = (pairs["semantics"] == "champion-specific" and pairs["feedMeasured"] == pairs["accessorMeasured"]
                 == pairs["accessorKeepsAll"] == 20082 and pairs["pageKeepsAll"] == pairs["pageChampionScope"] > 0
                 and not pairs["mismatches"])
    ok = all(all(c.values()) for c in checks.values()) and b["memberApi"]["status"] == 200 and candidate
    return ok, {"fieldsEqualToTheInput": checks, "memberApiStatus": b["memberApi"]["status"], "overTheCandidate": pairs}


def a5():
    off, on = rep["A5"]["off"], rep["A5"]["control"]
    ok = (off["switch"] == "off" and off["rankedRows"] == 0 and off["poolHighlights"] == [] and not off["poolMarkupPrintsAScore"]
          and off["poolSections"] == 1
          and on["switch"] is None and on["rankedRows"] > 0 and len(on["poolHighlights"]) > 0 and on["poolMarkupPrintsAScore"])
    return ok, {"off": off, "control": {k: on[k] for k in ("switch", "rankedRows", "poolSections", "poolMarkupPrintsAScore")}
                | {"poolHighlights": len(on["poolHighlights"])}}


def q19():
    """A candidate is the same whatever the checkout holds; promotion keeps the checkout's rules."""
    logs = {name: (rdir / "fixed" / name).read_text() for name in ("checkouts.log", "checkouts-negative.log")}
    states = ("clean", "holds-this-candidate", "holds-the-paid-runs-candidate", "same-observation-seen-earlier")
    fixed = {s: f"RESULT {s}: identical file set and sha256" in logs["checkouts.log"] for s in states}
    unchanged = logs["checkouts.log"].count("# data/internal unchanged by the replay: yes")
    negative = dict(re.findall(r"^RESULT ([\w-]+): (.+)$", logs["checkouts-negative.log"], re.M))
    tests = ("test_a_candidate_is_the_same_whatever_the_checkout_already_holds",
             "test_promotion_never_replaces_this_lanes_snapshot_of_a_day",
             "test_promotion_never_restamps_an_observation_the_checkout_serves")
    green = (rdir / "green" / "unittest-green.log").read_text()
    red = red_log.read_text()
    unit = {t: {"thisRound": "ok" if re.search(rf"^{t} .*\.\.\. ok$", green, re.M) else "not ok",
                "beforeTheFix": "FAIL" if re.search(rf"^{t} .*\.\.\. FAIL$", red, re.M) else "not FAIL"} for t in tests}
    ok = (all(fixed.values()) and unchanged == 4 and "\nOK\n" in green
          and sum(v == "DIFFERS" for v in negative.values()) >= 1
          and all(u == {"thisRound": "ok", "beforeTheFix": "FAIL"} for u in unit.values()))
    return ok, {"thisRoundsReplays": fixed, "checkoutUnchangedByTheReplay": f"{unchanged}/4",
                "sameMatrixAtRound1Code": negative, "unitTests": unit}


def same_as_b1(*also):
    """Q3/Q4/Q16: herdr:B1's checks (the same claims); Q3's claims also include astraHigh:A2's tolerance."""
    def decide():
        kept, _ = evidence_kept()
        extra = {name: fn()[0] for name, fn in also}
        return kept and all(extra.values()), {"sameChecksAs": "herdr:B1", "evidenceKept": kept, **extra}
    return decide


decide = {"Q19": q19, "astraHigh:A2": a2, "astraHigh:A3": a3, "astraHigh:A5": a5, "herdr:B1": evidence_kept,
          "Q3": same_as_b1(("toleranceAsAstraHighA2", a2)), "Q4": same_as_b1(), "Q16": same_as_b1()}
results = {}
for b in blockers:
    key = f"{b['reviewer']}:{b['id']}" if "reviewer" in b else b["refs"][0]
    if key not in decide:
        results[key] = {"result": "open", "evidence": "no decision for this blocker"}
        continue
    ok, evidence = decide[key]()
    results[key] = {"result": "cleared" if ok and candidate_ok else "open", "claim": b.get("claim") or b.get("claims"),
                    "evidence": evidence}
out = {"round1Verdict": json.loads(recon.read_text())["verdict"], "confirmedBlockers": len(blockers),
       "candidateInDataInternalMatchesSums": candidate_ok, "blockers": results}
out_path.write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n")
for k, v in results.items():
    print(f"{k}: {v['result']}")
sys.exit(0 if len(results) == len(blockers) and all(v["result"] == "cleared" for v in results.values()) else 1)
