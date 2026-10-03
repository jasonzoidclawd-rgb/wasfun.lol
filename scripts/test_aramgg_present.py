"""Tests for the ARAMGG presentation compiler (aramgg_present.py).

The fixture (fixtures/aramgg_present/) is a synthetic feed, catalog and roster that exercise every rule. Its
reference.json holds the accepted reference model's answer for it: buildChampionAugmentGrades
(src/lib/champions/augment-grades.ts at 9831921) run over the same three files, as given and with the catalog's
conflicting augmentId removed, and each graded column's posterior means as IEEE bits. fdlibm-vectors.json holds
node's Math.exp and Math.log of a few hundred inputs.
"""

from __future__ import annotations

import copy
import io
import json
import random
import struct
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path

import aramgg_present as present

FIXTURE = Path(__file__).resolve().parent / "fixtures" / "aramgg_present"


def fixture(name: str):
    return present.load(FIXTURE / name)[0]


def compiled(feed=None, augments=None, champions=None):
    return present.compile_presentation(feed or fixture("feed.json"), augments or fixture("augments.json"),
                                        champions or fixture("champions.json"))


def columns(free_champion: dict) -> dict:
    if free_champion["status"] != "graded":
        return {"status": free_champion["status"], "reason": free_champion["reason"]}
    return {"status": "graded",
            "columns": {r: [[a["augmentId"], a["grade"]] for a in free_champion["rarities"][r]] for r in present.RARITIES}}


def bits(x: float) -> str:
    return struct.pack(">d", x).hex()


class MatchesTheReference(unittest.TestCase):
    def setUp(self):
        self.reference = json.loads((FIXTURE / "reference.json").read_text())
        self.free, self.private, self.report = compiled()

    def test_every_board_is_the_reference_board_with_the_catalog_conflict_removed(self):
        mine = {c["champion"]: columns(c) for c in self.free["champions"]}
        self.assertEqual(mine, self.reference["conflictsRemoved"])

    def test_the_catalog_conflict_is_the_only_difference_from_the_reference_as_given(self):
        conflicted = set(self.reference["catalogConflicts"])
        self.assertEqual(conflicted, set(self.report["catalogConflicts"]))
        for slug, board in self.reference["asGiven"].items():
            mine = columns(next(c for c in self.free["champions"] if c["champion"] == slug))
            for rarity, column in board.get("columns", {}).items():
                holds = conflicted & {aid for aid, _ in column}
                self.assertEqual(mine["columns"][rarity] != column, bool(holds), f"{slug} {rarity}")

    def test_posteriors_are_the_references_bit_for_bit(self):
        feed = fixture("feed.json")
        for slug, cols in self.reference["posteriors"].items():
            rows = {r.get("augmentId"): r for r in feed["champions"][slug]["augments"]}
            for rarity, col in cols.items():
                got = [bits(x) for x in present.posteriors([rows[i] for i in col["ids"]])]
                self.assertEqual(got, col["post"], f"{slug} {rarity}")

    def test_exp_and_log_are_v8s(self):
        vectors = json.loads((FIXTURE / "fdlibm-vectors.json").read_text())["vectors"]
        self.assertGreater(len(vectors), 300)
        for x, exp, log in vectors:
            x = struct.unpack(">d", bytes.fromhex(x))[0]
            self.assertEqual(bits(present.js_exp(x)), exp, x)
            if log is not None:
                self.assertEqual(bits(present.js_log(x)), log, x)


class Rules(unittest.TestCase):
    def test_every_source_row_is_graded_or_excluded_once_by_its_first_reason(self):
        _, _, report = compiled()
        self.assertEqual(report["rows"]["excluded"], {
            "champion-not-in-roster": 2, "champion-identity-mismatch": 0, "unresolved-augment": 1,
            "duplicate-in-champion": 2, "catalog-conflict": 1, "not-in-catalog": 1, "not-live": 1, "rarity-mismatch": 1,
            "no-outcome": 1, "invalid-outcome": 1, "rate-not-reproduced": 1, "invalid-patch": 3, "off-patch": 1,
            "invalid-population": 4, "mixed-population": 2, "too-few-rows": 1})
        rows = report["rows"]
        self.assertEqual(rows["source"], rows["graded"] + sum(rows["excluded"].values()))
        self.assertEqual(sum(rows["excludedByCategory"].values()), sum(rows["excluded"].values()))

    def test_patch_is_the_typescript_rule(self):
        for ok in ("26.19", "26.19.2", "1.2", "1.2.345"):
            self.assertTrue(present.is_patch(ok), ok)
        for bad in ("26.19\n", "２６.19", "26.019", "26", "26.19.", " 26.19", "26.19.1234", 26.19, None, "unstated"):
            self.assertFalse(present.is_patch(bad), repr(bad))

    def test_a_population_is_known_only_when_the_provider_documents_it_and_the_feed_declares_it(self):
        declared = frozenset({"aramgg-client-upload/WORLD"})
        self.assertTrue(present.known_population("aramgg-client-upload/WORLD", declared))
        self.assertFalse(present.known_population("tencent/CN", declared))  # documented, not declared for the field
        for bad in ("invented-source/MARS", "unknown/unknown", "unverified-source/WORLD", "aramgg-client-upload/WO\nRLD",
                    "aramgg-client-upload/WORLD\n", " aramgg-client-upload/WORLD", "aramgg-client-upload/world",
                    "aramgg-client-upload/\uff37ORLD", "aramgg-client-upload", "a/b/c", " /WORLD", "x/UNSTATED", "unstated/CN", ""):
            self.assertFalse(present.known_population(bad, declared | {bad}), repr(bad))  # declaring it is not enough
        for bad in (None, 3.0):
            self.assertFalse(present.known_population(bad, declared), repr(bad))

    def test_a_champion_measured_in_an_unknown_or_undeclared_population_grades_nothing(self):
        _, before, _ = compiled()
        alpha = next(c for c in before["champions"] if c["champion"] == "alpha")
        for value, declare in (("tencent/CN", False), ("invented-source/MARS", True), ("unknown/unknown", True),
                               ("aramgg-client-upload/WO\nRLD", True), ("aramgg-client-upload/WORLD\n", True),
                               ("aramgg-client-upload/world", True)):
            feed = fixture("feed.json")
            declared = feed["populations"]["championAugmentWinRates"]
            declared.pop(value, None)
            if declare:
                declared[value] = len(feed["champions"]["gamma"]["augments"])
            for r in feed["champions"]["gamma"]["augments"]:
                r["winRatePopulation"] = value
            free, private, report = compiled(feed=feed)
            gamma = next(c for c in free["champions"] if c["champion"] == "gamma")
            self.assertEqual(gamma, {"champion": "gamma", "patch": "26.19", "status": "unavailable", "reason": "no-graded-rows",
                                     "rarities": {"prismatic": [], "gold": [], "silver": []}}, repr(value))
            self.assertEqual(next(c for c in private["champions"] if c["champion"] == "gamma")["rows"], {})
            self.assertEqual(report["roster"]["unavailable"]["gamma"], "no-graded-rows")
            self.assertEqual(next(c for c in private["champions"] if c["champion"] == "alpha"), alpha)  # the control

    def test_wins_and_games_reproduce_the_published_rate_to_its_last_place(self):
        row = lambda wr, wins, games: {"winRate": wr, "wins": wins, "games": games}
        self.assertIsNone(present.outcome(row(52.34, 5234.0, 10000.0)))
        self.assertIsNone(present.outcome(row(52.34, 52345.0, 100000.0)))          # 52.345: half a unit off
        self.assertEqual(present.outcome(row(52.34, 52346.0, 100000.0)), "rate-not-reproduced")
        self.assertIsNone(present.outcome(row(52.345, 52345.0, 100000.0)))
        self.assertEqual(present.outcome(row(52.345, 52351.0, 100000.0)), "rate-not-reproduced")  # 3 places: 0.0005
        self.assertEqual(present.outcome(row(50.0, 1.5, 3.0)), "invalid-outcome")
        self.assertEqual(present.outcome(row(50.0, 2.0, 0.0)), "invalid-outcome")
        self.assertEqual(present.outcome(row(50.0, True, 2.0)), "invalid-outcome")
        self.assertEqual(present.outcome(row(None, 1.0, 2.0)), "no-outcome")
        self.assertEqual(present.places(57.37), 2)
        self.assertEqual(present.places(1e-05), 5)
        self.assertEqual(present.places(57.375), 3)

    def test_grades_at_blom_positions(self):
        self.assertEqual([present.grade(k, 1) for k in (1,)], ["A"])
        self.assertEqual([present.grade(k, 2) for k in (1, 2)], ["S", "B"])
        self.assertEqual([present.grade(k, 7) for k in range(1, 8)], ["S+", "S", "A", "A", "B", "B", "C"])
        self.assertEqual(present.grade(1, 6), "S")
        for n in range(2, 60):
            self.assertEqual(sorted({present.grade(k, n) for k in range(1, n + 1)} - set(present.GRADES)), [])

    def test_an_exact_tie_is_ordered_by_augment_id(self):
        free, _, _ = compiled()
        gamma = next(c for c in free["champions"] if c["champion"] == "gamma")["rarities"]["prismatic"]
        ids = [a["augmentId"] for a in gamma]
        self.assertLess(ids.index("P_01"), ids.index("P_02"))
        self.assertEqual(ids.index("P_02") - ids.index("P_01"), 1)


class Roster(unittest.TestCase):
    def test_a_future_champion_has_three_empty_groups_and_no_evidence(self):
        free, private, report = compiled()
        future = next(c for c in free["champions"] if c["champion"] == "future-champion")
        self.assertEqual(future, {"champion": "future-champion", "patch": "26.19", "status": "unavailable",
                                  "reason": "no-champion", "rarities": {"prismatic": [], "gold": [], "silver": []}})
        self.assertEqual(next(c for c in private["champions"] if c["champion"] == "future-champion"),
                         {"champion": "future-champion", "rows": {}})
        self.assertEqual(report["roster"]["unavailable"], {"future-champion": "no-champion"})

    def test_a_new_champion_in_roster_and_feed_is_graded_without_a_code_change(self):
        feed, champions = fixture("feed.json"), fixture("champions.json")
        feed["champions"]["champion-174"] = copy.deepcopy(feed["champions"]["gamma"])
        feed["champions"]["champion-174"]["sourceSlug"] = "174"
        champions["champions"].append({"slug": "champion-174", "id": "174"})
        free, private, report = compiled(feed=feed, champions=champions)
        new = next(c for c in free["champions"] if c["champion"] == "champion-174")
        gamma = next(c for c in free["champions"] if c["champion"] == "gamma")
        self.assertEqual(new["rarities"], gamma["rarities"])
        self.assertEqual(report["roster"]["active"], 5)
        self.assertEqual(len(free["champions"]), 5)
        self.assertEqual(len(private["champions"]), 5)

    def test_a_feed_champion_or_a_roster_entry_without_an_identity_is_unavailable(self):
        feed, champions = fixture("feed.json"), fixture("champions.json")
        del feed["champions"]["alpha"]["sourceSlug"]
        del next(c for c in champions["champions"] if c["slug"] == "gamma")["id"]
        free, private, report = compiled(feed=feed, champions=champions)
        for slug in ("alpha", "gamma"):
            c = next(c for c in free["champions"] if c["champion"] == slug)
            self.assertEqual((c["status"], c["reason"]), ("unavailable", "identity-mismatch"), slug)
            self.assertEqual(next(c for c in private["champions"] if c["champion"] == slug)["rows"], {})
        self.assertEqual(report["rows"]["excluded"]["champion-identity-mismatch"],
                         len(feed["champions"]["alpha"]["augments"]) + len(feed["champions"]["gamma"]["augments"]))

    def test_a_feed_champion_that_is_another_champions_identity_is_unavailable(self):
        feed = fixture("feed.json")
        feed["champions"]["alpha"]["sourceSlug"] = "2"
        free, private, report = compiled(feed=feed)
        alpha = next(c for c in free["champions"] if c["champion"] == "alpha")
        self.assertEqual((alpha["status"], alpha["reason"]), ("unavailable", "identity-mismatch"))
        self.assertEqual(report["rows"]["excluded"]["champion-identity-mismatch"], len(feed["champions"]["alpha"]["augments"]))
        self.assertEqual(next(c for c in private["champions"] if c["champion"] == "alpha")["rows"], {})


class Refusals(unittest.TestCase):
    def refused(self, **inputs):
        with self.assertRaises(present.Refused):
            compiled(**inputs)

    def test_feeds_it_cannot_grade(self):
        for semantics in ("global-copy", "mixed", None):
            feed = fixture("feed.json")
            feed["semantics"]["augments[].winRate"]["status"] = semantics
            self.refused(feed=feed)
        feed = fixture("feed.json")
        del feed["semantics"]
        self.refused(feed=feed)
        for patch in ("26.19\n", "２６.19", "26", 26.19, None):
            feed = fixture("feed.json")
            feed["patch"] = patch
            self.refused(feed=feed)
        for field in ("championAugmentWinRates", "championAugments"):
            feed = fixture("feed.json")
            del feed["populations"][field]
            self.refused(feed=feed)
        feed = fixture("feed.json")
        del feed["populations"]
        self.refused(feed=feed)
        feed = fixture("feed.json")
        feed["champions"]["alpha"]["augments"] = {"0": {}}
        self.refused(feed=feed)
        feed = fixture("feed.json")
        feed["champions"]["alpha"]["augments"].append("row")
        self.refused(feed=feed)

    def test_a_malformed_catalog_or_roster(self):
        augments = fixture("augments.json")
        augments["augments"][0]["slug"] = ""
        self.refused(augments=augments)
        champions = fixture("champions.json")
        champions["champions"].append({"slug": "alpha", "id": "1"})
        self.refused(champions=champions)
        self.refused(champions={"champions": []})

    def test_json_with_a_key_twice_or_a_non_json_number_writes_nothing(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            text = (FIXTURE / "feed.json").read_text()
            for name, bad in (("twice.json", text.replace('"patch": "26.19",', '"patch": "26.19", "patch": "26.19",', 1)),
                              ("nan.json", text.replace('"winRateMinimumGames": 255', '"winRateMinimumGames": NaN', 1))):
                (tmp / name).write_text(bad)
                out = tmp / ("out-" + name)
                with redirect_stderr(io.StringIO()) as err:
                    code = present.main(["--feed", str(tmp / name), "--augments", str(FIXTURE / "augments.json"),
                                         "--champions", str(FIXTURE / "champions.json"), "--out", str(out)])
                self.assertEqual(code, 2, name)
                self.assertIn("REFUSED", err.getvalue())
                self.assertFalse(out.exists(), name)


class Outputs(unittest.TestCase):
    def run_cli(self, out: Path, feed: Path = FIXTURE / "feed.json", augments: Path = FIXTURE / "augments.json",
                champions: Path = FIXTURE / "champions.json") -> dict:
        with redirect_stdout(io.StringIO()):
            self.assertEqual(present.main(["--feed", str(feed), "--augments", str(augments), "--champions", str(champions),
                                           "--out", str(out)]), 0)
        return {name: (out / name).read_bytes() for name in (present.FREE, present.EVIDENCE, present.REPORT)}

    def test_the_same_inputs_give_the_same_bytes_whatever_their_order(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            first, second = self.run_cli(tmp / "a"), self.run_cli(tmp / "b")
            self.assertEqual(first, second)
            rnd = random.Random(3)
            feed, augments, champions = fixture("feed.json"), fixture("augments.json"), fixture("champions.json")
            shuffled = dict(sorted(feed["champions"].items(), key=lambda _: rnd.random()))
            for c in shuffled.values():
                rnd.shuffle(c["augments"])
            feed["champions"] = shuffled
            rnd.shuffle(augments["augments"])
            rnd.shuffle(champions["champions"])
            for name, doc in (("feed.json", feed), ("augments.json", augments), ("champions.json", champions)):
                (tmp / name).write_text(json.dumps(doc))
            third = self.run_cli(tmp / "c", tmp / "feed.json", tmp / "augments.json", tmp / "champions.json")
            self.assertEqual(third[present.FREE], first[present.FREE])
            self.assertEqual(third[present.EVIDENCE], first[present.EVIDENCE])
            strip = lambda b: {k: v for k, v in json.loads(b).items() if k != "inputs"}
            self.assertEqual(strip(third[present.REPORT]), strip(first[present.REPORT]))

    def test_the_free_grades_hold_identity_rarity_order_and_grade_only(self):
        free, _, _ = compiled()
        self.assertEqual(set(free), {"schemaVersion", "patch", "champions"})
        for c in free["champions"]:
            self.assertLessEqual(set(c), {"champion", "patch", "status", "reason", "rarities"})
            self.assertEqual(list(c["rarities"]), list(present.RARITIES))
            for rarity, entries in c["rarities"].items():
                self.assertEqual([e["order"] for e in entries], list(range(1, len(entries) + 1)))
                for e in entries:
                    self.assertEqual(set(e), {"augmentId", "slug", "grade", "order"})
                    self.assertIn(e["grade"], present.GRADES)
                    self.assertIsInstance(e["order"], int)
        text = json.dumps(free)
        for word in ("winRate", "wins", "games", "appearance", "Seen", "population", "posterior", "lift", "prior"):
            self.assertNotIn(word, text)

    def test_member_evidence_is_the_free_rows_with_the_evidence_behind_them(self):
        free, private, _ = compiled()
        declared = frozenset(fixture("feed.json")["populations"]["championAugmentWinRates"])
        for f, p in zip(free["champions"], private["champions"]):
            self.assertEqual(f["champion"], p["champion"])
            grades = {e["augmentId"]: (r, e["grade"], e["order"]) for r, es in f["rarities"].items() for e in es}
            self.assertEqual(set(grades), set(p["rows"]))
            for aid, row in p["rows"].items():
                self.assertEqual((row["rarity"], row["grade"], row["order"]), grades[aid])
                self.assertEqual(row["appearanceLabel"], "Seen")
                self.assertEqual(row["patch"], "26.19")
                self.assertTrue(present.known_population(row["population"], declared))
                self.assertIsInstance(row["wins"], int)
                self.assertIsInstance(row["games"], int)
                self.assertLessEqual(abs(100 * row["wins"] / row["games"] - row["winRate"]), 0.005 + 1e-9)

    def test_seen_is_withheld_unless_its_population_is_known_and_declared_and_it_is_a_percentage(self):
        free_before, before, _ = compiled()
        rows_before = next(c for c in before["champions"] if c["champion"] == "gamma")["rows"]
        a, b, c = sorted(aid for aid, x in rows_before.items() if x["appearanceRate"] is not None)[:3]
        feed = fixture("feed.json")
        by_id = {r["augmentId"]: r for r in feed["champions"]["gamma"]["augments"]}
        by_id[a]["population"] = "tencent/C\nN"
        by_id[b]["population"] = "unknown/unknown"
        feed["populations"]["championAugments"]["unknown/unknown"] = 1
        by_id[c]["appearanceRate"] = 140.0
        free_after, after, _ = compiled(feed=feed)
        rows_after = next(x for x in after["champions"] if x["champion"] == "gamma")["rows"]
        self.assertEqual(free_after, free_before)  # Seen never grades
        for aid in (a, b):
            self.assertEqual((rows_after[aid]["appearanceRate"], rows_after[aid]["appearancePopulation"]), (None, None), aid)
        self.assertEqual((rows_after[c]["appearanceRate"], rows_after[c]["appearancePopulation"]), (None, "tencent/CN"))
        self.assertEqual({k: v for k, v in rows_after.items() if k not in (a, b, c)},
                         {k: v for k, v in rows_before.items() if k not in (a, b, c)})


if __name__ == "__main__":
    unittest.main()
