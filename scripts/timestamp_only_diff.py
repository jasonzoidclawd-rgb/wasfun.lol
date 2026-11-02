#!/usr/bin/env python3
"""Exit 0 when the staged data change only moves observation timestamps.

The PBE preview poll (update-pbe-preview.yml) re-stamps `observed_at`,
`detected_at` and `last_seen_at` on every run even when nothing on the PBE
changed. Each such commit is a full Vercel production deploy, which empties
the on-demand page cache of every language not built at deploy time and adds
another copy of the build to deployment storage. 35 of these timestamp-only
deploys in 30 days helped pause the site on the Hobby plan on 2026-11-02.

The twice-daily full refresh still republishes the PBE file, so its
`observed_at` (the page's freshness line and the pipeline's 36 h baseline
check) keeps moving without these commits.

Usage: python3 scripts/timestamp_only_diff.py [path ...]
  exit 0  every staged change is a timestamp value (safe to skip publishing)
  exit 1  something else changed, or nothing is staged
"""

from __future__ import annotations

import re
import subprocess
import sys
from collections import Counter

TIMESTAMP_KEYS = ("observed_at", "detected_at", "last_seen_at")
_LINE = re.compile(r'^\s*"(?P<key>[A-Za-z_]+)"\s*:\s*(?:"[^"]*"|null)\s*,?\s*$')


def _masked(line: str) -> str | None:
    """The line with its timestamp value blanked, or None if it is not a timestamp line."""
    match = _LINE.match(line)
    if not match or match.group("key") not in TIMESTAMP_KEYS:
        return None
    return f'"{match.group("key")}":<ts>{"," if line.rstrip().endswith(",") else ""}'


def timestamp_only(diff_text: str) -> bool:
    """True when a unified diff (-U0) changes nothing but timestamp values, line for line."""
    removed: Counter[str] = Counter()
    added: Counter[str] = Counter()
    for line in diff_text.splitlines():
        if line.startswith(("---", "+++")) or not line[:1] in ("-", "+"):
            continue
        masked = _masked(line[1:])
        if masked is None:
            return False
        (removed if line[0] == "-" else added)[masked] += 1
    return bool(removed or added) and removed == added


def main(argv: list[str]) -> int:
    diff = subprocess.run(
        ["git", "diff", "--cached", "--no-color", "-U0", "--", *argv],
        check=True,
        capture_output=True,
        text=True,
    ).stdout
    return 0 if timestamp_only(diff) else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
