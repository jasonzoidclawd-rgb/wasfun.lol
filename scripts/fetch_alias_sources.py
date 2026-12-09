"""
wasfun.lol — first-party name sources for the entity/alias matrix
=================================================================
Three files that build_entity_aliases.py turns into aliases for items and
augments (the champion counterpart is fetch_tencent_hero_list.py):

- data/internal/tencent-item-list.json, from Tencent's item list
  (game.gtimg.cn …/items/items.js): each item's name on the LoL China client
  and Tencent's own search keywords (金身 for Zhonya's Hourglass, 羊刀 for
  Guinsoo's Rageblade, pinyin shorthands).
- data/internal/tencent-augment-list.json, from the augment list behind
  Tencent's 101 data site (…/kiwi/kiwi_augments.json, ARAM Mayhem = KIWI):
  each augment's Chinese name on the Tencent client.
- data/internal/regional-names.json: Riot's names in a second regional client
  of a site language. Our Spanish pages use Latin-American Spanish (es_MX);
  Spain's client (es_ES) names most items and augments differently
  (Filo del Infinito / Filo infinito), and Spanish players search both.

Each source is fetched independently. A source that fails, or returns fewer
rows than its floor, keeps its previous file, so a partial outage never
removes aliases. Optional lane in update-data.sh.

Usage:
    python3 scripts/fetch_alias_sources.py [--out-dir DIR]
"""

from __future__ import annotations

import argparse
import html
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable
from urllib.request import Request

from safe_http import read_url_with_retries

from data_paths import INTERNAL_DATA_DIR
from augment_name_id_renames import canonical_augment_name_id

HEADERS = {"User-Agent": "wasfunlol/1.0 (data pipeline)"}
TENCENT_ITEMS_URL = "https://game.gtimg.cn/images/lol/act/img/js/items/items.js"
TENCENT_AUGMENTS_URL = "https://game.gtimg.cn/images/lol/act/img/js/kiwi/kiwi_augments.json"
DDRAGON = "https://ddragon.leagueoflegends.com"
CDRAGON_AUGMENTS = "https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/{locale}/v1/cherry-augments.json"

# Site language → the other regional client whose names its players also use:
# (Data Dragon locale, CommunityDragon locale).
REGIONAL_CLIENTS = {"es": ("es_ES", "es_es")}

MIN_TENCENT_ITEMS = 300
MIN_TENCENT_AUGMENTS = 100
MIN_REGIONAL_ITEMS = 300
MIN_REGIONAL_AUGMENTS = 200

_TAG_RE = re.compile(r"<[^>]+>")
_WS_RE = re.compile(r"\s+")

FetchJson = Callable[[str], Any]


def fetch_json(url: str) -> Any:
    return json.loads(read_url_with_retries(Request(url, headers=HEADERS), timeout=60).decode("utf-8"))


def clean_name(text: Any) -> str:
    """A display name without Riot's inline markup (<rarityLegendary>…) or stray spaces."""
    text = _TAG_RE.sub(" ", html.unescape(str(text or "")))
    return _WS_RE.sub(" ", text).strip()


def split_keywords(raw: Any) -> list[str]:
    out: list[str] = []
    for keyword in str(raw or "").split(","):
        keyword = keyword.strip()
        if keyword and keyword not in out:
            out.append(keyword)
    return out


def normalize_tencent_items(raw: dict, fetched_at: str) -> dict:
    items = []
    for item in raw.get("items", []):
        item_id = str(item.get("itemId") or "").strip()
        name = clean_name(item.get("name"))
        if not item_id or not name:
            continue
        # A few rows carry the id itself as a keyword (771011): not a name.
        keywords = [k for k in split_keywords(item.get("keywords")) if not k.isdigit()]
        items.append({"itemId": item_id, "name": name, "keywords": keywords})
    if len(items) < MIN_TENCENT_ITEMS:
        raise ValueError(f"Tencent item list has {len(items)} items, expected at least {MIN_TENCENT_ITEMS}")
    return {"fetchedAt": fetched_at, "source": TENCENT_ITEMS_URL, "version": raw.get("version"),
            "fileTime": raw.get("fileTime"), "items": items}


def normalize_tencent_augments(raw: list, fetched_at: str) -> dict:
    augments = []
    for row in raw if isinstance(raw, list) else []:
        augment_id = str(row.get("name_en") or "").strip()
        name = clean_name(row.get("name_cn"))
        if augment_id and name:
            augments.append({"augmentId": augment_id, "name": name, "mode": str(row.get("mode") or "")})
    if len(augments) < MIN_TENCENT_AUGMENTS:
        raise ValueError(f"Tencent augment list has {len(augments)} rows, expected at least {MIN_TENCENT_AUGMENTS}")
    return {"fetchedAt": fetched_at, "source": TENCENT_AUGMENTS_URL, "augments": augments}


def regional_names(fetch: FetchJson, fetched_at: str) -> dict:
    version = fetch(f"{DDRAGON}/api/versions.json")[0]
    locales: dict[str, dict] = {}
    for code, (ddragon_locale, cdragon_locale) in REGIONAL_CLIENTS.items():
        items = fetch(f"{DDRAGON}/cdn/{version}/data/{ddragon_locale}/item.json").get("data", {})
        champions = fetch(f"{DDRAGON}/cdn/{version}/data/{ddragon_locale}/champion.json").get("data", {})
        augments = fetch(CDRAGON_AUGMENTS.format(locale=cdragon_locale))
        entry = {
            "riotLocale": ddragon_locale,
            "champions": {str(c["key"]): clean_name(c.get("name")) for c in champions.values() if c.get("key")},
            "items": {str(k): clean_name(v.get("name")) for k, v in items.items() if clean_name(v.get("name"))},
            "augments": {canonical_augment_name_id(str(a["augmentNameId"])): clean_name(a.get("nameTRA"))
                         for a in augments if a.get("augmentNameId") and clean_name(a.get("nameTRA"))},
        }
        if len(entry["items"]) < MIN_REGIONAL_ITEMS or len(entry["augments"]) < MIN_REGIONAL_AUGMENTS:
            raise ValueError(f"{ddragon_locale}: {len(entry['items'])} items, {len(entry['augments'])} augments")
        locales[code] = entry
    return {"fetchedAt": fetched_at, "ddragonVersion": version,
            "sources": [DDRAGON, CDRAGON_AUGMENTS.split("{")[0]], "locales": locales}


def write(path: Path, payload: dict) -> None:
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[1])
    parser.add_argument("--out-dir", type=Path, default=INTERNAL_DATA_DIR)
    args = parser.parse_args(argv)
    now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    jobs = [
        ("tencent-item-list.json", lambda: normalize_tencent_items(fetch_json(TENCENT_ITEMS_URL), now),
         lambda p: f"{len(p['items'])} items (version {p['version']})"),
        ("tencent-augment-list.json", lambda: normalize_tencent_augments(fetch_json(TENCENT_AUGMENTS_URL), now),
         lambda p: f"{len(p['augments'])} augments"),
        ("regional-names.json", lambda: regional_names(fetch_json, now),
         lambda p: ", ".join(f"{c}: {len(v['items'])} items, {len(v['augments'])} augments" for c, v in p["locales"].items())),
    ]
    failed = 0
    for filename, build, describe in jobs:
        try:
            payload = build()
        except Exception as exc:  # keep the previous file; the next run asks again
            failed += 1
            print(f"  {filename}: not refreshed ({exc}); keeping the previous file", file=sys.stderr)
            continue
        write(args.out_dir / filename, payload)
        print(f"  {filename}: {describe(payload)}")
    return 1 if failed == len(jobs) else 0


if __name__ == "__main__":
    sys.exit(main())
