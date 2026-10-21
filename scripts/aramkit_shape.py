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


def _ids(items: object) -> list:
    return [i.get("id") for i in items or [] if isinstance(i, dict)]


def _rate(row: dict) -> dict:
    return {k: row.get(k) for k in ("sampleCount", "pickRate", "winRate") if k in row}


def item_rows(detail: dict, rows: int = 10) -> dict:
    """Compact item-slot and build rows for one champion: the most-played rows of each item slot
    and every build profile with its buy orders, starters, boots and later items. Augment-specific
    item splits are counted, not printed. A few hundred numbers, never the file."""
    population = detail.get("all", detail)
    out: dict[str, object] = {}
    items = (population.get("items") or {}).get("filtered") or {}
    for slot, slot_rows in (items.get("slots") or {}).items():
        top = sorted(slot_rows, key=lambda r: -(r.get("sampleCount") or 0))[:rows]
        out[f"slot{slot}"] = {"len": len(slot_rows), "keys": sorted(slot_rows[0]) if slot_rows else [],
                              "top": [[r.get("id"), r.get("sampleCount"), r.get("pickRate"), r.get("winRate")] for r in top]}
    builds = (population.get("builds") or {}).get("filtered") or {}
    out["builds"] = {k: v for k, v in builds.items() if k != "archetypes"}
    for arch in builds.get("archetypes") or []:
        profiles = []
        for prof in arch.get("profiles") or []:
            routes = []
            for route in prof.get("routes") or []:
                routes.append({
                    "order": _ids(route.get("purchaseOrder")), **_rate(route),
                    "starters": [[_ids(s.get("items")), *_rate(s).values()] for s in (route.get("starters") or [])[:3]],
                    "boots": [[(b.get("item") or {}).get("id"), *_rate(b).values()] for b in (route.get("boots") or [])[:3]],
                    "later": [[(x.get("item") or {}).get("id"), *_rate(x).values()] for x in (route.get("laterItems") or [])[:5]],
                    "routeKeys": sorted(route),
                })
            profiles.append({"set": _ids(prof.get("itemSet")), **_rate(prof),
                             "routeCoverageRate": prof.get("routeCoverageRate"),
                             "augmentSpecificCounts": [len(i.get("augmentSpecific") or []) for i in prof.get("itemSet") or []],
                             "routes": routes})
        out[f"arch.{arch.get('key')}"] = {**{k: v for k, v in arch.items() if k != "profiles"}, "profiles": profiles}
    return out


def augment_paths(value: object, path: str = "", out: dict | None = None) -> dict:
    """Every key path (list indices folded to []) whose name mentions an augment: how often it
    occurs, how often it is non-empty, and the first non-empty value's shape with two elements.
    A few dozen lines, never the file."""
    out = {} if out is None else out
    if isinstance(value, dict):
        for k, v in value.items():
            p = f"{path}.{k}" if path else str(k)
            if "augment" in str(k).lower():
                seen = out.setdefault(p, {"occurs": 0, "nonEmpty": 0, "example": None})
                seen["occurs"] += 1
                if v not in (None, [], {}, ""):
                    seen["nonEmpty"] += 1
                    if seen["example"] is None:
                        seen["example"] = ({"<list len>": len(v), "<first two>": [shape(x, 3) for x in v[:2]]}
                                           if isinstance(v, list) else shape(v, 3))
            augment_paths(v, p, out)
    elif isinstance(value, list):
        for v in value:
            augment_paths(v, f"{path}[]", out)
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
    build_prints: dict = {}
    for slug, champ in champions.items():
        b = champ.get("builds") or {}
        cores = tuple(tuple(c["items"]) + (c["games"],) for f in b.get("families", []) for c in f["cores"])
        if cores or b.get("slots"):
            build_prints.setdefault((cores, json.dumps(b.get("slots"), sort_keys=True)), []).append(slug)
    with_builds = sum(len(v) for v in build_prints.values())
    # family keys need a label in every locale; item ids need a catalog row to show a name
    family_keys: dict[str, int] = {}
    item_ids: set[str] = set()
    for champ in champions.values():
        b = champ.get("builds") or {}
        for f in b.get("families", []):
            family_keys[f["key"]] = family_keys.get(f["key"], 0) + 1
            for c in f["cores"]:
                item_ids.update(c["items"])
                for r in c["routes"]:
                    item_ids.update(r["order"])
                    item_ids.update(i for s in r["starters"] for i in s["items"])
                    item_ids.update(x["item"] for x in r["boots"] + r["later"])
        item_ids.update(x["item"] for rows in (b.get("slots") or {}).values() for x in rows)
    item_ids.discard("0")
    catalog_ids: set[str] = set()
    items_file = Path(__file__).resolve().parent.parent / "public" / "data" / "items.json"
    if items_file.exists():
        doc = json.loads(items_file.read_text(encoding="utf-8"))
        catalog_ids = {str(i["id"]) for i in doc.get("items", []) + doc.get("mayhemExclusive", []) if i.get("id") is not None}
    shared_builds = [slugs for slugs in build_prints.values() if len(slugs) > 1]
    # the Pick screen and item rings read champions[slug].items (aramkit_item_sections)
    section_prints: dict = {}
    for slug, champ in champions.items():
        sections = champ.get("items") or {}
        if sections.get("core"):
            section_prints.setdefault(json.dumps(sections, sort_keys=True), []).append(slug)
    with_sections = sum(len(v) for v in section_prints.values())
    shared_sections = [slugs for slugs in section_prints.values() if len(slugs) > 1]
    # summoner spell pairs, skill max orders and augment pairs (aramkit_normalize._loadout)
    loadout_prints: dict = {}
    spell_ids: set[str] = set()
    for slug, champ in champions.items():
        spell_ids.update(i for r in champ.get("summoners") or [] for i in r["spells"])
        key = json.dumps([champ.get(k) for k in ("summoners", "skills", "augmentPairs")], sort_keys=True)
        if champ.get("summoners") or champ.get("skills"):
            loadout_prints.setdefault(key, []).append(slug)
    with_loadout = sum(len(v) for v in loadout_prints.values())
    shared_loadouts = [slugs for slugs in loadout_prints.values() if len(slugs) > 1]
    print("\n== check: every champion ==")
    print(json.dumps({
        "provider": build.get("provenance", {}).get("provider") if isinstance(build.get("provenance"), dict) else None,
        "patch": build.get("patch"), "dataDate": build.get("dataDate"), "semantics": build.get("semantics"),
        "champions": len(champions), "championsWithOwnRows": with_rows,
        "championsWithoutRows": sorted(slug for slug, c in champions.items()
                                       if not any(r.get("games") for r in c.get("augments", []))),
        "augmentRows": rows_total, "rowsWithPickStages": staged, "rowsEqualToGlobalRate": copies,
        "championsSharingIdenticalRows": shared[:10],
        "championsWithBuilds": with_builds,
        "championsWithoutBuilds": sorted(slug for slug, c in champions.items() if not c.get("builds")),
        "championsSharingIdenticalBuilds": shared_builds[:10],
        "buildFamilyKeys": dict(sorted(family_keys.items(), key=lambda kv: -kv[1])),
        "buildItemIds": len(item_ids),
        "buildItemIdsNotInCatalog": sorted(item_ids - catalog_ids, key=int) if catalog_ids else "no catalog",
        "championsWithItemSections": with_sections,
        "championsWithoutCoreSection": sorted(slug for slug, c in champions.items() if not (c.get("items") or {}).get("core")),
        "championsWithoutStartingSection": sorted(slug for slug, c in champions.items() if not (c.get("items") or {}).get("starting")),
        "championsWithoutBootsSection": sorted(slug for slug, c in champions.items() if not (c.get("items") or {}).get("boots")),
        "championsSharingIdenticalItemSections": shared_sections[:10],
        "itemIdsNotInCatalog": build.get("itemIdsNotInCatalog", []),
        "championsWithSpellsOrSkills": with_loadout,
        "championsWithoutSummoners": sorted(slug for slug, c in champions.items() if not c.get("summoners")),
        "championsWithoutSkills": sorted(slug for slug, c in champions.items() if not c.get("skills")),
        "championsWithoutAugmentPairs": sorted(slug for slug, c in champions.items() if not c.get("augmentPairs")),
        "championsSharingIdenticalLoadouts": shared_loadouts[:10],
        "summonerSpellIds": sorted(spell_ids, key=int),
        "normalizeReport": {k: len(v) if isinstance(v, list) else v for k, v in normalizer.report.items()},
    }, indent=1, default=str))
    print(f"\nrequests: {client.requests_made}")
    return 0 if (with_rows == len(champions) == with_builds == with_sections == with_loadout
                 and not shared and not shared_builds and not shared_sections and not shared_loadouts) else 1


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--champion", default="157", help="Riot numeric champion key (default Yasuo)")
    ap.add_argument("--check", action="store_true", help="then run the whole lane into a scratch dir (see above)")
    ap.add_argument("--items", action="store_true", help="also print the first rows of each item slot and build archetype")
    ap.add_argument("--augments", action="store_true",
                    help="also print every key path in champion-details that mentions an augment, with two samples")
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
        print(f"\n== champion-details/{args.champion}.json items and builds (compact) ==")
        for key, value in item_rows(client.fetch_champion_detail_payload(args.champion)).items():
            print(f"{key} {json.dumps(value, separators=(',', ':'), ensure_ascii=False)}")
    if args.augments:
        print(f"\n== champion-details/{args.champion}.json augment-linked paths ==")
        for key, value in augment_paths(client.fetch_champion_detail_payload(args.champion)).items():
            print(f"{key} {json.dumps(value, separators=(',', ':'), ensure_ascii=False)[:1500]}")
    print(f"\nrequests: {client.requests_made}")
    return check() if args.check else 0


if __name__ == "__main__":
    sys.exit(main())
