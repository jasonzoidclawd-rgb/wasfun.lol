#!/usr/bin/env python3
"""Record combo highlights from League replays for the 騷套路 shorts (project C).

Owner decision 2026-11-03 20:19Z: footage for the combo shorts comes from
automatically recorded replays, not from Jason's own play. This script runs on
the Mac mini with the League client open and signed in. It only uses what the
client offers every player:

  * the client's own replay feature (LCU /lol-replays): the "download" and
    "watch" buttons of match history, for one game at a time;
  * Riot's documented Replay API (https://127.0.0.1:2999/replay/*, enabled by
    `EnableReplayApi=1` in game.cfg), which moves the camera and the playback
    clock of a replay and can write the screen to a video file.

Compliance (AGENTS.md asks for explicit review of anything that automates the
game): nothing here plays a game, reads hidden information or injects into the
client. A replay is a finished game; the Replay API is Riot's own interface for
filming replays. The games come from the TW crawler's local database
(scripts/lcu_crawler.py), whose LCU reading of strangers' histories is the
owner-accepted risk recorded there. Published clips must not show other
players' names: the render settings below hide kill callouts, chat and the
scoreboard. Champion health bars stay on (Jason 2026-11-25: without them fights
are "really hard to tell who's fighting who"); the name above each bar is the
player's unless game.cfg has ShowSummonerNames=0, so `record` warns when it is 1.
Review the first clips by eye before posting anything.

Replays only play on the client's current patch, so a game must be recorded in
the same patch it was played in.

Usage on the Mac mini:
  python3 scripts/replay_clips.py probe                        # read-only checks
  python3 scripts/replay_clips.py scan                         # replay files on disk, best games first
  python3 scripts/replay_clips.py scan --augment bees --patch 16.22
  python3 scripts/replay_clips.py find --champion rumble --augment bees
  python3 scripts/replay_clips.py enable-replay-api            # once; backs up game.cfg
  python3 scripts/replay_clips.py record --game 1234567890 --champion rumble --dry-run
  python3 scripts/replay_clips.py record --game 1234567890 --champion rumble
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import sqlite3
import ssl
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Callable, Protocol

sys.path.insert(0, str(Path(__file__).resolve().parent))
from shorts_taste_check import CHAIN_LEAD_S, CHAIN_TAIL_S, multikill_chains  # noqa: E402
from mayhem_non_cards import non_card_label  # noqa: E402
from lcu_crawler import (  # noqa: E402
    DEFAULT_STATE_DIR,
    LcuHttp,
    AUGMENT_CATALOG_PATH,
    find_lockfile,
    game_hash,
    load_champions,
    parse_lockfile,
)

GAME_CFG_PATHS = (
    Path("/Applications/League of Legends.app/Contents/LoL/Config/game.cfg"),
    Path(r"C:\Riot Games\League of Legends\Config\game.cfg"),
)
REPLAY_API = "https://127.0.0.1:2999"
REPLAY_DIR = Path.home() / "Documents" / "League of Legends" / "Replays"
SITE_AUGMENTS_PATH = Path(__file__).resolve().parent.parent / "public" / "data" / "augments.json"
DEFAULT_OUT = Path.home() / "Desktop" / "wasfun.lol" / ".shorts-review" / "replays"

# A highlight is a run of takedowns the target took part in, each within
# CLUSTER_GAP_S of the previous one; the clip starts LEAD_S before the first and
# ends TAIL_S after the last, so the set-up and the result are both on screen.
CLUSTER_GAP_S = 12
LEAD_S = 8
TAIL_S = 4
MAX_CLIP_S = 40

# Callouts, chat and the scoreboard print names: off. Health bars are on so a fight
# shows who is on which team (Jason 2026-11-25); their name label follows game.cfg
# ShowSummonerNames (see summoner_names_shown).
RENDER_SETTINGS = {
    "cameraAttached": True,
    "cameraMode": "top",
    "healthBarChampions": True,
    "interfaceAll": True,
    "interfaceAnnounce": False,
    "interfaceChat": False,
    "interfaceFrames": False,
    "interfaceKillCallouts": False,
    "interfaceMinimap": False,
    "interfaceNeutralTimers": False,
    "interfaceQuests": False,
    "interfaceReplay": False,
    "interfaceScore": False,
    "interfaceScoreboard": False,
    "interfaceTarget": True,
    "interfaceTimeline": False,
}



def render_settings(announce: bool = False, hud: bool = False, score: bool = False) -> dict:
    """RENDER_SETTINGS, optionally with the game's own announcements ("PENTAKILL")
    and the team frames shown. On 16.23 the announcement carries champion portraits
    only; the team frames sit at the screen's left and right edges with champion
    names, outside the renderer's centre crop. Check a clip's frames for player
    names before using it. `score` shows the team kill score at the top."""
    return {**RENDER_SETTINGS, "interfaceAnnounce": announce, "interfaceFrames": hud, "interfaceScore": score}


def chosen_window(start: float | None, end: float | None) -> dict | None:
    """--from/--to -> one window that replaces the takedown plan."""
    if start is None and end is None:
        return None
    if start is None or end is None or end <= start or end - start > MAX_CLIP_S:
        raise SystemExit(f"--from and --to must both be given, in order, at most {MAX_CLIP_S} s apart")
    return {"start": start, "end": end, "takedowns": None}


def clip_folder(champion: str, index: int, window: dict) -> str:
    if window.get("takedowns") is None:
        return f"{champion}-t{int(window['start'])}-{int(window['end'])}"
    return f"{champion}-w{index}"  # a second champion of the same game gets its own folders


READY_STATES = {"watch"}
WAIT_STATES = {"downloading", "checking", "found", "download"}


# ── pure helpers ────────────────────────────────────────────────────────────
def rank_games(rows: list[tuple[str, dict]], champion: str, augment: str | None) -> list[dict]:
    """(game_id, sanitized export) rows -> the games where `champion` played
    (with `augment` when given), most takedowns first."""
    found = []
    for game_id, body in rows:
        for player in body.get("participants") or []:
            if player.get("championSlug") != champion:
                continue
            augments = player.get("augmentSlugs") or []
            if augment and augment not in augments:
                continue
            stats = player.get("stats") or {}
            takedowns = int(stats.get("kills", 0)) + int(stats.get("assists", 0))
            found.append({
                "gameId": game_id,
                "patch": body.get("patch"),
                "won": bool(player.get("won")),
                "takedowns": takedowns,
                "deaths": int(stats.get("deaths", 0)),
                "augments": augments,
            })
    found.sort(key=lambda row: (-row["takedowns"], row["deaths"], row["gameId"]))
    return found


def participant_for(detail: dict, champion_id: int) -> dict | None:
    """The participant (participantId, teamId) playing `champion_id`."""
    for raw in detail.get("participants") or []:
        if raw.get("championId") == champion_id and isinstance(raw.get("participantId"), int):
            return {"participantId": raw["participantId"], "teamId": raw.get("teamId")}
    return None


def takedown_times(timeline: dict, participant_id: int) -> list[float]:
    """Game seconds of every champion kill the participant made or assisted."""
    times = []
    for frame in timeline.get("frames") or []:
        for event in frame.get("events") or []:
            if event.get("type") != "CHAMPION_KILL":
                continue
            helpers = event.get("assistingParticipantIds") or []
            if event.get("killerId") == participant_id or participant_id in helpers:
                stamp = event.get("timestamp")
                if isinstance(stamp, (int, float)) and stamp >= 0:
                    times.append(stamp / 1000)
    return sorted(times)


def kill_times(timeline: dict, participant_id: int) -> list[float]:
    """Game seconds of every champion kill the participant made (not assists): the multikill banners."""
    times = []
    for frame in timeline.get("frames") or []:
        for event in frame.get("events") or []:
            stamp = event.get("timestamp")
            if (event.get("type") == "CHAMPION_KILL" and event.get("killerId") == participant_id
                    and isinstance(stamp, (int, float)) and stamp >= 0):
                times.append(stamp / 1000)
    return sorted(times)


def multikill_windows(kills: list[float]) -> list[dict]:
    """A recording window per multikill: the run-up before the first kill through the last banner,
    with margin over what shorts_taste_check requires. Longer than MAX_CLIP_S: record it back to back."""
    return [{"kills": chain, "start": round(chain[0] - CHAIN_LEAD_S - 3, 1), "end": round(chain[-1] + CHAIN_TAIL_S + 2, 1)}
            for chain in multikill_chains(kills)]


def highlight_windows(times: list[float], count: int, duration: float | None = None) -> list[dict]:
    """Cluster takedowns into fights and return the `count` biggest as
    {start, end, takedowns}, in game order."""
    clusters: list[list[float]] = []
    for moment in times:
        if clusters and moment - clusters[-1][-1] <= CLUSTER_GAP_S:
            clusters[-1].append(moment)
        else:
            clusters.append([moment])
    windows = []
    for cluster in clusters:
        start = max(0.0, cluster[0] - LEAD_S)
        end = cluster[-1] + TAIL_S
        if duration:
            end = min(end, duration)
        end = min(end, start + MAX_CLIP_S)
        windows.append({"start": round(start, 1), "end": round(end, 1), "takedowns": len(cluster)})
    best = sorted(windows, key=lambda w: (-w["takedowns"], w["start"]))[:count]
    return sorted(best, key=lambda w: w["start"])


def read_rofl(path: Path) -> tuple[str, dict]:
    """(game version, metadata) of a .rofl in format 2: "RIOT", a length-prefixed
    version string at byte 14, and at the end of the file a JSON document followed
    by its own length (uint32 LE). Reads the two ends only, not the ~10 MB between."""
    with path.open("rb") as handle:
        head = handle.read(64)
        if head[:4] != b"RIOT" or len(head) < 16:
            raise ValueError(f"{path.name} is not a .rofl file")
        version = head[15:15 + head[14]].decode("ascii", "replace")
        handle.seek(-4, 2)
        size = int.from_bytes(handle.read(4), "little")
        handle.seek(-4 - size, 2)
        return version, json.loads(handle.read(size))


def _count(row: dict, key: str) -> int:
    value = str(row.get(key, "")).strip()
    return int(value) if value.lstrip("-").isdigit() else 0


def site_augments(catalog: list[dict], public: list[dict]) -> dict[int, str]:
    """The game's numeric augment id -> the slug the site uses. The internal catalog
    knows the number and Riot's name id; its own slug is cut from that name id and
    differs from the site's for many augments (divine-domain vs rite-of-ascension)."""
    by_name_id = {row["augmentId"]: row["slug"] for row in public if row.get("augmentId") and row.get("slug")}
    out = {}
    for row in catalog:
        number = (row.get("cdragon") or {}).get("rosterId")
        if number is not None:
            slug = by_name_id.get(row.get("augmentId")) or row.get("slug")
            if slug:
                out[int(number)] = slug
    return out


def rofl_players(game_id: str, version: str, meta: dict, augments: dict[int, str]) -> list[dict]:
    """One row per player from a replay's own end-of-game stats. Only the champion,
    the augments and the score are read: a player's name or id never leaves the file."""
    rows = []
    for raw in json.loads(meta.get("statsJson") or "[]"):
        ids = [_count(raw, f"PLAYER_AUGMENT_{slot}") for slot in range(1, 7)]
        rows.append({
            "gameId": game_id,
            "patch": ".".join(version.split(".")[:2]),
            "champion": _key(raw.get("SKIN")),
            "augments": [augments.get(number) or non_card_label(number) or str(number) for number in ids if number],
            "kills": _count(raw, "CHAMPIONS_KILLED"),
            "deaths": _count(raw, "NUM_DEATHS"),
            "assists": _count(raw, "ASSISTS"),
            "multikill": _count(raw, "LARGEST_MULTI_KILL"),  # the biggest one, not how many
            "multikills": {size: _count(raw, f"{size.upper()}_KILLS") for size in ("double", "triple", "quadra", "penta")},
            "spree": _count(raw, "LARGEST_KILLING_SPREE"),
            "damage": _count(raw, "TOTAL_DAMAGE_DEALT_TO_CHAMPIONS"),
            "won": raw.get("WIN") == "Win",
            "minutes": round(_count(meta, "gameLength") / 60000, 1),
        })
    return rows


def rank_players(rows: list[dict], champion: str | None = None, augment: str | None = None,
                 patch: str | None = None) -> list[dict]:
    """The rows worth filming first: biggest multikill, then most kills."""
    kept = [row for row in rows
            if (not champion or row["champion"] == _key(champion))
            and (not augment or augment in row["augments"])
            and (not patch or row["patch"] == patch)]
    return sorted(kept, key=lambda row: (-row["multikill"], -row["kills"], row["deaths"], row["gameId"]))


# End-of-game fields that are not play: identities, settings, pings, ids of things.
NOT_PLAY = ("NAME", "PUUID", "RIOT_ID", "SUMMONER", "ID", "SKIN", "TEAM", "ITEM", "PERK", "KEYSTONE",
            "PING", "PLAYER_", "POSITION", "ROLE", "MUTED", "WAS_", "TIME_OF_", "2026_", "SURRENDER")


def stat_outliers(raw_rows: list[dict], champion: str) -> list[dict]:
    """Where one champion's end-of-game numbers stand out from the other nine:
    each numeric stat it leads, with the runner-up and how many times larger it is,
    biggest lead first. Champions only; a player's name never leaves the file."""
    me = next((row for row in raw_rows if _key(row.get("SKIN")) == _key(champion)), None)
    if me is None:
        raise SystemExit(f"{champion} is not in this replay")
    found = []
    for key, value in me.items():
        if any(part in key for part in NOT_PLAY):
            continue
        mine = _count(me, key)
        others = [(_count(row, key), _key(row.get("SKIN"))) for row in raw_rows if row is not me]
        if mine <= 0 or not others:
            continue
        runner, runner_champion = max(others)
        if mine > runner:
            found.append({"stat": key, "value": mine, "runnerUp": runner, "runnerUpChampion": runner_champion,
                          "times": round(mine / runner, 2) if runner else None})
    return sorted(found, key=lambda row: -(row["times"] or float("inf")))


def idle_seconds(ioreg_text: str) -> float | None:
    """Seconds since the last key press or mouse move, from `ioreg -c IOHIDSystem`
    (HIDIdleTime is in nanoseconds). None when the text has no such line."""
    match = re.search(r'"HIDIdleTime"\s*=\s*(\d+)', ioreg_text)
    return int(match.group(1)) / 1e9 if match else None


def unfinished_clip(folder: Path) -> Path | None:
    """The game writes a clip as <name>.webm.tmp and renames it when the recording
    closes. When the replay freezes first, that file still holds the frames."""
    if any(not clip.name.endswith("-salvaged.webm") for clip in folder.glob("*.webm")):
        return None
    return next(iter(sorted(folder.glob("*.webm.tmp"))), None)


def salvage_command(source: Path, target: Path) -> list[str]:
    # copy the video and the game sound as they are into a file with a proper index
    return ["ffmpeg", "-y", "-v", "error", "-i", str(source), "-map", "0:v:0", "-map", "0:a:0?", "-c", "copy", str(target)]


def silent_clips(clips: list[Path]) -> list[Path]:
    """Recordings without a sound track. On 16.23 the game sometimes starts a capture
    without its sound (its log says "No WWise Recorder plugin present ... or audio is
    off"); such a window has to be recorded again."""
    if not shutil.which("ffprobe"):
        return []
    found = [subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a", "-show_entries", "stream=index",
                             "-of", "csv=p=0", str(clip)], capture_output=True, text=True, check=False) for clip in clips]
    return [clip for clip, probe in zip(clips, found) if not probe.stdout.strip()]


def client_is_idle(phase: object) -> bool:
    """True when the client's gameflow phase means nobody is in a lobby, queue, champion select or game."""
    return phase in (None, "", "None", "EndOfGame", "PreEndOfGame", "WaitingForStats")


def _key(name: object) -> str:
    return "".join(ch for ch in str(name or "").lower() if ch.isalnum())


def selection_name(players: list[dict], champion: str) -> str | None:
    """Replay API /liveclientdata/playerlist -> the name the camera follows.
    `champion` is a slug or a display name ("twistedfate" ~ "Twisted Fate")."""
    for player in players:
        # championName is localized ("伊澤瑞爾" in a zh-TW client); rawChampionName ends in the English id
        raw = str(player.get("rawChampionName") or "").rsplit("_", 1)[-1]
        if _key(champion) in (_key(player.get("championName")), _key(raw)):
            # 16.23: only summonerName sticks (GET /replay/render echoes it and attaches the camera);
            # riotIdGameName and riotId came back empty (2026-11-22)
            return player.get("summonerName") or player.get("riotIdGameName") or player.get("riotId")
    return None


def recording_body(window: dict, path: Path, fps: int = 60, enforce: bool = True) -> dict:
    return {
        "recording": True,
        "path": str(path.resolve()),  # with a relative path the game recorded nothing (2026-11-22)
        "codec": "webm",
        "startTime": window["start"],
        "endTime": window["end"],
        "framesPerSecond": fps,
        "enforceFrameRate": enforce,
        "lossless": False,
        "replaySpeed": 1.0,
    }


def vertical_command(source: Path, target: Path) -> list[str]:
    """Centre crop to 9:16 (the camera is locked on the champion) at 1080x1920."""
    return [
        "ffmpeg", "-y", "-i", str(source),
        "-vf", "crop=ih*9/16:ih,scale=1080:1920",
        "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p",
        "-an", str(target),
    ]


def enable_replay_api(text: str) -> tuple[str, bool]:
    """game.cfg text with EnableReplayApi=1 under [General]; (text, changed)."""
    lines = text.splitlines()
    for index, line in enumerate(lines):
        if line.strip().lower().startswith("enablereplayapi"):
            if line.strip().replace(" ", "").lower() == "enablereplayapi=1":
                return text, False
            lines[index] = "EnableReplayApi=1"
            return "\n".join(lines) + "\n", True
    for index, line in enumerate(lines):
        if line.strip().lower() == "[general]":
            lines.insert(index + 1, "EnableReplayApi=1")
            return "\n".join(lines) + "\n", True
    return "[General]\nEnableReplayApi=1\n" + text, True


# ── I/O ─────────────────────────────────────────────────────────────────────
class Client(Protocol):
    def get(self, path: str) -> object: ...
    def post(self, path: str, body: dict) -> object: ...


class LocalHttp(LcuHttp):
    """LCU or Replay API on 127.0.0.1 (self-signed certificate, local only)."""

    def __init__(self, base: str, headers: dict[str, str] | None = None):
        self.base = base
        self.headers = {"Accept": "application/json", **(headers or {})}
        self.context = ssl.create_default_context()
        self.context.check_hostname = False
        self.context.verify_mode = ssl.CERT_NONE

    def post(self, path: str, body: dict) -> object:
        request = urllib.request.Request(
            self.base + path, data=json.dumps(body).encode(), method="POST",
            headers={**self.headers, "Content-Type": "application/json"},
        )
        with urllib.request.urlopen(request, context=self.context, timeout=20) as response:
            raw = response.read()
            return json.loads(raw) if raw.strip() else None


def lcu_client(lockfile: str | None) -> LocalHttp:
    port, password = parse_lockfile(find_lockfile(lockfile).read_text())
    plain = LcuHttp(port, password)
    return LocalHttp(plain.base, plain.headers)


def crawler_rows(db_path: Path) -> list[tuple[str, dict]]:
    """Every crawled game id with its sanitized export (joined by game hash)."""
    db = sqlite3.connect(str(db_path))
    try:
        bodies = {row[0]: json.loads(row[1]) for row in db.execute("SELECT game_hash, body FROM matches")}
        ids = [row[0] for row in db.execute("SELECT game_id FROM games WHERE done = 1")]
    finally:
        db.close()
    return [(game_id, bodies[game_hash(game_id)]) for game_id in ids if game_hash(game_id) in bodies]


def user_idle_seconds() -> float | None:
    """How long nobody has touched this Mac's keyboard or mouse (None elsewhere)."""
    if sys.platform != "darwin":
        return None
    done = subprocess.run(["ioreg", "-c", "IOHIDSystem", "-d", "4"], capture_output=True, text=True, check=False)
    return idle_seconds(done.stdout)


def close_replay() -> None:
    """End the replay by ending the one process that serves the Replay API port."""
    if sys.platform == "win32" or not shutil.which("lsof"):
        print("close the replay window by hand", file=sys.stderr)
        return
    found = subprocess.run(["lsof", "-ti", "tcp:2999", "-sTCP:LISTEN"], capture_output=True, text=True, check=False)
    for pid in found.stdout.split():
        subprocess.run(["kill", pid], check=False)


def finish_clip(clip_dir: Path) -> list[Path]:
    """The finished recordings in `clip_dir`, with a 9:16 copy of each. A recording
    the game never closed is recovered from its .tmp file first."""
    stuck = unfinished_clip(clip_dir)
    if stuck and shutil.which("ffmpeg"):
        subprocess.run(salvage_command(stuck, clip_dir / stuck.name.replace(".webm.tmp", "-salvaged.webm")), check=False)
    clips = sorted(clip_dir.glob("*.webm"))
    for webm in clips:
        if shutil.which("ffmpeg"):
            subprocess.run(vertical_command(webm, clip_dir / (webm.stem + "-9x16.mp4")), check=False)
    return clips


HOLD_KEY_SOURCE = Path(__file__).resolve().parent / "hold_key.swift"
C_KEYCODE = 8  # macOS virtual keycode of C


def hold_key_binary(out: Path) -> Path:
    """Compile scripts/hold_key.swift once and say whether it may post keys:
    without Accessibility permission macOS drops them without a word."""
    binary = out.parent / "bin" / "hold_key"
    if not binary.exists() or binary.stat().st_mtime < HOLD_KEY_SOURCE.stat().st_mtime:
        binary.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(["swiftc", "-O", str(HOLD_KEY_SOURCE), "-o", str(binary)], check=True)
    if subprocess.run([str(binary), str(C_KEYCODE), "0"], check=False).returncode != 0:
        raise SystemExit(f"{binary} may not post keys: give it Accessibility permission "
                         "(System Settings > Privacy & Security > Accessibility), then try again")
    return binary


def find_game_cfg() -> Path | None:
    return next((path for path in GAME_CFG_PATHS if path.is_file()), None)


def game_cfg_for(game_base: Path | None) -> Path | None:
    """The game.cfg the replay will read: the copy's own when it runs from a copied folder."""
    return game_base / "Config" / "game.cfg" if game_base else find_game_cfg()


def rofl_for(game_id: str, folder: Path = REPLAY_DIR) -> Path:
    found = sorted(folder.glob(f"*-{game_id}.rofl"))
    if not found:
        raise SystemExit(f"no replay file for game {game_id} in {folder}")
    return found[0]


def direct_launch_command(game_base: Path, rofl: Path, locale: str) -> list[str]:
    """The arguments the client itself passes when it opens a replay (LeagueClient log
    "Game args"), pointed at a copied game folder so a client update cannot replace it."""
    binary = game_base / "Game" / "LeagueofLegends.app" / "Contents" / "MacOS" / "LeagueofLegends"
    return [str(binary), str(rofl), f"-GameBaseDir={game_base}", f"-Locale={locale}", "-SkipBuild",
            "-EnableCrashpad=true", "-UseMetal=1:1"]


def summoner_names_shown(text: str) -> bool:
    """True unless exactly one explicit ShowSummonerNames=0 setting is present."""
    values = re.findall(r"(?mi)^\s*ShowSummonerNames\s*=\s*([01])\s*$", text)
    return values != ["0"]


def require_summoner_names_hidden(cfg: Path | None) -> None:
    """Refuse to record with health bars unless the name-hiding setting is explicit."""
    if cfg is None:
        raise SystemExit("cannot verify player-name privacy: game.cfg was not found; "
                         "refusing to record with champion health bars on")
    if summoner_names_shown(cfg.read_text(errors="replace")):
        raise SystemExit(f"{cfg} must contain exactly one ShowSummonerNames=0 setting; "
                         "refusing to record with champion health bars on")


def wait_for(check: Callable[[], bool], timeout: float, step: float = 2.0, sleep=time.sleep) -> bool:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        try:
            if check():
                return True
        except (urllib.error.URLError, OSError, ValueError):
            pass
        sleep(step)
    return False


# ── commands ────────────────────────────────────────────────────────────────
def cmd_probe(args) -> int:
    cfg = find_game_cfg()
    enabled = bool(cfg) and not enable_replay_api(cfg.read_text(errors="replace"))[1]
    print(f"game.cfg: {cfg or 'not found'}; EnableReplayApi=1: {enabled}")
    try:
        lcu = lcu_client(args.lockfile)
        print("client version:", lcu.get("/lol-patch/v1/game-version"))
        print("replay configuration:", json.dumps(lcu.get("/lol-replays/v1/configuration")))
    except SystemExit as exc:
        print(exc)
    except (urllib.error.URLError, OSError) as exc:
        print("LCU not reachable:", exc)
    try:
        print("replay API playback:", json.dumps(LocalHttp(REPLAY_API).get("/replay/playback")))
    except (urllib.error.URLError, OSError) as exc:
        print("replay API not reachable (fine when no replay is open):", exc)
    return 0


def cmd_find(args) -> int:
    rows = rank_games(crawler_rows(Path(args.db)), args.champion, args.augment)
    for row in rows[: args.limit]:
        print(json.dumps(row, ensure_ascii=False))
    if not rows:
        print("no crawled game matches", file=sys.stderr)
    return 0


def cmd_scan(args) -> int:
    folder, patch = Path(args.dir) if args.dir else None, args.patch
    if not folder or not patch:
        # the client knows where it keeps replays and which patch it can still play
        try:
            lcu = lcu_client(args.lockfile)
            folder = folder or Path(lcu.get("/lol-replays/v1/rofls/path"))
            patch = patch or ".".join(str(lcu.get("/lol-patch/v1/game-version")).split(".")[:2])
        except (SystemExit, urllib.error.URLError, OSError, TypeError):
            folder = folder or REPLAY_DIR
    public = json.loads(SITE_AUGMENTS_PATH.read_text(encoding="utf-8"))
    catalog = json.loads(AUGMENT_CATALOG_PATH.read_text(encoding="utf-8"))["augments"]
    augments, rows = site_augments(catalog, public if isinstance(public, list) else public["augments"]), []
    for path in sorted(folder.glob("*.rofl")):
        try:
            version, meta = read_rofl(path)
        except (OSError, ValueError) as exc:
            print(f"skipped {path.name}: {exc}", file=sys.stderr)
            continue
        rows += rofl_players(path.stem.rsplit("-", 1)[-1], version, meta, augments)
    found = rank_players(rows, args.champion, args.augment, None if args.all_patches else patch)
    for row in found[: args.limit]:
        print(json.dumps(row, ensure_ascii=False))
    scope = "any patch" if args.all_patches or not patch else f"patch {patch}"
    print(f"{len(found)} player rows on {scope} in {folder}", file=sys.stderr)
    return 0


def cmd_outliers(args) -> int:
    _version, meta = read_rofl(Path(args.rofl))
    for row in stat_outliers(json.loads(meta.get("statsJson") or "[]"), args.champion)[: args.limit]:
        print(json.dumps(row, ensure_ascii=False))
    return 0


def cmd_enable(args) -> int:
    cfg = Path(args.game_cfg) if args.game_cfg else find_game_cfg()
    if not cfg:
        raise SystemExit("game.cfg not found; pass --game-cfg PATH")
    text, changed = enable_replay_api(cfg.read_text(errors="replace"))
    if not changed:
        print(f"{cfg}: EnableReplayApi=1 already set")
        return 0
    # a dated copy each time: an older backup (another patch's settings) is never overwritten
    backup = cfg.with_name(f"{cfg.name}.wasfun-backup-{time.strftime('%Y%m%dT%H%M%S')}")
    shutil.copy2(cfg, backup)
    cfg.write_text(text)
    print(f"{cfg}: EnableReplayApi=1 set (backup {backup}); restart the client")
    return 0


def replay_state(lcu: Client, game_id: str) -> str | None:
    """The client's replay state for one game; None when it has no replay entry yet (404)."""
    try:
        return (lcu.get(f"/lol-replays/v1/metadata/{game_id}") or {}).get("state")
    except urllib.error.HTTPError as error:
        if error.code == 404:
            return None
        raise


def create_entry_path(game_id: str, detail: dict) -> str:
    """The match-history button's first step for a game the client has never listed (Jason 2026-12-13)."""
    missing = [key for key in ("gameVersion", "gameType", "queueId") if detail.get(key) in (None, "")]
    if missing:
        raise SystemExit(f"match history for {game_id} lacks {', '.join(missing)}; cannot create its replay entry")
    return (f"/lol-replays/v1/metadata/{game_id}/create/gameVersion/{detail['gameVersion']}"
            f"/gameType/{detail['gameType']}/queueId/{detail['queueId']}")


def download_replay(lcu: Client, game_id: str, detail: dict, timeout: float = 300, sleep=time.sleep) -> str:
    """Press match history's download button for one game, as a player would.

    Owner decision 2026-12-13 (Jason: 「下載回放也算例外」): downloading a replay is part
    of the shorts replay exception. A game the client has never listed has no replay
    entry (metadata 404), so the entry is created first, then downloaded. One game per
    call; nothing else on the client is touched."""
    state = replay_state(lcu, game_id)
    if state is None:
        lcu.post(create_entry_path(game_id, detail), {})
        wait_for(lambda: replay_state(lcu, game_id) not in (None, "checking"), 30, sleep=sleep)
        state = replay_state(lcu, game_id)
    if state in READY_STATES:
        return state
    if state not in WAIT_STATES:
        raise SystemExit(f"replay state is {state!r}; only current-patch games can be replayed")
    lcu.post(f"/lol-replays/v1/rofls/{game_id}/download", {"componentType": "replay-button_match-history"})
    if not wait_for(lambda: replay_state(lcu, game_id) in READY_STATES, timeout, sleep=sleep):
        raise SystemExit(f"replay download did not finish in {int(timeout)} s")
    return "watch"


def cmd_download(args) -> int:
    """Download one game's replay only (no window opens), when no lobby or game is open."""
    lcu = lcu_client(args.lockfile)
    phase = lcu.get("/lol-gameflow/v1/gameflow-phase")
    if not client_is_idle(phase):
        raise SystemExit(f"the client is busy (gameflow phase {phase!r}); try again when no lobby or game is open")
    detail = lcu.get(f"/lol-match-history/v1/games/{args.game}") or {}
    download_replay(lcu, args.game, detail)
    print(f"{args.game}: downloaded into {lcu.get('/lol-replays/v1/rofls/path')}")
    return 0


def cmd_record(args) -> int:
    game_base = Path(args.game_base) if args.game_base else None
    if game_base and not (args.detail and args.timeline):
        raise SystemExit("--game-base needs --detail and --timeline (saved match history JSON)")
    lcu = None if game_base else lcu_client(args.lockfile)
    champions = load_champions()
    champion_id = next((cid for cid, slug in champions.items() if slug == args.champion), None)
    if champion_id is None:
        raise SystemExit(f"unknown champion slug {args.champion}")
    detail = json.loads(Path(args.detail).read_text()) if game_base else lcu.get(f"/lol-match-history/v1/games/{args.game}")
    target = participant_for(detail, champion_id)
    if not target:
        raise SystemExit(f"{args.champion} is not in game {args.game}")
    timeline = (json.loads(Path(args.timeline).read_text()) if game_base
                else lcu.get(f"/lol-match-history/v1/game-timelines/{args.game}"))
    windows = highlight_windows(takedown_times(timeline, target["participantId"]), args.windows,
                                detail.get("gameDuration"))
    chosen = chosen_window(args.start, args.end)
    if chosen:
        windows = [chosen]
    settings = render_settings(args.announce, args.hud, args.score)
    if not args.dry_run and windows:
        require_summoner_names_hidden(game_cfg_for(game_base))
    plan = {"gameId": args.game, "champion": args.champion, "windows": windows,
            "multikills": multikill_windows(kill_times(timeline, target["participantId"])), "render": settings}
    print(json.dumps(plan, ensure_ascii=False, indent=2))
    if args.dry_run or not windows:
        return 0

    holder = hold_key_binary(Path(args.out)) if args.hold_c else None

    replay = LocalHttp(REPLAY_API)
    def game_open() -> bool:
        try:
            return isinstance(replay.get("/replay/playback"), dict)
        except (urllib.error.URLError, OSError):
            return False

    # opening a replay takes over the game window: never while the owner is in a lobby, queue or game
    phase = None if game_base else lcu.get("/lol-gameflow/v1/gameflow-phase")
    if game_base and game_open():
        raise SystemExit("another replay is open (port 2999 answers); try again when it is closed")
    if not game_base and not client_is_idle(phase):
        raise SystemExit(f"the client is busy (gameflow phase {phase!r}); try again when no lobby or game is open")

    # A replay opens full screen. Someone switching away from it mid-recording stalls
    # the game, so with --idle-seconds the recording waits until the Mac is left alone.
    if args.idle_seconds and user_idle_seconds() is not None:
        if not wait_for(lambda: (user_idle_seconds() or 0) >= args.idle_seconds, args.idle_wait, step=15.0):
            raise SystemExit(f"someone used this Mac throughout the last {args.idle_wait} s; nothing was recorded")
        if game_base and game_open():
            raise SystemExit("another replay is open (port 2999 answers); try again when it is closed")
        if not game_base:
            phase = lcu.get("/lol-gameflow/v1/gameflow-phase")
            if not client_is_idle(phase):
                raise SystemExit(f"the client is busy (gameflow phase {phase!r}); try again when no lobby or game is open")

    if game_base:
        subprocess.Popen(direct_launch_command(game_base, rofl_for(args.game), args.locale),
                         cwd=str(game_base / "Game"), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    else:
        download_replay(lcu, args.game, detail)
        lcu.post(f"/lol-replays/v1/rofls/{args.game}/watch", {"componentType": "replay-button_match-history"})

    if not wait_for(game_open, 180):
        raise SystemExit("Replay API did not answer; run enable-replay-api and restart the client")
    players = replay.get("/liveclientdata/playerlist") or []
    name = selection_name(players, args.champion)
    replay.post("/replay/render", {**settings, **({"selectionName": name} if name else {})})

    out = Path(args.out) / str(args.game)
    out.mkdir(parents=True, exist_ok=True)
    # a chosen window keeps the takedown plan.json of earlier recordings
    plan_file = f"plan-{clip_folder(args.champion, 1, chosen)}.json" if chosen else "plan.json"
    (out / plan_file).write_text(json.dumps(plan, ensure_ascii=False, indent=2))
    recorded, frozen = 0, False
    try:
        for index, window in enumerate(windows, start=1):
            if args.window_index and index != args.window_index:
                continue
            clip_dir = out / clip_folder(args.champion, index, window)
            clip_dir.mkdir(exist_ok=True)
            length = window["end"] - window["start"]
            try:
                replay.post("/replay/playback", {"time": max(0.0, window["start"] - 1), "paused": False, "speed": 1.0})
                replay.post("/replay/recording", recording_body(window, clip_dir, enforce=not args.free_frame_rate))
                if holder:
                    # C held with the champion selected shows its full stats panel
                    subprocess.Popen([str(holder), str(C_KEYCODE), str(length + 2)])
                if not args.poll:
                    # On 16.22 the game froze mid-capture twice while this script asked for the
                    # recording state every second; leave it alone until the clip should be done.
                    time.sleep(length + 3)
                wait_for(lambda: not (replay.get("/replay/recording") or {}).get("recording"), length + 60, step=1.0)
                replay.get("/replay/playback")  # a frozen game still accepts the connection but never answers
            except (urllib.error.URLError, OSError):
                frozen = True
            clips = finish_clip(clip_dir)
            recorded += len(clips)
            for clip in silent_clips(clips):
                print(f"no game sound in {clip}: record this window again", file=sys.stderr)
            if frozen:
                break
    finally:
        close_replay()
    if frozen:
        raise SystemExit(f"the replay stopped answering during clip {index}; {recorded} clip(s) kept in {out}")
    print(f"{recorded} clip(s) in {out}")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--lockfile", help="League client lockfile (default: standard install paths)")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("probe", help="read-only checks of the client, game.cfg and Replay API")
    find = sub.add_parser("find", help="crawled games with a champion (and augment), most takedowns first")
    find.add_argument("--champion", required=True)
    find.add_argument("--augment")
    find.add_argument("--db", default=str(DEFAULT_STATE_DIR / "crawler.sqlite"))
    find.add_argument("--limit", type=int, default=10)
    scan = sub.add_parser("scan", help="replay files on disk: who played what with which augments, best first")
    scan.add_argument("--dir", help="replay folder (default: the client's own, else ~/Documents/League of Legends/Replays)")
    scan.add_argument("--patch", help="e.g. 16.22 (default: the running client's patch; replays only play on it)")
    scan.add_argument("--all-patches", action="store_true")
    scan.add_argument("--champion")
    scan.add_argument("--augment")
    scan.add_argument("--limit", type=int, default=15)
    outliers = sub.add_parser("outliers", help="the end-of-game stats one champion leads, biggest lead first")
    outliers.add_argument("--rofl", required=True)
    outliers.add_argument("--champion", required=True)
    outliers.add_argument("--limit", type=int, default=15)
    enable = sub.add_parser("enable-replay-api", help="set EnableReplayApi=1 in game.cfg (backs it up)")
    enable.add_argument("--game-cfg")
    download = sub.add_parser("download", help="download one game's replay through match history (no window opens)")
    download.add_argument("--game", required=True)
    record = sub.add_parser("record", help="download, open and film one game's highlights")
    record.add_argument("--game", required=True)
    record.add_argument("--champion", required=True, help="champion slug, e.g. rumble")
    record.add_argument("--windows", type=int, default=2)
    record.add_argument("--out", default=str(DEFAULT_OUT))
    record.add_argument("--dry-run", action="store_true", help="print the highlight plan only")
    record.add_argument("--window-index", type=int, default=0, help="record only this window of the plan (1 = first)")
    record.add_argument("--from", dest="start", type=float, help="record this game second instead of the plan (with --to)")
    record.add_argument("--to", dest="end", type=float)
    record.add_argument("--announce", action="store_true", help="show the game's own announcements (PENTAKILL)")
    record.add_argument("--hud", action="store_true", help="show the team frames at the screen's sides (portraits, levels, health)")
    record.add_argument("--score", action="store_true", help="show the team kill score at the top of the screen")
    record.add_argument("--hold-c", action="store_true",
                        help="macOS: hold C through each clip, which shows the selected champion's stats panel")
    record.add_argument("--poll", action="store_true", help="ask the game for the recording state while it captures")
    record.add_argument("--free-frame-rate", action="store_true", help="do not make the game hold the clip's frame rate")
    record.add_argument("--idle-seconds", type=float, default=0,
                        help="macOS: wait until nobody has touched the keyboard or mouse for this long")
    record.add_argument("--idle-wait", type=float, default=3600, help="give up after waiting this many seconds")
    record.add_argument("--game-base", help="open the replay from this copied LoL folder (Game/ and Config/) "
                                            "without the client; needs --detail and --timeline")
    record.add_argument("--detail", help="saved /lol-match-history/v1/games/<id> JSON (with --game-base)")
    record.add_argument("--timeline", help="saved /lol-match-history/v1/game-timelines/<id> JSON (with --game-base)")
    record.add_argument("--locale", default="zh_TW", help="game language with --game-base")
    args = parser.parse_args(argv)
    return {"probe": cmd_probe, "find": cmd_find, "outliers": cmd_outliers, "scan": cmd_scan, "enable-replay-api": cmd_enable, "record": cmd_record, "download": cmd_download}[args.command](args)


if __name__ == "__main__":
    sys.exit(main())
