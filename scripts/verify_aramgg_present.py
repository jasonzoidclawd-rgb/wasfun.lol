#!/usr/bin/env python3
"""The ARAMGG presentation verifier: the presentation compiler's artifacts, checked from the frozen source up.

    python3 scripts/verify_aramgg_present.py --candidate DIR --artifacts DIR --reference FILE \\
        --reference-posteriors FILE --gates FILE --out FILE [--augments FILE] [--champions FILE] \\
        [--current-augments FILE --current-champions FILE] [--second-python EXE] [--bundle DIR]

It takes the compiler's word for nothing. It hashes the frozen candidate against the pins the review bundle commits
(candidate-pin.json: the frozen-consumer replay's r3 pins, read back from their commit); compiles it again twice in
fresh directories, in a sandbox that denies the network, under an audit hook that logs every file opened, module
imported and socket made, without the ARAMGG key or lane in the environment, the second time with --second-python and
another hash seed; boards, excludes and states the evidence of every source row again with its own code; rebuilds
every board from the provider's listing and the reference model's posteriors (buildChampionAugmentGrades,
src/lib/champions/augment-grades.ts at 9831921), whose every posterior it compares bit for bit; mutates the source to
prove each fail-closed rule, that a missing or unusable outcome changes a row's evidence, never its place on the
board, and that ranks contradicting the tiers move no row out of its tier; proves nothing in production runs the
compiler or can reach the provider; scans every file this branch adds to main for paid-derived values and secrets
(the bundle's gates/evidence-scan/scan.py as HEAD holds it); and reads the record of the repository gates (--gates:
every log hashed, every test named, main's tests beside the head's).

The board is what the provider lists for the champion (aramgg_present.py): a row it lists, resolved, unique, live, of
its catalog rarity, on a known listing population with a positive sourceRank and sourceTier is on the board whether or
not the champion's win rate is published; the published outcome is evidence ("measured") or the reason none is shown.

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
BUNDLE = "docs/reviews/2026-10-05-aramgg-model-c-clean/"
# The frozen candidate's hashes and row counts. The candidate is paid provider data and stays off the repository; these
# are the pins of the frozen-consumer replay (r3, on fix/aramgg-frozen-consumers, which this branch does not carry).
PIN = ROOT / BUNDLE / "candidate-pin.json"
ADDED = ("scripts/aramgg_present.py", "scripts/test_aramgg_present.py", "scripts/verify_aramgg_present.py",
         "scripts/fixtures/aramgg_present/", "scripts/fixtures/patch_grammar.json", BUNDLE)
# files of main this change may edit: the patch grammar, its two twins' tests and the lane's wall-clock test
MODIFIED = ("scripts/patch_version.py", "scripts/test_patch_version.py", "src/lib/__tests__/stats-provenance.test.ts",
            "scripts/test_aramgg_lane.py")
NEW_PYTHON_TESTS = {"test_aramgg_lane.Lane.test_without_a_clock_freshness_is_judged_at_the_wall_clock",
                    "test_patch_version.PatchVersion.test_shared_fixture"}
NEW_VITEST_TESTS = {"src/lib/__tests__/stats-provenance.test.ts > patch grammar (twin of scripts/patch_version.py) > "
                    "agrees with the Python twin on every shared case (scripts/fixtures/patch_grammar.json)"}
FREE, EVIDENCE, REPORT = "champion-augment-grades.json", "champion-augment-evidence.json", "presentation-report.json"
SCHEMA = 2
FORBIDDEN_ENV = ("ARAMGG_DATA_API_KEY", "WASFUN_ARAMGG_LANE")
SANDBOX = "(version 1)(allow default)(deny network*)"
MIN_ENV = {"PATH": "/usr/bin:/bin", "LC_ALL": "C"}
RARITIES = ("prismatic", "gold", "silver")
GRADES = ("S+", "S", "A", "B", "C")
BANDS = (Fraction(1, 10), Fraction(3, 10), Fraction(6, 10), Fraction(85, 100))
PATCH = re.compile(r"[0-9]{1,2}\.[0-9]{1,2}(?:\.[0-9]{1,3})?")
# Why a source row is not on a board, in the order tested; the last three fail a listed row's listing.
ROW_REASONS = ("champion-not-in-roster", "champion-identity-mismatch", "unresolved-augment", "duplicate-in-champion",
               "catalog-conflict", "not-in-catalog", "not-live", "rarity-mismatch", "invalid-listing-population",
               "invalid-listing", "mixed-listing-population")
LISTING = ROW_REASONS[-3:]
# A board row's evidence: measured, or why no number is shown, in the order tested (mixed-population is a column's).
MEASURED = "measured"
CENSORED = ("not-published", "invalid-outcome", "rate-not-reproduced", "invalid-patch", "off-patch", "invalid-population",
            "mixed-population")
EMPTY_REASONS = ("no-champion", "identity-mismatch", "no-rows", "mixed-listing-population")
NUMBERS = ("winRate", "wins", "games", "patch", "population")
# what a product surface must never print for a row on the board
NULL_WORDS = re.compile(r"(?i)\bnull\b|\bnone\b|missing|n/a|—|\\u2014|undefined|\bnan\b")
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
EVIDENCE_KEYS = {"rarity", "grade", "order", "evidence", "winRate", "wins", "games", "patch", "population",
                 "appearanceRate", "appearanceLabel", "appearancePopulation"}
EVIDENCE_NUMBER = re.compile(r'"(winRate|wins|games|appearanceRate|pickRate)"\s*:\s*-?[0-9]')
# The provider's documented populations (the feed's provenance.providerSourceClaim): tencent rows are CN, iesdev and
# aramgg-client-upload rows WORLD. A population is known only if it is one of these, exactly, and the feed declares it.
PROVIDER_POPULATIONS = {"tencent/CN", "iesdev/WORLD", "aramgg-client-upload/WORLD"}
# What production must not do with this change: run the compiler or read its artifacts, run another ARAMGG workflow,
# or read a lane switch. The scheduled lane is proven closed by running it with a placeholder key (gate
# head:lane-fail-closed); the real key never reaches a gate.
PRODUCTION_NAMES = re.compile(r"aramgg_present|champion-augment-grades|champion-augment-evidence|presentation-report|"
                              r"WASFUN_ARAMGG_LANE|probe_aramgg|aramgg-full-ingest|aramgg-identity-diagnostic|aramgg-proof")
LANE_DUMMY_KEY = "placeholder-not-an-aramgg-key"
PASS, FAIL, NEEDS_REVIEW = "PASS", "FAIL", "NEEDS_REVIEW"
EXIT = {PASS: 0, FAIL: 1, NEEDS_REVIEW: 2}

CHECKS = (
    (1, "source-hash"), (2, "no-network"), (3, "no-key-or-lane"), (4, "every-active-champion"),
    (5, "future-champion"), (6, "three-rarity-groups"), (7, "grade-vocabulary"), (8, "no-d-grade"),
    (9, "free-has-no-evidence"), (10, "member-evidence-denominator"), (11, "member-maps-to-free"),
    (12, "grade-order-identical"), (13, "champion-specific-only"), (14, "no-global-copy"), (15, "no-cross-patch"),
    (16, "no-unknown-population"), (17, "no-malformed-patch"), (18, "no-duplicate-identity"), (19, "determinism"),
    (20, "reference-parity"), (21, "every-champion-passes"), (22, "exclusions-reconcile"), (23, "no-hand-edit"),
    (24, "public-internal-boundary"), (25, "production-inert"), (26, "repo-gates"), (27, "source-counts"),
    (28, "refusals"), (29, "current-catalog"), (30, "censoring-is-evidence-only"), (31, "tier-boundary"),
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
        self._entries = None

    def entries(self) -> tuple[dict, dict]:
        if self._entries is None:
            self._entries = lines(self.files[FREE]), lines(self.files[EVIDENCE])
        return self._entries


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
        self.pin = strict_json(PIN.read_bytes())
        # main as this branch left it: the gates ran their base side there, and every change is measured from it
        self.base = git("merge-base", "HEAD", "origin/main").strip()
        sys.dont_write_bytecode = True
        spec = importlib.util.spec_from_file_location("aramgg_present_under_test", COMPILER)
        self.mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.mod)
        self.cat_count = Counter(x.get("augmentId") for x in self.catalog if isinstance(x.get("augmentId"), str) and x["augmentId"])
        self.cat = {x["augmentId"]: x for x in self.catalog if self.cat_count.get(x.get("augmentId")) == 1}
        self.reasons, self.columns, self.states, self.empty = self.reclassify()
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

    def reclassify(self) -> tuple[Counter, dict, dict, dict]:
        """Every source row's fate by this verifier's own reading of the rules: (rows on no board by reason,
        (champion, rarity) -> its board's rows, (champion, augmentId) -> the evidence state of a board row,
        (champion, rarity) -> why a roster champion's column is empty)."""
        reasons: Counter = Counter({r: 0 for r in ROW_REASONS})
        columns, states, empty = {}, {}, {}
        for slug, champ in self.feed["champions"].items():
            if slug not in self.roster:
                reasons["champion-not-in-roster"] += len(champ.get("augments") or [])
        for slug in self.roster:
            champ = self.feed["champions"].get(slug)
            if champ is None or champ.get("augments") is None:
                empty.update({(slug, r): "no-champion" for r in RARITIES})
                continue
            rows = champ["augments"]
            if not (isinstance(champ.get("sourceSlug"), str) and champ["sourceSlug"] and champ["sourceSlug"] == self.roster[slug].get("id")):
                reasons["champion-identity-mismatch"] += len(rows)
                empty.update({(slug, r): "identity-mismatch" for r in RARITIES})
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
                if not col:
                    empty[(slug, rarity)] = "no-rows"
                elif len({r["population"] for r in col}) > 1:
                    reasons["mixed-listing-population"] += len(col)
                    empty[(slug, rarity)] = "mixed-listing-population"
                else:
                    columns[(slug, rarity)] = col
                    state = {r["augmentId"]: self.evidence(r) for r in col}
                    measured = [r for r in col if state[r["augmentId"]] == MEASURED]
                    if len({r["winRatePopulation"] for r in measured}) > 1:
                        state.update((r["augmentId"], "mixed-population") for r in measured)
                    states.update(((slug, aid), s) for aid, s in state.items())
        return reasons, columns, states, empty

    def reason(self, row: dict, listed: Counter) -> str | None:
        """Why a row of a roster champion of its own identity is on no board, or None: identity, catalog and listing
        only. Its outcome is never a reason."""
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
        if not population_known(row.get("population"), self.declared["championAugments"]):
            return "invalid-listing-population"
        if not all(type(row.get(k)) is float and row[k].is_integer() and row[k] >= 1 for k in ("sourceRank", "sourceTier")):
            return "invalid-listing"
        return None

    def evidence(self, row: dict) -> str:
        """A board row's evidence by its own fields: measured, or the first reason in CENSORED that applies."""
        wr, wins, games = row.get("winRate"), row.get("wins"), row.get("games")
        if wr is None and wins is None and games is None:
            return "not-published"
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
        return MEASURED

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

    def provider_order(self, slug: str, rarity: str, ranks: dict | None = None) -> list:
        """The board's augmentIds in the provider's order: by sourceTier, stronger first, then sourceRank ascending, ties
        by augmentId (ranks: augmentId -> a rank in place of the listing's)."""
        rank = lambda r: (ranks or {}).get(r["augmentId"], r["sourceRank"])
        return [r["augmentId"] for r in sorted(self.columns[(slug, rarity)], key=lambda r: (r["sourceTier"], rank(r), utf16(r["augmentId"])))]

    @staticmethod
    def after(old: str, reason: str) -> str:
        """A board row's evidence once a mutation makes `reason` apply to it: an earlier reason still comes first."""
        return old if old != MEASURED and CENSORED.index(old) < CENSORED.index(reason) else reason

    def censored(self, run: Run, slug: str, state_of, control: bool = True) -> list:
        """Problems unless the run compiled, kept every row of slug's boards, gave each row the evidence
        state_of(augmentId, its evidence before) with no number unless still measured, and (with control) left the
        control champion as it was. A column left with no measured row stands in the provider's order with the grade of
        each place; one whose evidence is unchanged stands as it did."""
        if run.code != 0:
            return [f"{run.name}: exit {run.code}: {run.stderr.strip()[:200]}"]
        free, private = run.entries()
        problems, rows = [], private[slug]["rows"]
        for rarity in RARITIES:
            got = free[slug]["rarities"][rarity]
            if (slug, rarity) not in self.columns:
                want = []
            else:
                becomes = {aid: state_of(aid, self.states[(slug, aid)]) for aid in self.provider_order(slug, rarity)}
                if all(becomes[aid] == self.states[(slug, aid)] for aid in becomes):
                    want = [r["augmentId"] for r in self.free_by[slug]["rarities"][rarity]]
                elif MEASURED in becomes.values():
                    problems.append(f"{run.name}: {slug}/{rarity}: this verifier cannot place a partly measured column")
                    continue
                else:
                    want = self.provider_order(slug, rarity)
            if [r["augmentId"] for r in got] != want:
                problems.append(f"{run.name}: {slug}/{rarity} is not the provider's listing in its order")
            elif [r["grade"] for r in got] != [blom(k, len(want)) for k in range(1, len(want) + 1)]:
                problems.append(f"{run.name}: {slug}/{rarity} grades are not those of their places")
        if set(rows) != set(self.private_by[slug]["rows"]):
            problems.append(f"{run.name}: {slug}'s member rows changed")
        for aid, x in rows.items():
            want = state_of(aid, self.states.get((slug, aid), "?"))
            if x["evidence"] != want or (want != MEASURED and any(x[k] is not None for k in NUMBERS)):
                problems.append(f"{run.name}: {slug}/{aid} evidence {x['evidence']!r} (want {want!r}) with numbers {[x[k] for k in NUMBERS]}")
        if control and self.y in free and (free[self.y] != self.free_by[self.y] or private[self.y] != self.private_by[self.y]):
            problems.append(f"{run.name}: control {self.y} changed")
        return problems[:5]

    def posteriors_of(self, slug: str, rarity: str) -> dict:
        """augmentId -> the reference's posterior mean (its IEEE bits, read back) for a column it graded, else {}."""
        col = (self.refpost["boards"].get(slug) or {}).get(rarity)
        if not col:
            return {}
        return {aid: struct.unpack(">d", bytes.fromhex(h))[0] for aid, h in zip(col["ids"], col["post"])}

    def expected_board(self, slug: str, rarity: str, post: dict | None = None, ranks: dict | None = None) -> list:
        """The board this verifier builds: the provider's order, then the measured rows of each sourceTier re-sorted
        among the places they hold by posterior mean (post: augmentId -> posterior; the reference's by default), best
        first, ties by augmentId (ranks: as in provider_order)."""
        slots = self.provider_order(slug, rarity, ranks)
        tier = {r["augmentId"]: r["sourceTier"] for r in self.columns[(slug, rarity)]}
        post = self.posteriors_of(slug, rarity) if post is None else post
        order = list(slots)
        for t in sorted(set(tier.values())):
            places = [k for k, aid in enumerate(slots) if tier[aid] == t and aid in post]
            for k, aid in zip(places, sorted((slots[k] for k in places), key=lambda a: (-post[a], utf16(a)))):
                order[k] = aid
        return order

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
    def test_ids(text: str) -> dict:
        """test id -> outcome, from a gate log's `TEST-ID <outcome> <id>` lines (gates/unittest_ids.py, vitest_ids.py)."""
        out: dict = {}
        for m in re.finditer(r"^TEST-ID (\S+) (.+)$", text, re.M):
            if m.group(2) in out:
                raise ValueError(f"test {m.group(2)!r} listed twice")
            out[m.group(2)] = m.group(1)
        if not out:
            raise ValueError("no TEST-ID lines in the log")
        return out

    @staticmethod
    def sections(text: str) -> dict:
        """section name -> its text, from a gate log's `@@ section NAME` lines."""
        parts = re.split(r"^@@ section (\S+)$", text, flags=re.M)
        return {parts[i]: parts[i + 1] for i in range(1, len(parts) - 1, 2)}

    @staticmethod
    def unittest_counts(text: str) -> dict:
        ran = re.findall(r"^Ran (\d+) tests? in", text, re.M)
        if len(ran) != 1:
            raise ValueError(f"{len(ran)} unittest summaries in the log")
        ok = re.search(r"^OK(?: \((.*)\))?$", text, re.M)
        return {"tests": int(ran[0]), "ok": bool(ok), "notes": ok.group(1) if ok and ok.group(1) else None}

    # ── the checks ─────────────────────────────────────────────────────────
    def check_source_hash(self):
        pinned = self.pin["candidate"]["sha256"]
        got = {"champion-build-feed.json": sha256(self.feed_raw), "augment-stats-feed.json": sha256(self.global_raw)}
        bad = [n for n, h in got.items() if pinned.get(n) != h]
        # the pins are the replay's, read back from its commit: both pin files, by blob id and by content
        prov = self.pin["provenance"]
        try:
            files = {}
            for path, blob in prov["pinFiles"].items():
                if git("rev-parse", f"{prov['commit']}:{prov['replay']}{path}").strip() != blob:
                    bad.append(f"{path} at {prov['commit'][:7]} is not blob {blob[:7]}")
                files[path] = git("show", f"{prov['commit']}:{prov['replay']}{path}")
            listed = dict(reversed(line.split()) for line in files["r3/fixed/sha256.txt"].splitlines() if line.strip())
            identity = json.loads(files["r3/identity/identity.json"])
            for n, h in got.items():
                if listed.get(n) != h or identity["candidate"]["sha256"].get(n) != h:
                    bad.append(f"{n} is not the replay's pin")
            if identity["counts"] != self.pin["counts"] or {k: identity["paidRun"][k] for k in ("runId", "release")} != prov["paidRun"]:
                bad.append("the pin's counts or paid run are not the replay's")
        except (subprocess.CalledProcessError, KeyError, ValueError) as e:
            bad.append(f"the replay's pins cannot be read back from {prov.get('commit', '?')[:7]}: {type(e).__name__}")
        inputs = self.report.get("inputs") or {}
        own = {"feed": got["champion-build-feed.json"], "augments": sha256(self.catalog_raw),
               "champions": sha256(self.roster_raw), "compiler": sha256(COMPILER.read_bytes())}
        if inputs != own:
            bad.append(f"report inputs {inputs} are not the inputs given {own}")
        evidence = {"candidate": got, "pinnedBy": [str(PIN.relative_to(ROOT))] + [f"{prov['commit'][:7]}:{prov['replay']}{p}" for p in prov["pinFiles"]],
                    "inputs": own}
        return (FAIL if bad else PASS), (f"differs: {bad}" if bad else f"candidate feeds equal the committed pins, which are the r3 replay's at {prov['commit'][:7]}, read back by blob; the report names these inputs"), evidence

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
        if list(report["all"]) != list(GRADES) or list(report["byRarity"]) != list(RARITIES) or list(report["byEvidence"]) != [MEASURED, "censored"] \
                or any(list(v) != list(GRADES) for v in (*report["byRarity"].values(), *report["byEvidence"].values())):
            problems.append("report grade keys")
        if dict(seen) != {g: n for g, n in report["all"].items() if n}:
            problems.append("report grade counts differ from the free rows")
        by_evidence = {e: Counter() for e in (MEASURED, "censored")}
        for slug in self.free_by:
            for _, row in self.free_rows(slug):
                by_evidence[MEASURED if self.states.get((slug, row["augmentId"])) == MEASURED else "censored"][row["grade"]] += 1
        if {e: {g: c[g] for g in GRADES} for e, c in by_evidence.items()} != report["byEvidence"]:
            problems.append("report grades by evidence differ from this verifier's states")
        return (FAIL if problems else PASS), (f"outside the vocabulary: {problems}" if problems else "every grade is S+, S, A, B or C; the report's counts, by rarity and by evidence, are the free rows'"), {"free": {g: seen.get(g, 0) for g in GRADES}, "byRarity": report["byRarity"], "byEvidence": report["byEvidence"]}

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
        if set(self.free) != FREE_KEYS["top"] or self.free.get("schemaVersion") != SCHEMA or self.free.get("patch") != self.patch:
            problems.append(f"top-level keys {sorted(self.free)} / schema {self.free.get('schemaVersion')}")

        def leaves(x, key=None):
            if isinstance(x, dict):
                for k, v in x.items():
                    yield from leaves(v, k)
            elif isinstance(x, list):
                for v in x:
                    yield from leaves(v, key)
            else:
                yield key, x
        values = list(leaves(self.free))
        if any(v is None for _, v in values):
            problems.append("the free artifact holds a null")
        # identities aside (an augment's or champion's own name may hold any word), nothing reads as a missing value
        words = sorted({str(v) for k, v in values if k not in ("augmentId", "slug", "champion") and NULL_WORDS.search(str(v))})
        if words:
            problems.append(f"the free artifact says {words[:5]}")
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
                    "recoverable": "per row only its place on the board: the provider's order, within a tier re-sorted by posterior among the rows measured; no rate, count, population, evidence state or model value",
                    "nulls": sum(v is None for _, v in values), "nullWords": words}
        return (FAIL if problems else PASS), ("; ".join(problems[:5]) or "the free artifact holds identity, rarity, grade and order only: no rate, Seen, wins, games, population, evidence state, confidence or model value; no null and no word for a missing value"), evidence

    def check_member_evidence_denominator(self):
        problems = []
        appearance = self.private.get("appearance") or {}
        if appearance.get("label") != "Seen" or "not defined" not in appearance.get("denominator", ""):
            problems.append(f"appearance statement {appearance}")
        unit = ((self.feed.get("units") or {}).get("appearanceRate") or {}).get("status")
        keys = set()
        rows = 0
        states: Counter = Counter()
        for slug, c in self.private_by.items():
            for aid, x in c["rows"].items():
                rows += 1
                keys |= set(x)
                src = self.source_rows.get((slug, aid), [])
                state = self.states.get((slug, aid))
                why = None
                if set(x) != EVIDENCE_KEYS:
                    why = f"keys {sorted(x)}"
                elif len(src) != 1:
                    why = f"{len(src)} source rows"
                elif x["evidence"] != state:
                    why = f"evidence {x['evidence']!r}, this verifier finds {state!r}"
                elif state != MEASURED:
                    if any(x[k] is not None for k in NUMBERS):
                        why = f"a {state} row carries a number: {[x[k] for k in NUMBERS]}"
                elif not (type(x["wins"]) is int and type(x["games"]) is int and 0 <= x["wins"] <= x["games"] and x["games"] > 0):
                    why = "wins/games are not counts"
                elif not reproduces(float(x["winRate"]), float(x["wins"]), float(x["games"]))[0]:
                    why = "wins/games do not reproduce winRate"
                elif (x["winRate"], x["wins"], x["games"], x["patch"], x["population"]) != (
                        src[0]["winRate"], src[0]["wins"], src[0]["games"], src[0]["winRatePatch"], src[0]["winRatePopulation"]):
                    why = "evidence differs from its source row"
                elif x["patch"] != self.patch or not population_known(x["population"], self.declared["championAugmentWinRates"]):
                    why = "patch or population"
                if not why and len(src) == 1:
                    seen, where = src[0].get("appearanceRate"), src[0].get("population")
                    stated = population_known(where, self.declared["championAugments"])
                    want = seen if stated and isinstance(seen, float) and math.isfinite(seen) and 0 <= seen <= 100 else None
                    if x["appearanceLabel"] != "Seen" or x["appearanceRate"] != want or x["appearancePopulation"] != (where if stated else None):
                        why = "appearance is not its source row's (shown only on a known, declared population, as a percentage) or not labelled Seen"
                if why:
                    problems.append(f"{slug}/{aid}: {why}")
                    self.flag(10, slug, f"{aid}: {why}")
                states[x.get("evidence")] += 1
        text = self.art[EVIDENCE].decode()
        if re.search(r'"(pickRate|pick_rate|PR|pr)"\s*:', text):
            problems.append("a pick-rate key in the member artifact")
        # Seen never orders: other Seen values give the same boards, and members see the new values
        def reseen(feed):
            for i, r in enumerate(self.rows_of(feed, self.x)):
                r["appearanceRate"] = float(i % 97) + 0.5
        run = self.mutant("seen-reassigned", [self.x, self.y], reseen)
        if run.code != 0:
            problems.append(f"seen-reassigned exit {run.code}")
        else:
            free, private = run.entries()
            if free[self.x] != self.free_by[self.x]:
                problems.append("other Seen values changed the board")
            strip = lambda rows: {a: {k: v for k, v in x.items() if k != "appearanceRate"} for a, x in rows.items()}
            if strip(private[self.x]["rows"]) != strip(self.private_by[self.x]["rows"]):
                problems.append("other Seen values changed member evidence other than Seen")
            if free[self.y] != self.free_by[self.y] or private[self.y] != self.private_by[self.y]:
                problems.append("seen-reassigned: control changed")
        # a listing on an unknown population is no listing: the champion has no board, not one ordered by it
        problems += self.zero(self.mutant("listing-population-unknown", [self.x, self.y],
                                          lambda feed: [r.update(population="unknown/unknown") for r in self.rows_of(feed, self.x)]), self.x)
        evidence = {"rows": rows, "byEvidence": dict(states), "fields": sorted(keys), "feedAppearanceUnit": unit,
                    "appearancePopulationsDeclared": sorted(self.declared["championAugments"]),
                    "mutations": {f"{self.x}'s Seen values reassigned": "same board, same evidence but Seen",
                                  f"{self.x}'s listing population unknown": "no board"},
                    "label": "Seen: the feed states the appearance denominator is not defined by the provider, so it is never called PR"}
        return (FAIL if problems else PASS), ("; ".join(problems[:5]) or f"{rows} member rows, each with the evidence this verifier finds ({dict(states)}): a measured row's whole wins/games reproduce its winRate and equal its one source row on the feed's patch and a known, declared population; a censored row carries no number; appearance labelled Seen, never PR, shown only as a percentage on a known, declared population, and it never orders: other Seen values give the same board"), evidence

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
                if len(self.source_rows.get((slug, aid), [])) != 1 or (x["evidence"] == MEASURED and x["population"] not in own):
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
        measured = [(s, aid, x) for s, c in self.private_by.items() for aid, x in c["rows"].items() if x["evidence"] == MEASURED]
        equal = [(s, aid) for s, aid, x in measured if aid in global_rows and global_rows[aid].get("winRate") == x["winRate"]]
        declared = self.feed["semantics"]["augments[].winRate"].get("rowsEqualToGlobal")
        declared = int(declared) if isinstance(declared, float) and declared.is_integer() else None
        if declared is None or len(equal) > declared:
            problems.append(f"{len(equal)} measured rows equal the global rate (feed declares {declared})")
        on_pop = [(s, aid) for s, aid, x in measured if x["population"] in global_pops]
        if on_pop:
            problems.append(f"{len(on_pop)} member rows on the global population")
        numbered = [(s, aid) for s, c in self.private_by.items() for aid, x in c["rows"].items()
                    if x["evidence"] != MEASURED and any(x[k] is not None for k in NUMBERS)]
        if numbered:
            problems.append(f"{len(numbered)} censored rows carry a number: {numbered[:3]}")
        per_aug: dict = {}
        for s, aid, x in measured:
            per_aug.setdefault(aid, []).append(x["winRate"])
        constant = sorted(aid for aid, v in per_aug.items() if len(v) >= 3 and len(set(v)) == 1)
        if constant:
            problems.append(f"augments with one rate across every champion: {constant[:5]}")

        def withhold(feed):  # the global feed and the champion's other rates are still there to borrow from
            for row in self.rows_of(feed, self.x):
                row.update(winRate=None, wins=None, games=None)
        problems += self.censored(self.mutant("outcome-withheld", [self.x, self.y], withhold), self.x, lambda aid, old: "not-published")
        reads = self.audit(self.runs["run1"], (self.feed_path, self.args.augments, self.args.champions))["read"]
        if "augment-stats-feed.json" in reads:
            problems.append("the compiler read the global feed")
        evidence = {"measured rows equal to the global rate": len(equal), "feedDeclaresEqual": declared, "equalRows": equal,
                    "censoredRowsWithANumber": len(numbered),
                    "globalPopulations": sorted(map(str, global_pops)), "globalRowsWithCounts": sum(1 for r in self.global_feed["rows"] if r.get("games") is not None),
                    "augmentsMeasuredForThreeOrMoreChampions": sum(1 for v in per_aug.values() if len(v) >= 3), "constantAcrossChampions": len(constant)}
        return (FAIL if problems else PASS), ("; ".join(problems[:5]) or f"no member row is on the global population (global rows carry no counts); {len(equal)} measured rates equal the global one by coincidence (the feed declares {declared}), each with its own wins/games; no censored row carries a number; no augment has one rate for every champion; a champion whose outcomes are all withheld keeps its board in the provider's order with every row not-published and no number taken from anywhere; the compiler never opens the global feed"), evidence

    def check_no_cross_patch(self):
        problems = []
        off = Counter(r.get("winRatePatch") for c in self.feed["champions"].values() for r in c.get("augments") or []
                      if isinstance(r.get("winRatePatch"), str) and PATCH.fullmatch(r["winRatePatch"]) and r["winRatePatch"] != self.patch)
        for slug, c in self.private_by.items():
            for aid, x in c["rows"].items():
                if x["evidence"] == MEASURED and (x["patch"] != self.patch or self.source_rows[(slug, aid)][0].get("winRatePatch") != self.patch):
                    problems.append(f"{slug}/{aid}")
                    self.flag(15, slug, f"{aid} measured off patch")
                elif x["evidence"] != MEASURED and x["patch"] is not None:
                    problems.append(f"{slug}/{aid}")
                    self.flag(15, slug, f"{aid} censored with a patch")
        # a well-formed other patch replaces whatever patch the row had: a row censored by its outcome stays so, any other
        # (measured, its patch malformed or another patch, its population unknown) is off-patch
        moved = lambda aid, old: old if old in CENSORED[:CENSORED.index("invalid-patch")] else "off-patch"
        for name, patch in (("older-patch", "26.18"), ("newer-patch", "26.20")):
            problems += self.censored(self.mutant(name, [self.x, self.y], lambda feed, p=patch: [r.update(winRatePatch=p) for r in self.rows_of(feed, self.x)]),
                                      self.x, moved)
        off_patch = Counter(self.states.values())["off-patch"]
        evidence = {"feedPatch": self.patch, "otherPatchesInSource": dict(sorted(off.items())), "offPatchOnBoards": off_patch}
        return (FAIL if problems else PASS), ("; ".join(problems[:5]) or f"every measured member row is on {self.patch}; the {off_patch} board rows measured on {sorted(off)} show no number (off-patch); a champion moved to an older or newer patch keeps its board in the provider's order, every outcome off-patch, no number shown"), evidence

    def check_no_unknown_population(self):
        problems = []
        declared, listing = self.declared["championAugmentWinRates"], self.declared["championAugments"]
        for (slug, rarity), col in self.columns.items():
            where = {r["population"] for r in col}
            pops = {r["winRatePopulation"] for r in col if self.states[(slug, r["augmentId"])] == MEASURED}
            if len(where) != 1 or not all(population_known(p, listing) for p in where):
                problems.append(f"{slug}/{rarity}: listed in {where}")
                self.flag(16, slug, f"{rarity} listing populations {where}")
            if len(pops) > 1 or not all(population_known(p, declared) for p in pops):
                problems.append(f"{slug}/{rarity}: measured in {pops}")
                self.flag(16, slug, f"{rarity} win-rate populations {pops}")
        for slug, c in self.private_by.items():
            if any(x["evidence"] == MEASURED and not population_known(x["population"], declared) for x in c["rows"].values()):
                self.flag(16, slug, "member population undeclared")
                problems.append(slug)
        withheld = lambda aid, old: self.after(old, "invalid-population")
        mutations = {"unstated-region": "aramgg-client-upload/unstated", "no-region": "aramgg-client-upload",
                     "blank-source": " /WORLD", "three-parts": "aramgg/client/WORLD", "not-a-string": 5.0,
                     "undeclared-provider": "tencent/CN", "invented-source": "invented-source/MARS", "unknown": "unknown/unknown",
                     "unverified-source": "unverified-source/WORLD", "control-character": "aramgg-client-upload/WO\nRLD",
                     "trailing-newline": "aramgg-client-upload/WORLD\n", "padded": " aramgg-client-upload/WORLD",
                     "lowercase-region": "aramgg-client-upload/world", "fullwidth-letter": "aramgg-client-upload/\uff37ORLD"}
        for name, value in mutations.items():
            problems += self.censored(self.mutant(f"population-{name}", [self.x, self.y], lambda feed, v=value: [r.update(winRatePopulation=v) for r in self.rows_of(feed, self.x)]), self.x, withheld)
        problems += self.censored(self.mutant("population-missing", [self.x, self.y], lambda feed: [r.pop("winRatePopulation", None) for r in self.rows_of(feed, self.x)]), self.x, withheld)

        def declare_invented(feed):  # declared by the feed but not the provider's: declaring it does not make it known
            feed["populations"]["championAugmentWinRates"]["invented-source/MARS"] = float(len(self.rows_of(feed, self.x)))
            for r in self.rows_of(feed, self.x):
                r["winRatePopulation"] = "invented-source/MARS"
        problems += self.censored(self.mutant("population-declared-invented", [self.x, self.y], declare_invented), self.x, withheld)
        for field in ("championAugmentWinRates", "championAugments"):
            problems += self.refused(self.mutant(f"population-declaration-missing-{field}", [self.x, self.y],
                                                 lambda feed, f=field: feed["populations"].pop(f)))
        # one measured row of each column measured in another known population the feed declares: the column's
        # measured rows no longer share one population, so none of them is shown
        first = {next(r["augmentId"] for r in self.free_by[self.x]["rarities"][rarity] if self.states[(self.x, r["augmentId"])] == MEASURED)
                 for rarity in RARITIES}

        def mix(feed):
            feed["populations"]["championAugmentWinRates"]["tencent/CN"] = 3.0
            for r in self.rows_of(feed, self.x):
                if r.get("augmentId") in first:
                    r["winRatePopulation"] = "tencent/CN"
        problems += self.censored(self.mutant("population-mixed", [self.x, self.y], mix), self.x,
                                  lambda aid, old: "mixed-population" if old == MEASURED else old)
        # the listing's population is the population of sourceRank, sourceTier and Seen: unknown, the champion has no board
        listing_mutations = {"invented": "invented-source/MARS", "undeclared": "iesdev/WORLD", "padded": " tencent/CN",
                             "lowercase": "tencent/cn", "not-a-string": 5.0}
        for name, value in listing_mutations.items():
            problems += self.zero(self.mutant(f"listing-population-{name}", [self.x, self.y], lambda feed, v=value: [r.update(population=v) for r in self.rows_of(feed, self.x)]), self.x)
        problems += self.zero(self.mutant("listing-population-missing", [self.x, self.y], lambda feed: [r.pop("population", None) for r in self.rows_of(feed, self.x)]), self.x)

        def split(feed):  # each column listed in two known, declared populations
            feed["populations"]["championAugments"]["iesdev/WORLD"] = 3.0
            for rarity in RARITIES:
                aid = self.free_by[self.x]["rarities"][rarity][0]["augmentId"]
                next(r for r in self.rows_of(feed, self.x) if r.get("augmentId") == aid)["population"] = "iesdev/WORLD"
        problems += self.zero(self.mutant("listing-population-mixed", [self.x, self.y], split), self.x)
        evidence = {"declared": sorted(declared), "listingDeclared": sorted(listing), "providerPopulations": sorted(PROVIDER_POPULATIONS),
                    "winRatePopulationMutations": sorted(mutations) + ["declared-invented", "missing", "mixed"],
                    "listingPopulationMutations": sorted(listing_mutations) + ["missing", "mixed"],
                    "refused": ["no championAugmentWinRates declaration", "no championAugments declaration"],
                    "invalidPopulationOnBoards": Counter(self.states.values())["invalid-population"],
                    "listingExcluded": {r: self.reasons[r] for r in LISTING}}
        return (FAIL if problems else PASS), ("; ".join(problems[:5]) or f"every board is listed in one population the provider documents and the feed declares ({sorted(listing)}) and its measured rows share one such win-rate population ({sorted(declared)}), compared exactly; a champion's win rates on an undeclared, invented, unknown, unstated, partial, blank, padded, case-changed, control-character, look-alike, non-string or missing population, or one the provider does not document, are withheld (invalid-population) with the board kept in the provider's order; a column measured in two populations shows none (mixed-population); a listing on an unknown or mixed population boards nothing; a feed without its population declarations is refused"), evidence

    def check_no_malformed_patch(self):
        problems = []
        if not (isinstance(self.patch, str) and PATCH.fullmatch(self.patch)):
            problems.append(f"feed patch {self.patch!r}")
        for slug, c in self.private_by.items():
            for aid, x in c["rows"].items():
                if x["evidence"] == MEASURED and not (isinstance(x["patch"], str) and PATCH.fullmatch(x["patch"])):
                    problems.append(f"{slug}/{aid}")
                    self.flag(17, slug, f"{aid} patch {x['patch']!r}")
        malformed = lambda aid, old: self.after(old, "invalid-patch")
        values = {"newline": "26.19\n", "trailing-space": "26.19 ", "leading-space": " 26.19", "fullwidth": "\uff12\uff16.19",
                  "trailing-dot": "26.19.", "prefixed": "v26.19", "empty": "", "number": 26.19}
        for name, value in values.items():
            problems += self.censored(self.mutant(f"row-patch-{name}", [self.x, self.y], lambda feed, v=value: [r.update(winRatePatch=v) for r in self.rows_of(feed, self.x)]), self.x, malformed)
        problems += self.censored(self.mutant("row-patch-missing", [self.x, self.y], lambda feed: [r.pop("winRatePatch", None) for r in self.rows_of(feed, self.x)]), self.x, malformed)
        for name, value in (("feed-patch-space", "26.19 "), ("feed-patch-empty", ""), ("feed-patch-null", None), ("feed-patch-number", 26.19),
                            ("feed-patch-newline", "26.19\n"), ("feed-patch-fullwidth", "\uff12\uff16.19")):
            problems += self.refused(self.mutant(name, [self.x, self.y], lambda feed, v=value: feed.update(patch=v)))
        invalid = Counter(self.states.values())["invalid-patch"]
        evidence = {"rowPatchMutations": sorted(values) + ["missing"], "feedPatchMutations": "refused", "invalidPatchOnBoards": invalid}
        return (FAIL if problems else PASS), ("; ".join(problems[:5]) or f"every measured member patch is a well-formed patch ({invalid} board rows with a published rate but no well-formed patch show no number); a row patch with a newline, space, full-width digit, extra dot, prefix, empty, numeric or missing withholds the rate (invalid-patch) and keeps the board in the provider's order; a malformed feed patch is refused"), evidence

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
        conflicted = self.ref.get("conflicted") or []
        if self.ref.get("rosterSize") != len(self.roster) or set(self.ref["conflictsRemoved"]) != set(self.roster) \
                or set(self.ref["asGiven"]) != set(self.roster) or sorted(conflicted) != sorted(self.report["catalogConflicts"]):
            problems.append("the reference ran on another roster or catalog")
        measured = {key: sorted((r["augmentId"] for r in col if self.states[(key[0], r["augmentId"])] == MEASURED), key=utf16)
                    for key, col in self.columns.items()}
        ranked = {key for key, ids in measured.items() if len(ids) >= 2}

        def reference(variant: str) -> dict:  # (champion, rarity) -> the reference's board, best first, where it graded one
            out = {}
            for slug, entry in self.ref[variant].items():
                board = (entry or {}).get("board") or {}
                for c in (board.get("columns") or []) if board.get("status") == "graded" else []:
                    if c["augments"]:
                        out[(slug, c["rarity"])] = [x["augmentId"] for x in c["augments"]]
            return out

        def by_tier(slug: str, ids: list) -> dict:  # sourceTier -> those ids, in the order given
            out: dict = {}
            for aid in ids:
                out.setdefault(self.source_rows[(slug, aid)][0]["sourceTier"] if (slug, aid) in self.source_rows else None, []).append(aid)
            return out

        def mine(key) -> dict:  # this board's measured rows, in board order, by tier
            slug, rarity = key
            board = [r["augmentId"] for r in self.free_by[slug]["rarities"][rarity]] if key in ranked else []
            return by_tier(slug, [aid for aid in board if self.states[(slug, aid)] == MEASURED])

        removed, given = reference("conflictsRemoved"), reference("asGiven")
        posterior_keys = {(slug, rarity) for slug, cols in self.refpost["boards"].items() for rarity in cols}
        boards = {(slug, rarity) for slug in self.free_by for rarity in RARITIES if self.free_by[slug]["rarities"][rarity]}
        # The column key sets, compared whole: the reference ranks a column exactly when it has two or more measured
        # rows; the free artifact boards exactly the columns this verifier boards.
        if not set(removed) == posterior_keys == ranked:
            show = lambda a, b: sorted(f"{s}/{r}" for s, r in a - b)[:5]
            problems.append(f"column key sets differ: reference {len(removed)}, posteriors {len(posterior_keys)}, this verifier's columns with two or more measured rows {len(ranked)} "
                            f"(only in the reference {show(set(removed), ranked)}, only here {show(ranked, set(removed))}, posteriors only {show(posterior_keys, ranked)})")
        if self.refpost.get("columns") != len(posterior_keys):
            problems.append(f"the posteriors declare {self.refpost.get('columns')} columns and hold {len(posterior_keys)}")
        if boards != set(self.columns):
            problems.append(f"the free artifact boards {len(boards)} columns, this verifier {len(self.columns)}: {sorted(f'{s}/{r}' for s, r in boards ^ set(self.columns))[:5]}")
        same_bits = compared = tiers_exact = 0
        ties, gaps = [], []
        for key in sorted(ranked & posterior_keys & set(removed), key=lambda k: (utf16(k[0]), k[1])):
            slug, rarity = key
            col = self.refpost["boards"][slug][rarity]
            if col["ids"] != measured[key] or sorted(removed[key], key=utf16) != measured[key]:
                problems.append(f"{slug}/{rarity}: the reference ranked other rows than the column's measured rows")
                self.flag(20, slug, f"{rarity}: the reference ranked other rows")
                continue
            rows = [self.source_rows[(slug, aid)][0] for aid in col["ids"]]
            post = self.mod.posteriors(rows)
            compared += len(post)
            same_bits += sum(bits(p) == h for p, h in zip(post, col["post"]))
            if by_tier(slug, removed[key]) == mine(key):
                tiers_exact += 1
            else:
                problems.append(f"{slug}/{rarity}: a tier's measured rows are not in the reference's order")
                self.flag(20, slug, f"{rarity}: a tier's measured rows differ from the reference's order")
            ranking = sorted(post, reverse=True)
            for a, b in zip(ranking, ranking[1:]):
                (ties if a == b else gaps).append((a - b, slug, rarity))
        boards_exact = 0
        for slug, rarity in sorted(self.columns, key=lambda k: (utf16(k[0]), k[1])):
            if [r["augmentId"] for r in self.free_by[slug]["rarities"][rarity]] == self.expected_board(slug, rarity):
                boards_exact += 1
            else:
                problems.append(f"{slug}/{rarity}: not the provider's order with each tier's measured rows re-sorted by the reference's posteriors")
                self.flag(20, slug, f"{rarity} board differs from the one this verifier builds")
        if compared != same_bits or compared == 0:
            problems.append(f"posteriors: {same_bits} of {compared} bit-identical")
        # Against the catalog as given (its conflicting ids graded), a tier's measured order differs exactly where the
        # reference graded a conflicting id: removing them changes nothing else.
        differ = {key for key in ranked | set(given) if by_tier(key[0], given.get(key, [])) != mine(key)}
        holding = {key for key, ids in given.items() if set(ids) & set(conflicted)}
        if differ != holding:
            problems.append(f"against the catalog as given, {len(differ)} columns differ but {len(holding)} hold a conflict")
        smallest = min(gaps) if gaps else None
        evidence = {"reference": "buildChampionAugmentGrades at 98319211084f29d787480b4f9ea1e0f477f36082",
                    "referenceSha256": {"dump": sha256(self.args.reference.read_bytes()), "posteriors": sha256(self.args.reference_posteriors.read_bytes())},
                    "columnKeySets": {"rosterColumns": len(self.roster) * len(RARITIES), "boards": len(boards), "verifierBoards": len(self.columns),
                                      "twoOrMoreMeasured": len(ranked), "referenceGraded": len(removed), "posteriorColumns": len(posterior_keys),
                                      "posteriorColumnsDeclared": self.refpost.get("columns"), "equalAsSets": set(removed) == posterior_keys == ranked and boards == set(self.columns)},
                    "boardsExact": boards_exact, "tierOrdersExact": tiers_exact, "posteriorsBitIdentical": same_bits, "posteriors": compared,
                    "againstCatalogAsGiven": {"columnsDiffering": len(differ), "allHoldAConflictId": differ == holding, "conflictIds": conflicted},
                    "exactTies": [f"{s}/{r}" for _, s, r in ties], "smallestPosteriorGap": smallest[0] if smallest else None,
                    "smallestGapColumn": f"{smallest[1]}/{smallest[2]}" if smallest else None,
                    "grades": "the Blom band of each board place over every board row (check 12), not the reference's places among measured rows"}
        detail = (f"{boards_exact}/{len(self.columns)} boards are exactly the provider's order with each tier's measured rows re-sorted by the reference's posteriors; "
                  f"the {len(ranked)} columns with two or more measured rows are, as key sets, the reference's graded columns and its posterior columns, and in "
                  f"{tiers_exact} of them every tier's measured rows stand in the reference's order; {same_bits}/{compared} posteriors bit-identical; "
                  f"against the catalog as given only the {len(holding)} columns holding {conflicted} differ")
        ok = not problems and boards_exact == len(self.columns) and tiers_exact == len(ranked)
        return (PASS if ok else FAIL), ("; ".join(problems[:5]) or detail), evidence

    def check_every_champion_passes(self):
        earlier = {r["n"]: r["status"] for r in self.results}
        not_pass = sorted(n for n in PER_CHAMPION if earlier.get(n) != PASS)
        problems = []
        expected = {(slug, rarity) for slug in self.roster for rarity in RARITIES}
        boards, empty = set(self.columns), set(self.empty)
        # every roster column is a board or explicitly empty for a reason this verifier finds, never both or neither
        unexplained, both = expected - boards - empty, boards & empty
        if unexplained or both or (boards | empty) != expected:
            problems.append(f"{len(unexplained)} roster columns neither a board nor explained empty, {len(both)} both")
        odd = {f"{s}/{r}": why for (s, r), why in self.empty.items() if why not in EMPTY_REASONS}
        if odd:
            problems.append(f"empty for no known reason: {sorted(odd.items())[:5]}")
        statuses = Counter()
        for slug in sorted(self.roster, key=utf16):
            c = self.free_by.get(slug) or {}
            for rarity in RARITIES:
                rows = (c.get("rarities") or {}).get(rarity)
                if (slug, rarity) in boards and not rows:
                    problems.append(f"{slug}/{rarity}: an unexpected missing column (this verifier boards {len(self.columns[(slug, rarity)])} rows)")
                elif (slug, rarity) not in boards and rows:
                    problems.append(f"{slug}/{rarity}: rows in a column this verifier finds empty ({self.empty.get((slug, rarity))})")
            reasons = {self.empty[(slug, r)] for r in RARITIES if (slug, r) in self.empty}
            if any((slug, r) in boards for r in RARITIES):
                want = ("graded", None)
            elif reasons in ({"no-champion"}, {"identity-mismatch"}):
                want = ("unavailable", next(iter(reasons)))
            else:
                want = ("unavailable", "no-graded-rows")
            if (c.get("status"), c.get("reason")) != want:
                problems.append(f"{slug}: status {c.get('status')!r} / {c.get('reason')!r}, this verifier finds {want}")
            statuses[want[1] or want[0]] += 1
        empty_by_reason = dict(sorted(Counter(self.empty.values()).items()))
        columns = self.report["columns"]
        if columns != {"total": len(expected), "graded": len(boards), "empty": empty_by_reason}:
            problems.append(f"report columns {columns}, this verifier {len(expected)} / {len(boards)} / {empty_by_reason}")
        unavailable = {slug: c["reason"] for slug, c in self.free_by.items() if c.get("status") == "unavailable"}
        if self.report["roster"]["graded"] != statuses["graded"] or self.report["roster"]["unavailable"] != unavailable:
            problems.append(f"report roster {self.report['roster']['graded']} graded / {self.report['roster']['unavailable']}")
        failing = sorted(self.problems, key=utf16)
        full = sum(1 for slug in self.roster if all((slug, r) in boards for r in RARITIES))
        evidence = {"champions": len(self.roster), "statuses": dict(statuses), "threeRarityBoards": full,
                    "columns": {"roster": len(expected), "boards": len(boards), "explicitlyEmpty": empty_by_reason},
                    "failing": {s: self.problems[s][:5] for s in failing[:20]}, "perChampionChecks": sorted(PER_CHAMPION)}
        if failing or not_pass or problems:
            return FAIL, "; ".join(problems[:5] + ([f"{len(failing)} champions fail; per-champion checks not passing: {not_pass}"] if failing or not_pass else [])), evidence
        empties = ", ".join(f"{n} {why}" for why, n in empty_by_reason.items()) or "none"
        return PASS, (f"{len(self.roster)} of {len(self.roster)} roster champions pass every per-champion check; {len(boards)} of {len(expected)} columns are boards "
                      f"and the rest are explicitly empty for a reason this verifier finds ({empties}), so no column is missing; {full} champions have all three rarities"), evidence

    def check_exclusions_reconcile(self):
        problems = []
        rows = self.report["rows"]
        source = sum(len(c.get("augments") or []) for c in self.feed["champions"].values())
        graded = sum(len(self.free_rows(s)) for s in self.free_by)
        excluded = {r: self.reasons[r] for r in ROW_REASONS}
        eligible = graded + sum(self.reasons[r] for r in LISTING)
        by_evidence = {state: 0 for state in (MEASURED, *CENSORED)}
        for state in self.states.values():
            by_evidence[state] += 1
        if list(rows) != ["source", "eligible", "graded", "excluded", "evidence"]:
            problems.append(f"report rows keys {list(rows)}")
        if (rows.get("source"), rows.get("eligible"), rows.get("graded")) != (source, eligible, graded) or source != graded + sum(excluded.values()):
            problems.append(f"source {rows.get('source')}/{source}, eligible {rows.get('eligible')}/{eligible}, graded {rows.get('graded')}/{graded}, excluded {sum(excluded.values())}")
        if list(rows.get("excluded") or {}) != list(ROW_REASONS) or rows["excluded"] != excluded:
            problems.append(f"by reason the report says {rows.get('excluded')}, this verifier finds {excluded}")
        if list(rows.get("evidence") or {}) != [MEASURED, *CENSORED] or rows["evidence"] != by_evidence:
            problems.append(f"by evidence the report says {rows.get('evidence')}, this verifier finds {by_evidence}")
        if len(self.states) != graded:
            problems.append(f"{len(self.states)} evidence states for {graded} board rows")
        mine = {(s, r, x["augmentId"]) for s in self.free_by for r, x in self.free_rows(s)}
        if mine != set(self.graded):
            problems.append(f"{len(mine ^ set(self.graded))} board rows differ from this verifier's own boards")
        censored = {state: n for state, n in by_evidence.items() if state != MEASURED and n}
        evidence = {"source": source, "eligible": eligible, "graded": graded, "excluded": source - graded, "byReason": excluded,
                    "byEvidence": by_evidence, "completeness": {"onBoards": graded, "listedEligible": eligible},
                    "rateToleranceUndecidable": len(self.undecidable)}
        if problems:
            return FAIL, "; ".join(problems), evidence
        if self.undecidable:
            return NEEDS_REVIEW, f"{len(self.undecidable)} rows sit on the rate tolerance where exact and double arithmetic disagree", evidence
        return PASS, (f"{source} source rows = {graded} on boards + {source - graded} excluded by identity, catalog or listing, never by outcome "
                      f"({', '.join(f'{n} {r}' for r, n in excluded.items() if n)}); {graded} of {eligible} listed eligible rows are on a board; "
                      f"{by_evidence[MEASURED]} measured and {sum(censored.values())} shown with no number ({', '.join(f'{n} {r}' for r, n in censored.items())}); "
                      f"every count and the board set equal this verifier's own classification"), evidence

    def check_no_hand_edit(self):
        problems = []
        r1 = self.runs["run1"]
        for name in (FREE, EVIDENCE, REPORT):
            if self.art[name] != r1.files.get(name):
                problems.append(f"{name} is not the compiler's output")
        status = git("status", "--porcelain", "--untracked-files=no")
        if status.strip():
            problems.append(f"tracked files modified: {status.split()[:6]}")
        diff = [line.split("\t") for line in git("diff", "--name-status", "--no-renames", self.base, "HEAD").splitlines()]
        allowed = lambda d: (d[0] == "A" and d[-1].startswith(ADDED)) or (d[0] == "M" and d[-1] in MODIFIED)
        stray = [d for d in diff if not allowed(d)]
        if stray:
            problems.append(f"changes since main ({self.base[:7]}) other than additions under {len(ADDED)} paths and edits of {len(MODIFIED)} files: {stray[:6]}")
        for path, given in (("scripts/aramgg_present.py", COMPILER), ("scripts/verify_aramgg_present.py", Path(__file__)),
                            ("public/data/augments.json", self.args.augments), ("public/data/champions.json", self.args.champions)):
            if git_bytes("show", f"HEAD:{path}") != Path(given).read_bytes():
                problems.append(f"{given} is not HEAD's {path}")
        evidence = {"head": git("rev-parse", "HEAD").strip(), "base": self.base, "added": sorted(d[-1] for d in diff if d[0] == "A"),
                    "modified": sorted(d[-1] for d in diff if d[0] == "M"), "allowedModifications": list(MODIFIED),
                    "artifactsEqualFreshCompile": not any("output" in p for p in problems)}
        return (FAIL if problems else PASS), ("; ".join(problems[:5]) or (
            f"the artifacts are byte-for-byte a fresh compile; since main ({self.base[:7]}) files were only added ({len(evidence['added'])}) or are "
            f"the {len(evidence['modified'])} allowed edits (patch grammar, its twins' tests, the lane's wall-clock test); compiler, verifier, "
            f"catalog and roster are HEAD's")), evidence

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
        # every file this branch adds to main, as HEAD holds it, scanned by HEAD's own evidence scan
        scan = {}
        try:
            tool, out = self.work / "evidence-scan.py", self.work / "evidence-scan.json"
            tool.write_bytes(git_bytes("show", f"HEAD:{BUNDLE}gates/evidence-scan/scan.py"))
            p = subprocess.run([sys.executable, "-B", str(tool), "--repo", str(ROOT), "--base", self.base, "--rev", "HEAD",
                                "--candidate", str(self.args.candidate), "--out", str(out)], capture_output=True, text=True)
            rep = json.loads(out.read_text())
            scan = {"exit": p.returncode, "verdict": rep["verdict"], "rev": rep["rev"], "base": rep["base"], **rep["totals"]}
            if p.returncode or rep["verdict"] != "PASS" or rep["totals"]["paidDerived"] or rep["totals"]["secretFiles"] \
                    or rep["rev"] != git("rev-parse", "HEAD").strip() or rep["base"] != self.base:
                problems.append(f"the evidence scan of HEAD: {rep['verdict']}, paid-derived {rep['paidDerivedFiles'][:3]}, "
                                f"secrets in {rep['secretFiles'][:3]}")
        except (OSError, ValueError, KeyError, subprocess.SubprocessError) as e:
            problems.append(f"the evidence scan of HEAD did not run: {type(e).__name__}: {e}")
        evidence = {"memberArtifactTracked": tracked, "artifactsDir": "outside the repository" if not art.startswith(str(ROOT)) else art,
                    "bundleGiven": bool(self.args.bundle), "bundleFilesScanned": len(scanned), "evidenceScan": scan}
        return (FAIL if problems else PASS), ("; ".join(problems) or "member evidence is untracked and outside public paths; the free artifact is identity and rank only; the public-bundle boundary script and public-data-boundary test pass" + (
            f"; the evidence scan of HEAD's {scan.get('files')} added or modified files finds no paid-derived value and no secret "
            f"({scan.get('candidateTupleMatches')} candidate-pair coincidences, all in synthetic files and within chance)") + (f"; {len(scanned)} bundle files scanned, none carries an evidence value" if self.args.bundle else "; no --bundle given, so the committed bundle was not scanned for member evidence (the run after the reviews scans it)")), evidence

    def tracked_matching(self, pattern: str) -> list:
        """HEAD's tracked text files whose content matches the extended regular expression."""
        p = subprocess.run(["/usr/bin/git", "grep", "-I", "-l", "-E", pattern, "HEAD", "--"], cwd=ROOT, capture_output=True, text=True)
        if p.returncode not in (0, 1):
            raise RuntimeError(f"git grep: {p.stderr.strip()[:160]}")
        return sorted(line.split(":", 1)[1] for line in p.stdout.splitlines())

    def check_production_inert(self):
        """Nothing production runs reads the compiler or its artifacts, and the provider stays out of reach: the scheduled
        update-data lane, given a key and no lane switch, skips before it imports the HTTP client; this branch adds no
        workflow, trigger or switch and leaves .github as main has it."""
        problems = []
        tracked = git("ls-files").splitlines()
        naming = [p for p in self.tracked_matching(PRODUCTION_NAMES.pattern) if not p.startswith(ADDED)]
        if naming:
            problems.append(f"files outside this change name the compiler, its artifacts or a paid-lane control: {naming[:5]}")
        artifacts = [p for p in tracked if p.endswith((FREE, EVIDENCE, REPORT))]
        if artifacts:
            problems.append(f"artifacts tracked: {artifacts}")
        paths = [p for p in tracked if re.search(r"aramgg-full-ingest|aramgg-identity-diagnostic|aramgg-proof|probe_aramgg", p)]
        if paths:
            problems.append(f"paid-lane files tracked: {paths}")
        github = {rev: git("rev-parse", f"{rev}:.github").strip() for rev in (self.base, "HEAD")}
        if github[self.base] != github["HEAD"]:
            problems.append(".github differs from main's")
        # the scheduled path: update-data.yml gives update-data.sh the key, which runs the lane as the gate did
        workflow, script = git("show", "HEAD:.github/workflows/update-data.yml"), git("show", "HEAD:scripts/update-data.sh")
        command = "python3 scripts/fetch_aramgg_stats.py"
        if "ARAMGG_DATA_API_KEY: ${{ secrets.ARAMGG_DATA_API_KEY }}" not in workflow or "run: ./scripts/update-data.sh" not in workflow \
                or not re.search(r"(?m)^\s*schedule:", workflow) \
                or not re.search(re.escape(command) + r"(?: --resume)? \|\| aramgg=\$\?", script):
            problems.append("the scheduled lane is not wired as this check expects (update-data.yml key → update-data.sh → fetch_aramgg_stats.py)")
        lane = {}
        try:
            g = self.gate("head:lane-fail-closed")
            text = g["text"]
            audit = json.loads(re.search(r"^LANE-AUDIT (.+)$", text, re.M).group(1))
            lane = {"gateExit": g["exit"], **audit}
            want = {"command": command, "cwd": "repository root", "exit": 2, "key": "placeholder", "lane": "absent",
                    "skipped": True, "sockets": [], "processes": [], "writes": [], "dataUnchanged": True,
                    "clientModulesImported": [], "networkModulesLoaded": []}
            got = {k: audit.get(k) for k in want}
            if g["exit"] != 0 or got != want or g["rev"] != self.gates["head"] or "LANE-FAIL-CLOSED PASS" not in text:
                problems.append(f"the scheduled lane did not skip cleanly: {got}")
            if "aramgg_adapter_contract" not in audit.get("modules", []):
                problems.append("the lane did not run (it never imported its contract)")
            if f"lane env ARAMGG_DATA_API_KEY: {LANE_DUMMY_KEY}" not in text or "lane env WASFUN_ARAMGG_LANE: absent" not in text:
                problems.append("the lane gate's environment is not the placeholder key without a lane switch")
        except (KeyError, ValueError, OSError, AttributeError) as e:
            problems.append(f"head:lane-fail-closed: {type(e).__name__}: {e}")
        evidence = {"namingOutsideThisChange": naming, "artifactsTracked": artifacts, "paidLaneFiles": paths,
                    "github": github, "scheduledLane": {"workflow": ".github/workflows/update-data.yml", "script": "scripts/update-data.sh",
                                                        "command": command, "gate": lane},
                    "placeholderKey": LANE_DUMMY_KEY}
        return (FAIL if problems else PASS), ("; ".join(problems[:5]) or (
            f"only the files this change adds name the compiler or its artifacts, none is tracked, and no workflow, trigger or lane switch "
            f"is added (.github is main's); the scheduled update-data lane, run as update-data.sh runs it with a key and no lane switch, "
            f"exits 2 'lane skipped' before importing the HTTP client or any network module: no socket, no process, no write, data unchanged")), evidence

    def check_repo_gates(self):
        problems, evidence, ids = [], {}, {}
        head = git("rev-parse", "HEAD").strip()
        if self.gates.get("base") != self.base:
            problems.append(f"the gates' base {str(self.gates.get('base'))[:7]} is not main as this branch left it ({self.base[:7]})")
        since = git("diff", "--name-only", self.gates["head"], "HEAD").splitlines()
        if any(not p.startswith(BUNDLE) for p in since):
            problems.append(f"code changed after the gates ran: {since[:5]}")
        tools = {name: sha256((ROOT / BUNDLE / "gates" / name).read_bytes()) if (ROOT / BUNDLE / "gates" / name).is_file() else None
                 for name in self.gates.get("tools", {})}
        if not tools or tools != self.gates["tools"] or not {"run-gates.sh", "unittest_ids.py", "vitest_ids.py", "lane_fail_closed.py",
                                                             "evidence-scan/scan.py", "evidence-scan/selftest.py"} <= set(tools):
            problems.append("the gate tools that ran are not the bundle's")
        tsc = {}
        for side in ("base", "head"):
            v, u, t = self.gate(f"{side}:vitest-full"), self.gate(f"{side}:python-discover"), self.gate(f"{side}:tsc")
            tsc[side] = sorted(line.strip() for line in t["text"].splitlines() if re.search(r"error TS\d+", line))
            ids[side] = {"vitest": self.test_ids(v["text"]), "python": self.test_ids(u["text"])}
            evidence[side] = {"rev": v["rev"], "vitest": self.vitest_counts(v["text"]), "unittest": self.unittest_counts(u["text"]),
                              "tscErrors": len(tsc[side]), "exits": {"vitest": v["exit"], "unittest": u["exit"]}}
            if {v["rev"], u["rev"], t["rev"]} != {self.base if side == "base" else self.gates["head"]}:
                problems.append(f"{side} gates ran at another revision")
        bv, hv, bp, hp = ids["base"]["vitest"], ids["head"]["vitest"], ids["base"]["python"], ids["head"]["python"]
        # vitest: main's tests by name, each with its outcome, and the one new patch-grammar test
        if not set(bv) <= set(hv) or set(hv) - set(bv) != NEW_VITEST_TESTS:
            problems.append(f"vitest head - main = {sorted(set(hv) - set(bv))[:3]}, main - head = {sorted(set(bv) - set(hv))[:3]}")
        if any(hv.get(t) != o for t, o in bv.items()) or any(hv[t] != "passed" for t in NEW_VITEST_TESTS if t in hv):
            problems.append(f"vitest outcomes changed: {sorted(t for t, o in bv.items() if hv.get(t) != o)[:3]}")
        if set(hv.values()) - {"passed", "skipped"} or set(bv.values()) - {"passed", "skipped"} \
                or evidence["head"]["exits"]["vitest"] or evidence["base"]["exits"]["vitest"]:
            problems.append(f"vitest not green: head {dict(Counter(hv.values()))}, main {dict(Counter(bv.values()))}")
        # unittest: main's tests by name with their outcomes, plus the presentation compiler's and the two new ones
        present = {t for t in hp if t.startswith("test_aramgg_present.")}
        if not set(bp) <= set(hp) or set(hp) - set(bp) != present | NEW_PYTHON_TESTS or not present:
            problems.append(f"unittest head - main - present = {sorted(set(hp) - set(bp) - present)[:5]}, main - head = {sorted(set(bp) - set(hp))[:5]}")
        changed = sorted(t for t, o in bp.items() if hp.get(t) != o)
        if changed:
            problems.append(f"unittest outcomes changed between main and head: {changed[:5]}")
        head_red = sorted(t for t, o in hp.items() if o not in ("ok", "skip"))
        if head_red or evidence["head"]["exits"]["unittest"] or any(hp[t] != "ok" for t in present | NEW_PYTHON_TESTS if t in hp):
            problems.append(f"unittest not green at head: {head_red[:5]}")
        base_red = {t: o for t, o in bp.items() if o not in ("ok", "skip")}
        if base_red or evidence["base"]["exits"]["unittest"]:
            problems.append(f"main's unittest is not green: {base_red}")
        skipped = {side: sorted(t for t, o in ids[side]["python"].items() if o == "skip") for side in ("base", "head")}
        if skipped["head"] != skipped["base"]:
            problems.append(f"unittest skips differ: main {skipped['base']}, head {skipped['head']}")
        for version in ("py311", "py39"):
            g = self.gate(f"head:present-unittest-{version}")
            got = self.test_ids(g["text"])
            if g["exit"] or set(got) != present or set(got.values()) != {"ok"}:
                problems.append(f"head:present-unittest-{version}: {len(got)} tests, {dict(Counter(got.values()))}, not the {len(present)} of discover all ok")
        for gid in ("head:aramgg-focused", "head:lint", "head:build", "head:public-boundary", "head:rendered-html-lint",
                    "head:model-pytest", "head:overlay-build", "head:overlay-test", "head:patch-parity", "head:clock-shift",
                    "head:lane-fail-closed", "head:evidence-scan", "head:evidence-scan-selftest"):
            g = self.gate(gid)
            evidence[gid] = g["exit"]
            if g["exit"] != 0 or g["rev"] != self.gates["head"]:
                problems.append(f"{gid} exit {g['exit']} at {g['rev'][:7]}")
        focused = self.test_ids(self.gate("head:aramgg-focused")["text"])
        if focused != {t: o for t, o in hp.items() if t.startswith("test_aramgg_")}:
            problems.append(f"head:aramgg-focused: {len(focused)} tests, not discover's ARAMGG tests with their outcomes")
        scan = re.search(r"^EVIDENCE-SCAN (\{.+\})$", self.gate("head:evidence-scan")["text"], re.M)
        scan = json.loads(scan.group(1)) if scan else {}
        if scan.get("verdict") != "PASS" or scan.get("paidDerived") != 0 or scan.get("secretFiles") != 0 \
                or scan.get("rev") != self.gates["head"] or scan.get("base") != self.base:
            problems.append(f"head:evidence-scan: {scan or 'no EVIDENCE-SCAN line'}")
        selftest = re.search(r"^EVIDENCE-SCAN-SELFTEST (PASS|FAIL) \((\d+) controls\)$", self.gate("head:evidence-scan-selftest")["text"], re.M)
        if not selftest or selftest.group(1) != "PASS":
            problems.append("head:evidence-scan-selftest did not pass")
        evidence.update(evidenceScan=scan, evidenceScanControls=int(selftest.group(2)) if selftest else None)
        pytest_text = self.gate("head:model-pytest")["text"]
        model = re.search(r"(\d+) passed", pytest_text)
        if not model or re.search(r"\d+ (failed|errors?)\b", pytest_text):
            problems.append("model pytest not green")
        problems += self.clock_shift_gate(hp, hv, model.group(1) if model else None)
        problems += self.patch_parity_gate(hp)
        if set(tsc["head"]) - set(tsc["base"]):
            problems.append(f"new typecheck errors: {sorted(set(tsc['head']) - set(tsc['base']))[:5]}")
        # Every gate must exit 0 but the typecheck, held to "No new typecheck errors": its errors are main's and fixing
        # them is out of scope.
        accepted = {"base:tsc", "head:tsc"}
        nonzero = sorted(g["id"] for g in self.gates.get("gates", []) if g.get("exit") != 0)
        if set(nonzero) - accepted:
            problems.append(f"gates not green: {sorted(set(nonzero) - accepted)}")
        tsc_exit = {side: self.gate(f"{side}:tsc")["exit"] for side in ("base", "head")}
        if tsc_exit["head"] != 0 and not tsc["head"]:
            problems.append("the head typecheck failed without a TS diagnostic")
        evidence.update(comparedByName={"vitestMain": len(bv), "vitestHead": len(hv), "unittestMain": len(bp), "unittestHead": len(hp),
                                        "presentTests": len(present), "newTests": sorted(NEW_PYTHON_TESTS | NEW_VITEST_TESTS)},
                        redAtMain=base_red, skipped=skipped, gatesHead=self.gates["head"], verifiedHead=head, changedSinceGates=since,
                        nonzeroExits=nonzero, tscExit=tsc_exit, tools=self.gates.get("tools"),
                        acceptedNonzero={g: "pre-existing typecheck errors, identical on main and at head; the brief requires 'No new typecheck errors'"
                                         for g in nonzero if g in accepted})
        b, h = evidence["base"], evidence["head"]
        typecheck = (f"tsc exits {tsc_exit['head']} at head and {tsc_exit['base']} on main on the same {h['tscErrors']} pre-existing errors, none new"
                     if tsc_exit["head"] else f"typecheck clean ({b['tscErrors']} errors on main)")
        return (FAIL if problems else PASS), ("; ".join(problems[:6]) or (
            f"tests compared by name with main ({self.base[:7]}): vitest {len(hv)} at head = main's {len(bv)} with their outcomes + 1 new; unittest "
            f"{len(hp)} at head = main's {len(bp)} with their outcomes + {len(present)} presentation tests + 2 new, main green; {typecheck}; the "
            f"ARAMGG tests alone ({len(focused)}), lint, build, public boundary, rendered-HTML lint, model pytest, overlay build and tests, the "
            f"lane fail-closed run, the evidence scan (no paid-derived value, no secret) and its {evidence['evidenceScanControls']} self-test "
            f"controls pass; patch parity, and every suite with the clock 400 and 3650 days ahead pass")), evidence

    def clock_shift_gate(self, python: dict, vitest: dict, model_passed: str | None) -> list:
        """Problems unless, at 400 and 3650 days ahead, both controls saw the shifted clock and every Python, model and
        vitest test ran and passed as it does at the real clock."""
        problems, text = [], self.gate("head:clock-shift")["text"]
        parts = self.sections(text)
        for d in (400, 3650):
            for suite in ("python-control", "vitest-control", "python", "model-pytest", "vitest"):
                if f"CLOCK-SHIFT {d} {suite} exit 0" not in text or f"shift-{d}-{suite}" not in parts:
                    problems.append(f"clock-shift {d} days: {suite} did not pass")
            if f"clock-shift control: python clock {d} days ahead" not in parts.get(f"shift-{d}-python-control", ""):
                problems.append(f"clock-shift {d} days: the Python control did not see the shifted clock")
            if not re.search(r"Tests\s+1 passed \(1\)", parts.get(f"shift-{d}-vitest-control", "")):
                problems.append(f"clock-shift {d} days: the vitest control did not pass")
            for name, want in (("python", python), ("vitest", vitest)):
                got = self.test_ids(parts.get(f"shift-{d}-{name}", ""))
                if got != want:
                    problems.append(f"clock-shift {d} days: {name} ran {len(got)} tests, {len(set(got) ^ set(want))} differ by name or outcome {sorted(t for t in got if got[t] != want.get(t))[:3]}")
            if model_passed is None or not re.search(rf"\b{model_passed} passed\b", parts.get(f"shift-{d}-model-pytest", "")):
                problems.append(f"clock-shift {d} days: model pytest is not the {model_passed} passed")
        return problems

    def patch_parity_gate(self, python: dict) -> list:
        """Problems unless both twins pass the shared patch fixture at the head and the base's Python grammar fails it on
        a trailing newline and on non-ASCII digits."""
        problems, text = [], self.gate("head:patch-parity")["text"]
        parts = self.sections(text)
        py = self.test_ids(parts.get("head-python", "") or "TEST-ID missing none")
        if py.get("test_patch_version.PatchVersion.test_shared_fixture") != "ok" or any(python.get(t) != o for t, o in py.items()):
            problems.append(f"patch parity: the Python twin {py}")
        ts = self.test_ids(parts.get("head-vitest", "") or "TEST-ID missing none")
        if any(ts.get(t) != "passed" for t in NEW_VITEST_TESTS) or set(ts.values()) != {"passed"}:
            problems.append(f"patch parity: the TypeScript twin {ts}")
        red = parts.get("base-grammar-red", "")
        if self.test_ids(red or "TEST-ID missing none") != {"test_patch_version.PatchVersion.test_shared_fixture": "fail"} \
                or "(patch='26.19\\n')" not in red or "(patch='\uff12\uff16.\uff11\uff19')" not in red:
            problems.append("patch parity: the base's grammar did not fail the shared fixture on a trailing newline and full-width digits")
        if "PATCH-PARITY head-python exit 0" not in text or "PATCH-PARITY head-vitest exit 0" not in text or "PATCH-PARITY base-grammar-red exit 1" not in text:
            problems.append("patch parity: the gate's exits")
        return problems

    def check_source_counts(self):
        counts, problems = self.pin["counts"], []
        paid = self.pin["provenance"]["paidRun"]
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
        if (self.feed["dataVersion"], self.feed["patch"]) != (paid["release"], "26.19") or self.global_feed["dataVersion"] != self.feed["dataVersion"]:
            problems.append("release")
        evidence = {**got, "patch": self.feed["patch"], "dataVersion": self.feed["dataVersion"], "dataDate": self.feed.get("dataDate"),
                    "fetchedAt": self.feed.get("fetchedAt"), "winRatePatches": dict(patches), "populations": pops,
                    "paidRun": paid["runId"]}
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

    def check_censoring_is_evidence_only(self):
        """An outcome decides a row's evidence, never whether or where it is listed: with every outcome withheld each board
        keeps its rows in the provider's order; a censored row whose rate is published later is the same row, measured;
        the boards are exactly the listed eligible rows; an augment is on a champion's board only if listed for it."""
        problems = []

        def withhold_all(feed):  # the provider publishes no champion's rate, wins or games
            for c in feed["champions"].values():
                for r in c.get("augments") or []:
                    r.update(winRate=None, wins=None, games=None)
        run = self.mutant("all-outcomes-withheld", list(self.feed["champions"]), withhold_all)
        if run.code != 0:
            problems.append(f"all-outcomes-withheld exit {run.code}")
        else:
            for slug in sorted(self.roster, key=utf16):
                problems += self.censored(run, slug, lambda aid, old: "not-published", control=False)
        # a censored row published later: the champion with a censored row and two measured rows in every column
        z = next((slug for slug in sorted(self.roster, key=utf16) if all(
            (slug, r) in self.columns and Counter(self.states[(slug, x["augmentId"])] == MEASURED for x in self.columns[(slug, r)])[True] >= 2
            and any(self.states[(slug, x["augmentId"])] != MEASURED for x in self.columns[(slug, r)]) for r in RARITIES)), None)
        control = next(slug for slug in sorted(self.roster, key=utf16) if slug != z and all((slug, r) in self.columns for r in RARITIES))
        published, enriched = {}, 0
        if z is None:
            problems.append("no champion has a censored row and two measured rows in every column to publish")
        else:
            targets = sorted((x["augmentId"] for r in RARITIES for x in self.columns[(z, r)] if self.states[(z, x["augmentId"])] != MEASURED), key=utf16)
            population = {r: next(x["winRatePopulation"] for x in self.columns[(z, r)] if self.states[(z, x["augmentId"])] == MEASURED) for r in RARITIES}
            for i, aid in enumerate(targets):
                games = 100.0 + 7 * i
                wins = 40.0 + i % 21
                rarity = self.source_rows[(z, aid)][0]["rarity"]
                published[aid] = {"winRate": round(100 * wins / games, 2), "wins": wins, "games": games, "winRatePatch": self.patch,
                                  "winRatePopulation": population[rarity]}

            def publish(feed):
                for r in self.rows_of(feed, z):
                    if r.get("augmentId") in published:
                        r.update(published[r["augmentId"]])
            run = self.mutant("censored-published", [z, control], publish)
            if run.code != 0:
                problems.append(f"censored-published exit {run.code}: {run.stderr.strip()[:160]}")
            else:
                free, private = run.entries()
                rows = private[z]["rows"]
                if set(rows) != set(self.private_by[z]["rows"]):
                    problems.append(f"publishing {z}'s censored rates changed its rows")
                for aid, x in rows.items():
                    want = published.get(aid)
                    if want is not None:
                        got = (x["evidence"], x["winRate"], x["wins"], x["games"], x["patch"], x["population"])
                        if got != (MEASURED, want["winRate"], want["wins"], want["games"], want["winRatePatch"], want["winRatePopulation"]):
                            problems.append(f"{z}/{aid} published {want} but shows {got}")
                        else:
                            enriched += 1
                    elif {k: v for k, v in x.items() if k not in ("grade", "order")} != {k: v for k, v in self.private_by[z]["rows"][aid].items() if k not in ("grade", "order")}:
                        problems.append(f"{z}/{aid}: a measured row's evidence changed when other rows were published")
                for rarity in RARITIES:
                    col = [{**r, **published.get(r["augmentId"], {})} for r in self.columns[(z, rarity)]]
                    measured = sorted((r for r in col if r["augmentId"] in published or self.states[(z, r["augmentId"])] == MEASURED), key=lambda r: utf16(r["augmentId"]))
                    post = dict(zip((r["augmentId"] for r in measured), self.mod.posteriors(measured)))
                    want = self.expected_board(z, rarity, post)
                    got = free[z]["rarities"][rarity]
                    if [r["augmentId"] for r in got] != want or [r["grade"] for r in got] != [blom(k, len(want)) for k in range(1, len(want) + 1)]:
                        problems.append(f"{z}/{rarity}: once published, not the provider's order with each tier's measured rows re-sorted by posterior")
                    if {r["augmentId"] for r in got} != {r["augmentId"] for r in self.free_by[z]["rarities"][rarity]}:
                        problems.append(f"{z}/{rarity}: publishing a rate changed which rows are on the board")
                if free[control] != self.free_by[control] or private[control] != self.private_by[control]:
                    problems.append(f"censored-published: control {control} changed")
        # the boards are the listed eligible rows, by their own champion's listing alone
        listed: dict = {}
        for (slug, aid), src in self.source_rows.items():
            if slug in self.roster and aid in self.cat and (self.cat[aid].get("availability") or {}).get("status") == "confirmed_live":
                listed.setdefault(aid, set()).add(slug)
        boarded: dict = {}
        for slug in self.free_by:
            for _, row in self.free_rows(slug):
                boarded.setdefault(row["augmentId"], set()).add(slug)
        eligible = {aid: {slug for slug in slugs if (slug, aid) in self.states} for aid, slugs in listed.items()}
        unlisted = sorted(f"{s}/{a}" for a, slugs in boarded.items() for s in slugs - listed.get(a, set()))
        if unlisted:
            problems.append(f"on a board without a listing: {unlisted[:5]}")
        if {a: v for a, v in eligible.items() if v} != boarded:
            problems.append("the boarded champions of an augment are not the champions whose listing of it is eligible")
        live = {aid for aid, x in self.cat.items() if (x.get("availability") or {}).get("status") == "confirmed_live" and x.get("rarity") in RARITIES}
        selective = sorted((a for a in boarded if len(boarded[a]) < len(self.roster)), key=utf16)
        absent = sum(len(self.roster) - len(listed.get(a, set())) for a in live)
        evidence = {"allOutcomesWithheld": "every board keeps its rows in the provider's order, each not-published, no number",
                    "publishedLater": {"champion": z, "control": control, "rowsPublished": len(published), "rowsEnriched": enriched},
                    "liveAugments": len(live), "augmentsOnSomeBoard": len(boarded), "selectiveAugments": len(selective),
                    "liveAugmentChampionPairsUnlisted": absent, "boardedWithoutListing": len(unlisted)}
        return (FAIL if problems else PASS), ("; ".join(problems[:5]) or (
            f"with every outcome in the feed withheld, all {len(self.columns)} boards keep their rows in the provider's order, each not-published "
            f"with no number; {z}'s {len(published)} censored rows given published rates are the same rows, now measured with exactly those numbers, "
            f"each tier's measured rows re-sorted among their places; each of the {len(boarded)} boarded augments is on exactly the boards of the "
            f"champions whose listing of it is eligible ({len(selective)} selective), and the {absent} unlisted live champion-augment pairs are on none")), evidence

    def check_tier_boundary(self):
        """sourceTier is a hard boundary, whatever the ranks. On every board the rows stand by sourceTier, stronger first,
        read from the source rows (not from this verifier's rebuild). Then, in every column of two tiers or more, the
        strongest tier's first-ranked row and the weakest tier's last-ranked row exchange ranks, so that rank alone would
        put a weaker tier first; compiled, every champion keeps its status and its rows with their evidence, and every
        board is this verifier's rebuild with the exchanged ranks, with the grades of its places: no row leaves its tier."""
        problems, multi, inverted = [], [], 0
        tier_of = lambda slug, aid: self.source_rows[(slug, aid)][0]["sourceTier"]
        keys = sorted(self.columns, key=lambda k: (utf16(k[0]), k[1]))
        for slug, rarity in keys:
            tiers = [tier_of(slug, r["augmentId"]) for r in self.free_by[slug]["rarities"][rarity]]
            if tiers != sorted(tiers):
                inverted += 1
                problems.append(f"{slug}/{rarity}: a weaker tier above a stronger one")
            if len({r["sourceTier"] for r in self.columns[(slug, rarity)]}) > 1:
                multi.append((slug, rarity))
        exchanged = {}  # (champion, rarity) -> augmentId -> its exchanged rank
        for key in multi:
            col = self.columns[key]
            by_rank = lambda r: (r["sourceRank"], utf16(r["augmentId"]))
            a = min((r for r in col if r["sourceTier"] == min(x["sourceTier"] for x in col)), key=by_rank)
            b = max((r for r in col if r["sourceTier"] == max(x["sourceTier"] for x in col)), key=by_rank)
            exchanged[key] = {a["augmentId"]: b["sourceRank"], b["augmentId"]: a["sourceRank"]}

        def exchange(feed):
            for (slug, _), ranks in exchanged.items():
                for r in self.rows_of(feed, slug):
                    if r.get("augmentId") in ranks:
                        r["sourceRank"] = ranks[r["augmentId"]]
        run = self.mutant("ranks-contradict-tiers", list(self.feed["champions"]), exchange)
        rank_alone, rebuilt = 0, 0
        if run.code != 0:
            problems.append(f"ranks-contradict-tiers exit {run.code}: {run.stderr.strip()[:160]}")
        else:
            free, private = run.entries()
            for slug, rarity in keys:
                ranks = exchanged.get((slug, rarity))
                if ranks:
                    want = self.expected_board(slug, rarity, ranks=ranks)
                    alone = sorted(self.columns[(slug, rarity)], key=lambda r: (ranks.get(r["augmentId"], r["sourceRank"]), utf16(r["augmentId"])))
                    tiers = [r["sourceTier"] for r in alone]
                    rank_alone += tiers != sorted(tiers)
                else:
                    want = [r["augmentId"] for r in self.free_by[slug]["rarities"][rarity]]
                got = free[slug]["rarities"][rarity]
                if [r["augmentId"] for r in got] == want and [r["grade"] for r in got] == [blom(k, len(want)) for k in range(1, len(want) + 1)]:
                    rebuilt += 1
                else:
                    problems.append(f"{slug}/{rarity}: with the ranks exchanged, not each tier's rows in their new rank order with its measured rows re-sorted among their places")
            bare = lambda rows: {aid: {k: v for k, v in x.items() if k not in ("grade", "order")} for aid, x in rows.items()}
            for slug in sorted(self.free_by, key=utf16):
                if free[slug]["status"] != self.free_by[slug]["status"] or bare(private[slug]["rows"]) != bare(self.private_by[slug]["rows"]):
                    problems.append(f"{slug}: exchanging ranks changed its status, its rows or their evidence")
            if rank_alone != len(exchanged):
                problems.append(f"the exchange contradicts the tiers in {rank_alone} of {len(exchanged)} columns")
        evidence = {"boards": len(keys), "boardsWithAWeakerTierAbove": inverted, "columnsOfTwoTiersOrMore": len(multi),
                    "columnsExchanged": len(exchanged), "rankAloneWouldPutAWeakerTierFirst": rank_alone, "boardsAsRebuilt": rebuilt}
        return (FAIL if problems else PASS), ("; ".join(problems[:5]) or (
            f"on all {len(keys)} boards the rows stand by sourceTier, stronger first (read from the source rows); with the strongest tier's first "
            f"and the weakest tier's last rank exchanged in each of the {len(exchanged)} columns of two tiers or more (by rank alone a weaker tier "
            f"would stand first in all {rank_alone}), every champion keeps its status and its rows with their evidence, and all {rebuilt} boards are "
            f"this verifier's rebuild: each tier's rows in their new rank order, its measured rows re-sorted among their places")), evidence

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
