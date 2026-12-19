#!/usr/bin/env python3
"""Search traffic by country, site language and page, latest 28 days against the 28 before.

    python3 scripts/search_segments.py --out out/search-segments.json

Read-only: Google Search Console (GSC_SERVICE_ACCOUNT_JSON, webmasters.readonly)
and Bing Webmaster (BING_WEBMASTER_API_KEY). Prints a Markdown summary and,
with --out, writes the rows it read (aggregates only for --title-window).
The daily traffic report keeps only the
top 8 countries and queries of one day and no positions, which cannot answer
"which country or language is falling, and at what position"; this can.
Run by .github/workflows/search-segments.yml (manual).
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import urllib.parse
from datetime import date, timedelta
from pathlib import Path
from typing import Any, Callable, Iterable

from locale_registry import CODES  # type: ignore[import-not-found]
from traffic_report import BING_API, as_number, bing_date, bing_rows, bing_site, http_json  # type: ignore[import-not-found]

GSC_SITE = "sc-domain:wasfun.lol"
GSC_LAG_DAYS = 3  # Search Console's final data trails by about three days
WINDOW = 28
FOCUS_COUNTRIES = ("usa", "kor", "twn", "chn")
Query = Callable[[dict[str, Any]], list[dict[str, Any]]]


def windows(today: date) -> dict[str, tuple[date, date]]:
    end = today - timedelta(days=GSC_LAG_DAYS)
    return {
        "current": (end - timedelta(days=WINDOW - 1), end),
        "previous": (end - timedelta(days=2 * WINDOW - 1), end - timedelta(days=WINDOW)),
    }


def site_language(url: str) -> str:
    """The site language a URL serves: its first path segment when that is a locale, else English."""
    first = urllib.parse.urlparse(url).path.strip("/").split("/")[0]
    return first if first in CODES and first != "en" else "en"


def total(rows: Iterable[dict[str, Any]]) -> dict[str, Any]:
    """Sum clicks and impressions; position is the impression-weighted mean, as Search Console averages it."""
    clicks = impressions = weighted = 0.0
    for row in rows:
        shown = as_number(row.get("impressions"))
        clicks += as_number(row.get("clicks"))
        impressions += shown
        weighted += as_number(row.get("position")) * shown
    return {
        "clicks": int(clicks),
        "impressions": int(impressions),
        "position": round(weighted / impressions, 1) if impressions else None,
    }


def grouped(rows: Iterable[dict[str, Any]], key: Callable[[dict[str, Any]], str]) -> dict[str, dict[str, Any]]:
    groups: dict[str, list[dict[str, Any]]] = {}
    for row in rows:
        groups.setdefault(key(row), []).append(row)
    return {name: total(members) for name, members in groups.items()}


def flat(rows: list[dict[str, Any]], dimensions: list[str]) -> list[dict[str, Any]]:
    return [
        {**dict(zip(dimensions, row.get("keys") or [])), "clicks": int(row.get("clicks", 0)),
         "impressions": int(row.get("impressions", 0)), "position": round(float(row.get("position", 0)), 1)}
        for row in rows
    ]


def gsc_query(credentials_json: str, site: str = GSC_SITE) -> Query:
    from google.auth.transport.requests import AuthorizedSession  # type: ignore[import-not-found]
    from google.oauth2 import service_account  # type: ignore[import-not-found]

    credentials = service_account.Credentials.from_service_account_info(
        json.loads(credentials_json), scopes=["https://www.googleapis.com/auth/webmasters.readonly"])
    session = AuthorizedSession(credentials)
    endpoint = ("https://searchconsole.googleapis.com/webmasters/v3/sites/"
                f"{urllib.parse.quote(site, safe='')}/searchAnalytics/query")

    def query(body: dict[str, Any]) -> list[dict[str, Any]]:
        response = session.post(endpoint, json=body, timeout=120)
        response.raise_for_status()
        return flat(response.json().get("rows") or [], body.get("dimensions") or [])

    return query


def collect_gsc(query: Query, today: date, since: date) -> dict[str, Any]:
    spans = windows(today)

    def ask(span: tuple[date, date], dimensions: list[str], limit: int, country: str | None = None) -> list[dict[str, Any]]:
        body: dict[str, Any] = {"startDate": span[0].isoformat(), "endDate": span[1].isoformat(),
                                "dimensions": dimensions, "rowLimit": limit, "dataState": "final"}
        if country:
            body["dimensionFilterGroups"] = [{"filters": [
                {"dimension": "country", "operator": "equals", "expression": country}]}]
        return query(body)

    result: dict[str, Any] = {"windows": {k: [a.isoformat(), b.isoformat()] for k, (a, b) in spans.items()}}
    for name, span in spans.items():
        pages = ask(span, ["page"], 25000)
        result[name] = {
            "total": total(pages),
            "countries": ask(span, ["country"], 250),
            "languages": grouped(pages, lambda row: site_language(row["page"])),
            "pages": pages,
            # Search Console orders rows by clicks and breaks ties by key, so a short
            # limit keeps zero-click rows alphabetically; read them all and rank by impressions
            "focus": {country: {dimension: sorted(ask(span, [dimension], 25000, country), key=lambda r: -r["impressions"])
                                for dimension in ("query", "page")}
                      for country in FOCUS_COUNTRIES},
        }
    result["daily"] = ask((since, spans["current"][1]), ["date", "country"], 25000)
    return result


def collect_bing(api_key: str, today: date, fetch: Callable[[str, dict[str, str]], Any] = http_json) -> dict[str, Any]:
    def call(method: str, site: str | None = None) -> list[dict[str, Any]]:
        params = {"apikey": api_key, **({"siteUrl": site} if site else {})}
        return bing_rows(fetch(BING_API + method + "?" + urllib.parse.urlencode(params), {}))

    site = bing_site(call("GetUserSites"))
    if not site:
        return {"status": "error", "error": "no verified wasfun.lol site for this key"}
    result: dict[str, Any] = {"status": "ok", "site": site}
    for method, field in (("GetQueryStats", "Query"), ("GetPageStats", "Query")):
        rows = [{"key": str(row.get(field) or "").strip(), "day": bing_date(row.get("Date")),
                 "clicks": as_number(row.get("Clicks")), "impressions": as_number(row.get("Impressions")),
                 # Bing's own field; kept raw so its scale is read from the data, not assumed
                 "position": as_number(row.get("AvgImpressionPosition"))} for row in call(method, site)]
        latest = max((row["day"] for row in rows if row["day"]), default=today)
        spans = {"current": (latest - timedelta(days=WINDOW - 1), latest),
                 "previous": (latest - timedelta(days=2 * WINDOW - 1), latest - timedelta(days=WINDOW))}
        result[method] = {"latest_day": latest.isoformat()}
        for name, (start, end) in spans.items():
            inside = [row for row in rows if row["day"] and start <= row["day"] <= end]
            by_key = grouped(inside, lambda row: row["key"])
            result[method][name] = {"total": total(inside), "rows": sorted(
                ({"key": k, **v} for k, v in by_key.items()), key=lambda r: -r["impressions"])}
    return result


def inspect_urls(credentials_json: str, urls: list[str], site: str = GSC_SITE) -> list[dict[str, Any]]:
    """Search Console URL Inspection (read-only): Google's own index state for each URL."""
    from google.auth.transport.requests import AuthorizedSession  # type: ignore[import-not-found]
    from google.oauth2 import service_account  # type: ignore[import-not-found]

    credentials = service_account.Credentials.from_service_account_info(
        json.loads(credentials_json), scopes=["https://www.googleapis.com/auth/webmasters.readonly"])
    session = AuthorizedSession(credentials)
    out = []
    for url in urls:
        response = session.post("https://searchconsole.googleapis.com/v1/urlInspection/index:inspect",
                                json={"inspectionUrl": url, "siteUrl": site}, timeout=120)
        result = response.json().get("inspectionResult", {}).get("indexStatusResult", {}) if response.ok else {"error": response.status_code}
        keep = ("verdict", "coverageState", "indexingState", "robotsTxtState", "pageFetchState",
                "lastCrawlTime", "googleCanonical", "userCanonical", "crawledAs", "error")
        out.append({"url": url, **{k: result.get(k) for k in keep if k in result}})
    return out


KEPT_PATH = re.compile(r"^/(?:augments/[a-z0-9-]+|champions/[a-z0-9-]+/plan|items/[a-z0-9-]+)$")


def collect_kept(query: Query, since: date, until: date) -> dict[str, Any]:
    """Template pages (augment, Plan tab, item) Google sent a visitor to, as paths without the locale.

    The input of src/lib/seo/search-kept.json: one click in any language keeps
    that path indexed in all of them. Final data only, so a later run can only add.
    """
    limit = 25000
    rows = query({"startDate": since.isoformat(), "endDate": until.isoformat(), "dimensions": ["page"],
                  "rowLimit": limit, "dataState": "final"})
    if len(rows) >= limit and rows[-1]["clicks"] > 0:
        raise ValueError("Search Console returned a full page of clicked rows; narrow the window.")
    paths = set()
    for row in rows:
        if row["clicks"] < 1:
            continue
        parts = urllib.parse.urlparse(row["page"]).path.strip("/").split("/")
        path = "/" + "/".join(parts[1:] if parts[0] in CODES else parts)
        if KEPT_PATH.match(path):
            paths.add(path)
    return {"window": [since.isoformat(), until.isoformat()], "paths": sorted(paths)}


def collect_split(query: Query, split: date, days: int, today: date) -> dict[str, Any]:
    """Augment pages the `days` before `split` against `split` onward, by page and query.

    Pages and queries that appear on both sides are compared like for like, and
    every row carries its site language, so a change that touched one language
    can be read against the others as a control.
    """
    end = today - timedelta(days=1)
    spans = {"before": (split - timedelta(days=days), split - timedelta(days=1)), "after": (split, min(end, split + timedelta(days=days - 1)))}
    out: dict[str, Any] = {"split": split.isoformat(), "windows": {k: [a.isoformat(), b.isoformat()] for k, (a, b) in spans.items()}}
    for name, (start, stop) in spans.items():
        body = {"startDate": start.isoformat(), "endDate": stop.isoformat(), "dimensions": ["page", "query"],
                "rowLimit": 25000, "dataState": "all",
                "dimensionFilterGroups": [{"filters": [{"dimension": "page", "operator": "contains", "expression": "/augments/"}]}]}
        out[name] = query(body)
        out[name + "_daily"] = query({**body, "dimensions": ["date", "page"]})
    return out


def render_split(split: dict[str, Any]) -> str:
    lines = [f"# Augment pages before/after {split['split']} (clicks / impressions / CTR / position)",
             f"before {split['windows']['before']}, after {split['windows']['after']}, dataState all"]

    def ctr(row: dict[str, Any]) -> str:
        return f"{row['clicks']} / {row['impressions']} / {100 * row['clicks'] / row['impressions']:.2f}% / {row['position']}" if row["impressions"] else "0 / 0"

    def lang(row: dict[str, Any]) -> str:
        return site_language(row["page"])

    for name in ("before", "after"):
        lines.append(f"\n## {name} by site language (daily page totals)\n")
        for key, numbers in sorted(grouped(split[name + "_daily"], lang).items(), key=lambda kv: -kv[1]["impressions"]):
            lines.append(f"- {key}: {ctr(numbers)}")
    pair = lambda r: f"{r['page']}|{r['query']}"  # noqa: E731
    before = {pair(r): r for r in split["before"]}
    after = {pair(r): r for r in split["after"]}
    both = sorted(set(before) & set(after))
    lines.append(f"\n## Same page + query on both sides ({len(both)} pairs), by language: before | after\n")
    for language in sorted({site_language(k.split('|')[0]) for k in both}):
        keys = [k for k in both if site_language(k.split("|")[0]) == language]
        lines.append(f"- {language} ({len(keys)} pairs): {ctr(total(before[k] for k in keys))} | {ctr(total(after[k] for k in keys))}")
    for band, low, high in (("position <= 5", 0, 5), ("position 5-10", 5, 10), ("position > 10", 10, 1000)):
        for language in ("en", "other"):
            keys = [k for k in both if low < before[k]["position"] <= high
                    and (site_language(k.split("|")[0]) == "en") == (language == "en")]
            if keys:
                lines.append(f"- {language}, before {band} ({len(keys)} pairs): {ctr(total(before[k] for k in keys))} | {ctr(total(after[k] for k in keys))}")
    lines.append("\n## English pairs, most impressions: before | after\n")
    english = sorted((k for k in both if site_language(k.split("|")[0]) == "en"), key=lambda k: -(before[k]["impressions"] + after[k]["impressions"]))
    lines += [f"- {k}: {ctr(before[k])} | {ctr(after[k])}" for k in english[:40]]
    lines.append("\n## Pages that lost or gained the most impressions (all queries): before | after\n")
    by_page = {name: grouped(split[name + "_daily"], lambda r: r["page"]) for name in ("before", "after")}
    empty = {"clicks": 0, "impressions": 0, "position": None}
    moved = sorted(set(by_page["before"]) | set(by_page["after"]),
                   key=lambda p: -abs(by_page["before"].get(p, empty)["impressions"] - by_page["after"].get(p, empty)["impressions"]))
    lines += [f"- {p}: {ctr(by_page['before'].get(p, empty))} | {ctr(by_page['after'].get(p, empty))}" for p in moved[:25]]
    lines.append("\n## Daily, augment pages: en | other languages\n")
    for day in sorted({r["date"] for r in split["before_daily"] + split["after_daily"]}):
        rows = [r for r in split["before_daily"] + split["after_daily"] if r["date"] == day]
        en = total(r for r in rows if site_language(r["page"]) == "en")
        other = total(r for r in rows if site_language(r["page"]) != "en")
        lines.append(f"- {day}: {ctr(en)} | {ctr(other)}")
    return "\n".join(lines) + "\n"


def collect_title_test(query: Query, shipped: date, observed: date, days: int) -> dict[str, Any]:
    """Exact English URLs, excluding deployment through first observation of the new title (Pacific dates)."""
    if observed < shipped or days not in (7, 14, 21, 28):
        raise ValueError("Use the deployment day followed by the same or a later observation day and 7, 14, 21 or 28 days.")
    ledger = Path(__file__).resolve().parents[1] / "src/lib/vitals/site-changes.json"
    test = json.loads(ledger.read_text(encoding="utf-8"))["pageTitleTest"]
    spans = {"before": (shipped - timedelta(days=days), shipped - timedelta(days=1)),
             "after": (observed + timedelta(days=1), observed + timedelta(days=days))}
    pages = []
    for path in [test["target"], *test["controls"]]:
        page: dict[str, Any] = {"path": path, "matched": None}
        segments = {}
        for name, (start, end) in spans.items():
            rule = {"dimension": "page", "operator": "equals", "expression": "https://wasfun.lol" + path}
            body = {"startDate": start.isoformat(), "endDate": end.isoformat(), "dataState": "final",
                    "type": "web", "rowLimit": 25000, "dimensionFilterGroups": [{"filters": [rule]}]}
            # The page query includes traffic whose search terms Google withholds.
            daily = query({**body, "dimensions": ["date"]})
            expected = {(start + timedelta(days=i)).isoformat() for i in range(days)}
            covered = len(daily) == days and {r["date"] for r in daily} == expected
            page[name] = total(daily) if covered else None
            if covered:
                rows = query({**body, "dimensions": ["query", "country", "device"]})
                if len(rows) < body["rowLimit"]:
                    segments[name] = {(r["query"], r["country"], r["device"]): r for r in rows
                                      if r["impressions"] > 0 and r["position"] > 0}
        # Compare like search terms on the same device class and market within one rank.
        # Keep only the combined counts. Never export search terms or identifying rows.
        if len(segments) == 2:
            before, after = segments["before"], segments["after"]
            matched = [k for k in before.keys() & after.keys()
                       if abs(before[k]["position"] - after[k]["position"]) <= 1]
            if matched:
                page["matched"] = {"pairs": len(matched), "before": total(before[k] for k in matched),
                                   "after": total(after[k] for k in matched)}
        pages.append(page)
    return {"id": test["id"], "windows": {k: [a.isoformat(), b.isoformat()] for k, (a, b) in spans.items()},
            "complete": all(p["before"] and p["after"] for p in pages), "pages": pages}


def render_title_test(report: dict[str, Any]) -> str:
    def display(row: dict[str, Any] | None) -> str:
        if not row or not row["impressions"]:
            return "Unavailable"
        return (f"{row['clicks']} / {row['impressions']} / {row['clicks'] / row['impressions']:.2%}"
                f" / {row['position']}")

    lines = ["# English item upgrade title", "", "Final Search Console web data in Pacific time."]
    for name, (start, end) in report["windows"].items():
        lines.append(f"- {name.capitalize()} covers {start} through {end}")
    if not report["complete"]:
        lines.append("\nIncomplete date coverage. Wait for all page dates before comparing.")
    lines += ["", "Each cell shows clicks / impressions / CTR / average position.",
              "", "| Page | Before | After |", "| --- | --- | --- |"]
    for i, page in enumerate(report["pages"]):
        label = "Test" if i == 0 else "Control"
        lines.append(f"| {label} `{page['path']}` | {display(page['before'])} | {display(page['after'])} |")
        matched = page["matched"]
        if matched:
            lines.append(f"| Matched ({matched['pairs']}) | {display(matched['before'])} | {display(matched['after'])} |")
        else:
            lines.append("| Matched | Unavailable | Unavailable |")
    lines += ["", "Matched rows use the same reported query, country and device with a position change of at most one.",
              "Google can omit queries. Small counts, rank shifts and patch changes can obscure the effect."]
    return "\n".join(lines) + "\n"


def change(current: dict[str, Any] | None, previous: dict[str, Any] | None) -> str:
    cur, prev = current or {}, previous or {}
    return (f"{cur.get('clicks', 0)} / {cur.get('impressions', 0)} / {cur.get('position') or '—'}"
            f" | {prev.get('clicks', 0)} / {prev.get('impressions', 0)} / {prev.get('position') or '—'}")


def render(gsc: dict[str, Any] | None, bing: dict[str, Any] | None) -> str:
    out: list[str] = ["# Search segments (clicks / impressions / position)"]
    if gsc:
        cur, prev = gsc["current"], gsc["previous"]
        out.append(f"\nGoogle, final data. Current {gsc['windows']['current']}, previous {gsc['windows']['previous']}.")
        out.append(f"\nTotal: {change(cur['total'], prev['total'])}")
        out.append("\n## Countries (current | previous)\n")
        previous = {row["country"]: row for row in prev["countries"]}
        for row in sorted(cur["countries"], key=lambda r: -r["impressions"])[:20]:
            out.append(f"- {row['country']}: {change(row, previous.get(row['country']))}")
        out.append("\n## Site language from URL (current | previous)\n")
        for name, numbers in sorted(cur["languages"].items(), key=lambda kv: -kv[1]["impressions"]):
            out.append(f"- {name}: {change(numbers, prev['languages'].get(name))}")
        for country in FOCUS_COUNTRIES:
            focus = cur["focus"][country]
            out.append(f"\n## {country.upper()} top queries (current)\n")
            out += [f"- {r['query']}: {change(r, None).split(' |')[0]}" for r in focus["query"][:30]]
            out.append(f"\n## {country.upper()} top pages (current)\n")
            out += [f"- {r['page']}: {change(r, None).split(' |')[0]}" for r in focus["page"][:30]]
        by_day = grouped(gsc["daily"], lambda r: f"{r['date']}|{r['country']}")
        days = sorted({key.split("|")[0] for key in by_day})
        out.append("\n## Daily (all | usa | kor | twn | chn)\n")
        for day in days:
            everyone = total(r for r in gsc["daily"] if r["date"] == day)
            cells = [f"{everyone['clicks']}/{everyone['impressions']}/{everyone['position']}"]
            for country in FOCUS_COUNTRIES:
                row = by_day.get(f"{day}|{country}")
                cells.append(f"{row['clicks']}/{row['impressions']}/{row['position']}" if row else "0/0")
            out.append(f"- {day}: " + " | ".join(cells))
    if bing and bing.get("status") == "ok":
        for method in ("GetQueryStats", "GetPageStats"):
            block = bing[method]
            out.append(f"\n## Bing {method}, latest day {block['latest_day']} (current | previous total)\n")
            out.append(f"Total: {change(block['current']['total'], block['previous']['total'])}\n")
            out += [f"- {r['key']}: {r['clicks']} / {r['impressions']} / {r['position']}" for r in block["current"]["rows"][:40]]
    elif bing:
        out.append(f"\nBing: {bing.get('error')}")
    return "\n".join(out) + "\n"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--out", help="write JSON here (aggregates only for the title test)")
    parser.add_argument("--since", default=None, help="first day of the daily series (default: 56 days back)")
    parser.add_argument("--split", default=None, help="compare augment pages before/after this day (YYYY-MM-DD) instead")
    parser.add_argument("--title-window", help="English title test deployment and first observed title dates in PT, YYYY-MM-DD,YYYY-MM-DD")
    parser.add_argument("--inspect", nargs="*", default=None, help="URL Inspection for these URLs (index state, canonical, last crawl)")
    parser.add_argument("--days", type=int, default=14, help="days on each side of --split or --title-window")
    parser.add_argument("--kept", default=None, help="print the clicked template-page paths since this day (YYYY-MM-DD), for src/lib/seo/search-kept.json")
    args = parser.parse_args(argv)
    today = date.today()
    if args.inspect:
        for row in inspect_urls(os.environ["GSC_SERVICE_ACCOUNT_JSON"], args.inspect):
            print(json.dumps(row, ensure_ascii=False))
        return 0
    if args.kept:
        kept = collect_kept(gsc_query(os.environ["GSC_SERVICE_ACCOUNT_JSON"]), date.fromisoformat(args.kept), today)
        print(json.dumps(kept, ensure_ascii=False))
        return 0
    if args.title_window or args.split:
        query = gsc_query(os.environ["GSC_SERVICE_ACCOUNT_JSON"])
        if args.title_window:
            shipped, observed = (date.fromisoformat(day.strip()) for day in args.title_window.split(","))
            split = collect_title_test(query, shipped, observed, args.days)
        else:
            split = collect_split(query, date.fromisoformat(args.split), args.days, today)
        if args.out:
            os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)
            with open(args.out, "w", encoding="utf-8") as handle:
                json.dump(split, handle, ensure_ascii=False, indent=1)
        print(render_title_test(split) if args.title_window else render_split(split))
        return 0
    since = date.fromisoformat(args.since) if args.since else windows(today)["previous"][0]
    gsc = bing = None
    errors: list[str] = []
    if os.environ.get("GSC_SERVICE_ACCOUNT_JSON"):
        try:
            gsc = collect_gsc(gsc_query(os.environ["GSC_SERVICE_ACCOUNT_JSON"]), today, since)
        except Exception as exc:  # noqa: BLE001
            errors.append(f"Search Console: {type(exc).__name__}: {exc}")
    else:
        errors.append("Search Console: GSC_SERVICE_ACCOUNT_JSON not set")
    if os.environ.get("BING_WEBMASTER_API_KEY"):
        try:
            bing = collect_bing(os.environ["BING_WEBMASTER_API_KEY"], today)
        except Exception as exc:  # noqa: BLE001
            errors.append(f"Bing: {type(exc).__name__}")
    else:
        errors.append("Bing: BING_WEBMASTER_API_KEY not set")
    if args.out:
        os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)
        with open(args.out, "w", encoding="utf-8") as handle:
            json.dump({"google": gsc, "bing": bing, "errors": errors}, handle, ensure_ascii=False, indent=1, default=str)
    print(render(gsc, bing) + "".join(f"\n- {e}" for e in errors))
    return 0 if gsc or bing else 1


if __name__ == "__main__":
    sys.exit(main())
