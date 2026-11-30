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
# Riot's names for the four choices (CommunityDragon registry, 26.21). 3176 is the blank
# `GoH_PentakillAug_Generic` row every player of a Pentakill game carries.
PENTAKILL_UPGRADE_LABELS = {
    "3170": "Pentakill upgrade: HEAVY [Q]",
    "3171": "Pentakill upgrade: POWER [W]",
    "3172": "Pentakill upgrade: THRASH [E]",
    "3173": "Pentakill upgrade: DOOM [R]",
    "3176": "Pentakill upgrade (no ability chosen)",
}
# How lcu_crawler.py writes a roster id its catalog has no row for.
UNRESOLVED_SLUG_PREFIX = "roster-"


def is_non_card_roster_row(row: dict) -> bool:
    """True for a registry row that is a Headliner upgrade, by roster id or nameId."""
    roster_id = row.get("id")
    if roster_id is not None and str(roster_id) in PENTAKILL_UPGRADE_ROSTER_IDS:
        return True
    return str(row.get("augmentNameId") or "").startswith(PENTAKILL_UPGRADE_NAME_ID_PREFIX)


def non_card_label(slug_or_id: object) -> str | None:
    """Name for a collected game's `roster-3170` slug (or bare roster id) that is a Headliner
    upgrade, not an augment card; None for anything else. Telemetry keeps these rows in
    `augment_slugs` (48,548 games read 2026-11-30: 3,836 hold them), so every reader either
    leaves them out (`!~ '^roster-317'` in the member views) or names them with this."""
    text = str(slug_or_id) if slug_or_id is not None else ""
    if text.startswith(UNRESOLVED_SLUG_PREFIX):
        text = text[len(UNRESOLVED_SLUG_PREFIX):]
    return PENTAKILL_UPGRADE_LABELS.get(text)
