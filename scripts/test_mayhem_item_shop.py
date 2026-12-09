"""The Mayhem item shop twin (mayhem_item_shop.py) and its filter on diff events."""

from __future__ import annotations

import unittest

from mayhem_item_shop import mayhem_item_events, mayhem_item_shop
from patch_event_projection import build_preview_projection

CATALOG = {
    "mayhemExclusive": [{"name": "Heartsteel"}],
    "items": [
        {"id": 3107, "name": "Redemption", "cost": 2300},
        {"id": 223107, "name": "Redemption", "cost": 2300},
        {"id": 323107, "name": "Redemption", "cost": 2300},
        {"id": 226668, "name": "Ultra Hydra", "cost": 3300},  # no base row: Mayhem's own
        {"id": 4015, "name": "Perplexity", "cost": 2900},  # Arena
        {"id": 3865, "name": "World Atlas", "cost": 400},  # support quest
        {"id": 1101, "name": "Scorchclaw Pup", "cost": 450, "categories": ["Jungle"]},
        {"id": 5001, "name": "URF thing", "cost": 3000},
        {"id": 3084, "name": "Heartsteel", "cost": 3000},
        {"id": 223084, "name": "Heartsteel", "cost": 3000},
    ],
}


def item(item_id: str, name: str) -> dict:
    return {"entity_type": "item", "canonical_id": item_id, "names": {"en": name}}


class MayhemItemShopTests(unittest.TestCase):
    def test_one_row_per_name_base_first_and_no_other_mode_rows(self):
        shop = mayhem_item_shop(CATALOG)

        self.assertEqual(shop.ids, frozenset({3107, 226668}))

    def test_events_keep_the_shop_rows_and_one_row_per_exclusive_name(self):
        shop = mayhem_item_shop(CATALOG)
        champion = {"entity_type": "champion", "canonical_id": "1", "names": {"en": "Annie"}}
        events = [
            champion,
            item("323107", "Redemption"),
            item("3107", "Redemption"),
            item("223107", "Redemption"),
            item("226668", "Ultra Hydra"),
            item("4015", "Perplexity"),
            item("1204", "Jungle Quest"),
            item("223084", "Heartsteel"),
            item("3084", "Heartsteel"),
        ]

        kept, skipped = mayhem_item_events(events, shop)

        self.assertEqual(
            [(e["canonical_id"], e["names"]["en"]) for e in kept],
            [("1", "Annie"), ("3107", "Redemption"), ("226668", "Ultra Hydra"), ("3084", "Heartsteel")],
        )
        self.assertEqual(skipped, 5)

    def test_no_catalog_means_no_filter(self):
        events = [item("1204", "Jungle Quest")]

        self.assertIsNone(mayhem_item_shop(None))
        self.assertEqual(mayhem_item_events(events, None), (events, 0))

    def test_the_pbe_preview_lists_only_shop_items_and_counts_the_rest(self):
        archive = {
            "status": "fresh",
            "source_patch_label": "pbe-17.1",
            "observed_at": "2026-12-09T13:31:25Z",
            "events": [
                {**item(i, n), "slug": n.lower(), "change_kind": "text", "fields_changed": ["description"],
                 "before": {}, "after": {}, "source_patch_label": "pbe-17.1"}
                for i, n in (("3107", "Redemption"), ("223107", "Redemption"), ("3340", "Stealth Ward"))
            ],
        }

        preview = build_preview_projection(
            archive, {"champion": set(), "item": set(), "augment": set()},
            item_shop=mayhem_item_shop(CATALOG),
        )

        self.assertEqual([e["canonical_id"] for e in preview["events"]], ["3107"])
        self.assertEqual(preview["otherModeItems"], 2)


if __name__ == "__main__":
    unittest.main()
