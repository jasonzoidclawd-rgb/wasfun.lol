"""Builds the frozen reviewer bundle of the ARAMGG data-ready review and prints its digest.

    python build_bundle.py OUT_DIR VERIFIER_DIR GATES_DIR NEGCTL_DIR [ARTIFACTS_DIR [PROMPT_DIR]]

OUT_DIR must not exist. Everything is copied in, MANIFEST.sha256 lists every other file, and the digest is the sha256
of MANIFEST.sha256. The tree is then made read-only except an empty scratch/ for the reviewer.
"""
import hashlib, io, json, os, shutil, subprocess, sys, tarfile
from pathlib import Path

W = Path("/Users/jason/Desktop/mayhem-oracle-worktrees/wasfun-aramgg-frozen-fix")
SP = Path("/private/tmp/claude-501/-Users-jason/86561ef0-14b5-4770-889d-0c3cddc3e3e0/scratchpad")
REF = "9831921"
REF_PATHS = ["src/lib/champions", "src/lib/score", "src/lib/decision/grade.ts", "src/lib/patch.ts",
             "src/lib/augments/broadcast-stats.ts", "src/lib/stats/kill-switch.ts", "src/lib/contracts/decision.ts"]
out, verifier, gates, negctl = (Path(a) for a in sys.argv[1:5])
ARTIFACTS = Path(sys.argv[5]) if len(sys.argv) > 5 else SP / "dr" / "run1"
SRC = Path(sys.argv[6]) if len(sys.argv) > 6 else SP / "dr" / "review-src"
assert not out.exists(), f"{out} exists"


def git(*args, binary=False):
    p = subprocess.run(["/usr/bin/git", "-C", str(W), *args], capture_output=True, check=True)
    return p.stdout if binary else p.stdout.decode()


def sha(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()


def extract(tar_bytes: bytes, dest: Path):
    with tarfile.open(fileobj=io.BytesIO(tar_bytes)) as t:
        for m in t.getmembers():
            assert not m.name.startswith("/") and ".." not in Path(m.name).parts and not (m.issym() or m.islnk()), m.name
        t.extractall(dest)


head = git("rev-parse", "HEAD").strip()
assert not git("status", "--porcelain", "--untracked-files=no").strip(), "tracked changes in the worktree"
out.mkdir(parents=True)
extract(git("archive", "--format=tar", head, binary=True), out / "repo")
ref_full = git("rev-parse", REF).strip()
extract(git("archive", "--format=tar", ref_full, "--", *REF_PATHS, binary=True), out / "reference" / "src-9831921")
(out / "reference" / "harness").mkdir(parents=True)
for name in ("ref-dump.test.ts", "ref-posterior.test.ts"):
    shutil.copy2(SP / "dr" / name, out / "reference" / "harness" / name)
for name in ("reference-dump.json", "reference-posteriors.json"):
    shutil.copy2(SP / "dr" / "ref" / name, out / "reference" / name)
(out / "candidate").mkdir()
for name in ("champion-build-feed.json", "augment-stats-feed.json"):
    shutil.copy2(W / ".frozen-fixed-r3" / name, out / "candidate" / name)
shutil.copytree(ARTIFACTS, out / "artifacts")
(out / "current-catalog").mkdir()
shutil.copy2(SP / "dr" / "variants" / "augments-origin_main.json", out / "current-catalog" / "augments.json")
shutil.copy2(SP / "dr" / "variants" / "champions-origin_main.json", out / "current-catalog" / "champions.json")
(out / "verifier").mkdir()
for name in ("verdict.json", "stdout.txt", "command.txt"):
    shutil.copy2(verifier / name, out / "verifier" / name)
shutil.copytree(gates, out / "gates")
shutil.copy2(SP / "dr" / "run-gates.sh", out / "gates" / "run-gates.sh")
(out / "negative-controls").mkdir()
for d in sorted(p for p in negctl.iterdir() if p.is_dir()):
    (out / "negative-controls" / d.name).mkdir()
    for name in ("tamper.json", "verdict.json", "stdout.txt"):
        shutil.copy2(d / name, out / "negative-controls" / d.name / name)
shutil.copy2(negctl / "summary.json", out / "negative-controls" / "summary.json")
shutil.copy2(SP / "dr" / "negctl.py", out / "negative-controls" / "negctl.py")
shutil.copy2(SRC / "PROMPT.md", out / "PROMPT.md")
shutil.copy2(SRC / "review-output.schema.json", out / "review-output.schema.json")

verdict = json.loads((out / "verifier" / "verdict.json").read_text())
report = json.loads((out / "artifacts" / "presentation-report.json").read_text())
neg = json.loads((out / "negative-controls" / "summary.json").read_text())
index = f"""# Reviewer bundle: ARAMGG champion-specific presentation data

Frozen for the independent review. Read `PROMPT.md` for the task; this file maps the bundle.

| Path | What it is |
|---|---|
| `PROMPT.md` | The review task (the same bytes for every reviewer). |
| `review-output.schema.json` | The JSON schema of the reviewer's final answer. |
| `repo/` | `git archive` of the reviewed commit `{head}` (branch `feature/aramgg-data-ready`). The base checkpoint is `d3c890ef5eb25fa674d6b710bccb4b9ab8ffc22e`; this branch adds only `repo/scripts/aramgg_present.py` (compiler), `repo/scripts/test_aramgg_present.py` + `repo/scripts/fixtures/aramgg_present/` (its unit tests, synthetic data), and `repo/scripts/verify_aramgg_present.py` (verifier). |
| `candidate/` | The frozen candidate: `champion-build-feed.json` (sha256 `{sha(out / 'candidate' / 'champion-build-feed.json')}`) and `augment-stats-feed.json` (the global feed, sha256 `{sha(out / 'candidate' / 'augment-stats-feed.json')}`). Pinned by `repo/docs/reviews/2026-10-02-pr77-frozen-consumer-replay/r3/fixed/sha256.txt` and `r3/identity/identity.json`. Paid-derived data: review only, never published. |
| `artifacts/` | The compiler's output on that candidate with `repo/public/data/augments.json` and `repo/public/data/champions.json`: `champion-augment-grades.json` (free), `champion-augment-evidence.json` (member), `presentation-report.json`. |
| `current-catalog/` | The catalog and roster production serves now (`origin/main` 545133a), which give byte-identical artifacts (verifier check 29). |
| `reference/src-9831921/` | The reference model's sources at `{ref_full}` (`buildChampionAugmentGrades` in `src/lib/champions/augment-grades.ts`, with `src/lib/score/lift.ts`, `close-npmle.ts`, `src/lib/decision/grade.ts`). |
| `reference/harness/` | The two vitest files that dumped the reference: copied into a disposable worktree at 9831921 as `src/lib/__tests__/zz-ref-*.test.ts`, run once each network-denied with `REF_FEED=candidate/champion-build-feed.json REF_CATALOG=repo/public/data/augments.json REF_CHAMPIONS=repo/public/data/champions.json`, then removed. |
| `reference/reference-dump.json` | Every roster champion's reference board, with the catalog as given (`asGiven`) and with the catalog's conflicting augmentIds removed (`conflictsRemoved`). |
| `reference/reference-posteriors.json` | The reference's posterior means (IEEE-754 bits, hex) of every graded column. |
| `verifier/` | The deterministic verifier's run on exactly these files: `verdict.json` ({verdict['verdict']}, {sum(c['status'] == 'PASS' for c in verdict['checks'])}/{len(verdict['checks'])} checks), `stdout.txt`, `command.txt`. |
| `gates/` | The repository gates: `run-gates.sh` (the runner), `sandbox-control.py`, `gates.json` (each gate's command, exit code, log sha256), `gates.tsv`, `logs/`. Base = `d3c890e` (worktree), head = `{head[:7]}`. |
| `negative-controls/` | `negctl.py` and {len(neg)} negative controls the verifier must FAIL: inputs tampered in one place, and the verifier run in a checkout of an earlier compiler commit; each `verdict.json` is the verifier's answer. {' '.join(f"{k} ({v['tamper']}): {v['verdict']} on checks {v['failedChecks']}." for k, v in neg.items())} |
| `MANIFEST.sha256` | sha256 of every file above. The bundle digest is the sha256 of this file. |
| `scratch/` | Empty and writable: the reviewer's working area. |

Report counts: {report['roster']['active']} active champions, {report['columns']['graded']}/{report['columns']['total']} columns graded,
{report['rows']['source']} source rows = {report['rows']['graded']} graded + {sum(report['rows']['excluded'].values())} excluded.

Commands (paths as on the build machine):

```
python3 scripts/aramgg_present.py --feed .frozen-fixed-r3/champion-build-feed.json \\
    --augments public/data/augments.json --champions public/data/champions.json --out <dir>
```

```
{(out / 'verifier' / 'command.txt').read_text().strip()}
```
"""
(out / "INDEX.md").write_text(index)
(out / "scratch").mkdir()

files = sorted(p for p in out.rglob("*") if p.is_file() and p.name != "MANIFEST.sha256")
lines = [f"{sha(p)}  {p.relative_to(out).as_posix()}" for p in files]
(out / "MANIFEST.sha256").write_text("\n".join(lines) + "\n")
digest = sha(out / "MANIFEST.sha256")
for p in sorted(out.rglob("*"), reverse=True):
    if p.is_file():
        os.chmod(p, 0o444)
    elif p != out / "scratch":
        os.chmod(p, 0o555)
os.chmod(out, 0o555)
print(json.dumps({"bundle": str(out), "files": len(files), "bytes": sum(p.stat().st_size for p in files),
                  "digest": digest, "head": head}, indent=1))
