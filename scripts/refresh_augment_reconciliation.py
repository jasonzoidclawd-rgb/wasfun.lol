#!/usr/bin/env python3
"""Keep augment-reconciliation-report.json aligned with the committed augments.json.

The report says it is generated from the committed artifacts, but nothing in
the pipeline regenerated it: when upstream moved an augment between
availability statuses, the refreshed augments.json and the pinned report
disagreed, `augment-authority-model.test.ts` failed at the publish gate, and
every data refresh was blocked (2026-09-26 onward).

This rewrites only the sections derived from augments.json's availability:
`availability.byStatus` / `conflicts` / `conflictCount`, the per-status lists
(`unverifiedLegacy`, `candidateRegistryPresent`, `disabled`, `removed`) and the
status of each curated system-breaker entry. An augment that stays in the same
list keeps its entry (its signal snapshot carries timestamps that move every
run); only newly listed augments get a fresh entry, so the file changes exactly
when list membership or a count changes. The historical sections (wiki,
identity, source counts, the curated entries' signal snapshot) are left as they
are. On unchanged data it writes nothing.

Usage:
    python3 scripts/refresh_augment_reconciliation.py [--check]
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from data_paths import INTERNAL_DATA_DIR

REPORT = "augment-reconciliation-report.json"
AUGMENTS = "augments.json"
LISTS = {
    "unverifiedLegacy": "unverified_legacy",
    "candidateRegistryPresent": "candidate_registry_present",
    "disabled": "disabled",
    "removed": "removed",
}


def _entry(augment: dict) -> dict:
    return {"slug": augment["slug"], "augmentId": augment.get("augmentId"), "name": augment.get("name"),
            "signals": (augment.get("availability") or {}).get("signals")}


def refreshed(report: dict, augments: list[dict]) -> dict:
    """The report with its availability-derived sections recomputed from augments."""
    statuses = report["availability"]["validStatuses"]
    status_of = {a["slug"]: (a.get("availability") or {}).get("status") for a in augments}
    unknown = sorted({s for s in status_of.values() if s not in statuses}, key=str)
    if unknown:
        raise ValueError(f"augments.json has availability statuses the report does not know: {unknown}")
    by_status = {status: sum(1 for s in status_of.values() if s == status) for status in statuses}
    out = json.loads(json.dumps(report))  # deep copy; key order preserved
    out["availability"]["byStatus"] = by_status
    def entries(previous: list[dict], status: str) -> list[dict]:
        kept = {e["slug"]: e for e in previous if isinstance(e, dict) and "slug" in e}
        rows = sorted((a for a in augments if status_of[a["slug"]] == status), key=lambda a: a["slug"])
        return [kept.get(a["slug"]) or _entry(a) for a in rows]

    conflicts = entries(out["availability"].get("conflicts") or [], "conflict")
    out["availability"]["conflicts"] = conflicts
    out["availability"]["conflictCount"] = len(conflicts)
    for section, status in LISTS.items():
        rows = entries(out[section].get("augments") or [], status)
        out[section] = {**out[section], "count": len(rows), "augments": rows}
    for entry in out["curatedBreakerReconciliation"]:
        if entry["slug"] not in status_of:
            raise ValueError(f"curated breaker {entry['slug']!r} is not in augments.json")
        entry["availability"]["status"] = status_of[entry["slug"]]
    return out


def serialize(doc: dict) -> str:
    return json.dumps(doc, ensure_ascii=False, indent=2) + "\n"


def main(argv: list[str] | None = None, data_dir: Path = INTERNAL_DATA_DIR) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--check", action="store_true", help="exit 1 if the report is out of date; write nothing")
    args = parser.parse_args(argv)
    path = data_dir / REPORT
    current = path.read_text(encoding="utf-8")
    augments = json.loads((data_dir / AUGMENTS).read_text(encoding="utf-8"))["augments"]
    new = serialize(refreshed(json.loads(current), augments))
    if new == current:
        print("augment reconciliation report: up to date")
        return 0
    if args.check:
        print("augment reconciliation report: out of date with augments.json", file=sys.stderr)
        return 1
    tmp = path.with_suffix(".json.tmp")
    tmp.write_text(new, encoding="utf-8")
    tmp.replace(path)
    print(f"augment reconciliation report: refreshed ({json.loads(new)['availability']['byStatus']})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
