"""Negative controls for scripts/verify_aramgg_present.py on the clean Model C branch: tampered inputs and two
superseded compilers, each of which the verifier must FAIL on at least the checks named beside it. A tamper copies the
fresh compile at HEAD (or the candidate, or the catalog), changes one thing, re-serializes with the compiler's own
dumps() so every other byte stays the same, and runs the verifier with the real gates record. A compiler control
checks out an earlier compiler in a temporary worktree, compiles the candidate there with main's catalog and roster,
copies this verifier and the candidate pin into it and runs it over that compiler's own artifacts: 88cfb95 (the first
data-ready review's measured-only compiler, which drops a listed row whose WR is not published), then run side by side
with HEAD's on two-champion mutants, recording per case what the first champion gets (counts only); and 1aba1fc (this
branch's compiler before the tier fix, which ordered a column by rank alone: on this candidate its artifacts are
HEAD's, and only ranks that contradict the tiers tell the two apart).

The full verdicts name rows and their evidence states, so they stay in OUT_DIR (off the repository, with their
sha256 in the summary); the summary and each control's tamper.json hold check numbers and statuses only. The
worktree, the tampered copies and the mutant feeds (paid-derived) are removed after.

    python negctl.py OUT_DIR GATES_JSON SUMMARY_JSON
"""
import copy, hashlib, importlib.util, json, shutil, subprocess, sys, tempfile
from pathlib import Path

W = Path("/Users/jason/Desktop/mayhem-oracle-worktrees/wasfun-aramgg-model-c")
PY = "/private/tmp/claude-501/-Users-jason/86561ef0-14b5-4770-889d-0c3cddc3e3e0/scratchpad/venv311/bin/python"
PY39 = "/Library/Developer/CommandLineTools/usr/bin/python3"
PRESERVED = Path.home() / "wasfun-preservation"
REF = PRESERVED / "aramgg-data-ready-2026-10-04" / "reference"
CAND = PRESERVED / "aramgg-data-ready-2026-10-04" / "candidate-r3"
RUN1 = PRESERVED / "aramgg-model-c-clean" / "artifacts"  # the compile at HEAD over main's catalog and roster
BUNDLE = "docs/reviews/2026-10-05-aramgg-model-c-clean/"
V1 = "88cfb954ba4d173db80f08f3ef311f91e3fb0e0c"
PRE_TIER = "1aba1fcaffd5759d4aa1a25b7dcd7b7ba1eb2523"
COMPILERS = {V1: "the first data-ready review's compiler (measured-only: a listed row whose champion WR is not published "
                 "is left off the board)",
             PRE_TIER: "this branch's compiler before the tier fix (rank alone orders a column, so ranks that contradict "
                       "the tiers put a weaker tier first)"}
SANDBOX = "(version 1)(allow default)(deny network*)"
FREE, EVIDENCE, REPORT = "champion-augment-grades.json", "champion-augment-evidence.json", "presentation-report.json"
RARITIES = ("prismatic", "gold", "silver")
NUMBERS = ("winRate", "wins", "games", "patch", "population")
out, gates, summary_path = Path(sys.argv[1]), Path(sys.argv[2]).resolve(), Path(sys.argv[3])
git = lambda *a, cwd=W: subprocess.run(["/usr/bin/git", "-C", str(cwd), *a], capture_output=True, text=True, check=True).stdout
HEAD = git("rev-parse", "HEAD").strip()
spec = importlib.util.spec_from_file_location("present", W / "scripts" / "aramgg_present.py")
present = importlib.util.module_from_spec(spec)
spec.loader.exec_module(present)
sha = lambda p: hashlib.sha256(Path(p).read_bytes()).hexdigest()
CATALOG, ROSTER = W / "public" / "data" / "augments.json", W / "public" / "data" / "champions.json"
# the catalog and roster production serves: origin/main's, read from git (the checks 23 and 29 compare them with HEAD's)
CURRENT = out / "current"
CURRENT.mkdir(parents=True, exist_ok=True)
for name in ("augments", "champions"):
    (CURRENT / f"{name}.json").write_text(git("show", f"origin/main:public/data/{name}.json"))


def load(path: Path) -> dict:
    raw = path.read_bytes()
    doc = json.loads(raw)
    assert present.dumps(doc, "champions") == raw, f"{path.name} does not re-serialize to its own bytes"
    return doc


def save(path: Path, doc: dict) -> None:
    path.write_bytes(present.dumps(doc, "champions"))


def first_row(member: dict, evidence: str, want=lambda c, aid, x: True):
    """(member champion entry, augmentId) of the first row, champions and ids in file order, with this evidence."""
    for c in member["champions"]:
        for aid in sorted(c["rows"], key=present.utf16):
            if c["rows"][aid]["evidence"] == evidence and want(c, aid, c["rows"][aid]):
                return c, aid
    raise LookupError(evidence)


def regrade(free_c: dict, member_c: dict, rarity: str, ids: list) -> None:
    """Lay one column out as ids, in both artifacts, each row graded by its place."""
    by_id = {r["augmentId"]: r for r in free_c["rarities"][rarity]}
    free_c["rarities"][rarity] = []
    for k, aid in enumerate(ids, start=1):
        row = by_id[aid]
        row.update(grade=present.grade(k, len(ids)), order=k)
        free_c["rarities"][rarity].append(row)
        member_c["rows"][aid].update(grade=row["grade"], order=k)


# ── tampers ── each returns a description (no row's identity or evidence) ────────────────────────────────────────────
def swap_grades(free, member):
    for c in free["champions"]:
        col = c["rarities"]["prismatic"]
        for a, b in zip(col, col[1:]):
            if a["grade"] != b["grade"]:
                a["grade"], b["grade"] = b["grade"], a["grade"]
                return "free: two neighbouring rows of the first prismatic board with different grades swap grades"


def inject_rate(free, member):
    free["champions"][0]["rarities"]["gold"][0]["winRate"] = 55.5
    return "free: winRate 55.5 added to the first gold row"


def wins_plus_one(free, member):
    c, aid = first_row(member, "measured")
    c["rows"][aid]["wins"] += 1
    return "member: the first measured row's wins + 1"


def population_slip(free, member):
    c, aid = first_row(member, "measured")
    c["rows"][aid]["population"] = "unknown/unknown"
    return "member: the first measured row's population set to unknown/unknown"


def drop_censored(free, member):
    c, aid = first_row(member, "not-published")
    f = next(x for x in free["champions"] if x["champion"] == c["champion"])
    rarity = c["rows"].pop(aid)["rarity"]
    regrade(f, c, rarity, [r["augmentId"] for r in f["rarities"][rarity] if r["augmentId"] != aid])
    return ("both: the first not-published row removed (the measured-only rule), its column renumbered and regraded "
            "in both artifacts, so free and member still agree")


def sink_censored(free, member):
    def ahead(c, aid, x):  # a censored row with a row after it in its column
        f = next(e for e in free["champions"] if e["champion"] == c["champion"])
        return x["order"] < len(f["rarities"][x["rarity"]])
    c, aid = first_row(member, "not-published", ahead)
    f = next(x for x in free["champions"] if x["champion"] == c["champion"])
    rarity = c["rows"][aid]["rarity"]
    ids = [r["augmentId"] for r in f["rarities"][rarity] if r["augmentId"] != aid] + [aid]
    regrade(f, c, rarity, ids)
    return "both: the first not-published row that is not last moved to the bottom of its column (censored rows sink), regraded in both artifacts"


def fabricate_rate(free, member):
    c, aid = first_row(member, "not-published")
    c["rows"][aid].update(evidence="measured", winRate=55.5, wins=111, games=200, patch=member["patch"],
                          population="aramgg-client-upload/WORLD")
    return "member: the first not-published row given an invented outcome (55.5% of 200 games) and called measured"


def borrow_global(free, member):
    rows = {r["augmentId"]: r for r in json.loads((CAND / "augment-stats-feed.json").read_text())["rows"]
            if r.get("augmentId") and isinstance(r.get("winRate"), float)}
    c, aid = first_row(member, "not-published", lambda c, aid, x: aid in rows)
    g = rows[aid]
    c["rows"][aid].update(evidence="measured", winRate=g["winRate"], wins=None, games=None, patch=member["patch"],
                          population=g.get("population"))
    return "member: the first not-published row whose augment has a global rate given that global rate, called measured"


def borrow_other(free, member):
    measured = {}
    for c in member["champions"]:
        for aid, x in c["rows"].items():
            if x["evidence"] == "measured":
                measured.setdefault(aid, (c["champion"], x))
    c, aid = first_row(member, "not-published", lambda c, aid, x: aid in measured and measured[aid][0] != c["champion"])
    c["rows"][aid].update({k: measured[aid][1][k] for k in NUMBERS}, evidence="measured")
    return "member: the first not-published row given another champion's measured outcome for the same augment"


def null_grade(free, member):
    c, aid = first_row(member, "not-published")
    f = next(x for x in free["champions"] if x["champion"] == c["champion"])
    next(r for r in f["rarities"][c["rows"][aid]["rarity"]] if r["augmentId"] == aid)["grade"] = "N/A"
    return "free: the first not-published row's grade replaced by 'N/A' (a missing-evidence state as the primary state)"


def add_unlisted(free, member):
    feed = json.loads((CAND / "champion-build-feed.json").read_text())
    catalog = json.loads(CATALOG.read_text())["augments"]
    f = next(x for x in free["champions"] if x["status"] == "graded" and x["rarities"]["prismatic"])
    c = next(x for x in member["champions"] if x["champion"] == f["champion"])
    listed = {r.get("augmentId") for r in feed["champions"][f["champion"]]["augments"]}
    entry = sorted((e for e in catalog if e.get("rarity") == "prismatic" and e.get("augmentId") and e["augmentId"] not in listed
                    and (e.get("availability") or {}).get("status") == "confirmed_live"), key=lambda e: present.utf16(e["augmentId"]))[0]
    f["rarities"]["prismatic"].append({"augmentId": entry["augmentId"], "slug": entry["slug"], "grade": "C", "order": 0})
    c["rows"][entry["augmentId"]] = {"rarity": "prismatic", "grade": "C", "order": 0, "evidence": "not-published",
                                     **{k: None for k in NUMBERS}, "appearanceRate": None, "appearanceLabel": "Seen",
                                     "appearancePopulation": "tencent/CN"}
    regrade(f, c, "prismatic", [r["augmentId"] for r in f["rarities"]["prismatic"]])
    return "both: a live prismatic catalog augment the first champion does not list added at the bottom of its prismatic board as not-published"


def feed_rows(champion: str) -> dict:
    feed = json.loads((CAND / "champion-build-feed.json").read_text())
    return {r["augmentId"]: r for r in feed["champions"][champion]["augments"] if isinstance(r.get("augmentId"), str)}


def accept_withheld(evidence: str):
    def tamper(free, member):
        c, aid = first_row(member, evidence)
        r = feed_rows(c["champion"])[aid]
        patch = r.get("winRatePatch") if isinstance(r.get("winRatePatch"), str) else member["patch"]
        c["rows"][aid].update(evidence="measured", winRate=r["winRate"], wins=r["wins"], games=r["games"], patch=patch,
                              population=r.get("winRatePopulation"))
        return (f"member: the first {evidence} row given the feed's own published outcome for it, with the patch the feed "
                f"states for it ({'a malformed or unstated patch' if evidence == 'invalid-patch' else 'an older patch'}), called measured")
    return tamper


def cross_tier(free, member):
    """The posterior allowed across the provider's tiers: a lower-tier measured row moved above the column's top-tier rows."""
    for f, c in zip(free["champions"], member["champions"]):
        rows = feed_rows(c["champion"]) if f["status"] == "graded" else {}
        for rarity in RARITIES:
            ids = [r["augmentId"] for r in f["rarities"][rarity]]
            tiers = [rows[a]["sourceTier"] for a in ids]
            low = [a for a, t in zip(ids, tiers) if t > tiers[0] and c["rows"][a]["evidence"] == "measured"]
            if low:
                regrade(f, c, rarity, [low[0]] + [a for a in ids if a != low[0]])
                return f"both: a measured row of tier {rows[low[0]]['sourceTier']} moved to the top of a column whose first row is tier {tiers[0]}, regraded in both artifacts"


def rank_swap(free, member):
    """Two neighbouring censored rows of one tier swapped: the provider's sourceRank order inside the tier broken."""
    for f, c in zip(free["champions"], member["champions"]):
        rows = feed_rows(c["champion"]) if f["status"] == "graded" else {}
        for rarity in RARITIES:
            ids = [r["augmentId"] for r in f["rarities"][rarity]]
            for i in range(len(ids) - 1):
                a, b = ids[i], ids[i + 1]
                if (c["rows"][a]["evidence"] != "measured" and c["rows"][b]["evidence"] != "measured"
                        and rows[a]["sourceTier"] == rows[b]["sourceTier"]):
                    ids[i], ids[i + 1] = b, a
                    regrade(f, c, rarity, ids)
                    return "both: two neighbouring censored rows of one sourceTier swapped against their sourceRank, regraded in both artifacts"


def compile_with(root: Path, feed: Path, catalog: Path, roster: Path, dest: Path, cwd: Path) -> subprocess.CompletedProcess:
    return subprocess.run(["/usr/bin/sandbox-exec", "-p", SANDBOX, PY, "-s", "-B", str(root / "scripts" / "aramgg_present.py"),
                           "--feed", str(feed), "--augments", str(catalog), "--champions", str(roster), "--out", str(dest)],
                          cwd=cwd, env={"PATH": "/usr/bin:/bin", "LC_ALL": "C", "PYTHONHASHSEED": "1"}, capture_output=True, text=True)


def side_by_side(old_root: Path, d: Path) -> dict:
    """Both compilers (88cfb95's and HEAD's) on two-champion mutants, network denied: per case, the first champion's
    status, free rows and member rows."""
    feed0 = json.loads((CAND / "champion-build-feed.json").read_text())
    roster0 = {c["slug"]: c for c in json.loads(ROSTER.read_text())["champions"]}
    free0 = json.loads((RUN1 / FREE).read_text())
    x, y = sorted(c["champion"] for c in free0["champions"] if all(c["rarities"][r] for r in RARITIES))[:2]

    def withhold(rows):
        for r in rows:
            r.update(winRate=None, wins=None, games=None)

    def one(feed):  # the first measured listed row of x's prismatic column
        row = next(r for r in feed["champions"][x]["augments"] if r.get("rarity") == "prismatic" and r.get("winRate") is not None)
        withhold([row])
    cases = {"as-given": None, "one-row-unpublished": one,
             "all-rows-unpublished": lambda feed: withhold(feed["champions"][x]["augments"])}
    result = {}
    for name, change in cases.items():
        feed = copy.deepcopy({k: v for k, v in feed0.items() if k != "champions"})
        feed["champions"] = {s: copy.deepcopy(feed0["champions"][s]) for s in (x, y)}
        change and change(feed)
        c = d / "side-by-side" / name
        c.mkdir(parents=True)
        (c / "feed.json").write_text(json.dumps(feed))
        (c / "champions.json").write_text(json.dumps({"champions": [roster0[x], roster0[y]]}))
        result[name] = {}
        for side, root in (("v1-88cfb95", old_root), ("head", W)):
            o = c / side
            p = compile_with(root, c / "feed.json", CATALOG, c / "champions.json", o, c)
            if p.returncode != 0:
                result[name][side] = {"exit": p.returncode, "stderr": p.stderr.strip()[:120]}
                continue
            f = next(e for e in json.loads((o / FREE).read_text())["champions"] if e["champion"] == x)
            m = next(e for e in json.loads((o / EVIDENCE).read_text())["champions"] if e["champion"] == x)
            states = {}
            for row in m["rows"].values():
                states[row.get("evidence", "measured (v1 has no state)")] = states.get(row.get("evidence", "measured (v1 has no state)"), 0) + 1
            result[name][side] = {"status": f["status"], "freeRows": sum(len(v) for v in f["rarities"].values()),
                                  "memberRows": len(m["rows"]), "memberEvidence": states}
    shutil.rmtree(d / "side-by-side")
    return {"champion": x, "control": y, "cases": result}


def tier_tamper(cand: Path, target: str) -> str:
    """One censored tier-4 row of the first champion relabelled tier 1, the rest of the file as it was."""
    feed = json.loads((cand / target).read_text())
    row = next(r for r in next(iter(feed["champions"].values()))["augments"] if r.get("sourceTier") == 4 and r.get("winRate") is None)
    row["sourceTier"] = 1
    (cand / target).write_text(json.dumps(feed, indent=2, ensure_ascii=False) + "\n")
    return f"{target}: the first champion's first censored tier-4 row relabelled sourceTier 1"


def rarity_tamper(catalog: Path) -> str:
    """The catalog's rarity of the first prismatic augment on the first graded board turned gold."""
    free = json.loads((RUN1 / FREE).read_text())
    aid = next(c for c in free["champions"] if c["status"] == "graded" and c["rarities"]["prismatic"])["rarities"]["prismatic"][0]["augmentId"]
    doc = json.loads(catalog.read_text())
    entry = next(e for e in doc["augments"] if e.get("augmentId") == aid)
    entry["rarity"] = "gold"
    catalog.write_text(json.dumps(doc, indent=2, ensure_ascii=False) + "\n")
    return "public/data/augments.json: the first graded board's top prismatic augment relabelled gold in the catalog given to the verifier"


CONTROLS = {  # name: (kind, target, change, the checks it must fail at least)
    "nc1-free-grade-swap": ("artifacts", None, swap_grades, {12, 21, 23}),
    "nc2-free-rate-injected": ("artifacts", None, inject_rate, {9, 21, 23, 24}),
    "nc3-member-wins-plus-one": ("artifacts", None, wins_plus_one, {10, 21, 23}),
    "nc4-candidate-one-byte": ("candidate", "champion-build-feed.json", None, {1, 23}),
    "nc5-member-population-slip": ("artifacts", None, population_slip, {10, 13, 21, 23}),
    "nc6-v1-measured-only-compiler": ("compiler", V1, None, {20, 21, 22, 30}),
    "nc7-censored-row-dropped": ("artifacts", None, drop_censored, {20, 21, 22, 23}),
    "nc8-censored-row-sunk": ("artifacts", None, sink_censored, {20, 21, 23}),
    "nc9-censored-row-invented-rate": ("artifacts", None, fabricate_rate, {10, 21, 23}),
    "nc10-censored-row-global-rate": ("artifacts", None, borrow_global, {10, 21, 23}),
    "nc11-censored-row-other-champion-rate": ("artifacts", None, borrow_other, {10, 21, 23}),
    "nc12-censored-row-graded-na": ("artifacts", None, null_grade, {7, 9, 21, 23}),
    "nc13-unlisted-augment-added": ("artifacts", None, add_unlisted, {10, 20, 21, 22, 23}),
    "nc14-malformed-patch-accepted": ("artifacts", None, accept_withheld("invalid-patch"), {10, 21, 23}),
    "nc15-off-patch-rate-accepted": ("artifacts", None, accept_withheld("off-patch"), {10, 21, 23}),
    "nc16-posterior-crosses-tier": ("artifacts", None, cross_tier, {20, 21, 23, 31}),
    "nc17-provider-rank-swapped": ("artifacts", None, rank_swap, {20, 21, 23}),
    "nc18-candidate-source-tier": ("candidate", "champion-build-feed.json", tier_tamper, {1, 20, 23, 31}),
    "nc19-catalog-rarity": ("catalog", None, rarity_tamper, {21, 22, 23}),
    "nc20-rank-only-compiler": ("compiler", PRE_TIER, None, {31}),
}
summary = {}
for name, (kind, target, change, expected) in CONTROLS.items():
    d = out / name
    shutil.rmtree(d, ignore_errors=True)
    d.mkdir(parents=True)
    arts, cand, root, catalog = RUN1, CAND, W, CATALOG
    if kind == "compiler":
        root = d / "wt"
        git("worktree", "add", "--detach", str(root), target)
        shutil.copy2(W / "scripts" / "verify_aramgg_present.py", root / "scripts" / "verify_aramgg_present.py")
        (root / BUNDLE).mkdir(parents=True, exist_ok=True)
        shutil.copy2(W / BUNDLE / "candidate-pin.json", root / BUNDLE / "candidate-pin.json")
        arts = d / "artifacts"
        p = compile_with(root, CAND / "champion-build-feed.json", CATALOG, ROSTER, arts, d)
        assert p.returncode == 0, p.stderr
        what = (f"the verifier at {HEAD[:7]} run in a checkout of {target[:7]}, {COMPILERS[target]}, over that "
                "compiler's own artifacts of this candidate with main's catalog and roster")
    elif kind == "artifacts":
        arts = d / "artifacts"
        shutil.copytree(RUN1, arts)
        for n in (FREE, EVIDENCE, REPORT):
            (arts / n).chmod(0o644)
        free, member = load(arts / FREE), load(arts / EVIDENCE)
        what = change(free, member)
        save(arts / FREE, free)
        save(arts / EVIDENCE, member)
    elif kind == "catalog":
        catalog = d / "augments.json"
        shutil.copy2(CATALOG, catalog)
        what = change(catalog)
    else:
        cand = d / "candidate"
        cand.mkdir()
        for f in ("champion-build-feed.json", "augment-stats-feed.json"):
            shutil.copy2(CAND / f, cand / f)
            (cand / f).chmod(0o644)
        if change is not None:
            what = change(cand, target)
        else:
            with open(cand / target, "ab") as fh:
                fh.write(b" ")
            json.loads((cand / target).read_bytes())
            what = f"{target}: one space byte appended (the same JSON, another sha256)"
    changed = sorted(n for n in (FREE, EVIDENCE, REPORT) if kind == "artifacts" and sha(arts / n) != sha(RUN1 / n))
    tmp = Path(tempfile.mkdtemp(dir=out))
    cmd = [PY, "-B", str(root / "scripts" / "verify_aramgg_present.py"), "--candidate", str(cand), "--artifacts", str(arts),
           "--reference", str(REF / "reference-dump.json"), "--reference-posteriors", str(REF / "reference-posteriors.json"),
           "--gates", str(gates), "--out", str(d / "verdict.json"), "--augments", str(catalog),
           "--current-augments", str(CURRENT / "augments.json"), "--current-champions", str(CURRENT / "champions.json"),
           "--second-python", PY39]
    p = subprocess.run(cmd, cwd=root, env={"PATH": "/usr/bin:/bin", "HOME": str(Path.home()), "LC_ALL": "C", "TMPDIR": str(tmp)},
                       capture_output=True, text=True)
    (d / "stdout.txt").write_text(p.stdout + p.stderr)
    verdict = json.loads((d / "verdict.json").read_text())
    failed = {c["n"] for c in verdict["checks"] if c["status"] != "PASS"}
    caught = verdict["verdict"] == "FAIL" and p.returncode == 1 and expected <= failed
    summary[name] = {"tamper": what, "filesChanged": changed, "verdict": verdict["verdict"], "exit": p.returncode,
                     "failedChecks": sorted(failed), "expectedAtLeast": sorted(expected), "caught": caught,
                     "checks": {f"{c['n']} {c['id']}": c["status"] for c in verdict["checks"]},
                     "fullVerdictSha256": sha(d / "verdict.json"), "fullVerdict": "kept off the repository (it names rows)"}
    if kind == "compiler" and target == V1:
        summary[name]["sideBySide"] = side_by_side(root, d)
    (d / "tamper.json").write_text(json.dumps(summary[name], indent=1) + "\n")
    print(name, summary[name]["verdict"], "failed", sorted(failed), "expected", sorted(expected), "CAUGHT" if caught else "NOT CAUGHT", flush=True)
    if kind == "compiler":
        git("worktree", "remove", "--force", str(root))
    # the copies are evidence only through their verdicts; drop the paid-derived bytes
    for doomed in ((arts,) if kind in ("compiler", "artifacts") else (cand,) if kind == "candidate" else ()):
        subprocess.run(["/bin/chmod", "-R", "u+w", str(doomed)], check=True)
        shutil.rmtree(doomed)
    subprocess.run(["/bin/chmod", "-R", "u+w", str(tmp)], check=True)
    shutil.rmtree(tmp)
doc = {"head": HEAD, "gates": str(gates.relative_to(W)) if gates.is_relative_to(W) else str(gates), "controls": summary,
       "caught": sum(s["caught"] for s in summary.values()), "of": len(summary)}
summary_path.write_text(json.dumps(doc, indent=1) + "\n")
print(f"{doc['caught']}/{doc['of']} caught" + ("" if doc["caught"] == doc["of"] else " — SOME NOT CAUGHT"))
