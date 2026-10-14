#!/usr/bin/env python3
"""Print the shape of ARAMKit's real statistics files, for mapping the lane.

The lane (fetch_aramkit_stats.py) was built against synthetic files; its first
real run on 2026-10-14 stopped at `augment-rankings.json: no rows list`. This
reads the release page and one copy of each file the lane needs (six requests,
paced like the lane) and prints key names, types, list lengths and the first
element of each list, with long strings cut. It prints no full file, so the
log never carries ARAMKit's data in bulk.

    python3 scripts/aramkit_shape.py [--champion 157]
"""

from __future__ import annotations

import argparse
import json
import sys

from aramkit_client import AramkitHttpClient

MAX_KEYS = 40
MAX_STR = 60


def shape(value: object, depth: int = 0, max_depth: int = 6) -> object:
    """A small skeleton of `value`: dict keys with their shapes, a list's length and first item."""
    if depth >= max_depth:
        return f"<{type(value).__name__}>"
    if isinstance(value, dict):
        out: dict[str, object] = {}
        for i, (k, v) in enumerate(value.items()):
            if i == MAX_KEYS:
                out["…"] = f"{len(value) - MAX_KEYS} more keys"
                break
            out[k] = shape(v, depth + 1, max_depth)
        return out
    if isinstance(value, list):
        if not value:
            return "[] (empty)"
        return {"<list len>": len(value), "<first>": shape(value[0], depth + 1, max_depth)}
    if isinstance(value, str):
        return value if len(value) <= MAX_STR else value[:MAX_STR] + "…"
    return value


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--champion", default="157", help="Riot numeric champion key (default Yasuo)")
    args = ap.parse_args(argv)

    client = AramkitHttpClient()
    version = client.fetch_version_payload()
    print("== release ==")
    print(json.dumps(version, indent=1, ensure_ascii=False))
    for label, fetch in (
        ("augment-rankings.json (all)", client.fetch_global_augment_payload),
        ("champion-rankings.json (all, high)", client.fetch_champion_index_payload),
        (f"champion-details/{args.champion}.json (all, high)",
         lambda: client.fetch_champion_detail_payload(args.champion)),
    ):
        print(f"\n== {label} ==")
        print(json.dumps(shape(fetch()), indent=1, ensure_ascii=False))
    print(f"\nrequests: {client.requests_made}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
