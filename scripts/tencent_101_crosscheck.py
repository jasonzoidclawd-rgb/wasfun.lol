#!/usr/bin/env python3
"""
wasfun.lol — internal cross-check against Tencent's 101 data site (海克斯大乱斗)
==============================================================================
Tencent's official China-server data site (101.qq.com) answers two things we
can hold our own data against:

  champion win/pick rates   /go/battle_info/odp_proxy/fuwen_aram_hero_rank_v2
  Mayhem balance changes    /go/database/versionlist + versiondetail
                            (mode=海克斯大乱斗, one list per patch, with numbers)

This script reads both, compares them with data/internal/champions.json
(ARAMKit's champion win rates) and data/internal/champion-mode-balance.json
(the LoL Wiki's Mayhem modifiers), and writes a report. It is REPORTING ONLY:
nothing it reads is written to public/data, the site or the overlay.

Owner decision 2026-12-09 (card "騰訊 101 的數據要怎麼用？" → 只做內部對帳):
internal cross-check only. Tencent's game service terms (game.qq.com/contract.shtml
4.1, 6.4(7)(8)) allow non-commercial use only and forbid copying or compiling
its content, so no Tencent number may ever reach a public file.

Why it is worth a run: on 2026-12-09 the first manual comparison found our
Yasuo Mayhem attack speed at +2.5% while Riot's 26.23 notes (and 101) say 0%.

What the numbers mean (do not over-read them):
- 101 and ARAMKit both count China-server games, so agreeing champion win rates
  are two independent pipelines over the same population, not independent
  samples. 101 shows no sample sizes and no statistics window (only a date).
- 101's augment win rate is a different, match-level definition (2026-12-09
  analysis), so augments are not compared here.

Usage:
    python3 scripts/tencent_101_crosscheck.py report --json out.json --markdown out.md
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
import time
from pathlib import Path
from urllib.parse import quote
from urllib.request import Request, urlopen

from data_paths import INTERNAL_DATA_DIR
from safe_http import read_limited_response

API = "https://mlol.qt.qq.com/go"
MODE = "海克斯大乱斗"
HEADERS = {"User-Agent": "wasfunlolBot/1.0 (https://wasfun.lol)"}
MAX_BYTES = 4 * 1024 * 1024
PAUSE_S = 1.0
# How many of the newest patches' change lists to read. 101 filters by mode
# from 16.15 on; older lists mix Summoner's Rift notes in.
VERSIONS_TO_READ = 8

CHAMPIONS = INTERNAL_DATA_DIR / "champions.json"
MODE_BALANCE = INTERNAL_DATA_DIR / "champion-mode-balance.json"

# Champion win-rate gap (percentage points) worth a look. Measured 2026-12-09
# on 16.23: mean 0.26pp, largest 1.49pp over 173 champions.
WIN_RATE_GAP_PP = 2.0

# 101's change labels → champion-mode-balance.json keys.
BALANCE_LABELS = {
    "造成伤害": "dmg_dealt",
    "承受伤害": "dmg_taken",
    "治疗效果": "healing",
    "护盾修正": "shielding",
    "护盾效果": "shielding",
    "韧性": "tenacity",
    "总攻击速度提升": "total_as",
    "技能急速": "ability_haste",
}
FLAT_KEYS = {"ability_haste"}
NEUTRAL = {"ability_haste": 0.0}
LINE_RE = re.compile(r"^\s*[•·]?\s*(?P<label>[^：:]+)[：:]\s*(?P<before>.+?)\s*⇒\s*(?P<after>.+?)\s*$")
NUMBER_RE = re.compile(r"^(?P<num>-?\d+(?:\.\d+)?)\s*(?P<pct>%?)$")


# ── reading 101 ────────────────────────────────────────────────────────────
def fetch_json(path: str) -> dict:
    """One GET against 101's API; refuses anything but a `code: 0` JSON body."""
    with urlopen(Request(f"{API}{path}", headers=HEADERS), timeout=30) as response:
        payload = json.loads(read_limited_response(response, max_bytes=MAX_BYTES))
    if not isinstance(payload, dict) or payload.get("code") != 0:
        raise ValueError(f"101 {path.split('?')[0]}: answer is not code 0")
    return payload


def _result(payload: dict) -> dict:
    """101's odp_proxy answers carry their data as a JSON string in data.result."""
    result = (payload.get("data") or {}).get("result")
    if isinstance(result, str):
        result = json.loads(result)
    if not isinstance(result, dict):
        raise ValueError("101 answer has no data.result object")
    return result


def parse_hero_rank(payload: dict) -> dict[int, dict]:
    """championId → {"winRate", "pickRate"} in percent, from fuwen_aram_hero_rank_v2.

    Each '#'-separated record is heroId_rank_change_winRate_pickRate_..., the
    layout 101's own page parses (parseHeroRank in its strategy bundle)."""
    out: dict[int, dict] = {}
    for record in str(_result(payload).get("listcollect") or "").split("#"):
        fields = record.split("_")
        if len(fields) < 5 or not fields[0].isdigit():
            continue
        try:
            win, pick = float(fields[3]), float(fields[4])
        except ValueError:
            continue
        if 0 < win < 1 and 0 <= pick < 1:
            out[int(fields[0])] = {"winRate": round(win * 100, 2), "pickRate": round(pick * 100, 2)}
    return out


def parse_version_list(payload: dict) -> list[dict]:
    """Newest first: {"name": "16.23", "key": "lol_20261119_232", "date": "2026-11-19"}."""
    rows = []
    for row in payload.get("data") or []:
        if isinstance(row, dict) and row.get("key") and row.get("name"):
            rows.append({"name": str(row["name"]), "key": str(row["key"]), "date": str(row.get("public_date") or "")})
    return sorted(rows, key=lambda r: r["date"], reverse=True)


def game_patch(client_name: str) -> str | None:
    """101 names patches by client version (16.23); the site uses the year (26.23)."""
    match = re.fullmatch(r"16\.(\d+)", client_name.strip())
    return f"26.{match.group(1)}" if match else None


def hero_detail_key(version_key: str) -> str:
    """lol_20261119_232 → lol_20261119_hero_232 (101's champion change list)."""
    head, _, tail = version_key.rpartition("_")
    return f"{head}_hero_{tail}"


def balance_value(key: str, after: str) -> float | None:
    """The modifier after the change, in champion-mode-balance.json units.

    101 (like Riot's notes) writes multipliers two ways: as the whole value
    ("93% ⇒ 95%") or as the change from neutral ("-5% ⇒ 0%", tenacity
    "20% ⇒ 10%"). A value of 50% or more is a whole multiplier; below that it
    is an offset from 100%. Ability haste is a flat number."""
    match = NUMBER_RE.match(after.strip())
    if not match:
        return None
    number = float(match.group("num"))
    if key in FLAT_KEYS:
        return number
    if not match.group("pct"):
        return None
    return round(number / 100 if number >= 50 else 1 + number / 100, 4)


def parse_balance_changes(payload: dict) -> tuple[list[dict], int]:
    """(changes, unparsed lines) from one versiondetail answer.
    A change is {"championId", "key", "value"}; lines we cannot read are counted, never guessed."""
    changes, unparsed = [], 0
    for item in ((payload.get("data") or {}).get("list") or []):
        hero = str(item.get("heroId") or "")
        if not hero.isdigit():
            continue
        for line in str(item.get("attach_content") or "").replace("\r", "\n").split("\n"):
            if not line.strip():
                continue
            match = LINE_RE.match(line)
            key = BALANCE_LABELS.get(match.group("label").strip()) if match else None
            value = balance_value(key, match.group("after")) if key else None
            if key is None or value is None:
                unparsed += 1
                continue
            changes.append({"championId": int(hero), "key": key, "value": value})
    return changes, unparsed


def newest_values(per_version: list[tuple[str, list[dict]]]) -> dict[tuple[int, str], dict]:
    """(championId, key) → the newest change, from lists given newest patch first."""
    out: dict[tuple[int, str], dict] = {}
    for patch, changes in per_version:
        for change in changes:
            out.setdefault((change["championId"], change["key"]), {**change, "patch": patch})
    return out


def read_101(fetch=fetch_json, pause=time.sleep) -> dict:
    versions = parse_version_list(fetch("/database/versionlist?zone=lol&from=h5"))
    if not versions:
        raise ValueError("101 version list is empty")
    per_version, unparsed = [], 0
    for version in versions[:VERSIONS_TO_READ]:
        pause(PAUSE_S)
        detail = fetch(f"/database/versiondetail?key={hero_detail_key(version['key'])}&mode={quote(MODE)}")
        changes, skipped = parse_balance_changes(detail)
        per_version.append((game_patch(version["name"]) or version["name"], changes))
        unparsed += skipped
    pause(PAUSE_S)
    # Yesterday's table (101 publishes T-1); the newest patch that was out by then.
    data_date = time.strftime("%Y%m%d", time.gmtime(time.time() - 86400))
    ranks = parse_hero_rank(fetch(f"/battle_info/odp_proxy/fuwen_aram_hero_rank_v2?dtstatdate={data_date}"))
    iso = f"{data_date[:4]}-{data_date[4:6]}-{data_date[6:]}"
    live = next((v for v in versions if v["date"] and v["date"] <= iso), versions[0])
    return {"dataDate": iso, "patch": game_patch(live["name"]), "champions": ranks,
            "balance": newest_values(per_version), "unparsedLines": unparsed}


# ── comparing ──────────────────────────────────────────────────────────────
def compare_win_rates(tencent: dict[int, dict], tencent_patch: str | None, champions: dict) -> dict:
    ours_patch = str(champions.get("patch") or "")
    if tencent_patch != ours_patch:
        return {"skipped": f"patch differs: 101 {tencent_patch}, ours {ours_patch}"}
    gaps = []
    for row in champions.get("champions") or []:
        cid = int(row["id"]) if str(row.get("id", "")).isdigit() else None
        ours = row.get("win_rate")
        if cid is None or cid not in tencent or not isinstance(ours, (int, float)):
            continue
        gaps.append({"slug": row["slug"], "ours": ours, "tencent": tencent[cid]["winRate"],
                     "gapPP": round(ours - tencent[cid]["winRate"], 2)})
    if not gaps:
        return {"skipped": "no champion in common"}
    absolute = [abs(g["gapPP"]) for g in gaps]
    return {
        "compared": len(gaps),
        "meanAbsPP": round(sum(absolute) / len(absolute), 2),
        "maxAbsPP": max(absolute),
        "outliers": sorted((g for g in gaps if abs(g["gapPP"]) > WIN_RATE_GAP_PP), key=lambda g: -abs(g["gapPP"])),
    }


def compare_balance(newest: dict[tuple[int, str], dict], balance: dict, champions: dict) -> dict:
    slugs = {int(r["id"]): r["slug"] for r in champions.get("champions") or [] if str(r.get("id", "")).isdigit()}
    table = balance.get("champions") or {}
    agree, mismatches = 0, []
    for (cid, key), change in sorted(newest.items()):
        slug = slugs.get(cid)
        if slug is None:
            mismatches.append({"championId": cid, "key": key, "tencent": change["value"], "ours": None,
                               "patch": change["patch"], "note": "champion not in our catalog"})
            continue
        ours = ((table.get(slug) or {}).get("mayhem") or {}).get(key, NEUTRAL.get(key, 1.0))
        if abs(float(ours) - change["value"]) < 1e-6:
            agree += 1
        else:
            mismatches.append({"slug": slug, "key": key, "tencent": change["value"], "ours": ours,
                               "patch": change["patch"]})
    return {"compared": agree + len(mismatches), "agree": agree, "mismatches": mismatches}


def build_report(read: dict, champions: dict, balance: dict) -> dict:
    report = {
        "dataDate": read["dataDate"],
        "patch101": read["patch"],
        "winRate": compare_win_rates(read["champions"], read["patch"], champions),
        "balance": compare_balance(read["balance"], balance, champions),
        "unparsedLines": read["unparsedLines"],
    }
    key = json.dumps([report["winRate"].get("outliers", []), report["balance"]["mismatches"]], sort_keys=True)
    report["fingerprint"] = hashlib.sha256(key.encode("utf-8")).hexdigest()[:12]
    report["findings"] = len(report["winRate"].get("outliers", [])) + len(report["balance"]["mismatches"])
    return report


def markdown(report: dict) -> str:
    lines = [
        f"<!-- tencent-101-crosscheck:{report['fingerprint']} -->",
        "## 騰訊 101 內部對帳",
        "",
        f"101 資料日 {report['dataDate']}（版本 {report['patch101']}）。只供內部檢查，101 的數字不得放上網站或 overlay（騰訊條款 4.1、6.4）。",
        "",
        "### 海鬥平衡（101 改動紀錄 vs champion-mode-balance.json）",
    ]
    bal = report["balance"]
    lines.append(f"比對 {bal['compared']} 筆，一致 {bal['agree']} 筆，不一致 {len(bal['mismatches'])} 筆。")
    for m in bal["mismatches"]:
        who = m.get("slug") or f"id {m['championId']}"
        lines.append(f"- {who} `{m['key']}`：101（{m['patch']}）= {m['tencent']}，我們 = {m['ours']}{'（' + m['note'] + '）' if m.get('note') else ''}")
    if bal["mismatches"]:
        lines.append("")
        lines.append("不一致時以 Riot 官方 patch notes 為準再修；101 只是線索（標籤：未驗證，直到對過 Riot）。")
    lines += ["", "### 英雄勝率（101 vs ARAMKit）"]
    wr = report["winRate"]
    if "skipped" in wr:
        lines.append(f"略過：{wr['skipped']}")
    else:
        lines.append(f"比對 {wr['compared']} 隻，平均差 {wr['meanAbsPP']}pp，最大 {wr['maxAbsPP']}pp；差距超過 {WIN_RATE_GAP_PP}pp：{len(wr['outliers'])} 隻。兩邊都是國服對局，一致只代表兩條管線一致。")
        for g in wr["outliers"]:
            lines.append(f"- {g['slug']}：ARAMKit {g['ours']}%，101 {g['tencent']}%（差 {g['gapPP']}pp）")
    if report["unparsedLines"]:
        lines += ["", f"讀不懂的改動行：{report['unparsedLines']} 行（沒有猜，直接略過）。"]
    return "\n".join(lines) + "\n"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[1])
    sub = parser.add_subparsers(dest="command", required=True)
    rep = sub.add_parser("report")
    rep.add_argument("--json", type=Path, required=True)
    rep.add_argument("--markdown", type=Path, required=True)
    args = parser.parse_args(argv)

    champions = json.loads(CHAMPIONS.read_text(encoding="utf-8"))
    balance = json.loads(MODE_BALANCE.read_text(encoding="utf-8"))
    try:
        report = build_report(read_101(), champions, balance)
    except Exception as error:  # reporting only: a 101 outage must not fail the publish
        print(f"tencent-101-crosscheck: could not read 101: {error}", file=sys.stderr)
        args.json.write_text(json.dumps({"error": str(error)[:300], "findings": 0}), encoding="utf-8")
        args.markdown.write_text("", encoding="utf-8")
        return 0
    args.json.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    args.markdown.write_text(markdown(report), encoding="utf-8")
    print(f"tencent-101-crosscheck: {report['findings']} finding(s), fingerprint {report['fingerprint']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
