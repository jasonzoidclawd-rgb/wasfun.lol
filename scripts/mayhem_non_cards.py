"""Augment-registry rows that are not offered Mayhem cards.

26.21 Pentakill Headliner: after the first augment pick a separate screen offers
HEAVY [Q], POWER [W] or THRASH [E] (DOOM [R] at level 18). CommunityDragon keeps
these in the augment registry as ids 3170-3173 plus a blank 3176, named
GoH_PentakillAug_*. They empower an ability; they are never augment cards, so no
catalog, preview or statistics row may come from them (plan wasfun-patch-26.21 §1f).

Mirrors PENTAKILL_UPGRADE_ROSTER_IDS in src/lib/riot/augment-slots.ts (PR #132).
"""

from __future__ import annotations

PENTAKILL_UPGRADE_ROSTER_IDS = frozenset({"3170", "3171", "3172", "3173", "3176"})
PENTAKILL_UPGRADE_NAME_ID_PREFIX = "GoH_PentakillAug"


def is_non_card_roster_row(row: dict) -> bool:
    """True for a registry row that is a Headliner upgrade, by roster id or nameId."""
    roster_id = row.get("id")
    if roster_id is not None and str(roster_id) in PENTAKILL_UPGRADE_ROSTER_IDS:
        return True
    return str(row.get("augmentNameId") or "").startswith(PENTAKILL_UPGRADE_NAME_ID_PREFIX)
