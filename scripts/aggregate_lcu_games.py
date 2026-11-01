#!/usr/bin/env python3
"""Aggregate the TW alt-account crawl (scripts/lcu_crawler.py) into internal
champion / augment / slot statistics, and check them against ARAMKit.

Runs offline on the crawling machine and reads its SQLite read-only. The output
is internal and is a shadow lane: it is never written under public/, never
served, and never blended row by row with ARAMKit (owner decision 2026-10-27,
"TW alt-account crawl, no OP.GG"). ARAMKit is read only to validate the lane.

Design (Fable review, 2026-10-27):
  - every deduplicated game counts; no per-player caps and owned-history games
    stay in (they are a few dozen of ~500K)
  - a game must have 10 participants, one winning team of 5 and no repeated
    champion; other games are quarantined, and the games-weighted champion win
    rate must then be exactly 50.00 (anything else is a parsing bug)
  - games under 8 minutes leave the win-rate tables (as in transform.ts) but
    stay in the slot fill table, where their missing late slots show
  - rows keep wins and games; Wilson 95% bounds ride along, nothing is dropped,
    and consumers apply the 400-game "not enough data" bar themselves
  - "slot" is the playerAugmentN index among filled slots. Pick order is
    unverified, so it is never called a pick. A slot-N row only counts games in
    which all 10 players filled slot N, which keeps each such game 5W / 5L
  - lift = augment row win rate minus the champion's own; shrunkWinRate pulls a
    row toward the champion's rate with k = 200 pseudo-games. No other model.
  - slot-1 item tables: which finished items (legendary or boots, final
    inventory) players held with the augment in slot 1, from games where all 10
    filled slot 1. share = holders who finished the item; per champion,
    baseShare is the champion's own share of that item in the same games and
    shareLift the difference: how far the augment moves the build. Item win
    rates favour longer games (more items finished), so shareLift is the build
    signal and item lift is context. Champion rows list items only for
    champion x slot-1 augment pairs with ITEM_TABLE_MIN_GAMES games, which keeps
    the file small; consumers still apply the 400-game bar.

Usage on the crawling machine:
  python3 scripts/aggregate_lcu_games.py                    # newest-heavy patch, writes ~/.wasfun-crawler/tw-lcu-stats.json
  python3 scripts/aggregate_lcu_games.py --patch 26.21 --out /path/to/report.json
"""

from __future__ import annotations

import argparse
import json
import math
import sqlite3
import sys
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_DB = Path.home() / ".wasfun-crawler" / "crawler.sqlite"
DEFAULT_OUT = Path.home() / ".wasfun-crawler" / "tw-lcu-stats.json"
ARAMKIT_FEED = ROOT / "data" / "internal" / "champion-build-feed.json"
ITEMS_FILE = ROOT / "public" / "data" / "items.json"
FINISHED_TIERS = ("legendary", "boots")
AUGMENT_CATALOG = ROOT / "data" / "internal" / "augment-base-catalog.json"

MIN_DURATION = 480  # transform.ts MIN_DURATION
SHOW_MIN_GAMES = 400  # the product's "not enough data" bar (PICK_MIN_GAMES)
SHRINK_K = 200
ITEM_TABLE_MIN_GAMES = 100  # champion x slot-1 augment pairs below this list no items
Z95 = 1.959964
SLOTS = range(1, 7)  # the LCU has playerAugment1..6
RATED_SLOTS = range(1, 5)  # Mayhem fills four; 5-6 only get a fill rate
DURATION_BUCKETS = ((0, 480, "<8m"), (480, 900, "8-15m"), (900, 1200, "15-20m"), (1200, 10**9, "20m+"))

# Validation thresholds (Fable): any one of these marks the lane broken.
BROKEN_RHO_WIN_RATE = 0.4
BROKEN_MEAN_ABS_DELTA = 3.0
BROKEN_CHAMPION_DELTA = 8.0
BROKEN_CHAMPION_DELTA_MIN_GAMES = 2000
BROKEN_SLOT_SHARE_DELTA = 5.0
MIN_COMPARABLE_CHAMPIONS = 10


# ── statistics ──────────────────────────────────────────────────────────────
def pct(wins: int, games: int) -> float | None:
    return round(100 * wins / games, 2) if games else None


def wilson(wins: int, games: int, z: float = Z95) -> list[float] | None:
    """95% Wilson score interval, in percent."""
    if not games:
        return None
    p = wins / games
    denominator = 1 + z * z / games
    centre = (p + z * z / (2 * games)) / denominator
    half = z * math.sqrt(p * (1 - p) / games + z * z / (4 * games * games)) / denominator
    return [round(100 * (centre - half), 2), round(100 * (centre + half), 2)]


def ranks(values: list[float]) -> list[float]:
    """1-based ranks, ties share their average rank."""
    order = sorted(range(len(values)), key=lambda i: values[i])
    out = [0.0] * len(values)
    start = 0
    while start < len(order):
        end = start
        while end + 1 < len(order) and values[order[end + 1]] == values[order[start]]:
            end += 1
        for k in range(start, end + 1):
            out[order[k]] = (start + end) / 2 + 1
        start = end + 1
    return out


def spearman(xs: list[float], ys: list[float]) -> float | None:
    if len(xs) != len(ys) or len(xs) < 3:
        return None
    rx, ry = ranks(xs), ranks(ys)
    mx, my = sum(rx) / len(rx), sum(ry) / len(ry)
    cov = sum((a - mx) * (b - my) for a, b in zip(rx, ry))
    vx = math.sqrt(sum((a - mx) ** 2 for a in rx))
    vy = math.sqrt(sum((b - my) ** 2 for b in ry))
    return round(cov / (vx * vy), 4) if vx and vy else None


# ── input ───────────────────────────────────────────────────────────────────
def open_read_only(path: Path) -> sqlite3.Connection:
    if not path.exists():
        raise SystemExit(f"no crawl database at {path}")
    return sqlite3.connect(f"file:{path}?mode=ro", uri=True)


def busiest_patch(db: sqlite3.Connection) -> str | None:
    row = db.execute("SELECT patch FROM matches GROUP BY patch ORDER BY COUNT(*) DESC, patch DESC LIMIT 1").fetchone()
    return row[0] if row else None


def load_matches(db: sqlite3.Connection, patch: str) -> list[dict]:
    return [json.loads(body) for (body,) in db.execute("SELECT body FROM matches WHERE patch = ?", (patch,))]


def concentration(db: sqlite3.Connection, patch: str) -> dict | None:
    """How much of the sample a few players hold. Counts only, no identities."""
    has_table = db.execute("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'game_players'").fetchone()
    if not has_table:
        return None
    per_player = [n for (n,) in db.execute(
        """SELECT COUNT(*) FROM game_players gp JOIN matches m ON m.game_hash = gp.game_hash
           WHERE m.patch = ? GROUP BY gp.puuid ORDER BY COUNT(*) DESC""", (patch,))]
    games_with_players = db.execute(
        """SELECT COUNT(DISTINCT gp.game_hash) FROM game_players gp JOIN matches m ON m.game_hash = gp.game_hash
           WHERE m.patch = ?""", (patch,)).fetchone()[0]
    appearances = sum(per_player)
    if not appearances:
        return {"players": 0, "appearances": 0}
    top = per_player[: max(1, len(per_player) // 100)]
    return {
        "players": len(per_player),
        "appearances": appearances,
        "gamesWithPlayers": games_with_players,
        "knownParticipantsPerGame": round(appearances / games_with_players, 2),
        "maxGamesPerPlayer": per_player[0],
        "top1PctPlayersShareOfAppearances": round(100 * sum(top) / appearances, 2),
    }


# ── aggregation ─────────────────────────────────────────────────────────────
def quarantine_reason(match: dict) -> str | None:
    participants = match.get("participants") or []
    if len(participants) != 10:
        return "participants"
    winners = [p for p in participants if p.get("won") is True]
    if len(winners) != 5 or len({p.get("team") for p in winners}) != 1:
        return "winners"
    if len({p.get("championSlug") for p in participants}) != 10:
        return "duplicate_champion"
    return None


def finished_item_ids(items_file: dict) -> set[str]:
    """Item ids that count as finished: legendary items and boots (Mayhem copies included)."""
    rows = [*(items_file.get("items") or []), *(items_file.get("mayhemExclusive") or [])]
    return {str(r["id"]) for r in rows if r.get("id") is not None and r.get("tier") in FINISHED_TIERS}


def item_row(t: "Tally", holders: int, base: float) -> dict:
    return {
        "games": t.games,
        "wins": t.wins,
        "winRate": pct(t.wins, t.games),
        "wilson": wilson(t.wins, t.games),
        "share": round(100 * t.games / holders, 2),
        "lift": round(100 * (t.wins / t.games - base), 2),
    }


def duration_bucket(seconds: int) -> str:
    return next(label for low, high, label in DURATION_BUCKETS if low <= seconds < high)


class Tally:
    __slots__ = ("games", "wins")

    def __init__(self) -> None:
        self.games = 0
        self.wins = 0

    def add(self, won: bool) -> None:
        self.games += 1
        self.wins += won


def aggregate(matches: list[dict], patch: str, finished: set[str] | None = None) -> dict:
    """`finished`: item ids that count for the slot-1 item tables (no tables when None)."""
    quarantined: Counter = Counter()
    fill: dict[str, dict[str, Counter]] = {str(s): defaultdict(Counter) for s in SLOTS}
    champions: dict[str, Tally] = defaultdict(Tally)
    champ_aug: dict[tuple[str, str], Tally] = defaultdict(Tally)
    champ_aug_slot: dict[tuple[str, str, int], Tally] = defaultdict(Tally)
    aug_slot: dict[tuple[str, int], Tally] = defaultdict(Tally)
    slot_games: Counter = Counter()
    # slot-1 item tables, over games where all 10 filled slot 1
    champ_s1: dict[str, Tally] = defaultdict(Tally)
    champ_s1_item: dict[tuple[str, str], Tally] = defaultdict(Tally)
    aug_s1: dict[str, Tally] = defaultdict(Tally)
    aug_s1_item: dict[tuple[str, str], Tally] = defaultdict(Tally)
    pair_s1: dict[tuple[str, str], Tally] = defaultdict(Tally)
    pair_s1_item: dict[tuple[str, str, str], Tally] = defaultdict(Tally)
    blue = Tally()
    valid = short = 0

    for match in matches:
        if match.get("patch") != patch:
            quarantined["patch"] += 1
            continue
        reason = quarantine_reason(match)
        if reason:
            quarantined[reason] += 1
            continue
        participants = match["participants"]
        filled = [len(p.get("augmentSlugs") or []) for p in participants]
        bucket = duration_bucket(int(match.get("durationSeconds") or 0))
        for slot in SLOTS:
            have = sum(n >= slot for n in filled)
            fill[str(slot)][bucket]["all" if have == 10 else "none" if have == 0 else "mixed"] += 1
        if int(match.get("durationSeconds") or 0) < MIN_DURATION:
            short += 1
            continue

        valid += 1
        full_slots = [slot for slot in RATED_SLOTS if all(n >= slot for n in filled)]
        for slot in full_slots:
            slot_games[slot] += 1
        blue.add(any(p["won"] and p["team"] == 100 for p in participants))
        for p in participants:
            champion, won = p["championSlug"], p["won"] is True
            champions[champion].add(won)
            augments = p.get("augmentSlugs") or []
            for augment in set(augments):
                champ_aug[(champion, augment)].add(won)
            for slot in full_slots:
                augment = augments[slot - 1]
                champ_aug_slot[(champion, augment, slot)].add(won)
                aug_slot[(augment, slot)].add(won)
            if finished is not None and 1 in full_slots:
                first = augments[0]
                held = {item for item in p.get("itemIds") or [] if item in finished}
                champ_s1[champion].add(won)
                aug_s1[first].add(won)
                pair_s1[(champion, first)].add(won)
                for item in held:
                    champ_s1_item[(champion, item)].add(won)
                    aug_s1_item[(first, item)].add(won)
                    pair_s1_item[(champion, first, item)].add(won)

    by_champion: dict[str, list[tuple[str, Tally]]] = defaultdict(list)
    for (champion, augment), a in sorted(champ_aug.items()):
        by_champion[champion].append((augment, a))

    champion_rows = {}
    for champion, t in sorted(champions.items()):
        base = t.wins / t.games
        rows = {}
        for augment, a in by_champion[champion]:
            slots = {
                str(slot): {"games": s.games, "wins": s.wins, "winRate": pct(s.wins, s.games)}
                for slot in RATED_SLOTS
                if (s := champ_aug_slot.get((champion, augment, slot)))
            }
            rows[augment] = {
                "games": a.games,
                "wins": a.wins,
                "winRate": pct(a.wins, a.games),
                "wilson": wilson(a.wins, a.games),
                "enoughGames": a.games >= SHOW_MIN_GAMES,
                "lift": round(100 * (a.wins / a.games - base), 2),
                "shrunkWinRate": round(100 * (a.wins + SHRINK_K * base) / (a.games + SHRINK_K), 2),
                "appearanceRate": round(100 * a.games / t.games, 2),
                "slots": slots,
            }
        champion_rows[champion] = {
            "games": t.games,
            "wins": t.wins,
            "winRate": pct(t.wins, t.games),
            "wilson": wilson(t.wins, t.games),
            "enoughGames": t.games >= SHOW_MIN_GAMES,
            "pickShare": round(100 * t.games / valid, 2) if valid else None,
            "augments": rows,
        }

    augment_slots: dict[str, dict] = defaultdict(dict)
    for (augment, slot), t in sorted(aug_slot.items()):
        augment_slots[augment][str(slot)] = {
            "games": t.games,
            "wins": t.wins,
            "winRate": pct(t.wins, t.games),
            "wilson": wilson(t.wins, t.games),
            "share": round(100 * t.games / (10 * slot_games[slot]), 2),
        }

    items_by_augment: dict[str, list[tuple[str, Tally]]] = defaultdict(list)
    for (augment, item), i in aug_s1_item.items():
        items_by_augment[augment].append((item, i))
    items_by_pair: dict[tuple[str, str], list[tuple[str, Tally]]] = defaultdict(list)
    for (champion, augment, item), i in pair_s1_item.items():
        items_by_pair[(champion, augment)].append((item, i))

    slot1_items: dict[str, dict] = {}
    for augment, t in sorted(aug_s1.items()):
        base = t.wins / t.games
        rows = {item: item_row(i, t.games, base) for item, i in items_by_augment[augment]}
        slot1_items[augment] = {
            "games": t.games, "wins": t.wins, "winRate": pct(t.wins, t.games),
            "items": dict(sorted(rows.items(), key=lambda kv: -kv[1]["games"])),
        }
    champion_slot1_items: dict[str, dict] = defaultdict(dict)
    for (champion, augment), t in sorted(pair_s1.items()):
        if t.games < ITEM_TABLE_MIN_GAMES:
            continue
        base, everyone = t.wins / t.games, champ_s1[champion].games
        rows = {}
        for item, i in items_by_pair[(champion, augment)]:
            row = item_row(i, t.games, base)
            row["baseShare"] = round(100 * champ_s1_item[(champion, item)].games / everyone, 2)
            row["shareLift"] = round(row["share"] - row["baseShare"], 2)
            rows[item] = row
        champion_slot1_items[champion][augment] = {
            "games": t.games, "wins": t.wins, "winRate": pct(t.wins, t.games),
            "enoughGames": t.games >= SHOW_MIN_GAMES,
            "items": dict(sorted(rows.items(), key=lambda kv: -kv[1]["shareLift"])),
        }

    participant_games = sum(t.games for t in champions.values())
    return {
        "schemaVersion": 1,
        "feed": "tw-lcu-stats",
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "patch": patch,
        "provenance": {
            "provider": "wasfun-tw-lcu",
            "lane": "internal shadow lane: never under public/, never blended row by row with ARAMKit",
            "population": {"region": "TW", "queue": "ARAM: Mayhem (LCU queue 2400 or 3270, exported as 2400)"},
            "sampling": "snowball from one TW alt account's own history and friends list (scripts/lcu_crawler.py)",
        },
        "semantics": {
            "winRate": "percent 0..100",
            "wilson": "95% Wilson score interval, percent",
            "enoughGames": f"games >= {SHOW_MIN_GAMES}",
            "pickShare": "champion games / valid games * 100 (sums to ~1000)",
            "appearanceRate": "games with the augment / the champion's games * 100",
            "lift": "augment row win rate minus the champion's own win rate, points",
            "shrunkWinRate": f"(wins + {SHRINK_K} * championWinRate) / (games + {SHRINK_K}), percent",
            "slot": "playerAugmentN index among filled slots; pick order unverified",
            "slots": "only games in which all 10 players filled that slot (so each is 5W / 5L)",
            "slot1Items": "finished items (legendary or boots, final inventory) held by players with the augment in slot 1; games where all 10 filled slot 1",
            "slot1Items.share": "holders of the slot-1 augment who finished the item, percent",
            "slot1Items.lift": "item holders' win rate minus all slot-1 holders' (favours longer games)",
            "championSlot1Items.baseShare": "the champion's own share of the item in the same games, percent",
            "championSlot1Items.shareLift": f"share minus baseShare, points; pairs with >= {ITEM_TABLE_MIN_GAMES} games only",
        },
        "counts": {
            "games": len(matches),
            "valid": valid,
            "short": short,
            "quarantined": dict(sorted(quarantined.items())),
            "slotGames": {str(slot): slot_games[slot] for slot in RATED_SLOTS},
        },
        "checks": {
            "gamesWeightedChampionWinRate": pct(sum(t.wins for t in champions.values()), participant_games),
            "blueSideWinRate": pct(blue.wins, blue.games),
        },
        "slotFill": {slot: {bucket: dict(c) for bucket, c in sorted(buckets.items())} for slot, buckets in fill.items()},
        "champions": champion_rows,
        "augmentSlots": dict(augment_slots),
        "slot1Items": slot1_items,
        "championSlot1Items": dict(champion_slot1_items),
    }


# ── validation against ARAMKit ──────────────────────────────────────────────
def roster_ids(catalog: dict) -> dict[str, str]:
    """Our augment slug -> CDragon roster id, which ARAMKit rows carry as sourceSlug."""
    out = {}
    for row in catalog.get("augments") or []:
        roster = (row.get("cdragon") or {}).get("rosterId")
        if roster is not None and row.get("slug"):
            out[row["slug"]] = str(roster)
    return out


def validate(ours: dict, aramkit: dict, catalog: dict) -> dict:
    problems: list[str] = []
    theirs = aramkit.get("champions") or {}
    if aramkit.get("patch") != ours["patch"]:
        problems.append(f"patch mismatch: ours {ours['patch']}, ARAMKit {aramkit.get('patch')}")

    mean = ours["checks"]["gamesWeightedChampionWinRate"]
    if mean is None or abs(mean - 50) > 0.01:
        problems.append(f"games-weighted champion win rate is {mean}, not 50.00 (a parsing bug)")
    their_games = sum(row.get("games") or 0 for row in theirs.values())
    their_mean = (
        round(sum((row.get("winRate") or 0) * (row.get("games") or 0) for row in theirs.values()) / their_games, 2)
        if their_games else None
    )

    pairs = [
        (slug, row, theirs[slug]) for slug, row in ours["champions"].items()
        if row["games"] >= SHOW_MIN_GAMES and isinstance(theirs.get(slug, {}).get("winRate"), (int, float))
    ]
    rho_win = spearman([o["winRate"] for _, o, _ in pairs], [t["winRate"] for _, _, t in pairs])
    rho_pick = spearman([o["pickShare"] for _, o, _ in pairs], [t.get("pickRate") or 0 for _, _, t in pairs])
    weight = sum(o["games"] for _, o, _ in pairs)
    mean_abs = round(sum(abs(o["winRate"] - t["winRate"]) * o["games"] for _, o, t in pairs) / weight, 2) if weight else None
    outliers = sorted(
        (slug for slug, o, t in pairs
         if o["games"] >= BROKEN_CHAMPION_DELTA_MIN_GAMES and abs(o["winRate"] - t["winRate"]) > BROKEN_CHAMPION_DELTA)
    )

    rosters = roster_ids(catalog)
    lift_ours, lift_theirs = [], []
    for slug, o, t in pairs:
        by_roster = {str(a.get("sourceSlug")): a for a in t.get("augments") or []}
        for augment, row in o["augments"].items():
            other = by_roster.get(rosters.get(augment, ""))
            if row["games"] >= SHOW_MIN_GAMES and other and (other.get("games") or 0) >= SHOW_MIN_GAMES \
                    and isinstance(other.get("winRate"), (int, float)):
                lift_ours.append(row["lift"])
                lift_theirs.append(other["winRate"] - t["winRate"])
    rho_lift = spearman(lift_ours, lift_theirs)

    stage_games: Counter = Counter()
    for row in theirs.values():
        for augment in row.get("augments") or []:
            for stage, cell in (augment.get("stages") or {}).items():
                stage_games[stage] += cell.get("games") or 0
    our_slot_games = Counter()
    for row in ours["champions"].values():
        for augment in row["augments"].values():
            for slot, cell in augment["slots"].items():
                our_slot_games[slot] += cell["games"]
    slot_share = {}
    if sum(stage_games.values()) and sum(our_slot_games.values()):
        for slot in map(str, RATED_SLOTS):
            a = round(100 * our_slot_games[slot] / sum(our_slot_games.values()), 2)
            b = round(100 * stage_games[slot] / sum(stage_games.values()), 2)
            slot_share[slot] = {"ours": a, "aramkitStage": b}
            if abs(a - b) > BROKEN_SLOT_SHARE_DELTA:
                problems.append(f"slot {slot} share {a}% vs ARAMKit stage {b}%: slots may not be stages")

    if rho_win is not None and rho_win < BROKEN_RHO_WIN_RATE:
        problems.append(f"champion win rate Spearman {rho_win} < {BROKEN_RHO_WIN_RATE}")
    if mean_abs is not None and mean_abs > BROKEN_MEAN_ABS_DELTA:
        problems.append(f"games-weighted mean |delta win rate| {mean_abs} > {BROKEN_MEAN_ABS_DELTA} points")
    if outliers:
        problems.append(f"champions more than {BROKEN_CHAMPION_DELTA} points off at {BROKEN_CHAMPION_DELTA_MIN_GAMES}+ games: "
                        + ", ".join(outliers))

    verdict = "broken" if problems else "insufficient" if len(pairs) < MIN_COMPARABLE_CHAMPIONS else "ok"
    return {
        "verdict": verdict,
        "problems": problems,
        "aramkitPatch": aramkit.get("patch"),
        "aramkitDataVersion": aramkit.get("dataVersion"),
        "gamesWeightedChampionWinRate": {"ours": mean, "aramkit": their_mean},
        "comparableChampions": len(pairs),
        "spearmanChampionWinRate": rho_win,
        "spearmanChampionPickShare": rho_pick,
        "gamesWeightedMeanAbsDeltaWinRate": mean_abs,
        "comparableAugmentRows": len(lift_ours),
        "spearmanAugmentLift": rho_lift,
        "slotShare": slot_share,
        "note": "ARAMKit is China-server; TW meta differs, so expect Spearman ~0.7-0.85 on win rate, not 1. "
                "Pick share is the better detector of snowball clustering.",
    }


# ── entry ───────────────────────────────────────────────────────────────────
def guard_output(path: Path) -> None:
    resolved = path.resolve()
    if (ROOT / "public").resolve() in resolved.parents:
        raise SystemExit("the TW lane is internal: refusing to write under public/")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--db", type=Path, default=DEFAULT_DB)
    parser.add_argument("--patch", help="year-based patch such as 26.21 (default: the patch with most games)")
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    parser.add_argument("--aramkit", type=Path, default=ARAMKIT_FEED)
    args = parser.parse_args(argv)
    guard_output(args.out)

    db = open_read_only(args.db)
    try:
        patch = args.patch or busiest_patch(db)
        if patch is None:
            raise SystemExit("the crawl database has no games yet")
        finished = finished_item_ids(json.loads(ITEMS_FILE.read_text(encoding="utf-8"))) if ITEMS_FILE.exists() else None
        feed = aggregate(load_matches(db, patch), patch, finished)
        feed["concentration"] = concentration(db, patch)
    finally:
        db.close()

    if args.aramkit.exists():
        feed["validation"] = validate(
            feed,
            json.loads(args.aramkit.read_text(encoding="utf-8")),
            json.loads(AUGMENT_CATALOG.read_text(encoding="utf-8")),
        )
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(feed, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    summary = {
        "patch": patch,
        **feed["counts"],
        **feed["checks"],
        "verdict": (feed.get("validation") or {}).get("verdict"),
        "problems": (feed.get("validation") or {}).get("problems"),
        "out": str(args.out),
    }
    print(json.dumps(summary, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
