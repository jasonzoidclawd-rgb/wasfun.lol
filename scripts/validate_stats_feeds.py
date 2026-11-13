#!/usr/bin/env python3
"""Schema and sanity gate for the v3 statistics feeds (phase 0).

Runs in scripts/update-data.sh before anything is committed. Exit 1 on any
error; warnings are printed but do not block. Hand-rolled on purpose: CI's
Python job installs only pytest, and these checks are few and exact.

Checks, per feed:
- augment-stats-feed / champion-build-feed: required keys and types, every rate
  in [0, 100], rarities from the known set, provenance and units present, units
  never marked confirmed without a recorded confirmation, no duplicate rows,
  coverage floors (live augments resolved, champions parsed);
- changed-augments: one entry per patch with evidence on every changed augment;
- augment-kit-tags: profiles from the fixed set, every override reasoned;
- stats-snapshots: each snapshot carries its date and patch.

Usage:
    python3 scripts/validate_stats_feeds.py
"""

from __future__ import annotations

import gzip
import json
from datetime import datetime
import sys
from pathlib import Path

from augment_stats_identity import needs_review
from data_paths import INTERNAL_DATA_DIR

RARITIES = {"prismatic", "gold", "silver"}
PROFILES = {"ad", "ap", "tank", "neutral"}
MIN_CHAMPIONS = 150
# a list this short is a truncated response or a broken parse, not the live pool
MIN_LIVE_AUGMENTS = 150
MIN_LIVE_RESOLVED_SHARE = 0.90
MAX_NEW_UNMATCHED = 5
PROVENANCE_KEYS = {"provider", "providerSourceClaim", "authorityLineage", "transport", "sampleSize"}


class Report:
    def __init__(self) -> None:
        self.errors: list[str] = []
        self.warnings: list[str] = []

    def err(self, msg: str) -> None:
        self.errors.append(msg)

    def warn(self, msg: str) -> None:
        self.warnings.append(msg)


def _rate(rep: Report, where: str, value) -> None:
    if not isinstance(value, (int, float)) or isinstance(value, bool) or not 0 <= value <= 100:
        rep.err(f"{where}: rate {value!r} is not a number in [0, 100]")


def _counts(rep: Report, where: str, row: dict) -> None:
    """games/wins, when a provider publishes them: integers, games > 0 (a rate over
    zero games is dropped at normalization), wins <= games."""
    games, wins = row.get("games"), row.get("wins")
    for label, value in (("games", games), ("wins", wins)):
        if value is not None and (isinstance(value, bool) or not isinstance(value, int) or value < 0):
            rep.err(f"{where}: {label} {value!r} is not a non-negative integer")
    if games == 0:
        rep.err(f"{where}: a rate over zero games")
    if isinstance(wins, int) and wins is not None and (not isinstance(games, int) or wins > games):
        rep.err(f"{where}: wins {wins!r} without games or above games {games!r}")


def _common(rep: Report, name: str, doc: dict) -> None:
    for key in ("schemaVersion", "feed", "fetchedAt", "patch", "provenance", "fieldProvenance", "units"):
        if key not in doc:
            rep.err(f"{name}: missing {key}")
    missing = PROVENANCE_KEYS - set(doc.get("provenance", {}))
    if missing:
        rep.err(f"{name}: provenance missing {sorted(missing)}")
    sample = doc.get("provenance", {}).get("sampleSize")
    rows = doc.get("rows") or [r for c in doc.get("champions", {}).values() for r in c.get("augments", [])]
    has_games = any(isinstance(r.get("games"), int) for r in rows)
    if sample is not None and not (sample == "per-row games" and has_games):
        rep.err(f"{name}: sampleSize {sample!r} claims denominators the rows don't carry")
    for field, unit in doc.get("units", {}).items():
        if unit.get("status") == "confirmed" and not unit.get("confirmation"):
            rep.err(f"{name}: units.{field} marked confirmed without a recorded confirmation")
    fetched = doc.get("fetchedAt")
    try:
        if datetime.fromisoformat(str(fetched).replace("Z", "+00:00")).tzinfo is None:
            rep.err(f"{name}: fetchedAt {fetched!r} has no timezone")
    except ValueError:
        rep.err(f"{name}: fetchedAt {fetched!r} is not an ISO-8601 time")


def check_augment_stats(rep: Report, doc: dict) -> None:
    _common(rep, "augment-stats-feed", doc)
    check_augment_rows(rep, doc.get("rows", []))


def check_augment_rows(rep: Report, rows: list[dict]) -> None:
    """Every check on the rows themselves. The ARAMGG lane also runs this on the
    rows built from augments.json alone, before any per-champion credit."""
    seen = set()
    live_ids: set[str] = set()
    live = resolved = new_unmatched = 0
    for i, row in enumerate(rows):
        where = f"augment-stats-feed rows[{i}] {row.get('sourceSlug')}"
        for key in ("sourceSlug", "name", "rarity", "availability", "winRate", "pickRate", "augmentId", "identity"):
            if key not in row:
                rep.err(f"{where}: missing {key}")
        if row.get("rarity") not in RARITIES:
            rep.err(f"{where}: rarity {row.get('rarity')!r}")
        _rate(rep, where, row.get("winRate"))
        _rate(rep, where, row.get("pickRate"))
        _counts(rep, where, row)
        if row.get("sourceSlug") in seen:
            rep.err(f"{where}: duplicate sourceSlug")
        seen.add(row.get("sourceSlug"))
        # two source rows resolving to one augment would make the site pick one silently
        if row.get("availability") == "live" and row.get("augmentId"):
            if row["augmentId"] in live_ids:
                rep.err(f"{where}: second live row for {row['augmentId']}")
            live_ids.add(row["augmentId"])
        if row.get("availability") == "live":
            live += 1
            resolved += bool(row.get("augmentId"))
            new_unmatched += needs_review(str(row.get("identity", "")))
    # Rates are percentages. A median win rate far from 50 means a scale error
    # (e.g. 0..1 fractions), not a real meta.
    live_pr = [r["pickRate"] for r in rows
               if r.get("availability") == "live" and isinstance(r.get("pickRate"), (int, float))]
    if len(live_pr) >= 20 and max(live_pr) <= 1.0:
        rep.err("augment-stats-feed: every live pickRate is <= 1: a 0..1 scale, not percentages")
    live_wr = sorted(r["winRate"] for r in rows
                     if r.get("availability") == "live" and isinstance(r.get("winRate"), (int, float)))
    if live_wr and not 30 <= live_wr[len(live_wr) // 2] <= 70:
        rep.err(f"augment-stats-feed: median live win rate {live_wr[len(live_wr) // 2]!r} is not a percentage near 50")
    if live < MIN_LIVE_AUGMENTS:
        rep.err(f"augment-stats-feed: {live} live augments < {MIN_LIVE_AUGMENTS} (truncated list?)")
    if live and resolved / live < MIN_LIVE_RESOLVED_SHARE:
        rep.err(f"augment-stats-feed: only {resolved}/{live} live augments resolved to a CDragon id")
    if new_unmatched > MAX_NEW_UNMATCHED:
        rep.err(f"augment-stats-feed: {new_unmatched} live rows neither matched nor reviewed in the alias table")
    elif new_unmatched:
        rep.warn(f"augment-stats-feed: {new_unmatched} live rows need an alias-table decision")


def _check_builds(rep: Report, where: str, builds) -> None:
    """champion `builds` (optional; aramkit_normalize._builds): every row carries games and
    rates in percent, and every item is a non-empty id string."""
    if builds is None:
        return
    if not isinstance(builds, dict):
        rep.err(f"{where} builds: not an object")
        return

    def row(w: str, r: dict, share: str = "share") -> None:
        _rate(rep, w, r.get(share))
        _rate(rep, w, r.get("winRate"))
        if isinstance(r.get("games"), bool) or not isinstance(r.get("games"), int) or r["games"] <= 0:
            rep.err(f"{w}: games {r.get('games')!r} is not a positive integer")

    def items(w: str, ids) -> None:
        if not isinstance(ids, list) or not ids or not all(isinstance(i, str) and i for i in ids):
            rep.err(f"{w}: items {ids!r} are not item ids")

    for fam in builds.get("families", []):
        fw = f"{where} builds {fam.get('key')}"
        row(fw, fam, "pickRate")
        for core in fam.get("cores", []):
            row(f"{fw} core", core)
            items(f"{fw} core", core.get("items"))
            for route in core.get("routes", []):
                row(f"{fw} route", route)
                items(f"{fw} route", route.get("order"))
                for s in route.get("starters", []):
                    row(f"{fw} starter", s)
                    items(f"{fw} starter", s.get("items"))
                for key in ("boots", "later"):
                    for r in route.get(key, []):
                        row(f"{fw} {key}", r)
                        items(f"{fw} {key}", [r.get("item")])
    for label, rows in (builds.get("slots") or {}).items():
        for r in rows:
            row(f"{where} builds slot {label}", r, "pickRate")
            items(f"{where} builds slot {label}", [r.get("item")])
    for augment, rows in (builds.get("itemFits") or {}).items():
        fw = f"{where} builds itemFits {augment}"
        for r in rows:
            row(fw, r)
            items(fw, [r.get("item")])
            lift = r.get("lift")
            if isinstance(lift, bool) or not isinstance(lift, (int, float)) or not -100 <= lift <= 100:
                rep.err(f"{fw}: lift {lift!r} is not a difference in points")
    per_augment = builds.get("augmentBuilds")
    if per_augment is not None and not isinstance(per_augment, dict):
        rep.err(f"{where} builds augmentBuilds: not an object")
    for augment, sub in (per_augment or {}).items():
        if isinstance(sub, dict) and "augmentBuilds" in sub:
            rep.err(f"{where} builds augmentBuilds {augment}: nested augmentBuilds")
            continue
        _check_builds(rep, f"{where} augmentBuilds {augment}", sub)


def check_champion_builds(rep: Report, doc: dict) -> None:
    _common(rep, "champion-build-feed", doc)
    champions = doc.get("champions", {})
    semantics_status = doc.get("semantics", {}).get("augments[].winRate", {}).get("status")
    empty: list[str] = []
    if len(champions) < MIN_CHAMPIONS:
        rep.err(f"champion-build-feed: {len(champions)} champions < {MIN_CHAMPIONS}")
    for slug, champ in champions.items():
        where = f"champion-build-feed {slug}"
        for key in ("winRate", "patch", "dataDate", "augments", "items"):
            if key not in champ:
                rep.err(f"{where}: missing {key}")
        _rate(rep, where, champ.get("winRate"))
        if champ.get("pickRate") is not None:
            _rate(rep, where, champ["pickRate"])
        if not champ.get("augments"):
            empty.append(slug)
        pairs = set()
        ids = set()
        for row in champ.get("augments", []):
            if row.get("rarity") not in RARITIES:
                rep.err(f"{where}: augment rarity {row.get('rarity')!r}")
            _rate(rep, f"{where} {row.get('sourceSlug')}", row.get("appearanceRate"))
            # null = the source publishes no champion win rate for the row (never 0);
            # a global-copy feed always has the global rate to copy
            if row.get("winRate") is not None or semantics_status == "global-copy":
                _rate(rep, f"{where} {row.get('sourceSlug')}", row.get("winRate"))
            elif row.get("games") is not None or row.get("wins") is not None:
                rep.err(f"{where} {row.get('sourceSlug')}: games/wins without a win rate")
            _counts(rep, f"{where} {row.get('sourceSlug')}", row)
            if semantics_status == "champion-specific" and row.get("winRate") is not None and not row.get("games"):
                rep.err(f"{where} {row.get('sourceSlug')}: champion-specific win rate without a games denominator")
            key = (row.get("rarity"), row.get("sourceSlug"))
            if key in pairs:
                rep.err(f"{where}: duplicate augment row {key}")
            pairs.add(key)
            if row.get("augmentId"):
                if row["augmentId"] in ids:
                    rep.err(f"{where}: two augment rows resolve to {row['augmentId']}")
                ids.add(row["augmentId"])
        for row in champ.get("history", []):
            _rate(rep, f"{where} history {row.get('snapshot')}", row.get("winRate"))
            _rate(rep, f"{where} history {row.get('snapshot')}", row.get("pickRate"))
        _check_builds(rep, where, champ.get("builds"))
        for section, rows in champ.get("items", {}).items():
            for row in rows:
                _rate(rep, f"{where} items.{section}", row.get("pickRate"))
                _rate(rep, f"{where} items.{section}", row.get("winRate"))
                if not row.get("items"):
                    rep.err(f"{where} items.{section}: row with no items")
    semantics = doc.get("semantics", {}).get("augments[].winRate", {})
    if semantics.get("status") not in ("global-copy", "champion-specific", "mixed", "unknown", "not-published"):
        rep.err(f"champion-build-feed: semantics of augments[].winRate is {semantics.get('status')!r}, not established")
    elif semantics["status"] == "unknown":
        rep.warn("champion-build-feed: champion augment win rates have unknown semantics; Synergy stays unavailable")
    elif semantics["status"] == "not-published":
        if any(r.get("winRate") is not None for c in champions.values() for r in c.get("augments", [])):
            rep.err("champion-build-feed: semantics say not-published but rows carry win rates")
        rep.warn("champion-build-feed: the provider publishes no champion augment win rates; Synergy stays unavailable")
    elif semantics["status"] != "global-copy":
        rep.warn(f"champion-build-feed: champion augment win rates are now {semantics['status']} "
                 f"({semantics.get('rowsEqualToGlobal')}/{semantics.get('rowsCompared')} equal to global); "
                 "re-run scripts/model/interaction_spread.py and revisit the pooling fallback")
    # The champion pick rate's unit (share of games) is confirmed only while the
    # rates keep summing to 10 per game; re-check it on every run.
    pick_sum = sum(c.get("pickRate") or 0 for c in champions.values())
    pick_unit = doc.get("units", {}).get("pickRate", {})
    sum_confirmed = pick_unit.get("status") == "confirmed" and (
        pick_unit.get("expectedSumPct") == 1000 or doc.get("provenance", {}).get("provider") == "arammayhem.com")
    if sum_confirmed and len(champions) >= MIN_CHAMPIONS \
            and abs(pick_sum - 1000.0) > 10.0:
        rep.err(f"champion-build-feed: champion pick rates sum to {pick_sum:.1f}%, not 1000%; the confirmed unit no longer holds")
    if not doc.get("dataDate"):
        rep.err("champion-build-feed: missing the provider's dataDate")
    # A new champion can have no listed augments yet; many empty pages mean the parse broke.
    if len(empty) > max(2, len(champions) // 20):
        rep.err(f"champion-build-feed: {len(empty)} champions with no augment rows (parse failure?): {empty[:10]}")
    elif empty:
        rep.warn(f"champion-build-feed: no augment rows for {empty}")
    aug_rows = [r for c in champions.values() for r in c.get("augments", [])]
    for field in ("appearanceRate", "winRate"):
        values = [r[field] for r in aug_rows if isinstance(r.get(field), (int, float))]
        if len(values) >= 20 and max(values) <= 1.0:
            rep.err(f"champion-build-feed: every augments[].{field} is <= 1: a 0..1 scale, not percentages")
    seen_patches = doc.get("patchesSeen", {})
    if len(seen_patches) > 1:
        rep.warn(f"champion-build-feed: champion pages disagree on the patch: {seen_patches}")
    champ_wr = sorted(c["winRate"] for c in champions.values() if isinstance(c.get("winRate"), (int, float)))
    if champ_wr and not 30 <= champ_wr[len(champ_wr) // 2] <= 70:
        rep.err(f"champion-build-feed: median champion win rate {champ_wr[len(champ_wr) // 2]!r} is not a percentage near 50")
    failures = doc.get("failures", [])
    if failures:
        rep.warn(f"champion-build-feed: {len(failures)} build pages failed: {[f['slug'] for f in failures][:10]}")


def check_changed(rep: Report, doc: dict) -> None:
    for patch, entry in doc.get("patches", {}).items():
        if entry.get("patch") != patch:
            rep.err(f"changed-augments {patch}: entry labelled {entry.get('patch')!r}")
        if entry.get("status") not in ("complete", "provisional"):
            rep.err(f"changed-augments {patch}: status {entry.get('status')!r}")
        for change in entry.get("changed", []):
            if not change.get("augmentId") or not change.get("evidence"):
                rep.err(f"changed-augments {patch}: change without augmentId or evidence: {change}")


def check_kit_tags(rep: Report, doc: dict) -> None:
    for augment_id, tag in doc.get("tags", {}).items():
        if tag.get("profile") not in PROFILES:
            rep.err(f"augment-kit-tags {augment_id}: profile {tag.get('profile')!r}")
        if tag.get("profile") != tag.get("derived") and tag.get("reviewed") and not tag.get("override"):
            rep.err(f"augment-kit-tags {augment_id}: overridden without a reason")
        if not tag.get("textHash"):
            rep.err(f"augment-kit-tags {augment_id}: no textHash, so a text change could keep a stale review")
    unreviewed = [k for k, t in doc.get("tags", {}).items() if not t.get("reviewed")]
    if unreviewed:
        rep.warn(f"augment-kit-tags: {len(unreviewed)} unreviewed (count as neutral): {unreviewed[:8]}")


def check_snapshots(rep: Report, snap_dir: Path) -> None:
    if not snap_dir.exists():
        return
    for path in sorted(snap_dir.glob("*/*.json.gz")):
        try:
            doc = json.loads(gzip.decompress(path.read_bytes()).decode("utf-8"))
        except (OSError, EOFError, ValueError):
            # Not an error: this run's snapshot step rewrites it. Failing here
            # would stop the lane before it can repair the file.
            rep.warn(f"snapshot {path.parent.name}/{path.name}: unreadable; the snapshot step rewrites today's, prune deletes older ones")
            continue
        if doc.get("snapshotDate") != path.parent.name or not doc.get("patch"):
            rep.err(f"snapshot {path.parent.name}/{path.name}: bad snapshotDate or patch")


def validate(data_dir: Path = INTERNAL_DATA_DIR) -> Report:
    rep = Report()
    docs: dict[str, dict] = {}
    checks = (
        ("augment-stats-feed.json", check_augment_stats),
        ("champion-build-feed.json", check_champion_builds),
        ("changed-augments.json", check_changed),
        ("augment-kit-tags.json", check_kit_tags),
    )
    for filename, check in checks:
        path = data_dir / filename
        if not path.exists():
            rep.err(f"{filename}: missing")
            continue
        docs[filename] = json.loads(path.read_text(encoding="utf-8"))
        check(rep, docs[filename])
    stats, builds = docs.get("augment-stats-feed.json"), docs.get("champion-build-feed.json")
    if stats and builds and stats.get("patch") != builds.get("patch"):
        rep.err(f"augment-stats-feed patch {stats.get('patch')!r} != champion-build-feed patch {builds.get('patch')!r}")
    check_snapshots(rep, data_dir / "stats-snapshots")
    return rep


def main() -> int:
    rep = validate()
    for w in rep.warnings:
        print(f"  ⚠ {w}")
    for e in rep.errors:
        print(f"  ✗ {e}")
    print(f"stats feeds: {len(rep.errors)} error(s), {len(rep.warnings)} warning(s)")
    return 1 if rep.errors else 0


if __name__ == "__main__":
    sys.exit(main())
