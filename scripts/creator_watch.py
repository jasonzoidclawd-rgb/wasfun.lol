#!/usr/bin/env python3
"""Watch creators for new uploads and turn each into a timed transcript.

Runs on the Mac mini as the logged-in user (deploy/mac-mini/creator-watch.sh,
every 30 minutes). Creators live in data/creators/sources.json. For each upload
published after `since` (26.22, owner decision 2026-11-15) that has not been
seen: download it at <=720p, read its burned-in subtitles (creator_ocr.py),
save the transcript under $WASFUN_CREATORS_HOME/transcripts/, delete the video
and queue the transcript. A Claude session then turns the queue into checked
claims (.claude/skills/creator-distill/SKILL.md) in data/creators/claims.json.

Transcripts are the creators' words and stay on the Mini, never in the repo.

    python3 scripts/creator_watch.py poll [--limit N] [--dry-run]
    python3 scripts/creator_watch.py pending          # queued transcript paths
    python3 scripts/creator_watch.py done ID [ID...]  # drop processed items
    python3 scripts/creator_watch.py check-claims     # validate the claims ledger
"""
from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import urllib.request
import xml.etree.ElementTree as ET
from datetime import date, datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCES = ROOT / "data" / "creators" / "sources.json"
CLAIMS = ROOT / "data" / "creators" / "claims.json"
KB = ROOT / "docs" / "research" / "mayhem-knowledge-base.zh-TW.md"
HOME = Path(os.environ.get("WASFUN_CREATORS_HOME", Path.home() / ".wasfun-creators"))
UA = ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/131.0 Safari/537.36")

# Titles about an older Mayhem version or an older patch than 26.22 are skipped.
OLDER_VERSION = re.compile(r"(?:海斗|大乱斗|大亂鬥|乱斗|亂鬥)\s*[123]\.\d|(?<![\d.])(?:16|26)\.(?:1\d|2[01])(?![\d])")

ATOM = "{http://www.w3.org/2005/Atom}"
YT = "{http://www.youtube.com/xml/schemas/2015}"

CLAIM_KINDS = {"number", "mechanic", "interaction", "build", "setting", "pool", "winrate", "opinion"}
CLAIM_STATUS = {"verified", "official", "unverified", "partly", "wrong", "needs_test", "dropped"}
# Owner rule 2026-11-17, widened 2026-12-17 (AGENTS.md "Claims about correctness"): "verified" only
# when the game itself was measured (a pool claim may also rest on recorded real games); Riot's notes
# or Riot's live game files stating the value is "official"; the wiki, third-party statistics or our
# own inference on top of the files (how values stack, what triggers) is "unverified".
MEASURED_EVIDENCE = {"custom_game", "owner_in_game"}
OFFICIAL_EVIDENCE = {"riot_notes", "riot_game_data"}
# riot_game_data refs that are not Riot's live files: PBE builds and our own match store
NOT_LIVE_FILES = re.compile(r"pbe|own-champion-augments|own-stats", re.I)
EVIDENCE_KINDS = {"riot_notes", "riot_game_data", "aramkit", "wiki", "owner_in_game", "custom_game"}
# Owner correction 2026-12-07: live servers have no custom ARAM Mayhem lobby; Howling Abyss has no
# practice tool, target dummies or bots; a real Mayhem game cannot force a champion or an augment. A test
# is either a pure champion/item mechanic in the Summoner's Rift Practice Tool, or an observation
# condition for real games and replays (which numbers to read and divide when the combination shows up).
TEST_KINDS = ("召喚峽谷練習工具", "實戰或回放")
NO_SUCH_TEST = re.compile(r"自訂|訓練模式|機器人|custom game", re.I)
DUMMY = re.compile(r"木樁|假人")  # target dummies exist only in the Summoner's Rift Practice Tool


def _names_missing_test(text: str) -> bool:
    return bool(NO_SUCH_TEST.search(text) or (DUMMY.search(text) and TEST_KINDS[0] not in text))


# ── listing ────────────────────────────────────────────────────────────────

def fetch(url: str, timeout: int = 30, doh: str = "") -> str:
    """GET a page. With `doh`, curl resolves the host over DNS-over-HTTPS (the same
    secure DNS the Mini's Chrome uses), for hosts the local resolver answers wrongly."""
    if doh:
        proc = subprocess.run(["curl", "-sSL", "--fail", "--max-time", str(timeout), "--doh-url", doh,
                               "-A", UA, "-H", "Accept-Language: zh-CN,zh;q=0.9", url],
                              check=True, capture_output=True, timeout=timeout + 5)
        return proc.stdout.decode("utf-8", "replace")
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "zh-CN,zh;q=0.9"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode("utf-8", "replace")


def parse_youtube_feed(xml_text: str) -> list[dict]:
    root = ET.fromstring(xml_text)
    out = []
    for entry in root.findall(f"{ATOM}entry"):
        vid = entry.findtext(f"{YT}videoId") or ""
        link = entry.find(f"{ATOM}link")
        out.append({
            "id": vid,
            "title": (entry.findtext(f"{ATOM}title") or "").strip(),
            "published": entry.findtext(f"{ATOM}published") or "",
            "url": link.get("href") if link is not None else f"https://www.youtube.com/watch?v={vid}",
        })
    return out


def parse_initial_state(html: str) -> dict:
    m = re.search(r"window\.__INITIAL_STATE__\s*=\s*(\{.*?\})\s*</script>", html, re.S)
    if not m:
        raise ValueError("no __INITIAL_STATE__ in page (logged out, blocked or changed)")
    return json.loads(re.sub(r"(?<=[:\[,])\s*undefined\b", "null", m.group(1)))


def xhs_published(note_id: str) -> str:
    """Xiaohongshu note ids start with the creation time as 8 hex digits (Unix seconds)."""
    seconds = int(note_id[:8], 16)
    return datetime.fromtimestamp(seconds, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def parse_xhs_profile(html: str) -> list[dict]:
    notes = parse_initial_state(html).get("user", {}).get("notes") or []
    flat = [n for group in notes for n in (group if isinstance(group, list) else [group])]
    out = []
    for item in flat:
        card = item.get("noteCard") or item.get("note_card") or item
        nid = card.get("noteId") or item.get("id") or ""
        token = card.get("xsecToken") or item.get("xsecToken") or ""
        if not re.fullmatch(r"[0-9a-f]{24}", nid):
            continue
        out.append({
            "id": nid,
            "title": (card.get("displayTitle") or card.get("display_title") or "").strip(),
            "published": xhs_published(nid),
            "type": card.get("type") or "",
            "url": f"https://www.xiaohongshu.com/explore/{nid}?xsec_token={token}&xsec_source=pc_user",
        })
    return out


def youtube_channel_id(creator: dict, state: dict) -> str:
    cid = creator.get("channel_id") or state.setdefault("channel_ids", {}).get(creator["id"], "")
    if not cid:
        page = fetch(f"https://www.youtube.com/@{creator['handle']}")
        m = re.search(r'"externalId":"(UC[\w-]{22})"', page)
        if not m:
            raise ValueError(f"no channel id on @{creator['handle']}")
        cid = state["channel_ids"][creator["id"]] = m.group(1)
    return cid


def list_uploads(creator: dict, state: dict) -> list[dict]:
    if creator["platform"] == "youtube":
        cid = youtube_channel_id(creator, state)
        return parse_youtube_feed(fetch(f"https://www.youtube.com/feeds/videos.xml?channel_id={cid}"))
    if creator["platform"] == "xiaohongshu":
        url = f"https://www.xiaohongshu.com/user/profile/{creator['profile_id']}"
        notes = parse_xhs_profile(fetch(url, doh=creator.get("doh", "")))
        return [n for n in notes if n["type"] in ("video", "")]
    raise ValueError(f"unsupported platform {creator['platform']}")


def skip_reason(upload: dict, since: str, seen: set[str]) -> str | None:
    if upload["id"] in seen:
        return "seen"
    if upload["published"] and upload["published"][:19] < since[:19]:
        return "before-since"
    if OLDER_VERSION.search(upload["title"]):
        return "older-version-title"
    return None


# ── state ──────────────────────────────────────────────────────────────────

def load_json(path: Path, default):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return default


def save_json(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    tmp.replace(path)


# ── download + transcript ──────────────────────────────────────────────────

def yt_dlp() -> list[str]:
    venv = HOME / "venv" / "bin" / "yt-dlp"
    return [str(venv)] if venv.exists() else ["yt-dlp"]


def download(url: str, out_dir: Path) -> Path:
    out_dir.mkdir(parents=True, exist_ok=True)
    tmpl = str(out_dir / "%(id)s.%(ext)s")
    proc = subprocess.run(
        # YouTube serves separate video/audio at 720p (ffmpeg merges); H.264 first, any codec next
        yt_dlp() + ["-q", "--no-playlist", "-f", "bv*[height<=720][vcodec^=avc1]+ba/bv*[height<=720]+ba/b[height<=720]/b",
                    "--merge-output-format", "mp4",
                    "-o", tmpl, "--print", "after_move:filepath", url],
        check=True, capture_output=True, text=True, timeout=600)
    return Path(proc.stdout.strip().splitlines()[-1])


def poll(limit: int, dry_run: bool) -> int:
    sources = load_json(SOURCES, None)
    state = load_json(HOME / "state.json", {"seen": {}})
    queue = load_json(HOME / "queue.json", [])
    since = sources["since"]
    new = 0
    for creator in sources["creators"]:
        if creator.get("chrome_only"):  # read by the daily Chrome task (creator-distill skill), not here
            continue
        seen = set(state["seen"].setdefault(creator["id"], {}))
        try:
            uploads = list_uploads(creator, state)
        except Exception as exc:  # one creator's outage must not stop the other
            print(f"[{creator['id']}] listing failed: {exc}", file=sys.stderr)
            continue
        for up in sorted(uploads, key=lambda u: u["published"]):
            reason = skip_reason(up, since, seen)
            if reason == "seen":
                continue
            if reason:
                state["seen"][creator["id"]][up["id"]] = reason
                continue
            if new >= limit:
                break
            print(f"[{creator['id']}] new {up['id']} {up['published'][:10]} {up['title'][:40]}")
            if dry_run:
                new += 1
                continue
            try:
                from creator_ocr import transcribe

                video = download(up["url"], HOME / "videos")
                lines = transcribe(video)
                video.unlink(missing_ok=True)
            except Exception as exc:
                print(f"[{creator['id']}] {up['id']} failed: {exc}", file=sys.stderr)
                continue  # not marked seen: retried next run
            record = {"creator": creator["id"], "creator_name": creator["name"], "platform": creator["platform"],
                      "id": up["id"], "title": up["title"], "published": up["published"],
                      "url": up["url"].split("?xsec_token=")[0], "lines": lines}
            path = HOME / "transcripts" / creator["id"] / f"{up['id']}.json"
            save_json(path, record)
            queue.append(str(path))
            state["seen"][creator["id"]][up["id"]] = "queued"
            new += 1
    if not dry_run:
        save_json(HOME / "state.json", state)
        save_json(HOME / "queue.json", sorted(set(queue)))
    print(f"new uploads: {new}; queue: {len(set(queue))}")
    return 0


# ── claims ledger ──────────────────────────────────────────────────────────

def validate_claims(rows: object) -> list[str]:
    """Errors in data/creators/claims.json; [] when valid."""
    if not isinstance(rows, list):
        return ["ledger must be a list"]
    errors, ids = [], set()
    for i, row in enumerate(rows):
        where = f"claim {i}"
        if not isinstance(row, dict):
            errors.append(f"{where}: not an object")
            continue
        for key in ("id", "creator", "video_id", "t", "claim", "kind", "patch", "status", "checked_at"):
            if not isinstance(row.get(key), str) or not row[key].strip():
                errors.append(f"{where}: needs a nonempty {key}")
        cid = row.get("id", "")
        if cid in ids:
            errors.append(f"{where}: duplicate id {cid}")
        ids.add(cid)
        if row.get("kind") not in CLAIM_KINDS:
            errors.append(f"{where}: kind must be one of {sorted(CLAIM_KINDS)}")
        if row.get("status") not in CLAIM_STATUS:
            errors.append(f"{where}: status must be one of {sorted(CLAIM_STATUS)}")
        if row.get("kind") in ("winrate", "opinion") and row.get("status") != "dropped":
            errors.append(f"{where}: win-rate and opinion claims are always dropped")
        evidence = row.get("evidence") or []
        status = row.get("status")
        if status in ("verified", "official", "unverified", "partly", "wrong") and not evidence:
            errors.append(f"{where}: {status} needs evidence")
        kinds = {ev.get("source_kind") for ev in evidence if isinstance(ev, dict)}
        if status == "verified" and evidence and not kinds & MEASURED_EVIDENCE:
            errors.append(f"{where}: verified needs an in-game measurement ({sorted(MEASURED_EVIDENCE)}); "
                          "the wiki or our inference agreeing is unverified, Riot's notes or files is official")
        live = {e.get("source_kind") for e in evidence if isinstance(e, dict)
                and not (e.get("source_kind") == "riot_game_data" and NOT_LIVE_FILES.search(str(e.get("ref", ""))))}
        if status == "official" and evidence and not live & OFFICIAL_EVIDENCE:
            errors.append(f"{where}: official needs Riot's notes or game files ({sorted(OFFICIAL_EVIDENCE)})")
        for ev in evidence:
            if not isinstance(ev, dict) or ev.get("source_kind") not in EVIDENCE_KINDS or not ev.get("ref"):
                errors.append(f"{where}: evidence needs source_kind in {sorted(EVIDENCE_KINDS)} and a ref")
        try:
            date.fromisoformat(row.get("checked_at", ""))
        except ValueError:
            errors.append(f"{where}: checked_at must be YYYY-MM-DD")
        if not re.fullmatch(r"\d+:\d{2}", row.get("t", "")):
            errors.append(f"{where}: t must be m:ss")
        errors.extend(f"{where}: {e}" for e in _prediction_errors(row))
        errors.extend(f"{where}: {e}" for e in _test_kind_errors(row))
    return errors


def _test_kind_errors(row: dict) -> list[str]:
    """Every test we write down must be one that can actually be run (owner correction 2026-12-07)."""
    errors = []
    texts = [("measure", row.get("measure")), ("not_formula", row.get("not_formula"))]
    texts += [("evidence note", ev.get("note")) for ev in row.get("evidence") or [] if isinstance(ev, dict)]
    for name, text in texts:
        if text and _names_missing_test(str(text)):
            errors.append(f"{name} describes a test that does not exist (custom Mayhem lobby, bots, dummies); "
                          f"use {TEST_KINDS[0]} for a pure champion/item mechanic or {TEST_KINDS[1]}觀測 for an augment")
    measure = str(row.get("measure") or "")
    if row.get("status") == "needs_test" and measure and not any(k in measure for k in TEST_KINDS):
        errors.append(f"measure must say where it is read: {TEST_KINDS[0]} or {TEST_KINDS[1]}觀測")
    return errors


def kb_test_errors(text: str) -> list[str]:
    """The same rule for the 怎麼驗 column of §8 待驗清單 in the knowledge base."""
    part = text.split("## 8. 待驗清單", 1)[-1].split("### 已確認", 1)[0]
    errors = []
    for line in part.splitlines():
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if len(cells) >= 6 and re.fullmatch(r"V\d+", cells[0]) and _names_missing_test(cells[3]):
            errors.append(f"knowledge base {cells[0]}: 怎麼驗 describes a test that does not exist")
    return errors


def _prediction_errors(row: dict) -> list[str]:
    """A test must be decidable before it is run (owner rule 2026-11-15: damage follows code, so
    every number is measurable). needs_test rows carry >= 2 competing hypotheses, each with the
    formula and the number it predicts for the same test, or say in not_formula why no number
    decides them (a direction, a key binding)."""
    preds = row.get("predictions")
    if preds is None:
        if row.get("status") == "needs_test" and not str(row.get("not_formula") or "").strip():
            return ["needs_test needs predictions (>= 2 hypotheses with expected numbers) or not_formula"]
        return []
    if not isinstance(preds, list) or len(preds) < 2:
        return ["predictions needs at least 2 hypotheses"]
    errors = []
    for p in preds:
        if not (isinstance(p, dict) and str(p.get("hypothesis") or "").strip()
                and str(p.get("formula") or "").strip()
                and isinstance(p.get("expected"), (int, float)) and not isinstance(p.get("expected"), bool)):
            errors.append("each prediction needs hypothesis, formula and a numeric expected")
    if not errors and len({round(float(p["expected"]), 4) for p in preds}) < len(preds):
        errors.append("predictions must expect different numbers, or the test cannot tell them apart")
    if not str(row.get("measure") or "").strip():
        errors.append("predictions need measure: what number to read in the test")
    return errors


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("poll")
    p.add_argument("--limit", type=int, default=12)
    p.add_argument("--dry-run", action="store_true")
    sub.add_parser("pending")
    d = sub.add_parser("done")
    d.add_argument("ids", nargs="+")
    sub.add_parser("check-claims")
    args = ap.parse_args(argv)
    if args.cmd == "poll":
        return poll(args.limit, args.dry_run)
    if args.cmd == "pending":
        for path in load_json(HOME / "queue.json", []):
            print(path)
        return 0
    if args.cmd == "done":
        queue = [p for p in load_json(HOME / "queue.json", []) if Path(p).stem not in set(args.ids)]
        save_json(HOME / "queue.json", queue)
        print(f"queue: {len(queue)}")
        return 0
    errors = validate_claims(load_json(CLAIMS, []))
    errors += kb_test_errors(KB.read_text(encoding="utf-8"))
    for err in errors:
        print(err, file=sys.stderr)
    print("claims ok" if not errors else f"{len(errors)} problem(s)")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    raise SystemExit(main(sys.argv[1:]))
