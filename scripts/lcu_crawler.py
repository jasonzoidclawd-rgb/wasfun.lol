#!/usr/bin/env python3
"""Collect recent ARAM: Mayhem games through the League client (LCU) of a
dedicated TW alt account, and upload them de-identified to /api/telemetry/upload.

Owner decision 2026-10-27 07:09Z: "TW alt-account crawl, no OP.GG". The crawl
starts from the alt's own match history and spreads through the players in each
game it reads (snowball). Reading strangers' match histories through the client
breaks Riot's automation terms: an owner-accepted risk, worst case the alt is
banned. Never run it on a main account. The data is a private TW shadow lane and
is never blended with ARAMKit rows.

Free-first (2026-10-27): every game is kept in the local SQLite on the
crawling machine and the refresh on that same machine aggregates it; nothing
needs a cloud service. --upload additionally sends games to the site's telemetry
endpoint (the overlay's channel). What would leave the machine is the
SafeMatchExport shape the overlay sends
(overlay/src-tauri/src/sanitize.rs, re-validated by src/lib/telemetry/validate.ts):
SHA-256 of the game id, champion and augment slugs, items, win, K/D/A, damage.
PUUIDs stay in the local state database only, to drive the crawl.

LCU payload shape (the same fields arammeta's collector reads):
  history  /lol-match-history/v1/products/lol/{puuid}/matches -> games.games[]
           with gameId, queueId (sometimes missing: gameMode KIWI), gameVersion
  game     /lol-match-history/v1/games/{gameId} -> participants[] with championId,
           teamId, stats.{win, kills, ..., item0..6, playerAugment1..6};
           participantIdentities[].player.puuid

Usage on the crawling machine (League client open and signed in to the alt):
  python3 scripts/lcu_crawler.py --dry-run            # one game, printed, nothing stored
  python3 scripts/lcu_crawler.py                      # crawl into ~/.wasfun-crawler/crawler.sqlite
  WASFUN_DEVICE_TOKEN=... python3 scripts/lcu_crawler.py --upload
  # also download each kept game's replay for augment damage (one per 30 s),
  # including the current-patch games kept before this existed:
  WASFUN_DEVICE_TOKEN=... python3 scripts/lcu_crawler.py --upload --replay-every 30 --replay-backfill
"""

from __future__ import annotations

import argparse
import base64
import gzip
import hashlib
import json
import os
import random
import secrets
import sqlite3
import ssl
import sys
import time
import urllib.error
import urllib.request
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable, Protocol

ROOT = Path(__file__).resolve().parent.parent
CHAMPIONS_PATH = ROOT / "public" / "data" / "champions.json"
AUGMENT_CATALOG_PATH = ROOT / "data" / "internal" / "augment-base-catalog.json"

# ARAM: Mayhem is LCU queue 2400 (TW client, 2026-10-19 probe) and 3270 (Jason's TW
# client diagnostics during a Mayhem augment pick, 2026-10-28 04:48Z). Both are
# read; the export keeps 2400, the id the SafeMatchExport contract and
# src/lib/telemetry/validate.ts use for the mode.
ARAM_MAYHEM_QUEUE = 2400
ARAM_MAYHEM_QUEUES = frozenset({2400, 3270})
# A history row without queueId is guessed from gameMode; KIWI is both 2400 and
# the rarer 2450, so it maps to 2400 (arammeta makes the same call).
MODE_TO_QUEUE = {"KIWI": ARAM_MAYHEM_QUEUE}
LOCKFILE_PATHS = (
    Path("/Applications/League of Legends.app/Contents/LoL/lockfile"),
    Path(r"C:\Riot Games\League of Legends\lockfile"),
)
DEFAULT_ENDPOINT = "https://wasfun.lol/api/telemetry/upload"
DEFAULT_STATE_DIR = Path.home() / ".wasfun-crawler"
HISTORY_PAGE = 20  # the LCU keeps about the last 20 games per player
REVISIT_MS = 24 * 3600 * 1000  # a player's next ~20 games take about a day
# A page with no current-patch Mayhem game (an SR or ARAM regular) costs a
# request and feeds nothing, so that player waits a week.
IDLE_REVISIT_MS = 7 * 24 * 3600 * 1000
JITTER = 0.3  # +-30% on the request interval
# The frontier rarely runs dry, so the client patch is re-read on a timer as
# well as when idle; otherwise a client update would filter out new games.
PATCH_CHECK_MS = 10 * 60 * 1000
SERVER_BATCH_LIMIT = 100  # parseBatch rejects bigger batches

# Replay numbers (owner ask 2026-12-07: "collect the augment damage too"). The
# client's game page has no augment damage and no teammate healing/shielding;
# a replay's end-of-game stats (statsJson) have all three. With --replay-every
# the crawler downloads the replay of a game it uploaded, reads only the end of
# the file, deletes the file and sends the numbers to the same endpoint the
# overlay uses (src/lib/telemetry/replay-stats.ts). Same rules as
# overlay/src-tauri/src/replay_stats.rs: champion + side + numbers only, and a
# missing augment damage count is left out, never sent as zero.
DEFAULT_REPLAY_ENDPOINT = "https://wasfun.lol/api/telemetry/replay-stats"
REPLAY_SERVER_LIMIT = 20  # MAX_REPLAY_GAMES in replay-stats.ts
AUGMENT_DAMAGE_SUFFIX = "_Kiwi_AugmentDamage"  # "2026_S2A2_Kiwi_AugmentDamage"
MAX_REPLAY_METADATA_BYTES = 4_000_000
REPLAY_READY = "watch"
# /lol-replays/v1/metadata states after which the replay will never come
REPLAY_GONE = frozenset({"incompatible", "missingOrExpired", "unsupported", "lost"})
REPLAY_TIMEOUT_S = 300
REPLAY_MAX_TRIES = 3


# ── pure helpers ────────────────────────────────────────────────────────────
def parse_lockfile(text: str) -> tuple[int, str]:
    """`LeagueClient:<pid>:<port>:<password>:https` -> (port, password)."""
    parts = text.strip().split(":")
    if len(parts) < 5:
        raise ValueError("lockfile is not name:pid:port:password:protocol")
    return int(parts[2]), parts[3]


def client_patch(version: object) -> str | None:
    """LCU build string "16.21.712.1234" -> "16.21", the client's own numbering."""
    parts = str(version or "").split(".")
    if len(parts) < 2 or not parts[0].isdigit() or not parts[1].isdigit():
        return None
    return f"{int(parts[0])}.{int(parts[1])}"


def site_patch(client: str) -> str:
    """Client "16.21" -> the year-based "26.21" that pipeline-status, ARAMKit and
    the telemetry loader use (client major + 10, as in aramgg_normalize)."""
    major, minor = client.split(".")
    return f"{int(major) + 10}.{minor}"


def game_hash(game_id: object) -> str:
    """Same digest as sanitize.rs, so overlay and crawler uploads dedupe together."""
    return hashlib.sha256(str(game_id).encode()).hexdigest()


def history_games(history: object) -> list[dict]:
    if not isinstance(history, dict):
        return []
    games = history.get("games")
    if isinstance(games, dict):
        games = games.get("games")
    return [game for game in games or [] if isinstance(game, dict)]


def queue_id(game: dict) -> int:
    queue = game.get("queueId")
    if isinstance(queue, int) and queue >= 0:
        return queue
    return MODE_TO_QUEUE.get(str(game.get("gameMode", "")), -1)


def mayhem_games(history: object, patch: str | None) -> list[tuple[str, int]]:
    """(gameId, gameCreation ms) of the Mayhem games in a history page, on the
    current client patch when one is known."""
    games = []
    for game in history_games(history):
        if queue_id(game) not in ARAM_MAYHEM_QUEUES or game.get("gameId") is None:
            continue
        if patch is not None and client_patch(game.get("gameVersion")) != patch:
            continue
        created = game.get("gameCreation")
        games.append((str(game["gameId"]), created if isinstance(created, int) and created > 0 else 0))
    return games


def mayhem_game_ids(history: object, patch: str | None) -> list[str]:
    return [game_id for game_id, _ in mayhem_games(history, patch)]


def participant_puuids(detail: dict) -> list[str]:
    puuids = []
    for identity in detail.get("participantIdentities") or []:
        player = identity.get("player") if isinstance(identity, dict) else None
        puuid = (player or {}).get("puuid") or (identity or {}).get("puuid")
        if isinstance(puuid, str) and puuid:
            puuids.append(puuid)
    return puuids


def _count(stats: dict, key: str) -> int:
    value = stats.get(key)
    return int(value) if isinstance(value, (int, float)) and value >= 0 else 0


def sanitize_game(
    detail: dict,
    champions: dict[int, str],
    augments: dict[int, str],
    source: str,
    collected_at: str,
    slot: Callable[[], str] = lambda: secrets.token_hex(8),
) -> dict:
    """Build the allowlisted SafeMatchExport from an LCU game; raise ValueError
    when the game is not a usable Mayhem game."""
    if queue_id(detail) not in ARAM_MAYHEM_QUEUES:
        raise ValueError(f"not a Mayhem game (queue {detail.get('queueId')})")
    if detail.get("gameId") is None:
        raise ValueError("game is missing gameId")
    client = client_patch(detail.get("gameVersion"))
    if client is None:
        raise ValueError("game is missing a valid gameVersion")
    duration = detail.get("gameDuration")
    if not isinstance(duration, int) or duration <= 0:
        raise ValueError("game is missing gameDuration")
    raw_participants = detail.get("participants")
    if not isinstance(raw_participants, list) or len(raw_participants) != 10:
        raise ValueError("game does not have 10 participants")

    participants = []
    for raw in raw_participants:
        team = raw.get("teamId")
        if team not in (100, 200):
            raise ValueError(f"unsupported team {team!r}")
        champion_id = raw.get("championId")
        if not isinstance(champion_id, int) or champion_id <= 0:
            raise ValueError("participant is missing championId")
        stats = raw.get("stats") if isinstance(raw.get("stats"), dict) else {}
        augment_ids = [_count(stats, f"playerAugment{index}") for index in range(1, 7)]
        participants.append({
            "slot": slot(),
            "team": team,
            "championSlug": champions.get(champion_id, f"champion-{champion_id}"),
            "augmentSlugs": [augments.get(aid, f"roster-{aid}") for aid in augment_ids if aid > 0],
            "itemIds": [str(item) for item in (_count(stats, f"item{i}") for i in range(7)) if item > 0],
            "won": stats.get("win") is True,
            "stats": {
                "kills": _count(stats, "kills"),
                "deaths": _count(stats, "deaths"),
                "assists": _count(stats, "assists"),
                "damageToChampions": _count(stats, "totalDamageDealtToChampions"),
            },
        })
    if {p["team"] for p in participants} != {100, 200}:
        raise ValueError("game does not have two teams")

    return {
        "schemaVersion": 1,
        "gameHash": game_hash(detail["gameId"]),
        "patch": site_patch(client),
        "queueId": ARAM_MAYHEM_QUEUE,
        "durationSeconds": duration,
        "collectedAt": collected_at,
        "source": source,
        "participants": participants,
    }


def upload_body(matches: list[dict]) -> bytes:
    """The overlay's upload format: a gzip {schemaVersion, matches} envelope."""
    return gzip.compress(json.dumps({"schemaVersion": 1, "matches": matches}).encode())


def load_champions(path: Path = CHAMPIONS_PATH) -> dict[int, str]:
    rows = json.loads(path.read_text(encoding="utf-8"))["champions"]
    return {int(row["id"]): row["slug"] for row in rows if str(row.get("id", "")).isdigit()}


def load_augments(path: Path = AUGMENT_CATALOG_PATH) -> dict[int, str]:
    """LCU playerAugmentN is CDragon's roster id (3081 = weapon-of-destiny)."""
    out = {}
    for row in json.loads(path.read_text(encoding="utf-8"))["augments"]:
        roster = (row.get("cdragon") or {}).get("rosterId")
        if roster is not None and row.get("slug"):
            out[int(roster)] = row["slug"]
    return out


def read_replay_metadata(path: Path) -> dict:
    """A format-2 replay: "RIOT" first, and last a JSON document followed by its
    own length (uint32 little-endian). Reads the two ends only."""
    with open(path, "rb") as handle:
        if handle.read(4) != b"RIOT":
            raise ValueError("not a replay file")
        handle.seek(0, os.SEEK_END)
        length = handle.tell()
        handle.seek(-4, os.SEEK_END)
        size = int.from_bytes(handle.read(4), "little")
        if size == 0 or size > MAX_REPLAY_METADATA_BYTES or size + 8 > length:
            raise ValueError("replay metadata has a bad length")
        handle.seek(-4 - size, os.SEEK_END)
        return json.loads(handle.read(size))


def _stat(row: dict, key: str) -> int | None:
    """statsJson writes numbers as text; None when missing or not a whole number."""
    value = row.get(key)
    try:
        number = int(str(value).strip())
    except (TypeError, ValueError):
        return None
    return number if number >= 0 else None


def skin_slug(skin: object) -> str | None:
    """The replay's champion name as the site's slug ("MonkeyKing" -> "monkeyking")."""
    slug = "".join(letter.lower() for letter in str(skin or "") if letter.isascii() and letter.isalnum())
    return slug or None


def replay_players(metadata: dict) -> list[dict] | None:
    """The ten players' replay numbers, or None when the replay is not ten
    players or a player lacks a healing or shielding number."""
    try:
        rows = json.loads(metadata.get("statsJson") or "")
    except (TypeError, ValueError):
        return None
    if not isinstance(rows, list) or len(rows) != 10:
        return None
    players = []
    for row in rows:
        if not isinstance(row, dict):
            return None
        team, slug = _stat(row, "TEAM"), skin_slug(row.get("SKIN"))
        heals, shields = _stat(row, "TOTAL_HEAL_ON_TEAMMATES"), _stat(row, "TOTAL_DAMAGE_SHIELDED_ON_TEAMMATES")
        if team not in (100, 200) or slug is None or heals is None or shields is None:
            return None
        player = {"championSlug": slug, "team": team, "healsOnTeammates": heals, "damageShieldedOnTeammates": shields}
        key = next((key for key in row if key.endswith(AUGMENT_DAMAGE_SUFFIX)), None)
        augment_damage = _stat(row, key) if key else None
        if augment_damage is not None:
            player["augmentDamage"] = augment_damage
        players.append(player)
    return players


def now_ms() -> int:
    return int(time.time() * 1000)


# ── local state: crawl frontier and upload spool ────────────────────────────
class State:
    """SQLite on the crawling machine. Holds PUUIDs, so it never leaves it.

    game_players and the created_ms columns stay local too: they let the
    aggregator measure how concentrated the crawl is (games per player) and cut
    by game time, which the exported rows cannot carry."""

    def __init__(self, path: Path | str):
        self.db = sqlite3.connect(str(path))
        self.db.executescript(
            """
            CREATE TABLE IF NOT EXISTS players (puuid TEXT PRIMARY KEY, next_visit_ms INTEGER NOT NULL);
            CREATE TABLE IF NOT EXISTS games (game_id TEXT PRIMARY KEY, source TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0,
                                              created_ms INTEGER NOT NULL DEFAULT 0);
            CREATE TABLE IF NOT EXISTS matches (game_hash TEXT PRIMARY KEY, patch TEXT NOT NULL,
                                                body TEXT NOT NULL, uploaded INTEGER NOT NULL DEFAULT 0,
                                                created_ms INTEGER NOT NULL DEFAULT 0);
            CREATE TABLE IF NOT EXISTS game_players (game_hash TEXT NOT NULL, puuid TEXT NOT NULL,
                                                     PRIMARY KEY (game_hash, puuid));
            -- replay numbers: state pending -> read (body set) -> sent, or gone
            CREATE TABLE IF NOT EXISTS replays (game_hash TEXT PRIMARY KEY, game_id TEXT NOT NULL,
                                                state TEXT NOT NULL DEFAULT 'pending', tries INTEGER NOT NULL DEFAULT 0,
                                                body TEXT, created_ms INTEGER NOT NULL DEFAULT 0);
            """
        )
        for table in ("games", "matches"):  # databases from before created_ms
            columns = {row[1] for row in self.db.execute(f"PRAGMA table_info({table})")}
            if "created_ms" not in columns:
                self.db.execute(f"ALTER TABLE {table} ADD COLUMN created_ms INTEGER NOT NULL DEFAULT 0")
        self.db.commit()

    def close(self) -> None:
        self.db.close()

    def add_player(self, puuid: str, next_visit_ms: int = 0) -> None:
        self.db.execute("INSERT OR IGNORE INTO players VALUES (?, ?)", (puuid, next_visit_ms))
        self.db.commit()

    def due_player(self, at_ms: int) -> str | None:
        row = self.db.execute(
            "SELECT puuid FROM players WHERE next_visit_ms <= ? ORDER BY next_visit_ms LIMIT 1", (at_ms,)
        ).fetchone()
        return row[0] if row else None

    def visited(self, puuid: str, at_ms: int, found: bool = True) -> None:
        wait = REVISIT_MS if found else IDLE_REVISIT_MS
        self.db.execute("UPDATE players SET next_visit_ms = ? WHERE puuid = ?", (at_ms + wait, puuid))
        self.db.commit()

    def add_game(self, game_id: str, source: str, created_ms: int = 0) -> None:
        self.db.execute("INSERT OR IGNORE INTO games (game_id, source, created_ms) VALUES (?, ?, ?)",
                        (game_id, source, created_ms))
        self.db.commit()

    def pending_game(self) -> tuple[str, str] | None:
        """Newest game first, so a patch's sample is not front-loaded."""
        row = self.db.execute(
            "SELECT game_id, source FROM games WHERE done = 0 ORDER BY created_ms DESC LIMIT 1"
        ).fetchone()
        return (row[0], row[1]) if row else None

    def finish_game(self, game_id: str, export: dict | None, puuids: list[str] = (), created_ms: int = 0) -> None:
        if export is not None:
            self.db.execute("INSERT OR IGNORE INTO matches (game_hash, patch, body, created_ms) VALUES (?, ?, ?, ?)",
                            (export["gameHash"], export["patch"], json.dumps(export), created_ms))
            self.db.execute("INSERT OR IGNORE INTO replays (game_hash, game_id, created_ms) VALUES (?, ?, ?)",
                            (export["gameHash"], game_id, created_ms))
            self.db.executemany("INSERT OR IGNORE INTO game_players VALUES (?, ?)",
                                [(export["gameHash"], puuid) for puuid in puuids])
        self.db.execute("UPDATE games SET done = 1 WHERE game_id = ?", (game_id,))
        self.db.commit()

    def spooled(self, limit: int) -> list[tuple[str, dict]]:
        """Kept games not yet uploaded."""
        rows = self.db.execute("SELECT game_hash, body FROM matches WHERE uploaded = 0 LIMIT ?", (limit,)).fetchall()
        return [(row[0], json.loads(row[1])) for row in rows]

    def unspool(self, hashes: list[str]) -> None:
        self.db.executemany("UPDATE matches SET uploaded = 1 WHERE game_hash = ?", [(h,) for h in hashes])
        self.db.commit()

    def backfill_replays(self, patch: str) -> int:
        """Queue the replays of games kept before replays were read, on `patch`
        (site numbering): a replay only exists, and only plays, on its own patch."""
        kept = {row[0] for row in self.db.execute("SELECT game_hash FROM matches WHERE patch = ?", (patch,))}
        rows = [(game_hash(game_id), game_id, created) for game_id, created in
                self.db.execute("SELECT game_id, created_ms FROM games WHERE done = 1")]
        rows = [row for row in rows if row[0] in kept]
        before = self.db.total_changes
        self.db.executemany("INSERT OR IGNORE INTO replays (game_hash, game_id, created_ms) VALUES (?, ?, ?)", rows)
        self.db.commit()
        return self.db.total_changes - before

    def pending_replay(self) -> tuple[str, str] | None:
        """Newest first: older replays expire from Riot's side sooner."""
        row = self.db.execute(
            "SELECT game_hash, game_id FROM replays WHERE state = 'pending' ORDER BY created_ms DESC LIMIT 1"
        ).fetchone()
        return (row[0], row[1]) if row else None

    def replay_read(self, hash_: str, players: list[dict] | None) -> None:
        if players is None:
            self.db.execute("UPDATE replays SET state = 'gone' WHERE game_hash = ?", (hash_,))
        else:
            self.db.execute("UPDATE replays SET state = 'read', body = ? WHERE game_hash = ?",
                            (json.dumps({"gameHash": hash_, "players": players}), hash_))
        self.db.commit()

    def replay_failed(self, hash_: str, gone: bool = False) -> None:
        """A failed download is tried again later, up to REPLAY_MAX_TRIES."""
        self.db.execute(
            "UPDATE replays SET tries = tries + 1, state = CASE WHEN ? OR tries + 1 >= ? THEN 'gone' ELSE state END "
            "WHERE game_hash = ?", (1 if gone else 0, REPLAY_MAX_TRIES, hash_))
        self.db.commit()

    def unsent_replays(self, limit: int) -> list[dict]:
        """Read replays whose game the server already has (its match was uploaded)."""
        rows = self.db.execute(
            "SELECT r.body FROM replays r JOIN matches m ON m.game_hash = r.game_hash "
            "WHERE r.state = 'read' AND m.uploaded = 1 LIMIT ?", (limit,)).fetchall()
        return [json.loads(row[0]) for row in rows]

    def replays_sent(self, hashes: list[str]) -> None:
        self.db.executemany("UPDATE replays SET state = 'sent' WHERE game_hash = ?", [(h,) for h in hashes])
        self.db.commit()

    def counts(self) -> dict[str, int]:
        one = lambda sql: self.db.execute(sql).fetchone()[0]  # noqa: E731
        return {
            "players": one("SELECT COUNT(*) FROM players"),
            "games_done": one("SELECT COUNT(*) FROM games WHERE done = 1"),
            "games_pending": one("SELECT COUNT(*) FROM games WHERE done = 0"),
            "matches": one("SELECT COUNT(*) FROM matches"),
            "spooled": one("SELECT COUNT(*) FROM matches WHERE uploaded = 0"),
            **{f"replays_{state}": one(f"SELECT COUNT(*) FROM replays WHERE state = '{state}'")
               for state in ("pending", "read", "sent", "gone")},
        }


# ── I/O: the client and the upload ──────────────────────────────────────────
class Lcu(Protocol):
    def get(self, path: str) -> object: ...

    def post(self, path: str, body: object) -> None: ...


class LcuHttp:
    """The client listens on 127.0.0.1 with a Riot self-signed certificate, so
    verification is off for this local connection only."""

    def __init__(self, port: int, password: str):
        self.base = f"https://127.0.0.1:{port}"
        token = base64.b64encode(f"riot:{password}".encode()).decode()
        self.headers = {"Authorization": f"Basic {token}", "Accept": "application/json"}
        self.context = ssl.create_default_context()
        self.context.check_hostname = False
        self.context.verify_mode = ssl.CERT_NONE

    def get(self, path: str) -> object:
        request = urllib.request.Request(self.base + path, headers=self.headers)
        with urllib.request.urlopen(request, context=self.context, timeout=20) as response:
            return json.loads(response.read())

    def post(self, path: str, body: object) -> None:
        request = urllib.request.Request(self.base + path, data=json.dumps(body).encode(), method="POST",
                                         headers={**self.headers, "Content-Type": "application/json"})
        with urllib.request.urlopen(request, context=self.context, timeout=20) as response:
            response.read()


def find_lockfile(explicit: str | None) -> Path:
    candidates = [Path(explicit)] if explicit else list(LOCKFILE_PATHS)
    for path in candidates:
        if path.is_file():
            return path
    raise SystemExit("League client lockfile not found; is the client open? (--lockfile PATH)")


class UploadError(Exception):
    pass


def post_batch(endpoint: str, token: str, matches: list[dict]) -> int:
    """POST one batch; returns the HTTP status (2xx accepted)."""
    request = urllib.request.Request(
        endpoint,
        data=upload_body(matches),
        method="POST",
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
            "Content-Encoding": "gzip",
            "x-mayhem-schema-version": "1",
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            return response.status
    except urllib.error.HTTPError as error:
        return error.code
    except (urllib.error.URLError, OSError) as error:  # DNS, refused, timeout: keep the spool
        raise UploadError(f"upload failed ({error})") from error


# ── the crawl ───────────────────────────────────────────────────────────────
class Crawler:
    def __init__(self, lcu: Lcu, state: State, champions: dict[int, str], augments: dict[int, str],
                 clock: Callable[[], int] = now_ms, log: Callable[[str], None] = print):
        self.lcu, self.state, self.champions, self.augments = lcu, state, champions, augments
        self.clock, self.log = clock, log
        self.patch: str | None = None
        self.patch_checked_ms = 0
        self.own_puuid: str | None = None
        # (queueId, gameMode) of every history row read, so a dry run shows
        # which id this client really uses for Mayhem
        self.seen_queues: Counter = Counter()

    def refresh_patch(self) -> None:
        self.patch = client_patch(self.lcu.get("/lol-patch/v1/game-version")) or self.patch
        self.patch_checked_ms = self.clock()

    def start(self) -> None:
        self.refresh_patch()
        summoner = self.lcu.get("/lol-summoner/v1/current-summoner")
        self.own_puuid = summoner.get("puuid") if isinstance(summoner, dict) else None
        if not self.own_puuid:
            raise SystemExit("no signed-in account in the League client")
        self.state.add_player(self.own_puuid)
        # A fresh alt has no Mayhem games of its own; its friends list is the
        # other seed (no OP.GG ladder pages, per the owner decision).
        friends = self.lcu.get("/lol-chat/v1/friends")
        for friend in friends if isinstance(friends, list) else []:
            if isinstance(friend, dict) and isinstance(friend.get("puuid"), str) and friend["puuid"]:
                self.state.add_player(friend["puuid"])
        self.log(f"crawling patch {self.patch} from the signed-in account and its friends")

    def step(self) -> str:
        """One client request. Games first (they feed the frontier), then a due player."""
        if self.clock() - self.patch_checked_ms >= PATCH_CHECK_MS:
            self.refresh_patch()
            return "patch"
        pending = self.state.pending_game()
        if pending:
            game_id, source = pending
            try:
                detail = self.lcu.get(f"/lol-match-history/v1/games/{game_id}")
            except urllib.error.HTTPError as error:
                if error.code != 404:
                    raise
                self.state.finish_game(game_id, None)  # gone from the client: never retry it
                return "game"
            export = None
            try:
                export = sanitize_game(detail, self.champions, self.augments, source,
                                       datetime.now(timezone.utc).isoformat())
            except ValueError as error:
                self.log(f"skip game: {error}")
            if export is not None and self.patch is not None and export["patch"] == site_patch(self.patch):
                puuids = participant_puuids(detail)
                for puuid in puuids:
                    self.state.add_player(puuid)
                created = detail.get("gameCreation")
                self.state.finish_game(game_id, export, puuids, created if isinstance(created, int) else 0)
            else:
                self.state.finish_game(game_id, None)
            return "game"

        puuid = self.state.due_player(self.clock())
        if puuid is None:
            # Nothing due: pick up a new patch if the client updated meanwhile.
            self.refresh_patch()
            return "idle"
        try:
            history = self.lcu.get(
                f"/lol-match-history/v1/products/lol/{puuid}/matches?begIndex=0&endIndex={HISTORY_PAGE}"
            )
        except urllib.error.HTTPError as error:
            if error.code != 404:
                raise
            history = {}
        source = "owned-history" if puuid == self.own_puuid else "snowball"
        for row in history_games(history):
            self.seen_queues[f"{row.get('queueId')}/{row.get('gameMode')}"] += 1
        games = mayhem_games(history, self.patch)
        for game_id, created_ms in games:
            self.state.add_game(game_id, source, created_ms)
        self.state.visited(puuid, self.clock(), found=bool(games))
        return "history"


def replay_state(lcu: Lcu, game_id: str) -> str:
    meta = lcu.get(f"/lol-replays/v1/metadata/{game_id}")
    return str(meta.get("state", "")) if isinstance(meta, dict) else ""


def fetch_replay(lcu: Lcu, game_id: str, sleep: Callable[[float], None] = time.sleep,
                 timeout_s: float = REPLAY_TIMEOUT_S) -> tuple[str, list[dict] | None]:
    """Download one game's replay through the client, read its end-of-game
    numbers, delete the file. Returns ("read", players | None), ("gone", None)
    when Riot no longer has it, or ("failed", None) to try again later. A file
    that was already on disk before the download is read but never deleted."""
    folder = Path(str(lcu.get("/lol-replays/v1/rofls/path")))
    existing = set(folder.glob(f"*-{game_id}.rofl"))
    state = replay_state(lcu, game_id)
    if state in REPLAY_GONE:
        return "gone", None
    if state != REPLAY_READY or not existing:
        lcu.post(f"/lol-replays/v1/rofls/{game_id}/download", {"componentType": "replay-button_match-history"})
        waited = 0.0
        while True:
            state = replay_state(lcu, game_id)
            if state == REPLAY_READY and list(folder.glob(f"*-{game_id}.rofl")):
                break
            if state in REPLAY_GONE:
                return "gone", None
            if waited >= timeout_s:
                return "failed", None
            sleep(2.0)
            waited += 2.0
    files = sorted(folder.glob(f"*-{game_id}.rofl"))
    try:
        players = replay_players(read_replay_metadata(files[0]))
    except (OSError, ValueError):
        players = None
    finally:
        for path in files:
            if path not in existing:
                path.unlink(missing_ok=True)
    return "read", players


def post_replay_stats(endpoint: str, token: str, games: list[dict]) -> tuple[int, list[str]]:
    """POST replay numbers; (HTTP status, hashes the server filled)."""
    request = urllib.request.Request(
        endpoint, data=json.dumps({"games": games}).encode(), method="POST",
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            answer = json.loads(response.read() or b"{}")
            done = answer.get("done") if isinstance(answer, dict) else None
            return response.status, [h for h in done or [] if isinstance(h, str)]
    except urllib.error.HTTPError as error:
        return error.code, []
    except (urllib.error.URLError, OSError) as error:
        raise UploadError(f"replay stats upload failed ({error})") from error


def flush_replays(state: State, send: Callable[[list[dict]], tuple[int, list[str]]],
                  log: Callable[[str], None]) -> bool:
    """Send read replay numbers of uploaded games. False when the token was refused.
    Games the server answers as retry (not sorted into the match store yet) stay read."""
    games = state.unsent_replays(REPLAY_SERVER_LIMIT)
    if not games:
        return True
    status, done = send(games)
    if status == 401:
        log("replay stats refused: the device token is not valid")
        return False
    if status == 400:
        # The server will never take this batch (e.g. a champion name it does not know).
        log(f"replay stats rejected with 400; {len(games)} games stay local only")
        state.replays_sent([game["gameHash"] for game in games])
        return True
    if not 200 <= status < 300:
        raise UploadError(f"replay stats upload failed with {status}")
    state.replays_sent(done)
    return True


def replay_step(lcu: Lcu, state: State, log: Callable[[str], None]) -> str:
    """Read the newest pending replay. 'none' when nothing is pending."""
    pending = state.pending_replay()
    if pending is None:
        return "none"
    hash_, game_id = pending
    try:
        outcome, players = fetch_replay(lcu, game_id)
    except urllib.error.HTTPError as error:
        log(f"replay {game_id}: client answered {error.code}")
        state.replay_failed(hash_, gone=error.code == 404)
        return "failed"
    if outcome == "read":
        state.replay_read(hash_, players)
        if players is None:
            log(f"replay {game_id}: no usable end-of-game stats")
    elif outcome == "gone":
        state.replay_failed(hash_, gone=True)
    else:
        state.replay_failed(hash_)
    return outcome


def flush(state: State, send: Callable[[list[dict]], int], batch_size: int, log: Callable[[str], None]) -> bool:
    """Upload spooled matches. False when the server refused the device token."""
    while True:
        batch = state.spooled(min(batch_size, SERVER_BATCH_LIMIT))
        if not batch:
            return True
        status = send([body for _, body in batch])
        if 200 <= status < 300:
            state.unspool([h for h, _ in batch])
            continue
        if status == 401:
            log("upload refused: the device token is not valid")
            return False
        if status in (400, 413, 422):
            # The server will never take this batch: mark it sent (it stays in the local
            # database) rather than block the queue.
            log(f"upload rejected with {status}; {len(batch)} matches stay local only")
            state.unspool([h for h, _ in batch])
            continue
        raise UploadError(f"upload failed with {status}")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--lockfile", help="League client lockfile (default: the usual install paths)")
    parser.add_argument("--state-dir", type=Path, default=DEFAULT_STATE_DIR)
    parser.add_argument("--interval", type=float, default=1.0, help="seconds between client requests")
    parser.add_argument("--upload", action="store_true", help="also send games to --endpoint (needs WASFUN_DEVICE_TOKEN)")
    parser.add_argument("--endpoint", default=DEFAULT_ENDPOINT)
    parser.add_argument("--batch-size", type=int, default=50)
    parser.add_argument("--max-requests", type=int, default=0, help="stop after this many requests (0 = no limit)")
    parser.add_argument("--dry-run", action="store_true", help="read one history and one game, print, upload nothing")
    parser.add_argument("--replay-every", type=float, default=0,
                        help="seconds between replay downloads for augment damage (0 = off)")
    parser.add_argument("--replay-backfill", action="store_true",
                        help="also queue the replays of current-patch games kept before replays were read")
    parser.add_argument("--replay-endpoint", default=DEFAULT_REPLAY_ENDPOINT)
    args = parser.parse_args(argv)

    port, password = parse_lockfile(find_lockfile(args.lockfile).read_text())
    lcu = LcuHttp(port, password)
    champions, augments = load_champions(), load_augments()

    if args.dry_run:
        crawler = Crawler(lcu, State(":memory:"), champions, augments)
        crawler.start()
        for _ in range(30):  # a few histories until the first Mayhem game turns up
            if crawler.step() == "game" or crawler.state.spooled(1):
                break
        export = crawler.state.spooled(1)
        print(json.dumps(export[0][1] if export else None, indent=2, ensure_ascii=False))
        print(json.dumps(crawler.state.counts()))
        print(json.dumps({"historyQueues (queueId/gameMode)": dict(crawler.seen_queues.most_common())}))
        return 0 if export else 1

    token = os.environ.get("WASFUN_DEVICE_TOKEN") or os.environ.get("MAYHEM_DEVICE_TOKEN")
    if args.upload and not token:
        raise SystemExit("--upload needs WASFUN_DEVICE_TOKEN (a linked device token from wasfun.lol)")
    args.state_dir.mkdir(parents=True, exist_ok=True)
    state = State(args.state_dir / "crawler.sqlite")
    crawler = Crawler(lcu, state, champions, augments)
    crawler.start()
    if args.replay_every and args.replay_backfill and crawler.patch:
        print(f"queued {state.backfill_replays(site_patch(crawler.patch))} replays of earlier games", flush=True)

    requests = 0
    last_report = time.monotonic()
    last_replay = 0.0
    while not args.max_requests or requests < args.max_requests:
        try:
            outcome = crawler.step()
        except (urllib.error.URLError, OSError, json.JSONDecodeError) as error:
            print(f"client request failed ({error}); waiting 60 s", flush=True)
            time.sleep(60)
            continue
        requests += outcome != "idle"
        if args.upload and (state.counts()["spooled"] >= args.batch_size or outcome == "idle"):
            try:
                if not flush(state, lambda batch: post_batch(args.endpoint, token, batch), args.batch_size, print):
                    return 2
            except UploadError as error:
                print(f"{error}; keeping the spool and retrying later", flush=True)
        if args.replay_every and time.monotonic() - last_replay >= args.replay_every:
            last_replay = time.monotonic()
            try:
                replay_step(lcu, state, print)
            except (urllib.error.URLError, OSError, json.JSONDecodeError) as error:
                print(f"replay download failed ({error})", flush=True)
            if args.upload:
                try:
                    if not flush_replays(state, lambda games: post_replay_stats(args.replay_endpoint, token, games),
                                         print):
                        return 2
                except UploadError as error:
                    print(f"{error}; keeping the replay numbers and retrying later", flush=True)
        if time.monotonic() - last_report > 600:
            print(json.dumps({"at": datetime.now(timezone.utc).isoformat(), **state.counts()}), flush=True)
            last_report = time.monotonic()
        time.sleep(args.interval * random.uniform(1 - JITTER, 1 + JITTER) if outcome != "idle" else 60)
    return 0


if __name__ == "__main__":
    sys.exit(main())
