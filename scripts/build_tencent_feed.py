#!/usr/bin/env python3
"""Build the official Tencent corroboration feed from the current patch notes.

The official Tencent/QQ patch notes ("NN.NN版本更新公告") are the authoritative
list of augments entering or leaving the Mayhem mode. They carry no win rates
(Riot policy) but ARE the official "is this augment current" source, the
corroboration the spec (§2.6) named. The current notes are found through the
LoL news API (zmMcnTargetContentList, target 24), newest "版本更新公告" first,
so the lane follows each patch instead of staying on 26.12 (plan 26.21, R2).

Two page shapes exist. Season notes (26.12) list whole augments under
已移除的强化符文 / 新增的强化符文 / 强化符文调整 / 已禁用的强化符文. Mid-season
notes (26.19, 26.20) have one 强化符文 list of adjusted augments plus a BUG修复
list; adjusted means live, bug-fix prose is ignored, and a "[已移除]" tag there
marks an effect, never an augment.

Signals are merged: a page speaks only about the augments it names, so a key
the new page does not mention keeps its last recorded signal and patch.

This emits section-aware corroboration signals. Names in the Mayhem added or
adjusted sections are marked `live`; names in the Mayhem removed/disabled
sections are marked `removed`/`disabled`; names appearing only in unrelated
bugfix prose are ignored. Absence is inconclusive (name variant / untranslated).

Network step (run in update-data); assemble_augments.py reads the committed
feed for deterministic, no-network CI. On fetch failure the committed feed is
kept untouched so CI stays reproducible.
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path
from urllib.request import Request, urlopen

from data_paths import INTERNAL_DATA_DIR

NEWS_API_URL = (
    "https://apps.game.qq.com/cmc/zmMcnTargetContentList"
    "?r0=jsonp&page=1&num=40&target=24&source=web_pc"
)
LEGACY_TENCENT_URL = "https://lol.qq.com/gicp/news/410/37088140.html"  # 26.12 season notes (fixture)
PATCH_NOTES_TITLE = re.compile(r"^(\d{2}\.\d{1,2})版本更新公告$")
BASE_CATALOG_PATH = INTERNAL_DATA_DIR / "augment-base-catalog.json"
AUGMENTS_PATH = INTERNAL_DATA_DIR / "augments.json"
FEED_PATH = INTERNAL_DATA_DIR / "augment-tencent-feed.json"
FIXTURE_DIR = INTERNAL_DATA_DIR.parent / "fixtures"

HEADERS = {"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"}
HAS_CJK = re.compile(r"[一-鿿]")

MAYHEM_START = "海克斯大乱斗"
# Top-level sections that can follow the Mayhem block (26.12: Arena; 26.20 had no Arena block).
SECTION_END_MARKERS = ["斗魂竞技场", "极地大乱斗", "经典模式", "召唤师峡谷", "云顶之弈", "即将上线", "皮肤", "5人排位"]
REMOVED_START = "已移除的强化符文"
ADDED_START = "新增的强化符文"
ADJUSTED_START = "强化符文调整"
DISABLED_START = "已禁用的强化符文"
SYSTEM_START = "地图与系统更新"
# Mid-season shape: one list under 强化符文, then BUG修复.
AUGMENT_LIST_START = "强化符文"
BUGFIX_START = "BUG修复"


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def _fetch_bytes(url: str) -> bytes:
    req = Request(url, headers=HEADERS)
    with urlopen(req, timeout=40) as resp:
        return resp.read()


def parse_jsonp(payload: str) -> dict:
    """`callback({...});` or a bare JSON object → dict."""
    text = payload.strip()
    start, end = text.find("{"), text.rfind("}")
    if start < 0 or end < 0:
        raise ValueError("news API response carries no JSON object")
    return json.loads(text[start : end + 1])


def pick_latest_patch_notes(items: list[dict]) -> dict | None:
    """Newest item titled "NN.NN版本更新公告" with a page URL → {patch, url, title, created}."""
    best: tuple[tuple[int, int], dict] | None = None
    for item in items:
        if not isinstance(item, dict):
            continue
        match = PATCH_NOTES_TITLE.match(str(item.get("sTitle", "")).strip())
        url = item.get("sRedirectURL") or item.get("sUrl") or ""
        if not match or not isinstance(url, str) or not url.startswith("http"):
            continue
        major, minor = match.group(1).split(".")
        key = (int(major), int(minor))
        if best is None or key > best[0]:
            best = (key, {"patch": match.group(1), "url": url, "title": item.get("sTitle"), "created": item.get("sCreated") or item.get("sIdxTime")})
    return best[1] if best else None


def discover_current_patch_notes() -> dict | None:
    try:
        payload = parse_jsonp(_fetch_bytes(NEWS_API_URL).decode("utf-8", errors="ignore"))
    except Exception as exc:  # noqa: BLE001 - network is best-effort
        print(f"  Tencent news API failed ({exc}); keeping committed feed.", file=sys.stderr)
        return None
    items = ((payload.get("data") or {}).get("result")) if isinstance(payload, dict) else None
    notes = pick_latest_patch_notes(items if isinstance(items, list) else [])
    if notes is None:
        print("  Tencent news API listed no 版本更新公告; keeping committed feed.", file=sys.stderr)
    return notes


def fetch_page_text(url: str) -> str | None:
    """Fetch + GBK-decode + strip tags. Returns plain text, or None on failure."""
    try:
        raw = _fetch_bytes(url)
    except Exception as exc:  # noqa: BLE001 - network is best-effort
        print(f"  Tencent fetch failed ({exc}); keeping committed feed.", file=sys.stderr)
        return None
    return html_to_text(raw.decode("gbk", errors="ignore"))


def html_to_text(html: str) -> str:
    text = re.sub(r"<[^>]+>", " ", html)
    text = re.sub(r"&[a-z]+;", " ", text)
    return text


def _slice_between(text: str, start_marker: str, end_markers: list[str]) -> str:
    start = text.find(start_marker)
    if start < 0:
        return ""
    end_candidates = [
        pos for marker in end_markers
        if (pos := text.find(marker, start + len(start_marker))) >= 0
    ]
    end = min(end_candidates) if end_candidates else len(text)
    return text[start:end]


def _mayhem_section(page_text: str) -> str:
    return _slice_between(page_text, MAYHEM_START, SECTION_END_MARKERS)


def has_mayhem_section(page_text: str) -> bool:
    return bool(_mayhem_section(page_text).strip())


def _tencent_sections(page_text: str) -> dict[str, str]:
    mayhem = _mayhem_section(page_text)
    legacy_shape = any(marker in mayhem for marker in (REMOVED_START, ADDED_START, ADJUSTED_START, DISABLED_START))
    if legacy_shape:
        return {
            "removed": _slice_between(mayhem, REMOVED_START, [ADDED_START, ADJUSTED_START, DISABLED_START, SYSTEM_START]),
            "live": " ".join([
                _slice_between(mayhem, ADDED_START, [ADJUSTED_START, DISABLED_START, SYSTEM_START]),
                _slice_between(mayhem, ADJUSTED_START, [DISABLED_START, SYSTEM_START]),
            ]),
            "disabled": _slice_between(mayhem, DISABLED_START, [SYSTEM_START]),
        }
    # Mid-season shape (26.19 / 26.20): the 强化符文 list holds adjusted, hence live, augments.
    return {
        "removed": "",
        "live": _slice_between(mayhem, AUGMENT_LIST_START, [BUGFIX_START]),
        "disabled": "",
    }


def classify_tencent_status(page_text: str, names: list[str]) -> dict:
    sections = _tencent_sections(page_text)
    matched: dict[str, list[str]] = {}
    for section, body in sections.items():
        hits = [name for name in names if name and name in body]
        if hits:
            matched[section] = hits

    if "disabled" in matched:
        status = "disabled"
    elif "removed" in matched:
        status = "removed"
    elif "live" in matched:
        status = "live"
    else:
        status = None

    return {
        "tencent_status": status,
        "matchedNames": sorted({name for hits in matched.values() for name in hits}),
        "matchedSections": matched,
    }


def localized_names(augment: dict) -> list[str]:
    names = augment.get("names") if isinstance(augment.get("names"), dict) else {}
    candidates = [
        augment.get("name_zh_CN"),
        augment.get("name_zh_TW"),
        names.get("zh_cn"),
        names.get("zh_tw"),
    ]
    return [n for n in candidates if isinstance(n, str) and HAS_CJK.search(n) and len(n) >= 2]


def merge_feed(previous: dict | None, fresh: dict[str, dict], *, patch: str, source: str) -> dict[str, dict]:
    """A page speaks only about the augments it names: keys it leaves without a
    signal keep their last recorded signal (and the patch that recorded it)."""
    merged: dict[str, dict] = {}
    old = (previous or {}).get("augments", {}) if isinstance(previous, dict) else {}
    old_patch = (previous or {}).get("patch") if isinstance(previous, dict) else None
    for key, row in fresh.items():
        if row.get("tencent_status"):
            merged[key] = {**row, "patch": patch, "source": source}
            continue
        prior = old.get(key) if isinstance(old, dict) else None
        if isinstance(prior, dict) and prior.get("tencent_status"):
            merged[key] = {**prior, "patch": prior.get("patch") or old_patch, "source": prior.get("source") or (previous or {}).get("source")}
        else:
            merged[key] = row
    return merged


def main() -> None:
    fixture_arg: Path | None = None
    fixture_patch = "26.12"
    args = sys.argv[1:]
    if len(args) in (2, 4) and args[0] == "--fixture":
        fixture_arg = Path(args[1])
        if len(args) == 4:
            if args[2] != "--patch":
                raise SystemExit("usage: build_tencent_feed.py [--fixture <text file> [--patch NN.NN]]")
            fixture_patch = args[3]
    elif args:
        raise SystemExit("usage: build_tencent_feed.py [--fixture <text file> [--patch NN.NN]]")

    if fixture_arg:
        notes = {"patch": fixture_patch, "url": LEGACY_TENCENT_URL if fixture_patch == "26.12" else f"fixture:{fixture_arg.name}"}
        page_text: str | None = fixture_arg.read_text(encoding="utf-8")
    else:
        notes = discover_current_patch_notes()
        page_text = fetch_page_text(notes["url"]) if notes else None

    previous = read_json(FEED_PATH) if FEED_PATH.exists() else None

    if page_text is None or notes is None:
        if previous is not None:
            print("Kept existing Tencent feed (no network).")
            return
        # First build with no network: emit an empty-but-valid feed.
        FEED_PATH.write_text(
            json.dumps(
                {"patch": None, "source": NEWS_API_URL, "augments": {}}, ensure_ascii=False, indent=2
            )
            + "\n",
            encoding="utf-8",
        )
        print("No network and no committed feed; wrote empty Tencent feed.")
        return

    if not has_mayhem_section(page_text):
        print(f"  Tencent {notes['patch']} notes carry no 海克斯大乱斗 section; keeping committed feed.", file=sys.stderr)
        if previous is None:
            FEED_PATH.write_text(json.dumps({"patch": notes["patch"], "source": notes["url"], "augments": {}}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        return

    # Cache the decoded text as a per-patch fixture for the regenerator's determinism / review.
    FIXTURE_DIR.mkdir(parents=True, exist_ok=True)
    (FIXTURE_DIR / f"tencent-{notes['patch']}.txt").write_text(page_text, encoding="utf-8")

    base = read_json(BASE_CATALOG_PATH).get("augments", [])
    existing = read_json(AUGMENTS_PATH).get("augments", [])

    fresh: dict[str, dict] = {}

    # Key by augmentId where available (base catalog + existing rows carrying augmentId),
    # else by slug, so assemble can look up either way.
    def record(key: str, augment: dict) -> None:
        if not key or key in fresh:
            return
        names = localized_names(augment)
        fresh[key] = classify_tencent_status(page_text, names)

    for row in base:
        record(row.get("augmentId", ""), row)
    for row in existing:
        key = row.get("augmentId") or row.get("slug", "")
        record(key, row)

    feed = merge_feed(previous, fresh, patch=notes["patch"], source=notes["url"])
    matched_now = sum(1 for row in fresh.values() if row.get("tencent_status"))

    counts_by_status: dict[str, int] = {}
    for row in feed.values():
        status = row.get("tencent_status") or "no_signal"
        counts_by_status[status] = counts_by_status.get(status, 0) + 1

    FEED_PATH.write_text(
        json.dumps(
            {
                "patch": notes["patch"],
                "source": notes["url"],
                "discoveredVia": NEWS_API_URL if not fixture_arg else "fixture",
                "note": "Section-aware corroboration: Mayhem added/adjusted => live; removed/disabled sections => non-current; unrelated prose is ignored. Keys the current page does not name keep their last signal (see each row's patch).",
                "counts": {"keys": len(feed), "matchedOnCurrentPage": matched_now, **dict(sorted(counts_by_status.items()))},
                "augments": feed,
            },
            ensure_ascii=False,
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )
    print(f"Tencent feed ({notes['patch']}): {counts_by_status} / {len(feed)} keys; {matched_now} named on the current page.")


if __name__ == "__main__":
    main()
