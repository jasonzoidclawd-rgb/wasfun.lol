#!/usr/bin/env python3
"""Add deterministic tombstones for removed augments missing from live catalogs.

The arammayhem detail pages can outlive the actual live augment roster. When a
CommunityDragon structured diff records an augment removal, but the current
live roster no longer contains it, keep a removed tombstone in augments.json so
OCR/history can resolve the name while pool rules and scoring exclude it.

No LLM is used here. A small metadata table supplies fields unavailable from the
patch-note subject alone.
"""

from __future__ import annotations

import json
import re
from pathlib import Path

from data_paths import INTERNAL_DATA_DIR

AUGMENTS_PATH = INTERNAL_DATA_DIR / "augments.json"
PATCH_EVENTS_PATH = INTERNAL_DATA_DIR / "patch-events.json"
CDRAGON_SNAPSHOT_PATH = INTERNAL_DATA_DIR / "cdragon-augment-latest.json"


# Removals kept on purpose, not by a latch: an entry here is never released by provider games. Empty since
# 2026-10-25: its only entry, Upgrade Sword of Blossoming Dawn, came from a June player report about the sword
# item (never a Riot notice) and was contradicted on 26.21 by the game files, the wiki and 70,540 provider games.
# Add an entry only for a removal a Riot source states and a current source still contradicts.
REMOVED_TOMBSTONES: dict[str, dict] = {}


LOCALIZED_NAME_FIXES = {
    "upgrade-mikaels-blessing": {
        "name_zh_TW": "升級：米凱爾的祝福",
    },
}


def read_json(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path: Path, data: dict) -> None:
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def slugify(value: str) -> str:
    text = value.strip().lower()
    text = re.sub(r"[''`]", "", text)
    text = re.sub(r"[^a-z0-9]+", "-", text)
    return text.strip("-")


def cdragon_live_slugs() -> set[str]:
    if not CDRAGON_SNAPSHOT_PATH.exists():
        # No snapshot means the live check cannot run, not that nothing is live.
        raise SystemExit(f"missing {CDRAGON_SNAPSHOT_PATH.name}: cannot tell which tombstoned augments are live")
    snapshot = read_json(CDRAGON_SNAPSHOT_PATH)
    return {
        augment["slug"]
        for augment in snapshot.get("entities", [])
        if augment.get("slug")
    }


def removed_snapshot_event_slugs() -> set[str]:
    if not PATCH_EVENTS_PATH.exists():
        return set()
    events = read_json(PATCH_EVENTS_PATH)
    return {
        event["slug"]
        for event in events.get("events", [])
        if event.get("entity_type") == "augment"
        and event.get("change_kind") == "removed"
        and event.get("slug")
    }


def main() -> None:
    data = read_json(AUGMENTS_PATH)
    augments = data.setdefault("augments", [])
    by_slug = {augment.get("slug"): augment for augment in augments}
    live_slugs = cdragon_live_slugs() if REMOVED_TOMBSTONES else set()
    removed_slugs = removed_snapshot_event_slugs()

    renamed = 0
    for slug, fixes in LOCALIZED_NAME_FIXES.items():
        augment = by_slug.get(slug)
        if not augment:
            continue
        for key, value in fixes.items():
            if augment.get(key) != value:
                augment[key] = value
                renamed += 1

    inserted = 0
    updated = 0
    skipped_live = 0
    for slug, tombstone in REMOVED_TOMBSTONES.items():
        if slug not in removed_slugs:
            continue
        if slug in live_slugs:
            skipped_live += 1
            continue

        existing = by_slug.get(slug)
        if existing:
            existing.update(tombstone)
            existing.setdefault("flags", {}).update(tombstone["flags"])
            updated += 1
        else:
            augments.append(dict(tombstone))
            inserted += 1

    write_json(AUGMENTS_PATH, data)
    print(
        "Applied removed augment tombstones: "
        f"inserted={inserted}, updated={updated}, renamed={renamed}, "
        f"skipped_live={skipped_live}"
    )


if __name__ == "__main__":
    main()
