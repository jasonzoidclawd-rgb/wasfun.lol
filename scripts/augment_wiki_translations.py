#!/usr/bin/env python3
"""
wasfun.lol — translations of the LoL Wiki augment text
======================================================
Riot's localized augment text (description_<suffix>) is the short in-game card
summary; the English page shows the LoL Wiki's full mechanics. These curated
files carry the wiki text into every other site language so a non-English page
is as precise as the English one.

Files: data/augment-wiki-translations/<code>.json, one per non-English locale
code in src/i18n/locales.json:

    {"locale": "zh-TW", "augments": {"<augmentId>": {"source": "<hash>", "text": "..."}}}

`source` is source_hash() of the English wiki text the translation was made
from. The export publishes a translation (public/data/augment-wiki-text.json,
slug → suffix → text) only while that hash still matches the current wiki text, so a patch that changes the wiki
numbers drops the stale translation instead of showing old numbers; the page
then falls back to Riot's card text plus the English wiki text.

Precision rule (check_translation): the translation carries exactly the same
numbers as the English text, as a multiset of digit strings with decimal and
grouping separators removed ("0.231" and "0,231" both read "0231").

CLI:
    python3 scripts/augment_wiki_translations.py status
    python3 scripts/augment_wiki_translations.py check-draft <draft.json>
    python3 scripts/augment_wiki_translations.py import-draft <draft.json>
A draft is {"locale": "<code>", "augments": {"<augmentId>": "<text>"}}; import
stamps each passing entry with the hash of the CURRENT wiki text and merges it
into the locale file (entries that fail check_translation are skipped).
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from collections import Counter
from pathlib import Path

from data_paths import INTERNAL_DATA_DIR, ROOT
from locale_registry import LOCALIZED

TRANSLATIONS_DIR = ROOT / "data" / "augment-wiki-translations"
SUFFIX_BY_CODE: dict[str, str] = {row["code"]: row["suffix"] for row in LOCALIZED}
NUMBER_RE = re.compile(r"\d+(?:[.,]\d+)*")


def source_hash(english: str) -> str:
    return hashlib.sha256(english.strip().encode("utf-8")).hexdigest()[:16]


def number_tokens(text: str) -> Counter:
    return Counter(re.sub(r"[.,]", "", match) for match in NUMBER_RE.findall(text))


def check_translation(english: str, text: str) -> list[str]:
    """Problems that make `text` an imprecise rendering of `english` (empty = ok)."""
    if not text or not text.strip():
        return ["empty translation"]
    problems = []
    want, got = number_tokens(english), number_tokens(text)
    missing = want - got
    extra = got - want
    if missing:
        problems.append("missing numbers: " + ", ".join(sorted(missing.elements())))
    if extra:
        problems.append("extra numbers: " + ", ".join(sorted(extra.elements())))
    if re.search(r"[０-９]", text):
        problems.append("full-width digits")
    return problems


def load_translations(directory: Path = TRANSLATIONS_DIR) -> dict[str, dict[str, dict]]:
    """locale code → augmentId → {"source", "text"}; missing directory = none."""
    result: dict[str, dict[str, dict]] = {}
    for code in SUFFIX_BY_CODE:
        path = directory / f"{code}.json"
        if path.exists():
            result[code] = json.loads(path.read_text(encoding="utf-8")).get("augments", {})
    return result


def current_translations(augment: dict, translations: dict[str, dict[str, dict]]) -> dict[str, str]:
    """Record suffix → translated wiki text, for each locale whose translation is current."""
    english = augment.get("wikiDescription")
    augment_id = augment.get("augmentId")
    if not isinstance(english, str) or not english.strip() or not augment_id:
        return {}
    current = source_hash(english)
    result = {}
    for code, rows in translations.items():
        row = rows.get(augment_id)
        if not isinstance(row, dict) or row.get("source") != current:
            continue
        text = row.get("text")
        if isinstance(text, str) and not check_translation(english, text):
            result[SUFFIX_BY_CODE[code]] = text.strip()
    return result


def build_public_wiki_text(augments: list[dict], translations: dict[str, dict[str, dict]] | None = None) -> dict:
    """public/data/augment-wiki-text.json: slug → suffix → current translated wiki text.

    A file of its own, read only by the augment detail page, so augments.json
    (fetched by the browser's search and parsed by many pages) does not grow.
    """
    translations = load_translations() if translations is None else translations
    by_slug = {}
    for augment in augments:
        texts = current_translations(augment, translations)
        if texts and augment.get("slug"):
            by_slug[augment["slug"]] = texts
    return {"augments": dict(sorted(by_slug.items()))}


def _wiki_texts(internal_dir: Path = INTERNAL_DATA_DIR) -> dict[str, str]:
    augments = json.loads((internal_dir / "augments.json").read_text(encoding="utf-8"))["augments"]
    return {
        row["augmentId"]: row["wikiDescription"]
        for row in augments
        if row.get("augmentId") and isinstance(row.get("wikiDescription"), str) and row["wikiDescription"].strip()
    }


def status(internal_dir: Path = INTERNAL_DATA_DIR) -> dict[str, dict[str, list[str]]]:
    """Per locale: augment ids whose translation is current, stale, imprecise or missing."""
    wiki = _wiki_texts(internal_dir)
    translations = load_translations()
    report: dict[str, dict[str, list[str]]] = {}
    for code in SUFFIX_BY_CODE:
        rows = translations.get(code, {})
        buckets: dict[str, list[str]] = {"current": [], "stale": [], "imprecise": [], "missing": []}
        for augment_id, english in sorted(wiki.items()):
            row = rows.get(augment_id)
            if not isinstance(row, dict):
                buckets["missing"].append(augment_id)
            elif row.get("source") != source_hash(english):
                buckets["stale"].append(augment_id)
            elif check_translation(english, row.get("text") or ""):
                buckets["imprecise"].append(augment_id)
            else:
                buckets["current"].append(augment_id)
        report[code] = buckets
    return report


def drift_report(augments: list[dict], translations: dict[str, dict[str, dict]] | None = None) -> dict:
    """Live augments whose wiki text has no current translation in some locale.

    A wiki edit drops the old translation from the site without telling anyone
    (build_public_wiki_text), so Update Data posts this list to one issue
    instead. `fingerprint` names the set, so an unchanged list is not reposted.
    """
    translations = load_translations() if translations is None else translations
    rows = []
    for augment in sorted(augments, key=lambda row: str(row.get("augmentId"))):
        english = augment.get("wikiDescription")
        if (augment.get("availability") or {}).get("status") != "confirmed_live":
            continue
        if not isinstance(english, str) or not english.strip():
            continue
        stale, missing = [], []
        for code in SUFFIX_BY_CODE:
            row = translations.get(code, {}).get(augment["augmentId"])
            if not isinstance(row, dict):
                missing.append(code)
            elif row.get("source") != source_hash(english) or check_translation(english, row.get("text") or ""):
                stale.append(code)
        if stale or missing:
            rows.append({"augmentId": augment["augmentId"], "slug": augment.get("slug"), "name": augment.get("name"), "stale": stale, "missing": missing})
    key = json.dumps([[r["augmentId"], r["stale"], r["missing"]] for r in rows])
    return {"augments": rows, "fingerprint": hashlib.sha256(key.encode("utf-8")).hexdigest()[:12]}


def drift_markdown(report: dict) -> str:
    rows = report["augments"]
    lines = [
        f"<!-- wiki-translation-drift:{report['fingerprint']} -->",
        f"有 {len(rows)} 個 live 增幅裝置的 LoL Wiki 說明，在部分語言沒有對得上的翻譯，這些語言的頁面只會顯示 Riot 卡片短句。",
        "",
        "| 增幅裝置 | 過期 | 缺翻譯 |",
        "|---|---|---|",
    ]
    for row in rows:
        lines.append(f"| {row['name']} (`{row['slug']}`) | {', '.join(row['stale']) or '-'} | {', '.join(row['missing']) or '-'} |")
    lines += [
        "",
        "補法：依目前英文寫 draft，`python3 scripts/augment_wiki_translations.py check-draft <draft>`，通過後 `import-draft`（scripts/augment_wiki_translations.py 開頭有格式）。",
    ]
    return "\n".join(lines) + "\n"


def check_draft(path: Path, internal_dir: Path = INTERNAL_DATA_DIR) -> int:
    draft = json.loads(path.read_text(encoding="utf-8"))
    wiki = _wiki_texts(internal_dir)
    failures = 0
    for augment_id, text in draft.get("augments", {}).items():
        if augment_id not in wiki:
            print(f"{augment_id}: no English wiki text with this id")
            failures += 1
            continue
        problems = check_translation(wiki[augment_id], text if isinstance(text, str) else "")
        if problems:
            print(f"{augment_id}: " + "; ".join(problems))
            failures += 1
    missing = sorted(set(wiki) - set(draft.get("augments", {})))
    print(f"{len(draft.get('augments', {}))} checked, {failures} with problems, {len(missing)} ids not in draft")
    return 1 if failures else 0


def import_draft(path: Path, internal_dir: Path = INTERNAL_DATA_DIR) -> int:
    draft = json.loads(path.read_text(encoding="utf-8"))
    code = draft["locale"]
    if code not in SUFFIX_BY_CODE:
        raise SystemExit(f"unknown locale {code!r}")
    wiki = _wiki_texts(internal_dir)
    target = TRANSLATIONS_DIR / f"{code}.json"
    existing = json.loads(target.read_text(encoding="utf-8")) if target.exists() else {}
    rows = dict(existing.get("augments", {}))
    imported = skipped = 0
    for augment_id, text in draft.get("augments", {}).items():
        english = wiki.get(augment_id)
        if not english or not isinstance(text, str) or check_translation(english, text):
            skipped += 1
            continue
        rows[augment_id] = {"source": source_hash(english), "text": text.strip()}
        imported += 1
    document = {"locale": code, "augments": dict(sorted(rows.items()))}
    if isinstance(draft.get("glossary"), dict) and draft["glossary"]:
        document["glossary"] = dict(sorted(draft["glossary"].items(), key=lambda item: item[0].lower()))
    elif "glossary" in existing:
        document["glossary"] = existing["glossary"]
    TRANSLATIONS_DIR.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(document, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"{code}: imported {imported}, skipped {skipped}, file holds {len(rows)}")
    return 0


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("status")
    drift = sub.add_parser("drift-report")
    drift.add_argument("--json", type=Path, required=True)
    drift.add_argument("--markdown", type=Path, required=True)
    for name in ("check-draft", "import-draft"):
        sub.add_parser(name).add_argument("path", type=Path)
    args = parser.parse_args()
    if args.command == "check-draft":
        sys.exit(check_draft(args.path))
    if args.command == "import-draft":
        sys.exit(import_draft(args.path))
    if args.command == "drift-report":
        augments = json.loads((INTERNAL_DATA_DIR / "augments.json").read_text(encoding="utf-8"))["augments"]
        report = drift_report(augments)
        args.json.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        args.markdown.write_text(drift_markdown(report) if report["augments"] else "", encoding="utf-8")
        print(f"{len(report['augments'])} live augments with a stale or missing translation")
        return
    for code, buckets in status().items():
        print(f"{code:6} " + "  ".join(f"{name} {len(ids)}" for name, ids in buckets.items()))


if __name__ == "__main__":
    main()
