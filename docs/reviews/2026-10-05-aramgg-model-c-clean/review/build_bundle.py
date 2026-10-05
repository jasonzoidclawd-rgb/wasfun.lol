"""Builds the frozen reviewer bundle of the clean Model C integration and prints its digest.

    python build_bundle.py OUT_DIR VERIFIER_DIR NEGCTL_DIR

OUT_DIR must not exist. The reviewed code is `git archive` of HEAD (the review documents, gates, logs and tools under
docs/reviews/2026-10-05-aramgg-model-c-clean/ included), and HEAD must have no tracked change. The paid-derived inputs
(the candidate, the compiled artifacts, the reference dumps) come from ~/wasfun-preservation/. VERIFIER_DIR is
run-verifier.sh's output at HEAD itself; NEGCTL_DIR holds negctl.py's per-control outputs, from a commit that differs
from HEAD only in the review documents. BUNDLE.json records the commits; MANIFEST.sha256 lists every other file; the
digest is the sha256 of MANIFEST.sha256. The tree is then made read-only except an empty scratch/ for the reviewer.
current-catalog/ is origin/main's catalog and roster. When main has moved since the merge base, nothing it changed may
be a file the branch changes, and the verifier's check 29 must have passed on exactly that catalog and roster (byte-
identical free and member artifacts, the report equal but for its inputs).
"""
import hashlib, io, json, os, shutil, subprocess, sys, tarfile
from pathlib import Path

W = Path("/Users/jason/Desktop/mayhem-oracle-worktrees/wasfun-aramgg-model-c")
DOCS = "docs/reviews/2026-10-05-aramgg-model-c-clean"
PRESERVE = Path.home() / "wasfun-preservation"
CANDIDATE = PRESERVE / "aramgg-data-ready-2026-10-04" / "candidate-r3"
REFERENCE = PRESERVE / "aramgg-data-ready-2026-10-04" / "reference"
ARTIFACTS = PRESERVE / "aramgg-model-c-clean" / "artifacts"
V1_ARTIFACTS = PRESERVE / "aramgg-model-c-clean" / "v1-artifacts"
HARNESS = PRESERVE / "aramgg-model-c-clean" / "reference-harness"
OLD, V1, REF = "9c9c187", "88cfb95", "9831921"
REF_PATHS = ["src/lib/champions", "src/lib/score", "src/lib/decision/grade.ts", "src/lib/patch.ts",
             "src/lib/augments/broadcast-stats.ts", "src/lib/stats/kill-switch.ts", "src/lib/contracts/decision.ts"]
MODEL_PATHS = ["scripts/aramgg_present.py", "scripts/test_aramgg_present.py", "scripts/fixtures/aramgg_present"]
FILES = ("champion-augment-grades.json", "champion-augment-evidence.json", "presentation-report.json")
out, verifier, negctl = (Path(a) for a in sys.argv[1:4])
assert not out.exists(), f"{out} exists"


def git(*args, binary=False):
    p = subprocess.run(["/usr/bin/git", "-C", str(W), *args], capture_output=True, check=True)
    return p.stdout if binary else p.stdout.decode()


sha = lambda p: hashlib.sha256(Path(p).read_bytes()).hexdigest()


def extract(tar_bytes, dest):
    with tarfile.open(fileobj=io.BytesIO(tar_bytes)) as t:
        for m in t.getmembers():
            assert not m.name.startswith("/") and ".." not in Path(m.name).parts and not (m.issym() or m.islnk()), m.name
        t.extractall(dest)


head = git("rev-parse", "HEAD").strip()
main = git("merge-base", "HEAD", "origin/main").strip()
tip = git("rev-parse", "origin/main").strip()
assert not git("status", "--porcelain", "--untracked-files=no").strip(), "tracked changes in the worktree"
changed = git("diff", "--name-only", main, head).split()
moved = git("diff", "--name-only", main, tip).split()
assert not set(moved) & set(changed), sorted(set(moved) & set(changed))
out.mkdir(parents=True)
extract(git("archive", "--format=tar", head, binary=True), out / "repo")
(out / "diffs").mkdir()
(out / "diffs" / "main..HEAD.patch").write_bytes(git("diff", "--binary", main, head, binary=True))
ported = [p for p in changed if not p.startswith(DOCS + "/")]
(out / "diffs" / f"{OLD}..HEAD-ported-files.patch").write_bytes(git("diff", "--binary", OLD, head, "--", *ported, binary=True))
(out / "diffs" / f"{V1}..HEAD-model.patch").write_bytes(git("diff", "--binary", V1, head, "--", *MODEL_PATHS, binary=True))
ref_full = git("rev-parse", REF).strip()
extract(git("archive", "--format=tar", ref_full, "--", *REF_PATHS, binary=True), out / "reference" / f"src-{REF}")
(out / "reference" / "harness").mkdir(parents=True)
for name in ("ref-dump.test.ts", "ref-posterior.test.ts"):
    shutil.copy2(HARNESS / name, out / "reference" / "harness" / name)
for name in ("reference-dump.json", "reference-posteriors.json"):
    shutil.copy2(REFERENCE / name, out / "reference" / name)
(out / "candidate").mkdir()
for name in ("champion-build-feed.json", "augment-stats-feed.json"):
    shutil.copy2(CANDIDATE / name, out / "candidate" / name)
for src, dst in ((ARTIFACTS, "artifacts"), (V1_ARTIFACTS, "v1-artifacts")):
    (out / dst).mkdir()
    for name in FILES:
        shutil.copy2(src / name, out / dst / name)
(out / "current-catalog").mkdir()
for name in ("augments", "champions"):
    (out / "current-catalog" / f"{name}.json").write_bytes(git("show", f"{tip}:public/data/{name}.json", binary=True))
(out / "verifier").mkdir()
for name in ("verdict.json", "stdout.txt", "command.txt", "run.json"):
    shutil.copy2(verifier / name, out / "verifier" / name)
(out / "negative-controls").mkdir()
for d in sorted(p for p in negctl.iterdir() if p.is_dir() and (p / "verdict.json").exists()):
    (out / "negative-controls" / d.name).mkdir()
    for name in ("tamper.json", "verdict.json", "stdout.txt"):
        shutil.copy2(d / name, out / "negative-controls" / d.name / name)
for name in ("PROMPT.md", "review-output.schema.json"):
    shutil.copy2(W / DOCS / "review" / name, out / name)

pin = json.loads((out / "repo" / DOCS / "candidate-pin.json").read_text())
det = json.loads((out / "repo" / DOCS / "determinism" / "determinism.json").read_text())
for name in ("champion-build-feed.json", "augment-stats-feed.json"):
    assert sha(out / "candidate" / name) == pin["candidate"]["sha256"][name], name
for name in FILES[:2]:  # the bundle's free and member artifacts are every fresh compile's
    assert all(c["sha256"][name] == sha(out / "artifacts" / name) for c in det["compiles"]), name
verdict = json.loads((out / "verifier" / "verdict.json").read_text())
vrun = json.loads((out / "verifier" / "run.json").read_text())
neg = json.loads((out / "repo" / DOCS / "negative-controls" / "summary.json").read_text())
assert verdict["verdict"] == "PASS" and vrun["exit"] == 0 and vrun["head"] == head and not vrun["bundleScanned"], vrun
assert neg["caught"] == neg["of"] and {p.name for p in (out / "negative-controls").iterdir()} == set(neg["controls"])
assert all(sha(out / "negative-controls" / k / "verdict.json") == v["fullVerdictSha256"] for k, v in neg["controls"].items())
assert all(p.startswith(DOCS + "/") for p in git("diff", "--name-only", neg["head"], head).split()), neg["head"]
c29 = next(c for c in verdict["checks"] if c["n"] == 29)  # the verifier compiled with exactly this catalog and roster
assert c29["status"] == "PASS" and all(c29["evidence"][n] == sha(out / "current-catalog" / f"{n}.json") for n in ("augments", "champions")), c29
same = all(sha(out / "current-catalog" / f"{n}.json") == sha(out / "repo" / "public" / "data" / f"{n}.json") for n in ("augments", "champions"))
report = json.loads((out / "artifacts" / "presentation-report.json").read_text())
passed = sum(c["status"] == "PASS" for c in verdict["checks"])
index = f"""# Reviewer bundle: clean Model C integration (ARAMGG champion boards)

Frozen for the independent review. Read `PROMPT.md` for the task; this file maps the bundle.

| Path | What it is |
|---|---|
| `PROMPT.md` | The review task (the same bytes for every reviewer). |
| `review-output.schema.json` | The JSON schema of the reviewer's final answer. |
| `repo/` | `git archive` of the reviewed commit `{head}` (branch `integrate/aramgg-model-c`, cut from `main` at the merge base `{main}`). |
| `repo/{DOCS}/` | The review documents committed with the branch: `README.md`, `MODEL.md`, `CENSORING.md`, `KNOWN-CASES.md`, `candidate-pin.json`, `gates/` (tools, `gates.json`, `logs/`), `determinism/`, `analysis/`, `negative-controls/` (`negctl.py`, `summary.json`), `review/` (this review's tools). |
| `diffs/main..HEAD.patch` | Everything the branch changes on `main` (`{len(changed)}` files). |
| `diffs/{OLD}..HEAD-ported-files.patch` | The branch's code and test files against the contaminated branch's tip `{OLD}`, where they were written: what changed in the port. |
| `diffs/{V1}..HEAD-model.patch` | The compiler, its tests and its fixture against the first review's Model A (`{V1}`). |
| `candidate/` | The frozen candidate (paid run 36798238905, release 16.19.2): `champion-build-feed.json` and `augment-stats-feed.json`, pinned by `repo/{DOCS}/candidate-pin.json`. Paid-derived: review only, never published. |
| `artifacts/` | The compiler's output at `{head[:7]}` on that candidate with `repo/public/data/augments.json` and `repo/public/data/champions.json` (main's). |
| `v1-artifacts/` | Model A's output (`{V1}`) on the same inputs, for comparison only. |
| `current-catalog/` | `origin/main`'s catalog and roster at `{tip}`, when the bundle was frozen: {"byte-identical to `repo/public/data/`" if same else f"`main` has changed {len(moved)} files since the merge base, none a file the branch changes (`BUNDLE.json` `mainChangedSinceMergeBase`), and these differ from `repo/public/data/`; with them the compiler writes byte-identical free and member artifacts, the report equal but for its input hashes (`verifier/`, check 29)"}. |
| `reference/src-{REF}/` | The reference model's sources at `{ref_full}` (`buildChampionAugmentGrades` in `src/lib/champions/augment-grades.ts`, with `src/lib/score/`, `src/lib/decision/grade.ts`). |
| `reference/harness/`, `reference/reference-*.json` | The vitest files that dumped the reference in a disposable worktree at {REF} (network denied), the reference boards and its posterior means (IEEE-754 bits, hex) for every graded column. |
| `verifier/` | The deterministic verifier (`repo/scripts/verify_aramgg_present.py`) at `{head[:7]}` on exactly these files: `verdict.json` ({verdict['verdict']}, {passed}/{len(verdict['checks'])} checks), `stdout.txt`, `command.txt`, `run.json`. |
| `negative-controls/` | Each control's full verdict (`verdict.json`, `stdout.txt`) and its record (`tamper.json`), run at `{neg['head'][:7]}` (it differs from `{head[:7]}` only under `{DOCS}/`); the summary is `repo/{DOCS}/negative-controls/summary.json` ({neg['caught']}/{neg['of']} caught). |
| `BUNDLE.json` | The commits: reviewed head, `main`, the verifier's, the negative controls' and the gates' commits, the old branch's tip, Model A, the reference. |
| `MANIFEST.sha256` | sha256 of every file above. The bundle digest is the sha256 of this file. |
| `scratch/` | Empty and writable: the reviewer's working area. |

Report counts: {report['roster']['active']} active champions, {report['columns']['graded']}/{report['columns']['total']} columns graded,
{report['rows']['source']} source rows = {report['rows']['graded']} on boards + {sum(report['rows']['excluded'].values())} excluded.

Compile, from the bundle root:

```
/usr/bin/python3 -B repo/scripts/aramgg_present.py --feed candidate/champion-build-feed.json \\
    --augments repo/public/data/augments.json --champions repo/public/data/champions.json --out scratch/<dir>
```

The verifier ran on the build machine: it needs a git checkout, sandbox-exec and a second interpreter. Its exact
command, with that machine's paths, is `verifier/command.txt`; `verifier/run.json` records the commit, exit and times.
"""
(out / "INDEX.md").write_text(index)
(out / "BUNDLE.json").write_text(json.dumps({"head": head, "branch": "integrate/aramgg-model-c", "main": main,
                                              "originMain": tip, "mainChangedSinceMergeBase": moved,
                                              "changedFiles": changed, "verifierHead": vrun["head"],
                                              "negativeControlsHead": neg["head"], "gatesHead": vrun["gatesHead"],
                                              "oldBranchTip": git("rev-parse", OLD).strip(), "modelA": git("rev-parse", V1).strip(),
                                              "reference": ref_full}, indent=1) + "\n")
(out / "scratch").mkdir()
files = sorted(p for p in out.rglob("*") if p.is_file() and p.name != "MANIFEST.sha256")
(out / "MANIFEST.sha256").write_text("".join(f"{sha(p)}  {p.relative_to(out).as_posix()}\n" for p in files))
digest = sha(out / "MANIFEST.sha256")
for p in sorted(out.rglob("*"), reverse=True):
    if p.is_file():
        os.chmod(p, 0o444)
    elif p != out / "scratch":
        os.chmod(p, 0o555)
os.chmod(out, 0o555)
print(json.dumps({"bundle": str(out), "files": len(files), "bytes": sum(p.stat().st_size for p in files),
                  "digest": digest, "head": head, "main": main, "originMain": tip, "verifierHead": vrun["head"]}, indent=1))
