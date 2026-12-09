"""Riot renames of an augment's internal id, mapped back to the id we already use.

The augment id across our data (catalog, stats feeds, pool rules, score pack,
game tooltips, telemetry, saved history) is CommunityDragon's `augmentNameId`
(roster) / `AugmentNameId` (kiwi.bin). When Riot renames that id but keeps the
same card (same roster id, name, rarity and numbers), every join breaks while
the provider's statistics still use the old id. So each CDragon reader maps a
renamed id back to the old one at the point it reads it.

Add an entry only for a rename proven by the same roster id (AugmentPlatformId)
and the same English name and rarity on both sides.
"""

from __future__ import annotations

RENAMED_AUGMENT_NAME_IDS: dict[str, str] = {
    # 16.24 (patch 26.24): roster id 2062, "Echo Cast", prismatic; same name and numbers.
    "EchoCast": "Ability_SelfAOE_DoubleCast",
}


def canonical_augment_name_id(name_id):
    """The id our data uses for a CDragon augment id (unchanged unless renamed)."""
    return RENAMED_AUGMENT_NAME_IDS.get(name_id, name_id) if isinstance(name_id, str) else name_id
