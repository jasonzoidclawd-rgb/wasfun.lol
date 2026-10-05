"""Tests for the ARAMGG presentation compiler (aramgg_present.py).

The fixture (fixtures/aramgg_present/) is a synthetic feed, catalog and roster that exercise every rule. Its
reference.json holds the accepted reference model's answer for it: buildChampionAugmentGrades
(src/lib/champions/augment-grades.ts at 9831921) run over the same three files, as given and with the catalog's
conflicting augmentId removed, and each graded column's posterior means as IEEE bits. That model grades published win
rates only; the compiler keeps its posterior for the measured rows and boards every row the provider lists (ListedBoard).
fdlibm-vectors.json holds node's Math.exp and Math.log of a few hundred inputs.
"""

from __future__ import annotations

import collections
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
NUMBERS = ("winRate", "wins", "games", "patch", "population")
MEMBER_KEYS = {"rarity", "grade", "order", "evidence", *NUMBERS, "appearanceRate", "appearanceLabel", "appearancePopulation"}


def fixture(name: str):
    return present.load(FIXTURE / name)[0]


def compiled(feed=None, augments=None, champions=None):
    return present.compile_presentation(feed or fixture("feed.json"), augments or fixture("augments.json"),
                                        champions or fixture("champions.json"))


def champion(doc: dict, slug: str) -> dict:
    return next(c for c in doc["champions"] if c["champion"] == slug)


def ids(free: dict, slug: str) -> dict:
    """rarity -> the champion's augmentIds in board order."""
    return {r: [e["augmentId"] for e in es] for r, es in champion(free, slug)["rarities"].items()}


def lettered(free: dict, slug: str, rarity: str) -> list:
    return [[e["augmentId"], e["grade"]] for e in champion(free, slug)["rarities"][rarity]]


def bits(x: float) -> str:
    return struct.pack(">d", x).hex()


def eligible(feed: dict) -> list:
    """(champion, row) for every row listed for a roster champion of its own identity, resolved, listed once, once in
    the catalog, live, of the catalog's rarity: worked out here without the compiler."""
    catalog = fixture("augments.json")["augments"]
    count = collections.Counter(a.get("augmentId") for a in catalog)
    live = {a["augmentId"]: a["rarity"] for a in catalog
            if a.get("augmentId") and count[a["augmentId"]] == 1 and a["availability"]["status"] == "confirmed_live"}
    roster = {c["slug"]: c.get("id") for c in fixture("champions.json")["champions"]}
    out = []
    for slug, c in feed["champions"].items():
        if slug not in roster or c.get("sourceSlug") != roster[slug]:
            continue
        listed = collections.Counter(r.get("augmentId") for r in c["augments"])
        out += [(slug, r) for r in c["augments"]
                if r.get("augmentId") and listed[r["augmentId"]] == 1 and live.get(r["augmentId"]) == r.get("rarity")]
    return out


class MatchesTheReference(unittest.TestCase):
    def setUp(self):
        self.reference = json.loads((FIXTURE / "reference.json").read_text())
        self.feed = fixture("feed.json")
        self.free, self.private, self.report = compiled()

    def assertTiersInReferenceOrder(self, free: dict, private: dict, boards: dict):
        """Within each sourceTier the measured rows stand in the reference's order; a reference column of two or more
        rows (the reference grades no smaller one) is exactly the column's measured rows."""
        for slug, board in boards.items():
            if board["status"] != "graded":
                continue
            tiers = {r.get("augmentId"): r.get("sourceTier") for r in self.feed["champions"][slug]["augments"]}
            mine, rows = ids(free, slug), champion(private, slug)["rows"]
            for rarity, column in board["columns"].items():
                theirs = [aid for aid, _ in column]
                if len(theirs) >= 2:
                    self.assertEqual({a for a in mine[rarity] if rows[a]["evidence"] == "measured"}, set(theirs),
                                     f"{slug} {rarity}")
                for tier in {tiers[a] for a in theirs}:
                    self.assertEqual([a for a in mine[rarity] if a in theirs and tiers[a] == tier],
                                     [a for a in theirs if tiers[a] == tier], f"{slug} {rarity} tier {tier}")

    def test_the_measured_rows_of_each_tier_stand_in_the_reference_order(self):
        self.assertEqual(set(self.reference["catalogConflicts"]), set(self.report["catalogConflicts"]))
        self.assertTiersInReferenceOrder(self.free, self.private, self.reference["conflictsRemoved"])

    def test_with_the_catalog_conflict_resolved_they_stand_in_the_reference_order_as_given(self):
        augments = fixture("augments.json")
        augments["augments"] = [a for a in augments["augments"] if a.get("slug") != "twin-two"]
        free, private, report = compiled(augments=augments)
        self.assertEqual(report["catalogConflicts"], [])
        self.assertIn("G_Twin", ids(free, "alpha")["gold"])
        self.assertTiersInReferenceOrder(free, private, self.reference["asGiven"])

    def test_posteriors_are_the_references_bit_for_bit(self):
        for slug, cols in self.reference["posteriors"].items():
            rows = {r.get("augmentId"): r for r in self.feed["champions"][slug]["augments"]}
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
    def test_every_source_row_is_on_a_board_or_excluded_once_by_its_first_reason(self):
        _, _, report = compiled()
        rows = report["rows"]
        self.assertEqual(rows["excluded"], {
            "champion-not-in-roster": 2, "champion-identity-mismatch": 0, "unresolved-augment": 1,
            "duplicate-in-champion": 2, "catalog-conflict": 1, "not-in-catalog": 1, "not-live": 1, "rarity-mismatch": 1,
            "invalid-listing-population": 1, "invalid-listing": 1, "mixed-listing-population": 0})
        self.assertEqual(rows["evidence"], {
            "measured": 46, "not-published": 11, "invalid-outcome": 1, "rate-not-reproduced": 1, "invalid-patch": 3,
            "off-patch": 2, "invalid-population": 4, "mixed-population": 2})
        self.assertEqual((rows["source"], rows["eligible"], rows["graded"]), (81, 72, 70))
        self.assertEqual(rows["source"], rows["graded"] + sum(rows["excluded"].values()))
        self.assertEqual(rows["graded"], sum(rows["evidence"].values()))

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
                    "aramgg-client-upload/ＷORLD", "aramgg-client-upload", "a/b/c", " /WORLD", "x/UNSTATED", "unstated/CN", ""):
            self.assertFalse(present.known_population(bad, declared | {bad}), repr(bad))  # declaring it is not enough
        for bad in (None, 3.0):
            self.assertFalse(present.known_population(bad, declared), repr(bad))

    def test_a_win_rate_in_an_unknown_or_undeclared_population_is_withheld_and_the_listing_still_boards(self):
        feed = fixture("feed.json")
        rows = {r["augmentId"]: r for r in feed["champions"]["gamma"]["augments"]}
        provider = {rarity: sorted((a for a, r in rows.items() if r["rarity"] == rarity), key=lambda a: rows[a]["sourceRank"])
                    for rarity in present.RARITIES}
        _, before, _ = compiled()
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
            self.assertEqual(champion(free, "gamma")["status"], "graded", repr(value))
            self.assertEqual(ids(free, "gamma"), provider, repr(value))  # nothing measured: the provider's order
            gamma = champion(private, "gamma")["rows"]
            self.assertEqual({a: x["evidence"] for a, x in gamma.items()},
                             {a: "off-patch" if a == "S_Rex" else "invalid-population" for a in rows}, repr(value))
            for x in gamma.values():
                self.assertEqual([x[k] for k in NUMBERS], [None] * len(NUMBERS), repr(value))
            self.assertEqual(champion(private, "alpha"), champion(before, "alpha"))  # the control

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
        self.assertEqual(present.outcome(row(None, 1.0, 2.0)), "invalid-outcome")  # part of an outcome is not one
        self.assertEqual(present.outcome(row(50.0, None, None)), "invalid-outcome")
        self.assertEqual(present.outcome(row(None, None, None)), "not-published")
        self.assertEqual(present.outcome({}), "not-published")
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
        gamma = ids(free, "gamma")["prismatic"]
        self.assertLess(gamma.index("P_01"), gamma.index("P_02"))
        self.assertEqual(gamma.index("P_02") - gamma.index("P_01"), 1)

    def test_a_weaker_tier_never_stands_above_a_stronger_one_whatever_the_ranks(self):
        """Ranks that contradict the tiers (a stronger-tier row and a weaker-tier row of one column exchange ranks) move
        each row only inside its own tier: rank alone would put the weaker tier first."""
        feed = fixture("feed.json")
        alpha = feed["champions"]["alpha"]["augments"]
        row = lambda aid: next(r for r in alpha if r.get("augmentId") == aid)
        for a, b in (("P_10", "P_01"), ("S_01", "S_06")):  # tier 1 rank 1 and tier 4 rank 31; tier 2 rank 14 and tier 4 rank 29
            row(a)["sourceRank"], row(b)["sourceRank"] = row(b)["sourceRank"], row(a)["sourceRank"]
        free, _, _ = compiled(feed)
        # every prismatic row is measured: the posterior alone orders each tier, so the board stands as it did
        self.assertEqual(lettered(free, "alpha", "prismatic"), lettered(compiled()[0], "alpha", "prismatic"))
        # S_01 is now tier 2's last rank, after the censored S_Rex; S_06 is still tier 4's only row
        self.assertEqual(lettered(free, "alpha", "silver"),
                         [["S_Rex", "S"], ["S_01", "S"], ["S_02", "A"], ["S_05", "A"], ["S_03", "B"], ["S_06", "C"]])
        for c in free["champions"]:
            tier = {r.get("augmentId"): r.get("sourceTier") for r in feed["champions"].get(c["champion"], {}).get("augments", [])}
            for rarity, column in ids(free, c["champion"]).items():
                tiers = [tier[a] for a in column]
                self.assertEqual(tiers, sorted(tiers), f"{c['champion']} {rarity}")


class ListedBoard(unittest.TestCase):
    """The board is what the provider lists for the champion; whether, and how, it has published the champion's win
    rate decides only the evidence members see. In the fixture S_Rex is a selective augment: listed for alpha with no
    win rate published, for gamma with one from an earlier patch, for no other champion; delta is a champion listed
    with no win rate at all; P_12 is live and listed for no champion."""

    def setUp(self):
        self.feed = fixture("feed.json")
        self.free, self.private, self.report = compiled()

    def source(self, slug: str) -> dict:
        return {r.get("augmentId"): r for r in self.feed["champions"][slug]["augments"]}

    def provider_order(self, slug: str, column: list) -> list:
        rows = self.source(slug)
        return sorted(column, key=lambda a: rows[a]["sourceRank"])

    # 1
    def test_a_listed_augment_without_a_published_win_rate_is_on_the_free_board(self):
        for slug, aid in (("alpha", "S_Rex"), ("alpha", "S_05")):
            self.assertIsNone(self.source(slug)[aid].get("winRate"))
            self.assertIn(aid, ids(self.free, slug)["silver"])
        self.assertEqual(champion(self.free, "delta")["status"], "graded")
        self.assertEqual(ids(self.free, "delta"), {"prismatic": ["P_03", "P_02", "P_01", "P_04"],
                                                   "gold": ["G_02", "G_01", "G_03"], "silver": ["S_01", "S_02"]})

    # 2
    def test_it_holds_the_providers_place_and_the_grade_of_that_place(self):
        self.assertEqual(lettered(self.free, "alpha", "silver"),
                         [["S_01", "S"], ["S_Rex", "S"], ["S_02", "A"], ["S_05", "A"], ["S_03", "B"], ["S_06", "C"]])
        self.assertEqual(lettered(self.free, "gamma", "silver"), [["S_04", "S+"], ["S_05", "S"], ["S_03", "A"], ["S_02", "A"],
                                                                  ["S_Rex", "B"], ["S_01", "B"], ["S_06", "C"]])
        self.assertEqual(lettered(self.free, "delta", "prismatic"), [["P_03", "S"], ["P_02", "A"], ["P_01", "B"], ["P_04", "C"]])
        self.assertEqual(lettered(self.free, "delta", "gold"), [["G_02", "S"], ["G_01", "A"], ["G_03", "B"]])
        self.assertEqual(lettered(self.free, "delta", "silver"), [["S_01", "S"], ["S_02", "B"]])
        censored = 0
        for c in self.private["champions"]:
            for rarity, column in ids(self.free, c["champion"]).items():
                if not column:
                    continue
                provider, tier = self.provider_order(c["champion"], column), self.source(c["champion"])
                self.assertEqual([tier[a]["sourceTier"] for a in column], [tier[a]["sourceTier"] for a in provider])
                for k, aid in enumerate(column, start=1):
                    self.assertEqual(c["rows"][aid]["grade"], present.grade(k, len(column)))
                    if c["rows"][aid]["evidence"] != "measured":
                        censored += 1
                        self.assertEqual(provider.index(aid) + 1, k, f"{c['champion']} {aid}")
        self.assertEqual(censored, 24)

    # 3
    def test_no_row_has_a_null_or_missing_state(self):
        def leaves(x):
            if isinstance(x, dict):
                for v in x.values():
                    yield from leaves(v)
            elif isinstance(x, list):
                for v in x:
                    yield from leaves(v)
            else:
                yield x
        self.assertNotIn(None, list(leaves(self.free)))
        text = json.dumps(self.free, ensure_ascii=False)
        for word in ("null", "Null", "missing", "Missing", "N/A", "n/a", "—", "None"):
            self.assertNotIn(word, text)
        for c in self.free["champions"]:
            for e in (e for es in c["rarities"].values() for e in es):
                self.assertIn(e["grade"], present.GRADES)
        states = {x["evidence"] for c in self.private["champions"] for x in c["rows"].values()}
        self.assertEqual(states, {"measured", *present.CENSORED})
        for state in states:
            self.assertNotRegex(state, "(?i)null|missing|n/a|none")

    # 4
    def test_members_get_no_invented_win_rate(self):
        for c in self.private["champions"]:
            source = self.source(c["champion"]) if c["champion"] in self.feed["champions"] else {}
            for aid, row in c["rows"].items():
                if row["evidence"] == "measured":
                    self.assertEqual([row[k] for k in ("winRate", "wins", "games")],
                                     [source[aid][k] for k in ("winRate", "wins", "games")])
                else:
                    self.assertEqual([row[k] for k in NUMBERS], [None] * len(NUMBERS), f"{c['champion']} {aid}")
        alpha, gamma = champion(self.private, "alpha")["rows"], champion(self.private, "gamma")["rows"]
        self.assertEqual((alpha["S_Rex"]["evidence"], alpha["S_Rex"]["appearanceRate"]), ("not-published", 3.0))
        self.assertEqual(self.source("gamma")["S_Rex"]["winRate"], 55.0)
        self.assertEqual((gamma["S_Rex"]["evidence"], gamma["S_Rex"]["winRate"]), ("off-patch", None))  # 26.18's

    # 5
    def test_a_win_rate_published_later_enriches_the_same_row(self):
        feed = fixture("feed.json")
        rex = next(r for r in feed["champions"]["alpha"]["augments"] if r["augmentId"] == "S_Rex")
        rex.update({"winRate": 55.0, "wins": 330.0, "games": 600.0, "winRatePopulation": "aramgg-client-upload/WORLD",
                    "winRatePatch": "26.19", "winRateMinimumGames": 255.0})
        free, private, _ = compiled(feed=feed)
        rows = lambda doc: {(r, e["augmentId"], e["slug"]) for r, es in champion(doc, "alpha")["rarities"].items() for e in es}
        self.assertEqual(rows(free), rows(self.free))
        row = champion(private, "alpha")["rows"]["S_Rex"]
        self.assertEqual([row[k] for k in ("evidence", *NUMBERS)],
                         ["measured", 55.0, 330, 600, "26.19", "aramgg-client-upload/WORLD"])
        self.assertEqual(ids(free, "alpha")["silver"].index("S_05"), ids(self.free, "alpha")["silver"].index("S_05"))
        for slug in ("beta", "gamma", "delta", "future-champion"):
            self.assertEqual(champion(free, slug), champion(self.free, slug))

    # 6
    def test_an_augment_not_listed_for_a_champion_stays_absent(self):
        for c in self.private["champions"]:
            listed = {r.get("augmentId") for r in (self.feed["champions"].get(c["champion"]) or {"augments": []})["augments"]}
            boarded = {a for column in ids(self.free, c["champion"]).values() for a in column}
            self.assertLessEqual(boarded, listed)
            self.assertEqual(set(c["rows"]), boarded)
        self.assertNotIn("P_12", {a for c in self.private["champions"] for a in c["rows"]})
        for slug in ("beta", "delta", "future-champion"):
            self.assertNotIn("S_Rex", {a for column in ids(self.free, slug).values() for a in column})

    # 7
    def test_a_selective_augment_appears_only_on_the_champions_that_list_it(self):
        listing = sorted(slug for slug, c in self.feed["champions"].items()
                         if any(r.get("augmentId") == "S_Rex" for r in c["augments"]))
        boards = sorted(c["champion"] for c in self.free["champions"]
                        if any(e["augmentId"] == "S_Rex" for es in c["rarities"].values() for e in es))
        self.assertEqual(listing, ["alpha", "gamma"])
        self.assertEqual(boards, listing)

    # 8
    def test_a_censored_row_never_takes_a_global_win_rate(self):
        feed = fixture("feed.json")
        feed["champions"]["alpha"]["winRate"] = 51.23  # the champion's own rate over all its games
        feed["rows"] = [{"augmentId": "S_Rex", "rarity": "silver", "winRate": 49.87, "games": 120000.0}]  # a global row
        free, private, _ = compiled(feed=feed)
        self.assertEqual((free, private), (self.free, self.private))
        rex = champion(private, "alpha")["rows"]["S_Rex"]
        self.assertEqual([rex[k] for k in ("evidence", *NUMBERS)], ["not-published"] + [None] * len(NUMBERS))
        feed["semantics"]["augments[].winRate"]["status"] = "global-copy"  # champion rows that copy the global rate
        with self.assertRaises(present.Refused):
            compiled(feed=feed)

    # 9
    def test_a_censored_row_never_takes_another_champions_win_rate(self):
        feed = fixture("feed.json")
        next(r for r in feed["champions"]["gamma"]["augments"] if r["augmentId"] == "S_Rex")["winRatePatch"] = "26.19"
        free, private, _ = compiled(feed=feed)
        self.assertEqual(champion(private, "gamma")["rows"]["S_Rex"]["evidence"], "measured")
        self.assertEqual(champion(private, "alpha"), champion(self.private, "alpha"))
        rex = champion(private, "alpha")["rows"]["S_Rex"]
        self.assertEqual((rex["evidence"], rex["winRate"]), ("not-published", None))

    # 10
    def test_free_and_member_rows_are_the_same_ids_order_and_grades(self):
        self.assertEqual([c["champion"] for c in self.free["champions"]], [c["champion"] for c in self.private["champions"]])
        for f, p in zip(self.free["champions"], self.private["champions"]):
            self.assertEqual({e["augmentId"]: (r, e["order"], e["grade"]) for r, es in f["rarities"].items() for e in es},
                             {a: (x["rarity"], x["order"], x["grade"]) for a, x in p["rows"].items()}, f["champion"])

    # 11
    def test_completeness_is_counted_over_the_listed_eligible_rows(self):
        rows = self.report["rows"]
        self.assertEqual(rows["eligible"], len(eligible(self.feed)))
        self.assertEqual(rows["eligible"], 72)
        self.assertEqual(rows["graded"], rows["eligible"] - sum(rows["excluded"][r] for r in (
            "invalid-listing-population", "invalid-listing", "mixed-listing-population")))
        self.assertEqual(rows["graded"], sum(len(es) for c in self.free["champions"] for es in c["rarities"].values()))
        self.assertEqual((rows["graded"], rows["evidence"]["measured"]), (70, 46))  # 24 censored rows on the boards

    # 12
    def test_every_roster_champion_has_its_three_rarity_groups(self):
        catalog = {a["augmentId"]: a for a in fixture("augments.json")["augments"] if a.get("augmentId")}
        roster = [c["slug"] for c in fixture("champions.json")["champions"]]
        self.assertEqual([c["champion"] for c in self.free["champions"]], sorted(roster))
        for c in self.free["champions"]:
            self.assertEqual(list(c["rarities"]), list(present.RARITIES))
            for rarity, entries in c["rarities"].items():
                for e in entries:
                    self.assertEqual((catalog[e["augmentId"]]["rarity"], catalog[e["augmentId"]]["slug"]), (rarity, e["slug"]))
        for slug, r in eligible(self.feed):
            if (slug, r["augmentId"]) not in {("delta", "G_04"), ("delta", "S_03")}:  # no listing of a known population/rank
                self.assertIn(r["augmentId"], ids(self.free, slug)[r["rarity"]], slug)

    # 13
    def test_a_champion_is_graded_from_its_own_data_alone(self):
        self.assertEqual({x["evidence"] for x in champion(self.private, "delta")["rows"].values()}, {"not-published"})
        feed, champions = fixture("feed.json"), fixture("champions.json")
        feed["champions"]["champion-175"] = copy.deepcopy(feed["champions"]["delta"])
        feed["champions"]["champion-175"]["sourceSlug"] = "175"
        champions["champions"].append({"slug": "champion-175", "id": "175"})
        free, private, report = compiled(feed=feed, champions=champions)
        self.assertEqual(champion(free, "champion-175")["rarities"], champion(free, "delta")["rarities"])
        self.assertEqual(champion(private, "champion-175")["rows"], champion(private, "delta")["rows"])
        self.assertEqual(champion(free, "future-champion"),
                         {"champion": "future-champion", "patch": "26.19", "status": "unavailable", "reason": "no-champion",
                          "rarities": {"prismatic": [], "gold": [], "silver": []}})
        self.assertEqual(report["roster"]["unavailable"], {"future-champion": "no-champion"})

    # 14
    def test_the_free_file_holds_no_member_evidence(self):
        text = json.dumps(self.free)
        for word in ("winRate", "wins", "games", "appearance", "Seen", "population", "evidence", "measured", "published",
                     *present.CENSORED, "posterior", "lift", "prior", "sourceRank", "sourceTier"):
            self.assertNotIn(word, text)
        entries = [e for c in self.free["champions"] for es in c["rarities"].values() for e in es]
        self.assertEqual({frozenset(e) for e in entries}, {frozenset({"augmentId", "slug", "grade", "order"})})
        numbers = [self.free["schemaVersion"]] + [e["order"] for e in entries]
        self.assertTrue(all(type(n) is int for n in numbers))  # no rate rides along as a number

    # 15
    def test_there_is_no_d_grade(self):
        self.assertEqual(present.GRADES, ("S+", "S", "A", "B", "C"))
        letters = [e["grade"] for c in self.free["champions"] for es in c["rarities"].values() for e in es]
        self.assertEqual(len(letters), 70)
        self.assertLessEqual(set(letters), set(present.GRADES))
        self.assertEqual(list(self.report["grades"]["all"]), list(present.GRADES))
        for n in range(1, 200):
            self.assertLessEqual({present.grade(k, n) for k in range(1, n + 1)}, set(present.GRADES))


class Roster(unittest.TestCase):
    def test_a_future_champion_has_three_empty_groups_and_no_evidence(self):
        free, private, report = compiled()
        self.assertEqual(champion(free, "future-champion"),
                         {"champion": "future-champion", "patch": "26.19", "status": "unavailable", "reason": "no-champion",
                          "rarities": {"prismatic": [], "gold": [], "silver": []}})
        self.assertEqual(champion(private, "future-champion"), {"champion": "future-champion", "rows": {}})
        self.assertEqual(report["roster"]["unavailable"], {"future-champion": "no-champion"})

    def test_a_new_champion_in_roster_and_feed_is_graded_without_a_code_change(self):
        feed, champions = fixture("feed.json"), fixture("champions.json")
        feed["champions"]["champion-174"] = copy.deepcopy(feed["champions"]["gamma"])
        feed["champions"]["champion-174"]["sourceSlug"] = "174"
        champions["champions"].append({"slug": "champion-174", "id": "174"})
        free, private, report = compiled(feed=feed, champions=champions)
        self.assertEqual(champion(free, "champion-174")["rarities"], champion(free, "gamma")["rarities"])
        self.assertEqual(report["roster"]["active"], 6)
        self.assertEqual(len(free["champions"]), 6)
        self.assertEqual(len(private["champions"]), 6)

    def test_a_feed_champion_or_a_roster_entry_without_an_identity_is_unavailable(self):
        feed, champions = fixture("feed.json"), fixture("champions.json")
        del feed["champions"]["alpha"]["sourceSlug"]
        del next(c for c in champions["champions"] if c["slug"] == "gamma")["id"]
        free, private, report = compiled(feed=feed, champions=champions)
        for slug in ("alpha", "gamma"):
            c = champion(free, slug)
            self.assertEqual((c["status"], c["reason"]), ("unavailable", "identity-mismatch"), slug)
            self.assertEqual(champion(private, slug)["rows"], {})
        self.assertEqual(report["rows"]["excluded"]["champion-identity-mismatch"],
                         len(feed["champions"]["alpha"]["augments"]) + len(feed["champions"]["gamma"]["augments"]))

    def test_a_feed_champion_that_is_another_champions_identity_is_unavailable(self):
        feed = fixture("feed.json")
        feed["champions"]["alpha"]["sourceSlug"] = "2"
        free, private, report = compiled(feed=feed)
        alpha = champion(free, "alpha")
        self.assertEqual((alpha["status"], alpha["reason"]), ("unavailable", "identity-mismatch"))
        self.assertEqual(report["rows"]["excluded"]["champion-identity-mismatch"], len(feed["champions"]["alpha"]["augments"]))
        self.assertEqual(champion(private, "alpha")["rows"], {})

    def test_a_column_listed_in_two_populations_has_no_board(self):
        feed = fixture("feed.json")
        feed["populations"]["championAugments"]["iesdev/WORLD"] = 1
        next(r for r in feed["champions"]["delta"]["augments"] if r["augmentId"] == "P_01")["population"] = "iesdev/WORLD"
        free, private, report = compiled(feed=feed)
        self.assertEqual(ids(free, "delta"), {"prismatic": [], "gold": ["G_02", "G_01", "G_03"], "silver": ["S_01", "S_02"]})
        self.assertEqual(report["rows"]["excluded"]["mixed-listing-population"], 4)
        self.assertEqual(report["columns"]["empty"], {"mixed-listing-population": 1, "no-champion": 3})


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
        feed = fixture("feed.json")
        declared = frozenset(feed["populations"]["championAugmentWinRates"])
        for f, p in zip(free["champions"], private["champions"]):
            self.assertEqual(f["champion"], p["champion"])
            grades = {e["augmentId"]: (r, e["grade"], e["order"]) for r, es in f["rarities"].items() for e in es}
            self.assertEqual(set(grades), set(p["rows"]))
            for aid, row in p["rows"].items():
                self.assertEqual(set(row), MEMBER_KEYS)
                self.assertEqual((row["rarity"], row["grade"], row["order"]), grades[aid])
                self.assertEqual((row["appearanceLabel"], row["appearancePopulation"]), ("Seen", "tencent/CN"))
                if row["evidence"] != "measured":
                    self.assertIn(row["evidence"], present.CENSORED)
                    continue
                self.assertEqual(row["patch"], "26.19")
                self.assertTrue(present.known_population(row["population"], declared))
                self.assertIsInstance(row["wins"], int)
                self.assertIsInstance(row["games"], int)
                self.assertLessEqual(abs(100 * row["wins"] / row["games"] - row["winRate"]), 0.005 + 1e-9)

    def test_seen_never_orders_and_is_shown_only_as_a_percentage_of_a_known_listing(self):
        free_before, before, _ = compiled()
        feed = fixture("feed.json")
        rnd = random.Random(5)
        for c in feed["champions"].values():
            for r in c["augments"]:
                r["appearanceRate"] = round(rnd.uniform(0, 100), 2)
        self.assertEqual(compiled(feed=feed)[0], free_before)  # Seen never orders or grades
        feed = fixture("feed.json")
        by_id = {r["augmentId"]: r for r in feed["champions"]["gamma"]["augments"]}
        by_id["S_03"]["appearanceRate"] = 140.0
        by_id["S_04"]["population"] = "tencent/C\nN"
        _, after, report = compiled(feed=feed)
        rows_before, rows_after = champion(before, "gamma")["rows"], champion(after, "gamma")["rows"]
        self.assertEqual((rows_after["S_03"]["appearanceRate"], rows_after["S_03"]["appearancePopulation"]), (None, "tencent/CN"))
        self.assertNotIn("S_04", rows_after)  # its place and tier are of an unknown population
        self.assertEqual(report["rows"]["excluded"]["invalid-listing-population"], 2)  # with delta's G_04
        self.assertEqual({a: x["appearanceRate"] for a, x in rows_after.items() if a != "S_03"},
                         {a: x["appearanceRate"] for a, x in rows_before.items() if a not in ("S_03", "S_04")})


if __name__ == "__main__":
    unittest.main()
