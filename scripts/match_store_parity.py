"""Check that every whole-patch read gives the same answer on the BigQuery copy as on Supabase.

Owner card 2026-12-17 (「Supabase 只留最近 7 天」): before Supabase drops games older than seven days, the readers that
moved to BigQuery (scripts/match_store.py) must agree with their Postgres twins on a patch Supabase still holds in
full. Each read runs once per store; the JSON answers are compared after normalising what the two engines print
differently (timestamp spelling, float digits, the order of rows that are sets). Exit 1 on any difference.

Env: SUPABASE_DB_URL (+ psql), BQ_MIRROR_PROJECT_ID, BQ_MIRROR_SA_JSON.
usage: match_store_parity.py [--patch 26.24] [--previous 26.23]
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from datetime import datetime
from typing import Callable

import augment_offer_model
import own_champion_augments
import wasfun_stats_client
from bigquery_mirror import BigQuery
from match_store import bigquery_runner
from prune_old_patches import current_patch

Runner = Callable[[str], str]
SAMPLE = 3


def reads(patch: str, previous: str | None) -> dict[str, Callable[[str | None], str]]:
    """name -> SQL builder taking the BigQuery project (None = Postgres)."""
    both = [previous, patch] if previous and previous != patch else [patch]
    return {
        "own_stats_lane": lambda project: wasfun_stats_client.build_sql(patch, project),
        "champion_augments": lambda project: own_champion_augments.build_sql(patch, project),
        "offer_picks": lambda project: augment_offer_model.picks_json_sql(patch, project),
        "offer_augment_counts": lambda project: augment_offer_model.augment_counts_sql(both, project),
        "offer_rounds": lambda project: augment_offer_model.rounds_sql([patch], project),
    }


def _timestamp(text: str) -> str | None:
    if len(text) < 19 or text[4] != "-" or text[10] not in "T ":
        return None
    try:
        return datetime.fromisoformat(text.replace("Z", "+00:00").replace(" ", "T", 1)).isoformat()
    except ValueError:
        return None


def normal(value):
    """The same value whichever engine printed it. A list of rows (all lists or objects) is a set: sorted. A list of
    plain values (augment slugs, item ids) keeps its order."""
    if isinstance(value, dict):
        return {k: normal(v) for k, v in sorted(value.items())}
    if isinstance(value, list):
        items = [normal(v) for v in value]
        if items and all(isinstance(v, (list, dict)) for v in items):
            items.sort(key=lambda v: json.dumps(v, sort_keys=True))
        return items
    if isinstance(value, float):
        return int(value) if value.is_integer() else round(value, 6)
    if isinstance(value, str):
        return _timestamp(value) or value
    return value


def differences(pg, bq, path: str = "$") -> list[str]:
    """Where two normalised answers differ (first few per list)."""
    if isinstance(pg, dict) and isinstance(bq, dict):
        out = []
        for key in sorted(set(pg) | set(bq)):
            if key not in pg or key not in bq:
                out.append(f"{path}.{key}: only in {'postgres' if key in pg else 'bigquery'}")
            else:
                out += differences(pg[key], bq[key], f"{path}.{key}")
        return out
    if isinstance(pg, list) and isinstance(bq, list) and (len(pg) != len(bq) or pg != bq):
        if pg and all(isinstance(v, (list, dict)) for v in pg + bq):
            a = {json.dumps(v, sort_keys=True) for v in pg}
            b = {json.dumps(v, sort_keys=True) for v in bq}
            only_pg, only_bq = sorted(a - b), sorted(b - a)
            return [f"{path}: {len(pg)} rows in postgres, {len(bq)} in bigquery; {len(only_pg)} only in postgres "
                    f"{only_pg[:SAMPLE]}, {len(only_bq)} only in bigquery {only_bq[:SAMPLE]}"]
    if pg != bq:
        return [f"{path}: postgres {json.dumps(pg)[:200]} != bigquery {json.dumps(bq)[:200]}"]
    return []


def compare(patch: str, previous: str | None, pg: Runner, bq: Runner, project: str) -> dict:
    report: dict = {"patch": patch, "previous": previous, "reads": {}}
    for name, build in reads(patch, previous).items():
        a = normal(json.loads(pg(build(None)) or "null"))
        b = normal(json.loads(bq(build(project)) or "null"))
        diffs = differences(a, b)
        entry: dict = {"same": not diffs}
        if isinstance(a, dict) and "matches" in a:
            entry["matches"] = {"postgres": a.get("matches"), "bigquery": b.get("matches") if isinstance(b, dict)
                                else None}
        if isinstance(a, list):
            entry["rows"] = {"postgres": len(a), "bigquery": len(b) if isinstance(b, list) else None}
        if diffs:
            entry["differences"] = diffs[:20]
        report["reads"][name] = entry
    report["same"] = all(r["same"] for r in report["reads"].values())
    return report


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--patch", help="store label (default: public/data/pipeline-status.json)")
    ap.add_argument("--previous", help="earlier label for the offer model's pooled counts")
    args = ap.parse_args()
    project, key = os.environ.get("BQ_MIRROR_PROJECT_ID"), os.environ.get("BQ_MIRROR_SA_JSON")
    url, psql = os.environ.get("SUPABASE_DB_URL"), wasfun_stats_client.find_psql()
    if not (project and key and url and psql):
        print("parity needs BQ_MIRROR_PROJECT_ID, BQ_MIRROR_SA_JSON, SUPABASE_DB_URL and psql", file=sys.stderr)
        return 2
    patch = args.patch or current_patch()
    report = compare(patch, args.previous, wasfun_stats_client.psql_runner(url, psql),
                     bigquery_runner(BigQuery.from_key(project, key)), project)
    print(json.dumps(report, indent=1, ensure_ascii=False))
    return 0 if report["same"] else 1


if __name__ == "__main__":
    sys.exit(main())
