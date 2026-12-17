#!/usr/bin/env python3
"""Which augments each champion was seen holding in our own collected games.

The champion pools on the member Overview and the Pick tracker are the
provider's per-champion rows plus this list (owner decision 2026-12-12,
"改用 ARAMKit 清單＋自家資料"): Riot's end-of-game data naming an augment on a
champion is proof the game offered it to that champion, even when the
provider's young-patch snapshot has no row for the pair yet.

Membership only: the counts are players who ended a valid game holding the
augment (ten players, MIN_DURATION_SECONDS or longer, not deduplicated across
the 2026-12-09 key cutoff), kept so a pair can be audited; no page shows them.
Headliner upgrade slugs (roster-317x) are not augment cards and are left out.

  --sql             print the read-only query for --patch
  --from-db         run it on the match store's BigQuery copy (match_store.py: Supabase keeps only recent days)
  --input FILE      the JSON the query returned, saved to a file
The result goes to data/internal/own-champion-augments.json. A failed read
leaves the existing file as it is.

usage: own_champion_augments.py --patch 26.24 (--sql | --from-db | --input FILE)
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

from data_paths import INTERNAL_DATA_DIR
from wasfun_stats_contract import MIN_DURATION_SECONDS

OUT_NAME = "own-champion-augments.json"
EXCLUDED_PREFIX = "roster-317"
SLUG = re.compile(r"[a-z0-9-]+")


def build_sql(patch: str, project: str | None = None) -> str:
    """`project`: the BigQuery copy's project (match_store.py), else Postgres. Both answer the same JSON."""
    if not re.fullmatch(r"\d{2}\.\d{1,2}", patch):
        raise ValueError(f"patch must look like 26.24, got {patch!r}")
    if project is not None:
        from match_store import table
        return f"""-- own_champion_augments.py --patch {patch} (BigQuery, read-only)
WITH p AS (
  SELECT pa.game_hash, pa.champion_slug, pa.augment_slugs,
    COUNT(*) OVER (PARTITION BY pa.game_hash) AS players
  FROM {table(project, "telemetry_matches")} m JOIN {table(project, "telemetry_participants")} pa USING (game_hash)
  WHERE m.patch = '{patch}' AND m.duration_seconds >= {MIN_DURATION_SECONDS}
),
v AS (SELECT * FROM p WHERE players = 10),
pairs AS (
  SELECT v.champion_slug AS c, x AS s, COUNT(DISTINCT v.game_hash) AS n
  FROM v, UNNEST(v.augment_slugs) AS x
  WHERE x IS NOT NULL AND x <> '' AND x NOT LIKE '{EXCLUDED_PREFIX}%'
  GROUP BY 1, 2
)
SELECT TO_JSON_STRING(JSON_OBJECT(
  'patch', '{patch}',
  'games', (SELECT COUNT(DISTINCT game_hash) FROM v),
  'pairs', ARRAY(SELECT JSON_ARRAY(c, s, n) FROM pairs ORDER BY c, s)
))"""
    return f"""-- own_champion_augments.py --sql --patch {patch} (read-only)
WITH p AS (
  SELECT pa.game_hash, pa.champion_slug, pa.augment_slugs,
    count(*) OVER (PARTITION BY pa.game_hash) AS players
  FROM telemetry_matches m JOIN telemetry_participants pa USING (game_hash)
  WHERE m.patch = '{patch}' AND m.duration_seconds >= {MIN_DURATION_SECONDS}
),
v AS (SELECT * FROM p WHERE players = 10),
pairs AS (
  SELECT v.champion_slug AS c, x AS s, count(DISTINCT v.game_hash) AS n
  FROM v, LATERAL unnest(v.augment_slugs) AS x
  WHERE x IS NOT NULL AND x <> '' AND x NOT LIKE '{EXCLUDED_PREFIX}%'
  GROUP BY 1, 2
)
SELECT json_build_object(
  'patch', '{patch}',
  'games', (SELECT count(DISTINCT game_hash) FROM v),
  'pairs', coalesce((SELECT json_agg(json_build_array(c, s, n) ORDER BY c, s) FROM pairs), '[]'::json)
);"""


def shape(result: dict, patch: str) -> dict:
    """The query's answer as champion -> augment slug -> players; anything malformed is an error."""
    if result.get("patch") != patch:
        raise ValueError(f"query answered for patch {result.get('patch')!r}, asked {patch!r}")
    games = result.get("games")
    if not isinstance(games, int) or games < 0:
        raise ValueError(f"games {games!r}")
    champions: dict[str, dict[str, int]] = {}
    for row in result.get("pairs") or []:
        champion, augment, players = row
        if not (isinstance(champion, str) and SLUG.fullmatch(champion) and isinstance(augment, str) and SLUG.fullmatch(augment)):
            raise ValueError(f"bad pair {row!r}")
        if augment.startswith(EXCLUDED_PREFIX) or not isinstance(players, int) or players < 1:
            raise ValueError(f"bad pair {row!r}")
        champions.setdefault(champion, {})[augment] = players
    return {
        "patch": patch,
        "source": "wasfun match store (telemetry_participants end-of-game augments)",
        "counting": f"players holding the augment at the end of a game with ten players lasting {MIN_DURATION_SECONDS}s or more; not deduplicated; membership only",
        "games": games,
        "champions": {c: dict(sorted(a.items())) for c, a in sorted(champions.items())},
    }


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--patch", required=True)
    mode = ap.add_mutually_exclusive_group(required=True)
    mode.add_argument("--sql", action="store_true")
    mode.add_argument("--from-db", action="store_true")
    mode.add_argument("--input", type=Path)
    ap.add_argument("--out", type=Path, default=INTERNAL_DATA_DIR / OUT_NAME)
    args = ap.parse_args(argv)
    patch = ".".join(args.patch.split(".")[:2])
    if args.sql:
        print(build_sql(patch))
        return 0
    if args.input:
        text = args.input.read_text()
    else:
        from match_store import store_reader

        try:
            project, run = store_reader()
        except RuntimeError as gap:
            print(f"--from-db: {gap}; the existing file stays", file=sys.stderr)
            return 2
        text = run(build_sql(patch, project))
    payload = json.loads(text)
    if isinstance(payload, list) and len(payload) == 1 and isinstance(payload[0], dict):
        payload = next(iter(payload[0].values()))  # a saved result row: [{"json_build_object": {...}}]
    out = shape(payload, patch)
    args.out.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")) + "\n")
    pairs = sum(len(a) for a in out["champions"].values())
    print(f"{args.out.name}: patch {patch}, {out['games']} games, {len(out['champions'])} champions, {pairs} pairs")
    return 0


if __name__ == "__main__":
    sys.exit(main())
