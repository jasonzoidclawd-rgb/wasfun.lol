#!/usr/bin/env python3
"""The data-staleness incident lifecycle, run through the workflows' own steps.

Each test executes a workflow step's real ``run:`` script with ``bash -e``, as
GitHub does, against a fake ``gh`` that keeps issues in a JSON file. The fake
returns every issue whatever the query asks for, so only the reporting code's
own filtering keeps unrelated issues safe; every step run checks that they
are untouched.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
WORKFLOWS = ROOT / ".github" / "workflows"
LABEL = "data-staleness"
FAILED = "Data update workflow failed — data may be going stale"
REPORT = ("update-data.yml", "Report freshness and manage staleness issue")
NOTIFY = ("update-data.yml", "Notify on failure")
CHECK = ("freshness-check.yml", "Compare published and upstream patches")

FAKE_GH = """
import json, os, sys

path = os.environ["FAKE_GH_DB"]
with open(path, encoding="utf-8") as f:
    db = json.load(f)
args = sys.argv[1:]
db["calls"].append(args)


def value(flag):
    return args[args.index(flag) + 1] if flag in args else None


def issue(number):
    return next(i for i in db["issues"] if i["number"] == int(number))


if args[0] == "api":
    fields = ("number", "title", "state", "labels", "pull_request")
    print(json.dumps([[{k: i[k] for k in fields if k in i} for i in db["issues"]]]))
elif args[:2] == ["issue", "create"]:
    if value("--label") not in db["labels"]:
        sys.exit("could not add label: not found")
    db["issues"].append({
        "number": max(i["number"] for i in db["issues"]) + 1, "title": value("--title"),
        "state": "open", "labels": [{"name": value("--label")}], "body": value("--body"), "comments": [],
    })
elif args[:2] == ["issue", "comment"]:
    issue(args[2])["comments"].append(value("--body"))
elif args[:2] == ["issue", "edit"]:
    issue(args[2])["title"] = value("--title")
elif args[:2] == ["issue", "close"]:
    closed = issue(args[2])
    closed.update(state="closed", state_reason=value("--reason") or "completed")
    closed["comments"].append(value("--comment"))
elif args[:2] == ["label", "create"]:
    if args[2] in db["labels"]:
        sys.exit("label already exists")
    db["labels"].append(args[2])
elif args[:2] != ["workflow", "run"]:
    sys.exit(f"fake gh does not support: {args}")

with open(path, "w", encoding="utf-8") as f:
    json.dump(db, f)
"""

FAKE_CHECKER = """
import os, sys
print(os.environ["FAKE_FRESHNESS"])
sys.exit(int(os.environ["FAKE_FRESHNESS_EXIT"]))
"""

EXIT_CODES = {"structural_stale": 2, "statistics_stale": 3, "unknown": 1}

UNRELATED = [
    {"number": 12, "title": "Tier list tooltip overlaps", "state": "open", "labels": [{"name": "bug"}]},
    {"number": 30, "title": "Structural data is stale", "state": "closed", "labels": [{"name": LABEL}]},
    {"number": 79, "title": "Draft ingest", "state": "open", "labels": [{"name": LABEL}], "pull_request": {}},
    {"number": 83, "title": "Statistics data is stale", "state": "open", "labels": []},
]


def step(workflow: str, name: str) -> dict:
    """A step's keys, with its ``run: |`` script under ``run``."""
    lines = (WORKFLOWS / workflow).read_text(encoding="utf-8").splitlines()
    keys: dict = {}
    script = None
    for line in lines[lines.index(f"      - name: {name}") + 1 :]:
        if script is not None and (not line.strip() or line.startswith(" " * 10)):
            script.append(line[10:])
            continue
        if not line.startswith(" " * 8):
            break
        key, _, value = line.strip().partition(":")
        keys[key] = value.strip()
        script = [] if key == "run" and value.strip() == "|" else None
        if script is not None:
            keys["run"] = script
    keys["run"] = "\n".join(keys["run"]) + "\n"
    return keys


def freshness(status: str) -> dict:
    return {
        "status": status,
        "healthy": status not in EXIT_CODES,
        "published_patch": "26.19",
        "upstream_patch": "26.19",
        "structural": {"published_patch": "26.19", "upstream_patch": "26.19"},
        "statistics": {"published_patch": "26.19", "upstream_patch": "26.19", "patch_lag": 0, "observation_age_hours": 87.4},
    }


class DataStalenessLifecycleTests(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.tmp)
        (self.tmp / "bin").mkdir()
        (self.tmp / "work" / "scripts").mkdir(parents=True)
        for name, source in (("gh", f"#!{sys.executable}\n{FAKE_GH}"), ("python3", f'#!/bin/sh\nexec "{sys.executable}" "$@"\n')):
            (self.tmp / "bin" / name).write_text(source, encoding="utf-8")
            (self.tmp / "bin" / name).chmod(0o755)
        (self.tmp / "work" / "scripts" / "check_data_freshness.py").write_text(FAKE_CHECKER, encoding="utf-8")
        shutil.copy(ROOT / "scripts" / "data_staleness_issue.py", self.tmp / "work" / "scripts")
        self.db = self.tmp / "gh.json"
        self.save({"labels": [LABEL, "bug"], "calls": [], "issues": [dict(i, comments=[]) for i in UNRELATED]})

    def load(self) -> dict:
        return json.loads(self.db.read_text(encoding="utf-8"))

    def save(self, db: dict) -> None:
        self.db.write_text(json.dumps(db), encoding="utf-8")

    def add_incident(self, number: int, title: str) -> None:
        db = self.load()
        db["issues"].append({"number": number, "title": title, "state": "open", "labels": [{"name": LABEL}], "body": "", "comments": []})
        self.save(db)

    def run_step(self, workflow_step, status=None, job_status="success", checker_output=None):
        workflow, name = workflow_step
        script = self.tmp / "step.sh"
        script.write_text(step(workflow, name)["run"], encoding="utf-8")
        outputs = self.tmp / "github_output"
        outputs.write_text("", encoding="utf-8")
        env = dict(
            os.environ,
            PATH=f"{self.tmp / 'bin'}{os.pathsep}{os.environ['PATH']}",
            FAKE_GH_DB=str(self.db),
            FAKE_FRESHNESS=checker_output or json.dumps(freshness(status or "statistics_source_current")),
            FAKE_FRESHNESS_EXIT=str(1 if checker_output else EXIT_CODES.get(status, 0)),
            GH_TOKEN="test",
            GITHUB_OUTPUT=str(outputs),
            JOB_STATUS=job_status,
            RUN_URL="https://github.test/runs/1",
        )
        result = subprocess.run(
            ["bash", "-e", str(script)], cwd=self.tmp / "work", env=env, capture_output=True, text=True
        )
        self.assert_unrelated_untouched()
        result.outputs = outputs.read_text(encoding="utf-8")
        return result

    def report(self, status, job_status="success"):
        return self.run_step(REPORT, status, job_status)

    def check(self, status):
        return self.run_step(CHECK, status)

    def issue(self, number: int) -> dict:
        return next(i for i in self.load()["issues"] if i["number"] == number)

    def incidents(self, state="open") -> list[dict]:
        unrelated = {i["number"] for i in UNRELATED}
        return [i for i in self.load()["issues"] if i["number"] not in unrelated and i["state"] == state]

    def reports(self, incident: dict) -> list[str]:
        return [incident["body"], *incident["comments"]]

    def assert_unrelated_untouched(self):
        for before in UNRELATED:
            self.assertEqual(self.issue(before["number"]), dict(before, comments=[]))

    def test_healthy_recovery_closes_every_open_incident(self):
        self.add_incident(80, "Statistics data is stale (statistics 26.19 vs 26.19)")
        self.add_incident(81, FAILED)

        result = self.report("statistics_source_current")

        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.incidents(), [])
        for number in (80, 81):
            self.assertTrue(self.issue(number)["comments"][-1].startswith("Recovered: statistics_source_current"))
        self.assertEqual([i["number"] for i in self.incidents("closed")], [80, 81])

    def test_freshness_check_recovery_closes_every_freshness_incident(self):
        self.add_incident(80, "Statistics data is stale")
        self.add_incident(84, "Structural data is stale")

        result = self.check("statistics_recently_behind")

        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.incidents(), [])
        for number in (80, 84):
            self.assertTrue(self.issue(number)["comments"][-1].startswith("Freshness check recovered"))

    def test_repeated_unhealthy_runs_keep_one_incident(self):
        self.add_incident(80, "Statistics data is stale (statistics 26.19 vs 26.19)")
        self.add_incident(81, FAILED)

        for _ in range(3):
            self.assertEqual(self.report("statistics_stale").returncode, 3)
        self.check("statistics_stale")

        [incident] = self.incidents()
        self.assertEqual(incident["number"], 80)
        self.assertEqual(incident["title"], "Statistics data is stale")
        self.assertEqual(len(incident["comments"]), 4)
        duplicate = self.issue(81)
        self.assertEqual((duplicate["state"], duplicate["state_reason"]), ("closed", "not planned"))
        self.assertEqual(duplicate["comments"], ["Duplicate of #80, which tracks this incident from now on."])

    def test_repeated_failed_runs_reuse_one_incident(self):
        # Whatever the data looks like, a failed run is not a recovery: closing
        # and reopening on every run would file a new issue each time.
        for status in ("statistics_stale", "statistics_source_current", "unknown"):
            self.assertIn("reported=true", self.report(status, job_status="failure").outputs)
        self.assertEqual(self.run_step(NOTIFY, job_status="failure").returncode, 0)

        [incident] = self.incidents()
        self.assertEqual(incident["title"], FAILED)
        self.assertEqual(len(self.reports(incident)), 4)
        self.assertTrue(all(report.startswith("WORKFLOW_FAILED") for report in self.reports(incident)))
        self.assertEqual(self.incidents("closed"), [])

    def test_a_stale_run_is_reported_once_not_also_as_a_failed_run(self):
        result = self.report("statistics_stale")

        self.assertEqual(result.returncode, 3, "an unhealthy run still fails")
        self.assertIn("reported=true", result.outputs)
        self.assertEqual(step(*REPORT)["id"], "freshness")
        self.assertEqual(step(*NOTIFY)["if"], "failure() && steps.freshness.outputs.reported != 'true'")
        [incident] = self.incidents()
        self.assertEqual(incident["title"], "Statistics data is stale")
        self.assertEqual(len(self.reports(incident)), 1)
        self.assertTrue(incident["body"].startswith("STATISTICS_STALE"))

    def test_a_run_that_cannot_report_freshness_still_reports_the_failure(self):
        result = self.run_step(REPORT, checker_output="Traceback (most recent call last):")

        self.assertNotEqual(result.returncode, 0)
        self.assertNotIn("reported=true", result.outputs)
        self.assertEqual(self.run_step(NOTIFY, job_status="failure").returncode, 0)
        [incident] = self.incidents()
        self.assertEqual(incident["title"], FAILED)
        self.assertIn("could not report freshness", incident["body"])

    def test_state_transitions_stay_visible_on_one_incident(self):
        self.report("statistics_stale")
        [incident] = self.incidents()
        self.assertEqual(incident["title"], "Statistics data is stale")

        self.report("statistics_stale", job_status="failure")
        incident = self.issue(incident["number"])
        self.assertEqual(incident["title"], FAILED)
        self.assertTrue(incident["comments"][-1].startswith(f"State changed from “Statistics data is stale” to “{FAILED}”."))
        self.assertIn("WORKFLOW_FAILED", incident["comments"][-1])
        self.assertIn("Freshness: statistics_stale", incident["comments"][-1])

        self.report("structural_stale")
        incident = self.issue(incident["number"])
        self.assertEqual(incident["title"], "Structural data is stale")
        self.assertTrue(incident["comments"][-1].startswith(f"State changed from “{FAILED}” to “Structural data is stale”."))
        self.assertIn("STRUCTURAL_STALE", incident["comments"][-1])

        self.report("statistics_source_current")
        self.assertEqual(self.issue(incident["number"])["state"], "closed")
        self.assertEqual(len(self.incidents("closed")), 1, "one incident carried every state")

    def test_a_freshness_check_leaves_a_failed_run_to_the_update_run(self):
        self.add_incident(81, FAILED)

        self.check("statistics_recently_behind")
        self.assertEqual(self.issue(81)["state"], "open", "fresh data does not mean the update run works")

        self.check("statistics_stale")
        self.assertEqual(self.issue(81)["title"], FAILED)
        self.assertTrue(self.issue(81)["comments"][-1].startswith("statistics_stale:"))
        self.assertIn(["workflow", "run", "Update Data"], self.load()["calls"])

        self.report("statistics_source_current")
        self.assertEqual(self.issue(81)["state"], "closed")

    def test_a_cancelled_run_cannot_close_a_failed_run_incident(self):
        self.add_incident(81, FAILED)

        self.report("statistics_source_current", job_status="cancelled")

        self.assertEqual(self.issue(81)["state"], "open")

    def test_incidents_are_listed_by_label_and_state_not_through_search(self):
        self.report("statistics_stale")

        [listing] = [call for call in self.load()["calls"] if call[0] == "api"]
        self.assertIn("repos/{owner}/{repo}/issues", listing)
        self.assertIn(f"labels={LABEL}", listing)
        self.assertIn("state=open", listing)
        self.assertIn("--paginate", listing)

    def test_workflows_report_only_through_the_script(self):
        for path in sorted(WORKFLOWS.glob("*.y*ml")):
            self.assertNotIn(LABEL, path.read_text(encoding="utf-8"), f"{path.name} manages {LABEL} issues itself")
        for workflow_step in (REPORT, NOTIFY, CHECK):
            self.assertIn("python3 scripts/data_staleness_issue.py", step(*workflow_step)["run"])


if __name__ == "__main__":
    unittest.main()
