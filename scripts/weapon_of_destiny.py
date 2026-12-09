#!/usr/bin/env python3
"""Weapon of Destiny's upgrade constants, from Riot's own augment values.

Writes `public/data/weapon-of-destiny.json` from the live CommunityDragon
augment snapshot (data/internal, written by cdragon_patch_pipeline.py). The
augment's values in Riot's kiwi data are a gold amount per takedown
(`GoldValue`, 200 in 26.23), a baseline gold amount (`BaselineGoldAmp`, 1000)
and, for each stat the augment can raise, how much of it the baseline buys
(`UpgradeAD` 30 = 30 Attack Damage per 1000 gold). The augment page turns them
into what one takedown adds to each item (src/lib/augments/weapon-of-destiny.ts).

Only Riot's numbers are copied, never filled in: an augment or value that is
missing is written as a `gap` and the page shows no table.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any

from data_paths import INTERNAL_DATA_DIR

ROOT = Path(__file__).resolve().parent.parent
AUGMENT_ID = "WeaponOfDestiny"


def constants(snapshot: dict[str, Any]) -> dict[str, Any]:
    """The public file for one augment snapshot (a gap when Riot's values are missing)."""
    version = str(snapshot.get("source_version") or "")
    out: dict[str, Any] = {
        "patch": snapshot.get("source_patch_label"),
        "gameVersion": version.split("+", 1)[0] or None,
    }
    entity = next((e for e in snapshot.get("entities") or [] if e.get("id") == AUGMENT_ID), None)
    if entity is None:
        return {**out, "gap": f"no {AUGMENT_ID} in the augment snapshot"}
    values = (entity.get("fields") or {}).get("values") or {}
    gold, baseline = values.get("GoldValue"), values.get("BaselineGoldAmp")
    upgrades = {k: v for k, v in sorted(values.items()) if re.fullmatch(r"Upgrade[A-Za-z]+", k)}
    missing = [name for name, v in (("GoldValue", gold), ("BaselineGoldAmp", baseline)) if not isinstance(v, (int, float)) or v <= 0]
    if missing or not upgrades:
        return {**out, "gap": "missing " + ", ".join(missing or ["Upgrade* values"])}
    bad = [k for k, v in upgrades.items() if not isinstance(v, (int, float)) or v <= 0]
    if bad:
        return {**out, "gap": "not a positive number: " + ", ".join(bad)}
    return {**out, "goldValue": gold, "baselineGold": baseline, "upgrades": upgrades}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n", 1)[0])
    parser.add_argument("--snapshot", type=Path, default=INTERNAL_DATA_DIR / "cdragon-augment-latest.json")
    parser.add_argument("--out", type=Path, default=ROOT / "public" / "data" / "weapon-of-destiny.json")
    args = parser.parse_args(argv)
    data = constants(json.loads(args.snapshot.read_text("utf-8")))
    args.out.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", "utf-8")
    print(f"weapon-of-destiny: {data.get('gap') or str(len(data['upgrades'])) + ' upgrade values'} ({data.get('patch')})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
