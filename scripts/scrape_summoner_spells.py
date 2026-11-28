"""
wasfun.lol — summoner spells from CommunityDragon
====================================================
The statistics provider names a champion's summoner spell pairs by Riot spell
key (4 = Flash). This writes the spell catalog the champion pages resolve them
with: name in every site language and the icon, from CommunityDragon's
summoner-spells.json (the same game data as step 8, one file per locale).

Usage:
    python3 scripts/scrape_summoner_spells.py

Output:
    data/internal/summoner-spells.json  — {"spells": [{id, name, name_<suffix>, …, icon, gameModes}]}

A locale that fails to load keeps its names from the previous file (a spell the
previous file lacks has no name in it, and pages fall back to English); an English list that fails to load or reads empty exits 1 and keeps the
previous file.
"""

from __future__ import annotations

import json
import sys
from datetime import datetime, timezone

from data_paths import INTERNAL_DATA_DIR
from locale_registry import LOCALIZED
from scrape_community_dragon import cdn_url, fetch_json

CDRAGON_GLOBAL = "https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/"
# CommunityDragon locale folder → our name field (en is `name`), every site language
LOCALES = {row["cdragon"]: f"name_{row['suffix']}" for row in LOCALIZED}
OUT = INTERNAL_DATA_DIR / "summoner-spells.json"


def spells_url(locale: str) -> str:
    return f"{CDRAGON_GLOBAL}{locale}/v1/summoner-spells.json"


def build_catalog(english: object, localized: dict[str, object], previous: object = None) -> list[dict]:
    """CommunityDragon rows → catalog rows, by Riot spell key. Rows without a positive
    id or a name are skipped; a locale's row only adds its name. A locale that did not
    load this run takes its names from `previous` (the last file's spells)."""
    if not isinstance(english, list):
        raise ValueError("summoner-spells.json: not a list")
    names = {
        field: {str(r.get("id")): r.get("name") for r in rows if isinstance(r, dict) and r.get("name")}
        for field, rows in ((LOCALES[loc], rows) for loc, rows in localized.items() if isinstance(rows, list))
    }
    failed = [field for loc, field in LOCALES.items() if field not in names]
    before = {str(r.get("id")): r for r in previous or [] if isinstance(r, dict)}
    for field in failed:
        kept = {sid: r[field] for sid, r in before.items() if isinstance(r.get(field), str) and r[field]}
        if kept:
            names[field] = kept
    out = []
    for row in english:
        if not isinstance(row, dict) or not isinstance(row.get("id"), int) or row["id"] <= 0 or not row.get("name"):
            continue
        sid = str(row["id"])
        spell = {"id": sid, "name": row["name"]}
        for field in LOCALES.values():
            if names.get(field, {}).get(sid):
                spell[field] = names[field][sid]
        if row.get("iconPath"):
            spell["icon"] = cdn_url(row["iconPath"])
        spell["gameModes"] = [m for m in row.get("gameModes") or [] if isinstance(m, str)]
        out.append(spell)
    return sorted(out, key=lambda s: int(s["id"]))


def main() -> int:
    try:
        english = fetch_json(spells_url("default"))
    except Exception as exc:  # network or JSON: keep the previous catalog
        print(f"summoner spells: English list failed ({exc}); previous catalog kept", file=sys.stderr)
        return 1
    localized: dict[str, object] = {}
    for loc in LOCALES:
        try:
            localized[loc] = fetch_json(spells_url(loc))
        except Exception as exc:
            print(f"summoner spells: {loc} failed ({exc}); its previous names kept", file=sys.stderr)
    try:
        previous = json.loads(OUT.read_text(encoding="utf-8")).get("spells")
    except (OSError, ValueError, AttributeError):
        previous = None
    spells = build_catalog(english, localized, previous)
    if not spells:
        print("summoner spells: the English list read empty; previous catalog kept", file=sys.stderr)
        return 1
    OUT.write_text(json.dumps({"scraped_at": datetime.now(timezone.utc).isoformat(), "spells": spells},
                              ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"summoner spells: {len(spells)} written ({', '.join(sorted(localized))} localized)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
