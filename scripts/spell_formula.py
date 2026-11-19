#!/usr/bin/env python3
"""Compute a spell calculation from Riot's own formula tree, so a damage claim passes or fails.

    python3 scripts/spell_formula.py champion caitlyn R                    # list R's calculations
    python3 scripts/spell_formula.py champion caitlyn R RTotalDamage --rank 3 \\
        --stat bonus_ad=100 --stat crit_chance=1 --stat crit_damage=1.75
    python3 scripts/spell_formula.py augment no-mana-no-problem Calc_ManaToAP

Trees come from data/internal/champion-spell-numbers.json and
augment-spell-calculations.json (cdragon-live lane), which keep each
calculation's `__type`. A part type, stat code or name the evaluator does not
know is never guessed: the result is `None` plus the list of what is missing,
so the claim stays needs_test with that gap named.

Stats are named `<stat>` (total), `base_<stat>` or `bonus_<stat>`, `target_<...>` for a
target's stat, plus `level`, `stacks[.<buff>]`, `elapsed[.<buff>]` (0-1), `ranged` (1/0) and `condition.<calculation>` (1/0).
A bare `stacks` may stand for one buff only. A negative or fractional rank, a fractional level, a
non-finite stat or ability_haste <= -100 raises ValueError; a rank past a rank list is named as missing.
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path
from typing import Any

from cdragon_formulas import HASH, fnv1a

ROOT = Path(__file__).resolve().parent.parent
INTERNAL = ROOT / "data" / "internal"

# mStat codes, only where a Riot formula pins the meaning (a wrong guess would
# silently compute a wrong number). Add a code with the formula that proves it.
STAT_NAMES = {
    0: "ap",            # default when mStat is absent; Ryze passive AP ratio (abilities.json apRatio 0.05)
    2: "ad",            # Caitlyn R RADRatio 1.0 with mStatFormula 2 = 100% bonus AD (Riot tooltip)
    8: "crit_chance",   # Caitlyn Headshot and R: k x stat 8 x (stat 9 - 1); only chance x (multiplier - 1)
    9: "crit_damage",   #   makes sense (the swap goes negative), so 8 = chance, 9 = crit damage multiplier
    34: "heal_shield_power",  # Enchanting Butterflies: +300 per 100% heal and shield power (tooltip)
    # Below, Riot's own data-value name on the coefficient pins the stat (26.22 bins):
    12: "health",       # Vladimir SanguinePool, DrMundoE BonusHealthRatio (formula 2); Urgot EShieldBonusHealthRatio
    1: "armor",         # Rammus passive ArmorRatio; Taric W ArmorBonusPercentage
    6: "magic_resist",  # Rammus passive MagicResistRatio; Galio W MRRatio
    7: "move_speed",    # Janna Tailwind MSBonusMagicDamage
    11: "ability_haste",  # ARAM_WithHaste AbilityHasteToMSConversion
    # Below, a wiki number reproduced exactly from the 26.22 tree:
    4: "attack_speed",  # bonus only (STAT_FORMULAS_PINNED), a fraction: 1.0 = +100%. Katarina R
                        #   0.16 x (1 + 3.125 x stat 4) bonus AD = "16% (+50% per 100% bonus attack speed)";
                        #   Kai'Sa E clamp(1 + stat 4, 1, 2) x 55% = "55% - 110%, 0% - 100% bonus attack speed"
    29: "lethality",    # Pyke W 45 + 2.0 x stat 29 = "45% (+2% per 1 Lethality)"; passive 0.002 = "+0.2% per 1"
    18: "life_steal",   # Ambessa R Omnivamp + 0.5 x stat 18 = "15/17.5/20% (+50% life steal)"; a fraction
    13: "current_health",  # Kindred W (1.5% + 1% per mark) x stat 13 = "of target's current health"
    14: "current_health_percent",  # Zac Q/W/E HPCost x stat 12 x stat 14 = "8% of current Health": a 0-1 fraction
    15: "missing_health",  # Ekko W (3 + 0.03 AP) x 0.01 x stat 15 = "3% (+3% per 100 AP) of the target's missing health"
    16: "missing_health_percent",  # Olaf W BaseShield + stat 16 x 0.175 x stat 12 = "(+17.5% missing health)"
    31: "attack_range",  # Sterak's Gage names its only stat-31 calc ChampRange: clamp(0.01 x base stat 31, 2, 3)
                         #   gives 2 for every melee attackRangeModifiable (125 - 175) and 3 from 300 up. Bonus:
                         #   Urgot CastRange / TriggerRange / RangeCheck = 700 / 650 / 450 + stat 31, and the wiki
                         #   says those ranges "scale with bonus attack range".
    # Not pinned: 10 (Jhin E recharge x (1 + stat 10) matches the wiki only at 0; no other use in any bin).
    # 22 likely flat magic penetration (Totentanz 250 - 1000 + 10 x stat 29 + 10 x stat 22 = wiki A Dance with
    #   Death "(+ 10 per 1 flat magic penetration)"; 16.12 - 16.18 ARAM_DropBear stat 22 x FlatPenConversion),
    #   but the wiki may read the same bin and nothing has been measured in game.
}
STAT_FORMULAS = {0: "", 1: "base_", 2: "bonus_"}
# Codes whose evidence covers only some mStatFormula values; any other formula is named, not guessed.
STAT_FORMULAS_PINNED = {4: {2}, 29: {0}, 18: {0}, 13: {0}, 14: {0}, 15: {0}, 16: {0}, 31: {1, 2}}
# Ability resource by AbilityResourceSlotInfo.arType: Ryze/Ahri records carry arType 0 and spend mana;
# Tryndamere's carries 4 and his Q reads it next to the data value BonusHealPerFury.
RESOURCES = {0: "mana", 4: "fury"}
# ResultModifier on a GameCalculation. 1 = square root: Aurelion Sol E/R radius
# sqrt((StartingRadius x StartingRadius x PI + stacks x area) x InversePI) gives back StartingRadius
# (275) at 0 stacks, and no other operation does.
RESULT_MODIFIERS = {1: math.sqrt}

# Riot types and fields CommunityDragon has no name for, by fnv1a of the lowercased name
# (each name hashes to the {xxxxxxxx} the 26.22 bins carry; the meaning is pinned where it is used).
HASHED_NAMES = {fnv1a(n): n for n in (
    "UseTargetStats", "GameCalculationWithRangedSplit", "AbilityResourceByNamedDataValueCalculationPart",
    "ExternalNamedDataValueCalculationPart", "ByCharLevelNamedDataValuesCalculationPart",
    "ByCharLevelNamedDataValuesInterpolationCalculationPart", "ByCharLevelNamedDataValueBreakpointsCalculationPart",
    "NamedDataValueBreakpoint", "Level1DataValue", "BonusPerLevelDataValue", "InitialBonusPerLevelDataValue",
    "DataValueBreakpoints", "AdditionalBonusAtThisLevelDataValue", "BonusPerLevelAtAndAfterDataValue")}

# Fields each part type may carry. Any other field is named as missing: an unread field may change
# the number. DamageType only tags the damage (Zed passive 1 = magic, Ashe passive 0 = physical, as
# their tooltips say); mIconKey / mScalingTagKey only pick a tooltip icon.
_STAT = {"mStat", "mStatFormula", "UseTargetStats"}
FIELDS = {
    "GameCalculation": {"mFormulaParts", "mMultiplier", "ResultModifier", "DamageType"},
    "GameCalculationWithRangedSplit": {"mFormulaParts", "mMultiplier", "mRangedMultiplier", "DamageType"},
    "GameCalculationModified": {"mModifiedGameCalculation", "mMultiplier", "DamageType", "mOverrideSpellLevel"},
    # {353099b0} (unnamed) sits only on conditionals without a default (Zed passive, World Atlas line). It leaves
    # the true branch as it is: Zed's FinalDamage with it is the wiki's "5 to 10% of maximum health".
    "GameCalculationConditional": {"mConditionalGameCalculation", "mDefaultGameCalculation",
                                   "mConditionalCalculationRequirements", "DamageType", "{353099b0}"},
    "NamedDataValueCalculationPart": {"mDataValue"},
    "NumberCalculationPart": {"mNumber"},
    # OutputType 2 leaves the number as it is: the wiki's ARAM: Mayhem augment data reads each coefficient part
    # that carries it at face value - Don't Change the Channel "(+ 50% AD)", Endless Decimation "(+ 60% AD)",
    # Rite of Ascension "(+ 50% bonus AD)", Sap Magic "(+ 5% bonus health)".
    "StatByCoefficientCalculationPart": {"mCoefficient", "OutputType"} | _STAT,
    "StatByNamedDataValueCalculationPart": {"mDataValue"} | _STAT,
    "StatBySubPartCalculationPart": {"mSubpart"} | _STAT,
    "AbilityResourceByCoefficientCalculationPart": {"mCoefficient", "mStatFormula", "mAbilityResource"},
    "AbilityResourceByNamedDataValueCalculationPart": {"DataValue"},
    "ExternalNamedDataValueCalculationPart": {"DataValue", "SourceObject"},
    "SumOfSubPartsCalculationPart": {"mSubparts"},
    "ProductOfSubPartsCalculationPart": {"mPart1", "mPart2"},
    "ByCharLevelBreakpointsCalculationPart": {"mLevel1Value", "mInitialBonusPerLevel", "mBreakpoints"},
    "ByCharLevelNamedDataValueBreakpointsCalculationPart": {"Level1DataValue", "InitialBonusPerLevelDataValue",
                                                            "DataValueBreakpoints"},
    "ByCharLevelInterpolationCalculationPart": {"mStartValue", "mEndValue", "mScaleByStatProgressionMultiplier",
                                                "mScalePastDefaultMaxLevel"},
    "ByCharLevelNamedDataValuesInterpolationCalculationPart": {"StartDataValue", "EndDataValue"},
    "ByCharLevelNamedDataValuesCalculationPart": {"Level1DataValue", "BonusPerLevelDataValue"},
    "BuffCounterByCoefficientCalculationPart": {"mBuffName", "mCoefficient", "mIconKey", "mScalingTagKey"},
    "BuffCounterByNamedDataValueCalculationPart": {"mBuffName", "mDataValue", "mIconKey", "mScalingTagKey"},
    "ByCharLevelFormulaCalculationPart": {"values"},
    "ClampSubPartsCalculationPart": {"mSubparts", "mFloor", "mCeiling"},
    "EffectValueCalculationPart": {"mEffectIndex"},
    "PercentageOfBuffNameElapsed": {"buffName", "Coefficient"},
    "CooldownMultiplierCalculationPart": set(),
    # A reference to another calculation of the spell. The type has no known name; all 22 such nodes in the
    # 26.22 snapshot carry mSpellCalculationKey alone, so only that shape is followed.
    "{f3cbe7b2}": {"mSpellCalculationKey"},
}
# Fields each breakpoint record type may carry (26.22: 589 Breakpoint, 11 NamedDataValueBreakpoint records).
BREAKPOINT_FIELDS = {
    "Breakpoint": {"mLevel", "mAdditionalBonusAtThisLevel", "mBonusPerLevelAtAndAfter"},
    "NamedDataValueBreakpoint": {"level", "AdditionalBonusAtThisLevelDataValue", "BonusPerLevelAtAndAfterDataValue"},
}
# Fields accepted only at the value the evidence covers; any other value is named.
FIELD_VALUES = {"OutputType": {2}, "{353099b0}": {True}}


# The game mode whose overrides apply. "Kiwi" is ARAM: Mayhem: kiwi.bin is Mayhem's mode file, and Riot's
# Mayhem 26.20 notes are the Kiwi rows, never the ARAM ones where the two differ - Thresh "Passive Soul
# Drop: 2 => 3" (16.19 Kiwi 2, 16.20 Kiwi 3, ARAM 2, Rift 1), Bard "Meep Ability Power Ratio: 50% => 67%"
# (Kiwi 0.67, ARAM 0.5), Garen "W Passive Stacks: 0.4 => 0.75" (Kiwi 0.75, ARAM 0.4); and Kiwi rows give
# K'Sante W "45%", Lee Sin "Q2 Damage: 60-180 => 80-240" (ranks 1-5) and Garen's passive "2%-12%" exactly.
# (Lee Sin's Kiwi W ShieldValue row reads 140-380 at ranks 1-5, not the notes' "80-320": not a pin.)
ARAM_MAYHEM_MODE_KEY = "Kiwi"
# A mode reads only its own rows; a name without one keeps its base value, never another mode's row.
# Pinned by the wiki's ARAM: Mayhem override table on the 26.22 names that have an ARAM row but no Kiwi
# row: Sona W "Heal AP ratio ... 30% from 20%" and "Shield AP ratio ... 25%" (base 0.3 and 0.25, ARAM
# HealRatio 0.2), Karma Soulflare "40 to 220 from 40 to 190" (base QBonusDamage ranks 1-4, ARAM 40-190),
# Volibear E "14% ... from 11%" (base 0.14, ARAM 0.11). The bins agree: every one of the 55 spells with
# both rows repeats each ARAM name in its Kiwi row, which no inheriting mode would need.


def _mode_entry(modes: Any, mode: str | None) -> dict[str, Any]:
    """The override block for `mode`, by name or by its fnv1a hash (case never matters)."""
    if not mode or not isinstance(modes, dict):
        return {}
    given = HASH.fullmatch(mode.lower())
    want = given.group(1) if given else fnv1a(mode)
    for key, entry in modes.items():
        match = HASH.fullmatch(str(key))
        if (match.group(1) if match else fnv1a(str(key))) == want and isinstance(entry, dict):
            return entry
    return {}


def _key(name: str) -> str:
    """The id Riot looks a name up by: fnv1a of the lowercased name, or the {xxxxxxxx} hash itself."""
    given = HASH.fullmatch(name.lower())
    return given.group(1) if given else fnv1a(name)


def _same_name(table: dict[str, Any], name: str) -> str:
    """`name` as `table` spells it (a hash, a name and its case are one name), or `name` itself.

    Only a unique match counts (Fiora Q asks for BADRatio, the spell holds bADRatio).
    """
    if name in table:
        return name
    same = [k for k in table if _key(str(k)) == _key(name)]
    return same[0] if len(same) == 1 else name


class _Twice(tuple):
    """An override that names one base name in two spellings: which row the game reads is not pinned."""


def mode_view(spell: dict[str, Any], mode: str | None) -> tuple[dict[str, Any], dict[str, Any], set[Any]]:
    """(values, calculations, (group, name) taken from the override)."""
    values, calculations = dict(spell.get("values") or {}), dict(spell.get("calculations") or {})
    chosen, overridden = _mode_entry(spell.get("modes"), mode), set()
    for group, table in (("values", values), ("calculations", calculations)):
        rows = chosen.get(group) or {}
        spellings: dict[str, list[str]] = {}
        for name in rows:
            spellings.setdefault(_same_name(table, name), []).append(name)
        for name, given in spellings.items():
            table[name] = rows[given[0]] if len(given) == 1 else _Twice(sorted(given))
            overridden.add((group, name))
    return values, calculations, overridden


def _named(node: dict[str, Any]) -> dict[str, Any]:
    """The node with hashed field names and its hashed `__type` spelled out where known."""
    out = {}
    for key, value in node.items():
        match = HASH.fullmatch(key)
        key = HASHED_NAMES.get(match.group(1), key) if match else key
        if key == "__type" and isinstance(value, str):
            match = HASH.fullmatch(value)
            value = HASHED_NAMES.get(match.group(1), value) if match else value
        out[key] = value
    return out


class Evaluation:
    def __init__(self, calculations: dict[str, Any], values: dict[str, Any], *, rank: int, stats: dict[str, float],
                 effects: list[Any] | None = None, spells: dict[str, Any] | None = None, mode: str | None = None,
                 overridden: set[Any] | None = None):
        self.calculations = calculations
        self.values = values
        self.mode = mode
        self.overridden = overridden or set()
        self.from_mode: list[str] = []
        self.result: float | None = None
        self.rank = rank
        self.stats = stats
        self.effects = effects or []
        self.spells = spells or {}
        self.missing: list[str] = []
        self._stack: list[str] = []
        self.generic_stacks: dict[str, str] = {}  # buffs that read the generic `stacks` input, by fnv1a

    def _miss(self, what: str) -> None:
        if what not in self.missing:
            self.missing.append(what)

    def _from_mode(self, group: str, name: str, overridden: set[Any], label: str = "") -> None:
        """Record a name the override supplied."""
        if (group, name) in overridden and label + name not in self.from_mode:
            self.from_mode.append(label + name)

    def value(self, name: Any, values: dict[str, Any] | None = None,
              view: tuple[set[Any], str] | None = None) -> float | None:
        overridden, label = view or (self.overridden, "")
        values = self.values if values is None else values
        if not isinstance(name, str):
            self._miss("data value without a name")
            return None
        name = _same_name(values, name)
        self._from_mode("values", name, overridden, label)
        raw = values.get(name)
        if isinstance(raw, _Twice):
            self._miss(f"override names {name} twice: {', '.join(raw)}")
            return None
        if isinstance(raw, list):
            return self._ranked(raw, f"data value {name}")
        if isinstance(raw, (int, float)) and not isinstance(raw, bool):
            return float(raw)
        self._miss(f"data value {name}")
        return None

    def _ranked(self, raw: list[Any], what: str) -> float | None:
        """The entry for the rank (index 0 is rank 0); a rank past the list is named, never clamped."""
        if not raw:
            self._miss(what)
            return None
        if self.rank >= len(raw):
            self._miss(f"rank {self.rank} past {what} ({len(raw)} entries)")
            return None
        return float(raw[self.rank])

    def _input(self, key: str) -> float | None:
        if key not in self.stats:
            self._miss(f"input {key}")
            return None
        return float(self.stats[key])

    def stat(self, part: dict[str, Any]) -> float | None:
        code = part.get("mStat", 0)
        formula = part.get("mStatFormula", 0)
        name = STAT_NAMES.get(code)
        prefix = STAT_FORMULAS.get(formula)
        if name is None:
            self._miss(f"stat code {code}")
            return None
        if prefix is None or formula not in STAT_FORMULAS_PINNED.get(code, STAT_FORMULAS):
            self._miss(f"stat code {code} formula {formula}" if prefix is not None else f"stat formula {formula}")
            return None
        # UseTargetStats: the stat is read from the target (Kindred W, Ekko W: "of target's ... health")
        target = "target_" if part.get("UseTargetStats") is True else ""
        return self._input(target + prefix + name)

    def resource(self, part: dict[str, Any]) -> float | None:
        kind = part.get("mAbilityResource", 0)
        name = RESOURCES.get(kind)
        prefix = STAT_FORMULAS.get(part.get("mStatFormula", 0))
        if name is None or prefix is None:
            self._miss(f"ability resource {kind}" if name is None else f"stat formula {part.get('mStatFormula')}")
            return None
        return self._input(prefix + name)

    def calculation(self, name: str) -> float | None:
        name = _same_name(self.calculations, name)
        tree = self.calculations.get(name)
        if tree is None:
            self._miss(f"calculation {name}")
            return None
        self._from_mode("calculations", name, self.overridden)
        if isinstance(tree, _Twice):
            self._miss(f"override names {name} twice: {', '.join(tree)}")
            return None
        if name in self._stack:
            self._miss(f"calculation {name} refers to itself")
            return None
        self._stack.append(name)
        try:
            return self.part(tree)
        finally:
            self._stack.pop()

    def _all(self, part: dict[str, Any], field: str) -> list[float] | None:
        parts = part.get(field)
        if not isinstance(parts, list):
            self._miss(f"{field} not a list on {part.get('__type')}")
            return None
        results = [self.part(p) for p in parts]
        return None if any(r is None for r in results) else results  # type: ignore[return-value]

    def part(self, part: Any) -> float | None:
        if not isinstance(part, dict):
            self._miss("malformed part")
            return None
        part = _named(part)
        kind = part.get("__type", "")
        if kind not in FIELDS:
            self._miss(f"part type {kind or '(none)'}")
            return None
        extra = sorted(set(part) - FIELDS[kind] - {"__type"})
        extra += [f"{f} {part[f]}" for f in FIELD_VALUES if f in part and f not in extra and part[f] not in FIELD_VALUES[f]]
        if extra:
            for field in extra:
                self._miss(f"field {field} on {kind}" if field in part else field)
            return None
        if kind == "{f3cbe7b2}":
            key = part.get("mSpellCalculationKey")
            if not isinstance(key, str):
                self._miss(f"no mSpellCalculationKey on {kind}")
                return None
            return self.calculation(key)
        if kind in ("GameCalculation", "GameCalculationWithRangedSplit"):
            parts = self._all(part, "mFormulaParts")
            multiplier = self.part(part["mMultiplier"]) if "mMultiplier" in part else 1.0
            if kind == "GameCalculationWithRangedSplit":
                # Ranged champions get the sum x mRangedMultiplier, melee the sum. Pinned exactly by
                # Riot's own value pairs: ARAM_ScopiestWeapons 250 x 0.6 = RangedRangeIncrease 150
                # (melee 250 = MeleeRangeIncrease); Upgrade_DeathDance 0.4 x 0.375 = RangeItemCalcValue 0.15.
                ranged = self._input("ranged")
                split = self.part(part.get("mRangedMultiplier"))
                if ranged is None or split is None:
                    return None
                multiplier = None if multiplier is None else multiplier * (split if ranged else 1.0)
            if parts is None or multiplier is None:
                return None
            total = sum(parts) * multiplier
            if "ResultModifier" in part:
                modifier = RESULT_MODIFIERS.get(part["ResultModifier"])
                if modifier is None:
                    self._miss(f"ResultModifier {part['ResultModifier']}")
                    return None
                total = modifier(total)
            return total
        if kind == "GameCalculationModified":
            # mOverrideSpellLevel: Akali Q MinionDamage 5, her patch history's "At rank 5, deals 33.3% bonus damage
            # to minions". At that rank every reading is the same number; at another, nothing says which holds.
            override = part.get("mOverrideSpellLevel")
            if override is not None and override != self.rank:
                self._miss(f"mOverrideSpellLevel {override} at rank {self.rank}")
                return None
            base = self.calculation(str(part.get("mModifiedGameCalculation", "")))
            multiplier = self.part(part["mMultiplier"]) if "mMultiplier" in part else 1.0
            return None if base is None or multiplier is None else base * multiplier
        if kind == "GameCalculationConditional":
            # Whether the requirement holds (a buff, a health threshold, ranged) is game state:
            # input condition.<calculation> = 1 or 0, never assumed.
            requirement = part.get("mConditionalCalculationRequirements")
            if isinstance(requirement, dict) and requirement.get("__type") == "IsRangedCastRequirement":
                key = "ranged"  # Sterak's and Sheen-line items: the ranged-champion branch is the `ranged` input
                condition = self._input(key)
            else:  # the calculation by name or hash, as any name
                key = f"condition.{self._stack[-1]}"
                condition = self._state("condition", self._stack[-1], bare=False)
            if condition is None:
                return None
            branch = part.get("mConditionalGameCalculation" if condition else "mDefaultGameCalculation")
            if branch is None:
                self._miss(f"{key} = 0 has no default calculation")
                return None
            return self.calculation(str(branch))
        if kind == "NamedDataValueCalculationPart":
            return self.value(part.get("mDataValue"))
        if kind == "NumberCalculationPart":
            return float(part.get("mNumber", 0.0))
        if kind == "StatByCoefficientCalculationPart":
            stat, coefficient = self.stat(part), self._given(part, "mCoefficient")
            return None if stat is None or coefficient is None else coefficient * stat
        if kind == "StatByNamedDataValueCalculationPart":
            value, stat = self.value(part.get("mDataValue")), self.stat(part)
            return None if value is None or stat is None else value * stat
        if kind == "StatBySubPartCalculationPart":
            sub, stat = self.part(part.get("mSubpart")), self.stat(part)
            return None if sub is None or stat is None else sub * stat
        if kind == "AbilityResourceByCoefficientCalculationPart":
            stat, coefficient = self.resource(part), self._given(part, "mCoefficient")
            return None if stat is None or coefficient is None else coefficient * stat
        if kind == "AbilityResourceByNamedDataValueCalculationPart":
            # Same as the coefficient form with a data value (ARAM_Juiced ManaPercentDamagePercent x mana).
            value, stat = self.value(part.get("DataValue")), self.resource(part)
            return None if value is None or stat is None else value * stat
        if kind == "ExternalNamedDataValueCalculationPart":
            # A data value of another spell in the same bin, named by its path (Elise R reads
            # .../EliseSpiderEAbility/EliseSpiderEInitial's PBonusIncrease). Which rank of the other spell is
            # read (the caller's, or that spell's own) is not in the bins, so a value that changes by rank is named.
            source = str(part.get("SourceObject") or "").rsplit("/", 1)[-1]
            match = [k for k in self.spells if k.lower() == source.lower()]
            if len(match) != 1:
                self._miss(f"spell {source}")
                return None
            values, _, overridden = mode_view(self.spells[match[0]] or {}, self.mode)
            name = part.get("DataValue")
            raw = values.get(_same_name(values, name)) if isinstance(name, str) else None
            if isinstance(raw, list) and len(set(raw)) > 1:
                self._miss(f"rank of another spell's data value {match[0]}.{_same_name(values, name)}")
                return None
            return self.value(name, values, (overridden, f"{match[0]}."))
        if kind == "SumOfSubPartsCalculationPart":
            parts = self._all(part, "mSubparts")
            return None if parts is None else sum(parts)
        if kind == "ProductOfSubPartsCalculationPart":
            a, b = self.part(part.get("mPart1")), self.part(part.get("mPart2"))
            return None if a is None or b is None else a * b
        if kind == "ByCharLevelBreakpointsCalculationPart":
            # A breakpoint without mBonusPerLevelAtAndAfter sets the per-level bonus to Riot's default 0, as the
            # data-value variant below does: Camille Q's lone {mLevel: 17} stops 40% + 4%/level at the wiki's 100%
            # (it would reach 108% at 18 otherwise), and 9 more 26.22 spells carry such field-less breakpoints.
            # A breakpoint without mLevel (Yone W MinimumDamageMinions, the only one in 26.22) is named: nothing
            # says whether its rate starts at level 1, at 2, or never.
            points = self._breakpoint_records(part, "mBreakpoints", kind, "Breakpoint")
            if points is None:
                return None
            if any("mLevel" not in bp for bp in points):
                self._miss(f"breakpoint without a level on {kind}")
                return None
            return self._breakpoints(part.get("mLevel1Value", 0.0), part.get("mInitialBonusPerLevel", 0.0), [
                (bp["mLevel"], bp.get("mAdditionalBonusAtThisLevel", 0.0), bp.get("mBonusPerLevelAtAndAfter", 0.0))
                for bp in points])
        if kind == "ByCharLevelNamedDataValueBreakpointsCalculationPart":
            # The breakpoint part with data values for numbers. Gragas Happy Hour 12, -2 at 6/11/16 =
            # "12 / 10 / 8 / 6 (based on level)"; Akali passive 30% +10% at 6/11/16 = "30/40/50/60%".
            named = self._breakpoint_records(part, "DataValueBreakpoints", kind, "NamedDataValueBreakpoint")
            if named is None:
                return None
            if any("level" not in bp for bp in named):
                self._miss(f"breakpoint without a level on {kind}")
                return None
            get = lambda n: self.value(n) if n is not None else 0.0  # noqa: E731
            points = [(bp["level"], get(bp.get("AdditionalBonusAtThisLevelDataValue")),
                       get(bp.get("BonusPerLevelAtAndAfterDataValue"))) for bp in named]
            first, per_level = get(part.get("Level1DataValue")), get(part.get("InitialBonusPerLevelDataValue"))
            if first is None or per_level is None or any(None in bp[1:] for bp in points):
                return None
            return self._breakpoints(first, per_level, points)
        if kind == "ByCharLevelNamedDataValuesCalculationPart":
            # Level 1 value + per level x (level - 1): Irelia passive 10 + 3/level = wiki "10 - 61",
            # 13 at level 2.
            level = self._level()
            first, per_level = self.value(part.get("Level1DataValue")), self.value(part.get("BonusPerLevelDataValue"))
            return None if None in (level, first, per_level) else first + per_level * (level - 1)
        if kind in ("ByCharLevelInterpolationCalculationPart", "ByCharLevelNamedDataValuesInterpolationCalculationPart"):
            level = self._level()
            if kind == "ByCharLevelInterpolationCalculationPart":
                start, end = float(part.get("mStartValue", 0.0)), float(part.get("mEndValue", 0.0))
            else:
                start, end = self.value(part.get("StartDataValue")), self.value(part.get("EndDataValue"))
            if None in (level, start, end):
                return None
            if not 1 <= level <= 18:  # nothing pins the curve outside its end points
                self._miss(f"level {level} outside interpolation end points")
                return None
            # Level 1 = start and 18 = end (Kayn passive 0.2 - 0.4 = "20% - 40%"). In between,
            # mScaleByStatProgressionMultiplier picks Riot's stat-growth curve, (L-1)(0.7025 + 0.0175(L-1))
            # seventeenths of the way, which is 1 at level 18; without it the part is linear. The wiki's
            # level formulas never cross the flag: all 12 flagged parts with one are the growth curve (Yasuo
            # passive "125+((600-125)/17*(x-1)*(0.7025+0.0175*(x-1)))", Akshan's shield, Olaf W, Zeri Q,
            # Rumble, Malzahar, Lillia) and all 41 unflagged ones linear (Orianna passive
            # "10 + (50-10)/17*(x-1)", Akshan's move speed "20 to 75" beside his flagged shield), and Mega
            # Gnar's flagged AD/armor/MR are his stat growth exactly (6 + 2.5, 3.5 + 3, 3.5 + 3.5 per level).
            # The named part has no flag field and reads linear (Rek'Sai "9 + (20-9)/17*(x-1)", Zaahen,
            # Udyr Q, Nocturne). Its one disagreement is Gnar's named health bonus 100 - 831, which the wiki
            # draws from Mega Gnar's stat file (100 + 43 per level of stat growth), not from this tooltip part.
            step = (level - 1) / 17
            if kind == "ByCharLevelInterpolationCalculationPart" and part.get("mScaleByStatProgressionMultiplier"):
                step *= 0.7025 + 0.0175 * (level - 1)
            return start + (end - start) * step
        if kind == "CooldownMultiplierCalculationPart":
            # The owner's cooldown factor from ability haste, 100 / (100 + haste): every one of its 17 uses
            # multiplies a base cooldown (Heimerdinger kit 20 s, Olaf Q's 2.5 s refund, Katarina E's
            # DataCooldown), and Taric passive's 1 + (1 - M) is the wiki's "1 + ( Haste / ( Haste + 100 ) )"
            # at every 10 haste from 0 to 100. `ability_haste` is the haste that applies to the spell.
            haste = self._input("ability_haste")
            return None if haste is None else 100.0 / (100.0 + haste)
        if kind == "PercentageOfBuffNameElapsed":
            # Coefficient x the share of the buff's duration gone, 0 at cast to 1 at expiry. The share is
            # game state (input `elapsed.<buff>` or `elapsed`); the buff's length lives in its script, not
            # the bins. The 0-1 range is pinned by Riot's own clamps: Udyr E clamp(1 - 2e, 0.3, 1)
            # (buff fnv1a "UdyrEActivation") and Rell W clamp(2e, 0.2, 1) ("RellW_MountUp") would sit on a
            # bound for all but the first instant if it ran to 100, and Udyr's 0.3 floor is the wiki's
            # "decays to 30% effectiveness".
            elapsed = self._state("elapsed", str(part.get("buffName") or ""))
            coefficient = self._given(part, "Coefficient")
            return None if elapsed is None or coefficient is None else coefficient * elapsed
        if kind in ("BuffCounterByCoefficientCalculationPart", "BuffCounterByNamedDataValueCalculationPart"):
            stacks = self._stacks(part)
            scale = (self._given(part, "mCoefficient") if kind.startswith("BuffCounterByCoefficient")
                     else self.value(part.get("mDataValue")))
            return None if stacks is None or scale is None else scale * stacks
        if kind == "ByCharLevelFormulaCalculationPart":
            # `values` is indexed by level (values[0] is level 0): Katarina passive values[1] 68.18 and
            # values[18] 240.02 = wiki "68 - 240 (based on level)". It holds where values[0] is not 0 too:
            # Lux passive [20, 30, ... 200 at 18] = wiki 30 - 200 (14.7 raised it from 20 - 190), Nautilus
            # passive [8, 14, ... 116 at 18] = wiki 14 - 116 (13.3, from 8 - 110). A blind checker read both from 0.
            level, table = self._level(), part.get("values")
            if level is None:
                return None
            if not isinstance(table, list) or not 0 <= level < len(table):
                self._miss(f"level {level} outside the per-level table")
                return None
            return float(table[level])
        if kind == "ClampSubPartsCalculationPart":
            parts = self._all(part, "mSubparts")
            if parts is None:
                return None
            total = sum(parts)
            for field, bound in (("mFloor", max), ("mCeiling", min)):
                if field in part:
                    if part[field] is None:  # the bin itself holds null (Kai'Sa E, Kalista passive)
                        self._miss(f"{field} null")
                        return None
                    total = bound(total, float(part[field]))
            return total
        if kind == "EffectValueCalculationPart":
            # mEffectIndex is 1-based into mEffectAmount: Cho'Gath W index 1 = 80/130/180/230/280 (+70% AP);
            # Kai'Sa E index 1 = 55-75% move speed, index 3 = the 1.2 s cast time (wiki).
            index = part.get("mEffectIndex")
            raw = self.effects[index - 1] if isinstance(index, int) and 0 < index <= len(self.effects) else None
            if isinstance(raw, list) and raw:
                return self._ranked(raw, f"effect value {index}")
            if isinstance(raw, (int, float)) and not isinstance(raw, bool):
                return float(raw)
            self._miss(f"effect value {index}")
            return None
        self._miss(f"part type {kind}")
        return None

    def _breakpoint_records(self, part: dict[str, Any], field: str, kind: str, record: str) -> list[dict[str, Any]] | None:
        """The part's breakpoint records, each of type `record` with only its known fields; anything else is named."""
        raw = part.get(field, [])
        if not isinstance(raw, list):
            self._miss(f"{field} not a list on {kind}")
            return None
        records = []
        for bp in raw:
            if not isinstance(bp, dict):
                self._miss(f"malformed breakpoint on {kind}")
                return None
            bp = _named(bp)
            if bp.get("__type") != record:
                self._miss(f"breakpoint type {bp.get('__type') or '(none)'} on {kind}")
                return None
            extra = sorted(set(bp) - BREAKPOINT_FIELDS[record] - {"__type"})
            for name in extra:
                self._miss(f"field {name} on {record}")
            if extra:
                return None
            records.append(bp)
        return records

    def _given(self, part: dict[str, Any], field: str) -> float | None:
        """A number field the part must carry: no default is pinned, so an absent one is named."""
        if field not in part:
            self._miss(f"no {field} on {part.get('__type')}")
            return None
        if part[field] is None:
            self._miss(f"{field} null")
            return None
        return float(part[field])

    def _stacks(self, part: dict[str, Any]) -> float | None:
        """A buff's stack count is game state: input `stacks.<buff>` or `stacks` (which run() allows for one buff)."""
        buff = str(part.get("mBuffName") or "")
        if buff and not self._input_keys("stacks", buff) and "stacks" in self.stats:
            match = HASH.fullmatch(buff)
            self.generic_stacks.setdefault(match.group(1) if match else fnv1a(buff), buff)
        return self._state("stacks", buff)

    def _input_keys(self, name: str, item: str) -> list[str]:
        """The inputs `<name>.<item>` given, with the item by name or hash in any case (one name to Riot)."""
        prefix = f"{name}."
        return sorted(k for k in self.stats if k.startswith(prefix) and _key(k[len(prefix):]) == _key(item))

    def _state(self, name: str, buff: str, bare: bool = True) -> float | None:
        """Live state is an input: `<name>.<buff>`, else (when `bare`) `<name>`."""
        keys = self._input_keys(name, buff) if buff else []
        if len(keys) > 1:
            self._miss(f"input {name}.{buff} given twice: {', '.join(keys)}")
            return None
        if keys:
            return float(self.stats[keys[0]])
        if bare and name in self.stats:
            return float(self.stats[name])
        self._miss(f"input {name}.{buff}" if buff else f"input {name}")
        return None

    def _level(self) -> int | None:
        if "level" not in self.stats:
            self._miss("input level")
            return None
        return int(self.stats["level"])

    def _breakpoints(self, first: Any, per_level: Any, points: list[tuple[Any, Any, Any]]) -> float | None:
        """Level 1 value, + per level, + each breakpoint's bonus at its level (which may reset per level)."""
        level = self._level()
        if level is None:
            return None
        value, per_level = float(first), float(per_level)
        for current in range(2, level + 1):
            for at, bonus, new_per_level in points:
                if at == current:
                    value += float(bonus or 0.0)
                    if new_per_level is not None:
                        per_level = float(new_per_level)
            value += per_level
        return value


def _check_inputs(rank: Any, stats: dict[str, Any]) -> None:
    """A rank, level or stat no game can have is the caller's error, never a number."""
    if isinstance(rank, bool) or not isinstance(rank, int) or rank < 0:
        raise ValueError(f"rank {rank!r} is not a whole number from 0")
    for key, value in stats.items():
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
            raise ValueError(f"input {key} = {value!r} is not a finite number")
    if "level" in stats and stats["level"] != int(stats["level"]):
        raise ValueError(f"level {stats['level']!r} is not a whole number")
    if stats.get("ability_haste", 0) <= -100:
        raise ValueError(f"ability_haste {stats['ability_haste']!r} is -100 or less: no cooldown factor")


def run(spell: dict[str, Any], name: str, *, rank: int = 1, stats: dict[str, float] | None = None,
        spells: dict[str, Any] | None = None, mode: str | None = ARAM_MAYHEM_MODE_KEY) -> Evaluation:
    """Evaluate one calculation; the result is `.result`, gaps `.missing`, override names `.from_mode`.

    `spells` (the champion's other spell entries by name) lets a part read another spell's data value.
    `mode` picks the game mode's overrides (default ARAM: Mayhem); None gives the base (Rift) numbers.
    """
    _check_inputs(rank, stats or {})
    values, calculations, overridden = mode_view(spell, mode)
    evaluation = Evaluation(calculations, values, rank=rank, stats=stats or {}, effects=spell.get("effects"),
                            spells=spells, mode=mode, overridden=overridden)
    result = evaluation.calculation(name)
    if len(evaluation.generic_stacks) > 1:  # one count for different buffs is a guess (K'Sante Q armor and MR)
        evaluation._miss(f"input stacks fills buffs {', '.join(sorted(evaluation.generic_stacks.values()))}: "
                         "give stacks.<buff>")
    evaluation.result = result if not evaluation.missing else None
    return evaluation


def evaluate(spell: dict[str, Any], name: str, *, rank: int = 1, stats: dict[str, float] | None = None,
             spells: dict[str, Any] | None = None, mode: str | None = ARAM_MAYHEM_MODE_KEY) -> tuple[float | None, list[str]]:
    """(number, missing) for one calculation of a spell entry {"values", "calculations", "effects", "modes"}."""
    evaluation = run(spell, name, rank=rank, stats=stats, spells=spells, mode=mode)
    return evaluation.result, evaluation.missing


def _read(path: Path) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def load_spell(kind: str, query: str, slot: str | None) -> tuple[dict[str, Any], dict[str, Any]]:
    """(the spell entry, the other spells it may read data values from)."""
    if kind == "augment":
        data = (_read(INTERNAL / "augment-spell-calculations.json") or {}).get("augments") or {}
        snapshot = _read(INTERNAL / "cdragon-augment-latest.json") or {}
        q = query.lower()
        ids = {str(r.get("slug", "")).lower(): str(r.get("id")) for r in snapshot.get("entities") or []}
        key = next((k for k in data if k.lower() == q), ids.get(q))
        if key not in data:
            raise SystemExit(f"no calculations for augment {query!r} (augment-spell-calculations.json)")
        return data[key], {}
    data = _read(INTERNAL / "champion-spell-numbers.json") or {}
    snapshot = _read(INTERNAL / "cdragon-champion-latest.json") or {}
    q = query.lower().replace("-", "").replace(" ", "")
    row = next((r for r in snapshot.get("entities") or []
                if q in (str(r.get("id")), str(r.get("slug", "")).replace("-", ""))), None)
    entry = (data.get("champions") or {}).get(str((row or {}).get("id")))
    if not entry:
        raise SystemExit(f"no spell numbers for champion {query!r} (champion-spell-numbers.json)")
    name = (entry.get("slots") or {}).get(slot or "", "")
    if name not in (entry.get("spells") or {}):
        raise SystemExit(f"{query} has no slot {slot}; slots: {entry.get('slots')}")
    return entry["spells"][name], entry["spells"]


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("kind", choices=("champion", "augment"))
    parser.add_argument("query")
    parser.add_argument("rest", nargs="*", help="champion: SLOT [CALC]; augment: [CALC]")
    parser.add_argument("--rank", type=int, default=1, help="ability rank (index into rank lists)")
    parser.add_argument("--stat", action="append", default=[], metavar="NAME=VALUE")
    parser.add_argument("--mode", default=ARAM_MAYHEM_MODE_KEY,
                        help=f"game mode override to apply (default {ARAM_MAYHEM_MODE_KEY} = ARAM Mayhem); 'base' = Summoner's Rift")
    args = parser.parse_args(argv)
    mode = None if args.mode.lower() in ("base", "none") else args.mode
    slot = args.rest[0] if args.kind == "champion" and args.rest else None
    calc = (args.rest[1:] if args.kind == "champion" else args.rest)[:1]
    spell, spells = load_spell(args.kind, args.query, slot)
    if not calc:
        values, calculations, _ = mode_view(spell, mode)
        values = {k: f"? override names it twice: {', '.join(v)}" if isinstance(v, _Twice) else v
                  for k, v in values.items()}
        print(json.dumps({"mode": mode, "calculations": sorted(calculations), "values": values},
                         ensure_ascii=False, indent=1))
        return 0
    stats = {}
    for item in args.stat:
        key, _, value = item.partition("=")
        stats[key.strip()] = float(value)
    try:
        ev = run(spell, calc[0], rank=args.rank, stats=stats, spells=spells, mode=mode)
    except ValueError as error:
        parser.error(str(error))
    print(json.dumps({"calculation": calc[0], "rank": args.rank, "mode": mode, "stats": stats,
                      "result": ev.result, "missing": ev.missing, "from_mode": ev.from_mode},
                     ensure_ascii=False, indent=1))
    return 0 if ev.result is not None else 2


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
