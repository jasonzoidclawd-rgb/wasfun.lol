#!/usr/bin/env python3
"""The ARAMGG statistics lane: one atomic refresh.

    validate the API contract
    → fetch every required payload to scratch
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

Exit codes: 0 promoted · 2 contract unconfirmed or key missing (lane skipped,
nothing touched) · 3 refresh failed (nothing promoted).
"""

from __future__ import annotations

import argparse
import json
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
from aramgg_feeds import build_feeds
from cdragon_snapshot_diff import atomic_write_many, recover_pending_transaction
from data_paths import INTERNAL_DATA_DIR
import stats_snapshots
from stats_freshness import carry_first_seen
import validate_stats_feeds

ROOT = Path(__file__).resolve().parent.parent
ROSTER_PATH = ROOT / "public" / "data" / "champions.json"
FEEDS = ("augment-stats-feed.json", "champion-build-feed.json")
# validate_stats_feeds reads these alongside the two statistics feeds
COMPANIONS = ("changed-augments.json", "augment-kit-tags.json")


class Normalizer(Protocol):
    """Provider JSON → normalized records. The only code that knows ARAMGG field names."""

    def champion_ids(self, index_payload: object) -> list[str]: ...

    def normalize(self, version: object, global_augments: object, index: object,
                  details: dict[str, object]) -> NormalizedAramggBatch: ...


class RefreshFailed(RuntimeError):
    def __init__(self, stage: str, cause: BaseException):
        super().__init__(f"{stage}: {type(cause).__name__}: {cause}")
        self.stage = stage


def _read(path: Path) -> dict | None:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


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
) -> dict:
    """One refresh. Returns a summary; raises RefreshFailed (nothing promoted) otherwise."""
    recover_pending_transaction(data_dir)
    stage = "contract"
    scratch = Path(tempfile.mkdtemp(prefix="aramgg-refresh-"))
    try:
        validate_contract_for_ingest(contract)
        fetched_at = now().isoformat()

        stage = "fetch"
        raw: dict[str, object] = {"version": client.fetch_version_payload()}
        raw["global"] = client.fetch_global_augment_payload()
        checkpoint("after-global-fetch")
        raw["index"] = client.fetch_champion_index_payload()
        checkpoint("after-champion-index")
        ids = normalizer.champion_ids(raw["index"])
        details: dict[str, object] = {}
        for n, champion_id in enumerate(ids):
            details[champion_id] = client.fetch_champion_detail_payload(champion_id)
            if n == len(ids) // 2:
                checkpoint("mid-champion-fetch")
        # raw payloads stay in scratch (debugging only; never promoted or committed)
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
                                             roster=roster, dropped=dropped)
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
            "dataVersion": batch.observation.data_version,
            "observedAt": batch.observation.observed_at,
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


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--credit-budget", type=float, default=None, help="stop before spending more credits")
    args = parser.parse_args(argv)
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
    try:
        summary = run_refresh(client, AramggNormalizer(), CONFIRMED_CONTRACT)
    except RefreshFailed as exc:
        print(f"ARAMGG refresh failed at {exc.stage}; nothing promoted, previous feeds kept: {exc}", file=sys.stderr)
        return 3
    print(json.dumps({**summary, "requests": client.requests_made, "credits": client.credits_used}, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
