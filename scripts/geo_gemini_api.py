#!/usr/bin/env python3
"""GEO answer share through the free Gemini API (option 4 of the 11/20 plan).

Asks each question in data/seo/geo-questions.json to Gemini with Google Search
grounding and records which web sources the answer was grounded on, whether
wasfun.lol is one of them (and at what position), and whether the answer text
names it. Posted in zh-TW as a comment on the open `geo-report` issue, with
every row in a hidden marker so the weekly browser run can compare.

This measures the API, not the Gemini app players use: the app often answers
without searching, the API is told to search. Labelled unverified (our method).

  GEMINI_API_KEY   an AI Studio key (free tier); without it the run posts a gap
  GEMINI_MODEL     optional, default gemini-flash-latest
"""

from __future__ import annotations

import argparse
import collections
import json
import os
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable

ROOT = Path(__file__).resolve().parent.parent
QUESTIONS = ROOT / "data" / "seo" / "geo-questions.json"
API = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
DEFAULT_MODEL = "gemini-flash-latest"
# The free tier allows a few requests a minute; one question every 7 s stays under 10 per minute.
PAUSE_S = 7
MARKER = "geo-api-rows"

Post = Callable[[str, bytes, dict[str, str]], Any]


def http_post(url: str, body: bytes, headers: dict[str, str]) -> Any:
    request = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json", **headers}, method="POST")
    with urllib.request.urlopen(request, timeout=120) as response:
        return json.loads(response.read().decode("utf-8"))


def describe_error(exc: Exception) -> str:
    """HTTP status plus the API's own reason (which quota, which model), never the request."""
    if not isinstance(exc, urllib.error.HTTPError):
        return type(exc).__name__
    try:
        reason = json.loads(exc.read().decode("utf-8")).get("error", {}).get("message", "")
    except Exception:  # noqa: BLE001 - the status alone is still a usable gap
        reason = ""
    reason = " ".join(reason.split())[:240]
    return f"HTTP {exc.code}" + (f" ({reason})" if reason else "")


# After this many quota refusals in a row the rest would be refused too: stop asking.
MAX_429_IN_A_ROW = 3


def row_from_answer(question: dict[str, Any], answer: dict[str, Any], *, run: int, at: str) -> dict[str, Any]:
    candidate = (answer.get("candidates") or [{}])[0]
    text = " ".join(p.get("text", "") for p in (candidate.get("content") or {}).get("parts") or [])
    chunks = (candidate.get("groundingMetadata") or {}).get("groundingChunks") or []
    sites = list(dict.fromkeys((c.get("web") or {}).get("title") or "?" for c in chunks if c.get("web")))
    rank = next((i for i, s in enumerate(sites, start=1) if "wasfun" in s.lower()), None)
    return {
        "id": question["id"], "engine": "gemini-api", "kind": "api", "run": run, "at": at,
        "model": answer.get("modelVersion"), "searched": bool(sites), "sites": sites,
        "wasfun": rank is not None, "rank": rank, "wasfunInAnswerText": "wasfun" in text.lower(),
        "answer": " ".join(text.split())[:300],
    }


def run(questions: list[dict[str, Any]], key: str, *, runs: int = 2, model: str = DEFAULT_MODEL,
        post: Post = http_post, sleep: Callable[[float], None] = time.sleep) -> list[dict[str, Any]]:
    rows = []
    refused_in_a_row = 0
    for n in range(1, runs + 1):
        for question in questions:
            at = datetime.now(timezone.utc).isoformat(timespec="seconds")
            if refused_in_a_row >= MAX_429_IN_A_ROW:
                rows.append({"id": question["id"], "engine": "gemini-api", "kind": "api", "run": n, "at": at,
                             "error": f"not asked after {MAX_429_IN_A_ROW} HTTP 429 in a row", "wasfun": None})
                continue
            body = json.dumps({"contents": [{"parts": [{"text": question["q"]}]}], "tools": [{"google_search": {}}]}).encode()
            try:
                answer = post(API.format(model=model), body, {"x-goog-api-key": key})
                rows.append(row_from_answer(question, answer, run=n, at=at))
                refused_in_a_row = 0
            except Exception as exc:  # noqa: BLE001 - one failed question is a gap, the rest still run
                is_quota = isinstance(exc, urllib.error.HTTPError) and exc.code == 429
                refused_in_a_row = refused_in_a_row + 1 if is_quota else 0
                rows.append({"id": question["id"], "engine": "gemini-api", "kind": "api", "run": n, "at": at,
                             "error": describe_error(exc), "wasfun": None})
            sleep(PAUSE_S)
    return rows


def render(rows: list[dict[str, Any]], *, model: str | None, missing_key: bool = False) -> str:
    now = datetime.now(timezone.utc)
    lines = [f"## Gemini API 答案佔有率 · {now:%Y-%m-%d}", ""]
    if missing_key:
        return "\n".join(lines + ["- 尚未設定 `GEMINI_API_KEY`，這次沒有跑。", ""])
    lang = {q["id"]: q["lang"] for q in json.loads(QUESTIONS.read_text(encoding="utf-8"))}
    answered = [r for r in rows if not r.get("error")]
    failed = [r for r in rows if r.get("error")]
    lines.append(f"模型 {model or '?'}，每題開 Google 搜尋。這是 API，不是玩家用的 Gemini app；自己的方法，未驗證。")
    groups = collections.defaultdict(list)
    for row in answered:
        groups["全部"].append(row)
        groups[lang.get(row["id"], row["id"][:2])].append(row)
    for name in ["全部"] + sorted(k for k in groups if k != "全部"):
        items = groups[name]
        cited = sum(bool(r["wasfun"]) for r in items)
        named = sum(bool(r["wasfunInAnswerText"]) for r in items)
        first = sum(r["rank"] == 1 for r in items)
        lines.append(f"- {name}：引用 wasfun.lol {cited}/{len(items)}，正文點名 {named}，第一個來源 {first}")
    no_search = [r["id"] for r in answered if not r["searched"]]
    if no_search:
        lines.append("- 沒上網查：" + " ".join(dict.fromkeys(no_search)))
    if failed:
        lines.append(f"- 沒答到（不算進分母）：{len(failed)} 題次")
        by_error = collections.defaultdict(list)
        for row in failed:
            by_error[row["error"]].append(row["id"])
        for error, ids in by_error.items():
            lines.append(f"  - {error}：" + " ".join(dict.fromkeys(ids)))
    rivals = collections.Counter(s for r in answered for s in r["sites"] if "wasfun" not in s.lower())
    if rivals:
        lines.append("- 最常被引用的別家（題次）：" + "、".join(f"{s} {n}" for s, n in rivals.most_common(8)))
    payload = json.dumps(rows, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c").replace(">", "\\u003e")
    lines += ["", f"<!-- {MARKER} {payload} -->", ""]
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--out", required=True)
    parser.add_argument("--runs", type=int, default=2)
    args = parser.parse_args(argv)
    key = os.environ.get("GEMINI_API_KEY")
    model = os.environ.get("GEMINI_MODEL") or DEFAULT_MODEL
    if not key:
        body = render([], model=None, missing_key=True)
    else:
        rows = run(json.loads(QUESTIONS.read_text(encoding="utf-8")), key, runs=args.runs, model=model)
        body = render(rows, model=next((r.get("model") for r in rows if r.get("model")), model))
    Path(args.out).write_text(body, encoding="utf-8")
    print(body)
    return 0


if __name__ == "__main__":
    sys.exit(main())
