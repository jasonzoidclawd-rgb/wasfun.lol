#!/usr/bin/env python3
"""Rank champion x augment pairs for combo guides ("高玩專區", owner request 2026-11-02).

Offline tool: reads the internal statistics feeds and prints a Markdown table.
It writes nothing and nothing in the site or the pipeline reads it.

synergy = (augment's win rate on the champion - champion's win rate)
        - (augment's global win rate - games-weighted global augment win rate)

The first term is what the champion gains with the augment; the second takes
away what every champion gains with it, so an augment that is strong for
everyone does not fill the list. Correlation, not cause: a guide still has to
explain why the pair works before it is published.

    python3 scripts/combo_candidates.py --top 20 --min-games 15000
"""

import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BUILD_FEED = ROOT / "data" / "internal" / "champion-build-feed.json"
STATS_FEED = ROOT / "data" / "internal" / "augment-stats-feed.json"


def _num(value) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def rank_combos(build_feed: dict, stats_feed: dict, min_games: int = 15000) -> list[dict]:
    """Every champion x augment pair with at least `min_games` games, best synergy first."""
    global_rows = {
        r["augmentId"]: r
        for r in stats_feed.get("rows", [])
        if r.get("augmentId") and _num(r.get("winRate")) and _num(r.get("games")) and r["games"] > 0
    }
    total = sum(r["games"] for r in global_rows.values())
    if not total:
        return []
    baseline = sum(r["winRate"] * r["games"] for r in global_rows.values()) / total
    out = []
    for champion, entry in build_feed.get("champions", {}).items():
        champion_wr = entry.get("winRate")
        if not _num(champion_wr):
            continue
        for row in entry.get("augments") or []:
            augment = row.get("augmentId")
            if augment not in global_rows or not _num(row.get("winRate")) or not _num(row.get("games")):
                continue
            if row["games"] < min_games:
                continue
            lift = row["winRate"] - champion_wr
            synergy = lift - (global_rows[augment]["winRate"] - baseline)
            out.append({
                "champion": champion,
                "augmentId": augment,
                "name": row.get("name") or augment,
                "winRate": row["winRate"],
                "championWinRate": champion_wr,
                "lift": round(lift, 1),
                "synergy": round(synergy, 1),
                "games": row["games"],
            })
    out.sort(key=lambda r: (-r["synergy"], -r["games"]))
    return out


def to_markdown(rows: list[dict]) -> str:
    lines = ["| # | Champion | Augment | WR | vs. champion | synergy | games |", "|---|---|---|---|---|---|---|"]
    for i, r in enumerate(rows, 1):
        lines.append(
            f"| {i} | {r['champion']} | {r['name']} | {r['winRate']:.1f} | {r['lift']:+.1f} | {r['synergy']:+.1f} | {r['games']:,} |"
        )
    return "\n".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--top", type=int, default=20)
    parser.add_argument("--min-games", type=int, default=15000)
    parser.add_argument("--champion", help="only this champion slug")
    args = parser.parse_args()
    rows = rank_combos(json.loads(BUILD_FEED.read_text()), json.loads(STATS_FEED.read_text()), args.min_games)
    if args.champion:
        rows = [r for r in rows if r["champion"] == args.champion]
    print(to_markdown(rows[: args.top]))


if __name__ == "__main__":
    main()
