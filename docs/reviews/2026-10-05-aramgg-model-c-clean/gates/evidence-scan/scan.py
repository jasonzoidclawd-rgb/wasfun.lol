"""Paid-evidence and secret scan of everything this branch adds to main.

    python scan.py --repo DIR --base REV (--rev REV | --worktree) --candidate DIR --out FILE

Scans every file added or modified since BASE: at REV (what a commit or a merge would carry) or, with --worktree, in
the working tree with untracked files (what a commit would carry now). The candidate (the frozen paid feeds) is read
only to recognise its values; the report never prints one. For each file:

- evidence fields: a winRate / wins / games / appearanceRate / pickRate key given a number (JSON, Python, TypeScript or
  prose `key: 1` / `key=1`), by line;
- candidate tuples: a value of a candidate row found with that row. In JSON, an object whose (wins, games) pair is a
  candidate row's, or which names a candidate augment or champion and carries that row's winRate, appearanceRate or
  pickRate. In other text, one line holding a candidate row's wins and games as a pair (`w/g`, `w of g`, `w wins ...
  g games`), or naming a candidate augment and holding a decimal that is that augment's winRate or Seen on some
  champion. Integers alone are never matched: counts of rows and champions are aggregates;
- secrets: credential-shaped strings (tokens, private keys, keys assigned to api_key/secret/token/password names).

Each file is classed by path. synthetic: the compiler's fixture and the tests (synthetic identities and values); it
may hold evidence-field numbers. code: the compiler, the verifier and this review's tools; it may hold evidence-field
numbers (fabricated tamper values) but no candidate tuple. document: everything else (the review's prose and
records); it holds neither.

A (wins, games) pair alone names no row: the candidate holds 18k distinct pairs, dense where games are in the
hundreds, so honest synthetic counts land on some by chance. In a synthetic file a candidate tuple is therefore
paid-derived when it is tied to the candidate: the object or line also names a candidate augment or champion (as a
value or, in JSON, as an enclosing key), or the object shares a candidate row's distinctive fields with that pair
(its appearanceRate, or both its sourceRank and listPosition); and the file's untied pair matches are paid-derived
together when they are more than chance allows: when P(Poisson(expected) >= matches) < 0.001, where expected sums,
over every pair the file holds, the share of the wins values within 10 of it (same games) that are candidate pairs.
Otherwise each is reported as a synthetic coincidence, with the file's expected and observed counts. Every candidate
tuple in a code or document file, and every evidence-field number in a document, is paid-derived. PASS requires
paidDerived = 0 and secrets = 0. selftest.py proves the rules on copies of real candidate rows.
"""
import argparse
import hashlib
import json
import math
import re
import subprocess
from pathlib import Path

EVIDENCE_KEYS = ("winRate", "wins", "games", "appearanceRate", "pickRate")
FIELD = re.compile(r"""(?<![\w])["']?(winRate|wins|games|appearanceRate|pickRate)["']?\s*[:=]\s*-?\d""")
SYNTHETIC = ("scripts/fixtures/", "scripts/test_", "src/lib/__tests__/")
CODE = ("scripts/aramgg_present.py", "scripts/verify_aramgg_present.py", "scripts/patch_version.py")
TOOL_SUFFIXES = (".py", ".sh", ".cjs", ".mjs", ".js")
SECRETS = [
    ("github-token", re.compile(r"\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}|\bgithub_pat_[A-Za-z0-9_]{30,}")),
    ("api-key-prefix", re.compile(r"\bsk-(?:ant-)?[A-Za-z0-9_-]{20,}|\bAKIA[0-9A-Z]{16}\b|\bAIza[0-9A-Za-z_-]{35}\b|\bxox[abprs]-[A-Za-z0-9-]{10,}")),
    ("private-key", re.compile(r"-----BEGIN (?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----")),
    ("bearer", re.compile(r"(?i)\bbearer\s+[A-Za-z0-9._~+/-]{24,}")),
    ("assigned-credential", re.compile(r"""(?i)\b(?:api[_-]?key|secret|token|password|passwd)\b["']?\s*[:=]\s*["'][^"'\s]{16,}["']""")),
]
DECIMAL = re.compile(r"(?<![\w.])(\d{1,3}\.\d{1,4})(?![\w.])")
PAIR = re.compile(r"(?<![\w.])(\d{1,7})\s*(?:/|of|wins?\b[^\d\n]{0,40}?)\s*(\d{1,8})(?:\s*games?\b)?(?![\w.])")
IDENTITY_KEYS = ("augmentId", "name", "slug", "sourceSlug", "augment", "champion")
WINDOW, CHANCE_P = 10, 1e-3


def run(repo, *args, binary=False):
    p = subprocess.run(["/usr/bin/git", "-C", str(repo), *args], capture_output=True, check=True)
    return p.stdout if binary else p.stdout.decode()


def changed(repo, base, rev, worktree):
    """(status, path) of every file added or modified since base."""
    if worktree:
        out = [tuple(line.split("\t")) for line in run(repo, "diff", "--name-status", "--no-renames", base).splitlines()]
        out += [("A", p) for p in run(repo, "ls-files", "--others", "--exclude-standard").splitlines()]
    else:
        out = [tuple(line.split("\t")) for line in run(repo, "diff", "--name-status", "--no-renames", base, rev).splitlines()]
    return sorted((s, p) for s, p in out if s in ("A", "M"))


def content(repo, rev, path, worktree):
    return (Path(repo) / path).read_bytes() if worktree else run(repo, "show", f"{rev}:{path}", binary=True)


def klass(path, bundle):
    if path.startswith(SYNTHETIC):
        return "synthetic"
    if path in CODE or (path.startswith(bundle) and path.endswith(TOOL_SUFFIXES)):
        return "code"
    return "document"


def num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def poisson_tail(lam, k):
    """P(X >= k) for X ~ Poisson(lam)."""
    if k <= 0:
        return 1.0
    if lam <= 0:
        return 0.0
    return max(0.0, 1.0 - sum(math.exp(-lam + i * math.log(lam) - math.lgamma(i + 1)) for i in range(k)))


class Candidate:
    def __init__(self, d: Path):
        feed = json.loads((d / "champion-build-feed.json").read_text(encoding="utf-8"))
        glob = json.loads((d / "augment-stats-feed.json").read_text(encoding="utf-8"))
        self.pairs, self.by_name, self.champ_rates, self.wins_at, self.distinct = set(), {}, {}, {}, {}
        for slug, c in feed["champions"].items():
            self.champ_rates[slug.lower()] = {float(c[k]) for k in ("winRate", "pickRate") if num(c.get(k))}
            for r in c.get("augments") or []:
                if num(r.get("wins")) and num(r.get("games")):
                    pair = (int(r["wins"]), int(r["games"]))
                    self.pairs.add(pair)
                    self.wins_at.setdefault(pair[1], set()).add(pair[0])
                    self.distinct.setdefault(pair, []).append((r.get("appearanceRate"), r.get("sourceRank"), r.get("listPosition")))
                rates = {float(r[k]) for k in ("winRate", "appearanceRate") if num(r.get(k))}
                for key in (r.get("augmentId"), r.get("name"), r.get("sourceSlug")):
                    if isinstance(key, str) and len(key) >= 4:
                        self.by_name.setdefault(key.lower(), set()).update(rates)
        for r in glob["rows"]:
            rates = {float(r[k]) for k in ("winRate", "pickRate") if num(r.get(k))}
            for key in (r.get("augmentId"), r.get("name"), r.get("sourceSlug")):
                if isinstance(key, str) and len(key) >= 4:
                    self.by_name.setdefault(key.lower(), set()).update(rates)
        self.identities = set(self.by_name) | {s for s in self.champ_rates if len(s) >= 4}
        names = sorted(self.by_name, key=len, reverse=True)
        self.name_re = self.word_re(names)
        self.identity_re = self.word_re(sorted(self.identities, key=len, reverse=True))

    @staticmethod
    def word_re(names):
        return re.compile(r"(?<![A-Za-z0-9])(?:" + "|".join(re.escape(n) for n in names) + r")(?![A-Za-z0-9])", re.I) if names else None

    def density(self, wins, games):
        """Share of the wins values within WINDOW of `wins` (same games, `wins` itself excluded) that are candidate pairs."""
        near = self.wins_at.get(games, ())
        return sum(1 for d in range(-WINDOW, WINDOW + 1) if d and wins + d in near) / (2 * WINDOW)

    def shares_distinctive(self, x, pair):
        for ar, rank, pos in self.distinct.get(pair, ()):
            if (num(ar) and num(x.get("appearanceRate")) and float(ar) == float(x["appearanceRate"])) or \
                    (rank is not None and pos is not None and x.get("sourceRank") == rank and x.get("listPosition") == pos):
                return True
        return False

    def json_matches(self, doc):
        """Candidate tuples in a JSON document's objects (with the object's path), and the density of every pair it holds."""
        found, densities = [], []

        def walk(x, where, keys):
            if isinstance(x, dict):
                w, g = x.get("wins"), x.get("games")
                names = [v.lower() for k, v in x.items() if isinstance(v, str) and k in IDENTITY_KEYS]
                tied = any(n in self.identities for n in names) or any(k.lower() in self.identities for k in keys)
                if num(w) and num(g) and float(w).is_integer() and float(g).is_integer():
                    pair = (int(w), int(g))
                    densities.append(self.density(*pair))
                    if pair in self.pairs:
                        found.append({"at": where, "kind": "wins-games-pair", "tied": tied,
                                      "distinctiveFieldsShared": self.shares_distinctive(x, pair)})
                rates = {float(x[k]) for k in ("winRate", "appearanceRate", "pickRate") if num(x.get(k))}
                if rates and any(rates & (self.by_name.get(n, set()) | self.champ_rates.get(n, set())) for n in names):
                    found.append({"at": where, "kind": "identity-with-its-rate", "tied": True, "distinctiveFieldsShared": False})
                for k, v in x.items():
                    walk(v, f"{where}/{k}", keys + [k])
            elif isinstance(x, list):
                for i, v in enumerate(x):
                    walk(v, f"{where}/{i}", keys)
        walk(doc, "", [])
        return found, densities

    def text_matches(self, text):
        found, densities = [], []
        for n, line in enumerate(text.splitlines(), 1):
            tied = self.identity_re is not None and bool(self.identity_re.search(line))
            for m in PAIR.finditer(line):
                pair = (int(m.group(1)), int(m.group(2)))
                densities.append(self.density(*pair))
                if pair in self.pairs:
                    found.append({"line": n, "kind": "wins-games-pair", "tied": tied, "distinctiveFieldsShared": False})
            if self.name_re is not None:
                named = {m.group(0).lower() for m in self.name_re.finditer(line)}
                decimals = {float(m.group(1)) for m in DECIMAL.finditer(line)}
                if named and decimals and any(decimals & self.by_name[k] for k in named):
                    found.append({"line": n, "kind": "augment-with-its-rate", "tied": True, "distinctiveFieldsShared": False})
        return found, densities


def classify(k, tuples, densities):
    """Label each tuple; return the file's chance record (synthetic files)."""
    if k != "synthetic":
        for t in tuples:
            t["classification"] = "paid-derived"
        return None
    untied = [t for t in tuples if t["kind"] == "wins-games-pair" and not t["tied"] and not t["distinctiveFieldsShared"]]
    expected = sum(densities)
    p = poisson_tail(expected, len(untied))
    for t in tuples:
        t["classification"] = "synthetic-coincidence" if t in untied and p >= CHANCE_P else "paid-derived"
    return {"pairsHeld": len(densities), "expectedChanceMatches": round(expected, 3), "untiedPairMatches": len(untied),
            "poissonTail": round(p, 6), "threshold": CHANCE_P}


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--repo", type=Path, required=True)
    ap.add_argument("--base", required=True)
    ap.add_argument("--rev")
    ap.add_argument("--worktree", action="store_true")
    ap.add_argument("--candidate", type=Path, required=True)
    ap.add_argument("--bundle", default="docs/reviews/2026-10-05-aramgg-model-c-clean/")
    ap.add_argument("--out", type=Path, required=True)
    a = ap.parse_args()
    if a.worktree == bool(a.rev):
        ap.error("give exactly one of --rev and --worktree")
    base = run(a.repo, "rev-parse", a.base).strip()
    rev = None if a.worktree else run(a.repo, "rev-parse", a.rev).strip()
    cand = Candidate(a.candidate)
    files = []
    totals = {"files": 0, "evidenceFieldMatches": 0, "candidateTupleMatches": 0, "syntheticCoincidences": 0, "secrets": 0, "binary": 0}
    for status, path in changed(a.repo, base, rev, a.worktree):
        raw = content(a.repo, rev, path, a.worktree)
        k = klass(path, a.bundle)
        rec = {"path": path, "status": status, "class": k, "bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest()}
        try:
            text = raw.decode("utf-8")
        except UnicodeDecodeError:
            rec.update(binary=True, paidDerived=True, why="binary file: cannot be scanned, so it cannot be cleared")
            totals["binary"] += 1
            files.append(rec)
            continue
        fields = [{"line": n, "key": m.group(1)} for n, line in enumerate(text.splitlines(), 1) for m in FIELD.finditer(line)]
        tuples, densities = cand.text_matches(text)
        if path.endswith(".json"):
            try:
                more, dens = cand.json_matches(json.loads(text))
                tuples, densities = tuples + more, densities + dens
            except ValueError:
                pass
        chance = classify(k, tuples, densities)
        secrets = [{"line": n, "kind": kind} for n, line in enumerate(text.splitlines(), 1) for kind, rx in SECRETS if rx.search(line)]
        derived = [t for t in tuples if t["classification"] == "paid-derived"]
        paid = bool(derived) or (k == "document" and bool(fields))
        why = ("a candidate row's values" if derived else "evidence-field numbers in a document") if paid else None
        rec.update(evidenceFieldMatches=fields, candidateTupleMatches=tuples, secrets=secrets, paidDerived=paid, why=why)
        if chance is not None:
            rec["chance"] = chance
        totals["evidenceFieldMatches"] += len(fields)
        totals["candidateTupleMatches"] += len(tuples)
        totals["syntheticCoincidences"] += len(tuples) - len(derived)
        totals["secrets"] += len(secrets)
        files.append(rec)
    totals["files"] = len(files)
    paid = [f["path"] for f in files if f["paidDerived"]]
    secret_files = [f["path"] for f in files if f.get("secrets")]
    doc = {"schemaVersion": 2, "base": base, "rev": rev or "working tree (with untracked files)",
           "candidateSha256": {n: hashlib.sha256((a.candidate / n).read_bytes()).hexdigest()
                               for n in ("champion-build-feed.json", "augment-stats-feed.json")},
           "classes": {"synthetic": list(SYNTHETIC), "code": list(CODE) + [f"{a.bundle}*{s}" for s in TOOL_SUFFIXES],
                       "document": "everything else"},
           "rules": {"pairWindow": WINDOW, "chanceThreshold": CHANCE_P,
                     "tied": "names a candidate augment or champion (value or enclosing key)",
                     "distinctiveFields": "appearanceRate, or sourceRank and listPosition together"},
           "totals": {**totals, "paidDerived": len(paid), "secretFiles": len(secret_files)},
           "required": {"paidDerivedCommitted": 0, "secrets": 0},
           "byClass": {c: sum(1 for f in files if f["class"] == c) for c in ("synthetic", "code", "document")},
           "paidDerivedFiles": paid, "secretFiles": secret_files,
           "verdict": "PASS" if not paid and not secret_files else "FAIL", "files": files}
    a.out.parent.mkdir(parents=True, exist_ok=True)
    a.out.write_text(json.dumps(doc, indent=1) + "\n", encoding="utf-8")
    print("EVIDENCE-SCAN " + json.dumps({"verdict": doc["verdict"], "base": base, "rev": doc["rev"], **doc["totals"],
                                         "byClass": doc["byClass"]}))
    return 0 if doc["verdict"] == "PASS" else 1


if __name__ == "__main__":
    raise SystemExit(main())
