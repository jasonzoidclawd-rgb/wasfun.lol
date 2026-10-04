"""Self-test of scan.py: real candidate rows copied into each kind of file are caught; honest files pass.

    python selftest.py --candidate DIR --fixture scripts/fixtures/aramgg_present/feed.json

Each control is a throwaway git repository (base commit + the control's files) scanned with scan.py. The copied values
are read from the candidate at run time and never printed or written outside the throwaway repository. Prints one
line per control and `EVIDENCE-SCAN-SELFTEST PASS|FAIL`.
"""
import argparse
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
BUNDLE = "docs/reviews/2026-10-05-aramgg-model-c-clean/"


def git(repo, *args):
    subprocess.run(["/usr/bin/git", "-C", str(repo), *args], check=True, capture_output=True)


def scan(files, *, commit=False):
    """Scan a throwaway repository holding `files` ({path: str | bytes}); return the report."""
    tmp = Path(tempfile.mkdtemp())
    try:
        repo = tmp / "repo"
        repo.mkdir()
        git(repo, "init", "-q")
        git(repo, "config", "user.email", "selftest@invalid")
        git(repo, "config", "user.name", "selftest")
        (repo / "README").write_text("base\n")
        git(repo, "add", "-A")
        git(repo, "commit", "-q", "-m", "base")
        for path, body in files.items():
            p = repo / path
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_bytes(body if isinstance(body, bytes) else body.encode())
        mode = ["--worktree"]
        if commit:
            git(repo, "add", "-A")
            git(repo, "commit", "-q", "-m", "control")
            mode = ["--rev", "HEAD"]
        out = tmp / "report.json"
        subprocess.run([sys.executable, "-B", str(HERE / "scan.py"), "--repo", str(repo), "--base", "HEAD~1" if commit else "HEAD",
                        *mode, "--candidate", str(ARGS.candidate), "--out", str(out)], check=False, capture_output=True)
        return json.loads(out.read_text())
    finally:
        shutil.rmtree(tmp)


def main():
    feed = json.loads((ARGS.candidate / "champion-build-feed.json").read_text(encoding="utf-8"))
    measured = [(slug, r) for slug, c in sorted(feed["champions"].items()) for r in c["augments"]
                if isinstance(r.get("wins"), int) and isinstance(r.get("games"), int) and r["games"] >= 1000]
    slug, row = measured[0]
    named = next(r for _, r in measured if isinstance(r.get("name"), str) and r["name"].isalpha() and len(r["name"]) >= 6
                 and isinstance(r.get("winRate"), (int, float)))
    with_ar = next(r for _, r in measured if isinstance(r.get("appearanceRate"), (int, float)))
    dense = next(r for _, r in sorted(((s, r) for s, c in sorted(feed["champions"].items()) for r in c["augments"]
                                       if isinstance(r.get("wins"), int) and isinstance(r.get("games"), int)
                                       and 200 <= r["games"] < 600 and isinstance(r.get("appearanceRate"), (int, float))),
                                      key=lambda x: (x[1]["games"], x[0], str(x[1].get("augmentId")), str(x[1].get("sourceKey")))))
    synthetic = lambda rows: json.dumps({"champions": {"alpha": {"augments": rows}}}, indent=1)
    renamed = [{"augmentId": f"P_{i:02d}", "wins": r["wins"], "games": r["games"]} for i, (_, r) in enumerate(measured[:25])]
    fixture = json.loads(ARGS.fixture.read_text(encoding="utf-8"))

    def fixture_plus(extra):
        doc = json.loads(json.dumps(fixture))
        doc["champions"]["alpha"]["augments"].append(extra)
        return json.dumps(doc, indent=1)

    tuples = lambda rep: [t for f in rep["files"] for t in f.get("candidateTupleMatches", [])]
    derived = lambda rep: [t for t in tuples(rep) if t["classification"] == "paid-derived"]
    controls = [
        ("fixture-as-committed", {"scripts/fixtures/aramgg_present/feed.json": ARGS.fixture.read_text(encoding="utf-8")}, "PASS",
         False, lambda rep: not derived(rep) and rep["totals"]["candidateTupleMatches"] == rep["totals"]["syntheticCoincidences"]),
        ("one-untied-dense-pair-among-the-fixture-is-a-coincidence", {"scripts/fixtures/aramgg_present/feed.json": fixture_plus(
            {"augmentId": "P_99", "wins": dense["wins"], "games": dense["games"]})}, "PASS", False, lambda rep: not derived(rep)),
        ("aggregate-counts-in-a-document", {"docs/x.md": "source rows 21,644; board rows 20,161; champions 173/173\n"}, "PASS",
         False, lambda rep: not tuples(rep)),
        ("row-under-its-real-champion", {"scripts/fixtures/x.json": json.dumps(
            {"champions": {slug: {"augments": [{"augmentId": "P_01", "wins": row["wins"], "games": row["games"]}]}}})}, "FAIL",
         False, lambda rep: any(t["tied"] for t in derived(rep))),
        ("row-with-its-real-augment-id", {"scripts/fixtures/x.json": synthetic(
            [{"augmentId": row["augmentId"], "wins": row["wins"], "games": row["games"]}])}, "FAIL",
         False, lambda rep: any(t["tied"] for t in derived(rep))),
        ("25-rows-renamed", {"scripts/fixtures/x.json": synthetic(renamed)}, "FAIL",
         False, lambda rep: len(derived(rep)) == 25 and not any(t["tied"] or t["distinctiveFieldsShared"] for t in derived(rep))),
        ("one-dense-pair-with-its-appearance-rate-among-the-fixture", {"scripts/fixtures/aramgg_present/feed.json": fixture_plus(
            {"augmentId": "P_99", "wins": dense["wins"], "games": dense["games"], "appearanceRate": dense["appearanceRate"]})},
         "FAIL", False, lambda rep: [t["distinctiveFieldsShared"] for t in derived(rep)] == [True]),
        ("pair-in-a-document", {"docs/x.md": f"one row: {row['wins']}/{row['games']}\n"}, "FAIL", False, lambda rep: derived(rep)),
        ("augment-and-its-rate-in-a-document", {"docs/x.md": f"{named['name']} {named['winRate']!r}\n"}, "FAIL",
         False, lambda rep: [t["kind"] for t in derived(rep)] == ["augment-with-its-rate"]),
        ("evidence-field-in-a-document", {"docs/x.md": "winRate: 50\n"}, "FAIL", False, lambda rep: rep["totals"]["paidDerived"] == 1),
        ("pair-in-review-code", {BUNDLE + "tool.py": f"X = '{row['wins']} of {row['games']}'\n"}, "FAIL", False, lambda rep: derived(rep)),
        ("token-in-a-test", {"scripts/test_x.py": "T = '" + "gh" + "p_" + "A1" * 18 + "'\n"}, "FAIL",
         False, lambda rep: rep["totals"]["secrets"] == 1),
        ("binary-file", {"scripts/fixtures/x.bin": b"\xff\xfe\x00\x01"}, "FAIL", False, lambda rep: rep["totals"]["binary"] == 1),
        ("committed-row-under-its-real-champion", {"scripts/fixtures/x.json": json.dumps(
            {"champions": {slug: {"augments": [{"augmentId": "P_01", "wins": row["wins"], "games": row["games"]}]}}})}, "FAIL",
         True, lambda rep: any(t["tied"] for t in derived(rep))),
    ]
    ok = True
    for name, files, want, commit, why in controls:
        rep = scan(files, commit=commit)
        good = rep["verdict"] == want and bool(why(rep))
        ok &= good
        print(f"{'ok  ' if good else 'FAIL'} {name}: verdict {rep['verdict']} (want {want}); "
              f"tuples {rep['totals']['candidateTupleMatches']}, coincidences {rep['totals']['syntheticCoincidences']}, "
              f"paid-derived {rep['totals']['paidDerived']}, secrets {rep['totals']['secrets']}, binary {rep['totals']['binary']}")
    print("EVIDENCE-SCAN-SELFTEST " + ("PASS" if ok else "FAIL") + f" ({len(controls)} controls)")
    return 0 if ok else 1


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--candidate", type=Path, required=True)
    ap.add_argument("--fixture", type=Path, required=True)
    ARGS = ap.parse_args()
    raise SystemExit(main())
