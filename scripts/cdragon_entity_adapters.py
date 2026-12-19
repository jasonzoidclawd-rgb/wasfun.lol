"""Explicit CDragon entity adapters around the shared snapshot primitives."""

from __future__ import annotations

import copy
import math
import re
from typing import Any

from augment_name_id_renames import canonical_augment_name_id


class AdapterError(ValueError):
    """CDragon changed shape in a way that cannot be normalized truthfully."""


def _slug(value: str) -> str:
    return re.sub(r"(^-|-$)", "", re.sub(r"[^a-z0-9]+", "-", value.lower()))


def _names(row: dict[str, Any], fallback: str) -> dict[str, str]:
    names = row.get("names")
    if isinstance(names, dict):
        cleaned = {str(key): str(value) for key, value in names.items() if isinstance(value, str) and value}
        if cleaned:
            cleaned.setdefault("en", fallback)
            return cleaned
    return {"en": fallback}


def _sorted(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    ids: set[str] = set()
    for row in rows:
        if row["id"] in ids:
            raise AdapterError(f"duplicate canonical id: {row['id']}")
        ids.add(row["id"])
    return sorted(rows, key=lambda row: (row["id"], row["slug"]))


AUGMENT_NUMBER_GROUPS = ("values", "formulas", "pool")


def _data_value(values: Any) -> float | list[float] | None:
    """One spell DataValue: a number when all ranks agree, else the rank list.

    The bins store float32 (0.15 reads 0.15000000596046448); six significant
    digits give back the number Riot typed.
    """
    if not isinstance(values, list) or not values:
        return None
    if not all(isinstance(value, (int, float)) and not isinstance(value, bool) for value in values):
        return None
    rounded = [float(f"{value:.6g}") for value in values]
    return rounded[0] if len(set(rounded)) == 1 else rounded


def _spell_data_values(row: Any, *, empty_as_zero: bool = False) -> dict[str, float | list[float]]:
    """A spell's DataValues by name.

    `empty_as_zero` (computation only, never the published snapshot): a
    SpellDataValue the bin writes with no `values` holds Riot's default, 0.
    Pinned by Nidalee Bushwhack (26.22): MaxTraps = 4 (+2 at levels 6/11/16)
    + ModesBonusMaxTraps gives the wiki's "4 / 6 / 8 / 10 (based on level)"
    only with 0, and Gragas Happy Hour's "12 / 10 / 8 / 6" needs its empty
    BonusPerLevelAtAndAfter to be 0.
    """
    spell = row.get("mSpell") if isinstance(row, dict) else None
    return _data_value_entries(spell.get("DataValues") if isinstance(spell, dict) else None,
                               empty_as_zero=empty_as_zero)


def _data_value_entries(entries: Any, *, empty_as_zero: bool = False) -> dict[str, float | list[float]]:
    out: dict[str, float | list[float]] = {}
    for entry in entries if isinstance(entries, list) else []:
        if not isinstance(entry, dict) or not isinstance(entry.get("name"), str) or not entry["name"]:
            continue
        value = _data_value(entry.get("values"))
        if value is None and empty_as_zero and "values" not in entry:
            value = 0.0
        if value is not None:
            out[entry["name"]] = value
    return out


# Per-game-mode replacements, keyed by mode ("Kiwi" = ARAM: Mayhem, "ARAM", "cherry", ...; CDragon
# may print a key as its fnv1a hash, e.g. 16.19's {bffdf499} = Kiwi). The calculation override's own
# name is hashed in the 26.22 bins: {66185ec4} = fnv1a("SpellCalculationsModeOverride").
_CALCULATION_MODE_OVERRIDE = ("SpellCalculationsModeOverride", "{66185ec4}")


def _mode_overrides(row: Any) -> dict[str, dict[str, Any]]:
    """{mode: {"values": ..., "calculations": ...}} from DataValuesModeOverride and
    SpellCalculationsModeOverride; computing only, never the published snapshot."""
    spell = row.get("mSpell") if isinstance(row, dict) else None
    if not isinstance(spell, dict):
        return {}
    out: dict[str, dict[str, Any]] = {}
    values = spell.get("DataValuesModeOverride")
    for mode, vector in (values.items() if isinstance(values, dict) else []):
        found = _data_value_entries((vector or {}).get("SpellDataValues") if isinstance(vector, dict) else None,
                                    empty_as_zero=True)
        if found:
            out.setdefault(str(mode), {})["values"] = found
    calcs = next((spell[k] for k in _CALCULATION_MODE_OVERRIDE if isinstance(spell.get(k), dict)), {})
    for mode, vector in calcs.items():
        trees = (vector or {}).get("Calculations") if isinstance(vector, dict) else None
        if isinstance(trees, dict) and trees:
            out.setdefault(str(mode), {})["calculations"] = {
                str(name): _calculation_tree(trees[name]) for name in sorted(trees)}
    return out


def _spell_effects(row: Any) -> list[float | list[float] | None]:
    """A spell's legacy mEffectAmount rows, in order (EffectValueCalculationPart's
    mEffectIndex is 1-based into them). A row without `value` stays None."""
    spell = row.get("mSpell") if isinstance(row, dict) else None
    rows = spell.get("mEffectAmount") if isinstance(spell, dict) else None
    effects = [_data_value(r.get("value")) if isinstance(r, dict) else None
               for r in (rows if isinstance(rows, list) else [])]
    return effects if any(e is not None for e in effects) else []


# Calculation fields that only steer how a tooltip prints a number.
_FORMULA_DISPLAY_FIELDS = frozenset({
    "__type", "mSimpleTooltipCalculationDisplay", "mExpandedTooltipCalculationDisplay",
    "mPrecision", "mDisplayAsPercent", "tooltipOnly",
})


def _formula_leaves(value: Any, path: str, out: dict[str, float | str]) -> None:
    if isinstance(value, bool) or value is None:
        return
    if isinstance(value, (int, float)):
        out[path] = float(f"{value:.6g}")
    elif isinstance(value, str):
        out[path] = value
    elif isinstance(value, list):
        for index, entry in enumerate(value):
            _formula_leaves(entry, f"{path}.{index}", out)
    elif isinstance(value, dict):
        for key in sorted(value):
            if key in _FORMULA_DISPLAY_FIELDS:
                continue
            # "Calc_Damage.mFormulaParts.0.mEndValue" reads "Calc_Damage.0.EndValue"
            if key == "mFormulaParts":
                _formula_leaves(value[key], path, out)
                continue
            label = key[1:] if len(key) > 1 and key[0] == "m" and key[1].isupper() else key
            _formula_leaves(value[key], f"{path}.{label}", out)


def _spell_formulas(row: Any) -> dict[str, float | str]:
    """Every number (and named reference) inside a spell's mSpellCalculations, by path."""
    spell = row.get("mSpell") if isinstance(row, dict) else None
    calculations = spell.get("mSpellCalculations") if isinstance(spell, dict) else None
    out: dict[str, float | str] = {}
    for name in sorted(calculations) if isinstance(calculations, dict) else []:
        _formula_leaves(calculations[name], str(name), out)
    return out


def augment_numbers(kiwi_bin: Any) -> dict[str, dict[str, dict[str, Any]]]:
    """AugmentNameId → {"values": ..., "formulas": ...}, the numbers behind its tooltip.

    Riot tunes augments in Mayhem's kiwi.bin without touching the tooltip text,
    so a tooltip diff alone misses the change. 26.22 did it both ways:
      values    spell DataValues (Weapon of Destiny's four penetration values);
      formulas  numbers written inside mSpellCalculations (BEES 75-200 became
                75-140, with no DataValue behind it).
    Spells are found by following RootSpell and AdditionalSpells, never by
    folder: 36 additional spells sit under hashed keys. Root-spell entries keep
    their name; an additional spell's are keyed `<spell>.<name>` (Snap Back's
    only numbers live there). `DataValuesModeOverride` is Arena's and is not read.

    A third group, `pool`, is the file's own word on availability: `listed`
    (the row is linked from the mode's AugmentList) and `enabled` (no
    `"Enabled": false`, the flag on Sneakerhead and Snap Back). It is written
    only when the file has an AugmentList. It is not the whole truth: Riot also
    switches augments off server-side with no trace here (26.22's nine), which
    is what assemble_augments' provider-games rule is for.
    """
    if not isinstance(kiwi_bin, dict):
        return {}
    listed: set[str] | None = None
    for row in kiwi_bin.values():
        links = row.get("AugmentList") if isinstance(row, dict) else None
        if isinstance(links, list) and links:
            listed = (listed or set()) | {link for link in links if isinstance(link, str)}
    out: dict[str, dict[str, dict[str, Any]]] = {}
    for row_key, row in kiwi_bin.items():
        if not isinstance(row, dict) or row.get("__type") != "AugmentData":
            continue
        name_id = canonical_augment_name_id(row.get("AugmentNameId"))
        if not isinstance(name_id, str) or not name_id or name_id in out:
            continue
        root = kiwi_bin.get(row.get("RootSpell")) if isinstance(row.get("RootSpell"), str) else None
        values: dict[str, Any] = dict(_spell_data_values(root))
        formulas: dict[str, Any] = dict(_spell_formulas(root))
        extra = row.get("AdditionalSpells")
        for link in extra if isinstance(extra, list) else []:
            spell_row = kiwi_bin.get(link) if isinstance(link, str) else None
            label = str((spell_row or {}).get("ObjectName") or str(link).rsplit("/", 1)[-1])
            for name, value in _spell_data_values(spell_row).items():
                if name not in values:
                    values[f"{label}.{name}"] = value
            for name, value in _spell_formulas(spell_row).items():
                formulas[f"{label}.{name}"] = value
        groups = {key: group for key, group in (("values", values), ("formulas", formulas)) if group}
        if listed is not None:
            groups["pool"] = {"listed": row_key in listed, "enabled": row.get("Enabled") is not False}
        if groups:
            out[name_id] = groups
    return out


def augment_calculation_trees(kiwi_bin: Any) -> dict[str, dict[str, Any]]:
    """AugmentNameId → {"values": DataValues, "calculations": whole trees}, for computing claims.

    The same spells as augment_numbers (RootSpell, then AdditionalSpells keyed
    `<spell>.<name>`), but each mSpellCalculations entry is kept as a tree with
    `__type`, which the flattened `formulas` drop. Never part of the diffed
    snapshot: it is written to its own file.
    """
    if not isinstance(kiwi_bin, dict):
        return {}
    out: dict[str, dict[str, Any]] = {}
    for row in kiwi_bin.values():
        if not isinstance(row, dict) or row.get("__type") != "AugmentData":
            continue
        name_id = canonical_augment_name_id(row.get("AugmentNameId"))
        if not isinstance(name_id, str) or not name_id or name_id in out:
            continue
        root = kiwi_bin.get(row.get("RootSpell")) if isinstance(row.get("RootSpell"), str) else None
        values: dict[str, Any] = dict(_spell_data_values(root, empty_as_zero=True))
        trees: dict[str, Any] = dict(_spell_calculation_trees(root))
        modes: dict[str, dict[str, Any]] = _mode_overrides(root)
        extra = row.get("AdditionalSpells")
        for link in extra if isinstance(extra, list) else []:
            spell_row = kiwi_bin.get(link) if isinstance(link, str) else None
            label = str((spell_row or {}).get("ObjectName") or str(link).rsplit("/", 1)[-1])
            for name, value in _spell_data_values(spell_row, empty_as_zero=True).items():
                values.setdefault(name, value)
                values.setdefault(f"{label}.{name}", value)
            for name, tree in _spell_calculation_trees(spell_row).items():
                trees.setdefault(name, tree)
            for mode, parts in _mode_overrides(spell_row).items():  # same names as the values above
                for group, found in parts.items():
                    target = modes.setdefault(mode, {}).setdefault(group, {})
                    for name, value in found.items():
                        target.setdefault(name, value)
                        if group == "values":
                            target.setdefault(f"{label}.{name}", value)
        groups = {g: v for g, v in (("values", values), ("calculations", trees),
                                    ("effects", _spell_effects(root)), ("modes", modes)) if v}
        if groups:
            out[name_id] = groups
    return dict(sorted(out.items()))


def normalize_augment_entities(
    rows: list[dict[str, Any]],
    numbers: dict[str, dict[str, dict[str, Any]]] | None = None,
    *,
    pool_read: bool = False,
) -> list[dict[str, Any]]:
    """Adapt the established Mayhem augment extractor without changing its ids.

    `numbers` is `augment_numbers(kiwi.bin)`; an augment it covers gets
    `fields.values` / `fields.formulas`, which the snapshot diff compares only
    between two snapshots that both carry the group
    (cdragon_snapshot_diff.OPTIONAL_FIELD_GROUPS).

    `pool_read` says kiwi.bin was read in this run (not carried forward) and
    has an AugmentList: an augment with no row in it then gets
    `pool.listed = False`, so a row Riot deletes from the file (26.23 PBE:
    Shark Tempest, Surge Field, Pat On The Back) reads as leaving the pool.
    """
    normalized = []
    for row in rows:
        canonical_id = row.get("nameId") or row.get("augmentId")
        name = str(row.get("name") or canonical_id or "")
        slug = str(row.get("slug") or _slug(name))
        if not canonical_id or not name or not slug:
            raise AdapterError("augment missing stable id, name, or slug")
        entity = {
            "id": str(canonical_id),
            "slug": slug,
            "names": _names(row, name),
            "fields": {
                "name": name,
                "rarity": row.get("rarity", ""),
                "tooltip": row.get("tooltip", ""),
            },
        }
        for group, entries in ((numbers or {}).get(str(canonical_id)) or {}).items():
            if group in AUGMENT_NUMBER_GROUPS and entries:
                entity["fields"][group] = copy.deepcopy(entries)
        if pool_read and "pool" not in entity["fields"]:
            entity["fields"]["pool"] = {"listed": False}
        # Art is carried beside `fields`, never in them: a moved icon file is
        # not a gameplay change and must not surface as a patch event.
        icon = _icon_path(row.get("icon"))
        if icon:
            entity["icon"] = icon
        normalized.append(entity)
    return _sorted(normalized)


def _icon_path(icon: Any) -> str:
    """The CommunityDragon asset path of an augment's art ('' when it has none).

    Prefers the `_small` files: CommunityDragon no longer serves most `_large`
    ones (same order as assemble_augments.preferred_icon_url).
    """
    if isinstance(icon, str):
        return icon.strip()
    if not isinstance(icon, dict):
        return ""
    for key in ("small", "rosterSmall", "large"):
        value = icon.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip()
    return ""


def _named_array(spell: dict[str, Any], field: str, data_values: list[dict[str, Any]]) -> dict[str, Any] | None:
    value = spell.get(field)
    if value in (None, [], {}):
        return None
    if isinstance(value, dict):
        return copy.deepcopy(value)
    if not isinstance(value, list):
        raise AdapterError(f"unexpected {field} shape")
    named: dict[str, Any] = {}
    if all(isinstance(entry, dict) and entry.get("name") for entry in value):
        for entry in value:
            named[str(entry["name"])] = copy.deepcopy(entry.get("values", entry.get("value")))
        return named
    names = [entry.get("name") for entry in data_values if isinstance(entry, dict) and entry.get("name")]
    if len(names) == len(value) and len(names) == len(data_values):
        return {str(name): copy.deepcopy(item) for name, item in zip(names, value)}
    raise AdapterError(f"unmapped positional {field}; refusing a noisy structural diff")


def _champion_base_stats(detail: dict[str, Any]) -> dict[str, Any]:
    if isinstance(detail.get("baseStats"), dict):
        return copy.deepcopy(detail["baseStats"])
    keys = (
        "health", "healthPerLevel", "mana", "manaPerLevel", "armor", "armorPerLevel",
        "magicResistance", "magicResistancePerLevel", "attackDamage", "attackDamagePerLevel",
        "movespeed", "attackRange",
    )
    return {key: detail[key] for key in keys if key in detail}


_BIN_BASE_STAT_FIELDS = {
    "baseHPModifiable": "health",
    "hpPerLevelModifiable": "healthPerLevel",
    "baseStaticHPRegenModifiable": "healthRegen",
    "hpRegenPerLevelModifiable": "healthRegenPerLevel",
    "baseDamageModifiable": "attackDamage",
    "damagePerLevelModifiable": "attackDamagePerLevel",
    "baseArmorModifiable": "armor",
    "armorPerLevelModifiable": "armorPerLevel",
    "baseMR": "magicResistance",
    "baseMoveSpeedModifiable": "moveSpeed",
    "attackRangeModifiable": "attackRange",
    "attackSpeedModifiable": "attackSpeed",
    "attackSpeedRatioModifiable": "attackSpeedRatio",
    "attackSpeedPerLevelModifiable": "attackSpeedPerLevel",
}

# CDragon includes this generated teleport-home row without a display name. It
# is not an entity users can buy or compare, so the omission is explicit rather
# than a blanket tolerance for malformed item rows.
_IGNORED_ITEM_IDS = {"2008"}


def extract_base_stats_from_bin(payload: dict[str, Any]) -> dict[str, Any]:
    """Read direct CharacterRecord base values from a CDragon champion bin."""
    record = next(
        (value for value in payload.values()
         if isinstance(value, dict) and value.get("__type") == "CharacterRecord"),
        None,
    )
    if not isinstance(record, dict):
        raise AdapterError("champion bin has no CharacterRecord")
    stats: dict[str, Any] = {}
    for source, destination in _BIN_BASE_STAT_FIELDS.items():
        value = record.get(source)
        if isinstance(value, dict) and "baseValue" in value:
            stats[destination] = value["baseValue"]
    if not stats:
        raise AdapterError("champion bin has no base stats")
    return stats


_TREE_DISPLAY_FIELDS = _FORMULA_DISPLAY_FIELDS - {"__type"}


def _calculation_tree(value: Any) -> Any:
    """A calculation with its part types kept and display-only fields dropped.

    The flattened `formulas` paths lose `__type`, so a Sum and a Product of
    sub-parts read the same; an evaluator needs the tree.
    """
    if isinstance(value, dict):
        return {key: _calculation_tree(child) for key, child in sorted(value.items())
                if key not in _TREE_DISPLAY_FIELDS}
    if isinstance(value, list):
        return [_calculation_tree(child) for child in value]
    if isinstance(value, float):
        return float(f"{value:.6g}")
    return value


def _spell_calculation_trees(row: Any) -> dict[str, Any]:
    spell = row.get("mSpell") if isinstance(row, dict) else None
    calculations = spell.get("mSpellCalculations") if isinstance(spell, dict) else None
    if not isinstance(calculations, dict):
        return {}
    return {str(name): _calculation_tree(calculations[name]) for name in sorted(calculations)}


def champion_spell_numbers(payload: Any) -> dict[str, Any]:
    """A champion bin's spell numbers: {"slots": {P, Q, W, E, R: spell}, "spells": {spell: groups}}.

    The champion snapshot keeps only Data Dragon's legacy effect arrays (mostly
    zeros) and no passive, so damage claims could not be computed. The real
    numbers sit in the bin: each SpellObject's DataValues and mSpellCalculations,
    read the same way as augment spells. Every SpellObject with numbers is kept,
    because a passive's damage often lives in a helper spell; `slots` names the
    passive (CharacterRecord.mCharacterPassiveSpell) and Q/W/E/R (spellNames).
    """
    if not isinstance(payload, dict):
        return {}
    spells: dict[str, dict[str, Any]] = {}
    name_by_key: dict[str, str] = {}
    for key, row in payload.items():
        if not isinstance(row, dict) or row.get("__type") != "SpellObject":
            continue
        name = str(row.get("ObjectName") or str(key).rsplit("/", 1)[-1])
        name_by_key[str(key).lower()] = name
        groups = {g: v for g, v in (("values", _spell_data_values(row, empty_as_zero=True)),
                                    ("calculations", _spell_calculation_trees(row)),
                                    ("effects", _spell_effects(row)),
                                    ("modes", _mode_overrides(row))) if v}
        if "calculations" not in groups:
            groups.pop("effects", None)  # only a calculation's EffectValue part reads them
        if groups and name not in spells:
            spells[name] = groups
    record = next((v for v in payload.values()
                   if isinstance(v, dict) and v.get("__type") == "CharacterRecord"), {})
    slots: dict[str, str] = {}

    def slot_name(link: Any) -> str | None:
        if not isinstance(link, str) or not link:
            return None
        found = name_by_key.get(link.lower())
        if found:
            return found
        tail = link.rsplit("/", 1)[-1].lower()
        return next((n for k, n in name_by_key.items() if k.endswith("/" + tail) or n.lower() == tail), None)

    passive = slot_name(record.get("mCharacterPassiveSpell"))
    if passive:
        slots["P"] = passive
    names = record.get("spellNames")
    for slot, link in zip("QWER", names if isinstance(names, list) else []):
        found = slot_name(link)
        if found:
            slots[slot] = found
    if not spells:
        return {}
    out: dict[str, Any] = {"slots": slots, "spells": dict(sorted(spells.items()))}
    # The record's own crit damage multiplier, as written. No value, no key:
    # a reader reports the gap instead of assuming one.
    crit = record.get("critDamageMultiplier")
    if isinstance(crit, (int, float)) and not isinstance(crit, bool) and math.isfinite(crit):
        out["record"] = {"critDamageMultiplier": float(crit)}
    return out


def normalize_champion_entities(
    summary_rows: list[dict[str, Any]],
    details_by_id: dict[str, dict[str, Any]],
    base_stats_by_id: dict[str, dict[str, Any]] | None = None,
) -> list[dict[str, Any]]:
    """Normalize CDragon champion summaries and named ability fields.

    Positional effect arrays are accepted only when CDragon supplies a matching
    `mDataValues` name map.  Anything else aborts the acquisition rather than
    publishing a misleading index-based diff.
    """
    normalized = []
    for summary in summary_rows:
        raw_id = summary.get("id")
        if not isinstance(raw_id, (int, str)) or str(raw_id) in {"", "0", "-1"}:
            continue
        canonical_id = str(raw_id)
        detail = details_by_id.get(canonical_id)
        if not isinstance(detail, dict):
            raise AdapterError(f"missing champion detail for canonical id {canonical_id}")
        name = str(detail.get("name") or summary.get("name") or summary.get("alias") or "")
        alias = str(summary.get("alias") or detail.get("alias") or name)
        if not name or not alias:
            raise AdapterError(f"champion {canonical_id} missing name or alias")
        abilities: dict[str, Any] = {}
        for index, spell in enumerate(detail.get("spells", [])[:4]):
            if not isinstance(spell, dict):
                raise AdapterError(f"champion {canonical_id} has malformed spell")
            ability: dict[str, Any] = {}
            for source, destination in (
                ("cost", "cost"),
                ("costCoefficients", "cost_coefficients"),
                ("cooldown", "cooldown"),
                ("cooldownCoefficients", "cooldown_coefficients"),
                ("range", "range"),
                ("castRange", "range"),
            ):
                if source in spell and destination not in ability:
                    ability[destination] = copy.deepcopy(spell[source])
            data_values = spell.get("mDataValues", spell.get("dataValues", []))
            if not isinstance(data_values, list):
                raise AdapterError(f"champion {canonical_id} has malformed mDataValues")
            effects = _named_array(spell, "effectAmounts", data_values)
            coefficients = _named_array(spell, "coefficients", data_values)
            if effects is not None:
                ability["effect_amounts"] = effects
            if coefficients is not None:
                ability["coefficients"] = coefficients
            if ability:
                abilities["QWER"[index]] = ability
        fields: dict[str, Any] = {"abilities": abilities}
        base_stats = (base_stats_by_id or {}).get(canonical_id) or _champion_base_stats(detail)
        if base_stats:
            fields["base_stats"] = base_stats
        normalized.append({
            "id": canonical_id,
            "slug": _slug(alias),
            "names": _names(summary, name),
            "fields": fields,
        })
    return _sorted(normalized)


def normalize_item_entities(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Normalize direct CDragon item fields without prose-derived semantics."""
    normalized = []
    for row in rows:
        raw_id = row.get("id")
        name = str(row.get("name") or "")
        if raw_id is None:
            raise AdapterError("item missing stable id")
        if not name:
            if str(raw_id) in _IGNORED_ITEM_IDS:
                continue
            raise AdapterError(f"item {raw_id} missing display name")
        fields: dict[str, Any] = {}
        if "priceTotal" in row:
            fields["cost"] = row["priceTotal"]
        elif "cost" in row:
            fields["cost"] = row["cost"]
        for source, destination in (
            ("stats", "stats"),
            ("mythicPassive", "mythic_passive"),
            ("passive", "mythic_passive"),
            ("active", "active_effects"),
            ("activeEffects", "active_effects"),
            ("description", "description"),
            ("categories", "categories"),
        ):
            if source in row and destination not in fields:
                fields[destination] = copy.deepcopy(row[source])
        normalized.append({
            "id": str(raw_id),
            "slug": str(row.get("slug") or _slug(name)),
            "names": _names(row, name),
            "fields": fields,
        })
    return _sorted(normalized)
