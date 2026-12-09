#!/usr/bin/env python3
"""Public/presentation projections for CDragon patch-event archives."""

from __future__ import annotations

import copy
import html
import re
from typing import Any

from locale_registry import LOCALES, LOCALIZED
from mayhem_item_shop import MayhemItemShop, is_mayhem_item_id, mayhem_item_events
from release_manifest import patch_key
from generate_pool_rules import (
    _source_version_key,
    comparison_crosses_cycle_boundary,
    comparison_crosses_patch_boundary,
    comparison_is_patch_adjacent,
    comparison_is_within_one_client_patch,
)


SECTION_BY_ENTITY = {
    "champion": "champions",
    "item": "new_items",
    "augment": "augments",
}
# A patch's change list is only complete if every structural lane was observed
# across its boundary. These are exactly `cdragon_snapshot_diff.ENTITY_TYPES`;
# they are restated rather than imported so that adding a fourth acquisition
# lane is a deliberate decision about what "fully observed" means, not a
# silent tightening of every published patch card.
REQUIRED_STRUCTURAL_LANES = frozenset({"augment", "champion", "item"})
_TAG_RE = re.compile(r"<[^>]+>")
# Value slots (`@CritGranted@`, with the unit `%` it carries) and inline icon
# markers (`%i:scaleCrit%`); the twin of TOKEN_RE in src/lib/patch-notes/pbe.ts.
# Matching any `%...%` pair let the "%" after a slot pair with the next icon marker
# and swallow the words between them.
_TOKEN_RE = re.compile(r"@[^@]+@%?|%i:[^%\s]+%")
_NUMBER_RE = re.compile(r"\d+(?:\.\d+)?")
# "forever" written out in a description: "for 25000 seconds" (see _SENTINEL_AT_LEAST).
_INFINITE_TEXT_RE = re.compile(r"\b\d{5,}(?:\.\d+)?(?=\s+(?:seconds?|secs?|units?)\b)", re.IGNORECASE)
# CDragon reports "forever" as a huge number (a 90 s buff that became 25000 s, a
# range of 25000): a sentinel, not a balance change. Only fields that measure
# time, distance or an effect value can carry one.
_SENTINEL_FIELD_RE = re.compile(r"cooldown|duration|range|effect", re.IGNORECASE)
_SENTINEL_AT_LEAST = 10_000
# Fields whose value is a sentence. CommunityDragon's snapshots hold English only,
# so a language reads one of these changes in its own words only when
# `patch_text_locales.py` found the same change in that language's files.
TEXT_FIELDS: dict[str, frozenset[str]] = {
    "item": frozenset({"description"}),
    "augment": frozenset({"tooltip"}),
}
# The "forever" sentinel (25000) with no English unit word beside it.
# Not `\b`: Chinese and Japanese letters count as word characters, so "25000秒" has none.
_LARGE_NUMBER_RE = re.compile(r"(?<![\d.])\d{5,}(?:\.\d+)?(?!\d)")
PUBLIC_EVENT_FIELDS = (
    "entity_type",
    "canonical_id",
    "slug",
    "names",
    "branch",
    "lane",
    "change_kind",
    "fields_changed",
    "before",
    "after",
    "detected_at",
    "source_patch_label",
    "landed",
    "is_hotfix",
    "known",
    "href",
    "icon",
)


def english_key(name: Any) -> str:
    return "name:" + re.sub(r"\s+", " ", str(name or "")).strip().casefold()


def catalog_names(rows: Any, key_field: str) -> dict[str, dict[str, str]]:
    """Catalog key -> {patch locale: localized name}, from each row's `name_<suffix>` fields.

    An event stores the names its snapshot knew. An entity the catalog had not
    listed yet when it was snapshotted (a removed augment, a new item) carries
    English only, and every language then printed that one English name. Each
    row is also indexed by its English name, because an event's slug is the
    game's id ("poro-charge_-active") and the catalog's is the name's
    ("poro-stampede"); the first row to claim a name keeps it.
    """
    lookup: dict[str, dict[str, str]] = {}
    for row in rows or []:
        if not isinstance(row, dict) or row.get(key_field) is None:
            continue
        names = {
            language["patch"]: row[field].strip()
            for language in LOCALIZED
            if isinstance(row.get(field := f"name_{language['suffix']}"), str) and row[field].strip()
        }
        if not names:
            continue
        lookup[str(row[key_field])] = names
        if row.get("name"):
            lookup.setdefault(english_key(row["name"]), names)
    return lookup


def with_catalog_slugs(archive: dict[str, Any] | None, slug_by_id: dict[str, str]) -> dict[str, Any] | None:
    """The archive with each augment event's slug replaced by the catalog's slug for its id.

    A CommunityDragon snapshot names an augment by a slug made from its id
    (ARAM_ImTheJuggernaut -> im-the-juggernaut), while the catalog, its pages and
    the intel rows use the card's name (titans-resolve). Every slug join in the
    projections (links, live-augment filter, Riot-note labels) needs the catalog's.
    """
    if not archive or not slug_by_id:
        return archive
    events = []
    for event in archive.get("events", []):
        slug = slug_by_id.get(str(event.get("canonical_id"))) if isinstance(event, dict) and event.get("entity_type") == "augment" else None
        events.append({**event, "slug": slug} if slug and slug != event.get("slug") else event)
    return {**archive, "events": events}


def _catalog_entry(
    catalog: dict[str, dict[str, dict[str, str]]] | None,
    event: dict[str, Any],
) -> dict[str, str] | None:
    """The catalog's localized names for an event's entity: by id/slug, else by English name."""
    by_key = (catalog or {}).get(str(event.get("entity_type")))
    if not by_key:
        return None
    canonical_id = str(event.get("canonical_id") or "")
    slug = str(event.get("slug") or "")
    english = (event.get("names") or {}).get("en")
    return (
        by_key.get(canonical_id if event.get("entity_type") == "item" else slug)
        or by_key.get(canonical_id)
        or (by_key.get(english_key(english)) if english else None)
    )


def _locale_names(
    names: dict[str, Any],
    catalog: dict[str, str] | None = None,
) -> dict[str, str]:
    """Patch-locale name map; each language falls back to the catalog, then English.

    Event name maps may be keyed by site code (zh-TW), patch locale (zh-tw) or
    names-map key (ja). `catalog` is the entity's localized names from the live
    catalog, used only for a language the event itself has no name in.
    """
    english = str(names.get("en") or "")
    catalog = catalog or {}
    return {
        row["patch"]: str(
            names.get(row["code"])
            or names.get(row["patch"])
            or names.get(row["key"])
            or catalog.get(row["patch"])
            or english
        )
        for row in LOCALES
    }


def _fill_names(names: dict[str, Any], catalog: dict[str, str]) -> dict[str, Any]:
    """`names` plus the catalog's name for each language it has none in, written
    under the site code the event's own keys use (zh-TW, ja, ...)."""
    filled = dict(names)
    for row in LOCALES:
        if row["suffix"] and not (filled.get(row["code"]) or filled.get(row["patch"]) or filled.get(row["key"])):
            if catalog.get(row["patch"]):
                filled[row["code"]] = catalog[row["patch"]]
    return filled


def _display(value: Any) -> str:
    if isinstance(value, str):
        text = _TOKEN_RE.sub(
            " ",
            _TAG_RE.sub(
                " ",
                html.unescape(value).replace("<br>", " ").replace("<br/>", " "),
            ),
        )
        return re.sub(r"\s+", " ", _INFINITE_TEXT_RE.sub("∞", text)).strip()
    return repr(value)


def display_localized(value: Any) -> str:
    """`_display` for text read from another language's files.

    The English `_display` recognises "forever" by the English word beside it
    ("for 25000 seconds"); no other language shares that word, so any number of
    five digits or more reads as the sentinel here.
    """
    return _LARGE_NUMBER_RE.sub("∞", _display(value))


def game_patch(version: Any) -> str | None:
    """"16.21.8298620+branch.releases-16-21..." -> "16.21": the client patch, whose
    numbering is Data Dragon's (Riot's notes call the same patch 26.21)."""
    key = _source_version_key(version)
    return f"{key[0]}.{key[1]}" if key else None


LocaleTextKey = tuple[str, str, str, str, str]


def locale_text_key(event: dict[str, Any], field: str) -> LocaleTextKey | None:
    """What identifies one text change in `patch-text-locales.json`: the entity,
    the field, and the two client patches it was diffed across. None for a change
    inside one patch (a hotfix), which no per-patch file can show."""
    comparison = event.get("comparison")
    if field not in TEXT_FIELDS.get(str(event.get("entity_type")), frozenset()):
        return None
    if not comparison_crosses_patch_boundary(comparison):
        return None
    base = game_patch(comparison.get("base_version"))
    target = game_patch(comparison.get("target_version"))
    canonical_id = event.get("canonical_id")
    if not base or not target or canonical_id is None:
        return None
    return (str(event["entity_type"]), str(canonical_id), field, base, target)


def locale_text_index(document: Any) -> dict[LocaleTextKey, dict[str, dict[str, str]]]:
    """`patch-text-locales.json` entries by `locale_text_key`; an unreadable file is empty."""
    index: dict[LocaleTextKey, dict[str, dict[str, str]]] = {}
    entries = document.get("entries") if isinstance(document, dict) else None
    for entry in entries if isinstance(entries, list) else []:
        if not isinstance(entry, dict) or not isinstance(entry.get("text"), dict):
            continue
        key = (
            str(entry.get("entity_type")),
            str(entry.get("canonical_id")),
            str(entry.get("field")),
            str(entry.get("base_patch")),
            str(entry.get("target_patch")),
        )
        index[key] = entry["text"]
    return index


def _localized_metric_text(
    event: dict[str, Any],
    field: str,
    index: dict[LocaleTextKey, dict[str, dict[str, str]]],
) -> dict[str, dict[str, str]]:
    """{patch locale: {before, after}} readable text for one text change.

    A language is listed only when its two texts differ once printed: a pair that
    reads the same is a change this language's files do not show.
    """
    key = locale_text_key(event, field)
    if key is None:
        return {}
    texts: dict[str, dict[str, str]] = {}
    for locale, pair in sorted(index.get(key, {}).items()):
        if not isinstance(pair, dict):
            continue
        before = display_localized(pair.get("before"))
        after = display_localized(pair.get("after"))
        if before and after and before != after:
            texts[locale] = {"before": before, "after": after}
    return texts


def _change_text(event: dict[str, Any]) -> str:
    kind = event.get("change_kind")
    if kind == "added":
        return "Added in the CommunityDragon snapshot."
    if kind == "removed":
        return "Removed in the CommunityDragon snapshot."
    fields = event.get("fields_changed", [])
    before = event.get("before", {})
    after = event.get("after", {})
    return "; ".join(
        f"{field}: {_display(before.get(field))} → {_display(after.get(field))}"
        for field in fields
    ) or "Changed in the CommunityDragon snapshot."


def _kind(event: dict[str, Any]) -> str:
    if event.get("change_kind") in {"added", "removed"}:
        return str(event["change_kind"])
    return "changed"


def _href(event: dict[str, Any], known: dict[str, set[str]]) -> tuple[bool, str | None]:
    entity_type = str(event.get("entity_type") or "")
    slug = str(event.get("slug") or "")
    canonical_id = str(event.get("canonical_id") or "")
    key = canonical_id if entity_type == "item" else slug
    if key not in known.get(entity_type, set()):
        return False, None
    route = {"champion": "champions", "item": "items", "augment": "augments"}.get(entity_type)
    return (True, f"/{route}/{key}") if route else (False, None)


def _is_hotfix(event: dict[str, Any]) -> bool:
    """Hotfix by the client versions the event was diffed across.

    Archived events carry a flag computed from the patch label, which marked the
    patch's own changes as hotfixes whenever the previous snapshot had been
    relabelled early. The comparison record decides; the stored flag is only the
    answer for an event with no versions.
    """
    within = comparison_is_within_one_client_patch(event.get("comparison"))
    return bool(event.get("is_hotfix")) if within is None else within


def _event_to_change(
    event: dict[str, Any],
    known: dict[str, set[str]],
    catalog: dict[str, dict[str, dict[str, str]]] | None = None,
    locale_text: dict[LocaleTextKey, dict[str, dict[str, str]]] | None = None,
    riot_notes: dict[tuple[str, str], str] | None = None,
) -> dict[str, Any]:
    entity_type = str(event.get("entity_type") or "unknown")
    names = _locale_names(event.get("names", {}), _catalog_entry(catalog, event))
    is_known, href = _href(event, known)
    target = {
        "type": entity_type,
        "slug": str(event.get("slug") or ""),
        "name": names["en"],
        "known": is_known,
        "names": {key: value for key, value in names.items() if key != "en" and value},
    }
    if href:
        target["href"] = href
    change: dict[str, Any] = {
        "subject": {key: value for key, value in names.items() if value},
        "text": {"en": _change_text(event)},
        "kind": _kind(event),
        "detectedAt": event.get("detected_at"),
        "isHotfix": _is_hotfix(event),
        "landedFromPbe": bool(event.get("landed_from_pbe")),
        "targets": [target],
        "relatedEntities": [],
        "metrics": [
            _metric(event, field, locale_text or {})
            for field in event.get("fields_changed", [])
        ],
        "labels": list(event.get("fields_changed", [])),
        "impact": {"damageRelevant": False, "modelSignals": [], "engineRefs": []},
    }
    # What Riot's article said about this file change (intel_undocumented.py): only
    # "not-listed" (the Mayhem section names it nowhere) and "bugfix" (named only in a
    # bug fix) are labelled; an unread article or an unmatched name gives no label.
    said = (riot_notes or {}).get((
        str(event.get("source_patch_label") or ""), str(event.get("slug") or ""), str(event.get("change_kind") or ""),
    ))
    if entity_type == "augment" and said in ("not-listed", "bugfix"):
        change["riotNotes"] = said
    return change


def _metric(
    event: dict[str, Any],
    field: str,
    locale_text: dict[LocaleTextKey, dict[str, dict[str, str]]],
) -> dict[str, Any]:
    metric: dict[str, Any] = {
        "label": field,
        "before": _display(event.get("before", {}).get(field)),
        "after": _display(event.get("after", {}).get(field)),
    }
    by_locale = _localized_metric_text(event, field, locale_text)
    if by_locale:
        metric["byLocale"] = by_locale
    return metric


def _numbers(value: Any) -> list[float]:
    """Every number in a stored field value, however it is nested.

    Strings count only when the whole string is a number, so a tooltip that
    mentions "250 Gold" contributes nothing.
    """
    if isinstance(value, bool):
        return []
    if isinstance(value, (int, float)):
        return [float(value)]
    if isinstance(value, str):
        try:
            return [float(value)]
        except ValueError:
            return []
    if isinstance(value, (list, tuple)):
        return [number for item in value for number in _numbers(item)]
    if isinstance(value, dict):
        return [number for item in value.values() for number in _numbers(item)]
    return []


def _only_numbers_went_missing(before: Any, after: Any) -> bool:
    """True when two texts match once their numbers are removed and one has fewer.

    CDragon resolves a value slot in one snapshot and leaves it blank in the next
    ("gain 15 Attack Damage" -> "gain  Attack Damage"). Riot changed nothing; the
    file lost a number, and printing the pair would claim a rewrite.
    """
    if not (isinstance(before, str) and isinstance(after, str)):
        return False
    before_text, after_text = _display(before), _display(after)
    if len(_NUMBER_RE.findall(before_text)) == len(_NUMBER_RE.findall(after_text)):
        return False

    def skeleton(text: str) -> str:
        return re.sub(r"\s+", " ", _NUMBER_RE.sub("", text)).strip()

    return skeleton(before_text) == skeleton(after_text)


def _metric_is_publishable(field: str, before: Any, after: Any) -> bool:
    """False for a metric that would print something Riot never shipped.

    Three ways the snapshots lie, none of them a balance change:
      identical text   — the change lived in a @token@ the display strips;
      a value zeroed   — CDragon stopped exposing an ability's numbers, so
                         "1.0 → 0.0" is a gap in the files. Ability data only: a
                         cost that really becomes 0 is a change;
      a huge sentinel  — "forever" stored as 25000;
      a number gone    — a text that only lost the numbers its value slots held.

    `pool.*` (kiwi.bin's list membership and Enabled flag) is never published:
    it is the file's state, and Riot switches augments on and off server-side
    without touching it, so "back in the pool" on a page could be false. It
    stays in the internal events for the patch-day check.
    """
    if field == "pool" or field.startswith("pool."):
        return False
    if _display(before) == _display(after):
        return False
    if _only_numbers_went_missing(before, after):
        return False
    before_numbers = _numbers(before)
    after_numbers = _numbers(after)
    if (
        field.startswith("abilities.")
        and any(before_numbers)
        and after_numbers
        and not any(after_numbers)
    ):
        return False
    if _SENTINEL_FIELD_RE.search(field) and any(
        abs(number) >= _SENTINEL_AT_LEAST for number in before_numbers + after_numbers
    ):
        return False
    return True


def _item_id(event: dict[str, Any]) -> int | None:
    try:
        return int(str(event.get("canonical_id")))
    except ValueError:
        return None


def _publishable_events(
    events: list[dict[str, Any]],
    live_augments: frozenset[str] = frozenset(),
    introduced_earlier: frozenset[str] = frozenset(),
) -> list[dict[str, Any]]:
    """The events a reader may be shown: truthful numbers, this mode's items.

    The archive keeps every event; this narrows only the public list. A changed
    row keeps its readable fields and goes when none is left. Which item rows
    Mayhem sells is `mayhem_item_events`' job (a 22xxxx copy of a base item is
    another mode's row, with its numbers). A removed augment the catalog lists as live is a
    gap in the game files, not a removal (`live_augments` holds those slugs).
    Likewise an augment a release already added in an earlier patch is not new
    in this one when its name key first resolves here (`introduced_earlier`
    holds those CommunityDragon ids; 26.21's 35 were live a patch before the
    live files could name them).
    """
    # The return of an augment whose removal was such a gap is not an addition either
    # (26.24: Echo Cast fell out of one snapshot when Riot renamed its id, and came
    # back on the next run).
    gaps = {
        str(event.get("canonical_id")) for event in events
        if event.get("entity_type") == "augment" and event.get("change_kind") == "removed"
        and str(event.get("slug")) in live_augments
    }
    kept: list[dict[str, Any]] = []
    for event in events:
        if (
            event.get("entity_type") == "augment"
            and event.get("change_kind") in {"added", "removed"}
            and str(event.get("canonical_id")) in gaps
        ):
            continue
        if (
            event.get("entity_type") == "augment"
            and event.get("change_kind") == "added"
            and str(event.get("canonical_id")) in introduced_earlier
        ):
            continue
        if event.get("entity_type") == "item" and event.get("canonical_id") is not None:
            item_id = _item_id(event)
            if item_id is not None and not is_mayhem_item_id(item_id):
                continue
        if event.get("change_kind") in {"added", "removed"}:
            kept.append(event)
            continue
        before = event.get("before", {})
        after = event.get("after", {})
        fields = [
            field
            for field in event.get("fields_changed", [])
            if _metric_is_publishable(field, before.get(field), after.get(field))
        ]
        if fields:
            kept.append({**event, "fields_changed": fields})

    return kept


def _empty_summary() -> dict[str, Any]:
    return {
        "totalChanges": 0,
        "byKind": {},
        "byEntityType": {},
        "byLabel": {},
        "damageRelevant": 0,
    }


def _summary(events: list[dict[str, Any]]) -> dict[str, Any]:
    summary = _empty_summary()
    summary["totalChanges"] = len(events)
    for event in events:
        kind = _kind(event)
        entity_type = str(event.get("entity_type") or "unknown")
        summary["byKind"][kind] = summary["byKind"].get(kind, 0) + 1
        summary["byEntityType"][entity_type] = summary["byEntityType"].get(entity_type, 0) + 1
    return summary


def patch_boundary_lanes(patch_events: dict[str, Any], cycle: str) -> set[str]:
    """Structural lanes whose transition INTO `cycle` was actually observed.

    Only a comparison that crosses the boundary into THIS cycle counts — see
    `comparison_crosses_cycle_boundary`. Three things contribute nothing here,
    however recent or however many: a same-patch refresh, a cross-gap diff, and
    a valid adjacent boundary whose label disagrees with its versions (a
    16.16 -> 16.17 diff stamped "26.18" observed 26.17, not 26.18).

    Two sources of evidence, unioned, both per-lane:

      archive `comparisons` — the authority. Written by the pipeline for every
          snapshot pair it diffed, so a lane that was compared and found
          unchanged still proves its own coverage.
      per-event `comparison` — a fallback for archives written before that
          record existed. An event only exists where something changed, so this
          systematically UNDER-reports (a quiet lane leaves no trace). It can
          therefore only ever add real evidence, never manufacture it.
    """
    lanes: set[str] = set()
    for record in patch_events.get("comparisons", []):
        if not isinstance(record, dict):
            continue
        if str(record.get("source_patch_label") or "") != cycle:
            continue
        if comparison_crosses_cycle_boundary(record, cycle):
            lanes.add(str(record.get("entity_type") or ""))
    for event in patch_events.get("events", []):
        if not isinstance(event, dict):
            continue
        if str(event.get("source_patch_label") or "") != cycle:
            continue
        if comparison_crosses_cycle_boundary(event.get("comparison"), cycle):
            lanes.add(str(event.get("entity_type") or ""))
    return lanes


def whole_patch_diff_available(patch_events: dict[str, Any], cycle: str) -> bool:
    """True only when EVERY required structural lane crossed `cycle`'s boundary.

    A count of zero means two incompatible things, and publishing them the same
    way is what let the site render "0 changes" as if it had checked:

      available   — the previous-patch -> this-patch boundary was observed for
                    champion, augment AND item. The count is then a verified
                    fact, and zero means "verified: nothing changed".
      unavailable — anything less. A multi-patch tracking gap (16.13 -> 16.18),
                    a same-patch refresh (16.18.a -> 16.18.b), coverage of only
                    one or two lanes, or a history entry we only ever had prose
                    for. Nothing is known, so nothing may be counted.

    Partial coverage fails closed on purpose: two observed lanes out of three
    cannot bound what happened in the third, so a summary built from them would
    understate the patch while looking measured.
    """
    return REQUIRED_STRUCTURAL_LANES.issubset(patch_boundary_lanes(patch_events, cycle))


def _metadata_patch(metadata: dict[str, Any]) -> dict[str, Any]:
    """The prose shell of a card, before any structural evidence is applied.

    It starts unavailable with no summary: a card that never reaches the
    evidence check must not be able to publish a count by omission.
    """
    card = {
        "version": metadata.get("version", "unknown"),
        "title": metadata.get("articleTitle", ""),
        "released": str(metadata.get("publishedAt", ""))[:10],
        "sourceUrl": metadata.get("sourceUrl", ""),
        "publishedAt": metadata.get("publishedAt", ""),
        "authors": metadata.get("authors", []),
        "intro": metadata.get("intro", ""),
        "structuredDiff": "unavailable",
        "sections": [],
    }
    # What Riot's own article says about the mode, by name (never counted as changes).
    if isinstance(metadata.get("modeNotes"), dict) and metadata["modeNotes"]:
        card["modeNotes"] = copy.deepcopy(metadata["modeNotes"])
    # Riot's own after-release changes, labelled as Riot's: some never reach the game files.
    if isinstance(metadata.get("midPatchUpdates"), dict) and metadata["midPatchUpdates"].get("entries"):
        card["midPatchUpdates"] = copy.deepcopy(metadata["midPatchUpdates"])
    return card


def _dated_events(
    patch_events: dict[str, Any],
    cycle: str,
    landed_preview_keys: set[tuple[Any, ...]],
) -> list[dict[str, Any]]:
    """Events attributable to `cycle`, by the UNCHANGED event-dating rule.

    A matching label is not evidence of WHEN a change happened: a diff across a
    tracking gap (16.13 -> 16.18) is labelled with its target patch but may hold
    any of the intervening patches' changes. Only an adjacent comparison dates a
    change, by the same rule the augment lifecycle path applies — and adjacency
    deliberately still admits a same-patch hotfix, which did happen in this
    patch. Whether the patch as a WHOLE was observed is a separate question,
    answered by `whole_patch_diff_available`.
    """
    events = [
        {
            **event,
            "landed_from_pbe": (
                event.get("entity_type"),
                event.get("canonical_id"),
                event.get("slug"),
                event.get("change_kind"),
                repr(event.get("after", {})),
            ) in landed_preview_keys,
        }
        for event in patch_events.get("events", [])
        if isinstance(event, dict)
        and event.get("source_patch_label") == cycle
        and comparison_is_patch_adjacent(event.get("comparison"))
    ]
    events.sort(key=lambda event: (
        str(event.get("entity_type", "")),
        str(event.get("slug", "")),
        tuple(event.get("fields_changed", [])),
    ))
    return events


def _apply_structural_evidence(
    card: dict[str, Any],
    patch_events: dict[str, Any],
    cycle: str,
    landed_preview_keys: set[tuple[Any, ...]],
    known: dict[str, set[str]],
    live_augments: frozenset[str] = frozenset(),
    catalog: dict[str, dict[str, dict[str, str]]] | None = None,
    locale_text: dict[LocaleTextKey, dict[str, dict[str, str]]] | None = None,
    augment_introductions: dict[str, str] | None = None,
    riot_notes: dict[tuple[str, str, str], str] | None = None,
    item_shop: MayhemItemShop | None = None,
) -> dict[str, Any]:
    """Attach sections and a summary to a card, but only with the evidence.

    Without whole-patch coverage the card publishes neither: a partial change
    list beside an "unavailable" marker still reads as "here is what changed",
    which is the claim we cannot make. The underlying events stay in the
    internal archive and stay individually dateable either way.
    """
    if not whole_patch_diff_available(patch_events, cycle):
        card["structuredDiff"] = "unavailable"
        card["sections"] = []
        card.pop("summary", None)
        return card

    events, other_mode_items = mayhem_item_events(
        _without_riot_listed_augments(
            _publishable_events(
                _dated_events(patch_events, cycle, landed_preview_keys),
                live_augments,
                _introduced_before(augment_introductions, cycle),
            ),
            card.get("modeNotes"),
        ),
        item_shop,
    )
    groups: dict[str, list[dict[str, Any]]] = {}
    for event in events:
        section = SECTION_BY_ENTITY.get(event.get("entity_type"), "general")
        groups.setdefault(section, []).append(_event_to_change(event, known, catalog, locale_text, riot_notes))
    card["structuredDiff"] = "available"
    card["sections"] = [
        {"id": section, "title": section.replace("_", " ").title(), "changes": changes}
        for section, changes in sorted(groups.items())
    ]
    card["summary"] = _summary(events)
    # Item rows the Mayhem shop does not sell (Summoner's Rift quests and wards,
    # Arena and other modes' copies): counted so the page can say they were left out.
    if other_mode_items:
        card["otherModeItems"] = other_mode_items
    else:
        card.pop("otherModeItems", None)
    return card


def _name_token(value: object) -> str:
    return re.sub(r"[^0-9a-z]+", "", str(value or "").lower())


def _without_riot_listed_augments(
    events: list[dict[str, Any]],
    mode_notes: object,
) -> list[dict[str, Any]]:
    """Drop the augment additions and removals Riot's own Mayhem list already names.

    The page prints Riot's lists (`modeNotes.mayhem`) above the file changes, with
    Riot as their source. Counting the same augments again from the game files
    put "2 removed" under Riot's "13 removed" (26.21: the files kept 11 of them)
    and listed High Roller twice. The file rows that remain are what Riot's
    list does not say: changed augments, and any addition or removal it omits.
    """
    mayhem = (mode_notes or {}).get("mayhem") if isinstance(mode_notes, dict) else None
    if not isinstance(mayhem, dict):
        return events
    listed = {
        "added": {
            _name_token(row.get("name") if isinstance(row, dict) else row)
            for row in mayhem.get("newAugments") or []
        },
        "removed": {
            _name_token(row.get("name") if isinstance(row, dict) else row)
            for row in mayhem.get("removedAugments") or []
        },
    }
    kept = []
    for event in events:
        kind = event.get("change_kind")
        if event.get("entity_type") == "augment" and kind in listed:
            names = event.get("names") if isinstance(event.get("names"), dict) else {}
            name = names.get("en") or (event.get("before") or {}).get("name") or (event.get("after") or {}).get("name")
            if _name_token(name) in listed[kind] - {""}:
                continue
        kept.append(event)
    return kept


def _introduced_before(introductions: dict[str, str] | None, cycle: str) -> frozenset[str]:
    """Augment ids a release added in a patch older than `cycle`."""
    target = patch_key(cycle)
    if target is None:
        return frozenset()
    return frozenset(
        augment_id
        for augment_id, patch in (introductions or {}).items()
        if (key := patch_key(patch)) is not None and key < target
    )


def build_patch_notes_projection(
    patch_events: dict[str, Any] | None,
    metadata: dict[str, Any] | None,
    *,
    known: dict[str, set[str]] | None = None,
    pbe_archive: dict[str, Any] | None = None,
    live_augments: set[str] | None = None,
    catalog: dict[str, dict[str, dict[str, str]]] | None = None,
    locale_text: dict[str, Any] | None = None,
    augment_introductions: dict[str, str] | None = None,
    riot_notes: dict[tuple[str, str, str], str] | None = None,
    item_shop: MayhemItemShop | None = None,
) -> dict[str, Any]:
    """Build legacy-compatible cards solely from current CDragon live events.

    `live_augments` (slugs the catalog lists as live today) applies to the open
    patch only: an older patch's removal is a fact about that patch even when the
    augment has since returned. `catalog` ({entity type: {key: {patch locale:
    name}}}, see `catalog_names`) names an entity in a language its event has no
    name for; `locale_text` is the parsed `patch-text-locales.json`, the same
    change's text in each language. `augment_introductions` ({CommunityDragon
    id: patch}, the release manifest's additions) keeps an augment off a later
    patch's "added" list. `riot_notes` ({(patch, augment slug, change kind):
    "not-listed" | "bugfix"}, `intel_undocumented.riot_status_index`) labels the
    augment changes Riot's Mayhem section did not describe. `item_shop`
    (`mayhem_item_shop`) keeps only the item rows Mayhem sells.
    """
    text_index = locale_text_index(locale_text)
    patch_events = patch_events or {}
    metadata = metadata or {}
    known = known or {"champion": set(), "item": set(), "augment": set()}
    current_cycle = str(patch_events.get("current_open_cycle") or metadata.get("patch") or "unknown")
    landed_preview_keys = {
        (
            event.get("entity_type"),
            event.get("canonical_id"),
            event.get("slug"),
            event.get("change_kind"),
            repr(event.get("after", {})),
        )
        for event in (pbe_archive or {}).get("events", [])
        if isinstance(event, dict) and event.get("lifecycle") == "landed"
    }
    current_metadata = next(
        (entry for entry in metadata.get("patches", []) if entry.get("version") == current_cycle),
        {},
    )
    current = _metadata_patch(current_metadata)
    current.update({
        "version": current_cycle,
        "title": current_metadata.get("articleTitle") or f"League of Legends Patch {current_cycle}",
        "released": str(current_metadata.get("publishedAt") or patch_events.get("observed_at") or "")[:10],
        "publishedAt": current_metadata.get("publishedAt") or patch_events.get("observed_at") or "",
    })
    _apply_structural_evidence(
        current, patch_events, current_cycle, landed_preview_keys, known,
        frozenset(live_augments or ()), catalog, text_index, augment_introductions, riot_notes,
        item_shop,
    )
    # A patch does not become unmeasured by scrolling off the top. The archive
    # keeps every comparison and event under its own patch label, so a patch
    # whose boundary WAS observed keeps its verified count after rollover, and
    # one that was only ever prose stays unavailable.
    history = [
        _apply_structural_evidence(
            _metadata_patch(entry),
            patch_events,
            str(entry.get("version") or ""),
            landed_preview_keys,
            known,
            catalog=catalog,
            locale_text=text_index,
            augment_introductions=augment_introductions,
            riot_notes=riot_notes,
            item_shop=item_shop,
        )
        for entry in metadata.get("patches", [])
        if entry.get("version") != current_cycle
    ]
    return {
        # DECISION: v3, because the SEMANTIC contract changed. `structuredDiff`
        # is now required on every card, and an absent `summary` means "not
        # measured" rather than "nothing to report" — a difference a downstream
        # reader must be able to detect, and cannot infer from the payload
        # alone.
        #
        # Compatibility evidence, separately: `summary` was already optional in
        # v2 (`PatchNote.summary?` in src/lib/types.ts, and the
        # `summary?.byKind ?? {}` reads in src/lib/patch-notes/seo.ts), so the
        # bump costs no migration. That lowers the risk of the marker; it is not
        # a reason to skip it.
        "schema_version": 3,
        "patch": current_cycle,
        "source": "CommunityDragon snapshot diffs",
        "sourceKind": "cdragon-structured-diff-v1",
        "status": patch_events.get("status", "unavailable"),
        "sourceUrl": current.get("sourceUrl", ""),
        "scraped_at": patch_events.get("observed_at", ""),
        "patches": [current, *history],
    }


def build_preview_projection(
    archive: dict[str, Any] | None,
    known: dict[str, set[str]],
    catalog: dict[str, dict[str, dict[str, str]]] | None = None,
    shipped_augment_ids: set[str] | frozenset[str] = frozenset(),
    item_shop: MayhemItemShop | None = None,
) -> dict[str, Any]:
    """Expose only active PBE entries, with links restricted to live entities.

    An entity the live catalog already names in a language gets that name in the
    preview too; an unreleased one keeps the names its snapshot carries.

    The PBE diff runs against the live CommunityDragon files, which can lag the
    game: 26.21's 35 augments are live, but the live files still had no readable
    name for them, so the 26.22 PBE listed all 35 as "added". An augment the
    game has already shipped (`shipped_augment_ids`, CommunityDragon ids of the
    catalog's live, disabled and removed rows) is not an upcoming addition.

    Item rows are only the ones the Mayhem shop sells (`item_shop`); the 27.1 PBE
    listed 44 items, among them jungle quests, wards and three Redemptions.
    """
    if not archive:
        return {"schema_version": 1, "branch": "pbe", "lane": "preview", "status": "unavailable", "events": []}
    active = [
        event for event in archive.get("events", [])
        if isinstance(event, dict)
        and not event.get("landed") and event.get("lifecycle") not in {"landed", "aged_out"}
        and event.get("source_patch_label") == archive.get("source_patch_label")
    ]
    active, other_mode_items = mayhem_item_events(active, item_shop)
    events = []
    for event in active:
        if (
            event.get("entity_type") == "augment"
            and event.get("change_kind") == "added"
            and str(event.get("canonical_id")) in shipped_augment_ids
        ):
            continue
        projection = {field: copy.deepcopy(event[field]) for field in PUBLIC_EVENT_FIELDS if field in event}
        in_catalog = _catalog_entry(catalog, event)
        if in_catalog and isinstance(projection.get("names"), dict):
            projection["names"] = _fill_names(projection["names"], in_catalog)
        is_known, href = _href(event, known)
        projection["known"] = is_known
        if href:
            projection["href"] = href
        events.append(projection)
    events.sort(key=lambda event: (
        str(event.get("entity_type", "")), str(event.get("slug", "")), tuple(event.get("fields_changed", [])),
    ))
    preview = {
        "schema_version": 1,
        "branch": "pbe",
        "lane": "preview",
        "status": archive.get("status", "unavailable"),
        "source_patch_label": archive.get("source_patch_label", ""),
        "observed_at": archive.get("observed_at", ""),
        "events": events,
    }
    if other_mode_items:
        preview["otherModeItems"] = other_mode_items
    return preview
