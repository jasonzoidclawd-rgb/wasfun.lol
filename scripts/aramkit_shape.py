#!/usr/bin/env python3
"""Print the shape of ARAMKit's real statistics files, for mapping the lane.

The lane (fetch_aramkit_stats.py) was built against synthetic files; its first
real run on 2026-10-14 stopped at `augment-rankings.json: no rows list`. This
reads the release page and one copy of each file the lane needs (six requests,
paced like the lane) and prints key names, types, list lengths and the first
element of each list, with long strings cut. It prints no full file, so the
log never carries ARAMKit's data in bulk.

    python3 scripts/aramkit_shape.py [--champion 157] [--check]

--check then runs the whole lane (fetch, normalize, validate, build both
feeds) into a scratch copy of data/internal and prints counts only: how many
champions came out with their own augment rows, and whether any champion's
rows equal another's or the global rate. Nothing in the repo is written. It
reads every champion file once (about 350 paced requests), like one refresh.
"""

from __future__ import annotations

import argparse
import json
import shutil
import sys
import tempfile
from pathlib import Path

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


def item_rows(detail: dict, rows: int = 3) -> dict:
    """The first rows of each item slot and build archetype in full (a few rows, never the file)."""
    population = detail.get("all", detail)
    out: dict[str, object] = {}
    for kind in ("items", "builds"):
        block = population.get(kind) or {}
        for variant in ("filtered", "unfiltered"):
            part = block.get(variant) or {}
            if kind == "items":
                for slot, slot_rows in (part.get("slots") or {}).items():
                    out[f"items.{variant}.slots.{slot}"] = {"len": len(slot_rows), "first": slot_rows[:rows]}
            else:
                for arch in part.get("archetypes") or []:
                    profiles = arch.get("profiles") or []
                    out[f"builds.{variant}.{arch.get('key')}"] = {
                        **{k: v for k, v in arch.items() if k != "profiles"},
                        "profiles": {"len": len(profiles), "first": [shape(p, 0, 8) for p in profiles[:2]]},
                    }
    return out


def check() -> int:
    """The full lane into a scratch data dir; prints counts, writes nothing in the repo."""
    from aramkit_contract import ARAMKIT_CONTRACT
    from aramkit_normalize import AramkitNormalizer
    from fetch_aramgg_stats import COMPANIONS, FEEDS, INTERNAL_DATA_DIR, RefreshFailed, run_refresh, structural_patch_now

    scratch = Path(tempfile.mkdtemp(prefix="aramkit-check-"))
    for name in FEEDS + COMPANIONS:
        if (INTERNAL_DATA_DIR / name).exists():
            shutil.copy(INTERNAL_DATA_DIR / name, scratch / name)
    client, normalizer = AramkitHttpClient(), AramkitNormalizer()
    try:
        summary = run_refresh(client, normalizer, ARAMKIT_CONTRACT, data_dir=scratch,
                              structural_patch=structural_patch_now(), force=True)
    except RefreshFailed as exc:
        print(f"\n== check: FAILED at {exc.stage} ==\n{exc}")
        print(json.dumps({k: (v if not isinstance(v, list) else {"count": len(v), "first": v[:5]})
                          for k, v in normalizer.report.items()}, indent=1, default=str))
        return 1
    print("\n== check: refresh summary ==")
    print(json.dumps(summary, indent=1, default=str)[:4000])
    stats = json.loads((scratch / FEEDS[0]).read_text(encoding="utf-8"))
    build = json.loads((scratch / FEEDS[1]).read_text(encoding="utf-8"))
    global_rate = {r.get("augmentId"): r.get("winRate") for r in stats.get("rows", [])}
    champions = build.get("champions", {})
    with_rows, fingerprints, copies, rows_total, staged = 0, {}, 0, 0, 0
    for slug, champ in champions.items():
        rows = [r for r in champ.get("augments", []) if r.get("winRate") is not None and r.get("games")]
        rows_total += len(rows)
        staged += sum(1 for r in rows if r.get("stages"))
        copies += sum(1 for r in rows if global_rate.get(r.get("augmentId")) == r.get("winRate"))
        if rows:
            with_rows += 1
            fingerprints.setdefault(tuple(sorted((r.get("augmentId"), r.get("winRate")) for r in rows)), []).append(slug)
    shared = [slugs for slugs in fingerprints.values() if len(slugs) > 1]
    print("\n== check: every champion ==")
    print(json.dumps({
        "provider": build.get("provenance", {}).get("provider") if isinstance(build.get("provenance"), dict) else None,
        "patch": build.get("patch"), "dataDate": build.get("dataDate"), "semantics": build.get("semantics"),
        "champions": len(champions), "championsWithOwnRows": with_rows,
        "championsWithoutRows": sorted(slug for slug, c in champions.items()
                                       if not any(r.get("games") for r in c.get("augments", []))),
        "augmentRows": rows_total, "rowsWithPickStages": staged, "rowsEqualToGlobalRate": copies,
        "championsSharingIdenticalRows": shared[:10],
        "normalizeReport": {k: len(v) if isinstance(v, list) else v for k, v in normalizer.report.items()},
    }, indent=1, default=str))
    print(f"\nrequests: {client.requests_made}")
    return 0 if with_rows == len(champions) and not shared else 1


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--champion", default="157", help="Riot numeric champion key (default Yasuo)")
    ap.add_argument("--check", action="store_true", help="then run the whole lane into a scratch dir (see above)")
    ap.add_argument("--items", action="store_true", help="also print the first rows of each item slot and build archetype")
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
    if args.items:
        print(f"\n== champion-details/{args.champion}.json items and builds (first rows) ==")
        print(json.dumps(item_rows(client.fetch_champion_detail_payload(args.champion)), indent=1, ensure_ascii=False))
    print(f"\nrequests: {client.requests_made}")
    return check() if args.check else 0


if __name__ == "__main__":
    sys.exit(main())
