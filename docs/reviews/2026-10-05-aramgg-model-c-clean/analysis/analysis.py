"""The clean Model C integration's analysis of the frozen candidate: the row accounting, censoring by the provider's
tier and rank, the three grade models, the measured-only (Model A, 88cfb95) and Model C boards, an independent Model C
replica and the known cases. Everything written is a count or a share of rows; no row's outcome, Seen value, games
quantile or per-row evidence state is written (member evidence is never committed).

    python analysis.py REPO CANDIDATE_DIR MODEL_A_ARTIFACTS MODEL_C_ARTIFACTS REFERENCE_POSTERIORS OUT_JSON

REPO's public/data catalog and roster are the inputs both compilers ran with (main's). The replica shares no code with
scripts/aramgg_present.py: it boards the feed's rows by its own reading of the rules, orders each board by sourceRank
and re-sorts each tier's measured rows by the TypeScript reference's posteriors (hex doubles,
src/lib/champions/augment-grades.ts at 9831921), grades by exact Blom arithmetic, and must equal the Model C artifacts
on every column, with every row's evidence state.
"""
import json, re, struct, sys
from collections import Counter, defaultdict
from fractions import Fraction
from pathlib import Path

REPO, CAND, VA, VC, REFPOST, OUT = (Path(a) for a in sys.argv[1:7])
FREE, EVIDENCE = "champion-augment-grades.json", "champion-augment-evidence.json"
RARITIES, GRADES = ("prismatic", "gold", "silver"), ("S+", "S", "A", "B", "C")
BANDS = (Fraction(1, 10), Fraction(3, 10), Fraction(6, 10), Fraction(85, 100))
PROVIDER = {"tencent/CN", "iesdev/WORLD", "aramgg-client-upload/WORLD"}
PATCH = re.compile(r"[0-9]{1,2}\.[0-9]{1,2}(\.[0-9]{1,3})?")
key16 = lambda s: s.encode("utf-16-be")
L = {g: i for i, g in enumerate(GRADES)}

feed = json.loads((CAND / "champion-build-feed.json").read_text())
cat_rows = json.loads((REPO / "public" / "data" / "augments.json").read_text())["augments"]
roster_rows = json.loads((REPO / "public" / "data" / "champions.json").read_text())["champions"]
roster = [c["slug"] for c in roster_rows]
roster_id = {c["slug"]: c.get("id") for c in roster_rows}
P = feed["patch"]
declared_list = set(feed["populations"]["championAugments"]) & PROVIDER
declared_wr = set(feed["populations"]["championAugmentWinRates"]) & PROVIDER
ids_count = Counter(e["augmentId"] for e in cat_rows if e.get("augmentId"))
catalog = {e["augmentId"]: e for e in cat_rows if e.get("augmentId") and ids_count[e["augmentId"]] == 1}
conflicts = {a for a, n in ids_count.items() if n > 1}
names = {a: e.get("name") for a, e in catalog.items()}


def hexd(h):
    return struct.unpack(">d", bytes.fromhex(h))[0]


def blom(k, n):
    q = (Fraction(k) - Fraction(3, 8)) / (Fraction(n) + Fraction(1, 4))
    return next((g for g, b in zip(GRADES, BANDS) if q < b), "C")


def whole(x):
    return isinstance(x, float) and x.is_integer() or isinstance(x, int) and not isinstance(x, bool)


def exclusion(r, listed):
    aid = r.get("augmentId")
    if not isinstance(aid, str) or not aid:
        return "unresolved-augment"
    if listed[aid] > 1:
        return "duplicate-in-champion"
    if aid in conflicts:
        return "catalog-conflict"
    e = catalog.get(aid)
    if e is None:
        return "not-in-catalog"
    if (e.get("availability") or {}).get("status") != "confirmed_live":
        return "not-live"
    if r.get("rarity") not in RARITIES or e.get("rarity") != r.get("rarity"):
        return "rarity-mismatch"
    if r.get("population") not in declared_list:
        return "invalid-listing-population"
    if not all(whole(r.get(k)) and r[k] >= 1 for k in ("sourceRank", "sourceTier")):
        return "invalid-listing"
    return None


def evidence(r):
    wr, w, g = r.get("winRate"), r.get("wins"), r.get("games")
    if wr is None and w is None and g is None:
        return "not-published"
    if not (isinstance(wr, float) and whole(w) and whole(g) and g > 0 and 0 <= w <= g):
        return "invalid-outcome"
    if round(100 * w / g, 2) != round(wr, 2) and abs(100 * w / g - wr) > 0.005 + 1e-9:
        return "rate-not-reproduced"
    p = r.get("winRatePatch")
    if not (isinstance(p, str) and PATCH.fullmatch(p)):
        return "invalid-patch"
    if p != P:
        return "off-patch"
    if r.get("winRatePopulation") not in declared_wr:
        return "invalid-population"
    return "measured"


# ── every source row, classified ────────────────────────────────────────────────────────────────────────────────────
rows = []  # (slug, row, exclusion or None, evidence or None)
for slug, c in feed["champions"].items():
    listed = Counter(r["augmentId"] for r in c["augments"] if isinstance(r.get("augmentId"), str))
    ok = slug in roster and c.get("sourceSlug") == roster_id.get(slug)
    for r in c["augments"]:
        why = exclusion(r, listed) if ok else "champion-identity-mismatch"
        rows.append((slug, r, why, None if why else evidence(r)))
n_by_champion = Counter(slug for slug, *_ in rows)
board_rows = [(s, r, ev) for s, r, why, ev in rows if not why]
columns = defaultdict(list)
for s, r, ev in board_rows:
    columns[(s, r["rarity"])].append((r, ev))
tier = {(s, r["augmentId"]): r["sourceTier"] for s, r, _ in board_rows}
srank = {(s, r["augmentId"]): r["sourceRank"] for s, r, _ in board_rows}
state = {(s, r["augmentId"]): ev for s, r, ev in board_rows}

# ── the independent Model C replica ─────────────────────────────────────────────────────────────────────────────────
refpost = json.loads(REFPOST.read_text())["boards"]


def model_c(col, post):
    slots = sorted(col, key=lambda x: (x[0]["sourceRank"], key16(x[0]["augmentId"])))
    out = [x[0]["augmentId"] for x in slots]
    for t in {x[0]["sourceTier"] for x in slots}:
        places = [k for k, x in enumerate(slots) if x[0]["sourceTier"] == t and x[0]["augmentId"] in post]
        best = sorted((out[k] for k in places), key=lambda a: (-post[a], key16(a)))
        for k, a in zip(places, best):
            out[k] = a
    return out


def model_b(col):
    return [x[0]["augmentId"] for x in sorted(col, key=lambda x: (x[0]["sourceRank"], key16(x[0]["augmentId"])))]


def ref_post(slug, rarity):
    c = (refpost.get(slug) or {}).get(rarity)
    return {a: hexd(h) for a, h in zip(c["ids"], c["post"])} if c else {}


c_free = json.loads((VC / FREE).read_text())
c_member = {c["champion"]: c["rows"] for c in json.loads((VC / EVIDENCE).read_text())["champions"]}
a_free = json.loads((VA / FREE).read_text())
c_cols = {(c["champion"], r): [(x["augmentId"], x["grade"]) for x in c["rarities"][r]] for c in c_free["champions"] for r in RARITIES}
a_cols = {(c["champion"], r): [(x["augmentId"], x["grade"]) for x in c["rarities"][r]] for c in a_free["champions"] for r in RARITIES}
replica = {"columns": 0, "equalIdsOrderGrade": 0, "unequal": 0, "measuredSetsEqualReference": 0, "evidenceEqual": 0, "rows": 0}
posts = {}
for key in sorted(c_cols):
    col = columns.get(key, [])
    measured_ids = {x[0]["augmentId"] for x in col if x[1] == "measured"}
    post = ref_post(*key) if len(measured_ids) >= 2 else {}
    posts[key] = post
    replica["columns"] += 1
    replica["measuredSetsEqualReference"] += set(post) == (measured_ids if len(measured_ids) >= 2 else set())
    order = model_c(col, post)
    mine = [(a, blom(k, len(order))) for k, a in enumerate(order, start=1)]
    replica["rows"] += len(mine)
    replica["equalIdsOrderGrade" if mine == c_cols[key] else "unequal"] += 1
    replica["evidenceEqual"] += all(c_member[key[0]].get(a, {}).get("evidence") == ev for a, ev in
                                    ((x[0]["augmentId"], x[1]) for x in col))


# ── censoring ───────────────────────────────────────────────────────────────────────────────────────────────────────
def rate_table(subset, key_fn):
    t = defaultdict(Counter)
    for s, r, ev in subset:
        k = key_fn(s, r)
        t[k]["rows"] += 1
        t[k]["published"] += r.get("winRate") is not None
        t[k]["measured"] += ev == "measured"
    return {str(k): {"rows": v["rows"], "publishedPct": round(100 * v["published"] / v["rows"], 1),
                     "measured": v["measured"], "measuredPct": round(100 * v["measured"] / v["rows"], 1),
                     "censored": v["rows"] - v["measured"], "censoredPct": round(100 - 100 * v["measured"] / v["rows"], 1)}
            for k, v in sorted(t.items())}


def provider_semantics():
    """What sourceRank encodes, per champion over every source row: a permutation of 1..n, tier never decreasing down
    the rank, and within a tier Seen never increasing down the rank (rank = sort by (tier asc, Seen desc))."""
    perm = tier_mono = seen_mono = 0
    adjacent = Counter()
    for slug, c in feed["champions"].items():
        rs = sorted(c["augments"], key=lambda r: r["sourceRank"])
        perm += [r["sourceRank"] for r in rs] == list(range(1, len(rs) + 1))
        tier_mono += all(a["sourceTier"] <= b["sourceTier"] for a, b in zip(rs, rs[1:]))
        ok = True
        for a, b in zip(rs, rs[1:]):
            if a["sourceTier"] != b["sourceTier"]:
                adjacent["tierStep"] += 1
                continue
            d = "seenDecreasing" if a["appearanceRate"] > b["appearanceRate"] else "seenTied" if a["appearanceRate"] == b["appearanceRate"] else "seenIncreasing"
            adjacent[d] += 1
            ok &= d != "seenIncreasing"
        seen_mono += ok
    return {"champions": len(feed["champions"]), "sourceRankIsPermutation1toN": perm, "tierNonDecreasingDownRank": tier_mono,
            "seenNonIncreasingDownRankWithinTier": seen_mono, "adjacentPairsDownRank": dict(sorted(adjacent.items())),
            "tiersPresent": sorted({r["sourceTier"] for c in feed["champions"].values() for r in c["augments"]})}


all_rows = [(s, r, ev) for s, r, why, ev in rows]
rank_decile = lambda s, r: min(10, int(10 * (r["sourceRank"] - 1) / n_by_champion[s]) + 1)
num = lambda v: isinstance(v, (int, float)) and not isinstance(v, bool)
censoring = {
    "sourceRows": len(rows),
    "providerSemantics": provider_semantics(),
    "sourceRowsCarrying": {name: sum(num(r.get(k)) for _, r, _ in all_rows)
                           for name, k in (("sourceRank", "sourceRank"), ("sourceTier", "sourceTier"), ("seen", "appearanceRate"))},
    "boardRows": len(board_rows),
    "boardEvidence": dict(sorted(Counter(ev for *_, ev in board_rows).items())),
    "excluded": dict(sorted(Counter(why for _, _, why, _ in rows if why).items())),
    "bySourceTier": {"boardRows": rate_table(board_rows, lambda s, r: r["sourceTier"]),
                     "allSourceRows": rate_table(all_rows, lambda s, r: r["sourceTier"])},
    "byNormalizedSourceRankDecile": {"definition": "decile of (sourceRank - 1) / rows the provider lists for the champion; 1 = the provider's top tenth",
                                     "boardRows": rate_table(board_rows, rank_decile)},
}


# ── the three models on the 519 columns ────────────────────────────────────────────────────────────────────────────
def discordant(order, rank_of):
    """Pairs (i above j) the order puts against rank_of (lower is better), and all comparable pairs."""
    bad = tot = 0
    for i in range(len(order)):
        for j in range(i + 1, len(order)):
            a, b = rank_of(order[i]), rank_of(order[j])
            if a is None or b is None or a == b:
                continue
            tot += 1
            bad += a > b
    return bad, tot


models = {"A": {}, "B": {}, "C": {}}
for key, col in sorted(columns.items()):
    models["A"][key] = [a for a, _ in a_cols.get(key, [])]
    models["B"][key] = model_b(col)
    models["C"][key] = [a for a, _ in c_cols[key]]
comparison = {}
for name, cols in models.items():
    agg = Counter()
    for key, order in cols.items():
        s, post = key[0], posts[key]
        pb, pt = discordant([a for a in order if a in post], lambda a: -post[a])
        agg["posteriorDiscordant"] += pb
        agg["posteriorPairs"] += pt
        for i in range(len(order)):
            for j in range(i + 1, len(order)):
                if order[i] in post and order[j] in post and tier[(s, order[i])] != tier[(s, order[j])]:
                    agg["posteriorPairsCrossTier"] += 1
                    agg["posteriorDiscordantCrossTier"] += post[order[i]] < post[order[j]]
        tb, tt = discordant(order, lambda a: tier[(s, a)])
        agg["tierInversions"] += tb
        agg["tierPairs"] += tt
        rb, rt = discordant(order, lambda a: srank[(s, a)])
        agg["rankDiscordant"] += rb
        agg["rankPairs"] += rt
    shown = sum(len(o) for o in cols.values())
    on_board = {(key[0], a) for key, order in cols.items() for a in order}
    omitted = Counter(r["sourceTier"] for s, r, _ in board_rows if (s, r["augmentId"]) not in on_board)
    within = agg["posteriorPairs"] - agg["posteriorPairsCrossTier"]
    comparison[name] = {
        "boardRows": shown, "eligibleRowsOmitted": len(board_rows) - shown,
        "omittedBySourceTier": {str(t): n for t, n in sorted(omitted.items())},
        "emptyColumns": sum(1 for o in cols.values() if not o),
        "posteriorDiscordantWithinTierPct": round(100 * (agg["posteriorDiscordant"] - agg["posteriorDiscordantCrossTier"]) / within, 1),
        "posteriorDiscordantCrossTierPct": round(100 * agg["posteriorDiscordantCrossTier"] / agg["posteriorPairsCrossTier"], 1),
        "tierInversionPct": round(100 * agg["tierInversions"] / agg["tierPairs"], 1),
        "sourceRankDiscordantPct": round(100 * agg["rankDiscordant"] / agg["rankPairs"], 1),
    }
comparison["definitions"] = {
    "A": "88cfb95: published current-patch WR only, posterior order; a censored listing is omitted",
    "B": "provider only: every listed eligible row in sourceRank order, Blom grades; WR unused",
    "C": "this branch: every listed eligible row; sourceRank order; each tier's measured rows re-sorted by posterior among the places that tier's measured rows hold; censored rows keep their place",
    "posteriorDiscordantWithinTierPct": "share of same-tier pairs of measured rows (both with a reference posterior) the model orders against the posterior",
    "posteriorDiscordantCrossTierPct": "the same over pairs in different tiers",
    "tierInversionPct": "share of pairs of rows in different sourceTiers the model puts the weaker tier above",
    "sourceRankDiscordantPct": "share of pairs of rows the model orders against the provider's sourceRank",
}

# ── Model A against Model C ─────────────────────────────────────────────────────────────────────────────────────────
old_rows = {(s, r, a): g for (s, r), col in a_cols.items() for a, g in col}
new_rows = {(s, r, a): g for (s, r), col in c_cols.items() for a, g in col}
recovered = set(new_rows) - set(old_rows)
common = set(old_rows) & set(new_rows)
changed = [k for k in common if old_rows[k] != new_rows[k]]
a_vs_c = {
    "modelABoardRows": len(old_rows), "modelCBoardRows": len(new_rows), "recovered": len(recovered),
    "dropped": len(set(old_rows) - set(new_rows)), "common": len(common),
    "recoveredByEvidence": dict(sorted(Counter(state[(s, a)] for s, r, a in recovered).items())),
    "recoveredGradesByEvidence": {e: {g: sum(1 for k in recovered if state[(k[0], k[2])] == e and new_rows[k] == g) for g in GRADES}
                                  for e in sorted({state[(s, a)] for s, r, a in recovered})},
    "recoveredBySourceTier": dict(sorted(Counter(str(tier[(s, a)]) for s, r, a in recovered).items())),
    "commonGradeChanged": len(changed), "commonGradeUp": sum(L[new_rows[k]] < L[old_rows[k]] for k in changed),
    "commonGradeDown": sum(L[new_rows[k]] > L[old_rows[k]] for k in changed),
    "columns": len(c_cols), "columnsGrown": sum(len(c_cols[k]) > len(a_cols.get(k, [])) for k in c_cols),
    "championsWithARecoveredRow": len({s for s, _, _ in recovered}),
}

# ── known cases ─────────────────────────────────────────────────────────────────────────────────────────────────────
listed_by = defaultdict(set)
for s, r, why, ev in rows:
    if isinstance(r.get("augmentId"), str):
        listed_by[r["augmentId"]].add(s)


def summary(aid):
    rar = (catalog.get(aid) or {}).get("rarity")
    lst = [s for s in roster if s in listed_by[aid]]
    on_c = [s for s in lst if (s, rar, aid) in new_rows]
    return {"augmentId": aid, "name": names.get(aid), "rarity": rar,
            "live": (catalog.get(aid) or {}).get("availability", {}).get("status") == "confirmed_live",
            "listedBy": len(lst), "notListedBy": len(roster) - len(lst),
            "onModelABoards": sum(1 for s in lst if (s, rar, aid) in old_rows), "onModelCBoards": len(on_c),
            "onModelCBoardsNotListed": sum(1 for s in roster if s not in listed_by[aid] and any((s, r, aid) in new_rows for r in RARITIES)),
            "modelCEvidence": dict(sorted(Counter(state[(s, aid)] for s in on_c).items())),
            "modelCGrades": {g: sum(1 for s in on_c if new_rows[(s, rar, aid)] == g) for g in GRADES}}


KNOWN = ["ARAM_StackosaurusRex", "PoroCharge_Active", "ARAM_Flashbang", "ARAM_Terror", "MercysStrike"]
live = [a for a in listed_by if (catalog.get(a) or {}).get("availability", {}).get("status") == "confirmed_live"]
absent_a = sorted((a for a in live if not any(k[2] == a for k in old_rows) and any(k[2] == a for k in new_rows)), key=key16)
known = {"augments": [summary(a) for a in KNOWN],
         "liveListedAugmentsOnNoModelABoard": [{"augmentId": a, "name": names.get(a), "listedBy": len(listed_by[a]),
                                                "modelCEvidence": dict(sorted(Counter(state[(s, a)] for s in listed_by[a] if (s, a) in state).items()))}
                                               for a in absent_a]}

analysis = {
    "inputs": {"candidate": "frozen r3 (paid run 36798238905, release 16.19.2, patch 26.19), off the repository",
               "catalogAndRoster": "public/data at this branch's base (main)",
               "modelA": "88cfb95's compiler over the same inputs", "modelC": "this branch's compiler over the same inputs"},
    "champions": {"roster": len(roster), "graded": sum(1 for c in c_free["champions"] if c["status"] == "graded"),
                  "columns": len(c_cols), "nonEmptyColumns": sum(1 for v in c_cols.values() if v)},
    "replica": replica, "censoring": censoring, "models": comparison, "modelAVsModelC": a_vs_c, "knownCases": known,
}
OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text(json.dumps(analysis, indent=1) + "\n")
print(json.dumps({"champions": analysis["champions"], "replica": replica, "boardEvidence": censoring["boardEvidence"],
                  "excluded": censoring["excluded"], "modelAVsModelC": {k: v for k, v in a_vs_c.items() if k != "recoveredGradesByEvidence"},
                  "tiers": {t: (v["measuredPct"], v["censoredPct"]) for t, v in censoring["bySourceTier"]["boardRows"].items()},
                  "models": {k: v for k, v in comparison.items() if k != "definitions"},
                  "known": [{k: v for k, v in a.items() if k in ("name", "listedBy", "notListedBy", "onModelABoards", "onModelCBoards", "onModelCBoardsNotListed", "modelCEvidence")} for a in known["augments"]]}, indent=1))
