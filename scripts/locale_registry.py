"""
wasfun.lol — the site's languages, as the data pipeline sees them
=================================================================
src/i18n/locales.json is the one list of languages shared by the web app and
this pipeline. Each row names the record field suffix (name_<suffix>,
description_<suffix>), the key used in augment `names` / `effectTextByLocale`
maps, and the Data Dragon / CommunityDragon / patch-notes locale codes.
Scripts derive their locale tables from here instead of listing languages.
"""

from __future__ import annotations

import json

from data_paths import ROOT

_REGISTRY = json.loads((ROOT / "src" / "i18n" / "locales.json").read_text(encoding="utf-8"))

LOCALES: list[dict] = _REGISTRY["locales"]
# Every language except English (whose fields are the bare name/description).
LOCALIZED: list[dict] = [row for row in LOCALES if row["suffix"]]

# augment names-map key → CommunityDragon locale ("zh_tw" → "zh_tw", "ja" → "ja_jp").
CDRAGON_BY_KEY: dict[str, str] = {row["key"]: row["cdragon"] for row in LOCALES}
# augment names-map key → record name field ("zh_tw" → "name_zh_TW"), English excluded.
NAME_FIELD_BY_KEY: dict[str, str] = {row["key"]: f"name_{row['suffix']}" for row in LOCALIZED}
# augment names-map key → record description field.
DESCRIPTION_FIELD_BY_KEY: dict[str, str] = {row["key"]: f"description_{row['suffix']}" for row in LOCALIZED}
# Data Dragon locale → record field suffix ("ja_JP" → "ja"), English excluded.
SUFFIX_BY_DDRAGON: dict[str, str] = {row["ddragon"]: row["suffix"] for row in LOCALIZED}
# Site locale code → record name field ("zh-TW" → "name_zh_TW"), English → "name".
NAME_FIELD_BY_CODE: dict[str, str] = {
    row["code"]: f"name_{row['suffix']}" if row["suffix"] else "name" for row in LOCALES
}
# Record field suffixes, English excluded.
SUFFIXES: list[str] = [row["suffix"] for row in LOCALIZED]
# Site locale codes.
CODES: list[str] = [row["code"] for row in LOCALES]
# Locales built at deploy time (src/i18n/locales.ts PRERENDERED_LOCALES). The
# others render on first request, which costs Vercel CPU and an ISR write.
PRERENDERED_CODES: list[str] = [row["code"] for row in LOCALES if row["prerender"]]
# Patch-notes text locales ("en", "zh-tw", "ja-jp", ...).
PATCH_LOCALES: list[str] = [row["patch"] for row in LOCALES]
