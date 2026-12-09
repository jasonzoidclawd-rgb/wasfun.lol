"""
wasfun.lol — CommunityDragon Mayhem augment base-catalog source
===============================================================
The source-versioned hotfix detector now lives in
`cdragon_patch_pipeline.py`, shared by augments, champions, and items across
both latest and PBE. This module remains the authoritative base-catalog
extractor for ARAM Mayhem's internal `kiwi` augment definitions.
"kiwi" (Arena is "cherry"); its augment definitions live in the shared augment
registry and are identified by `kiwi_*` stringtable definition keys.

This script extracts the canonical Riot augment text + rarity for every Mayhem
augment and writes the base catalog used by the normalizer.

Sources (CommunityDragon `latest`):
    roster + rarity : plugins/rcp-be-lol-game-data/global/default/v1/cherry-augments.json
                      (match kiwi stringtable definition tokens to augmentNameId)
    roster names    : plugins/rcp-be-lol-game-data/global/<locale>/v1/cherry-augments.json
    wiki membership : LoL Wiki ARAM: Mayhem/Augments (registry rows whose kiwi
                      name key CDragon has not unhashed yet)
    Riot tooltips   : game/en_us/data/menu/en_us/lol.stringtable.json
                      (keys matching kiwi_*_tooltip / _desc / _name)

Usage:
    python3 scripts/scrape_mayhem_augments_cdragon.py --base-catalog-only

Output:
    data/internal/augment-base-catalog.json
"""

from __future__ import annotations

import argparse
import json
import re
from datetime import datetime, timezone
from pathlib import Path
from urllib.request import Request

from augment_identity_resolver import normalize_identity_key
from augment_name_id_renames import canonical_augment_name_id
from augment_wiki_feed import WIKI_PAGE_URL, extract_wiki_augments, fetch_wiki_html
from mayhem_non_cards import is_non_card_roster_row
from cdragon_entity_adapters import normalize_augment_entities
from cdragon_snapshot_diff import build_snapshot, compare_snapshots
from data_paths import INTERNAL_DATA_DIR
from locale_registry import CDRAGON_BY_KEY, NAME_FIELD_BY_CODE
from release_manifest import (
    RELEASE_MANIFEST_PATH,
    RIOT_RELEASES_PATH,
    as_manifest_list,
    manifest_additions,
    riot_release_manifests,
)
from riot_stringtable_hash import stringtable_key_hash
from safe_http import read_url_with_retries

CDRAGON = "https://raw.communitydragon.org/latest"
ROSTER_URL = f"{CDRAGON}/plugins/rcp-be-lol-game-data/global/default/v1/cherry-augments.json"
ROSTER_URL_TEMPLATE = f"{CDRAGON}/plugins/rcp-be-lol-game-data/global/{{locale}}/v1/cherry-augments.json"
STRINGTABLE_URL = f"{CDRAGON}/game/en_us/data/menu/en_us/lol.stringtable.json"
ARENA_URL_TEMPLATE = f"{CDRAGON}/cdragon/arena/{{locale}}.json"
STRINGTABLE_URL_TEMPLATE = f"{CDRAGON}/game/{{locale}}/data/menu/en_us/lol.stringtable.json"
# Game bins whose AugmentData rows name each augment's stringtable keys
# (NameTra / DescriptionTra / AugmentTooltipTra), joined to the roster by
# AugmentPlatformId == roster id. Earlier files win when a row repeats. 26.21:
# 77 live augments had text only under these keys (hashed, or readable in
# shapes like augment_warlockjuicebox_tooltip that the kiwi_/cherry_ token join
# never matches).
AUGMENT_BIN_URLS = (
    f"{CDRAGON}/game/maps/modespecificdata/kiwi.bin.json",
    f"{CDRAGON}/game/maps/modespecificdata/kiwi_jade.bin.json",
    f"{CDRAGON}/game/maps/modespecificdata/cherry.bin.json",
    f"{CDRAGON}/game/data/maps/shipping/map30/map30.bin.json",
)

HEADERS = {"User-Agent": "wasfunlol/1.0 (data pipeline)"}

RARITY_MAP = {"kSilver": "silver", "kGold": "gold", "kPrismatic": "prismatic"}
ARENA_RARITY_MAP = {0: "silver", 1: "gold", 2: "prismatic"}
# augment names-map key → CommunityDragon locale, one per site language
# (src/i18n/locales.json).
CDRAGON_LOCALES = dict(CDRAGON_BY_KEY)

BASE_CATALOG_PATH = INTERNAL_DATA_DIR / "augment-base-catalog.json"
IDENTITY_ALIAS_PATH = INTERNAL_DATA_DIR / "augment-identity-aliases.json"
PATCH_METADATA_PATH = INTERNAL_DATA_DIR / "patch-metadata.json"

_NONALNUM = re.compile(r"[^a-z0-9]")
# stringtable key noise stripped before matching to an augment nameId. Mayhem
# augments are keyed kiwi_*; augments converted from Arena keep a shared cherry_*
# tooltip. We index both and prefer kiwi_ (it reflects Mayhem-specific tuning).
_KEY_PREFIX = re.compile(r"^(kiwi|cherry)_(aram_)?(augment_)?")
_KEY_SUFFIX = re.compile(r"_(tooltip|desc|summary|name)$")
# Game-text markup or an @Value@ placeholder: effect prose, never an augment name.
_RULES_TEXT = re.compile(r"<[A-Za-z/][^>]*>|@[^@\s]+@")


def fetch_json(url: str) -> dict | list:
    print(f"  Fetching {url} ...")
    req = Request(url, headers=HEADERS)
    return json.loads(read_url_with_retries(req, timeout=120).decode("utf-8", errors="replace"))


def norm(s: str) -> str:
    """Collapse a name/key to a comparable alphanumeric token."""
    return _NONALNUM.sub("", s.lower())


def registry_token(s: str) -> str:
    """Normalize registry/stringtable tokens for CDragon augmentNameId matching."""
    token = norm(s)
    return token[4:] if token.startswith("aram") else token


def _stringtable_key_parts(key: str) -> tuple[str, str, str] | None:
    low = key.lower()
    m = _KEY_PREFIX.match(low)
    if not m:
        return None
    body = low[m.end():]
    suffix = _KEY_SUFFIX.search(body)
    if suffix:
        kind = suffix.group(1)
        body = _KEY_SUFFIX.sub("", body)
    elif m.group(2) == "aram_" and "_" not in body:
        # Some Mayhem name keys are shaped like kiwi_aram_archmage.
        kind = "name"
    else:
        return None
    token = registry_token(body)
    if not token:
        return None
    return m.group(1), token, kind


def build_tooltip_index(stringtable: dict) -> dict[str, str]:
    """Map normalized augment token → best Riot-authored tooltip/description.

    kiwi_ keys (Mayhem-specific) win over cherry_ keys (Arena shared); within a
    source, the longest text wins (tooltip over a terse desc).
    """
    entries = stringtable.get("entries", stringtable)
    if not isinstance(entries, dict):
        return {}
    # token -> (priority, length, text); higher priority/length replaces.
    best: dict[str, tuple[int, int, str]] = {}
    for key, value in entries.items():
        if not isinstance(key, str) or not isinstance(value, str):
            continue
        if not re.search(r"_(tooltip|desc)$", key.lower()):
            continue
        parts = _stringtable_key_parts(key)
        if not parts:
            continue
        prefix, token, _kind = parts
        priority = 1 if prefix == "kiwi" else 0
        cand = (priority, len(value), value.strip())
        if token not in best or cand[:2] > best[token][:2]:
            best[token] = cand
    return {tok: text for tok, (_p, _l, text) in best.items()}


def _source_priority(prefix: str) -> int:
    return 1 if prefix == "kiwi" else 0


def build_stringtable_definition_index(stringtable: dict) -> dict[str, dict[str, dict]]:
    """Map normalized CDragon augment token to localized stringtable fields.

    The index keeps the selected value and the exact stringtable key. kiwi_* rows
    beat cherry_* rows; an explicit _name key beats a bare kiwi_aram_<token> key
    (Riot has shipped effect text under the bare key: Sonic Boom, 26.20); ties
    keep the longer text, which favors tooltip prose over short aliases without
    requiring a brittle key allowlist. Rules text is never taken as a name.
    """
    entries = stringtable.get("entries", stringtable)
    if not isinstance(entries, dict):
        return {}

    best: dict[str, dict[str, tuple[int, int, int, str, str]]] = {}
    for key, value in entries.items():
        if not isinstance(key, str) or not isinstance(value, str):
            continue
        parts = _stringtable_key_parts(key)
        if not parts:
            continue
        prefix, token, kind = parts
        if kind == "name" and _RULES_TEXT.search(value):
            continue
        explicit = 1 if _KEY_SUFFIX.search(key.lower()) else 0
        cand = (_source_priority(prefix), explicit, len(value), value.strip(), key)
        current = best.setdefault(token, {}).get(kind)
        if current is None or cand[:3] > current[:3]:
            best[token][kind] = cand

    return {
        token: {
            kind: {"value": text, "key": key, "source": f"cdragon:stringtable:{key}"}
            for kind, (_priority, _explicit, _length, text, key) in fields.items()
        }
        for token, fields in best.items()
    }


def _arena_augments(payload: dict | list) -> list[dict]:
    if isinstance(payload, dict):
        data = payload.get("augments", [])
    else:
        data = payload
    return data if isinstance(data, list) else []


def _locale_payload(payloads: dict[str, dict | list], locale: str) -> dict | list:
    return payloads.get(locale) or payloads.get(CDRAGON_LOCALES[locale]) or {}


def _stringtable_indexes(payloads: dict[str, dict | list]) -> dict[str, dict[str, dict[str, dict]]]:
    return {
        locale: build_stringtable_definition_index(_locale_payload(payloads, locale))
        for locale in CDRAGON_LOCALES
    }


def augment_text_keys_from_bins(bins: list[dict | list]) -> dict[str, dict[str, str]]:
    """Roster id → the stringtable keys its AugmentData row names, first bin wins."""
    keys: dict[str, dict[str, str]] = {}
    for payload in bins:
        if not isinstance(payload, dict):
            continue
        for row in payload.values():
            if not isinstance(row, dict) or row.get("__type") != "AugmentData":
                continue
            platform_id = row.get("AugmentPlatformId")
            if platform_id is None:
                continue
            fields = {
                kind: row[field]
                for kind, field in (("name", "NameTra"), ("desc", "DescriptionTra"), ("tooltip", "AugmentTooltipTra"))
                if isinstance(row.get(field), str) and row[field]
            }
            if fields:
                keys.setdefault(str(platform_id), fields)
    return keys


KIWI_BIN_URL = AUGMENT_BIN_URLS[0]


def kiwi_pool_roster_ids(kiwi_bin: dict | list | None) -> set[str] | None:
    """Roster ids in Mayhem's augment pool: kiwi.bin's AugmentList, or None.

    The list's entries are links to AugmentData rows of the same file (never
    names; five Pentakill rows sit under hashed keys), and its size equals the
    file's AugmentData count. The pool is read only when exactly one list
    resolves completely and that size check holds; anything else is None, so a
    reshaped file never empties or invents a pool. 26.23 PBE is why: the four
    new augments only have hashed stringtable keys, so the kiwi_ token gate
    below cannot see them, while three augments left the list but kept their
    readable kiwi_ keys.
    """
    if not isinstance(kiwi_bin, dict):
        return None
    augment_rows = {
        key: row for key, row in kiwi_bin.items()
        if isinstance(row, dict) and row.get("__type") == "AugmentData"
    }
    lists = [
        row["AugmentList"] for row in kiwi_bin.values()
        if isinstance(row, dict) and isinstance(row.get("AugmentList"), list) and row["AugmentList"]
        and all(isinstance(link, str) and link in augment_rows for link in row["AugmentList"])
    ]
    if len(lists) != 1 or len(set(lists[0])) != len(augment_rows):
        return None
    rows = [augment_rows[link] for link in lists[0]]
    if any(row.get("AugmentPlatformId") is None for row in rows):
        return None
    # "Enabled": false sits on rows switched off in the game (SnapBack, Sneakerhead).
    return {str(row["AugmentPlatformId"]) for row in rows if row.get("Enabled") is not False}


def stringtable_value(stringtable: dict | list | None, key: str) -> str | None:
    """A stringtable entry by its readable key, else by the hashed form CDragon prints."""
    entries = stringtable.get("entries", stringtable) if isinstance(stringtable, dict) else None
    if not isinstance(entries, dict) or not key:
        return None
    for candidate in (key.lower(), key, stringtable_key_hash(key)):
        value = entries.get(candidate)
        if isinstance(value, str) and value.strip():
            return value.strip()
    return None


def _fill_effect_from_bin_keys(
    localized: dict[str, dict[str, str]],
    provenance: dict[str, dict[str, str]],
    bin_keys: dict[str, str] | None,
    stringtables_by_locale: dict[str, dict | list],
) -> None:
    """Fill the empty desc/tooltip of each locale from the bin-named keys.

    English is filled only when it has no text at all (26.23: Fortified, Mystic Guard and
    Steadfaster Presence, whose English keys are hashed). An English row with any text stays
    on its current sources, and the top-level `effectText` that feeds kit tags is never touched.
    """
    if not bin_keys:
        return
    for locale in CDRAGON_LOCALES:
        if locale == "en" and any(localized[locale].get(kind) for kind in ("desc", "tooltip")):
            continue
        table = _locale_payload(stringtables_by_locale, locale)
        for kind in ("desc", "tooltip"):
            if localized[locale].get(kind):
                continue
            key = bin_keys.get(kind) or bin_keys.get("tooltip" if kind == "desc" else "desc")
            value = stringtable_value(table, key) if key else None
            if value:
                localized[locale][kind] = value
                provenance[locale][kind] = f"cdragon:stringtable:{key}(augment-bin)"


def _kiwi_definition_index(stringtable: dict | list) -> dict[str, dict]:
    entries = stringtable.get("entries", stringtable) if isinstance(stringtable, dict) else {}
    if not isinstance(entries, dict):
        return {}

    definitions: dict[str, dict] = {}
    for key, value in entries.items():
        if not isinstance(key, str) or not isinstance(value, str):
            continue
        parts = _stringtable_key_parts(key)
        if not parts:
            continue
        prefix, token, kind = parts
        if prefix != "kiwi":
            continue
        row = definitions.setdefault(token, {"token": token, "keys": set(), "kinds": set()})
        row["keys"].add(key)
        row["kinds"].add(kind)

    return {
        token: {
            "token": token,
            "keys": sorted(info["keys"]),
            "kinds": sorted(info["kinds"]),
        }
        for token, info in sorted(definitions.items())
        if "name" in info["kinds"]
    }


def _arena_index(arena_en: dict | list) -> dict[str, list[dict]]:
    index: dict[str, list[dict]] = {}
    for row in _arena_augments(arena_en):
        for value in (row.get("apiName"), row.get("name")):
            token = norm(value or "")
            if token:
                index.setdefault(token, []).append(row)
    return index


def _riot_name_id(augment: dict) -> str:
    """Riot's own id for a roster row (string-table keys follow it), before any rename mapping."""
    return str(augment.get("riotAugmentNameId") or augment.get("augmentNameId") or "")


def _roster_rows(roster: dict | list) -> list[dict]:
    """Registry rows that can be Mayhem cards; Headliner upgrade rows never are.

    A row whose id Riot renamed comes back under the id our data already uses;
    `riotAugmentNameId` keeps Riot's id, which the string-table keys follow.
    """
    augments = roster.get("augments", roster) if isinstance(roster, dict) else roster
    if not isinstance(augments, list):
        return []
    return [
        augment if canonical_augment_name_id(augment["augmentNameId"]) == augment["augmentNameId"]
        else {**augment, "augmentNameId": canonical_augment_name_id(augment["augmentNameId"]),
              "riotAugmentNameId": augment["augmentNameId"]}
        for augment in augments
        if isinstance(augment, dict) and augment.get("augmentNameId") and not is_non_card_roster_row(augment)
    ]


def _mayhem_roster_augments(
    roster: dict | list,
    kiwi_definitions: dict[str, dict],
    registry_token_aliases: dict[str, str] | None = None,
) -> tuple[list[tuple[dict, dict]], dict]:
    registry_by_token: dict[str, list[dict]] = {}
    registry_by_id: dict[str, dict] = {}
    for augment in _roster_rows(roster):
        augment_id = augment.get("augmentNameId", "")
        if augment_id:
            registry_by_id[augment_id] = augment
        token = registry_token(_riot_name_id(augment))
        if token:
            registry_by_token.setdefault(token, []).append(augment)

    aliases = {
        registry_token(token): augment_id
        for token, augment_id in (registry_token_aliases or {}).items()
        if registry_token(token) and augment_id
    }
    matched_by_id: dict[str, tuple[dict, dict]] = {}
    unmatched: list[dict] = []
    ambiguous: list[dict] = []
    disambiguated: list[dict] = []
    aliased: list[dict] = []
    duplicate_registry_ids: list[dict] = []

    for token, definition in sorted(kiwi_definitions.items()):
        matches = registry_by_token.get(token, [])
        if not matches:
            alias_target = aliases.get(token)
            if alias_target and alias_target in registry_by_id:
                matches = [registry_by_id[alias_target]]
                aliased.append({
                    "token": token,
                    "selectedAugmentNameId": alias_target,
                    "keys": definition["keys"],
                })
            elif alias_target:
                unmatched.append({
                    "token": token,
                    "keys": definition["keys"],
                    "aliasTargetMissing": alias_target,
                })
                continue
        if not matches:
            unmatched.append({"token": token, "keys": definition["keys"]})
            continue
        if len(matches) > 1:
            aram_matches = [
                match for match in matches
                if str(match.get("augmentNameId", "")).startswith("ARAM_")
            ]
            if len(aram_matches) != 1:
                ambiguous.append({
                    "token": token,
                    "keys": definition["keys"],
                    "augmentNameIds": sorted(match.get("augmentNameId", "") for match in matches),
                })
                continue
            matches = aram_matches
            disambiguated.append({
                "token": token,
                "selectedAugmentNameId": matches[0].get("augmentNameId", ""),
                "candidateAugmentNameIds": sorted(match.get("augmentNameId", "") for match in registry_by_token[token]),
                "reason": "preferred existing ARAM_ registry row over duplicate bare codename row",
            })

        augment = matches[0]
        augment_id = augment.get("augmentNameId", "")
        existing = matched_by_id.get(augment_id)
        if existing:
            duplicate_registry_ids.append({
                "augmentNameId": augment_id,
                "tokens": sorted([*existing[1]["tokens"], token]),
            })
            existing[1]["tokens"].append(token)
            existing[1]["keys"] = sorted({*existing[1]["keys"], *definition["keys"]})
            existing[1]["kinds"] = sorted({*existing[1]["kinds"], *definition["kinds"]})
            continue

        matched_by_id[augment_id] = (
            augment,
            {
                "present": True,
                "tokens": [token],
                "keys": list(definition["keys"]),
                "kinds": list(definition["kinds"]),
            },
        )

    matched = sorted(matched_by_id.values(), key=lambda item: item[0].get("augmentNameId", ""))
    return matched, {
        "definitionTokens": len(kiwi_definitions),
        "matchedRegistryRows": len(matched),
        "unmatchedTokens": unmatched,
        "ambiguousTokens": ambiguous,
        "disambiguatedTokens": disambiguated,
        "aliasedTokens": aliased,
        "duplicateRegistryIds": duplicate_registry_ids,
    }


def _kiwi_metadata(kiwi_definition: dict | None) -> dict:
    if not kiwi_definition:
        return {"present": False, "tokens": [], "keys": [], "kinds": []}
    return {
        "present": bool(kiwi_definition.get("present", True)),
        "tokens": list(kiwi_definition.get("tokens", [])),
        "keys": list(kiwi_definition.get("keys", [])),
        "kinds": list(kiwi_definition.get("kinds", [])),
    }


def _slug_from_name_id(name_id: str) -> str:
    core = name_id.removeprefix("ARAM_")
    return re.sub(r"(?<!^)(?=[A-Z])", "-", core).lower()


def _roster_tokens(
    augment: dict, stringtable_index: dict[str, dict], kiwi_definition: dict | None = None
) -> list[str]:
    name_id = _riot_name_id(augment)
    values = [
        name_id,
        name_id.removeprefix("ARAM_"),
        augment.get("nameTRA", ""),
        _slug_from_name_id(name_id),
        augment.get("augmentNameId", ""),
    ]
    tokens = [registry_token(value) for value in values]
    tokens.extend(kiwi_definition.get("tokens", []) if kiwi_definition else [])
    for token in list(tokens):
        entry = stringtable_index.get(token, {}).get("name")
        if entry:
            tokens.append(registry_token(entry["value"]))
    seen: set[str] = set()
    out: list[str] = []
    for token in tokens:
        if token and token not in seen:
            seen.add(token)
            out.append(token)
    return out


def _best_string_entry(
    stringtable_index: dict[str, dict[str, dict]], tokens: list[str], kinds: tuple[str, ...]
) -> dict | None:
    for token in tokens:
        fields = stringtable_index.get(token, {})
        for kind in kinds:
            entry = fields.get(kind)
            if entry and entry.get("value"):
                return entry
    return None


def _match_arena_row(augment: dict, arena_by_token: dict[str, list[dict]], tokens: list[str]) -> dict | None:
    for token in tokens:
        matches = arena_by_token.get(token, [])
        if not matches:
            continue
        exact_api = [row for row in matches if norm(row.get("apiName", "")) == token]
        if exact_api:
            return sorted(exact_api, key=lambda row: row.get("apiName", ""))[0]
        exact_name = [row for row in matches if norm(row.get("name", "")) == token]
        if exact_name:
            return sorted(exact_name, key=lambda row: row.get("apiName", ""))[0]
        return sorted(matches, key=lambda row: row.get("apiName", ""))[0]
    return None


def _arena_row_by_api(payload: dict | list) -> dict[str, dict]:
    return {
        row.get("apiName"): row
        for row in _arena_augments(payload)
        if isinstance(row.get("apiName"), str)
    }


def _localized_names(
    augment: dict,
    arena_row: dict | None,
    arena_by_locale: dict[str, dict | list],
    stringtable_indexes: dict[str, dict[str, dict[str, dict]]],
    tokens: list[str],
    roster_names_by_locale: dict[str, dict[str, str]] | None = None,
) -> tuple[dict[str, str], dict[str, str]]:
    names: dict[str, str] = {}
    provenance: dict[str, str] = {}
    arena_api = arena_row.get("apiName") if arena_row else None

    for locale in CDRAGON_LOCALES:
        entry = _best_string_entry(stringtable_indexes[locale], tokens, ("name",))
        if entry:
            names[locale] = entry["value"]
            provenance[locale] = entry["source"]
            continue

        localized_row = None
        if arena_api:
            localized_row = _arena_row_by_api(_locale_payload(arena_by_locale, locale)).get(arena_api)
        if localized_row and localized_row.get("name"):
            names[locale] = localized_row["name"]
            provenance[locale] = f"cdragon:arena:{CDRAGON_LOCALES[locale]}.name"
            continue

        roster_name = ((roster_names_by_locale or {}).get(locale) or {}).get(augment.get("augmentNameId", ""))
        if roster_name and not set(roster_name) <= {"?"}:
            names[locale] = roster_name
            provenance[locale] = f"cdragon:cherry-augments:{CDRAGON_LOCALES[locale]}.nameTRA"
            continue

        names[locale] = augment.get("nameTRA") or augment.get("augmentNameId", "").removeprefix("ARAM_")
        provenance[locale] = "cdragon:cherry-augments.nameTRA"

    return names, provenance


def _normalize_rarity(roster_rarity, arena_rarity=None) -> str:
    if roster_rarity in RARITY_MAP:
        return RARITY_MAP[roster_rarity]
    if arena_rarity in ARENA_RARITY_MAP:
        return ARENA_RARITY_MAP[arena_rarity]
    return str(roster_rarity or arena_rarity or "")


def _effect_text(
    arena_row: dict | None, stringtable_index: dict[str, dict[str, dict]], tokens: list[str]
) -> tuple[dict[str, str], dict[str, str]]:
    desc_entry = _best_string_entry(stringtable_index, tokens, ("desc", "summary"))
    tooltip_entry = _best_string_entry(stringtable_index, tokens, ("tooltip", "desc", "summary"))

    desc = arena_row.get("desc", "") if arena_row else ""
    desc_source = "cdragon:arena:en_us.desc" if desc else ""
    if not desc and desc_entry:
        desc = desc_entry["value"]
        desc_source = desc_entry["source"]

    tooltip = tooltip_entry["value"] if tooltip_entry else ""
    tooltip_source = tooltip_entry["source"] if tooltip_entry else ""
    if not tooltip and arena_row:
        tooltip = arena_row.get("tooltip", "")
        tooltip_source = "cdragon:arena:en_us.tooltip" if tooltip else ""

    return {"desc": desc, "tooltip": tooltip}, {"desc": desc_source, "tooltip": tooltip_source}


def _localized_effect_text(
    arena_row: dict | None,
    arena_by_locale: dict[str, dict | list],
    stringtable_indexes: dict[str, dict[str, dict[str, dict]]],
    tokens: list[str],
) -> tuple[dict[str, dict[str, str]], dict[str, dict[str, str]]]:
    localized: dict[str, dict[str, str]] = {}
    provenance: dict[str, dict[str, str]] = {}
    arena_api = arena_row.get("apiName") if arena_row else None

    for locale in CDRAGON_LOCALES:
        localized_arena = None
        if arena_api:
            localized_arena = _arena_row_by_api(_locale_payload(arena_by_locale, locale)).get(arena_api)

        desc_entry = _best_string_entry(stringtable_indexes[locale], tokens, ("desc", "summary"))
        tooltip_entry = _best_string_entry(
            stringtable_indexes[locale], tokens, ("tooltip", "desc", "summary")
        )

        desc = localized_arena.get("desc", "") if localized_arena else ""
        desc_source = f"cdragon:arena:{CDRAGON_LOCALES[locale]}.desc" if desc else ""
        if desc_entry:
            desc = desc_entry["value"]
            desc_source = desc_entry["source"]

        tooltip = localized_arena.get("tooltip", "") if localized_arena else ""
        tooltip_source = f"cdragon:arena:{CDRAGON_LOCALES[locale]}.tooltip" if tooltip else ""
        if tooltip_entry:
            tooltip = tooltip_entry["value"]
            tooltip_source = tooltip_entry["source"]

        localized[locale] = {"desc": desc, "tooltip": tooltip}
        provenance[locale] = {"desc": desc_source, "tooltip": tooltip_source}

    return localized, provenance


def _is_placeholder(augment_id: str, names: dict[str, str], effect: dict[str, str], arena_row: dict | None) -> bool:
    if augment_id == "ARAM_MissingPingAugment":
        return True
    name = names.get("en", "").strip()
    return name and set(name) <= {"?"} and not arena_row and not effect.get("desc") and not effect.get("tooltip")


def _catalog_counts(augments: list[dict]) -> dict:
    return {
        "augments": len(augments),
        "richEndpointMatches": sum(1 for augment in augments if augment["cdragon"].get("arenaApiName")),
        "definitionPlaceholders": sum(1 for augment in augments if augment.get("definitionPlaceholder")),
        "withIconLarge": sum(1 for augment in augments if augment["icon"].get("large")),
        "withIconSmall": sum(1 for augment in augments if augment["icon"].get("small")),
        "withRosterSmallIcon": sum(1 for augment in augments if augment["icon"].get("rosterSmall")),
        "withDataValues": sum(1 for augment in augments if bool(augment.get("dataValues"))),
        "withCalculations": sum(1 for augment in augments if bool(augment.get("calculations"))),
        "withTooltip": sum(1 for augment in augments if bool(augment["effectText"].get("tooltip"))),
        "withAllLocaleEffectText": sum(
            1 for augment in augments
            if all(
                (augment["effectTextByLocale"].get(locale) or {}).get("desc")
                for locale in CDRAGON_LOCALES
                if locale != "en"
            )
        ),
        "withAllLocaleNames": sum(
            1 for augment in augments
            if all(augment["names"].get(locale) for locale in CDRAGON_LOCALES)
        ),
    }


def _roster_names_by_locale(rosters_by_locale: dict[str, dict | list] | None) -> dict[str, dict[str, str]]:
    """{locale: {augmentNameId: nameTRA}} from CDragon's per-locale roster files."""
    out: dict[str, dict[str, str]] = {}
    for locale in CDRAGON_LOCALES:
        payload = _locale_payload(rosters_by_locale or {}, locale)
        names = {
            str(row["augmentNameId"]): str(row.get("nameTRA") or "").strip()
            for row in _roster_rows(payload)
            if str(row.get("nameTRA") or "").strip()
        }
        if names:
            out[locale] = names
    return out


def _wiki_corroborated_roster_augments(
    roster: dict | list,
    admitted: list[dict],
    wiki_rows: list[dict],
) -> tuple[list[tuple[dict, dict]], dict]:
    """Registry rows the kiwi gate cannot see but the LoL Wiki lists as Mayhem augments.

    CommunityDragon publishes registry rows (id, nameTRA, rarity) long before its
    hash list resolves their `kiwi_<token>_name` keys; augments added since ~26.17
    (Ultra Hydra, Warlock Juicebox, ...) stayed outside the catalog for weeks. A
    registry row joins when the wiki's Mayhem augment table names it by display
    name, exactly once, at the same rarity. Internal ids are never used to match:
    they lie (`PinCushion` is Porcupine, `Overkill` is Pin Cushion). Membership
    only: availability is still resolved downstream from every signal.
    """
    admitted_ids = {augment["augmentId"] for augment in admitted}
    admitted_names = {
        normalize_identity_key(name)
        for augment in admitted
        for name in [augment.get("name"), *(augment.get("names") or {}).values()]
        if normalize_identity_key(name)
    }
    candidates: dict[str, list[dict]] = {}
    for row in _roster_rows(roster):
        name = str(row.get("nameTRA") or "").strip()
        token = normalize_identity_key(name)
        if row["augmentNameId"] in admitted_ids or not token or set(name) <= {"?"}:
            continue
        candidates.setdefault(token, []).append(row)

    matched: dict[str, tuple[dict, dict]] = {}
    report: dict[str, list] = {"admitted": [], "ambiguous": [], "rarityMismatch": [], "noRegistryRow": []}
    for wiki_row in wiki_rows:
        name = str(wiki_row.get("name") or "").strip()
        token = normalize_identity_key(name)
        if not token or token in admitted_names:
            continue
        rows = candidates.get(token, [])
        if len(rows) > 1:
            aram_rows = [row for row in rows if str(row["augmentNameId"]).startswith("ARAM_")]
            rows = aram_rows if len(aram_rows) == 1 else rows
        if not rows:
            report["noRegistryRow"].append({"wikiName": name})
            continue
        if len(rows) > 1:
            report["ambiguous"].append({
                "wikiName": name,
                "augmentNameIds": sorted(str(row["augmentNameId"]) for row in rows),
            })
            continue
        row = rows[0]
        wiki_rarity = wiki_row.get("wikiRarity")
        rarity = _normalize_rarity(row.get("rarity"))
        if wiki_rarity and wiki_rarity != rarity:
            report["rarityMismatch"].append({
                "wikiName": name,
                "augmentNameId": row["augmentNameId"],
                "wikiRarity": wiki_rarity,
                "cdragonRarity": rarity,
            })
            continue
        augment_id = str(row["augmentNameId"])
        if augment_id in matched:
            continue
        matched[augment_id] = (row, {"source": "lol_wiki", "wikiName": name})
        report["admitted"].append({"augmentNameId": augment_id, "rosterId": row.get("id"), "wikiName": name})

    return sorted(matched.values(), key=lambda item: item[0]["augmentNameId"]), report


def _manifest_listed_roster_augments(
    roster: dict | list,
    admitted: list[dict],
    release_manifest: dict | None,
) -> tuple[list[tuple[dict, dict]], dict]:
    """Registry rows a reviewed release manifest lists as added (owner decision 2026-10-21).

    26.21: Riot's notes added 35 augments; CDragon's registry carried all of them
    but with no kiwi name key, the wiki named none, and the same registry also
    carried 15 rows Riot never shipped (ids 7001-7015). So a listed row joins
    only when the manifest's augmentId, rosterId, display name and rarity all
    match one registry row that the kiwi gate and the wiki did not already
    admit. Every rejection is reported, never guessed around. Membership only:
    availability is resolved downstream, where the listing is one live source
    until its corroboration window closes (release_manifest.py).
    """
    rows = manifest_additions(release_manifest)
    patch = str((release_manifest or {}).get("patch") or "")
    admitted_ids = {augment["augmentId"] for augment in admitted}
    admitted_names = {
        normalize_identity_key(name)
        for augment in admitted
        for name in [augment.get("name"), *(augment.get("names") or {}).values()]
        if normalize_identity_key(name)
    }
    registry_by_id: dict[str, list[dict]] = {}
    for row in _roster_rows(roster):
        registry_by_id.setdefault(str(row["augmentNameId"]), []).append(row)

    matched: dict[str, tuple[dict, dict]] = {}
    report: dict[str, list] = {
        "admitted": [],
        "alreadyAdmitted": [],
        "noRegistryRow": [],
        "ambiguous": [],
        "nameMismatch": [],
        "rarityMismatch": [],
    }
    for listed in rows:
        augment_id = str(listed["augmentId"])
        name = str(listed.get("name") or "").strip()
        token = normalize_identity_key(name)
        if augment_id in admitted_ids or (token and token in admitted_names):
            report["alreadyAdmitted"].append(augment_id)
            continue
        candidates = registry_by_id.get(augment_id, [])
        roster_id = listed.get("rosterId")
        if roster_id is not None:
            candidates = [row for row in candidates if str(row.get("id")) == str(roster_id)]
        if not candidates:
            report["noRegistryRow"].append({"augmentNameId": augment_id})
            continue
        if len(candidates) > 1:
            report["ambiguous"].append({"augmentNameId": augment_id, "rosterIds": [row.get("id") for row in candidates]})
            continue
        row = candidates[0]
        registry_name = str(row.get("nameTRA") or "").strip()
        if not token or normalize_identity_key(registry_name) != token:
            report["nameMismatch"].append({"augmentNameId": augment_id, "listedName": name, "registryName": registry_name})
            continue
        rarity = _normalize_rarity(row.get("rarity"))
        if listed.get("rarity") != rarity:
            report["rarityMismatch"].append({
                "augmentNameId": augment_id,
                "listedRarity": listed.get("rarity"),
                "cdragonRarity": rarity,
            })
            continue
        matched[augment_id] = (row, {
            "source": "release_manifest",
            "patch": patch,
            "listedName": name,
            **({"list": "riot-notes"} if (release_manifest or {}).get("source") == "riot-notes" else {}),
        })
        report["admitted"].append({"augmentNameId": augment_id, "rosterId": row.get("id"), "listedName": name})

    return sorted(matched.values(), key=lambda item: item[0]["augmentNameId"]), report


def _base_row(
    roster_row: dict,
    kiwi_definition: dict | None,
    *,
    membership: dict | None,
    stringtable_indexes: dict[str, dict[str, dict[str, dict]]],
    arena_by_token: dict[str, list[dict]],
    arena_by_locale: dict[str, dict | list],
    roster_names_by_locale: dict[str, dict[str, str]],
    stringtables_by_locale: dict[str, dict | list] | None = None,
    augment_text_keys: dict[str, dict[str, str]] | None = None,
) -> dict:
    augment_id = roster_row["augmentNameId"]
    tokens = _roster_tokens(roster_row, stringtable_indexes["en"], kiwi_definition)
    arena_row = _match_arena_row(roster_row, arena_by_token, tokens)
    names, names_provenance = _localized_names(
        roster_row, arena_row, arena_by_locale, stringtable_indexes, tokens, roster_names_by_locale
    )
    effect, effect_provenance = _effect_text(arena_row, stringtable_indexes["en"], tokens)
    localized_effect, localized_effect_provenance = _localized_effect_text(
        arena_row, arena_by_locale, stringtable_indexes, tokens
    )
    _fill_effect_from_bin_keys(
        localized_effect,
        localized_effect_provenance,
        (augment_text_keys or {}).get(str(roster_row.get("id"))),
        stringtables_by_locale or {},
    )

    data_values = arena_row.get("dataValues") if arena_row else {}
    calculations = arena_row.get("calculations") if arena_row else {}
    data_values = data_values if isinstance(data_values, dict) else {}
    calculations = calculations if isinstance(calculations, dict) else {}

    icon_large = arena_row.get("iconLarge", "") if arena_row else ""
    icon_small = arena_row.get("iconSmall", "") if arena_row else ""
    roster_small = roster_row.get("augmentSmallIconPath", "")
    if not icon_small:
        icon_small = roster_small
    slug = _slug_from_name_id(augment_id)

    cdragon = {
        "rosterId": roster_row.get("id"),
        "augmentNameId": augment_id,
        "arenaApiName": arena_row.get("apiName") if arena_row else None,
        "stringtableTokens": tokens,
        "kiwi": _kiwi_metadata(kiwi_definition),
    }
    provenance = {
        "definition": "cdragon",
        "augmentId": "cdragon:cherry-augments.augmentNameId",
        "name": names_provenance.get("en", ""),
        "names": names_provenance,
        "rarity": "cdragon:cherry-augments.rarity",
        "icon": {
            "large": "cdragon:arena:en_us.iconLarge" if icon_large else "",
            "small": (
                "cdragon:arena:en_us.iconSmall"
                if arena_row and arena_row.get("iconSmall")
                else "cdragon:cherry-augments.augmentSmallIconPath"
            ),
            "rosterSmall": "cdragon:cherry-augments.augmentSmallIconPath",
        },
        "effectText": effect_provenance,
        "effectTextByLocale": localized_effect_provenance,
        "dataValues": "cdragon:arena:en_us.dataValues" if arena_row else "",
        "calculations": "cdragon:arena:en_us.calculations" if arena_row else "",
    }
    if membership:
        cdragon["membership"] = membership
        provenance["membership"] = {
            "release_manifest": "release_manifest:augment-release-manifest.json",
            "kiwi_pool": "cdragon:kiwi.bin.AugmentList",
        }.get(membership.get("source"), "lol_wiki:ARAM:_Mayhem/Augments")

    return {
        "augmentId": augment_id,
        "slug": slug,
        "cdragon": cdragon,
        "name": names.get("en") or roster_row.get("nameTRA", ""),
        "names": names,
        "rarity": _normalize_rarity(
            roster_row.get("rarity"), arena_row.get("rarity") if arena_row else None
        ),
        "icon": {
            "large": icon_large,
            "small": icon_small,
            "rosterSmall": roster_small,
        },
        "effectText": effect,
        "effectTextByLocale": localized_effect,
        "dataValues": data_values,
        "calculations": calculations,
        "definitionPlaceholder": _is_placeholder(augment_id, names, effect, arena_row),
        "provenance": provenance,
    }


def build_base_catalog(
    roster: dict | list,
    arena_by_locale: dict[str, dict | list],
    stringtables_by_locale: dict[str, dict | list],
    registry_token_aliases: dict[str, str] | None = None,
    fetched_at: str | None = None,
    source: str = CDRAGON,
    wiki_rows: list[dict] | None = None,
    rosters_by_locale: dict[str, dict | list] | None = None,
    release_manifest: dict | list | None = None,
    augment_bins: list[dict | list] | None = None,
    kiwi_pool: set[str] | None = None,
) -> dict:
    """Build the Step 2 CDragon authoritative base catalog.

    `kiwi_pool` is `kiwi_pool_roster_ids(kiwi.bin)`. Registry rows it lists
    join with kiwi presence even without a readable kiwi_ key; rows it does not
    list are only reported here (`reports.kiwiPool`) and carry `kiwi.pool`
    false, never demoted: a removal is Riot's to announce, and the release
    manifest carries it. The assembler reads that flag together with the
    provider's play on the current patch to call such a row disabled, never
    removed (`assemble_augments.resolve_availability`).

    `release_manifest` is the reviewed manifest, or a list of manifests (the
    reviewed one, then Riot's own lists); each admits its listed rows in turn.

    This function is deliberately pure so unit tests can pass committed fixtures
    and never fetch live CommunityDragon.
    """
    stringtable_indexes = _stringtable_indexes(stringtables_by_locale)
    arena_en = _locale_payload(arena_by_locale, "en")
    arena_by_token = _arena_index(arena_en)
    roster_names_by_locale = _roster_names_by_locale(rosters_by_locale)
    kiwi_definitions = _kiwi_definition_index(_locale_payload(stringtables_by_locale, "en"))
    mayhem_roster, kiwi_report = _mayhem_roster_augments(
        roster,
        kiwi_definitions,
        registry_token_aliases=registry_token_aliases,
    )
    row_inputs = {
        "stringtable_indexes": stringtable_indexes,
        "arena_by_token": arena_by_token,
        "arena_by_locale": arena_by_locale,
        "roster_names_by_locale": roster_names_by_locale,
        "stringtables_by_locale": stringtables_by_locale,
        "augment_text_keys": augment_text_keys_from_bins(augment_bins or []),
    }
    augments = [
        _base_row(roster_row, kiwi_definition, membership=None, **row_inputs)
        for roster_row, kiwi_definition in mayhem_roster
    ]
    pool_report: dict = {"available": kiwi_pool is not None}
    if kiwi_pool is not None:
        admitted_ids = {augment["augmentId"] for augment in augments}
        pool_rows = [
            row for row in _roster_rows(roster)
            if str(row.get("id")) in kiwi_pool and row["augmentNameId"] not in admitted_ids
        ]
        pool_definition = {"present": True, "tokens": [], "keys": [], "kinds": []}
        augments.extend(
            _base_row(row, pool_definition, membership={"source": "kiwi_pool"}, **row_inputs)
            for row in pool_rows
        )
        pool_report.update({
            "size": len(kiwi_pool),
            "admitted": sorted(row["augmentNameId"] for row in pool_rows),
            "keyedButNotInPool": sorted(
                augment["augmentId"] for augment in augments
                if str(augment["cdragon"].get("rosterId")) not in kiwi_pool
                and augment["cdragon"]["kiwi"]["present"]
            ),
        })
        for augment in augments:
            augment["cdragon"]["kiwi"]["pool"] = str(augment["cdragon"].get("rosterId")) in kiwi_pool
    wiki_roster, wiki_report = _wiki_corroborated_roster_augments(roster, augments, wiki_rows or [])
    augments.extend(
        _base_row(roster_row, None, membership=membership, **row_inputs)
        for roster_row, membership in wiki_roster
    )
    manifest_report: dict[str, list] = {}
    for manifest in as_manifest_list(release_manifest):
        manifest_roster, report = _manifest_listed_roster_augments(roster, augments, manifest)
        augments.extend(
            _base_row(roster_row, None, membership=membership, **row_inputs)
            for roster_row, membership in manifest_roster
        )
        for key, rows in report.items():
            manifest_report.setdefault(key, []).extend(rows)
    if not manifest_report:
        manifest_report = _manifest_listed_roster_augments(roster, augments, None)[1]

    augments.sort(key=lambda augment: augment["augmentId"])
    return {
        "schemaVersion": 1,
        "identity_key": "CDragon augmentNameId",
        "generated_at": fetched_at or datetime.now(timezone.utc).isoformat(),
        "source": source,
        "sources": {
            "roster": ROSTER_URL,
            "rosterNames": {
                locale: ROSTER_URL_TEMPLATE.format(locale=cdragon_locale)
                for locale, cdragon_locale in CDRAGON_LOCALES.items()
                if locale != "en"
            },
            "arena": {
                locale: ARENA_URL_TEMPLATE.format(locale=cdragon_locale)
                for locale, cdragon_locale in CDRAGON_LOCALES.items()
            },
            "stringtable": {
                locale: STRINGTABLE_URL_TEMPLATE.format(locale=cdragon_locale)
                for locale, cdragon_locale in CDRAGON_LOCALES.items()
            },
            "wikiMembership": WIKI_PAGE_URL,
            "augmentTextKeys": list(AUGMENT_BIN_URLS),
        },
        "notes": [
            "CDragon registry presence is definition only; this catalog does not set live availability.",
            "Rows are matched from kiwi stringtable definition tokens to CDragon augmentNameId; kiwi presence is Mayhem definition evidence only.",
            "Rows with cdragon.membership come from registry rows without a readable kiwi name key that the LoL Wiki's Mayhem augment table names by display name and rarity.",
            "Rows with cdragon.membership.source release_manifest are registry rows the reviewed release manifest lists as added (Riot's notes), matched by augmentNameId, roster id, display name and rarity.",
            "Rows without an arenaApiName are registry/stringtable definitions with no rich arena dataValues/calculations in the fetched endpoint.",
        ],
        "counts": {
            **_catalog_counts(augments),
            "kiwiDefinitionTokens": kiwi_report["definitionTokens"],
            "kiwiUnmatchedTokens": len(kiwi_report["unmatchedTokens"]),
            "kiwiAmbiguousTokens": len(kiwi_report["ambiguousTokens"]),
            "kiwiAliasedTokens": len(kiwi_report["aliasedTokens"]),
            "wikiCorroboratedRows": len(wiki_report["admitted"]),
            "manifestListedRows": len(manifest_report["admitted"]),
            "kiwiPoolRows": len(pool_report.get("admitted", [])),
        },
        "reports": {
            "kiwiDefinitions": kiwi_report,
            "kiwiPool": pool_report,
            "wikiMembership": wiki_report,
            "releaseManifest": manifest_report,
        },
        "augments": augments,
    }


def fetch_roster_names_by_locale() -> dict[str, dict | list]:
    """Localized roster files; names only, so a failed locale falls back to English."""
    rosters: dict[str, dict | list] = {}
    for locale, cdragon_locale in CDRAGON_LOCALES.items():
        if locale == "en":
            continue
        try:
            rosters[locale] = fetch_json(ROSTER_URL_TEMPLATE.format(locale=cdragon_locale))
        except (OSError, ValueError) as exc:
            print(f"  [WARN] {cdragon_locale} roster names unavailable ({exc}); English nameTRA fallback")
    return rosters


def fetch_augment_bins() -> dict[str, dict | list]:
    """AugmentData bins by URL; a failed file just leaves its text keys (or the pool) out."""
    bins: dict[str, dict | list] = {}
    for url in AUGMENT_BIN_URLS:
        try:
            bins[url] = fetch_json(url)
        except (OSError, ValueError) as exc:
            print(f"  [WARN] augment bin unavailable ({url}: {exc}); its text keys are skipped")
    return bins


def fetch_wiki_membership_rows(previous_catalog: dict | None) -> list[dict]:
    """Wiki Mayhem augment rows; on a failed fetch, the names the last catalog admitted."""
    try:
        return extract_wiki_augments(fetch_wiki_html())
    except (RuntimeError, OSError, ValueError) as exc:
        carried = [
            {"name": augment["cdragon"]["membership"]["wikiName"], "wikiRarity": augment.get("rarity")}
            for augment in (previous_catalog or {}).get("augments", [])
            if isinstance((augment.get("cdragon") or {}).get("membership"), dict)
        ]
        print(f"  [WARN] wiki membership unavailable ({exc}); carrying forward {len(carried)} admitted name(s)")
        return carried


def fetch_base_catalog_inputs() -> tuple[dict | list, dict[str, dict | list], dict[str, dict | list]]:
    roster = fetch_json(ROSTER_URL)
    arena_by_locale = {
        locale: fetch_json(ARENA_URL_TEMPLATE.format(locale=cdragon_locale))
        for locale, cdragon_locale in CDRAGON_LOCALES.items()
    }
    stringtables_by_locale = {
        locale: fetch_json(STRINGTABLE_URL_TEMPLATE.format(locale=cdragon_locale))
        for locale, cdragon_locale in CDRAGON_LOCALES.items()
    }
    return roster, arena_by_locale, stringtables_by_locale


def registry_token_aliases_from_table(alias_table: dict | None) -> dict[str, str]:
    aliases: dict[str, str] = {}
    entries = alias_table.get("registry_token_aliases", []) if isinstance(alias_table, dict) else []
    if not isinstance(entries, list):
        return aliases
    for entry in entries:
        if not isinstance(entry, dict):
            continue
        token = registry_token(entry.get("token", ""))
        augment_id = entry.get("augmentNameId", "")
        if token and augment_id:
            aliases[token] = augment_id
    return aliases


def registry_rows_for_release_lists(roster: dict | list) -> list[dict]:
    """Roster rows as `riot_release_manifests` matches them: id, name, rarity."""
    return [
        {
            "augmentNameId": str(row["augmentNameId"]),
            "id": row.get("id"),
            "name": str(row.get("nameTRA") or "").strip(),
            "rarity": _normalize_rarity(row.get("rarity")),
        }
        for row in _roster_rows(roster)
    ]


def write_riot_releases(roster: dict | list, path: Path = RIOT_RELEASES_PATH) -> list[dict]:
    """Riot's own Mayhem lists, per patch, as release manifests (release_manifest.py)."""
    manifests, report = riot_release_manifests(
        load_json(PATCH_METADATA_PATH) or {},
        registry_rows_for_release_lists(roster),
    )
    payload = {
        "schemaVersion": 1,
        "source": "Riot patch notes (patch-metadata.json modeNotes.mayhem) matched to CommunityDragon cherry-augments.json",
        "manifests": manifests,
        "report": report,
    }
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    for patch, row in sorted(report.items()):
        unmatched = row.get("unmatched") or []
        print(
            f"  Riot {patch} Mayhem list: {row.get('additions', 0)} added, {row.get('removals', 0)} removed"
            + (f"; not matched to one registry row: {[item['name'] for item in unmatched]}" if unmatched else "")
        )
    return manifests


def write_base_catalog(path: Path = BASE_CATALOG_PATH) -> dict:
    roster, arena_by_locale, stringtables_by_locale = fetch_base_catalog_inputs()
    alias_table = load_json(IDENTITY_ALIAS_PATH) or {}
    reviewed = load_json(RELEASE_MANIFEST_PATH) if RELEASE_MANIFEST_PATH.exists() else None
    manifests = [*([reviewed] if reviewed else []), *write_riot_releases(roster)]
    bins = fetch_augment_bins()
    kiwi_pool = kiwi_pool_roster_ids(bins.get(KIWI_BIN_URL))
    if kiwi_pool is None:
        print("  [WARN] kiwi.bin augment pool unreadable; pool rows not admitted this run")
    catalog = build_base_catalog(
        roster,
        arena_by_locale,
        stringtables_by_locale,
        registry_token_aliases=registry_token_aliases_from_table(alias_table),
        wiki_rows=fetch_wiki_membership_rows(load_json(path)),
        rosters_by_locale=fetch_roster_names_by_locale(),
        release_manifest=manifests,
        augment_bins=list(bins.values()),
        kiwi_pool=kiwi_pool,
    )
    path.write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    manifest_report = catalog["reports"]["releaseManifest"]
    rejected = {key: len(rows) for key, rows in manifest_report.items() if key != "admitted" and rows}
    print(
        f"  Mayhem base catalog: {catalog['counts']['augments']} augments; "
        f"{catalog['counts']['richEndpointMatches']} rich endpoint matches; "
        f"{catalog['counts']['withTooltip']} with tooltip; "
        f"{catalog['counts']['withAllLocaleEffectText']} with effect text in every language; "
        f"{catalog['counts']['wikiCorroboratedRows']} admitted by wiki name (no readable kiwi key); "
        f"{catalog['counts']['manifestListedRows']} admitted by release manifest"
        + (f" (not admitted: {rejected})" if rejected else "")
    )
    pool = catalog["reports"]["kiwiPool"]
    if pool.get("available"):
        print(
            f"  kiwi pool: {pool['size']} entries; admitted by pool only: {pool['admitted']}; "
            f"kiwi key but not in pool: {pool['keyedButNotInPool']}"
        )
    print(f"  → {path.name} written")
    return catalog


# UI locale key → augments.json localized-name field.
_NAME_FIELDS = dict(NAME_FIELD_BY_CODE)


def localized_name_index() -> dict[str, dict[str, str]]:
    """norm(slug)/norm(name) → {locale: localized augment name} from augments.json."""
    data = load_json(INTERNAL_DATA_DIR / "augments.json") or {}
    index: dict[str, dict[str, str]] = {}
    for a in data.get("augments", []):
        names = {loc: a[field] for loc, field in _NAME_FIELDS.items() if a.get(field)}
        if not names:
            continue
        for key in (a.get("slug"), a.get("name")):
            if key:
                index.setdefault(norm(key), names)
    return index


def extract_augments(
    roster: dict | list,
    tooltips: dict[str, str],
    names_idx: dict[str, dict[str, str]],
    stringtable: dict | None = None,
    registry_token_aliases: dict[str, str] | None = None,
) -> list[dict]:
    out: list[dict] = []
    if stringtable is None:
        roster_rows = [
            (augment, None)
            for augment in _roster_rows(roster)
            if augment.get("augmentNameId", "").startswith("ARAM_")
        ]
        stringtable_index: dict[str, dict[str, dict]] = {}
    else:
        roster_rows, _kiwi_report = _mayhem_roster_augments(
            roster,
            _kiwi_definition_index(stringtable),
            registry_token_aliases=registry_token_aliases,
        )
        stringtable_index = build_stringtable_definition_index(stringtable)

    for a, kiwi_definition in roster_rows:
        name_id = a.get("augmentNameId", "")
        core = name_id.removeprefix("ARAM_")
        tokens = _roster_tokens(a, stringtable_index, kiwi_definition)
        token = tokens[0] if tokens else registry_token(core)
        name_entry = _best_string_entry(stringtable_index, tokens, ("name",))
        en_name = (name_entry or {}).get("value") or a.get("nameTRA") or core
        # Join to localized names; fall back to the English name per locale.
        # The prior catalog can contain poisoned localized name fields. Never
        # promote game-rules markup from that cache into the latest/PBE snapshot.
        names = {
            locale: value
            for locale, value in names_idx.get(token, {}).items()
            if isinstance(value, str) and not _RULES_TEXT.search(value)
        }
        # English always follows the currently fetched authoritative stringtable.
        names["en"] = en_name
        out.append({
            "nameId": name_id,
            "name": en_name,
            "names": names,
            "slug": _slug_from_name_id(name_id),
            "rarity": RARITY_MAP.get(a.get("rarity", ""), a.get("rarity", "")),
            "tooltip": tooltips.get(token, ""),
        })
    out.sort(key=lambda x: x["nameId"])
    return out


def pending_pbe_augments(
    pbe_roster: dict | list,
    latest_roster: dict | list,
    arena_payload: dict | list,
    extracted: list[dict],
) -> list[dict]:
    """PBE roster rows that are new this cycle but have no readable kiwi_ name key yet.

    Mayhem membership normally comes from `kiwi_<token>_name` stringtable keys.
    When Riot ships a new Mayhem set to PBE, CommunityDragon publishes the
    roster rows (id, `nameTRA`, rarity) before its hash list resolves the new
    stringtable keys, so the kiwi gate silently drops every new augment (26.21:
    35 rows on PBE, 0 previewed). A preview may show such a row when it is
    absent from the live roster, is not an Arena augment (CDragon's arena
    file lists those by apiName/name), and does not duplicate a row already
    extracted. These rows carry English names only and no tooltip until the
    keys resolve; they never reach the live catalog, which keeps the kiwi gate.
    """
    latest_ids = {str(row.get("augmentNameId")) for row in _roster_rows(latest_roster)}
    arena_tokens: set[str] = set()
    for row in _arena_augments(arena_payload):
        for value in (row.get("apiName"), row.get("name")):
            token = norm(str(value or ""))
            if token:
                arena_tokens.add(token)
    known_ids = {str(row.get("nameId")) for row in extracted}
    known_tokens = {registry_token(str(row.get("nameId", ""))) for row in extracted}
    known_slugs = {str(row.get("slug")) for row in extracted}

    pending: list[dict] = []
    for row in _roster_rows(pbe_roster):
        name_id = str(row["augmentNameId"])
        name = str(row.get("nameTRA") or "").strip()
        if name_id in latest_ids or name_id in known_ids:
            continue
        if not name or not re.search(r"[A-Za-z0-9]", name) or _RULES_TEXT.search(name):
            continue
        if norm(name_id) in arena_tokens or norm(name) in arena_tokens:
            continue
        slug = _slug_from_name_id(name_id)
        if registry_token(name_id) in known_tokens or slug in known_slugs:
            continue
        known_tokens.add(registry_token(name_id))
        known_slugs.add(slug)
        pending.append({
            "nameId": name_id,
            "name": name,
            "names": {"en": name},
            "slug": slug,
            "rarity": RARITY_MAP.get(row.get("rarity", ""), row.get("rarity", "")),
            "tooltip": "",
            # The roster row carries the card art before any text resolves.
            "icon": {"rosterSmall": str(row.get("augmentSmallIconPath") or "")},
        })
    pending.sort(key=lambda x: x["nameId"])
    return pending


def diff_augments(old: list[dict], new: list[dict]) -> dict[str, list]:
    """Compatibility projection over the shared normalized entity comparator.

    The established hotfix feed keeps its legacy delta shape while the actual
    canonical-id comparison is now shared with champions and items.
    """
    old_by = {a["nameId"]: a for a in old}
    new_by = {a["nameId"]: a for a in new}
    if not old_by and not new_by:
        return {"added": [], "removed": [], "changed": []}
    old_snapshot = build_snapshot(
        entity_type="augment",
        branch="latest",
        source_version="legacy-augment-diff",
        source_patch_label="legacy-augment-diff",
        observed_at="1970-01-01T00:00:00Z",
        entities=normalize_augment_entities(old),
    )
    new_snapshot = build_snapshot(
        entity_type="augment",
        branch="latest",
        source_version="legacy-augment-diff",
        source_patch_label="legacy-augment-diff",
        observed_at="1970-01-01T00:00:00Z",
        entities=normalize_augment_entities(new),
    )
    events = compare_snapshots(old_snapshot, new_snapshot, detected_at="1970-01-01T00:00:00Z")
    added = [new_by[event["canonical_id"]] for event in events if event["change_kind"] == "added"]
    removed = [old_by[event["canonical_id"]] for event in events if event["change_kind"] == "removed"]
    changed = []
    for event in events:
        if event["change_kind"] in {"added", "removed"}:
            continue
        fields = [field for field in ("rarity", "tooltip", "name") if field in event["fields_changed"]]
        if fields:
            name_id = event["canonical_id"]
            changed.append({
                "nameId": name_id,
                "new": new_by[name_id],
                "fields": fields,
                "before": {field: old_by[name_id].get(field) for field in fields},
                "after": {field: new_by[name_id].get(field) for field in fields},
            })
    return {"added": added, "removed": removed, "changed": changed}


def load_json(path: Path) -> dict | None:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return None


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--base-catalog-only",
        action="store_true",
        help="Fetch CDragon and write only data/internal/augment-base-catalog.json.",
    )
    parser.add_argument(
        "--base-catalog",
        action="store_true",
        help="Also write data/internal/augment-base-catalog.json after the hotfix snapshot.",
    )
    args = parser.parse_args()

    if args.base_catalog_only or args.base_catalog:
        write_base_catalog()
        return

    raise SystemExit(
        "Augment hotfix detection moved to cdragon_patch_pipeline.py; "
        "use --base-catalog-only for this base-catalog extractor."
    )


if __name__ == "__main__":
    main()
