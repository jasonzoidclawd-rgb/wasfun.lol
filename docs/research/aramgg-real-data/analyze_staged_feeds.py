#!/usr/bin/env python3
"""Measure real ARAMGG feeds offline (stdlib only; no network, no credits).

Built for the feeds the 2026-09-29 staging proof committed (branch
test/aramgg-full-proof-20260929 @ a30d7e4, dataVersion 16.19.1), and reusable on any
candidate pair of `augment-stats-feed.json` + `champion-build-feed.json`.
Findings and how to read them: docs/research/2026-09-30-aramgg-real-data-findings.md.

    git fetch origin test/aramgg-full-proof-20260929
    mkdir -p /tmp/aramgg-staged
    for f in champion-build-feed augment-stats-feed; do
      git show origin/test/aramgg-full-proof-20260929:data/internal/$f.json > /tmp/aramgg-staged/$f.json
    done
    python3 docs/research/aramgg-real-data/analyze_staged_feeds.py /tmp/aramgg-staged

Arguments: the directory holding the two feeds (default data/internal) and, with
--roster, the production roster (default public/data/champions.json).
"""

from __future__ import annotations

import argparse
import hashlib
import json
import statistics as st
import sys
from collections import Counter, defaultdict
from pathlib import Path

# fields that record when we looked, not what the provider said: excluded from the canonical digest
TIME_FIELDS = ("fetchedAt", "checkedAt", "observationFirstSeenAt")
EQUAL_PP = 0.005  # two 4-decimal fractions that agree, expressed in percentage points


def quantile(values: list[float], p: float) -> float:
    values = sorted(values)
    return values[min(len(values) - 1, max(0, round(p * (len(values) - 1))))]


def canonical_digest(doc: dict) -> str:
    doc = {k: v for k, v in doc.items() if k not in TIME_FIELDS}
    return hashlib.sha256(json.dumps(doc, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()


def section(title: str) -> None:
    print(f"\n=== {title} ===")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("feeds", nargs="?", default="data/internal", help="directory with the two feeds")
    parser.add_argument("--roster", default="public/data/champions.json")
    args = parser.parse_args(argv)
    feeds = Path(args.feeds)
    build = json.loads((feeds / "champion-build-feed.json").read_text(encoding="utf-8"))
    stats = json.loads((feeds / "augment-stats-feed.json").read_text(encoding="utf-8"))
    roster = json.loads(Path(args.roster).read_text(encoding="utf-8"))["champions"]
    champs = build["champions"]
    glob = {r["sourceSlug"]: r for r in stats["rows"]}

    section("0 release and golden digests")
    print({k: build.get(k) for k in ("patch", "dataVersion", "dataDate", "observationKey", "fetchedAt")},
          "| provider", build["provenance"].get("provider"), "| laneVersion", build["provenance"].get("laneVersion"))
    print("canonical sha256 without time fields:  augment-stats-feed", canonical_digest(stats)[:16], "| champion-build-feed", canonical_digest(build)[:16])
    report = build["provenance"].get("normalizerReport", {})
    print("normalizerReport:", {k: (len(v) if isinstance(v, (list, dict)) else v) for k, v in report.items()})
    print("droppedZeroGameRows:", {k: len(v) for k, v in build["provenance"].get("droppedZeroGameRows", {}).items()})

    section("1 roster and champion identity")
    roster_slugs = {c["slug"] for c in roster}
    print("roster", len(roster_slugs), "| feed", len(champs), "| missing from feed:", sorted(roster_slugs - set(champs)),
          "| extra in feed:", sorted(set(champs) - roster_slugs))
    print("identity methods:", dict(Counter(c["identity"] for c in champs.values())))
    by_id = {str(c["id"]): c["slug"] for c in roster}
    src_ids = [c["sourceSlug"] for c in champs.values()]
    print("provider champion ids: unique", len(set(src_ids)), "| all numeric:", all(str(s).isdigit() for s in src_ids),
          "| each is a roster Riot id whose slug matches:", all(by_id.get(c["sourceSlug"]) == slug for slug, c in champs.items()))

    section("2 pair rows")
    rows = [(slug, r) for slug, c in champs.items() for r in c["augments"]]
    per_champ = Counter(slug for slug, _ in rows)
    measured = [(s, r) for s, r in rows if r.get("winRate") is not None]
    notpub = [(s, r) for s, r in rows if r.get("winRate") is None]
    print("total", len(rows), "| per champion min/median/max:", min(per_champ.values()), st.median(per_champ.values()), max(per_champ.values()),
          "| fewest:", per_champ.most_common()[-3:], "| most:", per_champ.most_common(2))
    print("measured", len(measured), "| not-published", len(notpub),
          "| not-published rows carrying games or wins:", sum(1 for _, r in notpub if r.get("games") is not None or r.get("wins") is not None))
    print("rows with sourceRank:", sum(1 for _, r in rows if r.get("sourceRank") is not None),
          "| sourceTier:", sum(1 for _, r in rows if r.get("sourceTier") is not None),
          "| duplicate (champion, rarity, augment):", len(rows) - len({(s, r["rarity"], r["sourceSlug"]) for s, r in rows}),
          "| populations:", dict(Counter(r.get("population") for _, r in rows)))

    section("3 wins / games / winRate arithmetic (measured rows)")
    dev, bad_int, zero, over = [], 0, 0, 0
    for _, r in measured:
        g, w = r["games"], r["wins"]
        if isinstance(g, bool) or not isinstance(g, int) or not isinstance(w, int):
            bad_int += 1
            continue
        if g <= 0:
            zero += 1
            continue
        over += w > g or w < 0
        dev.append(abs(100 * w / g - r["winRate"]))
    print("non-integer counts:", bad_int, "| zero-game rows:", zero, "| wins>games:", over)
    print("|100*wins/games - winRate| in pp: max %.5f | p99 %.5f | median %.5f" % (max(dev), quantile(dev, .99), st.median(dev)))
    print("rows above (pp):", {t: sum(1 for d in dev if d > t) for t in (0.005, 0.0051, 0.01, 0.06, 0.51)})
    games = [r["games"] for _, r in measured]
    print("pair games: min", min(games), "| p1", quantile(games, .01), "| median", int(st.median(games)), "| max", max(games),
          "| rows under 255:", sum(1 for g in games if g < 255))
    wr = [r["winRate"] for _, r in measured]
    print("pair winRate: min %.2f | median %.2f | max %.2f" % (min(wr), st.median(wr), max(wr)))

    section("4 pair winRate vs the global winRate of the same augment")
    listed_by = Counter(r["sourceSlug"] for _, r in rows)
    diffs, equal = [], []
    for s, r in measured:
        g = glob.get(r["sourceSlug"])
        if g is None or g.get("winRate") is None:
            continue
        diffs.append(r["winRate"] - g["winRate"])
        if abs(diffs[-1]) <= EQUAL_PP:
            equal.append((s, r, g))
    print("comparable rows:", len(diffs), "| pair - global: mean %.2f | stdev %.2f | min %.2f | max %.2f" % (st.mean(diffs), st.pstdev(diffs), min(diffs), max(diffs)))
    print("rows with |pair - global| <= (pp):", {t: sum(1 for d in diffs if abs(d) <= t) for t in (EQUAL_PP, 0.05, 0.5, 1.0)})
    by_aug: dict[str, list[dict]] = defaultdict(list)
    for _, r in measured:
        by_aug[r["sourceSlug"]].append(r)
    offset = [sum(r["wins"] for r in rs) / sum(r["games"] for r in rs) * 100 - glob[a]["winRate"] for a, rs in by_aug.items() if a in glob]
    print("games-weighted pair rate of each augment minus its global rate: mean %.2f | stdev %.2f (n=%d augments)" % (st.mean(offset), st.pstdev(offset), len(offset)))
    print("champions listing each augment: min", min(listed_by.values()), "| median", st.median(listed_by.values()), "| max", max(listed_by.values()),
          "| augments listed by exactly one champion:", sum(1 for n in listed_by.values() if n == 1))
    print("rows equal to the global rate:")
    for s, r, g in equal:
        print(f"   {s:14s} {r['name'][:26]:26s} pair {r['winRate']:.2f}% ({r['wins']}/{r['games']}) | global {g['winRate']:.2f}% | listed by {listed_by[r['sourceSlug']]} champions")

    section("5 appearanceRate (raw pick_rate)")
    app = [(s, r) for s, r in rows if r.get("appearanceRate") is not None]
    ar = [r["appearanceRate"] for _, r in app]
    sums: dict[str, float] = defaultdict(float)
    for s, r in app:
        sums[s] += r["appearanceRate"]
    print("rows with appearanceRate:", len(app), "of", len(rows), "| champions:", len(sums), "| min %.4f | median %.4f | max %.4f" % (min(ar), st.median(ar), max(ar)))
    print("per-champion sum over its rows (pct): min %.1f | median %.1f | max %.1f" % (min(sums.values()), st.median(sums.values()), max(sums.values())))
    print("rows whose appearanceRate equals the global pickRate:", sum(1 for _, r in app if glob.get(r["sourceSlug"]) and abs(r["appearanceRate"] - glob[r["sourceSlug"]]["pickRate"]) <= EQUAL_PP))
    print("observedPickRateSumPct (champion level):", build.get("observedPickRateSumPct"), "| units.appearanceRate:", build["units"]["appearanceRate"]["status"])

    section("6 augment identity")
    print("global rows", len(glob), "| availability", dict(Counter(r["availability"] for r in glob.values())), "| rarity", dict(Counter(r["rarity"] for r in glob.values())))
    print("global identity:", dict(Counter(r["identity"] for r in glob.values())), "| pair rows by identity:", dict(Counter(r["identity"] for _, r in rows)))
    print("pair rows with augmentId null:", sum(1 for _, r in rows if not r["augmentId"]), "| pair rows whose augment is missing from the global list:", sum(1 for _, r in rows if r["sourceSlug"] not in glob))
    print("provider-only live augments (no CDragon card):", sorted(r["name"] for r in glob.values() if not r["augmentId"]))

    section("7 global rows and champion rows")
    print("global populations:", stats["populations"], "| rows with games:", sum(1 for r in glob.values() if r.get("games") is not None),
          "| winRate min/median/max: %.2f %.2f %.2f" % (min(r["winRate"] for r in glob.values()), st.median(r["winRate"] for r in glob.values()), max(r["winRate"] for r in glob.values())))
    print("champions with games published:", sum(1 for c in champs.values() if c.get("games") is not None), "of", len(champs),
          "| champion winRate min/median/max: %.2f %.2f %.2f" % (min(c["winRate"] for c in champs.values()), st.median(c["winRate"] for c in champs.values()), max(c["winRate"] for c in champs.values())),
          "| champion rows carry history:", any("history" in c for c in champs.values()))

    section("8 shared-augment examples (>= 3 champions with >= 500 games, widest spread first)")
    slug_of = {id(r): s for s, r in rows}
    cands = []
    for aug, rs in by_aug.items():
        big = sorted((r for r in rs if r["games"] >= 500), key=lambda r: r["winRate"])
        if len(big) >= 3 and aug in glob:
            cands.append((big[-1]["winRate"] - big[0]["winRate"], aug, big))
    cands.sort(reverse=True)

    def show(r: dict) -> str:
        ok = abs(100 * r["wins"] / r["games"] - r["winRate"]) <= EQUAL_PP + 1e-9
        return f"{slug_of[id(r)]} {r['winRate']:.2f}% ({r['wins']}/{r['games']}{'' if ok else ' ARITHMETIC MISMATCH'})"

    for _, aug, big in cands[:10]:
        print(f"   {glob[aug]['name'][:24]:24s} global {glob[aug]['winRate']:.2f}% | {show(big[-1])} | {show(big[len(big) // 2])} | {show(big[0])}")
    print("augments with >= 3 champions of >= 500 games:", len(cands))
    return 0


if __name__ == "__main__":
    sys.exit(main())
