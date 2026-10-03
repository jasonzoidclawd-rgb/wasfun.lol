#!/usr/bin/env python3
"""The ARAMGG presentation verifier: the presentation compiler's artifacts, checked from the frozen source up.

    python3 scripts/verify_aramgg_present.py --candidate DIR --artifacts DIR --reference FILE \\
        --reference-posteriors FILE --gates FILE --out FILE [--augments FILE] [--champions FILE] \\
        [--current-augments FILE --current-champions FILE] [--second-python EXE] [--bundle DIR]

It takes the compiler's word for nothing. It hashes the frozen candidate against the pins the frozen-consumer replay
committed (docs/reviews/2026-10-02-pr77-frozen-consumer-replay/r3); compiles it again twice in fresh directories, in
a sandbox that denies the network, under an audit hook that logs every file opened, module imported and socket made,
without the ARAMGG key or lane in the environment, the second time with --second-python and another hash seed;
grades and excludes every source row again with its own code; compares every board with the reference model's
(buildChampionAugmentGrades, src/lib/champions/augment-grades.ts at 9831921) and every posterior with the reference's
bit for bit; mutates the source to prove each fail-closed rule; and reads the record of the repository gates
(--gates: every log hashed, every count parsed, the base commit's counts beside the head's).

Inputs: --candidate holds champion-build-feed.json and augment-stats-feed.json. --artifacts holds the three files
the compiler wrote. --reference and --reference-posteriors are the reference model's dumps over the same inputs.
--current-augments and --current-champions are the catalog and roster production serves now, which must give the
same artifacts. --bundle is the committed review bundle, scanned for member evidence when given.

Verdict: PASS only when every check passes. A check that fails, or raises, makes the verdict FAIL; one that cannot
decide makes it NEEDS_REVIEW. Both block. Exit codes: 0 PASS · 1 FAIL · 2 NEEDS_REVIEW. --out gets
{"verdict", "checks": [{n, id, status, detail, evidence}], "blockers": [...]}; one line per check is printed.
"""

from __future__ import annotations

import argparse
import ast
import copy
import hashlib
import importlib.util
import json
import math
import os
import re
import shutil
import struct
import subprocess
import sys
import tempfile
from collections import Counter
from decimal import Decimal
from fractions import Fraction
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
COMPILER = ROOT / "scripts" / "aramgg_present.py"
REPLAY = ROOT / "docs" / "reviews" / "2026-10-02-pr77-frozen-consumer-replay" / "r3"
BUNDLE = "docs/reviews/2026-10-04-aramgg-data-ready/"
BASE = "d3c890ef5eb25fa674d6b710bccb4b9ab8ffc22e"  # fix/aramgg-frozen-consumers: the replay that froze the candidate
ADDED = ("scripts/aramgg_present.py", "scripts/test_aramgg_present.py", "scripts/verify_aramgg_present.py",
         "scripts/fixtures/aramgg_present/", BUNDLE)
FREE, EVIDENCE, REPORT = "champion-augment-grades.json", "champion-augment-evidence.json", "presentation-report.json"
FORBIDDEN_ENV = ("ARAMGG_DATA_API_KEY", "WASFUN_ARAMGG_LANE")
SANDBOX = "(version 1)(allow default)(deny network*)"
MIN_ENV = {"PATH": "/usr/bin:/bin", "LC_ALL": "C"}
RARITIES = ("prismatic", "gold", "silver")
GRADES = ("S+", "S", "A", "B", "C")
BANDS = (Fraction(1, 10), Fraction(3, 10), Fraction(6, 10), Fraction(85, 100))
PATCH = re.compile(r"[0-9]{1,2}\.[0-9]{1,2}(?:\.[0-9]{1,3})?")
CATEGORY = {
    "champion-not-in-roster": "other", "champion-identity-mismatch": "other",
    "unresolved-augment": "unresolved augment", "duplicate-in-champion": "duplicate", "catalog-conflict": "duplicate",
    "not-in-catalog": "unresolved augment", "not-live": "non-live", "rarity-mismatch": "other",
    "no-outcome": "missing wins/games", "invalid-outcome": "other", "rate-not-reproduced": "other",
    "invalid-patch": "invalid patch", "off-patch": "off patch", "invalid-population": "invalid population",
    "mixed-population": "other", "too-few-rows": "other",
}
COMPILER_IMPORTS = {"__future__", "argparse", "hashlib", "json", "math", "re", "struct", "sys", "pathlib"}
# Modules that can reach the network or start a process (urllib.parse and http.HTTPStatus are only text: pathlib
# imports urllib.parse).
NETWORK_MODULES = {"socket", "_socket", "ssl", "_ssl", "http.client", "http.server", "urllib.request", "urllib.response",
                   "ftplib", "smtplib", "poplib", "imaplib", "xmlrpc", "socketserver", "asyncio", "requests", "httpx",
                   "urllib3", "subprocess", "_posixsubprocess", "multiprocessing", "ctypes", "webbrowser"}
ENV_NAMES = {"environ", "getenv", "putenv", "environb", "expanduser", "home"}
FREE_KEYS = {"top": {"schemaVersion", "patch", "champions"}, "graded": {"champion", "patch", "status", "rarities"},
             "unavailable": {"champion", "patch", "status", "reason", "rarities"},
             "row": {"augmentId", "slug", "grade", "order"}}
EVIDENCE_KEYS = {"rarity", "grade", "order", "winRate", "wins", "games", "patch", "population", "appearanceRate",
                 "appearanceLabel", "appearancePopulation"}
EVIDENCE_NUMBER = re.compile(r'"(winRate|wins|games|appearanceRate|pickRate)"\s*:\s*-?[0-9]')
# The provider's documented populations (the feed's provenance.providerSourceClaim): tencent rows are CN, iesdev and
# aramgg-client-upload rows WORLD. A population is known only if it is one of these, exactly, and the feed declares it.
PROVIDER_POPULATIONS = {"tencent/CN", "iesdev/WORLD", "aramgg-client-upload/WORLD"}
PASS, FAIL, NEEDS_REVIEW = "PASS", "FAIL", "NEEDS_REVIEW"
EXIT = {PASS: 0, FAIL: 1, NEEDS_REVIEW: 2}

CHECKS = (
    (1, "source-hash"), (2, "no-network"), (3, "no-key-or-lane"), (4, "every-active-champion"),
    (5, "future-champion"), (6, "three-rarity-groups"), (7, "grade-vocabulary"), (8, "no-d-grade"),
    (9, "free-has-no-evidence"), (10, "member-evidence-denominator"), (11, "member-maps-to-free"),
    (12, "grade-order-identical"), (13, "champion-specific-only"), (14, "no-global-copy"), (15, "no-cross-patch"),
    (16, "no-unknown-population"), (17, "no-malformed-patch"), (18, "no-duplicate-identity"), (19, "determinism"),
    (20, "reference-parity"), (21, "every-champion-passes"), (22, "exclusions-reconcile"), (23, "no-hand-edit"),
    (24, "public-internal-boundary"), (25, "frozen-consumer-suite"), (26, "repo-gates"), (27, "source-counts"),
    (28, "refusals"), (29, "current-catalog"),
)
PER_CHAMPION = {4, 5, 6, 7, 9, 10, 11, 12, 13, 15, 16, 17, 18, 20}

# Runs the compiler as __main__ with an audit hook that writes every file opened, module imported, socket made and
# process started to the file named by its first argument.
AUDIT_WRAPPER = """\
import json, runpy, sys
log = open(sys.argv[1], "w")
WATCH = ("open", "import", "socket.", "subprocess.", "os.system", "os.exec", "os.spawn", "os.posix_spawn", "os.fork",
         "urllib.", "http.", "ftplib.", "smtplib.", "webbrowser.", "ctypes.")
def hook(event, args):
    if event.startswith(WATCH):
        log.write(json.dumps([event, [str(a) for a in args[:3]]]) + "\\n")
        log.flush()
sys.addaudithook(hook)
sys.argv = sys.argv[2:]
runpy.run_path(sys.argv[0], run_name="__main__")
"""

OWN_SOCKET_EVENTS: list = []


def _own_hook(event: str, args: tuple) -> None:
    if event.startswith("socket."):
        OWN_SOCKET_EVENTS.append(event)


def strict_json(raw: bytes, *, js: bool = False):
    """JSON with no key listed twice and no NaN; with js, every number a double (JavaScript's numbers)."""
    def pairs(items: list) -> dict:
        if len({k for k, _ in items}) != len(items):
            raise ValueError("a key is listed twice in one object")
        return dict(items)

    def constant(name: str):
        raise ValueError(f"{name} is not JSON")

    return json.loads(raw, object_pairs_hook=pairs, parse_constant=constant, **({"parse_int": float} if js else {}))


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def utf16(s: str) -> bytes:
    return s.encode("utf-16-be")


def lines(raw: bytes) -> dict:
    """champion -> entry, from a one-champion-per-line artifact."""
    return {c["champion"]: c for c in strict_json(raw)["champions"]}


def blom(k: int, n: int) -> str:
    """The k-th best of n at its Blom position (k - 3/8)/(n + 1/4), in exact arithmetic, in the bands."""
    q = min(max(Fraction(8 * k - 3, 8 * n + 2), Fraction(0)), Fraction(1))
    return next((g for g, upper in zip(GRADES, BANDS) if q < upper), GRADES[-1])


def decimal_places(x: float) -> int:
    exponent = Decimal(repr(float(x))).as_tuple().exponent
    return max(0, -exponent)


def reproduces(wr: float, wins: float, games: float) -> tuple[bool, bool]:
    """(exact, float): whether 100*wins/games is within half a unit of wr's last place (two at least) plus 1e-9,
    once in exact rational arithmetic on wr as written and once as the reference computes it in doubles."""
    places = max(2, decimal_places(wr))
    exact = abs(Fraction(100 * int(wins), int(games)) - Fraction(repr(float(wr)))) <= (
        Fraction(1, 2 * 10 ** places) + Fraction(1e-9))
    floating = abs((100 * wins) / games - wr) <= 0.5 * 10.0 ** -places + 1e-9
    return exact, floating


def population_known(value: object, declared: set) -> bool:
    return isinstance(value, str) and value in PROVIDER_POPULATIONS and value in declared


def bits(x: float) -> str:
    return struct.pack(">d", x).hex()


def git(*args: str) -> str:
    return subprocess.run(["/usr/bin/git", *args], cwd=ROOT, capture_output=True, text=True, check=True).stdout


def git_bytes(*args: str) -> bytes:
    return subprocess.run(["/usr/bin/git", *args], cwd=ROOT, capture_output=True, check=True).stdout


class Run:
    def __init__(self, name: str, exe: str, cwd: Path, out: Path, proc: subprocess.CompletedProcess, log: list):
        self.name, self.exe, self.cwd, self.out = name, exe, cwd, out
        self.code, self.stdout, self.stderr = proc.returncode, proc.stdout, proc.stderr
        self.files = {f.name: f.read_bytes() for f in sorted(out.iterdir())} if out.exists() else {}
        self.log = log

    def entries(self) -> tuple[dict, dict]:
        return lines(self.files[FREE]), lines(self.files[EVIDENCE])


class Verifier:
    def __init__(self, args: argparse.Namespace):
        self.args = args
        self.work = Path(tempfile.mkdtemp(prefix="verify-aramgg-present-"))
        self.sandboxed = Path("/usr/bin/sandbox-exec").exists()
        self.problems: dict = {}
        self.results: list = []
        self.prefix_cache: dict = {}
        self.runs: dict = {}
        self.undecidable: list = []

    # ── inputs ─────────────────────────────────────────────────────────────
    def load(self) -> None:
        a = self.args
        self.feed_path, self.global_path = a.candidate / "champion-build-feed.json", a.candidate / "augment-stats-feed.json"
        self.feed_raw, self.global_raw = self.feed_path.read_bytes(), self.global_path.read_bytes()
        self.feed, self.global_feed = strict_json(self.feed_raw, js=True), strict_json(self.global_raw, js=True)
        self.catalog_raw, self.roster_raw = a.augments.read_bytes(), a.champions.read_bytes()
        self.catalog = strict_json(self.catalog_raw, js=True)["augments"]
        self.roster = {c["slug"]: c for c in strict_json(self.roster_raw, js=True)["champions"]}
        self.patch = self.feed["patch"]
        self.declared = {f: set(self.feed["populations"][f]) for f in ("championAugmentWinRates", "championAugments")}
        self.art = {name: (a.artifacts / name).read_bytes() for name in (FREE, EVIDENCE, REPORT)}
        self.free, self.private = strict_json(self.art[FREE]), strict_json(self.art[EVIDENCE])
        self.report = strict_json(self.art[REPORT])
        self.free_by = {c["champion"]: c for c in self.free["champions"]}
        self.private_by = {c["champion"]: c for c in self.private["champions"]}
        self.ref = json.loads(a.reference.read_bytes())
        self.refpost = json.loads(a.reference_posteriors.read_bytes())
        self.gates = json.loads(a.gates.read_bytes())
        sys.dont_write_bytecode = True
        spec = importlib.util.spec_from_file_location("aramgg_present_under_test", COMPILER)
        self.mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.mod)
        self.cat_count = Counter(x.get("augmentId") for x in self.catalog if isinstance(x.get("augmentId"), str) and x["augmentId"])
        self.cat = {x["augmentId"]: x for x in self.catalog if self.cat_count.get(x.get("augmentId")) == 1}
        self.reasons, self.columns = self.reclassify()
        self.graded = {(s, r, x["augmentId"]): x for (s, r), col in self.columns.items() for x in col}
        self.source_rows = {}
        for slug, champ in self.feed["champions"].items():
            for row in champ.get("augments") or []:
                if isinstance(row.get("augmentId"), str):
                    self.source_rows.setdefault((slug, row["augmentId"]), []).append(row)
        complete = sorted((s for s in self.roster if all(self.free_by.get(s, {}).get("rarities", {}).get(r) for r in RARITIES)), key=utf16)
        self.x, self.y = complete[0], complete[1]
        inputs = (self.feed_path, a.augments, a.champions)
        self.runs["run1"] = self.compile("run1", *inputs, seed="1")
        self.runs["run2"] = self.compile("run2", *inputs, seed="2", python=a.second_python)

    def reclassify(self) -> tuple[Counter, dict]:
        """Every source row's fate by this verifier's own reading of the rules: (rows not graded by reason,
        (champion, rarity) -> the rows graded)."""
        reasons: Counter = Counter({r: 0 for r in CATEGORY})
        columns: dict = {}
        for slug, champ in self.feed["champions"].items():
            rows = champ.get("augments") or []
            if slug not in self.roster:
                reasons["champion-not-in-roster"] += len(rows)
                continue
            if not (isinstance(champ.get("sourceSlug"), str) and champ["sourceSlug"] and champ["sourceSlug"] == self.roster[slug].get("id")):
                reasons["champion-identity-mismatch"] += len(rows)
                continue
            listed = Counter(r.get("augmentId") for r in rows if isinstance(r.get("augmentId"), str))
            kept: dict = {r: [] for r in RARITIES}
            for row in rows:
                why = self.reason(row, listed)
                if why:
                    reasons[why] += 1
                else:
                    kept[row["rarity"]].append(row)
            for rarity, col in kept.items():
                if len({r["winRatePopulation"] for r in col}) > 1:
                    reasons["mixed-population"] += len(col)
                elif len(col) < 2:
                    reasons["too-few-rows"] += len(col)
                else:
                    columns[(slug, rarity)] = col
        return reasons, columns

    def reason(self, row: dict, listed: Counter) -> str | None:
        aid = row.get("augmentId")
        if not (isinstance(aid, str) and aid):
            return "unresolved-augment"
        if listed[aid] > 1:
            return "duplicate-in-champion"
        if self.cat_count.get(aid, 0) > 1:
            return "catalog-conflict"
        entry = self.cat.get(aid)
        if entry is None:
            return "not-in-catalog"
        if (entry.get("availability") or {}).get("status") != "confirmed_live":
            return "not-live"
        if row.get("rarity") not in RARITIES or entry.get("rarity") != row.get("rarity"):
            return "rarity-mismatch"
        wr, wins, games = row.get("winRate"), row.get("wins"), row.get("games")
        if wr is None or wins is None or games is None:
            return "no-outcome"
        if not (type(wr) is float and math.isfinite(wr) and type(wins) is float and type(games) is float
                and wins.is_integer() and games.is_integer() and games > 0 and 0 <= wins <= games):
            return "invalid-outcome"
        exact, floating = reproduces(wr, wins, games)
        if exact != floating:
            self.undecidable.append(row)
        if not floating:
            return "rate-not-reproduced"
        patch = row.get("winRatePatch")
        if not (isinstance(patch, str) and PATCH.fullmatch(patch)):
            return "invalid-patch"
        if patch != self.patch:
            return "off-patch"
        if not population_known(row.get("winRatePopulation"), self.declared["championAugmentWinRates"]):
            return "invalid-population"
        return None

    # ── compiling ──────────────────────────────────────────────────────────
    def compile(self, name: str, feed: Path, augments: Path, champions: Path, *, seed: str = "0",
                python: str | None = None) -> Run:
        d = self.work / "runs" / name
        d.mkdir(parents=True)
        out, events = d / "out", d / "audit.jsonl"
        exe = python or sys.executable
        cmd = [exe, "-s", "-B", "-c", AUDIT_WRAPPER, str(events), str(COMPILER), "--feed", str(feed),
               "--augments", str(augments), "--champions", str(champions), "--out", str(out)]
        if self.sandboxed:
            cmd = ["/usr/bin/sandbox-exec", "-p", SANDBOX, *cmd]
        proc = subprocess.run(cmd, cwd=d, env={**MIN_ENV, "PYTHONHASHSEED": seed}, capture_output=True, text=True,
                              timeout=1800)
        log = [json.loads(line) for line in events.read_text().splitlines()] if events.exists() else []
        return Run(name, exe, d, out, proc, log)

    def mutant(self, name: str, slugs: list, mutate=None, roster_extra: tuple = (), raw=None, roster_mutate=None) -> Run:
        """The compiler over a feed of only these champions, changed by mutate(feed) (and their roster entries by
        roster_mutate(roster)); or over raw feed text."""
        d = self.work / "inputs" / name
        d.mkdir(parents=True)
        feed = copy.deepcopy({k: v for k, v in self.feed.items() if k != "champions"})
        feed["champions"] = {s: copy.deepcopy(self.feed["champions"][s]) for s in slugs if s in self.feed["champions"]}
        if mutate:
            mutate(feed)
        (d / "feed.json").write_text(raw(feed) if raw else json.dumps(feed))
        roster = copy.deepcopy([self.roster[s] for s in slugs if s in self.roster]) + list(roster_extra)
        if roster_mutate:
            roster_mutate(roster)
        (d / "champions.json").write_text(json.dumps({"champions": roster}))
        return self.compile(name, d / "feed.json", self.args.augments, d / "champions.json")

    def rows_of(self, feed: dict, slug: str) -> list:
        return feed["champions"][slug]["augments"]

    def prefixes(self, exe: str) -> list:
        if exe not in self.prefix_cache:
            code = "import json, sys; print(json.dumps([sys.prefix, sys.base_prefix, sys.exec_prefix, sys.base_exec_prefix]))"
            out = subprocess.run([exe, "-s", "-B", "-c", code], env=MIN_ENV, capture_output=True, text=True, check=True)
            self.prefix_cache[exe] = sorted({os.path.realpath(p) for p in json.loads(out.stdout)})
        return self.prefix_cache[exe]

    def audit(self, run: Run, inputs: tuple) -> dict:
        allowed = {os.path.realpath(p) for p in (*inputs, COMPILER)}
        out = os.path.realpath(run.out)
        prefixes = self.prefixes(run.exe)
        read, wrote, foreign, network, modules = set(), set(), set(), [], set()
        for event, args in run.log:
            if event == "import":
                modules.add(args[0])
            elif event == "open":
                if args[0].isdigit():
                    continue
                real = os.path.realpath(os.path.join(run.cwd, args[0]))
                if real in allowed:
                    read.add(os.path.basename(real))
                elif real.startswith(out + os.sep):
                    wrote.add(os.path.basename(real))
                elif not any(real == p or real.startswith(p + os.sep) for p in prefixes):
                    foreign.add(real)
            else:
                network.append(event)
        reaching = sorted(m for m in modules if any(m == n or m.startswith(n + ".") for n in NETWORK_MODULES))
        return {"read": sorted(read), "wrote": sorted(wrote), "foreign": sorted(foreign), "processOrNetwork": network,
                "networkModules": reaching, "modules": len(modules)}

    # ── helpers ────────────────────────────────────────────────────────────
    def flag(self, n: int, slug: str, problem: str) -> None:
        self.problems.setdefault(slug, []).append(f"{n}: {problem}")

    def free_rows(self, slug: str) -> list:
        c = self.free_by.get(slug) or {}
        return [(rarity, row) for rarity in RARITIES for row in (c.get("rarities") or {}).get(rarity) or []]

    def zero(self, run: Run, slug: str) -> list:
        """Problems unless the run compiled, graded nothing for slug, and left the control champion as it was."""
        if run.code != 0:
            return [f"{run.name}: exit {run.code}: {run.stderr.strip()[:200]}"]
        free, private = run.entries()
        problems = []
        if sum(len(v) for v in free[slug]["rarities"].values()) or private[slug]["rows"]:
            problems.append(f"{run.name}: {slug} still graded")
        elif free[slug].get("status") != "unavailable":
            problems.append(f"{run.name}: {slug} has no grade but status {free[slug].get('status')!r}")
        if self.y in free and (free[self.y] != self.free_by[self.y] or private[self.y] != self.private_by[self.y]):
            problems.append(f"{run.name}: control {self.y} changed")
        return problems

    def refused(self, run: Run) -> list:
        if run.code == 2 and not run.files and run.stderr.startswith("REFUSED:"):
            return []
        return [f"{run.name}: exit {run.code}, wrote {sorted(run.files)}, stderr {run.stderr.strip()[:160]!r}"]

    def gate(self, gid: str) -> dict:
        found = [g for g in self.gates.get("gates", []) if g.get("id") == gid]
        if len(found) != 1:
            raise KeyError(f"gate {gid} recorded {len(found)} times")
        g = found[0]
        log = (self.args.gates.parent / g["log"]).read_bytes()
        if sha256(log) != g["sha256"]:
            raise ValueError(f"gate {gid}: log sha256 differs from the record")
        return {**g, "text": log.decode("utf-8", "replace")}

    @staticmethod
    def vitest_counts(text: str) -> dict:
        files = re.search(r"Test Files\s+([^\n]*?)\((\d+)\)", text)
        tests = re.search(r"\n\s+Tests\s+([^\n]*?)\((\d+)\)", text)
        if not files or not tests:
            raise ValueError("no vitest summary in the log")

        def count(m, word):
            got = re.search(rf"(\d+) {word}", m.group(1))
            return int(got.group(1)) if got else 0
        out = {"files": int(files.group(2)), "filesFailed": count(files, "failed"), "tests": int(tests.group(2)),
               **{w: count(tests, w) for w in ("passed", "failed", "skipped", "todo")}}
        out["green"] = out["failed"] == 0 and out["filesFailed"] == 0 and out["passed"] + out["skipped"] + out["todo"] == out["tests"]
        return out

    @staticmethod
    def unittest_counts(text: str) -> dict:
        ran = re.findall(r"^Ran (\d+) tests? in", text, re.M)
        if len(ran) != 1:
            raise ValueError(f"{len(ran)} unittest summaries in the log")
        ok = re.search(r"^OK(?: \((.*)\))?$", text, re.M)
        return {"tests": int(ran[0]), "ok": bool(ok), "notes": ok.group(1) if ok and ok.group(1) else None}

    # ── the checks ─────────────────────────────────────────────────────────
    def check_source_hash(self):
        pins = dict(reversed(line.split()) for line in (REPLAY / "fixed" / "sha256.txt").read_text().splitlines() if line.strip())
        identity = json.loads((REPLAY / "identity" / "identity.json").read_text())["candidate"]["sha256"]
        got = {"champion-build-feed.json": sha256(self.feed_raw), "augment-stats-feed.json": sha256(self.global_raw)}
        bad = [n for n, h in got.items() if pins.get(n) != h or identity.get(n) != h]
        inputs = self.report.get("inputs") or {}
        own = {"feed": got["champion-build-feed.json"], "augments": sha256(self.catalog_raw),
               "champions": sha256(self.roster_raw), "compiler": sha256(COMPILER.read_bytes())}
        if inputs != own:
            bad.append(f"report inputs {inputs} are not the inputs given {own}")
        evidence = {"candidate": got, "pinnedBy": ["r3/fixed/sha256.txt", "r3/identity/identity.json candidate.sha256"],
                    "inputs": own}
        return (FAIL if bad else PASS), (f"differs: {bad}" if bad else "candidate feeds equal the r3 pins; the report names these inputs"), evidence

    def check_no_network(self):
        tree = ast.parse(COMPILER.read_text())
        imports = set()
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                imports |= {a.name.split(".")[0] for a in node.names}
            elif isinstance(node, ast.ImportFrom):
                imports.add((node.module or "").split(".")[0])
        names = {n.attr for n in ast.walk(tree) if isinstance(n, ast.Attribute)} | {n.id for n in ast.walk(tree) if isinstance(n, ast.Name)}
        problems = []
        if imports - COMPILER_IMPORTS:
            problems.append(f"compiler imports {sorted(imports - COMPILER_IMPORTS)}")
        if names & ({"__import__", "exec", "eval", "importlib", "socket", "urlopen"} | ENV_NAMES):
            problems.append(f"compiler names {sorted(names & ({'__import__', 'exec', 'eval', 'importlib', 'socket', 'urlopen'} | ENV_NAMES))}")
        control = None
        if self.sandboxed:
            code = "import socket\ns = socket.socket()\ns.settimeout(5)\ns.connect(('192.0.2.1', 9))"
            p = subprocess.run(["/usr/bin/sandbox-exec", "-p", SANDBOX, sys.executable, "-s", "-B", "-c", code],
                               env=MIN_ENV, capture_output=True, text=True, timeout=60)
            control = {"exit": p.returncode, "error": (p.stderr.strip().splitlines() or [""])[-1]}
            if p.returncode == 0 or "PermissionError" not in p.stderr or "Operation not permitted" not in p.stderr:
                problems.append(f"the sandbox did not deny a connect: {control}")
        inputs = (self.feed_path, self.args.augments, self.args.champions)
        audits = {}
        for name in ("run1", "run2"):
            run = self.runs[name]
            audits[name] = self.audit(run, inputs)
            if run.code != 0:
                problems.append(f"{name} exit {run.code}")
            for key in ("foreign", "processOrNetwork", "networkModules"):
                if audits[name][key]:
                    problems.append(f"{name} {key}: {audits[name][key][:10]}")
            if audits[name]["read"] != sorted({p.name for p in (*inputs, COMPILER)}):
                problems.append(f"{name} read {audits[name]['read']}")
        if OWN_SOCKET_EVENTS:
            problems.append(f"this verifier made sockets: {OWN_SOCKET_EVENTS[:5]}")
        evidence = {"compilerImports": sorted(imports), "sandbox": SANDBOX if self.sandboxed else None,
                    "sandboxControl": control, "audit": audits, "verifierSocketEvents": len(OWN_SOCKET_EVENTS)}
        if problems:
            return FAIL, "; ".join(problems), evidence
        if not self.sandboxed:
            return NEEDS_REVIEW, "no sandbox-exec on this machine: the audit log alone shows no socket", evidence
        return PASS, "both compiles ran network-denied (the control connect got EPERM); they opened only their three inputs, the compiler and --out, imported no network module, made no socket or process", evidence

    def check_no_key_or_lane(self):
        here = {v: v in os.environ for v in FORBIDDEN_ENV}
        gates_env = self.gates.get("env") or {}
        problems = [f"{v} is set for this verifier" for v, s in here.items() if s]
        problems += [f"{v} was not absent in the gates environment" for v in FORBIDDEN_ENV if gates_env.get(v) != "absent"]
        problems += [f"gate {g.get('id')} ran without proof the key and lane were absent"
                     for g in self.gates.get("gates", []) if g.get("envAbsent") is not True]
        problems += [f"gate {g.get('id')} ran outside the sandbox" for g in self.gates.get("gates", []) if g.get("networkDenied") is not True]
        try:  # the gates' sandbox allows loopback only: its control must have been refused an outside connect and a lookup
            control = self.gate("sandbox-control")
            if control["exit"] != 0 or not all(s in control["text"] for s in (
                    "outside connect 192.0.2.1:9 denied: [Errno 1] Operation not permitted", "name lookup example.com denied: [Errno")):
                problems.append("the gates' sandbox control did not show the network denied")
        except (KeyError, ValueError, OSError) as e:
            problems.append(str(e))
        evidence = {"verifier": {v: ("set" if s else "absent") for v, s in here.items()}, "compileEnvironment": sorted(MIN_ENV) + ["PYTHONHASHSEED"],
                    "gates": gates_env, "gatesSandbox": self.gates.get("sandbox"), "compilerReadsEnvironment": False}
        return (FAIL if problems else PASS), ("; ".join(problems) or "absent here, in every gate and in each compile's environment; every gate ran in a sandbox that refused its control an outside connect and a name lookup; the compiler names no environment API"), evidence

    def check_every_active_champion(self):
        roster = sorted(self.roster, key=utf16)
        problems = []
        for name, doc in (("free", self.free), ("member", self.private)):
            got = [c["champion"] for c in doc["champions"]]
            if got != roster:
                problems.append(f"{name} champions {len(got)} are not the roster's {len(roster)} in order")
                for s in set(roster) ^ set(got):
                    self.flag(4, s, f"in one of roster / {name} only")
        if self.report["roster"]["active"] != len(roster):
            problems.append("report roster.active differs")
        for s in roster:
            c = self.free_by.get(s) or {}
            has = any((c.get("rarities") or {}).get(r) for r in RARITIES)
            if (c.get("status") == "graded") != has:
                problems.append(f"{s}: status {c.get('status')!r} with {'some' if has else 'no'} graded rows")
                self.flag(4, s, "status does not say whether it has grades")
        unavailable = sorted(s for s in roster if (self.free_by.get(s) or {}).get("status") != "graded")
        evidence = {"active": len(roster), "graded": len(roster) - len(unavailable), "unavailable": unavailable,
                    "rosterSha256": sha256(self.roster_raw)}
        return (FAIL if problems else PASS), ("; ".join(problems) or f"{len(roster)} of {len(roster)} roster champions have free and member output, in roster order; a champion is graded exactly when it has a graded row"), evidence

    def check_future_champion(self):
        problems = []
        future = {"slug": "zz-future-champion", "id": "future-174", "name": "Future Champion"}
        d = self.work / "inputs" / "future-roster"
        d.mkdir(parents=True)
        roster_doc = strict_json(self.roster_raw, js=True)
        roster_doc["champions"].append(future)
        (d / "champions.json").write_text(json.dumps(roster_doc))
        run = self.compile("future-roster", self.feed_path, self.args.augments, d / "champions.json")
        if run.code != 0:
            problems.append(f"future-roster exit {run.code}")
        else:
            free, private = run.entries()
            want = {"champion": future["slug"], "patch": self.patch, "status": "unavailable", "reason": "no-champion",
                    "rarities": {r: [] for r in RARITIES}}
            if free.get(future["slug"]) != want or private.get(future["slug"]) != {"champion": future["slug"], "rows": {}}:
                problems.append(f"the unknown champion got {free.get(future['slug'])}")
            changed = [s for s in self.roster if free.get(s) != self.free_by.get(s) or private.get(s) != self.private_by.get(s)]
            if changed:
                problems.append(f"adding a champion changed {changed[:5]}")
            if len(free) != len(self.roster) + 1:
                problems.append(f"{len(free)} champions out of {len(self.roster) + 1}")
        clone = {"slug": "zz-future-graded", "id": "future-175", "name": "Future Graded"}

        def add_clone(feed):
            feed["champions"][clone["slug"]] = {**copy.deepcopy(feed["champions"][self.x]), "sourceSlug": clone["id"]}
        run2 = self.mutant("future-graded", [self.x], add_clone, roster_extra=(clone,))
        if run2.code != 0:
            problems.append(f"future-graded exit {run2.code}")
        else:
            free, private = run2.entries()
            got_free, got_private = free.get(clone["slug"], {}), private.get(clone["slug"], {})
            if got_free.get("rarities") != self.free_by[self.x]["rarities"] or got_free.get("status") != "graded":
                problems.append("a new champion with rows was not graded like the same rows")
            if got_private.get("rows") != self.private_by[self.x]["rows"]:
                problems.append("a new champion's member rows differ from the same rows'")
        evidence = {"unknownChampion": future, "gradedNewChampion": {**clone, "rowsFrom": self.x},
                    "compilerChange": "none: the roster file is the only input changed"}
        return (FAIL if problems else PASS), ("; ".join(problems) or "a 174th roster champion absent from the feed gets three empty groups and no evidence, nothing else moves; one present in the feed is graded with no code change"), evidence

    def check_three_rarity_groups(self):
        bad = []
        for slug, c in self.free_by.items():
            groups = c.get("rarities")
            if not isinstance(groups, dict) or list(groups) != list(RARITIES) or not all(isinstance(g, list) for g in groups.values()):
                bad.append(slug)
                self.flag(6, slug, "rarity groups are not prismatic, gold, silver")
                continue
            for rarity, rows in groups.items():
                if [r.get("order") for r in rows] != list(range(1, len(rows) + 1)):
                    bad.append(slug)
                    self.flag(6, slug, f"{rarity} order is not 1..n")
                for r in rows:
                    if (self.cat.get(r.get("augmentId")) or {}).get("rarity") != rarity:
                        bad.append(slug)
                        self.flag(6, slug, f"{r.get('augmentId')} is not {rarity} in the catalog")
        counts = Counter(f"{r}:{'graded' if c['rarities'][r] else 'empty'}" for c in self.free_by.values() for r in RARITIES)
        return (FAIL if bad else PASS), (f"{len(set(bad))} champions malformed" if bad else f"every champion has prismatic, gold and silver groups, orders 1..n, each augment of its group's catalog rarity"), {"columns": dict(sorted(counts.items()))}

    def check_grade_vocabulary(self):
        seen = Counter(row.get("grade") for s in self.free_by for _, row in self.free_rows(s))
        seen_private = Counter(x.get("grade") for c in self.private_by.values() for x in c["rows"].values())
        problems = [g for g in set(seen) | set(seen_private) if g not in GRADES]
        for s in self.free_by:
            for _, row in self.free_rows(s):
                if row.get("grade") not in GRADES:
                    self.flag(7, s, f"grade {row.get('grade')!r}")
        report = self.report["grades"]
        if list(report["all"]) != list(GRADES) or any(list(v) != list(GRADES) for v in report["byRarity"].values()):
            problems.append("report grade keys")
        if dict(seen) != {g: n for g, n in report["all"].items() if n}:
            problems.append("report grade counts differ from the free rows")
        return (FAIL if problems else PASS), (f"outside the vocabulary: {problems}" if problems else "every grade is S+, S, A, B or C"), {"free": {g: seen.get(g, 0) for g in GRADES}, "byRarity": report["byRarity"]}

    def check_no_d_grade(self):
        found = [s for s in self.free_by for _, row in self.free_rows(s) if row.get("grade") == "D"]
        raw = [n for n in (FREE, EVIDENCE) if b'"grade":"D"' in self.art[n]]
        produced = sorted({self.mod.grade(k, n) for n in range(1, 401) for k in range(1, n + 1)})
        problems = found + raw + (["the compiler can grade outside S+..C"] if set(produced) - set(GRADES) else [])
        for s in set(found):
            self.flag(8, s, "a D grade")
        return (FAIL if problems else PASS), (f"D found: {problems[:5]}" if problems else "no D in either artifact, and the compiler's grade() gives only S+..C for every k <= n <= 400"), {"gradesProduced": produced}

    def check_free_has_no_evidence(self):
        problems = []
        if set(self.free) != FREE_KEYS["top"] or self.free.get("schemaVersion") != 1 or self.free.get("patch") != self.patch:
            problems.append(f"top-level keys {sorted(self.free)}")
        numbers = Counter()
        for c in self.free["champions"]:
            slug = c.get("champion")
            kind = c.get("status")
            keys = FREE_KEYS.get(kind if kind in ("graded", "unavailable") else "", set())
            if set(c) != keys or c.get("patch") != self.patch or (kind == "unavailable" and c.get("reason") not in ("no-champion", "identity-mismatch", "no-graded-rows")):
                problems.append(f"{slug}: keys {sorted(c)}")
                self.flag(9, slug, "champion keys")
            for rarity, row in self.free_rows(slug):
                entry = self.cat.get(row.get("augmentId")) or {}
                ok = (set(row) == FREE_KEYS["row"] and isinstance(row["augmentId"], str) and row["slug"] == entry.get("slug")
                      and row["grade"] in GRADES and type(row["order"]) is int)
                if not ok:
                    problems.append(f"{slug}/{rarity}: row {row}")
                    self.flag(9, slug, "row is not identity and rank")
                numbers["order"] += 1
        evidence = {"keys": {k: sorted(v) for k, v in FREE_KEYS.items()}, "numbersPublished": dict(numbers),
                    "valueSources": "augmentId and slug from the catalog, grade from the five letters, order an integer rank; nothing else",
                    "recoverable": "per row only the rank of the posterior mean within its column: no rate, count, population or model value"}
        return (FAIL if problems else PASS), ("; ".join(problems[:5]) or "the free artifact holds identity, rarity, grade and order only: no rate, Seen, wins, games, population, confidence or model value"), evidence

    def check_member_evidence_denominator(self):
        problems = []
        appearance = self.private.get("appearance") or {}
        if appearance.get("label") != "Seen" or "not defined" not in appearance.get("denominator", ""):
            problems.append(f"appearance statement {appearance}")
        unit = ((self.feed.get("units") or {}).get("appearanceRate") or {}).get("status")
        keys = set()
        rows = 0
        for slug, c in self.private_by.items():
            for aid, x in c["rows"].items():
                rows += 1
                keys |= set(x)
                src = self.source_rows.get((slug, aid), [])
                why = None
                if set(x) != EVIDENCE_KEYS:
                    why = f"keys {sorted(x)}"
                elif len(src) != 1:
                    why = f"{len(src)} source rows"
                elif not (type(x["wins"]) is int and type(x["games"]) is int and 0 <= x["wins"] <= x["games"] and x["games"] > 0):
                    why = "wins/games are not counts"
                elif not reproduces(float(x["winRate"]), float(x["wins"]), float(x["games"]))[0]:
                    why = "wins/games do not reproduce winRate"
                else:
                    s = src[0]
                    seen, where = s.get("appearanceRate"), s.get("population")
                    stated = population_known(where, self.declared["championAugments"])
                    want = seen if stated and isinstance(seen, float) and math.isfinite(seen) and 0 <= seen <= 100 else None
                    if (x["winRate"], x["wins"], x["games"], x["patch"], x["population"]) != (
                            s["winRate"], s["wins"], s["games"], s["winRatePatch"], s["winRatePopulation"]):
                        why = "evidence differs from its source row"
                    elif x["appearanceLabel"] != "Seen" or x["appearanceRate"] != want or x["appearancePopulation"] != (where if stated else None):
                        why = "appearance is not its source row's (shown only on a known, declared population, as a percentage) or not labelled Seen"
                    elif x["patch"] != self.patch or not population_known(x["population"], self.declared["championAugmentWinRates"]):
                        why = "patch or population"
                if why:
                    problems.append(f"{slug}/{aid}: {why}")
                    self.flag(10, slug, f"{aid}: {why}")
        text = self.art[EVIDENCE].decode()
        if re.search(r'"(pickRate|pick_rate|PR|pr)"\s*:', text):
            problems.append("a pick-rate key in the member artifact")
        run = self.mutant("appearance-population-unknown", [self.x, self.y],
                          lambda feed: [r.update(population="unknown/unknown") for r in self.rows_of(feed, self.x)])
        if run.code != 0:
            problems.append(f"appearance-population-unknown exit {run.code}")
        else:
            free, private = run.entries()
            if free[self.x] != self.free_by[self.x] or set(private[self.x]["rows"]) != set(self.private_by[self.x]["rows"]):
                problems.append("an appearance population changed the grades")
            if any(x["appearanceRate"] is not None or x["appearancePopulation"] is not None for x in private[self.x]["rows"].values()):
                problems.append("a Seen value on an unknown population was shown")
        evidence = {"rows": rows, "fields": sorted(keys), "feedAppearanceUnit": unit, "appearancePopulationsDeclared": sorted(self.declared["championAugments"]),
                    "mutation": f"{self.x}'s rows on an unknown appearance population: same grades, Seen withheld",
                    "label": "Seen: the feed states the appearance denominator is not defined by the provider, so it is never called PR"}
        return (FAIL if problems else PASS), ("; ".join(problems[:5]) or f"{rows} member rows: whole wins/games that reproduce winRate, each equal to its one source row on the feed's patch and a known, declared population; appearance labelled Seen, never PR, and withheld unless its population is known and declared"), evidence

    def check_member_maps_to_free(self):
        problems = []
        for slug in self.roster:
            free_ids = {row["augmentId"]: rarity for rarity, row in self.free_rows(slug)}
            rows = (self.private_by.get(slug) or {}).get("rows", {})
            if set(free_ids) != set(rows):
                problems.append(slug)
                self.flag(11, slug, f"member ids differ from free ids by {sorted(set(free_ids) ^ set(rows))[:5]}")
                continue
            for aid, rarity in free_ids.items():
                if rows[aid]["rarity"] != rarity:
                    problems.append(slug)
                    self.flag(11, slug, f"{aid} rarity differs")
        total = sum(len(c["rows"]) for c in self.private_by.values())
        return (FAIL if problems else PASS), (f"{len(set(problems))} champions differ" if problems else f"every one of {total} member rows is a free row of the same champion and rarity, and every free row has one"), {"memberRows": total, "freeRows": sum(len(self.free_rows(s)) for s in self.free_by)}

    def check_grade_order_identical(self):
        problems = []
        for slug in self.free_by:
            rows = (self.private_by.get(slug) or {}).get("rows", {})
            for rarity in RARITIES:
                group = self.free_by[slug]["rarities"][rarity]
                for row in group:
                    x = rows.get(row["augmentId"]) or {}
                    if (x.get("grade"), x.get("order")) != (row["grade"], row["order"]):
                        problems.append(f"{slug}/{row['augmentId']}")
                        self.flag(12, slug, f"{row['augmentId']} member grade/order differ")
                    if row["grade"] != blom(row["order"], len(group)):
                        problems.append(f"{slug}/{row['augmentId']} grade is not the band of its order")
                        self.flag(12, slug, f"{row['augmentId']} grade is not blom(order, n)")
        disagree = [(k, n) for n in range(1, 401) for k in range(1, n + 1) if self.mod.grade(k, n) != blom(k, n)]
        if disagree:
            problems.append(f"the compiler's grade() differs from exact Blom bands at {disagree[:5]}")
        return (FAIL if problems else PASS), ("; ".join(problems[:5]) or "member grade and order equal the free row's; every grade is the exact Blom band of its order; the compiler's float grade() equals exact arithmetic for every k <= n <= 400"), {"exactCheckUpTo": 400}

    def check_champion_specific_only(self):
        problems = []
        semantics = ((self.feed.get("semantics") or {}).get("augments[].winRate") or {})
        if semantics.get("status") != "champion-specific":
            problems.append(f"feed semantics {semantics.get('status')!r}")
        own = self.feed.get("populations", {}).get("championAugmentWinRates", {})
        for slug, c in self.private_by.items():
            champ = self.feed["champions"].get(slug) or {}
            if c["rows"] and not (isinstance(champ.get("sourceSlug"), str) and champ["sourceSlug"] and champ["sourceSlug"] == self.roster[slug].get("id")):
                problems.append(f"{slug}: feed identity {champ.get('sourceSlug')} is not roster {self.roster[slug].get('id')}")
                self.flag(13, slug, "identity")
            for aid, x in c["rows"].items():
                if len(self.source_rows.get((slug, aid), [])) != 1 or x["population"] not in own:
                    problems.append(f"{slug}/{aid}")
                    self.flag(13, slug, f"{aid} is not one row of its own champion")
        for status in ("global-copy", "mixed"):
            run = self.mutant(f"semantics-{status}", [self.x, self.y],
                              lambda feed, s=status: feed["semantics"]["augments[].winRate"].update(status=s))
            problems += self.refused(run)
        for name, mutate, roster_mutate in (
                ("identity-mismatch", lambda feed: feed["champions"][self.x].update(sourceSlug=self.roster[self.y]["id"]), None),
                ("identity-missing-in-feed", lambda feed: feed["champions"][self.x].pop("sourceSlug"), None),
                ("identity-missing-in-roster", None, lambda roster: next(c for c in roster if c["slug"] == self.x).pop("id"))):
            run = self.mutant(name, [self.x, self.y], mutate, roster_mutate=roster_mutate)
            if run.code != 0:
                problems.append(f"{name} exit {run.code}")
                continue
            free, private = run.entries()
            if free[self.x].get("status") != "unavailable" or free[self.x].get("reason") != "identity-mismatch" or private[self.x]["rows"]:
                problems.append(f"{name}: {self.x} was not made unavailable")
            if free[self.y] != self.free_by[self.y]:
                problems.append(f"{name}: control changed")
        evidence = {"semantics": semantics, "championPairPopulations": own,
                    "mutations": {"semantics global-copy / mixed": "refused", f"{self.x} carrying {self.y}'s identity": "unavailable",
                                  f"{self.x} without a feed sourceSlug": "unavailable", f"{self.x} without a roster id": "unavailable"}}
        return (FAIL if problems else PASS), ("; ".join(problems[:5]) or "semantics are champion-specific; every member row is exactly one row of its own champion, whose feed identity is present and is the roster's; global-copy or mixed semantics are refused; a champion carrying another's identity, or missing it in the feed or the roster, gets nothing"), evidence

    def check_no_global_copy(self):
        problems = []
        global_rows = {r["augmentId"]: r for r in self.global_feed["rows"] if r.get("augmentId")}
        global_pops = {r.get("population") for r in self.global_feed["rows"]}
        equal = [(s, aid) for s, c in self.private_by.items() for aid, x in c["rows"].items()
                 if aid in global_rows and global_rows[aid].get("winRate") == x["winRate"]]
        declared = self.feed["semantics"]["augments[].winRate"].get("rowsEqualToGlobal")
        declared = int(declared) if isinstance(declared, float) and declared.is_integer() else None
        if declared is None or len(equal) > declared:
            problems.append(f"{len(equal)} graded rows equal the global rate (feed declares {declared})")
        on_pop = [(s, aid) for s, c in self.private_by.items() for aid, x in c["rows"].items() if x["population"] in global_pops]
        if on_pop:
            problems.append(f"{len(on_pop)} member rows on the global population")
        per_aug: dict = {}
        for s, c in self.private_by.items():
            for aid, x in c["rows"].items():
                per_aug.setdefault(aid, []).append(x["winRate"])
        constant = sorted(aid for aid, v in per_aug.items() if len(v) >= 3 and len(set(v)) == 1)
        if constant:
            problems.append(f"augments with one rate across every champion: {constant[:5]}")

        def withhold(feed):
            for row in self.rows_of(feed, self.x):
                row.update(winRate=None, wins=None, games=None)
        problems += self.zero(self.mutant("outcome-withheld", [self.x, self.y], withhold), self.x)
        reads = self.audit(self.runs["run1"], (self.feed_path, self.args.augments, self.args.champions))["read"]
        if "augment-stats-feed.json" in reads:
            problems.append("the compiler read the global feed")
        evidence = {"graded rows equal to the global rate": len(equal), "feedDeclaresEqual": declared, "equalRows": equal,
                    "globalPopulations": sorted(map(str, global_pops)), "globalRowsWithCounts": sum(1 for r in self.global_feed["rows"] if r.get("games") is not None),
                    "augmentsGradedForThreeOrMoreChampions": sum(1 for v in per_aug.values() if len(v) >= 3), "constantAcrossChampions": len(constant)}
        return (FAIL if problems else PASS), ("; ".join(problems[:5]) or f"no member row is on the global population (global rows carry no counts); {len(equal)} rates equal the global one by coincidence (the feed declares {declared}), each with its own wins/games; no augment has one rate for every champion; a champion whose outcomes are withheld gets nothing; the compiler never opens the global feed"), evidence

    def check_no_cross_patch(self):
        problems = []
        off = Counter(r.get("winRatePatch") for c in self.feed["champions"].values() for r in c.get("augments") or []
                      if isinstance(r.get("winRatePatch"), str) and PATCH.fullmatch(r["winRatePatch"]) and r["winRatePatch"] != self.patch)
        for slug, c in self.private_by.items():
            for aid, x in c["rows"].items():
                if x["patch"] != self.patch or self.source_rows[(slug, aid)][0].get("winRatePatch") != self.patch:
                    problems.append(f"{slug}/{aid}")
                    self.flag(15, slug, f"{aid} off patch")
        for name, patch in (("older-patch", "26.18"), ("newer-patch", "26.20")):
            problems += self.zero(self.mutant(name, [self.x, self.y], lambda feed, p=patch: [r.update(winRatePatch=p) for r in self.rows_of(feed, self.x)]), self.x)
        evidence = {"feedPatch": self.patch, "otherPatchesInSource": dict(sorted(off.items())), "offPatchExcluded": self.reasons["off-patch"]}
        return (FAIL if problems else PASS), ("; ".join(problems[:5]) or f"every member row is on {self.patch}; rows on {sorted(off)} are excluded ({self.reasons['off-patch']} counted off-patch); a champion moved to an older or newer patch gets nothing"), evidence

    def check_no_unknown_population(self):
        problems = []
        declared = self.declared["championAugmentWinRates"]
        for (slug, rarity), col in self.columns.items():
            pops = {r["winRatePopulation"] for r in col}
            if len(pops) != 1 or not all(population_known(p, declared) for p in pops):
                problems.append(f"{slug}/{rarity}: {pops}")
                self.flag(16, slug, f"{rarity} populations {pops}")
        for slug, c in self.private_by.items():
            if any(not population_known(x["population"], declared) for x in c["rows"].values()):
                self.flag(16, slug, "member population undeclared")
                problems.append(slug)
        mutations = {"unstated-region": "aramgg-client-upload/unstated", "no-region": "aramgg-client-upload",
                     "blank-source": " /WORLD", "three-parts": "aramgg/client/WORLD", "not-a-string": 5.0,
                     "undeclared-provider": "tencent/CN", "invented-source": "invented-source/MARS", "unknown": "unknown/unknown",
                     "unverified-source": "unverified-source/WORLD", "control-character": "aramgg-client-upload/WO\nRLD",
                     "trailing-newline": "aramgg-client-upload/WORLD\n", "padded": " aramgg-client-upload/WORLD",
                     "lowercase-region": "aramgg-client-upload/world", "fullwidth-letter": "aramgg-client-upload/\uff37ORLD"}
        for name, value in mutations.items():
            problems += self.zero(self.mutant(f"population-{name}", [self.x, self.y], lambda feed, v=value: [r.update(winRatePopulation=v) for r in self.rows_of(feed, self.x)]), self.x)
        problems += self.zero(self.mutant("population-missing", [self.x, self.y], lambda feed: [r.pop("winRatePopulation", None) for r in self.rows_of(feed, self.x)]), self.x)

        def declare_invented(feed):  # declared by the feed but not the provider's: declaring it does not make it known
            feed["populations"]["championAugmentWinRates"]["invented-source/MARS"] = float(len(self.rows_of(feed, self.x)))
            for r in self.rows_of(feed, self.x):
                r["winRatePopulation"] = "invented-source/MARS"
        problems += self.zero(self.mutant("population-declared-invented", [self.x, self.y], declare_invented), self.x)
        for field in ("championAugmentWinRates", "championAugments"):
            problems += self.refused(self.mutant(f"population-declaration-missing-{field}", [self.x, self.y],
                                                 lambda feed, f=field: feed["populations"].pop(f)))

        def mix(feed):  # one graded row of each column measured in another known population the feed declares
            feed["populations"]["championAugmentWinRates"]["tencent/CN"] = 3.0
            first = {self.free_by[self.x]["rarities"][rarity][0]["augmentId"] for rarity in RARITIES}
            for r in self.rows_of(feed, self.x):
                if r.get("augmentId") in first:
                    r["winRatePopulation"] = "tencent/CN"
        problems += self.zero(self.mutant("population-mixed", [self.x, self.y], mix), self.x)
        evidence = {"declared": sorted(declared), "providerPopulations": sorted(PROVIDER_POPULATIONS),
                    "mutations": sorted(mutations) + ["declared-invented", "missing", "mixed"],
                    "refused": ["no championAugmentWinRates declaration", "no championAugments declaration"],
                    "invalidPopulationExcluded": self.reasons["invalid-population"]}
        return (FAIL if problems else PASS), ("; ".join(problems[:5]) or f"every graded column and member row is measured in one population the provider documents and the feed declares ({sorted(declared)}), compared exactly; a whole champion on an undeclared, invented, unknown, unstated, partial, blank, padded, case-changed, control-character, look-alike, non-string or missing population, or a declared population the provider does not document, grades nothing and is unavailable; a mixed column grades nothing; a feed without its population declarations is refused"), evidence

    def check_no_malformed_patch(self):
        problems = []
        if not (isinstance(self.patch, str) and PATCH.fullmatch(self.patch)):
            problems.append(f"feed patch {self.patch!r}")
        for slug, c in self.private_by.items():
            for aid, x in c["rows"].items():
                if not (isinstance(x["patch"], str) and PATCH.fullmatch(x["patch"])):
                    problems.append(f"{slug}/{aid}")
                    self.flag(17, slug, f"{aid} patch {x['patch']!r}")
        values = {"newline": "26.19\n", "trailing-space": "26.19 ", "leading-space": " 26.19", "fullwidth": "２６.19",
                  "trailing-dot": "26.19.", "prefixed": "v26.19", "empty": "", "number": 26.19}
        for name, value in values.items():
            problems += self.zero(self.mutant(f"row-patch-{name}", [self.x, self.y], lambda feed, v=value: [r.update(winRatePatch=v) for r in self.rows_of(feed, self.x)]), self.x)
        problems += self.zero(self.mutant("row-patch-missing", [self.x, self.y], lambda feed: [r.pop("winRatePatch", None) for r in self.rows_of(feed, self.x)]), self.x)
        for name, value in (("feed-patch-space", "26.19 "), ("feed-patch-empty", ""), ("feed-patch-null", None), ("feed-patch-number", 26.19)):
            problems += self.refused(self.mutant(name, [self.x, self.y], lambda feed, v=value: feed.update(patch=v)))
        evidence = {"rowPatchMutations": sorted(values) + ["missing"], "feedPatchMutations": "refused", "invalidPatchExcluded": self.reasons["invalid-patch"]}
        return (FAIL if problems else PASS), ("; ".join(problems[:5]) or "every member patch is a well-formed patch; a row patch with a newline, space, full-width digit, extra dot, prefix, empty, numeric or missing grades nothing; a malformed feed patch is refused"), evidence

    def check_no_duplicate_identity(self):
        problems = []
        conflicts = sorted(a for a, n in self.cat_count.items() if n > 1)
        source_dups = {(s, a) for (s, a), rows in self.source_rows.items() if len(rows) > 1}
        for slug in self.free_by:
            ids = [row["augmentId"] for _, row in self.free_rows(slug)]
            slugs = [row["slug"] for _, row in self.free_rows(slug)]
            if len(ids) != len(set(ids)) or len(slugs) != len(set(slugs)):
                problems.append(f"{slug}: an augment twice")
                self.flag(18, slug, "duplicate identity")
            if set(ids) & set(conflicts) or any((slug, a) in source_dups for a in ids):
                problems.append(f"{slug}: a conflicting or duplicated augment graded")
                self.flag(18, slug, "graded a conflicting identity")
        if sorted(self.report.get("catalogConflicts", [])) != conflicts:
            problems.append("report catalogConflicts")
        target = self.free_by[self.x]["rarities"]["prismatic"][0]["augmentId"]

        def duplicate(feed):
            rows = self.rows_of(feed, self.x)
            rows.append(copy.deepcopy(next(r for r in rows if r.get("augmentId") == target)))
        run = self.mutant("duplicate-row", [self.x, self.y], duplicate)
        if run.code != 0:
            problems.append(f"duplicate-row exit {run.code}")
        else:
            free, _ = run.entries()
            if target in {r["augmentId"] for g in free[self.x]["rarities"].values() for r in g}:
                problems.append(f"a duplicated source row {target} was graded")
        evidence = {"catalogConflicts": conflicts, "sourceDuplicates": len(source_dups), "duplicateExcluded": self.reasons["duplicate-in-champion"] + self.reasons["catalog-conflict"]}
        return (FAIL if problems else PASS), ("; ".join(problems[:5]) or f"no augment twice in a champion; the catalog's conflicting ids {conflicts} and every source duplicate are graded nowhere; a duplicated row is excluded"), evidence

    def check_determinism(self):
        r1, r2 = self.runs["run1"], self.runs["run2"]
        problems = []
        digests = {n: {f: sha256(b) for f, b in r.files.items()} for n, r in (("first", r1), ("second", r2))}
        if r1.code or r2.code or r1.files != r2.files or set(r1.files) != {FREE, EVIDENCE, REPORT}:
            problems.append("the two fresh runs differ")
        d = self.work / "inputs" / "shuffled"
        d.mkdir(parents=True)
        feed = dict(reversed(list(self.feed.items())))
        feed["champions"] = {s: {**c, "augments": list(reversed(c.get("augments") or []))} for s, c in reversed(list(self.feed["champions"].items()))}
        (d / "feed.json").write_text(json.dumps(feed))
        (d / "augments.json").write_text(json.dumps({"augments": list(reversed(self.catalog))}))
        (d / "champions.json").write_text(json.dumps({"champions": list(reversed(list(self.roster.values())))}))
        r3 = self.compile("shuffled", d / "feed.json", d / "augments.json", d / "champions.json", seed="3")
        same = r3.code == 0 and all(r3.files.get(f) == r1.files.get(f) for f in (FREE, EVIDENCE))
        strip = lambda raw: {k: v for k, v in strict_json(raw).items() if k != "inputs"}
        if not same or strip(r3.files[REPORT]) != strip(r1.files[REPORT]):
            problems.append("input order changed the output")
        evidence = {"digests": digests, "interpreters": [self.version(r1.exe), self.version(r2.exe)],
                    "hashSeeds": ["1", "2"], "shuffledInputsSameOutput": same}
        return (FAIL if problems else PASS), ("; ".join(problems) or f"two fresh runs ({evidence['interpreters'][0]}, seed 1; {evidence['interpreters'][1]}, seed 2) wrote identical bytes; reversed feed, rows, catalog and roster too"), evidence

    def version(self, exe: str) -> str:
        return subprocess.run([exe, "-c", "import platform; print(platform.python_version())"], env=MIN_ENV,
                              capture_output=True, text=True, check=True).stdout.strip()

    def check_reference_parity(self):
        problems = []
        conflicted = self.ref.get("conflicted")
        if self.ref.get("rosterSize") != len(self.roster) or sorted(conflicted) != sorted(self.report["catalogConflicts"]):
            problems.append("the reference ran on another roster or catalog")
        exact = total = 0
        differ_given, conflict_columns = set(), set()
        for slug in self.roster:
            for variant in ("conflictsRemoved", "asGiven"):
                board = (self.ref[variant].get(slug) or {}).get("board") or {}
                cols = {c["rarity"]: [(x["augmentId"], x["grade"]) for x in c["augments"]] for c in board.get("columns") or []} if board.get("status") == "graded" else {}
                for rarity in RARITIES:
                    mine = [(r["augmentId"], r["grade"]) for r in self.free_by[slug]["rarities"][rarity]]
                    theirs = cols.get(rarity, [])
                    if variant == "conflictsRemoved":
                        if theirs or mine:
                            total += 1
                            if theirs == mine:
                                exact += 1
                            else:
                                problems.append(f"{slug}/{rarity}")
                                self.flag(20, slug, f"{rarity} differs from the reference")
                    else:
                        if theirs != mine:
                            differ_given.add((slug, rarity))
                        if any(a in conflicted for a, _ in theirs):
                            conflict_columns.add((slug, rarity))
        if differ_given != conflict_columns:
            problems.append(f"against the catalog as given, {len(differ_given)} columns differ but {len(conflict_columns)} hold a conflict")
        same_bits = compared = 0
        ties, gaps = [], []
        for slug, cols in self.refpost["boards"].items():
            for rarity, col in cols.items():
                if col["ids"] != sorted((r["augmentId"] for r in self.columns.get((slug, rarity), [])), key=utf16):
                    problems.append(f"{slug}/{rarity}: the reference graded other rows")
                    continue
                rows = [self.source_rows[(slug, aid)][0] for aid in col["ids"]]
                post = self.mod.posteriors(rows)
                compared += len(post)
                same_bits += sum(bits(p) == h for p, h in zip(post, col["post"]))
                order = sorted(range(len(rows)), key=lambda i: (-post[i], utf16(col["ids"][i])))
                if [col["ids"][i] for i in order] != [r["augmentId"] for r in self.free_by[slug]["rarities"][rarity]]:
                    problems.append(f"{slug}/{rarity}: order is not the posterior order")
                ranked = sorted(post, reverse=True)
                for a, b in zip(ranked, ranked[1:]):
                    (ties if a == b else gaps).append((a - b, slug, rarity))
        if self.refpost.get("columns") != total or compared != same_bits or total == 0:
            problems.append(f"posteriors: {same_bits} of {compared} bit-identical over {self.refpost.get('columns')} reference columns")
        smallest = min(gaps) if gaps else None
        evidence = {"reference": "buildChampionAugmentGrades at 98319211084f29d787480b4f9ea1e0f477f36082",
                    "referenceSha256": {"dump": sha256(self.args.reference.read_bytes()), "posteriors": sha256(self.args.reference_posteriors.read_bytes())},
                    "columnsExact": exact, "columns": total, "posteriorsBitIdentical": same_bits, "posteriors": compared,
                    "againstCatalogAsGiven": {"columnsDiffering": len(differ_given), "allHoldAConflictId": differ_given == conflict_columns, "conflictIds": conflicted},
                    "exactTies": [f"{s}/{r}" for _, s, r in ties], "smallestPosteriorGap": smallest[0] if smallest else None,
                    "smallestGapColumn": f"{smallest[1]}/{smallest[2]}" if smallest else None}
        detail = (f"{exact}/{total} champion x rarity columns: exact order and grade match the reference with the catalog's conflicting ids removed; "
                  f"{same_bits}/{compared} posteriors bit-identical; against the catalog as given only the {len(conflict_columns)} columns holding {conflicted} differ")
        return (FAIL if problems or exact != total else PASS), ("; ".join(problems[:5]) or detail), evidence

    def check_every_champion_passes(self):
        earlier = {r["n"]: r["status"] for r in self.results}
        not_pass = sorted(n for n in PER_CHAMPION if earlier.get(n) != PASS)
        failing = sorted(self.problems, key=utf16)
        graded = [s for s in self.roster if self.free_by.get(s, {}).get("status") == "graded"
                  and all(self.free_by[s]["rarities"][r] for r in RARITIES)]
        evidence = {"champions": len(self.roster), "fullyGraded": len(graded), "failing": {s: self.problems[s][:5] for s in failing[:20]},
                    "perChampionChecks": sorted(PER_CHAMPION)}
        if failing or not_pass:
            return FAIL, f"{len(failing)} champions fail; per-champion checks not passing: {not_pass}", evidence
        if len(graded) != len(self.roster):
            return NEEDS_REVIEW, f"{len(self.roster) - len(graded)} champions have an empty rarity column", evidence
        return PASS, f"{len(graded)} of {len(self.roster)} active champions pass every per-champion check with all three rarities graded", evidence

    def check_exclusions_reconcile(self):
        problems = []
        rows = self.report["rows"]
        source = sum(len(c.get("augments") or []) for c in self.feed["champions"].values())
        graded = sum(len(self.free_rows(s)) for s in self.free_by)
        if rows["source"] != source or rows["graded"] != graded or source != graded + sum(rows["excluded"].values()):
            problems.append(f"source {rows['source']}/{source}, graded {rows['graded']}/{graded}, excluded {sum(rows['excluded'].values())}")
        if rows["excluded"] != dict(self.reasons):
            problems.append(f"by reason the report says {rows['excluded']}, this verifier finds {dict(self.reasons)}")
        categories = Counter()
        for reason, n in self.reasons.items():
            categories[CATEGORY[reason]] += n
        if {k: v for k, v in rows["excludedByCategory"].items() if v} != {k: v for k, v in categories.items() if v}:
            problems.append("by category")
        mine = {(s, r, x["augmentId"]) for s in self.free_by for r, x in self.free_rows(s)}
        if mine != set(self.graded):
            problems.append(f"{len(mine ^ set(self.graded))} graded rows differ from this verifier's own grading")
        evidence = {"source": source, "graded": graded, "excluded": source - graded, "byReason": dict(self.reasons),
                    "byCategory": {c: categories.get(c, 0) for c in ("off patch", "missing wins/games", "unresolved augment", "non-live", "duplicate", "invalid population", "invalid patch", "other")},
                    "rateToleranceUndecidable": len(self.undecidable)}
        if problems:
            return FAIL, "; ".join(problems), evidence
        if self.undecidable:
            return NEEDS_REVIEW, f"{len(self.undecidable)} rows sit on the rate tolerance where exact and double arithmetic disagree", evidence
        return PASS, f"{source} source rows = {graded} graded + {source - graded} excluded; every reason count and the graded set equal this verifier's own classification", evidence

    def check_no_hand_edit(self):
        problems = []
        r1 = self.runs["run1"]
        for name in (FREE, EVIDENCE, REPORT):
            if self.art[name] != r1.files.get(name):
                problems.append(f"{name} is not the compiler's output")
        status = git("status", "--porcelain", "--untracked-files=no")
        if status.strip():
            problems.append(f"tracked files modified: {status.split()[:6]}")
        diff = [line.split("\t") for line in git("diff", "--name-status", BASE, "HEAD").splitlines()]
        stray = [d for d in diff if d[0] != "A" or not d[-1].startswith(ADDED)]
        if stray:
            problems.append(f"changes since {BASE[:7]} other than additions: {stray[:6]}")
        for path, given in (("scripts/aramgg_present.py", COMPILER), ("scripts/verify_aramgg_present.py", Path(__file__)),
                            ("public/data/augments.json", self.args.augments), ("public/data/champions.json", self.args.champions)):
            if git_bytes("show", f"HEAD:{path}") != Path(given).read_bytes():
                problems.append(f"{given} is not HEAD's {path}")
        evidence = {"head": git("rev-parse", "HEAD").strip(), "base": BASE, "added": [d[-1] for d in diff],
                    "artifactsEqualFreshCompile": not any("output" in p for p in problems)}
        return (FAIL if problems else PASS), ("; ".join(problems[:5]) or f"the artifacts are byte-for-byte a fresh compile; since {BASE[:7]} only new files were added ({len(diff)}); compiler, verifier, catalog and roster are HEAD's"), evidence

    def check_public_internal_boundary(self):
        problems = []
        tracked = [p for p in git("ls-files").splitlines() if p.endswith((EVIDENCE,))]
        if tracked:
            problems.append(f"member evidence tracked: {tracked}")
        art = os.path.realpath(self.args.artifacts)
        if any(art.startswith(os.path.realpath(ROOT / d) + os.sep) for d in ("public", "src", "app")):
            problems.append("the artifacts sit under a public path")
        if any(r["status"] != PASS for r in self.results if r["n"] == 9):
            problems.append("the free artifact carries evidence")
        try:
            boundary = self.gate("head:public-boundary")
            vitest = self.gate("head:vitest-full")
            if boundary["exit"] != 0 or vitest["exit"] != 0 or "public-data-boundary.test.ts" not in vitest["text"]:
                problems.append("public boundary gates")
        except (KeyError, ValueError, OSError) as e:
            problems.append(str(e))
        scanned = []
        if self.args.bundle:
            if not any(p.is_file() for p in Path(self.args.bundle).rglob("*")):
                problems.append("the bundle holds no file")
            for f in sorted(p for p in Path(self.args.bundle).rglob("*") if p.is_file()):
                scanned.append(str(f.relative_to(self.args.bundle)))
                if EVIDENCE_NUMBER.search(f.read_text(errors="replace")):
                    problems.append(f"member evidence in the bundle: {f.name}")
        evidence = {"memberArtifactTracked": tracked, "artifactsDir": "outside the repository" if not art.startswith(str(ROOT)) else art,
                    "bundleGiven": bool(self.args.bundle), "bundleFilesScanned": len(scanned)}
        return (FAIL if problems else PASS), ("; ".join(problems) or "member evidence is untracked and outside public paths; the free artifact is identity and rank only; the public-bundle boundary script and public-data-boundary test pass" + (f"; {len(scanned)} bundle files scanned, none carries an evidence value" if self.args.bundle else "; no --bundle given, so no committed file was scanned (the run after the reviews scans the committed bundle)")), evidence

    def check_frozen_consumer_suite(self):
        problems, evidence = [], {}
        for side in ("base", "head"):
            v, p = self.gate(f"{side}:frozen-consumer-vitest"), self.gate(f"{side}:frozen-consumer-python")
            evidence[side] = {"vitest": self.vitest_counts(v["text"]), "python": self.unittest_counts(p["text"]),
                              "rev": v["rev"], "exits": [v["exit"], p["exit"]]}
            for g in (v, p):
                if f"ARAMGG_CANDIDATE={self.args.candidate}" not in g["cmd"]:
                    problems.append(f"{g['id']} did not read this candidate")
        for side, e in evidence.items():
            if e["exits"] != [0, 0] or not e["vitest"]["green"] or e["vitest"]["skipped"] or not e["python"]["ok"]:
                problems.append(f"{side} suite not green: {e}")
        b, h = evidence["base"], evidence["head"]
        if h["vitest"] != b["vitest"] or h["python"] != b["python"]:
            problems.append("head runs other frozen-consumer tests than base")
        return (FAIL if problems else PASS), ("; ".join(problems) or f"the frozen-consumer suite is green on this candidate at head ({h['vitest']['passed']} vitest, {h['python']['tests']} unittest, none skipped), the same as base {BASE[:7]}"), evidence

    def check_repo_gates(self):
        problems, evidence = [], {}
        head = git("rev-parse", "HEAD").strip()
        if self.gates.get("base") != BASE:
            problems.append("the gates' base is not the checkpoint")
        since = git("diff", "--name-only", self.gates["head"], "HEAD").splitlines()
        if any(not p.startswith(BUNDLE) for p in since):
            problems.append(f"code changed after the gates ran: {since[:5]}")
        tsc = {}
        for side in ("base", "head"):
            v, u, t = self.gate(f"{side}:vitest-full"), self.gate(f"{side}:python-discover"), self.gate(f"{side}:tsc")
            tsc[side] = sorted(line.strip() for line in t["text"].splitlines() if re.search(r"error TS\d+", line))
            evidence[side] = {"rev": v["rev"], "vitest": self.vitest_counts(v["text"]), "unittest": self.unittest_counts(u["text"]),
                              "tscErrors": len(tsc[side]), "exits": {"vitest": v["exit"], "unittest": u["exit"]}}
        for gid in ("head:lint", "head:build", "head:public-boundary", "head:rendered-html-lint", "head:model-pytest",
                    "head:present-unittest-py311", "head:present-unittest-py39"):
            g = self.gate(gid)
            evidence[gid] = g["exit"]
            if g["exit"] != 0:
                problems.append(f"{gid} exit {g['exit']}")
        pytest_text = self.gate("head:model-pytest")["text"]
        if not re.search(r"\d+ passed", pytest_text) or re.search(r"\d+ (failed|errors?)\b", pytest_text):
            problems.append("model pytest not green")
        new = [self.unittest_counts(self.gate(f"head:present-unittest-{v}")["text"]) for v in ("py311", "py39")]
        b, h = evidence["base"], evidence["head"]
        if h["exits"] != {"vitest": 0, "unittest": 0} or not h["vitest"]["green"] or not h["unittest"]["ok"]:
            problems.append("head tests not green")
        if {k: v for k, v in h["vitest"].items()} != {k: v for k, v in b["vitest"].items()}:
            problems.append(f"vitest at head {h['vitest']}, at base {b['vitest']}")
        if h["unittest"]["tests"] != b["unittest"]["tests"] + new[0]["tests"] or not all(n["ok"] and n["tests"] == new[0]["tests"] for n in new):
            problems.append(f"unittest {h['unittest']['tests']} at head, base {b['unittest']['tests']} + {new[0]['tests']} expected")
        if set(tsc["head"]) - set(tsc["base"]):
            problems.append(f"new typecheck errors: {sorted(set(tsc['head']) - set(tsc['base']))[:5]}")
        # Every gate must exit 0 except the typecheck, which the brief holds to "No new typecheck errors": its errors
        # are pre-existing (fixing them is out of scope, "unrelated TS refactors"), so a red typecheck is accepted only
        # when it fails on exactly the base's errors.
        nonzero = sorted(g["id"] for g in self.gates.get("gates", []) if g.get("exit") != 0)
        if set(nonzero) - {"base:tsc", "head:tsc"}:
            problems.append(f"gates not green: {sorted(set(nonzero) - {'base:tsc', 'head:tsc'})}")
        tsc_exit = {side: self.gate(f"{side}:tsc")["exit"] for side in ("base", "head")}
        if tsc_exit["head"] != 0 and not tsc["head"]:
            problems.append("the head typecheck failed without a TS diagnostic")
        evidence.update(newPresentTests=new[0]["tests"], gatesHead=self.gates["head"], verifiedHead=head, changedSinceGates=since,
                        nonzeroExits=nonzero, tscExit=tsc_exit,
                        acceptedNonzero={g: "pre-existing typecheck errors, identical at base and head; the brief requires 'No new typecheck errors'" for g in nonzero if g.endswith(":tsc")})
        typecheck = (f"the typecheck is not green: tsc exits {tsc_exit['head']} at head and {tsc_exit['base']} at base on the same {h['tscErrors']} pre-existing errors, none new, which the brief's 'No new typecheck errors' accepts"
                     if tsc_exit["head"] else f"typecheck clean ({b['tscErrors']} errors at base)")
        return (FAIL if problems else PASS), ("; ".join(problems) or f"every gate exits 0 except the typecheck; {typecheck}; vitest {h['vitest']['passed']} passed / {h['vitest']['skipped']} skipped, the same as base; unittest {h['unittest']['tests']} = base {b['unittest']['tests']} + {new[0]['tests']} new; lint, build, public boundary, rendered-HTML lint, model pytest pass"), evidence

    def check_source_counts(self):
        identity = json.loads((REPLAY / "identity" / "identity.json").read_text())
        counts, problems = identity["counts"], []
        rows = [r for c in self.feed["champions"].values() for r in c.get("augments") or []]
        measured = [r for r in rows if r.get("winRate") is not None]
        reproduced = sum(1 for r in measured if type(r.get("wins")) is float and type(r.get("games")) is float and r["games"] > 0
                         and 0 <= r["wins"] <= r["games"] and reproduces(r["winRate"], r["wins"], r["games"])[0])
        fc = self.feed["counts"]
        sem = self.feed["semantics"]["augments[].winRate"]
        got = {"champions": len(self.feed["champions"]), "rows": len(rows), "measured": len(measured),
               "notPublished": len(rows) - len(measured), "withGames": sum(1 for r in rows if r.get("games") is not None),
               "measuredReproduced": reproduced, "globalRows": len(self.global_feed["rows"])}
        expect = {"champions": [counts["mapped"], counts["roster"], len(self.roster), fc["champions"]],
                  "rows": [counts["pairRows"], fc["augmentRows"]],
                  "measured": [counts["measuredPairWinRates"], fc["augmentRowsWithRate"], sem["rowsWithRate"], sem["rowsCompared"]],
                  "notPublished": [counts["unpublishedPairRows"], sem["rowsNotPublished"]],
                  "withGames": [fc["augmentRowsWithGames"]], "measuredReproduced": [len(measured)], "globalRows": [counts["globalRows"]]}
        for k, want in expect.items():
            if any(got[k] != w for w in want):
                problems.append(f"{k}: {got[k]} vs {want}")
        if set(self.feed["champions"]) != set(self.roster):
            problems.append("feed champions are not the roster")
        patches = Counter(r.get("winRatePatch") if r.get("winRatePatch") is not None else "unstated" for r in measured)
        if dict(patches) != self.feed["winRatePatchesSeen"] or Counter(c.get("patch") for c in self.feed["champions"].values()) != Counter(self.feed["patchesSeen"]):
            problems.append("patch provenance does not recount")
        pops = self.feed["populations"]
        if Counter(r.get("winRatePopulation") for r in measured) != Counter(pops["championAugmentWinRates"]) \
                or Counter(r.get("population") for r in rows) != Counter(pops["championAugments"]) \
                or Counter(c.get("population") for c in self.feed["champions"].values()) != Counter(pops["champions"]):
            problems.append("population provenance does not recount")
        if (self.feed["dataVersion"], self.feed["patch"]) != (identity["paidRun"]["release"], "26.19") or self.global_feed["dataVersion"] != self.feed["dataVersion"]:
            problems.append("release")
        evidence = {**got, "patch": self.feed["patch"], "dataVersion": self.feed["dataVersion"], "dataDate": self.feed.get("dataDate"),
                    "fetchedAt": self.feed.get("fetchedAt"), "winRatePatches": dict(patches), "populations": pops,
                    "paidRun": identity["paidRun"]["runId"]}
        return (FAIL if problems else PASS), ("; ".join(problems) or f"{got['champions']} mapped champions, {got['rows']} rows, {got['measured']} measured win rates (all with wins/games that reproduce them), {got['notPublished']} not published; patches and populations recount to the feed's declarations; release {self.feed['dataVersion']}"), evidence

    def check_refusals(self):
        problems = []
        pair = [self.x, self.y]
        for name, mutate in (("semantics-missing", lambda f: f["semantics"].pop("augments[].winRate")),
                             ("semantics-null", lambda f: f["semantics"]["augments[].winRate"].update(status=None)),
                             ("rows-not-a-list", lambda f: f["champions"][self.x].update(augments={"a": 1})),
                             ("row-not-an-object", lambda f: self.rows_of(f, self.x).append("row"))):
            problems += self.refused(self.mutant(name, pair, mutate))
        problems += self.refused(self.mutant("duplicate-key", pair, raw=lambda f: '{"patch":"26.19",' + json.dumps(f)[1:]))
        problems += self.refused(self.mutant("nan", pair, raw=lambda f: '{"probe":NaN,' + json.dumps(f)[1:]))
        d = self.work / "inputs" / "bad-catalog"
        d.mkdir(parents=True)
        catalog = copy.deepcopy(self.catalog)
        live = next(a for a in catalog if (a.get("availability") or {}).get("status") == "confirmed_live" and self.cat_count.get(a.get("augmentId")) == 1)
        live["slug"] = ""
        (d / "augments.json").write_text(json.dumps({"augments": catalog}))
        (d / "dup-roster.json").write_text(json.dumps({"champions": [self.roster[self.x], self.roster[self.x]]}))
        (d / "empty-roster.json").write_text(json.dumps({"champions": []}))
        problems += self.refused(self.compile("live-without-slug", self.feed_path, d / "augments.json", self.args.champions))
        problems += self.refused(self.compile("roster-duplicate", self.feed_path, self.args.augments, d / "dup-roster.json"))
        problems += self.refused(self.compile("roster-empty", self.feed_path, self.args.augments, d / "empty-roster.json"))
        return (FAIL if problems else PASS), ("; ".join(problems[:5]) or "refused with exit 2 and nothing written: missing or null semantics, rows not a list, a row not an object, a key twice, NaN, a live catalog augment without a slug, a duplicate or empty roster"), {}

    def check_current_catalog(self):
        a = self.args
        if not (a.current_augments and a.current_champions):
            return NEEDS_REVIEW, "no current catalog and roster given", {}
        run = self.compile("current-catalog", self.feed_path, a.current_augments, a.current_champions, seed="4")
        r1 = self.runs["run1"]
        strip = lambda raw: {k: v for k, v in strict_json(raw).items() if k != "inputs"}
        same = run.code == 0 and run.files.get(FREE) == r1.files[FREE] and run.files.get(EVIDENCE) == r1.files[EVIDENCE] \
            and strip(run.files[REPORT]) == strip(r1.files[REPORT])
        evidence = {"augments": sha256(a.current_augments.read_bytes()), "champions": sha256(a.current_champions.read_bytes())}
        return (PASS if same else FAIL), ("production's current catalog and roster give byte-identical free and member artifacts" if same else "the current catalog or roster changes the artifacts"), evidence

    # ── the run ────────────────────────────────────────────────────────────
    def run_checks(self) -> str:
        try:
            self.load()
            loaded = None
        except Exception as exc:  # nothing below can be checked without the inputs
            loaded = f"{type(exc).__name__}: {exc}"
        for n, check_id in CHECKS:
            if loaded is not None:
                status, detail, evidence = FAIL, f"inputs unreadable: {loaded}", {}
            else:
                try:
                    status, detail, evidence = getattr(self, "check_" + check_id.replace("-", "_"))()
                except Exception as exc:  # a check that cannot run proves nothing: it fails, it is never skipped
                    status, detail, evidence = FAIL, f"the check raised {type(exc).__name__}: {exc}", {}
            self.results.append({"n": n, "id": check_id, "status": status, "detail": detail, "evidence": evidence})
        statuses = {r["status"] for r in self.results}
        return FAIL if FAIL in statuses else NEEDS_REVIEW if NEEDS_REVIEW in statuses else PASS


def main(argv: list | None = None) -> int:
    sys.addaudithook(_own_hook)
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--candidate", type=Path, required=True)
    parser.add_argument("--artifacts", type=Path, required=True)
    parser.add_argument("--reference", type=Path, required=True)
    parser.add_argument("--reference-posteriors", type=Path, required=True)
    parser.add_argument("--gates", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--augments", type=Path, default=ROOT / "public" / "data" / "augments.json")
    parser.add_argument("--champions", type=Path, default=ROOT / "public" / "data" / "champions.json")
    parser.add_argument("--current-augments", type=Path)
    parser.add_argument("--current-champions", type=Path)
    parser.add_argument("--second-python", default=None)
    parser.add_argument("--bundle", type=Path)
    parser.add_argument("--keep-work", action="store_true")
    args = parser.parse_args(argv)
    for name in ("candidate", "artifacts", "reference", "reference_posteriors", "gates", "out", "augments", "champions",
                 "current_augments", "current_champions", "bundle"):
        if getattr(args, name) is not None:
            setattr(args, name, getattr(args, name).resolve())
    verifier = Verifier(args)
    try:
        verdict = verifier.run_checks()
    finally:
        if not args.keep_work:
            shutil.rmtree(verifier.work, ignore_errors=True)
    blockers = [{"n": r["n"], "id": r["id"], "status": r["status"], "detail": r["detail"]} for r in verifier.results if r["status"] != PASS]
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps({"verdict": verdict, "checks": verifier.results, "blockers": blockers},
                                   indent=1, ensure_ascii=False, default=str) + "\n", encoding="utf-8")
    for r in verifier.results:
        print(f"{r['n']:>2} {r['status']:<12} {r['id']:<28} {r['detail'][:220]}")
    print(f"VERDICT: {verdict} ({sum(r['status'] == PASS for r in verifier.results)}/{len(verifier.results)} checks pass)")
    return EXIT[verdict]


if __name__ == "__main__":
    sys.exit(main())
