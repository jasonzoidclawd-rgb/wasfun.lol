"""
wasfun.lol — Champion mode balance (ARAM + ARAM: Mayhem)
===========================================================
Riot gives most champions a per-mode balance layer on the Howling Abyss:
damage dealt and damage received multipliers, healing and shielding power,
tenacity, ability haste, attack speed, energy regeneration. ARAM: Mayhem
keeps every ARAM modifier and adds its own override layer on top, which can
cancel an ARAM nerf (Teemo's ability haste), soften it (Cho'Gath's damage
received) or change abilities outright (Garen's W cooldown).

None of this is in Data Dragon or the CommunityDragon champion bins: Riot
applies it server side. The League of Legends Wiki is the maintained record:

    Module:ChampionData/data   per champion, an ["aram"] table of modifiers
    ARAM: Mayhem, "List of mode overrides"   the Mayhem layer (wikitext table)

Mayhem's effective modifier = the Mayhem override where one exists, else the
ARAM value. Ability changes are kept as the wiki's English text, attached to
the ability they name.

Writes data/internal/champion-mode-balance.json (export_public_catalog.py
publishes it). Validation failures exit non-zero and leave the previous file
in place, so an optional lane keeps the last good data.

Wiki content is CC BY-SA 3.0; pages showing it credit the wiki.

Usage:
    python scripts/scrape_mode_balance.py [--dry-run]
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from data_paths import INTERNAL_DATA_DIR
from safe_http import read_limited_response

WIKI_API = "https://wiki.leagueoflegends.com/en-us/api.php"
HEADERS = {"User-Agent": "wasfunlolBot/1.0 (https://github.com/jasonzoidclawd-rgb/wasfun.lol)"}
MODULE_TITLE = "Module:ChampionData/data"
MAYHEM_TITLE = "ARAM: Mayhem"
MAYHEM_SECTION_HEADING = "list of mode overrides"
OUT = INTERNAL_DATA_DIR / "champion-mode-balance.json"
CHAMPIONS = INTERNAL_DATA_DIR / "champions.json"

# Multipliers stored as 1.05 = +5%; ability haste is flat.
MULTIPLIER_KEYS = ("dmg_dealt", "dmg_taken", "healing", "shielding", "tenacity", "energyregen_mod", "total_as")
FLAT_KEYS = ("ability_haste",)
KEYS = MULTIPLIER_KEYS + FLAT_KEYS
NEUTRAL = {**{k: 1.0 for k in MULTIPLIER_KEYS}, **{k: 0.0 for k in FLAT_KEYS}}

# "Special modifiers" lines on the Mayhem page → module keys.
MAYHEM_LABELS = {
    "damage dealt": "dmg_dealt",
    "damage received": "dmg_taken",
    "damage taken": "dmg_taken",
    "healing done": "healing",
    "shielding done": "shielding",
    "tenacity": "tenacity",
    "ability haste": "ability_haste",
    "total attack speed": "total_as",
    "attack speed": "total_as",
    "energy regeneration": "energyregen_mod",
}

# Sanity bounds: anything outside is a parse error, not a balance change.
MULTIPLIER_RANGE = (0.5, 1.5)
FLAT_RANGE = (-60.0, 60.0)
MIN_ARAM_ROWS = 100
MIN_MAYHEM_ROWS = 10


# ---------------------------------------------------------------- fetching

def wiki_get(params: dict) -> dict:
    url = f"{WIKI_API}?{urlencode({**params, 'format': 'json', 'formatversion': 2})}"
    with urlopen(Request(url, headers=HEADERS), timeout=30) as resp:
        return json.loads(read_limited_response(resp, max_bytes=16 * 1024 * 1024))


def fetch_module() -> tuple[str, int | None]:
    data = wiki_get({
        "action": "query", "prop": "revisions", "rvprop": "content|ids",
        "rvslots": "main", "titles": MODULE_TITLE,
    })
    revision = data["query"]["pages"][0]["revisions"][0]
    return revision["slots"]["main"]["content"], revision.get("revid")


def fetch_mayhem_section() -> tuple[str, int | None]:
    sections = wiki_get({"action": "parse", "page": MAYHEM_TITLE, "prop": "sections"})["parse"]["sections"]
    index = next(
        (s["index"] for s in sections if MAYHEM_SECTION_HEADING in s["line"].lower()),
        None,
    )
    if index is None:
        raise ValueError(f"no '{MAYHEM_SECTION_HEADING}' section on {MAYHEM_TITLE}")
    parsed = wiki_get({"action": "parse", "page": MAYHEM_TITLE, "prop": "wikitext|revid", "section": index})["parse"]
    return parsed["wikitext"], parsed.get("revid")


# ---------------------------------------------------------------- parsing

CHAMPION_HEADER = re.compile(r'^  \["([^"]+)"\]\s*=\s*\{', re.M)
ARAM_BLOCK = re.compile(r'\["aram"\]\s*=\s*\{([^{}]*)\}')
LUA_NUMBER = re.compile(r'\["([a-z_]+)"\]\s*=\s*(-?\d+(?:\.\d+)?)')


def parse_module(lua: str) -> dict[str, dict]:
    """Wiki champion name → {"id", "apiname", "aram": {key: value}}."""
    headers = list(CHAMPION_HEADER.finditer(lua))
    rows: dict[str, dict] = {}
    for i, header in enumerate(headers):
        body = lua[header.end(): headers[i + 1].start() if i + 1 < len(headers) else len(lua)]
        id_match = re.search(r'\["id"\]\s*=\s*(\d+)', body)
        api_match = re.search(r'\["apiname"\]\s*=\s*"([^"]+)"', body)
        aram_match = ARAM_BLOCK.search(body)
        aram = {}
        if aram_match:
            aram = {k: float(v) for k, v in LUA_NUMBER.findall(aram_match.group(1)) if k in KEYS}
        rows[header.group(1)] = {
            "id": id_match.group(1) if id_match else None,
            "apiname": api_match.group(1) if api_match else None,
            "aram": aram,
        }
    return rows


def _split_params(inner: str) -> list[str]:
    """Split template params on top-level pipes."""
    params, depth, start = [], 0, 0
    for i, ch in enumerate(inner):
        if inner.startswith("{{", i) or inner.startswith("[[", i):
            depth += 1
        elif inner.startswith("}}", i) or inner.startswith("]]", i):
            depth -= 1
        elif ch == "|" and depth == 0:
            params.append(inner[start:i])
            start = i + 1
    params.append(inner[start:])
    return params


def _arith(expr: str) -> str:
    expr = expr.strip()
    if re.fullmatch(r"[\d.]+(\s*[*/]\s*[\d.]+)+", expr):
        a, *rest = re.split(r"\s*([*/])\s*", expr)
        value = float(a)
        for op, operand in zip(rest[::2], rest[1::2]):
            value = value * float(operand) if op == "*" else value / float(operand)
        return f"{value:g}"
    return expr


def _range(text: str) -> str:
    """'25 to 35' → '25–35'; '40 to 220 4' (rank count) → '40–220'; arithmetic evaluated."""
    m = re.fullmatch(r"\s*(.+?)\s+to\s+(.+?)(?:\s+(?:for\s+)?\d+)?\s*", text)
    if m:
        return f"{_arith(m.group(1))}–{_arith(m.group(2))}"
    return _arith(text)


def _template(name: str, params: list[str]) -> str:
    name = name.strip().lower()
    positional = [p for p in params if not re.match(r"^\s*[a-z_]+\s*=", p)]
    named = dict(
        (k.strip(), v) for k, v in (p.split("=", 1) for p in params if re.match(r"^\s*[a-z_]+\s*=", p))
    )
    first = positional[0].strip() if positional else ""
    if name == "bug":
        return ""
    if name in {"sbc", "fd"}:
        return first
    if name == "g":
        return f"{first} gold"
    if name == "rd":
        return " / ".join(p.strip() for p in positional[:2])
    if name == "pplevel":
        return named.get("formula", first).strip()
    if name in {"ap", "pp"}:
        key = named.get("key", "").strip()
        return _range(first) + (key if key and key != "x" else "")
    if name in {"as", "sti", "tip"}:
        return (positional[1] if name in {"sti", "tip"} and len(positional) > 1 else first).strip()
    if name in {"ci", "ii", "ri", "si", "ai", "cai"}:
        return first
    if name == "aug":
        return positional[1].strip() if len(positional) > 1 else first
    return positional[-1].strip() if positional else ""


def expand_wikitext(text: str) -> str:
    """Render the wiki's inline templates and links to plain text."""
    for _ in range(8):  # innermost-first until stable
        new = re.sub(
            r"\{\{([^{}|]+)((?:\|[^{}]*)?)\}\}",
            lambda m: _template(m.group(1), _split_params(m.group(2)[1:]) if m.group(2) else []),
            text,
        )
        if new == text:
            break
        text = new
    text = re.sub(r"\[\[(?:[^|\]]*\|)?([^\]]*)\]\]", r"\1", text)
    text = re.sub(r"'''?|<[^>]+>", "", text)
    return re.sub(r"\s+", " ", text).strip()


AI_HEADER = re.compile(r"^\{\{ai\|([^|}]+)\|[^}]*\}\}\s*$")
MODIFIER_LINE = re.compile(
    r"^(?P<label>[A-Za-z ]+?) changed to (?P<to>[+-]?\d+(?:\.\d+)?)%? from (?P<from>[+-]?\d+(?:\.\d+)?)%?\.?$",
    re.I,
)


def _modifier_value(key: str, percent: float) -> float:
    return round(percent if key in FLAT_KEYS else 1 + percent / 100, 4)


def parse_mayhem_table(wikitext: str) -> dict[str, dict]:
    """Wiki champion name → {"overrides": {key: value}, "abilities": [...]}."""
    start = wikitext.find("Champions=")
    end = wikitext.find("|}", start)
    if start < 0 or end < 0:
        raise ValueError("Mayhem champion table not found")
    table = wikitext[start:end]
    rows: dict[str, dict] = {}
    for raw_row in re.split(r"\n\|-\s*\n", table)[1:]:
        cells = re.split(r"^\|\s?", raw_row, flags=re.M)
        cells = [c for c in cells if c is not None]
        champion_cell = next((c for c in cells if c.strip().startswith("{{ci|")), None)
        if not champion_cell:
            continue
        name = re.match(r"\{\{ci\|([^}|]+)", champion_cell.strip()).group(1).strip()
        after = cells[cells.index(champion_cell) + 1:]
        general = after[0] if after else ""
        ability_cells = after[1:]
        overrides: dict[str, float] = {}
        for line in general.splitlines():
            line = line.strip().lstrip("*").strip()
            m = MODIFIER_LINE.match(line)
            if not m:
                continue
            key = MAYHEM_LABELS.get(m.group("label").strip().lower())
            if key:
                overrides[key] = _modifier_value(key, float(m.group("to")))
        abilities: list[dict] = []
        current: dict | None = None
        for line in "\n".join(ability_cells).splitlines():
            line = line.strip()
            if not line:
                continue
            header = AI_HEADER.match(line)
            if header or line == "General":
                current = {"ref": header.group(1).strip() if header else "General", "changes": []}
                abilities.append(current)
            elif line.startswith("*") and current is not None:
                depth = len(line) - len(line.lstrip("*"))
                text = expand_wikitext(line.lstrip("*").strip())
                if text:
                    current["changes"].append({"text": text, "depth": depth})
        rows[name] = {
            "overrides": overrides,
            "abilities": [a for a in abilities if a["changes"]],
        }
    return rows


def build_balance(module_rows: dict[str, dict], mayhem_rows: dict[str, dict], champions: list[dict]) -> dict:
    by_id = {str(c.get("id")): c["slug"] for c in champions if c.get("id")}
    out: dict[str, dict] = {}
    unmatched: list[str] = []
    for name, row in module_rows.items():
        slug = by_id.get(str(row.get("id")))
        if not slug:
            if row.get("aram"):
                unmatched.append(name)
            continue
        if slug in out:  # sub-forms such as "Kled & Skaarl" share an id
            continue
        out[slug] = {"aram": row["aram"], "mayhem": dict(row["aram"]), "overridden": [], "abilities": []}
    for name, row in mayhem_rows.items():
        module = module_rows.get(name)
        slug = by_id.get(str(module.get("id"))) if module else None
        if not slug:
            unmatched.append(f"mayhem:{name}")
            continue
        entry = out.setdefault(slug, {"aram": {}, "mayhem": {}, "overridden": [], "abilities": []})
        entry["mayhem"].update(row["overrides"])
        entry["overridden"] = sorted(row["overrides"])
        entry["abilities"] = row["abilities"]
    for entry in out.values():
        # Neutral ARAM keys carry no information; overridden keys stay so the
        # page can say "cancelled in Mayhem".
        entry["aram"] = {k: v for k, v in entry["aram"].items() if v != NEUTRAL[k]}
        entry["mayhem"] = {
            k: v for k, v in entry["mayhem"].items() if v != NEUTRAL[k] or k in entry["overridden"]
        }
    out = {slug: e for slug, e in sorted(out.items()) if e["aram"] or e["mayhem"] or e["abilities"]}
    return {"champions": out, "unmatched": sorted(unmatched)}


def validate(result: dict) -> list[str]:
    problems: list[str] = []
    champions = result["champions"]
    aram_rows = sum(1 for e in champions.values() if e["aram"])
    mayhem_rows = sum(1 for e in champions.values() if e["overridden"] or e["abilities"])
    if aram_rows < MIN_ARAM_ROWS:
        problems.append(f"only {aram_rows} champions carry ARAM modifiers (expected ≥ {MIN_ARAM_ROWS})")
    if mayhem_rows < MIN_MAYHEM_ROWS:
        problems.append(f"only {mayhem_rows} champions carry Mayhem overrides (expected ≥ {MIN_MAYHEM_ROWS})")
    for slug, entry in champions.items():
        for layer in ("aram", "mayhem"):
            for key, value in entry[layer].items():
                low, high = FLAT_RANGE if key in FLAT_KEYS else MULTIPLIER_RANGE
                if not low <= value <= high:
                    problems.append(f"{slug}.{layer}.{key} = {value} outside [{low}, {high}]")
    return problems


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    lua, module_rev = fetch_module()
    wikitext, mayhem_rev = fetch_mayhem_section()
    champions = json.loads(CHAMPIONS.read_text("utf-8"))["champions"]
    result = build_balance(parse_module(lua), parse_mayhem_table(wikitext), champions)

    problems = validate(result)
    if result["unmatched"]:
        print(f"  ⚠ unmatched wiki rows: {result['unmatched']}")
    if problems:
        for p in problems:
            print(f"  ✗ {p}", file=sys.stderr)
        return 1

    payload = {
        "schema": 1,
        "fetched_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "source": {
            "name": "League of Legends Wiki",
            "license": "CC BY-SA 3.0",
            "aram": {"title": MODULE_TITLE, "revision": module_rev},
            "mayhem": {"title": MAYHEM_TITLE, "section": "List of mode overrides", "revision": mayhem_rev},
        },
        "champions": result["champions"],
    }
    aram_rows = sum(1 for e in result["champions"].values() if e["aram"])
    mayhem_rows = sum(1 for e in result["champions"].values() if e["overridden"] or e["abilities"])
    print(f"Mode balance: {aram_rows} champions with ARAM modifiers, {mayhem_rows} with Mayhem overrides")
    if not args.dry_run:
        OUT.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"Wrote {OUT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
