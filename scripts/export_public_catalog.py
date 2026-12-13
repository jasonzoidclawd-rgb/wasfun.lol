#!/usr/bin/env python3
"""Export sanitized public catalogs from full internal generated data."""

from __future__ import annotations

import argparse
import html
import json
import re
import shutil
from pathlib import Path

from data_paths import INTERNAL_DATA_DIR, ROOT
from locale_registry import DESCRIPTION_FIELD_BY_KEY
from release_manifest import as_manifest_list, manifest_introductions, manifest_latest_additions, patch_key
from augment_first_seen import first_seen_patches
from augment_wiki_translations import build_public_wiki_text
from item_text_locales import build_public_item_text
from intel_undocumented import riot_status_index
from mayhem_item_shop import mayhem_item_shop
from patch_event_projection import (
    build_patch_notes_projection,
    build_preview_projection,
    catalog_names,
    with_catalog_slugs,
)

PUBLIC_DATA_DIR = ROOT / "public" / "data"
COPY_FILES = ("abilities.json", "champions.json", "meta.json")
LOCALIZED_AUGMENT_DESCRIPTION_FIELDS = dict(DESCRIPTION_FIELD_BY_KEY)
TAG_RE = re.compile(r"<[^>]+>")
BR_RE = re.compile(r"<br\s*/?>", re.IGNORECASE)
WHITESPACE_RE = re.compile(r"\s+")
# Inline icon markers from the client stringtable (`%i:scaleCooldown%`): no text meaning.
# Value slots (`@Haste@`) and keyword slots (`{{ Item_Keyword_OnHit }}`) stay for the
# renderer (src/lib/augments/game-text.ts): numbers cannot be filled from Arena data values
# and keywords need the visitor's locale.
ICON_RE = re.compile(r"%i:[^%\s]+%")
# In-game stat trackers ("Damage Dealt to Champions: @f1.0@") count during a match
# and have no value on a page; rules prose without an @f…@ tracker stays.
TRACKER_RULES_RE = re.compile(r"<rules>[^<@]*@f[\d.]*@[^<@]*</rules>", re.IGNORECASE)
SPACE_BEFORE_PUNCT_RE = re.compile(r"\s+([.,;:!?\u3002\uff0c\u3001\uff1b\uff1a\uff01\uff1f])")


def read_json(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path: Path, data: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps(data, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )


def copy_json(source: Path, destination: Path) -> None:
    destination.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(source, destination)


def write_sanitized_json(source: Path, destination: Path, forbidden: set[str]) -> None:
    original = read_json(source)
    sanitized = strip_keys(original, forbidden)
    if sanitized == original:
        copy_json(source, destination)
    else:
        write_json(destination, sanitized)


def strip_keys(value, forbidden: set[str]):
    if isinstance(value, list):
        return [strip_keys(entry, forbidden) for entry in value]
    if isinstance(value, dict):
        return {
            key: strip_keys(entry, forbidden)
            for key, entry in value.items()
            if key not in forbidden
        }
    return value


def sanitized_description(value: object) -> str | None:
    if not isinstance(value, str):
        return None
    text = TRACKER_RULES_RE.sub("", value)
    text = BR_RE.sub(" ", text)
    text = TAG_RE.sub("", text)
    text = html.unescape(text)
    text = ICON_RE.sub("", text)
    text = WHITESPACE_RE.sub(" ", text)
    text = SPACE_BEFORE_PUNCT_RE.sub(r"\1", text).strip()
    return text or None


# Riot's value slot: "@ADAmp@", "@ADAmp*100@" (game_tooltips.py SLOT).
VALUE_SLOT_RE = re.compile(r"@([A-Za-z0-9_.:{}]+?)(?:\*(-?[0-9.]+))?@")
# effectTextByLocale keys whose language writes the decimal mark as a comma
# (the same answer Intl.NumberFormat gives the site: format-decimal.test.ts).
COMMA_DECIMAL_LOCALES = frozenset({"es", "pt_br", "de", "fr", "ru", "vi", "tr", "pl"})


def fill_value_slots(text: str, values: object, locale_key: str) -> str:
    """Put the augment's own Mayhem data values into its description's slots.

    `values` are the AugmentData numbers of this augment
    (augment-spell-calculations.json, read from the game's kiwi.bin). A slot is
    filled only when it names one of them and the result is a number two
    decimals show exactly. A formula (`@Calc_Damage@`), a live counter (`@f1@`),
    a value the game files do not carry and a number that would need rounding
    all stay slots: the pages mask a slot, and nothing here guesses.
    """
    if not isinstance(values, dict) or "@" not in text:
        return text
    by_name = {
        str(name).lower(): value for name, value in values.items()
        if isinstance(value, (int, float)) and not isinstance(value, bool)
    }

    def fill(match: re.Match[str]) -> str:
        value = by_name.get(match.group(1).lower())
        if value is None:
            return match.group(0)
        value = float(value) * float(match.group(2) or 1)
        shown = round(value, 2)
        if abs(value - shown) > 1e-6:
            return match.group(0)
        number = f"{shown:.2f}".rstrip("0").rstrip(".")
        return number.replace(".", ",") if locale_key in COMMA_DECIMAL_LOCALES else number

    return VALUE_SLOT_RE.sub(fill, text)


# Formula slots a second, independent implementation computed to the same value
# (who, when and from which game version: the file's own header). Refreshed by
# a new blind run, never by hand; a value the game data moved since is masked.
SLOT_CROSSCHECK_PATH = ROOT / "data" / "crosschecks" / "augment-description-slots.json"
# LoL Wiki text Riot's own tooltip contradicts; pages hide it (src/lib/augments/wiki-contradictions.ts).
WIKI_CONTRADICTIONS_PATH = ROOT / "src" / "lib" / "augments" / "wiki-contradictions.json"


def wiki_contradicted(augment: dict, path: Path = WIKI_CONTRADICTIONS_PATH) -> bool:
    """True while the English wiki text still carries a fragment Riot's tooltip contradicts."""
    wiki = augment.get("wikiDescription")
    if not isinstance(wiki, str) or not wiki:
        return False
    entries = (read_optional_json(path).get("augments") or {}).get(augment.get("slug"), [])
    return any(isinstance(e, dict) and e.get("wiki") and e["wiki"] in wiki for e in entries)


def _same_value(ours: object, agreed: object) -> bool:
    if isinstance(ours, bool) or isinstance(agreed, bool):
        return ours is agreed
    if isinstance(ours, (int, float)) and isinstance(agreed, (int, float)):
        return abs(float(ours) - float(agreed)) <= 1e-9
    if isinstance(ours, dict) and isinstance(agreed, dict):
        return ours.keys() == agreed.keys() and all(_same_value(ours[k], agreed[k]) for k in ours)
    if isinstance(ours, list) and isinstance(agreed, list):
        return len(ours) == len(agreed) and all(_same_value(a, b) for a, b in zip(ours, agreed))
    return ours == agreed


def description_slot_values(augment: dict, entry: object, agreed: object) -> dict:
    """Slot (as the description writes it, without the @) -> tooltip value object.

    `entry` is the augment's row of augment-spell-calculations.json, `agreed`
    its row of the cross-check file. A slot is published only when the value
    computed now from `entry` equals the agreed one; everything else stays a
    slot for the page to mask.
    """
    if not isinstance(entry, dict) or not isinstance(agreed, dict) or not agreed:
        return {}
    from game_tooltips import LIVE, Gap, Spell, _display_hints, _percent

    spell = Spell(entry, ranks=[1], display=_display_hints(entry.get("calculations")))
    out: dict = {}
    for field, text in augment.items():
        if not (field == "description" or field.startswith("description_")) or not isinstance(text, str):
            continue
        for match in VALUE_SLOT_RE.finditer(text):
            slot = match.group(0)[1:-1]
            if slot in out or slot not in agreed or LIVE.match(match.group(0)):
                continue
            try:
                value = spell.slot(match.group(1), float(match.group(2)) if match.group(2) else None)
            except (Gap, ValueError):
                continue
            # The lane keeps the formula, not Riot's display-as-percent flag: the agreed value says
            # which of the two readings of the same number the game prints.
            for shown in (value, _percent(value)):
                if _same_value(shown, agreed[slot]):
                    out[slot] = shown
                    break
    return out


def add_public_localized_augment_descriptions(augment: dict, values: object = None) -> None:
    by_locale = augment.get("effectTextByLocale")
    if not isinstance(by_locale, dict):
        return

    def card_text(locale_key: str) -> str | None:
        # Upgrade augments (Upgrade Mikael's Blessing) leave `desc` empty and
        # carry their text in `tooltip` only.
        localized = by_locale.get(locale_key)
        if not isinstance(localized, dict):
            return None
        text = sanitized_description(localized.get("desc")) or sanitized_description(localized.get("tooltip"))
        return fill_value_slots(text, values, locale_key) if text else None

    for locale_key, public_field in LOCALIZED_AUGMENT_DESCRIPTION_FIELDS.items():
        description = card_text(locale_key)
        if description:
            augment[public_field] = description

    # English pages read the wiki text; 17 live augments (Orbital Laser, 26.21)
    # had none and rendered an empty Effect section. Riot's English card text
    # fills the gap until the wiki catches up, and stands in for a wiki text
    # Riot's tooltip contradicts, which pages do not show.
    if (not augment.get("wikiDescription") or wiki_contradicted(augment)) and not augment.get("description"):
        english = card_text("en")
        if english:
            augment["description"] = english


def build_public_augments(internal_dir: Path, forbidden: set[str]) -> dict:
    augments = read_json(internal_dir / "augments.json")
    pool_rules = read_json(internal_dir / "pool-rules.json")
    lifecycle = pool_rules.get("lifecycle", {}) if isinstance(pool_rules, dict) else {}
    removed_patches = lifecycle.get("removed", {}) if isinstance(lifecycle, dict) else {}
    added_patches = lifecycle.get("added", {}) if isinstance(lifecycle, dict) else {}
    riot_added = manifest_latest_additions(read_optional_json(internal_dir / "augment-riot-releases.json") or None)
    playable_patch = build_playable_patch_overrides(internal_dir)
    first_seen = first_seen_patches(internal_dir)
    # Each augment's Mayhem data values, as the cdragon-live lane read them from kiwi.bin.
    calculations = read_optional_json(internal_dir / "augment-spell-calculations.json")
    augment_values = calculations.get("augments") if isinstance(calculations, dict) else None
    augment_values = augment_values if isinstance(augment_values, dict) else {}
    agreed_slots = read_optional_json(SLOT_CROSSCHECK_PATH).get("agreed")
    agreed_slots = agreed_slots if isinstance(agreed_slots, dict) else {}

    for augment in augments.get("augments", []):
        slug = augment.get("slug")
        if not slug:
            continue
        entry = augment_values.get(str(augment.get("augmentId") or ""))
        add_public_localized_augment_descriptions(augment, (entry or {}).get("values"))
        slot_values = description_slot_values(augment, entry, agreed_slots.get(str(augment.get("augmentId") or "")))
        if slot_values:
            augment["description_values"] = slot_values
        # A lifecycle patch is published ONLY when it comes from an observed
        # CDragon transition (we saw the entity present, then absent, or the
        # reverse). Entities that were already absent when tracking began have
        # no such event and therefore get no date — absent, not guessed. The
        # event kind travels with it so copy can say "added in" rather than
        # inferring "removed in" from the entity's current state.
        removed_patch = removed_patches.get(slug)
        # An augment the snapshot diff cannot see (admitted by the Mayhem pool
        # alone) is dated by the first-seen ledger: same kind of evidence, the
        # patch whose live game files first carried it.
        added_patch = added_patches.get(slug) or first_seen.get(str(augment.get("augmentId") or ""))
        # Provenance travels with the date. Every dated event we can currently
        # produce comes from a CDragon snapshot diff, which establishes when we
        # FIRST OBSERVED the transition — not that Riot made the change in that
        # patch. An undocumented hotfix, a late CDragon publish, or an
        # incomplete previous snapshot all produce the same observation, so the
        # copy must stay evidential. `riot_patch_notes` is modelled for a future
        # authoritative entity-level source; the Riot lane carries prose only.
        if removed_patch:
            augment.setdefault("flags", {})["lifecycle_patch"] = removed_patch
            augment["flags"]["lifecycle_event"] = "removed"
            augment["flags"]["lifecycle_provenance"] = "snapshot_diff"
        elif added_patch:
            augment.setdefault("flags", {})["lifecycle_patch"] = added_patch
            augment["flags"]["lifecycle_event"] = "added"
            augment["flags"]["lifecycle_provenance"] = "snapshot_diff"
        # Site changes follow the patch version: when Riot's own notes list the
        # augment as new in the snapshot's patch or a later one, Riot's patch
        # dates it (listed in 26.21 but not playable until 26.22). Only Riot's
        # lists count here, not the reviewed manifest.
        riot_patch = riot_added.get(str(augment.get("augmentId") or ""))
        if riot_patch and not removed_patch:
            current = patch_key(added_patch) if added_patch else None
            if current is None or patch_key(riot_patch) >= current:
                flags = augment.setdefault("flags", {})
                flags["lifecycle_patch"] = riot_patch
                flags["lifecycle_event"] = "added"
                flags["lifecycle_provenance"] = "riot_patch_notes"
        # A reviewed override wins outright (listed in Riot's notes, never
        # playable that patch), except over a removal.
        override_patch = playable_patch.get(str(augment.get("augmentId") or ""))
        if override_patch and not removed_patch:
            flags = augment.setdefault("flags", {})
            flags["lifecycle_patch"] = override_patch
            flags["lifecycle_event"] = "added"
            flags["lifecycle_provenance"] = "owner_review"

    # Rows named "???" (a scrape placeholder, and a CDragon registry entry Riot
    # has not named yet) are nothing a reader can use: they rendered a "???"
    # row on the Retired tab and two sitemap URLs.
    augments["augments"] = [a for a in augments.get("augments", []) if not is_placeholder_augment(a)]
    if isinstance(augments.get("counts"), dict):
        counts = augments["counts"]
        counts["augments"] = len(augments["augments"])
        if isinstance(counts.get("availability"), dict):
            for status in counts["availability"]:
                counts["availability"][status] = sum(
                    1 for a in augments["augments"] if (a.get("availability") or {}).get("status") == status
                )
    return strip_keys(augments, forbidden)


def is_placeholder_augment(augment: dict) -> bool:
    name = str(augment.get("name") or "").strip()
    return not name or set(name) <= {"?"}


PUBLIC_COMBO_TIERS = {"S"}
MAX_TEASER_PER_CHAMPION = 3


def champion_augment_win_rates(build_feed: dict | None, augment_ids: dict[str, str]) -> dict[str, dict[str, float]]:
    """{champion: {augment slug: the champion's own win rate}}, only when the
    provider labels augment win rates champion-specific (never global ones)."""
    if not isinstance(build_feed, dict):
        return {}
    status = ((build_feed.get("semantics") or {}).get("augments[].winRate") or {}).get("status")
    if status != "champion-specific":
        return {}
    slug_by_id = {augment_id: slug for slug, augment_id in augment_ids.items()}
    out: dict[str, dict[str, float]] = {}
    for champion, row in (build_feed.get("champions") or {}).items():
        rates: dict[str, float] = {}
        for augment in (row or {}).get("augments") or []:
            slug = slug_by_id.get(str(augment.get("augmentId") or ""))
            win_rate, games = augment.get("winRate"), augment.get("games")
            if slug and isinstance(win_rate, (int, float)) and isinstance(games, (int, float)) and games > 0:
                rates[slug] = float(win_rate)
        if rates:
            out[champion] = rates
    return out


def build_combo_teaser(
    combos: list[dict],
    build_feed: dict | None = None,
    augment_ids: dict[str, str] | None = None,
) -> list[dict]:
    """Top S-tier combos per champion, names + tier only (no internal ref).

    Every S combo ties on tier, and the generator lists ties alphabetically, so
    the champion page's three "synergy" picks used to be whichever S combos
    sorted first by name. When the champion has its own measured augment rows,
    its measured combos come first, ordered by that win rate.
    """
    rates = champion_augment_win_rates(build_feed, augment_ids or {})
    by_champion: dict[str, list[dict]] = {}
    for combo in combos:
        if combo.get("tier") not in PUBLIC_COMBO_TIERS:
            continue
        champion = combo.get("champion")
        augment = combo.get("augment")
        if not (champion and augment):
            continue
        by_champion.setdefault(champion, []).append(combo)

    teaser: list[dict] = []
    for champion, rows in by_champion.items():
        own = rates.get(champion)
        if own:
            # Measured combos first by that rate; unmeasured ones keep the
            # generator order and only fill slots the measured ones leave.
            rows = sorted(
                rows,
                key=lambda row: (row.get("augmentSlug") not in own, -own.get(row.get("augmentSlug"), 0.0)),
            )
        for combo in rows[:MAX_TEASER_PER_CHAMPION]:
            teaser.append({
                "champion": champion,
                "augment": combo["augment"],
                "tier": combo["tier"],
            })
    return teaser


def build_public_hotfixes(hotfixes: dict) -> dict:
    events = []
    for event in hotfixes.get("events", []):
        changes = [
            change for change in event.get("changes", [])
            if change.get("type") != "mechanism" and change.get("status") != "bug_mechanism"
        ]
        if changes:
            events.append({**event, "changes": changes})
    return {**hotfixes, "events": events}


def build_live_entity_lookup(internal_dir: Path) -> dict[str, set[str]]:
    """PBE cards may link only to entities already present in the live catalog."""
    champions = read_json(internal_dir / "champions.json")
    augments = read_json(internal_dir / "augments.json")
    items = read_json(internal_dir / "items.json")
    return {
        "champion": {
            str(row["slug"])
            for row in champions.get("champions", [])
            if isinstance(row, dict) and row.get("slug")
        },
        "augment": {
            str(row["slug"])
            for row in augments.get("augments", [])
            if isinstance(row, dict) and row.get("slug")
        },
        "item": {
            str(row["id"])
            for row in items.get("items", [])
            if isinstance(row, dict) and row.get("id") is not None
        },
    }


def build_augment_slug_by_id(internal_dir: Path) -> dict[str, str]:
    """{CommunityDragon augment id: catalog slug}, for patch events keyed by id."""
    return {
        str(row["augmentId"]): str(row["slug"])
        for row in read_json(internal_dir / "augments.json").get("augments", [])
        if isinstance(row, dict) and row.get("augmentId") and row.get("slug")
    }


def build_live_augment_slugs(internal_dir: Path) -> set[str]:
    """Augments the catalog lists as live today: a patch-notes "removed" row for
    one of these is a gap in the game files, not a removal."""
    return {
        str(row["slug"])
        for row in read_json(internal_dir / "augments.json").get("augments", [])
        if isinstance(row, dict)
        and row.get("slug")
        and (row.get("availability") or {}).get("status") == "confirmed_live"
    }


# Catalog states that mean the game has already shipped the augment.
SHIPPED_AUGMENT_STATUSES = frozenset({"confirmed_live", "disabled", "removed"})


def build_shipped_augment_ids(internal_dir: Path) -> set[str]:
    """CommunityDragon ids of the augments the game is playing or has played: a
    PBE "added" row for one of these is the live files lacking a readable name
    (26.21's 35, live since Oct 21; Poro Stampede, whose roster row is the same
    on live), not a new augment. A registry candidate never shipped, so it stays."""
    return {
        str(row["augmentId"])
        for row in read_json(internal_dir / "augments.json").get("augments", [])
        if isinstance(row, dict)
        and row.get("augmentId")
        and (row.get("availability") or {}).get("status") in SHIPPED_AUGMENT_STATUSES
    }


def build_playable_patch_overrides(internal_dir: Path) -> dict[str, str]:
    """{CommunityDragon id: patch} from the owner-reviewed
    `augment-playable-patch.json`: augments Riot's notes list in a patch where
    the game never made them playable. Malformed rows are ignored."""
    document = read_optional_json(internal_dir / "augment-playable-patch.json")
    rows = document.get("rows") if isinstance(document, dict) else None
    overrides: dict[str, str] = {}
    for row in rows if isinstance(rows, list) else []:
        if not isinstance(row, dict):
            continue
        augment_id, patch = str(row.get("augmentId") or ""), str(row.get("patch") or "")
        if augment_id and patch_key(patch) is not None:
            overrides[augment_id] = patch
    return overrides


def build_augment_introductions(internal_dir: Path) -> dict[str, str]:
    """{CommunityDragon id: patch} for the augments a release manifest adds:
    the reviewed manifest and Riot's own lists (`augment-riot-releases.json`).
    The owner-reviewed playable-patch override replaces a manifest date."""
    manifests = [
        *as_manifest_list(read_optional_json(internal_dir / "augment-release-manifest.json") or None),
        *as_manifest_list(read_optional_json(internal_dir / "augment-riot-releases.json") or None),
    ]
    return {**manifest_introductions(manifests), **build_playable_patch_overrides(internal_dir)}


def build_catalog_names(
    internal_dir: Path,
    game_names: dict | None = None,
) -> dict[str, dict[str, dict[str, str]]]:
    """Every catalog entity's localized names, for the patch rows whose event
    stored English only (a removed augment, an item added since its snapshot).

    `game_names` is `patch-text-locales.json`'s `names.augment`: the game's own
    names for an augment the catalog has not listed yet, by CommunityDragon id.
    """
    augments = catalog_names(read_json(internal_dir / "augments.json").get("augments"), "slug")
    for canonical_id, names in ((game_names or {}).get("augment") or {}).items():
        augments.setdefault(str(canonical_id), names)
    return {
        "augment": augments,
        "champion": catalog_names(read_json(internal_dir / "champions.json").get("champions"), "slug"),
        "item": catalog_names(read_json(internal_dir / "items.json").get("items"), "id"),
    }


def read_optional_json(path: Path) -> dict:
    """A generated file that may not have been produced yet (an optional lane)."""
    try:
        return read_json(path)
    except (FileNotFoundError, ValueError):
        return {}


def export_public_catalog(
    internal_dir: Path = INTERNAL_DATA_DIR,
    public_dir: Path = PUBLIC_DATA_DIR,
) -> None:
    for filename in COPY_FILES:
        copy_json(internal_dir / filename, public_dir / filename)
    # Per-champion ARAM / Mayhem balance: game balance from the LoL Wiki, not a
    # statistic. Its optional lane may not have produced a file yet.
    if (internal_dir / "champion-mode-balance.json").exists():
        copy_json(internal_dir / "champion-mode-balance.json", public_dir / "champion-mode-balance.json")
    # Headliner bands and rules: Riot's client text, not a statistic (optional lane).
    if (internal_dir / "headliners.json").exists():
        copy_json(internal_dir / "headliners.json", public_dir / "headliners.json")

    forbidden_telemetry = {
        "win_rate",
        "winRate",
        "oracleScore",
        "modelWeights",
        "scoreBreakdown",
        # `availability` is deliberately NOT stripped: its resolved `status` is
        # the catalog's most useful public fact and the only thing that lets a
        # reader tell a temporarily disabled augment from one deleted patches
        # ago. The raw multi-source `signals` tree underneath it stays private —
        # stripping it recursively leaves exactly {"status": ...}.
        "signals",
        "provenance",
        "dataValues",
        "calculations",
        "wikiAvailabilityNotes",
        "wikiFetchedAt",
        "cdragon",
        "cdragonIcon",
        "cdragonRarity",
        "canonicalTooltip",
        "effectText",
        "effectTextByLocale",
        "definitionPlaceholder",
        "legacyCatalogRow",
    }
    # winRateCoverage counts augments with a win rate: statistics metadata that
    # must not outlive WASFUN_AUGMENT_STATS=off, and nothing public reads it.
    forbidden_augment_telemetry = forbidden_telemetry | {"wikiNotes", "winRateCoverage"}
    public_augments = build_public_augments(internal_dir, forbidden_augment_telemetry)
    write_json(public_dir / "augments.json", public_augments)
    # The wiki text in each site language, only while its translation still
    # matches the current English wiki text (scripts/augment_wiki_translations.py).
    write_json(public_dir / "augment-wiki-text.json", build_public_wiki_text(public_augments["augments"]))
    write_sanitized_json(
        internal_dir / "items.json",
        public_dir / "items.json",
        forbidden_telemetry,
    )
    # Riot's item stats and effects in each site language (optional lane
    # item-text-locales), only while they match the current English text.
    write_json(
        public_dir / "item-text.json",
        build_public_item_text(
            read_json(internal_dir / "items.json"),
            read_optional_json(internal_dir / "item-text-locales.json"),
        ),
    )
    # One explicit projection boundary for patch data.  The browser consumes
    # these bounded presentation files, never internal CDragon snapshots or
    # event-history/provenance archives.
    known_entities = build_live_entity_lookup(internal_dir)
    locale_text = read_optional_json(internal_dir / "patch-text-locales.json")
    catalog = build_catalog_names(internal_dir, locale_text.get("names"))
    augment_slugs = build_augment_slug_by_id(internal_dir)
    patch_events = with_catalog_slugs(read_json(internal_dir / "patch-events.json"), augment_slugs)
    patch_metadata = read_json(internal_dir / "patch-metadata.json")
    # The item rows a Mayhem player can buy (the twin of mayhemCatalog in
    # src/lib/items/catalog.ts): other modes' items and copies stay off both lists.
    item_shop = mayhem_item_shop(read_json(internal_dir / "items.json"))
    write_json(
        public_dir / "patch-notes.json",
        build_patch_notes_projection(
            patch_events,
            patch_metadata,
            known=known_entities,
            pbe_archive=with_catalog_slugs(read_json(internal_dir / "pbe-preview.json"), augment_slugs),
            live_augments=build_live_augment_slugs(internal_dir),
            catalog=catalog,
            locale_text=locale_text,
            augment_introductions=build_augment_introductions(internal_dir),
            riot_notes=riot_status_index(read_optional_json(internal_dir / "undocumented-changes.json")),
            item_shop=item_shop,
        ),
    )
    pbe_archive = with_catalog_slugs(read_json(internal_dir / "pbe-preview.json"), augment_slugs)
    write_json(
        public_dir / "pbe-preview.json",
        build_preview_projection(
            pbe_archive, known_entities, catalog, build_shipped_augment_ids(internal_dir), item_shop,
        ),
    )

    # Freemium combo teaser: publish a small slice of the headline S-tier
    # "strong combos" (champion/augment/tier only) for SEO + AI-citability and
    # as a conversion hook. The full 575-combo set, C-tier traps, oracle scores,
    # and the curated internal `ref` stay member-only.
    combos = read_json(internal_dir / "combos.json")
    combos["combos"] = build_combo_teaser(
        combos.get("combos", []),
        read_optional_json(internal_dir / "champion-build-feed.json"),
        {slug: augment_id for augment_id, slug in augment_slugs.items()},
    )
    write_json(public_dir / "combos.json", combos)

    pool_rules = read_json(internal_dir / "pool-rules.json")
    # `disabled` is published: which augments are currently switched off is a
    # plain fact about the live game (the League wiki publishes it too), and
    # emptying it made the site unable to distinguish disabled from removed.
    # The curated exclusion/synergy rules remain member-only.
    for field in ("mutually_exclusive", "item_exclusions", "ally_exclusions"):
        pool_rules[field] = []
    pool_rules["lifecycle"] = {"added": {}, "removed": {}}
    pool_rules.pop("availability", None)
    pool_rules.pop("availability_overrides", None)
    write_json(public_dir / "pool-rules.json", pool_rules)

    # Lane/clock status drives the public degraded banner. Without it the site
    # cannot tell a reader that its data is behind, which is how 59 days of
    # stale data were presented as current.
    status = read_json(internal_dir / "pipeline-status.json") if (
        internal_dir / "pipeline-status.json"
    ).exists() else {}
    if status:
        write_json(public_dir / "pipeline-status.json", strip_keys(status, forbidden_telemetry))

    # `patch-events.json` is the authoritative hotfix feed.  The legacy
    # mayhem-hotfixes file is intentionally not exported or consumed here.


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--internal-dir", type=Path, default=INTERNAL_DATA_DIR)
    parser.add_argument("--public-dir", type=Path, default=PUBLIC_DATA_DIR)
    args = parser.parse_args()

    export_public_catalog(args.internal_dir, args.public_dir)
    print(f"Exported sanitized public catalogs from {args.internal_dir} to {args.public_dir}")


if __name__ == "__main__":
    main()
