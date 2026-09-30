#!/usr/bin/env python3
"""One-shot ARAMGG tier and provenance probe. At most 20 credits; stdlib only; run in Actions.

What it answers (docs/research/2026-09-30-aramgg-real-data-findings.md, section 8; the tiers report):
  * What ARAMGG's `tier`, `rank` and `total` are on the global augment list, the champion list and
    the champion+augment rows, and what else those payloads carry that the lane throws away
    (`stages`, `topChampions`, `augmentTrios`, `builds`).
  * Where the champion+augment win-rate triplet comes from: `winRateSource`, `winRateRegion`,
    `winRateGamePatch`, `winRateDate` on every row of eight champions.
  * Whether the raw 1-credit rows equal the expanded 2-credit rows and the staged feed
    (branch test/aramgg-full-proof-20260929), and which keys a raw row really has.

Cost: config.json 0 (keyless), HEAD 0, augments.json 1, champions.json 1, one raw champion file 1, eight
expanded champion files 16 = 19. A hard budget of 20 is enforced locally. The key is read from
ARAMGG_DATA_API_KEY, sent only as a Bearer header, never printed, and redirects are refused so it is never
replayed to another URL. Only aggregates go to the log; raw payloads go to probe-out/ (uploaded as a private
artifact).

    python3 docs/research/aramgg-real-data/probe_tiers_expanded.py            # the live probe
    python3 docs/research/aramgg-real-data/probe_tiers_expanded.py --selftest # no network, synthetic payloads
"""

from __future__ import annotations

import json
import os
import statistics as st
import subprocess
import sys
import time
import urllib.error
import urllib.request
from collections import Counter, defaultdict
from pathlib import Path

BASE = "https://data.dtodo.cn/api/v1/en"
STAGED_REF = "origin/test/aramgg-full-proof-20260929"
EXPECTED_VERSION = "16.19.1"
BUDGET = 20
OUT = Path("probe-out")
# deterministic: Aatrox, the champion with the most rows (Udyr) and the fewest (Viktor), the two highest and the two
# lowest total pair games (Brand, Miss Fortune / Evelynn, Ivern) and one support-tagged marksman (Ashe)
SAMPLE = [("aatrox", "266"), ("udyr", "77"), ("viktor", "112"), ("brand", "63"), ("missfortune", "21"),
          ("evelynn", "28"), ("ivern", "427"), ("ashe", "22")]
CREDIT_HEADERS = ("x-credits-cost", "x-credits-used-today", "x-credits-daily", "x-credits-remaining")


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):  # the key must never follow a redirect
        return None


_open = urllib.request.build_opener(_NoRedirect).open


class Client:
    def __init__(self, key: str, budget: int = BUDGET, sleep=time.sleep):
        self.key, self.budget, self.spent, self.sleep = key, budget, 0, sleep
        self.credits: dict[str, str] = {}
        self.calls: list[dict] = []

    def request(self, path: str, cost: int, *, method: str = "GET", auth: bool = True):
        if self.spent + cost > self.budget:
            raise SystemExit(f"stop: {path} would exceed the {self.budget}-credit budget")
        headers = {"Accept": "application/json", "User-Agent": "wasfun.lol tier probe (+https://wasfun.lol)"}
        if auth:
            headers["Authorization"] = "Bearer " + self.key
        last = ""
        for attempt in range(1, 4):
            req = urllib.request.Request(BASE + path, headers=headers, method=method)
            try:
                with _open(req, timeout=30) as resp:
                    body = resp.read()
                    seen = {h: resp.headers.get(h) for h in CREDIT_HEADERS if resp.headers.get(h) is not None}
            except urllib.error.HTTPError as exc:
                if exc.code in (401, 403):
                    raise SystemExit(f"stop: the key was rejected (HTTP {exc.code}) on {path}") from None
                if exc.code == 429:
                    remaining = exc.headers.get("x-credits-remaining") if exc.headers else None
                    if remaining == "0":
                        raise SystemExit("stop: no credits left today") from None
                    last = "429"
                    self.sleep(61)
                    continue
                if exc.code >= 500:
                    last = str(exc.code)
                    self.sleep(2 ** attempt)
                    continue
                raise SystemExit(f"stop: HTTP {exc.code} on {path}") from None
            except (urllib.error.URLError, TimeoutError, OSError) as exc:
                last = type(exc).__name__
                self.sleep(2 ** attempt)
                continue
            if method == "GET":
                self.spent += cost
            self.credits.update(seen)
            self.calls.append({"path": path, "method": method, "cost": cost if method == "GET" else 0, "credits": dict(seen)})
            return json.loads(body.decode("utf-8")) if method == "GET" and body else None
        raise SystemExit(f"stop: {path} failed after 3 attempts ({last})")


# ── pure helpers (exercised by --selftest) ───────────────────────────────────────────────────────────────────────
def keyset(rows) -> dict:
    """How often each key appears across a list of dicts."""
    counts = Counter()
    for row in rows:
        if isinstance(row, dict):
            counts.update(row.keys())
    return dict(sorted(counts.items()))


def ranks(values):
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


def spearman(x, y):
    if len(x) < 3:
        return None
    rx, ry = ranks(x), ranks(y)
    mx, my = st.mean(rx), st.mean(ry)
    num = sum((a - mx) * (b - my) for a, b in zip(rx, ry))
    den = (sum((a - mx) ** 2 for a in rx) * sum((b - my) ** 2 for b in ry)) ** 0.5
    return round(num / den, 3) if den else None


def _num(value):
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def summarize_augments(payload: dict, staged_global: dict) -> dict:
    data = payload["data"]
    stats = [r.get("stats") or {} for r in data]
    live = [r for r in data if r.get("statsAvailable")]
    stages = [s for r in data for s in (r.get("stages") or [])]
    tops = [t for r in data for t in (r.get("topChampions") or [])]
    tiers = [(_num(r["stats"].get("tier")), _num(r["stats"].get("winRate"))) for r in live if r.get("stats")]
    tiers = [(t, w) for t, w in tiers if t is not None and w is not None]
    matched = differ = 0
    for r in live:
        row = staged_global.get(str(r["id"]))
        if row and r["stats"].get("winRate") is not None:
            same = abs(r["stats"]["winRate"] * 100 - row["winRate"]) < 0.006 and abs(r["stats"]["pickRate"] * 100 - row["pickRate"]) < 0.006
            matched += same
            differ += not same
    return {
        "meta": {k: payload["meta"].get(k) for k in ("dataVersion", "gamePatch", "total", "resource")},
        "rows": len(data), "statsAvailable": len(live),
        "rowKeys": keyset(data), "statsKeys": keyset(stats),
        "globalTier": dict(sorted(Counter(s.get("tier") for s in stats).items(), key=lambda kv: str(kv[0]))),
        "globalTierMeanWinRate": {t: round(st.mean(w for tt, w in tiers if tt == t) * 100, 2) for t in sorted({t for t, _ in tiers})},
        "spearman(globalTier, globalWinRate)": spearman([t for t, _ in tiers], [w for _, w in tiers]),
        "provenance": {
            "source/region/gamePatch/date (rows with a winRate)": {str(k): v for k, v in Counter((s.get("source"), s.get("region"), s.get("gamePatch"), s.get("date")) for s in stats if s.get("winRate") is not None).most_common(6)},
            "winRateSource/Region/Patch/Date/MinGames": {str(k): v for k, v in Counter((s.get("winRateSource"), s.get("winRateRegion"), s.get("winRateGamePatch"), s.get("winRateDate"), s.get("winRateMinimumGames")) for s in stats if s.get("winRate") is not None).most_common(6)},
        },
        "stages": {"perAugment": dict(sorted(Counter(len(r.get("stages") or []) for r in data).items())), "keys": keyset(stages),
                   "stageValues": dict(sorted(Counter(s.get("stage") for s in stages).items(), key=lambda kv: str(kv[0]))),
                   "sample": next(({"augment": r["name"], "stages": r["stages"][:4]} for r in live if r.get("stages")), None)},
        "topChampions": {"perAugment": dict(sorted(Counter(len(r.get("topChampions") or []) for r in data).items())), "keys": keyset(tops),
                         "statsKeys": keyset([t.get("stats") or {} for t in tops]),
                         "sample": next(({"augment": r["name"], "top": [{"id": t.get("id"), "rank": t.get("rank"), "stats": t.get("stats")} for t in r["topChampions"][:3]]} for r in live if r.get("topChampions")), None)},
        "vsStagedGlobal(winRate,pickRate equal)": {"same": matched, "different": differ},
    }


def summarize_champions(payload: dict, staged_champions: dict) -> dict:
    data = payload["data"]
    stats = [r.get("stats") or {} for r in data]
    ranked = [r for r in data if r.get("stats") and r["stats"].get("winRate") is not None]
    by_id = {c["sourceSlug"]: c for c in staged_champions.values()}
    same_tier = same_wr = 0
    for r in ranked:
        c = by_id.get(str(r["id"]))
        if c:
            same_tier += int(_num(r["stats"].get("tier")) == _num(c.get("sourceTier")))
            same_wr += int(abs(r["stats"]["winRate"] * 100 - c["winRate"]) < 0.006)
    return {"meta": {k: payload["meta"].get(k) for k in ("dataVersion", "total")}, "rows": len(data), "ranked": len(ranked),
            "rowKeys": keyset(data), "statsKeys": keyset(stats),
            "tier": dict(sorted(Counter(s.get("tier") for s in stats).items(), key=lambda kv: str(kv[0]))),
            "vsStaged": {"sameTier": same_tier, "sameWinRate": same_wr, "compared": len([r for r in ranked if str(r["id"]) in by_id])}}


def summarize_raw(payload, cid: str, staged: dict) -> dict:
    tup = next((r for r in payload if isinstance(r, list) and str(r[0]) == cid), None)
    if tup is None:
        return {"error": "tuple not found"}
    stats = json.loads(tup[1])
    aug = stats.get("augments", {})
    rows = list(aug.values())
    want = {r["sourceSlug"]: r for r in staged["augments"]}
    same = differ = missing = 0
    for aid, row in aug.items():
        s = want.get(str(aid))
        if not s:
            missing += 1
            continue
        pair = (_num(row.get("num_win_games")), _num(row.get("num_games")), _num(row.get("rank")), _num(row.get("tier")))
        ref = (s.get("wins"), s.get("games"), s.get("sourceRank"), s.get("sourceTier"))
        pick_ok = row.get("pick_rate") is None or abs(_num(row["pick_rate"]) * 100 - s["appearanceRate"]) < 0.006
        if pair == ref and pick_ok:
            same += 1
        elif s.get("winRate") is None and pair[0] is None and pair[2:] == ref[2:] and pick_ok:
            same += 1
        else:
            differ += 1
    return {"tupleLength": len(tup), "tupleTail(version,date)": tup[2:], "statsJsonKeys": sorted(stats.keys()),
            "sourceRegion": {k: stats.get(k) for k in ("source", "region") if k in stats}, "rows": len(rows),
            "rowKeyCounts": keyset(rows), "valueTypes": dict(Counter(type(row.get("win_rate")).__name__ for row in rows)),
            "vsStagedFeed": {"same": same, "different": differ, "notInFeed": missing, "feedRows": len(staged["augments"])}}


def summarize_expanded(payload: dict, staged: dict) -> dict:
    data = payload["data"]
    aug = data.get("augments") or []
    want = {r["sourceSlug"]: r for r in staged["augments"]}
    same = differ = only_expanded = 0
    diffs: list = []
    for r in aug:
        s = r.get("stats") or {}
        ref = want.get(str(r["id"]))
        if not ref:
            only_expanded += 1
            continue
        got = (s.get("wins"), s.get("games"), None if s.get("winRate") is None else round(s["winRate"] * 100, 2),
               None if s.get("pickRate") is None else round(s["pickRate"] * 100, 2), s.get("rank"), _num(s.get("tier")))
        exp = (ref.get("wins"), ref.get("games"), None if ref.get("winRate") is None else round(ref["winRate"], 2),
               round(ref["appearanceRate"], 2), ref.get("sourceRank"), _num(ref.get("sourceTier")))
        ok = all((a == b) or (isinstance(a, float) and isinstance(b, float) and abs(a - b) < 0.011) for a, b in zip(got, exp))
        same += ok
        if not ok:
            differ += 1
            if len(diffs) < 3:
                diffs.append({"augment": r["id"], "expanded": got, "stagedRaw": exp})
    measured = [r["stats"] for r in aug if (r.get("stats") or {}).get("winRate") is not None]
    trios = data.get("augmentTrios") or []
    builds = data.get("builds") or []
    ch = data.get("champion") or {}
    return {"dataKeys": sorted(data.keys()), "championKeys": sorted(ch.keys()), "championStats": ch.get("stats"),
            "augmentRows": len(aug), "stagedRows": len(staged["augments"]), "onlyInExpanded": only_expanded,
            "rowStatsKeys": keyset([r.get("stats") or {} for r in aug]),
            "totals": dict(Counter((r.get("stats") or {}).get("total") for r in aug)),
            "measured": len(measured), "nullWinRate": len(aug) - len(measured),
            "winRateProvenance": {str(k): v for k, v in Counter((s.get("winRateSource"), s.get("winRateRegion"), s.get("winRateGamePatch"), s.get("winRateDate"), s.get("winRateMinimumGames")) for s in measured).most_common(6)},
            "tencentFields(source,region,gamePatch,date)": {str(k): v for k, v in Counter((r["stats"].get("source"), r["stats"].get("region"), r["stats"].get("gamePatch"), r["stats"].get("date")) for r in aug if r.get("stats")).most_common(4)},
            "minGames": min((s["games"] for s in measured), default=None),
            "vsStagedRaw": {"same": same, "different": differ, "examples": diffs},
            "trios": {"count": len(trios), "keys": keyset(trios), "sample": trios[:2]},
            "builds": {"count": len(builds), "keys": keyset(builds)}, "itemsType": type(data.get("items")).__name__}


def staged_feed(path: str) -> dict:
    out = subprocess.run(["git", "show", f"{STAGED_REF}:{path}"], capture_output=True, check=True).stdout
    return json.loads(out)


def emit(title: str, value) -> None:
    print(f"\n=== {title} ===")
    print(json.dumps(value, ensure_ascii=False, default=str, separators=(",", ":"))[:12000])


def run(client: Client, build: dict, stats_feed: dict, out: Path) -> dict:
    out.mkdir(exist_ok=True)
    champs = build["champions"]
    glob = {r["sourceSlug"]: r for r in stats_feed["rows"]}
    report: dict = {}

    def save(name, obj):
        (out / name).write_text(json.dumps(obj, ensure_ascii=False), encoding="utf-8")

    aug = client.request("/augments.json", 1)
    save("augments.json", aug)
    report["augments.json"] = summarize_augments(aug, glob)
    emit("augments.json (1 credit)", report["augments.json"])

    cl = client.request("/champions.json", 1)
    save("champions.json", cl)
    report["champions.json"] = summarize_champions(cl, champs)
    emit("champions.json (1 credit)", report["champions.json"])

    raw = client.request("/data/champion-augments/266.json", 1)
    save("raw-266.json", raw)
    report["raw-266"] = summarize_raw(raw, "266", champs["aatrox"])
    emit("raw data/champion-augments/266.json (1 credit)", report["raw-266"])

    for slug, cid in SAMPLE:
        exp = client.request(f"/champions/{cid}.json", 2)
        save(f"expanded-{cid}.json", exp)
        report[f"expanded-{slug}"] = summarize_expanded(exp, champs[slug])
        emit(f"expanded champions/{cid}.json {slug} (2 credits)", report[f"expanded-{slug}"])
    report["credits"] = {"localSpent": client.spent, "lastProviderHeaders": client.credits}
    emit("credits", report["credits"])
    save("summary.json", report)
    return report


def main() -> int:
    if "--selftest" in sys.argv:
        return selftest()
    key = os.environ.get("ARAMGG_DATA_API_KEY", "").strip()
    if not key:
        print("stop: ARAMGG_DATA_API_KEY is not set")
        return 2
    client = Client(key)
    with _open(urllib.request.Request(BASE + "/config.json", headers={"Accept": "application/json"}), timeout=30) as resp:
        cfg = json.loads(resp.read().decode("utf-8"))
    print("release:", {k: cfg.get(k) for k in ("dataVersion", "gamePatch", "apiRelease", "publishedAt")})
    if cfg.get("dataVersion") != EXPECTED_VERSION:
        print(f"stop: the release is {cfg.get('dataVersion')}, not {EXPECTED_VERSION}; the staged feed no longer matches, nothing spent")
        return 0
    client.request("/augments.json", 0, method="HEAD")  # documented: keyed, free; proves the key before any spend
    print("HEAD ok (0 credits). credit headers on a HEAD:", client.credits or "none")
    build = staged_feed("data/internal/champion-build-feed.json")
    stats_feed = staged_feed("data/internal/augment-stats-feed.json")
    run(client, build, stats_feed, OUT)
    return 0


# ── self-test: synthetic payloads built from the staged feed, no network ─────────────────────────────────────────
def selftest() -> int:
    build = staged_feed("data/internal/champion-build-feed.json")
    stats_feed = staged_feed("data/internal/augment-stats-feed.json")
    champs, glob = build["champions"], {r["sourceSlug"]: r for r in stats_feed["rows"]}

    def expanded(slug):
        rows = []
        for i, r in enumerate(champs[slug]["augments"]):
            measured = r.get("winRate") is not None
            rows.append({"id": int(r["sourceSlug"]), "name": r["name"], "stats": {
                "tier": r["sourceTier"], "wins": r.get("wins"), "games": r.get("games"),
                "winRate": None if not measured else round(r["winRate"] / 100, 4), "pickRate": round(r["appearanceRate"] / 100, 4),
                "source": "tencent", "region": "CN", "gamePatch": "16.19", "date": "2026-09-26", "rank": r["sourceRank"], "total": len(champs[slug]["augments"]),
                **({"winRateSource": "aramgg-client-upload", "winRateRegion": "WORLD", "winRateMinimumGames": 255, "winRateGamePatch": "16.18", "winRateDate": "2026-09-21"} if measured else {})}})
        rows[0]["stats"]["wins"] = (rows[0]["stats"]["wins"] or 0) + 1  # one planted difference
        return {"meta": {"dataVersion": "16.19.1"}, "data": {"champion": {"id": 266, "stats": {"tier": 3}}, "augments": rows, "augmentTrios": [{"id": 1, "stats": {"games": 200}}], "builds": [{"label": "x"}], "items": []}}

    class Fake(Client):
        def request(self, path, cost, **kw):
            self.spent += cost
            self.calls.append({"path": path})
            if path == "/augments.json":
                return {"meta": {"dataVersion": "16.19.1", "total": len(glob)}, "data": [{"id": int(k), "name": v["name"], "statsAvailable": True, "stages": [{"stage": 1, "tier": 2}], "topChampions": [{"id": 1, "rank": 1, "stats": {"tier": 1}}],
                        "stats": {"tier": 2, "winRate": round(v["winRate"] / 100, 4), "pickRate": round(v["pickRate"] / 100, 4), "source": "tencent", "region": "CN", "gamePatch": "16.19", "date": "2026-09-26"}} for k, v in glob.items()]}
            if path == "/champions.json":
                return {"meta": {"dataVersion": "16.19.1", "total": len(champs)}, "data": [{"id": int(c["sourceSlug"]), "stats": {"tier": c["sourceTier"], "winRate": round(c["winRate"] / 100, 4)}} for c in champs.values()]}
            if path.startswith("/data/champion-augments/"):
                a = champs["aatrox"]["augments"]
                return [["266", json.dumps({"source": "tencent", "region": "CN", "augments": {r["sourceSlug"]: {
                    "rank": str(r["sourceRank"]), "tier": str(r["sourceTier"]), "pick_rate": str(round(r["appearanceRate"] / 100, 4)),
                    "win_rate": None if r.get("winRate") is None else str(round(r["winRate"] / 100, 4)),
                    "num_games": None if r.get("games") is None else str(r["games"]), "num_win_games": None if r.get("wins") is None else str(r["wins"])} for r in a}}), "16.19", "2026-09-26"]]
            slug = next(s for s, c in SAMPLE_BY_ID.items() if f"/{c}.json" in path)
            return expanded(slug)

    SAMPLE_BY_ID = {s: c for s, c in SAMPLE}
    out = Path(os.environ.get("TMPDIR", "/tmp")) / "aramgg-probe-selftest"
    report = run(Fake("x"), build, stats_feed, out)
    assert report["credits"]["localSpent"] == 19, report["credits"]
    assert report["raw-266"]["vsStagedFeed"]["different"] == 0, report["raw-266"]["vsStagedFeed"]
    assert report["expanded-aatrox"]["vsStagedRaw"]["different"] == 1, report["expanded-aatrox"]["vsStagedRaw"]  # the planted one
    assert report["expanded-aatrox"]["winRateProvenance"], "provenance tally is empty"
    assert report["augments.json"]["vsStagedGlobal(winRate,pickRate equal)"]["different"] == 0
    assert report["champions.json"]["vsStaged"]["sameTier"] == 173
    print("\nselftest ok")
    return 0


if __name__ == "__main__":
    sys.exit(main())
