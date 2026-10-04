"""Negative controls for scripts/verify_aramgg_present.py: five tampered inputs and one superseded compiler, each of which
the verifier must FAIL on the checks named beside it. Each tamper copies the frozen artifacts (or the candidate), changes
one thing, re-serializes with the compiler's own dumps() so every other byte stays the same, and runs the verifier with
the real gates record. The compiler control checks out the commit round 1 reviewed (0793028) in a temporary worktree,
copies this verifier into it, and runs it there, so it judges that commit's compiler. Because a check's detail lists only
its first five problems, the control also runs both compilers side by side on the verifier's two-champion population
and identity mutants and records, for each, what the first champion gets (status, free rows, member rows). The
worktree and the mutant feeds (paid-derived) are removed after.

    python negctl.py OUT_DIR GATES_JSON [ARTIFACTS_DIR]
"""
import copy, hashlib, importlib.util, json, shutil, subprocess, sys
from pathlib import Path

W = Path("/Users/jason/Desktop/mayhem-oracle-worktrees/wasfun-aramgg-frozen-fix")
SP = Path("/private/tmp/claude-501/-Users-jason/86561ef0-14b5-4770-889d-0c3cddc3e3e0/scratchpad")
CAND = W / ".frozen-fixed-r3"
FREE, EVIDENCE = "champion-augment-grades.json", "champion-augment-evidence.json"
out, gates = Path(sys.argv[1]), Path(sys.argv[2])
RUN1 = Path(sys.argv[3]) if len(sys.argv) > 3 else SP / "dr" / "run1"
HEAD = subprocess.run(["/usr/bin/git", "-C", str(W), "rev-parse", "--short", "HEAD"], capture_output=True, text=True, check=True).stdout.strip()
spec = importlib.util.spec_from_file_location("present", W / "scripts" / "aramgg_present.py")
present = importlib.util.module_from_spec(spec)
spec.loader.exec_module(present)


def rewrite(path: Path, change) -> str:
    raw = path.read_bytes()
    doc = json.loads(raw)
    assert present.dumps(doc, "champions") == raw, f"{path.name} does not re-serialize to its own bytes"
    what = change(doc)
    path.write_bytes(present.dumps(doc, "champions"))
    return what


def swap_grades(doc):
    for c in doc["champions"]:
        col = c["rarities"]["prismatic"]
        for a, b in zip(col, col[1:]):
            if a["grade"] != b["grade"]:
                a["grade"], b["grade"] = b["grade"], a["grade"]
                return f"{c['champion']} prismatic: grades of {a['augmentId']} (order {a['order']}) and {b['augmentId']} (order {b['order']}) swapped"


def inject_rate(doc):
    row = doc["champions"][0]["rarities"]["gold"][0]
    row["winRate"] = 55.5
    return f"{doc['champions'][0]['champion']} gold {row['augmentId']}: winRate 55.5 added to the free row"


def wins_plus_one(doc):
    c = doc["champions"][0]
    aid = sorted(c["rows"])[0]
    c["rows"][aid]["wins"] += 1
    return f"{c['champion']} {aid}: member wins + 1"


def population_slip(doc):
    c = doc["champions"][0]
    aid = sorted(c["rows"])[0]
    c["rows"][aid]["population"] = "unknown/unknown"
    return f"{c['champion']} {aid}: member population set to unknown/unknown"


POPULATIONS = {  # the verifier's check-16 population mutations; None keeps the feed's own population (the baseline)
    "as-given": None, "unstated-region": "aramgg-client-upload/unstated", "no-region": "aramgg-client-upload",
    "blank-source": " /WORLD", "three-parts": "aramgg/client/WORLD", "not-a-string": 5.0, "undeclared-provider": "tencent/CN",
    "invented-source": "invented-source/MARS", "unknown": "unknown/unknown", "unverified-source": "unverified-source/WORLD",
    "control-character": "aramgg-client-upload/WO\nRLD", "trailing-newline": "aramgg-client-upload/WORLD\n",
    "padded": " aramgg-client-upload/WORLD", "lowercase-region": "aramgg-client-upload/world",
    "fullwidth-letter": "aramgg-client-upload/\uff37ORLD"}


def side_by_side(old_root: Path, d: Path) -> dict:
    """Both compilers (old_root's and W's) on the verifier's two-champion mutants, network denied: per mutant, the first
    champion's status, free rows and member rows, or the refusal."""
    feed0 = json.loads((CAND / "champion-build-feed.json").read_text())
    roster0 = {c["slug"]: c for c in json.loads((W / "public" / "data" / "champions.json").read_text())["champions"]}
    free0 = json.loads((RUN1 / FREE).read_text())
    x, y = sorted(c["champion"] for c in free0["champions"] if all(c["rarities"][r] for r in ("prismatic", "gold", "silver")))[:2]

    def case(feed_change=None, roster_change=None):
        feed = copy.deepcopy({k: v for k, v in feed0.items() if k != "champions"})
        feed["champions"] = {s: copy.deepcopy(feed0["champions"][s]) for s in (x, y)}
        roster = copy.deepcopy([roster0[x], roster0[y]])
        feed_change and feed_change(feed)
        roster_change and roster_change(roster)
        return feed, roster

    def move(value):
        return lambda feed: [r.update(winRatePopulation=value) for r in feed["champions"][x]["augments"]]

    def declare_invented(feed):
        feed["populations"]["championAugmentWinRates"]["invented-source/MARS"] = float(len(feed["champions"][x]["augments"]))
        move("invented-source/MARS")(feed)

    cases = {f"population {k}": case(move(v) if v is not None else None) for k, v in POPULATIONS.items()}
    cases["population declared-invented"] = case(declare_invented)
    cases["identity missing in feed"] = case(lambda feed: feed["champions"][x].pop("sourceSlug"))
    cases["identity missing in roster"] = case(None, lambda roster: roster[0].pop("id"))
    result = {}
    for name, (feed, roster) in cases.items():
        result[name] = {}
        for side, compiler in (("old", old_root / "scripts" / "aramgg_present.py"), ("new", W / "scripts" / "aramgg_present.py")):
            c = d / "side-by-side" / name.replace(" ", "-") / side
            c.mkdir(parents=True)
            (c / "feed.json").write_text(json.dumps(feed))
            (c / "champions.json").write_text(json.dumps({"champions": roster}))
            p = subprocess.run(["/usr/bin/sandbox-exec", "-p", "(version 1)(allow default)(deny network*)",
                                str(SP / "venv311" / "bin" / "python"), "-s", "-B", str(compiler), "--feed", str(c / "feed.json"),
                                "--augments", str(W / "public" / "data" / "augments.json"), "--champions", str(c / "champions.json"),
                                "--out", str(c / "out")], cwd=c, env={"PATH": "/usr/bin:/bin", "LC_ALL": "C", "PYTHONHASHSEED": "1"},
                               capture_output=True, text=True)
            if p.returncode != 0:
                result[name][side] = {"exit": p.returncode, "stderr": p.stderr.strip()[:120]}
                continue
            f = next(e for e in json.loads((c / "out" / FREE).read_text())["champions"] if e["champion"] == x)
            m = next(e for e in json.loads((c / "out" / EVIDENCE).read_text())["champions"] if e["champion"] == x)
            result[name][side] = {"status": f["status"], "freeRows": sum(len(v) for v in f["rarities"].values()), "memberRows": len(m["rows"])}
    shutil.rmtree(d / "side-by-side")
    return {"champion": x, "control": y, "cases": result,
            "oldGradesWhatNewExcludes": sorted(n for n, r in result.items() if r["old"].get("freeRows") and not r["new"].get("freeRows"))}


CONTROLS = {
    "nc1-free-grade-swap": ("artifacts", FREE, swap_grades, {12, 20, 21, 23}),
    "nc2-free-rate-injected": ("artifacts", FREE, inject_rate, {9, 21, 23, 24}),
    "nc3-member-wins-plus-one": ("artifacts", EVIDENCE, wins_plus_one, {10, 21, 23}),
    "nc4-candidate-one-byte": ("candidate", "champion-build-feed.json", None, {1, 23, 25}),
    "nc5-member-population-slip": ("artifacts", EVIDENCE, population_slip, {10, 13, 16, 21, 23}),
    "nc6-round1-compiler": ("compiler", "0793028", None, {10, 13, 16}),
}
summary = {}
for name, (kind, target, change, expected) in CONTROLS.items():
    d = out / name
    shutil.rmtree(d, ignore_errors=True)
    d.mkdir(parents=True)
    arts, cand, root = RUN1, CAND, W
    if kind == "compiler":
        root = d / "wt"
        subprocess.run(["/usr/bin/git", "-C", str(W), "worktree", "add", "--detach", str(root), target], capture_output=True, check=True)
        shutil.copy2(W / "scripts" / "verify_aramgg_present.py", root / "scripts" / "verify_aramgg_present.py")
        what = (f"the verifier at {HEAD} run in a checkout of {target}, the compiler round 1 reviewed (population and "
                "identity rules that fail open); the artifacts are the frozen ones, which that compiler also produces")
    elif kind == "artifacts":
        arts = d / "artifacts"
        shutil.copytree(RUN1, arts)
        what = rewrite(arts / target, change)
    else:
        cand = d / "candidate"
        cand.mkdir()
        for f in ("champion-build-feed.json", "augment-stats-feed.json"):
            shutil.copy2(CAND / f, cand / f)
        with open(cand / target, "ab") as fh:
            fh.write(b" ")
        json.loads((cand / target).read_bytes())
        what = f"{target}: one space byte appended (the same JSON, another sha256)"
    cmd =[str(SP / "venv311" / "bin" / "python"), "-B", str(root / "scripts" / "verify_aramgg_present.py"),
           "--candidate", str(cand), "--artifacts", str(arts),
           "--reference", str(SP / "dr" / "ref" / "reference-dump.json"),
           "--reference-posteriors", str(SP / "dr" / "ref" / "reference-posteriors.json"),
           "--gates", str(gates), "--out", str(d / "verdict.json"),
           "--current-augments", str(SP / "dr" / "variants" / "augments-origin_main.json"),
           "--current-champions", str(SP / "dr" / "variants" / "champions-origin_main.json"),
           "--second-python", "/Library/Developer/CommandLineTools/usr/bin/python3"]
    p = subprocess.run(cmd, cwd=root, env={"PATH": "/usr/bin:/bin", "HOME": str(Path.home()), "LC_ALL": "C"},
                       capture_output=True, text=True)
    (d / "stdout.txt").write_text(p.stdout + p.stderr)
    verdict = json.loads((d / "verdict.json").read_text())
    failed = {c["n"] for c in verdict["checks"] if c["status"] != "PASS"}
    caught = verdict["verdict"] == "FAIL" and p.returncode == 1 and expected <= failed
    summary[name] = {"tamper": what, "verdict": verdict["verdict"], "exit": p.returncode, "failedChecks": sorted(failed),
                     "expectedAtLeast": sorted(expected), "caught": caught,
                     "verdictSha256": hashlib.sha256((d / "verdict.json").read_bytes()).hexdigest()}
    if kind == "compiler":
        summary[name]["sideBySide"] = side_by_side(root, d)
    (d / "tamper.json").write_text(json.dumps(summary[name], indent=1) + "\n")
    print(name, summary[name]["verdict"], "failed", sorted(failed), "expected", sorted(expected), "CAUGHT" if caught else "NOT CAUGHT")
    if kind == "compiler":
        subprocess.run(["/usr/bin/git", "-C", str(W), "worktree", "remove", "--force", str(root)], capture_output=True, check=True)
    elif kind == "artifacts":  # the tampered copy is evidence only through its verdict; drop the paid-derived bytes
        shutil.rmtree(arts)
    else:
        shutil.rmtree(cand)
(out / "summary.json").write_text(json.dumps(summary, indent=1) + "\n")
print("all caught" if all(s["caught"] for s in summary.values()) else "SOME NOT CAUGHT")
