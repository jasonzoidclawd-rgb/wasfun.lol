#!/usr/bin/env python3
"""Date an augment by the patch whose live game files first carried it.

The snapshot diff (`cdragon_patch_pipeline.py`) only sees augments with a
`kiwi_` string-table token, so an augment admitted by the Mayhem pool alone
(26.23: Fortified, Mystic Guard, Steadfaster Presence, Slime Time) never gets an
"added" event, and Riot's notes do not always list new augments. This ledger
covers that: it remembers every augment id the live base catalog has carried
(`augment-first-seen.json`). An id that is new to the ledger is dated with the
live snapshot's patch; ids present when the ledger began carry no date (absent,
not guessed).

A date is written only when the game files and Riot's patch label name the same
patch (16.23 files, label 26.23). When CommunityDragon is ahead of Riot's notes
the new id is left out and picked up on a later run.
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path
from typing import Any

from data_paths import INTERNAL_DATA_DIR

LEDGER_FILE = "augment-first-seen.json"
LIVE_SOURCE = "https://raw.communitydragon.org/latest"
# Riot's patch label runs ten ahead of the client's major version (16.23 = 26.23).
LABEL_MAJOR_OFFSET = 10
_VERSION = re.compile(r"^(\d+)\.(\d+)\.")
_LABEL = re.compile(r"^(\d+)\.(\d+)$")


def _snapshot_patch(snapshot: Any) -> str | None:
    """The snapshot's patch label when its game files are that same patch, else None."""
    if not isinstance(snapshot, dict) or snapshot.get("branch") != "latest":
        return None
    version = _VERSION.match(str(snapshot.get("source_version") or ""))
    label = _LABEL.match(str(snapshot.get("source_patch_label") or ""))
    if not version or not label:
        return None
    if (int(version[1]) + LABEL_MAJOR_OFFSET, int(version[2])) != (int(label[1]), int(label[2])):
        return None
    return label[0]


def update_ledger(ledger: Any, catalog: Any, snapshot: Any) -> dict[str, Any] | None:
    """The ledger after reading this run's live base catalog; None when there is nothing to write."""
    known = ledger.get("augments") if isinstance(ledger, dict) else None
    augments: dict[str, str | None] = dict(known) if isinstance(known, dict) else {}
    result = {"schemaVersion": 1, "augments": augments}
    patch = _snapshot_patch(snapshot)
    rows = catalog.get("augments") if isinstance(catalog, dict) else None
    if patch is None or not isinstance(rows, list) or catalog.get("source") != LIVE_SOURCE:
        return result if isinstance(known, dict) else None
    first_run = not isinstance(known, dict)
    for row in rows:
        augment_id = str(row.get("augmentId") or "") if isinstance(row, dict) else ""
        if augment_id and augment_id not in augments:
            augments[augment_id] = None if first_run else patch
    result["augments"] = dict(sorted(augments.items()))
    return result


def first_seen_patches(internal_dir: Path) -> dict[str, str]:
    """{CommunityDragon id: patch} for the dated ledger rows."""
    path = internal_dir / LEDGER_FILE
    try:
        ledger = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    augments = ledger.get("augments") if isinstance(ledger, dict) else None
    return {
        str(augment_id): patch
        for augment_id, patch in (augments.items() if isinstance(augments, dict) else [])
        if isinstance(patch, str) and _LABEL.match(patch)
    }


def _read(path: Path) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def main() -> int:
    path = INTERNAL_DATA_DIR / LEDGER_FILE
    before = _read(path)
    after = update_ledger(
        before,
        _read(INTERNAL_DATA_DIR / "augment-base-catalog.json"),
        _read(INTERNAL_DATA_DIR / "cdragon-augment-latest.json"),
    )
    if after is None:
        print("  first seen: no live catalog and snapshot on one patch; nothing written")
        return 0
    old = before.get("augments") if isinstance(before, dict) and isinstance(before.get("augments"), dict) else {}
    new = sorted(i for i in after["augments"] if i not in old)
    dated = [f"{i}={after['augments'][i]}" for i in new if after["augments"][i]]
    print(f"  first seen: {len(after['augments'])} ids, {len(new)} new this run, dated: {dated}")
    if after != before:
        path.write_text(json.dumps(after, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
