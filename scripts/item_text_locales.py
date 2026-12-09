#!/usr/bin/env python3
"""Item stats and effect text in every site language.

The item pages printed Riot's English item text (stats such as "Attack Damage"
and effects such as "Death: Your damage executes…") on all thirteen languages,
because the catalog (scrape_community_dragon.py) reads CommunityDragon's
`default` (English) items.json only. CommunityDragon serves the same file per
language, built from the same client data, so the 22xxxx rows come in every
language too (a 22xxxx copy of a base item is Arena's; Mayhem sells the base
row: src/lib/items/catalog.ts).

For each catalog item and language this reads the description and splits it
into stat lines and named effects. A language's text is kept only when its
numbers match the English text read from the same files (Riot's translation
lags, or a value changed in English only): wrong text in the right language is
worse than English, so every doubt resolves to English. Items whose English
description the scraper overrides by hand are skipped for the same reason.

Each item records a hash of its catalog English description, so the export
(export_public_catalog.py → public/data/item-text.json) drops an item whose
English text changed after this lane last ran, until it runs again.

Output: data/internal/item-text-locales.json. A failed read leaves the previous
file in place (optional lane) and the pages keep showing English.
"""

from __future__ import annotations

import hashlib
import html as html_module
import json
import re
import sys
from datetime import datetime, timezone
from typing import Any, Callable
from urllib.request import Request

from data_paths import INTERNAL_DATA_DIR
from locale_registry import LOCALIZED
from patch_text_locales import number_signature
from safe_http import read_url_with_retries
from scrape_community_dragon import MAYHEM_DESCRIPTION_OVERRIDES

OUTPUT_PATH = INTERNAL_DATA_DIR / "item-text-locales.json"
ITEMS_PATH = INTERNAL_DATA_DIR / "items.json"
CDRAGON_ITEMS = "https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/{locale}/v1/items.json"
HEADERS = {"User-Agent": "wasfunlol/1.0 (item text locales)"}
SCHEMA_VERSION = 1

FetchJson = Callable[[str], Any]

_STATS_RE = re.compile(r"<stats>(.*?)</stats>", re.S | re.I)
_BR_RE = re.compile(r"<br\s*/?>", re.I)
_TAG_RE = re.compile(r"<[^>]+>")
_WS_RE = re.compile(r"\s+")
# An effect's name: <passive>Death</passive>, <active>Stasis:</active>.
_NAME_RE = re.compile(r"<(passive|active)>(.*?)</\1>", re.S | re.I)
# Template leftovers Riot prints as zero lines ("+0 Health Regen per 5s", "-0% Cooldown Reduction").
_ZERO_LINE_RE = re.compile(r"^[+-]\s*0%?(\s|$)")


def clean(text: str) -> str:
    """Plain text: tags dropped, entities decoded, whitespace collapsed."""
    return _WS_RE.sub(" ", html_module.unescape(_TAG_RE.sub("", text or ""))).strip()


def _lines(fragment: str) -> list[str]:
    out = []
    for part in _BR_RE.split(fragment):
        line = clean(part)
        if line and not _ZERO_LINE_RE.match(line):
            out.append(line)
    return out


def parse_item_html(raw: str) -> dict[str, list]:
    """Riot's item description → {"stats": [lines], "effects": [{"name", "text"}]}."""
    raw = raw or ""
    match = _STATS_RE.search(raw)
    stats = _lines(match.group(1)) if match else []
    rest = raw[match.end():] if match else raw
    effects: list[dict[str, str]] = []
    position = 0
    pending_name: list[str] = []

    def add_text(fragment: str) -> None:
        text = " ".join(_lines(fragment))
        if not text:
            return
        if pending_name or not effects:
            effects.append({"name": " ".join(pending_name), "text": text})
            pending_name.clear()
        else:
            effects[-1]["text"] = f"{effects[-1]['text']} {text}"

    for name in _NAME_RE.finditer(rest):
        between = rest[position:name.start()]
        if clean(between):
            add_text(between)
        label = clean(name.group(2))
        if label:
            pending_name.append(label)
        position = name.end()
    add_text(rest[position:])
    if pending_name:
        effects.append({"name": " ".join(pending_name), "text": ""})
    return {"stats": stats, "effects": effects}


def text_numbers(parsed: dict[str, list]) -> tuple[list[str], list[str]]:
    """The numbers of the stat lines and of the effects, each as a sorted list.

    A bare 1 is left out: English writes "a Prismatic item" where Chinese and
    Japanese write 1件 / 1つ, so a 1 alone would reject correct text. A 0 stays
    in: translations print an uncomputed value as 0 ("deals 0 magic damage")
    where English leaves it out, and that text must fall back to English.
    """
    effects = " ".join(f"{e['name']} {e['text']}" for e in parsed["effects"])
    keep = lambda numbers: [n for n in numbers if n != "1"]  # noqa: E731
    return keep(number_signature(" ".join(parsed["stats"]))), keep(number_signature(effects))


def description_hash(description: str) -> str:
    return hashlib.sha256((description or "").encode("utf-8")).hexdigest()[:16]


def build(
    catalog: list[dict[str, Any]],
    english: dict[int, str],
    by_locale: dict[str, dict[int, str]],
    previous: dict[str, Any] | None = None,
    unread: tuple[str, ...] = (),
) -> dict[str, Any]:
    """Per item: the English description's hash and each language whose numbers match English.

    A language that could not be read this run (`unread`) keeps its previous
    text for items whose English description has not changed since.
    """
    previous_items = (previous or {}).get("items") or {}
    items: dict[str, Any] = {}
    kept: dict[str, int] = {}
    for row in catalog:
        item_id = row.get("id")
        if not isinstance(item_id, int) or item_id in MAYHEM_DESCRIPTION_OVERRIDES:
            continue
        source = english.get(item_id)
        if not source:
            continue
        reference = parse_item_html(source)
        if not reference["stats"] and not reference["effects"]:
            continue
        reference_numbers = text_numbers(reference)
        text: dict[str, Any] = {}
        for suffix, raw_by_id in by_locale.items():
            raw = raw_by_id.get(item_id)
            if not raw:
                continue
            parsed = parse_item_html(raw)
            printed = json.dumps(parsed, ensure_ascii=False)
            if "@" in printed or "{{" in printed:
                continue  # an unresolved template value
            if len(parsed["stats"]) != len(reference["stats"]) or text_numbers(parsed) != reference_numbers:
                continue
            text[suffix] = parsed
            kept[suffix] = kept.get(suffix, 0) + 1
        en_hash = description_hash(str(row.get("description") or ""))
        before = previous_items.get(str(item_id)) or {}
        if before.get("en") == en_hash:
            for suffix in unread:
                if suffix in (before.get("text") or {}):
                    text[suffix] = before["text"][suffix]
        if text:
            items[str(item_id)] = {"en": en_hash, "text": text}
    return {"items": items, "kept": kept}


def build_public_item_text(internal_items: dict[str, Any], locales_doc: dict[str, Any]) -> dict[str, Any]:
    """public/data/item-text.json: item id → language suffix → {stats, effects}.

    Only items whose catalog English description still hashes to what this lane
    read: a description that changed since then keeps English until the lane reruns.
    """
    current = {
        str(row["id"]): description_hash(str(row.get("description") or ""))
        for row in internal_items.get("items") or []
        if isinstance(row, dict) and isinstance(row.get("id"), int)
    }
    items = {
        item_id: entry["text"]
        for item_id, entry in sorted((locales_doc.get("items") or {}).items())
        if isinstance(entry, dict) and entry.get("text") and current.get(item_id) == entry.get("en")
    }
    return {"schema_version": SCHEMA_VERSION, "items": items}


def fetch_json(url: str) -> Any:
    request = Request(url, headers=HEADERS)
    return json.loads(read_url_with_retries(request, timeout=120).decode("utf-8"))


def descriptions(rows: Any) -> dict[int, str]:
    return {
        row["id"]: str(row.get("description") or "")
        for row in rows or []
        if isinstance(row, dict) and isinstance(row.get("id"), int)
    }


def main(fetch: FetchJson = fetch_json) -> int:
    catalog = json.loads(ITEMS_PATH.read_text(encoding="utf-8")).get("items", [])
    english = descriptions(fetch(CDRAGON_ITEMS.format(locale="default")))
    by_locale: dict[str, dict[int, str]] = {}
    failed: list[str] = []
    for row in LOCALIZED:
        try:
            by_locale[row["suffix"]] = descriptions(fetch(CDRAGON_ITEMS.format(locale=row["cdragon"])))
        except Exception as error:  # noqa: BLE001 - one language failing keeps the others
            print(f"  {row['cdragon']}: {error}", file=sys.stderr)
            failed.append(row["suffix"])
    if not by_locale:
        print("  no language could be read; keeping the previous file", file=sys.stderr)
        return 1
    previous = json.loads(OUTPUT_PATH.read_text(encoding="utf-8")) if OUTPUT_PATH.exists() else None
    result = build(catalog, english, by_locale, previous, tuple(failed))
    payload = {
        "schema_version": SCHEMA_VERSION,
        "source": CDRAGON_ITEMS.format(locale="<locale>"),
        "fetched_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "failed_locales": failed,
        "items": result["items"],
    }
    OUTPUT_PATH.write_text(json.dumps(payload, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"  item-text-locales.json: {len(result['items'])} items; kept per language {result['kept']}")
    # Some languages unread: the file is written (the others are current) but the lane reports it.
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
