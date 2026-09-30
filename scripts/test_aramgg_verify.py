#!/usr/bin/env python3
"""The production-proof verifier against a documented champion-specific sync, and
against every way a candidate can be wrong: each mutation must turn the verdict."""

import gzip
import json
import shutil
import tempfile
import unittest
from contextlib import redirect_stdout
from io import StringIO
from pathlib import Path

import aramgg_verify as v
import fetch_aramgg_stats as lane
from aramgg_adapter_contract import CONFIRMED_CONTRACT
from aramgg_normalize import AramggNormalizer
from test_aramgg_mapping import IDENTITY, NOW, REAL, ROSTER, FakeClient, Payloads, client_upload_outcome

META = {"runId": "1", "gitSha": "a" * 40, "pr77HeadSha": "b" * 40, "mainSha": "c" * 40, "structuralPatch": "26.19",
        "creditsBefore": {"remaining": 200}, "creditsAfter": {"remaining": 14}}


def specific_payloads(edit=None) -> Payloads:
    """Every pair row measured: its own wins/games, never the global rate, varying by champion."""
    p = Payloads()
    glob = {r["id"]: r["stats"]["winRate"] for r in p.augment_rows}
    for ci, cid in enumerate(sorted(p.details, key=int)):
        stats = json.loads(p.details[cid][0][1])
        for ai, (aid, row) in enumerate(stats["augments"].items()):
            games = 300 + 7 * ci + 13 * ai
            wins = round(games * (glob[int(aid)] + 0.0123 + (ci % 5) / 100))
            row.update(client_upload_outcome(f"{wins / games:.4f}", str(games), str(wins)))
            row["total"] = str(len(stats["augments"]))
            if edit:
                edit(cid, aid, row)
        p.details[cid][0][1] = json.dumps(stats)
    return p


class Verifier(unittest.TestCase):
    def setUp(self):
        self.data = self.tmp()
        for name in lane.FEEDS + lane.COMPANIONS:
            shutil.copy(REAL / name, self.data / name)
        for name in lane.FEEDS:  # a baseline that is not this release (see LaneWithDocumentedPayloads)
            doc = json.loads((self.data / name).read_text(encoding="utf-8"))
            doc.update(dataVersion="fixture-baseline", observationKey="fixture-baseline")
            (self.data / name).write_text(json.dumps(doc), encoding="utf-8")
        self.archive, self.candidate = self.tmp(), self.tmp()

    def tmp(self) -> Path:
        path = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, path, True)
        return path

    def build(self, payloads=None, **kw):
        lane.run_refresh(FakeClient(payloads or specific_payloads()), AramggNormalizer(), CONFIRMED_CONTRACT,
                         data_dir=self.data, identity_ctx=IDENTITY, roster=ROSTER, now=lambda: NOW,
                         archive_dir=self.archive, candidate_dir=self.candidate,
                         expected_champions=len(ROSTER), **kw)

    def verify(self, run_meta=META, out=None):
        return v.verify(self.archive, self.candidate, roster=ROSTER, identity=IDENTITY, data_dir=self.data,
                        expected=len(ROSTER), run_meta=run_meta, out=out)

    def status(self, verifier) -> dict:
        return {c.id: c.status for c in verifier.checks}

    def edit_json(self, path: Path, change) -> None:
        doc = json.loads(path.read_text(encoding="utf-8"))
        change(doc)
        path.write_text(json.dumps(doc, indent=2, ensure_ascii=False), encoding="utf-8")

    def assert_fails(self, check_id, verdict=v.FAIL):
        result, verifier = self.verify()
        self.assertEqual(result, verdict, {c.id: c.detail for c in verifier.checks if c.status != v.PASS})
        self.assertEqual(self.status(verifier)[check_id], verdict,
                         {c.id: c.detail for c in verifier.checks if c.status != v.PASS})
        return verifier

    # ── a clean run ────────────────────────────────────────────────────────
    def test_a_clean_champion_specific_candidate_passes_every_check(self):
        self.build()
        out = self.tmp()
        result, verifier = self.verify(out=out)
        self.assertEqual(result, v.PASS, {c.id: c.detail for c in verifier.checks if c.status != v.PASS})
        self.assertEqual([c.id for c in verifier.checks], list(v.REQUIRED_CHECKS))
        manifest = json.loads((out / "manifest-173.json").read_text(encoding="utf-8"))
        self.assertEqual(len(manifest), len(ROSTER))
        self.assertTrue(all(r["payloadStatus"] == "ok" and r["measuredWinRateRows"] == 12 and not r["errors"]
                            for r in manifest))
        examples = json.loads((out / "examples.json").read_text(encoding="utf-8"))
        self.assertGreaterEqual(len(examples), 10)
        for example in examples:
            rates = [c["pairWinRate"] for c in example["champions"]]
            self.assertNotEqual(min(rates), max(rates))
            for c in example["champions"]:
                self.assertAlmostEqual(c["recomputedPct"], c["pairWinRate"], delta=0.005)
        evidence = json.loads((out / "evidence.json").read_text(encoding="utf-8"))["checks"]
        self.assertEqual(evidence["roster"]["mapped"], len(ROSTER))
        self.assertEqual(evidence["semantics"]["rowsEqualToGlobal"], 0)
        # the check's own status is never overwritten by its evidence
        self.assertEqual((evidence["semantics"]["status"], evidence["semantics"]["semanticsStatus"]),
                         ("PASS", "champion-specific"))
        self.assertEqual(evidence["run-identity"]["creditsSpent"], 186)
        archive = json.loads((out / "archive-manifest.json").read_text(encoding="utf-8"))
        self.assertEqual(len([k for k in archive if k.startswith("details/")]), len(ROSTER))
        self.assertTrue((out / "manifest-173.csv").read_text(encoding="utf-8").startswith("championId,slug"))

    def test_main_exits_by_verdict(self):
        self.build()
        out = self.tmp()
        meta = self.tmp() / "meta.json"
        meta.write_text(json.dumps(META), encoding="utf-8")
        args = ["--archive", str(self.archive), "--candidate", str(self.candidate), "--out", str(out),
                "--data-dir", str(self.data), "--expect-champions", str(len(ROSTER))]
        # the CLI loads the identity tables from --data-dir: give it the real ones
        for name in ("augments.json", "augment-stats-aliases.json"):
            shutil.copy(REAL / name, self.data / name)
        with redirect_stdout(StringIO()) as printed:
            self.assertEqual(v.main(args + ["--run-meta", str(meta)]), 0)
        self.assertIn("VERDICT: PASS", printed.getvalue())
        with redirect_stdout(StringIO()):
            self.assertEqual(v.main(args), 2)  # no run identity: NEEDS_REVIEW
        self.edit_json(self.candidate / "champion-build-feed.json",
                       lambda d: d["champions"]["aatrox"]["augments"][0].update(winRate=99.0))
        with redirect_stdout(StringIO()):
            self.assertEqual(v.main(args + ["--run-meta", str(meta)]), 1)

    # ── the candidate edited after the build ───────────────────────────────
    def test_an_edited_pair_rate_fails(self):
        self.build()
        self.edit_json(self.candidate / "champion-build-feed.json",
                       lambda d: d["champions"]["aatrox"]["augments"][0].update(winRate=12.34))
        verifier = self.assert_fails("pair-values")
        self.assertEqual(self.status(verifier)["triplets"], v.FAIL)

    def test_global_rates_copied_into_pair_rows_fail(self):
        self.build()

        def copy(doc):
            stats = json.loads((self.candidate / "augment-stats-feed.json").read_text(encoding="utf-8"))
            glob = {r["sourceSlug"]: r["winRate"] for r in stats["rows"]}
            for champ in doc["champions"].values():
                for row in champ["augments"]:
                    row["winRate"] = glob[row["sourceSlug"]]
        self.edit_json(self.candidate / "champion-build-feed.json", copy)
        self.assert_fails("semantics")

    def test_a_missing_a_fabricated_or_a_duplicate_pair_fails(self):
        cases = {
            "missing": lambda d: d["champions"]["aatrox"]["augments"].pop(),
            "fabricated": lambda d: d["champions"]["aatrox"]["augments"].append(
                {**d["champions"]["aatrox"]["augments"][0], "sourceSlug": "999999"}),
            "duplicate": lambda d: d["champions"]["aatrox"]["augments"].append(d["champions"]["aatrox"]["augments"][0]),
        }
        for label, change in cases.items():
            with self.subTest(label):
                self.setUp()
                self.build()
                self.edit_json(self.candidate / "champion-build-feed.json", change)
                self.assert_fails("pair-accounting")

    def test_appearance_strengthened_into_a_pick_rate_fails(self):
        cases = {
            "unit confirmed": lambda d: d["units"]["appearanceRate"].update(status="confirmed", meaning="share of games",
                                                                           confirmation="asserted"),
            "row relabelled": lambda d: d["champions"]["aatrox"]["augments"][0].update(pickRate=12.34),
        }
        for label, change in cases.items():
            with self.subTest(label):
                self.setUp()
                self.build()
                self.edit_json(self.candidate / "champion-build-feed.json", change)
                self.assert_fails("appearance")

    def test_a_champion_joined_by_anything_but_its_riot_id_fails(self):
        self.build()
        self.edit_json(self.candidate / "champion-build-feed.json",
                       lambda d: d["champions"]["aatrox"].update(identity="name"))
        self.assert_fails("roster")

    def test_an_unreviewed_live_identity_fails(self):
        self.build()
        self.edit_json(self.candidate / "augment-stats-feed.json",
                       lambda d: d["rows"][0].update(identity="unmatched", augmentId=None))
        self.assert_fails("identities")

    def test_legacy_provider_text_fails(self):
        self.build()
        self.edit_json(self.candidate / "augment-stats-feed.json",
                       lambda d: d["provenance"].update(authorityLineage="arammayhem.com scrape"))
        self.assert_fails("legacy-leakage")

    def test_a_snapshot_that_is_not_the_feeds_own_fails(self):
        self.build()
        path = next(self.candidate.glob("stats-snapshots/*/champion-build-feed.json.gz"))
        doc = json.loads(gzip.decompress(path.read_bytes()))
        doc["dataVersion"] = "16.19.0"
        path.write_bytes(gzip.compress(json.dumps(doc).encode("utf-8"), mtime=0))
        self.assert_fails("snapshots")

    def test_unreadable_inputs_fail_every_check(self):
        self.build()
        (self.candidate / "champion-build-feed.json").write_text("{", encoding="utf-8")
        result, verifier = self.verify()
        self.assertEqual(result, v.FAIL)
        self.assertEqual(set(self.status(verifier).values()), {v.FAIL})

    # ── the archive edited after the build ─────────────────────────────────
    def test_another_release_after_the_loop_fails(self):
        self.build()
        self.edit_json(self.archive / "version-end.json", lambda d: d.update(dataVersion="16.19.2"))
        self.assert_fails("same-release")

    def test_a_champion_payload_missing_from_the_archive_fails(self):
        self.build()
        cid = str(ROSTER[5]["id"])
        (self.archive / "details" / f"{cid}.json").write_text(json.dumps({"fetched": True, "payload": None}),
                                                              encoding="utf-8")
        self.assert_fails("archive-coverage")

    def test_a_partial_triplet_in_the_raw_payload_fails(self):
        self.build()
        cid = str(ROSTER[0]["id"])

        def partial(doc):
            stats = json.loads(doc["payload"][0][1])
            next(iter(stats["augments"].values()))["num_win_games"] = None
            doc["payload"][0][1] = json.dumps(stats)
        self.edit_json(self.archive / "details" / f"{cid}.json", partial)
        self.assert_fails("triplets")

    # ── provider data the lane accepts but the proof must not ───────────────
    def test_a_list_shorter_than_the_providers_own_total_fails(self):
        first = str(ROSTER[0]["id"])
        self.build(specific_payloads(lambda cid, aid, row: row.update(total="13") if cid == first else None))
        self.assert_fails("provider-lists-complete")

    def test_an_outcome_below_its_stated_floor_needs_review(self):
        first = str(ROSTER[0]["id"])
        self.build(specific_payloads(
            lambda cid, aid, row: row.update(win_rate_minimum_games=100000) if cid == first else None))
        self.assert_fails("win-rate-provenance", verdict=v.NEEDS_REVIEW)

    def test_zero_game_rows_are_dropped_recorded_and_accounted(self):
        first, dropped = str(ROSTER[0]["id"]), []

        def zero(cid, aid, row):
            if cid == first and not dropped:
                row.update(win_rate="0", num_games="0", num_win_games="0")
                dropped.append(aid)
        self.build(specific_payloads(zero))
        result, verifier = self.verify()
        self.assertEqual(result, v.PASS, {c.id: c.detail for c in verifier.checks if c.status != v.PASS})
        self.edit_json(self.candidate / "champion-build-feed.json",
                       lambda d: d["provenance"]["droppedZeroGameRows"].update(championAugments=[]))
        self.assert_fails("pair-accounting")

    def test_missing_run_identity_needs_review(self):
        self.build()
        result, verifier = self.verify(run_meta=None)
        self.assertEqual(result, v.NEEDS_REVIEW)
        self.assertEqual(self.status(verifier)["run-identity"], v.NEEDS_REVIEW)


if __name__ == "__main__":
    unittest.main()
