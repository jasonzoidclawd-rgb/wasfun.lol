"""A champion's ARAMKit builds as the build feed's `items` sections.

The site's Pick screen (buy orders ranked by win rate, boots graded as a set) and
the item popularity rings read `champions[slug].items` in the shape the
arammayhem scrape wrote: `{section: [{items: [{sourceSlug, name}], pickRate,
winRate, games}]}` with pickRate in percent of the champion's games. This module
fills those sections from ARAMKit's own numbers (aramkit_normalize._builds):

- core: every buy order of three items (a core's routes), its games and win rate;
- boots: the boots in the provider's list of finished items;
- starting: the starting item sets, summed over the buy orders (a game has one
  buy order, so the sums never count a game twice).

pickRate is the row's games over the champion's games. An item id our catalog
does not hold is reported and its rows are left out, never named by guess.
"""
from __future__ import annotations

import json
import re
from pathlib import Path

from data_paths import INTERNAL_DATA_DIR

NO_BOOTS = "0"


def load_item_catalog(path: Path = INTERNAL_DATA_DIR / "items.json") -> dict[str, dict]:
    """item id → {name, boots}; the first row of an id wins."""
    doc = json.loads(path.read_text(encoding="utf-8"))
    out: dict[str, dict] = {}
    for it in [*doc.get("items", []), *doc.get("mayhemExclusive", [])]:
        if it.get("id") is None or str(it["id"]) in out:
            continue
        out[str(it["id"])] = {"name": it["name"], "boots": "Boots" in (it.get("categories") or [])}
    return out


def _slug(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", name.lower().replace("'", "")).strip("_")


def _pct(games: int, total: int) -> float:
    return round(games * 100 / total, 2)


def item_sections(builds: dict, champion_games: int | None, catalog: dict[str, dict], unknown: set[str]) -> dict:
    if not builds or not champion_games:
        return {}

    def named(ids: list[str]) -> list[dict] | None:
        missing = [i for i in ids if i not in catalog]
        if missing:
            unknown.update(missing)
            return None
        return [{"sourceSlug": _slug(catalog[i]["name"]), "name": catalog[i]["name"]} for i in ids]

    def rows(groups: dict[tuple, list[int | float]]) -> list[dict]:
        out = []
        for ids, (games, won) in groups.items():
            items = named(list(ids))
            if items:
                out.append({"items": items, "pickRate": _pct(games, champion_games),
                            "winRate": round(won * 100 / games, 2), "games": games})
        return sorted(out, key=lambda r: -r["games"])

    def add(groups: dict, key: tuple, games: int, win_rate: float) -> None:
        g = groups.setdefault(key, [0, 0.0])
        g[0] += games
        g[1] += games * win_rate / 100

    core: dict[tuple, list] = {}
    starting: dict[tuple, list] = {}
    for family in builds.get("families", []):
        for c in family.get("cores", []):
            for route in c.get("routes", []):
                add(core, tuple(route["order"]), route["games"], route["winRate"])
                for s in route.get("starters", []):
                    add(starting, tuple(s["items"]), s["games"], s["winRate"])
    boots = {(r["item"],): [r["games"], r["games"] * r["winRate"] / 100]
             for r in builds.get("items", []) if r["item"] != NO_BOOTS and catalog.get(r["item"], {}).get("boots")}
    return {k: v for k, v in (("starting", rows(starting)), ("boots", rows(boots)), ("core", rows(core))) if v}
