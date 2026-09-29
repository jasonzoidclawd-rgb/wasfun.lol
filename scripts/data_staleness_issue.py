#!/usr/bin/env python3
"""Keep one open ``data-staleness`` incident and move it through its states.

update-data.yml and freshness-check.yml report through this script and never
call ``gh issue`` themselves. Every call leaves at most one open incident:

- The canonical incident is the lowest-numbered open issue with the label. A
  report comments on it, retitles it when the state changed, and closes every
  other open incident as a duplicate. An issue is created only when none is
  open.
- ``healthy`` closes every open incident. A ``--freshness-only`` caller cannot
  vouch for the update run itself, so it neither closes nor retitles an
  incident about a failed run.
- Issues are commented on, retitled or closed, never deleted, and nothing but
  an open issue carrying the label is touched.

Incidents are listed through the REST issues endpoint. ``gh issue list
--label`` queries the search index, which lags writes: one run opened #80 and,
two seconds later, did not find it and opened #81.
"""

from __future__ import annotations

import argparse
import json
import subprocess

LABEL = "data-staleness"
TITLES = {
    "structural_stale": "Structural data is stale",
    "statistics_stale": "Statistics data is stale",
    "unknown": "Data freshness is unknown",
    # The title failure notices have always used, so an incident opened before
    # this script still reads as a failed update run.
    "workflow_failed": "Data update workflow failed — data may be going stale",
}


def gh(*args: str) -> str:
    return subprocess.run(["gh", *args], check=True, stdout=subprocess.PIPE, text=True).stdout


def open_incidents() -> list[dict]:
    pages = json.loads(
        gh(
            "api", "--paginate", "--slurp", "-X", "GET", "repos/{owner}/{repo}/issues",
            "-f", f"labels={LABEL}", "-f", "state=open", "-f", "per_page=100",
        )
    )
    # The endpoint also returns pull requests, and the state and label are
    # rechecked so that nothing else is ever touched.
    incidents = [
        issue
        for page in pages
        for issue in page
        if "pull_request" not in issue
        and issue["state"] == "open"
        and any(label["name"] == LABEL for label in issue["labels"])
    ]
    return sorted(incidents, key=lambda issue: issue["number"])


def sync(state: str, body: str, freshness_only: bool) -> None:
    incidents = open_incidents()

    def vouches_for(issue: dict) -> bool:
        return not (freshness_only and issue["title"] == TITLES["workflow_failed"])

    if state == "healthy":
        for issue in incidents:
            if vouches_for(issue):
                gh("issue", "close", str(issue["number"]), "--comment", body)
        return

    title = TITLES[state]
    if not incidents:
        # `gh issue create --label` fails on a missing label; creating one that
        # already exists fails harmlessly.
        subprocess.run(
            ["gh", "label", "create", LABEL, "--color", "D93F0B", "--description", "Automated data freshness drift"],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        gh("issue", "create", "--title", title, "--label", LABEL, "--body", body)
        return

    canonical, *duplicates = incidents
    number = str(canonical["number"])
    if canonical["title"] != title and vouches_for(canonical):
        gh("issue", "edit", number, "--title", title)
        body = f"State changed from “{canonical['title']}” to “{title}”.\n\n{body}"
    gh("issue", "comment", number, "--body", body)
    for issue in duplicates:
        gh(
            "issue", "close", str(issue["number"]), "--reason", "not planned",
            "--comment", f"Duplicate of #{number}, which tracks this incident from now on.",
        )


def main() -> None:
    parser = argparse.ArgumentParser(description="Report the data pipeline's state on its data-staleness incident.")
    parser.add_argument("state", choices=["healthy", *TITLES])
    parser.add_argument("--body", required=True, help="the report: a comment, or the body of a new incident")
    parser.add_argument(
        "--freshness-only",
        action="store_true",
        help="the caller vouches for the data's freshness only, not for the update run",
    )
    args = parser.parse_args()
    sync(args.state, args.body, args.freshness_only)


if __name__ == "__main__":
    main()
