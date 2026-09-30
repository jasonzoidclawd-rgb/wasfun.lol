#!/usr/bin/env python3
"""How ARAMGG's tiers and counts can become our own numbers (stdlib only; offline; no credits).

Companion to docs/research/2026-09-30-aramgg-tiers-and-own-data-report.md. Reads the
`champion-build-feed.json` a full ARAMGG ingest produced (the 2026-09-29 staging proof,
branch test/aramgg-full-proof-20260929 @ a30d7e4, dataVersion 16.19.1, is the reference):

    git fetch origin test/aramgg-full-proof-20260929
    mkdir -p /tmp/aramgg-staged
    git show origin/test/aramgg-full-proof-20260929:data/internal/champion-build-feed.json > /tmp/aramgg-staged/champion-build-feed.json
    python3 docs/research/aramgg-real-data/analyze_own_data.py /tmp/aramgg-staged [--bootstrap 200]
    python3 docs/research/aramgg-real-data/analyze_own_data.py /tmp/aramgg-staged --selftest    # planted-tau check of the estimator

The whole run takes about 10 s; --bootstrap 200 adds about 2 minutes.

Two frames meet in every pair row and are never mixed silently:
  * Tencent CN public snapshot (patch 16.19): `sourceRank`, `sourceTier`, `appearanceRate`.
  * ARAMGG client uploads (WORLD, >= 255 games, patch mostly 16.18): `wins`, `games`, `winRate`.
A "lift" here is a pair's win rate minus its champion's games-weighted rate over the champion's
OTHER measured pairs, in percentage points (the engine's leave-one-out lift, src/lib/score/lift.ts,
with games as the weight and one baseline per champion instead of per rarity set).
"""

from __future__ import annotations

import argparse
import json
import math
import random
import statistics as st
import sys
import time
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
TAU_ASSUMED = 2.0  # src/lib/score/config.ts
THIN_SE = 1.5  # src/lib/score/grade.ts THIN_OWN_SE
TIERS = (1, 2, 3, 4)


def band_of(x: float) -> str:
    """src/lib/score/grade.ts bandOf: the letter a lift in pp would land on."""
    if x >= 3.5:
        return "S"
    if x >= 1.5:
        return "A"
    if x > -1.5:
        return "B"
    if x > -3.5:
        return "C"
    return "D"


def ranks(values: list[float]) -> list[float]:
    order = sorted(range(len(values)), key=lambda i: values[i])
    out, i = [0.0] * len(values), 0
    while i < len(order):
        j = i
        while j + 1 < len(order) and values[order[j + 1]] == values[order[i]]:
            j += 1
        for k in range(i, j + 1):
            out[order[k]] = (i + j) / 2 + 1
        i = j + 1
    return out


def spearman(x: list[float], y: list[float]) -> float:
    rx, ry = ranks(x), ranks(y)
    mx, my = st.mean(rx), st.mean(ry)
    num = sum((a - mx) * (b - my) for a, b in zip(rx, ry))
    den = (sum((a - mx) ** 2 for a in rx) * sum((b - my) ** 2 for b in ry)) ** 0.5
    return num / den if den else float("nan")


def section(title: str) -> None:
    print(f"\n=== {title} ===")


# ── data ────────────────────────────────────────────────────────────────────


def load_rows(feeds: Path) -> tuple[list[dict], list[dict], dict]:
    build = json.loads((feeds / "champion-build-feed.json").read_text())
    champs = build["champions"]
    rows: list[dict] = []
    missing: list[dict] = []
    for slug, c in champs.items():
        measured = [r for r in c["augments"] if r.get("winRate") is not None and r.get("games")]
        total_w = sum(r["wins"] for r in measured)
        total_n = sum(r["games"] for r in measured)
        top = max(r["sourceRank"] for r in c["augments"])
        for r in c["augments"]:
            common = {
                "champ": slug, "aug": r["sourceSlug"], "aid": r.get("augmentId"), "name": r["name"],
                "tier": r["sourceTier"], "rank": r["sourceRank"], "rdec": min(9, int((r["sourceRank"] - 1) / top * 10)),
                "app": r["appearanceRate"], "rarity": r["rarity"],
            }
            if r.get("winRate") is None or not r.get("games"):
                missing.append({**common, "base": 100 * total_w / total_n})
                continue
            n, w = r["games"], r["wins"]
            p = w / n
            base = (total_w - w) / (total_n - n)
            rows.append({**common, "n": n, "w": w, "p": p, "y": 100 * p, "base": 100 * base,
                         "v": 1e4 * max(p * (1 - p), 0.02) / n, "lift": 100 * (p - base)})
    for r in rows:
        r["se"] = math.sqrt(r["v"])
    return rows, missing, champs


# ── weighted additive fit, tau by Paule-Mandel ──────────────────────────────


def design(rows: list[dict], keys: list[str]) -> tuple[list[list[int]], list[int], list[dict]]:
    idx, sizes, maps = [], [], []
    for key in keys:
        m: dict = {}
        idx.append([m.setdefault(r[key], len(m)) for r in rows])
        sizes.append(len(m))
        maps.append(m)
    return idx, sizes, maps


def als(y, w, idx, sizes, init=None, tol=1e-4, max_sweeps=300):
    """Weighted least squares y ~ sum_f eff_f[idx_f] by backfitting. Levels without rows keep effect 0."""
    n = len(y)
    eff = [list(e) for e in init] if init else [[0.0] * s for s in sizes]
    pred = [sum(eff[f][idx[f][i]] for f in range(len(sizes))) for i in range(n)]
    for _ in range(max_sweeps):
        delta = 0.0
        for f, s in enumerate(sizes):
            ix, ef = idx[f], eff[f]
            num, den = [0.0] * s, [0.0] * s
            for i in range(n):
                k = ix[i]
                num[k] += w[i] * (y[i] - pred[i] + ef[k])
                den[k] += w[i]
            new = [num[k] / den[k] if den[k] > 0 else 0.0 for k in range(s)]
            for i in range(n):
                k = ix[i]
                pred[i] += new[k] - ef[k]
            delta = max(delta, max(abs(a - b) for a, b in zip(new, ef)))
            eff[f] = new
        if delta < tol:
            break
    return eff, pred


def paule_mandel(rows: list[dict]) -> dict:
    """tau^2 for the champion x augment interaction: the value at which the weighted residual sum of
    squares equals its degrees of freedom, with weights 1/(v + tau^2) and champion + augment main effects."""
    idx, sizes, _ = design(rows, ["champ", "aug"])
    y = [r["y"] for r in rows]
    v = [r["v"] for r in rows]
    dof = len(y) - (sum(sizes) - 1)
    state: dict = {"eff": None}

    def excess(t2: float) -> float:
        w = [1.0 / (a + t2) for a in v]
        eff, pred = als(y, w, idx, sizes, init=state["eff"])
        state["eff"] = eff
        return sum(wi * (yi - pi) ** 2 for wi, yi, pi in zip(w, y, pred)) - dof

    t2 = 0.0
    if excess(0.0) > 0:
        lo, hi = 0.0, 40.0
        for _ in range(14):
            mid = (lo + hi) / 2
            lo, hi = (mid, hi) if excess(mid) > 0 else (lo, mid)
        t2 = (lo + hi) / 2
    eff, pred = als(y, [1.0 / (a + t2) for a in v], idx, sizes, init=state["eff"])
    resid_sd = math.sqrt(sum((a - b) ** 2 for a, b in zip(y, pred)) / len(y))
    return {"tau2": t2, "tau": math.sqrt(t2), "rows": len(y), "dof": dof, "eff": eff, "sizes": sizes, "resid_sd": resid_sd}


def bootstrap_tau(rows: list[dict], reps: int, seed: int) -> list[float]:
    rng = random.Random(seed)
    by_champ: dict[str, list[dict]] = defaultdict(list)
    for r in rows:
        by_champ[r["champ"]].append(r)
    slugs = sorted(by_champ)
    out = []
    for b in range(reps):
        sub = []
        for k, s in enumerate(rng.choice(slugs) for _ in slugs):
            sub.extend({**r, "champ": (s, k)} for r in by_champ[s])
        out.append(paule_mandel(sub)["tau"])
        print(f"   bootstrap {b + 1}/{reps}: tau {out[-1]:.2f}", file=sys.stderr)
    return sorted(out)


def selftest(rows: list[dict], seed: int) -> None:
    """Plant a known tau on the real design (same champions, augments and sampling variances) and recover it."""
    rng = random.Random(seed)
    cs = {c: rng.gauss(0, 2.7) for c in sorted({r["champ"] for r in rows})}
    ag = {a: rng.gauss(0, 2.1) for a in sorted({r["aug"] for r in rows})}
    for tau in (0.0, 1.0, 2.0, 3.0):
        sim = [{**r, "y": 50 + cs[r["champ"]] + ag[r["aug"]] + rng.gauss(0, tau) + rng.gauss(0, math.sqrt(r["v"]))} for r in rows]
        print(f"planted tau {tau:.1f} pp -> estimated {paule_mandel(sim)['tau']:.2f} pp")


# ── main ────────────────────────────────────────────────────────────────────


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("feeds", nargs="?", type=Path, default=ROOT / "data" / "internal")
    parser.add_argument("--changed", type=Path, default=ROOT / "data" / "internal" / "changed-augments.json")
    parser.add_argument("--roster", type=Path, default=ROOT / "public" / "data" / "champions.json", help="production roster, for the champion-tier comparison")
    parser.add_argument("--bootstrap", type=int, default=0, help="champion-cluster bootstrap replicates for tau (slow: ~4 s each)")
    parser.add_argument("--seed", type=int, default=20260930)
    parser.add_argument("--selftest", action="store_true", help="recover a planted tau on the real design, then exit")
    args = parser.parse_args(argv)
    t0 = time.perf_counter()
    rows, missing, champs = load_rows(args.feeds)
    if args.selftest:
        selftest(rows, args.seed)
        return 0
    all_rows = len(rows) + len(missing)
    print(f"pair rows {all_rows} | measured (wins/games) {len(rows)} | not published {len(missing)} ({len(missing) / all_rows:.1%}) | champions {len(champs)}")
    print(f"total games behind the measured rows {sum(r['n'] for r in rows):,} | median games per row {st.median(r['n'] for r in rows):,.0f} | rows with own SE < {THIN_SE} pp (not thin): {sum(1 for r in rows if r['se'] < THIN_SE) / len(rows):.1%}")

    section("0. What a tier is (structure of the published tiers, Tencent CN frame)")
    n_champ = len(champs)
    by_ct = Counter(c["sourceTier"] for c in champs.values())
    running, parts = 0, []
    for t in sorted(by_ct):
        running += by_ct[t]
        parts.append(f"T{t} {by_ct[t]} ({running / n_champ:.1%} cumulative)")
    print("champion tiers:", "; ".join(parts))
    print("Spearman(champion tier, champion win rate) %.3f | (tier, pick rate) %.3f" % (
        spearman([c["sourceTier"] for c in champs.values()], [c["winRate"] for c in champs.values()]),
        spearman([c["sourceTier"] for c in champs.values()], [c["pickRate"] for c in champs.values()])))
    ends: dict[int, list[float]] = defaultdict(list)
    t1_by_champ_tier: dict[int, list[float]] = defaultdict(list)
    monotone = 0
    rho_rank, rho_tier = [], []
    for c in champs.values():
        rs = sorted(c["augments"], key=lambda r: r["sourceRank"])
        last: dict[int, int] = {}
        for r in rs:
            last[r["sourceTier"]] = r["sourceRank"]
        for t in (1, 2, 3):
            ends[t].append(last[t] / len(rs))
        t1_by_champ_tier[c["sourceTier"]].append(last[1] / len(rs))
        monotone += all(a["sourceTier"] <= b["sourceTier"] for a, b in zip(rs, rs[1:]))
        rho_rank.append(spearman([r["sourceRank"] for r in rs], [-r["appearanceRate"] for r in rs]))
        rho_tier.append(spearman([r["sourceTier"] for r in rs], [-r["appearanceRate"] for r in rs]))
    print("pair tiers: monotone in rank for %d of %d champions | end at this share of the champion's own ranking (mean +/- sd): " % (monotone, n_champ)
          + ", ".join(f"T{t} {st.mean(v):.3f} +/- {st.pstdev(v):.3f}" for t, v in sorted(ends.items())))
    print("share of the ranking that tier 1 covers, by the champion's own tier: " + ", ".join(f"T{t} {st.mean(v):.3f} (n={len(v)})" for t, v in sorted(t1_by_champ_tier.items())))
    print("within-champion Spearman with Tencent appearance rate: rank %.3f | tier %.3f" % (st.mean(rho_rank), st.mean(rho_tier)))
    print("pair tier sizes:", dict(sorted(Counter(r["tier"] for r in rows + missing).items())))
    tiers_of: dict[str, list[int]] = defaultdict(list)
    for r in rows + missing:
        tiers_of[r["aug"]].append(r["tier"])
    print(f"an augment's pair tier across champions: constant for {sum(1 for v in tiers_of.values() if len(set(v)) == 1)} of {len(tiers_of)} augments | mean sd {st.mean(st.pstdev(v) for v in tiers_of.values()):.2f} tiers")
    if args.roster.exists():
        catalog = {c["slug"]: c for c in json.loads(args.roster.read_text())["champions"]}
        cross = Counter((c["sourceTier"], catalog[s]["tier"]) for s, c in champs.items() if s in catalog)
        agree = sum(v for (t, label), v in cross.items() if {1: "S+", 2: "S", 3: "A", 4: "B", 5: "C"}[t] == label)
        print(f"catalog tier (public/data/champions.json, arammayhem.com) vs ARAMGG champion tier: {agree} of {sum(cross.values())} champions agree when 1-5 = S+, S, A, B, C; crosstab {dict(sorted(cross.items()))}")

    section("A. What a tier means in points of win rate (lift over the champion's own baseline, client-upload frame)")
    tier_mean: dict[int, float] = {}
    print("tier |   rows | mean lift | games-wtd | sd of lift | mean SE | true spread inside tier | mean appearance % | rows with no win rate")
    unpub = Counter(r["tier"] for r in missing)
    alltier = Counter(r["tier"] for r in rows) + unpub
    for t in TIERS:
        rs = [r for r in rows if r["tier"] == t]
        lifts = [r["lift"] for r in rs]
        tier_mean[t] = st.mean(lifts)
        wtd = sum(r["lift"] * r["n"] for r in rs) / sum(r["n"] for r in rs)
        var, mse = st.pvariance(lifts), st.mean(r["se"] ** 2 for r in rs)
        print(f"  {t}  | {len(rs):6d} | {tier_mean[t]:+8.2f}  | {wtd:+8.2f}  | {st.pstdev(lifts):8.2f}   | {math.sqrt(mse):5.2f}   | {math.sqrt(max(var - mse, 0)):8.2f}                | {st.mean(r['app'] for r in rs):8.2f}          | {unpub[t]:4d} of {alltier[t]:5d} ({unpub[t] / alltier[t]:.1%})")
    steps = [tier_mean[t + 1] - tier_mean[t] for t in (1, 2, 3)]
    print("gap between neighbouring tiers, pp:", [f"{s:+.2f}" for s in steps], "| overall sd of lift %.2f pp" % st.pstdev([r["lift"] for r in rows]))
    print(f"\nWhich letter would each row's own evidence give? Rows with own SE <= {THIN_SE} pp only; share of the tier's rows:")
    firm = [r for r in rows if r["se"] <= THIN_SE]
    print("tier | rows firm | " + " | ".join(f"{b:>6}" for b in "SABCD"))
    for t in TIERS:
        rs = [r for r in firm if r["tier"] == t]
        c = Counter(band_of(r["lift"]) for r in rs)
        print(f"  {t}  | {len(rs):9d} | " + " | ".join(f"{c[b] / len(rs):6.1%}" for b in "SABCD"))

    section("B. Champion-specific augment effects: the interaction spread tau (weighted two-way additive fit, Paule-Mandel)")
    overall = paule_mandel(rows)
    print(f"all measured rows: {overall['rows']} rows, {overall['sizes'][0]} champions, {overall['sizes'][1]} augments, dof {overall['dof']} -> tau {overall['tau']:.2f} pp   (engine assumes TAU_ASSUMED = {TAU_ASSUMED} pp)")
    for label, pred in (("n >= 2000", lambda r: r["n"] >= 2000), ("700 <= n < 2000", lambda r: 700 <= r["n"] < 2000), ("n < 700", lambda r: r["n"] < 700)):
        sub = [r for r in rows if pred(r)]
        print(f"  {label:16s}: {len(sub):5d} rows -> tau {paule_mandel(sub)['tau']:.2f} pp")
    for rar in ("silver", "gold", "prismatic"):
        sub = [r for r in rows if r["rarity"] == rar]
        print(f"  {rar:16s}: {len(sub):5d} rows -> tau {paule_mandel(sub)['tau']:.2f} pp")
    print(f"residual sd of the champion + augment fit: {overall['resid_sd']:.2f} pp (the identifiability guard in scripts/model/interaction_spread.py is 0.01 pp; the 2026-09-24 legacy rows sat at 3e-14)")
    eff_c, eff_a = overall["eff"]
    print(f"spread of main effects: champion sd {st.pstdev(eff_c):.2f} pp | augment sd {st.pstdev(eff_a):.2f} pp | mean sampling sd of a row {math.sqrt(st.mean(r['v'] for r in rows)):.2f} pp")
    if args.bootstrap:
        boot = bootstrap_tau(rows, args.bootstrap, args.seed)
        lo, hi = boot[int(0.025 * (len(boot) - 1))], boot[int(math.ceil(0.975 * (len(boot) - 1)))]
        print(f"champion-cluster bootstrap ({len(boot)} replicates): tau median {st.median(boot):.2f} | 95% interval {lo:.2f} to {hi:.2f} pp")
    else:
        print("(no bootstrap interval: pass --bootstrap N)")
    print("What tau contains: everything the champion + augment main effects leave over, including patch mix and population differences between rows. It is an upper bound on the true champion-specific interaction.")
    t2 = overall["tau2"]

    section("C. Our evidence against Tencent's own order (within champion)")
    per: dict[str, list[dict]] = defaultdict(list)
    for r in rows:
        per[r["champ"]].append(r)
    for label, pool in (("all measured rows", per), ("rows with own SE <= 1.5 pp", {k: [r for r in v if r["se"] <= THIN_SE] for k, v in per.items()})):
        rr, rt = [], []
        for rs in pool.values():
            if len(rs) > 20:
                rr.append(spearman([r["rank"] for r in rs], [-r["lift"] for r in rs]))
                rt.append(spearman([r["tier"] for r in rs], [-r["lift"] for r in rs]))
        print(f"{label:28s}: Spearman(rank, lift) {st.mean(rr):.3f} | Spearman(tier, lift) {st.mean(rt):.3f} | champions {len(rr)}")
    t34 = [r for r in firm if r["tier"] >= 3]
    t1 = [r for r in firm if r["tier"] == 1]
    gems = [r for r in t34 if r["lift"] >= 3.0]
    traps = [r for r in t1 if r["lift"] <= -1.5]
    print(f"'hidden gems'  tier 3-4 with lift >= +3 pp:  {len(gems)} of {len(t34)} firmly measured tier 3-4 rows ({len(gems) / len(t34):.2%}); of all {sum(1 for r in rows if r['tier'] >= 3)} tier 3-4 measured rows: {len(gems) / sum(1 for r in rows if r['tier'] >= 3):.2%}")
    print(f"'traps'        tier 1 with lift <= -1.5 pp: {len(traps)} of {len(t1)} firmly measured tier 1 rows ({len(traps) / len(t1):.2%})")
    print("gems by augment:", Counter(r["name"] for r in gems).most_common(6))
    print("traps by augment:", Counter(r["name"] for r in traps).most_common(6))
    print("largest gems: ", [(r["champ"], r["name"], f"T{r['tier']} #{r['rank']}", f"n={r['n']}", f"{r['lift']:+.1f}") for r in sorted(gems, key=lambda r: -r["lift"])[:5]])
    print("largest traps:", [(r["champ"], r["name"], f"T{r['tier']} #{r['rank']}", f"n={r['n']}", f"{r['lift']:+.1f}") for r in sorted(traps, key=lambda r: r["lift"])[:5]])
    best = Counter()
    for rs in per.values():
        cands = [r for r in rs if r["se"] <= THIN_SE]
        best[max(cands, key=lambda r: r["lift"])["tier"]] += 1
    print("tier of each champion's strongest firmly measured pair:", dict(sorted(best.items())), "of", sum(best.values()), "champions")

    section("D. Augments whose tier and evidence disagree everywhere (frame or patch drift)")
    changed = set()
    if args.changed.exists():
        for patch, doc in json.loads(args.changed.read_text())["patches"].items():
            changed |= {c["augmentId"] for c in doc.get("changed", [])}
    by_aug: dict[str, list[dict]] = defaultdict(list)
    for r in rows:
        by_aug[r["aug"]].append(r)
    offs = []
    for key, rs in by_aug.items():
        if len(rs) < 20:
            continue
        w = [1 / (r["v"] + t2) for r in rs]
        off = sum(wi * (r["lift"] - tier_mean[r["tier"]]) for wi, r in zip(w, rs)) / sum(w)
        offs.append((off, math.sqrt(1 / sum(w)), rs[0]["name"], rs[0]["aid"], len(rs)))
    offs.sort(key=lambda o: -abs(o[0]))
    print(f"augments with >= 20 measured champions: {len(offs)} | sd of an augment's mean offset from its tiers' expectation {st.pstdev([o[0] for o in offs]):.2f} pp | changed in the latest patch (data/internal/changed-augments.json): {len(changed)}")
    print("largest offsets (pp, +/- se, champions, changed this patch?):")
    for off, se, name, aid, n in offs[:8]:
        print(f"   {name:28s} {off:+.2f} +/- {se:.2f} | {n} champions | {'CHANGED' if aid in changed else '-'}")
    big = [o for o in offs if abs(o[0]) >= 2.0]
    print(f"offsets of 2 pp or more: {len(big)} augments, {sum(1 for o in big if o[3] in changed)} of them changed this patch (changed augments among all {len(offs)}: {sum(1 for o in offs if o[3] in changed)})")

    section("E. What the tier adds beyond champion + augment (5-fold cross-validation over measured rows)")
    factor_cols: dict[str, list[int]] = {}
    factor_size: dict[str, int] = {}
    factor_map: dict[str, dict] = {}  # level -> index, in order of first appearance (never assume sorted)
    for key in ("champ", "aug", "tier", "rdec"):
        cols, sizes_k, maps_k = design(rows, [key])
        factor_cols[key], factor_size[key], factor_map[key] = cols[0], sizes_k[0], maps_k[0]
    models = {
        "M0 champion only": ["champ"],
        "M1 champion + augment": ["champ", "aug"],
        "M2 champion + tier": ["champ", "tier"],
        "M3 champion + augment + tier": ["champ", "aug", "tier"],
        "M4 M3 + rank decile in champion": ["champ", "aug", "tier", "rdec"],
    }
    rng = random.Random(args.seed)
    order = list(range(len(rows)))
    rng.shuffle(order)
    fold = [0] * len(rows)
    for pos, i in enumerate(order):
        fold[i] = pos % 5
    y = [r["y"] for r in rows]
    w_all = [1.0 / (r["v"] + t2) for r in rows]
    buckets = (("n >= 2000", lambda r: r["n"] >= 2000), ("700-2000", lambda r: 700 <= r["n"] < 2000), ("n < 700", lambda r: r["n"] < 700))
    print("held-out model error in pp = sqrt(mean squared miss - mean sampling variance); lower is better")
    print(f"{'model':34s} | " + " | ".join(f"{b[0]:>10}" for b in buckets) + " | held-out rows")
    heldout: dict[str, list[float]] = {}
    model_err: dict[tuple[str, str], float] = {}
    for name, keys in models.items():
        miss = [0.0] * len(rows)
        for f in range(5):
            train = [i for i in range(len(rows)) if fold[i] != f]
            test = [i for i in range(len(rows)) if fold[i] == f]
            eff, _ = als([y[i] for i in train], [w_all[i] for i in train], [[factor_cols[k][i] for i in train] for k in keys], [factor_size[k] for k in keys], tol=1e-4, max_sweeps=200)
            for i in test:
                miss[i] = y[i] - sum(eff[j][factor_cols[k][i]] for j, k in enumerate(keys))
        heldout[name] = miss
        cells = []
        for label, pred in buckets:
            sel = [i for i, r in enumerate(rows) if pred(r)]
            mse = st.mean(miss[i] ** 2 for i in sel)
            noise = st.mean(rows[i]["v"] for i in sel)
            model_err[(name, label)] = math.sqrt(max(mse - noise, 0))
            cells.append(f"{model_err[(name, label)]:7.2f} pp")
        print(f"{name:34s} | " + " | ".join(f"{c:>10}" for c in cells) + f" | {len(rows)}")
    m1, m3 = "M1 champion + augment", "M3 champion + augment + tier"
    print("share of the pair-specific variance left by M1 that the tier removes (M3 vs M1): " + ", ".join(f"{label} {1 - (model_err[(m3, label)] / model_err[(m1, label)]) ** 2:.0%}" for label, _ in buckets))

    section("F. The rows ARAMGG does not publish a win rate for")
    share = {s: sum(1 for r in missing if r["champ"] == s) / len(champs[s]["augments"]) for s in champs}
    pick = [champs[s]["pickRate"] for s in champs]
    print("champions with >= 25% of their rows unpublished:", sum(1 for v in share.values() if v >= 0.25), "| >= 10%:", sum(1 for v in share.values() if v >= 0.10), "| none:", sum(1 for v in share.values() if v == 0))
    print("worst:", [(s, f"{v:.0%}") for s, v in sorted(share.items(), key=lambda kv: -kv[1])[:6]])
    print("Spearman(champion pick rate, share of its rows unpublished): %.3f" % spearman(pick, [share[s] for s in champs]))
    print("unpublished rows by tier:", dict(sorted(unpub.items())), "| by rarity:", dict(Counter(r["rarity"] for r in missing)))
    eff, _ = als(y, w_all, [factor_cols[k] for k in models[m3]], [factor_size[k] for k in models[m3]], tol=1e-4, max_sweeps=200)
    tier_eff = {t: eff[2][factor_map["tier"][t]] for t in TIERS}
    print("M3 tier effects given champion and augment, pp relative to tier 1: " + ", ".join(f"T{t} {tier_eff[t] - tier_eff[1]:+.2f}" for t in TIERS))
    champ_map, aug_map = factor_map["champ"], factor_map["aug"]
    guessed, no_aug = defaultdict(list), 0
    for r in missing:
        ci, ai = champ_map.get(r["champ"]), aug_map.get(r["aug"])
        if ci is None:
            continue
        no_aug += ai is None
        pred = eff[0][ci] + (eff[1][ai] if ai is not None else 0.0) + tier_eff[r["tier"]]
        guessed[r["tier"]].append(pred - r["base"])
    print("prior (M3) lift for the unpublished rows, by tier (mean): " + ", ".join(f"T{t} {st.mean(v):+.2f} pp (n={len(v)})" for t, v in sorted(guessed.items())) + f" | rows whose augment has no measured row anywhere: {no_aug}")
    print("   compare measured rows of the same tiers: " + ", ".join(f"T{t} {tier_mean[t]:+.2f} pp" for t in TIERS))
    print(f"\ndone in {time.perf_counter() - t0:.0f} s")
    return 0


if __name__ == "__main__":
    sys.exit(main())
