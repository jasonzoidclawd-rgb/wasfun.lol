#!/usr/bin/env python3
"""ARAMKit's other public files for the release the statistics feeds came from.

The ARAMKit lane (fetch_aramkit_stats.py) reads the augment and champion files.
The same release holds three more files no feed carried; this reads them once
per release, after the lane has promoted:

    stats/all/item-rankings.json   every finished item's games, win rate and pick
                                   rate: overall, by item slot (1st..6th item) and
                                   by champion class
    stats/all/augment-rarity.json  how often each pick is silver, gold or
                                   prismatic, and the next pick's odds after each
    stats/all/map-rankings.json    each map's share of games, blue/red side win
                                   rate and average game length

→ data/internal/aramkit-extras.json (internal: the site renders a few rates
from it server-side; it is never copied to public/data).

The release is the promoted feeds' `dataVersion`, never the page's newest
dataPath, so the items and odds always describe the same games as the feeds.
ARAMKit's item tier letters are not kept: items are graded by build rate only
(owner decision 2026-10-10), and a second letter scale would contradict it.

RIGHTS: the ARAMKit lane's owner-accepted terms risk (aramkit_contract,
`rights.basis`); a 403/429 stops at once and the previous file stays.

Exit codes: 0 written, or the release is unchanged · 2 skipped (lane not
enabled, or the promoted feeds are not ARAMKit's) · 3 failed (nothing written).
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path

from data_paths import INTERNAL_DATA_DIR

LANE_SWITCH = "WASFUN_ARAMKIT_LANE"
FEED = INTERNAL_DATA_DIR / "augment-stats-feed.json"
OUT = INTERNAL_DATA_DIR / "aramkit-extras.json"
ITEMS = INTERNAL_DATA_DIR / "items.json"
SCHEMA_VERSION = 1

FILES = ("item-rankings.json", "augment-rarity.json", "map-rankings.json")
RARITIES = ("silver", "gold", "prismatic")
# ARAMKit's class names → the site's role keys (tierList.filters.*)
ROLES = {"Assassin": "assassin", "Fighter": "fighter", "Mage": "mage",
         "Marksman": "marksman", "Support": "support", "Tank": "tank"}
SLOTS = tuple(str(i) for i in range(1, 7))
# resources/maps.json of 2026-10-28; an unknown id keeps its number
MAP_SLUGS = {1: "howling-abyss", 2: "bloom-bridge", 3: "butchers-bridge"}
MIN_ITEMS = 60
MAPPED_SHARE = 0.9


class ExtrasError(ValueError):
    """A file is not in the shape read on 2026-10-30; nothing is written."""


def lane_enabled(flag: bool = False) -> bool:
    return flag or os.environ.get(LANE_SWITCH, "").strip().lower() == "on"


def _num(value: object, where: str) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ExtrasError(f"{where}: {value!r} is not a number")
    return float(value)


def _pct(value: object, where: str) -> float:
    v = _num(value, where)
    if not 0 <= v <= 1:
        raise ExtrasError(f"{where}: {v} is not a 0..1 fraction")
    return round(v * 100, 2)


def _games(value: object, where: str) -> int:
    v = _num(value, where)
    if v < 0 or v != int(v):
        raise ExtrasError(f"{where}: {v} is not a game count")
    return int(v)


def _rate_row(row: object, where: str) -> dict:
    if not isinstance(row, dict):
        raise ExtrasError(f"{where}: not an object")
    return {"games": _games(row.get("sampleCount"), f"{where}.sampleCount"),
            "winRate": _pct(row.get("winRate"), f"{where}.winRate"),
            "pickRate": _pct(row.get("pickRate"), f"{where}.pickRate")}


def load_item_names(path: Path = ITEMS) -> dict[str, str]:
    """item id → English name, from our catalog (the first row of an id wins)."""
    doc = json.loads(path.read_text(encoding="utf-8"))
    out: dict[str, str] = {}
    for it in [*doc.get("items", []), *doc.get("mayhemExclusive", [])]:
        if it.get("id") is not None and it.get("name"):
            out.setdefault(str(it["id"]), it["name"])
    return out


def normalize_items(payload: object, names: dict[str, str]) -> tuple[dict, list[str]]:
    """{name (lower case): {id, name, all, slots{1..6}, roles{role}}} and the unknown ids.

    An item is keyed by its English name, like the site's item usage: ARAMKit
    names an item by one of its ids while the page may be another copy of the
    same item. When two ids share a name the one with more games wins.
    """
    if not isinstance(payload, dict) or not isinstance(payload.get("all"), list):
        raise ExtrasError("item-rankings: no `all` list")

    def rows(lst: object, where: str) -> dict[str, dict]:
        if not isinstance(lst, list):
            raise ExtrasError(f"{where}: not a list")
        out = {}
        for i, row in enumerate(lst):
            rid = row.get("id") if isinstance(row, dict) else None
            if isinstance(rid, bool) or not isinstance(rid, int):
                raise ExtrasError(f"{where}[{i}].id: {rid!r} is not an item id")
            out[str(rid)] = _rate_row(row, f"{where}[{i}]")
        return out

    overall = rows(payload["all"], "item-rankings.all")
    slots = {s: rows((payload.get("slots") or {}).get(s, []), f"item-rankings.slots.{s}") for s in SLOTS}
    roles = {}
    for src, role in ROLES.items():
        block = (payload.get("roles") or {}).get(src)
        if not isinstance(block, dict):
            raise ExtrasError(f"item-rankings.roles.{src}: missing")
        roles[role] = rows(block.get("all"), f"item-rankings.roles.{src}.all")

    items: dict[str, dict] = {}
    unknown: list[str] = []
    for iid, rates in overall.items():
        name = names.get(iid)
        if not name:
            unknown.append(iid)
            continue
        key = name.lower()
        if key in items and items[key]["all"]["games"] >= rates["games"]:
            continue
        items[key] = {
            "id": iid,
            "name": name,
            "all": rates,
            "slots": {s: slots[s][iid] for s in SLOTS if iid in slots[s]},
            "roles": {r: roles[r][iid] for r in roles if iid in roles[r]},
        }
    return items, sorted(unknown, key=int)


def _rarity(value: object, where: str) -> str:
    r = str(value or "").strip().lower()
    if r not in RARITIES:
        raise ExtrasError(f"{where}: unknown rarity {value!r}")
    return r


def _odds(rows: object, where: str) -> dict[str, float]:
    if not isinstance(rows, list) or not rows:
        raise ExtrasError(f"{where}: no rows")
    out = {_rarity(r.get("rarity"), f"{where}[{i}]"): _pct(r.get("probability"), f"{where}[{i}].probability")
           for i, r in enumerate(rows) if isinstance(r, dict)}
    total = sum(out.values())
    if set(out) != set(RARITIES) or not 99.0 <= total <= 101.0:
        raise ExtrasError(f"{where}: odds {out} do not cover the three rarities and sum to 100%")
    return out


def normalize_rarity(payload: object) -> dict:
    """{stages: {"1": {games, odds{rarity: %}}}, next: {"1-2": {from rarity: {games, odds}}}}."""
    if not isinstance(payload, dict) or not isinstance(payload.get("stages"), dict):
        raise ExtrasError("augment-rarity: no `stages`")
    stages = {}
    for stage, block in sorted(payload["stages"].items()):
        where = f"augment-rarity.stages.{stage}"
        if not isinstance(block, dict):
            raise ExtrasError(f"{where}: not an object")
        stages[str(stage)] = {"games": _games(block.get("sampleCount"), f"{where}.sampleCount"),
                              "odds": _odds(block.get("rows"), f"{where}.rows")}
    if "1" not in stages:
        raise ExtrasError("augment-rarity: no first pick")
    nxt = {}
    for step, block in sorted((payload.get("transitions") or {}).items()):
        where = f"augment-rarity.transitions.{step}"
        if not isinstance(block, dict) or not isinstance(block.get("rows"), list):
            raise ExtrasError(f"{where}: no rows")
        nxt[str(step)] = {
            _rarity(r.get("rarity"), f"{where}[{i}]"): {
                "games": _games(r.get("sampleCount"), f"{where}[{i}].sampleCount"),
                "odds": _odds(r.get("next"), f"{where}[{i}].next"),
            }
            for i, r in enumerate(block["rows"]) if isinstance(r, dict)
        }
    return {"stages": stages, "next": nxt}


def normalize_maps(payload: object) -> list[dict]:
    """Maps that were played, most played first: share, side win rates, game length."""
    if not isinstance(payload, dict) or not isinstance(payload.get("rows"), list):
        raise ExtrasError("map-rankings: no rows")
    out = []
    for i, row in enumerate(payload["rows"]):
        where = f"map-rankings.rows[{i}]"
        if not isinstance(row, dict):
            raise ExtrasError(f"{where}: not an object")
        games = _games(row.get("sampleCount"), f"{where}.sampleCount")
        if not games:
            continue
        mid = row.get("id")
        out.append({
            "id": mid,
            "slug": MAP_SLUGS.get(mid, f"map-{mid}"),
            "games": games,
            "share": _pct(row.get("occurrenceRate"), f"{where}.occurrenceRate"),
            "blueWinRate": _pct(row.get("blueWinRate"), f"{where}.blueWinRate"),
            "redWinRate": _pct(row.get("redWinRate"), f"{where}.redWinRate"),
            "durationSeconds": round(_num(row.get("averageGameDuration"), f"{where}.averageGameDuration")),
        })
    if not out:
        raise ExtrasError("map-rankings: no map has games")
    if not 99.0 <= sum(m["share"] for m in out) <= 101.0:
        raise ExtrasError("map-rankings: map shares do not sum to 100%")
    return sorted(out, key=lambda m: -m["games"])


def build(raw: dict[str, object], *, feed: dict, names: dict[str, str], now: datetime) -> dict:
    items, unknown = normalize_items(raw["item-rankings.json"], names)
    if len(items) < MIN_ITEMS or len(items) < MAPPED_SHARE * (len(items) + len(unknown)):
        raise ExtrasError(f"item-rankings: only {len(items)} items named ({len(unknown)} unknown ids)")
    return {
        "schemaVersion": SCHEMA_VERSION,
        "provider": "aramkit",
        "dataVersion": feed.get("dataVersion"),
        "dataDate": feed.get("dataDate"),
        "patch": feed.get("patch"),
        "fetchedAt": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "units": {"winRate": "percent", "pickRate": "percent of the items finished in that list",
                  "odds": "percent", "share": "percent of games", "durationSeconds": "seconds"},
        "items": dict(sorted(items.items())),
        "unknownItemIds": unknown,
        "rarity": normalize_rarity(raw["augment-rarity.json"]),
        "maps": normalize_maps(raw["map-rankings.json"]),
    }


def write_atomic(doc: dict, path: Path = OUT) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=f".{path.name}.")
    with os.fdopen(fd, "w", encoding="utf-8") as fh:
        json.dump(doc, fh, ensure_ascii=False, indent=2)
        fh.write("\n")
    os.replace(tmp, path)


def read_from_dir(folder: Path) -> dict[str, object]:
    """The three files from a saved copy (flat, or under stats/all/)."""
    out = {}
    for name in FILES:
        for candidate in (folder / name, folder / "stats" / "all" / name):
            if candidate.is_file():
                out[name] = json.loads(candidate.read_text(encoding="utf-8"))
                break
        else:
            raise ExtrasError(f"{folder}: {name} not found")
    return out


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--force", action="store_true", help="refetch although the file holds the feeds' release")
    parser.add_argument("--enable", action="store_true", help=f"run although {LANE_SWITCH} is not 'on'")
    parser.add_argument("--from-dir", type=Path, help="read the three files from a saved copy; no requests")
    args = parser.parse_args(argv)
    if not lane_enabled(args.enable or args.from_dir is not None):
        print(f"ARAMKit extras skipped: not enabled ({LANE_SWITCH}=on, or --enable)")
        return 2
    try:
        feed = json.loads(FEED.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        print("ARAMKit extras skipped: no statistics feed")
        return 2
    if (feed.get("provenance") or {}).get("provider") != "aramkit" or not feed.get("dataVersion"):
        print("ARAMKit extras skipped: the promoted feeds are not ARAMKit's")
        return 2
    release = str(feed["dataVersion"])
    if not args.force and args.from_dir is None:
        try:
            if json.loads(OUT.read_text(encoding="utf-8")).get("dataVersion") == release:
                print(f"ARAMKit extras unchanged: {release}")
                return 0
        except (OSError, ValueError):
            pass
    try:
        if args.from_dir is not None:
            raw = read_from_dir(args.from_dir)
        else:
            from aramgg_client import AramggError
            from aramkit_client import AramkitHttpClient
            client = AramkitHttpClient()
            client.data_path = release
            try:
                raw = {name: client.fetch_stats_file(name) for name in FILES}
            except AramggError as exc:
                raise ExtrasError(str(exc)) from None
        doc = build(raw, feed=feed, names=load_item_names(), now=datetime.now(timezone.utc))
    except ExtrasError as exc:
        print(f"ARAMKit extras failed; previous file kept: {exc}", file=sys.stderr)
        return 3
    write_atomic(doc)
    print(json.dumps({"dataVersion": release, "items": len(doc["items"]), "unknownItemIds": len(doc["unknownItemIds"]),
                      "picks": len(doc["rarity"]["stages"]), "maps": len(doc["maps"])}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
