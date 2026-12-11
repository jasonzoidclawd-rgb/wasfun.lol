#!/usr/bin/env python3
"""Can our own collected games stand in for ARAMKit on a patch yet?

Two steps, the same pattern as augment_builds_snapshot.py:

  --sql      print the read-only query for one patch. Run it on the match store
             (Supabase telemetry_* tables, or the BigQuery copy with the same
             columns) and save the single JSON value it returns.
  (default)  read that JSON and print, per surface, whether our own games are
             enough, and how they compare with the ARAMKit feeds promoted in
             data/internal when those feeds are on the same patch.

Gates (one per surface; a surface is ready only when its gate passes):
  champions   at least READY_SHARE of champions have MIN_GAMES player rows
  augments    at least READY_SHARE of augments have MIN_GAMES player rows
  pairs       champion x augment rows with at least PAIR_MIN_GAMES player rows
              (reported as a count and a share; no pass/fail, they never pass
              inside one patch at our current volume)

MIN_GAMES 1,000 puts a 50% win rate inside about +/-3.1 points (95%);
PAIR_MIN_GAMES 385 inside about +/-5 points.

The comparison is a check against another unofficial source, never a
verification: both sides stay "unverified" under the claims rule in AGENTS.md.
Prints no win rate for anyone to publish; it is an internal readiness report.

usage:
  own_stats_readiness.py --sql --patch 26.24
  own_stats_readiness.py --input own-26.24.json [--json]
"""
from __future__ import annotations

import argparse
import json
import math
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
INTERNAL = ROOT / "data" / "internal"
CATALOG = ROOT / "public" / "data" / "augments.json"

READY_SHARE = 0.9
MIN_GAMES = 1000
PAIR_MIN_GAMES = 385
# Headliner upgrade ids stored as roster-317x slugs; not augments a player picks.
EXCLUDED_PREFIX = "roster-317"


def build_sql(patch: str) -> str:
    if not re.fullmatch(r"\d{2}\.\d{1,2}", patch):
        raise ValueError(f"--patch must look like 26.24, got {patch!r}")
    return f"""-- own_stats_readiness.py --sql --patch {patch} (read-only)
WITH p AS (
  SELECT pa.champion_slug AS c, pa.augment_slugs AS a, pa.won AS w, pa.game_hash
  FROM telemetry_participants pa
  JOIN telemetry_matches m USING (game_hash)
  WHERE m.patch = '{patch}' AND pa.champion_slug NOT LIKE '{EXCLUDED_PREFIX}%'
),
u AS (
  SELECT p.c, s, p.w FROM p, unnest(p.a) AS s
  WHERE s IS NOT NULL AND s NOT LIKE '{EXCLUDED_PREFIX}%'
)
SELECT json_build_object(
  'patch', '{patch}',
  'matches', (SELECT count(DISTINCT game_hash) FROM p),
  'rows', (SELECT count(*) FROM p),
  'champions', (SELECT coalesce(json_agg(json_build_array(c, g, wins)), '[]')
                FROM (SELECT c, count(*) g, sum(w::int) wins FROM p GROUP BY c) x),
  'augments', (SELECT coalesce(json_agg(json_build_array(s, g, wins)), '[]')
               FROM (SELECT s, count(*) g, sum(w::int) wins FROM u GROUP BY s) x),
  'pairCount', (SELECT count(*) FROM (SELECT 1 FROM u GROUP BY c, s) x),
  'pairsAtMinGames', (SELECT count(*) FROM (SELECT 1 FROM u GROUP BY c, s
                      HAVING count(*) >= {PAIR_MIN_GAMES}) x)
) AS own;
"""


# ---------------------------------------------------------------- statistics

def pearson(x: list[float], y: list[float]) -> float | None:
    n = len(x)
    if n < 3:
        return None
    mx, my = sum(x) / n, sum(y) / n
    sx = math.sqrt(sum((a - mx) ** 2 for a in x))
    sy = math.sqrt(sum((b - my) ** 2 for b in y))
    if sx == 0 or sy == 0:
        return None
    return sum((a - mx) * (b - my) for a, b in zip(x, y)) / (sx * sy)


def ranks(values: list[float]) -> list[float]:
    """Average ranks (ties share the mean of their positions)."""
    order = sorted(range(len(values)), key=lambda i: values[i])
    out = [0.0] * len(values)
    i = 0
    while i < len(order):
        j = i
        while j + 1 < len(order) and values[order[j + 1]] == values[order[i]]:
            j += 1
        for k in range(i, j + 1):
            out[order[k]] = (i + j) / 2
        i = j + 1
    return out


def spearman(x: list[float], y: list[float]) -> float | None:
    return pearson(ranks(x), ranks(y))


def ci95(games: int) -> float:
    """Half-width in percentage points of a 95% interval around 50%."""
    return 100 * 1.96 * math.sqrt(0.25 / games)


def quintile(values: dict[str, float]) -> dict[str, int]:
    """1 = top fifth by value, 5 = bottom fifth."""
    keys = sorted(values, key=lambda k: -values[k])
    n = len(keys)
    return {k: min(5, 1 + (5 * i) // n) for i, k in enumerate(keys)}


def compare(own: dict[str, tuple[int, int]], ref: dict[str, float]) -> dict | None:
    """own: key -> (games, wins); ref: key -> ARAMKit win rate in percent."""
    keys = sorted(k for k in own if k in ref and own[k][0] > 0)
    if len(keys) < 3:
        return None
    ours = {k: 100 * own[k][1] / own[k][0] for k in keys}
    x = [ref[k] for k in keys]
    y = [ours[k] for k in keys]
    q_ref = quintile({k: ref[k] for k in keys})
    q_own = quintile(ours)
    return {
        "matched": len(keys),
        "ownOnly": sorted(k for k in own if k not in ref),
        "refOnly": sorted(k for k in ref if k not in own),
        "pearson": _r(pearson(x, y)),
        "spearman": _r(spearman(x, y)),
        "meanAbsDiffPoints": round(sum(abs(a - b) for a, b in zip(x, y)) / len(keys), 2),
        "insideOwnCi95": sum(abs(ref[k] - ours[k]) <= ci95(own[k][0]) for k in keys),
        "sameQuintile": sum(q_ref[k] == q_own[k] for k in keys),
        "withinOneQuintile": sum(abs(q_ref[k] - q_own[k]) <= 1 for k in keys),
    }


def _r(v: float | None) -> float | None:
    return None if v is None else round(v, 3)


# ---------------------------------------------------------------- readiness

def gate(counts: dict[str, int], min_games: int = MIN_GAMES, share: float = READY_SHARE) -> dict:
    total = len(counts)
    reached = sum(g >= min_games for g in counts.values())
    return {
        "items": total,
        "atMinGames": reached,
        "minGames": min_games,
        "requiredShare": share,
        "ready": total > 0 and reached >= share * total,
    }


def readiness(own: dict, ref_champions: dict[str, float] | None,
              ref_augments: dict[str, float] | None) -> dict:
    champs = {c: (int(g), int(w)) for c, g, w in own["champions"]}
    augs = {s: (int(g), int(w)) for s, g, w in own["augments"]
            if not str(s).startswith(EXCLUDED_PREFIX)}
    pair_count = int(own["pairCount"])
    pairs_ready = int(own["pairsAtMinGames"])
    report = {
        "patch": own["patch"],
        "matches": int(own["matches"]),
        "rows": int(own["rows"]),
        "champions": gate({c: g for c, (g, _w) in champs.items()}),
        "augments": gate({s: g for s, (g, _w) in augs.items()}),
        "pairs": {"items": pair_count, "atMinGames": pairs_ready, "minGames": PAIR_MIN_GAMES,
                  "share": round(pairs_ready / pair_count, 4) if pair_count else 0.0},
        "label": "unverified (ours only); ARAMKit comparison is a cross-source check, not verification",
    }
    report["vsAramkit"] = {
        "champions": compare(champs, ref_champions) if ref_champions else None,
        "augments": compare(augs, ref_augments) if ref_augments else None,
    }
    return report


def load_aramkit(patch: str) -> tuple[dict[str, float] | None, dict[str, float] | None, str | None]:
    """ARAMKit win rates by our slugs, or Nones with the reason they are missing."""
    try:
        build = json.loads((INTERNAL / "champion-build-feed.json").read_text(encoding="utf-8"))
        stats = json.loads((INTERNAL / "augment-stats-feed.json").read_text(encoding="utf-8"))
        catalog = json.loads(CATALOG.read_text(encoding="utf-8"))["augments"]
    except (OSError, ValueError, KeyError) as exc:
        return None, None, f"feeds unreadable: {exc}"
    if build.get("patch") != patch or stats.get("patch") != patch:
        return None, None, f"promoted feeds are patch {stats.get('patch')}, not {patch}"
    slug_of = {a["augmentId"]: a["slug"] for a in catalog if "augmentId" in a}
    champions = {c: row["winRate"] for c, row in build["champions"].items() if "winRate" in row}
    augments = {slug_of[r["augmentId"]]: r["winRate"] for r in stats["rows"]
                if r.get("augmentId") in slug_of and "winRate" in r}
    return champions, augments, None


def render(report: dict, note: str | None) -> str:
    c, a, p = report["champions"], report["augments"], report["pairs"]
    yes = lambda g: "READY" if g["ready"] else "not yet"  # noqa: E731
    lines = [
        f"patch {report['patch']}: {report['matches']:,} matches, {report['rows']:,} player rows ({report['label']})",
        f"champions  {yes(c)}: {c['atMinGames']}/{c['items']} at >= {c['minGames']:,} rows (need {c['requiredShare']:.0%})",
        f"augments   {yes(a)}: {a['atMinGames']}/{a['items']} at >= {a['minGames']:,} rows (need {a['requiredShare']:.0%})",
        f"pairs      {p['atMinGames']:,}/{p['items']:,} champion x augment at >= {p['minGames']} rows ({p['share']:.1%})",
    ]
    for name in ("champions", "augments"):
        cmp_ = report["vsAramkit"][name]
        if cmp_:
            lines.append(
                f"vs ARAMKit {name}: {cmp_['matched']} matched, pearson {cmp_['pearson']}, spearman {cmp_['spearman']}, "
                f"mean |diff| {cmp_['meanAbsDiffPoints']} pts, inside our 95% CI {cmp_['insideOwnCi95']}, "
                f"same fifth {cmp_['sameQuintile']}, within one fifth {cmp_['withinOneQuintile']}")
    if note:
        lines.append(f"vs ARAMKit: skipped ({note})")
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--patch", default=None)
    ap.add_argument("--sql", action="store_true")
    ap.add_argument("--input", type=Path)
    ap.add_argument("--json", action="store_true")
    args = ap.parse_args(argv)
    if args.sql:
        if not args.patch:
            ap.error("--sql needs --patch")
        print(build_sql(args.patch))
        return 0
    if not args.input:
        ap.error("give --sql --patch P, or --input FILE")
    raw = json.loads(args.input.read_text(encoding="utf-8"))
    own = raw.get("own", raw) if isinstance(raw, dict) else raw[0]["own"]
    ref_c, ref_a, note = load_aramkit(own["patch"])
    report = readiness(own, ref_c, ref_a)
    print(json.dumps(report, indent=2) if args.json else render(report, note))
    return 0


if __name__ == "__main__":
    sys.exit(main())
