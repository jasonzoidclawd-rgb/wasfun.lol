"""
wasfun.lol — the entity/alias matrix: every name a player might search for
=========================================================================
Players search a champion, augment or item by more than Riot's name in their
language: a short form ("TF"), a nickname ("快乐风男"), the name another
region's client uses ("亞索" on the TW server, "犽宿" on the CN one) or the
English name. This step builds, for each of the site's languages, one file
listing those aliases per entity:

    public/data/aliases/<locale>.json
      { "locale", "champions": {slug: [alias]}, "augments": {slug: [alias]},
        "items": {id: [alias]} }
      alias = { "alias", "kind", "source", "show" }

Three kinds of input, each alias keeping where it came from (`source`):

1. Riot names (derived, never hand-written): the English name on every other
   language; on the two Chinese sites the other region's official name
   converted to this site's script; on Spanish pages Spain's client names
   (data/internal/regional-names.json, from fetch_alias_sources.py).
2. Tencent's LoL China data: the hero list (tencent-hero-list.json, from
   fetch_tencent_hero_list.py) gives the hero name players say (亚索, where
   Data Dragon's zh_CN name is the title 疾风剑豪) and Tencent's own search
   keywords; the item list (tencent-item-list.json) gives item keywords (金身);
   the augment list and patch notes give the client's augment names.
3. Curated rows in data/aliases/<locale>.json. English short forms ("TF")
   also apply to every other language: shown where the client uses English
   champion names (SHARES_ENGLISH_SHORT_FORMS), search-only elsewhere. Each
   row needs a source: a URL where the alias is seen in use, "tencent:…",
   "riot:…" or "owner:<date>".
   A row whose source is "draft" is used by site search only (`show: false`)
   and never shown or published to search engines until someone verifies it.

`show` aliases appear on the page ("Also called …"), in JSON-LD alternateName
and in meta descriptions; every alias feeds the site's search boxes.
"""

from __future__ import annotations

import json
import re
import sys
import unicodedata
from pathlib import Path
from typing import Callable

from data_paths import INTERNAL_DATA_DIR, ROOT
from locale_registry import LOCALES

PUBLIC_DIR = ROOT / "public" / "data"
CURATED_DIR = ROOT / "data" / "aliases"
OUT_DIR = PUBLIC_DIR / "aliases"
TENCENT_PATH = INTERNAL_DATA_DIR / "tencent-hero-list.json"
TENCENT_AUGMENTS_PATH = INTERNAL_DATA_DIR / "augment-tencent-feed.json"
TENCENT_ITEM_LIST_PATH = INTERNAL_DATA_DIR / "tencent-item-list.json"
TENCENT_AUGMENT_LIST_PATH = INTERNAL_DATA_DIR / "tencent-augment-list.json"
REGIONAL_NAMES_PATH = INTERNAL_DATA_DIR / "regional-names.json"

ENTITY_KINDS = ("champions", "augments", "items")
ALIAS_KINDS = ("hero-name", "nickname", "abbrev", "cross-region", "english")
SOURCE_RE = re.compile(r"^(https?://\S+|tencent:\S.*|riot:\S.*|owner:\d{4}-\d{2}-\d{2}.*|draft)$")
CJK_RE = re.compile(r"[\u3400-\u9fff]")
PURE_CJK_RE = re.compile(r"^[\u3400-\u9fff\u00b7]+$")
MAX_ALIAS_LENGTH = 40
# Languages whose clients use the English champion names: their players use
# the English short forms too ("TF", "J4"), so data/aliases/en.json's short
# forms show there. Elsewhere they still answer a search, never shown.
SHARES_ENGLISH_SHORT_FORMS = frozenset({"es", "pt-BR", "de", "fr", "pl", "tr", "vi"})

Convert = Callable[[str], str]
# Letters without a combining mark to strip; same table as LETTER_FOLDS in entity-aliases.ts.
LETTER_FOLDS = {"ł": "l", "đ": "d", "ø": "o", "ß": "ss", "æ": "ae", "œ": "oe", "ı": "i"}


def fold(text: str) -> str:
    """Comparison key, as site search compares (searchKey in entity-aliases.ts):
    case, width, spacing, name punctuation, Latin accents and katakana vs
    hiragana never make two aliases different."""
    # lower(), not casefold(): JavaScript's toLowerCase() is what the site uses.
    text = unicodedata.normalize("NFD", unicodedata.normalize("NFKC", text).lower())
    text = unicodedata.normalize("NFC", re.sub("[\u0300-\u036f]", "", text))
    text = re.sub("[łđøßæœı]", lambda m: LETTER_FOLDS[m.group()], text)
    text = re.sub(r"[\s·・'’.\-:：&,!()]+", "", text)
    return re.sub("[\u30a1-\u30f6]", lambda m: chr(ord(m.group()) - 0x60), text)


def _converter(config: str) -> Convert:
    try:
        from opencc import OpenCC  # opencc-python-reimplemented
    except ImportError as exc:  # pragma: no cover - surfaced as a step failure
        raise SystemExit("build_entity_aliases needs `pip install opencc-python-reimplemented`") from exc
    return OpenCC(config).convert


def name_field(code: str) -> str:
    row = next(r for r in LOCALES if r["code"] == code)
    return f"name_{row['suffix']}" if row["suffix"] else "name"


def entity_rows(champions: list[dict], augments: list[dict], items: dict) -> dict[str, dict[str, dict]]:
    """Entity kind → key → record. Items are keyed by id, Mayhem-only items by slug (their page URLs)."""
    rows: dict[str, dict[str, dict]] = {
        "champions": {c["slug"]: c for c in champions if c.get("slug") and c.get("name")},
        "augments": {a["slug"]: a for a in augments if a.get("slug") and a.get("name")},
        "items": {},
    }
    for item in items.get("items", []):
        if item.get("id") is not None and item.get("name"):
            rows["items"][str(item["id"])] = item
    for item in items.get("mayhemExclusive", []):
        if item.get("slug") and item.get("name"):
            rows["items"][item["slug"]] = item
    return rows


def tencent_by_hero_id(tencent: dict | None) -> dict[str, dict]:
    if not tencent:
        return {}
    return {str(h["heroId"]): {**h, "source": "tencent:hero_list"}
            for h in tencent.get("heroes", []) if h.get("heroId") is not None}


def tencent_augment_names(feed: dict | None, augment_list: dict | None = None) -> dict[str, list[dict]]:
    """Augment names on Tencent's client (kiwi_augments.json) and the short
    names its patch notes use (作弊 for 作弊：我能回城！)."""
    out: dict[str, list[dict]] = {}
    for row in (augment_list or {}).get("augments") or []:
        if row.get("augmentId") and row.get("name"):
            out.setdefault(row["augmentId"], []).append({"names": [row["name"]], "source": "tencent:kiwi_augments"})
    for augment_id, row in ((feed or {}).get("augments") or {}).items():
        names = [n for n in row.get("matchedNames") or [] if isinstance(n, str) and n.strip()]
        if names:
            out.setdefault(augment_id, []).append({"keywords": names, "source": "tencent:patch notes"})
    return out


def tencent_item_names(item_list: dict | None) -> dict[str, dict]:
    """Item names on Tencent's client plus Tencent's search keywords (金身, 羊刀, pinyin)."""
    return {str(row["itemId"]): {"names": [row["name"]], "keywords": row.get("keywords", []), "source": "tencent:items"}
            for row in (item_list or {}).get("items") or [] if row.get("itemId") and row.get("name")}


def regional_lookup(regional: dict | None, code: str) -> dict | None:
    """Riot's names in the other regional client of this language (es → es_ES), by entity kind."""
    return ((regional or {}).get("locales") or {}).get(code)


def tencent_lookup_key(kind: str, record: dict) -> str | None:
    """How Tencent's data names an entity: champion id, augment id, item id."""
    if kind == "champions":
        return str(record.get("id"))
    if kind == "augments":
        return record.get("augmentId")
    return str(record["id"]) if record.get("id") is not None else None


def _derived(code: str, kind: str, record: dict, tencent_entry: dict | list | None,
             s2t: Convert, t2s: Convert, regional: dict | None = None) -> list[dict]:
    """Aliases that follow from Riot's and Tencent's own names; nothing invented."""
    out: list[dict] = []
    entries = tencent_entry if isinstance(tencent_entry, list) else [tencent_entry] if tencent_entry else []
    for tencent_entry in entries if code in ("zh-TW", "zh-CN") else []:
        source = tencent_entry["source"]
        converted = " (s2t)" if code == "zh-TW" else ""
        # Tencent's client, like Data Dragon zh_CN, shows a champion's title
        # as the name; `title` holds the hero name players actually say (亚索).
        hero = (tencent_entry.get("title") or "").strip() if kind == "champions" else ""
        if hero:
            text = s2t(hero) if code == "zh-TW" else hero
            out.append({"alias": text, "kind": "hero-name", "source": f"{source} title{converted}"})
        # The name on Tencent's client is mainland China's official name, so
        # it sits with the other region's names, out of the title slot.
        for name in tencent_entry.get("names", []):
            text = s2t(name) if code == "zh-TW" else name
            out.append({"alias": text, "kind": "cross-region", "source": f"{source} name{converted}"})
        for keyword in tencent_entry.get("keywords", []):
            # Keywords mix the hero's names, nicknames and pinyin shorthands
            # (ys, jfjh). Only whole Chinese names of two or more characters
            # read as names on a page; the rest (single characters, pinyin,
            # "娃wa") still help someone typing them into the site search.
            readable = bool(PURE_CJK_RE.match(keyword)) and len(keyword) >= 2
            text = s2t(keyword) if code == "zh-TW" and CJK_RE.search(keyword) else keyword
            out.append({"alias": text, "kind": "nickname", "show": readable,
                        "source": f"{source} keywords{converted}"})
    key = tencent_lookup_key(kind, record)
    regional_name = ((regional or {}).get(kind) or {}).get(key or "")
    if regional_name:
        out.append({"alias": regional_name, "kind": "cross-region", "source": f"riot:{regional['riotLocale']} name"})
    if code == "zh-TW" and record.get("name_zh_CN"):
        out.append({"alias": s2t(record["name_zh_CN"]), "kind": "cross-region", "source": "riot:name_zh_CN (s2t)"})
    if code == "zh-CN" and record.get("name_zh_TW"):
        out.append({"alias": t2s(record["name_zh_TW"]), "kind": "cross-region", "source": "riot:name_zh_TW (t2s)"})
    if code != "en":
        out.append({"alias": record["name"], "kind": "english", "source": "riot:name"})
    return out


def validate_curated(code: str, curated: dict) -> list[str]:
    """Problems in one data/aliases/<locale>.json; empty when it is usable."""
    problems: list[str] = []
    for kind in ENTITY_KINDS:
        for key, aliases in (curated.get(kind) or {}).items():
            for row in aliases:
                where = f"{code} {kind}.{key}"
                alias = row.get("alias")
                if not isinstance(alias, str) or not alias.strip():
                    problems.append(f"{where}: empty alias")
                    continue
                if len(alias) > MAX_ALIAS_LENGTH:
                    problems.append(f"{where}: alias {alias!r} is longer than {MAX_ALIAS_LENGTH}")
                if row.get("kind") not in ALIAS_KINDS:
                    problems.append(f"{where}: {alias!r} has kind {row.get('kind')!r}")
                if "show" in row and not isinstance(row["show"], bool):
                    problems.append(f"{where}: {alias!r} has a non-boolean show")
                if not SOURCE_RE.match(str(row.get("source") or "")):
                    problems.append(f"{where}: {alias!r} needs a source (URL, tencent:, riot:, owner:<date> or draft)")
    return problems


def shows(row: dict) -> bool:
    """A sourced row shows unless it says `"show": false` (a misspelling, a
    name for several champions, a nickname too rude for the page)."""
    return row.get("source") != "draft" and row.get("show", True) is not False


def curated_rows(curated_kind: dict, key: str, record: dict, kind: str) -> list[dict]:
    """Rows for one entity. An item may also be keyed by its English name,
    which covers every item id sharing it (the Mayhem and Arena variants)."""
    rows = list(curated_kind.get(key, []))
    if kind == "items" and record["name"] != key:
        rows += curated_kind.get(record["name"], [])
    return rows


def build_locale(code: str, rows: dict[str, dict[str, dict]], curated: dict,
                 tencent: dict[str, dict[str, dict]], s2t: Convert, t2s: Convert,
                 english: dict | None = None, regional: dict | None = None) -> dict:
    field = name_field(code)
    out: dict = {"locale": code}
    for kind in ENTITY_KINDS:
        by_key: dict[str, list[dict]] = {}
        curated_kind = curated.get(kind) or {}
        english_kind = (english or {}).get(kind) or {} if code != "en" else {}
        # Item names are translated in every client, so only champion short forms carry over.
        english_shows = code in SHARES_ENGLISH_SHORT_FORMS and kind == "champions"
        for key, record in rows[kind].items():
            official = record.get(field) or record["name"]
            seen = {fold(official)}
            aliases: list[dict] = []
            by_fold: dict[str, dict] = {}
            tencent_entry = (tencent.get(kind) or {}).get(tencent_lookup_key(kind, record) or "")
            candidates = [
                *({**row, "show": shows(row)} for row in curated_rows(curated_kind, key, record, kind)),
                *({**row, "show": english_shows and shows(row)}
                  for row in curated_rows(english_kind, key, record, kind) if row.get("kind") in ("abbrev", "nickname")),
                *({"show": True, **row} for row in _derived(code, kind, record, tencent_entry, s2t, t2s, regional_lookup(regional, code))),
            ]
            for row in candidates:
                text = unicodedata.normalize("NFKC", row["alias"]).strip()
                if len(fold(text)) < 2 or len(text) > MAX_ALIAS_LENGTH:
                    continue
                if fold(text) in seen:
                    # The same name from a second source: shown if either source shows it.
                    if row["show"] and fold(text) in by_fold:
                        by_fold[fold(text)]["show"] = True
                    continue
                seen.add(fold(text))
                entry = {"alias": text, "kind": row["kind"], "source": row["source"], "show": row["show"]}
                by_fold[fold(text)] = entry
                aliases.append(entry)
            if aliases:
                by_key[key] = aliases
        out[kind] = dict(sorted(by_key.items()))
    return out


def load_json(path: Path) -> dict | list | None:
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else None


def build_all(public_dir: Path = PUBLIC_DIR, curated_dir: Path = CURATED_DIR,
              tencent_path: Path = TENCENT_PATH,
              tencent_augments_path: Path = TENCENT_AUGMENTS_PATH) -> dict[str, dict]:
    champions = (load_json(public_dir / "champions.json") or {}).get("champions", [])
    augments = (load_json(public_dir / "augments.json") or {}).get("augments", [])
    items = load_json(public_dir / "items.json") or {}
    rows = entity_rows(champions, augments, items)
    internal = tencent_path.parent  # the other first-party name files sit beside the hero list
    tencent = {"champions": tencent_by_hero_id(load_json(tencent_path)),
               "augments": tencent_augment_names(load_json(tencent_augments_path),
                                                 load_json(internal / TENCENT_AUGMENT_LIST_PATH.name)),
               "items": tencent_item_names(load_json(internal / TENCENT_ITEM_LIST_PATH.name))}
    regional = load_json(internal / REGIONAL_NAMES_PATH.name)
    s2t, t2s = _converter("s2t"), _converter("t2s")
    problems: list[str] = []
    result: dict[str, dict] = {}
    english = load_json(curated_dir / "en.json") or {}
    for row in LOCALES:
        code = row["code"]
        curated = load_json(curated_dir / f"{code}.json") or {}
        problems += validate_curated(code, curated)
        item_names = {r["name"] for r in rows["items"].values()}
        for kind in ENTITY_KINDS:
            for key in (curated.get(kind) or {}):
                if key not in rows[kind] and not (kind == "items" and key in item_names):
                    problems.append(f"{code} {kind}.{key}: no such {kind[:-1]} in the public catalog")
        result[code] = build_locale(code, rows, curated, tencent, s2t, t2s, english, regional)
    if problems:
        raise SystemExit("data/aliases has problems:\n  " + "\n  ".join(problems))
    return result


def render(payload: dict) -> str:
    # One entity per line: compact for the search boxes that fetch it, still diffable.
    lines = [f'{{"locale": {json.dumps(payload["locale"])},']
    for i, kind in enumerate(ENTITY_KINDS):
        entries = [f"  {json.dumps(key, ensure_ascii=False)}: {json.dumps(aliases, ensure_ascii=False, separators=(',', ':'))}"
                   for key, aliases in payload[kind].items()]
        body = ",\n".join(entries)
        lines.append(f' "{kind}": {{\n{body}\n }}' + ("," if i < len(ENTITY_KINDS) - 1 else "") if entries
                     else f' "{kind}": {{}}' + ("," if i < len(ENTITY_KINDS) - 1 else ""))
    lines.append("}")
    return "\n".join(lines) + "\n"


def main() -> None:
    result = build_all()
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for code, payload in result.items():
        (OUT_DIR / f"{code}.json").write_text(render(payload), encoding="utf-8")
        counts = {kind: sum(len(v) for v in payload[kind].values()) for kind in ENTITY_KINDS}
        print(f"  aliases/{code}.json: " + ", ".join(f"{n} {kind}" for kind, n in counts.items()))


if __name__ == "__main__":
    sys.exit(main())
