#!/usr/bin/env python3
"""Which item rows ARAM Mayhem sells: the Python twin of `mayhemCatalog` in
src/lib/items/catalog.ts, for the patch-notes projections.

CommunityDragon's item list holds every mode's items, so a patch diff lists
Summoner's Rift quest items, wards, Arena copies (223107 beside Redemption 3107)
and other modes' copies (323107) next to the Mayhem rows. The site's item pages
show one row per name: the base item, or the 22xxxx row when no base item has
that name. A 22xxxx copy of a base item carries another mode's numbers (Iceborn
Gauntlet 226662 has 45 Armor to the base 50), so its change is not Mayhem's.

Keep this file and catalog.ts in step: `patch-notes-mayhem-items.test.ts` checks
every item row in public/data/patch-notes.json and pbe-preview.json against
`mayhemCatalog`, so a drift between the twins fails the data tests.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Iterable

# The id sets below are copied from src/lib/items/catalog.ts.
SR_SUPPORT_QUEST_IDS = frozenset({3865, 3869, 3870, 3871, 3876, 3877, 4638, 4643})
ARENA_ITEM_IDS = frozenset({4012, 4013, 4015, 4016, 4017})
NON_MAYHEM_IDS = frozenset({
    2055, 2161, 2162, 2163, 2142, 2143, 2144, 222141, 6032, 550007, 3128, 4402, 994403,
})


def is_mayhem_item_id(item_id: int | None) -> bool:
    """Base items and their ARAM (Mayhem) variants; every other range is another mode."""
    return item_id is not None and (item_id < 100_000 or 220_000 <= item_id < 230_000)


def _is_other_mode_item(row: dict[str, Any]) -> bool:
    item_id = int(row.get("id") or 0)
    categories = row.get("categories") or []
    if 5000 <= item_id < 6000:  # URF
        return True
    if item_id in SR_SUPPORT_QUEST_IDS or item_id in ARENA_ITEM_IDS or item_id in NON_MAYHEM_IDS:
        return True
    if 220_000 <= item_id < 222_000 and "Consumable" in categories:  # shop mechanics
        return True
    if item_id >= 200_000 and row.get("cost") == 1000:
        return True
    return "Jungle" in categories and "Consumable" not in categories


def _name_key(name: Any) -> str:
    return str(name or "").strip().lower()


@dataclass(frozen=True)
class MayhemItemShop:
    """The Mayhem shop: one id per item name, plus the Mayhem-exclusive names."""

    ids: frozenset[int]
    exclusive_names: frozenset[str]

    def sells(self, item_id: int | None, name: Any) -> bool:
        if _name_key(name) in self.exclusive_names:
            # Mayhem sells its own version; which CommunityDragon row carries it
            # is not in the files, so any row in the Mayhem id ranges stands for it.
            return item_id is None or is_mayhem_item_id(item_id) or 120_000 <= item_id < 130_000
        return item_id is not None and item_id in self.ids


def mayhem_item_shop(items_doc: Any) -> MayhemItemShop | None:
    """The shop from the items catalog (`items.json`); None when it is missing."""
    if not isinstance(items_doc, dict) or not isinstance(items_doc.get("items"), list):
        return None
    exclusive = frozenset(
        _name_key(row.get("name")) for row in items_doc.get("mayhemExclusive") or [] if isinstance(row, dict)
    )
    best: dict[str, dict[str, Any]] = {}
    for row in items_doc["items"]:
        if not isinstance(row, dict) or not isinstance(row.get("id"), int):
            continue
        if not is_mayhem_item_id(row["id"]) or _is_other_mode_item(row):
            continue
        key = _name_key(row.get("name"))
        if key in exclusive:
            continue
        prev = best.get(key)
        if prev is None or _preferred(row["id"], prev["id"]):
            best[key] = row
    return MayhemItemShop(frozenset(row["id"] for row in best.values()), exclusive)


def _preferred(item_id: int, prev_id: int) -> bool:
    """Base rows win over 22xxxx rows of the same name; within a range the highest id wins."""
    if (item_id < 100_000) != (prev_id < 100_000):
        return item_id < 100_000
    return item_id > prev_id


def item_event_id(event: dict[str, Any]) -> int | None:
    try:
        return int(str(event.get("canonical_id")))
    except ValueError:
        return None


def mayhem_item_events(
    events: Iterable[dict[str, Any]], shop: MayhemItemShop | None,
) -> tuple[list[dict[str, Any]], int]:
    """The events with only the Mayhem shop's item rows, and how many item rows went.

    Without a shop (no catalog) nothing is dropped. One row per Mayhem-exclusive
    name: the lowest id, since every copy of it changed for the same patch.
    """
    events = list(events)
    if shop is None:
        return events, 0
    kept: list[dict[str, Any]] = []
    exclusive_seen: set[str] = set()
    skipped = 0
    for event in sorted(events, key=lambda e: item_event_id(e) or 0):
        if event.get("entity_type") != "item":
            continue
        name = (event.get("names") or {}).get("en")
        if not shop.sells(item_event_id(event), name):
            skipped += 1
            continue
        key = _name_key(name)
        if key in shop.exclusive_names:
            if key in exclusive_seen:
                skipped += 1
                continue
            exclusive_seen.add(key)
        kept.append(event)
    kept_ids = {id(event) for event in kept}
    return [e for e in events if e.get("entity_type") != "item" or id(e) in kept_ids], skipped
