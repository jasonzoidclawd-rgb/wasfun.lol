#!/usr/bin/env python3
"""Mayhem Headliners (26.21+) as reference data, from Riot's own client strings.

One band "headlines" each Mayhem game and changes one rule. This step reads the
band names and rules from the client string tables in every site language and writes
`data/internal/headliners.json`. It quotes Riot's text only: no advice, no
statistics (owner decision "Reference now", 2026-10-19).

The live (`latest`) client is read first. Before the release that carries the
bands, only PBE has them: the file is then marked `channel: "pbe"` and the site
labels it a preview. Neither channel carrying the bands leaves the previous file
in place.

String table keys are stored hashed: `{%010x}` of xxh3_64(lower(name)) masked to
38 bits. CommunityDragon prints a readable name only for keys it has resolved, so
each key is looked up by name first and by its precomputed hash second.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

from data_paths import INTERNAL_DATA_DIR
from locale_registry import LOCALES as SITE_LOCALES
from riot_stringtable_hash import stringtable_key_hash

HEADLINERS_PATH = INTERNAL_DATA_DIR / "headliners.json"
CDRAGON_ROOT = "https://raw.communitydragon.org"
STRINGTABLE_PATH = "game/{locale}/data/menu/en_us/lol.stringtable.json"
# Site locale -> CommunityDragon locale, in the site's own locale spelling.
# Site locale code → CommunityDragon string-table locale, for every site language.
LOCALES = {row["code"]: row["cdragon"] for row in SITE_LOCALES}

# (band id, string-table prefix). Display order follows the client's own list.
BANDS = (
    ("kda", "Kiwi_GoH_KDA"),
    ("pentakill", "Kiwi_GoH_Pentakill"),
    ("heartsteel", "Kiwi_GoH_Heartsteel"),
    ("true-damage", "Kiwi_GoH_TrueDamage"),
    ("command-line", "Kiwi_GoH_CommandLine"),
    ("cafe-cuties", "Kiwi_GoH_CafeCuties"),
    ("space-groove", "Kiwi_GoH_Disco"),
    ("bee-band", "Kiwi_GoH_Bees"),
)
# Bands a later patch adds. Unlike BANDS they are optional: one is published
# only when the client carries its English title, rule and details, so a band
# still on PBE publishes nothing from the live table. Any other band whose
# readable `Kiwi_GoH_<Name>_Title` key the table carries is picked up the same way.
# 26.22 PBE (read 2026-10-28): Kiwi_GoH_Worlds_Title = "Superfans", "Extra
# Augment at Level 21!" (level cap 21, an extra augment at level 21).
# 26.23 live (read 2026-11-19): four more, every key hashed. Riot's notes call them
# Arcade, Debonair, La Ilusion and Maestro; the client titles are "Bit Rush",
# "Debonair Zed", "La Ilusión" and "Maestro Jhin".
LATER_BANDS = (
    ("superfans", "Kiwi_GoH_Worlds"),
    ("bit-rush", "Kiwi_GoH_Arcade"),
    ("debonair", "Kiwi_GoH_Debonair"),
    ("la-ilusion", "Kiwi_GoH_LaIlusion"),
    ("maestro", "Kiwi_GoH_Maestro"),
)
FIELDS = (("title", "_Title"), ("rule", "_Short_Desc"), ("details", "_Long_Desc"))
_BAND_TITLE_KEY = re.compile(r"^(kiwi_goh_[a-z0-9]+)_title$", re.IGNORECASE)
TRACKS = (1, 2, 3, 4, 5)
TRACK_REWARDS = (1, 2, 3)
INTRO_KEY = "{17fe9a3513}"

# Precomputed hash ids for the names above (formula in the module docstring),
# read from the 26.21 PBE string tables on 2026-10-19.
KEY_HASHES: dict[str, str] = {
    "Kiwi_26S3_LCU_Progression_B1_AugmentReward1_Desc": "{13f56881be}",
    "Kiwi_26S3_LCU_Progression_B1_AugmentReward2_Desc": "{383c091393}",
    "Kiwi_26S3_LCU_Progression_B1_AugmentReward3_Desc": "{1b48e4b691}",
    "Kiwi_26S3_LCU_Progression_B2_AugmentReward1_Desc": "{1085633f03}",
    "Kiwi_26S3_LCU_Progression_B2_AugmentReward2_Desc": "{140dac8c85}",
    "Kiwi_26S3_LCU_Progression_B2_AugmentReward3_Desc": "{3546914b55}",
    "Kiwi_26S3_LCU_Progression_B3_AugmentReward1_Desc": "{0ec5100a2e}",
    "Kiwi_26S3_LCU_Progression_B3_AugmentReward2_Desc": "{288091b113}",
    "Kiwi_26S3_LCU_Progression_B3_AugmentReward3_Desc": "{352608c6ff}",
    "Kiwi_26S3_LCU_Progression_B4_AugmentReward1_Desc": "{1ccd36673c}",
    "Kiwi_26S3_LCU_Progression_B4_AugmentReward2_Desc": "{3e338a5717}",
    "Kiwi_26S3_LCU_Progression_B4_AugmentReward3_Desc": "{2aaec0d8a4}",
    "Kiwi_26S3_Reward_B1NameTag": "{285647b904}",
    "Kiwi_26S3_Reward_B2NameTag": "{25cbc1d5e9}",
    "Kiwi_26S3_Reward_B3NameTag": "{3d1546a6e3}",
    "Kiwi_26S3_Reward_B4NameTag": "{2d7a417828}",
    "Kiwi_GoH_Bees_Long_Desc": "{011c66e76b}",
    "Kiwi_GoH_Bees_Short_Desc": "{213c8d5d01}",
    "Kiwi_GoH_Bees_Title": "{3346f6b0c0}",
    "Kiwi_GoH_CafeCuties_Long_Desc": "{35dda09876}",
    "Kiwi_GoH_CafeCuties_Short_Desc": "{0ff5de8b34}",
    "Kiwi_GoH_CafeCuties_Title": "{11076a0d0f}",
    "Kiwi_GoH_CommandLine_Long_Desc": "{2fa9b15a8a}",
    "Kiwi_GoH_CommandLine_Short_Desc": "{09acdbc6bd}",
    "Kiwi_GoH_CommandLine_Title": "{03fe1a3f07}",
    "Kiwi_GoH_Disco_Long_Desc": "{2231fccf96}",
    "Kiwi_GoH_Disco_Short_Desc": "{13ad522768}",
    "Kiwi_GoH_Disco_Title": "{34769ad709}",
    "Kiwi_GoH_Heartsteel_Long_Desc": "{0399a7892c}",
    "Kiwi_GoH_Heartsteel_Short_Desc": "{399e1172a5}",
    "Kiwi_GoH_Heartsteel_Title": "{3b3c115cca}",
    "Kiwi_GoH_KDA_Long_Desc": "{182d6e16af}",
    "Kiwi_GoH_KDA_Short_Desc": "{03ff557e32}",
    "Kiwi_GoH_KDA_Title": "{001df2fad1}",
    "Kiwi_GoH_Pentakill_Long_Desc": "{1dd39b0cc8}",
    "Kiwi_GoH_Pentakill_Short_Desc": "{1c004fd873}",
    "Kiwi_GoH_Pentakill_Title": "{2ed1194330}",
    "Kiwi_GoH_TrueDamage_Long_Desc": "{275a35821d}",
    "Kiwi_GoH_TrueDamage_Short_Desc": "{23191218fb}",
    "Kiwi_GoH_TrueDamage_Title": "{1cc6f111ae}",
}

_TAG = re.compile(r"<[^>]*>")
_ICON = re.compile(r"%i:[^%]*%")
_SPACE = re.compile(r"[ \t ]+")


def clean(value: object) -> str | None:
    """Client markup to plain text; None when nothing readable is left."""
    if not isinstance(value, str):
        return None
    text = re.sub(r"<br\s*/?>", " ", value, flags=re.IGNORECASE)
    text = _ICON.sub("", _TAG.sub("", text))
    text = _SPACE.sub(" ", text).strip()
    # an unresolved @Value@ placeholder would print as code on the page
    if not text or re.search(r"@[^@\s]+@|\{\{", text):
        return None
    return text


def _entries(table: object) -> dict:
    if isinstance(table, dict):
        entries = table.get("entries", table)
        return entries if isinstance(entries, dict) else {}
    return {}


def lookup(entries: dict, name: str) -> str | None:
    for key in (name, name.lower(), KEY_HASHES.get(name) or stringtable_key_hash(name)):
        if key and key in entries:
            return clean(entries[key])
    return None


def _localized(tables: dict[str, dict], name: str) -> dict[str, str]:
    out = {}
    for locale in LOCALES:
        text = lookup(tables.get(locale, {}), name)
        if text:
            out[locale] = text
    return out


def has_bands(en_table: object) -> bool:
    entries = _entries(en_table)
    return all(lookup(entries, f"{prefix}_Title") for _, prefix in BANDS)


def _band_id(prefix: str) -> str:
    """`Kiwi_GoH_SuperFans` -> `super-fans`: the site id of a band the client added."""
    token = prefix.split("_", 2)[-1]
    return re.sub(r"(?<=[a-z0-9])(?=[A-Z])", "-", token).lower()


def later_bands(en_entries: dict) -> list[tuple[str, str]]:
    """Bands beyond BANDS that the English table names in full."""
    taken = {prefix.lower() for _, prefix in BANDS}
    listed = {prefix.lower(): band_id for band_id, prefix in LATER_BANDS}
    candidates = list(LATER_BANDS)
    for key in sorted(en_entries):
        match = _BAND_TITLE_KEY.match(str(key))
        if match:
            prefix = match.group(1)
            candidates.append((listed.get(prefix.lower()) or _band_id(prefix), prefix))
    found: list[tuple[str, str]] = []
    for band_id, prefix in candidates:
        if prefix.lower() in taken:
            continue
        if all(lookup(en_entries, prefix + suffix) for _, suffix in FIELDS):
            found.append((band_id, prefix))
            taken.add(prefix.lower())
    return found


def _track_owner(name_tag: str | None, titles: dict[str, str]) -> str | None:
    """The band whose English title opens a track's name-tag reward ("Pentakill Name Tag")."""
    if not name_tag:
        return None
    for band_id, title in sorted(titles.items(), key=lambda item: -len(item[1])):
        if name_tag.lower().startswith(title.lower()):
            return band_id
    return None


def build_headliners(tables: dict[str, object], *, channel: str, fetched_at: str) -> dict:
    """`tables` maps site locale -> raw string table payload."""
    entries = {locale: _entries(tables.get(locale)) for locale in LOCALES}
    bands = []
    for band_id, prefix in (*BANDS, *later_bands(entries["en"])):
        band = {"id": band_id, "key": prefix}
        for field, suffix in FIELDS:
            band[field] = _localized(entries, prefix + suffix)
        band["trackRewards"] = []
        bands.append(band)

    titles = {band["id"]: band["title"].get("en", "") for band in bands}
    by_id = {band["id"]: band for band in bands}
    for track in TRACKS:
        owner = _track_owner(lookup(entries["en"], f"Kiwi_26S3_Reward_B{track}NameTag"), titles)
        if owner is None:
            continue
        rewards = [
            _localized(entries, f"Kiwi_26S3_LCU_Progression_B{track}_AugmentReward{n}_Desc")
            for n in TRACK_REWARDS
        ]
        by_id[owner]["trackRewards"] = [reward for reward in rewards if reward.get("en")]
        by_id[owner]["track"] = track

    return {
        "schemaVersion": 1,
        "channel": channel,
        "fetchedAt": fetched_at,
        "source": f"cdragon:{channel}:lol.stringtable",
        "intro": _localized(entries, INTRO_KEY),
        "bands": bands,
    }


def validate(data: dict) -> list[str]:
    problems = []
    for band in data.get("bands", []):
        for field, _ in FIELDS:
            if not band.get(field, {}).get("en"):
                problems.append(f"{band['id']}: no English {field}")
    ids = [band.get("id") for band in data.get("bands", [])]
    if ids[: len(BANDS)] != [band_id for band_id, _ in BANDS]:
        problems.append("band count changed")
    return problems


def _fetch(channel: str, cdragon_locale: str) -> object:
    from scrape_mayhem_augments_cdragon import fetch_json

    return fetch_json(f"{CDRAGON_ROOT}/{channel}/{STRINGTABLE_PATH.format(locale=cdragon_locale)}")


def fetch_tables() -> tuple[str, dict[str, object]] | None:
    for channel in ("latest", "pbe"):
        en = _fetch(channel, LOCALES["en"])
        if not has_bands(en):
            print(f"  {channel}: no Headliner strings")
            continue
        tables = {"en": en}
        for locale, cdragon_locale in LOCALES.items():
            if locale != "en":
                tables[locale] = _fetch(channel, cdragon_locale)
        return channel, tables
    return None


def read_extract(path: Path) -> tuple[str, dict[str, object], dict[str, str]]:
    """A saved string extract (.headliners-fixtures/pbe-headliner-strings.json shape).

    {"channel", "strings": {cdragon or site locale: {hash or name: value}},
     "keyNames": {hash: name}}. Hashed keys are renamed through `keyNames`;
    the name -> hash map comes back so the live fetch can find the same keys.
    """
    extract = json.loads(path.read_text(encoding="utf-8"))
    names = {h: n for h, n in (extract.get("keyNames") or {}).items() if isinstance(n, str)}
    by_cdragon = {cdragon: site for site, cdragon in LOCALES.items()}
    tables = {
        by_cdragon.get(locale, locale): {"entries": {names.get(key, key): value for key, value in strings.items()}}
        for locale, strings in extract["strings"].items()
    }
    return str(extract.get("channel") or "pbe"), tables, {n: h for h, n in names.items()}


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, default=HEADLINERS_PATH)
    parser.add_argument("--from-extract", type=Path, help="build from a saved string extract instead of fetching")
    args = parser.parse_args()

    if args.from_extract:
        channel, tables, hashes = read_extract(args.from_extract)
        wanted = [name for name in hashes if name.startswith(("Kiwi_GoH_", "Kiwi_26S3_Reward_B", "Kiwi_26S3_LCU_Progression_B"))]
        print("Key hashes (for KEY_HASHES):")
        print(json.dumps({name: hashes[name] for name in sorted(wanted)}, indent=4))
    else:
        fetched = fetch_tables()
        if fetched is None:
            print("No client carries Headliner strings; keeping the previous file.")
            return 0
        channel, tables = fetched
    data = build_headliners(
        tables, channel=channel, fetched_at=datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    )
    problems = validate(data)
    if problems:
        print("Headliners not written: " + "; ".join(problems), file=sys.stderr)
        return 1
    args.output.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {args.output} ({channel}, {len(data['bands'])} bands)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
