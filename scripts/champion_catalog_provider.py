#!/usr/bin/env python3
"""Switch the champion and augment catalogs' statistics to the promoted ARAMGG feeds.

Owner decision 2026-10-07 ("Full switch"): once ARAMGG's feeds are promoted,
champion win rate, pick rate, tier and rank come from ARAMGG too, and
meta.json names it, so no page shows one provider's champion numbers beside
the other's augment numbers. Whole catalog, never row by row: a champion
ARAMGG does not list gets null statistics, not arammayhem's.

ARAMGG's champion tier is 1 (strongest) to 5 (weakest); it maps in order onto
the catalog's five letters. Rank orders by that tier, then win rate.

The same holds for the catalog's augment win rates (augments.json, read by the
Oracle score and the damage sim): with ARAMGG's augment feed promoted, every
row's win_rate and its provenance come from that feed, and the win-rate feed
the catalog cites is rewritten from it, so no score mixes the two providers.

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


def switch_augment_win_rates(stats: dict, augments: dict, winrate_feed: dict) -> tuple[dict, dict]:
    win_rates: dict[str, float] = {}
    for row in stats.get("rows", []):
        if row.get("augmentId") and isinstance(row.get("winRate"), (int, float)):
            win_rates.setdefault(row["augmentId"], row["winRate"])
    rows = []
    for row in augments.get("augments", []):
        win_rate = win_rates.get(row.get("augmentId")) if row.get("augmentId") else None
        provenance = {**(row.get("provenance") or {}),
                      "win_rate": "aramgg:augment-stats-feed" if win_rate is not None else "aramgg:augment-stats-feed:null"}
        rows.append({**row, "win_rate": win_rate, "provenance": provenance})
    covered = sum(1 for r in rows if r["win_rate"] is not None)
    catalog = {**augments, "augments": rows,
               "counts": {**(augments.get("counts") or {}), "winRateCoverage": covered}}
    ids = {r.get("augmentId") for r in rows if r.get("augmentId")}
    feed = {
        **winrate_feed,
        "source": "aramgg",
        "generated_at": stats["fetchedAt"],
        "win_rates": {k: v for k, v in win_rates.items() if k in ids},
        "missingAugmentIds": sorted(i for i in ids if i not in win_rates),
        "unmatched": [],
        "counts": {"sourceRows": len(stats.get("rows", [])), "matchedAugmentIds": covered,
                   "baseCatalogAugmentIds": len(ids), "missingWinRateAugmentIds": len(ids) - covered},
        "notes": ["Rewritten from ARAMGG's promoted augment-stats-feed (scripts/champion_catalog_provider.py); "
                  "CDragon remains augment definition authority."],
    }
    return catalog, feed


def fill_legacy_pick_rates(build: dict, catalog: dict) -> tuple[dict, int]:
    """The legacy catalog's champion pick rate, from the same provider's build feed.

    The arammayhem tier-list scrape quarantines its pick-rate cell, so every
    champion published a null pick rate while the build feed (same provider,
    validated to sum to 1000%) held one. A row takes it only when its win rate
    equals the feed's, which proves both come from the same snapshot; nothing
    else in the row changes.
    """
    feed = build.get("champions") or {}
    filled = 0
    rows = []
    for row in catalog.get("champions", []):
        c = feed.get(row.get("slug")) or {}
        same_snapshot = (
            isinstance(row.get("win_rate"), (int, float))
            and isinstance(c.get("winRate"), (int, float))
            and abs(row["win_rate"] - c["winRate"]) < 0.005
        )
        if row.get("pick_rate") is None and same_snapshot and isinstance(c.get("pickRate"), (int, float)):
            row = {**row, "pick_rate": c["pickRate"]}
            filled += 1
        rows.append(row)
    return {**catalog, "champions": rows}, filled


def main() -> int:
    build = _read("champion-build-feed.json")
    if (build.get("provenance") or {}).get("provider") != "aramgg":
        catalog, filled = fill_legacy_pick_rates(build, _read("champions.json"))
        if filled:
            _write("champions.json", catalog)
        print(f"champion catalog: build feed is not ARAMGG's; the legacy catalog stands "
              f"(pick rate filled on {filled} champions from the same provider)")
        return 0
    catalog = switch_catalog(build, _read("champions.json"))
    _write("champions.json", catalog)
    _write("meta.json", {"patch": build["patch"], "scraped_at": build["fetchedAt"], "source": SOURCE_URL})
    stats = _read("augment-stats-feed.json")
    if (stats.get("provenance") or {}).get("provider") == "aramgg":
        augments, feed = switch_augment_win_rates(stats, _read("augments.json"), _read("augment-winrate-feed.json"))
        _write("augments.json", augments)
        _write("augment-winrate-feed.json", feed)
        print(f"augment catalog: ARAMGG win rates on {augments['counts']['winRateCoverage']} augments")
    listed = sum(1 for r in catalog["champions"] if r["win_rate"] is not None)
    print(f"champion catalog: ARAMGG {build['patch']}, {listed}/{len(catalog['champions'])} champions with statistics")
    return 0


if __name__ == "__main__":
    sys.exit(main())
