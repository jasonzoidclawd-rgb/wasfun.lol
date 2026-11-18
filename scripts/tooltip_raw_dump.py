#!/usr/bin/env python3
"""Dump the raw CommunityDragon inputs of in-game tooltips, for building the tooltip renderer.

    python3 scripts/tooltip_raw_dump.py OUT_DIR [--branch latest] [--champions annie,syndra]

Writes, under OUT_DIR:
  spells/<champion>.json   every SpellObject of the champion bin (whole mSpell, script name, path key)
  bins/<champion>.bin.json the whole bin for a few champions (structure reference)
  kiwi.bin.json, map30.bin.json, items.cdtb.bin.json   whole files
  strings/<locale>.json    stringtable entries the dumped objects reference (exact, lower-case
                           and xxh3-38 hashed key), plus every {{ keyword }} those strings name
  strings/en_us.full.json, strings/zh_tw.full.json   the whole stringtable of the two main locales
  icons.txt                files.exported.txt lines that look like tooltip/stat icons
  manifest.json            source version, counts, misses

Needs raw.communitydragon.org, which the cloud container cannot reach: run it on the Mac mini.
The data refresh (update-data.sh step 13d) runs it with --all-strings into a temporary folder
and feeds scripts/game_tooltips.py.
Reads nothing from the repo except the locale registry.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any
from urllib.request import Request, urlopen

sys.path.insert(0, str(Path(__file__).resolve().parent))
from riot_stringtable_hash import stringtable_key_hash  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
LOCALES = [row["cdragon"] for row in json.loads((ROOT / "src" / "i18n" / "locales.json").read_text())["locales"]]
FULL_LOCALES = {"en_us", "zh_tw"}
REFERENCE_BINS = {"annie", "syndra", "twistedfate", "ziggs", "kaisa", "jhin", "leesin", "thresh"}
KEYWORD = re.compile(r"\{\{\s*([A-Za-z0-9_]+)\s*\}\}")
ICON_HINT = re.compile(r"(texticon|statsicon|scale(ap|ad|health|armor|mr|crit|as|ms)|/stat(mods)?|tooltip.*icon)", re.I)


def fetch(url: str, raw: bool = False) -> Any:
    for attempt in range(4):
        try:
            with urlopen(Request(url, headers={"User-Agent": "wasfun-tooltip-dump"}), timeout=120) as response:
                body = response.read()
            return body.decode("utf-8", errors="replace") if raw else json.loads(body)
        except Exception as exc:  # noqa: BLE001 - dev tool: report and retry
            if attempt == 3 or "404" in str(exc):
                raise
            print(f"retry {url}: {exc}", file=sys.stderr)
    raise RuntimeError(url)


def strings_in(value: Any, out: set[str]) -> None:
    if isinstance(value, str):
        if 2 < len(value) < 200 and " " not in value:
            out.add(value)
    elif isinstance(value, dict):
        for child in value.values():
            strings_in(child, out)
    elif isinstance(value, list):
        for child in value:
            strings_in(child, out)


def lookup(table: dict[str, str], key: str) -> tuple[str, str] | None:
    for candidate in (key, key.lower()):
        if candidate in table:
            return candidate, table[candidate]
    try:
        hashed = stringtable_key_hash(key)
    except ValueError:
        return None
    return (hashed, table[hashed]) if hashed in table else None


# What scripts/game_tooltips.py rebuilds every language from. Missing any of
# them, it would still write all 13 files, silently without that champion's
# spells, the items or a whole language: the dump fails instead, and the data
# refresh keeps the previous files.
REQUIRED_FILES = ("kiwi.bin.json", "items.cdtb.bin.json")


def required_misses(manifest: dict[str, Any]) -> list[str]:
    """The inputs game_tooltips.py needs that this dump could not fetch.

    A champion whose bin answered 404 (-1) has no bin to read; one that failed
    any other way after the retries (-2) is a gap.
    """
    misses = [f"champion:{key}" for key, count in sorted((manifest.get("champions") or {}).items()) if count == -2]
    found = manifest.get("misses") or {}
    misses += [name for name in REQUIRED_FILES if name in found]
    misses += sorted(name for name in found if name.startswith("stringtable:"))
    return misses


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("out")
    parser.add_argument("--branch", default="latest")
    parser.add_argument("--champions", default="", help="comma list of bin keys (default: all)")
    parser.add_argument("--all-strings", action="store_true",
                        help="write every language's whole stringtable (quest states and labels sit under hashed keys)")
    args = parser.parse_args(argv)
    out = Path(args.out)
    for sub in ("spells", "bins", "strings"):
        (out / sub).mkdir(parents=True, exist_ok=True)
    base = f"https://raw.communitydragon.org/{args.branch}"
    api = f"{base}/plugins/rcp-be-lol-game-data/global/default/v1"
    manifest: dict[str, Any] = {"source": fetch(f"{base}/content-metadata.json"), "misses": {}}

    summary = fetch(f"{api}/champion-summary.json")
    keys = sorted({re.sub(r"[^a-z0-9]", "", str(r.get("alias", "")).lower()) for r in summary if int(r.get("id", -1)) > 0})
    if args.champions:
        keys = [k for k in keys if k in set(args.champions.split(","))]

    referenced: set[str] = set()

    def champion(key: str) -> tuple[str, int]:
        try:
            payload = fetch(f"{base}/game/data/characters/{key}/{key}.bin.json")
        except Exception as exc:  # noqa: BLE001
            return key, -1 if "404" in str(exc) else -2
        spells = {}
        for path, obj in payload.items():
            if isinstance(obj, dict) and obj.get("__type") == "SpellObject":
                spells[path] = {"mScriptName": obj.get("mScriptName"), "mSpell": obj.get("mSpell")}
        (out / "spells" / f"{key}.json").write_text(json.dumps(spells, ensure_ascii=False))
        if key in REFERENCE_BINS:
            (out / "bins" / f"{key}.bin.json").write_text(json.dumps(payload, ensure_ascii=False))
        # Character record: passive and spell names live in its tooltip / spell list.
        record = {p: o for p, o in payload.items() if isinstance(o, dict) and o.get("__type") == "CharacterRecord"}
        (out / "spells" / f"{key}.record.json").write_text(json.dumps(record, ensure_ascii=False))
        found: set[str] = set()
        strings_in(spells, found)
        strings_in(record, found)
        referenced.update(found)
        return key, len(spells)

    with ThreadPoolExecutor(max_workers=8) as pool:
        counts = dict(pool.map(champion, keys))
    manifest["champions"] = counts

    for name, url in (("kiwi.bin.json", f"{base}/game/maps/modespecificdata/kiwi.bin.json"),
                      ("map30.bin.json", f"{base}/game/data/maps/shipping/map30/map30.bin.json"),
                      ("items.cdtb.bin.json", f"{base}/game/items.cdtb.bin.json")):
        try:
            payload = fetch(url)
        except Exception as exc:  # noqa: BLE001
            manifest["misses"][name] = str(exc)
            continue
        (out / name).write_text(json.dumps(payload, ensure_ascii=False))
        strings_in(payload, referenced)

    for locale in LOCALES:
        try:
            table = fetch(f"{base}/game/{locale}/data/menu/en_us/lol.stringtable.json")
        except Exception as exc:  # noqa: BLE001
            manifest["misses"][f"stringtable:{locale}"] = str(exc)
            continue
        table = table.get("entries", table) if isinstance(table, dict) else {}
        if locale in FULL_LOCALES or args.all_strings:
            (out / "strings" / f"{locale}.full.json").write_text(json.dumps(table, ensure_ascii=False))
        picked: dict[str, str] = {}
        pending = set(referenced)
        for _ in range(3):  # strings name keywords, which name keywords
            nxt: set[str] = set()
            for key in pending:
                hit = lookup(table, key)
                if hit and key not in picked:
                    picked[key] = hit[1]
                    nxt.update(KEYWORD.findall(hit[1]))
            pending = nxt - set(picked)
        (out / "strings" / f"{locale}.json").write_text(json.dumps(picked, ensure_ascii=False))
        manifest.setdefault("strings", {})[locale] = len(picked)

    try:
        files = fetch(f"{base}/cdragon/files.exported.txt", raw=True)
        (out / "icons.txt").write_text("\n".join(line for line in files.splitlines() if ICON_HINT.search(line)))
    except Exception as exc:  # noqa: BLE001
        manifest["misses"]["files.exported.txt"] = str(exc)

    manifest["referenced_strings"] = len(referenced)
    (out / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=1))
    print(json.dumps({k: v for k, v in manifest.items() if k != "champions"}, ensure_ascii=False)[:2000])
    missing = required_misses(manifest)
    if missing:
        print(f"tooltip dump incomplete, not building tooltips: {', '.join(missing)}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
