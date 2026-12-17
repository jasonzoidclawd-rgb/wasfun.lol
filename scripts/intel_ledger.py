#!/usr/bin/env python3
"""One ledger of every exploit, bug, mechanism and meta claim we hold (intel stage 3).

The claims already live in three places, each owned by its own step; this file
does not move them, it reads them into one list with one vocabulary:

- creator leads, checked:   data/creators/claims.json (creator-distill skill)
- the open questions:       §8 待驗清單 + 已確認 of docs/research/mayhem-knowledge-base.zh-TW.md
- changes Riot did not say: data/internal/undocumented-changes.json (intel_undocumented.py)

and writes `data/internal/intel-ledger.json`. Every row records where it came from,
when we first saw it, the patch, and ONE of the four verification labels of the
owner rule 2026-11-17 (AGENTS.md "Claims about correctness"):

    in_game              measured by us in the game client (the Summoner's Rift
                         Practice Tool for a pure champion mechanic, the owner's own
                         game or a replay; live servers have no custom ARAM Mayhem
                         lobby). Third-party statistics (ARAMKit play
                         counts) never count: they stay unverified, the evidence noted
    two_implementations  two independent implementations agree (e.g. an Astra blind
                         recompute); no source produces it yet
    official             matched Riot's notes or Riot's raw game files
    unverified           ours only (our inference on top of the files, the wiki, PBE, or nothing yet)

The label says how a claim was checked; `verdict` says what the check found
(holds / partly / contradicted / open / answered / dropped). A row is published
fast with whatever label it has and moves up when a check lands: the label is
re-derived from its sources on every run, never kept by hand.

`first_seen_at` is kept from the previous ledger, so a claim keeps the date we
first held it however often it is rebuilt (for a file change: when the pipeline
detected it).

Usage:
    python3 scripts/intel_ledger.py            # rebuild the ledger
    python3 scripts/intel_ledger.py --check    # validate the written ledger
    python3 scripts/intel_ledger.py report     # zh-TW summary: counts, newest, test queue
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from data_paths import INTERNAL_DATA_DIR

ROOT = Path(__file__).resolve().parent.parent
CLAIMS_PATH = ROOT / "data" / "creators" / "claims.json"
KB_PATH = ROOT / "docs" / "research" / "mayhem-knowledge-base.zh-TW.md"
UNDOCUMENTED_PATH = INTERNAL_DATA_DIR / "undocumented-changes.json"
OUT_PATH = INTERNAL_DATA_DIR / "intel-ledger.json"

LABELS = ("in_game", "two_implementations", "official", "unverified")
VERDICTS = ("holds", "partly", "contradicted", "open", "answered", "dropped")
BUCKETS = ("exploit", "bug", "mechanism", "meta", "question")
IN_GAME_SOURCES = {"custom_game", "owner_in_game"}
OFFICIAL_SOURCES = {"riot_notes", "riot_game_data"}

# creator claim kind → Jason's four kinds of intel (exploits / bugs / mechanisms / meta)
BUCKET_OF_KIND = {
    "interaction": "exploit", "mechanic": "mechanism", "number": "mechanism", "setting": "mechanism",
    "pool": "meta", "build": "meta", "winrate": "meta", "opinion": "meta",
}
VERDICT_OF_STATUS = {
    "verified": "holds", "official": "holds", "unverified": "holds", "partly": "partly",
    "wrong": "contradicted", "needs_test": "open", "dropped": "dropped",
}
IN_GAME_TEST = r"練習工具|實戰|回放|截圖|場|拿到"
IN_GAME_TAG = r"\[(JASON|實戰|回放|練習工具)\]"
IN_GAME_GAP = "遊戲內實際效果未實測（檔案裡的數字不一定是遊戲用的那個，例如只改了提示文字）"


def _label(sources: list[dict], kind: str | None = None) -> str:
    kinds = {s.get("kind") for s in sources}
    if kinds & IN_GAME_SOURCES:
        return "in_game"
    if "two_implementations" in kinds:
        return "two_implementations"
    if kinds & OFFICIAL_SOURCES:
        return "official"
    return "unverified"


# ── creator leads ──────────────────────────────────────────────────────────

def creator_rows(claims: list[dict]) -> list[dict]:
    rows = []
    for c in claims:
        evidence = [e for e in c.get("evidence") or [] if isinstance(e, dict)]
        status = c.get("status")
        # creator_watch accepts ARAMKit play counts as "verified" for a pool claim; here
        # they are third-party statistics, so the row stays unverified with them as evidence
        checks = [{"kind": e.get("source_kind"), "ref": e.get("ref", ""), "note": e.get("note", "")}
                  for e in evidence if e.get("source_kind")]
        if status in ("unverified", "needs_test", "dropped"):
            # our own files agreeing, or nothing yet: never more than unverified
            checks = [{**s, "kind": s["kind"] if s["kind"] in IN_GAME_SOURCES else f"ours:{s['kind']}"} for s in checks]
        sources = [{"kind": "creator_video", "ref": c.get("url", ""), "at": c.get("t", "")}, *checks]
        claim = str(c.get("claim") or "")
        bucket = "bug" if re.search(r"bug|BUG|臭蟲|漏洞", claim) else BUCKET_OF_KIND.get(c.get("kind"), "mechanism")
        test = next((e.get("note") for e in evidence if status == "needs_test" and e.get("note")), None)
        rows.append({
            "id": f"creator:{c['id']}",
            "bucket": bucket,
            "kind": c.get("kind"),
            "statement": claim,
            "patch": c.get("patch"),
            "augment": c.get("augment"),
            "champion": c.get("champion"),
            "first_seen_at": c.get("checked_at"),
            "sources": sources,
            "label": _label(sources, c.get("kind")),
            "verdict": VERDICT_OF_STATUS.get(status, "open"),
            "gap": None if status != "needs_test" else "需要遊戲內實測",
            "test": test,
            "predictions": c.get("predictions"),
            "related": [],
        })
    return rows


# ── knowledge base §8 ──────────────────────────────────────────────────────

def _table_rows(section: str) -> list[list[str]]:
    out = []
    for line in section.splitlines():
        if not line.startswith("|") or re.match(r"^\|\s*-", line):
            continue
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        out.append(cells)
    return out[1:]  # header


def kb_rows(markdown: str) -> list[dict]:
    start = markdown.find("## 8. 待驗清單")
    if start < 0:
        return []
    body = markdown[start:]
    end = body.find("\n## ", 5)
    body = body if end < 0 else body[:end]
    confirmed_at = body.find("### 已確認")
    open_part, done_part = (body, "") if confirmed_at < 0 else (body[:confirmed_at], body[confirmed_at:])
    rows = []
    for cells in _table_rows(open_part):
        if len(cells) < 6 or not re.fullmatch(r"V\d+", cells[0]):
            continue
        vid, what, why, how, who, state = cells[:6]
        answered = state.startswith("已解")
        lead = re.search(r"creator lead ([\w-]+) (\d+:\d{2})", what)
        rows.append({
            "id": f"kb:{vid}",
            "bucket": "question",
            "kind": "open_question",
            "statement": what,
            "patch": None,
            "augment": None,
            "champion": None,
            "first_seen_at": None,
            "sources": [{"kind": "knowledge_base", "ref": f"docs/research/mayhem-knowledge-base.zh-TW.md §8 {vid}"}],
            "label": "unverified",
            "verdict": "answered" if answered else "open",
            "gap": None if answered else why,
            "test": how,
            "who": who,
            "state": state,
            "lead": {"video_id": lead.group(1), "t": lead.group(2)} if lead else None,
            "related": [],
        })
    for cells in _table_rows(done_part):
        if len(cells) < 3 or not cells[1] or cells[1] == "結論":
            continue
        conclusion, how = cells[1], cells[2]
        sources = [{"kind": "knowledge_base", "ref": "docs/research/mayhem-knowledge-base.zh-TW.md §8 已確認"}]
        if "[RIOT]" in how or "[CDRAGON]" in how:
            sources.append({"kind": "riot_notes" if "[RIOT]" in how else "riot_game_data", "ref": how})
        # only a tag naming direct game evidence counts: the bare word 實測 also matches "尚未實測"
        if re.search(IN_GAME_TAG, how):
            sources.append({"kind": "owner_in_game", "ref": how})
        digest = hashlib.sha1(conclusion.encode("utf-8")).hexdigest()[:10]
        rows.append({
            "id": f"kb:confirmed-{digest}",
            "bucket": "mechanism",
            "kind": "rule",
            "statement": conclusion,
            "patch": None, "augment": None, "champion": None, "first_seen_at": None,
            "sources": sources,
            "label": _label(sources),
            "verdict": "holds",
            "gap": None, "test": None, "related": [],
        })
    return rows


# ── changes Riot did not say ───────────────────────────────────────────────

def _fmt(value: Any) -> str:
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return json.dumps(value, ensure_ascii=False) if isinstance(value, (list, dict)) else str(value)


def _change_text(row: dict) -> str:
    parts = [f"{f} {_fmt(row['before'].get(f))} → {_fmt(row['after'].get(f))}" for f in row.get("fields", [])]
    return "；".join(parts) or {"added": "遊戲檔新增", "removed": "遊戲檔移除"}.get(row.get("changeKind"), row.get("changeKind", ""))


def _file_test(row: dict, name: str) -> str | None:
    """A decidable in-game test for a file change: the two numbers it tells apart."""
    fields = row.get("fields", [])
    if row.get("changeKind") == "numeric" and fields:
        pairs = "、".join(f"{f}：{_fmt(row['after'].get(f))} = 新值生效，{_fmt(row['before'].get(f))} = 沒變" for f in fields)
        return f"實戰或回放觀測：遇到拿{name}的玩家時讀出這個數字（{pairs}）"
    if any(f.startswith("pool.") for f in fields):
        return f"大混戰實戰記下{name}還會不會出現在選增幅畫面（出現一次 = 還在池子裡）"
    return None


def undocumented_rows(doc: dict) -> list[dict]:
    rows = []
    for patch, entry in (doc.get("patches") or {}).items():
        notes_ref = entry.get("notesUrl") or f"Riot patch {patch} notes"
        for r in entry.get("rows", []):
            if r["riot"] not in ("not-listed", "bugfix") and not (r["riot"] == "unknown" and entry.get("riotNotes") == "read"):
                continue
            name = r.get("nameZhTW") or r.get("name")
            said = {
                "not-listed": "Riot 公告大混戰段沒寫",
                "bugfix": "Riot 只列為錯誤修正" + (f"：「{'／'.join(r['riotLines'])}」" if r.get("riotLines") else ""),
                "unknown": "Riot 公告有一個名字對不上增幅，可能就是這張（待查）",
            }[r["riot"]]
            sources = [
                {"kind": "riot_game_data", "ref": "data/internal/patch-events.json "
                 f"{r['augmentId']} {r['changeKind']} {','.join(r.get('fields', []))}", "at": r.get("detectedAt")},
            ]
            if r["riot"] != "unknown":
                sources.append({"kind": "riot_notes", "ref": notes_ref})
            rows.append({
                "id": f"files:{patch}:{r['augmentId']}:{r['changeKind']}:{'+'.join(r.get('fields', []))}",
                "bucket": "bug" if r["riot"] == "bugfix" else "mechanism",
                "kind": "undocumented_change",
                "statement": f"{name}（{patch}）遊戲檔：{_change_text(r)}。{said}。",
                "patch": patch,
                "augment": r.get("slug") or None,
                "champion": None,
                "first_seen_at": r.get("detectedAt") or None,
                "sources": sources,
                "label": _label(sources),
                "verdict": "holds" if r["riot"] != "unknown" else "open",
                "gap": IN_GAME_GAP,
                "test": _file_test(r, name),
                "riot": r["riot"],
                "related": [],
            })
        for r in entry.get("listedNotInFiles", []):
            rows.append({
                "id": f"files:{patch}:{r['augmentId']}:listed-not-in-files",
                "bucket": "question",
                "kind": "listed_not_in_files",
                "statement": f"{r.get('name')}（{patch}）Riot 公告寫了改動（{'／'.join(r.get('riotLines') or [])}），"
                             "遊戲檔卻沒有對應的數值變化：可能在伺服器端或 CommunityDragon 沒有這個值。",
                "patch": patch, "augment": r.get("slug") or None, "champion": None, "first_seen_at": None,
                "sources": [{"kind": "riot_notes", "ref": notes_ref}],
                "label": "official",
                "verdict": "open",
                "gap": "遊戲檔看不到這個改動，只有遊戲內實測能確認",
                "test": None, "related": [],
            })
    return rows


# ── assemble ───────────────────────────────────────────────────────────────

def _link(rows: list[dict]) -> None:
    by_lead = {}
    for row in rows:
        if row["id"].startswith("creator:"):
            src = row["sources"][0]
            video = re.search(r"(?:v=|/)([\w-]{8,})$", src.get("ref", ""))
            if video:
                by_lead[(video.group(1), src.get("at"))] = row
    for row in rows:
        lead = row.get("lead")
        if lead and (hit := by_lead.get((lead["video_id"], lead["t"]))):
            row["related"].append(hit["id"])
            hit["related"].append(row["id"])


def build(claims: list[dict], kb_markdown: str, undocumented: dict, previous: dict | None, now: str) -> dict:
    rows = creator_rows(claims) + kb_rows(kb_markdown) + undocumented_rows(undocumented)
    _link(rows)
    seen = {r["id"]: r.get("first_seen_at") for r in (previous or {}).get("rows", [])}
    for row in rows:
        row["first_seen_at"] = seen.get(row["id"]) or row.get("first_seen_at") or now
    rows.sort(key=lambda r: r["id"])
    return {
        "schemaVersion": 1,
        "labels": {
            "in_game": "遊戲內實測",
            "two_implementations": "兩套獨立實作一致",
            "official": "對過官方來源（Riot 公告或遊戲原始資料）",
            "unverified": "未驗證",
        },
        "sources": ["data/creators/claims.json", "docs/research/mayhem-knowledge-base.zh-TW.md §8",
                    "data/internal/undocumented-changes.json"],
        "rows": rows,
    }


def validate(doc: dict) -> list[str]:
    errors, ids = [], set()
    for row in doc.get("rows", []):
        where = row.get("id", "?")
        if row.get("id") in ids:
            errors.append(f"{where}: duplicate id")
        ids.add(row.get("id"))
        for key, allowed in (("label", LABELS), ("verdict", VERDICTS), ("bucket", BUCKETS)):
            if row.get(key) not in allowed:
                errors.append(f"{where}: {key} must be one of {allowed}")
        if not row.get("first_seen_at"):
            errors.append(f"{where}: needs first_seen_at")
        if not row.get("sources"):
            errors.append(f"{where}: needs a source")
        # the label must follow from the sources, never be set by hand
        if row.get("label") != _label(row.get("sources", []), row.get("kind")) and row.get("kind") != "listed_not_in_files":
            errors.append(f"{where}: label {row.get('label')} does not follow from its sources")
    return errors


# ── report ─────────────────────────────────────────────────────────────────

LABEL_ZH = {"in_game": "遊戲內實測", "two_implementations": "兩套實作一致", "official": "對過官方", "unverified": "未驗證"}
BUCKET_ZH = {"exploit": "套路/互動", "bug": "bug", "mechanism": "機制/數值", "meta": "池子/出裝", "question": "待驗問題"}


def report(doc: dict, newest: int = 10) -> str:
    rows = [r for r in doc.get("rows", []) if r.get("verdict") != "dropped"]
    lines = ["# 情報總帳", "", f"共 {len(rows)} 條（不含已捨棄的勝率與意見）。數的是總帳的列，標籤由每列的來源推出。", "",
             "| 類別 | " + " | ".join(LABEL_ZH[l] for l in LABELS) + " |", "| --- |" + " --- |" * len(LABELS)]
    for b in BUCKETS:
        counts = [sum(1 for r in rows if r["bucket"] == b and r["label"] == l) for l in LABELS]
        lines.append(f"| {BUCKET_ZH[b]} | " + " | ".join(str(c) for c in counts) + " |")
    undocumented = [r for r in rows if r["kind"] == "undocumented_change"]
    if undocumented:
        latest = max(r["patch"] for r in undocumented)
        lines += ["", f"## {latest} 遊戲檔改了、Riot 沒寫清楚的", ""]
        lines += [f"- {r['statement']}" for r in undocumented if r["patch"] == latest]
    lines += ["", f"## 最新 {newest} 條", ""]
    for r in sorted(rows, key=lambda r: str(r["first_seen_at"]), reverse=True)[:newest]:
        lines.append(f"- {str(r['first_seen_at'])[:10]} · {LABEL_ZH[r['label']]} · {r['statement'][:90]}")
    # one row per test: a creator lead with a §8 row is listed once, as the §8 row
    queue = [r for r in rows if r["label"] != "in_game" and r["verdict"] in ("open", "holds", "partly") and r.get("test")
             and re.search(IN_GAME_TEST, str(r["test"]))
             and not (r["id"].startswith("creator:") and any(x.startswith("kb:") for x in r["related"]))]
    lines += ["", f"## 等遊戲內實測（{len(queue)} 條）", ""]
    for r in queue:
        lines.append(f"- {r['id']}：{r['statement'][:70]} — 測法：{str(r['test'])[:120]}")
    return "\n".join(lines) + "\n"


def _load(path: Path, default: Any) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return default


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("command", nargs="?", choices=["build", "report"], default="build")
    ap.add_argument("--check", action="store_true", help="validate the written ledger only")
    args = ap.parse_args()
    if args.check or args.command == "report":
        doc = _load(OUT_PATH, {})
        if args.command == "report":
            sys.stdout.write(report(doc))
            return 0
        errors = validate(doc)
        print("\n".join(errors) or f"intel-ledger: ok ({len(doc.get('rows', []))} rows)")
        return 1 if errors else 0
    now = os.environ.get("WASFUN_LEDGER_NOW") or datetime.now(timezone.utc).strftime("%Y-%m-%d")
    doc = build(_load(CLAIMS_PATH, []), KB_PATH.read_text(encoding="utf-8"), _load(UNDOCUMENTED_PATH, {}),
                _load(OUT_PATH, None), now)
    errors = validate(doc)
    if errors:
        print("\n".join(errors), file=sys.stderr)
        return 1
    OUT_PATH.write_text(json.dumps(doc, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    counts = {l: sum(1 for r in doc["rows"] if r["label"] == l) for l in LABELS}
    print(f"intel-ledger: {len(doc['rows'])} rows; labels {counts}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
