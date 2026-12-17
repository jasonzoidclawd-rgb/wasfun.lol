"""Transport for the own-data lane: one read-only aggregate query over our match
store, shaped into the payloads the AramHex normalizer already understands
(wasfun_stats_normalize.WasfunNormalizer reuses its count-to-row rules).

Counting rules (wasfun_stats_contract.py; aggregate_lcu_games.py's design):
  - a game counts when it is on the patch, lasts MIN_DURATION_SECONDS or more,
    and has ten players, ten different champions and one winning team of five
  - DEDUPE: a game counts once by content, not by game_hash. The fingerprint is
    md5(duration + every player's champion:kills:deaths:assists:gold:damage);
    the earliest-collected copy is kept. game_hash alone cannot dedupe across
    the 2026-12-09 key cutoff (one game can be stored keyed and unkeyed until
    rekey_game_ids.ts runs), and the content fingerprint catches that.
  - headliner upgrade slugs (roster-317x) are not augments a player picks
  - an augment slug held twice by one player counts once

The store keys champions and augments by slug. This module maps them to the ids
the shared normalizer uses (Riot champion keys from this run's champions.json,
CDragon roster ids from augment-base-catalog.json); anything it cannot map is
left out and listed in `unmapped`, never guessed.

The query runs once per refresh and is pinned: every fetch_* call answers from
that one result, so a refresh can never mix two moments of the store.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
from typing import Callable

from data_paths import INTERNAL_DATA_DIR
from patch_version import parse_patch
from wasfun_stats_contract import MIN_DURATION_SECONDS, PROVIDER

EXCLUDED_AUGMENT_PREFIX = "roster-317"
# champion order only (the tier cut): win rate pulled toward 50% with k pseudo-games (aggregate_lcu_games SHRINK_K)
SHRINK_K = 200
STATEMENT_TIMEOUT = "10min"
RARITIES = ("prismatic", "gold", "silver")


def store_patch(patch: str) -> str:
    """The store's patch label (major.minor) for a year-based patch, hotfix dropped."""
    major, minor, _ = parse_patch(patch)
    if major < 20:
        raise ValueError(f"{patch!r} is a client version; the store keys year-based patches (26.24)")
    return f"{major}.{minor}"


def build_sql(patch: str) -> str:
    """One read-only query; the patch is checked before it reaches the text."""
    label = store_patch(patch)
    if not re.fullmatch(r"\d{2}\.\d{1,2}", label):
        raise ValueError(f"patch {patch!r}")
    shape = "n = 10 AND dc = 10 AND w = 5 AND wt = 1 AND t = 2"
    return f"""-- wasfun_stats_client.build_sql('{label}') (read-only)
WITH g AS (
  SELECT m.game_hash, m.duration_seconds AS d, m.collected_at,
    count(*) AS n, count(DISTINCT pa.champion_slug) AS dc, sum(pa.won::int) AS w,
    count(DISTINCT pa.team) FILTER (WHERE pa.won) AS wt, count(DISTINCT pa.team) AS t,
    md5(coalesce(m.duration_seconds, -1)::text || '|' || string_agg(
      pa.champion_slug || ':' || coalesce(pa.kills, -1) || ':' || coalesce(pa.deaths, -1) || ':' ||
      coalesce(pa.assists, -1) || ':' || coalesce(pa.gold_earned, -1) || ':' || coalesce(pa.damage_to_champions, -1),
      ',' ORDER BY pa.champion_slug)) AS fp
  FROM telemetry_matches m JOIN telemetry_participants pa USING (game_hash)
  WHERE m.patch = '{label}'
  GROUP BY m.game_hash, m.duration_seconds, m.collected_at
),
ok AS (SELECT * FROM g WHERE {shape} AND d >= {MIN_DURATION_SECONDS}),
v AS (SELECT DISTINCT ON (fp) game_hash, collected_at FROM ok ORDER BY fp, collected_at, game_hash),
p AS (
  SELECT pa.champion_slug AS c, pa.augment_slugs AS a, pa.won AS w, pa.summoner_spell_ids AS s
  FROM telemetry_participants pa JOIN v USING (game_hash)
),
u AS (
  SELECT p.c, y.x, p.w FROM p, LATERAL (SELECT DISTINCT x FROM unnest(p.a) AS x) AS y
  WHERE y.x IS NOT NULL AND y.x NOT LIKE '{EXCLUDED_AUGMENT_PREFIX}%'
),
sp AS (
  SELECT c, least(s[1], s[2]) AS s1, greatest(s[1], s[2]) AS s2, w FROM p
  WHERE cardinality(s) = 2 AND s[1] IS NOT NULL AND s[2] IS NOT NULL
)
SELECT json_build_object(
  'patch', '{label}',
  'stored', (SELECT count(*) FROM g),
  'wrongShape', (SELECT count(*) FROM g WHERE NOT ({shape})),
  'short', (SELECT count(*) FROM g WHERE {shape} AND (d IS NULL OR d < {MIN_DURATION_SECONDS})),
  'duplicates', (SELECT count(*) FROM ok) - (SELECT count(*) FROM v),
  'matches', (SELECT count(*) FROM v),
  'observedAt', (SELECT max(collected_at) FROM v),
  'champions', (SELECT coalesce(json_agg(json_build_array(c, games, wins)), '[]')
                FROM (SELECT c, count(*) AS games, sum(w::int) AS wins FROM p GROUP BY c) z),
  'pairs', (SELECT coalesce(json_agg(json_build_array(c, x, games, wins)), '[]')
            FROM (SELECT c, x, count(*) AS games, sum(w::int) AS wins FROM u GROUP BY c, x) z),
  'spells', (SELECT coalesce(json_agg(json_build_array(c, s1, s2, games, wins)), '[]')
             FROM (SELECT c, s1, s2, count(*) AS games, sum(w::int) AS wins FROM sp GROUP BY c, s1, s2) z)
)::text AS own;
"""


def find_psql() -> str | None:
    for path in (os.environ.get("PSQL"), "/opt/homebrew/opt/libpq/bin/psql", "/usr/local/opt/libpq/bin/psql",
                 shutil.which("psql")):
        if path and os.access(path, os.X_OK):
            return path
    return None


def psql_runner(url: str, psql: str) -> Callable[[str], str]:
    """Runs one statement read-only and returns its single text cell."""
    def run(sql: str) -> str:
        argv = [psql, url, "-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1",
                "-c", "set default_transaction_read_only = on",
                "-c", f"set statement_timeout = '{STATEMENT_TIMEOUT}'",
                # sorts and hashes in memory: temp files failed on the full Supabase disk (2026-12-17)
                "-c", "set work_mem = '64MB'", "-c", sql]
        proc = subprocess.run(argv, capture_output=True, text=True)
        if proc.returncode:
            # psql's stderr can echo the connection string on some errors: never print it whole
            raise RuntimeError(f"psql exited {proc.returncode}")
        return proc.stdout.strip()
    return run


def _read(path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def champion_keys(roster: list[dict]) -> dict[str, str]:
    """slug → Riot champion key, from this run's roster."""
    return {str(c["slug"]): str(c["id"]) for c in roster if c.get("slug") and str(c.get("id", "")).isdigit()}


def augment_roster_ids(base_catalog: dict) -> dict[str, dict]:
    """slug → {rosterId, rarity, name} for every catalog augment with a roster id and a card rarity."""
    out = {}
    for row in base_catalog.get("augments", []):
        roster = (row.get("cdragon") or {}).get("rosterId")
        if row.get("slug") and roster is not None and row.get("rarity") in RARITIES:
            out[str(row["slug"])] = {"rosterId": str(roster), "rarity": row.get("rarity"), "name": row.get("name")}
    return out


def shape(result: dict, champions: dict[str, str], augments: dict[str, dict]) -> dict:
    """The query result → AramHex-shaped payloads (see module docstring) + what could not be mapped."""
    unmapped = {"champions": {}, "augments": {}}
    index: dict[str, dict] = {}
    for slug, games, wins in result.get("champions") or []:
        key = champions.get(slug)
        if key is None:
            unmapped["champions"][slug] = games
            continue
        index[key] = {"games": int(games), "wins": int(wins)}
    order = sorted(index, key=lambda k: (-(index[k]["wins"] + SHRINK_K / 2) / (index[k]["games"] + SHRINK_K),
                                         -index[k]["games"], int(k)))
    for rank, key in enumerate(order, start=1):
        index[key]["rank"] = rank
    cards: dict[str, dict] = {}
    pairs: dict[str, dict] = {}
    for slug, aug, games, wins in result.get("pairs") or []:
        key, card = champions.get(slug), augments.get(aug)
        if key is None:
            continue  # counted once, under champions
        if card is None:
            unmapped["augments"][aug] = unmapped["augments"].get(aug, 0) + int(games)
            continue
        cards[card["rosterId"]] = {"name": card["name"], "rarity": card["rarity"]}
        pairs.setdefault(key, {})[card["rosterId"]] = {"games": int(games), "wins": int(wins)}
    spells: dict[str, dict] = {}
    for slug, s1, s2, games, wins in result.get("spells") or []:
        key = champions.get(slug)
        if key is not None:
            spells.setdefault(key, {})[f"{int(s1)}+{int(s2)}"] = {"games": int(games), "wins": int(wins)}
    return {"index": index, "global": {"augments": cards, "heroAugments": pairs}, "spells": spells,
            "unmapped": unmapped}


class WasfunStoreClient:
    """`AramggRawClient` over our own match store, for one patch."""

    def __init__(self, patch: str, run_sql: Callable[[str], str] | None = None, *,
                 roster: list[dict] | None = None, base_catalog: dict | None = None) -> None:
        self.patch = store_patch(patch)
        if run_sql is None:
            url, psql = os.environ.get("SUPABASE_DB_URL"), find_psql()
            if not url or not psql:
                raise RuntimeError("the own-data lane needs SUPABASE_DB_URL and psql")
            run_sql = psql_runner(url, psql)
        self._run = run_sql
        self._roster = roster
        self._catalog = base_catalog
        self.requests_made = 0
        self.result: dict | None = None
        self.payloads: dict | None = None

    def _load(self) -> dict:
        if self.payloads is None:
            self.requests_made += 1
            text = self._run(build_sql(self.patch))
            try:
                self.result = json.loads(text)
            except ValueError:
                raise RuntimeError("the store query did not return JSON") from None
            roster = self._roster if self._roster is not None else _read(INTERNAL_DATA_DIR / "champions.json")["champions"]
            catalog = self._catalog if self._catalog is not None else _read(INTERNAL_DATA_DIR / "augment-base-catalog.json")
            self.payloads = shape(self.result, champion_keys(roster), augment_roster_ids(catalog))
        return self.payloads

    def quality(self) -> dict:
        self._load()
        r = self.result or {}
        return {k: r.get(k) for k in ("stored", "wrongShape", "short", "duplicates", "matches")} | {
            "unmapped": self.payloads["unmapped"]}

    # ── the four capabilities (AramggRawClient) ────────────────────────────
    def fetch_version_payload(self) -> object:
        self._load()
        r = self.result or {}
        observed = r.get("observedAt")
        compact = re.sub(r"[^0-9]", "", str(observed or ""))[:12]
        return {"provider": PROVIDER, "patch": self.patch, "matches": r.get("matches"), "observedAt": observed,
                "dataVersion": f"{PROVIDER}/{self.patch}-g{r.get('matches')}-{compact}"}

    def fetch_global_augment_payload(self) -> object:
        return self._load()["global"]

    def fetch_champion_index_payload(self) -> object:
        return self._load()["index"]

    def fetch_champion_detail_payload(self, source_champion_id: str) -> object:
        cid = str(source_champion_id)
        if not cid.isdigit():
            raise ValueError(f"champion id {source_champion_id!r} is not a Riot numeric key")
        p = self._load()
        return {"champion": cid, "augments": p["global"]["heroAugments"].get(cid), "spells": p["spells"].get(cid)}
