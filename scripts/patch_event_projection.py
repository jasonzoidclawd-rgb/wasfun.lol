#!/usr/bin/env python3
"""Public/presentation projections for CDragon patch-event archives."""

from __future__ import annotations

import copy
import html
import re
from typing import Any

from locale_registry import LOCALES
from generate_pool_rules import (
    comparison_crosses_cycle_boundary,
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
)


def _locale_names(names: dict[str, Any]) -> dict[str, str]:
    """Patch-locale name map; each language falls back to English. Event name maps
    may be keyed by site code (zh-TW), patch locale (zh-tw) or names-map key (ja)."""
    english = str(names.get("en") or "")
    return {
        row["patch"]: str(
            names.get(row["code"]) or names.get(row["patch"]) or names.get(row["key"]) or english
        )
        for row in LOCALES
    }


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


def _event_to_change(event: dict[str, Any], known: dict[str, set[str]]) -> dict[str, Any]:
    entity_type = str(event.get("entity_type") or "unknown")
    names = _locale_names(event.get("names", {}))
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
    return {
        "subject": {key: value for key, value in names.items() if value},
        "text": {"en": _change_text(event)},
        "kind": _kind(event),
        "detectedAt": event.get("detected_at"),
        "isHotfix": _is_hotfix(event),
        "landedFromPbe": bool(event.get("landed_from_pbe")),
        "targets": [target],
        "relatedEntities": [],
        "metrics": [
            {
                "label": field,
                "before": _display(event.get("before", {}).get(field)),
                "after": _display(event.get("after", {}).get(field)),
            }
            for field in event.get("fields_changed", [])
        ],
        "labels": list(event.get("fields_changed", [])),
        "impact": {"damageRelevant": False, "modelSignals": [], "engineRefs": []},
    }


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
    """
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


def _is_aram_item_variant(item_id: int | None) -> bool:
    return item_id is not None and 220_000 <= item_id < 230_000


def _is_mayhem_item_id(item_id: int | None) -> bool:
    """Mirror of `isMayhemItemId` in src/lib/items/catalog.ts: base items and
    their ARAM variants. Every other range is another mode (32xxxx, 44xxxx Arena,
    55xxxx test items, 77xxxx, ...)."""
    return item_id is not None and (item_id < 100_000 or _is_aram_item_variant(item_id))


def _publishable_events(
    events: list[dict[str, Any]],
    live_augments: frozenset[str] = frozenset(),
) -> list[dict[str, Any]]:
    """The events a reader may be shown: truthful numbers, this mode's items.

    The archive keeps every event; this narrows only the public list. A changed
    row keeps its readable fields and goes when none is left. When an item's base
    id and its ARAM variant both changed the same way, only the variant is shown,
    as the item catalog does. A removed augment the catalog lists as live is a
    gap in the game files, not a removal (`live_augments` holds those slugs).
    """
    kept: list[dict[str, Any]] = []
    for event in events:
        if (
            event.get("entity_type") == "augment"
            and event.get("change_kind") == "removed"
            and str(event.get("slug")) in live_augments
        ):
            continue
        if event.get("entity_type") == "item" and event.get("canonical_id") is not None:
            item_id = _item_id(event)
            if item_id is not None and not _is_mayhem_item_id(item_id):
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

    variants = {
        (event.get("slug"), event.get("change_kind"), tuple(event.get("fields_changed", [])))
        for event in kept
        if event.get("entity_type") == "item" and _is_aram_item_variant(_item_id(event))
    }
    return [
        event
        for event in kept
        if not (
            event.get("entity_type") == "item"
            and (item_id := _item_id(event)) is not None
            and item_id < 100_000
            and (event.get("slug"), event.get("change_kind"), tuple(event.get("fields_changed", [])))
            in variants
        )
    ]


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

    events = _publishable_events(
        _dated_events(patch_events, cycle, landed_preview_keys), live_augments,
    )
    groups: dict[str, list[dict[str, Any]]] = {}
    for event in events:
        section = SECTION_BY_ENTITY.get(event.get("entity_type"), "general")
        groups.setdefault(section, []).append(_event_to_change(event, known))
    card["structuredDiff"] = "available"
    card["sections"] = [
        {"id": section, "title": section.replace("_", " ").title(), "changes": changes}
        for section, changes in sorted(groups.items())
    ]
    card["summary"] = _summary(events)
    return card


def build_patch_notes_projection(
    patch_events: dict[str, Any] | None,
    metadata: dict[str, Any] | None,
    *,
    known: dict[str, set[str]] | None = None,
    pbe_archive: dict[str, Any] | None = None,
    live_augments: set[str] | None = None,
) -> dict[str, Any]:
    """Build legacy-compatible cards solely from current CDragon live events.

    `live_augments` (slugs the catalog lists as live today) applies to the open
    patch only: an older patch's removal is a fact about that patch even when the
    augment has since returned.
    """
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
        frozenset(live_augments or ()),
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
) -> dict[str, Any]:
    """Expose only active PBE entries, with links restricted to live entities."""
    if not archive:
        return {"schema_version": 1, "branch": "pbe", "lane": "preview", "status": "unavailable", "events": []}
    events = []
    for event in archive.get("events", []):
        if not isinstance(event, dict) or event.get("landed") or event.get("lifecycle") in {"landed", "aged_out"}:
            continue
        if event.get("source_patch_label") != archive.get("source_patch_label"):
            continue
        projection = {field: copy.deepcopy(event[field]) for field in PUBLIC_EVENT_FIELDS if field in event}
        is_known, href = _href(event, known)
        projection["known"] = is_known
        if href:
            projection["href"] = href
        events.append(projection)
    events.sort(key=lambda event: (
        str(event.get("entity_type", "")), str(event.get("slug", "")), tuple(event.get("fields_changed", [])),
    ))
    return {
        "schema_version": 1,
        "branch": "pbe",
        "lane": "preview",
        "status": archive.get("status", "unavailable"),
        "source_patch_label": archive.get("source_patch_label", ""),
        "observed_at": archive.get("observed_at", ""),
        "events": events,
    }
