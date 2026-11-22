#!/usr/bin/env python3
"""Check a short's citations, patch freshness, numeric lines and voice offline."""
from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import date
from pathlib import Path

from patch_version import parse_patch

ROOT = Path(__file__).resolve().parent.parent
CITATION = re.compile(r"\[\[c:([A-Za-z0-9_-]+)\]\]")
HANZI_NUMBER = re.compile(r"([零〇一二兩三四五六七八九十百千萬億]+)(?:秒|招|次|層|倍|級|點|趴|成|個|單位|分鐘|%)")
# riot_game_data: Riot's own client text and game files (tooltips in public/data, CommunityDragon bins)
# wasfun_product: what wasfun.app does, from the site's own overlay page copy (messages/*.json)
KINDS = {"pbe_build", "riot_notes", "riot_game_data", "aramkit", "creator_video", "wiki", "owner_in_game",
         "wasfun_product"}


def validate_ledger(rows: object) -> dict[str, dict]:
    if not isinstance(rows, list):
        raise ValueError("ledger must be a list of claims")
    claims = {}
    for row in rows:
        if not isinstance(row, dict):
            raise ValueError("claim must be an object")
        for key in ("id", "text", "source_kind", "source_ref", "checked_at", "patch"):
            if not isinstance(row.get(key), str) or not row[key].strip():
                raise ValueError(f"claim needs a nonempty {key}")
        if not re.fullmatch(r"[A-Za-z0-9_-]+", row["id"]) or row["id"] in claims:
            raise ValueError(f"invalid or duplicate claim id: {row['id']}")
        if row["source_kind"] not in KINDS:
            raise ValueError(f"unsupported source_kind: {row['source_kind']}")
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", row["checked_at"], re.ASCII):
            raise ValueError("checked_at must be YYYY-MM-DD")
        date.fromisoformat(row["checked_at"])
        parse_patch(row["patch"])
        claims[row["id"]] = row
    return claims


def load_banned(path: Path) -> list[str]:
    text = path.read_text(encoding="utf-8")
    match = re.search(r"<!-- banned-phrases:start -->\n(.*?)\n<!-- banned-phrases:end -->", text, re.S)
    if not match:
        raise ValueError("voice file is missing its banned-phrases block")
    lines = match[1].splitlines()
    if not lines or any(not line.startswith("- ") or not line[2:].strip() for line in lines):
        raise ValueError("banned phrases must be nonempty Markdown bullets")
    return [line[2:].casefold() for line in lines]


def check_script(text: str, claims: dict[str, dict], current: str, banned: list[str]) -> list[str]:
    current_patch = parse_patch(current)
    errors = []
    for number, line in enumerate(text.splitlines(), 1):
        ids = CITATION.findall(line)
        prose = CITATION.sub("", line)
        if "[[c:" in prose:
            errors.append(f"line {number}: malformed citation")
        for claim_id in ids:
            if claim_id not in claims:
                errors.append(f"line {number}: unknown claim {claim_id}")
            elif parse_patch(claims[claim_id]["patch"]) < current_patch:
                errors.append(f"line {number}: stale claim {claim_id} ({claims[claim_id]['patch']} < {current})")
        if any(char.isdigit() for char in line) and not ids:
            errors.append(f"line {number}: digit without a claim citation")
        if not ids and ("百分之" in line or any(match[1] != "一" for match in HANZI_NUMBER.finditer(line))):
            errors.append(f"line {number}: hanzi number without a claim citation")
        for phrase in banned:
            if phrase.casefold() in line.casefold():
                errors.append(f"line {number}: banned phrase {phrase!r}")
    return errors


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["check"])
    parser.add_argument("script", type=Path)
    args = parser.parse_args()
    try:
        claims = validate_ledger(json.loads((ROOT / "data/shorts/ledger.json").read_text(encoding="utf-8")))
        status = json.loads((ROOT / "public/data/pipeline-status.json").read_text(encoding="utf-8"))
        errors = check_script(args.script.read_text(encoding="utf-8"), claims, status["structural"]["patch"],
                              load_banned(ROOT / "docs/shorts/voice.zh-TW.md"))
    except (OSError, ValueError, KeyError, TypeError) as exc:
        print(f"shorts ledger: {exc}", file=sys.stderr)
        return 1
    if errors:
        print("\n".join(errors), file=sys.stderr)
        return 1
    print(f"OK: {args.script}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
