#!/usr/bin/env python3
"""Assemble the internal augment catalog from authoritative Step 2-4 feeds.

Step 5 intentionally does not scrape. It composes committed artifacts:

- CDragon base catalog for definitions.
- Wiki feed for display text, notes, and availability evidence.
- arammayhem win-rate feed for win_rate only.
- Existing augments.json for classifier-owned / curated carry-forward fields.
"""

from __future__ import annotations

import argparse
import copy
import json
import re
from collections import Counter
from pathlib import Path

from apply_removed_augment_tombstones import REMOVED_TOMBSTONES
from data_paths import INTERNAL_DATA_DIR
from locale_registry import NAME_FIELD_BY_KEY
from release_manifest import (
    RELEASE_MANIFEST_PATH,
    RIOT_RELEASES_PATH,
    ReleaseManifests,
    as_manifest_list,
    provider_covers_patch,
    provider_games as provider_games_on_patch,
)


AUGMENTS_PATH = INTERNAL_DATA_DIR / "augments.json"
BASE_CATALOG_PATH = INTERNAL_DATA_DIR / "augment-base-catalog.json"
WIKI_FEED_PATH = INTERNAL_DATA_DIR / "augment-wiki-feed.json"
WINRATE_FEED_PATH = INTERNAL_DATA_DIR / "augment-winrate-feed.json"
TENCENT_FEED_PATH = INTERNAL_DATA_DIR / "augment-tencent-feed.json"
IDENTITY_MAP_PATH = INTERNAL_DATA_DIR / "augment-identity-map.json"
PATCH_EVENTS_PATH = INTERNAL_DATA_DIR / "patch-events.json"
META_PATH = INTERNAL_DATA_DIR / "meta.json"
PATCH_METADATA_PATH = INTERNAL_DATA_DIR / "patch-metadata.json"
STATS_FEED_PATH = INTERNAL_DATA_DIR / "augment-stats-feed.json"

CDRAGON_CDN_BASE = (
    "https://raw.communitydragon.org/latest/plugins/"
    "rcp-be-lol-game-data/global/default/"
)

AVAILABILITY_STATUSES = {
    "confirmed_live",
    "candidate_registry_present",
    "disabled",
    "removed",
    "unverified_legacy",
    "conflict",
}

AVAILABILITY_STATUS_ORDER = [
    "confirmed_live",
    "candidate_registry_present",
    "disabled",
    "removed",
    "unverified_legacy",
    "conflict",
]

LOCALE_FIELDS = dict(NAME_FIELD_BY_KEY)


def read_json(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path: Path, data: dict) -> None:
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def normalize(value: str) -> str:
    return re.sub(r"[^a-z0-9]", "", value.lower())


def slugify(value: str) -> str:
    text = value.strip().lower()
    text = re.sub(r"[''`]", "", text)
    text = re.sub(r"[^a-z0-9]+", "-", text)
    return text.strip("-")


def slug_from_augment_id(augment_id: str) -> str:
    value = augment_id.removeprefix("ARAM_")
    value = re.sub(r"([a-z0-9])([A-Z])", r"\1-\2", value)
    value = re.sub(r"([A-Z]+)([A-Z][a-z])", r"\1-\2", value)
    return slugify(value)


def cdragon_asset_url(path: str | None) -> str:
    if not path:
        return ""
    if path.startswith("http://") or path.startswith("https://"):
        return path
    normalized = path.lstrip("/")
    if normalized.startswith("lol-game-data/assets/"):
        normalized = normalized[len("lol-game-data/assets/"):]
    return CDRAGON_CDN_BASE + normalized.lower()


def preferred_icon_url(icon: dict | str | None) -> str:
    if isinstance(icon, str):
        return cdragon_asset_url(icon)
    if not isinstance(icon, dict):
        return ""
    # CommunityDragon no longer serves most `_large` files (the Arena row's
    # iconLarge is stale and 404s), while `_small` and the roster path resolve.
    return cdragon_asset_url(icon.get("small") or icon.get("rosterSmall") or icon.get("large"))


def currently_disabled(notes: list[str]) -> bool:
    return any("currently disabled" in note.lower() for note in notes)


def wiki_signal(wiki_row: dict | None, definition_placeholder: bool) -> dict:
    if not isinstance(wiki_row, dict):
        return {
            "present": False,
            "status": "absent",
            "availabilityNotes": [],
            "hasDescription": False,
            "hasNotes": False,
            "wikiFetchedAt": None,
        }

    notes = wiki_row.get("wikiAvailabilityNotes") or []
    notes = notes if isinstance(notes, list) else []
    disabled = currently_disabled(notes)
    has_description = bool(wiki_row.get("wikiDescription"))
    has_notes = bool(wiki_row.get("wikiNotes"))
    has_rarity = bool(wiki_row.get("wikiRarity"))
    live_evidence = not definition_placeholder and not disabled and (
        has_description or has_notes or has_rarity or bool(notes)
    )
    status = "disabled" if disabled else "live" if live_evidence else "no_signal"

    return {
        "present": True,
        "status": status,
        "availabilityNotes": notes,
        "hasDescription": has_description,
        "hasNotes": has_notes,
        "wikiFetchedAt": wiki_row.get("wikiFetchedAt"),
    }


def resolve_availability(
    *,
    augment_id: str | None,
    slug: str,
    cdragon_present: bool,
    kiwi_present: bool = False,
    kiwi_keys: list[str] | None = None,
    kiwi_tokens: list[str] | None = None,
    kiwi_pool: bool | None = None,
    wiki_row: dict | None,
    definition_placeholder: bool,
    tombstone_removed: bool,
    patch_removed: bool = False,
    tencent_status: str | None = None,
    telemetry_status: str | None = None,
    existing_lifecycle: str | None = None,
    release_removed: bool = False,
    release_signal: dict | None = None,
    diff_needs_second_source: bool = False,
    release_added: bool = False,
    provider_games: int | None = None,
    provider_unplayed: bool = False,
) -> dict:
    """Resolve availability.status according to the spec's ordering.

    `release_removed` / `release_added` / `release_signal` /
    `diff_needs_second_source` come from an active release manifest
    (release_manifest.py). `release_added` is a listed addition still inside its
    corroboration window or corroborated by real data: registry presence plus
    that listing is live evidence, like a kiwi key or the wiki table.

    `provider_games` is the statistics provider's game count with the augment on
    the patch being played (release_manifest.provider_games). It only releases
    a tombstone that no current source backs: real play outranks a removal an
    earlier run left behind (26.21: Pursuit of Power, Pat On The Back), and it
    overrides a "currently disabled" note that only the wiki carries. An
    official removal or disable still wins, and it makes no row live by itself.

    `kiwi_pool` is whether kiwi.bin's AugmentList offers the augment (None when
    the list could not be read); `provider_unplayed` is true when the provider's
    statistics cover the patch being played and count no real play with it. A
    row every other rule would call live is "disabled" when Riot's list does not
    offer it and nobody played it (26.23: 25 augments kept by a name key alone).
    Never "removed": that is Riot's to announce. It leaves no tombstone, so the
    row is live again as soon as the list offers it or the provider counts play.
    """

    wiki = wiki_signal(wiki_row, definition_placeholder)
    live_sources: list[str] = []
    disabled_sources: list[str] = []
    removed_sources: list[str] = []
    stale_removed_sources: list[str] = []

    if tombstone_removed:
        stale_removed_sources.append("tombstone")
    # While a release manifest is active, a name-key removal it does not list
    # needs a second removed/disabled source (26.21: Multishot).
    diff_removes = patch_removed and not diff_needs_second_source
    if diff_removes:
        removed_sources.append("cdragon_diff")
    if release_removed:
        removed_sources.append("release_manifest")
    elif release_added:
        live_sources.append("release_manifest")
    if wiki["status"] == "disabled":
        disabled_sources.append("wiki")
    elif wiki["status"] == "live":
        live_sources.append("wiki")
    if tencent_status == "removed":
        removed_sources.append("tencent")
    elif tencent_status == "disabled":
        disabled_sources.append("tencent")
    elif tencent_status == "live":
        live_sources.append("tencent")
    if telemetry_status == "removed":
        removed_sources.append("telemetry")
    elif telemetry_status == "disabled":
        disabled_sources.append("telemetry")
    elif telemetry_status in {"live", "observed_live", "observed_bug_mechanism"}:
        live_sources.append("telemetry")

    # Tencent official removed/disabled sections are stronger than a stale wiki
    # row. Only observed live telemetry should conflict with an official
    # non-current source; wiki text alone does not keep an augment offerable.
    observed_live_sources = [s for s in live_sources if s == "telemetry"]

    # The wiki's "currently disabled" note is hand-kept and nothing in the game
    # files mirrors it: Riot switches an augment off and on server-side while
    # kiwi.bin keeps listing it (26.22: nine listed, none played). So when the
    # wiki is the only source saying disabled and the provider counts real games
    # on the patch being played, the note is stale and play wins.
    wiki_disable_released = (
        provider_games is not None
        and disabled_sources == ["wiki"]
        and not removed_sources
        and not diff_removes
    )
    if wiki_disable_released:
        disabled_sources.remove("wiki")

    tombstone_released = (
        provider_games is not None
        and bool(stale_removed_sources)
        and not (removed_sources or disabled_sources)
    )
    if tombstone_released or wiki_disable_released:
        live_sources.append("provider")

    if definition_placeholder:
        status = "candidate_registry_present"
    elif diff_removes:
        status = "removed"
    elif (disabled_sources or removed_sources) and observed_live_sources:
        status = "conflict"
    elif disabled_sources:
        status = "disabled"
    elif removed_sources:
        status = "removed"
    elif stale_removed_sources and not tombstone_released:
        status = "removed"
    elif cdragon_present and (
        kiwi_present or wiki["status"] == "live" or tencent_status == "live" or "release_manifest" in live_sources
    ):
        # CDragon-primary: first-party registry presence plus a Mayhem kiwi
        # stringtable entry is sufficient live evidence. Wiki/Tencent and a
        # reviewed manifest addition remain additive corroboration signals and
        # every removal/disable/tombstone branch above still wins.
        if kiwi_pool is False and provider_unplayed:
            disabled_sources.append("kiwi_pool")
            status = "conflict" if observed_live_sources else "disabled"
        else:
            status = "confirmed_live"
    elif cdragon_present:
        status = "candidate_registry_present"
    elif wiki["status"] == "live":
        status = "conflict"
    else:
        status = "unverified_legacy"

    signals = {
        "cdragon_registry": {
            "present": cdragon_present,
            "augmentId": augment_id,
            "definitionPlaceholder": definition_placeholder,
        },
        "kiwi": {
            "present": kiwi_present,
            "keys": kiwi_keys or [],
            "tokens": kiwi_tokens or [],
            **({} if kiwi_pool is None else {"pool": kiwi_pool}),
        },
        "wiki": wiki,
        "tencent": {"status": tencent_status},
        "telemetry": {"status": telemetry_status},
        "cdragon_diff": (
            {"removed": patch_removed, "heldForSecondSource": True}
            if patch_removed and not diff_removes
            else {"removed": patch_removed}
        ),
        "tombstone": {"removed": tombstone_removed},
        "existing_catalog": {"slug": slug, "lifecycle": existing_lifecycle},
        "resolution": {
            "liveSources": live_sources,
            "disabledSources": disabled_sources,
            "removedSources": removed_sources + stale_removed_sources,
        },
    }
    if release_signal is not None:
        signals["release_manifest"] = release_signal
    if tombstone_released or wiki_disable_released:
        signals["provider"] = {
            "games": provider_games,
            **({"releasedTombstone": True} if tombstone_released else {}),
            **({"releasedWikiDisable": True} if wiki_disable_released else {}),
        }
    return {"status": status, "signals": signals}


def lifecycle_for_availability(status: str, *, definition_placeholder: bool = False) -> str:
    """Map resolved availability to the existing lifecycle vocabulary."""

    if status not in AVAILABILITY_STATUSES:
        raise ValueError(f"Unsupported availability.status: {status}")
    if status == "confirmed_live":
        return "active"
    if status in {"removed", "disabled", "unverified_legacy", "conflict", "candidate_registry_present"}:
        return "removed"
    raise ValueError(f"Unsupported availability.status: {status}")


def build_identity_indexes(identity_map: dict) -> tuple[dict[str, str], dict[str, str]]:
    slug_to_augment_id: dict[str, str] = {}
    primary_slug_by_id: dict[str, str] = {}

    for mapping in identity_map.get("mappings", []):
        augment_id = mapping.get("augmentId")
        if not augment_id:
            continue
        sources = (mapping.get("sources") or {}).get("internal_augments") or []
        cdragon = mapping.get("cdragon") if isinstance(mapping.get("cdragon"), dict) else {}
        cdragon_name = cdragon.get("name", "")

        for source in sources:
            slug = source.get("slug")
            if slug:
                slug_to_augment_id[slug] = augment_id

        if not sources:
            continue

        def source_rank(source: dict) -> tuple[int, int]:
            lifecycle = source.get("lifecycle")
            name_matches = normalize(source.get("name", "")) == normalize(cdragon_name)
            return (0 if lifecycle != "removed" else 1, 0 if name_matches else 1)

        primary = sorted(sources, key=source_rank)[0]
        if primary.get("slug"):
            primary_slug_by_id[augment_id] = primary["slug"]

    return slug_to_augment_id, primary_slug_by_id


def removed_snapshot_event_slugs(patch_events: dict) -> set[str]:
    """Keys of CDragon removal events: the event slug AND the registry id.

    A diff event's slug is derived from the registry id (`PoroCharge_Active` →
    `poro-charge_-active`), while the catalog row keeps its display slug
    (`poro-stampede`). Matching on the slug alone silently dropped such
    removals (26.21 dry run, 2026-10-12), so the registry id is a key too and
    callers test both the row's slug and its augmentId.
    """
    keys: set[str] = set()
    for event in patch_events.get("events", []):
        if event.get("entity_type") == "augment" and event.get("change_kind") == "removed":
            for key in (event.get("slug"), event.get("canonical_id")):
                if key:
                    keys.add(key)
    return keys


def is_patch_removed(slug: str | None, augment_id: str | None, removed_keys: set[str]) -> bool:
    return bool((slug and slug in removed_keys) or (augment_id and augment_id in removed_keys))


def preserved_flags(existing_row: dict | None, lifecycle: str) -> dict:
    existing_flags = copy.deepcopy((existing_row or {}).get("flags") or {})
    for key in (
        "lifecycle",
        "availability_override",
        "availability_label",
        "availability_source",
        "availability_observed_at",
    ):
        existing_flags.pop(key, None)
    existing_flags["system_breaker"] = bool(existing_flags.get("system_breaker"))
    existing_flags["lifecycle"] = lifecycle
    return existing_flags


def tombstone_came_from_a_held_diff(existing_signals: dict | None) -> bool:
    """A tombstone an earlier run wrote while the CDragon diff was held.

    Before 2026-10-21 a held name-key removal still counted as a tombstone for
    an existing row, so main published Multishot as removed by the tombstone
    alone. Such a tombstone is the held diff itself, not a second source.
    """

    if not isinstance(existing_signals, dict):
        return False
    diff = existing_signals.get("cdragon_diff")
    resolution = existing_signals.get("resolution")
    return (
        isinstance(diff, dict)
        and diff.get("heldForSecondSource") is True
        and isinstance(resolution, dict)
        and resolution.get("removedSources") == ["tombstone"]
    )


def existing_removed_is_tombstone(
    existing_row: dict | None,
    slug: str,
    removed_slugs: set[str],
    wiki_row: dict | None,
    *,
    diff_needs_second_source: bool = False,
) -> bool:
    """Treat old removed lifecycle as tombstone evidence unless wiki now says disabled.

    A current-patch name-key removal is tombstone evidence only when the diff
    may remove on its own; while a release manifest holds it for a second
    source, the row's own history decides.
    """

    if is_patch_removed(slug, (existing_row or {}).get("augmentId"), removed_slugs) and not diff_needs_second_source:
        return True
    if not existing_row:
        return False
    existing_availability = existing_row.get("availability") if isinstance(existing_row.get("availability"), dict) else None
    existing_signals = existing_availability.get("signals") if isinstance(existing_availability, dict) else None
    existing_tombstone = existing_signals.get("tombstone") if isinstance(existing_signals, dict) else None
    if isinstance(existing_tombstone, dict) and isinstance(existing_tombstone.get("removed"), bool):
        if not existing_tombstone["removed"]:
            return False
        if tombstone_came_from_a_held_diff(existing_signals):
            return False
        return existing_availability.get("status") in {"removed", "disabled"}
    if existing_row.get("flags", {}).get("lifecycle") != "removed":
        return False
    notes = (wiki_row or {}).get("wikiAvailabilityNotes") or []
    return not currently_disabled(notes if isinstance(notes, list) else [])


# Riot's ability-upgrade augments (the player picks which ability) read like this on the wiki; the curated
# `type` of an existing row always wins, so this only decides a new augment's starting type.
ABILITY_UPGRADE_OPENINGS = ("Upgrades one of your champion's abilities", "Modifies one of your champion's abilities")


def default_type(wiki_row: dict | None) -> str:
    text = ((wiki_row or {}).get("wikiDescription") or "").strip()
    return "ability" if text.startswith(ABILITY_UPGRADE_OPENINGS) else "standalone"


def field_provenance(base_provenance: dict, wiki_row: dict | None, has_win_rate: bool, existing_row: dict | None) -> dict:
    provenance = copy.deepcopy(base_provenance)
    provenance["availability"] = "resolved:assemble_augments"
    provenance["wikiDescription"] = "wiki:augment-wiki-feed" if wiki_row and wiki_row.get("wikiDescription") else ""
    provenance["wikiNotes"] = "wiki:augment-wiki-feed" if wiki_row is not None else ""
    provenance["wikiAvailabilityNotes"] = "wiki:augment-wiki-feed" if wiki_row is not None else ""
    provenance["win_rate"] = "arammayhem:augment-winrate-feed" if has_win_rate else "arammayhem:augment-winrate-feed:null"
    provenance["kit_tags"] = "existing:data/internal/augments.json" if existing_row else "new:empty-unclassified"
    provenance["flags.system_breaker"] = "existing:data/internal/augments.json" if existing_row else "new:false"
    provenance["flags.lifecycle"] = "derived:availability.status"
    provenance["type"] = ("existing:data/internal/augments.json" if existing_row
                          else f"new:{default_type(wiki_row)}-default-from-wiki")
    return provenance


def build_cdragon_row(
    *,
    base: dict,
    existing_row: dict | None,
    slug: str,
    wiki_row: dict | None,
    win_rate: float | int | None,
    has_win_rate: bool,
    availability: dict,
) -> dict:
    names = base.get("names") if isinstance(base.get("names"), dict) else {}
    lifecycle = lifecycle_for_availability(
        availability["status"],
        definition_placeholder=bool(base.get("definitionPlaceholder")),
    )
    # Preserve curated display labels, but never carry a corrupted Riot rules
    # template forward after the authoritative base catalog has been repaired.
    prior_name = (existing_row or {}).get("name")
    display_name = (
        prior_name
        if isinstance(prior_name, str)
        and prior_name.strip()
        and not re.search(r"<[A-Za-z/][^>]*>|@[^@\s]+@", prior_name)
        else base.get("name", "")
    )
    row = {
        "augmentId": base["augmentId"],
        "slug": slug,
        "name": base.get("name", ""),
        "displayName": display_name,
        "rarity": base.get("rarity", ""),
        "cdragonRarity": base.get("rarity", ""),
        "icon": preferred_icon_url(base.get("icon")),
        "cdragonIcon": copy.deepcopy(base.get("icon", {})),
        "names": copy.deepcopy(names),
        "effectText": copy.deepcopy(base.get("effectText", {})),
        "effectTextByLocale": copy.deepcopy(base.get("effectTextByLocale", {})),
        "canonicalTooltip": (base.get("effectText") or {}).get("tooltip", ""),
        "dataValues": copy.deepcopy(base.get("dataValues", {})),
        "calculations": copy.deepcopy(base.get("calculations", {})),
        "definitionPlaceholder": bool(base.get("definitionPlaceholder")),
        "wikiNotes": copy.deepcopy((wiki_row or {}).get("wikiNotes", [])),
        "wikiAvailabilityNotes": copy.deepcopy((wiki_row or {}).get("wikiAvailabilityNotes", [])),
        "wikiFetchedAt": (wiki_row or {}).get("wikiFetchedAt"),
        "win_rate": win_rate if has_win_rate else None,
        "kit_tags": copy.deepcopy((existing_row or {}).get("kit_tags") or []),
        "flags": preserved_flags(existing_row, lifecycle),
        "type": (existing_row or {}).get("type") or default_type(wiki_row),
        "availability": availability,
        "cdragon": copy.deepcopy(base.get("cdragon", {})),
        "provenance": field_provenance(base.get("provenance", {}), wiki_row, has_win_rate, existing_row),
    }
    for locale, output_field in LOCALE_FIELDS.items():
        existing_localized = (existing_row or {}).get(output_field, "")
        if availability["status"] == "removed" and existing_localized:
            row[output_field] = existing_localized
        else:
            row[output_field] = names.get(locale) or existing_localized
    if wiki_row and wiki_row.get("wikiDescription"):
        row["wikiDescription"] = wiki_row["wikiDescription"]
    if wiki_row and wiki_row.get("wikiRarity"):
        row["wikiRarity"] = wiki_row["wikiRarity"]
    return row


def build_legacy_row(
    *,
    existing_row: dict,
    augment_id: str | None,
    cdragon_present: bool,
    wiki_row: dict | None,
    win_rate: float | int | None,
    has_win_rate: bool,
    availability: dict,
) -> dict:
    definition_placeholder = bool(
        ((availability.get("signals") or {}).get("cdragon_registry") or {}).get("definitionPlaceholder")
    )
    lifecycle = lifecycle_for_availability(
        availability["status"],
        definition_placeholder=definition_placeholder,
    )
    row = copy.deepcopy(existing_row)
    if augment_id:
        row["augmentId"] = augment_id
    row["win_rate"] = win_rate if has_win_rate else None
    row["kit_tags"] = copy.deepcopy(row.get("kit_tags") or [])
    row["flags"] = preserved_flags(row, lifecycle)
    row["type"] = row.get("type", "standalone")
    row["availability"] = availability
    row["legacyCatalogRow"] = True
    row["provenance"] = {
        "definition": "existing:data/internal/augments.json",
        "availability": "resolved:assemble_augments",
        "win_rate": "arammayhem:augment-winrate-feed" if has_win_rate else "arammayhem:augment-winrate-feed:null",
        "kit_tags": "existing:data/internal/augments.json",
        "flags.system_breaker": "existing:data/internal/augments.json",
        "flags.lifecycle": "derived:availability.status",
        "type": "existing:data/internal/augments.json",
        "wikiDescription": "existing:data/internal/augments.json",
        "cdragon_registry": "matched" if cdragon_present else "absent",
    }
    if wiki_row:
        row["wikiNotes"] = copy.deepcopy(wiki_row.get("wikiNotes", []))
        row["wikiAvailabilityNotes"] = copy.deepcopy(wiki_row.get("wikiAvailabilityNotes", []))
        row["wikiFetchedAt"] = wiki_row.get("wikiFetchedAt")
    else:
        row.setdefault("wikiNotes", [])
        row.setdefault("wikiAvailabilityNotes", [])
    return row


def provider_unplayed_on_patch(stats_feed: dict | None, augment_id: str | None, structural_patch: object) -> bool:
    """The provider's statistics cover the patch being played and count no real play with the augment."""

    return (
        provider_covers_patch(stats_feed, structural_patch)
        and provider_games_on_patch(stats_feed, augment_id, structural_patch) is None
    )


def kiwi_signal_from_base(base: dict | None) -> dict:
    if not isinstance(base, dict):
        return {"present": False, "keys": [], "tokens": [], "pool": None}
    cdragon = base.get("cdragon") if isinstance(base.get("cdragon"), dict) else {}
    kiwi = cdragon.get("kiwi") if isinstance(cdragon.get("kiwi"), dict) else {}
    pool = kiwi.get("pool")
    return {
        "present": bool(kiwi.get("present")),
        "keys": list(kiwi.get("keys") or []),
        "tokens": list(kiwi.get("tokens") or []),
        # In kiwi.bin's AugmentList (scrape_mayhem_augments_cdragon.kiwi_pool_roster_ids); None when unread.
        "pool": pool if isinstance(pool, bool) else None,
    }


def assemble_catalog(
    *,
    existing_catalog: dict,
    base_catalog: dict,
    wiki_feed: dict,
    winrate_feed: dict,
    identity_map: dict,
    removed_slugs: set[str] | None = None,
    tencent_feed: dict | None = None,
    patch: str | None = None,
    release_manifest: dict | list | None = None,
    structural_patch: str | None = None,
    stats_feed: dict | None = None,
) -> dict:
    removed_slugs = removed_slugs or set()
    release = ReleaseManifests(
        release_manifest,
        structural_patch=structural_patch,
        tencent_feed=tencent_feed,
        stats_feed=stats_feed,
        as_of=base_catalog.get("generated_at"),
    )
    base_by_id = {row["augmentId"]: row for row in base_catalog.get("augments", [])}
    wiki_by_id = wiki_feed.get("augments", {})
    win_rates = winrate_feed.get("win_rates", {})
    tencent_by_key = (tencent_feed or {}).get("augments", {})

    def tencent_status_for(augment_id: str | None, slug: str | None) -> str | None:
        for key in (augment_id, slug):
            if key and isinstance(tencent_by_key.get(key), dict):
                return tencent_by_key[key].get("tencent_status")
        return None
    slug_to_augment_id, primary_slug_by_id = build_identity_indexes(identity_map)
    existing_by_slug = {row.get("slug"): row for row in existing_catalog.get("augments", []) if row.get("slug")}
    emitted_base_ids: set[str] = set()
    rows: list[dict] = []

    for existing_row in existing_catalog.get("augments", []):
        slug = existing_row.get("slug") or slugify(existing_row.get("name", ""))
        mapped_augment_id = slug_to_augment_id.get(slug)
        existing_augment_id = existing_row.get("augmentId")
        augment_id = mapped_augment_id
        if not augment_id and existing_augment_id in base_by_id:
            augment_id = existing_augment_id
        base = base_by_id.get(augment_id) if augment_id else None
        primary_slug = primary_slug_by_id.get(augment_id) if augment_id else None
        is_primary = bool(
            base and (
                primary_slug == slug or
                (primary_slug is None and existing_augment_id == augment_id)
            )
        )
        if base and not is_primary:
            # A second internal row for an augment CDragon already defines is the same augment under an older
            # name (arammayhem's "Rabble Rousing" is CDragon's "Rejuvenation", ARAM_RabbleRousing): retire it so
            # the augment is listed, counted and scored once. If the primary row is missing from the catalog the
            # pass over the base catalog below emits it.
            continue
        wiki_row = wiki_by_id.get(augment_id) if augment_id else None
        has_win_rate = bool(augment_id in win_rates)
        win_rate = win_rates.get(augment_id) if augment_id else None
        release_kwargs = release.availability_kwargs(augment_id, slug)
        # A tombstone-table entry is a removal on purpose, not a latch: provider
        # games do not release it (the 26.21 sword upgrade, pinned removed).
        release_kwargs["provider_games"] = (
            None
            if slug in REMOVED_TOMBSTONES
            else provider_games_on_patch(stats_feed, augment_id, structural_patch)
        )
        release_kwargs["provider_unplayed"] = provider_unplayed_on_patch(stats_feed, augment_id, structural_patch)
        tombstone_removed = existing_removed_is_tombstone(
            existing_row,
            slug,
            removed_slugs,
            wiki_row,
            diff_needs_second_source=bool(release_kwargs.get("diff_needs_second_source")),
        )

        if base and is_primary:
            kiwi_signal = kiwi_signal_from_base(base)
            availability = resolve_availability(
                augment_id=augment_id,
                slug=slug,
                cdragon_present=True,
                kiwi_present=kiwi_signal["present"],
                kiwi_keys=kiwi_signal["keys"],
                kiwi_tokens=kiwi_signal["tokens"],
                kiwi_pool=kiwi_signal["pool"],
                wiki_row=wiki_row,
                definition_placeholder=bool(base.get("definitionPlaceholder")),
                tombstone_removed=tombstone_removed,
                patch_removed=is_patch_removed(slug, augment_id, removed_slugs),
                existing_lifecycle=existing_row.get("flags", {}).get("lifecycle"),
                tencent_status=tencent_status_for(augment_id, slug),
                **release_kwargs,
            )
            rows.append(build_cdragon_row(
                base=base,
                existing_row=existing_row,
                slug=slug,
                wiki_row=wiki_row,
                win_rate=win_rate,
                has_win_rate=has_win_rate,
                availability=availability,
            ))
            emitted_base_ids.add(augment_id)
            continue

        kiwi_signal = kiwi_signal_from_base(base)
        availability = resolve_availability(
            augment_id=augment_id,
            slug=slug,
            cdragon_present=bool(base),
            kiwi_present=kiwi_signal["present"],
            kiwi_keys=kiwi_signal["keys"],
            kiwi_tokens=kiwi_signal["tokens"],
            kiwi_pool=kiwi_signal["pool"],
            wiki_row=wiki_row,
            definition_placeholder=bool(base.get("definitionPlaceholder")) if base else False,
            tombstone_removed=tombstone_removed,
            patch_removed=is_patch_removed(slug, augment_id, removed_slugs),
            existing_lifecycle=existing_row.get("flags", {}).get("lifecycle"),
            **release_kwargs,
        )
        rows.append(build_legacy_row(
            existing_row=existing_row,
            augment_id=augment_id,
            cdragon_present=bool(base),
            wiki_row=wiki_row,
            win_rate=win_rate,
            has_win_rate=has_win_rate,
            availability=availability,
        ))

    for augment_id, base in base_by_id.items():
        if augment_id in emitted_base_ids:
            continue
        if any(row.get("augmentId") == augment_id for row in rows):
            continue
        wiki_row = wiki_by_id.get(augment_id)
        has_win_rate = augment_id in win_rates
        slug = slugify(base.get("name", "")) or slug_from_augment_id(augment_id)
        while slug in existing_by_slug or any(row.get("slug") == slug for row in rows):
            slug = f"{slug_from_augment_id(augment_id)}-{len(rows)}"
        kiwi_signal = kiwi_signal_from_base(base)
        availability = resolve_availability(
            augment_id=augment_id,
            slug=slug,
            cdragon_present=True,
            kiwi_present=kiwi_signal["present"],
            kiwi_keys=kiwi_signal["keys"],
            kiwi_tokens=kiwi_signal["tokens"],
            kiwi_pool=kiwi_signal["pool"],
            provider_unplayed=provider_unplayed_on_patch(stats_feed, augment_id, structural_patch),
            wiki_row=wiki_row,
            definition_placeholder=bool(base.get("definitionPlaceholder")),
            tombstone_removed=False,
            patch_removed=is_patch_removed(slug, augment_id, removed_slugs),
            tencent_status=tencent_status_for(augment_id, slug),
            **release.availability_kwargs(augment_id, slug),
        )
        rows.append(build_cdragon_row(
            base=base,
            existing_row=None,
            slug=slug,
            wiki_row=wiki_row,
            win_rate=win_rates.get(augment_id),
            has_win_rate=has_win_rate,
            availability=availability,
        ))
        emitted_base_ids.add(augment_id)

    status_counts = Counter(row["availability"]["status"] for row in rows)
    return {
        "patch": patch or existing_catalog.get("patch", "26.12"),
        "scraped_at": base_catalog.get("generated_at") or existing_catalog.get("scraped_at"),
        "schemaVersion": "augment-truth-step5",
        "sources": {
            "definition": "data/internal/augment-base-catalog.json",
            "display": "data/internal/augment-wiki-feed.json",
            "win_rate": "data/internal/augment-winrate-feed.json",
            "preserved": "data/internal/augments.json@pre-step5",
        },
        "counts": {
            "augments": len(rows),
            "availability": {status: status_counts.get(status, 0) for status in AVAILABILITY_STATUS_ORDER},
            "winRateCoverage": sum(1 for row in rows if isinstance(row.get("win_rate"), (int, float))),
        },
        "augments": rows,
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--existing", type=Path, default=AUGMENTS_PATH)
    parser.add_argument("--output", type=Path, default=AUGMENTS_PATH)
    args = parser.parse_args()

    existing_catalog = read_json(args.existing)
    base_catalog = read_json(BASE_CATALOG_PATH)
    wiki_feed = read_json(WIKI_FEED_PATH)
    winrate_feed = read_json(WINRATE_FEED_PATH)
    identity_map = read_json(IDENTITY_MAP_PATH)
    tencent_feed = read_json(TENCENT_FEED_PATH) if TENCENT_FEED_PATH.exists() else {}
    meta = read_json(META_PATH) if META_PATH.exists() else {}
    patch_metadata = read_json(PATCH_METADATA_PATH) if PATCH_METADATA_PATH.exists() else {}
    release_manifest = [
        *(as_manifest_list(read_json(RELEASE_MANIFEST_PATH)) if RELEASE_MANIFEST_PATH.exists() else []),
        *(as_manifest_list(read_json(RIOT_RELEASES_PATH)) if RIOT_RELEASES_PATH.exists() else []),
    ]
    stats_feed = read_json(STATS_FEED_PATH) if STATS_FEED_PATH.exists() else None
    removed_slugs = (
        removed_snapshot_event_slugs(read_json(PATCH_EVENTS_PATH))
        if PATCH_EVENTS_PATH.exists()
        else set()
    )

    output = assemble_catalog(
        existing_catalog=existing_catalog,
        base_catalog=base_catalog,
        wiki_feed=wiki_feed,
        winrate_feed=winrate_feed,
        identity_map=identity_map,
        removed_slugs=removed_slugs,
        tencent_feed=tencent_feed,
        patch=meta.get("patch"),
        release_manifest=release_manifest,
        structural_patch=patch_metadata.get("patch"),
        stats_feed=stats_feed,
    )
    write_json(args.output, output)

    counts = output["counts"]["availability"]
    print(
        "Assembled augments.json: "
        f"rows={output['counts']['augments']} "
        f"confirmed_live={counts['confirmed_live']} "
        f"candidate_registry_present={counts['candidate_registry_present']} "
        f"disabled={counts['disabled']} "
        f"removed={counts['removed']} "
        f"unverified_legacy={counts['unverified_legacy']} "
        f"conflict={counts['conflict']} "
        f"win_rate={output['counts']['winRateCoverage']}"
    )


if __name__ == "__main__":
    main()
