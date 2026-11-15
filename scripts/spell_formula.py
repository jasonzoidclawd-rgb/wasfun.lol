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

Stats are named `<stat>` (total), `base_<stat>` or `bonus_<stat>`, plus `level`.
"""
from __future__ import annotations

import argparse
import json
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
    14: "current_health",  # Zac Q/W/E health cost, coefficient 1.0: "of current Health" (tooltip)
    # Below, Riot's own data-value name on the coefficient pins the stat (26.22 bins):
    12: "health",       # Vladimir SanguinePool, DrMundoE BonusHealthRatio (formula 2); Urgot EShieldBonusHealthRatio
    1: "armor",         # Rammus passive ArmorRatio; Taric W ArmorBonusPercentage
    6: "magic_resist",  # Rammus passive MagicResistRatio; Galio W MRRatio
    7: "move_speed",    # Janna Tailwind MSBonusMagicDamage
    11: "ability_haste",  # ARAM_WithHaste AbilityHasteToMSConversion
    # 4 is attack speed (Kai'Sa E: "scales down with Attack Speed") but its unit
    # (0.5 or 50 for +50%) is not pinned, so it stays unmapped.
}
STAT_FORMULAS = {0: "", 1: "base_", 2: "bonus_"}


class Evaluation:
    def __init__(self, calculations: dict[str, Any], values: dict[str, Any], *, rank: int, stats: dict[str, float]):
        self.calculations = calculations
        self.values = values
        self.rank = rank
        self.stats = stats
        self.missing: list[str] = []
        self._stack: list[str] = []

    def _miss(self, what: str) -> None:
        if what not in self.missing:
            self.missing.append(what)

    def value(self, name: Any) -> float | None:
        if not isinstance(name, str):
            self._miss("data value without a name")
            return None
        if name not in self.values:
            match = HASH.fullmatch(name)
            name = next((k for k in self.values if match and fnv1a(k) == match.group(1)), name)
        raw = self.values.get(name)
        if isinstance(raw, list):
            if not raw:
                self._miss(f"data value {name}")
                return None
            return float(raw[min(self.rank, len(raw) - 1)])
        if isinstance(raw, (int, float)) and not isinstance(raw, bool):
            return float(raw)
        self._miss(f"data value {name}")
        return None

    def stat(self, part: dict[str, Any], resource: bool = False) -> float | None:
        code = part.get("mStat", 0)
        formula = part.get("mStatFormula", 0)
        name = "mana" if resource else STAT_NAMES.get(code)
        prefix = STAT_FORMULAS.get(formula)
        if name is None:
            self._miss(f"stat code {code}")
            return None
        if prefix is None:
            self._miss(f"stat formula {formula}")
            return None
        key = prefix + name
        if key not in self.stats:
            self._miss(f"input {key}")
            return None
        return float(self.stats[key])

    def calculation(self, name: str) -> float | None:
        tree = self.calculations.get(name)
        if tree is None:
            match = HASH.fullmatch(name)
            name = next((k for k in self.calculations if match and fnv1a(k) == match.group(1)), name)
            tree = self.calculations.get(name)
        if tree is None:
            self._miss(f"calculation {name}")
            return None
        if name in self._stack:
            self._miss(f"calculation {name} refers to itself")
            return None
        self._stack.append(name)
        try:
            return self.part(tree)
        finally:
            self._stack.pop()

    def _all(self, parts: Any) -> list[float] | None:
        if not isinstance(parts, list):
            return []
        results = [self.part(p) for p in parts]
        return None if any(r is None for r in results) else results  # type: ignore[return-value]

    def part(self, part: Any) -> float | None:
        if not isinstance(part, dict):
            self._miss("malformed part")
            return None
        kind = part.get("__type", "")
        if "mSpellCalculationKey" in part:
            return self.calculation(str(part["mSpellCalculationKey"]))
        if kind == "GameCalculation":
            parts = self._all(part.get("mFormulaParts"))
            if parts is None:
                return None
            total = sum(parts)
            if "mMultiplier" in part:
                multiplier = self.part(part["mMultiplier"])
                return None if multiplier is None else total * multiplier
            return total
        if kind == "GameCalculationModified":
            base = self.calculation(str(part.get("mModifiedGameCalculation", "")))
            multiplier = self.part(part["mMultiplier"]) if "mMultiplier" in part else 1.0
            return None if base is None or multiplier is None else base * multiplier
        if kind == "NamedDataValueCalculationPart":
            return self.value(part.get("mDataValue"))
        if kind == "NumberCalculationPart":
            return float(part.get("mNumber", 0.0))
        if kind == "StatByCoefficientCalculationPart":
            stat = self.stat(part)
            return None if stat is None else float(part.get("mCoefficient", 0.0)) * stat
        if kind == "StatByNamedDataValueCalculationPart":
            value, stat = self.value(part.get("mDataValue")), self.stat(part)
            return None if value is None or stat is None else value * stat
        if kind == "StatBySubPartCalculationPart":
            sub, stat = self.part(part.get("mSubpart")), self.stat(part)
            return None if sub is None or stat is None else sub * stat
        if kind == "AbilityResourceByCoefficientCalculationPart":
            stat = self.stat(part, resource=True)
            return None if stat is None else float(part.get("mCoefficient", 0.0)) * stat
        if kind == "SumOfSubPartsCalculationPart":
            parts = self._all(part.get("mSubparts"))
            return None if parts is None else sum(parts)
        if kind == "ProductOfSubPartsCalculationPart":
            a, b = self.part(part.get("mPart1")), self.part(part.get("mPart2"))
            return None if a is None or b is None else a * b
        if kind == "ByCharLevelBreakpointsCalculationPart":
            return self._breakpoints(part)
        if kind == "ByCharLevelInterpolationCalculationPart":
            level = self._level()
            if level is None:
                return None
            start, end = float(part.get("mStartValue", 0.0)), float(part.get("mEndValue", 0.0))
            return start + (end - start) * (level - 1) / 17
        if kind in ("BuffCounterByCoefficientCalculationPart", "BuffCounterByNamedDataValueCalculationPart"):
            stacks = self._stacks(part)
            scale = (float(part.get("mCoefficient", 0.0)) if kind.startswith("BuffCounterByCoefficient")
                     else self.value(part.get("mDataValue")))
            return None if stacks is None or scale is None else scale * stacks
        if kind == "ByCharLevelFormulaCalculationPart":
            level, table = self._level(), part.get("mValues")
            if level is None:
                return None
            if not isinstance(table, list) or not table:
                self._miss("per-level table without mValues")
                return None
            return float(table[min(max(level, 1), len(table)) - 1])
        if kind == "ClampSubPartsCalculationPart":
            parts = self._all(part.get("mSubparts"))
            if parts is None:
                return None
            total = sum(parts)
            if "mFloor" in part:
                total = max(total, float(part["mFloor"]))
            if "mCeiling" in part:
                total = min(total, float(part["mCeiling"]))
            return total
        self._miss(f"part type {kind or '(none)'}")
        return None

    def _stacks(self, part: dict[str, Any]) -> float | None:
        """A buff's stack count is game state: input `stacks.<buff>` or `stacks`."""
        buff = str(part.get("mBuffName") or "")
        for key in (f"stacks.{buff}", "stacks"):
            if buff and key in self.stats or key == "stacks" and key in self.stats:
                return float(self.stats[key])
        self._miss(f"input stacks.{buff}" if buff else "input stacks")
        return None

    def _level(self) -> int | None:
        if "level" not in self.stats:
            self._miss("input level")
            return None
        return int(self.stats["level"])

    def _breakpoints(self, part: dict[str, Any]) -> float | None:
        level = self._level()
        if level is None:
            return None
        points = sorted((bp for bp in part.get("mBreakpoints") or [] if isinstance(bp, dict)),
                        key=lambda bp: bp.get("mLevel", 0))
        value = float(part.get("mLevel1Value", 0.0))
        per_level = float(part.get("mInitialBonusPerLevel", 0.0))
        for current in range(2, level + 1):
            for bp in points:
                if bp.get("mLevel") == current:
                    value += float(bp.get("mAdditionalBonusAtThisLevel", 0.0))
                    if "mBonusPerLevelAtAndAfter" in bp:
                        per_level = float(bp["mBonusPerLevelAtAndAfter"])
            value += per_level
        return value


def evaluate(spell: dict[str, Any], name: str, *, rank: int = 1, stats: dict[str, float] | None = None
             ) -> tuple[float | None, list[str]]:
    """(number, missing) for one calculation of a spell entry {"values", "calculations"}."""
    run = Evaluation(spell.get("calculations") or {}, spell.get("values") or {}, rank=rank, stats=stats or {})
    result = run.calculation(name)
    return (result if not run.missing else None), run.missing


def _read(path: Path) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def load_spell(kind: str, query: str, slot: str | None) -> dict[str, Any]:
    if kind == "augment":
        data = (_read(INTERNAL / "augment-spell-calculations.json") or {}).get("augments") or {}
        snapshot = _read(INTERNAL / "cdragon-augment-latest.json") or {}
        q = query.lower()
        ids = {str(r.get("slug", "")).lower(): str(r.get("id")) for r in snapshot.get("entities") or []}
        key = next((k for k in data if k.lower() == q), ids.get(q))
        if key not in data:
            raise SystemExit(f"no calculations for augment {query!r} (augment-spell-calculations.json)")
        return data[key]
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
    return entry["spells"][name]


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("kind", choices=("champion", "augment"))
    parser.add_argument("query")
    parser.add_argument("rest", nargs="*", help="champion: SLOT [CALC]; augment: [CALC]")
    parser.add_argument("--rank", type=int, default=1, help="ability rank (index into rank lists)")
    parser.add_argument("--stat", action="append", default=[], metavar="NAME=VALUE")
    args = parser.parse_args(argv)
    slot = args.rest[0] if args.kind == "champion" and args.rest else None
    calc = (args.rest[1:] if args.kind == "champion" else args.rest)[:1]
    spell = load_spell(args.kind, args.query, slot)
    if not calc:
        print(json.dumps({"calculations": sorted(spell.get("calculations") or {}),
                          "values": spell.get("values") or {}}, ensure_ascii=False, indent=1))
        return 0
    stats = {}
    for item in args.stat:
        key, _, value = item.partition("=")
        stats[key.strip()] = float(value)
    result, missing = evaluate(spell, calc[0], rank=args.rank, stats=stats)
    print(json.dumps({"calculation": calc[0], "rank": args.rank, "stats": stats,
                      "result": result, "missing": missing}, ensure_ascii=False, indent=1))
    return 0 if result is not None else 2


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
