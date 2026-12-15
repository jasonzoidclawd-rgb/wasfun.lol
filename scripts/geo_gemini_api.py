#!/usr/bin/env python3
"""GEO answer share through the Gemini API (option 4 of the 11/20 plan).

Asks each question in data/seo/geo-questions.json to Gemini with Google Search
grounding. Track returned sources, sources attached to claims, and mentions
in complete answers separately. Posted in zh-TW on the open `geo-report` issue, with
every row in a hidden marker so the weekly browser run can compare.

Only the API is measured. Enabling Google Search does not guarantee a search.
Reference: https://ai.google.dev/api/generate-content (GroundingMetadata).

  GEMINI_API_KEY   an AI Studio key (free tier); without it the run posts a gap
  GEMINI_MODEL     optional, default gemini-flash-latest
"""

from __future__ import annotations

import argparse
import collections
import json
import math
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path
from typing import Any, Callable

ROOT = Path(__file__).resolve().parent.parent
QUESTIONS = ROOT / "data" / "seo" / "geo-questions.json"
API = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
DEFAULT_MODEL = "gemini-flash-latest"
# Keep the existing request budget. Quotas vary by project and model.
PAUSE_S = 7
MAX_WAIT_S = 60
MARKER = "geo-api-rows"

Post = Callable[[str, bytes, dict[str, str]], Any]


def http_post(url: str, body: bytes, headers: dict[str, str]) -> Any:
    request = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json", **headers}, method="POST")
    with urllib.request.urlopen(request, timeout=120) as response:
        return json.loads(response.read().decode("utf-8"))


def describe_error(exc: Exception) -> str:
    """Keep only bounded diagnostics. API messages can echo request details."""
    if not isinstance(exc, urllib.error.HTTPError):
        return type(exc).__name__
    try:
        error = json.loads(exc.read().decode("utf-8"))["error"]
        status = error.get("status", "")
        reason = status if re.fullmatch(r"[A-Z_]{1,50}", status) else ""
        if exc.code == 429 and re.search(r"\blimit:\s*0(?:\s|,|$)", error.get("message", "")):
            reason = "limit: 0"
    except Exception:  # noqa: BLE001 - the status alone is still a usable gap
        reason = ""
    return f"HTTP {exc.code}" + (f" ({reason})" if reason else "")


# After this many quota refusals in a row the rest would be refused too: stop asking.
MAX_429_IN_A_ROW = 3


def retry_seconds(value: str) -> int:
    """Retry-After can be a number of seconds or an HTTP date."""
    if not value:
        return 0
    try:
        if value.isdecimal():
            return int(value)
        return math.ceil((parsedate_to_datetime(value) - datetime.now(timezone.utc)).total_seconds())
    except (TypeError, ValueError, OverflowError):
        return 0


def source_host(web: dict[str, Any]) -> str | None:
    """Prefer the URI. Only use a domain title for Google's opaque links or a missing URI."""
    uri = web.get("uri")
    host = web.get("title") or ""
    if uri:
        try:
            url = urllib.parse.urlsplit(uri)
            if url.scheme not in ("http", "https") or not url.hostname or "\\" in url.netloc:
                return None
            if not (url.hostname == "vertexaisearch.cloud.google.com"
                    and url.path.startswith("/grounding-api-redirect/")):
                host = url.hostname
        except ValueError:
            return None
    host = host.lower().removesuffix(".")
    label = r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?"
    if not re.fullmatch(rf"(?:{label}\.)+{label}", host):
        return None
    if host == "wasfun.lol" or host.endswith(".wasfun.lol"):
        return "wasfun.lol"
    return host


def web_sources(metadata: dict[str, Any]) -> tuple[list[str], list[str]]:
    """Preserve original chunk indices, including duplicates and non-web chunks."""
    chunks = metadata.get("groundingChunks") or []
    hosts = [source_host(chunk["web"]) if chunk.get("web") else None for chunk in chunks]
    listed = list(dict.fromkeys(host for host in hosts if host))

    def position(support):
        segment = support.get("segment") or {}
        return segment.get("partIndex", 0), segment.get("startIndex", 0)

    cited = {}
    for support in sorted(metadata.get("groundingSupports") or [], key=position):
        if not support.get("segment"):
            continue
        for index in support.get("groundingChunkIndices") or []:
            if type(index) is not int or not 0 <= index < len(hosts):
                return listed, []
            if "web" in chunks[index]:
                if not hosts[index]:
                    # Dropping an unknown domain could create a false first or a false miss.
                    return listed, []
                cited[hosts[index]] = None
    return listed, list(cited)


def row_from_answer(question: dict[str, Any], answer: dict[str, Any], *, run: int, at: str) -> dict[str, Any]:
    row = {"id": question["id"], "engine": "gemini-api", "kind": "api", "run": run, "at": at,
           "model": answer.get("modelVersion")}
    candidate = (answer.get("candidates") or [{}])[0]
    parts = (candidate.get("content") or {}).get("parts") or []
    text = " ".join(p["text"] for p in parts if p.get("text") and not p.get("thought")).strip()
    if not text or candidate.get("finishReason") != "STOP":
        return {**row, "wasfun": None, "error": "empty, blocked or incomplete answer"}
    metadata = candidate.get("groundingMetadata") or {}
    sites, cited = web_sources(metadata)
    # Keep the historical source-list fields in the marker for offline comparisons.
    rank = sites.index("wasfun.lol") + 1 if "wasfun.lol" in sites else None
    return {
        **row, "searched": bool(metadata.get("webSearchQueries") or sites), "sites": sites,
        "wasfun": rank is not None, "rank": rank, "citedSites": cited,
        "wasfunCited": "wasfun.lol" in cited if cited else None,
        "wasfunInAnswerText": bool(re.search(r"(?<![\w-])wasfun(?:\.lol)?(?![\w-]|\.[a-z0-9])", text, re.I | re.ASCII)),
        "answer": " ".join(text.split())[:300],
    }


def run(questions: list[dict[str, Any]], key: str, *, runs: int = 2, model: str = DEFAULT_MODEL,
        post: Post = http_post, sleep: Callable[[float], None] = time.sleep) -> list[dict[str, Any]]:
    rows = []
    refused_in_a_row = 0
    pause = 0
    stop = None
    for n in range(1, runs + 1):
        for question in questions:
            if pause and not stop:
                sleep(pause)
            at = datetime.now(timezone.utc).isoformat(timespec="seconds")
            gap = {"id": question["id"], "engine": "gemini-api", "kind": "api", "run": n, "at": at, "wasfun": None}
            if stop:
                rows.append({**gap, "error": stop, "skipped": True})
                continue
            pause = PAUSE_S
            body = json.dumps({"contents": [{"parts": [{"text": question["q"]}]}], "tools": [{"google_search": {}}]}).encode()
            try:
                answer = post(API.format(model=model), body, {"x-goog-api-key": key})
                rows.append(row_from_answer(question, answer, run=n, at=at))
                refused_in_a_row = 0
            except Exception as exc:  # noqa: BLE001 - one failed question is a gap, the rest still run
                is_quota = isinstance(exc, urllib.error.HTTPError) and exc.code == 429
                refused_in_a_row = refused_in_a_row + 1 if is_quota else 0
                reason = describe_error(exc)
                rows.append({**gap, "error": reason})
                if is_quota:
                    # Slow down before the next question. Never add requests or change model.
                    retry = (exc.headers or {}).get("Retry-After", "")
                    pause = max(PAUSE_S * 2 ** refused_in_a_row, retry_seconds(retry))
                    if "limit: 0" in reason or pause > MAX_WAIT_S:
                        stop = "not asked after quota limit or long Retry-After"
                    elif refused_in_a_row >= MAX_429_IN_A_ROW:
                        stop = f"not asked after {MAX_429_IN_A_ROW} HTTP 429 in a row"
                elif isinstance(exc, urllib.error.HTTPError) and exc.code in (401, 403, 404):
                    stop = f"not asked after HTTP {exc.code} for this key or model"
    return rows


def render(rows: list[dict[str, Any]], *, model: str | None, missing_key: bool = False) -> str:
    now = datetime.now(timezone.utc)
    lines = [f"## Gemini API 答案佔有率 · {now:%Y-%m-%d}", ""]
    if missing_key:
        return "\n".join(lines + ["- 尚未設定 `GEMINI_API_KEY`，這次沒有跑。", ""])
    lang = {q["id"]: q["lang"] for q in json.loads(QUESTIONS.read_text(encoding="utf-8"))}
    answered = [r for r in rows if not r.get("error")]
    failed = [r for r in rows if r.get("error")]
    skipped = sum(bool(r.get("skipped") or r["error"].startswith("not asked ")) for r in failed)
    lines.append(f"模型 {model or '?'}，允許使用 Google 搜尋。僅測 Gemini API，未驗證。")
    lines.append(f"- 已送出 {len(rows) - skipped} 題次，未送出 {skipped} 題次，完整回答 {len(answered)} 題次。")
    if not answered:
        lines.append("- **沒有取得完整答案，無法計算引用率。**")
        if any(r["error"].startswith("HTTP 429") for r in failed):
            lines.append("- 配額或請求速率受限。請查看 [AI Studio 配額](https://ai.dev/rate-limit)。")
    else:
        lines.append("引用率只計能對應到回答段落的網頁來源。首個引用依回答順序計算，與搜尋排名無關。")
        lines.append("來源清單和正文點名以完整回答為分母。")
    groups = collections.defaultdict(list)
    for row in answered:
        groups["全部"].append(row)
        groups[lang.get(row["id"], row["id"][:2])].append(row)
    for name, items in groups.items():
        known = [r for r in items if r.get("wasfunCited") is not None]
        cited = sum(r["wasfunCited"] for r in known)
        first = sum(r["citedSites"][0] == "wasfun.lol" for r in known)
        listed = sum(bool(r["wasfun"]) for r in items)
        named = sum(bool(r["wasfunInAnswerText"]) for r in items)
        rate = f"引用 wasfun.lol {cited}/{len(known)}，首個引用 {first}" if known else "沒有可判讀的網頁引用"
        lines.append(f"- {name}：{rate}，來源清單出現 {listed}/{len(items)}，正文點名 {named}/{len(items)}")
    by_question = collections.defaultdict(list)
    for row in rows:
        by_question[row["id"]].append(row.get("wasfunCited"))
    review = [qid for qid, results in by_question.items()
              if len(results) > 1 and all(result is False for result in results)]
    if review:
        lines.append("- 每輪都只引用其他網站的題號：" + " ".join(review))
    no_search = [r["id"] for r in answered if not r["searched"]]
    if no_search:
        lines.append("- 未見搜尋紀錄：" + " ".join(dict.fromkeys(no_search)))
    if failed:
        lines.append(f"- 沒答到（不算進分母）：{len(failed)} 題次")
        by_error = collections.defaultdict(list)
        for row in failed:
            by_error[row["error"]].append(row["id"])
        for error, ids in by_error.items():
            lines.append(f"  - {error}：" + " ".join(dict.fromkeys(ids)))
    rivals = collections.Counter(s for r in answered for s in r.get("citedSites", []) if s != "wasfun.lol")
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
    rows = []
    if not key:
        body = render([], model=None, missing_key=True)
    else:
        rows = run(json.loads(QUESTIONS.read_text(encoding="utf-8")), key, runs=args.runs, model=model)
        body = render(rows, model=next((r.get("model") for r in rows if r.get("model")), model))
    Path(args.out).write_text(body, encoding="utf-8")
    summary = body.split(f"<!-- {MARKER} ", 1)[0]
    if path := os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(path, "a", encoding="utf-8") as output:
            output.write(summary)
        if not any(row.get("wasfunCited") is not None for row in rows):
            print("::warning::GEO citation share unavailable. See the job summary.")
    print(summary)
    return 0


if __name__ == "__main__":
    sys.exit(main())
