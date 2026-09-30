#!/usr/bin/env python3
"""Tests for the deterministic reconciliation of the ARAMGG production-proof reviews."""
from __future__ import annotations

import json
import shutil
import tempfile
import unittest
from pathlib import Path

import aramgg_reconcile as rec
import fetch_aramgg_stats as lane

PASS_EVIDENCE = {"verdict": "PASS", "checks": {
    "roster": {"status": "PASS", "roster": 173, "expected": 173, "mapped": 173, "missing": [], "duplicates": []},
    "pair-accounting": {"status": "PASS", "duplicatePairs": []},
    "identities": {"status": "PASS", "unreviewed": [], "unjustified": []},
    "triplets": {"status": "PASS", "partialTriplets": [], "arithmeticMismatchCount": 0, "candidateMismatches": [],
                 "countsOutOfRange": []},
    "zero-games": {"status": "PASS", "zeroGameRowsInCandidate": [], "zeroGameGlobalRows": []},
    "feed-validator": {"status": "PASS", "errors": [], "warnings": ["a warning"]},
    "semantics": {"status": "PASS", "semanticsStatus": "champion-specific"},
    "same-release": {"status": "PASS"},
    "provenance": {"status": "PASS"},
    "legacy-leakage": {"status": "PASS"},
}}
HERDR_PROMPT = "Review the frozen bundle. Answer Q1-Q20 and H1-H10."


def review(name: str, digest: str, verdict: str = "PASS", blockers: dict[str, list[str]] | None = None,
           risks: tuple[str, ...] = (), line: str | None = None) -> str:
    """A review in the required format: blockers maps a blocker id to the questions it answers."""
    blockers = blockers or {}
    blocked = {q for refs in blockers.values() for q in refs}
    answers = {q: {"status": "blocker" if q in blocked else "risk" if q in risks else "ok", "answer": "…"}
               for q in rec.REVIEWERS[name]}
    block = {"reviewer": name, "bundleDigest": digest, "verdict": verdict, "answers": answers,
             "confirmedBlockers": [{"id": b, "refs": refs, "claim": f"{b} claim"} for b, refs in blockers.items()],
             "rejectedConcerns": [], "residualRisks": [], "evidenceChecked": [], "acceptanceConditions": []}
    return f"VERDICT: {line or verdict}\n\nConfirmed blockers: …\n\n```json\n{json.dumps(block)}\n```\n"


class Reconcile(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp(prefix="aramgg-reconcile-test-"))
        self.addCleanup(shutil.rmtree, self.dir)
        self.bundle, self.candidate, self.archive = (self.dir / n for n in ("bundle", "candidate", "archive"))
        for d in (self.bundle, self.candidate / "stats-snapshots" / "2026-09-29", self.archive):
            d.mkdir(parents=True)
        self.write_evidence(PASS_EVIDENCE)
        for name in lane.FEEDS:
            (self.candidate / name).write_text(json.dumps({"feed": name}), encoding="utf-8")
        (self.candidate / "stats-snapshots" / "2026-09-29" / "champion-build-feed.json.gz").write_bytes(b"\x1f\x8b")
        (self.archive / "run.json").write_text("{}", encoding="utf-8")
        self.frozen = rec.freeze(self.bundle, self.candidate, self.archive)

    def write_evidence(self, evidence):
        (self.bundle / "evidence.json").write_text(json.dumps(evidence), encoding="utf-8")

    def run_it(self, astra=None, herdr=None, *, prompt=HERDR_PROMPT, reproductions=None):
        digest = self.frozen["digest"]
        return rec.reconcile(self.frozen, self.bundle, self.candidate, self.archive,
                             astra or review("astraHigh", digest), herdr or review("herdr", digest),
                             herdr_prompt=prompt, reproductions=reproductions or {}, expected=173)

    def test_two_passes_on_the_frozen_bundle_approve_exactly_the_candidate(self):
        verdict, report, approval = self.run_it()
        self.assertEqual((verdict, report["reasons"]), ("PASS", []))
        self.assertEqual(set(report["verdicts"]), set(lane.REQUIRED_VERDICTS))
        self.assertEqual(approval["files"], lane.candidate_files(self.candidate))
        self.assertTrue(all(v == "PASS" for v in approval["verdicts"].values()))
        self.assertEqual((approval["confirmedBlockers"], approval["validatorErrors"]), (0, 0))

    def test_a_candidate_edited_after_the_freeze_fails(self):
        (self.candidate / "champion-build-feed.json").write_text('{"feed": "edited"}', encoding="utf-8")
        verdict, report, approval = self.run_it()
        self.assertEqual(verdict, "FAIL")
        self.assertIsNone(approval)
        self.assertIn("candidate/champion-build-feed.json", report["reasons"][0])

    def test_a_blocker_both_reviewers_raise_is_confirmed(self):
        d = self.frozen["digest"]
        verdict, report, approval = self.run_it(review("astraHigh", d, "FAIL", {"A1": ["Q9"]}),
                                                review("herdr", d, "FAIL", {"B7": ["Q9", "H8"]}))
        self.assertEqual(verdict, "FAIL")
        self.assertIsNone(approval)
        self.assertEqual(report["agreed"]["Q9"], "blocker")
        self.assertEqual(report["confirmedBlockers"][0]["refs"], ["Q9"])
        # H8 is Herdr's alone: that blocker still needs its own reproduction
        self.assertEqual([(e["reviewer"], e["id"]) for e in report["unresolved"]], [("herdr", "B7")])

    def test_a_blocker_one_reviewer_raises_stays_open_without_a_reproduction(self):
        d = self.frozen["digest"]
        verdict, report, approval = self.run_it(herdr=review("herdr", d, "FAIL", {"B1": ["H10"]}))
        self.assertEqual(verdict, "NEEDS_REVIEW")
        self.assertIsNone(approval)
        self.assertEqual([(e["ref"], e["status"], e["other"]) for e in report["herdrOnly"]], [("H10", "blocker", None)])
        self.assertIn("herdr:B1 is not mechanically resolved", report["reasons"])
        self.assertEqual(report["herdrOnly"][0]["disposition"], "unresolved")

    def test_a_reproduced_single_reviewer_blocker_is_confirmed(self):
        d = self.frozen["digest"]
        repro = {"herdr:B1": {"command": "grep -rn winRate src/app", "result": "confirmed", "evidence": "src/app/x.tsx:9"}}
        verdict, report, _ = self.run_it(herdr=review("herdr", d, "FAIL", {"B1": ["Q13"]}), reproductions=repro)
        self.assertEqual(verdict, "FAIL")
        self.assertEqual(report["confirmedBlockers"][0]["how"], "mechanical reproduction")
        self.assertEqual(report["contradictions"], [{"ref": "Q13", "astraHigh": "ok", "herdr": "blocker"}])

    def test_a_refuted_blocker_never_turns_the_reviewers_fail_into_a_pass(self):
        d = self.frozen["digest"]
        repro = {"herdr:B1": {"command": "python3 check.py", "result": "rejected", "evidence": "0 rows"}}
        verdict, report, approval = self.run_it(herdr=review("herdr", d, "FAIL", {"B1": ["Q13"]}), reproductions=repro)
        self.assertEqual(verdict, "NEEDS_REVIEW")
        self.assertIsNone(approval)
        self.assertEqual(len(report["rejected"]), 1)
        self.assertEqual(report["herdrOnly"][0]["disposition"], "rejected")
        self.assertIn("herdr is FAIL", report["reasons"])

    def test_a_residual_or_evidence_free_reproduction_resolves_nothing(self):
        d = self.frozen["digest"]
        for repro in ({"command": "python3 check.py", "result": "residual", "evidence": "cannot tell"},
                      {"command": "python3 check.py", "result": "confirmed"}):
            verdict, report, approval = self.run_it(herdr=review("herdr", d, "FAIL", {"B1": ["Q13"]}),
                                                    reproductions={"herdr:B1": repro})
            self.assertEqual(verdict, "NEEDS_REVIEW")
            self.assertIsNone(approval)
            self.assertEqual(report["confirmedBlockers"], [])
            self.assertIn("herdr:B1 is not mechanically resolved", report["reasons"])

    def test_reviewer_only_risks_are_residual(self):
        d = self.frozen["digest"]
        verdict, report, _ = self.run_it(astra=review("astraHigh", d, "PASS", risks=("Q16",)))
        self.assertEqual(verdict, "PASS")
        self.assertEqual(report["astraOnly"], [{"ref": "Q16", "status": "risk", "other": "ok", "disposition": "residual"}])

    def test_a_review_of_another_bundle_is_not_counted(self):
        verdict, report, _ = self.run_it(astra=review("astraHigh", "0" * 64))
        self.assertEqual(verdict, "NEEDS_REVIEW")
        self.assertIn("not the frozen", report["reasons"][0])

    def test_incomplete_or_inconsistent_reviews_are_not_counted(self):
        d = self.frozen["digest"]
        text = review("herdr", d)
        block = json.loads(text.split("```json\n")[1].split("\n```")[0])
        del block["answers"]["H3"]
        incomplete = text.split("```json")[0] + "```json\n" + json.dumps(block) + "\n```\n"
        for bad, why in ((incomplete, "unanswered ['H3']"),
                         (review("herdr", d, "PASS", {"B1": ["Q2"]}), "PASS with blockers"),
                         (review("herdr", d, "FAIL"), "FAIL names no blocker"),
                         (review("herdr", d, "PASS", line="FAIL"), "do not match"),
                         ("VERDICT: PASS\nno block", "no ```json block")):
            verdict, report, approval = self.run_it(herdr=bad)
            self.assertEqual(verdict, "NEEDS_REVIEW", why)
            self.assertIsNone(approval)
            self.assertTrue(any(why in r for r in report["reasons"]), (why, report["reasons"]))

    def test_herdr_must_be_blind_to_astra(self):
        for prompt, why in (("Astra High found no blocker; now review.", "names Astra"),
                            (None, "not recorded")):
            verdict, report, approval = self.run_it(prompt=prompt)
            self.assertEqual(verdict, "FAIL")
            self.assertFalse(report["herdrBlind"])
            self.assertTrue(any(why in r for r in report["reasons"]), report["reasons"])

    def test_the_final_gate_reads_the_verifiers_evidence(self):
        evidence = json.loads(json.dumps(PASS_EVIDENCE))
        evidence["checks"]["semantics"]["semanticsStatus"] = "global-copy"
        evidence["checks"]["feed-validator"]["errors"] = ["an error"]
        self.write_evidence(evidence)
        self.frozen = rec.freeze(self.bundle, self.candidate, self.archive)
        verdict, report, approval = self.run_it()
        self.assertEqual(verdict, "FAIL")
        self.assertEqual([k for k, ok in report["finalGate"].items() if not ok],
                         ["0 validator errors", "semantics champion-specific"])
        self.assertEqual(report["validatorErrors"], 1)

    def test_main_writes_the_approval_only_on_pass(self):
        freeze_file, out = self.dir / "freeze.json", self.dir / "out"
        self.assertEqual(rec.main(["freeze", "--bundle", str(self.bundle), "--candidate", str(self.candidate),
                                   "--archive", str(self.archive), "--out", str(freeze_file)]), 0)
        d = json.loads(freeze_file.read_text(encoding="utf-8"))["digest"]
        files = {}
        for name, text in (("astra", review("astraHigh", d)), ("herdr", review("herdr", d)),
                           ("prompt", HERDR_PROMPT), ("bad", review("herdr", d, "NEEDS_REVIEW", risks=("Q18",)))):
            files[name] = self.dir / f"{name}.md"
            files[name].write_text(text, encoding="utf-8")
        args = ["reconcile", "--bundle", str(self.bundle), "--candidate", str(self.candidate), "--archive",
                str(self.archive), "--freeze", str(freeze_file), "--astra", str(files["astra"]),
                "--herdr-prompt", str(files["prompt"]), "--out", str(out)]
        self.assertEqual(rec.main(args + ["--herdr", str(files["bad"])]), 2)
        self.assertFalse((out / "approval.json").exists())
        self.assertEqual(rec.main(args + ["--herdr", str(files["herdr"])]), 0)
        approval = json.loads((out / "approval.json").read_text(encoding="utf-8"))
        self.assertEqual(approval["files"], lane.candidate_files(self.candidate))


if __name__ == "__main__":
    unittest.main()
