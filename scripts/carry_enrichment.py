#!/usr/bin/env python3
"""Put back the enrichment values steps 9 and 10 did not write again this run.

Step 8 rebuilds data/internal/abilities.json and items.json from CommunityDragon
without the fields the optional enrich lanes add: each ability's `stats` (step 9)
and each item's `wikiPassives` / `wikiNotes` (step 10). Those lanes fail per
champion or per item and carry on, so without this a partial outage published the
files with those values silently missing. update-data.sh copies both files before
step 8 and runs this after step 10: an ability (champion slug + key) or item (id)
that is missing a field takes it from the copy. A field is missing when the key is
absent: step 8 never writes it, and step 10 leaves it out for an item whose wiki page
it could not fetch (it writes [] only for items it did fetch or never tried); an
empty value an enrich lane wrote this run stands.
Fresh values always win; an entry the copy lacks stays a gap.

Usage: python3 scripts/carry_enrichment.py <folder holding the pre-step-8 copies>
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

from data_paths import INTERNAL_DATA_DIR

ITEM_FIELDS = ("wikiPassives", "wikiNotes")


def _read(path: Path) -> dict | None:
    try:
        doc = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return doc if isinstance(doc, dict) else None


def _carry_abilities(before: dict, now: dict) -> int:
    old = {(slug, a.get("key")): a["stats"]
           for slug, profile in (before.get("profiles") or {}).items()
           for a in (profile.get("abilities") or []) if isinstance(a, dict) and "stats" in a}
    carried = 0
    for slug, profile in (now.get("profiles") or {}).items():
        for ability in profile.get("abilities") or []:
            key = (slug, ability.get("key"))
            if "stats" not in ability and key in old:
                ability["stats"] = old[key]
                carried += 1
    return carried


def _carry_items(before: dict, now: dict) -> int:
    carried = 0
    for section in ("items", "mayhemExclusive"):
        # Mayhem-exclusive rows share an id, so the name is part of the key
        old = {(row.get("id"), row.get("name")): row for row in before.get(section) or [] if isinstance(row, dict)}
        for row in now.get(section) or []:
            prev = old.get((row.get("id"), row.get("name")))
            if not prev or any(f in row for f in ITEM_FIELDS):
                continue
            kept = {f: prev[f] for f in ITEM_FIELDS if f in prev}
            if kept:
                row.update(kept)
                carried += 1
    return carried


def carry(snapshot_dir: Path, data_dir: Path = INTERNAL_DATA_DIR) -> dict[str, int]:
    counts = {"ability_stats": 0, "item_wiki": 0}
    for name, key, fn in (("abilities.json", "ability_stats", _carry_abilities),
                          ("items.json", "item_wiki", _carry_items)):
        before, now = _read(snapshot_dir / name), _read(data_dir / name)
        if before is None or now is None:
            continue
        counts[key] = fn(before, now)
        if counts[key]:
            (data_dir / name).write_text(json.dumps(now, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return counts


def main() -> int:
    if len(sys.argv) != 2:
        print(__doc__, file=sys.stderr)
        return 2
    counts = carry(Path(sys.argv[1]))
    print(f"carried from before step 8: {counts['ability_stats']} ability stats, "
          f"{counts['item_wiki']} item wiki texts")
    return 0


if __name__ == "__main__":
    sys.exit(main())
