"""
wasfun.lol — Tencent's LoL China hero list (names and search keywords)
======================================================================
https://game.gtimg.cn/images/lol/act/img/js/heroList/hero_list.js is the hero
list behind Tencent's official LoL China site. It is the only first-party
source for two things the entity/alias matrix needs:

- the hero name mainland players say. Like Data Dragon zh_CN, the file puts the
  epithet in `name` (疾风剑豪) and the hero name in `title` (亚索), so our
  zh-CN pages never carried 亚索;
- `keywords`, Tencent's own search terms for each hero: nicknames (快乐风男
  style), old epithets and pinyin shorthands (ys, jfjh).

Writes data/internal/tencent-hero-list.json:
    { fetchedAt, version, fileTime, heroes: [{heroId, alias, name, title, keywords[]}] }

Optional lane: on any failure the previous file stays and the run continues;
build_entity_aliases.py then works from that copy (or without Tencent rows).
"""

from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from urllib.request import Request, urlopen

from data_paths import INTERNAL_DATA_DIR

URL = "https://game.gtimg.cn/images/lol/act/img/js/heroList/hero_list.js"
HEADERS = {"User-Agent": "wasfunlol/1.0 (data pipeline)"}
OUT_PATH = INTERNAL_DATA_DIR / "tencent-hero-list.json"
MIN_HEROES = 150


def normalize(raw: dict, fetched_at: str) -> dict:
    """The fields the alias matrix reads; keywords split, trimmed and de-duplicated in order."""
    heroes = []
    for hero in raw.get("hero", []):
        hero_id = str(hero.get("heroId") or "").strip()
        if not hero_id:
            continue
        keywords: list[str] = []
        for keyword in str(hero.get("keywords") or "").split(","):
            keyword = keyword.strip()
            if keyword and keyword not in keywords:
                keywords.append(keyword)
        heroes.append({
            "heroId": hero_id,
            "alias": str(hero.get("alias") or "").strip(),
            "name": str(hero.get("name") or "").strip(),
            "title": str(hero.get("title") or "").strip(),
            "keywords": keywords,
        })
    if len(heroes) < MIN_HEROES:
        raise ValueError(f"hero list has {len(heroes)} heroes, expected at least {MIN_HEROES}")
    return {
        "fetchedAt": fetched_at,
        "source": URL,
        "version": raw.get("version"),
        "fileTime": raw.get("fileTime"),
        "heroes": heroes,
    }


def main() -> int:
    with urlopen(Request(URL, headers=HEADERS), timeout=60) as resp:
        raw = json.loads(resp.read().decode("utf-8"))
    payload = normalize(raw, datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"))
    OUT_PATH.write_text(json.dumps(payload, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"  tencent-hero-list.json: {len(payload['heroes'])} heroes (version {payload['version']})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
