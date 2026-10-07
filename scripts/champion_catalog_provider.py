#!/usr/bin/env python3
"""Switch the champion catalog's statistics to the promoted ARAMGG feed.

Owner decision 2026-10-07 ("Full switch"): once ARAMGG's feeds are promoted,
champion win rate, pick rate, tier and rank come from ARAMGG too, and
meta.json names it, so no page shows one provider's champion numbers beside
the other's augment numbers. Whole catalog, never row by row: a champion
ARAMGG does not list gets null statistics, not arammayhem's.

ARAMGG's champion tier is 1 (strongest) to 5 (weakest); it maps in order onto
the catalog's five letters. Rank orders by that tier, then win rate.

A no-op while the build feed is arammayhem's (the legacy lane still owns the
catalog then). Reads and writes data/internal only; export_public_catalog.py
publishes the result.
"""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = Path(os.environ.get("DATA_DIR", ROOT / "data" / "internal"))

SOURCE_URL = "https://aramgg.com"
TIER_BY_SOURCE_TIER = {1: "S+", 2: "S", 3: "A", 4: "B", 5: "C"}
STAT_FIELDS = ("tier", "rank", "win_rate", "pick_rate")


def _read(name: str) -> dict:
    return json.loads((DATA_DIR / name).read_text(encoding="utf-8"))


def _write(name: str, value: dict) -> None:
    path = DATA_DIR / name
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.replace(tmp, path)


def switch_catalog(build: dict, catalog: dict) -> dict:
    feed = build.get("champions") or {}
    ranked = sorted(
        (slug for slug, c in feed.items() if c.get("sourceTier") in TIER_BY_SOURCE_TIER),
        key=lambda slug: (feed[slug]["sourceTier"], -(feed[slug].get("winRate") or 0), slug),
    )
    rank = {slug: i for i, slug in enumerate(ranked, start=1)}
    rows = []
    for row in catalog.get("champions", []):
        c = feed.get(row.get("slug"))
        stats = {
            "tier": TIER_BY_SOURCE_TIER.get(c.get("sourceTier")) if c else None,
            "rank": rank.get(row.get("slug")),
            "win_rate": c.get("winRate") if c else None,
            "pick_rate": c.get("pickRate") if c else None,
        }
        rows.append({**row, **stats})
    return {**catalog, "patch": build["patch"], "scraped_at": build["fetchedAt"], "champions": rows}


def main() -> int:
    build = _read("champion-build-feed.json")
    if (build.get("provenance") or {}).get("provider") != "aramgg":
        print("champion catalog: build feed is not ARAMGG's; the legacy catalog stands")
        return 0
    catalog = switch_catalog(build, _read("champions.json"))
    _write("champions.json", catalog)
    _write("meta.json", {"patch": build["patch"], "scraped_at": build["fetchedAt"], "source": SOURCE_URL})
    listed = sum(1 for r in catalog["champions"] if r["win_rate"] is not None)
    print(f"champion catalog: ARAMGG {build['patch']}, {listed}/{len(catalog['champions'])} champions with statistics")
    return 0


if __name__ == "__main__":
    sys.exit(main())
