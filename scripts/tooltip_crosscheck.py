#!/usr/bin/env python3
"""Cross-check scripts/game_tooltips.py against independent hand computations.

    python3 scripts/tooltip_crosscheck.py batch --raw DIR --out BATCH.json [--augments 30 --spells 30 --items 0 --seed 1]
    python3 scripts/tooltip_crosscheck.py compare --generated DIR BATCH.json ANSWER_A.json ANSWER_B.json
    python3 scripts/tooltip_crosscheck.py champions --raw DIR --out DIR   (one BATCH per champion: every slot,
                                                                           the line below it and its level-up rows)

`batch` writes one self-contained task per sampled entry: the English and
zh-TW template, and the raw bin objects the numbers come from (never the
generator's output). Each checker (a separate agent that sees neither the
generator nor the other checker) answers every `@slot@` with

  {"base": [per rank] | "level": [at 1, at 18], "ratios": [{"stat": s, "coef": [per rank] | "level": [..]}],
   "percent": bool}   or   {"cannot": reason}

or, when inputs multiply each other (a damage sum x a crit multiplier), with the number itself at
the two input sets of POINTS: {"points": [[per rank at point 1], [per rank at point 2]]}. The
generator's formula tree is evaluated at the same two points.

`champions` covers every skill instead of a sample; `scripts/tooltip_crosscheck.brief.md` is the
checker's whole instruction for it (one checker per champion folder).

`compare` lines up generator, A and B per slot and prints every slot where
any two disagree, so each disagreement is settled against the raw data.
"""
from __future__ import annotations

import argparse
import json
import random
import re
import sys
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))
from game_tooltips import SLOT, expand, is_mayhem_item_id, level_up_label, lookup  # noqa: E402
from cdragon_entity_adapters import champion_spell_numbers  # noqa: E402

SPELL_KEYS = ("DataValues", "DataValuesModeOverride", "mSpellCalculations", "SpellCalculationsModeOverride",
              "mEffectAmount", "cooldownTime", "cooldownTimeModeOverride", "mana", "castRange", "mAmmoRechargeTime",
              "AmmoRechargeTimeModeOverride", "mMaxAmmo")
# Per-mode fields the bins print as fnv1a hashes. A checker that is not handed them computes the
# Rift's number and "agrees" with a generator that also missed them (26.23: 24 Mayhem cooldowns).
HASHED_KEYS = {"{66185ec4}": "SpellCalculationsModeOverride", "{f9c2333e}": "cooldownTimeModeOverride",
               "{b08bc498}": "AmmoRechargeTimeModeOverride"}


def all_states(table: dict[str, str]) -> Any:
    """expand()'s `select` for a task template: every string a `{{ Key_@Name@ }}` selector can
    stand for, each labelled with the value that picks it (0 to 3). The checker computes the
    numbers of every state; which state Mayhem shows is the generator's reading and is not
    handed over."""
    def select(prefix: str, name: str, suffix: str) -> str | None:
        found = [(n, lookup(table, f"{prefix}{n}{suffix}")) for n in range(4)]
        found = [(n, text) for n, text in found if text is not None]
        if not found:
            return None
        return "".join(f"[[{name.rsplit(':', 1)[-1]} = {n}]] {expand(text, table, 1, select)} " for n, text in found)
    return select


def _strings(raw: Path, locale: str) -> dict[str, str]:
    for name in (f"{locale}.full.json", f"{locale}.json"):
        path = raw / "strings" / name
        if path.exists():
            return json.loads(path.read_text())
    return {}


def _slim(spell_row: dict[str, Any]) -> dict[str, Any]:
    spell = spell_row.get("mSpell") or {}
    tooltip = ((spell.get("mClientData") or {}).get("mTooltipData") or {})
    spell = {HASHED_KEYS.get(k, k): v for k, v in spell.items()}
    out = {k: spell[k] for k in SPELL_KEYS if k in spell}
    level_up = (tooltip.get("mLists") or {}).get("LevelUp")
    if level_up:
        out["LevelUp"] = level_up
    return out


def _item_tasks(raw: Path, n_items: int, rng: random.Random, en: dict[str, str], tw: dict[str, str]) -> dict[str, Any]:
    """Items with a Kiwi (Mayhem) override first, then others, each with its raw ItemData fields."""
    items = json.loads((raw / "items.cdtb.bin.json").read_text())
    rows = []
    for row in items.values():
        if not isinstance(row, dict) or row.get("__type") != "ItemData" or not isinstance(row.get("itemID"), int):
            continue
        if not is_mayhem_item_id(row["itemID"]):
            continue
        key = str((row.get("mItemDataClient") or {}).get("mDescription") or "")
        if key and SLOT.search(lookup(en, key) or ""):
            rows.append((key, row))
    rows.sort(key=lambda r: r[1]["itemID"])
    kiwi = [r for r in rows if "Kiwi" in (r[1].get("DataValuesModeOverride") or {})]
    rest = [r for r in rows if r not in kiwi]
    picked = rng.sample(kiwi, min(len(kiwi), n_items // 2))
    picked += rng.sample(rest, min(len(rest), n_items - len(picked)))
    tasks = {}
    for key, row in picked:
        raw_row = {k: v for k, v in row.items() if k in ("mDataValues", "DataValuesModeOverride", "mItemCalculations",
                                                         "mEffectAmount") or (isinstance(v, (int, float)) and k != "itemID")}
        tasks[f"item:{row['itemID']}"] = {
            "kind": "item", "ranks": [1], "mode": "Kiwi (ARAM: Mayhem): use DataValuesModeOverride.Kiwi on top of mDataValues",
            "template_en": expand(lookup(en, key) or "", en, 0, all_states(en)), "template_zh_TW": expand(lookup(tw, key) or "", tw, 0, all_states(tw)),
            "item": raw_row}
    return tasks


def batch(raw: Path, n_augments: int, n_spells: int, seed: int, n_items: int = 0) -> dict[str, Any]:
    rng = random.Random(seed)
    en, tw = _strings(raw, "en_us"), _strings(raw, "zh_tw")
    kiwi = json.loads((raw / "kiwi.bin.json").read_text())
    tasks: dict[str, Any] = {}
    rows = sorted((r for r in kiwi.values() if isinstance(r, dict) and r.get("__type") == "AugmentData"
                   and lookup(en, str(r.get("AugmentTooltipTra") or ""))), key=lambda r: r["AugmentNameId"])
    for row in rng.sample(rows, min(n_augments, len(rows))):
        template = expand(lookup(en, row["AugmentTooltipTra"]) or "", en, 0, all_states(en))
        if not SLOT.search(template):
            continue
        spells = {}
        for link in [row.get("RootSpell"), *(row.get("AdditionalSpells") or [])]:
            if isinstance(link, str) and isinstance(kiwi.get(link), dict):
                spells[link.rsplit("/", 1)[-1]] = _slim(kiwi[link])
        tasks[f"augment:{row['AugmentNameId']}"] = {
            "kind": "augment", "ranks": [1],
            "template_en": template, "template_zh_TW": expand(lookup(tw, row["AugmentTooltipTra"]) or "", tw, 0, all_states(tw)),
            "spells": spells, "root": str(row.get("RootSpell", "")).rsplit("/", 1)[-1]}
    champions = sorted(p for p in (raw / "spells").glob("*.json") if not p.name.endswith(".record.json"))
    picked = 0
    for path in rng.sample(champions, len(champions)):
        if picked >= n_spells:
            break
        objects = json.loads(path.read_text())
        record = json.loads(path.with_name(f"{path.stem}.record.json").read_text())
        names = next(iter(record.values()), {}).get("spellNames") or []
        candidates = []
        for slot, link in zip("QWER", names):
            row = next((o for p, o in objects.items() if p.rsplit("/", 1)[-1].lower() == str(link).rsplit("/", 1)[-1].lower()), None)
            keys = (((row or {}).get("mSpell") or {}).get("mClientData") or {}).get("mTooltipData", {}).get("mLocKeys", {})
            if row and keys.get("keyTooltip") and SLOT.search(lookup(en, keys["keyTooltip"]) or ""):
                candidates.append((slot, row, keys))
        if not candidates:
            continue
        slot, row, keys = rng.choice(candidates)
        template = expand(lookup(en, keys["keyTooltip"]) or "", en, 0, all_states(en))
        wanted = {m.lower() for m in re.findall(r"@spell\.([A-Za-z0-9_]+):", template, flags=re.I)}
        others = {p.rsplit("/", 1)[-1]: _slim(o) for p, o in objects.items() if p.rsplit("/", 1)[-1].lower() in wanted}
        level_up = (((row["mSpell"].get("mClientData") or {}).get("mTooltipData") or {}).get("mLists") or {}).get("LevelUp") or {}
        count = int(level_up.get("levelCount") or (3 if slot == "R" else 5))
        tasks[f"spell:{path.stem}.{slot}"] = {
            "kind": "spell", "ranks": list(range(1, count + 1)),
            "template_en": expand(lookup(en, keys["keyTooltip"]) or "", en, 0, all_states(en)),
            "template_zh_TW": expand(lookup(tw, keys["keyTooltip"]) or "", tw, 0, all_states(tw)),
            "spells": {path_tail: spell for path_tail, spell in [(str(row.get("mScriptName") or "spell"), _slim(row))]},
            "root": str(row.get("mScriptName") or "spell"),
            "other_spells": others}
        picked += 1
    if n_items:
        tasks.update(_item_tasks(raw, n_items, rng, en, tw))
    return {"tasks": tasks}


def champion_batch(objects: dict[str, Any], record: dict[str, Any], champion: str, en: dict[str, str]) -> dict[str, Any]:
    """Every tooltip of one champion (P/Q/W/E/R) as tasks: the main text, the line
    Riot shows below it, and the level-up rows the page lists (those with a label),
    with the raw spell each reads. Which spell fills a slot is the generator's
    reading of the champion record; every number is left to the checker."""
    payload = {**objects, **record}
    slots = champion_spell_numbers({k: {"__type": "SpellObject", **v} if "mSpell" in v else v
                                    for k, v in payload.items()}).get("slots") or {}
    by_name: dict[str, Any] = {}
    for path, row in objects.items():
        by_name.setdefault(str(row.get("ObjectName") or path.rsplit("/", 1)[-1]), row)
    tasks: dict[str, Any] = {}
    for slot, name in slots.items():
        row = by_name.get(name) or {}
        tooltip = (((row.get("mSpell") or {}).get("mClientData") or {}).get("mTooltipData") or {})
        keys = tooltip.get("mLocKeys") or {}
        template = lookup(en, keys.get("keyTooltip") or "") if keys.get("keyTooltip") else None
        if not template:
            continue
        template = expand(template, en, 0, all_states(en))
        below = lookup(en, keys.get("keyTooltipExtendedBelowLine") or "") if keys.get("keyTooltipExtendedBelowLine") else None
        below = expand(below, en, 0, all_states(en)) if below else ""
        level_up = (tooltip.get("mLists") or {}).get("LevelUp") or {}
        rows = [{"label": level_up_label(e, en), **{k: v for k, v in e.items() if k in ("type", "typeIndex", "multiplier")}}
                for e in level_up.get("Elements") or [] if isinstance(e, dict) and level_up_label(e, en) is not None]
        count = int(level_up.get("levelCount") or (1 if slot == "P" else 3 if slot == "R" else 5))
        wanted = {m.lower() for m in re.findall(r"@spell\.([A-Za-z0-9_]+):", template + below, flags=re.I)}
        others = {p.rsplit("/", 1)[-1]: _slim(o) for p, o in objects.items() if p.rsplit("/", 1)[-1].lower() in wanted}
        tasks[f"spell:{champion}.{slot}"] = {
            "kind": "spell", "ranks": [1] if slot == "P" else list(range(1, count + 1)),
            "template_en": template, "template_below_en": below, "level_up": rows,
            "spells": {name: {k: v for k, v in _slim(row).items() if k != "LevelUp"}}, "root": name,
            "other_spells": others}
    return {"tasks": tasks}


def champion_batches(raw: Path, out: Path) -> dict[str, int]:
    en = _strings(raw, "en_us")
    counts = {}
    for path in sorted(p for p in (raw / "spells").glob("*.json") if not p.name.endswith(".record.json")):
        record_path = path.with_name(f"{path.stem}.record.json")
        record = json.loads(record_path.read_text()) if record_path.exists() else {}
        doc = champion_batch(json.loads(path.read_text()), record, path.stem, en)
        folder = out / path.stem
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "batch.json").write_text(json.dumps(doc, ensure_ascii=False, indent=1))
        counts[path.stem] = len(doc["tasks"])
    return counts


def _generated(directory: Path) -> dict[str, dict[str, Any]]:
    doc = json.loads((directory / "en.json").read_text())
    out: dict[str, dict[str, Any]] = {}
    for name_id, entry in doc["augments"].items():
        out[f"augment:{name_id}"] = entry
    for champ, slots in doc["spells"].items():
        for slot, entry in slots.items():
            out[f"spell:{champ}.{slot}"] = entry
    for item_id, entry in (doc.get("items") or {}).items():
        out[f"item:{item_id}"] = {"text": (entry.get("stats") or []) + (entry.get("text") or [])}
    return out


def _shown(doc: dict[str, Any]) -> dict[tuple[str, str], str]:
    """(entry, slot name) → the value one language's file shows, as text. `sign` only says where the
    percent sign comes from, so it is left out."""
    out: dict[tuple[str, str], str] = {}

    def walk(entry: str, node: Any) -> None:
        if isinstance(node, dict):
            if "n" in node:
                value = {k: ([{a: b for a, b in h.items() if a != "sign"} for h in v] if k == "split" else v)
                         for k, v in node.items() if k not in ("n", "sign")}
                out[(entry, str(node["n"]))] = json.dumps(value, sort_keys=True)
                return
            for value in node.values():
                walk(entry, value)
        elif isinstance(node, list):
            for value in node:
                walk(entry, value)

    for name_id, entry in doc["augments"].items():
        walk(f"augment:{name_id}", entry)
    for champ, slots in doc["spells"].items():
        for slot, entry in slots.items():
            walk(f"spell:{champ}.{slot}", entry)
    for item_id, entry in (doc.get("items") or {}).items():
        walk(f"item:{item_id}", entry)
    return out


def locale_differences(generated_dir: Path) -> list[dict[str, Any]]:
    """Every value a language's page shows differently from the English page.

    The checkers read Riot's English text, so a number only another language's text shows
    (26.23: zh-TW Sion P names @NonChampCap@, English does not) was never recomputed: it needs a
    task built from that language's template. A "?" only one language has, or a value one
    language drops, points at text the generator reads differently there (26.23: German's
    "50&nbsp;%" pair was a "?", English's colon dropped Kindred's Mark bonuses)."""
    english = _shown(json.loads((generated_dir / "en.json").read_text()))
    rows = []
    for path in sorted(generated_dir.glob("*.json")):
        if path.stem == "en":
            continue
        here = _shown(json.loads(path.read_text()))
        for key in sorted(set(english) | set(here)):
            if english.get(key) != here.get(key):
                rows.append({"locale": path.stem, "entry": key[0], "slot": key[1],
                             "here": json.loads(here[key]) if key in here else None,
                             "english": json.loads(english[key]) if key in english else None})
    return rows


# Where a formula whose inputs multiply each other is compared: its number at champion level 1 and
# at level 18, with these inputs (the brief hands the checker the same table). The values only need
# to be non-zero, different between the two points and consistent (ad = base_ad + bonus_ad).
POINTS = [
    {"level": 1, "ap": 100, "bonus_ap": 100, "ad": 150, "bonus_ad": 60, "base_ad": 90, "health": 2000, "bonus_health": 800,
     "base_health": 1200, "armor": 80, "bonus_armor": 30, "magic_resist": 60, "bonus_magic_resist": 20, "move_speed": 380,
     "bonus_move_speed": 45, "ability_haste": 20, "bonus_attack_speed": 0.4, "crit_chance": 0.4, "crit_damage": 2.05,
     "bonus_crit_damage": 0.3, "base_crit_damage": 1.75, "lethality": 18, "life_steal": 0.1, "heal_shield_power": 0.15,
     "missing_health": 500, "current_health": 1500, "attack_range": 550, "mana": 1000, "bonus_mana": 400, "base_mana": 600,
     "fury": 40, "stacks": 10},
    {"level": 18, "ap": 450, "bonus_ap": 450, "ad": 320, "bonus_ad": 200, "base_ad": 120, "health": 3600, "bonus_health": 1500,
     "base_health": 2100, "armor": 140, "bonus_armor": 60, "magic_resist": 90, "bonus_magic_resist": 40, "move_speed": 410,
     "bonus_move_speed": 65, "ability_haste": 60, "bonus_attack_speed": 1.1, "crit_chance": 0.75, "crit_damage": 2.25,
     "bonus_crit_damage": 0.5, "base_crit_damage": 1.75, "lethality": 30, "life_steal": 0.2, "heal_shield_power": 0.3,
     "missing_health": 1200, "current_health": 2400, "attack_range": 600, "mana": 1800, "bonus_mana": 900, "base_mana": 900,
     "fury": 85, "stacks": 25},
]


def _at(node: dict[str, Any], rank: int, point: dict[str, float]) -> float:
    """The number a displayed value or formula tree gives at one rank (0-based) and one POINTS entry."""
    if "mul" in node:
        out = 1.0
        for child in node["mul"]:
            out *= _at(child, rank, point)
        return out
    if "add" in node:
        return sum(_at(child, rank, point) for child in node["add"])
    pick = lambda values: values[rank if len(values) > 1 else 0]  # noqa: E731
    end = 0 if point["level"] == 1 else 1
    total = 0.0
    if "st" in node:
        total += [value for level, value in node["st"] if level <= point["level"]][-1]
    elif "lv" in node:
        total += node["lv"][end]
    elif "b" in node:
        total += pick(node["b"]) + (node["lva"][end] if "lva" in node else 0.0)
    for ratio in node.get("r", []):
        stat = ratio["s"].removeprefix("target_")
        stat = "stacks" if stat.startswith("stacks") else stat
        total += (ratio["lv"][end] if "lv" in ratio else pick(ratio["c"])) * point[stat]
    return total


def _ranks(node: dict[str, Any]) -> int:
    if "mul" in node or "add" in node:
        return max(_ranks(child) for child in node.get("mul") or node["add"])
    return max([len(node.get("b", []))] + [len(r.get("c", [])) for r in node.get("r", [])] + [1])


def _norm(spec: Any) -> Any:
    """Generator value object → checker answer shape."""
    if not isinstance(spec, dict) or "gap" in spec or "live" in spec:
        return {"cannot": (spec or {}).get("gap") or (spec or {}).get("live") or "?"}
    if "split" in spec:
        return {"split": [_norm(p) for p in spec["split"]]}
    if "x" in spec:
        # a formula tree is compared as numbers: what the page's formula gives at the two POINTS
        return {"points": [[_at(spec["x"], rank, point) for rank in range(_ranks(spec["x"]))] for point in POINTS]}
    # The generator stores a percent display ×100 ("25" for 0.25); checkers answer the raw fraction.
    if spec.get("pct") and not spec.get("sign"):
        spec = {**spec, **{k: [v / 100 for v in spec[k]] for k in ("b", "lv", "lva") if k in spec},
                **({"st": [[level, v / 100] for level, v in spec["st"]]} if "st" in spec else {}),
                "r": [{**r, **{k: [v / 100 for v in r[k]] for k in ("c", "lv") if k in r}} for r in spec.get("r", [])]}
    out: dict[str, Any] = {"percent": bool(spec.get("pct"))}
    if "b" in spec:
        out["base"] = spec["b"]
    if "lv" in spec:
        out["level"] = spec["lv"]
    if "lva" in spec:
        out["level_added"] = spec["lva"]
    if "st" in spec:
        out["steps"] = spec["st"]
    out["ratios"] = [{"stat": r["s"], **({"level": r["lv"]} if "lv" in r else {"coef": r["c"]})} for r in spec.get("r", [])]
    return out


def _by_name(values: list[dict[str, Any]]) -> dict[str, Any]:
    """Generator values by slot name; a melee / ranged pair made from two slots
    ("MeleeItemCalcValue|RangedItemCalcValue") answers for each of its slots."""
    out: dict[str, Any] = {}
    for value in reversed(values):
        name = value.get("n")
        if not name:
            continue
        if "|" in name and "split" in value:
            for half_name, half in zip(name.split("|"), value["split"]):
                out[half_name] = _norm(half)
        else:
            out[name] = _norm(value)
    return out


def _numbers_equal(a: Any, b: Any) -> bool:
    if isinstance(a, list) != isinstance(b, list):
        a, b = (a if isinstance(a, list) else [a]), (b if isinstance(b, list) else [b])
    if isinstance(a, list) and isinstance(b, list):
        if len(a) == 1 and len(b) > 1:
            a = a * len(b)
        if len(b) == 1 and len(a) > 1:
            b = b * len(a)
        return len(a) == len(b) and all(_numbers_equal(x, y) for x, y in zip(a, b))
    try:
        return abs(float(a) - float(b)) <= 0.011 * max(1.0, abs(float(a)))
    except (TypeError, ValueError):
        return a == b


def same(a: dict[str, Any], b: dict[str, Any]) -> bool:
    if "cannot" in a or "cannot" in b:
        return "cannot" in a and "cannot" in b
    if "split" in a or "split" in b:
        return "split" in a and "split" in b and all(same(x, y) for x, y in zip(a["split"], b["split"]))
    if "points" in a or "points" in b:
        return ("points" in a and "points" in b and len(a["points"]) == len(b["points"]) == len(POINTS)
                and _numbers_equal(a["points"], b["points"]))
    for ranged, stepped in ((a, b), (b, a)):
        if "level" in ranged and "steps" in stepped and "level" not in stepped and "steps" not in ranged:
            # "3.5 - 11 (based on level)" against the list of jumps: the range prints the first and the
            # last value, so those two must match (and the first jump must be level 1).
            first, last = stepped["steps"][0], stepped["steps"][-1]
            if not (first[0] == 1 and last[0] <= 18 and _numbers_equal(ranged["level"], [first[1], last[1]])):
                return False
            a = {k: v for k, v in a.items() if k not in ("level", "steps")}
            b = {k: v for k, v in b.items() if k not in ("level", "steps")}
            break
    for key in ("base", "level", "steps", "level_added"):
        if (key in a) != (key in b) or (key in a and not _numbers_equal(a[key], b[key])):
            return False
    ra = sorted(a.get("ratios") or [], key=lambda r: r.get("stat", ""))
    rb = sorted(b.get("ratios") or [], key=lambda r: r.get("stat", ""))
    if [r.get("stat") for r in ra] != [r.get("stat") for r in rb]:
        return False
    for x, y in zip(ra, rb):
        for key in ("coef", "level"):
            if (key in x) != (key in y) or (key in x and not _numbers_equal(x[key], y[key])):
                return False
    return True


def compare(generated_dir: Path, batch_file: Path, answers: list[Path]) -> dict[str, Any]:
    tasks = json.loads(batch_file.read_text())["tasks"]
    generated = _generated(generated_dir)
    checkers = [json.loads(p.read_text()) for p in answers]
    rows, agree, keys = [], 0, []
    for task_id, task in tasks.items():
        entry = generated.get(task_id) or {}
        values = [p for p in entry.get("text", []) + entry.get("below", []) if isinstance(p, dict)]
        names = [m.group(1) for m in SLOT.finditer(task["template_en"] + task.get("template_below_en", ""))]
        gen_by_name = _by_name(values)
        states = "[[" in task["template_en"] + task.get("template_below_en", "")
        gen_rows = entry.get("levelUp") or []
        for i in range(len(task.get("level_up") or [])):
            name = f"levelup:{i}"
            names.append(name)
            gen_by_name[name] = _norm(gen_rows[i]["value"]) if i < len(gen_rows) else {"cannot": "row missing"}
        for name in dict.fromkeys(names):
            if name.lower().startswith("f") and name[1:2].isdigit():
                continue
            if states and name not in gen_by_name:
                continue  # a slot of a state Mayhem does not show (Arena's text, the other range)
            answers_ = [next((v for k, v in (c.get(task_id) or {}).items() if k.split("*")[0].lower() == name.lower()), None)
                        for c in checkers]
            gen = gen_by_name.get(name, {"cannot": "line dropped (live counter)"})
            got = [gen, *[a if isinstance(a, dict) else {"cannot": "no answer"} for a in answers_]]
            keys.append([task_id, name, "cannot" if "cannot" in gen else "number"])
            if all(same(got[0], other) for other in got[1:]) and all(same(got[1], o) for o in got[2:]):
                agree += 1
                continue
            rows.append({"task": task_id, "slot": name, "generator": got[0],
                         **{f"checker_{chr(65 + i)}": g for i, g in enumerate(got[1:])}})
    return {"slots_agreeing": agree, "disagreements": rows, "keys": keys}


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="cmd", required=True)
    b = sub.add_parser("batch")
    b.add_argument("--raw", required=True, type=Path)
    b.add_argument("--out", required=True, type=Path)
    b.add_argument("--augments", type=int, default=30)
    b.add_argument("--spells", type=int, default=30)
    b.add_argument("--items", type=int, default=0)
    b.add_argument("--seed", type=int, default=1)
    a = sub.add_parser("champions")
    a.add_argument("--raw", required=True, type=Path)
    a.add_argument("--out", required=True, type=Path)
    d = sub.add_parser("locales")
    d.add_argument("--generated", required=True, type=Path)
    c = sub.add_parser("compare")
    c.add_argument("--generated", required=True, type=Path)
    c.add_argument("batch", type=Path)
    c.add_argument("answers", nargs="+", type=Path)
    args = parser.parse_args(argv)
    if args.cmd == "batch":
        args.out.write_text(json.dumps(batch(args.raw, args.augments, args.spells, args.seed, args.items), ensure_ascii=False, indent=1))
        print(f"{len(json.loads(args.out.read_text())['tasks'])} tasks → {args.out}")
        return 0
    if args.cmd == "champions":
        counts = champion_batches(args.raw, args.out)
        print(f"{sum(counts.values())} tasks for {len(counts)} champions → {args.out}")
        return 0
    if args.cmd == "locales":
        print(json.dumps(locale_differences(args.generated), ensure_ascii=False, indent=1))
        return 0
    result = compare(args.generated, args.batch, args.answers)
    print(json.dumps(result, ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
