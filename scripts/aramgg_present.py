#!/usr/bin/env python3
"""The ARAMGG presentation compiler: one champion-specific feed in, every champion's augment board out.

    python3 scripts/aramgg_present.py --feed FILE --augments FILE --champions FILE --out DIR

Offline and deterministic: it reads the three files it is given and writes three files to --out, nothing else. No
network, no environment variable, no clock. The same input bytes give the same output bytes on every machine: the
posterior is the reference's (src/lib/champions/augment-grades.ts at 9831921, "free champion augment grades"),
operation for operation in IEEE double arithmetic, and exp and log are fdlibm's (V8's Math.exp and Math.log, compiled
without fused multiply-add) rather than the host's math library, which differs between machines.

Writes to --out:
- champion-augment-grades.json: free, safe to ship publicly. Every champion of --champions, each rarity's board in
  order: {augmentId, slug, grade, order}. Grades are S+ / S / A / B / C. No rate, count, population, evidence state
  or model value: nothing an anonymous visitor could recover the evidence from, or tell a measured row by.
- champion-augment-evidence.json: members only, server-side. The same rows, each with its evidence: "measured", and
  the champion's winRate, wins and games on the patch and population they measured; or the reason no number is shown
  (CENSORED, below), with every number null. And the source's appearance rate labelled "Seen" (the provider does not
  define its denominator, so it is never called a pick rate) when it is a percentage.
- presentation-report.json: input hashes, coverage, evidence and grade counts, and every source row not on a board,
  by reason.

The board is the provider's recommendation for the champion; its published outcomes are evidence, and evidence never
decides whether a row is on the board. Per champion and rarity (each row gets the first reason that applies):
1. Board: the champion's own rows, under a feed whose augments[].winRate semantics are champion-specific. A row is
   on the board if its augmentId is listed once for the champion and once in the catalog, the catalog entry is
   confirmed_live with the row's rarity, its population (that of its sourceRank, sourceTier and Seen) is known:
   exactly one of the provider's documented populations (PROVIDER_POPULATIONS) and declared by the feed for rows
   (populations.championAugments), and its sourceRank and sourceTier are positive integers. A column listed in more
   than one population has no board.
2. Evidence: a board row is measured if wins/games are whole numbers that reproduce the published winRate (half a
   unit in its last published place, two places at least, plus 1e-9), its winRatePatch is the feed's patch, its
   winRatePopulation is known (declared for win rates: populations.championAugmentWinRates), and the column's
   measured rows share one population. Otherwise it is censored by the first reason in CENSORED that applies.
3. Order: by sourceTier, stronger first, whatever the ranks; inside a tier, the provider's recommendation order,
   sourceRank ascending (ties by augmentId). Then the measured rows of each sourceTier trade the places they hold, best
   first by posterior mean (ties by augmentId): a censored row keeps its place and no row leaves its tier's places.
4. Posterior, over the column's measured rows when there are two or more: leave-one-out lift of each row's WR against
   the other measured rows, weighted by games; the normal prior's location and scale as closeNpmle fits them with one
   pick weight for every row (six rounds of a weighted mean, then a grid search on the scale), and each lift's
   posterior mean m + s²/(s² + se²)·(lift − m).
5. Grades: the k-th of the column's n board rows at its Blom plotting position (k − 3/8)/(n + 1/4) in the decision
   engine's percentile bands: S+ < 0.10 ≤ S < 0.30 ≤ A < 0.60 ≤ B < 0.85 ≤ C.

A roster champion the feed does not hold, whose feed identity (sourceSlug) is missing or is not the roster's id, or
with no row on a board gets three empty rarity groups (status unavailable): no grade or number is borrowed from
another champion, another patch or the global rates.

Refused (exit 2, nothing written): an input that is not JSON or lists a key twice, a feed patch that is not a patch,
winRate semantics other than champion-specific, a feed that declares no row or win-rate populations, a champion whose
rows are not a list of objects, a malformed catalog or roster.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import re
import struct
import sys
from pathlib import Path

SCHEMA_VERSION = 2
FREE, EVIDENCE, REPORT = "champion-augment-grades.json", "champion-augment-evidence.json", "presentation-report.json"
RARITIES = ("prismatic", "gold", "silver")
GRADES = ("S+", "S", "A", "B", "C")
BAND_UPPER = (0.1, 0.3, 0.6, 0.85)  # src/lib/decision/grade.ts GRADE_BANDS: hot, strong, steady, average; weak above
PATCH_RE = re.compile(r"(\d{1,2})\.(\d{1,2})(?:\.(\d{1,3}))?", re.ASCII)  # src/lib/patch.ts, matched whole
SEEN = "Seen"
# The provider's documented populations, exactly: each row names its source (tencent | iesdev | aramgg-client-upload)
# and region, CN for the Tencent China snapshot and WORLD for iesdev and aramgg-client-upload (the feed's
# provenance.providerSourceClaim and provenance.population.region). Any other source, region or spelling is unknown.
PROVIDER_POPULATIONS = frozenset({"tencent/CN", "iesdev/WORLD", "aramgg-client-upload/WORLD"})

# Why a source row is not on a board, tested in this order. The last three fail an eligible row's listing: a row
# listed for its champion, resolved, unique and live, whose place the provider's listing does not give.
ROW_REASONS = ("champion-not-in-roster", "champion-identity-mismatch", "unresolved-augment", "duplicate-in-champion",
               "catalog-conflict", "not-in-catalog", "not-live", "rarity-mismatch", "invalid-listing-population",
               "invalid-listing", "mixed-listing-population")
LISTING_REASONS = ROW_REASONS[-3:]
MEASURED = "measured"
# Why a board row shows no number, tested in this order. not-published: the provider has not published the
# champion's win rate, games and wins for the augment (its own label: aramgg_normalize "not-published").
CENSORED = ("not-published", "invalid-outcome", "rate-not-reproduced", "invalid-patch", "off-patch",
            "invalid-population", "mixed-population")


class Refused(Exception):
    """An input the compiler cannot grade at all: nothing is written."""


# --- fdlibm exp and log (V8 src/base/ieee754.cc), in plain double arithmetic ------------------------------------

def _words(x: float) -> tuple[int, int]:
    bits = struct.unpack(">Q", struct.pack(">d", x))[0]
    return bits >> 32, bits & 0xFFFFFFFF


def _double(hi: int, lo: int) -> float:
    return struct.unpack(">d", struct.pack(">Q", ((hi & 0xFFFFFFFF) << 32) | lo))[0]


_LN2_HI, _LN2_LO = 6.93147180369123816490e-01, 1.90821492927058770002e-10
_P = (1.66666666666666019037e-01, -2.77777777770155933842e-03, 6.61375632143793436117e-05,
      -1.65339022054652515390e-06, 4.13813679705723846039e-08)
_LG = (6.666666666666735130e-01, 3.999999999940941908e-01, 2.857142874366239149e-01, 2.222219843214978396e-01,
       1.818357216161805012e-01, 1.531383769920937332e-01, 1.479819860511658591e-01)


def js_exp(x: float) -> float:
    hx, lx = _words(x)
    xsb = (hx >> 31) & 1
    hx &= 0x7FFFFFFF
    if hx >= 0x40862E42:
        if hx >= 0x7FF00000:
            return x + x if (hx & 0xFFFFF) | lx else (x if xsb == 0 else 0.0)
        if x > 7.09782712893383973096e+02:
            return math.inf
        if x < -7.45133219101941108420e+02:
            return 0.0
    k, hi, lo = 0, 0.0, 0.0
    if hx > 0x3FD62E42:
        if hx < 0x3FF0A2B2:
            if x == 1.0:
                return 2.718281828459045
            hi, lo, k = (x - _LN2_HI, _LN2_LO, 1) if xsb == 0 else (x + _LN2_HI, -_LN2_LO, -1)
        else:
            k = int(1.44269504088896338700e+00 * x + (0.5, -0.5)[xsb])
            hi, lo = x - k * _LN2_HI, k * _LN2_LO
        x = hi - lo
    elif hx < 0x3E300000:
        return 1.0 + x
    t = x * x
    twopk = _double(0x3FF00000 + ((k if k >= -1021 else k + 1000) << 20), 0)
    c = x - t * (_P[0] + t * (_P[1] + t * (_P[2] + t * (_P[3] + t * _P[4]))))
    if k == 0:
        return 1.0 - ((x * c) / (c - 2.0) - x)
    y = 1.0 - ((lo - (x * c) / (2.0 - c)) - hi)
    if k >= -1021:
        return y * 2.0 * 8.988465674311579539e307 if k == 1024 else y * twopk
    return y * twopk * 9.33263618503218878990e-302


def js_log(x: float) -> float:
    hx, lx = _words(x)
    if hx >= 0x80000000:
        hx -= 1 << 32
    k = 0
    if hx < 0x00100000:
        if (hx & 0x7FFFFFFF) | lx == 0:
            return -math.inf
        if hx < 0:
            return math.nan
        k, x = -54, x * 1.80143985094819840000e+16
        hx, lx = _words(x)
    if hx >= 0x7FF00000:
        return x + x
    k += (hx >> 20) - 1023
    hx &= 0x000FFFFF
    i = (hx + 0x95F64) & 0x100000
    x = _double(hx | (i ^ 0x3FF00000), lx)
    k += i >> 20
    f = x - 1.0
    dk = float(k)
    if (0x000FFFFF & (2 + hx)) < 3:
        if f == 0.0:
            return 0.0 if k == 0 else dk * _LN2_HI + dk * _LN2_LO
        r = f * f * (0.5 - 0.33333333333333333 * f)
        return f - r if k == 0 else dk * _LN2_HI - ((r - dk * _LN2_LO) - f)
    s = f / (2.0 + f)
    z = s * s
    w = z * z
    t1 = w * (_LG[1] + w * (_LG[3] + w * _LG[5]))
    t2 = z * (_LG[0] + w * (_LG[2] + w * (_LG[4] + w * _LG[6])))
    r = t2 + t1
    if (hx - 0x6147A) | (0x6B851 - hx) > 0:
        hfsq = 0.5 * f * f
        if k == 0:
            return f - (hfsq - s * (hfsq + r))
        return dk * _LN2_HI - ((hfsq - (s * (hfsq + r) + dk * _LN2_LO)) - f)
    if k == 0:
        return f - s * (f - r)
    return dk * _LN2_HI - ((s * (f - r) - dk * _LN2_LO) - f)


# --- the reference model ----------------------------------------------------------------------------------------

def utf16(s: str) -> bytes:
    """JavaScript's string order (UTF-16 code units), as the reference's `a.id < b.id` compares."""
    return s.encode("utf-16-be")


def is_patch(value: object) -> bool:
    return isinstance(value, str) and PATCH_RE.fullmatch(value) is not None


def known_population(value: object, declared: frozenset) -> bool:
    """A population the provider documents and the feed declares for the field, compared exactly: no other source or
    region, no padding, case change or control character. (src/lib/augments/broadcast-stats.ts knownPopulation accepts
    any stated "<source>/<region>"; this is stricter.)"""
    return isinstance(value, str) and value in PROVIDER_POPULATIONS and value in declared


def places(x: float) -> int:
    """Places after the point in x's shortest form (src/lib/champions/augment-pair-stats.ts places)."""
    digits, _, exponent = repr(float(x)).partition("e")
    return max(0, len(digits.partition(".")[2]) - int(exponent or "0"))


def is_integer(x: object) -> bool:
    return isinstance(x, float) and x.is_integer()


def outcome(row: dict) -> str | None:
    """None when wins/games are whole numbers that reproduce the published winRate (measuredOutcome), else why not."""
    wr, wins, games = row.get("winRate"), row.get("wins"), row.get("games")
    if wr is None and wins is None and games is None:
        return "not-published"
    if not (isinstance(wr, float) and math.isfinite(wr) and is_integer(wins) and is_integer(games)
            and games > 0 and 0 <= wins <= games):
        return "invalid-outcome"
    if abs((100 * wins) / games - wr) > 0.5 * 10.0 ** -max(2, places(wr)) + 1e-9:
        return "rate-not-reproduced"
    return None


def posteriors(rows: list[dict]) -> list[float]:
    """Each row's posterior mean lift, rows sorted by augmentId: leaveOneOutLifts, then closeNpmle's location and
    scale with every pick weight 1 (log 1 = 0, so its location is a weighted mean and its scale one grid value)."""
    w = [r["wins"] / r["games"] for r in rows]
    p = [r["games"] for r in rows]
    total = 0.0
    for v in p:
        total += v
    weighted = 0.0
    for pi, wi in zip(p, w):
        weighted += pi * wi
    mu = weighted / total
    var = [((mu * (1 - mu)) / max(n, 1)) * 1e4 for n in p]
    lift, se2 = [], []
    for i in range(len(rows)):
        base = 0.0
        for j in range(len(rows)):
            if j != i:
                base += p[j] * w[j]
        lift.append((w[i] - base / (total - p[i])) * 100)
        acc = 0.0
        for j in range(len(rows)):
            coef = 1.0 if i == j else -p[j] / (total - p[i])
            acc += coef * coef * var[j]
        se2.append(acc)
    s, m, lo, hi = 1.0, 0.0, js_log(0.1), js_log(12)
    for _ in range(6):
        sw = my = 0.0
        for li, e in zip(lift, se2):
            sw += 1 / (s * s + e)
        for li, e in zip(lift, se2):
            my += (1 / (s * s + e)) * li
        m = my / sw
        best, c0, a = -math.inf, 0.0, lo
        while a <= hi:
            ll = 0.0
            scale = js_exp(2 * a)
            for li, e in zip(lift, se2):
                v = scale + e
                d = li - m
                ll -= 0.5 * (js_log(v) + d * d / v)
            if ll > best:
                best, c0 = ll, a
            a += 0.05
        s = js_exp(c0)
    return [m + (s * s / (s * s + e)) * (li - m) for li, e in zip(lift, se2)]


def board(column: list[dict], measured: list[dict]) -> list[str]:
    """The column's augmentIds in board order: by sourceTier, stronger first, whatever the ranks, and inside a tier the
    provider's (sourceRank, ties by augmentId); then the measured rows of each sourceTier re-sorted best first among
    the places they hold (posterior mean descending, ties by augmentId). measured: the column's measured rows, sorted
    by augmentId."""
    slots = sorted(column, key=lambda r: (r["sourceTier"], r["sourceRank"], utf16(r["augmentId"])))
    order = [r["augmentId"] for r in slots]
    if len(measured) < 2:
        return order
    post = dict(zip((r["augmentId"] for r in measured), posteriors(measured)))
    for tier in {r["sourceTier"] for r in slots}:
        places = [k for k, r in enumerate(slots) if r["sourceTier"] == tier and r["augmentId"] in post]
        best = sorted((slots[k]["augmentId"] for k in places), key=lambda aid: (-post[aid], utf16(aid)))
        for k, aid in zip(places, best):
            order[k] = aid
    return order


def grade(k: int, n: int) -> str:
    """The k-th best of n at its Blom plotting position, in the percentile bands."""
    q = max(0.0, min(1.0, (k - 0.375) / (n + 0.25)))
    return next((g for g, upper in zip(GRADES, BAND_UPPER) if q < upper), GRADES[-1])


# --- inputs and outputs -----------------------------------------------------------------------------------------

def load(path: Path) -> tuple[object, str]:
    """A JSON file with JavaScript's numbers (every number a double) and no key listed twice; and its sha256."""
    raw = path.read_bytes()

    def pairs(items: list) -> dict:
        if len({k for k, _ in items}) != len(items):
            raise Refused(f"{path.name}: a key is listed twice in one object")
        return dict(items)

    def constant(name: str) -> None:
        raise Refused(f"{path.name}: {name} is not JSON")

    try:
        data = json.loads(raw, object_pairs_hook=pairs, parse_int=float, parse_constant=constant)
    except ValueError as e:
        raise Refused(f"{path.name}: not JSON ({e})") from None
    return data, hashlib.sha256(raw).hexdigest()


def number(x: float) -> int | float:
    return int(x) if x.is_integer() and abs(x) < 2 ** 53 else x


def catalog(doc: object) -> tuple[dict, set]:
    """augmentId -> its one catalog entry, and the augmentIds the catalog lists more than once."""
    entries = doc.get("augments") if isinstance(doc, dict) else None
    if not isinstance(entries, list) or not all(isinstance(a, dict) for a in entries):
        raise Refused("augments catalog: no list of augment objects")
    count: dict = {}
    for a in entries:
        if isinstance(a.get("augmentId"), str) and a["augmentId"]:
            count[a["augmentId"]] = count.get(a["augmentId"], 0) + 1
    unique = {a["augmentId"]: a for a in entries if count.get(a.get("augmentId")) == 1}
    for a in unique.values():
        if (a.get("availability") or {}).get("status") == "confirmed_live" and not (isinstance(a.get("slug"), str) and a["slug"]):
            raise Refused(f"augments catalog: live augment {a['augmentId']} has no slug")
    return unique, {i for i, n in count.items() if n > 1}


def roster(doc: object) -> dict:
    """slug -> champion entry, for every champion of the roster."""
    entries = doc.get("champions") if isinstance(doc, dict) else None
    if not isinstance(entries, list) or not entries or not all(isinstance(c, dict) and isinstance(c.get("slug"), str) and c["slug"] for c in entries):
        raise Refused("champion roster: no list of champions with slugs")
    out = {c["slug"]: c for c in entries}
    if len(out) != len(entries):
        raise Refused("champion roster: a slug is listed twice")
    return out


def classify(row: dict, listed: dict, entries: dict, conflicts: set, populations: frozenset) -> str | None:
    """The first reason the row is not on the board, or None."""
    aid = row.get("augmentId")
    if not isinstance(aid, str) or not aid:
        return "unresolved-augment"
    if listed[aid] != 1:
        return "duplicate-in-champion"
    if aid in conflicts:
        return "catalog-conflict"
    entry = entries.get(aid)
    if entry is None:
        return "not-in-catalog"
    if (entry.get("availability") or {}).get("status") != "confirmed_live":
        return "not-live"
    if row.get("rarity") not in RARITIES or entry.get("rarity") != row.get("rarity"):
        return "rarity-mismatch"
    if not known_population(row.get("population"), populations):
        return "invalid-listing-population"
    if not all(is_integer(row.get(key)) and row[key] >= 1 for key in ("sourceRank", "sourceTier")):
        return "invalid-listing"
    return None


def evidence_of(row: dict, patch: str, populations: frozenset) -> str:
    """MEASURED, or the first reason in CENSORED that the row's own fields give (mixed-population is a column's)."""
    why = outcome(row)
    if why:
        return why
    if not is_patch(row.get("winRatePatch")):
        return "invalid-patch"
    if row["winRatePatch"] != patch:
        return "off-patch"
    if not known_population(row.get("winRatePopulation"), populations):
        return "invalid-population"
    return MEASURED


def compile_presentation(feed: object, augments: object, champions: object) -> tuple[dict, dict, dict]:
    """The free grades, the member evidence and the report, from parsed inputs. Raises Refused."""
    if not isinstance(feed, dict):
        raise Refused("feed: not an object")
    patch = feed.get("patch")
    if not is_patch(patch):
        raise Refused(f"feed: patch {patch!r} is not a patch")
    semantics = ((feed.get("semantics") or {}).get("augments[].winRate") or {}).get("status")
    if semantics != "champion-specific":
        raise Refused(f"feed: augments[].winRate semantics are {semantics!r}, not champion-specific")
    declared = {}
    for field in ("championAugmentWinRates", "championAugments"):
        counts = feed["populations"].get(field) if isinstance(feed.get("populations"), dict) else None
        if not isinstance(counts, dict):
            raise Refused(f"feed: populations.{field} is not declared")
        declared[field] = frozenset(counts)
    feed_champions = feed.get("champions")
    if not isinstance(feed_champions, dict):
        raise Refused("feed: champions is not an object")
    for slug, c in feed_champions.items():
        rows = c.get("augments") if isinstance(c, dict) else None
        if not isinstance(c, dict) or (rows is not None and not (isinstance(rows, list) and all(isinstance(r, dict) for r in rows))):
            raise Refused(f"feed: champion {slug} rows are not a list of objects")
    entries, conflicts = catalog(augments)
    active = roster(champions)

    excluded = {reason: 0 for reason in ROW_REASONS}
    shown_counts = {state: 0 for state in (MEASURED, *CENSORED)}
    grades = {r: {g: 0 for g in GRADES} for r in RARITIES}
    by_evidence = {e: {g: 0 for g in GRADES} for e in (MEASURED, "censored")}
    empty_columns: dict = {}
    unavailable: dict = {}
    free, private = [], []
    source_rows = 0
    for slug in sorted(feed_champions, key=utf16):
        if slug not in active:
            excluded["champion-not-in-roster"] += len(feed_champions[slug].get("augments") or [])
    for slug in sorted(active, key=utf16):
        entry = feed_champions.get(slug)
        rows = entry.get("augments") if isinstance(entry, dict) else None
        groups: dict = {r: [] for r in RARITIES}
        evidence: dict = {}
        why_unavailable = None
        if rows is None:
            why_unavailable = "no-champion"
        elif not (isinstance(entry.get("sourceSlug"), str) and entry["sourceSlug"] and entry["sourceSlug"] == active[slug].get("id")):
            why_unavailable = "identity-mismatch"
            excluded["champion-identity-mismatch"] += len(rows)
        if why_unavailable:
            unavailable[slug] = why_unavailable
            empty_columns[why_unavailable] = empty_columns.get(why_unavailable, 0) + len(RARITIES)
            free.append({"champion": slug, "patch": patch, "status": "unavailable", "reason": why_unavailable,
                         "rarities": groups})
            private.append({"champion": slug, "rows": evidence})
            continue
        listed: dict = {}
        for r in rows:
            if isinstance(r.get("augmentId"), str):
                listed[r["augmentId"]] = listed.get(r["augmentId"], 0) + 1
        columns: dict = {rarity: [] for rarity in RARITIES}
        for r in rows:
            why = classify(r, listed, entries, conflicts, declared["championAugments"])
            if why:
                excluded[why] += 1
            else:
                columns[r["rarity"]].append(r)
        for rarity in RARITIES:
            column = columns[rarity]
            if not column:
                empty_columns["no-rows"] = empty_columns.get("no-rows", 0) + 1
                continue
            if len({r["population"] for r in column}) > 1:
                excluded["mixed-listing-population"] += len(column)
                empty_columns["mixed-listing-population"] = empty_columns.get("mixed-listing-population", 0) + 1
                continue
            state = {r["augmentId"]: evidence_of(r, patch, declared["championAugmentWinRates"]) for r in column}
            measured = sorted((r for r in column if state[r["augmentId"]] == MEASURED), key=lambda r: utf16(r["augmentId"]))
            if len({r["winRatePopulation"] for r in measured}) > 1:
                state.update((r["augmentId"], "mixed-population") for r in measured)
                measured = []
            by_id = {r["augmentId"]: r for r in column}
            order = board(column, measured)
            for k, aid in enumerate(order, start=1):
                letter, r, shown = grade(k, len(order)), by_id[aid], state[aid] == MEASURED
                grades[rarity][letter] += 1
                by_evidence[MEASURED if shown else "censored"][letter] += 1
                shown_counts[state[aid]] += 1
                groups[rarity].append({"augmentId": aid, "slug": entries[aid]["slug"], "grade": letter, "order": k})
                seen = r.get("appearanceRate")
                evidence[aid] = {
                    "rarity": rarity, "grade": letter, "order": k, "evidence": state[aid],
                    "winRate": number(r["winRate"]) if shown else None,
                    "wins": int(r["wins"]) if shown else None,
                    "games": int(r["games"]) if shown else None,
                    "patch": r["winRatePatch"] if shown else None,
                    "population": r["winRatePopulation"] if shown else None,
                    "appearanceRate": number(seen) if isinstance(seen, float) and math.isfinite(seen) and 0 <= seen <= 100 else None,
                    "appearanceLabel": SEEN,
                    "appearancePopulation": r["population"],
                }
        if any(groups.values()):
            free.append({"champion": slug, "patch": patch, "status": "graded", "rarities": groups})
        else:  # no row on a board: its columns are already counted empty by their own reasons
            unavailable[slug] = "no-graded-rows"
            free.append({"champion": slug, "patch": patch, "status": "unavailable", "reason": "no-graded-rows",
                         "rarities": groups})
        private.append({"champion": slug, "rows": evidence})
    for c in feed_champions.values():
        source_rows += len(c.get("augments") or [])

    graded = sum(sum(g.values()) for g in grades.values())
    report = {
        "schemaVersion": SCHEMA_VERSION,
        "patch": patch,
        "roster": {"active": len(active), "graded": len(active) - len(unavailable), "unavailable": unavailable,
                   "feedChampions": len(feed_champions),
                   "feedChampionsNotInRoster": sorted((s for s in feed_champions if s not in active), key=utf16)},
        "columns": {"total": len(active) * len(RARITIES),
                    "graded": len(active) * len(RARITIES) - sum(empty_columns.values()),
                    "empty": dict(sorted(empty_columns.items()))},
        "rows": {"source": source_rows, "eligible": graded + sum(excluded[r] for r in LISTING_REASONS), "graded": graded,
                 "excluded": excluded, "evidence": shown_counts},
        "grades": {"all": {g: sum(grades[r][g] for r in RARITIES) for g in GRADES}, "byRarity": grades,
                   "byEvidence": by_evidence},
        "catalogConflicts": sorted(conflicts, key=utf16),
    }
    if source_rows != graded + sum(excluded.values()):
        raise AssertionError("rows do not reconcile")  # unreachable: every row is on a board or excluded once
    free_doc = {"schemaVersion": SCHEMA_VERSION, "patch": patch, "champions": free}
    private_doc = {"schemaVersion": SCHEMA_VERSION, "patch": patch,
                   "appearance": {"label": SEEN, "denominator": "not defined by the provider; not a pick rate"},
                   "champions": private}
    return free_doc, private_doc, report


def dumps(doc: dict, key: str | None = None) -> bytes:
    """Deterministic JSON: ASCII, compact, one line per entry of doc[key] when given."""
    one = lambda x: json.dumps(x, ensure_ascii=True, separators=(",", ":"), allow_nan=False)
    if key is None:
        return (json.dumps(doc, ensure_ascii=True, indent=1, allow_nan=False) + "\n").encode()
    head = one({k: v for k, v in doc.items() if k != key})[:-1]
    return (head + f',"{key}":[\n' + ",\n".join(one(x) for x in doc[key]) + "\n]}\n").encode()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--feed", type=Path, required=True, help="champion-build-feed.json (champion-specific)")
    parser.add_argument("--augments", type=Path, required=True, help="the augment catalog (public/data/augments.json)")
    parser.add_argument("--champions", type=Path, required=True, help="the champion roster (public/data/champions.json)")
    parser.add_argument("--out", type=Path, required=True, help="directory to write the three files to")
    args = parser.parse_args(argv)
    try:
        (feed, feed_sha), (augments, augments_sha), (champions, champions_sha) = (
            load(args.feed), load(args.augments), load(args.champions))
        free, private, report = compile_presentation(feed, augments, champions)
    except Refused as e:
        print(f"REFUSED: {e}", file=sys.stderr)
        return 2
    report["inputs"] = {"feed": feed_sha, "augments": augments_sha, "champions": champions_sha,
                        "compiler": hashlib.sha256(Path(__file__).read_bytes()).hexdigest()}
    args.out.mkdir(parents=True, exist_ok=True)
    for name, data in ((FREE, dumps(free, "champions")), (EVIDENCE, dumps(private, "champions")), (REPORT, dumps(report))):
        (args.out / name).write_bytes(data)
    rows = report["rows"]
    print(f"{report['roster']['graded']}/{report['roster']['active']} champions graded, "
          f"{report['columns']['graded']}/{report['columns']['total']} columns, {rows['graded']} of {rows['source']} rows "
          f"({rows['evidence'][MEASURED]} measured)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
