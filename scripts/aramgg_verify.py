#!/usr/bin/env python3
"""The ARAMGG production-proof verifier: one candidate, checked from the raw bytes up.

    python3 scripts/aramgg_verify.py --archive DIR --candidate DIR --out DIR \\
        [--run-meta FILE] [--expect-champions 173]

It takes structured inputs only, never prose: the raw archive of one run (every
provider payload as fetched, plus version-end.json and run.json), the candidate
directory `fetch_aramgg_stats.py --candidate-dir` wrote, the production roster,
the identity tables, and data/internal (for the companions the feed validator
reads and the snapshots already there). It re-reads every per-champion payload
with its own small extractor (not AramggNormalizer), recomputes every value
with exact decimal arithmetic, and diffs the candidate against it row by row.

Verdict: PASS only when every required check passes. A check that fails, or
that raises, makes the verdict FAIL. A check that cannot decide makes it
NEEDS_REVIEW: evidence is missing, or a value falls outside what the contract
describes without being provably wrong. Both block promotion. Nothing is
downgraded to a warning.

Exit codes: 0 PASS · 1 FAIL · 2 NEEDS_REVIEW.

It writes these files to --out:
- verdict.json: the verdict and every check.
- evidence.json: the structured bundle for the reviewers.
- manifest-173.json and manifest-173.csv: one row per production champion.
- examples.json: pair examples that cross champions.
- archive-manifest.json: the sha256 of every raw payload, so the raw bytes never
  need to leave the runner.
"""

from __future__ import annotations

import argparse
import csv
import gzip
import hashlib
import json
import shutil
import statistics
import sys
import tempfile
from collections import Counter
from dataclasses import dataclass, field
from decimal import Decimal, InvalidOperation
from fractions import Fraction
from pathlib import Path

PASS, FAIL, NEEDS_REVIEW = "PASS", "FAIL", "NEEDS_REVIEW"
ROOT = Path(__file__).resolve().parent.parent
PROVIDER = "aramgg"
FEEDS = ("augment-stats-feed.json", "champion-build-feed.json")
COMPANIONS = ("changed-augments.json", "augment-kit-tags.json")
SERVICE, API_VERSION, SCHEMA_VERSION = "aramgg-data-api", "v1", 1
RARITY_CODES = {0: "silver", 1: "gold", 2: "prismatic"}
# the lane rounds a converted percentage to 4 places: anything within half of that is the same value
CONVERSION_TOLERANCE_PCT = Decimal("0.00005")
# a pair rate within this of the global rate counts as equal to it (the lane's copy tolerance)
EQUAL_TOLERANCE_PCT = Decimal("0.005")
# measured pair rows may equal the global rate by coincidence (16.19.1: 5 of 20,082); more is a copy
MAX_EQUAL_SHARE = Decimal("0.01")
MIN_EXAMPLES = 10
OUTCOME = ("win_rate", "num_games", "num_win_games")
# every key a candidate pair row may carry; anything else (a `pickRate`, say) is not the lane's
PAIR_ROW_KEYS = {"rarity", "sourceSlug", "name", "listPosition", "appearanceRate", "winRate", "augmentId", "identity",
                 "sourceKey", "population", "sourceRank", "sourceTier", "games", "wins", "winRatePopulation",
                 "winRatePatch", "winRateDate", "winRateGeneratedAt", "winRateMinimumGames"}
DECIDED_IDENTITIES = {"key", "alias", "name", "alias:unresolved"}
REQUIRED_CHECKS = (
    "inputs", "same-release", "roster", "archive-coverage", "provider-lists-complete", "global-rows",
    "identities", "champion-rows", "pair-accounting", "pair-values", "triplets", "zero-games",
    "semantics", "appearance", "win-rate-provenance", "provenance", "legacy-leakage", "snapshots",
    "snapshot-completeness", "feed-validator", "counts", "run-record", "run-identity", "examples", "candidate-files",
)


class VerifyError(ValueError):
    pass


# ── exact values ──────────────────────────────────────────────────────────
def dec(value: object, where: str) -> Decimal | None:
    """A provider or feed number as an exact Decimal (None stays None)."""
    if value is None:
        return None
    if isinstance(value, bool) or not isinstance(value, (int, float, str)):
        raise VerifyError(f"{where}: {value!r} is not a number")
    text = repr(value) if isinstance(value, float) else str(value).strip()
    try:
        number = Decimal(text)
    except InvalidOperation:
        raise VerifyError(f"{where}: {value!r} is not a number") from None
    if not number.is_finite():
        raise VerifyError(f"{where}: {value!r} is not finite")
    return number


def fraction_pct(value: object, where: str) -> Decimal | None:
    """A documented 0-1 provider fraction as an exact percentage."""
    number = dec(value, where)
    if number is None:
        return None
    if not 0 <= number <= 1:
        raise VerifyError(f"{where}: {value!r} is outside the documented 0..1 scale")
    return number * 100


def count(value: object, where: str) -> int | None:
    if value is None:
        return None
    if isinstance(value, bool):
        raise VerifyError(f"{where}: {value!r} is not a count")
    if isinstance(value, str) and value.strip().isdigit():
        return int(value.strip())
    if isinstance(value, int) and value >= 0:
        return value
    if isinstance(value, float) and value.is_integer() and value >= 0:
        return int(value)
    raise VerifyError(f"{where}: {value!r} is not a non-negative integer")


def places(value: object) -> int:
    exponent = Decimal(str(value).strip()).as_tuple().exponent
    return -exponent if isinstance(exponent, int) and exponent < 0 else 0


def rate_tolerance(raw_rate: object) -> Fraction:
    """Half a unit in the last place the provider published (4 places at least: '0.5234' means 52.34%)."""
    return Fraction(1, 2 * 10 ** max(4, places(raw_rate)))


def year_patch(client_version: str) -> str:
    major, minor = client_version.split(".")[:2]
    return f"{int(major) + 10}.{int(minor)}"


def population(source: object, region: object) -> str | None:
    if source is None and region is None:
        return None
    return f"{source or 'unstated'}/{region or 'unstated'}"


def same_pct(candidate: object, expected: Decimal | None, where: str) -> bool:
    got = dec(candidate, where)
    if got is None or expected is None:
        return got is None and expected is None
    return abs(got - expected) <= CONVERSION_TOLERANCE_PCT


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def _json(path: Path) -> object:
    return json.loads(path.read_text(encoding="utf-8"))


# ── the raw payloads, read on their own ───────────────────────────────────
@dataclass
class RawChampion:
    cid: str
    status: str  # ok | 404 | not-archived | malformed
    version: str | None = None
    date: str | None = None
    population: str | None = None
    rows: dict[str, dict] = field(default_factory=dict)
    error: str | None = None


def extract_champion(cid: str, doc: object) -> RawChampion:
    """One archived per-champion file: {"fetched": true, "payload": tuples or null for a 404}."""
    if doc is None:
        return RawChampion(cid, "not-archived")
    if not isinstance(doc, dict) or doc.get("fetched") is not True:
        return RawChampion(cid, "malformed", error="not an archive record")
    payload = doc.get("payload")
    if payload is None:
        return RawChampion(cid, "404")
    tuples = [payload] if isinstance(payload, list) and payload and isinstance(payload[0], str) else payload
    if not isinstance(tuples, list) or not tuples or not all(isinstance(t, list) and len(t) >= 2 for t in tuples):
        return RawChampion(cid, "malformed", error="not a list of tuples")
    mine = [t for t in tuples if str(t[0]) == cid]
    if len(mine) != 1 or not isinstance(mine[0][1], str):
        return RawChampion(cid, "malformed", error=f"{len(mine)} tuples for this champion")
    try:
        stats = json.loads(mine[0][1])
    except ValueError:
        return RawChampion(cid, "malformed", error="stats_json is not JSON")
    augments = stats.get("augments") if isinstance(stats, dict) else None
    if not isinstance(augments, dict) or not all(isinstance(v, dict) for v in augments.values()):
        return RawChampion(cid, "malformed", error="stats_json has no augments object")
    t = mine[0]
    return RawChampion(cid, "ok", version=t[2] if len(t) > 2 and isinstance(t[2], str) else None,
                       date=t[3] if len(t) > 3 and isinstance(t[3], str) else None,
                       population=population(stats.get("source"), stats.get("region")),
                       rows={str(k): v for k, v in augments.items()})


def raw_rarity(row: dict) -> str | None:
    if row.get("rarityName") in RARITY_CODES.values():
        return row["rarityName"]
    if row.get("rarityName") is None and type(row.get("rarity")) is int:
        return RARITY_CODES.get(row["rarity"])
    return None


@dataclass
class Check:
    id: str
    status: str
    detail: str
    evidence: dict = field(default_factory=dict)


class Verifier:
    def __init__(self, archive: Path, candidate: Path, *, roster: list[dict], identity, data_dir: Path,
                 expected: int, run_meta: dict | None = None):
        self.archive_dir, self.candidate_dir, self.data_dir = archive, candidate, data_dir
        self.roster, self.identity, self.expected, self.run_meta = roster, identity, expected, run_meta
        self.checks: list[Check] = []
        self.evidence: dict = {}
        self.manifest: list[dict] = []
        self.examples: list[dict] = []
        self.archive_manifest: dict[str, str] = {}

    # ── inputs ─────────────────────────────────────────────────────────────
    def load(self) -> None:
        a = self.archive_dir
        self.version = _json(a / "version.json")
        self.version_end = _json(a / "version-end.json")
        self.global_ = _json(a / "global.json")
        self.index = _json(a / "index.json")
        self.run = _json(a / "run.json")
        self.details = {p.stem: _json(p) for p in sorted((a / "details").glob("*.json"))}
        self.archive_manifest = {p.relative_to(a).as_posix(): sha256(p)
                                 for p in sorted(a.rglob("*")) if p.is_file()}
        c = self.candidate_dir
        self.stats, self.build = _json(c / FEEDS[0]), _json(c / FEEDS[1])
        self.candidate_files = {p.relative_to(c).as_posix(): sha256(p) for p in sorted(c.rglob("*")) if p.is_file()}
        self.release = self.version["dataVersion"]
        self.game_patch = self.version["gamePatch"]
        self.by_slug = {r["slug"]: r for r in self.roster}
        self.id_of_slug = {r["slug"]: str(r["id"]) for r in self.roster}
        # the global list, as published
        self.global_rows: dict[str, dict] = {}
        for i, row in enumerate(self.global_["data"]):
            aid = str(row["id"])
            if aid in self.global_rows:
                raise VerifyError(f"augments.json lists {aid} twice")
            self.global_rows[aid] = row
        self.index_rows: dict[str, dict] = {}
        for row in self.index["data"]:
            cid = str(row["id"])
            if cid in self.index_rows:
                raise VerifyError(f"champions.json lists {cid} twice")
            self.index_rows[cid] = row
        self.ranked = [cid for cid, row in self.index_rows.items()
                       if isinstance(row.get("stats"), dict) and row["stats"].get("winRate") is not None]
        self.raw = {cid: extract_champion(cid, self.details.get(cid)) for cid in self.ranked}
        self.cand_stats_rows = {r["sourceSlug"]: r for r in self.stats["rows"]}
        self.cand_champions: dict[str, dict] = self.build["champions"]
        self.cand_pairs: dict[tuple[str, str], dict] = {}
        self.duplicate_pairs: list[list[str]] = []
        for slug, champ in self.cand_champions.items():
            cid = str(champ.get("sourceSlug"))
            for row in champ["augments"]:
                key = (cid, str(row["sourceSlug"]))
                if key in self.cand_pairs:
                    self.duplicate_pairs.append([slug, key[1]])
                self.cand_pairs[key] = {**row, "_slug": slug}
        dropped = self.build["provenance"]["droppedZeroGameRows"]["championAugments"]
        self.dropped = {(str(c), str(a)) for c, a in dropped}
        self.raw_pairs = {(cid, aid): row for cid, ch in self.raw.items() for aid, row in ch.rows.items()}

    def published_global(self, row: dict) -> bool:
        stats = row.get("stats")
        return (row.get("statsAvailable") is True and isinstance(stats, dict) and stats.get("winRate") is not None
                and stats.get("pickRate") is not None and stats.get("gamePatch") in (None, self.game_patch)
                and raw_rarity(row) is not None)

    # ── checks: each returns (status, detail, evidence) ─────────────────────
    def check_inputs(self):
        missing = [n for n in ("version.json", "version-end.json", "global.json", "index.json", "run.json")
                   if not (self.archive_dir / n).is_file()]
        return (FAIL if missing else PASS), f"archive files missing: {missing}" if missing else \
            f"archive holds {len(self.archive_manifest)} files, the candidate {len(self.candidate_files)}", \
            {"archiveFiles": len(self.archive_manifest), "candidateFiles": len(self.candidate_files)}

    def check_same_release(self):
        seen = {
            "config.json": (self.version.get("dataVersion"), self.version.get("gamePatch")),
            "config.json after the loop": (self.version_end.get("dataVersion"), self.version_end.get("gamePatch")),
            "augments.json meta": (self.global_["meta"].get("dataVersion"), self.global_["meta"].get("gamePatch")),
            "champions.json meta": (self.index["meta"].get("dataVersion"), self.index["meta"].get("gamePatch")),
            "run.json": (self.run.get("dataVersion"), self.game_patch),
            "augment-stats-feed": (self.stats.get("dataVersion"), self.stats["provenance"]["observation"].get("sourcePatch")),
            "champion-build-feed": (self.build.get("dataVersion"), self.build["provenance"]["observation"].get("sourcePatch")),
        }
        tuples = Counter(ch.version for ch in self.raw.values() if ch.status == "ok")
        services = {(d.get("service"), d.get("apiVersion"), d.get("schemaVersion"))
                    for d in (self.version, self.version_end, self.global_["meta"], self.index["meta"])}
        problems = [f"{where}: {v}" for where, v in seen.items() if v != (self.release, self.game_patch)]
        problems += [f"per-champion tuples labelled {v!r} ({n})" for v, n in tuples.items()
                     if v is None or v.split(".")[:2] != self.game_patch.split(".")]
        if services != {(SERVICE, API_VERSION, SCHEMA_VERSION)}:
            problems.append(f"service/api/schema {sorted(map(str, services))}")
        evidence = {"dataVersion": self.release, "gamePatch": self.game_patch,
                    "seen": {k: list(v) for k, v in seen.items()}, "tupleVersions": dict(tuples)}
        return (FAIL if problems else PASS), "; ".join(problems) or f"one release {self.release} everywhere", evidence

    def check_roster(self):
        ids = [str(r.get("id")) for r in self.roster]
        slugs = [r.get("slug") for r in self.roster]
        twice = sorted({v for v, n in Counter(ids).items() if n > 1} | {v for v, n in Counter(slugs).items() if n > 1})
        ranked = set(self.ranked)
        mapped = sorted(set(ids) & ranked, key=int)
        missing = sorted(r["slug"] for r in self.roster if str(r.get("id")) not in ranked)
        extra = sorted(ranked - set(ids), key=int)
        cand = self.cand_champions
        wrong = sorted(slug for slug, champ in cand.items()
                       if self.id_of_slug.get(slug) != str(champ.get("sourceSlug")) or champ.get("identity") != "riot-id")
        not_in_candidate = sorted(set(slugs) - set(cand))
        not_in_roster = sorted(set(cand) - set(slugs))
        gate = {"expected": self.expected, "roster": len(self.roster), "mapped": len(mapped), "missing": missing,
                "duplicates": twice, "extra": extra, "providerChampionIds": sorted(self.index_rows, key=int),
                "rankedProviderIds": sorted(ranked, key=int), "candidateChampions": len(cand),
                "candidateNotRiotId": wrong, "rosterNotInCandidate": not_in_candidate,
                "candidateNotInRoster": not_in_roster, "buildFailures": self.build.get("failures")}
        problems = []
        if len(self.roster) != self.expected:
            problems.append(f"roster {len(self.roster)} != {self.expected}")
        if len(mapped) != self.expected or missing or twice:
            problems.append(f"mapped {len(mapped)}, missing {missing[:8]}, duplicates {twice[:8]}")
        if wrong or not_in_candidate or not_in_roster or self.build.get("failures"):
            problems.append(f"candidate champions: not by Riot id {wrong[:8]}, absent {not_in_candidate[:8]}, "
                            f"unknown {not_in_roster[:8]}, failures {len(self.build.get('failures') or [])}")
        status = FAIL if problems else NEEDS_REVIEW if extra else PASS
        detail = "; ".join(problems) or (f"{len(extra)} ranked provider champions are not production champions: {extra}"
                                         if extra else f"expected = {self.expected} / mapped = {len(mapped)} / "
                                                       f"missing = 0 / duplicates = 0")
        return status, detail, gate

    def check_archive_coverage(self):
        by_status = Counter(ch.status for ch in self.raw.values())
        bad = {cid: (ch.status, ch.error) for cid, ch in self.raw.items() if ch.status != "ok"}
        unexpected = sorted(set(self.details) - set(self.ranked), key=str)
        evidence = {"payloadStatus": dict(by_status), "notOk": {k: list(v) for k, v in bad.items()},
                    "archivedButNotRanked": unexpected}
        problems = []
        if bad:
            problems.append(f"{len(bad)} ranked champions without a usable payload: {sorted(bad)[:8]}")
        if unexpected:
            problems.append(f"payloads archived for champions the ranking does not list: {unexpected[:8]}")
        return (FAIL if problems else PASS), "; ".join(problems) or \
            f"{by_status['ok']} of {len(self.ranked)} ranked champions archived with a payload", evidence

    def check_provider_lists_complete(self):
        """Each champion's list against the provider's own count: every row's `total` and the ranks 1..total."""
        short, inconsistent, undeclared = [], [], []
        for cid, ch in self.raw.items():
            if ch.status != "ok":
                continue
            totals = {count(r.get("total"), f"{cid} total") for r in ch.rows.values()}
            ranks = sorted(count(r.get("rank"), f"{cid} rank") or 0 for r in ch.rows.values())
            if totals == {None}:
                undeclared.append(cid)
            elif len(totals) != 1:
                inconsistent.append([cid, sorted(t for t in totals if t is not None)])
            else:
                total = next(iter(totals))
                if total > len(ch.rows):
                    short.append([cid, total, len(ch.rows)])
                elif total != len(ch.rows) or ranks != list(range(1, total + 1)):
                    inconsistent.append([cid, total, len(ch.rows)])
        evidence = {"championsShort": short, "championsInconsistent": inconsistent, "championsWithoutTotal": undeclared}
        if short:
            return FAIL, f"{len(short)} champions list fewer rows than the provider's own total: {short[:5]}", evidence
        if inconsistent or undeclared:
            return NEEDS_REVIEW, f"totals/ranks not 1..total for {len(inconsistent)}, no total for {len(undeclared)}", evidence
        return PASS, "every champion lists exactly its declared total, ranked 1..total", evidence

    def check_global_rows(self):
        expected = {aid for aid, row in self.global_rows.items() if self.published_global(row)}
        cand = self.cand_stats_rows
        problems = []
        if set(cand) != expected:
            problems.append(f"rows {sorted(set(cand) - expected)[:5]} not published, "
                            f"{sorted(expected - set(cand))[:5]} published but absent")
        if len(self.stats["rows"]) != len(cand):
            problems.append("a source row is listed twice in the candidate")
        for aid in sorted(expected & set(cand)):
            raw, row = self.global_rows[aid], cand[aid]
            stats = raw["stats"]
            where = f"augment {aid}"
            enabled = raw.get("enabled")
            availability = "live" if enabled is True else "retired" if enabled is False else "unknown"
            checks = {
                "winRate": same_pct(row.get("winRate"), fraction_pct(stats.get("winRate"), where), where),
                "pickRate": same_pct(row.get("pickRate"), fraction_pct(stats.get("pickRate"), where), where),
                "games": row.get("games") == count(stats.get("games"), where),
                "wins": row.get("wins") == count(stats.get("wins"), where),
                "rarity": row.get("rarity") == raw_rarity(raw),
                "availability": row.get("availability") == availability,
                "name": row.get("name") == str(raw.get("name")).strip(),
                "population": row.get("population") == population(stats.get("source"), stats.get("region")),
            }
            bad = [k for k, ok in checks.items() if not ok]
            if bad:
                problems.append(f"{where}: {bad}")
        not_published = sorted(set(self.global_rows) - expected, key=str)
        evidence = {"listed": len(self.global_rows), "published": len(expected), "notPublished": not_published,
                    "live": sum(1 for r in self.global_rows.values() if r.get("enabled") is True)}
        return (FAIL if problems else PASS), "; ".join(problems[:10]) or \
            f"{len(expected)} global rows equal augments.json", evidence

    def check_identities(self):
        ctx = self.identity
        methods = Counter()
        reviewed_unresolved, unreviewed, unjustified = [], [], []
        live_ids: Counter = Counter()
        for aid, row in self.cand_stats_rows.items():
            raw = self.global_rows.get(aid, {})
            method, target = row.get("identity"), row.get("augmentId")
            methods[method] += 1
            alias = ctx.aliases.get(aid)
            key, rarity = raw.get("key"), raw_rarity(raw)
            if method == "key":
                ok = target == key and key in ctx.known_ids and ctx.rarity_of.get(key) == rarity and alias is None
            elif method == "alias":
                ok = alias is not None and bool(alias.get("reason")) and target == alias.get("augmentId") \
                    and target in ctx.known_ids and (ctx.rarity_of.get(target) == rarity or alias.get("rarityReviewed"))
            elif method == "alias:unresolved":
                # reviewed as "no catalog card", and the catalog still has no card under the provider's key
                ok = alias is not None and bool(alias.get("reason")) and alias.get("augmentId") is None and target is None \
                    and not (key in ctx.known_ids and ctx.rarity_of.get(key) == rarity)
                if ok:
                    reviewed_unresolved.append({"sourceSlug": aid, "name": row.get("name"), "rarity": rarity,
                                                "reviewedAt": alias.get("reviewedAt"), "reason": alias.get("reason")})
            elif method == "name":
                ok = target in ctx.known_ids and ctx.rarity_of.get(target) == rarity
            else:
                ok = False
            if method not in DECIDED_IDENTITIES:
                (unreviewed if row.get("availability") == "live" else unjustified).append([aid, row.get("name"), method])
            elif not ok:
                unjustified.append([aid, row.get("name"), method])
            if row.get("availability") == "live" and target:
                live_ids[target] += 1
        duplicates = sorted(t for t, n in live_ids.items() if n > 1)
        pair_problems = []
        pair_methods = Counter()
        for (cid, aid), row in self.cand_pairs.items():
            glob = self.cand_stats_rows.get(aid)
            pair_methods[row.get("identity")] += 1
            if glob is None or (row.get("augmentId"), row.get("identity")) != (glob["augmentId"], glob["identity"]):
                pair_problems.append([row["_slug"], aid, row.get("identity")])
        for slug, champ in self.cand_champions.items():
            ids = [r["augmentId"] for r in champ["augments"] if r.get("augmentId")]
            if len(ids) != len(set(ids)):
                pair_problems.append([slug, "two rows resolve to one augment", sorted(i for i, n in Counter(ids).items() if n > 1)])
        live = [r for r in self.cand_stats_rows.values() if r.get("availability") == "live"]
        evidence = {"globalLive": len(live), "resolved": sum(1 for r in live if r.get("augmentId")),
                    "byMethod": dict(methods), "pairRowsByMethod": dict(pair_methods),
                    "reviewedProviderOnly": reviewed_unresolved, "unreviewed": unreviewed,
                    "unjustified": unjustified, "duplicateIdentities": duplicates,
                    "pairIdentityProblems": pair_problems[:50], "pairIdentityProblemCount": len(pair_problems)}
        problems = []
        if unreviewed:
            problems.append(f"{len(unreviewed)} unreviewed live identities: {unreviewed[:5]}")
        if unjustified:
            problems.append(f"{len(unjustified)} identities not justified by key or reviewed alias: {unjustified[:5]}")
        if duplicates:
            problems.append(f"live rows share an augment id: {duplicates[:5]}")
        if pair_problems:
            problems.append(f"{len(pair_problems)} pair rows disagree with their global identity: {pair_problems[:5]}")
        return (FAIL if problems else PASS), "; ".join(problems) or \
            f"{len(live)} live identities decided ({dict(methods)}); pair rows inherit them", evidence

    def check_champion_rows(self):
        problems = []
        for slug, champ in self.cand_champions.items():
            cid = self.id_of_slug.get(slug)
            raw = self.index_rows.get(cid or "")
            if raw is None:
                problems.append(f"{slug}: not in champions.json")
                continue
            stats = raw["stats"]
            where = f"champion {cid}"
            checks = {
                "winRate": same_pct(champ.get("winRate"), fraction_pct(stats.get("winRate"), where), where),
                "pickRate": same_pct(champ.get("pickRate"), fraction_pct(stats.get("pickRate"), where), where),
                "games": champ.get("games") == count(stats.get("games"), where),
                "sourceTier": champ.get("sourceTier") == count(stats.get("tier"), where),
                "population": champ.get("population") == population(stats.get("source"), stats.get("region")),
                "patch": champ.get("patch") == year_patch(self.game_patch),
                "dataDate": champ.get("dataDate") == self.build.get("dataDate"),
                "no history": "history" not in champ,
                "no items": champ.get("items") == {},
            }
            bad = [k for k, ok in checks.items() if not ok]
            if bad:
                problems.append(f"{slug}: {bad}")
        return (FAIL if problems else PASS), "; ".join(problems[:10]) or \
            f"{len(self.cand_champions)} champion rows equal champions.json", {"problems": problems[:50]}

    def check_pair_accounting(self):
        raw_keys, cand_keys = set(self.raw_pairs), set(self.cand_pairs)
        zero = {k for k, r in self.raw_pairs.items() if count(r.get("num_games"), f"{k} num_games") == 0}
        fabricated = sorted(cand_keys - raw_keys)
        unaccounted = sorted(raw_keys - cand_keys - self.dropped)
        both = sorted(cand_keys & self.dropped)
        misrecorded = sorted(self.dropped ^ zero)
        evidence = {"rawRows": len(raw_keys), "candidateRows": len(cand_keys), "droppedZeroGame": sorted(map(list, self.dropped)),
                    "fabricated": [list(k) for k in fabricated[:50]], "unaccounted": [list(k) for k in unaccounted[:50]],
                    "droppedButPresent": [list(k) for k in both], "dropRecordMismatch": [list(k) for k in misrecorded],
                    "duplicatePairs": self.duplicate_pairs, "normalizerReport": {
                        k: (len(v) if isinstance(v, list) else v)
                        for k, v in self.build["provenance"].get("normalizerReport", {}).items()}}
        problems = []
        for label, items in (("rows not in the raw payloads", fabricated), ("raw rows missing from the candidate", unaccounted),
                             ("dropped rows still present", both), ("zero-game rows not recorded as dropped", misrecorded),
                             ("duplicate champion+augment pairs", self.duplicate_pairs)):
            if items:
                problems.append(f"{len(items)} {label}: {[list(k) if isinstance(k, tuple) else k for k in items[:5]]}")
        return (FAIL if problems else PASS), "; ".join(problems) or \
            f"{len(raw_keys)} raw rows = {len(cand_keys)} candidate rows + {len(self.dropped)} dropped zero-game rows", evidence

    def check_pair_values(self):
        problems = []
        extra_keys = Counter()
        for (cid, aid), row in self.cand_pairs.items():
            raw = self.raw_pairs.get((cid, aid))
            if raw is None:
                continue  # pair-accounting reports it
            where = f"{row['_slug']}/{aid}"
            glob = self.global_rows.get(aid, {})
            wr_patch = raw.get("win_rate_game_patch")
            expected = {
                "rarity": raw_rarity(glob), "name": str(glob.get("name")).strip(),
                "games": count(raw.get("num_games"), where), "wins": count(raw.get("num_win_games"), where),
                "sourceRank": count(raw.get("rank"), where), "sourceTier": count(raw.get("tier"), where),
                "population": self.raw[cid].population,
                "winRatePopulation": population(raw.get("win_rate_source"), raw.get("win_rate_region")),
                "winRatePatch": year_patch(wr_patch) if isinstance(wr_patch, str) else wr_patch,
                "winRateDate": raw.get("win_rate_date"), "winRateGeneratedAt": raw.get("win_rate_generated_at"),
                "winRateMinimumGames": count(raw.get("win_rate_minimum_games"), where),
                "sourceKey": glob.get("key") if isinstance(glob.get("key"), str) and glob["key"].strip() else None,
            }
            bad = [k for k, v in expected.items() if row.get(k) != v]
            if not same_pct(row.get("winRate"), fraction_pct(raw.get("win_rate"), where), where):
                bad.append("winRate")
            if not same_pct(row.get("appearanceRate"), fraction_pct(raw.get("pick_rate"), where), where):
                bad.append("appearanceRate")
            extra = set(row) - PAIR_ROW_KEYS - {"_slug"}
            extra_keys.update(extra)
            if bad or extra:
                problems.append(f"{where}: {bad + sorted(extra)}")
        # the list order: the provider's rank, then the id
        order_problems = []
        for slug, champ in self.cand_champions.items():
            positions = [r.get("listPosition") for r in champ["augments"]]
            ranks = [(r.get("sourceRank") is None, r.get("sourceRank") or 0) for r in champ["augments"]]
            if positions != list(range(1, len(positions) + 1)) or ranks != sorted(ranks):
                order_problems.append(slug)
        evidence = {"rowsCompared": len(self.cand_pairs), "valueMismatches": problems[:50],
                    "valueMismatchCount": len(problems), "unexpectedKeys": dict(extra_keys),
                    "listOrderProblems": order_problems}
        if problems or order_problems:
            return FAIL, f"{len(problems)} pair rows differ from the raw payload: {problems[:5]}; " \
                         f"list order off for {order_problems[:5]}", evidence
        return PASS, f"all {len(self.cand_pairs)} pair rows equal their raw rows field by field", evidence

    def check_triplets(self):
        partial, bad_counts, mismatches = [], [], []
        measured = not_published = 0
        max_error = Fraction(0)
        for (cid, aid), raw in self.raw_pairs.items():
            present = [n for n in OUTCOME if raw.get(n) is not None]
            if not present:
                not_published += 1
                continue
            if len(present) != len(OUTCOME):
                partial.append([cid, aid, present])
                continue
            games = count(raw["num_games"], f"{cid}/{aid} num_games")
            wins = count(raw["num_win_games"], f"{cid}/{aid} num_win_games")
            rate = dec(raw["win_rate"], f"{cid}/{aid} win_rate")
            if games == 0:
                continue  # zero-games reports it
            measured += 1
            if not 0 <= wins <= games:
                bad_counts.append([cid, aid, wins, games])
                continue
            error = abs(Fraction(wins, games) - Fraction(rate))
            max_error = max(max_error, error)
            if error > rate_tolerance(raw["win_rate"]):
                mismatches.append([cid, aid, str(rate), wins, games])
        # and the candidate's own numbers, in percent
        cand_mismatch = []
        for (cid, aid), row in self.cand_pairs.items():
            if row.get("winRate") is None:
                if "games" in row or "wins" in row:
                    cand_mismatch.append([row["_slug"], aid, "counts without a rate"])
                continue
            games, wins = row.get("games"), row.get("wins")
            if not isinstance(games, int) or not isinstance(wins, int) or games <= 0 or not 0 <= wins <= games:
                cand_mismatch.append([row["_slug"], aid, "no denominator"])
                continue
            if abs(Fraction(100 * wins, games) - Fraction(dec(row["winRate"], aid))) > Fraction(1, 200):
                cand_mismatch.append([row["_slug"], aid, row["winRate"], wins, games])
        evidence = {"measuredRows": measured, "notPublishedRows": not_published, "partialTriplets": partial,
                    "countsOutOfRange": bad_counts, "arithmeticMismatches": mismatches[:50],
                    "arithmeticMismatchCount": len(mismatches), "candidateMismatches": cand_mismatch[:50],
                    "maxAbsErrorPct": float(max_error * 100),
                    "tolerance": "half a unit in the last published place of win_rate (at least 4 places: 0.005 pp)"}
        problems = [f"{len(v)} {k}" for k, v in (("partial triplets", partial), ("counts out of range", bad_counts),
                                                  ("wins/games that do not reproduce win_rate", mismatches),
                                                  ("candidate rows without their own wins/games", cand_mismatch)) if v]
        return (FAIL if problems else PASS), "; ".join(problems) or \
            f"{measured} measured rows: wins/games reproduces win_rate (max {float(max_error * 100):.4f} pp)", evidence

    def check_zero_games(self):
        zero_in_candidate = [[r["_slug"], aid] for (cid, aid), r in self.cand_pairs.items() if r.get("games") == 0]
        zero_globals = [r["sourceSlug"] for r in self.stats["rows"] if r.get("games") == 0]
        dropped = self.build["provenance"]["droppedZeroGameRows"]
        evidence = {"zeroGameRowsInCandidate": zero_in_candidate, "zeroGameGlobalRows": zero_globals,
                    "dropped": {k: len(v) for k, v in dropped.items()}}
        if zero_in_candidate or zero_globals or dropped.get("champions"):
            return FAIL, f"zero-game rows measured: {zero_in_candidate[:5]} {zero_globals[:5]} " \
                         f"champions dropped {dropped.get('champions')}", evidence
        return PASS, f"no measured row has zero games; {len(self.dropped)} zero-game pair rows dropped and recorded", evidence

    def check_semantics(self):
        sem = self.build.get("semantics", {}).get("augments[].winRate", {})
        glob = {aid: dec(r.get("winRate"), aid) for aid, r in self.cand_stats_rows.items()}
        compared = equal = 0
        equal_rows, per_augment = [], {}
        for (cid, aid), row in self.cand_pairs.items():
            rate = dec(row.get("winRate"), aid)
            if rate is None:
                continue
            per_augment.setdefault(aid, set()).add(rate)
            if glob.get(aid) is None:
                continue
            compared += 1
            if abs(rate - glob[aid]) <= EQUAL_TOLERANCE_PCT:
                equal += 1
                equal_rows.append({"champion": row["_slug"], "augment": aid, "pairWinRate": row["winRate"],
                                   "globalWinRate": float(glob[aid]), "wins": row.get("wins"), "games": row.get("games")})
        measured_by_aug = Counter(aid for (cid, aid), r in self.cand_pairs.items() if r.get("winRate") is not None)
        one_value = sorted(aid for aid, values in per_augment.items() if measured_by_aug[aid] >= 3 and len(values) == 1)
        share = Decimal(equal) / Decimal(compared) if compared else Decimal(0)
        evidence = {"semanticsStatus": sem.get("status"), "labelsFromProvider": sem.get("labelsFromProvider"),
                    "rowsCompared": compared, "rowsEqualToGlobal": equal, "rowsDifferent": compared - equal,
                    "percentEqual": float(share * 100), "equalRows": equal_rows,
                    "equalRowsAreDenominatorBacked": all(isinstance(r["games"], int) and r["games"] > 0 for r in equal_rows),
                    "augmentsWithOneValueAcrossChampions": one_value,
                    "feedReports": {k: sem.get(k) for k in ("rowsEqualToGlobal", "rowsCompared", "rowsWithRate",
                                                            "rowsNotPublished")},
                    "comparisonNote": "pair outcomes are ARAMGG client uploads (per row winRatePopulation); the global "
                                      "rate is the release's own population: a difference also reflects that"}
        problems = []
        if sem.get("status") != "champion-specific":
            problems.append(f"semantics status {sem.get('status')!r}")
        if not set(sem.get("labelsFromProvider") or []) <= {"champion-specific", "not-published"}:
            problems.append(f"labels {sem.get('labelsFromProvider')}")
        if not compared or share > MAX_EQUAL_SHARE:
            problems.append(f"{equal}/{compared} measured rows equal the global rate")
        if one_value:
            problems.append(f"augments with one rate on every champion (a copy): {one_value[:5]}")
        if (sem.get("rowsEqualToGlobal"), sem.get("rowsCompared")) != (equal, compared):
            problems.append(f"the feed reports {sem.get('rowsEqualToGlobal')}/{sem.get('rowsCompared')}, recount {equal}/{compared}")
        return (FAIL if problems else PASS), "; ".join(problems) or \
            f"champion-specific: {equal}/{compared} rows equal the global rate ({float(share * 100):.3f}%), " \
            "each with its own wins/games", evidence

    def check_appearance(self):
        unit = self.build.get("units", {}).get("appearanceRate", {})
        provenance = self.build.get("fieldProvenance", {}).get("champions.*.augments[].appearanceRate", "")
        glob = {aid: dec(r.get("pickRate"), aid) for aid, r in self.cand_stats_rows.items()}
        with_rate = equal = 0
        out_of_range, as_pick_rate = [], []
        sums: dict[str, Decimal] = {}
        for (cid, aid), row in self.cand_pairs.items():
            value = dec(row.get("appearanceRate"), aid)
            if "pickRate" in row:
                as_pick_rate.append([row["_slug"], aid])
            if value is None:
                continue
            with_rate += 1
            if not 0 <= value <= 100:
                out_of_range.append([row["_slug"], aid, row["appearanceRate"]])
            sums[row["_slug"]] = sums.get(row["_slug"], Decimal(0)) + value
            if glob.get(aid) is not None and abs(value - glob[aid]) <= EQUAL_TOLERANCE_PCT:
                equal += 1
        share = Decimal(equal) / Decimal(with_rate) if with_rate else Decimal(0)
        per_champion = sorted(float(v) for v in sums.values())
        evidence = {"unitStatus": unit.get("status"), "unitMeaning": unit.get("meaning"),
                    "rowsWithAppearance": with_rate, "rowsWithoutAppearance": len(self.cand_pairs) - with_rate,
                    "championsWithAppearance": len(sums), "rowsEqualToGlobalPickRate": equal,
                    "outOfRange": out_of_range, "rowsCarryingPickRate": as_pick_rate,
                    "perChampionSumPct": {"min": per_champion[0] if per_champion else None,
                                          "median": statistics.median(per_champion) if per_champion else None,
                                          "max": per_champion[-1] if per_champion else None},
                    "uiSemantic": "Seen/appearance: denominator not defined by ARAMGG, never a champion pick rate"}
        problems = []
        if unit.get("status") != "unconfirmed" or "denominator not defined" not in str(unit.get("meaning")):
            problems.append(f"appearanceRate unit is {unit.get('status')!r} ({unit.get('meaning')!r}) without denominator evidence")
        if "denominator not defined" not in provenance:
            problems.append("fieldProvenance no longer says the appearance denominator is not defined")
        if as_pick_rate:
            problems.append(f"{len(as_pick_rate)} pair rows carry a pickRate")
        if out_of_range:
            problems.append(f"{len(out_of_range)} appearance values outside 0..100")
        if with_rate != len(self.cand_pairs):
            problems.append(f"{len(self.cand_pairs) - with_rate} pair rows without an appearance value")
        if share > MAX_EQUAL_SHARE:
            problems.append(f"{equal}/{with_rate} appearance values equal the global pick rate")
        return (FAIL if problems else PASS), "; ".join(problems) or \
            f"{with_rate} appearance values, unit unconfirmed (Seen), {equal} equal to the global pick rate", evidence

    def check_win_rate_provenance(self):
        below = []
        for (cid, aid), row in self.cand_pairs.items():
            floor = row.get("winRateMinimumGames")
            if row.get("winRate") is not None and isinstance(floor, int) and row.get("games", 0) < floor:
                below.append([row["_slug"], aid, row.get("games"), floor])
        measured = [r for r in self.cand_pairs.values() if r.get("winRate") is not None]
        dates = sorted(r["winRateDate"] for r in measured if r.get("winRateDate"))
        evidence = {"populations": dict(Counter(r.get("winRatePopulation") or "unstated" for r in measured)),
                    "patches": dict(Counter(r.get("winRatePatch") or "unstated" for r in measured)),
                    "dates": dict(Counter(r.get("winRateDate") or "unstated" for r in measured)),
                    "minimumGames": dict(Counter(str(r.get("winRateMinimumGames")) for r in measured)),
                    "belowStatedFloor": below,
                    "feedWinRatePatchesSeen": self.build.get("winRatePatchesSeen"),
                    "feedWinRateDates": self.build.get("winRateDates")}
        problems = []
        recount = dict(sorted(Counter(r.get("winRatePatch") or "unstated" for r in measured).items()))
        if self.build.get("winRatePatchesSeen") != recount:
            problems.append(f"winRatePatchesSeen {self.build.get('winRatePatchesSeen')} != recount {recount}")
        if self.build.get("winRateDates") != ({"earliest": dates[0], "latest": dates[-1]} if dates else None):
            problems.append(f"winRateDates {self.build.get('winRateDates')} disagree with the rows")
        if problems:
            return FAIL, "; ".join(problems), evidence
        if below:
            return NEEDS_REVIEW, f"{len(below)} measured rows have fewer games than their stated floor: {below[:5]}", evidence
        return PASS, f"per-row outcome provenance kept: {evidence['populations']}, patches {evidence['patches']}", evidence

    def raw_dates(self) -> list[str]:
        dates = [r["stats"]["date"] for r in self.global_rows.values()
                 if self.published_global(r) and r["stats"].get("date")]
        dates += [self.index_rows[c]["stats"]["date"] for c in self.ranked if self.index_rows[c]["stats"].get("date")]
        dates += [ch.date for ch in self.raw.values() if ch.status == "ok" and ch.date]
        return sorted(dates)

    def check_provenance(self):
        dates = self.raw_dates()
        problems = []
        for name, doc in zip(FEEDS, (self.stats, self.build)):
            prov = doc.get("provenance", {})
            want = {"provider": PROVIDER, "transport": "developer-api"}
            for key, value in want.items():
                if prov.get(key) != value:
                    problems.append(f"{name}: provenance.{key} {prov.get(key)!r}")
            if prov.get("laneVersion") != self.stats.get("provenance", {}).get("laneVersion") or \
                    not isinstance(prov.get("laneVersion"), int):
                problems.append(f"{name}: laneVersion {prov.get('laneVersion')!r}")
            obs = prov.get("observation", {})
            header = {"dataVersion": self.release, "patch": year_patch(self.game_patch),
                      "dataDate": dates[0] if dates else None, "observedAt": None,
                      "observationKey": f"dataDate:{dates[0]}" if dates else None,
                      "fetchedAt": self.run.get("fetchStartedAt"),
                      "observationFirstSeenAt": self.run.get("fetchStartedAt")}
            for key, value in header.items():
                if doc.get(key) != value:
                    problems.append(f"{name}: {key} {doc.get(key)!r} != {value!r}")
            if (obs.get("dataVersion"), obs.get("patch"), obs.get("sourcePatch")) != \
                    (self.release, year_patch(self.game_patch), self.game_patch):
                problems.append(f"{name}: provenance.observation {obs}")
            paths = {k: v.get("path") for k, v in prov.get("endpoints", {}).items()}
            if paths != {"version": "/config.json", "global-augment-stats": "/augments.json",
                         "champion-index": "/champions.json",
                         "champion-detail": "/data/champion-augments/{source_champion_id}.json"}:
                problems.append(f"{name}: endpoints {paths}")
        evidence = {"dataDate": dates[0] if dates else None, "latestRawDate": dates[-1] if dates else None,
                    "laneVersion": self.build.get("provenance", {}).get("laneVersion"),
                    "populations": self.build.get("populations"), "statsPopulations": self.stats.get("populations"),
                    "fetchedAt": self.build.get("fetchedAt"), "publishedAt": self.build.get("provenance", {})
                    .get("observation", {}).get("publishedAt")}
        return (FAIL if problems else PASS), "; ".join(problems[:10]) or \
            f"one provider, one release, dated by its earliest source row ({evidence['dataDate']})", evidence

    def check_legacy_leakage(self):
        hits = []
        for rel in self.candidate_files:
            data = (self.candidate_dir / rel).read_bytes()
            text = (gzip.decompress(data) if rel.endswith(".gz") else data).decode("utf-8").lower()
            if "arammayhem" in text:
                hits.append(rel)
        history = sorted(slug for slug, c in self.cand_champions.items() if "history" in c)
        evidence = {"filesNamingArammayhem": hits, "championsWithHistory": history}
        if hits or history:
            return FAIL, f"legacy provider in {hits}, history rows on {history[:5]}", evidence
        return PASS, "no candidate file names the legacy provider; no champion carries legacy history", evidence

    def check_snapshots(self):
        import stats_snapshots
        date = self.build.get("dataDate")
        problems, seen = [], {}
        for feed, doc in (("augment-stats-feed", self.stats), ("champion-build-feed", self.build)):
            rel = f"stats-snapshots/{date}/{feed}.json.gz"
            if rel not in self.candidate_files:
                problems.append(f"{rel} is not in the candidate")
                continue
            snap = json.loads(gzip.decompress((self.candidate_dir / rel).read_bytes()).decode("utf-8"))
            if snap != json.loads(json.dumps({"snapshotDate": date, **stats_snapshots.slim(feed, doc)})):
                problems.append(f"{rel} is not the candidate feed's snapshot")
        extra = sorted(r for r in self.candidate_files if r.startswith("stats-snapshots/")
                       and not r.startswith(f"stats-snapshots/{date}/"))
        if extra:
            problems.append(f"snapshots for other days: {extra}")
        snap_dir = self.data_dir / "stats-snapshots"
        for path in sorted(snap_dir.glob("*/*.json.gz")) if snap_dir.exists() else []:
            doc = stats_snapshots.read_snapshot(path)
            seen[f"{path.parent.name}/{path.name}"] = {"provider": doc.get("provenance", {}).get("provider"),
                                                       "dataVersion": doc.get("dataVersion"), "patch": doc.get("patch")}
        from datetime import date as day, timedelta
        before = (day.fromisoformat(date) - timedelta(days=1)).isoformat() if date else None
        prior = seen.get(f"{before}/augment-stats-feed.json.gz")
        evidence = {"candidateDate": date, "existing": seen, "dayBefore": before, "dayBeforeSnapshot": prior,
                    "24hComparison": "none: the day before is another provider's (broadcast-stats compares one provider only)"
                    if prior and prior["provider"] != PROVIDER else "same provider" if prior else "no snapshot"}
        return (FAIL if problems else PASS), "; ".join(problems) or \
            f"both snapshots of {date} are the candidate feeds' own", evidence

    def check_snapshot_completeness(self):
        """A snapshot that keeps a measured outcome keeps the evidence behind it: judged against the feed, not slim()."""
        import stats_snapshots
        date = self.build.get("dataDate")
        problems, evidence = [], {}
        for feed, doc in (("augment-stats-feed", self.stats), ("champion-build-feed", self.build)):
            rel = f"stats-snapshots/{date}/{feed}.json.gz"
            if rel not in self.candidate_files:
                problems.append(f"{rel} is not in the candidate")
                continue
            snap = json.loads(gzip.decompress((self.candidate_dir / rel).read_bytes()).decode("utf-8"))
            problems += stats_snapshots.validate_snapshot_outcomes(feed, snap, doc)
            rows, fed = ((snap.get("rows") or [], doc["rows"]) if feed == "augment-stats-feed" else
                         ([r for c in snap.get("champions", {}).values() for r in c.get("augments", [])],
                          [r for c in doc["champions"].values() for r in c["augments"]]))
            measured = [r for r in rows if r.get("winRate") is not None]
            backed = [r for r in measured if type(r.get("wins")) is int and type(r.get("games")) is int
                      and 0 < r["games"] and 0 <= r["wins"] <= r["games"]]
            evidence[feed] = {"rows": len(rows), "measured": len(measured), "denominatorBacked": len(backed),
                              "feedDenominatorBacked": sum(1 for r in fed if r.get("winRate") is not None
                                                           and r.get("games")),
                              **{f"with {k}": sum(1 for r in rows if k in r) for k in stats_snapshots.OUTCOME_EVIDENCE},
                              **{f"feed with {k}": sum(1 for r in fed if k in r) for k in stats_snapshots.OUTCOME_EVIDENCE}}
            if len(backed) != evidence[feed]["feedDenominatorBacked"]:
                problems.append(f"{rel}: {len(backed)} denominator-backed win rates, the feed has "
                                f"{evidence[feed]['feedDenominatorBacked']}")
        pairs = evidence.get("champion-build-feed", {})
        return (FAIL if problems else PASS), "; ".join(problems[:5]) or \
            f"{pairs.get('denominatorBacked')} pair win rates reach the snapshot with their wins, games and provenance", \
            evidence

    def check_feed_validator(self):
        import validate_stats_feeds
        scratch = Path(tempfile.mkdtemp(prefix="aramgg-verify-"))
        try:
            for name in FEEDS:
                shutil.copyfile(self.candidate_dir / name, scratch / name)
            for name in COMPANIONS:
                if (self.data_dir / name).exists():
                    shutil.copyfile(self.data_dir / name, scratch / name)
            snaps = self.candidate_dir / "stats-snapshots"
            if snaps.exists():
                shutil.copytree(snaps, scratch / "stats-snapshots")
            report = validate_stats_feeds.validate(scratch)
        finally:
            shutil.rmtree(scratch, ignore_errors=True)
        evidence = {"errors": report.errors, "warnings": report.warnings}
        return (FAIL if report.errors else PASS), \
            f"{len(report.errors)} errors, {len(report.warnings)} warnings (each listed for review)", evidence

    def check_counts(self):
        rows = [r for c in self.cand_champions.values() for r in c["augments"]]
        live = [r for r in self.stats["rows"] if r.get("availability") == "live"]
        want_build = {"champions": len(self.cand_champions), "failures": len(self.build.get("failures") or []),
                      "augmentRows": len(rows), "augmentRowsResolved": sum(1 for r in rows if r.get("augmentId")),
                      "augmentRowsWithRate": sum(1 for r in rows if r.get("winRate") is not None),
                      "augmentRowsWithGames": sum(1 for r in rows if r.get("games"))}
        want_stats = {"rows": len(self.stats["rows"]), "live": len(live),
                      "liveResolved": sum(1 for r in live if r.get("augmentId")),
                      "resolvedByKey": sum(1 for r in self.stats["rows"] if r.get("identity") == "key")}
        problems = [f"champion-build-feed counts {self.build.get('counts')} != {want_build}"] \
            if self.build.get("counts") != want_build else []
        if self.stats.get("counts") != want_stats:
            problems.append(f"augment-stats-feed counts {self.stats.get('counts')} != {want_stats}")
        return (FAIL if problems else PASS), "; ".join(problems) or "the feeds' counts equal a recount", \
            {"build": want_build, "stats": want_stats}

    def check_run_record(self):
        gate = self.run.get("rosterGate") or {}
        problems = []
        if (gate.get("expected"), gate.get("mapped"), gate.get("missing"), gate.get("duplicates")) != \
                (self.expected, self.expected, [], []):
            problems.append(f"the run's roster gate {gate}")
        if self.run.get("championIds") != self.ranked:
            problems.append("the run's champion ids are not the ranking's")
        fetched = (self.run.get("fetchedThisRun") or []) + (self.run.get("resumedFromArchive") or [])
        if sorted(fetched, key=str) != sorted(self.ranked, key=str):
            problems.append("fetched + resumed is not every ranked champion")
        evidence = {k: self.run.get(k) for k in ("dataVersion", "fetchStartedAt", "fetchCompletedAt",
                                                 "creditsRemainingBeforeLoop", "requests", "creditsCharged",
                                                 "providerCredits")}
        evidence.update({"fetchedThisRun": len(self.run.get("fetchedThisRun") or []),
                         "resumedFromArchive": len(self.run.get("resumedFromArchive") or []), "rosterGate": gate})
        return (FAIL if problems else PASS), "; ".join(problems) or \
            f"the run fetched {evidence['fetchedThisRun']} champions under the roster gate", evidence

    def check_run_identity(self):
        meta = self.run_meta or {}
        wanted = ("runId", "gitSha", "pr77HeadSha", "mainSha", "structuralPatch", "creditsBefore", "creditsAfter")
        missing = [k for k in wanted if meta.get(k) is None]
        evidence = {**meta, "dataVersion": self.release, "patch": year_patch(self.game_patch),
                    "fetchStartedAt": self.run.get("fetchStartedAt"), "fetchCompletedAt": self.run.get("fetchCompletedAt")}
        before, after = meta.get("creditsBefore"), meta.get("creditsAfter")
        if isinstance(before, dict) and isinstance(after, dict) \
                and isinstance(before.get("remaining"), int) and isinstance(after.get("remaining"), int):
            evidence["creditsSpent"] = before["remaining"] - after["remaining"]
            evidence["creditsRemaining"] = after["remaining"]
        if missing:
            return NEEDS_REVIEW, f"run identity incomplete: {missing}", evidence
        return PASS, f"run {meta['runId']} at {meta['gitSha'][:12]}", evidence

    def check_examples(self):
        by_aug: dict[str, list[dict]] = {}
        for (cid, aid), row in self.cand_pairs.items():
            if row.get("winRate") is not None:
                by_aug.setdefault(aid, []).append(row)
        chosen = sorted((aid for aid, rows in by_aug.items() if len(rows) >= 3 and self.cand_stats_rows.get(aid)),
                        key=lambda aid: (-len(by_aug[aid]), int(aid) if aid.isdigit() else 0, aid))[:12]
        examples, problems = [], []
        for aid in chosen:
            rows = sorted(by_aug[aid], key=lambda r: (r["winRate"], r["_slug"]))
            picks = [rows[0], rows[len(rows) // 2], rows[-1]]
            entry = {"augment": aid, "name": self.cand_stats_rows[aid]["name"],
                     "globalWinRate": self.cand_stats_rows[aid]["winRate"], "measuredOn": len(rows),
                     "distinctRates": len({r["winRate"] for r in rows}), "champions": []}
            for r in picks:
                raw = self.raw_pairs[(self.id_of_slug[r["_slug"]], aid)]
                recomputed = float(Fraction(100 * r["wins"], r["games"]))
                entry["champions"].append({"champion": r["_slug"], "pairWinRate": r["winRate"], "wins": r["wins"],
                                           "games": r["games"], "recomputedPct": round(recomputed, 4),
                                           "raw": {k: raw.get(k) for k in OUTCOME}})
                if abs(Fraction(100 * r["wins"], r["games"]) - Fraction(dec(r["winRate"], aid))) > Fraction(1, 200):
                    problems.append([r["_slug"], aid])
            examples.append(entry)
        self.examples = examples
        evidence = {"examples": len(examples)}
        if len(examples) < MIN_EXAMPLES or problems:
            return FAIL, f"{len(examples)} cross-champion examples (need {MIN_EXAMPLES}); recompute failures {problems}", evidence
        return PASS, f"{len(examples)} augments measured on 3+ champions, each example recomputed", evidence

    def check_candidate_files(self):
        date = self.build.get("dataDate")
        allowed = set(FEEDS) | {f"stats-snapshots/{date}/{f}.json.gz" for f in ("augment-stats-feed", "champion-build-feed")}
        extra = sorted(set(self.candidate_files) - allowed)
        missing = sorted(set(FEEDS) - set(self.candidate_files))
        evidence = {"files": self.candidate_files}
        if extra or missing:
            return FAIL, f"candidate files: unexpected {extra}, missing {missing}", evidence
        return PASS, f"{len(self.candidate_files)} candidate files, hashed", evidence

    # ── the run ────────────────────────────────────────────────────────────
    def run_checks(self) -> str:
        try:
            self.load()
            loaded = None
        except Exception as exc:  # nothing below can be checked without the inputs
            loaded = f"{type(exc).__name__}: {exc}"
        for check_id in REQUIRED_CHECKS:
            method = getattr(self, "check_" + check_id.replace("-", "_"), None)
            if loaded is not None:
                self.checks.append(Check(check_id, FAIL, f"inputs unreadable: {loaded}"))
                continue
            if method is None:
                self.checks.append(Check(check_id, FAIL, "no such check"))
                continue
            try:
                status, detail, evidence = method()
            except Exception as exc:  # a check that cannot run proves nothing: it fails, it is never skipped
                status, detail, evidence = FAIL, f"the check raised {type(exc).__name__}: {exc}", {}
            if status not in (PASS, FAIL, NEEDS_REVIEW):
                status, detail = FAIL, f"unknown status {status!r}: {detail}"
            self.checks.append(Check(check_id, status, detail, evidence))
        if [c.id for c in self.checks] != list(REQUIRED_CHECKS):
            self.checks.append(Check("required-checks", FAIL, "the checks run are not the required ones"))
        if loaded is None:
            self.manifest = self.build_manifest()
        statuses = {c.status for c in self.checks}
        return FAIL if FAIL in statuses else NEEDS_REVIEW if NEEDS_REVIEW in statuses else PASS

    def build_manifest(self) -> list[dict]:
        rows = []
        for r in sorted(self.roster, key=lambda r: r["slug"]):
            cid, slug = str(r["id"]), r["slug"]
            raw = self.raw.get(cid)
            champ = self.cand_champions.get(slug, {})
            pairs = champ.get("augments", [])
            errors = []
            if raw is None:
                errors.append("not ranked by the provider")
            elif raw.status != "ok":
                errors.append(f"payload {raw.status}{': ' + raw.error if raw.error else ''}")
            if not champ:
                errors.append("not in the candidate")
            raw_rows = raw.rows if raw else {}
            rows.append({
                "championId": cid, "slug": slug, "name": r.get("name"),
                "providerId": cid if raw is not None else None,
                "payloadStatus": raw.status if raw else "not-ranked",
                "providerAugmentRows": len(raw_rows),
                "resolvedAugmentRows": sum(1 for p in pairs if p.get("augmentId")),
                "measuredWinRateRows": sum(1 for p in pairs if p.get("winRate") is not None),
                "appearanceRows": sum(1 for p in pairs if p.get("appearanceRate") is not None),
                "notPublishedRows": sum(1 for p in pairs if p.get("winRate") is None),
                "zeroGameRowsDropped": sum(1 for (c, a) in self.dropped if c == cid),
                "unresolvedIdentityRows": sum(1 for p in pairs if not p.get("augmentId")),
                "unresolvedIdentityRowsReviewed": sum(1 for p in pairs if p.get("identity") == "alias:unresolved"),
                "errors": errors,
            })
        return rows

    def write(self, out: Path, verdict: str) -> None:
        out.mkdir(parents=True, exist_ok=True)
        checks = [{"id": c.id, "status": c.status, "detail": c.detail} for c in self.checks]
        counts = Counter(c.status for c in self.checks)
        (out / "verdict.json").write_text(json.dumps(
            {"verdict": verdict, "checks": checks, "counts": dict(counts),
             "candidateFiles": getattr(self, "candidate_files", {})}, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        evidence = {"verdict": verdict, "checks": {c.id: {**c.evidence, "status": c.status, "detail": c.detail}
                                                   for c in self.checks}}
        (out / "evidence.json").write_text(json.dumps(evidence, indent=2, ensure_ascii=False, default=str) + "\n",
                                           encoding="utf-8")
        (out / "manifest-173.json").write_text(json.dumps(self.manifest, indent=2, ensure_ascii=False) + "\n",
                                               encoding="utf-8")
        with (out / "manifest-173.csv").open("w", newline="", encoding="utf-8") as fh:
            if self.manifest:
                writer = csv.DictWriter(fh, fieldnames=list(self.manifest[0]))
                writer.writeheader()
                for row in self.manifest:
                    writer.writerow({**row, "errors": "; ".join(row["errors"])})
        (out / "examples.json").write_text(json.dumps(self.examples, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        (out / "archive-manifest.json").write_text(json.dumps(self.archive_manifest, indent=2) + "\n", encoding="utf-8")


def verify(archive: Path, candidate: Path, *, roster: list[dict], identity, data_dir: Path, expected: int,
           run_meta: dict | None = None, out: Path | None = None) -> tuple[str, Verifier]:
    verifier = Verifier(archive, candidate, roster=roster, identity=identity, data_dir=data_dir,
                        expected=expected, run_meta=run_meta)
    verdict = verifier.run_checks()
    if out is not None:
        verifier.write(out, verdict)
    return verdict, verifier


EXIT = {PASS: 0, FAIL: 1, NEEDS_REVIEW: 2}


def main(argv: list[str] | None = None) -> int:
    from augment_stats_identity import load_identity_context
    from data_paths import INTERNAL_DATA_DIR
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--archive", type=Path, required=True)
    parser.add_argument("--candidate", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--data-dir", type=Path, default=INTERNAL_DATA_DIR)
    parser.add_argument("--roster", type=Path, default=ROOT / "public" / "data" / "champions.json")
    parser.add_argument("--expect-champions", type=int, default=173)
    parser.add_argument("--run-meta", type=Path, default=None)
    args = parser.parse_args(argv)
    roster = _json(args.roster)["champions"]
    identity = load_identity_context(args.data_dir / "augments.json", args.data_dir / "augment-stats-aliases.json")
    run_meta = _json(args.run_meta) if args.run_meta else None
    verdict, verifier = verify(args.archive, args.candidate, roster=roster, identity=identity, data_dir=args.data_dir,
                               expected=args.expect_champions, run_meta=run_meta, out=args.out)
    for c in verifier.checks:
        print(f"{c.status:<12} {c.id:<24} {c.detail[:200]}")
    print(f"VERDICT: {verdict}")
    return EXIT[verdict]


if __name__ == "__main__":
    sys.exit(main())
