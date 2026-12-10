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
"""

from __future__ import annotations

import argparse
import base64
import gzip
import hashlib
import json
import os
import random
import re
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
        spells = spell_ids(raw)
        participants.append({
            "slot": slot(),
            "team": team,
            "championSlug": champions.get(champion_id, f"champion-{champion_id}"),
            "augmentSlugs": [augments.get(aid, f"roster-{aid}") for aid in augment_ids if aid > 0],
            "itemIds": [str(item) for item in (_count(stats, f"item{i}") for i in range(7)) if item > 0],
            "won": stats.get("win") is True,
            **({"spellIds": spells} if spells else {}),
            "stats": {
                "kills": _count(stats, "kills"),
                "deaths": _count(stats, "deaths"),
                "assists": _count(stats, "assists"),
                "damageToChampions": _count(stats, "totalDamageDealtToChampions"),
            },
        })
    if {p["team"] for p in participants} != {100, 200}:
        raise ValueError("game does not have two teams")

    export = {
        "schemaVersion": 1,
        "gameHash": game_hash(detail["gameId"]),
        "patch": site_patch(client),
        "queueId": ARAM_MAYHEM_QUEUE,
        "durationSeconds": duration,
        "collectedAt": collected_at,
        "source": source,
        "participants": participants,
    }
    server = platform_code(detail.get("platformId"))
    if server:
        export["platformId"] = server
    return export


def spell_ids(participant: dict) -> list[int] | None:
    """The participant's two summoner spells (spell1Id, spell2Id; 4 = Flash),
    or None unless both are positive whole numbers; the same rule as
    sanitize.rs spell_ids."""
    ids = [participant.get("spell1Id"), participant.get("spell2Id")]
    if all(type(i) is int and 1 <= i <= 100_000 for i in ids):
        return ids
    return None


def platform_code(raw: object) -> str | None:
    """The game's server code (TW2, NA1, KR) upper-cased, or None when it is
    not 2-6 letters and digits; the same rule as sanitize.rs platform_code."""
    if not isinstance(raw, str):
        return None
    code = raw.strip().upper()
    return code if re.fullmatch(r"[A-Z0-9]{2,6}", code) else None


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

    def counts(self) -> dict[str, int]:
        one = lambda sql: self.db.execute(sql).fetchone()[0]  # noqa: E731
        return {
            "players": one("SELECT COUNT(*) FROM players"),
            "games_done": one("SELECT COUNT(*) FROM games WHERE done = 1"),
            "games_pending": one("SELECT COUNT(*) FROM games WHERE done = 0"),
            "matches": one("SELECT COUNT(*) FROM matches"),
            "spooled": one("SELECT COUNT(*) FROM matches WHERE uploaded = 0"),
        }


# ── I/O: the client and the upload ──────────────────────────────────────────
class Lcu(Protocol):
    def get(self, path: str) -> object: ...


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

    requests = 0
    last_report = time.monotonic()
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
        if time.monotonic() - last_report > 600:
            print(json.dumps({"at": datetime.now(timezone.utc).isoformat(), **state.counts()}), flush=True)
            last_report = time.monotonic()
        time.sleep(args.interval * random.uniform(1 - JITTER, 1 + JITTER) if outcome != "idle" else 60)
    return 0


if __name__ == "__main__":
    sys.exit(main())
