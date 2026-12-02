#!/usr/bin/env python3
"""Public snapshot of the play routes for the champions that have playstyle text.

Reads data/internal/routes/<patch>-all.jsonl (routes.sql output, internal) and
writes src/content/playstyles/snapshot.json: only counts and shares for the
champions listed in src/content/playstyles/champions.txt. Nothing is computed
here beyond copying the fields, so every number on the page is a number from the
query output. `--check` fails when the checked-in snapshot differs.

usage: playstyles_snapshot.py [--patch 26.23] [--check]
"""
import argparse, json, pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
ap = argparse.ArgumentParser()
ap.add_argument("--patch", default="26.23")
ap.add_argument("--check", action="store_true")
a = ap.parse_args()
if not re.fullmatch(r"\d{2}\.\d{1,2}", a.patch):
    sys.exit(f"--patch must look like 26.23, got {a.patch!r}")

ROUTING_MAX = 5
wanted = [s for s in (ROOT / "src/content/playstyles/champions.txt").read_text().split() if s]
src = {}
for line in (ROOT / f"data/internal/routes/{a.patch}-all.jsonl").read_text().splitlines():
    row = json.loads(line)
    src[row["champion_slug"]] = row["routes"]

out = {"patch": a.patch, "champions": {}}
for slug in wanted:
    r = src[slug]
    assert r["patch"] == a.patch, (slug, r["patch"])
    acc = r["row_accounting"]
    out["champions"][slug] = {
        "totalRows": acc["total_rows"],
        "eligibleRows": acc["eligible_rows"],
        "routedRows": acc["routed_rows"],
        "otherBuildsRows": acc["unassigned_other_builds_rows"],
        "fewItemsRows": acc["unassigned_insufficient_items_rows"],
        "routes": [
            {
                "id": x["route_id"],
                "rows": x["rows"],
                "coreItems": [
                    {"id": c["item_id"], "rowsOnRoute": c["rows_on_route"], "shareOnRoute": c["share_on_route"]}
                    for c in x["core_items_detail"]
                ],
                "augments": [
                    {"slug": k["slug"], "rowsOnRoute": k["rows_on_route"], "championRows": k["champion_eligible_rows"]}
                    for k in x["key_augments"]
                ],
                # augments the query assigned to this route (gap_reason null: >=15 rows on the route,
                # lift >= 1.15, >= 1.15x the runner-up route); the strongest ROUTING_MAX by matches
                "routing": [
                    {
                        "slug": k["slug"],
                        "rows": k["top_route_rows"],
                        "championRows": k["champion_eligible_rows"],
                        "runnerUpRows": k["runner_up_rows"],
                        "runnerUpRouteId": k["runner_up_route_id"],
                    }
                    for k in sorted(
                        (k for k in r["augment_routing"] if k["gap_reason"] is None and k["route_id"] == x["route_id"]),
                        key=lambda k: (-k["top_route_rows"], k["slug"]),
                    )[:ROUTING_MAX]
                ],
            }
            for x in r["routes"]
        ],
    }

text = json.dumps(out, ensure_ascii=False, indent=1) + "\n"
target = ROOT / "src/content/playstyles/snapshot.json"
if a.check:
    if not target.exists() or target.read_text() != text:
        sys.exit("snapshot.json differs from the routes output: rerun scripts/playstyles_snapshot.py")
    print("snapshot.json matches")
else:
    target.write_text(text)
    print(f"wrote {target.relative_to(ROOT)}: {len(wanted)} champions")
