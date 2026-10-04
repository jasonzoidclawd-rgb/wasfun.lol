"""Writes the commit-safe review bundle docs/reviews/2026-10-04-aramgg-data-ready/ (everything except INDEX.md and
APPROVAL.md, which are written by hand from these files). Paid-derived bytes (the candidate, both artifacts, the
reference dumps, the reviewer bundles, reviewer event logs) are never copied in: only their sha256, sizes and counts.
Round 2 (the deciding round, at the fixed commit) fills the top level and review/; round 1 (FAIL, which led to the
fix) is kept in review/round-1/.

    python make_committed.py [--with-reviews]
"""
import hashlib, json, shutil, sys
from collections import Counter
from pathlib import Path

W = Path("/Users/jason/Desktop/mayhem-oracle-worktrees/wasfun-aramgg-frozen-fix")
SP = Path("/private/tmp/claude-501/-Users-jason/86561ef0-14b5-4770-889d-0c3cddc3e3e0/scratchpad")
DR = SP / "dr"
OUT = W / "docs" / "reviews" / "2026-10-04-aramgg-data-ready"
PRESERVE = Path.home() / "wasfun-preservation" / "aramgg-data-ready-2026-10-04"
RUN, V, GATES, NEG = DR / "r2" / "run1", DR / "r2" / "v", DR / "r2" / "gates", DR / "r2" / "neg"
R, R1 = DR / "review-r2", DR / "review"
FREE, EVIDENCE, REPORT = "champion-augment-grades.json", "champion-augment-evidence.json", "presentation-report.json"
RARITIES = ("prismatic", "gold", "silver")
with_reviews = "--with-reviews" in sys.argv
sha = lambda p: hashlib.sha256(Path(p).read_bytes()).hexdigest()
dump = lambda p, doc: (p.parent.mkdir(parents=True, exist_ok=True), p.write_text(json.dumps(doc, indent=1, ensure_ascii=False) + "\n"))
if OUT.exists():  # rebuilt each time, except the hand-written INDEX.md and APPROVAL.md
    for p in OUT.iterdir():
        if p.name not in ("INDEX.md", "APPROVAL.md"):
            shutil.rmtree(p) if p.is_dir() else p.unlink()
OUT.mkdir(parents=True, exist_ok=True)

verdict = json.loads((V / "verdict.json").read_text())
ev = {c["id"]: c for c in verdict["checks"]}
report = json.loads((RUN / REPORT).read_text())
free = json.loads((RUN / FREE).read_text())
member = json.loads((RUN / EVIDENCE).read_text())
gates = json.loads((GATES / "gates.json").read_text())
cand = W / ".frozen-fixed-r3"

# source + hashes ---------------------------------------------------------------------------------------------------
dump(OUT / "source-hashes.json", {
    "reviewedCommit": gates["head"], "baseCheckpoint": gates["base"], "patch": report["patch"], "release": "16.19.2",
    "candidate": {"dir": ".frozen-fixed-r3 (untracked; copy preserved off-repo)",
                  "files": {n: {"sha256": sha(cand / n), "bytes": (cand / n).stat().st_size}
                            for n in ("champion-build-feed.json", "augment-stats-feed.json")},
                  "pinnedBy": ["docs/reviews/2026-10-02-pr77-frozen-consumer-replay/r3/fixed/sha256.txt",
                               "docs/reviews/2026-10-02-pr77-frozen-consumer-replay/r3/identity/identity.json"]},
    "catalog": {"public/data/augments.json": sha(W / "public/data/augments.json"),
                "public/data/champions.json": sha(W / "public/data/champions.json"),
                "origin/main 545133a augments.json": sha(DR / "variants" / "augments-origin_main.json"),
                "origin/main 545133a champions.json": sha(DR / "variants" / "champions-origin_main.json")},
    "compiler": {"path": "scripts/aramgg_present.py", "sha256": sha(W / "scripts/aramgg_present.py"),
                 "language": "Python 3 standard library (3.9+), no third-party imports",
                 "command": "python3 scripts/aramgg_present.py --feed .frozen-fixed-r3/champion-build-feed.json --augments public/data/augments.json --champions public/data/champions.json --out <dir>"},
    "verifier": {"path": "scripts/verify_aramgg_present.py", "sha256": sha(W / "scripts/verify_aramgg_present.py")},
    "tests": {"scripts/test_aramgg_present.py": sha(W / "scripts/test_aramgg_present.py")},
    "reference": {"model": "buildChampionAugmentGrades, src/lib/champions/augment-grades.ts at 9831921 (feature/free-champion-augment-grades)",
                  "reference-dump.json": sha(DR / "ref" / "reference-dump.json"),
                  "reference-posteriors.json": sha(DR / "ref" / "reference-posteriors.json")},
    "reportInputs": report["inputs"],
    "paidRequestsThisRun": 0,
})

# artifact manifests ------------------------------------------------------------------------------------------------
def free_counts(c):
    return {r: len(c["rarities"][r]) for r in RARITIES}

dump(OUT / "artifacts" / "free-manifest.json", {
    "file": FREE, "sha256": sha(RUN / FREE), "bytes": (RUN / FREE).stat().st_size,
    "preservedAt": str(PRESERVE / "artifacts" / FREE), "schemaVersion": free["schemaVersion"], "patch": free["patch"],
    "schema": "{schemaVersion, patch, champions: [{champion, patch, status: graded|unavailable, rarities: {prismatic|gold|silver: [{augmentId, slug, grade, order}]}} (unavailable adds reason)]}",
    "allowedFields": ["champion", "patch", "status", "reason", "rarities", "augmentId", "slug", "grade", "order"],
    "champions": len(free["champions"]), "rows": sum(sum(free_counts(c).values()) for c in free["champions"]),
    "statuses": dict(Counter(c["status"] for c in free["champions"])), "grades": report["grades"],
    "perChampion": {c["champion"]: {"status": c["status"], **free_counts(c)} for c in free["champions"]},
})
fields = sorted({k for c in member["champions"] for x in c["rows"].values() for k in x})
dump(OUT / "artifacts" / "member-manifest.json", {
    "file": EVIDENCE, "sha256": sha(RUN / EVIDENCE), "bytes": (RUN / EVIDENCE).stat().st_size,
    "preservedAt": str(PRESERVE / "artifacts" / EVIDENCE), "boundary": "member/server-only: never under public/, never committed",
    "schemaVersion": member["schemaVersion"], "patch": member["patch"], "appearance": member["appearance"],
    "schema": "{schemaVersion, patch, appearance: {label: Seen, denominator}, champions: [{champion, rows: {<augmentId>: {rarity, grade, order, winRate, wins, games, patch, population, appearanceRate, appearanceLabel, appearancePopulation}}}]}",
    "fields": fields, "champions": len(member["champions"]),
    "rows": sum(len(c["rows"]) for c in member["champions"]),
    "populations": sorted({x["population"] for c in member["champions"] for x in c["rows"].values()}),
    "appearancePopulations": sorted({str(x["appearancePopulation"]) for c in member["champions"] for x in c["rows"].values()}),
    "patches": sorted({x["patch"] for c in member["champions"] for x in c["rows"].values()}),
    "perChampion": {c["champion"]: dict(Counter(x["rarity"] for x in c["rows"].values())) for c in member["champions"]},
})
shutil.copy2(RUN / REPORT, OUT / "artifacts" / REPORT)

# reports -----------------------------------------------------------------------------------------------------------
dump(OUT / "reports" / "coverage.json", {"roster": report["roster"], "columns": report["columns"],
                                         "futureChampion": ev["future-champion"]["evidence"],
                                         "everyActiveChampion": ev["every-active-champion"]["evidence"],
                                         "threeRarityGroups": ev["three-rarity-groups"]["evidence"],
                                         "everyChampionPasses": ev["every-champion-passes"]["evidence"]})
dump(OUT / "reports" / "exclusions.json", {"source": report["rows"]["source"], "graded": report["rows"]["graded"],
                                           "excluded": sum(report["rows"]["excluded"].values()),
                                           "byReason": report["rows"]["excluded"], "byCategory": report["rows"]["excludedByCategory"],
                                           "reconciliation": ev["exclusions-reconcile"]["evidence"],
                                           "catalogConflicts": report["catalogConflicts"]})
dump(OUT / "reports" / "grade-distribution.json", report["grades"])
dump(OUT / "reports" / "parity.json", {"detail": ev["reference-parity"]["detail"], **ev["reference-parity"]["evidence"]})
dump(OUT / "reports" / "determinism.json", {"detail": ev["determinism"]["detail"], **ev["determinism"]["evidence"]})
dump(OUT / "reports" / "disclosure.json", {c: {"status": ev[c]["status"], "detail": ev[c]["detail"], "evidence": ev[c]["evidence"]}
                                           for c in ("free-has-no-evidence", "member-evidence-denominator", "no-global-copy",
                                                     "public-internal-boundary")})

# verifier, gates, negative controls --------------------------------------------------------------------------------
for n in ("verdict.json", "stdout.txt", "command.txt"):
    (OUT / "verifier").mkdir(exist_ok=True)
    shutil.copy2(V / n, OUT / "verifier" / n.replace("verdict", "verdict-pre-review").replace("stdout", "stdout-pre-review").replace("command", "command-pre-review"))
shutil.copytree(GATES, OUT / "gates")
shutil.copy2(DR / "run-gates.sh", OUT / "gates" / "run-gates.sh")
(OUT / "negative-controls").mkdir()
shutil.copy2(DR / "negctl.py", OUT / "negative-controls" / "negctl.py")
shutil.copy2(NEG / "summary.json", OUT / "negative-controls" / "summary.json")
for d in sorted(p for p in NEG.iterdir() if p.is_dir()):
    for n in ("tamper.json", "verdict.json"):
        (OUT / "negative-controls" / d.name).mkdir(exist_ok=True)
        shutil.copy2(d / n, OUT / "negative-controls" / d.name / n)

# review chain ------------------------------------------------------------------------------------------------------
(OUT / "review").mkdir()
for n in ("PROMPT.md", "review-output.schema.json"):
    shutil.copy2(R / "master" / n, OUT / "review" / n)
shutil.copy2(R / "master" / "MANIFEST.sha256", OUT / "review" / "reviewer-bundle-MANIFEST.sha256")
shutil.copy2(R / "master" / "INDEX.md", OUT / "review" / "reviewer-bundle-INDEX.md")
for n in ("run-review.sh", "seal.py", "seal_check.py", "blindness.py", "reconcile.py", "build_bundle.py", "scan_member_values.py",
          "make_committed.py", "fill_docs.py"):
    shutil.copy2(DR / n, OUT / "review" / n)
(OUT / "review" / "blindness-tests").mkdir()
shutil.copy2(DR / "blindtest" / "run.py", OUT / "review" / "blindness-tests" / "run.py")
shutil.copy2(DR / "blindtest" / "results.txt", OUT / "review" / "blindness-tests" / "results.txt")


def reviewers(src: Path, dst: Path, round_name: str):
    for name in ("A", "B"):
        (dst / name).mkdir(parents=True)
        for n in ("output.json", "run.json"):
            shutil.copy2(src / name / n, dst / name / n)
        dump(dst / name / "logs.json", {n: {"sha256": sha(src / name / n), "bytes": (src / name / n).stat().st_size,
                                            "preservedAt": str(PRESERVE / "review" / round_name / name / n)}
                                        for n in ("events.jsonl", "stderr.txt", "launch.log")})
    for n in ("seal.json", "seal-check-after-B.json", "B-blindness.json"):
        shutil.copy2(src / n, dst / n)


# round 1: FAIL at 0793028, the reason for the fix -------------------------------------------------------------------
H = OUT / "review" / "round-1"
reviewers(R1, H, "round-1")
shutil.copy2(R1 / "B-blindness-v1.json", H / "B-blindness-v1.json")
shutil.copy2(DR / "r2" / "round1-blindness-recheck.json", H / "B-blindness-rerun.json")  # round 2's narrowed rule
shutil.copy2(R1 / "reconciliation.json", H / "reconciliation.json")
shutil.copy2(R1 / "master" / "PROMPT.md", H / "PROMPT.md")
shutil.copy2(R1 / "master" / "MANIFEST.sha256", H / "reviewer-bundle-MANIFEST.sha256")
shutil.copy2(R1 / "master" / "INDEX.md", H / "reviewer-bundle-INDEX.md")
shutil.copy2(DR / "v3" / "verdict.json", H / "verifier-verdict-pre-review.json")
shutil.copy2(DR / "gates" / "gates.json", H / "gates.json")
shutil.copy2(DR / "neg" / "summary.json", H / "negative-controls-summary.json")
if with_reviews:  # round 2, the deciding round
    reviewers(R, OUT / "review", "round-2")
    shutil.copy2(R / "round-1-sealed.json", OUT / "review" / "round-1-sealed.json")
    shutil.copy2(R / "B-blindness-first-pass.json", OUT / "review" / "B-blindness-first-pass.json")
    shutil.copy2(R / "reconciliation.json", OUT / "reconciliation.json")
files = sorted(p for p in OUT.rglob("*") if p.is_file())
print(len(files), "files,", sum(p.stat().st_size for p in files), "bytes in", OUT)
