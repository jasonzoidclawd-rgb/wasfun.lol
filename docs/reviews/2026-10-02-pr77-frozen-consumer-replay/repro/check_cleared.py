#!/usr/bin/env python3
"""Section 23 gate: are the proof run's four confirmed blockers cleared over the fixed replay?

Reads the fixed candidate (json + gzip only) and repro/cleared-report.json (the fixed site functions' output,
written by repro-cleared.test.ts.txt), decides each blocker the way reconciliation/reproductions.json of the
2026-10-01 proof packet confirmed it, writes repro/cleared.json, and exits 1 unless all four are cleared.

    python3 check_cleared.py <fixed candidate> <fixed/sha256.txt> <repro/cleared-report.json> <out.json>
"""

import gzip
import hashlib
import json
import sys
from pathlib import Path

EVIDENCE = ("wins", "games", "population", "winRatePopulation", "winRatePatch", "winRateDate",
            "winRateGeneratedAt", "winRateMinimumGames")
PROVENANCE = ("winRatePopulation", "winRatePatch", "winRateDate")

cand, sums_path, report_path, out_path = (Path(a) for a in sys.argv[1:5])
sums = dict(reversed(line.split()) for line in sums_path.read_text().splitlines())
digests = {rel: hashlib.sha256((cand / rel).read_bytes()).hexdigest() for rel in sums}
report = json.loads(report_path.read_text())
result = {"candidateMatchesRecordedSums": digests == sums, "reportReadTheseFeeds": all(
    report["candidate"]["sha256"].get(rel) == sums[rel] for rel in ("champion-build-feed.json", "augment-stats-feed.json"))}

syn = report["synergy"]
cited = {c["slug"]: c for c in syn["cited"]}

# A1: no WORLD pair WR is tested against a Tencent CN baseline, and the accessor says what its WR measured
acc = report["pairAccessor"]
feed_row, row = acc["feedRow"], acc["accessorRow"]
a1 = {
    "listedSynergyRows": syn["listedRows"],
    "zileanMountainSoul": cited["zilean"]["synergy"],
    "annie1002": {k: row.get(k) for k in ("winRate", "wins", "games", "appearancePopulation", *PROVENANCE)},
    "accessorKeys": acc["accessorKeys"],
}
a1_ok = (syn["listedRows"] == 0 and cited["zilean"]["synergy"] == {"available": False, "reason": "population-mismatch"}
         and all(row.get(k) == feed_row.get(k) for k in ("winRate", "wins", "games", *PROVENANCE))
         and row.get("appearancePopulation") == feed_row.get("population") and "population" not in acc["accessorKeys"])

# B2: no significance claim at all, while the pre-fix method still lists its 355 rows from the same feeds
b2 = {"listedSynergyRows": syn["listedRows"], "unavailableByReason": syn["unavailableByReason"],
      "preFixMethodWouldList": syn["preFixMethodWouldList"], "twistedFateEchoCast": cited["twistedfate"]["synergy"]}
b2_ok = (syn["listedRows"] == 0 and syn["preFixMethodWouldList"] == 355
         and cited["twistedfate"]["synergy"] == {"available": False, "reason": "population-mismatch"})

# B1: every value the champion page receives is that champion's own pair WR or nothing, never the global one
page = report["championPage"]
own = [r for r in page["rows"] if all(r["shown"][c] == {"scope": "champion", "value": r["pairWr"][c], **{k: r["shown"][c][k] for k in ("wins", "games", "population", "patch", "date")}} for c in page["champions"])]
global_shown = sum(1 for r in page["rows"] for c in page["champions"] if r["shown"][c].get("value") == r["global"] and r["pairWr"][c] != r["global"])
b1 = {"sharedLiveAugments": page["sharedLiveAugmentsMeasuredOnAllFive"], "shownAsEachChampionsOwn": len(own),
      "shownEqualToGlobalWhereThePairDiffers": global_shown, "scopesOverEveryChampionAndLiveAugment": page["everyChampionEveryLiveAugmentScopes"]}
b1_ok = (len(own) == len(page["rows"]) == page["sharedLiveAugmentsMeasuredOnAllFive"] == 29 and global_shown == 0
         and "global" not in page["everyChampionEveryLiveAugmentScopes"])

# A2: the champion snapshot keeps every measured WR's wins/games and every outcome field its source row has
feed = json.loads((cand / "champion-build-feed.json").read_text(encoding="utf-8"))
snap = json.loads(gzip.decompress((cand / "stats-snapshots" / feed["dataDate"] / "champion-build-feed.json.gz").read_bytes()))
src = {(s, r["sourceSlug"]): r for s, c in feed["champions"].items() for r in c["augments"]}
rows = {(s, r["sourceSlug"]): r for s, c in snap["champions"].items() for r in c["augments"]}
measured = {k: r for k, r in rows.items() if r.get("winRate") is not None}
backed = [r for r in measured.values() if type(r.get("wins")) is int and type(r.get("games")) is int and r["games"] > 0
          and 0 <= r["wins"] <= r["games"] and abs(100 * r["wins"] / r["games"] - r["winRate"]) <= 0.06]
lost = {f: sum(1 for k, r in src.items() if f in r and rows.get(k, {}).get(f, object()) != r[f]) for f in ("winRate", *EVIDENCE)}
no_prov = lambda rs: sum(1 for r in rs if r.get("winRate") is not None and not set(PROVENANCE) <= r.keys())
stats = json.loads((cand / "augment-stats-feed.json").read_text(encoding="utf-8"))
gsnap = {r["sourceSlug"]: r for r in json.loads(gzip.decompress((cand / "stats-snapshots" / stats["dataDate"] / "augment-stats-feed.json.gz").read_bytes()))["rows"]}
glost = {f: sum(1 for r in stats["rows"] if f in r and gsnap.get(r["sourceSlug"], {}).get(f, object()) != r[f]) for f in ("winRate", *EVIDENCE)}
a2 = {"semantics": snap.get("semantics", {}).get("augments[].winRate", {}).get("status"),
      "measuredRows": len(measured), "measuredRowsWhoseOwnWinsGamesReproduceTheWr": len(backed),
      "feedFieldsDroppedOrChangedInTheSnapshot": lost,
      "measuredRowsWithoutPopulationPatchDate": {"snapshot": no_prov(rows.values()), "feed": no_prov(src.values())},
      "globalFeedFieldsDroppedOrChangedInTheSnapshot": glost}
a2_ok = (a2["semantics"] == "champion-specific" and len(measured) == len(backed) == 20082 and set(rows) == set(src)
         and not any(lost.values()) and not any(glost.values())
         and a2["measuredRowsWithoutPopulationPatchDate"]["snapshot"] == a2["measuredRowsWithoutPopulationPatchDate"]["feed"])

verdict = lambda ok: "cleared" if ok and result["candidateMatchesRecordedSums"] and result["reportReadTheseFeeds"] else "open"
result.update({"astraHigh:A1": {"result": verdict(a1_ok), "evidence": a1}, "herdr:B2": {"result": verdict(b2_ok), "evidence": b2},
               "herdr:B1": {"result": verdict(b1_ok), "evidence": b1}, "astraHigh:A2": {"result": verdict(a2_ok), "evidence": a2}})
out_path.write_text(json.dumps(result, indent=1) + "\n")
for k in ("astraHigh:A1", "astraHigh:A2", "herdr:B1", "herdr:B2"):
    print(f"{k}: {result[k]['result']}")
sys.exit(0 if all(result[k]["result"] == "cleared" for k in ("astraHigh:A1", "astraHigh:A2", "herdr:B1", "herdr:B2")) else 1)
