"""AD per level when Data Dragon reports 0 for every champion.

Data Dragon 16.23.1 (read 2026-11-18) still has attackdamageperlevel 0 for all
173 champions. The old fallback copied 16.4.1's values: Locke, released after
16.4.1, got 0 (58 AD at level 18 instead of 109) and 11 others kept 16.4.1
numbers. Every other base stat already matched CommunityDragon's champion bins
exactly, so AD per level now comes from those bins too.
"""

import unittest

from scrape_base_stats import ad_growth_by_champion_id


def snapshot(*rows):
    return {"entities": [{"id": cid, "slug": slug, "fields": {"base_stats": stats}} for cid, slug, stats in rows]}


class AdGrowthFromCdragon(unittest.TestCase):
    def test_reads_the_bin_value_by_riot_id(self):
        table = ad_growth_by_champion_id(snapshot(("805", "locke", {"attackDamage": 58.0, "attackDamagePerLevel": 3.0})))
        self.assertEqual(table, {"805": 3.0})

    def test_a_bin_without_the_field_means_zero(self):
        # Riot bins leave out a value equal to its default; Senna gains no AD per level.
        table = ad_growth_by_champion_id(snapshot((235, "senna", {"attackDamage": 50.0, "armor": 25.0})))
        self.assertEqual(table, {"235": 0.0})

    def test_a_champion_with_no_bin_stats_is_left_out(self):
        table = ad_growth_by_champion_id(snapshot(("999", "newchamp", {})))
        self.assertEqual(table, {})

    def test_no_snapshot_gives_nothing(self):
        self.assertEqual(ad_growth_by_champion_id({}), {})


if __name__ == "__main__":
    unittest.main()
