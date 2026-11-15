#!/usr/bin/env python3
"""Print an augment's or a champion's spell numbers with their names, for computing claims.

    python3 scripts/cdragon_formulas.py augment no-mana-no-problem
    python3 scripts/cdragon_formulas.py champion ryze [--slot P]

CommunityDragon prints a bin field whose name it does not know as `{8e5ab46a}`:
the 32-bit FNV-1a hash of the lower-cased name. The name usually appears
elsewhere (the augment's tooltip `@Calc_ManaToAP@`, a formula's
`mDataValue` reference, a champion's ability text), so hashing every such
token gives most names back (2026-11-15: 44 of the 73 hashes in the 26.22
augment snapshot). An unmatched hash is left as it is.

Reads only data/internal and public/data; never the network.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any, Iterable

ROOT = Path(__file__).resolve().parent.parent
INTERNAL = ROOT / "data" / "internal"
HASH = re.compile(r"\{([0-9a-f]{8})\}")
TOKEN = re.compile(r"[A-Za-z_][A-Za-z0-9_]*")


def fnv1a(name: str) -> str:
    """The hash CommunityDragon prints for an unknown bin name."""
    value = 0x811C9DC5
    for byte in name.lower().encode("utf-8"):
        value = ((value ^ byte) * 0x01000193) & 0xFFFFFFFF
    return f"{value:08x}"


def tokens_of(*sources: Any) -> set[str]:
    """Every identifier-like word in strings, dict keys and values, recursively."""
    out: set[str] = set()

    def walk(value: Any) -> None:
        if isinstance(value, str):
            out.update(TOKEN.findall(value))
        elif isinstance(value, dict):
            for key, child in value.items():
                walk(str(key))
                walk(child)
        elif isinstance(value, list):
            for child in value:
                walk(child)

    for source in sources:
        walk(source)
    return out


def name_hashes(groups: dict[str, Any], candidates: Iterable[str]) -> dict[str, dict[str, Any]]:
    """Rename `{hash}` parts of keys in each group when a candidate hashes to them."""
    known = {fnv1a(token): token for token in candidates}

    def rename(key: str) -> str:
        return HASH.sub(lambda m: known.get(m.group(1), m.group(0)), key)

    def walk(value: Any) -> Any:
        if isinstance(value, dict):
            return {rename(str(key)): walk(child) for key, child in value.items()}
        if isinstance(value, list):
            return [walk(child) for child in value]
        return rename(value) if isinstance(value, str) else value   # a link to a hashed calculation

    return {group: walk(entries) for group, entries in groups.items()}


def _read(path: Path) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def augment(query: str) -> dict[str, Any]:
    snapshot = _read(INTERNAL / "cdragon-augment-latest.json") or {}
    q = query.lower()
    for row in snapshot.get("entities") or []:
        if q in (str(row.get("id", "")).lower(), str(row.get("slug", "")).lower()):
            fields = row.get("fields") or {}
            groups = {g: fields[g] for g in ("values", "formulas") if isinstance(fields.get(g), dict)}
            return {
                "id": row.get("id"),
                "slug": row.get("slug"),
                "patch": snapshot.get("source_patch_label"),
                "tooltip": fields.get("tooltip", ""),
                **name_hashes(groups, tokens_of(fields)),
            }
    raise SystemExit(f"no augment {query!r} in cdragon-augment-latest.json")


def _ability_text(champion_id: str, slug: str) -> Any:
    abilities = _read(ROOT / "public" / "data" / "abilities.json")
    profiles = abilities.get("profiles") if isinstance(abilities, dict) else None
    if isinstance(profiles, dict):
        return profiles.get(slug) or profiles.get(champion_id) or {}
    return {}


def champion(query: str, slot: str | None = None) -> dict[str, Any]:
    spells_file = _read(INTERNAL / "champion-spell-numbers.json")
    if not spells_file:
        raise SystemExit("data/internal/champion-spell-numbers.json is missing; it is written by the "
                         "CDragon lane (scripts/cdragon_patch_pipeline.py) on the next data run")
    snapshot = _read(INTERNAL / "cdragon-champion-latest.json") or {}
    q = query.lower().replace(" ", "")
    row = next((r for r in snapshot.get("entities") or []
                if q in (str(r.get("id", "")), str(r.get("slug", "")).lower().replace("-", ""),
                         str((r.get("names") or {}).get("en", "")).lower().replace(" ", ""))), None)
    if row is None:
        raise SystemExit(f"no champion {query!r} in cdragon-champion-latest.json")
    entry = (spells_file.get("champions") or {}).get(str(row["id"]))
    if not entry:
        raise SystemExit(f"no spell numbers for {row.get('slug')} (its bin was not read)")
    spells = entry.get("spells") or {}
    candidates = tokens_of(spells, _ability_text(str(row["id"]), str(row.get("slug", ""))))
    slots = entry.get("slots") or {}
    chosen = {slot: slots[slot]} if slot else slots
    out: dict[str, Any] = {"id": row["id"], "slug": row.get("slug"), "patch": spells_file.get("source_patch_label"),
                           "slots": slots, "spells": {}}
    names = [chosen[s] for s in chosen if chosen[s] in spells] if slot else list(spells)
    for name in names:
        out["spells"][name] = name_hashes(spells[name], candidates)
    return out


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="kind", required=True)
    a = sub.add_parser("augment")
    a.add_argument("query", help="augment slug or id")
    c = sub.add_parser("champion")
    c.add_argument("query", help="champion slug, name or id")
    c.add_argument("--slot", choices=list("PQWER"), help="only this ability (P = passive)")
    args = parser.parse_args(argv)
    result = augment(args.query) if args.kind == "augment" else champion(args.query, args.slot)
    json.dump(result, sys.stdout, ensure_ascii=False, indent=1)
    sys.stdout.write("\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
