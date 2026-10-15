#!/usr/bin/env python3
"""The ARAMGG statistics lane: one atomic refresh.

    validate the API contract
    → read the free release descriptor and check its patch against Riot's
      structural patch; when the promoted feeds already hold that release (same
      data version, same lane version), prove the key with a free HEAD request,
      stamp `checkedAt` on the feeds and stop: no credits spent
    → fetch augments.json (1 credit) and run the identity check and every
      augment-stats-feed row check on it before champions.json is fetched
    → fetch the champion list and check both lists (same release, complete) before any
      per-champion request; refuse up front a per-champion sync the day's
      remaining credits cannot finish; a champion file that answers 404 is
      reported, not fatal; re-read the release descriptor afterwards (a
      deployment during the loop would mix two releases)
    → normalize (provider JSON stops here)
    → drop zero-game rows → validate the normalized batch
    → resolve identities → build BOTH feeds in scratch
    → validate the feeds (validate_stats_feeds) → build snapshots in memory
    → promote feeds + snapshots in one journaled transaction

Any failure promotes nothing: the previous validated feeds stay, and the exit
code says which stage failed. A crash mid-promotion is rolled back by the
journal on the next run (recover_pending_transaction). Old observations are
never restamped: `observationFirstSeenAt` carries forward while the provider
serves the same observation.

Every per-champion payload is archived to disk (one dataVersion at a time) as
it arrives, so a failure past the fetch loop doesn't have to pay again:
--resume fetches only the champions the archive doesn't already have;
--replay makes no requests at all and reruns normalize-through-promote from a
complete archive. A new dataVersion invalidates whatever was archived before.

The lane runs only when switched on (`WASFUN_ARAMGG_LANE=on`, or --enable for
a manual run). The owner switched it on in production on 2026-10-07
(update-data.yml); the rights reading it runs under is the owner's
accepted-risk interpretation in `CONFIRMED_CONTRACT.rights.basis`, not a
licence (docs/handoffs/2026-09-27-aramgg-ingest.md).

Exit codes: 0 promoted, or the release is unchanged (feeds kept, `checkedAt`
stamped) · 2 lane not enabled, contract unconfirmed or key missing (skipped,
nothing touched) · 3 refresh failed (nothing promoted).
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable, Protocol

from aramgg_adapter_contract import (
    CONFIRMED_CONTRACT,
    AramggApiContract,
    AramggRawClient,
    ContractError,
    NormalizedAramggBatch,
    drop_zero_game_rows,
    validate_contract_for_ingest,
    validate_normalized_batch,
)
from aramgg_client import CreditBudgetExceeded, HttpStatusError
from aramgg_feeds import LANE_VERSION, PROVIDER, build_feeds, global_stats_rows
from aramgg_raw_archive import RawArchive
from augment_stats_identity import needs_review
from cdragon_snapshot_diff import atomic_write_many, recover_pending_transaction
from data_paths import INTERNAL_DATA_DIR
from patch_version import parse_patch
import stats_snapshots
import stats_freshness
from stats_freshness import carry_first_seen
import validate_stats_feeds

ROOT = Path(__file__).resolve().parent.parent
# The production switch: off until the owner turns the lane on (see the module docstring).
LANE_SWITCH = "WASFUN_ARAMGG_LANE"
# nominal releases per year, for the distance between two patches across a year boundary
RELEASES_PER_YEAR = 24
ROSTER_PATH = ROOT / "public" / "data" / "champions.json"
FEEDS = ("augment-stats-feed.json", "champion-build-feed.json")
# validate_stats_feeds reads these alongside the two statistics feeds
COMPANIONS = ("changed-augments.json", "augment-kit-tags.json")
# raw provider bytes, kept only so a failed refresh can recover without paying
# again (--resume, --replay); never validated, promoted or committed
RAW_ARCHIVE_DIR = ROOT / ".aramgg-raw-archive"


class Normalizer(Protocol):
    """Provider JSON → normalized records. The only code that knows ARAMGG field names."""

    def champion_ids(self, index_payload: object) -> list[str]: ...

    def normalize(self, version: object, global_augments: object, index: object,
                  details: dict[str, object]) -> NormalizedAramggBatch: ...


class ReleaseMismatch(ValueError):
    pass


def check_patch_against_structural(stats_patch: str, structural_patch: str | None) -> None:
    """The statistics patch must sit within two releases of Riot's structural
    patch: further apart means the provider's patch label was mapped wrongly
    (or the lane is reading a stale release), not a normal statistics lag.
    Across a year boundary the distance counts ~24 releases a year (26.24 → 27.1 is 1)."""
    if not structural_patch:
        return
    (a_major, a_minor, _), (b_major, b_minor, _) = parse_patch(stats_patch), parse_patch(structural_patch)
    distance = abs((a_major * RELEASES_PER_YEAR + a_minor) - (b_major * RELEASES_PER_YEAR + b_minor))
    if distance > 2:
        raise ReleaseMismatch(f"statistics patch {stats_patch} is not within two releases of the structural patch {structural_patch}")


def _unchanged_release(data_dir: Path, identity: str | None,
                       provider: str = PROVIDER, lane_version: int = LANE_VERSION) -> dict | None:
    """Both promoted feeds, when they already hold this release from this provider and lane version."""
    if not identity:
        return None
    docs = [_read(data_dir / name) for name in FEEDS]
    for doc in docs:
        provenance = (doc or {}).get("provenance") or {}
        if not doc or provenance.get("provider") != provider or doc.get("dataVersion") != identity \
                or provenance.get("laneVersion") != lane_version:
            return None
    return dict(zip(FEEDS, docs))


class RefreshFailed(RuntimeError):
    def __init__(self, stage: str, cause: BaseException):
        super().__init__(f"{stage}: {type(cause).__name__}: {cause}")
        self.stage = stage


def _read(path: Path) -> dict | None:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def _global_preview_rows(raw: dict, normalizer: Normalizer, identity_ctx):
    """augments.json's rows, resolved (identity, no per-row semantic checks yet).
    Raises BatchValidationError for a malformed/mismatched-release envelope —
    the same "release" problem `check_lists` catches for the other two
    payloads. Returns (identity_ctx, rows), or (identity_ctx, None) when the
    normalizer exposes no preview."""
    preview_global = getattr(normalizer, "global_rows", None)
    if preview_global is None:
        return identity_ctx, None
    # the rows drop_zero_game_rows would keep
    preview = [r for r in preview_global(raw["version"], raw["global"]) if r.games != 0]
    if identity_ctx is None:
        from augment_stats_identity import load_identity_context
        identity_ctx = load_identity_context()
    return identity_ctx, global_stats_rows(preview, identity_ctx)


def _reject_unreviewed(rows: list[dict] | None) -> None:
    """Raises ValueError when a live row is new and unreviewed: visible from
    the cheap global list, so rejected before the one-request-per-champion
    loop. Reviewed alias:unresolved rows are deliberately allowed through:
    the provider measurement is preserved, but it cannot impersonate a
    CDragon card."""
    if rows is None:
        return
    unreviewed = [r for r in rows if r["availability"] == "live" and needs_review(r["identity"])]
    if unreviewed:
        sample = ", ".join(f"{r['sourceSlug']}:{r['name']} ({r['identity']})" for r in unreviewed[:8])
        raise ValueError(
            f"{len(unreviewed)} live provider augments need identity review "
            f"before the per-champion fetch: {sample}"
        )


def _preflight_augment_rows(rows: list[dict] | None) -> None:
    """Every check the feed validator makes on the augment-stats-feed rows,
    run on augments.json alone (1 credit) instead of on the finished feed
    (~175 credits): a bad augment list is refused before champions.json."""
    if rows is None:
        return
    report = validate_stats_feeds.Report()
    validate_stats_feeds.check_augment_rows(report, rows)
    if report.errors:
        raise ValueError(f"augments.json fails {len(report.errors)} feed checks: {report.errors[:5]}")


def run_refresh(
    client: AramggRawClient,
    normalizer: Normalizer,
    contract: AramggApiContract,
    *,
    data_dir: Path = INTERNAL_DATA_DIR,
    identity_ctx=None,
    roster: list[dict] | None = None,
    now: Callable[[], datetime] = lambda: datetime.now(timezone.utc),
    checkpoint: Callable[[str], None] = lambda stage: None,
    structural_patch: str | None = None,
    force: bool = False,
    resume: bool = False,
    replay: bool = False,
    archive_dir: Path | None = None,
) -> dict:
    """One refresh. Returns a summary; raises RefreshFailed (nothing promoted) otherwise.

    When `archive_dir` is set, every per-champion payload is archived there as
    it arrives (one dataVersion at a time: a new one wipes the last one's
    archive, since reusing another release's payloads under a new release
    would silently mix the two in one feed). That makes two failures
    recoverable without paying twice:
      resume=True   the per-champion loop itself was interrupted: fetch only
                    the champions the archive doesn't already have.
      replay=True   the loop finished but a later stage failed (a partial
                    triplet, a validator, a build error): make NO requests at
                    all and rerun normalize-through-promote from a complete
                    archive.
    """
    if resume and replay:
        raise ValueError("resume and replay are mutually exclusive")
    if replay and archive_dir is None:
        raise ValueError("replay needs an archive_dir")
    recover_pending_transaction(data_dir)
    stage = "contract"
    scratch = Path(tempfile.mkdtemp(prefix=f"{contract.provider}-refresh-"))
    archive = RawArchive(archive_dir) if archive_dir is not None else None
    try:
        validate_contract_for_ingest(contract)
        fetched_at = now().isoformat()

        if replay:
            stage = "replay"
            raw: dict[str, object] = {"version": archive.version_payload(), "global": archive.global_payload(),
                                      "index": archive.index_payload()}
            if any(v is None for v in raw.values()):
                raise ValueError("replay: no complete archived release to replay (run a live fetch first)")
            release_patch = getattr(normalizer, "release_patch", None)
            if release_patch is not None:
                check_patch_against_structural(release_patch(raw["version"]), structural_patch)
            stage = "release"
            identity_ctx, preflight_rows = _global_preview_rows(raw, normalizer, identity_ctx)
            stage = "identity"
            _reject_unreviewed(preflight_rows)
            stage = "preflight"
            _preflight_augment_rows(preflight_rows)
            stage = "release"
            check_lists = getattr(normalizer, "check_lists", None)
            if check_lists is not None:
                check_lists(raw["version"], raw["global"], raw["index"])
            ids = normalizer.champion_ids(raw["index"])
            stage = "replay"
            archived_details = archive.load_details()
            missing = [cid for cid in ids if cid not in archived_details]
            if missing:
                raise ValueError(
                    f"replay: the archive is missing {len(missing)} of {len(ids)} champion payloads: {missing[:8]}")
            details = {cid: archived_details[cid] for cid in ids}
        else:
            stage = "fetch"
            raw = {"version": client.fetch_version_payload()}
            checkpoint("after-version")

            stage = "release"
            release_identity = getattr(normalizer, "release_identity", None)
            identity = release_identity(raw["version"]) if release_identity else None
            release_patch = getattr(normalizer, "release_patch", None)
            if release_patch is not None:
                check_patch_against_structural(release_patch(raw["version"]), structural_patch)
            current = None if force else _unchanged_release(data_dir, identity, contract.provider,
                                                            contract.lane_version)
            if current is not None:
                # Nothing new to fetch. The rows, fetchedAt and observation clocks stay
                # as they are (an old observation keeps ageing); checkedAt records that
                # the provider was reached WITH A VALID KEY and still serves this
                # release (the descriptor itself needs no key, so the key is proven
                # with a free HEAD request first).
                stage = "verify-key"
                verify_key = getattr(client, "verify_key", None)
                if verify_key is not None:
                    verify_key()
                stage = "promote"
                stamped = {name: {**doc, "checkedAt": fetched_at} for name, doc in current.items()}
                for name, doc in stamped.items():
                    (scratch / name).write_text(json.dumps(doc, ensure_ascii=False), encoding="utf-8")
                for name in COMPANIONS:
                    if (data_dir / name).exists():
                        shutil.copyfile(data_dir / name, scratch / name)
                report = validate_stats_feeds.validate(scratch)
                if report.errors:
                    raise ValueError(f"{len(report.errors)} feed errors: {report.errors[:5]}")
                atomic_write_many({data_dir / name: doc for name, doc in stamped.items()})
                return {"unchanged": True, "dataVersion": identity, "checkedAt": fetched_at,
                        "dataDate": stamped[FEEDS[0]].get("dataDate"), "structuralPatch": structural_patch,
                        "freshness": stats_freshness.assess(stamped[FEEDS[0]], now()),
                        "promoted": [], "warnings": report.warnings}

            stage = "fetch"
            raw["global"] = client.fetch_global_augment_payload()
            checkpoint("after-global-fetch")

            # augments.json alone decides the augment-stats-feed rows: check them
            # all (identities, then every row check the feed validator makes) before
            # the champion list or any per-champion file is paid for.
            stage = "release"
            identity_ctx, preflight_rows = _global_preview_rows(raw, normalizer, identity_ctx)
            stage = "identity"
            _reject_unreviewed(preflight_rows)
            stage = "preflight"
            _preflight_augment_rows(preflight_rows)

            stage = "fetch"
            raw["index"] = client.fetch_champion_index_payload()
            checkpoint("after-champion-index")

            # everything the two lists can get wrong, before a credit goes on the per-champion files
            stage = "release"
            check_lists = getattr(normalizer, "check_lists", None)
            if check_lists is not None:
                check_lists(raw["version"], raw["global"], raw["index"])
            ids = normalizer.champion_ids(raw["index"])

            stage = "fetch"
            if archive is not None and identity is not None:
                archive.ensure_version(identity, raw["version"])
                archive.set_global(raw["global"])
                archive.set_index(raw["index"])
            archived_details = archive.load_details() if (resume and archive is not None and identity is not None) else {}
            missing_ids = [cid for cid in ids if cid not in archived_details]

            # Refuse a per-champion sync today's credits cannot finish before spending any on it:
            # a half-finished sync is never promoted, so those credits would be wasted.
            remaining = getattr(client, "credits_remaining", None)
            cost = getattr(client, "credit_cost", lambda capability: 0.0)("champion-detail")
            if isinstance(remaining, int) and remaining < cost * len(missing_ids):
                raise CreditBudgetExceeded(
                    f"{len(missing_ids)} champions need {cost * len(missing_ids):g} credits "
                    f"({len(ids) - len(missing_ids)} of {len(ids)} already archived); "
                    f"the provider reports {remaining} left today")
            details: dict[str, object] = {cid: archived_details[cid] for cid in ids if cid in archived_details}
            for n, champion_id in enumerate(missing_ids):
                try:
                    payload = client.fetch_champion_detail_payload(champion_id)
                except HttpStatusError as exc:
                    if exc.status != 404:
                        raise
                    # the provider has no file for this champion: reported by the normalizer, bounded by
                    # validate_stats_feeds's empty-champion floor
                    payload = None
                details[champion_id] = payload
                if archive is not None and identity is not None:
                    archive.set_detail(champion_id, payload)
                if n == len(missing_ids) // 2:
                    checkpoint("mid-champion-fetch")
            # a deployment during the loop would mix two releases in one feed
            if release_identity is not None:
                again = release_identity(client.fetch_version_payload())
                if again != identity:
                    stage = "release"
                    raise ReleaseMismatch(f"the data release changed during the sync ({identity} → {again})")
            # raw payloads also stay in scratch (debugging only; never promoted or committed)
            (scratch / "raw.json").write_text(json.dumps({**raw, "details": details}), encoding="utf-8")

        stage = "normalize"
        batch = normalizer.normalize(raw["version"], raw["global"], raw["index"], details)
        batch, dropped = drop_zero_game_rows(batch)
        validate_normalized_batch(batch, contract, now=now())
        checkpoint("after-normalization")

        stage = "build"
        if identity_ctx is None:
            from augment_stats_identity import load_identity_context
            identity_ctx = load_identity_context()
        if roster is None:
            roster = json.loads(ROSTER_PATH.read_text(encoding="utf-8"))["champions"]
        stats_feed, build_feed = build_feeds(batch, contract, fetched_at=fetched_at, identity_ctx=identity_ctx,
                                             roster=roster, dropped=dropped,
                                             normalizer_report=getattr(normalizer, "report", None))
        checkpoint("after-first-feed")
        stats_feed = carry_first_seen(_read(data_dir / FEEDS[0]), stats_feed, fetched_at)
        build_feed = carry_first_seen(_read(data_dir / FEEDS[1]), build_feed, fetched_at)

        stage = "validate"
        for name, doc in zip(FEEDS, (stats_feed, build_feed)):
            (scratch / name).write_text(json.dumps(doc, ensure_ascii=False), encoding="utf-8")
        for name in COMPANIONS:
            if (data_dir / name).exists():
                shutil.copyfile(data_dir / name, scratch / name)
        report = validate_stats_feeds.validate(scratch)
        if report.errors:
            raise ValueError(f"{len(report.errors)} feed errors: {report.errors[:5]}")

        stage = "snapshot"
        date = build_feed["dataDate"]
        snap_dir = data_dir / "stats-snapshots"
        outputs: dict[Path, object] = {data_dir / FEEDS[0]: stats_feed, data_dir / FEEDS[1]: build_feed}
        for feed, doc in (("augment-stats-feed", stats_feed), ("champion-build-feed", build_feed)):
            target = snap_dir / date / f"{feed}.json.gz"
            if not (target.exists() and stats_snapshots.readable(target)):
                outputs[target] = stats_snapshots.snapshot_bytes(feed, doc, date)
        checkpoint("during-snapshot")

        stage = "promote"
        checkpoint("before-promotion")
        atomic_write_many(outputs)
        pruned = stats_snapshots.prune(snap_dir)
        return {
            "promoted": sorted(str(p.relative_to(data_dir)) for p in outputs),
            "pruned": pruned,
            "warnings": report.warnings,
            "patch": batch.observation.patch,
            "structuralPatch": structural_patch,
            "dataVersion": batch.observation.data_version,
            "dataDate": build_feed["dataDate"],
            "sourceDates": (getattr(normalizer, "report", None) or {}).get("sourceDates"),
            "champions": build_feed["counts"]["champions"],
            "augments": stats_feed["counts"]["rows"],
            "championAugmentRowsWithGames": build_feed["counts"]["augmentRowsWithGames"],
            "semantics": build_feed["semantics"]["augments[].winRate"]["status"],
            "droppedZeroGameRows": dropped.total,
        }
    except Exception as exc:  # every failure: nothing promoted, previous feeds stay
        raise RefreshFailed(stage, exc) from exc
    finally:
        shutil.rmtree(scratch, ignore_errors=True)


def structural_patch_now(data_dir: Path = INTERNAL_DATA_DIR) -> str | None:
    """Riot's structural patch (patch-metadata.json), the cross-check for the statistics patch."""
    patch = (_read(data_dir / "patch-metadata.json") or {}).get("patch")
    return patch if isinstance(patch, str) else None


def lane_enabled(flag: bool = False) -> bool:
    return flag or os.environ.get(LANE_SWITCH, "").strip().lower() == "on"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--credit-budget", type=float, default=None, help="stop before spending more credits")
    parser.add_argument("--force", action="store_true", help="refetch even when the promoted feeds hold the current release")
    parser.add_argument("--enable", action="store_true", help=f"run although {LANE_SWITCH} is not 'on' (a manual run)")
    parser.add_argument("--resume", action="store_true",
                        help="fetch only the champions the raw archive doesn't already have for this release")
    parser.add_argument("--replay", action="store_true",
                        help="make no requests; rerun normalize-through-promote from a complete raw archive")
    args = parser.parse_args(argv)
    if args.resume and args.replay:
        parser.error("--resume and --replay are mutually exclusive")
    if not lane_enabled(args.enable):
        print(f"ARAMGG lane skipped: not enabled ({LANE_SWITCH}=on, or --enable for a manual run)")
        return 2
    try:
        validate_contract_for_ingest(CONFIRMED_CONTRACT)
    except ContractError as exc:
        print(f"ARAMGG lane skipped: developer contract not confirmed ({str(exc)[:300]})")
        return 2
    from aramgg_client import AramggHttpClient, MissingKeyError
    from aramgg_normalize import AramggNormalizer
    try:
        client = AramggHttpClient(CONFIRMED_CONTRACT, credit_budget=args.credit_budget)
    except MissingKeyError as exc:
        print(f"ARAMGG lane skipped: {exc}")
        return 2
    structural = structural_patch_now()
    if structural is None:
        print("warning: no structural patch (patch-metadata.json): the patch cross-check is skipped", file=sys.stderr)
    try:
        summary = run_refresh(client, AramggNormalizer(), CONFIRMED_CONTRACT,
                              structural_patch=structural, force=args.force,
                              resume=args.resume, replay=args.replay, archive_dir=RAW_ARCHIVE_DIR)
    except RefreshFailed as exc:
        print(f"ARAMGG refresh failed at {exc.stage}; nothing promoted, previous feeds kept: {exc}", file=sys.stderr)
        return 3
    print(json.dumps({**summary, "requests": client.requests_made, "credits": client.credits_used,
                      "providerCredits": client.provider_credits}, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
