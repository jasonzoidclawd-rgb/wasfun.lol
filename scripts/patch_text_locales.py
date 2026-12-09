#!/usr/bin/env python3
"""Patch-note changes in the reader's language.

CommunityDragon's snapshots hold English text only, so the patch-notes page
printed every changed item description in English on all thirteen languages, and
named an augment it had not catalogued in English too.

Three things are read here, all from sources that keep every language:

  Item descriptions   Data Dragon publishes each patch's `item.json` in every
                      language. For an item whose description changed across a
                      patch boundary we read its text in the patch before and the
                      patch itself, per language, and store the pair.
  Augment tooltips    CommunityDragon keeps each patch's client string tables in
                      every language. The newest boundary's changed tooltips are
                      read by the string key that holds the English text.
  Augment names       CommunityDragon's per-language `cherry-augments.json` names
                      an augment the site's catalog has not listed yet (a preview
                      augment, a removed one).

Output is `data/internal/patch-text-locales.json`. The projection
(`patch_event_projection.py`) prints a language's pair only when it provably
describes the same change as the English pair: a pair that does not stays out,
and that language keeps the English text. Wrong text in the right language is
worse than English, so every doubt resolves to English.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter
from pathlib import Path
from typing import Any, Callable
from urllib.error import HTTPError
from urllib.request import Request

from data_paths import INTERNAL_DATA_DIR
from locale_registry import LOCALIZED
from patch_event_projection import (
    TEXT_FIELDS,
    LocaleTextKey,
    catalog_names,
    display_localized,
    english_key,
    locale_text_key,
)
from safe_http import read_url_with_retries
from augment_name_id_renames import canonical_augment_name_id

OUTPUT_PATH = INTERNAL_DATA_DIR / "patch-text-locales.json"
DDRAGON = "https://ddragon.leagueoflegends.com"
CDRAGON = "https://raw.communitydragon.org"
HEADERS = {"User-Agent": "wasfunlol/1.0 (patch text locales)"}
# Bump when the acceptance rules below change: entries kept from an older run
# were judged by the old rules and are read again.
GUARD_VERSION = 1
SCHEMA_VERSION = 1

FetchJson = Callable[[str], Any]


class TransientError(Exception):
    """The source could not be read right now; the work is retried next run."""


def fetch_json(url: str) -> Any:
    request = Request(url, headers=HEADERS)
    # A client string table is 10 MB or more.
    return json.loads(read_url_with_retries(request, timeout=180).decode("utf-8", errors="replace"))


# ---------------------------------------------------------------- item text


_NUMBER_TOKEN_RE = re.compile(r"\d+(?:[.,]\d+)?|∞")


def number_signature(text: str) -> list[str]:
    """The numbers a printed text contains, as a sorted list (comma decimals read as points).

    Numbers are the one thing every language's text shares, which makes them the
    check that two texts in different languages describe the same effect.
    """
    return sorted(token.replace(",", ".") for token in _NUMBER_TOKEN_RE.findall(text))


def ddragon_version(patch: str, versions: list[str]) -> str | None:
    """The last Data Dragon build of a client patch ("16.21" -> "16.21.1"), newest first."""
    prefix = f"{patch}."
    return next((version for version in versions if version.startswith(prefix)), None)


def text_requests(events: list[dict[str, Any]]) -> dict[LocaleTextKey, dict[str, Any]]:
    """Every item description and augment tooltip change that crossed a patch boundary."""
    requests: dict[LocaleTextKey, dict[str, Any]] = {}
    for event in events:
        if not isinstance(event, dict) or event.get("entity_type") not in TEXT_FIELDS:
            continue
        for field in event.get("fields_changed") or []:
            key = locale_text_key(event, field)
            if key is None:
                continue
            requests[key] = {
                "before": (event.get("before") or {}).get(field),
                "after": (event.get("after") or {}).get(field),
                "name": str((event.get("names") or {}).get("en") or ""),
            }
    return requests


class ItemTables:
    """Data Dragon `item.json` per (version, language), read once per run."""

    def __init__(self, fetch: FetchJson) -> None:
        self._fetch = fetch
        self._cache: dict[tuple[str, str], dict[str, Any] | None] = {}

    def get(self, version: str, ddragon_locale: str) -> dict[str, Any] | None:
        """The `data` map of that file; None when Data Dragon has no such file."""
        key = (version, ddragon_locale)
        if key not in self._cache:
            url = f"{DDRAGON}/cdn/{version}/data/{ddragon_locale}/item.json"
            try:
                payload = self._fetch(url)
            except HTTPError as exc:
                if exc.code == 404:
                    self._cache[key] = None
                    return None
                raise TransientError(f"{url}: HTTP {exc.code}") from exc
            except Exception as exc:  # network, timeout, malformed body
                raise TransientError(f"{url}: {exc}") from exc
            data = payload.get("data") if isinstance(payload, dict) else None
            self._cache[key] = data if isinstance(data, dict) else None
        return self._cache[key]


def _description(table: dict[str, Any] | None, item_id: str | None) -> str | None:
    entry = (table or {}).get(item_id) if item_id is not None else None
    text = entry.get("description") if isinstance(entry, dict) else None
    return text if isinstance(text, str) and text.strip() else None


def resolve_item_id(
    canonical_id: str,
    english_name: str,
    english_target: dict[str, Any],
) -> str | None:
    """The Data Dragon id of a CommunityDragon item.

    Mayhem keeps its own copies of items (id 226621 for Dawncore, 6621 in Data
    Dragon) and a few items of its own (220013). Same id first, then the id the
    ARAM copy was made from, then the one item with the same English name.
    """
    if canonical_id in english_target:
        return canonical_id
    if canonical_id.isdigit() and 220_000 <= int(canonical_id) < 230_000:
        base = str(int(canonical_id) - 220_000)
        if base in english_target:
            return base
    wanted = english_name.casefold().strip()
    if wanted:
        matches = [
            item_id
            for item_id, entry in english_target.items()
            if isinstance(entry, dict) and str(entry.get("name") or "").casefold().strip() == wanted
        ]
        if len(matches) == 1:
            return matches[0]
    return None


def english_agrees(request: dict[str, Any], before: str, after: str) -> bool:
    """True when Data Dragon's English pair is the change CommunityDragon recorded.

    The same words, or failing that the same numbers on each side, so a wording
    difference between the two sources does not discard a change both describe.
    """
    wanted_before = display_localized(request["before"])
    wanted_after = display_localized(request["after"])
    got_before, got_after = display_localized(before), display_localized(after)
    if (got_before, got_after) == (wanted_before, wanted_after):
        return True
    return (
        number_signature(got_before) == number_signature(wanted_before)
        and number_signature(got_after) == number_signature(wanted_after)
    )


def localize_item(
    key: LocaleTextKey,
    request: dict[str, Any],
    tables: ItemTables,
    versions: list[str],
) -> dict[str, Any]:
    """One change's text in every language Data Dragon can vouch for.

    Returns {"text": {...}, "dropped": {...}, "complete": bool}. `complete` is
    False when something could not be read yet (Data Dragon has not published the
    patch, or a request failed), so the next run tries again.
    """
    _entity, canonical_id, _field, base_patch, target_patch = key
    base_version = ddragon_version(base_patch, versions)
    target_version = ddragon_version(target_patch, versions)
    if base_version is None or target_version is None:
        return {"text": {}, "dropped": {"*": "Data Dragon has not published this patch"}, "complete": False}

    try:
        english_base = tables.get(base_version, "en_US")
        english_target = tables.get(target_version, "en_US")
    except TransientError as exc:
        return {"text": {}, "dropped": {"*": str(exc)}, "complete": False}
    if not english_base or not english_target:
        return {"text": {}, "dropped": {"*": "no English item file"}, "complete": True}

    item_id = resolve_item_id(canonical_id, request["name"], english_target)
    before = _description(english_base, item_id)
    after = _description(english_target, item_id)
    if item_id is None or before is None or after is None:
        return {"text": {}, "dropped": {"*": "item not in Data Dragon"}, "complete": True}
    if not english_agrees(request, before, after):
        return {"text": {}, "dropped": {"*": "English text differs from the recorded change"}, "complete": True}

    wanted_before = number_signature(display_localized(request["before"]))
    wanted_after = number_signature(display_localized(request["after"]))
    text: dict[str, dict[str, str]] = {}
    dropped: dict[str, str] = {}
    complete = True
    for language in LOCALIZED:
        try:
            base_table = tables.get(base_version, language["ddragon"])
            target_table = tables.get(target_version, language["ddragon"])
        except TransientError as exc:
            dropped[language["patch"]] = str(exc)
            complete = False
            continue
        localized_before = _description(base_table, item_id)
        localized_after = _description(target_table, item_id)
        if localized_before is None or localized_after is None:
            dropped[language["patch"]] = "item missing in this language"
        elif number_signature(display_localized(localized_before)) != wanted_before or number_signature(
            display_localized(localized_after)
        ) != wanted_after:
            dropped[language["patch"]] = "numbers differ from the English change"
        elif display_localized(localized_before) == display_localized(localized_after):
            dropped[language["patch"]] = "text did not change in this language"
        else:
            text[language["patch"]] = {"before": localized_before, "after": localized_after}
    return {"text": text, "dropped": dropped, "complete": complete}


def entry_for(key: LocaleTextKey, result: dict[str, Any]) -> dict[str, Any]:
    entity_type, canonical_id, field, base_patch, target_patch = key
    entry: dict[str, Any] = {
        "entity_type": entity_type,
        "canonical_id": canonical_id,
        "field": field,
        "base_patch": base_patch,
        "target_patch": target_patch,
        "complete": result["complete"],
        "text": result["text"],
    }
    if result["dropped"]:
        entry["dropped"] = result["dropped"]
    return entry


def build_entries(
    requests: dict[LocaleTextKey, dict[str, Any]],
    previous: list[dict[str, Any]],
    fetch: FetchJson,
) -> list[dict[str, Any]]:
    """Entries for every request: finished ones kept as they were, the rest read now."""
    finished: dict[LocaleTextKey, dict[str, Any]] = {}
    for entry in previous:
        if isinstance(entry, dict) and entry.get("complete") is True:
            key = (
                str(entry.get("entity_type")),
                str(entry.get("canonical_id")),
                str(entry.get("field")),
                str(entry.get("base_patch")),
                str(entry.get("target_patch")),
            )
            finished[key] = entry

    pending = {key: request for key, request in requests.items() if key not in finished}
    results: dict[LocaleTextKey, dict[str, Any]] = {}

    items = {key: request for key, request in pending.items() if key[0] == "item"}
    if items:
        payload = fetch(f"{DDRAGON}/api/versions.json")
        versions = [str(version) for version in payload] if isinstance(payload, list) else []
        tables = ItemTables(fetch)
        for key, request in items.items():
            results[key] = localize_item(key, request, tables, versions)
    results.update(localize_augments(
        {key: request for key, request in pending.items() if key[0] == "augment"}, fetch,
    ))

    return [
        finished[key] if key in finished else entry_for(key, results[key])
        for key in sorted(requests)
    ]


# ---------------------------------------------------------- augment tooltips

STRINGTABLE_URL = "{root}/{patch}/game/{locale}/data/menu/en_us/lol.stringtable.json"
_TOOLTIP_KEY_RE = re.compile(r"_(tooltip|desc)$")


def _patch_order(patch: str) -> tuple[int, ...]:
    return tuple(int(part) for part in patch.split(".") if part.isdigit())


def read_table(fetch: FetchJson, patch: str, cdragon_locale: str) -> dict[str, Any] | None:
    """One client string table; None when CommunityDragon has no such patch folder."""
    url = STRINGTABLE_URL.format(root=CDRAGON, patch=patch, locale=cdragon_locale)
    try:
        payload = fetch(url)
    except HTTPError as exc:
        if exc.code == 404:
            return None
        raise TransientError(f"{url}: HTTP {exc.code}") from exc
    except Exception as exc:
        raise TransientError(f"{url}: {exc}") from exc
    entries = payload.get("entries", payload) if isinstance(payload, dict) else None
    return entries if isinstance(entries, dict) else None


def _preferred_key(keys: list[str]) -> str:
    """Among keys that hold the same English text, the Mayhem tooltip key."""
    return sorted(
        keys,
        key=lambda key: (not key.lower().startswith("kiwi_"), not _TOOLTIP_KEY_RE.search(key.lower()), key),
    )[0]


def localize_augments(
    pending: dict[LocaleTextKey, dict[str, Any]],
    fetch: FetchJson,
) -> dict[LocaleTextKey, dict[str, Any]]:
    """Tooltip changes of the newest patch boundary, in every language.

    A string table is 10 MB or more, and 13 languages of two patches is 26 of
    them, so only the newest boundary is read; an older patch keeps its English
    text. The English table finds the string key that holds each tooltip; the
    other languages are then read for that key only, one table at a time.
    """
    results: dict[LocaleTextKey, dict[str, Any]] = {}
    if not pending:
        return results
    newest = max(_patch_order(key[4]) for key in pending)
    reading: dict[LocaleTextKey, dict[str, Any]] = {}
    for key, request in pending.items():
        if _patch_order(key[4]) == newest:
            reading[key] = request
        else:
            results[key] = {"text": {}, "dropped": {"*": "older patch, not read"}, "complete": True}
    if not reading:
        return results

    # Phase 1: the English table of each patch names the key behind each tooltip.
    patches = sorted({patch for key in reading for patch in (key[3], key[4])})
    wanted_texts: dict[str, set[str]] = {patch: set() for patch in patches}
    for key, request in reading.items():
        # An empty text matches every empty string in the table, so it is never looked up.
        wanted_texts[key[3]].update(filter(None, [str(request["before"] or "").strip()]))
        wanted_texts[key[4]].update(filter(None, [str(request["after"] or "").strip()]))
    english_keys: dict[tuple[str, str], str] = {}
    unreadable: dict[str, str] = {}
    for patch in patches:
        try:
            table = read_table(fetch, patch, "en_us")
        except TransientError as exc:
            unreadable[patch] = str(exc)
            continue
        if table is None:
            unreadable[patch] = f"no CommunityDragon folder for patch {patch}"
            continue
        holders: dict[str, list[str]] = {}
        for string_key, value in table.items():
            if isinstance(value, str) and value.strip() in wanted_texts[patch]:
                holders.setdefault(value.strip(), []).append(string_key)
        for text, keys in holders.items():
            english_keys[(patch, text)] = _preferred_key(keys)
        del table

    located: dict[LocaleTextKey, tuple[str, str]] = {}
    for key, request in reading.items():
        base_patch, target_patch = key[3], key[4]
        if base_patch in unreadable or target_patch in unreadable:
            reason = unreadable.get(base_patch) or unreadable[target_patch]
            results[key] = {"text": {}, "dropped": {"*": reason}, "complete": False}
            continue
        before_key = english_keys.get((base_patch, str(request["before"] or "").strip()))
        after_key = english_keys.get((target_patch, str(request["after"] or "").strip()))
        if before_key is None or after_key is None:
            results[key] = {"text": {}, "dropped": {"*": "tooltip not found in the string tables"}, "complete": True}
            continue
        located[key] = (before_key, after_key)

    # Phase 2: each language's table once per patch, keeping only the keys wanted.
    needed: dict[str, set[str]] = {patch: set() for patch in patches}
    for key, (before_key, after_key) in located.items():
        needed[key[3]].add(before_key)
        needed[key[4]].add(after_key)
    values: dict[tuple[str, str], dict[str, str] | None] = {}
    failed: dict[tuple[str, str], str] = {}
    for language in LOCALIZED:
        for patch in patches:
            if not needed[patch]:
                continue
            try:
                table = read_table(fetch, patch, language["cdragon"])
            except TransientError as exc:
                failed[(patch, language["patch"])] = str(exc)
                continue
            values[(patch, language["patch"])] = (
                None
                if table is None
                else {name: table[name] for name in needed[patch] if isinstance(table.get(name), str)}
            )
            del table

    for key, (before_key, after_key) in located.items():
        request = reading[key]
        wanted_before = number_signature(display_localized(request["before"]))
        wanted_after = number_signature(display_localized(request["after"]))
        text: dict[str, dict[str, str]] = {}
        dropped: dict[str, str] = {}
        complete = True
        for language in LOCALIZED:
            code = language["patch"]
            problem = failed.get((key[3], code)) or failed.get((key[4], code))
            if problem:
                dropped[code] = problem
                complete = False
                continue
            localized_before = (values.get((key[3], code)) or {}).get(before_key)
            localized_after = (values.get((key[4], code)) or {}).get(after_key)
            if localized_before is None or localized_after is None:
                dropped[code] = "tooltip missing in this language"
            elif number_signature(display_localized(localized_before)) != wanted_before or number_signature(
                display_localized(localized_after)
            ) != wanted_after:
                dropped[code] = "numbers differ from the English change"
            elif display_localized(localized_before) == display_localized(localized_after):
                dropped[code] = "text did not change in this language"
            else:
                text[code] = {"before": localized_before, "after": localized_after}
        results[key] = {"text": text, "dropped": dropped, "complete": complete}
    return results


# ------------------------------------------------------------- augment names


def augment_name_requests(
    events: list[dict[str, Any]],
    catalog: dict[str, dict[str, str]],
) -> dict[str, str]:
    """Augments shown on the page that no catalog row names in another language.

    canonical id -> English name. An event that already carries a name in any
    other language was snapshotted with the catalog's; one that does not, and
    that the catalog cannot name by id or English name, needs the game's own.
    """
    wanted: dict[str, str] = {}
    for event in events:
        if not isinstance(event, dict) or event.get("entity_type") != "augment":
            continue
        names = event.get("names") or {}
        canonical_id = str(event.get("canonical_id") or "")
        english = str(names.get("en") or "")
        if not canonical_id or not english or any(value for key, value in names.items() if key != "en"):
            continue
        if catalog.get(str(event.get("slug") or "")) or catalog.get(english_key(english)):
            continue
        wanted[canonical_id] = english
    return wanted


_UNTRANSLATED_NAME = re.compile(r"^[A-Za-z0-9_]+_Name$", re.IGNORECASE)


def is_untranslated_name(value: str) -> bool:
    """A string key standing in for a name not yet translated, e.g. `Fortified_Name`.

    A language whose translation has not shipped returns the raw key
    (zh-CN on the 26.23 PBE); showing it would put an internal id on the page.
    """
    return bool(_UNTRANSLATED_NAME.match(value.strip()))


def roster_names(payload: Any) -> dict[str, str]:
    """augmentNameId -> localized name from one language's `cherry-augments.json`."""
    names: dict[str, str] = {}
    for row in payload if isinstance(payload, list) else []:
        if not isinstance(row, dict) or not row.get("augmentNameId"):
            continue
        name = str(row.get("nameTRA") or "").strip()
        if name and not is_untranslated_name(name):
            names[canonical_augment_name_id(str(row["augmentNameId"]))] = name
    return names


def build_augment_names(
    wanted: dict[str, dict[str, str]],
    fetch: FetchJson,
) -> dict[str, dict[str, str]]:
    """{canonical id: {patch locale: name}} for `wanted` ({branch: {id: English name}}).

    A language that cannot be read is left out; the next run asks again.
    """
    result: dict[str, dict[str, str]] = {}
    for branch, ids in sorted(wanted.items()):
        if not ids:
            continue
        for language in LOCALIZED:
            url = (
                f"{CDRAGON}/{branch}/plugins/rcp-be-lol-game-data/global/"
                f"{language['cdragon']}/v1/cherry-augments.json"
            )
            try:
                names = roster_names(fetch(url))
            except Exception as exc:
                print(f"  augment names: {language['patch']} on {branch} not read ({exc})", file=sys.stderr)
                continue
            for canonical_id, english in ids.items():
                name = names.get(canonical_id)
                if name and name.casefold() != english.casefold():
                    result.setdefault(canonical_id, {})[language["patch"]] = name
    return result


# ----------------------------------------------------------------------- run


def read_json(path: Path) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (FileNotFoundError, ValueError):
        return None


def build_document(
    patch_events: dict[str, Any],
    pbe_archive: dict[str, Any],
    catalog: dict[str, dict[str, str]],
    previous: Any,
    fetch: FetchJson,
) -> dict[str, Any]:
    previous_entries: list[dict[str, Any]] = []
    previous_names: dict[str, dict[str, str]] = {}
    if isinstance(previous, dict) and previous.get("guard_version") == GUARD_VERSION:
        previous_entries = previous.get("entries") or []
        previous_names = (previous.get("names") or {}).get("augment") or {}

    live_events = [event for event in patch_events.get("events") or [] if isinstance(event, dict)]
    preview_events = [
        event
        for event in pbe_archive.get("events") or []
        if isinstance(event, dict) and event.get("lifecycle") not in {"landed", "aged_out"}
    ]
    entries = build_entries(text_requests(live_events), previous_entries, fetch)

    wanted = {
        "latest": augment_name_requests(live_events, catalog),
        "pbe": augment_name_requests(preview_events, catalog),
    }
    fresh = build_augment_names(wanted, fetch)
    # A name read before stays until the catalog names the augment itself.
    still_needed = {canonical_id for ids in wanted.values() for canonical_id in ids}
    names = {
        canonical_id: clean
        for canonical_id, value in {**previous_names, **fresh}.items()
        if canonical_id in still_needed
        and (clean := {
            language: name
            for language, name in (value or {}).items()
            if isinstance(name, str) and not is_untranslated_name(name)
        })
    }
    return {
        "schema_version": SCHEMA_VERSION,
        "guard_version": GUARD_VERSION,
        "entries": entries,
        "names": {"augment": dict(sorted(names.items()))},
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=OUTPUT_PATH)
    parser.add_argument("--internal-dir", type=Path, default=INTERNAL_DATA_DIR)
    args = parser.parse_args()

    internal = args.internal_dir
    patch_events = read_json(internal / "patch-events.json") or {}
    pbe_archive = read_json(internal / "pbe-preview.json") or {}
    catalog = catalog_names((read_json(internal / "augments.json") or {}).get("augments"), "slug")
    previous = read_json(args.output)

    document = build_document(patch_events, pbe_archive, catalog, previous, fetch_json)
    payload = json.dumps(document, ensure_ascii=False, indent=2) + "\n"
    if args.output.exists() and args.output.read_text(encoding="utf-8") == payload:
        print("  patch-text-locales.json unchanged")
    else:
        args.output.write_text(payload, encoding="utf-8")
    entries = document["entries"]
    open_entries = [entry for entry in entries if not entry["complete"]]
    print(
        f"  {len(entries)} text changes ({sum(1 for e in entries if e['text'])} readable in other languages, "
        f"{len(open_entries)} to retry); {len(document['names']['augment'])} augment names"
    )
    for entry in entries:
        if entry.get("dropped"):
            print(
                f"    {entry['entity_type']} {entry['canonical_id']} {entry['base_patch']}→{entry['target_patch']}: "
                f"{len(entry['text'])} languages kept, dropped {entry['dropped']}"
            )
    return 0


if __name__ == "__main__":
    sys.exit(main())
