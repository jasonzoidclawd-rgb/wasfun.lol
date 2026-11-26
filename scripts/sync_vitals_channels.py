"""Read WASFUN.LOL's channels, the project lead's runs and the Android build for /admin/vitals.

Runs in traffic-report.yml on the Mac mini after the traffic report (00:07 and 12:07 Taipei)
and writes /opt/wasfun/shared/vitals/channels.json, which src/lib/vitals/channels.ts reads.
Every reading is from the platform itself, with the time it was read:

- Discord: the public invite API (approximate member and online counts), no login.
- YouTube: the channel page (channel id, video count) and the channel's RSS feed (each
  recent video's view and like count, YouTube's own figures). Subscriber counts are not
  public on the page; with a YOUTUBE_API_KEY the Data API's statistics are read too.
- Project lead: its report comments on the open `project-lead` issue (run id, Claude Code's
  own cost estimate, exit code), only comments that carry the lead's marker and were written
  by the repository owner.
- Android app: the latest android-app.yml run on main.

A source that fails keeps its previous reading (with its own read time) and records the
error, so the page can say "last read X, latest attempt failed" instead of showing a zero.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import tempfile
import urllib.request
from datetime import datetime, timezone
from html import unescape
from pathlib import Path
from typing import Callable

OUT = Path("/opt/wasfun/shared/vitals/channels.json")
SOURCES = Path(__file__).resolve().parent.parent / "src/lib/vitals/channel-sources.json"
REPO = "jasonzoidclawd-rgb/wasfun.lol"
OWNER = "jasonzoidclawd-rgb"
LEAD_MARKER = re.compile(r"<!-- wasfun-lead-report run=(\d{8}T\d{4,6}) -->")
HISTORY_DAYS = 120
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"


def now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def fetch(url: str) -> str:
    request = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "en-US,en;q=0.8"})
    with urllib.request.urlopen(request, timeout=20) as response:
        return response.read().decode("utf-8", "replace")


# --- parsers (pure, unit-tested) ------------------------------------------------------------

def parse_discord(text: str) -> dict:
    data = json.loads(text)
    members, online = data.get("approximate_member_count"), data.get("approximate_presence_count")
    if not isinstance(members, int) or not isinstance(online, int):
        raise ValueError("invite has no counts (expired or with_counts ignored)")
    return {"guild": (data.get("guild") or {}).get("name"), "members": members, "online": online,
            "expires_at": data.get("expires_at")}


def parse_channel_page(html: str) -> dict:
    match = re.search(r'"externalId":"(UC[\w-]{22})"', html) or re.search(r'"channelId":"(UC[\w-]{22})"', html)
    if not match:
        raise ValueError("no channel id on the channel page")
    videos = None
    for part in re.findall(r'"metadataParts":\[\{"text":\{"content":"([^"]{1,40})"', html):
        found = re.fullmatch(r"([\d,]+) videos?", part)
        if found:
            videos = int(found.group(1).replace(",", ""))
    return {"channel_id": match.group(1), "videos": videos}


def parse_feed(xml: str) -> list[dict]:
    entries = []
    for body in re.findall(r"<entry>(.*?)</entry>", xml, re.S):
        def tag(pattern: str) -> str | None:
            found = re.search(pattern, body, re.S)
            return unescape(found.group(1)) if found else None
        views, likes = tag(r'<media:statistics views="(\d+)"'), tag(r'<media:starRating count="(\d+)"')
        entries.append({
            "id": tag(r"<yt:videoId>([^<]+)</yt:videoId>"), "title": tag(r"<title>([^<]*)</title>"),
            "published": tag(r"<published>([^<]+)</published>"),
            "views": int(views) if views is not None else None,
            "likes": int(likes) if likes is not None else None,
        })
    return entries


def parse_youtube_statistics(text: str) -> dict:
    items = json.loads(text).get("items") or []
    if not items:
        raise ValueError("Data API returned no channel")
    stats = items[0].get("statistics") or {}
    hidden = bool(stats.get("hiddenSubscriberCount"))
    number = lambda key: int(stats[key]) if str(stats.get(key, "")).isdigit() else None  # noqa: E731
    return {"subscribers": None if hidden else number("subscriberCount"), "subscribers_hidden": hidden,
            "channel_views": number("viewCount"), "videos": number("videoCount")}


def parse_lead_comments(comments: list[dict]) -> list[dict]:
    runs = []
    for comment in comments:
        body = comment.get("body") or ""
        found = LEAD_MARKER.search(body)
        if not found or (comment.get("user") or {}).get("login") != OWNER:
            continue
        sub = (re.findall(r"<sub>(.*?)</sub>", body, re.S) or [""])[-1]
        cost = re.search(r"cost estimate \$(\d+(?:\.\d+)?) \((API|inside the subscription)\)", sub)
        num = lambda pattern: int(m.group(1)) if (m := re.search(pattern, sub)) else None  # noqa: E731
        auth = re.search(r"\bauth (\w+)", sub)
        runs.append({
            "run": found.group(1), "at": comment.get("created_at"), "url": comment.get("html_url"),
            "cost_usd": float(cost.group(1)) if cost else None,
            "billed": bool(cost and cost.group(2) == "API"),
            "auth": auth.group(1) if auth else None,
            "exit": num(r"\bexit (-?\d+)"), "turns": num(r"\bnum_turns (\d+)"), "minutes": num(r"\bduration_min (\d+)"),
            "reported": "(the run wrote no report)" not in body,
        })
    return sorted(runs, key=lambda run: run["run"])


def parse_android_runs(data: dict) -> dict | None:
    runs = data.get("workflow_runs") or []
    if not runs:
        return None
    run = runs[0]
    return {"status": run.get("status"), "conclusion": run.get("conclusion"), "at": run.get("updated_at"),
            "sha": (run.get("head_sha") or "")[:12], "url": run.get("html_url"), "event": run.get("event")}


def add_history(history: list[dict], day: str, point: dict) -> list[dict]:
    """One point per UTC day (the latest reading of that day wins), at most HISTORY_DAYS."""
    kept = [row for row in history if isinstance(row, dict) and row.get("day") != day]
    return sorted(kept + [{"day": day, **point}], key=lambda row: row["day"])[-HISTORY_DAYS:]


# --- readers ----------------------------------------------------------------------------------

def gh_json(path: str) -> object:
    return json.loads(subprocess.check_output(["gh", "api", path], text=True))


def read_discord(channel: dict) -> dict:
    return parse_discord(fetch(f"https://discord.com/api/v10/invites/{channel['invite']}?with_counts=true"))


def read_youtube(channel: dict) -> dict:
    page = parse_channel_page(fetch(f"https://www.youtube.com/@{channel['handle']}?hl=en&gl=US"))
    reading = {"handle": channel["handle"], **page,
               "entries": parse_feed(fetch(f"https://www.youtube.com/feeds/videos.xml?channel_id={page['channel_id']}"))}
    key = os.environ.get("YOUTUBE_API_KEY", "").strip()
    if key:
        url = f"https://www.googleapis.com/youtube/v3/channels?part=statistics&id={page['channel_id']}&key={key}"
        stats = parse_youtube_statistics(fetch(url))
        reading.update({k: v for k, v in stats.items() if k != "videos"})
        reading["videos"] = stats["videos"] if stats["videos"] is not None else reading["videos"]
    return reading


def read_lead() -> dict:
    issues = gh_json(f"repos/{REPO}/issues?labels=project-lead&state=open&per_page=1")
    if not issues:
        raise ValueError("no open project-lead issue")
    number = issues[0]["number"]
    pages = json.loads(subprocess.check_output(
        ["gh", "api", "--paginate", "--slurp", f"repos/{REPO}/issues/{number}/comments?per_page=100"], text=True))
    return {"issue": number, "runs": parse_lead_comments([c for page in pages for c in page])}


def read_android() -> dict:
    data = gh_json(f"repos/{REPO}/actions/workflows/android-app.yml/runs?branch=main&per_page=1")
    return {"latest": parse_android_runs(data)}


def collect(previous: dict, readers: dict[str, Callable[[], dict]], at: str) -> dict:
    out = {"generated_at": at, "sources": {}, "errors": {}}
    old_sources = previous.get("sources") if isinstance(previous.get("sources"), dict) else {}
    for key, read in readers.items():
        try:
            out["sources"][key] = {"at": at, **read()}
        except Exception as error:  # noqa: BLE001 - one source failing must not drop the others
            message = f"{type(error).__name__}: {error}"
            secret = os.environ.get("YOUTUBE_API_KEY", "").strip()
            out["errors"][key] = {"at": at, "error": (message.replace(secret, "***") if secret else message)[:300]}
            if key in old_sources:
                out["sources"][key] = old_sources[key]
    point = {}
    fresh = {k: v for k, v in out["sources"].items() if v.get("at") == at}
    if "discord" in fresh:
        point["discord_members"] = fresh["discord"]["members"]
    for key, value in fresh.items():
        if key.startswith("youtube-"):
            views = [e["views"] for e in value.get("entries", []) if isinstance(e.get("views"), int)]
            point.setdefault("youtube_feed_views", {})[key] = sum(views)
            if isinstance(value.get("subscribers"), int):
                point.setdefault("youtube_subscribers", {})[key] = value["subscribers"]
    out["history"] = previous.get("history") if isinstance(previous.get("history"), list) else []
    if point:
        out["history"] = add_history(out["history"], at[:10], point)
    return out


def readers_for(channels: list[dict]) -> dict[str, Callable[[], dict]]:
    readers: dict[str, Callable[[], dict]] = {}
    for channel in channels:
        if channel.get("status") != "live":
            continue
        if channel.get("read") == "discord-invite":
            readers[channel["id"]] = lambda c=channel: read_discord(c)
        elif channel.get("read") == "youtube":
            readers[channel["id"]] = lambda c=channel: read_youtube(c)
    readers["lead"] = read_lead
    readers["android"] = read_android
    return readers


def write_atomic(path: Path, data: dict) -> None:
    # same pattern as sync_vitals_reports.py: readers see either the old or the new file
    with tempfile.NamedTemporaryFile(mode="w", dir=path.parent, delete=False) as out:
        temporary = Path(out.name)
        try:
            json.dump(data, out, ensure_ascii=False)
            out.flush()
            os.fchmod(out.fileno(), 0o640)
            os.replace(temporary, path)
        finally:
            temporary.unlink(missing_ok=True)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--out", type=Path, default=OUT)
    args = parser.parse_args()
    try:
        previous = json.loads(args.out.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        previous = {}
    channels = json.loads(SOURCES.read_text(encoding="utf-8"))["channels"]
    result = collect(previous if isinstance(previous, dict) else {}, readers_for(channels), now())
    write_atomic(args.out, result)
    print(f"channels: read {sorted(k for k, v in result['sources'].items() if v.get('at') == result['generated_at'])}; "
          f"failed {sorted(result['errors'])}")


if __name__ == "__main__":
    main()
