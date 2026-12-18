#!/usr/bin/env python3
"""Daily traffic report for wasfun.lol, written in zh-TW for the owner.

Vercel Web Analytics has no API on the Hobby plan (the query endpoints answer
404 "Web Analytics not found"), so visits come from Microsoft Clarity's Data
Export API instead. The other sections are signals we already own:

  visits      Clarity project-live-insights, the last 24 hours (CLARITY_API_TOKEN)
  overlay     GitHub release asset download counts in wasfun.lol-releases
  accounts    Supabase auth users, overlay devices (member and anonymous install
              keys), games uploaded by the overlay's game sharing
  search      Google Search Console, optional (GSC_SERVICE_ACCOUNT_JSON)
  bing        Bing Webmaster Tools, optional (BING_WEBMASTER_API_KEY). Bing's
              index also answers ChatGPT search and Copilot, which already
              send visitors, so its queries are the closest free view of them.

Every section is independent: a missing secret or a failing source prints a
line saying so and the rest of the report still goes out.

The report is posted as a comment on one tracking issue. The previous comment
carries the numbers it was built from in a hidden marker, so the next run can
show day-over-day changes without committing anything to the repository
(a commit to main would start a Vercel deploy).
"""

from __future__ import annotations

from supabase_service_auth import supabase_service_headers

import argparse
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, datetime, timedelta, timezone
from typing import Any, Callable
from zoneinfo import ZoneInfo

TAIPEI = timezone(timedelta(hours=8))
STATE_MARKER = "traffic-report-state"
STATE_RE = re.compile(r"<!--\s*" + STATE_MARKER + r"\s+(\{.*?\})\s*-->", re.S)

CLARITY_URL = "https://www.clarity.ms/export-data/api/v1/project-live-insights"
# Clarity allows 10 Export API requests per project, and the runs of 11/19 to
# 11/21 show the 10 count over a rolling 24 hours, not a calendar day: the
# 11/20 22:36Z report got HTTP 429 on its third request after 8 in the
# previous 23h37m (11/19 22:59Z report 4, 11/20 12:41Z refresh 4). Scheduled
# runs start hours late and drift, so one 24-hour window can hold two daily
# reports and a midday refresh. Every run therefore makes 3 requests, and the
# worst window costs 9. Breakdowns are read from requests that ask for two
# dimensions at once and summed over the other one. That sum is exact for
# session counts because a session has one country, one device and one visit
# source. Users are summed only over device, and Clarity counts a user per
# browser, so that sum stays a distinct count. The first live run after the
# change verifies the shape of the two-dimension answer.
# (dimensions requested together, breakdowns read from the answer)
CLARITY_REQUESTS = (
    (("Country/Region", "Device"), ("Country/Region", "Device")),
    (("Source",), ("Source",)),
    (("Source", "URL"), ("URL",)),
)
# These answers also feed the AI-referred visits section, so they are kept.
RAW_KEPT = {("Source",): "source", ("Source", "URL"): "source_url"}
# The first live run showed that "Country/Region" is not accepted as a
# dimension (the API silently answers with one overall row), so the request
# says "Country".
CLARITY_REQUEST_NAME = {"Country/Region": "Country"}
RELEASES_REPO = "jasonzoidclawd-rgb/wasfun.lol-releases"
GSC_SITE_DEFAULT = "sc-domain:wasfun.lol"
# Search Console publishes a day's data two to three days late.
GSC_LAG_DAYS = 3
TOP_N = 8
BING_API = "https://ssl.bing.com/webmaster/api.svc/json/"
BING_DATE_RE = re.compile(r"/Date\((-?\d+)")
# Bing keeps query and page rows in weekly buckets; the report reads the newest
# two weeks so a bucket that just closed is never the only one shown.
BING_RECENT_DAYS = 14
REPORT_PAGE_SIZE = 500

Fetch = Callable[[str, dict[str, str]], Any]


def http_json(url: str, headers: dict[str, str]) -> Any:
    request = urllib.request.Request(url, headers={"User-Agent": "wasfun-traffic-report", **headers})
    with urllib.request.urlopen(request, timeout=60) as response:
        return json.loads(response.read(16 * 1024 * 1024).decode("utf-8"))


def as_number(value: Any) -> float:
    try:
        return float(value)
    except (TypeError, ValueError):
        return 0.0


# ── Clarity ──────────────────────────────────────────────────────────────────


def clarity_rows(payload: Any, metric: str = "Traffic") -> list[dict[str, Any]]:
    for entry in payload if isinstance(payload, list) else []:
        if isinstance(entry, dict) and entry.get("metricName") == metric:
            return [row for row in entry.get("information") or [] if isinstance(row, dict)]
    return []


def traffic_numbers(row: dict[str, Any]) -> tuple[float, float, float]:
    sessions = as_number(row.get("totalSessionCount"))
    bots = as_number(row.get("totalBotSessionCount"))
    # The API spells it "distantUserCount"; accept the corrected spelling too.
    users = as_number(row.get("distinctUserCount", row.get("distantUserCount")))
    return sessions, bots, users


# Columns of a Traffic row that are numbers, never the dimension label.
METRIC_KEYS = {
    "totalsessioncount", "totalbotsessioncount", "distinctusercount", "distantusercount",
    "pagespersession", "pagespersessionpercentage", "subtotal",
}
LABEL_ALIASES = {"country/region": ("country", "countryregion"), "url": ("url", "pageurl"), "device": ("device", "devicetype")}


def normalize_key(name: Any) -> str:
    return re.sub(r"[^a-z0-9]", "", str(name).lower())


def row_label(row: dict[str, Any], dimension: str) -> str:
    """The row's dimension value. The API names the column after its own
    spelling of the dimension (not always the one the request used), so match
    loosely and fall back to the one non-metric column."""
    wanted = {normalize_key(dimension), *map(normalize_key, LABEL_ALIASES.get(dimension.lower(), ()))}
    candidates = {
        normalize_key(k): v
        for k, v in row.items()
        if normalize_key(k) not in METRIC_KEYS and isinstance(v, str) and not re.fullmatch(r"[\d.]+", v)
    }
    for key in wanted:
        if candidates.get(key):
            return str(candidates[key])
    if len(candidates) == 1:
        (only,) = candidates.values()
        if only:
            return str(only)
    if any(normalize_key(k) in wanted for k in row):
        return "(直接／未標示)"  # the row has the column but no value, e.g. visits without a referrer
    return "(整體，未分類)" if not candidates else "(欄位 " + ",".join(sorted(map(str, row))) + ")"


def breakdown(rows: list[dict[str, Any]], dimension: str) -> list[dict[str, Any]]:
    """Rows per value of one dimension. When the request asked for more than
    one dimension, rows with the same value are summed over the others."""
    totals: dict[str, dict[str, Any]] = {}
    for row in rows:
        sessions, bots, users = traffic_numbers(row)
        key = row_label(row, dimension)
        item = totals.setdefault(key, {"key": key, "sessions": 0, "bots": 0, "users": 0})
        item["sessions"] += int(sessions)
        item["bots"] += int(bots)
        item["users"] += int(users)
    return sorted(totals.values(), key=lambda item: (-item["sessions"], item["key"]))


def clarity_query(dimensions: tuple[str, ...]) -> str:
    params: dict[str, Any] = {"numOfDays": 1}
    for index, dimension in enumerate(dimensions, start=1):
        params[f"dimension{index}"] = CLARITY_REQUEST_NAME.get(dimension, dimension)
    return urllib.parse.urlencode(params)


CLARITY_DAILY_LIMIT = 10
VITALS_RE = re.compile(r"<!--\s*traffic-vitals-reading\s+(\{.*?\})\s*-->", re.S)


def clarity_budget(recent: str | None, now: datetime) -> int:
    """Clarity requests this run may still make: the limit minus what the
    runs of the last 24 hours spent, read from the readings they posted.
    Scheduled runs start hours late, and on 12/16 four of them fell inside
    one 24-hour window, so the fourth went over the limit (HTTP 429)."""
    used = 0
    for match in VITALS_RE.finditer(recent or ""):
        try:
            state = json.loads(match.group(1))
            at = datetime.fromisoformat(state["at"])
        except (ValueError, KeyError, TypeError):
            continue
        if timedelta(0) <= now - at < timedelta(hours=24):
            # Readings from before the count was recorded spent a full run.
            used += int(state.get("clarityRequests", len(CLARITY_REQUESTS)))
    return max(0, CLARITY_DAILY_LIMIT - used)


def collect_clarity(token: str | None, fetch: Fetch = http_json, budget: int = len(CLARITY_REQUESTS)) -> dict[str, Any]:
    if not token:
        return {"status": "missing_secret"}
    result: dict[str, Any] = {"status": "ok", "breakdowns": {}, "requests": 0}
    # The first request carries the session totals, so a short budget keeps it.
    for dimensions, feeds in CLARITY_REQUESTS:
        if result["requests"] >= budget:
            skipped = "skipped: Clarity's 10 requests in 24 hours are used up"
            for dimension in feeds:
                result["breakdowns"][dimension] = {"error": skipped}
            if dimensions in RAW_KEPT:
                result[RAW_KEPT[dimensions]] = {"error": skipped}
            continue
        result["requests"] += 1
        try:
            payload = fetch(f"{CLARITY_URL}?{clarity_query(dimensions)}", {"Authorization": f"Bearer {token}"})
        except Exception as exc:  # noqa: BLE001 - one failing request must not sink the report
            for dimension in feeds:
                result["breakdowns"][dimension] = {"error": describe_error(exc)}
            if dimensions in RAW_KEPT:
                result[RAW_KEPT[dimensions]] = {"error": describe_error(exc)}
            continue
        rows = clarity_rows(payload)
        for dimension in feeds:
            result["breakdowns"][dimension] = {"rows": breakdown(rows, dimension)}
        if dimensions in RAW_KEPT:
            result[RAW_KEPT[dimensions]] = {"payload": payload}
    countries = result["breakdowns"].get("Country/Region", {}).get("rows")
    if countries is None:
        errors = [b.get("error") for b in result["breakdowns"].values() if b.get("error")]
        return {**result, "status": "error", "error": errors[0] if errors else "no data"}
    # Each session belongs to exactly one country, so the country rows sum to the total.
    result["sessions"] = sum(row["sessions"] for row in countries)
    result["bots"] = sum(row["bots"] for row in countries)
    result["users"] = sum(row["users"] for row in countries)
    return result


# ── AI-referred visits (GEO) ─────────────────────────────────────────────────

# Visit sources that are AI assistants answering a person's question. ChatGPT
# tags the links it shows with utm_source=chatgpt.com, which Clarity reports as
# the source even when the browser sends no referrer. Visits from AI apps that
# send neither land in "direct", so the AI count is a floor, not the total.
AI_SOURCE_RE = re.compile(
    r"chatgpt|openai|perplexity|gemini|bard|copilot|claude|deepseek|doubao|kimi|grok|poe\.com|you\.com|meta\.ai|mistral",
    re.I,
)
COMPARE_SOURCES = (("Google", re.compile(r"google", re.I)), ("Bing", re.compile(r"bing", re.I)))
# Clarity metrics other than Traffic whose rows may carry the Source label.
QUALITY_METRICS = ("EngagementTime", "ScrollDepth")


def source_group(source: str) -> str | None:
    if AI_SOURCE_RE.search(source):
        return "AI"
    for name, pattern in COMPARE_SOURCES:
        if pattern.search(source) and not AI_SOURCE_RE.search(source):
            return name
    return None


def numeric_fields(row: dict[str, Any]) -> dict[str, float]:
    out = {}
    for key, value in row.items():
        if normalize_key(key) in {"source", "url", "pageurl"}:
            continue
        if isinstance(value, (int, float)) or (isinstance(value, str) and re.fullmatch(r"-?[\d.]+", value)):
            out[key] = float(value)
    return out


def collect_ai_quality(clarity: dict[str, Any]) -> dict[str, Any]:
    """The GEO section, read from answers collect_clarity already fetched (no
    request of its own). Sessions, pages per session, engagement time and
    scroll depth per visit source come from the Source answer, one row per
    source. The Source x URL answer only lists which pages AI visitors read:
    a session that views three pages is in three of its rows, so its rows
    never sum to a source's sessions (the 11/22 report showed Google 8 and
    Bing 8 from it against 6 and 4 sessions)."""
    if clarity.get("status") == "missing_secret":
        return {"status": "missing_secret"}
    answer = clarity.get("source") or {"error": clarity.get("error") or "no data"}
    if "payload" not in answer:
        return {"status": "error", "error": answer.get("error")}
    payload = answer["payload"]
    metrics = sorted({e.get("metricName") for e in payload if isinstance(e, dict) and e.get("metricName")}) if isinstance(payload, list) else []
    groups: dict[str, dict[str, Any]] = {}
    ai_sources: dict[str, int] = {}
    for row in clarity_rows(payload):
        source = row_label(row, "Source")
        group = source_group(source)
        if not group:
            continue
        sessions, _, _ = traffic_numbers(row)
        bucket = groups.setdefault(group, {"sessions": 0, "pages_weighted": 0.0, "pages_sessions": 0})
        bucket["sessions"] += int(sessions)
        pages = row.get("pagesPerSessionPercentage", row.get("pagesPerSession"))
        if pages is not None:
            bucket["pages_weighted"] += as_number(pages) * sessions
            bucket["pages_sessions"] += int(sessions)
        if group == "AI":
            ai_sources[source] = ai_sources.get(source, 0) + int(sessions)
    for bucket in groups.values():
        weighted, weight = bucket.pop("pages_weighted"), bucket.pop("pages_sessions")
        bucket["pages_per_session"] = round(weighted / weight, 2) if weight else None
    quality: dict[str, Any] = {}
    for metric in QUALITY_METRICS:
        per_source = {}
        for row in clarity_rows(payload, metric):
            source = row_label(row, "Source")
            if source_group(source):
                per_source.setdefault(source, numeric_fields(row))
        quality[metric] = per_source
    pages_answer = clarity.get("source_url") or {}
    ai_pages: dict[str, int] | None = None
    if "payload" in pages_answer:
        ai_pages = {}
        for row in clarity_rows(pages_answer["payload"]):
            if source_group(row_label(row, "Source")) == "AI":
                url = row_label(row, "URL")
                ai_pages[url] = ai_pages.get(url, 0) + int(traffic_numbers(row)[0])
    return {
        "status": "ok",
        "metrics": metrics,
        "groups": groups,
        "ai_sources": sorted(({"key": k, "sessions": v} for k, v in ai_sources.items()), key=lambda r: (-r["sessions"], r["key"])),
        "ai_pages": None if ai_pages is None else sorted(
            ({"key": k, "sessions": v} for k, v in ai_pages.items()), key=lambda r: (-r["sessions"], r["key"])),
        "ai_pages_error": pages_answer.get("error"),
        "quality": quality,
    }


def render_ai_quality(ai: dict[str, Any], previous: dict[str, Any]) -> list[str]:
    lines = ["### AI 來源訪客（GEO）"]
    if ai.get("status") == "missing_secret":
        return lines + ["- 尚未設定 `CLARITY_API_TOKEN`，這段先跳過。", ""]
    if ai.get("status") != "ok":
        return lines + [f"- ⚠️ 讀取失敗：{ai.get('error')}", ""]
    groups = ai["groups"]
    ai_group = groups.get("AI", {"sessions": 0, "pages_per_session": None})
    prev = (previous.get("ai_visits") or {}).get("sessions")
    by_source = "、".join(f"{r['key']} {r['sessions']}" for r in ai["ai_sources"][:6]) or "無"
    lines.append(f"- AI 助手帶來的工作階段 {ai_group['sessions']}{change(ai_group['sessions'], prev)}（{by_source}）")
    lines.append("- 從 AI app 點進來但沒帶來源的訪客會算進「直接」，所以這是下限。")
    compare = "、".join(f"{name} {groups[name]['sessions']}" for name, _ in COMPARE_SOURCES if name in groups) or "無"
    lines.append(f"- 對照：{compare}")
    pages = [f"{name} {groups[name]['pages_per_session']}" for name in ("AI", *dict(COMPARE_SOURCES)) if groups.get(name, {}).get("pages_per_session") is not None]
    lines.append(f"- 每工作階段頁數（Clarity 原值）：{'、'.join(pages)}" if pages else "- 每工作階段頁數：缺口，Clarity 這次沒回這個欄位")
    for metric, title in (("EngagementTime", "停留時間"), ("ScrollDepth", "捲動深度")):
        rows = ai["quality"].get(metric) or {}
        if rows:
            shown = "；".join(
                f"{source} " + "，".join(f"{k} {v:g}" for k, v in fields.items()) for source, fields in list(rows.items())[:6]
            )
            lines.append(f"- {title}（Clarity 原值，單位未驗證）：{shown}")
        else:
            lines.append(f"- {title}：缺口，Clarity 沒有按來源回傳 {metric}（這次回傳的指標：{'、'.join(ai['metrics']) or '無'}）")
    if ai["ai_pages"] is None:
        lines.append(f"- AI 訪客看過的頁面：⚠️ {ai.get('ai_pages_error') or '沒有資料'}")
    elif ai["ai_pages"]:
        lines.append("- AI 訪客看過的頁面（看過該頁的工作階段，一個工作階段可算進多頁）")
        lines.extend(top_lines(ai["ai_pages"], lambda r: f"`{short_url(r['key'])}` {r['sessions']}"))
    lines.append("")
    return lines


# ── Overlay downloads ────────────────────────────────────────────────────────


def summarize_releases(releases: list[dict[str, Any]]) -> dict[str, Any]:
    per_release = []
    installers = update_checks = 0
    for release in sorted(releases, key=lambda r: str(r.get("published_at") or ""), reverse=True):
        if release.get("draft"):
            continue
        assets = release.get("assets") or []
        setup = sum(
            int(a.get("download_count") or 0)
            for a in assets
            if str(a.get("name", "")).endswith((".exe", ".dmg", ".msi", ".zip")) and not str(a.get("name", "")).endswith(".sig")
        )
        checks = sum(int(a.get("download_count") or 0) for a in assets if a.get("name") == "latest.json")
        installers += setup
        update_checks += checks
        per_release.append({"tag": release.get("tag_name"), "installers": setup, "update_checks": checks})
    return {"status": "ok", "installers": installers, "update_checks": update_checks, "releases": per_release}


def collect_downloads(token: str | None, fetch: Fetch = http_json) -> dict[str, Any]:
    headers = {"Accept": "application/vnd.github+json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    try:
        releases = fetch(f"https://api.github.com/repos/{RELEASES_REPO}/releases?per_page=100", headers)
    except Exception as exc:  # noqa: BLE001
        return {"status": "error", "error": describe_error(exc)}
    return summarize_releases(releases if isinstance(releases, list) else [])


# ── Accounts ─────────────────────────────────────────────────────────────────


def parse_time(value: Any) -> datetime | None:
    if not value:
        return None
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None


def report_rows(url: str, headers: dict[str, str], fetch: Fetch):
    """Page an ordered PostgREST result. All activity queries have a fixed cutoff."""
    offset = 0
    while True:
        page = fetch(f"{url}&limit={REPORT_PAGE_SIZE}&offset={offset}", headers)
        yield from page
        if len(page) < REPORT_PAGE_SIZE:
            return
        offset += len(page)


def collect_accounts(url: str | None, key: str | None, now: datetime, fetch: Fetch = http_json) -> dict[str, Any]:
    if not url or not key:
        return {"status": "missing_secret"}
    base = url.rstrip("/")
    headers = supabase_service_headers(key)
    since = now - timedelta(hours=24)
    try:
        payload = fetch(f"{base}/auth/v1/admin/users?page=1&per_page=1000", headers)
        users = payload.get("users", []) if isinstance(payload, dict) else payload
        devices = list(report_rows(f"{base}/rest/v1/devices?select=id,kind,linked_at&order=id", headers, fetch))
        start = urllib.parse.quote((now - timedelta(days=7)).isoformat(), safe="")
        end = urllib.parse.quote(now.isoformat(), safe="")
        games = list(report_rows(
            f"{base}/rest/v1/ingested_games?select=ingested_at&order=ingested_at,game_hash"
            f"&ingested_at=gte.{start}&ingested_at=lt.{end}", headers, fetch,
        ))
        receipts = report_rows(
            f"{base}/rest/v1/telemetry_batches?select=device_id,created_at&order=created_at,id"
            f"&created_at=gte.{start}&created_at=lt.{end}", headers, fetch,
        )
        uploaders = set()
        daily_uploaders = set()
        for receipt in receipts:
            uploaders.add(receipt["device_id"])
            if parse_time(receipt["created_at"]) >= since:
                daily_uploaders.add(receipt["device_id"])
    except Exception as exc:  # noqa: BLE001
        return {"status": "error", "error": describe_error(exc)}

    def recent(rows: list[dict[str, Any]], field: str) -> int:
        return sum(1 for row in rows if (parse_time(row.get(field)) or datetime.min.replace(tzinfo=timezone.utc)) >= since)

    anonymous = [d for d in devices if d.get("kind") == "anonymous"]
    # Count games with a non-empty recorded grade, once per device and game.
    # The ingestion clock also covers delayed uploads; it is not a play-day clock.
    try:
        rounds = report_rows(
            f"{base}/rest/v1/telemetry_round_choices?select=game_hash,shown_tiers,"
            "telemetry_matches!inner(telemetry_batches!inner(device_id))"
            "&shown_tiers=not.is.null&order=game_hash,round"
            f"&telemetry_matches.ingested_at=gte.{start}&telemetry_matches.ingested_at=lt.{end}",
            headers, fetch,
        )
        grades_by_device: dict[str, set[str]] = {}
        for row in rounds:
            if any(row["shown_tiers"]):
                device = row["telemetry_matches"]["telemetry_batches"]["device_id"]
                grades_by_device.setdefault(device, set()).add(row["game_hash"])
        badges = {"devices": len(grades_by_device),
                  "games": sum(map(len, grades_by_device.values())),
                  "repeat_devices": sum(len(games_seen) >= 2 for games_seen in grades_by_device.values())}
    except Exception as exc:  # Grade records may be unavailable on older deployments.
        badges = {"error": describe_error(exc)}
    return {
        "status": "ok",
        "users": len(users),
        "new_users": recent(users, "created_at"),
        "signed_in": recent(users, "last_sign_in_at"),
        "devices": len(devices) - len(anonymous),
        "new_devices": recent([d for d in devices if d.get("kind") != "anonymous"], "linked_at"),
        "uploading_linked_devices_24h": sum(d["id"] in daily_uploaders for d in devices if d.get("kind") != "anonymous"),
        "anonymous_devices": len(anonymous),
        "new_anonymous_devices": recent(anonymous, "linked_at"),
        "uploading_anonymous_devices_24h": sum(d["id"] in daily_uploaders for d in anonymous),
        "games": recent(games, "ingested_at"),
        "games_7d": len(games),
        "uploaders_7d": len(uploaders),
        "badges_7d": badges,
    }


# ── Search Console (optional) ────────────────────────────────────────────────


def summarize_gsc_pages(
    page_rows: list[dict[str, Any]],
    page_query_rows: list[dict[str, Any]],
    limit: int = 25,
) -> list[dict[str, Any]]:
    """14-day Search Console pages paired with up to 3 top queries per page."""
    by_path: dict[str, dict[str, float]] = {}
    for row in page_rows:
        keys = row.get("keys") or []
        if not keys:
            continue
        path = urllib.parse.unquote(urllib.parse.urlsplit(str(keys[0])).path or "/")
        imp = int(row.get("impressions", 0))
        clicks = int(row.get("clicks", 0))
        pos = float(row.get("position", 0.0))
        acc = by_path.setdefault(path, {"impressions": 0, "clicks": 0, "weighted_pos": 0.0})
        acc["impressions"] += imp
        acc["clicks"] += clicks
        acc["weighted_pos"] += pos * max(imp, 1)

    queries_by_path: dict[str, list[dict[str, Any]]] = {}
    for row in page_query_rows:
        keys = row.get("keys") or []
        if len(keys) < 2:
            continue
        path = urllib.parse.unquote(urllib.parse.urlsplit(str(keys[0])).path or "/")
        q = str(keys[1]).strip()
        if not q:
            continue
        queries_by_path.setdefault(path, []).append({
            "query": q[:120],
            "impressions": int(row.get("impressions", 0)),
            "clicks": int(row.get("clicks", 0)),
            "position": round(float(row.get("position", 0.0)), 1),
        })

    ranked = sorted(by_path.items(), key=lambda kv: (-int(kv[1]["impressions"]), -int(kv[1]["clicks"]), kv[0]))
    out: list[dict[str, Any]] = []
    for path, acc in ranked[:limit]:
        imp = int(acc["impressions"])
        top_q = sorted(
            queries_by_path.get(path, []),
            key=lambda item: (-item["impressions"], -item["clicks"], item["query"]),
        )[:3]
        out.append({
            "key": path,
            "impressions": imp,
            "clicks": int(acc["clicks"]),
            "position": round(acc["weighted_pos"] / max(imp, 1), 1),
            "topQueries": top_q,
        })
    return out


def collect_search_console(credentials_json: str | None, site: str, today: date, *, latest: bool = False) -> dict[str, Any]:
    if not credentials_json:
        return {"status": "missing_secret"}
    day = today - timedelta(days=GSC_LAG_DAYS)
    daily_series: list[dict[str, Any]] = []
    pages_summary: list[dict[str, Any]] = []
    try:
        from google.oauth2 import service_account  # type: ignore[import-not-found]
        from google.auth.transport.requests import AuthorizedSession  # type: ignore[import-not-found]

        credentials = service_account.Credentials.from_service_account_info(
            json.loads(credentials_json),
            scopes=["https://www.googleapis.com/auth/webmasters.readonly"],
        )
        session = AuthorizedSession(credentials)
        endpoint = (
            "https://searchconsole.googleapis.com/webmasters/v3/sites/"
            f"{urllib.parse.quote(site, safe='')}/searchAnalytics/query"
        )

        def query(body: dict[str, Any]) -> dict[str, Any]:
            response = session.post(endpoint, json=body, timeout=60)
            response.raise_for_status()
            return response.json()

        provisional = False
        if latest:
            # Search Console groups dates in Pacific time. Request 31 days in the
            # same date call so vitals also gets up to 28 finalized days for before/after CTR checks.
            dates = query({"startDate": (today - timedelta(days=31)).isoformat(), "endDate": today.isoformat(),
                           "dimensions": ["date"], "dataState": "all", "rowLimit": 35})
            reported = dates.get("rows") or []
            if not reported:
                return {"status": "no_data"}
            total = max(reported, key=lambda r: r["keys"][0])
            day = date.fromisoformat(total["keys"][0])
            metadata = dates.get("metadata") or {}
            first_incomplete = metadata.get("first_incomplete_date") or metadata.get("firstIncompleteDate")
            provisional = day == today or bool(first_incomplete and day.isoformat() >= first_incomplete)
            for r in sorted(reported, key=lambda item: item["keys"][0]):
                d_str = r["keys"][0]
                if d_str == today.isoformat() or (first_incomplete and d_str >= first_incomplete):
                    continue
                daily_series.append({"day": d_str, "clicks": int(r.get("clicks", 0)), "impressions": int(r.get("impressions", 0))})
            daily_series = daily_series[-28:]
        params = {"startDate": day.isoformat(), "endDate": day.isoformat(), "rowLimit": TOP_N,
                  "dataState": "all" if latest else "final"}
        if not latest:
            totals = query({**params, "dimensions": []}).get("rows") or []
            total = totals[0] if totals else {}
        countries = query({**params, "dimensions": ["country"]}).get("rows") or []
        queries = query({**params, "dimensions": ["query"]}).get("rows") or []
        if latest:
            try:
                win_end = date.fromisoformat(daily_series[-1]["day"]) if daily_series else day
                win = {
                    "startDate": (win_end - timedelta(days=13)).isoformat(),
                    "endDate": win_end.isoformat(),
                    "dataState": "final" if daily_series else "all",
                }
                page_rows = query({**win, "dimensions": ["page"], "rowLimit": 50}).get("rows") or []
                pq_rows = query({**win, "dimensions": ["page", "query"], "rowLimit": 150}).get("rows") or []
                pages_summary = summarize_gsc_pages(page_rows, pq_rows)
            except Exception:  # noqa: BLE001 - optional enrichment must not drop the base reading
                pages_summary = []
    except Exception as exc:  # noqa: BLE001
        return {"status": "error", "error": describe_error(exc), "day": day.isoformat()}
    out: dict[str, Any] = {
        "status": "ok",
        "day": day.isoformat(),
        "provisional": provisional,
        "clicks": int(total.get("clicks", 0)),
        "impressions": int(total.get("impressions", 0)),
        "countries": [{"key": r["keys"][0], "clicks": int(r["clicks"]), "impressions": int(r["impressions"])} for r in countries],
        "queries": [{"key": r["keys"][0], "clicks": int(r["clicks"]), "impressions": int(r["impressions"])} for r in queries],
    }
    if pages_summary:
        out["pages"] = pages_summary
    if daily_series:
        out["daily"] = daily_series
    return out


# ── Bing Webmaster Tools (optional) ──────────────────────────────────────────


def bing_date(value: Any) -> date | None:
    """Bing answers dates as "/Date(1730592000000-0700)/" (milliseconds, UTC)."""
    match = BING_DATE_RE.search(str(value or ""))
    if not match:
        return None
    return datetime.fromtimestamp(int(match.group(1)) / 1000, tz=timezone.utc).date()


def bing_rows(payload: Any) -> list[dict[str, Any]]:
    rows = payload.get("d") if isinstance(payload, dict) else payload
    return [row for row in rows or [] if isinstance(row, dict)]


def bing_host(url: Any) -> str | None:
    """Host of a Bing site URL; Bing may list a site without its scheme."""
    text = str(url or "").strip()
    return urllib.parse.urlparse(text if "://" in text else "https://" + text).hostname


def bing_sites_seen(sites: list[dict[str, Any]]) -> str:
    """The sites a key's account holds, for the error line (URLs are not secret)."""
    seen = [str(row.get("Url") or "") + ("" if row.get("IsVerified", True) else "（未驗證）") for row in sites]
    return "、".join(seen[:5]) if seen else "沒有任何網站"


def bing_site(sites: list[dict[str, Any]]) -> str | None:
    """The verified wasfun.lol property, whichever host it was added under."""
    candidates = [
        str(row.get("Url") or "")
        for row in sites
        if row.get("IsVerified", True) and bing_host(row.get("Url")) in ("wasfun.lol", "www.wasfun.lol")
    ]
    # Prefer the apex, the site's canonical origin (src/lib/site.ts).
    candidates.sort(key=lambda url: "www." in url)
    return candidates[0] if candidates else None


def top_bing(rows: list[dict[str, Any]], since: date) -> list[dict[str, Any]]:
    totals: dict[str, dict[str, int]] = {}
    for row in rows:
        day = bing_date(row.get("Date"))
        key = str(row.get("Query") or "").strip()
        if not key or (day is not None and day < since):
            continue
        entry = totals.setdefault(key, {"clicks": 0, "impressions": 0})
        entry["clicks"] += int(as_number(row.get("Clicks")))
        entry["impressions"] += int(as_number(row.get("Impressions")))
    ranked = sorted(totals.items(), key=lambda item: (-item[1]["impressions"], -item[1]["clicks"], item[0]))
    return [{"key": key, **numbers} for key, numbers in ranked[:TOP_N]]


def collect_bing(api_key: str | None, today: date, fetch: Fetch = http_json) -> dict[str, Any]:
    if not api_key:
        return {"status": "missing_secret"}

    def call(method: str, site: str | None = None) -> list[dict[str, Any]]:
        params = {"apikey": api_key}
        if site:
            params["siteUrl"] = site
        return bing_rows(fetch(BING_API + method + "?" + urllib.parse.urlencode(params), {}))

    try:
        sites = call("GetUserSites")
        site = bing_site(sites)
        if not site:
            return {"status": "error", "error": f"這把金鑰的帳號裡找不到已驗證的 wasfun.lol 網站（看到：{bing_sites_seen(sites)}）"}
        traffic = call("GetRankAndTrafficStats", site)
        queries = call("GetQueryStats", site)
        pages = call("GetPageStats", site)
    except Exception as exc:  # noqa: BLE001
        return {"status": "error", "error": describe_error(exc)}

    days = sorted(
        ((day, row) for row in traffic if (day := bing_date(row.get("Date"))) is not None),
        key=lambda pair: pair[0],
    )
    week = [row for day, row in days if day > today - timedelta(days=7)]
    since = today - timedelta(days=BING_RECENT_DAYS)
    return {
        "status": "ok",
        "site": site,
        "latest_day": days[-1][0].isoformat() if days else None,
        "clicks_7d": sum(int(as_number(row.get("Clicks"))) for row in week),
        "impressions_7d": sum(int(as_number(row.get("Impressions"))) for row in week),
        "queries": top_bing(queries, since),
        "pages": top_bing(pages, since),
    }


# ── Rendering ────────────────────────────────────────────────────────────────


def describe_error(exc: Exception) -> str:
    if isinstance(exc, urllib.error.HTTPError):
        return f"HTTP {exc.code}"
    return type(exc).__name__ + (f": {exc}" if str(exc) else "")


def load_previous_state(body: str | None) -> dict[str, Any]:
    if not body:
        return {}
    match = STATE_RE.search(body)
    if not match:
        return {}
    try:
        return json.loads(match.group(1))
    except json.JSONDecodeError:
        return {}


def fmt_time(moment: datetime) -> str:
    local = moment.astimezone(TAIPEI)
    return f"{local:%m/%d %H:%M} 台北（{moment.astimezone(timezone.utc):%H:%M}Z）"


def change(current: float | None, previous: float | None) -> str:
    if current is None or previous is None:
        return ""
    delta = int(current) - int(previous)
    if previous:
        return f"（前一天 {int(previous)}，{delta:+d}，{delta / previous:+.0%}）"
    return f"（前一天 {int(previous)}，{delta:+d}）"


def top_lines(rows: list[dict[str, Any]], label: Callable[[dict[str, Any]], str]) -> list[str]:
    return [f"  - {label(row)}" for row in rows[:TOP_N]]


def short_url(url: str) -> str:
    parsed = urllib.parse.urlparse(url)
    path = parsed.path or "/"
    return urllib.parse.unquote(path) + (f"?{parsed.query}" if parsed.query else "")


def render(report: dict[str, Any], previous: dict[str, Any]) -> str:
    now = parse_time(report["generated_at"]) or datetime.now(timezone.utc)
    lines = [f"## 每日流量報告 · {now.astimezone(TAIPEI):%Y-%m-%d}", "", f"統計區間：截至 {fmt_time(now)}的過去 24 小時。", ""]

    visits = report["clarity"]
    lines.append("### 網站造訪（Microsoft Clarity）")
    if visits["status"] == "missing_secret":
        lines.append("- 尚未設定 `CLARITY_API_TOKEN`，這段先跳過。")
    elif visits["status"] != "ok":
        lines.append(f"- ⚠️ 讀取失敗：{visits.get('error')}")
    else:
        prev = previous.get("clarity") or {}
        # Clarity reports bot sessions in a separate column; whether the session
        # total already excludes them is not documented, so show both as given.
        lines.append(f"- 工作階段 {visits['sessions']}{change(visits['sessions'], prev.get('sessions'))}，另有被 Clarity 判定為機器人的 {visits['bots']}")
        lines.append(f"- 不重複使用者 {visits['users']}{change(visits['users'], prev.get('users'))}")
        lines.append("- 這些數字包含你自己的瀏覽。")
        sections = (
            ("Country/Region", "國家／地區", lambda r: f"{r['key']} {r['sessions']}"),
            ("URL", "熱門頁面", lambda r: f"`{short_url(r['key'])}` {r['sessions']}"),
            ("Source", "來源", lambda r: f"{r['key']} {r['sessions']}"),
            ("Device", "裝置", lambda r: f"{r['key']} {r['sessions']}"),
        )
        for dimension, title, label in sections:
            data = visits["breakdowns"].get(dimension, {})
            if data.get("error"):
                lines.append(f"- {title}：⚠️ {data['error']}")
            elif data.get("rows"):
                lines.append(f"- {title}（工作階段）")
                lines.extend(top_lines(data["rows"], label))
    lines.append("")

    lines.extend(render_ai_quality(report.get("ai_quality") or {"status": "missing_secret"}, previous))

    downloads = report["downloads"]
    lines.append("### 疊加程式下載（GitHub 累計）")
    if downloads["status"] != "ok":
        lines.append(f"- ⚠️ 讀取失敗：{downloads.get('error')}")
    else:
        prev = previous.get("downloads") or {}
        new_installs = downloads["installers"] - prev["installers"] if "installers" in prev else None
        new_checks = downloads["update_checks"] - prev["update_checks"] if "update_checks" in prev else None
        lines.append(
            f"- 安裝檔 {downloads['installers']} 次"
            + (f"，比上次報告多 {new_installs}" if new_installs is not None else "")
        )
        lines.append(
            f"- 自動更新檢查 {downloads['update_checks']} 次"
            + (f"，比上次報告多 {new_checks}" if new_checks is not None else "")
            + "（更新清單請求次數，同一台裝置可重複請求）"
        )
        by_release = "、".join(f"{r['tag'].removeprefix('overlay-')} {r['installers']}" for r in downloads["releases"][:4])
        if by_release:
            lines.append(f"- 各版本安裝檔：{by_release}")
    lines.append("")

    accounts = report["accounts"]
    lines.append("### 帳號（Supabase）")
    if accounts["status"] == "missing_secret":
        lines.append("- 尚未設定 `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY`，這段先跳過。")
    elif accounts["status"] != "ok":
        lines.append(f"- ⚠️ 讀取失敗：{accounts.get('error')}")
    else:
        lines.append(f"- 帳號共 {accounts['users']} 個，過去 24 小時新增 {accounts['new_users']}、登入 {accounts['signed_in']}")
        lines.append(
            f"- 疊加程式匿名安裝（對局分享）共 {accounts['anonymous_devices']} 個，"
            f"新增 {accounts['new_anonymous_devices']}、過去 24 小時有上傳 {accounts['uploading_anonymous_devices_24h']}"
        )
        lines.append(
            f"- 上傳對局：過去 24 小時 {accounts['games']} 場，過去 7 天 {accounts['games_7d']}"
            + f" 場，共 {accounts['uploaders_7d']} 台裝置有上傳"
        )
        lines.append(
            f"- 登入帳號綁定的裝置共 {accounts['devices']} 台，新綁定 {accounts['new_devices']}、"
            f"過去 24 小時有上傳 {accounts['uploading_linked_devices_24h']}"
        )
        badges = accounts["badges_7d"]
        if "error" in badges:
            lines.append(f"- 遊戲內評級紀錄無法讀取：{badges['error']}")
        else:
            lines.append(f"- 近 7 天入庫的對局中，{badges['devices']} 台裝置留有評級紀錄，"
                         f"共 {badges['games']} 場，其中 {badges['repeat_devices']} 台至少兩場。"
                         "依入庫時間統計，僅涵蓋有分享且成功記錄評級的對局。")
    lines.append("")

    search = report["search_console"]
    lines.append("### Google 搜尋（Search Console）")
    if search["status"] == "missing_secret":
        lines.append("- 尚未設定 `GSC_SERVICE_ACCOUNT_JSON`，這段先跳過。")
    elif search["status"] != "ok":
        lines.append(f"- ⚠️ 讀取失敗（{search.get('day')}）：{search.get('error')}")
    else:
        prev = previous.get("search_console") or {}
        lines.append(
            f"- {search['day']}（Google 晚約 3 天公布）：點擊 {search['clicks']}{change(search['clicks'], prev.get('clicks'))}，"
            f"曝光 {search['impressions']}{change(search['impressions'], prev.get('impressions'))}"
        )
        if search["countries"]:
            lines.append("- 國家（曝光）：" + "、".join(f"{r['key'].upper()} {r['impressions']}" for r in search["countries"]))
        if search["queries"]:
            lines.append("- 搜尋字詞（曝光）：" + "、".join(f"「{r['key']}」{r['impressions']}" for r in search["queries"]))
    lines.append("")

    bing = report.get("bing") or {"status": "missing_secret"}
    lines.append("### Bing 搜尋（也供應 ChatGPT 搜尋與 Copilot）")
    if bing["status"] == "missing_secret":
        lines.append("- 尚未設定 `BING_WEBMASTER_API_KEY`，這段先跳過。")
    elif bing["status"] != "ok":
        lines.append(f"- ⚠️ 讀取失敗：{bing.get('error')}")
    else:
        prev = previous.get("bing") or {}
        lines.append(
            f"- 過去 7 天（Bing 最新資料到 {bing['latest_day'] or '未知'}）：點擊 {bing['clicks_7d']}{change(bing['clicks_7d'], prev.get('clicks_7d'))}，"
            f"曝光 {bing['impressions_7d']}{change(bing['impressions_7d'], prev.get('impressions_7d'))}"
        )
        if bing["queries"]:
            lines.append(f"- 搜尋字詞（近 {BING_RECENT_DAYS} 天，曝光／點擊）")
            lines.extend(top_lines(bing["queries"], lambda r: f"「{r['key']}」{r['impressions']}／{r['clicks']}"))
        if bing["pages"]:
            lines.append(f"- 頁面（近 {BING_RECENT_DAYS} 天，曝光／點擊）")
            lines.extend(top_lines(bing["pages"], lambda r: f"`{short_url(r['key'])}` {r['impressions']}／{r['clicks']}"))
        if not bing["queries"] and not bing["pages"]:
            lines.append(f"- 近 {BING_RECENT_DAYS} 天沒有任何字詞或頁面有曝光。")
    lines.append("")

    lines.append(f"<!-- {STATE_MARKER} {json.dumps(state_of(report), ensure_ascii=False, separators=(',', ':'))} -->")
    return "\n".join(lines) + "\n"


def state_of(report: dict[str, Any]) -> dict[str, Any]:
    state: dict[str, Any] = {"generated_at": report["generated_at"]}
    if report["clarity"].get("status") == "ok":
        state["clarity"] = {k: report["clarity"][k] for k in ("sessions", "bots", "users")}
    ai = report.get("ai_quality") or {}
    if ai.get("status") == "ok":
        state["ai_visits"] = {"sessions": ai["groups"].get("AI", {}).get("sessions", 0)}
    if report["downloads"].get("status") == "ok":
        state["downloads"] = {k: report["downloads"][k] for k in ("installers", "update_checks")}
    if report["accounts"].get("status") == "ok":
        state["overlay_activity"] = {k: report["accounts"][k] for k in (
            "games", "games_7d", "uploaders_7d", "uploading_linked_devices_24h", "uploading_anonymous_devices_24h", "badges_7d"
        )}
    if report["search_console"].get("status") == "ok":
        state["search_console"] = {k: report["search_console"][k] for k in ("day", "clicks", "impressions")}
    if (report.get("bing") or {}).get("status") == "ok":
        state["bing"] = {k: report["bing"][k] for k in ("clicks_7d", "impressions_7d")}
    return state


def build_report(env: dict[str, str], now: datetime, fetch: Fetch = http_json,
                 clarity_left: int = len(CLARITY_REQUESTS)) -> dict[str, Any]:
    clarity = collect_clarity(env.get("CLARITY_API_TOKEN"), fetch, clarity_left)
    return {
        "generated_at": now.astimezone(timezone.utc).isoformat(timespec="seconds"),
        "clarity": clarity,
        "ai_quality": collect_ai_quality(clarity),
        "downloads": collect_downloads(env.get("GH_TOKEN"), fetch),
        "accounts": collect_accounts(env.get("SUPABASE_URL"), env.get("SUPABASE_SERVICE_ROLE_KEY"), now, fetch),
        "search_console": collect_search_console(
            env.get("GSC_SERVICE_ACCOUNT_JSON"), env.get("GSC_SITE") or GSC_SITE_DEFAULT, now.date()
        ),
        "bing": collect_bing(env.get("BING_WEBMASTER_API_KEY"), now.date(), fetch),
    }


def vitals_reading(now: datetime, clarity: dict, google: dict, bing: dict) -> str:
    # Only aggregate values enter this private issue. Omit error details (URLs
    # from provider exceptions can contain credentials) and page query strings.
    def rows(items: list[dict], metric: str, *, pages: bool = False) -> list[dict]:
        result = []
        for item in items[:TOP_N]:
            label = urllib.parse.urlsplit(item["key"]).path or "/" if pages else item["key"]
            row = {"label": label[:256], "value": item[metric]}
            if "clicks" in item:
                row["clicks"] = item["clicks"]
            result.append(row)
        return result

    state: dict[str, Any] = {"at": now.isoformat(timespec="seconds"), "clarity": None, "google": None,
                             "bing": None, "bingStatus": "unavailable",
                             "clarityRequests": int(clarity.get("requests", 0))}
    if clarity.get("status") == "ok":
        state["clarity"] = {"sessions": clarity["sessions"], "visitors": clarity["users"], "bots": clarity["bots"]}
        for dimension, key in (("Country/Region", "countries"), ("URL", "pages"), ("Source", "referrers"), ("Device", "devices")):
            items = clarity["breakdowns"].get(dimension, {}).get("rows") or []
            state["clarity"][key] = rows(items, "sessions", pages=key == "pages")
    if google.get("status") == "ok":
        state["google"] = {k: google[k] for k in ("day", "provisional", "clicks", "impressions")}
        state["google"].update({k: rows(google[k], "impressions") for k in ("countries", "queries")})
        if google.get("pages"):
            state["google"]["pages"] = [
                {
                    "label": (urllib.parse.urlsplit(p["key"]).path or "/")[:256],
                    "value": int(p["impressions"]),
                    "clicks": int(p.get("clicks", 0)),
                    "position": round(float(p.get("position", 0.0)), 1),
                    "topQueries": [
                        {
                            "query": str(q["query"])[:120],
                            "impressions": int(q["impressions"]),
                            "clicks": int(q.get("clicks", 0)),
                            "position": round(float(q.get("position", 0.0)), 1),
                        }
                        for q in (p.get("topQueries") or [])[:3]
                    ],
                }
                for p in google["pages"][:25]
            ]
        if google.get("daily"):
            state["google"]["daily"] = [
                {"day": str(d["day"]), "clicks": int(d["clicks"]), "impressions": int(d["impressions"])}
                for d in google["daily"][-28:]
            ]
    if bing.get("status") == "ok" and bing["latest_day"]:
        state["bing"] = {"day": bing["latest_day"], "clicks": bing["clicks_7d"], "impressions": bing["impressions_7d"],
                         "pages": rows(bing["pages"], "impressions", pages=True), "queries": rows(bing["queries"], "impressions")}
    elif bing.get("status") == "missing_secret":
        state["bingStatus"] = "unconfigured"
    elif bing.get("status") == "error":
        state["bingStatus"] = "property" if "找不到已驗證的 wasfun.lol" in bing.get("error", "") else "error"
    payload = json.dumps(state, separators=(",", ":")).replace("<", "\\u003c").replace(">", "\\u003e")
    return f"<!-- traffic-vitals-reading {payload} -->"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--previous", help="file holding the previous report comment (for day-over-day changes)")
    parser.add_argument("--out", required=True, help="where to write the markdown report")
    parser.add_argument("--vitals-only", action="store_true", help="refresh dashboard traffic without adding a daily history point")
    parser.add_argument("--recent", help="file holding the report comments of the last 24 hours (for Clarity's request limit)")
    args = parser.parse_args(argv)

    previous_body = None
    if args.previous and os.path.exists(args.previous):
        with open(args.previous, encoding="utf-8") as handle:
            previous_body = handle.read()
    now = datetime.now(timezone.utc)
    env = dict(os.environ)
    recent_bodies = None
    if args.recent and os.path.exists(args.recent):
        with open(args.recent, encoding="utf-8") as handle:
            recent_bodies = handle.read()
    clarity_left = clarity_budget(recent_bodies, now)
    if args.vitals_only:
        clarity = collect_clarity(env.get("CLARITY_API_TOKEN"), budget=clarity_left)
        bing = collect_bing(env.get("BING_WEBMASTER_API_KEY"), now.date())
        body = f"管理儀表板流量更新 · {fmt_time(now)}\n"
    else:
        report = build_report(env, now, clarity_left=clarity_left)
        clarity, bing = report["clarity"], report["bing"]
        body = render(report, load_previous_state(previous_body))
    google = collect_search_console(env.get("GSC_SERVICE_ACCOUNT_JSON"), env.get("GSC_SITE") or GSC_SITE_DEFAULT,
                                    now.astimezone(ZoneInfo("America/Los_Angeles")).date(), latest=True)
    body += "\n" + vitals_reading(now, clarity, google, bing) + "\n"
    with open(args.out, "w", encoding="utf-8") as handle:
        handle.write(body)
    print(body)
    return 0


if __name__ == "__main__":
    sys.exit(main())
