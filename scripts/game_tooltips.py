#!/usr/bin/env python3
"""Riot's own tooltip text with every number filled in from the ARAM: Mayhem (Kiwi) data.

    python3 scripts/game_tooltips.py --raw DIR [--out DIR] [--report FILE]

The game builds a tooltip from a template in the stringtable of each language
(`Augment_BangBang_Tooltip`, `Spell_AnnieQ_Tooltip`) whose `@Name@` slots name a
data value or a GameCalculation of the spell. This fills each slot from the
same bins the formula calculator reads, in the Mayhem mode, so the text
regenerates on every patch:

  data value     one number, or one per skill rank ("150 / 275 / 400");
  calculation    probed through scripts/spell_formula.py: its base per rank or
                 by champion level, plus one ratio per stat it reads, each
                 checked to be linear. A calculation that is not a sum of
                 linear terms, or reads game state with no fixed value, is
                 left as a gap with its reason, never guessed;
  @fN@           a live in-game counter ("Total Health Gained: @f1@"): a line
                 that only shows one is dropped, any other is a gap.

Output (`--out`, default public/data/game-tooltips): one file per language,
{"augments": {id: entry}, "spells": {championId: {slot: entry}}}, where an
entry's `text` is a list of strings (Riot markup) and value objects:

  {"b": [per rank], "lv": [level 1, level 18], "pct": bool,
   "r": [{"s": stat, "c": [per rank], "u": "pct"|"per"}], "gap": reason}

or {"x": tree} when the inputs multiply each other: {"mul": [...]} / {"add": [...]}
of such values (probe_tree).

The page formats the numbers (each language's decimal mark) and draws Riot's
stat icons. Reads the raw dump of scripts/tooltip_raw_dump.py.
"""
from __future__ import annotations

import argparse
import json
import math
import re
import sys
from pathlib import Path
from typing import Any, Callable

sys.path.insert(0, str(Path(__file__).resolve().parent))
from cdragon_entity_adapters import _calculation_tree, augment_calculation_trees, champion_spell_numbers  # noqa: E402
from riot_stringtable_hash import stringtable_key_hash  # noqa: E402
from augment_name_id_renames import canonical_augment_name_id  # noqa: E402
from cdragon_formulas import fnv1a  # noqa: E402
from spell_formula import ARAM_MAYHEM_MODE_KEY, _named, _same_name, mode_view, run  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
LOCALES = json.loads((ROOT / "src" / "i18n" / "locales.json").read_text())["locales"]

SLOT = re.compile(r"@([A-Za-z0-9_.:{}]+?)(?:\*(-?[0-9.]+))?@")
KEYWORD = re.compile(r"\{\{\s*([A-Za-z0-9_]+)(@f\d+@)?\s*\}\}")
LIVE = re.compile(r"^@f\d+(?:\.\d+)?@$")
# `{{ Spell_KhazixE_Tooltip_@IsEvolved@ }}`, `{{ Item_Range_Mod_@ChampRange@_Dynamic }}`: a value picks the string.
SELECTOR = re.compile(r"\{\{\s*([A-Za-z0-9_]*)@([A-Za-z0-9_.:]+)@([A-Za-z0-9_]*)\s*\}\}")
# A percent sign Riot's text prints after a melee / ranged pair: shown as a percent, but the number
# is already in percent points (`sign` tells it from mDisplayAsPercent, whose value was scaled x100).
PERCENT_SIGN = {"pct": True, "sign": True}
# Where that sign stands differs by language: "9%" (most), "9&nbsp;%" (German), "%9" (Turkish).
# The "%" that closes an icon (`%i:cooldown%`) is none.
SIGN_AFTER = re.compile(r"(?:&nbsp;|[ \xa0])?%(?!i:)")


def _sign_before(text: str) -> bool:
    return text.endswith("%") and not re.search(r"%i:[A-Za-z0-9_]+%$", text)


# What render reads: a selector nothing resolved, the `@pair:MeleeValue*100%|RangedValue*100%@`
# Spell.select makes for a melee / ranged selector, or a plain slot.
TOKEN = re.compile(r"\{\{\s*[A-Za-z0-9_]*@(?P<selector>[A-Za-z0-9_.:]+)@[A-Za-z0-9_]*\s*\}\}"
                   r"|@pair:(?P<melee>[^@|]+)\|(?P<ranged>[^@|]+)@"
                   r"|@(?P<name>[A-Za-z0-9_.:{}]+?)(?:\*(?P<mult>-?[0-9.]+))?@")
# Slots the client fills from the game itself (the ability an upgrade augment picked, its key).
RUNTIME = {"spellname": "spellName", "spellkeybind": "spellKey", "hotkey": "spellKey",
           "abilityresourcename": "resource"}
BREAK = re.compile(r"(<br\s*/?>)", re.I)
# "(current: @f1@ Ability Haste)", "（@f1@）": a parenthesis around one live counter and no other slot.
LIVE_PAREN = re.compile(r"\s?[(（][^()（）@]*@f\d+(?:\.\d+)?@[^()（）@]*[)）]")

# Inputs a calculation may read. Fractions (1.0 = 100%) are probed with 1, the rest with 100.
# The page reads the same list (src/lib/game-tooltips/ratio.ts FRACTION_STATS; a test keeps them equal).
# Heal and shield power (stat 34) is a fraction: Mercy's Strike adds 0.2 x stat 34 to a 0.025
# max-health fraction, Sound Barrier 0.5 x stat 34 to a 0.2 - 0.4 move-speed fraction (26.23 kiwi.bin).
FRACTION_INPUTS = {"attack_speed", "bonus_attack_speed", "crit_chance", "crit_damage", "life_steal",
                   "current_health_percent", "missing_health_percent", "heal_shield_power"}
# Inputs that are game state, never a stat ratio the tooltip can print: a gap when they change the number.
STATE_PREFIXES = ("condition.", "ranged")
EPS = 1e-6


def lookup(table: dict[str, str], key: str) -> str | None:
    """A stringtable entry by its readable key, lower-case key, or xxh3-38 hash."""
    for candidate in (key, key.lower()):
        if candidate in table:
            return table[candidate]
    try:
        return table.get(stringtable_key_hash(key))
    except ValueError:
        return None


# --------------------------------------------------------------------------- values


class Gap(Exception):
    """A slot whose number cannot be computed; the message is the reason."""


def _close(a: float, b: float) -> bool:
    return abs(a - b) <= EPS * max(1.0, abs(a), abs(b))


def probe_calculation(spell: dict[str, Any], name: str, ranks: list[int], *, fixed: dict[str, float] | None = None,
                      spells: dict[str, Any] | None = None, mode: str | None = ARAM_MAYHEM_MODE_KEY) -> dict[str, Any]:
    """probe_linear, or {"split": [melee, ranged]} when the number differs for ranged champions."""
    fixed = fixed or {}
    try:
        return probe_value(spell, name, ranks, spells=spells, mode=mode, fixed=fixed)
    except Gap as gap:
        if str(gap) == "ability_haste is not linear" and "ability_haste" not in fixed:
            # 100 / (100 + haste) times a cooldown (Ashe E's charge, Olaf Q's refund): shown at 0
            # haste, as every cooldown on the page is.
            return probe_calculation(spell, name, ranks, fixed={**fixed, "ability_haste": 0.0}, spells=spells, mode=mode)
        if "ranged" not in str(gap) or "ranged" in fixed:
            raise
    melee = probe_value(spell, name, ranks, spells=spells, mode=mode, fixed={**fixed, "ranged": 0.0})
    ranged = probe_value(spell, name, ranks, spells=spells, mode=mode, fixed={**fixed, "ranged": 1.0})
    return melee if melee == ranged else {"split": [melee, ranged]}


def _tree_gap(reason: str) -> bool:
    """A gap that only says "not base (+ratios)": the formula may still be a product or sum of such values."""
    if reason.startswith(STATE_PREFIXES) or reason.startswith("ability_haste"):
        return False
    return reason == "ratios interact" or reason.endswith((" is not linear", "changes with both rank and level"))


def probe_value(spell: dict[str, Any], name: str, ranks: list[int], *, fixed: dict[str, float] | None = None,
                spells: dict[str, Any] | None = None, mode: str | None = ARAM_MAYHEM_MODE_KEY) -> dict[str, Any]:
    """probe_linear, or {"x": probe_tree} when the inputs multiply each other; the first gap when neither reads it."""
    try:
        return probe_linear(spell, name, ranks, spells=spells, mode=mode, fixed=fixed)
    except Gap as gap:
        if not _tree_gap(str(gap)):
            raise
        try:
            return {"x": probe_tree(spell, name, ranks, spells=spells, mode=mode, fixed=fixed)}
        except Gap:
            raise gap from None


def probe_tree(spell: dict[str, Any], name: str, ranks: list[int], *, fixed: dict[str, float] | None = None,
               spells: dict[str, Any] | None = None, mode: str | None = ARAM_MAYHEM_MODE_KEY) -> dict[str, Any]:
    """A calculation as Riot wrote it: {"mul": [...]} / {"add": [...]} of "base (+ratios)" values, or Gap.

    Sivir Q is (base + AD + AP) x (1 + ratio x crit chance x (crit damage - 1)): no base plus linear
    ratios, but each bracket is one. The calculation is taken apart only along Riot's own structure
    (its multiplier, a sum's parts, a product's two parts, a stat times a sub-part) and only as far as
    needed: every piece that probes as linear stays whole. The tree must then give the evaluator's
    number at every rank, at levels 1, 9 and 18, for two sets of inputs.
    """
    fixed = fixed or {}
    calculations = mode_view(spell, mode)[1]
    scratch = {**spell, "calculations": dict(spell.get("calculations") or {})}
    keys: dict[int, str] = {}  # id(leaf) -> the calculation that computes it

    def leaf(part: dict[str, Any]) -> dict[str, Any]:
        key = f"\x00{len(scratch['calculations'])}"
        whole = str(part.get("__type", "")).startswith("GameCalculation")
        scratch["calculations"][key] = part if whole else {"__type": "GameCalculation", "mFormulaParts": [part]}
        spec = probe_linear(scratch, key, ranks, fixed=fixed, spells=spells, mode=mode)
        keys[id(spec)] = key
        return spec

    def join(op: str, nodes: list[dict[str, Any]]) -> dict[str, Any]:
        flat = [n for node in nodes for n in (node[op] if op in node else [node])]
        return flat[0] if len(flat) == 1 else {op: flat}

    def total(parts: Any) -> dict[str, Any]:
        if not isinstance(parts, list) or not parts:
            raise Gap("no parts")
        linear, rest = [], []
        for part in parts:
            try:
                leaf(part)
                linear.append(part)
            except Gap as gap:
                if not _tree_gap(str(gap)):
                    raise
                rest.append(part)
        terms = []
        if linear:
            terms.append(leaf(linear[0] if len(linear) == 1 else {"__type": "SumOfSubPartsCalculationPart", "mSubparts": linear}))
        return join("add", terms + [tree(part) for part in rest])

    def named(key: Any) -> Any:
        return calculations.get(_same_name(calculations, str(key)))

    def tree(part: Any) -> dict[str, Any]:
        if not isinstance(part, dict):
            raise Gap("malformed part")
        part = _named(part)
        try:
            return leaf(part)
        except Gap as gap:
            if not _tree_gap(str(gap)):
                raise
            kind = part.get("__type")
            if kind == "GameCalculation" and "ResultModifier" not in part:
                factors = [total(part.get("mFormulaParts"))]
            elif kind == "GameCalculationModified" and "mOverrideSpellLevel" not in part:
                factors = [tree(named(part.get("mModifiedGameCalculation")))]
            elif kind == "{f3cbe7b2}":
                return tree(named(part.get("mSpellCalculationKey")))
            elif kind == "SumOfSubPartsCalculationPart":
                return total(part.get("mSubparts"))
            elif kind == "ProductOfSubPartsCalculationPart":
                return join("mul", [tree(part.get("mPart1")), tree(part.get("mPart2"))])
            elif kind == "StatBySubPartCalculationPart":
                stat = {"__type": "StatByCoefficientCalculationPart", "mCoefficient": 1.0,
                        **{k: part[k] for k in ("mStat", "mStatFormula", "UseTargetStats") if k in part}}
                return join("mul", [leaf(stat), tree(part.get("mSubpart"))])
            else:
                raise
            if "mMultiplier" in part:
                factors.append(tree(part["mMultiplier"]))
            return join("mul", factors)

    found = _same_name(calculations, name)
    out = tree(calculations.get(found))
    if "mul" not in out and "add" not in out:
        raise Gap("no formula tree")

    def value(node: dict[str, Any], rank: int, stats: dict[str, float]) -> float:
        if "mul" in node:
            return math.prod(value(n, rank, stats) for n in node["mul"])
        if "add" in node:
            return sum(value(n, rank, stats) for n in node["add"])
        ev = run(scratch, keys[id(node)], rank=rank, stats=stats, spells=spells, mode=mode)
        if ev.result is None:
            raise Gap(ev.missing[0] if ev.missing else "no result")
        return ev.result

    for sample in (0, 1):
        stats: dict[str, float] = dict(fixed)
        for _ in range(16):
            ev = run(spell, name, rank=ranks[0], stats=stats, spells=spells, mode=mode)
            asked = sorted(m[6:] for m in ev.missing if m.startswith("input "))
            if not asked:
                break
            for key in asked:
                small = key in FRACTION_INPUTS or key.startswith(("stacks", "elapsed"))
                stats[key] = 1.0 if key == "level" else ((0.35, 0.8)[sample] + 0.1 * len(stats) if small
                                                         else (30.0, 110.0)[sample] + 17.0 * len(stats))
        for level in ((1, 9, 18) if "level" in stats else (1,)):
            if "level" in stats:
                stats["level"] = level
            for rank in ranks:
                whole = run(spell, name, rank=rank, stats=stats, spells=spells, mode=mode)
                if whole.result is None or not _close(value(out, rank, stats), whole.result):
                    raise Gap("formula tree does not reproduce the calculation")
    return _fold(out)


def _fold(node: dict[str, Any]) -> dict[str, Any]:
    """A plain number among a product's factors is multiplied into a value next to it: "x 3" bullets
    times "25 (+15% AD)" reads "75 (+45% AD)"; a factor of 1 is dropped."""
    if "add" in node:
        return {"add": [_fold(n) for n in node["add"]]}
    if "mul" not in node:
        return node
    factors = [_fold(n) for n in node["mul"]]
    while True:
        number = next((f for f in factors if set(f) == {"b"} and len(f["b"]) == 1), None)
        if number is None:
            break
        into = next((f for f in factors if f is not number and "mul" not in f and "add" not in f), None)
        if into is None and number["b"][0] != 1.0:
            break
        factors = [_scale(f, number["b"][0]) if f is into else f for f in factors if f is not number]
    return factors[0] if len(factors) == 1 else {"mul": factors}


def probe_linear(spell: dict[str, Any], name: str, ranks: list[int], *, fixed: dict[str, float] | None = None,
                      spells: dict[str, Any] | None = None, mode: str | None = ARAM_MAYHEM_MODE_KEY) -> dict[str, Any]:
    """A calculation as base + linear ratios, or Gap.

    Every input the evaluator asks for starts at 0 (level at 1). Each input
    other than level is then moved alone (to 100, or 1 for a fraction) and
    the change must double when the move doubles, and the moves must add up
    when made together, at every rank and at levels 1 and 18. Anything else
    is not something a tooltip prints as "base (+x% stat)".
    """
    inputs: dict[str, float] = {}
    fixed = fixed or {}

    def f(rank: int, level: int = 1, **moved: float) -> float:
        for _ in range(16):
            stats = {**inputs, **moved, **fixed}
            if "level" in inputs:
                stats["level"] = level
            ev = run(spell, name, rank=rank, stats=stats, spells=spells, mode=mode)
            asked = [m[6:] for m in ev.missing if m.startswith("input ")]
            other = [m for m in ev.missing if not m.startswith("input ")]
            if other:
                raise Gap(other[0])
            if not asked:
                if ev.result is None or not math.isfinite(ev.result):
                    raise Gap("no result")
                return ev.result
            for key in asked:
                inputs[key] = 1.0 if key == "level" else 0.0
        raise Gap("inputs never settle")

    f(ranks[0])  # discover inputs
    for _ in range(3):  # an input may only be read once another is moved
        known = set(inputs)
        for key in list(inputs):
            if key != "level" and key not in fixed:
                f(ranks[0], **{key: 1.0})
        if set(inputs) == known:
            break
    levels = [1, 18] if "level" in inputs else [1]
    base = {lv: [f(r, lv) for r in ranks] for lv in levels}
    ratios = []
    for key in sorted(k for k in inputs if k != "level" and k not in fixed):
        step = 1.0 if key in FRACTION_INPUTS or key.startswith(("stacks", "elapsed")) else 100.0
        per_level = {}
        for lv in levels:
            coefs = []
            for i, r in enumerate(ranks):
                one = f(r, lv, **{key: step}) - base[lv][i]
                two = f(r, lv, **{key: 2 * step}) - base[lv][i]
                if not _close(two, 2 * one):
                    raise Gap(f"{key} is not linear")
                coefs.append(one / step)
            per_level[lv] = coefs
        if all(_close(c, 0.0) for coefs in per_level.values() for c in coefs):
            continue
        if key.startswith(STATE_PREFIXES):
            raise Gap(f"depends on {key}")
        by_level = None
        if len(levels) > 1 and not all(_close(a, b) for a, b in zip(per_level[1], per_level[18])):
            if len(set(round(c, 9) for c in per_level[1])) > 1:
                raise Gap(f"{key} ratio changes with both rank and level")
            by_level = [_clean(per_level[1][0]), _clean(per_level[18][0])]
        ratios.append((key, step, per_level[1], by_level))
    # Additivity: all inputs moved together equal the sum of the moves alone. This also catches an
    # input that only matters once another is non-zero (crit damage x a damage calculation).
    moved = {k: (1.0 if k in FRACTION_INPUTS or k.startswith(("stacks", "elapsed")) else 100.0)
             for k in inputs if k != "level" and k not in fixed}
    # Checked at one and at two steps: at one step crit damage sits at 1, where a
    # "crit chance x (crit damage - 1)" term is 0 and the moves look additive (Viego R, Caitlyn P).
    # A state input (ranged, a condition) can change nothing alone and still scale a ratio: an
    # "80% AD, halved for ranged" cleave with no flat part. That is the state's doing, not two
    # ratios interacting, so it is named as such and a ranged one becomes a melee / ranged split.
    state = [k for k in moved if k.startswith(STATE_PREFIXES)]
    stats_moved = {k: s for k, s in moved.items() if k not in state}
    for key in state:
        for scale in (1.0, 2.0):
            for lv in levels:
                for r in ranks:
                    rest = {k: s * scale for k, s in stats_moved.items()}
                    if not _close(f(r, lv, **rest, **{key: moved[key]}), f(r, lv, **rest)):
                        raise Gap(f"depends on {key}")
    if len(stats_moved) > 1:
        for scale in (1.0, 2.0):
            for lv in levels:
                for i, r in enumerate(ranks):
                    together = f(r, lv, **{k: s * scale for k, s in stats_moved.items()}) - base[lv][i]
                    alone = sum((f(r, lv, **{k: s * scale}) - base[lv][i]) for k, s in stats_moved.items())
                    if not _close(together, alone):
                        raise Gap("ratios interact")
    out: dict[str, Any] = {}
    if len(levels) > 1 and not all(_close(a, b) for a, b in zip(base[1], base[18])):
        if any(len(set(round(v, 6) for v in base[lv])) > 1 for lv in levels):
            # A rank ladder plus a level ladder (Azir W, Mordekaiser Q): levels must add the same
            # amount at every rank, at every level. A product of the two is not printable as either.
            added = [f(ranks[0], lv) - base[1][0] for lv in range(1, 19)]
            for i, r in enumerate(ranks[1:], 1):
                if not all(_close(f(r, lv) - base[1][i], added[lv - 1]) for lv in range(1, 19)):
                    raise Gap("base changes with both rank and level")
            out["b"] = _ranked(base[1])
            out["lva"] = [0.0, _clean(added[17])]
        else:
            curve = [f(ranks[0], lv) for lv in range(1, 19)]
            changes = [lv for lv in range(2, 19) if not _close(curve[lv - 1], curve[lv - 2])]
            if len(changes) <= 4:
                # a few jumps ("4 / 6 / 8 / 10 at levels 1 / 6 / 11 / 16"), not a smooth range
                out["st"] = [[1, _clean(curve[0])]] + [[lv, _clean(curve[lv - 1])] for lv in changes]
            else:
                out["lv"] = [_clean(curve[0]), _clean(curve[17])]
    else:
        out["b"] = _ranked(base[1])
    if ratios:
        out["r"] = [{"s": key, **({"lv": lv} if lv else {"c": _ranked(coefs)}),
                     "u": "per" if key.startswith(("stacks", "elapsed")) else "pct"}
                    for key, _, coefs, lv in ratios]
    return out


def _find(table: dict[str, Any], name: str) -> str | None:
    """`name` as `table` spells it: same name ignoring case, or its fnv1a `{hash}`."""
    if name in table:
        return name
    same = [k for k in table if k.lower() == name.lower()]
    if len(same) == 1:
        return same[0]
    hashed = "{%s}" % fnv1a(name)
    return hashed if hashed in table else None


def _clean(value: float) -> float:
    return float(f"{value:.6g}")


def _ranked(values: list[float]) -> list[float]:
    cleaned = [_clean(v) for v in values]
    return cleaned[:1] if all(v == cleaned[0] for v in cleaned) else cleaned


def _scale(spec: dict[str, Any], factor: float) -> dict[str, Any]:
    if "x" in spec:
        raise Gap("a formula tree with a multiplier")
    out = dict(spec)
    for key in ("b", "lv", "lva"):
        if key in out:
            out[key] = [_clean(v * factor) for v in out[key]]
    if "r" in out:
        out["r"] = [{**r, **{k: [_clean(c * factor) for c in r[k]] for k in ("c", "lv") if k in r}} for r in out["r"]]
    if "split" in out:
        out["split"] = [_scale(part, factor) for part in out["split"]]
    if "st" in out:
        out["st"] = [[lv, _clean(v * factor)] for lv, v in out["st"]]
    return out


def _percent(spec: dict[str, Any]) -> dict[str, Any]:
    """mDisplayAsPercent: the numbers x100 and marked; a formula tree keeps its fractions and is only marked."""
    if "x" in spec:
        return {**spec, "pct": True}
    if "split" in spec:
        return {**spec, "split": [_percent(part) for part in spec["split"]]}
    return {**_scale(spec, 100.0), "pct": True}


class Spell:
    """One tooltip owner: an evaluator entry plus its display hints."""

    def __init__(self, entry: dict[str, Any], *, ranks: list[int], display: dict[str, dict[str, Any]] | None = None,
                 spells: dict[str, Any] | None = None, extra: dict[str, list[float]] | None = None,
                 other_display: dict[str, dict[str, dict[str, Any]]] | None = None):
        self.entry = entry
        # display hints of the champion's other spells, for `@spell.GwenP:PassiveMaxQTooltip@`
        self.other_display = {k.lower(): {n.lower(): h for n, h in v.items()} for k, v in (other_display or {}).items()}
        self.ranks = ranks
        self.display = {k.lower(): v for k, v in (display or {}).items()}
        self.spells = spells or {}
        self.extra = {k.lower(): v for k, v in (extra or {}).items()}

    def _value(self, entry: dict[str, Any], name: str) -> Any:
        values = dict(entry.get("values") or {})
        for mode_key, block in (entry.get("modes") or {}).items():
            if str(mode_key).lower() == ARAM_MAYHEM_MODE_KEY.lower() or mode_key == "{bffdf499}":
                values.update((block or {}).get("values") or {})
        found = _find(values, name)
        return values[found] if found is not None else None

    def slot(self, name: str, multiplier: float | None, *, fixed: dict[str, float] | None = None) -> dict[str, Any]:
        entry, spells, other = self.entry, self.spells, None
        # `@AttackSpeedPerStack.0@`, `@ShieldDuration.1@`, `@GraceWindow.2@`: the suffix is how many
        # decimals Riot prints, not part of the name (26.23: .0, .1, .2 and .01 occur).
        name = re.sub(r"\.\d+$", "", name)
        if name.lower().startswith("spell.") and ":" in name:
            other, _, name = name[6:].partition(":")
            same = [k for k in spells if k.lower() == other.lower()]
            if len(same) != 1:
                raise Gap(f"spell {other}")
            entry, other = spells[same[0]], same[0]
        if name.lower() in RUNTIME:
            return {"live": RUNTIME[name.lower()]}
        calcs = dict(entry.get("calculations") or {})
        for mode_key, block in (entry.get("modes") or {}).items():
            calcs.update((block or {}).get("calculations") or {})
        found = _find(calcs, name)
        if found is not None:
            spec = probe_calculation(entry, found, self.ranks, spells=spells, fixed=fixed)
            hints = self.display if other is None else self.other_display.get(other.lower(), {})
            # the hints are keyed as the bin spells the calculation: its name, or its fnv1a `{hash}`
            hint = hints.get(found.lower()) or hints.get(name.lower(), {})
            if hint.get("mDisplayAsPercent"):
                spec = _percent(spec)
        else:
            raw = self._value(entry, name)
            if raw is None and other is None and name.lower() in self.extra:
                raw = self.extra[name.lower()]
            effect = re.fullmatch(r"effect(\d+)amount", name.lower())
            if raw is None and other is not None and effect:
                # `@spell.KaisaQ:Effect6Amount@`: that spell's own legacy effect row
                rows = entry.get("effects") or []
                raw = rows[int(effect.group(1)) - 1] if 0 < int(effect.group(1)) <= len(rows) else None
            if raw is None and other is None:
                pair = self._melee_ranged(name, calcs, fixed)
                if pair is not None:
                    return _scale(pair, multiplier) if multiplier is not None else pair
            if raw is None:
                raise Gap(f"no value {name}")
            if isinstance(raw, list):
                if not raw:
                    raise Gap(f"empty value {name}")
                if max(self.ranks) >= len(raw):
                    # A rank past the list is named, never filled with the last value.
                    raise Gap(f"rank {max(self.ranks)} past value {name}")
                spec = {"b": _ranked([float(raw[r]) for r in self.ranks])}
            else:
                spec = {"b": [_clean(float(raw))]}
        if multiplier is not None:
            spec = _scale(spec, multiplier)
        return spec

    def _melee_ranged(self, name: str, calcs: dict[str, Any], fixed: dict[str, float] | None) -> dict[str, Any] | None:
        """A slot Riot's data never defines, read from the melee and ranged numbers beside it.

        Item templates name slots the client fills itself (26.23: `@BonusAS@`,
        `@LethalityBonusModMeleeRangedSplit@`, `@MeleeRangedSplit@`). Two spellings are
        exact enough to read: values `<name>Melee` + `<name>Ranged` (the name without its
        `MeleeRangedSplit` ending), or, for a `...MeleeRangedSplit` slot, the item's one
        generic MeleeItemCalcValue / RangedItemCalcValue pair. Anything else stays a gap.
        """
        stem = name[:-len("MeleeRangedSplit")] if name.lower().endswith("meleerangedsplit") else name
        sides = None
        if stem and self._value(self.entry, f"{stem}Melee") is not None and self._value(self.entry, f"{stem}Ranged") is not None:
            sides = [self.slot(f"{stem}Melee", None, fixed=fixed), self.slot(f"{stem}Ranged", None, fixed=fixed)]
        elif stem != name:
            generic = [k for k in calcs if re.fullmatch(r"(melee|ranged)itemcalcvalue[a-z]?", k.lower())]
            if sorted(k.lower() for k in generic) == ["meleeitemcalcvalue", "rangeditemcalcvalue"]:
                sides = [self.slot("MeleeItemCalcValue", None, fixed=fixed), self.slot("RangedItemCalcValue", None, fixed=fixed)]
        if sides is None or any("split" in side for side in sides):
            return None
        return sides[0] if sides[0] == sides[1] else {"split": sides}

    def select(self, prefix: str, name: str, suffix: str, table: dict[str, str]) -> str | None:
        """The text `{{ <prefix>@<name>@<suffix> }}` stands for, or None when it cannot be told.

        The value of `name` is the missing piece of the key. Three kinds occur (26.23):
        a plain number (GameModeInteger: 1, and 2 only in Arena) picks one string; a buff
        condition (Kha'Zix IsEvolved, Karma IsEmpowered) gives the string without the buff,
        then the one with it, as Riot's own extended tooltips do; a ranged condition
        (items' ChampRange: 1 melee, 2 ranged) gives one melee / ranged pair, since both of
        Riot's strings print the same two numbers and only light a different half.
        """
        def whole(spec: dict[str, Any]) -> int | None:
            ok = set(spec) == {"b"} and len(spec["b"]) == 1 and float(spec["b"][0]).is_integer()
            return int(spec["b"][0]) if ok else None

        def text(spec: dict[str, Any]) -> str | None:
            number = whole(spec)
            found = None if number is None else lookup(table, f"{prefix}{number}{suffix}")
            return None if found is None else expand(found, table, 1, lambda *key: self.select(*key, table))

        try:
            spec = self.slot(name, None)
        except Gap as gap:
            state = re.search(r"condition\.\S+", str(gap))
            if not state:
                return None
            try:
                plain, changed = (text(self.slot(name, None, fixed={state.group(0): on})) for on in (0.0, 1.0))
            except Gap:
                return None
            if plain is None:
                return None
            return plain if changed is None or changed == plain else f"{plain}<br><br>{changed}"
        if "split" not in spec:
            return text(spec)
        melee, ranged = (text(part) for part in spec["split"])
        if melee is None or ranged is None:
            return None
        sides = []
        for branch in (melee, ranged):
            refs = [f"{m.group(1)}{'*' + m.group(2) if m.group(2) else ''}"
                    f"{'%' if SIGN_AFTER.match(branch, m.end()) or _sign_before(branch[:m.start()]) else ''}"
                    for m in SLOT.finditer(branch)]
            rest = re.sub(r"<[^<>]*>|%i:[A-Za-z0-9_]+%|&nbsp;", "", SLOT.sub("", branch))
            if not re.fullmatch(r"[\s()|%]*", rest):
                return None  # words of its own: not just the two numbers
            sides.append(refs)
        if len(sides[0]) == 2 and sides[0] == sides[1]:
            pair = sides[0]
        elif len(sides[0]) == 1 and len(sides[1]) == 1:
            pair = [sides[0][0], sides[1][0]]
        else:
            return None
        return f"@pair:{pair[0]}|{pair[1]}@"


# --------------------------------------------------------------------------- text


def expand(text: str, table: dict[str, str], depth: int = 0, select: Any = None) -> str:
    """Inline `{{ Key }}` references; `{{ Key@fN@ }}` (a quest's state) becomes states 0 then 1.
    `select(prefix, name, suffix)` resolves a `{{ Key_@Name@ }}` selector (Spell.select)."""
    if depth > 6:
        return text

    def choose(match: re.Match[str]) -> str:
        if select is None or LIVE.match(f"@{match.group(2)}@"):
            return match.group(0)
        chosen = select(match.group(1), match.group(2), match.group(3))
        return match.group(0) if chosen is None else chosen

    def sub(match: re.Match[str]) -> str:
        key, state = match.group(1), match.group(2)
        if state:
            parts = [lookup(table, f"{key}{n}") for n in (0, 1)]
            parts = [expand(p, table, depth + 1, select) for p in parts if p]
            return "<br><br>".join(parts) if parts else match.group(0)
        found = lookup(table, key)
        return expand(found, table, depth + 1, select) if found is not None else match.group(0)

    return KEYWORD.sub(sub, SELECTOR.sub(choose, text))


def drop_live_lines(text: str) -> str:
    """Remove `<br>`-separated lines whose only slot is a live counter (@fN@)."""
    pieces = BREAK.split(text)
    kept: list[str] = []
    for piece in pieces:
        if BREAK.fullmatch(piece or ""):
            kept.append(piece)
            continue
        piece = LIVE_PAREN.sub("", piece)
        slots = [name for name, _ in SLOT.findall(piece)]
        live = [n for n in slots if LIVE.match(f"@{n}@")]
        rest = [n for n in slots if not LIVE.match(f"@{n}@") and n.lower() not in RUNTIME]
        if live and not rest and (len(live) == len(slots) or ":" in piece or "：" in piece):
            kept.append("")
            continue
        kept.append(piece)
    joined = "".join(kept)
    joined = re.sub(r"(?:<br\s*/?>\s*){3,}", "<br><br>", joined, flags=re.I)
    return re.sub(r"^(?:\s*<br\s*/?>)+|(?:<br\s*/?>\s*)+$", "", joined.strip(), flags=re.I)


def _is_counter(part: Any) -> bool:
    """A running total: nothing but buff stacks times a number ("Total Health Gained: 0 (+30 per stack)")."""
    return (isinstance(part, dict) and part.get("b") in ([0.0], None) and "lv" not in part and bool(part.get("r"))
            and all(str(r.get("s", "")).startswith("stacks") for r in part["r"]))


def _stated(counter: dict[str, Any], others: list[dict[str, Any]]) -> bool:
    """The text already gives what each stack adds: "grants @HealthGainPerStack@ max Health" (30)
    beside "Total Health Gained: @HealthGained@" (0 + 30 per stack)."""
    def given(coefs: list[float]) -> bool:
        return any(len(other.get(key) or []) == len(coefs) and all(_close(x, y) for x, y in zip(other[key], coefs))
                   for other in others for key in ("b", "lv"))
    return all(given(ratio.get("lv") or ratio.get("c") or []) for ratio in counter["r"])


def drop_counter_lines(parts: list[Any]) -> list[Any]:
    """Drop `<br>`-separated "Label: value" lines whose only values are running totals of a
    number the text already gives.

    Kindred's "Marks empower …:<li>… an additional @QMarkBonus@ Attack Speed" (0 + 5% per Mark)
    has the same shape, but it is the only place the tooltip says what a Mark gives: it stays."""
    plain = [p for p in parts if isinstance(p, dict) and not _is_counter(p)]
    lines: list[list[Any]] = [[]]
    for part in parts:
        if isinstance(part, str):
            pieces = BREAK.split(part)
            for i, piece in enumerate(pieces):
                if BREAK.fullmatch(piece or ""):
                    lines[-1].append(piece)
                    lines.append([])
                elif piece:
                    lines[-1].append(piece)
        else:
            lines[-1].append(part)
    kept: list[Any] = []
    for line in lines:
        values = [p for p in line if isinstance(p, dict)]
        text = "".join(p for p in line if isinstance(p, str))
        if (values and all(_is_counter(v) and _stated(v, plain) for v in values)
                and (":" in text or "：" in text)):
            kept.extend(p for p in line if isinstance(p, str) and BREAK.fullmatch(p))  # keep the line break
            continue
        kept.extend(line)
    merged: list[Any] = []
    for part in kept:
        if isinstance(part, str) and merged and isinstance(merged[-1], str):
            merged[-1] += part
        else:
            merged.append(part)
    if merged and isinstance(merged[0], str):
        merged[0] = re.sub(r"^(?:\s*<br\s*/?>)+", "", merged[0], flags=re.I)
    if merged and isinstance(merged[-1], str):
        merged[-1] = re.sub(r"(?:<br\s*/?>\s*)+$", "", merged[-1], flags=re.I)
    for i, part in enumerate(merged):
        if isinstance(part, str):
            merged[i] = re.sub(r"(?:<br\s*/?>\s*){3,}", "<br><br>", part, flags=re.I)
    return [p for p in merged if p != ""]


def render(template: str, spell: Spell, table: dict[str, str], gaps: list[str]) -> list[Any]:
    """Template → list of markup strings and value objects."""
    text = drop_live_lines(expand(template, table, 0, lambda *key: spell.select(*key, table)))
    out: list[Any] = []
    cursor = 0

    def side(ref: str) -> dict[str, Any]:
        percent, ref = ref.endswith("%"), ref.rstrip("%")
        spec = spell.slot(ref.partition("*")[0], float(ref.partition("*")[2]) if "*" in ref else None)
        if "split" in spec or "x" in spec:
            raise Gap("a melee / ranged value or a formula tree inside a melee / ranged pair")
        return {**spec, **PERCENT_SIGN} if percent and "r" not in spec else spec

    for match in TOKEN.finditer(text):
        if match.start() > cursor:
            out.append(text[cursor:match.start()])
        name, mult = match.group("name"), match.group("mult")
        try:
            if match.group("selector"):
                name = match.group("selector")
                raise Gap("Riot's stringtable has no text for this state")
            if match.group("melee"):
                name = "|".join(ref.rstrip("%").partition("*")[0] for ref in (match.group("melee"), match.group("ranged")))
                out.append({"split": [side(match.group("melee")), side(match.group("ranged"))], "n": name})
            elif LIVE.match(f"@{name}@"):
                raise Gap("live in-game counter")
            else:
                out.append({**spell.slot(name, float(mult) if mult else None), "n": name})
        except Gap as gap:
            gaps.append(f"{name}: {gap}")
            out.append({"gap": str(gap), "n": name})
        cursor = match.end()
    if cursor < len(text):
        out.append(text[cursor:])
    for i, part in enumerate(out):
        # "@Melee|Ranged@% Move Speed": the percent sign belongs to both halves, not to "ranged".
        if not (isinstance(part, dict) and "split" in part) or any("r" in half for half in part["split"]):
            continue
        after = SIGN_AFTER.match(out[i + 1]) if i + 1 < len(out) and isinstance(out[i + 1], str) else None
        if after:
            out[i + 1] = out[i + 1][after.end():]
        elif i and isinstance(out[i - 1], str) and _sign_before(out[i - 1]):
            out[i - 1] = out[i - 1][:-1]
        else:
            continue
        part["split"] = [{**half, **PERCENT_SIGN} for half in part["split"]]
    out = [piece for piece in out if piece != ""]
    out = drop_counter_lines(out)
    leftover = [piece for piece in out if isinstance(piece, str) and KEYWORD.search(piece)]
    for piece in leftover:
        gaps.extend(f"keyword {m.group(1)}" for m in KEYWORD.finditer(piece))
    return out


# --------------------------------------------------------------------------- owners


def _display_hints(calculations: Any) -> dict[str, dict[str, Any]]:
    """mDisplayAsPercent / mPrecision per calculation. A GameCalculationModified without its own
    flag shows like the calculation it scales: Gwen's PercentHealth1000Cuts = 0.01 x {540bce84}
    (a percent) is the wiki's "1% (+0.6% per 100 AP)", PassiveMaxQTooltip (x 0.06) its 6%."""
    table = calculations if isinstance(calculations, dict) else {}
    out = {}
    for start, calc in table.items():
        name, seen = start, set()
        hint: dict[str, Any] = {}
        while isinstance(calc, dict) and str(name) not in seen:
            seen.add(str(name))
            hint = {**{k: calc[k] for k in ("mDisplayAsPercent", "mPrecision") if k in calc}, **hint}
            if "mDisplayAsPercent" in hint or calc.get("__type") != "GameCalculationModified":
                break
            name = calc.get("mModifiedGameCalculation")
            found = _find(table, name) if isinstance(name, str) else None
            calc = table.get(found) if found is not None else None
        out[str(start)] = hint
    return out


def augment_owners(kiwi_bin: dict[str, Any]) -> dict[str, tuple[str, Spell]]:
    """AugmentNameId → (tooltip key, Spell)."""
    entries = augment_calculation_trees(kiwi_bin)
    out = {}
    for row in kiwi_bin.values():
        if not isinstance(row, dict) or row.get("__type") != "AugmentData":
            continue
        name_id, key = canonical_augment_name_id(row.get("AugmentNameId")), row.get("AugmentTooltipTra")
        if not isinstance(name_id, str) or not isinstance(key, str) or name_id in out:
            continue
        root = kiwi_bin.get(row.get("RootSpell")) if isinstance(row.get("RootSpell"), str) else None
        display = _display_hints(((root or {}).get("mSpell") or {}).get("mSpellCalculations"))
        out[name_id] = (key, Spell(entries.get(name_id) or {}, ranks=[1], display=display))
    return out


# Mayhem's own cooldown and ammo recharge lists, read like the Rift ones they replace (26.23: Ashe W
# 18/17/16/15/14 where the Rift has 18/14.5/11/7.5/4; 32 spells carry one). The bins print both field
# names as fnv1a hashes.
MODE_LISTS = {"cooldownTime": ("cooldownTimeModeOverride", "{f9c2333e}"),
              "mAmmoRechargeTime": ("AmmoRechargeTimeModeOverride", "{b08bc498}")}


def mayhem_list(spell: dict[str, Any], field: str) -> list[Any] | None:
    for key in MODE_LISTS.get(field, ()):
        block = spell.get(key)
        for mode, row in (block.items() if isinstance(block, dict) else []):
            if ((str(mode).lower() == ARAM_MAYHEM_MODE_KEY.lower() or mode == "{bffdf499}")
                    and isinstance(row, dict) and isinstance(row.get("value"), list) and row["value"]):
                return row["value"]
    return None


def spell_owners(spell_objects: dict[str, Any], record: dict[str, Any]) -> dict[str, dict[str, Any]]:
    """Slot (P/Q/W/E/R) → {"spell": Spell, "keys": mLocKeys, "levelUp": [...]}, for one champion."""
    payload = {**spell_objects, **record}
    numbers = champion_spell_numbers({k: {"__type": "SpellObject", **v} if "mSpell" in v else v
                                      for k, v in payload.items()})
    spells = numbers.get("spells") or {}
    by_name = {}
    for path, row in spell_objects.items():
        name = str(row.get("ObjectName") or path.rsplit("/", 1)[-1])
        by_name.setdefault(name, row)
    displays = {name: _display_hints((row.get("mSpell") or {}).get("mSpellCalculations")) for name, row in by_name.items()}
    out = {}
    for slot, name in (numbers.get("slots") or {}).items():
        row = by_name.get(name) or {}
        spell = row.get("mSpell") or {}
        tooltip = ((spell.get("mClientData") or {}).get("mTooltipData") or {})
        level_up = ((tooltip.get("mLists") or {}).get("LevelUp") or {})
        count = int(level_up.get("levelCount") or (1 if slot == "P" else 3 if slot == "R" else 5))
        ranks = [1] if slot == "P" else list(range(1, count + 1))
        extra = {}
        # Seven-entry spell fields are indexed by rank like DataValues (Annie R cooldownTime
        # 130/130/115/100 = 130/115/100 at ranks 1-3); the six-entry `mana` starts at rank 1
        # (Annie Q 60/65/70/75/80), so it is shifted to the same indexing.
        for field, label in (("cooldownTime", "Cooldown"), ("castRange", "CastRange"),
                             ("mAmmoRechargeTime", "AmmoRechargeTime"), ("mMaxAmmo", "MaxAmmo")):
            values = mayhem_list(spell, field) or spell.get(field)
            if isinstance(values, list) and values:
                extra[label] = [float(v) for v in values]
        if isinstance(spell.get("mana"), list) and spell["mana"]:
            extra["Cost"] = extra["BaseCost"] = spell["mana"][:1] + spell["mana"]
        for i, row_ in enumerate(spell.get("mEffectAmount") or []):
            if isinstance(row_, dict) and isinstance(row_.get("value"), list):
                extra[f"Effect{i + 1}Amount"] = row_["value"]
        out[slot] = {
            "spell": Spell(spells.get(name) or {}, ranks=ranks,
                           display=_display_hints(spell.get("mSpellCalculations")), spells=spells, extra=extra,
                           other_display=displays),
            "keys": tooltip.get("mLocKeys") or {},
            "levelUp": [e for e in level_up.get("Elements") or [] if isinstance(e, dict)],
        }
    return out


def _item_values(entries: Any) -> dict[str, float]:
    """ItemDataValue list → {name: number}; a value the bin leaves out is Riot's default 0."""
    out = {}
    for entry in entries if isinstance(entries, list) else []:
        if isinstance(entry, dict) and isinstance(entry.get("mName"), str):
            out[entry["mName"]] = _clean(float(entry.get("mValue", 0.0)))
    return out


def is_mayhem_item_id(item_id: int) -> bool:
    """Base items and the 22xxxx range, as src/lib/items/catalog.ts reads them. Mayhem sells the base row;
    a 22xxxx copy of a base item is Arena's, only 22xxxx rows with no base item (Ultra Hydra) are Mayhem's."""
    return item_id < 100_000 or 220_000 <= item_id < 230_000


def item_owners(items_bin: dict[str, Any]) -> dict[int, tuple[str, Spell]]:
    """itemID → (description key, Spell) for every Mayhem-range item.

    An item reads like a one-rank spell: mDataValues by name (with the Kiwi
    block of DataValuesModeOverride on top, Sterak's Lifeline 90 s → 60 s),
    mItemCalculations, and its stat fields under the names the template uses
    (`@FlatHPPoolMod@` = mFlatHPPoolMod). The text is Riot's generated
    description (`GeneratedTip_Item_<id>_Description`): the stat section with
    its icons, then each passive and active.
    """
    out: dict[int, tuple[str, Spell]] = {}
    for row in items_bin.values():
        if not isinstance(row, dict) or row.get("__type") != "ItemData" or not isinstance(row.get("itemID"), int):
            continue
        item_id = row["itemID"]
        if not is_mayhem_item_id(item_id):
            continue
        entry: dict[str, Any] = {"values": _item_values(row.get("mDataValues"))}
        calcs = row.get("mItemCalculations")
        if isinstance(calcs, dict) and calcs:
            entry["calculations"] = {str(k): _calculation_tree(v) for k, v in sorted(calcs.items())}
        modes = {}
        for mode, block in (row.get("DataValuesModeOverride") or {}).items():
            found = _item_values((block or {}).get("DataValues") if isinstance(block, dict) else None)
            if found:
                modes[str(mode)] = {"values": found}
        if modes:
            entry["modes"] = modes
        # Stat fields are spelled three ways (mFlatHPPoolMod, flatMPPoolMod, PhysicalLethality);
        # the template names them without the `m` and slots match case-insensitively.
        extra: dict[str, Any] = {(k[1:] if re.match(r"m[A-Z]", k) else k): _clean(float(v)) for k, v in row.items()
                                 if isinstance(v, (int, float)) and not isinstance(v, bool)}
        for i, value in enumerate(row.get("mEffectAmount") or []):
            if isinstance(value, (int, float)):
                extra[f"Effect{i + 1}Amount"] = _clean(float(value))
        # The same list feeds a calculation's EffectValue part (jungle companions' burn = effect 1 + ratios).
        effects = [float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else None
                   for v in row.get("mEffectAmount") or []]
        if effects:
            entry["effects"] = effects
        client = row.get("mItemDataClient") or {}
        key = str(client.get("mDescription") or f"GeneratedTip_Item_{item_id}_Description")
        out[item_id] = (key, Spell(entry, ranks=[1], display=_display_hints(calcs), extra=extra))
    return out


SECTION = re.compile(r"</?section>|</?mainText>", re.I)


def item_sections(template: str) -> tuple[str, str]:
    """(stats, effects) of an item description: its first non-empty section holds the
    stat lines (`%i:scaleHealth% @FlatHPPoolMod@ Health`), the rest the passives."""
    parts = [p.strip() for p in SECTION.split(template)]
    parts = [p for p in parts if p and not re.fullmatch(r"(?:<br\s*/?>\s*)+|<flavorText>\s*</flavorText>", p, re.I)]
    if parts and "%i:scale" in parts[0] and "<passive>" not in parts[0] and "<active>" not in parts[0]:
        return parts[0], "<br><br>".join(parts[1:])
    return "", "<br><br>".join(parts)


def level_up_label(element: dict[str, Any], table: dict[str, str]) -> str | None:
    """A level-up row's label: its nameOverride, else Riot's own list label
    (Spell_ListType_Cooldown = 冷卻時間). The resource name in "@AbilityResourceName@
    Cost" is live, so the label keeps "Cost". None when Riot has neither: the row
    is left out rather than labelled with the internal type (26.22: AmmoRechargeTime,
    BaseCost and CastRange have no Spell_ListType_ entry)."""
    label = (lookup(table, element.get("nameOverride") or "")
             or lookup(table, f"Spell_ListType_{element.get('type')}"))
    if not label:
        return None
    return re.sub(r"<[^>]+>|@AbilityResourceName@", "", expand(label, table)).strip() or None


# --------------------------------------------------------------------------- build


def build(raw: Path, *, champions: list[str] | None = None) -> tuple[dict[str, Any], dict[str, Any]]:
    kiwi = json.loads((raw / "kiwi.bin.json").read_text())
    augments = augment_owners(kiwi)
    items_path = raw / "items.cdtb.bin.json"
    items = item_owners(json.loads(items_path.read_text())) if items_path.exists() else {}
    tables = {}
    for loc in LOCALES:
        path = raw / "strings" / f"{loc['cdragon']}.full.json"
        path = path if path.exists() else raw / "strings" / f"{loc['cdragon']}.json"
        if not path.exists():
            # An empty table would publish an empty file over the good one.
            raise SystemExit(f"game_tooltips: no {loc['cdragon']} stringtable in {raw / 'strings'}")
        tables[loc["code"]] = json.loads(path.read_text())
    champ_files = sorted(p for p in (raw / "spells").glob("*.json") if not p.name.endswith(".record.json"))
    if champions:
        champ_files = [p for p in champ_files if p.stem in champions]
    owners = {}
    for path in champ_files:
        record_path = path.with_name(f"{path.stem}.record.json")
        record = json.loads(record_path.read_text()) if record_path.exists() else {}
        owners[path.stem] = spell_owners(json.loads(path.read_text()), record)

    out: dict[str, Any] = {}
    report: dict[str, Any] = {"augments": {}, "spells": {}, "items": {}}
    for loc in LOCALES:
        table = tables[loc["code"]]
        doc: dict[str, Any] = {"augments": {}, "spells": {}, "items": {}}
        for name_id, (key, spell) in sorted(augments.items()):
            template = lookup(table, key)
            if not template:
                continue
            gaps: list[str] = []
            doc["augments"][name_id] = {"text": render(template, spell, table, gaps)}
            if gaps:
                doc["augments"][name_id]["gaps"] = len(gaps)
                if loc["code"] == "en":
                    report["augments"][name_id] = gaps
        for champ, slots in owners.items():
            for slot, owner in slots.items():
                keys = owner["keys"]
                template = lookup(table, keys.get("keyTooltip") or "") if keys.get("keyTooltip") else None
                if not template:
                    continue
                gaps = []
                entry: dict[str, Any] = {"text": render(template, owner["spell"], table, gaps)}
                below = keys.get("keyTooltipExtendedBelowLine")
                below_text = lookup(table, below) if below else None
                if below_text:
                    entry["below"] = render(below_text, owner["spell"], table, gaps)
                level_up = []
                for element in owner["levelUp"]:
                    label = level_up_label(element, table)
                    if label is None:
                        gaps.append(f"levelUp {element.get('type')}: Riot's stringtable has no label for it")
                        continue
                    kind = str(element.get("type"))
                    if "%d" in kind:  # `Effect%dAmount` with typeIndex 4 = Effect4Amount
                        kind = kind.replace("%d", str(element.get("typeIndex", "")))
                    try:
                        value = owner["spell"].slot(kind, element.get("multiplier"))
                    except Gap as gap:
                        gaps.append(f"levelUp {element.get('type')}: {gap}")
                        value = {"gap": str(gap)}
                    level_up.append({"label": label, "value": value})
                if level_up:
                    entry["levelUp"] = level_up
                if gaps:
                    entry["gaps"] = len(gaps)
                    if loc["code"] == "en":
                        report["spells"][f"{champ}.{slot}"] = gaps
                doc["spells"].setdefault(champ, {})[slot] = entry
        for item_id, (key, spell) in sorted(items.items()):
            template = lookup(table, key)
            if not template:
                continue
            template = expand(template, table, 0, lambda *key, spell=spell, table=table: spell.select(*key, table))
            cooldown = lookup(table, "Item_Cooldown")
            if cooldown and cooldown in template:
                try:
                    spell.slot("Cooldown", None)
                except Gap:  # Gargoyle's active names its own @ActiveCooldown@ beside an empty shared one
                    template = template.replace(cooldown, "")
            stats_text, effects_text = item_sections(template)
            gaps = []
            entry = {}
            if stats_text:
                entry["stats"] = render(stats_text, spell, table, gaps)
            if effects_text:
                entry["text"] = render(effects_text, spell, table, gaps)
            if not entry:
                continue
            if gaps:
                entry["gaps"] = len(gaps)
                if loc["code"] == "en":
                    report["items"][str(item_id)] = gaps
            doc["items"][str(item_id)] = entry
        out[loc["code"]] = doc
    return out, report


def coverage(doc: dict[str, Any]) -> dict[str, Any]:
    def count(entries: list[dict[str, Any]]) -> dict[str, int]:
        slots = gaps = 0
        for entry in entries:
            for part in (entry.get("stats", []) + entry.get("text", []) + entry.get("below", [])
                         + [e["value"] for e in entry.get("levelUp", [])]):
                if isinstance(part, dict):
                    slots += 1
                    gaps += "gap" in part
        clean = sum(1 for e in entries if not e.get("gaps"))
        return {"entries": len(entries), "complete": clean, "slots": slots, "gaps": gaps}
    spells = [e for slots in doc["spells"].values() for e in slots.values()]
    return {"augments": count(list(doc["augments"].values())), "spells": count(spells),
            "items": count(list(doc.get("items", {}).values()))}


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--raw", required=True, type=Path)
    parser.add_argument("--out", type=Path, default=ROOT / "public" / "data" / "game-tooltips")
    parser.add_argument("--report", type=Path)
    parser.add_argument("--champions", default="")
    args = parser.parse_args(argv)
    docs, report = build(args.raw, champions=[c for c in args.champions.split(",") if c] or None)
    args.out.mkdir(parents=True, exist_ok=True)
    for code, doc in docs.items():
        (args.out / f"{code}.json").write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + "\n")
    summary = {code: coverage(doc) for code, doc in docs.items()}
    if args.report:
        args.report.write_text(json.dumps({"coverage": summary, "gaps": report}, ensure_ascii=False, indent=1) + "\n")
    print(json.dumps(summary["en"], ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
