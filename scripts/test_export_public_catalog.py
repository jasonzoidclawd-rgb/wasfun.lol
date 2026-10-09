#!/usr/bin/env python3
"""Champion statistics in the public catalog follow the statistics provider.

public/data/champions.json is served at /data/champions.json and
/api/v1/champions with CORS *. Which provider's numbers may be in it is an
owner decision, read from the internal meta.json `source` host (the same rule
as describeCatalogSource in src/lib/data/stats-provider-shared.ts):

- arammayhem.com: the file is published exactly as before, stats included
  (owner decision 2026-10-09, "Keep, don't ask": an accepted data-rights risk).
- ARAMGG, or any other or missing source: no raw or bulk provider data
  (ledger #21), so win_rate, pick_rate, tier and rank stay out; pages read
  them server-side from data/internal (src/lib/champions/catalog-stats.ts).
"""

from __future__ import annotations

import copy
import json
import tempfile
import unittest
from pathlib import Path

import export_public_catalog as exporter
from champion_catalog_provider import switch_catalog

STATISTICS = ("win_rate", "pick_rate", "tier", "rank")

# Roster order is deliberately not slug order, so an exporter that re-sorts shows.
CHAMPIONS = {
    "patch": "26.20",
    "scraped_at": "2026-10-09T01:35:20+00:00",
    "champions": [
        {
            "slug": "twistedfate",
            "name": "Twisted Fate",
            "tier": "S+",
            "rank": 1,
            "win_rate": 56.79,
            "pick_rate": 4.2,
            "tags": ["mage", "marksman"],
            "icon": "https://example.test/champion-icons/4.png",
            "baseStats": {"baseHP": 604, "hpGrowth": 108, "attackRange": 525},
            "kit_tags": ["ability", "cc"],
            "name_zh_TW": "逆命",
            "name_zh_CN": "卡牌大师",
            "name_ja": "ツイステッド・フェイト",
            "name_ko": "트위스티드 페이트",
            "id": "4",
        },
        {
            "slug": "brand",
            "name": "Brand",
            "tier": "C",
            "rank": 2,
            "win_rate": None,
            "pick_rate": None,
            "tags": ["mage"],
            "icon": "https://example.test/champion-icons/63.png",
            "baseStats": {"baseHP": 570},
            "kit_tags": [],
            "name_zh_TW": "火紋焰魔",
            "name_zh_CN": "复仇焰魂",
            "name_ja": "ブランド",
            "name_ko": "브랜드",
            "id": "63",
        },
        {
            "slug": "ahri",
            "name": "Ahri",
            "tier": "A",
            "rank": 3,
            "win_rate": 50.12,
            "pick_rate": 3.3,
            "tags": ["mage", "assassin"],
            "icon": "https://example.test/champion-icons/103.png",
            "baseStats": {"baseHP": 590},
            "kit_tags": ["ability"],
            "name_zh_TW": "阿璃",
            "name_zh_CN": "阿狸",
            "name_ja": "アーリ",
            "name_ko": "아리",
            "id": "103",
        },
    ],
}
ROSTER = [row["slug"] for row in CHAMPIONS["champions"]]

# Just enough of every other internal file for the exporter to run end to end.
OTHER_INTERNAL_FILES = {
    "abilities.json": {"profiles": {}},
    "augments.json": {"augments": []},
    "items.json": {"items": []},
    "combos.json": {"combos": []},
    "pool-rules.json": {},
    "patch-events.json": {},
    "patch-metadata.json": {},
    "pbe-preview.json": {},
}

MISSING = object()


def internal_bytes(catalog: dict) -> bytes:
    # Not the exporter's own formatting (ASCII escapes, four-space indent, no
    # trailing newline), so only a byte-for-byte copy reproduces it.
    return json.dumps(catalog, ensure_ascii=True, indent=4).encode("utf-8")


class ExportHarness(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.root = Path(self._tmp.name)
        self.cases = 0

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def export(self, source: object, catalog: dict = CHAMPIONS, meta_text: str | None = None) -> tuple[Path, Path]:
        """Export a fixture whose internal meta.json names `source`; returns the internal and public champions paths."""
        self.cases += 1
        internal = self.root / f"case{self.cases}" / "internal"
        public = self.root / f"case{self.cases}" / "public"
        internal.mkdir(parents=True)
        (internal / "champions.json").write_bytes(internal_bytes(catalog))
        meta = {"patch": "26.20", "scraped_at": "2026-10-09T01:35:20+00:00"}
        if source is not MISSING:
            meta["source"] = source
        (internal / "meta.json").write_text(
            meta_text if meta_text is not None else json.dumps(meta), encoding="utf-8"
        )
        for filename, value in OTHER_INTERNAL_FILES.items():
            (internal / filename).write_text(json.dumps(value), encoding="utf-8")
        exporter.export_public_catalog(internal, public)
        return internal / "champions.json", public / "champions.json"

    def exported(self, source: object, **kwargs) -> dict:
        _, public = self.export(source, **kwargs)
        return json.loads(public.read_text(encoding="utf-8"))

    def assert_stripped(self, exported: dict, catalog: dict = CHAMPIONS) -> None:
        rows = exported["champions"]
        self.assertEqual(len(rows), len(catalog["champions"]))
        for row in rows:
            for field in STATISTICS:
                self.assertNotIn(field, row, f"{row['slug']} still carries {field}")


class ArammayhemCatalogIsPublishedAsBefore(ExportHarness):
    """Owner decision 2026-10-09: arammayhem's champion statistics stay public."""

    def test_champions_json_is_a_byte_identical_copy(self):
        internal, public = self.export("https://arammayhem.com")
        self.assertEqual(public.read_bytes(), internal.read_bytes())

    def test_every_row_keeps_its_statistics_and_the_roster_order(self):
        exported = self.exported("https://arammayhem.com")
        self.assertEqual(exported, CHAMPIONS)
        for row in exported["champions"]:
            for field in STATISTICS:
                self.assertIn(field, row)

    def test_same_host_rule_as_describe_catalog_source(self):
        # A path or a missing scheme still names arammayhem.com (stats-provider-shared.ts).
        for source in ("https://arammayhem.com/", "http://arammayhem.com/data", "arammayhem.com"):
            with self.subTest(source=source):
                internal, public = self.export(source)
                self.assertEqual(public.read_bytes(), internal.read_bytes())


class AramggCatalogIsStripped(ExportHarness):
    """Ledger #21: no raw or bulk ARAMGG data in public/data or /api/v1."""

    def setUp(self) -> None:
        super().setUp()
        self.exported_catalog = self.exported("https://aramgg.com")

    def test_rows_carry_no_champion_statistics(self):
        self.assert_stripped(self.exported_catalog)

    def test_every_other_row_field_is_kept(self):
        exported = {row["slug"]: row for row in self.exported_catalog["champions"]}
        for source in CHAMPIONS["champions"]:
            self.assertEqual(
                exported[source["slug"]],
                {k: v for k, v in source.items() if k not in STATISTICS},
            )

    def test_top_level_fields_are_kept(self):
        self.assertEqual(
            {k: v for k, v in self.exported_catalog.items() if k != "champions"},
            {"patch": "26.20", "scraped_at": CHAMPIONS["scraped_at"]},
        )


class UnknownOrMissingSourceFailsClosed(ExportHarness):
    def test_other_hosts_are_stripped(self):
        for source in (
            "https://example.test",
            "https://www.arammayhem.com",
            "https://arammayhem.com.example.test",
            "ftp://arammayhem.com",
            "https://arammayhem.com/\rx",
        ):
            with self.subTest(source=source):
                self.assert_stripped(self.exported(source))

    def test_missing_or_non_string_source_is_stripped(self):
        for source in (MISSING, None, 42, ["https://arammayhem.com"]):
            with self.subTest(source=repr(source)):
                self.assert_stripped(self.exported(source))

    def test_unreadable_meta_is_stripped(self):
        for text in ("{not json", '["https://arammayhem.com"]'):
            with self.subTest(meta=text):
                self.assert_stripped(self.exported("https://arammayhem.com", meta_text=text))

    def test_missing_meta_file_is_not_public(self):
        self.assertFalse(exporter.champion_statistics_are_public(self.root / "nowhere"))

    def test_host_parsing_mirrors_describe_catalog_source(self):
        # Same answers as describeCatalogSource's host step in stats-provider-shared.ts.
        cases = {
            "https://arammayhem.com": "arammayhem.com",
            "http://arammayhem.com/data/x": "arammayhem.com",
            "arammayhem.com": "arammayhem.com",
            "https://aramgg.com": "aramgg.com",
            "https://www.arammayhem.com": "www.arammayhem.com",
            "ftp://arammayhem.com": "ftp:",
            "https://arammayhem.com/\rx": "arammayhem.com/\rx",
            None: "",
            42: "",
        }
        for source, host in cases.items():
            self.assertEqual(exporter.catalog_source_host(source), host, repr(source))


class StrippedRowOrder(ExportHarness):
    """Stripped rows keep the roster order. switch_catalog never reorders rows by
    ARAMGG's ranking: scripts/champion_catalog_provider.py:56-66 walks the roster in
    order, and the sort at :51-54 only builds the rank map (:55). So the public
    order is the arammayhem roster order Jason accepted publishing, not ARAMGG's
    ranking. If switch_catalog ever re-sorts, the first test fails: sort the
    stripped rows by slug then."""

    BUILD = {
        "patch": "26.21",
        "fetchedAt": "2026-10-10T00:00:00+00:00",
        # ARAMGG ranks Ahri, then Brand, then Twisted Fate: the reverse of the roster.
        "champions": {
            "ahri": {"sourceTier": 1, "winRate": 55.0, "pickRate": 3.0},
            "brand": {"sourceTier": 2, "winRate": 52.0, "pickRate": 2.0},
            "twistedfate": {"sourceTier": 4, "winRate": 47.0, "pickRate": 1.0},
        },
    }

    def test_switch_catalog_keeps_the_roster_order(self):
        switched = switch_catalog(self.BUILD, copy.deepcopy(CHAMPIONS))
        by_rank = [row["slug"] for row in sorted(switched["champions"], key=lambda row: row["rank"])]
        self.assertNotEqual(ROSTER, by_rank, "the fixture must rank differently from the roster")
        self.assertEqual([row["slug"] for row in switched["champions"]], ROSTER)

    def test_aramgg_export_keeps_the_roster_order_not_the_aramgg_ranking(self):
        switched = switch_catalog(self.BUILD, copy.deepcopy(CHAMPIONS))
        exported = self.exported("https://aramgg.com", catalog=switched)
        self.assert_stripped(exported, switched)
        self.assertEqual([row["slug"] for row in exported["champions"]], ROSTER)

    def test_unknown_source_export_keeps_the_roster_order(self):
        exported = self.exported(MISSING)
        self.assertEqual([row["slug"] for row in exported["champions"]], ROSTER)


if __name__ == "__main__":
    unittest.main()
